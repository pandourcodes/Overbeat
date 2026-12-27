import type { FX, Clip } from "../model";
export const amp = (db: number) => 10 ** (db / 20);
export function measure(samples: Float32Array) {
  let energy = 0,
    peak = 0,
    count = 0;
  for (const x of samples) {
    peak = Math.max(peak, Math.abs(x));
    if (Math.abs(x) > 0.005) {
      energy += x * x;
      count++;
    }
  }
  return { peak, rms: Math.sqrt(energy / Math.max(1, count)) };
}
export function balance(x: Float32Array, target: number) {
  const { peak, rms } = measure(x);
  return peak
    ? Math.round(
        Math.max(
          -30,
          Math.min(
            12,
            target - 20 * Math.log10(rms || 1),
            -3 - 20 * Math.log10(peak),
          ),
        ),
      )
    : 0;
}
// Normalized autocorrelation on a downsampled window, first strong local peak.
export function pitch(x: Float32Array, start: number, rate: number) {
  const stride = Math.max(1, Math.round(rate / 8000)),
    sr = rate / stride,
    n = Math.floor(sr * 0.027);
  if (start + 2 * n * stride >= x.length) return 0;
  let power = 0;
  for (let i = 0; i < n; i++) power += x[start + i * stride] ** 2;
  if (power / n < 0.0001) return 0;
  const scores = new Float64Array(Math.ceil(sr / 75) + 1);
  let best = 0,
    lag = 0;
  for (let d = Math.floor(sr / 1050); d < sr / 75; d++) {
    let dot = 0,
      b = 0;
    for (let i = 0; i < n; i++) {
      const y = x[start + (i + d) * stride];
      dot += x[start + i * stride] * y;
      b += y * y;
    }
    const corr = dot / Math.sqrt(power * b);
    scores[d] = corr;
    if (corr > best) {
      best = corr;
      lag = d;
    } else if (best > 0.86 && corr < best - 0.015) break;
  }
  if (best <= 0.76) return 0;
  const left = scores[lag - 1],
    right = scores[lag + 1],
    curve = 2 * best - left - right;
  const fraction =
    left && right && curve > 0 ? (right - left) / (2 * curve) : 0;
  return sr / (lag + fraction);
}
export function correction(hz: number, f: FX) {
  if (!hz) return 0;
  const midi = 69 + 12 * Math.log2(hz / 440),
    scale = f.scale === 1 ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10];
  let distance = 100;
  for (let i = Math.floor(midi) - 2; i <= Math.ceil(midi) + 2; i++) {
    if (f.scale && !scale.includes((i - f.key + 120) % 12)) continue;
    if (Math.abs(i - midi) < Math.abs(distance)) distance = i - midi;
  }
  return (distance * f.tune) / 100;
}
// Hann-windowed grains, keeping output duration fixed.
export function processVoice(x: Float32Array, rate: number, f: FX) {
  let y = x.slice();
  if (f.gate > -80) {
    let env = 0,
      g = 0;
    for (let i = 0, threshold = amp(f.gate); i < x.length; i++) {
      env = Math.max(Math.abs(x[i]), env * 0.9996);
      g += ((env > threshold ? 1 : 0) - g) * 0.01;
      y[i] *= g;
    }
  }
  if (!f.tune && !f.shift) return y;
  const out = new Float32Array(x.length),
    hop = Math.round(rate * 0.012);
  let delta = 0;
  for (let center = 0; center < x.length + hop; center += hop) {
    const hz = f.tune ? pitch(y, Math.max(0, center - hop * 2), rate) : 0;
    delta += (correction(hz, f) - delta) * (1 - Math.exp(-12 / f.speed));
    const ratio = 2 ** ((f.shift + delta) / 12);
    for (let j = -hop; j < hop; j++) {
      const dest = center + j,
        t = center + j * ratio,
        k = Math.floor(t);
      if (dest < 0 || dest >= x.length || k < 0 || k >= x.length - 1) continue;
      out[dest] +=
        (y[k] + (y[k + 1] - y[k]) * (t - k)) *
        (0.5 + 0.5 * Math.cos((Math.PI * j) / hop));
    }
  }
  return out;
}
export function region(clips: Clip[], a: number, b: number, op: string) {
  return clips.flatMap((c) => {
    const shift = c.shift ?? 0;
    const lo = a - shift < c.a + 1e-7 ? c.a : a - shift,
      hi = b - shift > c.b - 1e-7 ? c.b : b - shift;
    if (hi <= lo) return op === "Trim" ? [] : [c];
    const part = (l: number, r: number) => ({
      ...c,
      a: l,
      b: r,
      fadeIn: l === c.a ? Math.min(r - l, c.fadeIn) : 0,
      fadeOut: r === c.b ? Math.min(r - l, c.fadeOut) : 0,
    });
    return [
      ...(op !== "Trim" && lo > c.a ? [part(c.a, lo)] : []),
      ...(op === "Delete"
        ? []
        : [
            {
              ...part(lo, hi),
              ...(op === "Fade in"
                ? { fadeIn: hi - lo }
                : op === "Fade out"
                  ? { fadeOut: hi - lo }
                  : {}),
            },
          ]),
      ...(op !== "Trim" && hi < c.b ? [part(hi, c.b)] : []),
    ];
  });
}
