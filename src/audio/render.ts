import { flat, type Mix, type FX } from "../model";
import type { Block } from "../db";
import { compress, finishMix } from "./master";
import { amp, processVoice, balance } from "./dsp";
export function magic(m: Mix, b: Block): Mix {
  return {
    master: -1,
    mastering: m.mastering,
    cues: m.cues,
    tracks: m.tracks.map((t, i) => ({
      ...t,
      volume: balance(b[i ? i + 1 : 0], i ? -17 : -20),
      ...(i
        ? {
            preset: "Magic Mix",
            bypass: [],
            fx: {
              ...flat,
              compression: 38,
              filter: 85,
              clarity: 3,
              reverb: 11,
            },
          }
        : {}),
    })),
  };
}
export const modes = [
  "Full mix",
  "Instrumental",
  "Processed vocals",
  "Original vocals",
] as const;
export type Mode = (typeof modes)[number];
export async function render(
  b: Block,
  rate: number,
  m: Mix,
  mode: Mode = "Full mix",
  raw = false,
) {
  const original = mode === "Original vocals";
  const c = new OfflineAudioContext(original ? 1 : 2, b[0].length, rate);
  if (original) {
    const buf = c.createBuffer(1, b[2].length, rate);
    buf.getChannelData(0).set(b[2]);
    return buf;
  }
  const master = c.createGain();
  master.gain.value = 1;
  master.connect(c.destination);
  const solo = m.tracks.some((t) => t.solo);
  m.tracks.forEach((t, i) => {
    if (
      mode === "Full mix"
        ? t.mute || (solo && !t.solo)
        : mode === "Instrumental"
          ? i !== 0
          : i === 0
    )
      return;
    const f: FX = { ...(raw ? flat : t.fx) };
    for (const k of t.bypass) f[k] = flat[k];
    const samples = i ? [processVoice(b[i + 1], rate, f)] : b.slice(0, 2);
    if (f.compression) {
      if (!i) samples.forEach((v, j) => (samples[j] = v.slice()));
      compress(
        samples,
        rate,
        -12 - f.compression * 0.24,
        1 + f.compression * 0.075,
        6,
        160,
      );
    }
    const buffer = c.createBuffer(samples.length, b[0].length, rate);
    samples.forEach((v, j) => buffer.getChannelData(j).set(v));
    const bus = c.createGain();
    bus.gain.value = amp(t.volume + f.gain);
    // A plain split remains sample-continuous. Soften exposed edges after moves and cuts.
    const joined = (
      left: (typeof t.clips)[number],
      right: (typeof t.clips)[number],
    ) =>
      left &&
      right &&
      !left.muted &&
      !right.muted &&
      left.b === right.a &&
      (left.shift || 0) === (right.shift || 0) &&
      (left.gain || 0) === (right.gain || 0);
    for (const [j, clip] of t.clips.entries()) {
      if (clip.muted) continue;
      const offset = t.offset / 1000 + (clip.shift ?? 0),
        level = amp(clip.gain ?? 0);
      const start = Math.max(0, clip.a + offset),
        end = Math.min(c.length / rate, clip.b + offset);
      if (end <= start) continue;
      const src = c.createBufferSource(),
        env = c.createGain();
      src.buffer = buffer;
      const edge = Math.min(0.003, (end - start) / 2);
      const firstFade =
        clip.fadeIn || (start > 0 && !joined(t.clips[j - 1], clip) ? edge : 0);
      const lastFade =
        clip.fadeOut ||
        (end < c.length / rate && !joined(clip, t.clips[j + 1]) ? edge : 0);
      const scale = Math.min(1, (end - start) / (firstFade + lastFade || 1));
      const fi = firstFade * scale,
        fo = lastFade * scale;
      env.gain.setValueAtTime(fi ? 0 : level, start);
      if (fi) env.gain.linearRampToValueAtTime(level, start + fi);
      if (fo) {
        env.gain.setValueAtTime(level, end - fo);
        env.gain.linearRampToValueAtTime(0, end);
      }
      src.connect(env).connect(bus);
      src.start(start, Math.max(0, start - offset), end - start);
    }
    let tail: AudioNode = bus;
    function chain(n: AudioNode) {
      tail.connect(n);
      tail = n;
    }
    function eq(type: BiquadFilterType, hz: number, gain: number) {
      const e = c.createBiquadFilter();
      e.type = type;
      e.frequency.value = Math.min(rate * 0.49, hz);
      e.gain.value = gain;
      chain(e);
    }
    if (f.filter) eq("highpass", f.filter, 0);
    if (f.lowpass < 20000) eq("lowpass", f.lowpass, 0);
    if (f.bass) eq("lowshelf", 180, f.bass);
    if (f.mid) eq("peaking", 1150, f.mid);
    if (f.treble) eq("highshelf", 6200, f.treble);
    if (f.clarity) eq("peaking", 3400, f.clarity);
    const pan = c.createStereoPanner();
    pan.pan.value = f.pan / 100;
    chain(pan);
    pan.connect(master);
    if (f.delay) {
      const delay = c.createDelay(),
        wet = c.createGain(),
        feedback = c.createGain();
      delay.delayTime.value = 0.28;
      wet.gain.value = f.delay / 100;
      feedback.gain.value = 0.32;
      pan.connect(delay).connect(wet).connect(master);
      delay.connect(feedback).connect(delay);
    }
    if (f.reverb) {
      const conv = c.createConvolver(),
        imp = c.createBuffer(
          2,
          Math.floor(rate * (0.5 + f.reverb * 0.04)),
          rate,
        ),
        wet = c.createGain();
      let seed = 37;
      for (let ch = 0; ch < 2; ch++) {
        const x = imp.getChannelData(ch);
        for (let k = 0; k < x.length; k++) {
          seed = (seed * 16807) % 2147483647;
          x[k] = (seed / 1073741824 - 1) * (1 - k / x.length) ** 3;
        }
      }
      conv.buffer = imp;
      wet.gain.value = f.reverb / 70;
      pan.connect(conv).connect(wet).connect(master);
    }
  });
  const out = await c.startRendering();
  const channels = [out.getChannelData(0), out.getChannelData(1)];
  finishMix(
    channels,
    rate,
    !raw && mode === "Full mix" ? m.mastering || "Off" : "Off",
    m.master,
  );
  return out;
}
