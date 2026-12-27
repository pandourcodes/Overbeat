export const defaults = {
  device: "",
  gain: 0,
  noise: false,
  echo: false,
  monitor: false,
  offset: 0,
  autoTiming: true,
  preset: "Dry",
  format: "WAV",
  accent: "#efb664",
  count: 0,
};
export type Settings = typeof defaults;
export const settings = (): Settings => {
  const saved = JSON.parse(localStorage.settings || "{}");
  if (saved.accent === "#a789ff") delete saved.accent;
  return { ...defaults, autoTiming: !saved.offset, ...saved };
};
export const flat = {
  gain: 0,
  pan: 0,
  bass: 0,
  mid: 0,
  treble: 0,
  clarity: 0,
  compression: 0,
  gate: -80,
  filter: 0,
  delay: 0,
  reverb: 0,
  shift: 0,
  tune: 0,
  speed: 80,
  key: 0,
  scale: 0,
  lowpass: 20000,
};
export type FX = typeof flat;
export const recipes: Record<string, Partial<FX>> = {
  Dry: {},
  "Studio Clean": { compression: 30, clarity: 2, filter: 75, reverb: 6 },
  Dreamy: { reverb: 39, delay: 28, treble: 2 },
  Rapper: { compression: 65, clarity: 5, reverb: 3, filter: 90 },
  "Lo-Fi": { lowpass: 3600, bass: 4, mid: 2 },
  "Hard Tune": { tune: 100, speed: 5 },
  Acoustic: { bass: 2, reverb: 12 },
  "Retro Radio": { filter: 400, lowpass: 4200, compression: 45, mid: 4 },
  "Concert Hall": { reverb: 54, delay: 15 },
  "Soft Pop": { compression: 35, treble: 3, reverb: 18 },
};
export const presets = (): Record<string, Partial<FX>> => ({
  ...recipes,
  ...JSON.parse(localStorage.custom || "{}"),
});
export type Clip = {
  shift?: number;
  gain?: number;
  muted?: boolean;
  a: number;
  b: number;
  fadeIn: number;
  fadeOut: number;
};
export function track(
  name: string,
  duration: number,
  offset = 0,
  preset = "Dry",
  fx: Partial<FX> = {},
) {
  return {
    layer: "",
    name,
    offset,
    preset,
    fx: { ...flat, ...fx },
    bypass: [] as (keyof FX)[],
    mute: false,
    solo: false,
    volume: 0,
    clips: [{ a: 0, b: duration, fadeIn: 0, fadeOut: 0 }] as Clip[],
  };
}
export type Track = ReturnType<typeof track>;
export type Cue = { name: string; start: number; end: number };
export type Mix = {
  cues?: Cue[];
  tracks: Track[];
  master: number;
  mastering?: import("./audio/master").MasterStyle;
};
export interface Project {
  id: string;
  name: string;
  title: string;
  date: number;
  rate: number;
  frames: number;
  chunks: number;
  finished: boolean;
  album: string;
  fav: boolean;
  latency: number;
  inputLatency: number;
  offset: number;
  preset: string;
  fx: Partial<FX>;
  mix?: Mix;
  note?: string;
}
export function initial(p: Project): Mix {
  let d = p.frames / p.rate;
  return {
    master: -3,
    tracks: [
      track("Instrumental", d),
      track("Lead vocal", d, p.offset, p.preset, p.fx),
    ],
  };
}
export const time = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
export type Status = {
  phase: string;
  seconds: number;
  levels: number[];
  title: string;
  id?: string;
  error?: string;
};
export const idle: Status = {
  phase: "Idle",
  seconds: 0,
  levels: [0, 0],
  title: "",
};
export const command = (cmd: string, data = {}) =>
  chrome.runtime.sendMessage({ to: "worker", cmd, ...data }) as Promise<Status>;
export const openPage = (route: string) =>
  chrome.tabs.create({ url: chrome.runtime.getURL("studio.html#" + route) });
