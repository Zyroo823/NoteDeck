import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Volume2, VolumeX } from "lucide-react";
import { lofiTracks, type LofiTrack, type useLofiPlayer } from "@/src/lib/useLofiPlayer";

export function MockTestSoundControl({ player }: { player: ReturnType<typeof useLofiPlayer> }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const Icon = player.muted || player.volume === 0 || player.track === "Off" ? VolumeX : Volume2;

  useEffect(() => { setSlot(document.getElementById("mock-test-sound-control")); }, []);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  if (!slot) return null;
  return createPortal(<div ref={container} className="relative flex shrink-0">
    <button ref={trigger} type="button" aria-label="Mock test sound settings" aria-expanded={open} aria-controls="mock-sound-popover"
      title="Sound settings" onClick={() => setOpen(value => !value)}
      className={`grid size-11 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] ${open ? "bg-indigo-100 text-indigo-700 dark:bg-[#292D50] dark:text-indigo-300" : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#1C2336] dark:text-slate-300 dark:hover:bg-slate-700"}`}>
      <Icon aria-hidden="true" className="size-5" />
    </button>
    {open && <div id="mock-sound-popover" role="region" aria-label="Sound settings"
      className="absolute right-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-lg dark:border-slate-700 dark:bg-[#141926] dark:text-slate-100">
      <MockTestOptions feedback={false} onFeedbackChange={() => {}} player={player} active />
    </div>}
  </div>, slot);
}

export function MockTestOptions({ feedback, onFeedbackChange, player, active = false }: {
  feedback: boolean;
  onFeedbackChange: (enabled: boolean) => void;
  player: ReturnType<typeof useLofiPlayer>;
  active?: boolean;
}) {
  const { track, volume, muted, playing } = player;
  const VolumeIcon = muted || volume === 0 ? VolumeX : Volume2;
  return <div className={`grid items-start gap-3 ${active ? "" : "border-t border-slate-200 pt-3 dark:border-slate-800"}`}>
    {!active && <button type="button" role="switch" aria-checked={feedback} onClick={() => onFeedbackChange(!feedback)}
      className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left text-sm font-medium dark:border-slate-700">
      <span>Show answer feedback</span>
      <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full motion-safe:transition-colors ${feedback ? "bg-[#494bd2]" : "bg-slate-300 dark:bg-slate-600"}`}>
        <span className={`absolute left-0 top-0.5 size-5 rounded-full bg-white shadow-sm motion-safe:transition-transform ${feedback ? "translate-x-5" : "translate-x-0.5"}`} />
      </span>
    </button>}
    <div className="min-w-0 space-y-2">
      <label className="block text-sm font-medium">Sound
        <select value={track} onChange={event => player.select(event.target.value as LofiTrack, active)}
          className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-[#0B0E17]">
          {lofiTracks.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      {track !== "Off" && <div className="flex min-w-0 items-center gap-2">
        {active && !playing && <button type="button" aria-label="Play sound" title="Play sound" onClick={() => void player.start()}
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-[#1C2336]"><Play aria-hidden="true" className="size-5" /></button>}
        <button type="button" aria-label={muted ? "Unmute sound" : "Mute sound"} title={muted ? "Unmute sound" : "Mute sound"} onClick={() => player.setMuted(!muted)}
          className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-[#1C2336]"><VolumeIcon aria-hidden="true" className="size-5" /></button>
        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium">
          <span className="sr-only">Volume</span>
          <input type="range" aria-label="Volume" min={0} max={100} value={volume} onChange={event => player.setVolume(Number(event.target.value))}
            className="h-11 min-w-0 flex-1 accent-indigo-600 dark:accent-indigo-400" />
          <span className="w-10 shrink-0 text-right font-mono-nums text-slate-600 dark:text-slate-400">{volume}%</span>
        </label>
      </div>}
      {active && player.error && <p role="status" className="text-xs text-slate-600 dark:text-slate-400">{player.error}</p>}
    </div>
  </div>;
}
