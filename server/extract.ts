import { Readable } from "node:stream";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";

export const MAX_UPLOAD_PAGES = 80;
const PDF_TRANSCRIPTION_BATCH_PAGES = 10;
const MAX_PPTX_TEXT_BYTES = 4 * 1024 * 1024;
const MAX_PPTX_ENTRIES = 5_000;

export class UploadContentError extends Error {}

export interface ExtractedSourcePayload {
  textParts: string[];
  pdfFiles: { name: string; base64: string }[];
  slideImages?: { name: string; mimeType: string; base64: string }[];
}

const xmlEntities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function slideText(xml: string): string {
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

function extractTrailingNumber(filename: string): number {
  const match = filename.match(/(\d+)\.xml$/);
  return match ? Number(match[1]) : 0;
}

async function extractPptxText(buffer: Buffer, filename: string): Promise<{ text: string; images: NonNullable<ExtractedSourcePayload["slideImages"]> }> {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) throw new UploadContentError("Invalid PowerPoint file.");
  const zip = await JSZip.loadAsync(buffer);
  const paths = Object.keys(zip.files);
  if (!zip.file("[Content_Types].xml") || !zip.file("ppt/presentation.xml") || paths.length > MAX_PPTX_ENTRIES) {
    throw new UploadContentError("Invalid or overly complex PowerPoint file.");
  }
  const slidePaths = paths
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => extractTrailingNumber(a) - extractTrailingNumber(b));

  const notesPaths = paths
    .filter((name) => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(name))
    .sort((a, b) => extractTrailingNumber(a) - extractTrailingNumber(b));

  if (!slidePaths.length || slidePaths.length > MAX_UPLOAD_PAGES || notesPaths.length > MAX_UPLOAD_PAGES) {
    throw new UploadContentError(`PowerPoint files must have 1 to ${MAX_UPLOAD_PAGES} slides.`);
  }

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
  const chunks: string[] = [];
  const images: NonNullable<ExtractedSourcePayload["slideImages"]> = [];
  let imageBytes = 0;
  for (const path of slidePaths) {
    const number = extractTrailingNumber(path);
    const relationships = zip.file(`ppt/slides/_rels/slide${number}.xml.rels`);
    if (!relationships) continue;
    const xml = await readXml(`ppt/slides/_rels/slide${number}.xml.rels`);
    for (const match of xml.matchAll(/<Relationship\b([^>]+)\/?\s*>/g)) {
      const attrs = match[1];
      if (!/\bType=["'][^"']*\/image["']/.test(attrs) || /\bTargetMode=["']External["']/i.test(attrs)) continue;
      const target = attrs.match(/\bTarget=["'](?:\.\.\/media\/|\/ppt\/media\/)([^"'/\\]+)["']/)?.[1];
      if (!target) continue;
      const mimeType = /\.png$/i.test(target) ? "image/png" : /\.jpe?g$/i.test(target) ? "image/jpeg" : /\.webp$/i.test(target) ? "image/webp" : null;
      if (!mimeType) throw new UploadContentError("This PowerPoint contains an unsupported slide image. Export the presentation as PDF and try again.");
      const image = zip.file(`ppt/media/${target}`);
      if (!image) throw new UploadContentError("A slide image is missing from the PowerPoint file.");
      const parts: Buffer[] = [];
      for await (const part of new Readable().wrap(image.nodeStream("nodebuffer"))) {
        const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
        imageBytes += chunk.length;
        if (imageBytes > 25 * 1024 * 1024) throw new UploadContentError("PowerPoint slide images exceed the 25 MB extraction limit. Split the presentation and try again.");
        parts.push(chunk);
      }
      images.push({ name: `${filename}, slide ${number}`, mimeType, base64: Buffer.concat(parts).toString("base64") });
    }
  }
  for (const path of [...slidePaths, ...notesPaths]) {
    const text = slideText(await readXml(path));
    const label = path.startsWith("ppt/slides/") ? "Slide" : "Speaker Notes";
    if (text) chunks.push(`${label} ${extractTrailingNumber(path)}:\n${text}`);
  }

  return { text: chunks.join("\n\n").trim(), images };
}

export async function extractFromUploadedFiles(
  files: { originalname: string; buffer: Buffer }[]
): Promise<ExtractedSourcePayload> {
  const textParts: string[] = [];
  const pdfFiles: { name: string; base64: string }[] = [];
  const slideImages: NonNullable<ExtractedSourcePayload["slideImages"]> = [];

  for (const file of files) {
    const lower = file.originalname.toLowerCase();
    if (lower.endsWith(".pdf")) {
      if (file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") throw new UploadContentError("Invalid PDF file.");
      const pdf = await PDFDocument.load(file.buffer, { throwOnInvalidObject: true, updateMetadata: false });
      const pages = pdf.getPageCount();
      if (pages < 1 || pages > MAX_UPLOAD_PAGES) {
        throw new UploadContentError(`PDFs must have 1 to ${MAX_UPLOAD_PAGES} pages.`);
      }
      for (let start = 0; start < pages; start += PDF_TRANSCRIPTION_BATCH_PAGES) {
        const end = Math.min(start + PDF_TRANSCRIPTION_BATCH_PAGES, pages);
        const batch = await PDFDocument.create();
        const copied = await batch.copyPages(pdf, Array.from({ length: end - start }, (_, i) => start + i));
        for (const page of copied) batch.addPage(page);
        pdfFiles.push({ name: `${file.originalname} (pages ${start + 1}–${end})`, base64: await batch.saveAsBase64() });
      }
    } else if (lower.endsWith(".pptx")) {
      const { text, images } = await extractPptxText(file.buffer, file.originalname);
      slideImages.push(...images);
      if (text) {
        textParts.push(`Presentation (${file.originalname}):\n${text}`);
      }
    } else {
      throw new UploadContentError("Upload a PDF or PowerPoint file.");
    }
  }

  return { textParts, pdfFiles, slideImages };
}
