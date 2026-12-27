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
import { validate } from "../src/validate.ts";
import { track } from "../src/model.ts";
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
test("reference notes use sub-sample pitch estimates", () => {
  for (const f of [110, 220, 261.63, 440, 523.25, 659.26])
    assert.ok(Math.abs(1200 * Math.log2(pitch(tone(f), 0, 48000) / f)) < 8);
});
test("backup validation rejects corrupt clip, effect and project metadata", () => {
  const p = {
    name: "Test",
    title: "Test",
    album: "",
    preset: "Dry",
    fav: false,
    frames: 48000,
    rate: 48000,
    date: 0,
    latency: 0,
    inputLatency: 0,
    offset: 0,
    fx: {},
    mix: { tracks: [track("Tab", 1), track("Lead", 1)], master: 0 },
  };
  validate(p);
  assert.throws(() => validate({ ...p, album: {} }));
  p.mix.tracks[1].clips[0].b = 2;
  assert.throws(() => validate(p));
  p.mix.tracks[1].clips[0].b = 1;
  p.mix.tracks[1].fx.reverb = 900;
  assert.throws(() => validate(p));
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

import { deviceOffset, sharedOffset } from "../src/audio/timing.ts";
import { compress, finishMix } from "../src/audio/master.ts";
test("detects a delayed backing copy at different sample rates without moving unrelated vocals", () => {
  assert.equal(deviceOffset(0.042, 0.01), -52);
  assert.equal(deviceOffset(0, 0), 0);
  let seed = 251;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (const rate of [44100, 48000]) {
    const x = Float32Array.from({ length: rate * 4 }, noise),
      delay = Math.round(0.137 * rate);
    const y = Float32Array.from(
      x,
      (_, i) => (x[i - delay] || 0) * 0.25 + noise() * 0.03,
    );
    assert.equal(sharedOffset(x, x, y, rate), -137);
    assert.equal(sharedOffset(x, x, Float32Array.from(x, noise), rate), null);
  }
  const periodic = Float32Array.from({ length: 144000 }, (_, i) =>
    Math.sin((i * 2 * Math.PI * 440) / 48000),
  );
  assert.equal(sharedOffset(periodic, periodic, periodic, 48000), null);
});
test("vocal compressor and both masters preserve impulse timing and stereo balance", () => {
  for (const style of ["Natural", "Punchy"]) {
    const x = new Float32Array(48000);
    x[7199] = 4;
    compress([x], 48000, -25, 5, 6, 160);
    const y = x.map((v) => v * 0.5);
    finishMix([x, y], 48000, style, 0);
    assert.equal(
      x.findIndex((v) => v !== 0),
      7199,
    );
    assert.ok(x[7199] > 0.8 && measure(x).peak < 0.872);
    assert.equal(y[7199], x[7199] / 2);
  }
});
test("mastering raises quiet mixes, leaves silence alone and respects trim", () => {
  const render = (style, db) => {
    const l = tone(440, 0.07);
    finishMix([l, l.slice()], 48000, style, db);
    // Include every sample. The mixer's activity gate excludes different samples at different levels.
    return Math.sqrt(l.reduce((sum, x) => sum + x * x, 0) / l.length);
  };
  assert.ok(render("Punchy", 0) > render("Natural", 0));
  assert.ok(render("Natural", 0) > render("Off", 0));
  assert.ok(
    Math.abs(render("Natural", -6) / render("Natural", 0) - 10 ** (-6 / 20)) <
      1e-6,
  );
  const blank = new Float32Array(500);
  finishMix([blank, blank.slice()], 48000, "Punchy", 0);
  assert.equal(measure(blank).peak, 0);
});

test("cutting a moved vocal phrase keeps edits in source time", () => {
  const source = [{ a: 0, b: 4, fadeIn: 0, fadeOut: 0 }];
  const clips = region(source, 1, 2, "Split");
  assert.deepEqual(
    clips.map((c) => [c.a, c.b]),
    [
      [0, 1],
      [1, 2],
      [2, 4],
    ],
  );
  const moved = { ...clips[1], shift: 0.5, gain: -6, muted: true };
  const cut = region([moved], 1.75, 2.25, "Delete");
  assert.deepEqual(
    cut.map((c) => [c.a, c.b, c.shift, c.gain, c.muted]),
    [
      [1, 1.25, 0.5, -6, true],
      [1.75, 2, 0.5, -6, true],
    ],
  );
  assert.deepEqual(region([moved], 0, 1, "Delete"), [moved]);
  assert.equal(source[0].b, 4);
});

import { copyPhrase, pastePhrase } from "../src/audio/arrange.ts";
test("paste repeats a phrase without rewriting adjacent audio", () => {
  const t = track("Vocal", 8);
  const part = copyPhrase(t, "1", 1, 2);
  const placed = pastePhrase(t, part, 4, 8);
  assert.deepEqual(
    placed.map((c) => [c.a, c.b, c.shift || 0]),
    [
      [0, 4, 0],
      [1, 2, 3],
      [5, 8, 0],
    ],
  );
  assert.equal(t.clips.length, 1);
  assert.equal(pastePhrase(t, part, 7.5, 8), null);
});
test("copy preserves the timing, gaps, gain and fades of moved clips", () => {
  const t = track("Ad-lib", 8, -100);
  t.clips = [
    { a: 1, b: 2, shift: 0.1, gain: -5, fadeIn: 0.1, fadeOut: 0 },
    { a: 3, b: 4, shift: 0.1, muted: true, fadeIn: 0, fadeOut: 0.1 },
  ];
  const part = copyPhrase(t, "adlib", 1, 4);
  const clips = pastePhrase(t, part, 5, 8);
  assert.equal(clips.length, 4);
  assert.ok(Math.abs(clips[2].a + clips[2].shift - 0.1 - 5) < 1e-6);
  assert.equal(clips[2].gain, -5);
  assert.equal(clips[2].fadeIn, 0.1);
  assert.equal(clips[3].muted, true);
  assert.equal(clips[3].fadeOut, 0.1);
});
