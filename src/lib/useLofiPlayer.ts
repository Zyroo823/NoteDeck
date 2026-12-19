import { useCallback, useEffect, useRef, useState } from "react";

const tracks = {
  "Rainy Night": { bpm: 66, key: 57, chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 1, 5, 8], [-5, -1, 2, 5]] },
  "Coffee Shop": { bpm: 84, key: 60, chords: [[0, 4, 7, 11], [-3, 0, 4, 7], [2, 5, 9, 12], [-5, -1, 2, 5]] },
  "Study Beats": { bpm: 76, key: 55, chords: [[0, 4, 7, 11], [5, 9, 12, 16], [4, 7, 11, 14], [-3, 0, 4, 7]] },
  "Sunset Chill": { bpm: 72, key: 53, chords: [[0, 4, 7, 11], [-3, 0, 4, 7], [5, 9, 12, 16], [7, 11, 14, 17]] },
} as const;

export type LofiTrack = "Off" | keyof typeof tracks;
export const lofiTracks = ["Off", ...Object.keys(tracks)] as LofiTrack[];

export function readMockPreference(key: string) {
  try { return localStorage.getItem(`notedeck-mock-${key}`); } catch { return null; }
}

export function saveMockPreference(key: string, value: string) {
  try { localStorage.setItem(`notedeck-mock-${key}`, value); } catch { /* Preferences still work for this session. */ }
}

// Render a complete phrase once, then let Web Audio loop it without timers or gaps.
async function renderTrack(track: Exclude<LofiTrack, "Off">) {
  const { bpm, key, chords } = tracks[track];
  const beat = 60 / bpm;
  const sampleRate = 22050;
  const audio = new OfflineAudioContext(1, Math.round(sampleRate * beat * 16), sampleRate);
  const mix = audio.createDynamicsCompressor();
  mix.connect(audio.destination);
  const noise = audio.createBuffer(1, sampleRate * 2, sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  function tone(note: number, time: number, duration: number, level: number, wave: OscillatorType = "sine") {
    const oscillator = audio.createOscillator();
    const envelope = audio.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = 440 * 2 ** ((note - 69) / 12);
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(level, time + 0.025);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration - 0.01);
    envelope.gain.linearRampToValueAtTime(0, time + duration);
    oscillator.connect(envelope).connect(mix);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }

  function percussion(time: number, duration: number, frequency: number, level: number) {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    source.buffer = noise;
    filter.type = "highpass";
    filter.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(level, time + 0.004);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration - 0.004);
    envelope.gain.linearRampToValueAtTime(0, time + duration);
    source.connect(filter).connect(envelope).connect(mix);
    source.start(time, Math.random());
    source.stop(time + duration);
  }

  for (const [bar, chord] of chords.entries()) {
    const start = bar * 4 * beat;
    chord.forEach((note, i) => tone(key + note, start + i * 0.035, beat * 3.8, 0.055, "triangle"));
    tone(key + chord[0] - 12, start, beat * 1.7, 0.16);
    tone(key + chord[2] - 12, start + 2 * beat, beat * 1.7, 0.12);
    tone(key + chord[2] + 12, start + beat * 1.5, beat * 0.65, 0.022);
    for (let step = 0; step < 4; step++) {
      const time = start + step * beat;
      if (step % 2 === 0) tone(32, time, 0.19, 0.22);
      else percussion(time, 0.13, 900, 0.075);
      percussion(time + beat * 0.56, 0.055, 6000, 0.025);
      percussion(time + beat * 0.8, 0.025, 1800, 0.008);
    }
  }
  const vinyl = audio.createBufferSource();
  const vinylGain = audio.createGain();
  const crackle = audio.createBuffer(1, samples.length, sampleRate);
  const vinylSamples = crackle.getChannelData(0);
  let pop = 0;
  for (let i = 0; i < vinylSamples.length; i++) {
    if (Math.random() < 0.00025) pop = (Math.random() * 2 - 1) * 0.8;
    vinylSamples[i] = samples[i] * 0.12 + pop;
    pop *= 0.93;
  }
  vinyl.buffer = crackle;
  vinyl.loop = true;
  vinylGain.gain.value = 0.04;
  vinyl.connect(vinylGain).connect(mix);
  vinyl.start();
  const buffer = await audio.startRendering();
  const channel = buffer.getChannelData(0);
  // A brief edge fade eliminates the discontinuity when the vinyl loop wraps.
  for (let i = 0; i < 128; i++) {
    channel[i] *= i / 128;
    channel[channel.length - 1 - i] *= i / 128;
  }
  return buffer;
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
