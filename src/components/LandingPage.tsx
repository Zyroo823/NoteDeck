import { useEffect, useRef, useState, type TouchEvent } from "react";
import { ArrowDown, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Moon, Pause, Play, RotateCcw, Sun } from "lucide-react";
import "./landing-motion.css";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4547cd] dark:focus-visible:outline-indigo-300";
const primaryLink = `inline-flex items-center justify-center gap-2 rounded-xl bg-[#494bd2] px-5 py-3 font-bold text-white hover:bg-[#3739aa] ${focus}`;
const sectionHeading = "text-2xl font-extrabold tracking-tight";
const bodyText = "text-sm leading-relaxed text-slate-600 dark:text-slate-400";
const footerLink = `inline-flex min-h-11 items-center gap-2 rounded-md font-semibold hover:text-[#3739aa] dark:hover:text-indigo-200 ${focus}`;
const quizOptions = ["Chloroplasts", "Mitochondria", "Ribosomes"];

const features = [
  { id: "generate", title: "Generate from your notes", description: "Paste class notes or upload a PDF, PowerPoint, or Word document. NoteDeck turns the material into a draft set of flashcards and a study guide.", alt: "NoteDeck’s Generate with AI dialog with pasted biology notes and generation options." },
  { id: "flashcards", title: "Review with flashcards", description: "Flip through your study sets, shuffle the cards, and recall each term or definition at your own pace.", alt: "NoteDeck’s flashcard viewer displaying a photosynthesis card." },
  { id: "guides", title: "Study guides", description: "Review the summary, key concepts, and important terms from your material. Edit your guide whenever you need to.", alt: "NoteDeck’s photosynthesis study guide with a summary and key concepts." },
  { id: "practice", title: "Practice tests", description: "Test your understanding with multiple choice, identification, true or false, or a custom mix of questions.", alt: "NoteDeck’s practice test with biology questions and answer choices." },
  { id: "mock", title: "Mock tests", description: "Work through exam-style questions one at a time, with optional answer feedback and background study sounds.", alt: "NoteDeck’s mock test interface with a biology question and progress indicator." },
  { id: "assistant", title: "NoteDeck Assistant", description: "Get help understanding your saved study material or finding your way around NoteDeck.", alt: "NoteDeck Assistant in a conversation explaining photosynthesis." },
  { id: "folders", title: "Organize sets in folders", description: "Group your sets by class, topic, or exam so you can find them again when it’s time to study.", alt: "NoteDeck’s Biology folder showing organized flashcard sets and a study guide." },
  { id: "groups", title: "Study groups", description: "Create a group, invite classmates, and discuss study material together in group chat.", alt: "NoteDeck’s study group chat with a sample discussion about plant biology." },
  { id: "games", title: "Study games", description: "Practice your terms in Match or put your knowledge to use in the Study Sprint game.", alt: "NoteDeck’s Games page displaying Study Sprint and Match." },
  { id: "leaderboard", title: "Discover community material", description: "Explore publicly shared study sets and discover popular flashcards and tests on the leaderboard.", alt: "NoteDeck’s leaderboard with publicly shared study material and likes." },
];

function FeatureSlideshow({ reduceMotion }: { reduceMotion: boolean }) {
  const [slide, setSlide] = useState({ active: 0, requested: 0, cycle: 0, loaded: [] as number[] });
  const [playing, setPlaying] = useState(!reduceMotion);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  const sectionRef = useRef<HTMLElement>(null);
  const touchStart = useRef<{ id: number; x: number; y: number; swipe: boolean } | null>(null);
  const active = slide.active;
  const next = (active + 1) % features.length;
  const running = playing && inView && tabVisible && !hovered && !keyboardFocused && !touching &&
    slide.requested === active && slide.loaded.includes(active);
  const control = `landing-carousel-control grid size-11 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-[#141926] dark:text-slate-200 ${focus}`;

  useEffect(() => {
    if (!sectionRef.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.intersectionRatio >= 0.15), { threshold: 0.15 });
    observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => setTabVisible(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => { if (reduceMotion) setPlaying(false); }, [reduceMotion]);

  function selectFeature(target: number | ((index: number) => number), expectedCycle?: number) {
    setSlide((current) => {
      if (expectedCycle !== undefined && current.cycle !== expectedCycle) return current;
      const requested = typeof target === "number" ? target : target(current.requested);
      return {
        ...current, requested, cycle: current.cycle + 1,
        active: current.loaded.includes(requested) ? requested : current.active,
      };
    });
  }

  function imageReady(index: number) {
    setSlide((current) => current.loaded.includes(index) ? current : {
      ...current, loaded: [...current.loaded, index],
      active: current.requested === index ? index : current.active,
    });
  }

  function move(direction: number) {
    selectFeature((index) => (index + direction + features.length) % features.length);
  }

  function startTouch(event: TouchEvent<HTMLElement>) {
    setKeyboardFocused(false);
    setHovered(false);
    setTouching(true);
    if (touchStart.current) {
      touchStart.current.swipe = false;
      return;
    }
    const touch = event.changedTouches[0];
    touchStart.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY, swipe: event.touches.length === 1 && !(event.target instanceof Element && event.target.closest("button")) };
  }

  function endTouch(event: TouchEvent<HTMLElement>, cancelled = false) {
    if (event.touches.length) return;
    const start = touchStart.current;
    touchStart.current = null;
    setTouching(false);
    const touch = Array.from(event.changedTouches).find((item) => item.identifier === start?.id);
    if (cancelled || !start?.swipe || !touch) return;
    const x = touch.clientX - start.x;
    const y = touch.clientY - start.y;
    if (Math.abs(x) >= 40 && Math.abs(x) > Math.abs(y)) move(x < 0 ? 1 : -1);
  }

  return (
    <section ref={sectionRef} id="features" data-reveal aria-labelledby="features-heading" aria-describedby="features-keyboard-help" aria-roledescription="carousel"
      tabIndex={0} data-playing={running} className={`landing-feature-carousel scroll-mt-6 border-t border-slate-200 py-10 sm:py-14 dark:border-slate-800 ${focus}`}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }} onPointerLeave={(event) => { if (event.pointerType === "mouse") setHovered(false); }}
      onPointerDown={() => setKeyboardFocused(false)} onTouchStart={startTouch} onTouchEnd={endTouch} onTouchCancel={(event) => endTouch(event, true)}
      onFocus={(event) => setKeyboardFocused(event.target.matches(":focus-visible"))}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocused(false); }}
      onKeyDown={(event) => {
        setKeyboardFocused(true);
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        } else if (event.key === " " && !(event.target instanceof HTMLButtonElement)) {
          event.preventDefault();
          setPlaying((value) => !value);
        }
      }}>
      <h2 id="features-heading" className={`landing-reveal-heading ${sectionHeading}`}>Features</h2>
      <p id="features-keyboard-help" className="sr-only">Use the left and right arrow keys to change features. Press Space while the carousel is focused to play or pause.</p>
      <p className="sr-only" aria-live={running ? "off" : "polite"} aria-atomic="true">{features[active].title}, feature {active + 1} of {features.length}</p>
      <div className="landing-feature-layout landing-reveal-item mt-6">
        <div className="landing-feature-media min-w-0">
          <div className="landing-feature-stage overflow-hidden rounded-2xl border border-slate-800 bg-[#0B0E17]">
            {features.map((feature, index) => {
              const selected = index === active;
              const loadImage = selected || index === slide.requested || slide.loaded.includes(index) || (slide.requested === active && index === next);
              return (
                <div key={feature.id} data-active={selected} aria-hidden={!selected} className="landing-feature-image">
                  {loadImage && (
                    <picture>
                      <source media="(max-width: 767px)" type="image/webp" srcSet={`/features/${feature.id}-mobile-384.webp 384w, /features/${feature.id}-mobile-768.webp 768w`} sizes="calc(100vw - 32px)" />
                      <source type="image/webp" srcSet={`/features/${feature.id}-640.webp 640w, /features/${feature.id}-1280.webp 1280w`} sizes="(min-width: 1280px) 780px, (min-width: 768px) 61vw, calc(100vw - 32px)" />
                      <img src={`/features/${feature.id}.jpg`} alt={feature.alt} width="1280" height="800" loading={index < 2 ? "eager" : "lazy"}
                        decoding="async" draggable={false} onLoad={() => imageReady(index)} onError={() => imageReady(index)} className="block h-full w-full max-w-full object-contain" />
                    </picture>
                  )}
                </div>
              );
            })}
          </div>
          <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            {/* The progress animation is also the slideshow's only clock. */}
            <div key={slide.cycle} className="landing-feature-progress h-full rounded-full bg-[#494bd2] dark:bg-indigo-300"
              onAnimationEnd={() => selectFeature((index) => (index + 1) % features.length, slide.cycle)} />
          </div>
        </div>
        <div className="min-w-0">
          <div className="landing-feature-copy-stack grid">
            {features.map((feature, index) => (
              <article key={feature.id} data-active={index === active} aria-hidden={index !== active} aria-roledescription="slide" aria-label={`${index + 1} of ${features.length}`} className="landing-feature-copy min-w-0">
                <h3 className="font-extrabold tracking-tight">{feature.title}</h3>
                <p className="mt-3 text-slate-600 dark:text-slate-400">{feature.description}</p>
              </article>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2" role="group" aria-label="Slideshow controls">
            <button type="button" className={control} aria-label="Previous feature" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" className="size-5" /></button>
            <span className="min-w-12 text-center text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-400" aria-hidden="true">{active + 1} / {features.length}</span>
            <button type="button" className={control} aria-label="Next feature" onClick={() => move(1)}><ChevronRight aria-hidden="true" className="size-5" /></button>
            <button type="button" className={control} onClick={() => setPlaying((value) => !value)} aria-label={playing ? "Pause slideshow" : "Play slideshow"}>
              {playing ? <Pause aria-hidden="true" className="size-4" /> : <Play aria-hidden="true" className="size-4" />}
            </button>
          </div>
          <div className="landing-feature-dots mt-3 grid gap-2" role="group" aria-label="Choose a feature">
            {features.map((feature, index) => (
              <button key={feature.id} type="button" aria-label={`Show feature ${index + 1}: ${feature.title}`} aria-current={index === active ? "true" : undefined}
                className={`landing-carousel-dot grid size-11 place-items-center rounded-lg ${focus}`} onClick={() => selectFeature(index)}>
                <span aria-hidden="true" className="landing-carousel-dot-mark bg-slate-400 dark:bg-slate-500" />
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">NoteDeck screenshots with sample content.</p>
    </section>
  );
}

const studySteps = [
  { title: "Add your notes", description: "Paste your notes or upload your class slides or readings." },
  { title: "Review the draft", description: "Check the generated cards against your notes and edit them before saving." },
  { title: "Study your set", description: "Flip through the cards, read your study guide, or take a practice quiz." },
];

const questions = [
  { question: "Can I try NoteDeck without an account?", answer: <>Yes. You can flip a sample flashcard, read a sample study guide, and answer a practice question above. Create an account to save your own sets.</> },
  { question: "What can I upload?", answer: <>Upload up to two PDF, PowerPoint (.pptx), or Word (.docx) files at a time. Each file can be up to 25 MB. You can also paste text directly.</> },
  { question: "Can I make flashcards myself?", answer: <>Yes. Create a flashcard set and enter your own terms and definitions.</> },
  { question: "Can I edit what AI generates?", answer: <>Yes. You can edit the generated flashcards and the study guide summary in the preview before saving.</> },
  {
    question: "What happens to the notes I submit?",
    answer: <>When you generate with AI, NoteDeck sends the material you submit to Google Gemini. When you save the set, NoteDeck keeps the extracted text with your study material. Read the <a href="/privacy" className={`rounded-sm font-semibold text-indigo-700 underline underline-offset-2 dark:text-indigo-300 ${focus}`}>Privacy Policy</a> for details.</>,
  },
];

const contacts = [
  { label: "johnmaraledon823@gmail.com", icon: "gmail", href: "mailto:johnmaraledon823@gmail.com", external: false },
  { label: "Facebook", icon: "facebook", href: "https://www.facebook.com/john.mar.aledon.2024", external: true },
  { label: "GitHub", icon: "github", href: "https://github.com/Zyroo823", external: true },
];

const definition = "How plants use light to make sugar from water and carbon dioxide.";

function FlashcardSample() {
  const [flipped, setFlipped] = useState(false);

  const face = "landing-flashcard-face flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border border-[#d4c8f1] bg-white px-4 py-5 text-center shadow-[0_4px_0_#d4c8f1] dark:border-indigo-400/25 dark:bg-[#0B0E17] dark:shadow-[0_4px_0_#282542]";
  const caption = "text-xs font-bold text-[#585075] dark:text-indigo-200";
  return (
    <div>
      <button type="button" aria-pressed={flipped}
        aria-label={`Photosynthesis flashcard. ${flipped ? definition + " Show term." : "Flip to show definition."}`}
        onClick={() => setFlipped((value) => !value)} className={`landing-flashcard block w-full rounded-xl ${focus}`}>
        <span className="landing-flashcard-inner" aria-hidden="true">
          <span className={face}>
            <span className={caption}>Biology · Sample card</span>
            <span className="text-xl font-extrabold">Photosynthesis</span>
            <span className={`flex items-center gap-1.5 ${caption}`}><RotateCcw className="size-3.5" /> Flip card</span>
          </span>
          <span className={`${face} landing-flashcard-back`}>
            <span className={caption}>Definition</span>
            <span className="text-base font-bold leading-snug">{definition}</span>
            <span className={`flex items-center gap-1.5 ${caption}`}><RotateCcw className="size-3.5" /> Show term</span>
          </span>
        </span>
      </button>
    </div>
  );
}

function QuizSample() {
  const [answer, setAnswer] = useState<string | null>(null);
  return (
    <div className="landing-theme-surface min-h-40 rounded-xl border border-[#efcca8] bg-white p-4 dark:border-amber-300/20 dark:bg-[#0B0E17]">
      <p className="text-sm font-bold">Where does photosynthesis happen?</p>
      <div className="landing-quiz-options mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Sample quiz answers">
        {quizOptions.map((option) => (
          <button key={option} type="button" aria-pressed={answer === option} onClick={() => setAnswer(option)}
            className={`landing-quiz-option rounded-md border px-2.5 py-1.5 text-xs font-semibold ${focus} ${
              answer === option
                ? option === quizOptions[0]
                  ? "border-[#357953] bg-[#dff3e8] dark:border-emerald-500/60 dark:bg-emerald-950 dark:text-emerald-200"
                  : "border-[#aa573e] bg-[#fce4db] dark:border-red-400/60 dark:bg-red-950 dark:text-red-200"
                : "border-[#dfd5cb] hover:bg-[#fff5e9] dark:border-slate-700 dark:hover:bg-[#1C2336]"
            }`}>
            {option}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-2 min-h-4 text-xs font-medium text-[#5f4e42] dark:text-amber-100/85">
        {answer === null ? "Pick an answer" : answer === quizOptions[0] ? "Correct. Chloroplasts capture light." : "Try another answer."}
      </p>
    </div>
  );
}

interface LandingPageProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  reduceMotion: boolean;
}

export function LandingPage({ theme, onToggleTheme, reduceMotion }: LandingPageProps) {
  const themeAction = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  const pageRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (!pageRef.current || !heroRef.current || !window.IntersectionObserver) return;
    const reveal = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.intersectionRatio < 0.15) continue;
        entry.target.setAttribute("data-revealed", "true");
        reveal.unobserve(entry.target);
      }
    }, { threshold: 0.15 });
    pageRef.current.querySelectorAll("[data-reveal]").forEach((section) => reveal.observe(section));
    const header = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting && entry.boundingClientRect.top < 0), { rootMargin: "-68px 0px 0px 0px" });
    header.observe(heroRef.current);
    return () => { reveal.disconnect(); header.disconnect(); };
  }, []);

  return (
    <div ref={pageRef} data-reduced-motion={reduceMotion} className="landing-page min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0E17] dark:text-slate-100">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-slate-900 focus:shadow-lg">
        Skip to content
      </a>
      <header data-scrolled={scrolled} className="landing-header sticky top-0 z-30 border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-[#0B0E17]">
        <nav aria-label="Main navigation" className="mx-auto flex min-h-17 max-w-7xl items-center gap-2 px-3 sm:gap-8 sm:px-8">
          <a href="/" className={`flex items-center gap-2.5 rounded-md text-lg font-extrabold tracking-tight ${focus}`}>
            <img src="/favicon.svg" width="32" height="32" alt="" />
            NoteDeck
          </a>
          <a href="#study-tools" className={`hidden rounded-md text-sm font-semibold text-slate-600 hover:text-[#3739aa] sm:inline dark:text-slate-300 dark:hover:text-indigo-200 ${focus}`}>Study tools</a>
          <a href="#features" className={`hidden rounded-md text-sm font-semibold text-slate-600 hover:text-[#3739aa] md:inline dark:text-slate-300 dark:hover:text-indigo-200 ${focus}`}>Features</a>
          <div className="ml-auto flex items-center gap-2 whitespace-nowrap sm:gap-5">
            <button type="button" onClick={onToggleTheme} aria-label={themeAction} title={themeAction}
              className={`landing-theme-toggle grid size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-[#1C2336] ${focus}`}>
              <Sun aria-hidden="true" className="landing-sun size-5" />
              <Moon aria-hidden="true" className="landing-moon size-5" />
            </button>
            <a href="/login" className={`rounded-md text-sm font-bold hover:text-[#3739aa] dark:hover:text-indigo-200 ${focus}`}>Log in</a>
            <a href="/signup" className={`${primaryLink} max-sm:px-3 text-sm`}>Sign up</a>
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-5 sm:px-8 focus-visible:outline-none">
        <section ref={heroRef} aria-labelledby="landing-title" className="mx-auto max-w-3xl pb-12 pt-12 text-center sm:pb-16 sm:pt-20">
          <div>
            <h1 id="landing-title" className="text-[clamp(2.1rem,4.3vw,4rem)] leading-[1.07] font-extrabold tracking-[-0.055em] sm:text-[clamp(3rem,4.3vw,4rem)]">
              <span className="landing-intro block">Turn your notes into</span>{" "}<span className="landing-intro landing-delay-1 block">better study sessions.</span>
            </h1>
            <p className="landing-intro landing-delay-2 mx-auto mt-5 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-400">
              Start with your class notes or slides. Make flashcards, review the key ideas, and quiz yourself before the exam.
            </p>
            <div className="landing-intro landing-delay-4 mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
              <a href="/signup" className={primaryLink}>Get started <ArrowRight aria-hidden="true" className="size-4" /></a>
              <a href="#study-tools" className={`inline-flex items-center gap-1.5 rounded-md py-2 text-sm font-bold hover:text-[#3739aa] dark:hover:text-indigo-200 ${focus}`}>Try the samples <ArrowDown aria-hidden="true" className="size-4" /></a>
            </div>
          </div>
        </section>

        <section id="study-tools" aria-labelledby="study-tools-heading" className="scroll-mt-6 pb-14">
          <h2 id="study-tools-heading" className="mb-3 text-lg font-extrabold tracking-tight">Study tools</h2>
          <div className="grid gap-4 lg:grid-cols-3">
            <article className="landing-tool">
              <div className="landing-tool-surface landing-theme-surface flex h-full flex-col rounded-2xl bg-[#eee6fb] p-5 sm:p-6 dark:bg-[#1c1930]">
                <h3 className="text-xl font-extrabold tracking-tight">Flashcards</h3>
                <p className="mb-5 mt-1 text-sm text-[#514768] dark:text-indigo-200">Recall a term, then flip to check it.</p>
                <FlashcardSample />
              </div>
            </article>
            <article className="landing-tool">
              <div className="landing-tool-surface landing-theme-surface flex h-full flex-col rounded-2xl bg-[#e2efeb] p-5 sm:p-6 dark:bg-[#132624]">
                <h3 className="text-xl font-extrabold tracking-tight">Study guides</h3>
                <p className="mb-5 mt-1 text-sm text-[#415954] dark:text-teal-100/85">Review the main ideas from your material.</p>
                <div className="landing-theme-surface min-h-40 rounded-xl border border-[#bfd6cb] bg-white p-4 dark:border-teal-300/20 dark:bg-[#0B0E17]">
                  <p className="text-xs font-bold text-[#486760] dark:text-teal-200">Biology · Sample guide</p>
                  <p className="mb-2 mt-1 text-base font-extrabold">How plants make food</p>
                  <ul className="landing-guide list-disc space-y-1 pl-4 text-sm leading-snug text-[#455750] dark:text-slate-300">
                    <li>Chlorophyll absorbs light.</li>
                    <li>Plants use water and carbon dioxide to make sugar.</li>
                    <li>Oxygen is released.</li>
                  </ul>
                </div>
              </div>
            </article>
            <article className="landing-tool">
              <div className="landing-tool-surface landing-theme-surface flex h-full flex-col rounded-2xl bg-[#fbead7] p-5 sm:p-6 dark:bg-[#2b221d]">
                <h3 className="text-xl font-extrabold tracking-tight">Practice quizzes</h3>
                <p className="mb-5 mt-1 text-sm text-[#68513e] dark:text-amber-100/85">Test yourself with multiple choice questions.</p>
                <QuizSample />
              </div>
            </article>
          </div>
        </section>

        <FeatureSlideshow reduceMotion={reduceMotion} />

        <section data-reveal aria-labelledby="study-steps-heading" className="landing-theme-surface rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-[#141926]">
          <h2 id="study-steps-heading" className={`landing-reveal-heading ${sectionHeading}`}>How it works</h2>
          <ol className="landing-steps mt-5 grid list-none gap-5 sm:grid-cols-3 sm:gap-6" role="list">
            {studySteps.map(({ title, description }, index) => (
              <li key={title} className="landing-step landing-reveal-item flex items-start gap-3 sm:flex-col">
                <span aria-hidden="true" className="landing-step-number grid size-7 shrink-0 place-items-center rounded-md bg-indigo-50 text-xs font-bold text-indigo-700 dark:bg-[#282f4c] dark:text-indigo-200">
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-sm font-bold">{title}</h3>
                  <p className={`mt-1 ${bodyText}`}>{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="faq" aria-labelledby="faq-heading" className="grid gap-4 py-10 sm:py-14 lg:grid-cols-[1fr_2fr] lg:gap-8">
          <h2 id="faq-heading" className={sectionHeading}>Frequently asked questions</h2>
          <div className="divide-y divide-slate-200 border-y border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {questions.map(({ question, answer }) => (
              <details key={question} className="landing-faq group">
                <summary className={`flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-3 text-sm font-bold hover:text-[#3739aa] dark:hover:text-indigo-200 [&::-webkit-details-marker]:hidden ${focus}`}>
                  {question}
                  <ChevronDown aria-hidden="true" className="landing-chevron size-4 shrink-0 text-slate-500 group-open:rotate-180 dark:text-slate-400" />
                </summary>
                <div className="landing-faq-answer"><p className={`max-w-prose pb-4 pr-6 ${bodyText}`}>{answer}</p></div>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-6 text-sm sm:px-8 md:flex-row md:items-start md:justify-between">
          <div>
            <a href="/" className={`${footerLink} font-extrabold tracking-tight`}>
              <img src="/favicon.svg" alt="" width="28" height="28" className="size-7 shrink-0" />
              NoteDeck
            </a>
            <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-4 text-slate-600 dark:text-slate-400">
              <a href="/privacy" className={footerLink}>Privacy</a>
              <a href="/terms" className={footerLink}>Terms</a>
              <a href="/cookies" className={footerLink}>Cookies</a>
              <a href="/login" className={footerLink}>Log in</a>
            </nav>
          </div>
          <section aria-labelledby="contact-heading">
            <h2 id="contact-heading" className="flex min-h-11 items-center font-bold">Contact</h2>
            <ul className="flex flex-wrap gap-x-4 text-slate-600 dark:text-slate-400">
              {contacts.map(({ label, icon, href, external }) => (
                <li key={icon} className={external ? undefined : "max-sm:w-full"}>
                  <a href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined} className={footerLink}>
                    <img src={`/icons/${icon}.svg`} alt="" width="18" height="18" className={`size-4.5 shrink-0 object-contain ${icon === "github" ? "dark:invert" : ""}`} />
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </footer>
    </div>
  );
}
