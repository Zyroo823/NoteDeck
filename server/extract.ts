import { Readable } from "node:stream";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";

const PDF_TRANSCRIPTION_BATCH_PAGES = 10;
const MAX_PPTX_TEXT_BYTES = 4 * 1024 * 1024;
const MAX_PPTX_ENTRIES = 5_000;
const relationshipTag = /<(?:[\w.-]+:)?Relationship\b([^>]+)>/g;

function attribute(xml: string, name: string): string | undefined {
  return xml.match(new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`))?.[2];
}

export class UploadContentError extends Error {}

export interface ExtractedSourcePayload {
  textParts: string[];
  documents?: UploadedDocument[];
}

export type SlideImage = { name: string; mimeType: string; base64: string };
type VisualUnit = { number: number; text: string; images: SlideImage[] };
export type PdfBatch = { first: number; last: number; base64: string };
export type UploadedDocument =
  | { name: string; kind: "page"; batches: PdfBatch[] }
  | { name: string; kind: "slide" | "section"; slides: VisualUnit[] };

const xmlEntities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function paragraphText(xml: string): string {
  const paragraphs = [...xml.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g)].map(match => match[1]);
  return (paragraphs.length ? paragraphs : [xml]).map(paragraph =>
    [...paragraph.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\b[^>]*>/g)]
      .map(([, text]) => text === undefined ? "\n" : text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g, (original, entity: string) => {
        if (!entity.startsWith("#")) return xmlEntities[entity];
        const code = entity.startsWith("#x") ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
        return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : original;
      })).join(""),
  ).map(text => text.trim()).filter(Boolean).join("\n");
}

function slideText(xml: string) {
  return xml.split(/(<a:tbl\b[\s\S]*?<\/a:tbl>)/g).map(part => {
    if (!part.startsWith("<a:tbl")) return paragraphText(part);
    const rows = [...part.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)];
    return rows.map(([, row]) => [...row.matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g)]
      .map(([, cell]) => paragraphText(cell).replace(/\n/g, " ")).join(" | ")).join("\n");
  }).filter(Boolean).join("\n");
}

function extractTrailingNumber(filename: string): number {
  const match = filename.match(/(\d+)\.xml$/);
  return match ? Number(match[1]) : 0;
}

async function extractSlides(buffer: Buffer, filename: string): Promise<VisualUnit[]> {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) throw new UploadContentError("Invalid PowerPoint file.");
  const zip = await JSZip.loadAsync(buffer);
  const paths = Object.keys(zip.files);
  if (!zip.file("[Content_Types].xml") || !zip.file("ppt/presentation.xml") || paths.length > MAX_PPTX_ENTRIES) {
    throw new UploadContentError("Invalid or overly complex PowerPoint file.");
  }
  let slidePaths = paths
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => extractTrailingNumber(a) - extractTrailingNumber(b));

  const notesPaths = paths
    .filter((name) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(name))
    .sort((a, b) => extractTrailingNumber(a) - extractTrailingNumber(b));

  if (!slidePaths.length) throw new UploadContentError("The PowerPoint file has no slides.");

  let bytes = 0;
  async function readXml(path: string): Promise<string> {
    const file = zip.file(path);
    if (!file) throw new UploadContentError("Invalid PowerPoint file.");
    const parts: Buffer[] = [];
    const stream = new Readable().wrap(file.nodeStream("nodebuffer"));
    for await (const part of stream) {
      const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
      bytes += chunk.length;
      if (bytes > MAX_PPTX_TEXT_BYTES) throw new UploadContentError("PowerPoint text exceeds the extraction limit.");
      parts.push(chunk);
    }
    return Buffer.concat(parts).toString("utf8");
  }
  const types = await readXml("[Content_Types].xml");
  if (!types.includes("application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml")) {
    throw new UploadContentError("Invalid PowerPoint file.");
  }
  const presentation = await readXml("ppt/presentation.xml");
  const slideIds = [...presentation.matchAll(/<(?:[\w.-]+:)?sldId\b([^>]+)>/g)]
    .map(match => attribute(match[1], "[\\w.-]+:id"));
  if (slideIds.length && zip.file("ppt/_rels/presentation.xml.rels")) {
    const targets = new Map<string, string>();
    const relationships = await readXml("ppt/_rels/presentation.xml.rels");
    for (const [, attrs] of relationships.matchAll(relationshipTag)) {
      const id = attribute(attrs, "Id");
      const target = attribute(attrs, "Target")?.match(/^(?:\/ppt\/)?(slides\/slide\d+\.xml)$/)?.[1];
      if (id && target && attribute(attrs, "Type")?.endsWith("/slide")) targets.set(id, `ppt/${target}`);
    }
    const ordered = slideIds.map(id => targets.get(id ?? ""));
    if (new Set(ordered).size !== ordered.length ||
      !ordered.every((path): path is string => Boolean(path && slidePaths.includes(path)))) {
      throw new UploadContentError("Could not read the PowerPoint slide order. Export it as a PDF and try again.");
    }
    slidePaths = ordered;
  }
  const slides: Awaited<ReturnType<typeof extractSlides>> = [];
  let imageBytes = 0;
  for (const [index, path] of slidePaths.entries()) {
    const number = index + 1;
    const slide = await readXml(path);
    const parts = [slideText(slide)];
    const images: SlideImage[] = [];
    const unit = { number, text: "", images };
    slides.push(unit);
    const relPath = `ppt/slides/_rels/slide${extractTrailingNumber(path)}.xml.rels`;
    const embedded = new Set([...slide.matchAll(/<(?:[\w.-]+:)?blip\b([^>]+)>/g)]
      .map(match => attribute(match[1], "[\\w.-]+:embed")));
    const xml = zip.file(relPath) ? await readXml(relPath) : "";
    for (const [, attrs] of xml.matchAll(relationshipTag)) {
      const targetPath = attribute(attrs, "Target");
      const type = attribute(attrs, "Type");
      if (attribute(attrs, "TargetMode")?.toLowerCase() === "external") continue;
      const notes = targetPath?.match(/^(?:\.\.\/|\/ppt\/)(notesSlides\/notesSlide\d+\.xml)$/)?.[1];
      if (type?.endsWith("/notesSlide") && notes) {
        const text = slideText(await readXml(`ppt/${notes}`));
        if (text) parts.push(`Speaker notes:\n${text}`);
      }
      const diagram = targetPath?.match(/^(?:\.\.\/|\/ppt\/)(diagrams\/data\d+\.xml|charts\/chart\d+\.xml)$/)?.[1];
      if (diagram && (type?.endsWith("/diagramData") || type?.endsWith("/chart"))) {
        const drawing = await readXml(`ppt/${diagram}`);
        const labels = slideText(drawing);
        const values = [...drawing.matchAll(/<c:v\b[^>]*>([^<]+)<\/c:v>/g)].map(([, value]) =>
          paragraphText(`<a:t>${value}</a:t>`)).filter(Boolean);
        const content = [labels, values.join(" | ")].filter(Boolean).join("\n");
        if (content) parts.push(`Diagram or chart content:\n${content}`);
      }
      if (!embedded.has(attribute(attrs, "Id") ?? "") || !type?.endsWith("/image")) continue;
      const target = attribute(attrs, "Target")?.match(/^(?:\.\.\/media\/|\/ppt\/media\/)([^/\\]+)$/)?.[1];
      if (!target) continue;
      const mimeType = /\.png$/i.test(target) ? "image/png" : /\.jpe?g$/i.test(target) ? "image/jpeg" : /\.webp$/i.test(target) ? "image/webp" : null;
      if (!mimeType) throw new UploadContentError("This PowerPoint contains an unsupported slide image. Export the presentation as PDF and try again.");
      const image = zip.file(`ppt/media/${target}`);
      if (!image) throw new UploadContentError("A slide image is missing from the PowerPoint file.");
      const imageParts: Buffer[] = [];
      for await (const part of new Readable().wrap(image.nodeStream("nodebuffer"))) {
        const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
        imageBytes += chunk.length;
        if (imageBytes > 25 * 1024 * 1024) throw new UploadContentError("PowerPoint slide images exceed the 25 MB extraction limit. Split the presentation and try again.");
        imageParts.push(chunk);
      }
      images.push({ name: `${filename}, slide ${number}`, mimeType, base64: Buffer.concat(imageParts).toString("base64") });
    }
    if (!xml && notesPaths.includes(`ppt/notesSlides/notesSlide${extractTrailingNumber(path)}.xml`)) {
      const notes = slideText(await readXml(`ppt/notesSlides/notesSlide${extractTrailingNumber(path)}.xml`));
      if (notes) parts.push(`Speaker notes:\n${notes}`);
    }
    unit.text = parts.filter(Boolean).join("\n\n");
  }
  return slides;
}

async function extractWord(buffer: Buffer, filename: string): Promise<VisualUnit[]> {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) throw new UploadContentError("Invalid Word file.");
  const zip = await JSZip.loadAsync(buffer);
  const paths = Object.keys(zip.files);
  if (!zip.file("[Content_Types].xml") || !zip.file("word/document.xml") || paths.length > MAX_PPTX_ENTRIES) {
    throw new UploadContentError("Invalid or overly complex Word file.");
  }
  let xmlBytes = 0;
  let imageBytes = 0;
  async function readPart(path: string, image = false) {
    const file = zip.file(path);
    if (!file) throw new UploadContentError(`A required part of ${filename} is missing.`);
    const chunks: Buffer[] = [];
    for await (const part of new Readable().wrap(file.nodeStream("nodebuffer"))) {
      const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
      if (image) imageBytes += chunk.length;
      else xmlBytes += chunk.length;
      if (imageBytes > 25 * 1024 * 1024 || xmlBytes > MAX_PPTX_TEXT_BYTES) throw new UploadContentError("Word content exceeds the extraction limit. Split the document and try again.");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  const types = (await readPart("[Content_Types].xml")).toString("utf8");
  if (!types.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml")) throw new UploadContentError("Invalid Word file.");
  const sections: VisualUnit[] = [];
  const partPaths = ["word/document.xml", ...paths.filter(path => /^word\/(?:header\d+|footer\d+|footnotes|endnotes)\.xml$/.test(path)).sort()];
  for (const path of partPaths) {
    const xml = (await readPart(path)).toString("utf8");
    if (/<(?:[\w.-]+:)?(?:chart|relIds|OLEObject|altChunk)\b/.test(xml)) {
      throw new UploadContentError("This Word document contains a chart, SmartArt, or embedded content. Export it as PDF so the complete content can be analyzed.");
    }
    const relPath = path.replace("word/", "word/_rels/") + ".rels";
    const relationships = zip.file(relPath) ? (await readPart(relPath)).toString("utf8") : "";
    const imageTargets = new Map<string, string>();
    for (const [, attrs] of relationships.matchAll(relationshipTag)) {
      const target = attribute(attrs, "Target")?.match(/^(?:\/word\/)?media\/([^/\\]+)$/)?.[1];
      const id = attribute(attrs, "Id");
      if (id && target && attribute(attrs, "Type")?.endsWith("/image") && attribute(attrs, "TargetMode") !== "External") imageTargets.set(id, target);
    }
    let unit: VisualUnit = { number: sections.length + 1, text: "", images: [] };
    const flush = () => {
      if (unit.text || unit.images.length) sections.push(unit);
      unit = { number: sections.length + 1, text: "", images: [] };
    };
    for (const [block] of xml.matchAll(/<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)) {
      const text = slideText(block.replace(/<(\/?)(?:w):(?=(?:p|t|tbl|tr|tc|br|cr|tab)\b)/g, "<$1a:").replace(/<a:(?:tab|cr)\b[^>]*>/g, "<a:br/>"));
      if (unit.text.length + text.length > 6_000) flush();
      if (text) unit.text = [unit.text, text].filter(Boolean).join("\n");
      for (const [, attrs] of block.matchAll(/<(?:[\w.-]+:)?(?:blip|imagedata)\b([^>]+)>/g)) {
        const id = attribute(attrs, "[\\w.-]+:(?:embed|id)");
        if (!id) continue;
        const target = imageTargets.get(id);
        if (!target) throw new UploadContentError("A Word image could not be extracted. Export the document as PDF and try again.");
        const mimeType = /\.png$/i.test(target) ? "image/png" : /\.jpe?g$/i.test(target) ? "image/jpeg" : /\.webp$/i.test(target) ? "image/webp" : null;
        if (!mimeType) throw new UploadContentError("This Word document contains an unsupported image. Export it as PDF and try again.");
        unit.images.push({ name: `${filename}, section ${unit.number}`, mimeType, base64: (await readPart(`word/media/${target}`, true)).toString("base64") });
      }
    }
    flush();
  }
  if (!sections.length) throw new UploadContentError("The Word document has no readable content.");
  return sections;
}

export async function pdfBatch(pdf: PDFDocument, start: number, end: number, first = start + 1): Promise<PdfBatch> {
  const batch = await PDFDocument.create();
  const copied = await batch.copyPages(pdf, Array.from({ length: end - start }, (_, i) => start + i));
  for (const page of copied) batch.addPage(page);
  return { first, last: first + copied.length - 1, base64: await batch.saveAsBase64() };
}

export async function extractFromUploadedFiles(
  files: { originalname: string; buffer: Buffer }[]
): Promise<ExtractedSourcePayload> {
  const documents: UploadedDocument[] = [];

  for (const file of files) {
    const lower = file.originalname.toLowerCase();
    if (lower.endsWith(".pdf")) {
      if (file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") throw new UploadContentError("Invalid PDF file.");
      const pdf = await PDFDocument.load(file.buffer, { throwOnInvalidObject: true, updateMetadata: false });
      const pages = pdf.getPageCount();
      if (pages < 1) throw new UploadContentError("The PDF has no pages.");
      const batches: PdfBatch[] = [];
      for (let start = 0; start < pages; start += PDF_TRANSCRIPTION_BATCH_PAGES) {
        const end = Math.min(start + PDF_TRANSCRIPTION_BATCH_PAGES, pages);
        batches.push(await pdfBatch(pdf, start, end));
      }
      documents.push({ name: file.originalname, kind: "page", batches });
    } else if (lower.endsWith(".pptx")) {
      documents.push({ name: file.originalname, kind: "slide", slides: await extractSlides(file.buffer, file.originalname) });
    } else if (lower.endsWith(".docx")) {
      documents.push({ name: file.originalname, kind: "section", slides: await extractWord(file.buffer, file.originalname) });
    } else {
      throw new UploadContentError("Upload a PDF, PowerPoint, or Word file.");
    }
  }

  return { textParts: [], documents };
}
