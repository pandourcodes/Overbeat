export function deviceOffset(output: number, input: number) {
  const delay = Math.round(1000 * ((output || 0) + (input || 0)));
  return delay > 0 && delay <= 1000 ? -delay : 0;
}

// Match only shared sound. A note or a repeating beat alone is ambiguous.
export function sharedOffset(
  left: Float32Array,
  right: Float32Array,
  voice: Float32Array,
  rate: number,
) {
  const step = Math.max(1, Math.round(rate / 4000)),
    hz = rate / step;
  const window = Math.round(0.24 * hz),
    limit = Math.round(0.75 * hz);
  const available =
    Math.floor(Math.min(left.length, right.length, voice.length) / step) -
    window -
    limit -
    2;
  if (available < 3 * window) return null;
  const votes: number[] = [];
  const count = Math.min(10, Math.floor(available / window));
  for (let k = 0; k < count; k++) {
    const base = Math.floor(((k + 0.5) * available) / count);
    const ref = new Float64Array(window),
      mic = new Float64Array(window + limit);
    let prevX = 0,
      prevY = 0,
      power = 0;
    for (let i = -1; i < mic.length; i++) {
      let x = 0,
        y = 0;
      for (let j = 0; j < step; j++) {
        const at = (base + i + 1) * step + j;
        x += (left[at] + right[at]) / (2 * step);
        y += voice[at] / step;
      }
      if (i >= 0) {
        if (i < window) {
          ref[i] = x - prevX;
          power += ref[i] * ref[i];
        }
        mic[i] = y - prevY;
      }
      prevX = x;
      prevY = y;
    }
    if (power / window < 1e-8) continue;
    const scores = new Float64Array(limit + 1);
    let peak = 0,
      lag = 0;
    for (let d = 0; d <= limit; d++) {
      let dot = 0,
        energy = 0;
      for (let i = 0; i < window; i++) {
        const v = mic[i + d];
        dot += ref[i] * v;
        energy += v * v;
      }
      const score =
        energy / window > 1e-10 ? Math.abs(dot) / Math.sqrt(energy * power) : 0;
      scores[d] = score;
      if (score > peak) {
        peak = score;
        lag = d;
      }
    }
    if (
      peak < 0.25 ||
      scores.some((v, i) => Math.abs(i - lag) > hz * 0.005 && v > peak * 0.84)
    )
      continue;
    votes.push((1000 * lag) / hz);
  }
  votes.sort((a, b) => a - b);
  const median = votes[Math.floor(votes.length / 2)];
  const agree = votes.filter((x) => Math.abs(x - median) <= 4);
  if (agree.length < 3 || agree.length < votes.length * 0.75) return null;
  return -Math.round(median) || 0;
}
