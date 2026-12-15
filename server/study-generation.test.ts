import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { extractFromUploadedFiles } from "./extract";
import { buildQuizBank, collectSourceCards, sourceSections, type AskStudyJson } from "./study-generation";

test("the coverage audit recovers terms in later sections without duplicating cards", async () => {
  const first = "ATP stores usable chemical energy.";
  const last = "Stomata regulate gas exchange.";
  const source = first + "\n" + "Study note. ".repeat(1300) + "\n" + last + "\nATP stores usable chemical energy.";
  assert.equal(sourceSections(source).join(""), source);
  const card = (term: string, definition: string, evidence: string) => ({ term, definition, evidence });
  const ask: AskStudyJson = async (_instruction, data) => {
    const { section, existingTerms } = data as { section: string; existingTerms?: string[] };
    if (existingTerms) return { cards: section.includes(last) ? [card("Stomata", "Regulate gas exchange.", last)] : [] };
    return { cards: section.includes(first) ? [card("ATP", "Stores usable chemical energy.", first)] : [] };
  };
  assert.deepEqual((await collectSourceCards(ask, source, "Extract exact source terms.")).map(({ term }) => term), ["ATP", "Stomata"]);
  await assert.rejects(collectSourceCards(async () => ({
    cards: [card("Fake term", "Unsupported definition", "This quote is absent.")],
  }), source, "Extract exact source terms."), /quotation from its source section/);
});

test("short notes still yield the requested banks with both question styles and no duplicate prompts", async () => {
  const source = "Stomata are pores that regulate gas exchange in leaves.";
  const styles: string[] = [];
  let level = "MEDIUM";
  const ask: AskStudyJson = async (instruction, data) => {
    const { studyMaterial, batch } = data as { studyMaterial: string; batch: number };
    assert.equal(studyMaterial, source);
    assert(instruction.includes(`Use ${level} difficulty.`));
    const [, count, style] = instruction.match(/exactly (\d+) distinct multiple-choice (situational|identification)/)!;
    styles.push(style);
    return { questions: Array.from({ length: Number(count) }, (_, index) => ({
      prompt: `Fixture ${style} ${batch}.${index}`, choices: ["Stomata", "Roots", "Stems", "Seeds"],
      correctIndex: 0, explanation: "The notes identify stomata as pores regulating gas exchange.",
    })) };
  };
  assert.equal((await buildQuizBank(ask, source, "test", { generationLanguage: "source", generationDifficulty: "hard" })).length, 30);
  level = "VERY HARD";
  const mock = await buildQuizBank(ask, source, "mock", { generationLanguage: "source", generationDifficulty: "easy" });
  assert.equal(mock.length, 50);
  assert.equal(new Set(mock.map(({ prompt }) => prompt)).size, 50);
  assert.deepEqual(styles, ["situational", "identification", "situational", "situational", "identification", "identification"]);
  await assert.rejects(buildQuizBank(async () => ({ questions: [] }), source, "mock"));
});

test("quiz generation keeps valid questions and only asks for the missing slots", async () => {
  const requests: number[] = [];
  let nextQuestion = 0;
  const good = () => ({ prompt: `Question ${++nextQuestion}`, choices: ["A", "B", "C", "D"], correctIndex: 0, explanation: "Supported by the source." });
  const ask: AskStudyJson = async (instruction, _data, responseSchema) => {
    const count = Number(instruction.match(/exactly (\d+) distinct/)?.[1]);
    requests.push(count);
    assert.equal((responseSchema as { properties: { questions: { minItems: number } } }).properties.questions.minItems, count);
    if (requests.length === 1) {
      const first = good();
      return { questions: [first, first, { ...good(), correctIndex: 8 }, good()] };
    }
    return { questions: Array.from({ length: count }, good) };
  };
  const result = await buildQuizBank(ask, "One complete term and definition.", "mock");
  assert.deepEqual(requests, [15, 13, 15, 10, 10]);
  assert.equal(result.length, 50);
  assert.equal(result[0].prompt, "Question 1");
});

test("PDF extraction preserves page order across batches and PowerPoint joins formatted text runs", async () => {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < 23; page++) pdf.addPage([100 + page, 100]);
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml");
  zip.file("ppt/presentation.xml", "<p:presentation/>");
  zip.file("ppt/slides/slide1.xml", "<a:p><a:r><a:t>Cyto</a:t></a:r><a:r><a:t>plasm</a:t></a:r><a:br/><a:r><a:t>ATP &#x2192; ADP</a:t></a:r></a:p>");
  const extracted = await extractFromUploadedFiles([
    { originalname: "Notes.pdf", buffer: Buffer.from(await pdf.save()) },
    { originalname: "Slides.pptx", buffer: await zip.generateAsync({ type: "nodebuffer" }) },
  ]);
  const batchPages = await Promise.all(extracted.pdfFiles.map(async ({ base64 }) =>
    (await PDFDocument.load(base64)).getPages().map(page => page.getWidth())));
  assert.deepEqual(batchPages.map(pages => pages.length), [10, 10, 3]);
  assert.deepEqual(batchPages.flat(), Array.from({ length: 23 }, (_, page) => 100 + page));
  assert.match(extracted.textParts[0], /Cytoplasm\nATP → ADP/);
});

test("PowerPoint slide images are extracted in slide order alongside text", async () => {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml");
  zip.file("ppt/presentation.xml", '<p:presentation><p:sldIdLst><p:sldId id="257" r:id="second"/><p:sldId id="256" r:id="first"/></p:sldIdLst></p:presentation>');
  zip.file("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="first" Type="urn:ooxml/slide" Target="slides/slide1.xml"/><Relationship Id="second" Type="urn:ooxml/slide" Target="slides/slide2.xml"/></Relationships>');
  zip.file("ppt/slides/slide1.xml", "<a:p><a:r><a:t>Summary</a:t></a:r></a:p>");
  zip.file("ppt/slides/slide2.xml", '<a:p><a:r><a:t>Heading</a:t></a:r></a:p><a:blip r:embed="diagram"/>');
  zip.file("ppt/slides/_rels/slide2.xml.rels", '<Relationships><Relationship Id="diagram" Type="urn:ooxml/image" Target="../media/image1.png"/><Relationship Id="unused" Type="urn:ooxml/image" Target="../media/unused.emf"/></Relationships>');
  zip.file("ppt/media/image1.png", Buffer.from("fixture image"));
  const result = await extractFromUploadedFiles([{ originalname: "lesson.pptx", buffer: await zip.generateAsync({ type: "nodebuffer" }) }]);
  assert.match(result.textParts[0], /Slide 1:\nHeading\n\nSlide 2:\nSummary/);
  assert.deepEqual(result.slideImages, [{ name: "lesson.pptx, slide 1", mimeType: "image/png", base64: Buffer.from("fixture image").toString("base64") }]);
});
