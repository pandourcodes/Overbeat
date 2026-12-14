import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const duration = Number(process.env.CAPTURE_SECONDS || 3);
const dir = resolve("dist");
const id = createHash("sha256")
  .update(Buffer.from(dir, process.platform === "win32" ? "utf16le" : "utf8"))
  .digest("hex")
  .slice(0, 32)
  .replace(/./g, (x) => String.fromCharCode(97 + parseInt(x, 16)));
const ctx = await chromium.launchPersistentContext("", {
  executablePath:
    process.env.BROWSER_PATH ||
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
  args: [
    "--mute-audio",
    "--load-extension=" + dir,
    "--disable-extensions-except=" + dir,
    "--use-fake-device-for-media-stream",
    "--auto-accept-camera-and-microphone-capture",
    "--allowlisted-extension-id=" + id,
    "--autoplay-policy=no-user-gesture-required",
  ],
});
try {
  setTimeout(() => ctx.close(), (duration + 30) * 1000).unref();
  const sw =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
  console.log(sw.url(), id);

  const studio = await ctx.newPage();
  await studio.goto(sw.url().replace("background.js", "studio.html"));
  console.log(
    await studio.evaluate(async () => {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      const label = mic.getAudioTracks()[0].label;
      mic.getTracks().forEach((t) => t.stop());
      return label;
    }),
  );
  const tab = await ctx.newPage();
  await tab.route("http://localhost/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>Test song</title>",
    }),
  );
  await tab.goto("http://localhost/song");
  await tab.evaluate(() => {
    const c = new AudioContext(),
      o = c.createOscillator(),
      g = c.createGain();
    g.gain.value = 0;
    o.connect(g).connect(c.destination);
    o.start();
    window.tone = c;
  });
  const tabId = await sw.evaluate(
    async () =>
      (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id,
  );
  const send = (cmd) =>
    studio.evaluate(
      ({ cmd, tabId }) =>
        chrome.runtime.sendMessage({
          cmd,
          to: "worker",
          tabId,
          title: "Tab test",
          settings: { gain: 0, offset: 0, preset: "Dry" },
          fx: {},
        }),
      { cmd, tabId },
    );
  console.log(tabId, await tab.evaluate(() => window.tone.state));
  const s = await send("start");
  console.log(s);
  assert.equal(s.phase, "Recording");
  await studio.bringToFront();
  await studio.waitForTimeout(duration * 1000 + 150);
  const running = await send("status");
  console.log(running);
  assert.ok(Math.abs(running.seconds - duration) < 2);
  await tab.close();
  await studio.waitForTimeout(1400);
  const end = await send("status");
  console.log(end);
  assert.equal(end.phase, "Idle");
  assert.ok(end.id);
  const stats = await studio.evaluate(async (id) => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open("overbeat");
      req.onsuccess = () => resolve(req.result);
    });
    const read = (store, key) =>
      new Promise((resolve) => {
        const req = db.transaction(store).objectStore(store).get(key);
        req.onsuccess = () => resolve(req.result);
      });
    const p = await read("projects", id);
    const levels = [0, 0, 0];
    let frames = 0;
    for (let j = 0; j < p.chunks; j++) {
      const block = await read("audio", [id, j]);
      frames += block[0].length;
      block.forEach((x, i) => {
        if (x.length !== block[0].length) throw Error("Unequal channels");
        for (const sample of x)
          levels[i] = Math.max(levels[i], Math.abs(sample));
      });
    }
    return {
      levels,
      frames,
      seconds: frames / p.rate,
      complete: p.finished && p.frames === frames,
    };
  }, end.id);
  console.log(stats);
  assert.ok(
    stats.complete &&
      stats.levels[0] === 0 &&
      stats.levels[1] === 0 &&
      stats.levels[2] > 0.01 &&
      Math.abs(stats.seconds - duration) < 2,
  );
} finally {
  await ctx.close();
}
