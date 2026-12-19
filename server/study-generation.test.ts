import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { extractFromUploadedFiles } from "./extract";
import { captureStudySource } from "./ai";
import { saveGeneratedResultSchema } from "../src/lib/schemas";
import { addGeneratedCard, buildQuizBank, buildStudyMaterials, collectDocumentCards, collectSourceCards, sourceSections, type AskStudyJson } from "./study-generation";

test("technical duplicate filtering preserves operators, methods and distinct commands while merging directive aliases", () => {
  const cards = new Map<string, { term: string; definition: string }>();
  for (const term of ["WHERE", "where()", "C++", "C#", "@extends", "@extends()", "@extends directive", "Student::all", "Student::all()", "php artisan migrate", "php artisan migrate:fresh"]) {
    addGeneratedCard(cards, { term, definition: `Describes the use of ${term} in a supported example.` });
  }
  assert.equal(cards.size, 8);
  assert([...cards.values()].some(card => card.term === "where()"));
  assert([...cards.values()].some(card => card.term === "WHERE"));
});

test("a missed descriptive table row is recovered and source-proven aliases are merged", async () => {
  const result = await collectDocumentCards(async (_instruction, data) => {
    const { units, inventory } = data as { units: { number: number; text: string }[]; inventory?: unknown };
    return { units: units.map(({ number }) => ({ number, topic: "Study material", unexplained: [], cards: inventory ? [] : number === 1 ? [
      { term: "WHERE", definition: "Filters records based on a condition.", evidence: "WHERE filters records" },
      { term: "Blade", definition: "Laravel's templating engine.", evidence: "Blade is Laravel's built-in templating engine" },
      { term: "Blade templating engine", definition: "Laravel's built-in templating engine.", evidence: "Blade is Laravel's built-in templating engine" },
    ] : [] })) };
  }, [{ name: "Lecture", kind: "slide", units: [
    { number: 1, text: "WHERE filters records based on a condition.\nBlade is Laravel's built-in templating engine." },
    { number: 2, text: "Query Builder Functions\nFunction | Description\nwhere() | Filters records based on a condition.\ncount() | Counts the number of records." },
  ] }], "Extract all explained concepts.");
  assert.equal(result.cards.length, 4);
  assert(result.cards.some(card => card.term === "Query Builder where()"));
  assert(result.cards.some(card => card.term === "count()"));
  assert.equal(result.coverage.recoveredFromSource, 2);
  assert.equal(result.coverage.files[0].groups.reduce((n, group) => n + group.cards, 0), 4);
});

test("final verification preserves three where contexts and recovers missing commands", async () => {
  const units = [
    { number: 1, text: "SQL Filtering and Sorting\nWHERE\nFilters records based on a condition." },
    { number: 2, text: "Query Builder Functions\nFunction | Description\nwhere() | Filters records based on a condition." },
    { number: 3, text: "Route Constraints\nRoute::get('/students/{id}')->where('id', '[0-9]+');\nThe where() method defines the allowed pattern using a regular expression." },
    { number: 4, text: "Test the connection using Tinker:\nphp artisan tinker" },
  ];
  let finalChecks = 0;
  const result = await collectDocumentCards(async (instruction, input) => {
    const data = input as { units: typeof units; inventory?: unknown };
    const final = instruction.includes("Final targeted coverage check");
    if (final) finalChecks++;
    return { units: data.units.map(unit => ({ number: unit.number, topic: `Topic ${unit.number}`, unexplained: [], cards: final && unit.number === 4 ? [{ term: "php artisan tinker", definition: "Starts Tinker to test the connection.", evidence: "Test the connection using Tinker:" }] : data.inventory ? [] : unit.number === 1 ? [{ term: "WHERE", definition: "Filters records based on a condition.", evidence: "Filters records based on a condition." }] : unit.number === 3 ? [{ term: "where", definition: "Restricts a route parameter using a regular expression.", evidence: "The where() method defines the allowed pattern using a regular expression." }] : [] })) };
  }, [{ name: "Lecture", kind: "slide", units }], "Extract all explained concepts.");
  assert.equal(finalChecks, 1);
  assert.deepEqual(result.cards.map(card => card.term), ["SQL WHERE", "Query Builder where()", "Route constraint where()", "php artisan tinker"]);
  assert(result.coverage.files[0].skipped?.some(card => card.reason === "unverified source concept"));
  assert(!result.coverage.files[0].skipped?.some(card => card.term === "php artisan tinker"));
});

test("source recovery retains explicit definitions and distinguishes HTTP and SQL terms", async () => {
  const units = [
    { number: 1, text: "SQL commands\nCommand | Purpose\nDELETE | Remove records" },
    { number: 2, text: "HTTP Methods\nMethod | Purpose\nDELETE | Delete data" },
    { number: 3, text: "Node.js allows JavaScript tooling outside the browser, while npm manages JavaScript packages.\nViews are commonly stored inside:" },
    { number: 4, text: "Common Query Builder Functions\nFunction | Description\nwhere() | Filters records based on a condition." },
  ];
  const result = await collectDocumentCards(async (_instruction, data) => {
    const input = data as { units: typeof units; inventory?: unknown };
    return { units: input.units.map(unit => ({ number: unit.number, topic: "Technical concepts", unexplained: [],
      cards: input.inventory || unit.number === 3 ? [] : [{ term: unit.number === 4 ? "Query Builder where()" : "DELETE", definition: unit.number === 4 ? "Filters records." : "Removes data.", evidence: unit.text.split("\n").at(-1) }],
    })) };
  }, [{ name: "Lecture", kind: "slide", units }], "Extract all explained concepts.");
  assert.deepEqual(result.cards.map(card => card.term), ["SQL DELETE", "HTTP DELETE", "Node.js", "npm", "Query Builder where()"]);
  assert.equal(result.coverage.recoveredFromSource, 2);
});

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
  const card = { term: "Stomata", definition: "Pores that regulate gas exchange in leaves." };
  const source = `${card.term}: ${card.definition}`;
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
  assert.equal((await buildQuizBank(ask, [card], "test",
    { generationLanguage: "source", generationDifficulty: "hard" })).length, 1);
  level = "VERY HARD";
  const mock = await buildQuizBank(ask, source, "mock", { generationLanguage: "source", generationDifficulty: "easy" });
  assert.equal(mock.length, 50);
  assert.equal(new Set(mock.map(({ prompt }) => prompt)).size, 50);
  assert.deepEqual(styles, ["situational", "situational", "situational", "identification", "identification"]);
  for (const type of ["identification", "situational"] as const) {
    styles.length = 0;
    const bank = await buildQuizBank(ask, source, "mock", undefined, type);
    assert.equal(bank.length, 50);
    assert.deepEqual(styles, [type, type, type, type]);
  }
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
  for (let page = 0; page < 83; page++) pdf.addPage([100 + page, 100]);
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml");
  zip.file("ppt/presentation.xml", "<p:presentation/>");
  zip.file("ppt/slides/slide1.xml", "<a:p><a:r><a:t>Cyto</a:t></a:r><a:r><a:t>plasm</a:t></a:r><a:br/><a:r><a:t>ATP &#x2192; ADP</a:t></a:r></a:p>");
  const extracted = await extractFromUploadedFiles([
    { originalname: "Notes.pdf", buffer: Buffer.from(await pdf.save()) },
    { originalname: "Slides.pptx", buffer: await zip.generateAsync({ type: "nodebuffer" }) },
  ]);
  const [pdfSource, pptSource] = extracted.documents!;
  assert.equal(pdfSource.kind, "page");
  assert.equal(pptSource.kind, "slide");
  const batchPages = await Promise.all(pdfSource.batches.map(async ({ base64 }) =>
    (await PDFDocument.load(base64)).getPages().map(page => page.getWidth())));
  assert.deepEqual(batchPages.map(pages => pages.length), [...Array(8).fill(10), 3]);
  assert.deepEqual(batchPages.flat(), Array.from({ length: 83 }, (_, page) => 100 + page));
  assert.deepEqual(pdfSource.batches.at(-1) && [pdfSource.batches.at(-1)!.first, pdfSource.batches.at(-1)!.last], [81, 83]);
  assert.match(pptSource.slides[0].text, /Cytoplasm\nATP → ADP/);
});

test("PowerPoint slide images are extracted in slide order alongside text", async () => {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml");
  zip.file("ppt/presentation.xml", '<p:presentation><p:sldIdLst><p:sldId id="257" r:id="second"/><p:sldId id="256" r:id="first"/></p:sldIdLst></p:presentation>');
  zip.file("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="first" Type="urn:ooxml/slide" Target="slides/slide1.xml"/><Relationship Id="second" Type="urn:ooxml/slide" Target="slides/slide2.xml"/></Relationships>');
  zip.file("ppt/slides/slide1.xml", "<a:p><a:r><a:t>Summary</a:t></a:r></a:p>");
  zip.file("ppt/slides/slide2.xml", '<a:p><a:r><a:t>Heading</a:t></a:r></a:p><a:blip r:embed="diagram"/>');
  zip.file("ppt/slides/_rels/slide2.xml.rels", '<Relationships><Relationship Id="diagram" Type="urn:ooxml/image" Target="../media/image1.png"/><Relationship Id="unused" Type="urn:ooxml/image" Target="../media/unused.emf"/><Relationship Id="notes" Type="urn:ooxml/notesSlide" Target="../notesSlides/notesSlide7.xml"/></Relationships>');
  zip.file("ppt/notesSlides/notesSlide7.xml", "<a:p><a:r><a:t>Speaker-only term</a:t></a:r></a:p>");
  zip.file("ppt/media/image1.png", Buffer.from("fixture image"));
  const result = await extractFromUploadedFiles([{ originalname: "lesson.pptx", buffer: await zip.generateAsync({ type: "nodebuffer" }) }]);
  const [slides] = result.documents!;
  assert.equal(slides.kind, "slide");
  assert.deepEqual(slides.slides.map(({ number, text }) => [number, text]), [
    [1, "Heading\n\nSpeaker notes:\nSpeaker-only term"], [2, "Summary"],
  ]);
  assert.deepEqual(slides.slides[0].images, [{ name: "lesson.pptx, slide 1", mimeType: "image/png", base64: Buffer.from("fixture image").toString("base64") }]);
});

test("Word extracts ordered paragraphs, table cells, and footnotes into coverage sections", async () => {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml");
  zip.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Primary</w:t></w:r><w:r><w:t> key</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Entity</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Object</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>Final paragraph</w:t></w:r></w:p></w:body></w:document>');
  zip.file("word/footnotes.xml", "<w:footnotes><w:p><w:r><w:t>Footnote detail</w:t></w:r></w:p></w:footnotes>");
  const input = await extractFromUploadedFiles([{ originalname: "notes.docx", buffer: await zip.generateAsync({ type: "nodebuffer" }) }]);
  const result = await captureStudySource(input);
  assert.deepEqual(result.documents, [{ name: "notes.docx", kind: "section", units: [
    { number: 1, text: "Primary key\nEntity | Object\nFinal paragraph" }, { number: 2, text: "Footnote detail" },
  ] }]);
});

test("Word extracts referenced images and rejects unsupported drawings instead of dropping them", async () => {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml");
  zip.file("word/document.xml", '<w:document><w:p><w:r><w:t>Image caption</w:t><w:drawing><a:blip r:embed="image1"/></w:drawing></w:r></w:p></w:document>');
  zip.file("word/_rels/document.xml.rels", '<Relationships><Relationship Id="image1" Type="urn:ooxml/image" Target="media/image.png"/></Relationships>');
  zip.file("word/media/image.png", Buffer.from("fixture image"));
  const result = await extractFromUploadedFiles([{ originalname: "notes.docx", buffer: await zip.generateAsync({ type: "nodebuffer" }) }]);
  const document = result.documents![0];
  assert.equal(document.kind, "section");
  assert.deepEqual(document.slides[0].images, [{ name: "notes.docx, section 1", mimeType: "image/png", base64: Buffer.from("fixture image").toString("base64") }]);
  zip.file("word/document.xml", '<w:document><w:p><w:r><w:drawing><c:chart r:id="chart1"/></w:drawing></w:r></w:p></w:document>');
  await assert.rejects(extractFromUploadedFiles([{ originalname: "notes.docx", buffer: await zip.generateAsync({ type: "nodebuffer" }) }]), /contains a chart/);
});

test("Image transcription batches slides and splits an incomplete response without skipping the final slide", async context => {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "image-transcription-test-key";
  context.after(() => { if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey; });
  const requests: number[] = [];
  context.mock.method(globalThis, "fetch", async (_input: string, init?: RequestInit) => {
    const { contents } = JSON.parse(String(init?.body));
    const images = contents[0].parts.filter((part: { inlineData?: unknown }) => part.inlineData);
    requests.push(images.length);
    const pages = images.slice(0, images.length === 3 ? 2 : images.length).map((part: { inlineData: { data: string } }, index: number) => ({ number: index + 1, text: Buffer.from(part.inlineData.data, "base64").toString(), unreadable: false }));
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ pages }) }] } }] });
  });
  const captured = await captureStudySource({ textParts: [], documents: [{ name: "slides.pptx", kind: "slide", slides: [1, 2, 3].map(number => ({ number, text: `Slide ${number}`, images: [{ name: `Slide ${number}`, mimeType: "image/png", base64: Buffer.from(`Image ${number}`).toString("base64") }] })) }] });
  assert.deepEqual(requests, [3, 1, 2]);
  assert.deepEqual(captured.documents?.[0].units.map(unit => unit.text), ["Slide 1\n\nImage 1", "Slide 2\n\nImage 2", "Slide 3\n\nImage 3"]);
});

test("PDF transcription splits a batch that misses a page and keeps the original numbering", async (context) => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.addPage();
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "pdf-transcription-test-key";
  context.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
  const requested: number[][] = [];
  context.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    assert.equal(new URL(input).hostname, "generativelanguage.googleapis.com");
    const { contents } = JSON.parse(String(init?.body));
    const text: string = contents[0].parts.find((part: { text?: string }) => part.text).text;
    const [, first, last] = text.match(/original pages (\d+) through (\d+)/)!;
    requested.push([Number(first), Number(last)]);
    const result = { pages: [{ number: Number(first), text: Number(first) === 1 ? "First term: Definition one." : "", unreadable: false }] };
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(result) }] } }] });
  });
  const input = await extractFromUploadedFiles([{ originalname: "notes.pdf", buffer: Buffer.from(await pdf.save()) }]);
  const captured = await captureStudySource(input);
  assert.deepEqual(requested, [[1, 2], [1, 1], [2, 2]]);
  assert.deepEqual(captured.documents?.[0].units, [
    { number: 1, text: "First term: Definition one." }, { number: 2, text: "" },
  ]);
});

test("document coverage keeps more than 200 terms and reports blank and duplicate-only slides", async () => {
  const units = Array.from({ length: 44 }, (_, index) => ({
    number: index + 1,
    text: Array.from({ length: 5 }, (_, slot) => `Term ${index + 1}.${slot}: Explains example number ${index + 1}.${slot}.`).join("\n"),
  }));
  units.push({ number: 45, text: "" }, { number: 46, text: "Term 1.0: another source detail" });
  const seen: number[] = [];
  const ask: AskStudyJson = async (_instruction, input) => {
    if (!("units" in input)) throw new Error("Companion generation unavailable.");
    const { units, inventory } = input as { units: { number: number; text: string }[]; inventory?: unknown[] };
    assert(units.length <= 10);
    if (!inventory) seen.push(...units.map(({ number }) => number));
    return { units: units.map(({ number, text }) => ({
      number,
      topic: number <= 30 ? "Foundations" : "Examples",
      unexplained: [],
      cards: inventory ? [] : text.split("\n").map(line => {
        const [term, definition] = line.split(": ");
        return { term, evidence: line, definition };
      }),
    })) };
  };
  const { preview } = await buildStudyMaterials(ask, "", { generationLanguage: "source", generationDifficulty: "medium" },
    "Extract study material.", undefined, [{ name: "Entire lecture", kind: "slide", units }]);
  const { cards, coverage } = preview;
  assert(coverage);
  assert.equal(saveGeneratedResultSchema.parse(preview).cards?.length, 220);
  assert.deepEqual(seen, units.filter(unit => unit.text).map(unit => unit.number));
  assert.equal(cards.length, 220);
  assert.equal(cards[0].definition, "Explains example number 1.0.");
  assert.equal(cards.at(-1)?.term, "Term 44.4");
  assert.deepEqual(coverage.files[0].groups, [
    { id: 0, topic: "Foundations", from: 1, to: 30, cards: 150 },
    { id: 1, topic: "Examples", from: 31, to: 46, cards: 70 },
  ]);
  assert.deepEqual(coverage.files[0].noCards, [45]);
  assert.deepEqual(coverage.files[0].duplicatesOnly, [46]);
});

test("document coverage keeps short definitions and related terms and records every rejected candidate", async () => {
  const definition = "Maps database records to PHP objects.";
  const candidates = (pairs: [string, string][]) => pairs.map(([term, definition]) => ({ term, definition, evidence: `${term}: ${definition}`.trim() }));
  const batches = [
    [...candidates([["Eloquent ORM", definition], ["Eloquent", definition],
      ["ELOQUENT ORM!", definition + " It uses PHP classes."], ["Eloquent ORM Model", "Represents a single table in the database."],
      ["TIME", "Time of day"], ["Migration", "Changes the database schema."],
      ["Migration Rollback", "Changes the database schema."], ["Other", "Not defined by a fixed schema."]]),
      { term: "GET", definition: "Retrieve data", evidence: "GET" }],
    candidates([["Overview", ""], ["PDO", "N/A"], ["Laravel", "Named in the SOURCE without an explanation."],
      ["Database Transactions", "Database Transactions."], ["Unknown technique", "Not defined in the notes."]]),
  ];
  const inputs = [...batches, candidates([["DATE", "Date"]])];
  const result = await collectDocumentCards(async (_instruction, data) => {
    const review = data as { inventory?: { weakTerms: string[] }[] };
    if (review.inventory) assert.deepEqual(review.inventory[2].weakTerms, ["DATE"]);
    return { units: inputs.map((cards, index) => ({
      number: index + 1, topic: "Database",
      cards: review.inventory ? index === 2 ? [{ term: "DATE", definition: "Stores a calendar date, such as 2026-11-25.", evidence: "Date | 2026-11-25" }] : [] : cards,
      unexplained: index === 1 ? ["Eloquent", "Acronym"] : index === 2 ? ["JOINs"] : [],
    })) };
  }, [{ name: "Deck", kind: "slide", units: inputs.map((cards, index) => ({
    number: index + 1, text: cards.map(card => card.evidence).join("\n") + (index === 2 ? " | 2026-11-25\nJOINs allow you to retrieve related information from multiple tables." : ""),
  })) }], "Extract explained concepts.");
  assert.deepEqual(result.cards.map(card => card.term), ["ELOQUENT ORM!", "Eloquent", "Eloquent ORM Model", "TIME",
    "Migration", "Migration Rollback", "Other", "GET", "DATE", "JOINs"]);
  assert.equal(result.cards[0].definition, definition + " It uses PHP classes.");
  assert.equal(result.coverage.returnedCards, 16);
  assert.equal(result.coverage.recoveredFromSource, 1);
  const skipped = result.coverage.files[0].skipped!;
  assert.deepEqual(skipped.map(({ term, reason }) => [term, reason]), [
    ["Eloquent ORM", "exact duplicate"], ["Overview", "empty definition"], ["PDO", "placeholder definition"],
    ["Laravel", "placeholder definition"], ["Database Transactions", "definition repeats term"],
    ["Unknown technique", "placeholder definition"], ["Acronym", "no source explanation"], ["DATE", "definition repeats term"],
  ]);
  assert.deepEqual(result.coverage.files[0].noCards, [2]);
  assert.equal(result.coverage.files[0].groups[0].cards, 10);
});
