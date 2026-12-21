import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { FileText, Layers, Loader2, Trash2, UploadCloud, X } from "lucide-react";
import { generationLanguageLabels, generationPreferencesSchema, pastedTextSchema, type AiGenerationOutput, type GenerationPreferences } from "@/src/lib/schemas";
import { validateUploadFiles } from "@/src/lib/studyLogic";
import { StudyCoverageReport, studyTopicHeadings } from "./StudyCoverageReport";

interface GenerateModalProps {
  open: boolean;
  preferences: GenerationPreferences;
  preferencesLoading?: boolean;
  onClose: () => void;
  onSaved: (setId: string) => void;
}

type InputTab = "paste" | "upload" | "gdrive" | "record";

export function GenerateModal({ open, preferences, preferencesLoading = false, onClose, onSaved }: GenerateModalProps) {
  const showPreferencesLoading = useSkeletonLoading(open && preferencesLoading);
  const [tab, setTab] = useState<InputTab>("upload");
  const [pastedText, setPastedText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [generationChoices, setGenerationChoices] = useState<GenerationPreferences | null>(null);
  const generationLanguage = generationChoices?.generationLanguage ?? preferences.generationLanguage;
  const generationDifficulty = generationChoices?.generationDifficulty ?? preferences.generationDifficulty;

  // Job polling state
  const [jobId, setJobId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [stepMessage, setStepMessage] = useState("");

  // Editable preview state before saving
  const [preview, setPreview] = useState<AiGenerationOutput | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const generatedCards = useRef<AiGenerationOutput["cards"]>(undefined);

  useEffect(() => {
    if (!open) {
      setGenerationChoices(null);
      return;
    }
    if (preferencesLoading) return;
    setGenerationChoices((current) => current ?? {
      generationLanguage: preferences.generationLanguage,
      generationDifficulty: preferences.generationDifficulty,
    });
  }, [open, preferencesLoading, preferences.generationLanguage, preferences.generationDifficulty]);

  useEffect(() => {
    if (!open) return;
    function handleEsc(event: KeyboardEvent) {
      if (event.key === "Escape" && !generating && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [open, generating, saving, onClose]);

  useEffect(() => {
    if (!jobId || !generating) return;

    const controller = new AbortController();
    let fetching = false;
    async function refresh() {
      if (fetching || controller.signal.aborted || document.hidden) return;
      fetching = true;
      try {
        const res = await fetch(`/api/generate/${jobId}`, { signal: controller.signal });
        const data = (await res.json()) as {
          job?: {
            status: "pending" | "processing" | "done" | "failed";
            stepMessage: string;
            previewResult: AiGenerationOutput | null;
            resultSetId?: string | null;
            error: string | null;
          };
          error?: string;
        };
        if (controller.signal.aborted) return;
        if (!res.ok || !data.job) {
          setErrorMessage(data.error ?? "Could not check generation progress.");
          setGenerating(false);
          return;
        }
        setStepMessage(data.job.stepMessage);
        if (data.job.status === "done" && data.job.resultSetId) {
          setGenerating(false);
          onSaved(data.job.resultSetId);
        } else if (data.job.status === "done" && data.job.previewResult) {
          generatedCards.current = data.job.previewResult.cards;
          setPreview(data.job.previewResult);
          setGenerating(false);
        } else if (data.job.status === "failed") {
          setErrorMessage(data.job.error ?? "Generation failed. Try different material.");
          setGenerating(false);
        }
      } catch {
        if (controller.signal.aborted) return;
        setErrorMessage("Lost connection while checking generation progress.");
        setGenerating(false);
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 2500);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [jobId, generating, onSaved]);

  if (!open) return null;

  function handleAddFiles(candidateList: FileList | null) {
    if (!candidateList) return;
    setErrorMessage("");
    const merged = [...files, ...Array.from(candidateList)];
    const check = validateUploadFiles(
      merged.map((f) => ({ name: f.name, type: f.type, size: f.size }))
    );
    if (!check.valid) {
      setErrorMessage(check.error ?? "Invalid file selection.");
      return;
    }
    setFiles(merged);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    handleAddFiles(event.dataTransfer.files);
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    handleAddFiles(event.target.files);
    event.target.value = "";
  }

  const pasteValid = pastedTextSchema.safeParse({ text: pastedText }).success;
  const uploadValid =
    files.length > 0 &&
    validateUploadFiles(files.map((f) => ({ name: f.name, type: f.type, size: f.size }))).valid;
  const canGenerate =
    !showPreferencesLoading && !generating && ((tab === "paste" && pasteValid) || (tab === "upload" && uploadValid));

  async function handleGenerate() {
    setErrorMessage("");
    setPreview(null);
    setGenerating(true);
    setStepMessage(tab === "upload" ? "Uploading your file..." : "Reading your notes...");

    try {
      let res: Response;
      const endpoint = `/api/generate?${new URLSearchParams({ generationLanguage, generationDifficulty })}`;
      if (tab === "upload") {
        const formData = new FormData();
        for (const f of files) {
          formData.append("files", f);
        }
        res = await fetch(endpoint, {
          method: "POST",
          body: formData,
        });
      } else {
        res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: pastedText }),
        });
      }

      const data = (await res.json()) as { jobId?: string; error?: string };
      if (!res.ok || !data.jobId) {
        setErrorMessage(data.error ?? "Could not start generation.");
        setGenerating(false);
        return;
      }
      setJobId(data.jobId);
    } catch {
      setErrorMessage("Network error while starting generation.");
      setGenerating(false);
    }
  }

  async function handleSavePreview() {
    if (!preview || !jobId) return;
    setErrorMessage("");
    setSaving(true);
    try {
      const res = await fetch(`/api/generate/${jobId}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: preview.title,
          study_guide: preview.study_guide,
          ...(preview.cards !== generatedCards.current ? { cards: preview.cards } : {}),
        }),
      });
      const data = (await res.json()) as { setId?: string; error?: string };
      if (!res.ok || !data.setId) {
        setErrorMessage(data.error ?? "Could not save generated study material.");
        return;
      }
      setPreview(null);
      setJobId(null);
      setPastedText("");
      setFiles([]);
      onSaved(data.setId);
    } catch {
      setErrorMessage("Network error while saving study material.");
    } finally {
      setSaving(false);
    }
  }

  async function discardPreview() {
    if (!jobId) return;
    setSaving(true);
    setErrorMessage("");
    try {
      const response = await fetch(`/api/generate/${jobId}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        const data = await response.json() as { error?: string };
        throw new Error(data.error ?? "Could not discard the preview.");
      }
      setPreview(null);
      setJobId(null);
    } catch (cause) { setErrorMessage(cause instanceof Error ? cause.message : "Could not discard the preview."); }
    finally { setSaving(false); }
  }

  const topics = studyTopicHeadings(preview?.coverage);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0B0E17]">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-4 sm:px-6 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#5B6CFA]/15 text-[#5B6CFA]">
              <FileText className="h-4 w-4" />
            </span>
            <h2 id="generate-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Generate with AI
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={generating || saving}
            aria-label="Close generation dialog"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#1C2336]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {errorMessage ? (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMessage}
            </div>
          ) : null}

          {generating ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-10 w-10 motion-safe:animate-spin text-[#5B6CFA]" />
              <p className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                {stepMessage || "Generating study materials..."}
              </p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Building flashcards, a study guide, and a Test from your source material.
              </p>
            </div>
          ) : preview ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">Preview and edit before saving</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Adjust the title, flashcards, or study guide before saving. Open the saved set to take its Test.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={discardPreview}
                  disabled={saving}
                  className="min-h-11 rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-semibold disabled:opacity-50 dark:border-slate-700"
                >
                  Start over
                </button>
              </div>

              <div>
                <label htmlFor="preview-title" className="mb-1.5 block text-sm font-semibold">
                  Set &amp; guide title
                </label>
                <input
                  id="preview-title"
                  type="text"
                  value={preview.title}
                  onChange={(e) => setPreview({ ...preview, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm dark:border-slate-700 dark:bg-[#141926]"
                />
              </div>

              <div>
                <label htmlFor="preview-summary" className="mb-1.5 block text-sm font-semibold">
                  Study guide summary
                </label>
                <textarea
                  id="preview-summary"
                  rows={3}
                  value={preview.study_guide.summary}
                  onChange={(e) =>
                    setPreview({
                      ...preview,
                      study_guide: { ...preview.study_guide, summary: e.target.value },
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm dark:border-slate-700 dark:bg-[#141926]"
                />
              </div>

              {preview.coverage && <StudyCoverageReport coverage={preview.coverage} cards={preview.cards} />}
              <div className="space-y-3">
                <h4 className="text-sm font-semibold">
                  Generated flashcards (<span className="font-mono-nums">{preview.cards.length}</span>)
                </h4>
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {preview.cards.map((card, idx) => (
                    <div key={idx}>
                    {card.sourceGroup !== undefined && card.sourceGroup !== preview.cards[idx - 1]?.sourceGroup &&
                      <h5 className="my-2 text-sm font-semibold">{topics.get(card.sourceGroup)}</h5>}
                    <div
                      className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#141926] sm:grid-cols-12"
                    >
                      <input
                        type="text"
                        aria-label={`Generated term ${idx + 1}`}
                        value={card.term}
                        onChange={(e) =>
                          setPreview({
                            ...preview,
                            cards: preview.cards.map((item, i) =>
                              i === idx ? { ...item, term: e.target.value } : item
                            ),
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium dark:border-slate-700 dark:bg-[#0B0E17] sm:col-span-4"
                      />
                      <textarea
                        rows={2}
                        aria-label={`Generated definition ${idx + 1}`}
                        value={card.definition}
                        onChange={(e) =>
                          setPreview({
                            ...preview,
                            cards: preview.cards.map((item, i) =>
                              i === idx ? { ...item, definition: e.target.value } : item
                            ),
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-[#0B0E17] sm:col-span-7"
                      />
                      <button
                        type="button"
                        disabled={preview.cards.length <= 1}
                        onClick={() =>
                          setPreview({
                            ...preview,
                            cards: preview.cards.filter((_, i) => i !== idx),
                          })
                        }
                        aria-label={`Remove generated card ${idx + 1}`}
                        className="flex items-center justify-center rounded-lg p-1.5 text-slate-500 hover:text-red-500 disabled:opacity-30 sm:col-span-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-2xl space-y-6">
              <div className="flex flex-wrap gap-x-4 gap-y-2 border-b border-slate-200 sm:gap-6 dark:border-slate-800" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "paste"}
                  onClick={() => {
                    setTab("paste");
                    setErrorMessage("");
                  }}
                  className={`border-b-2 pb-3 text-sm font-semibold whitespace-nowrap transition ${
                    tab === "paste"
                      ? "border-[#5B6CFA] text-slate-900 dark:text-white"
                      : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  Paste text
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "upload"}
                  onClick={() => {
                    setTab("upload");
                    setErrorMessage("");
                  }}
                  className={`border-b-2 pb-3 text-sm font-semibold whitespace-nowrap transition ${
                    tab === "upload"
                      ? "border-[#5B6CFA] text-slate-900 dark:text-white"
                      : "border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  Upload files
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "gdrive"}
                  onClick={() => setTab("gdrive")}
                  className={`border-b-2 pb-3 text-sm font-medium whitespace-nowrap transition ${
                    tab === "gdrive"
                      ? "border-[#5B6CFA] text-slate-900 dark:text-white"
                      : "border-transparent text-slate-600 dark:text-slate-400"
                  }`}
                >
                  Google Drive <span className="ml-1 text-xs">(Coming soon)</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "record"}
                  onClick={() => setTab("record")}
                  className={`border-b-2 pb-3 text-sm font-medium whitespace-nowrap transition ${
                    tab === "record"
                      ? "border-[#5B6CFA] text-slate-900 dark:text-white"
                      : "border-transparent text-slate-600 dark:text-slate-400"
                  }`}
                >
                  Record lecture <span className="ml-1 text-xs">(Coming soon)</span>
                </button>
              </div>

              {(tab === "paste" || tab === "upload") && (showPreferencesLoading ? <GenerationOptionsSkeleton /> : (
                <fieldset className="grid gap-3 sm:grid-cols-2">
                  <legend className="mb-2 text-sm font-semibold">Generation options</legend>
                  <label className="block text-sm font-medium">Output language
                    <select value={generationLanguage}
                      className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-[#141926]"
                      onChange={(event) => {
                        const language = generationPreferencesSchema.shape.generationLanguage.safeParse(event.target.value);
                        if (language.success) setGenerationChoices({ generationLanguage: language.data, generationDifficulty });
                      }}>
                      {Object.entries(generationLanguageLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-medium">Flashcard difficulty
                    <select value={generationDifficulty}
                      className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-[#141926]"
                      onChange={(event) => {
                        const difficulty = generationPreferencesSchema.shape.generationDifficulty.safeParse(event.target.value);
                        if (difficulty.success) setGenerationChoices({ generationLanguage, generationDifficulty: difficulty.data });
                      }}>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </label>
                </fieldset>
              ))}
              {tab === "paste" ? (
                <div>
                  <label htmlFor="paste-notes-area" className="sr-only">
                    Paste your lecture notes or textbook excerpt
                  </label>
                  <textarea
                    id="paste-notes-area"
                    rows={8}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Paste your lecture notes, reading excerpt, or outline here (at least 30 characters)..."
                    className="w-full rounded-2xl border border-slate-300 bg-white p-4 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] dark:border-slate-700 dark:bg-[#141926] dark:text-slate-100"
                  />
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Minimum 30 characters</span>
                    <span className="font-mono-nums">{pastedText.length} / 50,000</span>
                  </div>
                </div>
              ) : tab === "upload" ? (
                <div className="space-y-4">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={handleDrop}
                    className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${
                      dragging
                        ? "border-[#5B6CFA] bg-[#5B6CFA]/10"
                        : "border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-[#141926]"
                    }`}
                  >
                    <UploadCloud className="h-10 w-10 text-[#5B6CFA]" />
                    <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                      Drag and drop notes, readings, lecture slides, etc.
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Upload up to 2 PDF, PowerPoint, or Word files, each up to 25 MB.
                    </p>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.pptx,.docx"
                      multiple
                      onChange={handleFileInputChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-5 rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1C2336] dark:text-white dark:hover:bg-slate-700"
                    >
                      Browse files
                    </button>
                  </div>

                  {files.length > 0 ? (
                    <div className="space-y-2">
                      {files.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm dark:border-slate-800 dark:bg-[#141926]"
                        >
                          <span className="truncate font-medium">{file.name}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono-nums text-xs text-slate-600 dark:text-slate-400">
                              {(file.size / 1024).toFixed(0)} KB
                            </span>
                            <button
                              type="button"
                              onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label={`Remove ${file.name}`}
                              className="text-slate-500 hover:text-red-500"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center dark:border-slate-800 dark:bg-[#141926]">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tab === "gdrive" ? "Google Drive import" : "Lecture audio recording"} is not available yet.
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Switch to Paste text or Upload files to generate flashcards and a study guide now.
                  </p>
                </div>
              )}

              <div className="space-y-3 pt-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">What you&apos;ll get</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#141926]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#5B6CFA]/15 text-[#5B6CFA]">
                      <Layers className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold">Flashcards</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Memorize key terms &amp; definitions
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#141926]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#2DD4BF]/15 text-[#2DD4BF]">
                      <FileText className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold">Study guide</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Summary, concepts &amp; key terms
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            AI may provide incorrect content. Do not enter personal data.
          </p>

          {preview ? (
            <button
              type="button"
              onClick={handleSavePreview}
              disabled={saving}
              className="rounded-full bg-[#494bd2] px-6 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition hover:bg-[#4B5CE8] disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save to Library"}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={!canGenerate}
              className="rounded-full bg-[#494bd2] px-6 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition hover:bg-[#4B5CE8] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {generating ? "Generating…" : "Generate with AI"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function GenerationOptionsSkeleton() {
  return <SkeletonFrame label="Loading generation options">
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-semibold">Generation options</legend>
      <div className="text-sm font-medium">Output language<Skeleton variant="rect" className="mt-1 h-[52px] w-full" /></div>
      <div className="text-sm font-medium">Flashcard difficulty<Skeleton variant="rect" className="mt-1 h-[52px] w-full" /></div>
    </fieldset>
  </SkeletonFrame>;
}
