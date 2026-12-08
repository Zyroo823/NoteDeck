import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause } from "lucide-react";
import { advanceSprint, type SprintRun } from "../../lib/sprint/run";
import { physics, type FrameInput, type SprintAction } from "../../lib/sprint/physics";
import type { SprintQuestion } from "../../lib/sprint/questions";
import { CourseCanvas } from "./courseCanvas";

export type RunPhase = "countdown" | "running" | "paused" | "crashed";

const keys: Record<string, SprintAction | undefined> = {
  a: "left", arrowleft: "left", d: "right", arrowright: "right",
  w: "jump", arrowup: "jump", s: "slide", arrowdown: "slide",
};
const taps = [
  ["left", ArrowLeft, "Move left"], ["jump", ArrowUp, "Jump"],
  ["slide", ArrowDown, "Slide"], ["right", ArrowRight, "Move right"],
] as const;

interface Props {
  initialRun: SprintRun;
  phase: RunPhase;
  tapControls: boolean;
  onPause: () => void;
  onCrash: (run: SprintRun) => void;
}

const laneNames = ["Left", "Center", "Right"] as const;
const feedbackTicks = physics.stepsPerSecond * 2.4;

function QuestionPanel({ question }: { question: SprintQuestion }) {
  const prompt = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = prompt.current!;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [question]);
  return <section className="sprint-question" aria-label="Study question">
    <div ref={prompt} className="sprint-question-text" tabIndex={overflows ? 0 : undefined}
      aria-describedby={overflows ? "sprint-scroll-hint" : undefined}>{question.prompt}</div>
    {overflows && <p id="sprint-scroll-hint" className="sprint-scroll-hint">Scroll to read the full question</p>}
    <ol className="sprint-lanes">
      {question.choices.map((choice, index) => <li key={choice}>
        <span>{laneNames[index]}</span>
        <div tabIndex={0}>{choice}</div>
      </li>)}
    </ol>
  </section>;
}

export function SprintCourse({ initialRun, phase, tapControls, onPause, onCrash }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const meters = useRef<HTMLSpanElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const painter = useRef<CourseCanvas | null>(null);
  const run = useRef(initialRun);
  const [hud, setHud] = useState(initialRun);
  const inputs = useRef<FrameInput[]>([]);
  const lastFrame = useRef(0);
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const motion = useRef(false);

  useLayoutEffect(() => {
    const element = canvas.current!;
    const renderer = new CourseCanvas(element);
    painter.current = renderer;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    function redraw() {
      motion.current = media.matches;
      const bounds = element.getBoundingClientRect();
      renderer.resize(bounds.width, bounds.height, window.devicePixelRatio);
      renderer.draw(run.current, motion.current);
    }
    redraw();
    const observer = new ResizeObserver(redraw);
    observer.observe(element);
    media.addEventListener("change", redraw);
    return () => { observer.disconnect(); media.removeEventListener("change", redraw); painter.current = null; };
  }, []);

  useEffect(() => {
    if (phase !== "running") return;
    lastFrame.current = performance.now();
    let displayedDistance = Math.floor(run.current.runner.distance);
    let frame = requestAnimationFrame(animate);
    function animate(now: number) {
      const elapsed = Math.max(0, now - lastFrame.current);
      const before = run.current;
      run.current = advanceSprint(before, elapsed, inputs.current);
      lastFrame.current = now;
      inputs.current.length = 0;
      const runner = run.current.runner;
      painter.current?.draw(run.current, motion.current);
      const gate = run.current.gates.find(({ index }) => index === before.answers.length);
      const lastAnswer = before.answers.at(-1);
      if (run.current.answers !== before.answers ||
          (gate && before.runner.distance < gate.approachStart && runner.distance >= gate.approachStart) ||
          (lastAnswer && before.runner.tick < lastAnswer.tick + feedbackTicks && runner.tick >= lastAnswer.tick + feedbackTicks)) {
        setHud(run.current);
      }
      const distance = Math.floor(runner.distance);
      if (distance !== displayedDistance) {
        if (meters.current) meters.current.textContent = String(distance);
        if (guide.current && displayedDistance < 23 && distance >= 23) guide.current.hidden = true;
        displayedDistance = distance;
      }
      if (runner.crash) onCrash(run.current);
      else frame = requestAnimationFrame(animate);
    }
    return () => { cancelAnimationFrame(frame); inputs.current.length = 0; gesture.current = null; };
  }, [phase, onCrash]);

  function action(value: SprintAction) {
    if (phase === "running") inputs.current.push({ action: value, offsetMs: Math.max(0, performance.now() - lastFrame.current) });
  }

  useEffect(() => {
    if (phase !== "running" && phase !== "countdown") return;
    function keydown(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      const value = keys[event.key.toLowerCase()];
      if (!value && event.key !== "Escape") return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.key === "Escape") onPause();
      else if (value) action(value);
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [phase, onPause]);

  const approaching = hud.gates.find(gate => gate.approachStart <= hud.runner.distance && hud.runner.distance < gate.line);
  const question = approaching?.question;
  const last = hud.answers.at(-1);
  const showFeedback = last && hud.runner.tick < last.tick + feedbackTicks;
  const correctAnswer = last?.question.choices[last.question.correctLane + 1];
  const feedbackAnnouncement = last?.correct ? "Correct." : correctAnswer && correctAnswer.length <= 80
    ? "Incorrect. Correct answer: " + correctAnswer : "Incorrect. Review the correct answer after the run.";
  return <>
    <canvas ref={canvas} className="sprint-course" role="img" aria-label="Campus Line running course"
      onPointerDown={event => {
        if (phase !== "running" || !event.isPrimary || event.button !== 0 || gesture.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }}
      onPointerMove={event => {
        const start = gesture.current;
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x, dy = event.clientY - start.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
        gesture.current = null;
        action(Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "jump" : "slide"));
      }}
      onLostPointerCapture={event => { if (gesture.current?.id === event.pointerId) gesture.current = null; }}
      onPointerUp={event => { if (gesture.current?.id === event.pointerId) gesture.current = null; }}
      onPointerCancel={event => { if (gesture.current?.id === event.pointerId) gesture.current = null; }}
    />
    <div className="sprint-hud" hidden={phase === "paused" || phase === "crashed"}>
      <div className="sprint-meters"><strong><span ref={meters}>0</span> m</strong><span>{hud.correct} correct</span></div>
      <button className="sprint-icon" aria-label="Pause run"
        onPointerUp={event => { if (event.isPrimary && event.button === 0) onPause(); }}
        onClick={event => { if (event.detail === 0) onPause(); }}><Pause size={20} /></button>
    </div>
    <div ref={guide} className="sprint-guide" hidden={phase !== "running" || run.current.runner.distance >= 23}>
      Swipe ← → to steer <span>↑ Jump</span> <span>↓ Slide</span>
    </div>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {last && `Gate ${last.gateIndex + 1}. ${feedbackAnnouncement}`}
    </p>
    {phase === "running" && question && <QuestionPanel question={question} key={approaching?.index} />}
    {phase === "running" && showFeedback && <div className="sprint-feedback" aria-hidden="true">
      <strong>{last.correct ? "Correct" : "Correct answer"}</strong>
      {!last.correct && <span>{correctAnswer}</span>}
    </div>}
    {phase === "running" && tapControls && <div className="sprint-taps">
      {taps.map(([value, Icon, label]) => <button key={value} aria-label={label} className="sprint-icon"
        onPointerUp={event => { if (event.isPrimary && event.button === 0) action(value); }}
        onClick={event => { if (event.detail === 0) action(value); }}><Icon size={22} /></button>)}
    </div>}
  </>;
}
