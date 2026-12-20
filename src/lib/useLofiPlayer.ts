import { useCallback, useEffect, useRef, useState } from "react";

type Voice = {
  layers: { wave: OscillatorType; level: number; detune?: number; pan?: number }[];
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  cutoff: [number, number];
  tremolo?: { rate: number; depth: number };
};
type Drum = "kick" | "rim" | "brush" | "shaker" | "snare" | "hat" | "clap";
type DrumHit = [beat: number, drum: Drum, velocity: number];
type ChordHit = [beat: number, length: number, velocity: number, strum?: number];
type Note = [beat: number, pitch: number, length: number, velocity: number];
type TrackConfig = {
  bpm: number;
  chords: number[][];
  instrument: Voice;
  chordPattern: ChordHit[];
  drums: DrumHit[];
  ambience: { kind: "rain" | "cafe" | "tape" | "vinyl"; level: number };
  reverb: { seconds: number; level: number };
  bass?: { voice: Voice; bars: Note[][] };
  melody?: { voice: Voice; pattern: Note[] };
  arpeggio?: { voice: Voice; pattern: number[]; octave: number; velocity: number };
};

const tracks = {
  "Rainy Night": {
    bpm: 66,
    // Am9 – Fmaj7 – Dm9 – E7
    chords: [[57, 60, 64, 67, 71], [53, 57, 60, 64], [50, 53, 57, 60, 64], [52, 56, 59, 62]],
    instrument: {
      layers: [{ wave: "sine", level: 0.75, detune: -4, pan: -0.2 }, { wave: "sine", level: 0.25, detune: 5, pan: 0.2 }],
      attack: 0.035, decay: 0.7, sustain: 0.36, release: 0.8, cutoff: [2200, 900], tremolo: { rate: 4.2, depth: 0.16 },
    },
    chordPattern: [[0, 3.95, 0.13, 0.045]],
    drums: [[0, "kick", 0.095], [2.5, "rim", 0.065]],
    ambience: { kind: "rain", level: 0.22 },
    reverb: { seconds: 3.2, level: 0.46 },
  },
  "Coffee Shop": {
    bpm: 84,
    // Cmaj9 – A7 – Dm9 – G13
    chords: [[60, 64, 67, 71, 74], [57, 61, 64, 67], [62, 65, 69, 72, 76], [55, 59, 62, 65, 69, 76]],
    instrument: {
      layers: [{ wave: "triangle", level: 1, pan: -0.12 }],
      attack: 0.006, decay: 0.22, sustain: 0.07, release: 0.16, cutoff: [2700, 650],
    },
    chordPattern: [[0, 0.85, 0.095, 0.018], [1.66, 0.55, 0.075, 0.025], [2.66, 0.9, 0.085, 0.015]],
    drums: [[0, "kick", 0.075], [0.66, "brush", 0.11], [1, "shaker", 0.035], [1.66, "brush", 0.08], [2.66, "brush", 0.1], [3, "shaker", 0.04], [3.66, "brush", 0.085]],
    ambience: { kind: "cafe", level: 0.16 },
    reverb: { seconds: 0.75, level: 0.15 },
    bass: {
      voice: { layers: [{ wave: "triangle", level: 0.7 }, { wave: "sine", level: 0.3 }], attack: 0.012, decay: 0.26, sustain: 0.23, release: 0.12, cutoff: [750, 260] },
      bars: [
        [[0, 36, 0.9, 0.17], [1, 40, 0.84, 0.135], [2, 43, 0.9, 0.15], [3, 44, 0.87, 0.13]],
        [[0, 45, 0.9, 0.17], [1, 49, 0.84, 0.135], [2, 52, 0.9, 0.15], [3, 49, 0.87, 0.13]],
        [[0, 38, 0.9, 0.17], [1, 41, 0.84, 0.135], [2, 45, 0.9, 0.15], [3, 42, 0.87, 0.13]],
        [[0, 43, 0.9, 0.17], [1, 47, 0.84, 0.135], [2, 50, 0.9, 0.15], [3, 47, 0.87, 0.13]],
      ],
    },
  },
  "Study Beats": {
    bpm: 76,
    // Gmaj7 – Em7 – Cmaj7 – D6
    chords: [[55, 59, 62, 66], [52, 55, 59, 62], [48, 52, 55, 59], [50, 54, 57, 59]],
    instrument: {
      layers: [{ wave: "square", level: 1 }],
      attack: 0.24, decay: 0.28, sustain: 0.73, release: 0.24, cutoff: [780, 540],
    },
    chordPattern: [[0, 3.95, 0.065]],
    drums: [[0, "kick", 0.3], [0, "hat", 0.045], [0.5, "hat", 0.025], [1, "snare", 0.19], [1, "hat", 0.04], [1.5, "hat", 0.025], [2, "kick", 0.26], [2, "hat", 0.045], [2.5, "hat", 0.025], [3, "snare", 0.18], [3, "hat", 0.04], [3.5, "hat", 0.025]],
    ambience: { kind: "tape", level: 0.025 },
    reverb: { seconds: 0.8, level: 0.12 },
    melody: {
      voice: { layers: [{ wave: "sine", level: 1 }], attack: 0.025, decay: 0.18, sustain: 0.25, release: 0.2, cutoff: [2400, 1500] },
      pattern: [[0.5, 67, 0.48, 0.09], [1.25, 71, 0.4, 0.07], [2, 74, 0.7, 0.085], [3, 69, 0.75, 0.065]],
    },
  },
  "Sunset Chill": {
    bpm: 72,
    // Fmaj9 – Am7 – Bbmaj7 – Cadd9
    chords: [[53, 57, 60, 64, 67], [57, 60, 64, 67], [58, 62, 65, 69], [60, 64, 67, 74]],
    instrument: {
      layers: [{ wave: "sawtooth", level: 0.5, detune: -11, pan: -0.85 }, { wave: "sawtooth", level: 0.5, detune: 11, pan: 0.85 }],
      attack: 0.65, decay: 0.4, sustain: 0.82, release: 0.65, cutoff: [330, 1750],
    },
    chordPattern: [[0, 3.98, 0.075]],
    drums: [[0, "kick", 0.14], [1, "clap", 0.1], [2.75, "kick", 0.09], [3, "clap", 0.085]],
    ambience: { kind: "vinyl", level: 0.11 },
    reverb: { seconds: 2.2, level: 0.31 },
    bass: {
      voice: { layers: [{ wave: "sine", level: 1 }], attack: 0.13, decay: 0.25, sustain: 0.7, release: 0.25, cutoff: [230, 160] },
      bars: [[[0, 41, 3.9, 0.13]], [[0, 45, 3.9, 0.13]], [[0, 46, 3.9, 0.13]], [[0, 48, 3.9, 0.13]]],
    },
    arpeggio: {
      voice: { layers: [{ wave: "triangle", level: 1, pan: 0.25 }], attack: 0.018, decay: 0.12, sustain: 0.12, release: 0.1, cutoff: [2400, 1100] },
      pattern: [0, 2, 1, 3, 2, 1, 3, 1, 0, 2, 3, 1, 2, 3, 1, 2], octave: 12, velocity: 0.08,
    },
  },
} satisfies Record<string, TrackConfig>;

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
  const config: TrackConfig = tracks[track];
  const sampleRate = 22050;
  const frames = Math.round(sampleRate * 60 / config.bpm * 16);
  const phrase = frames / sampleRate;
  const beat = phrase / 16;
  // Warm up the filters and reverb on the first phrase so their tails wrap into the loop.
  const audio = new OfflineAudioContext(2, frames * 2, sampleRate);
  const mix = audio.createDynamicsCompressor();
  mix.threshold.value = -15;
  mix.ratio.value = 3;
  mix.knee.value = 15;
  mix.release.value = 0.18;
  mix.connect(audio.destination);
  const instruments = audio.createGain();
  instruments.connect(mix);
  const reverb = audio.createConvolver();
  const impulse = audio.createBuffer(2, Math.round(sampleRate * config.reverb.seconds), sampleRate);
  for (let channel = 0; channel < impulse.numberOfChannels; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  reverb.buffer = impulse;
  const wet = audio.createGain();
  wet.gain.value = config.reverb.level;
  instruments.connect(reverb).connect(wet).connect(mix);

  const noise = audio.createBuffer(1, sampleRate * 2, sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  // Schedule the same humanized events in both phrases, preserving the rhythm at the wrap.
  function repeat(position: number, velocity: number, play: (time: number, level: number, offset: number) => void) {
    const time = Math.max(0, position * beat + (Math.random() - 0.5) * 0.022);
    const level = velocity * (0.91 + Math.random() * 0.18);
    const offset = Math.random();
    play(time, level, offset);
    play(time + phrase, level, offset);
  }

  function tone(note: number, time: number, duration: number, level: number, voice: Voice) {
    const envelope = audio.createGain();
    const attack = Math.min(voice.attack, duration * 0.3);
    const release = Math.min(voice.release, duration * 0.4);
    const decay = Math.min(voice.decay, duration - attack - release);
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(level, time + attack);
    envelope.gain.exponentialRampToValueAtTime(Math.max(0.0001, level * voice.sustain), time + attack + decay);
    envelope.gain.setValueAtTime(level * voice.sustain, time + duration - release);
    envelope.gain.linearRampToValueAtTime(0, time + duration);
    envelope.connect(instruments);

    // Per-voice oscillators feed the shared envelope; stereo layers retain their own pan.
    for (const layer of voice.layers) {
      const oscillator = audio.createOscillator();
      const layerGain = audio.createGain();
      const layerFilter = audio.createBiquadFilter();
      layerFilter.type = "lowpass";
      layerFilter.Q.value = 0.7;
      layerFilter.frequency.setValueAtTime(voice.cutoff[0], time);
      layerFilter.frequency.exponentialRampToValueAtTime(voice.cutoff[1], time + duration);
      const pan = audio.createStereoPanner();
      pan.pan.value = layer.pan ?? 0;
      oscillator.type = layer.wave;
      oscillator.detune.value = layer.detune ?? 0;
      oscillator.frequency.value = 440 * 2 ** ((note - 69) / 12);
      layerGain.gain.value = layer.level;
      oscillator.connect(layerFilter).connect(layerGain).connect(pan);
      if (voice.tremolo) {
        const tremolo = audio.createGain();
        const lfo = audio.createOscillator();
        const depth = audio.createGain();
        tremolo.gain.value = 1 - voice.tremolo.depth;
        depth.gain.value = voice.tremolo.depth;
        lfo.frequency.value = voice.tremolo.rate;
        lfo.connect(depth).connect(tremolo.gain);
        pan.connect(tremolo).connect(envelope);
        lfo.start(time);
        lfo.stop(time + duration);
      } else pan.connect(envelope);
      oscillator.start(time);
      oscillator.stop(time + duration);
    }
  }

  function burst(time: number, duration: number, frequency: number, level: number, offset: number, type: BiquadFilterType = "highpass", attack = 0.003) {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    source.buffer = noise;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = 0.75;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(level, time + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration - 0.004);
    envelope.gain.linearRampToValueAtTime(0, time + duration);
    source.connect(filter).connect(envelope).connect(instruments);
    source.start(time, offset);
    source.stop(time + duration);
  }

  function drum(drumName: Drum, time: number, level: number, offset: number) {
    if (drumName === "kick" || drumName === "snare" || drumName === "rim") {
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      const kick = drumName === "kick";
      const rim = drumName === "rim";
      const duration = kick ? 0.24 : rim ? 0.045 : 0.1;
      oscillator.type = rim ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(kick ? 115 : rim ? 850 : 190, time);
      oscillator.frequency.exponentialRampToValueAtTime(kick ? 43 : rim ? 500 : 130, time + duration * 0.4);
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(level * (kick ? 1 : 0.55), time + 0.004);
      envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration - 0.003);
      envelope.gain.linearRampToValueAtTime(0, time + duration);
      oscillator.connect(envelope).connect(instruments);
      oscillator.start(time);
      oscillator.stop(time + duration);
      if (!kick) burst(time, rim ? 0.027 : 0.19, rim ? 1600 : 1100, level * (rim ? 0.45 : 0.85), offset);
    } else if (drumName === "clap") {
      for (const delay of [0, 0.012, 0.025]) burst(time + delay, 0.075, 1400, level * 0.42, offset + delay, "bandpass");
    } else if (drumName === "brush") burst(time, 0.2, 4400, level, offset, "bandpass", 0.035);
    else if (drumName === "shaker") burst(time, 0.11, 3200, level, offset, "bandpass", 0.018);
    else burst(time, 0.055, 6400, level, offset);
  }

  for (const [bar, chord] of config.chords.entries()) {
    const start = bar * 4;
    for (const [position, length, velocity, strum = 0] of config.chordPattern) {
      chord.forEach((note, index) => repeat(start + position + index * strum, velocity / Math.sqrt(chord.length), (time, level) => {
        tone(note, time, length * beat, level, config.instrument);
      }));
    }
    for (const [position, name, velocity] of config.drums) repeat(start + position, velocity, (time, level, offset) => drum(name, time, level, offset));
    if (config.bass) {
      const { voice, bars } = config.bass;
      for (const [position, note, length, velocity] of bars[bar]) repeat(start + position, velocity, (time, level) => tone(note, time, length * beat, level, voice));
    }
    if (config.melody) {
      const { voice, pattern } = config.melody;
      for (const [position, note, length, velocity] of pattern) repeat(start + position, velocity, (time, level) => tone(note, time, length * beat, level, voice));
    }
    if (config.arpeggio) {
      const { voice, pattern, octave, velocity } = config.arpeggio;
      pattern.forEach((index, step) => repeat(start + step / 4, velocity, (time, level) => tone(chord[index] + octave, time, beat * 0.32, level, voice)));
    }
  }

  const ambience = audio.createBufferSource();
  const atmosphere = audio.createBuffer(1, frames, sampleRate);
  const atmosphereSamples = atmosphere.getChannelData(0);
  const { kind, level } = config.ambience;
  let pop = 0;
  for (let i = 0; i < frames; i++) {
    const white = Math.random() * 2 - 1;
    if (kind === "vinyl") {
      if (Math.random() < 0.00055) pop = (Math.random() * 2 - 1) * 0.9;
      atmosphereSamples[i] = white * 0.08 + pop;
      pop *= 0.88;
    } else {
      const phase = i / frames * Math.PI * 2;
      const movement = kind === "cafe" ? 0.55 + 0.2 * Math.sin(phase * 7) + 0.16 * Math.sin(phase * 19)
        : kind === "rain" ? 0.78 + 0.16 * Math.sin(phase * 3) : 1;
      atmosphereSamples[i] = white * movement;
    }
  }
  ambience.buffer = atmosphere;
  ambience.loop = true;
  const ambienceGain = audio.createGain();
  ambienceGain.gain.value = level;
  ambienceGain.connect(mix);
  if (kind === "cafe") {
    for (const frequency of [310, 580, 1150]) {
      const formant = audio.createBiquadFilter();
      formant.type = "bandpass";
      formant.frequency.value = frequency;
      formant.Q.value = 2.6;
      ambience.connect(formant).connect(ambienceGain);
    }
  } else {
    const filter = audio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = kind === "rain" ? 2300 : kind === "tape" ? 4700 : 6500;
    const highpass = audio.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = kind === "rain" ? 110 : kind === "tape" ? 1600 : 450;
    ambience.connect(highpass).connect(filter).connect(ambienceGain);
  }
  ambience.start();

  const rendered = await audio.startRendering();
  const loop = audio.createBuffer(2, frames, sampleRate);
  for (let channel = 0; channel < loop.numberOfChannels; channel++) {
    loop.getChannelData(channel).set(rendered.getChannelData(channel).subarray(frames));
  }
  return loop;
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
