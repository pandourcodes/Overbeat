export type MasterStyle = "Off" | "Natural" | "Punchy";
export const styles: MasterStyle[] = ["Off", "Natural", "Punchy"];
// Stereo-linked feed-forward gain. Samples stay at their original indices.
export function compress(
  channels: Float32Array[],
  rate: number,
  threshold: number,
  ratio: number,
  attackMs: number,
  releaseMs: number,
) {
  const attack = 1 - Math.exp(-1000 / (rate * attackMs)),
    release = 1 - Math.exp(-1000 / (rate * releaseMs));
  const knee = 10 ** (threshold / 20),
    power = 1 / ratio - 1;
  let envelope = 0;
  const l = channels[0],
    r = channels[1];
  for (let i = 0; i < l.length; i++) {
    const peak = r ? Math.max(Math.abs(l[i]), Math.abs(r[i])) : Math.abs(l[i]);
    envelope += (peak - envelope) * (peak > envelope ? attack : release);
    if (envelope <= knee) continue;
    const gain = (envelope / knee) ** power;
    l[i] *= gain;
    if (r) r[i] *= gain;
  }
}
export function finishMix(
  channels: Float32Array[],
  rate: number,
  style: MasterStyle,
  trimDb: number,
) {
  const [l, r] = channels;
  const punch = style === "Punchy";
  let gain = 10 ** (trimDb / 20);
  if (style !== "Off") {
    // Exclude silent sections from the RMS estimate. Bound makeup on quiet takes.
    const block = Math.round(rate * 0.25);
    let sum = 0,
      n = 0;
    for (let i = 0; i < l.length; i += block) {
      const end = Math.min(l.length, i + block);
      let energy = 0;
      for (let j = i; j < end; j++) energy += (l[j] ** 2 + r[j] ** 2) * 0.5;
      if (energy / (end - i) > 1e-5) {
        sum += energy;
        n += end - i;
      }
    }
    if (n) {
      const boost = Math.min(
        4,
        10 ** ((punch ? -14 : -17) / 20) / Math.sqrt(sum / n),
      );
      for (let j = 0; j < l.length; j++) {
        l[j] *= boost;
        r[j] *= boost;
      }
      compress(
        channels,
        rate,
        punch ? -12 : -10,
        punch ? 2.2 : 1.5,
        punch ? 12 : 24,
        140,
      );
    }
  }
  if (style === "Off") {
    let peak = 0;
    for (let i = 0; i < l.length; i++)
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    if (peak) gain = Math.min(gain, 0.98 / peak);
    for (let i = 0; i < l.length; i++) {
      l[i] *= gain;
      r[i] *= gain;
    }
    return;
  }
  const ceiling = 10 ** (-1.2 / 20),
    curve = new Float32Array(l.length);
  // Scan backwards for a short look-ahead ramp without shifting the waveform.
  const recovery = Math.exp(-1 / (rate * 0.085)),
    ahead = Math.exp(-1 / (rate * 0.002));
  let attenuation = 1;
  for (let i = l.length - 1; i >= 0; i--) {
    const peak = Math.max(Math.abs(l[i]), Math.abs(r[i])) * gain;
    const needed = peak > ceiling ? ceiling / peak : 1;
    attenuation = Math.min(needed, 1 - (1 - attenuation) * ahead);
    curve[i] = attenuation;
  }
  for (let i = 0; i < l.length; i++) {
    attenuation = Math.min(curve[i], 1 - (1 - attenuation) * recovery);
    l[i] *= gain * attenuation;
    r[i] *= gain * attenuation;
  }
}
