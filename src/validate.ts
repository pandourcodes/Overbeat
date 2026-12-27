import { flat, type Project, type FX } from "./model.ts";
function check(ok: unknown): asserts ok {
  if (!ok)
    throw Error("Invalid Overbeat backup. Check the file and try again.");
}
function fx(value: Partial<FX>, full = false) {
  check(value && typeof value === "object" && !Array.isArray(value));
  for (const [key, n] of Object.entries(value)) {
    check(
      Object.hasOwn(flat, key) && Number.isFinite(n) && Math.abs(n) <= 20000,
    );
  }
  if (full) check(Object.keys(flat).every((k) => Object.hasOwn(value, k)));
  for (const [key, min, max] of [
    ["gain", -48, 48],
    ["pan", -100, 100],
    ["compression", 0, 100],
    ["shift", -12, 12],
    ["delay", 0, 100],
    ["reverb", 0, 100],
    ["speed", 1, 500],
    ["tune", 0, 100],
    ["bass", -12, 12],
    ["mid", -12, 12],
    ["treble", -12, 12],
    ["clarity", 0, 12],
  ] as const) {
    const v = value[key];
    if (v !== undefined) check(v >= min && v <= max);
  }
}
export function validate(p: Project) {
  check(
    p &&
      typeof p.name === "string" &&
      p.name.trim() &&
      typeof p.title === "string" &&
      typeof p.album === "string" &&
      typeof p.preset === "string" &&
      typeof p.fav === "boolean" &&
      (p.note === undefined || typeof p.note === "string"),
  );
  check(
    Number.isSafeInteger(p.frames) &&
      p.frames > 0 &&
      Number.isInteger(p.rate) &&
      p.rate >= 8000 &&
      p.rate <= 192000 &&
      Number.isFinite(p.date) &&
      Number.isFinite(p.latency) &&
      Number.isFinite(p.inputLatency) &&
      Number.isFinite(p.offset),
  );
  fx(p.fx);
  if (p.mix === undefined) return;
  check(
    p.mix &&
      (p.mix.mastering === undefined ||
        ["Off", "Natural", "Punchy"].includes(p.mix.mastering)) &&
      Array.isArray(p.mix.tracks) &&
      p.mix.tracks.length >= 2 &&
      p.mix.tracks.length <= 8 &&
      Number.isFinite(p.mix.master) &&
      Math.abs(p.mix.master) <= 60,
  );
  if (p.mix.cues !== undefined)
    check(
      Array.isArray(p.mix.cues) &&
        p.mix.cues.length <= 200 &&
        p.mix.cues.every(
          (c) =>
            c &&
            typeof c.name === "string" &&
            c.name.length <= 40 &&
            Number.isFinite(c.start) &&
            Number.isFinite(c.end) &&
            c.start >= 0 &&
            c.end >= c.start &&
            c.end <= p.frames / p.rate + 1e-6,
        ),
    );
  const ids = new Set();
  p.mix.tracks.forEach((t, i) => {
    check(
      t &&
        typeof t.name === "string" &&
        typeof t.preset === "string" &&
        typeof t.layer === "string" &&
        typeof t.mute === "boolean" &&
        typeof t.solo === "boolean",
    );
    if (i > 1) {
      check(t.layer && !ids.has(t.layer));
      ids.add(t.layer);
    }
    check(
      Number.isFinite(t.volume) &&
        Math.abs(t.volume) <= 60 &&
        Number.isFinite(t.offset) &&
        Math.abs(t.offset) <= 1000,
    );
    fx(t.fx, true);
    check(
      Array.isArray(t.bypass) &&
        t.bypass.every((k) => typeof k === "string" && Object.hasOwn(flat, k)),
    );
    check(Array.isArray(t.clips) && t.clips.length <= 10000);
    // Repeated phrases may reference the same source interval.
    for (const c of t.clips) {
      check(
        c &&
          [c.a, c.b, c.fadeIn, c.fadeOut].every(Number.isFinite) &&
          (c.gain === undefined ||
            (Number.isFinite(c.gain) && c.gain >= -60 && c.gain <= 18)) &&
          (c.muted === undefined || typeof c.muted === "boolean") &&
          (c.shift === undefined ||
            (Number.isFinite(c.shift) &&
              Math.abs(c.shift) <= p.frames / p.rate + 1)) &&
          c.a >= 0 &&
          c.b > c.a &&
          c.b <= p.frames / p.rate + 1e-6 &&
          c.fadeIn >= 0 &&
          c.fadeOut >= 0,
      );
    }
  });
}
