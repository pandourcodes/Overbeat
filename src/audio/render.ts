import { flat, type Mix, type FX } from "../model";
import type { Block } from "../db";
import { amp, measure, processVoice, balance } from "./dsp";
export function magic(m: Mix, b: Block): Mix {
  return {
    master: -1,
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
  master.gain.value = amp(m.master);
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
    const buffer = c.createBuffer(samples.length, b[0].length, rate);
    samples.forEach((v, j) => buffer.getChannelData(j).set(v));
    const bus = c.createGain();
    bus.gain.value = amp(t.volume + f.gain);
    for (const clip of t.clips) {
      const start = Math.max(0, clip.a + t.offset / 1000),
        end = Math.min(c.length / rate, clip.b + t.offset / 1000);
      if (end <= start) continue;
      const src = c.createBufferSource(),
        env = c.createGain();
      src.buffer = buffer;
      const fi = Math.min(clip.fadeIn, (end - start) / (clip.fadeOut ? 2 : 1)),
        fo = Math.min(clip.fadeOut, end - start - fi);
      env.gain.setValueAtTime(fi ? 0 : 1, start);
      if (fi) env.gain.linearRampToValueAtTime(1, start + fi);
      if (fo) {
        env.gain.setValueAtTime(1, end - fo);
        env.gain.linearRampToValueAtTime(0, end);
      }
      src.connect(env).connect(bus);
      src.start(start, Math.max(0, start - t.offset / 1000), end - start);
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
    if (f.compression) {
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -12 - f.compression * 0.24;
      comp.ratio.value = 1 + f.compression * 0.075;
      comp.attack.value = 0.006;
      comp.release.value = 0.16;
      chain(comp);
    }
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
  const peak = Math.max(...channels.map((v) => measure(v).peak));
  if (peak > 0.98)
    for (const x of channels)
      for (let i = 0; i < x.length; i++) x[i] *= 0.98 / peak;
  return out;
}
