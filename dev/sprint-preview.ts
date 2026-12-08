import { courseSection, sections } from "../src/components/sprint/campusBackdrop";
import { CourseCanvas } from "../src/components/sprint/courseCanvas";
import { runnerPose } from "../src/components/sprint/student";
import { createCourse, nextSection } from "../src/lib/sprint/course";
import { physics, type FrameInput, type SprintAction } from "../src/lib/sprint/physics";
import { advanceSprint, startSprint, type SprintRun } from "../src/lib/sprint/run";

const seed = 2000;
const stepMs = 1000 / physics.stepsPerSecond;

// Seek points are snapshots of one real run. Only this development entry knows the scripted inputs.
function makePreview() {
  const fronts = new Map<string, number>();
  let cursor = createCourse(seed);
  let gateLine = 0;
  for (let i = 0; i < 8; i++) {
    const { section, next } = nextSection(cursor);
    if (section.kind === "obstacles") fronts.set(section.chunkId, section.obstacles[0].start);
    else if (!gateLine) gateLine = section.line;
    cursor = next;
  }
  const hurdle = fronts.get("library-hurdle")!, gantry = fronts.get("platform-gantry")!;
  const train = fronts.get("parked-shuttle")!, freight = fronts.get("freight-cart")!;
  const siding = fronts.get("library-siding")!;
  const marks: Record<string, number> = {
    idle: 0, run: siding - 10, library: siding - 10, platform: train - 9, bridge: gateLine - 15,
    shuttle: train - 7, cart: freight - 6, hurdle: hurdle - 8, gantry: gantry - 10,
    gate: gateLine - 12, jump: siding - 0.9, slide: gantry - 0.7,
  };
  const marksByDistance = Object.entries(marks).sort((a,b) => a[1]-b[1]);
  const cues: readonly [number, SprintAction][] = [[hurdle-4.5,"jump"],[gantry-3.2,"slide"],[siding-5.6,"jump"]];
  const script: {tick: number; action: SprintAction}[] = [];
  const snapshots = new Map<string,SprintRun>();
  let run = startSprint(seed), mark = 0, cue = 0;
  while (!run.runner.crash) {
    while (mark < marksByDistance.length && run.runner.distance >= marksByDistance[mark][1]) {
      snapshots.set(marksByDistance[mark++][0],run);
    }
    if (cue < cues.length && run.runner.distance >= cues[cue][0]) {
      const action = cues[cue++][1];
      script.push({ tick: run.runner.tick, action });
      run = advanceSprint(run, stepMs, [{ offsetMs: 0, action }]);
    } else {
      run = advanceSprint(run, stepMs);
    }
    if (run.runner.distance > siding + 100) throw new Error("The preview course lost its crash checkpoint.");
  }
  if (mark !== marksByDistance.length) throw new Error("The preview course ended before all scene checkpoints.");
  snapshots.set("crash",run);
  return {script,snapshots};
}

function mount() {
  const canvas = document.querySelector<HTMLCanvasElement>("#course")!;
  const renderer = new CourseCanvas(canvas);
  const {script,snapshots} = makePreview();
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const play = document.querySelector<HTMLButtonElement>("#play")!;
  const playText = document.querySelector<HTMLElement>("#play-text")!;
  const inspect = document.querySelector<HTMLSelectElement>("#inspect")!;
  const station = document.querySelector<HTMLElement>("#station-name")!;
  const pose = document.querySelector<HTMLElement>("#pose")!;
  const distance = document.querySelector<HTMLElement>("#distance")!;
  const status = document.querySelector<HTMLElement>("#status")!;
  const stops = document.querySelectorAll<HTMLButtonElement>("[data-scene]");
  let run = snapshots.get("library")!;
  let firstPlay = true;
  let playing = false, countdownEnd = 0, needsCountdown = false, previous = 0;
  let raf = 0, cue = 0, lastSection = -1, lastMeter = -1;
  const frameInputs: FrameInput[] = [];
  const timedInput = { offsetMs: 0, action: "jump" as SprintAction };

  function draw() {
    renderer.draw(run,motion.matches);
    const section = courseSection(run), meter = Math.floor(run.runner.distance);
    if (section !== lastSection) {
      station.textContent = sections[section];
      stops.forEach((stop,i) => stop.setAttribute("aria-pressed",String(i === section)));
      lastSection = section;
    }
    if (meter !== lastMeter) { distance.textContent = meter + " m"; lastMeter = meter; }
    const name = runnerPose(run.runner);
    if (name !== pose.textContent) pose.textContent = name;
  }
  function syncCue() {
    cue = 0;
    while (cue < script.length && script[cue].tick < run.runner.tick) cue++;
  }
  function stop() {
    cancelAnimationFrame(raf);
    needsCountdown = playing || !!countdownEnd || needsCountdown;
    playing = false; countdownEnd = 0; play.dataset.playing = "false";
    playText.textContent = run.runner.crash ? "Replay preview" : needsCountdown ? "Resume preview" : "Play preview";
  }
  function seek(key: string) {
    firstPlay = false; stop(); needsCountdown = false; run = snapshots.get(key)!; syncCue(); stop(); draw();
    status.textContent = sections[courseSection(run)] + ". " + runnerPose(run.runner) + " pose. Preview paused.";
  }
  function frame(time: number) {
    if (countdownEnd) {
      if (time < countdownEnd) {
        playText.textContent = "Resume in " + Math.ceil((countdownEnd-time)/1000);
        raf = requestAnimationFrame(frame); return;
      }
      countdownEnd = 0; playing = true; previous = time; playText.textContent = "Pause preview";
    }
    if (!playing) return;
    const elapsed = Math.max(0,time-previous); previous = time;
    frameInputs.length = 0;
    const from = run.runner.tick + run.runner.fractionalTick;
    const end = from + Math.min(physics.maxCatchUpSteps,elapsed/stepMs);
    // The three recorded inputs are several seconds apart, farther than the catch-up limit.
    if (cue < script.length && script[cue].tick <= end) {
      timedInput.offsetMs = Math.max(0,(script[cue].tick-from)*stepMs);
      timedInput.action = script[cue++].action; frameInputs.push(timedInput);
    }
    run = advanceSprint(run,elapsed,frameInputs); draw();
    if (run.runner.crash) { stop(); status.textContent = "Preview ended. Hit a " + run.runner.crash + "."; }
    else raf = requestAnimationFrame(frame);
  }
  function suspend() {
    if (playing || countdownEnd) { stop(); status.textContent = "Preview paused."; }
  }

  stops.forEach(button => button.addEventListener("click",() => { inspect.value = ""; seek(button.dataset.scene!); }));
  inspect.addEventListener("change",() => { if(inspect.value) seek(inspect.value); });
  play.addEventListener("click",() => {
    if (playing || countdownEnd) { suspend(); return; }
    if (firstPlay || run.runner.crash) seek("idle");
    inspect.value = "";
    if (needsCountdown) countdownEnd = performance.now() + 1200;
    else playing = true;
    previous = performance.now(); needsCountdown = false;
    play.dataset.playing = "true"; playText.textContent = countdownEnd ? "Resume in 2" : "Pause preview";
    status.textContent = countdownEnd ? "Resuming preview." : "Preview playing.";
    raf = requestAnimationFrame(frame);
  });
  window.addEventListener("blur",suspend);
  document.addEventListener("visibilitychange",() => { if(document.hidden) suspend(); });
  motion.addEventListener("change",draw);
  const resize = () => {
    const bounds=canvas.getBoundingClientRect();
    renderer.resize(bounds.width,bounds.height,window.devicePixelRatio); draw();
  };
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("resize",resize);
  resize(); syncCue(); play.disabled=false;
}

try { mount(); }
catch (error) {
  const status=document.querySelector<HTMLElement>("#status")!;
  status.className=""; status.textContent=error instanceof Error ? error.message : "Preview unavailable.";
  console.error(error);
}
