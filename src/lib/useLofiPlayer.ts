import { useCallback, useEffect, useRef, useState } from "react";

export const lofiTracks = ["Off", "Rainy Night", "Coffee Shop", "Study Beats", "Sunset Chill"] as const;
export type LofiTrack = typeof lofiTracks[number];

export function readMockPreference(key: string) {
  try { return localStorage.getItem(`notedeck-mock-${key}`); } catch { return null; }
}

export function saveMockPreference(key: string, value: string) {
  try { localStorage.setItem(`notedeck-mock-${key}`, value); } catch { /* Preferences still work for this session. */ }
}

export function useLofiPlayer() {
  const [track, setTrack] = useState<LofiTrack>(() => {
    const saved = readMockPreference("track") as LofiTrack;
    return lofiTracks.includes(saved) ? saved : "Off";
  });
  const [volume, updateVolume] = useState(() => {
    const saved = Number(readMockPreference("volume") ?? 35);
    return Number.isFinite(saved) ? Math.max(0, Math.min(100, saved)) : 35;
  });
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const player = useRef<{ context: AudioContext; gain: GainNode } | null>(null);

  const release = useCallback(() => {
    const current = player.current;
    player.current = null;
    if (current) void current.context.close().catch(() => {});
  }, []);

  useEffect(() => release, [release]);
  useEffect(() => {
    const current = player.current;
    if (current) current.gain.gain.setTargetAtTime(muted ? 0 : volume / 100, current.context.currentTime, 0.03);
  }, [muted, volume]);

  const stop = useCallback(() => {
    release();
    setPlaying(false);
  }, [release]);

  async function start(selection = track) {
    stop();
    setError("");
    if (selection === "Off") return;
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const gain = context.createGain();
      gain.gain.value = muted ? 0 : volume / 100;
      gain.connect(context.destination);
      player.current = { context, gain };
      setPlaying(true);
      await context.resume();
      const { renderTrack } = await import("./lofiAudio");
      if (player.current?.context !== context) return;
      const buffer = await renderTrack(selection);
      if (player.current?.context !== context) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      source.start();
    } catch {
      if (!context || player.current?.context === context) {
        stop();
        setError("Sound couldn't start. Try playing it again.");
      }
    }
  }

  function select(next: LofiTrack, active: boolean) {
    setTrack(next);
    saveMockPreference("track", next);
    if (active) void start(next);
  }

  function setVolume(value: number) {
    updateVolume(value);
    saveMockPreference("volume", String(value));
  }

  return { track, volume, muted, playing, error, start, stop, select, setVolume, setMuted };
}
