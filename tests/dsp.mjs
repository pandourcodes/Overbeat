import test from "node:test";
import assert from "node:assert/strict";
import {
  measure,
  pitch,
  correction,
  processVoice,
  region,
  balance,
} from "../src/audio/dsp.ts";
import { flat } from "../src/model.ts";
const tone = (f, v = 0.25) =>
  Float32Array.from(
    { length: 48000 },
    (_, i) => v * Math.sin((i * 2 * Math.PI * f) / 48000),
  );
test("detects A3 and corrects a sharp note toward the scale", () => {
  assert.ok(Math.abs(pitch(tone(220), 0, 48000) - 220) < 4);
  assert.ok(correction(225, { ...flat, tune: 100 }) < -0.3);
  assert.equal(pitch(tone(0), 0, 48000), 0);
});
test("gate, peak measurement, balancing and dry identity", () => {
  const x = tone(410, 0.001);
  assert.deepEqual(processVoice(x, 48000, flat), x);
  assert.equal(measure(processVoice(x, 48000, { ...flat, gate: -30 })).peak, 0);
  assert.ok(balance(tone(440, 0.9), -18) < 0);
  assert.equal(balance(tone(0), -18), 0);
});
test("region edits preserve original and absolute times", () => {
  const a = [{ a: 0, b: 3, fadeIn: 0, fadeOut: 0 }];
  assert.deepEqual(
    region(a, 1, 2, "Delete").map((c) => [c.a, c.b]),
    [
      [0, 1],
      [2, 3],
    ],
  );
  assert.equal(region(a, 1, 2, "Fade in")[1].fadeIn, 1);
  assert.equal(a.length, 1);
});
