import { chromium } from "playwright-core";
import path from "node:path";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const dir = path.resolve(process.env.TEST_DIST || "dist");
const ctx = await chromium.launchPersistentContext("", {
  executablePath:
    process.env.BROWSER_PATH ||
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  headless: true,
  args: [
    "--mute-audio",
    "--use-fake-device-for-media-stream",
    "--auto-accept-camera-and-microphone-capture",
    "--disable-extensions-except=" + dir,
    "--load-extension=" + dir,
    "--autoplay-policy=no-user-gesture-required",
  ],
});
try {
  const sw =
    ctx.serviceWorkers()[0] ||
    (await ctx.waitForEvent("serviceworker", { timeout: 10000 }));
  const base = sw.url().replace("background.js", "");
  console.log(base);
  const page = await ctx.newPage(),
    audio = await ctx.newPage();
  const errors = [];
  for (const p of [page, audio]) {
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("console", (m) => {
      if (m.type() === "error") console.error(m.text());
    });
  }
  await page.goto(base + "studio.html#Home");
  await page.getByText("Record your first song").waitFor();
  await page.screenshot({ path: ".test-profile/home.png" });
  await page.getByRole("button", { name: "Record", exact: true }).click();
  await page.getByText("Allow microphone", { exact: true }).click();
  await page.getByText("Check access", { exact: true }).waitFor();
  const popup = await ctx.newPage();
  await popup.goto(base + "popup.html");
  await popup.getByText("Start recording").waitFor();
  await popup.locator(".popup").screenshot({ path: ".test-profile/popup.png" });
  await popup.close();
  await sw.evaluate(async () => {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: [chrome.offscreen.Reason.USER_MEDIA],
      justification: "Test local audio document",
    });
    const s = await chrome.runtime.sendMessage({ to: "audio", cmd: "status" });
    if (s.phase !== "Idle") throw Error("Offscreen startup failure");
    await chrome.offscreen.closeDocument();
  });
  await audio.goto(base + "offscreen.html");
  await audio.evaluate(() => {
    const c = new AudioContext();
    let i = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      const osc = c.createOscillator(),
        out = c.createMediaStreamDestination(),
        g = c.createGain();
      osc.frequency.value = [440, 330, 440, 220][i++];
      g.gain.value = 0.25;
      osc.connect(g).connect(out);
      osc.start();
      return out.stream;
    };
  });
  const send = (cmd) =>
    page.evaluate(
      (cmd) =>
        chrome.runtime.sendMessage({
          to: "audio",
          cmd,
          title: "Fixture",
          fx: {},
          settings: { gain: 0, offset: 0, preset: "Dry" },
        }),
      cmd,
    );
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 2; i++) {
    let st = await send("start");
    console.log(st);
    assert.equal(st.phase, "Recording");
    await wait(1300);
    await send("pause");
    await wait(250);
    const paused = await send("status");
    await wait(250);
    assert.equal((await send("status")).seconds, paused.seconds);
    await send("pause");
    await wait(1200);
    await send("stop");
    await wait(450);
    st = await send("status");
    assert.ok(st.id && !st.error);
    assert.equal(st.phase, "Idle");
  }
  await page.goto(base + "studio.html#My%20Library");
  await page.reload();
  await page.getByText("Fixture", { exact: true }).first().waitFor();
  await page.getByText("Open", { exact: true }).first().click();
  await page.getByLabel("Add vocal layer").selectOption({ index: 1 });
  await page.locator(".labels").getByText("Vocal 2", { exact: true }).waitFor();
  await page.bringToFront();
  const gain = page.getByLabel("Lead vocal volume", { exact: true });
  const backing = page.getByLabel("Instrumental volume", { exact: true });
  await gain.press("ArrowLeft");
  await backing.press("ArrowLeft");
  await page.keyboard.press("Control+z");
  assert.equal(await backing.inputValue(), "0");
  assert.equal(await gain.inputValue(), "-1");
  await page.keyboard.press("Control+y");
  assert.equal(await backing.inputValue(), "-1");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  assert.equal(await gain.inputValue(), "0");
  console.log("Separate slider steps and focused Ctrl+Y passed");
  const lane = page.locator(".lane").nth(1);
  await lane.scrollIntoViewIfNeeded();
  const rect = await lane.boundingBox();
  await page.mouse.move(rect.x + rect.width * 0.2, rect.y + 60);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * 0.8, rect.y + 60, { steps: 4 });
  await page.mouse.up();
  await page.getByText("Split", { exact: true }).click();
  assert.ok(await page.getByTitle("Redo", { exact: true }).isDisabled());
  assert.equal(await lane.locator(".grip").count(), 3);
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".lane")[1].querySelectorAll(".grip").length ===
      1,
  );
  await page.keyboard.press("Control+y");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".lane")[1].querySelectorAll(".grip").length ===
      3,
  );
  page.once("dialog", (d) => d.accept("Chorus"));
  await page.getByText("Mark section", { exact: true }).click();
  await page.getByText("Deselect", { exact: true }).click();
  await page.getByTitle("Chorus", { exact: true }).click();
  await page.getByText("Play selection", { exact: true }).click();
  await page.waitForFunction(() =>
    document.querySelector('[title="Play or pause"] svg.lucide-pause'),
  );
  await page.waitForFunction(() =>
    document.querySelector('[title="Play or pause"] svg.lucide-play'),
  );
  await lane.locator(".grip").first().click();
  await page.keyboard.press("Control+d");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".lane")[1].querySelectorAll(".grip").length ===
      4,
  );
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+Shift+z");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".lane")[1].querySelectorAll(".grip").length ===
      4,
  );
  await page.getByTitle("Undo", { exact: true }).click();
  await page.keyboard.press("Control+x");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".lane")[1].querySelectorAll(".grip").length ===
      2,
  );
  await page.keyboard.press("Control+v");
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".lane")[1].querySelectorAll(".grip").length ===
      3,
  );
  await page.getByTitle("Chorus", { exact: true }).click();
  console.log("History, marker, selection playback and phrase edits passed");
  await page.getByText("Mute clip", { exact: true }).click();
  assert.match(await lane.locator(".grip").nth(1).innerText(), /Muted/);
  await page.getByText("Unmute clip", { exact: true }).click();
  await page.getByRole("button", { name: /Record ad-lib/ }).click();
  await page.getByText("Start ad-lib", { exact: true }).click();
  await page
    .locator(".labels")
    .getByText("Ad-lib 1", { exact: true })
    .waitFor({ timeout: 15000 });
  const grip = page.locator(".lane").nth(3).locator(".grip");
  await grip.scrollIntoViewIfNeeded();
  const hit = await grip.boundingBox();
  await page.mouse.move(hit.x + 10, hit.y + 8);
  await page.mouse.down();
  await page.mouse.move(hit.x + 34, hit.y + 8, { steps: 4 });
  await page.mouse.up();
  const moved = await grip.boundingBox();
  assert.ok(Math.abs(moved.x - hit.x - 24) < 2);
  await page.getByTitle("Undo", { exact: true }).click();
  await grip.click();
  await page.getByText("Later 10 ms").click();
  await page.locator(".clipTools input").press("ArrowLeft");
  await grip.filter({ hasText: "-1 dB" }).waitFor();
  console.log("Recorded ad-lib and edited phrase");
  await page.getByRole("button", { name: "Master", exact: true }).click();
  await page.getByText("Magic Mix").click();
  await page.getByText("Mix & Master", { exact: true }).click();
  await page.locator(".labels").getByText("Lead vocal").click();
  assert.equal(
    await page
      .getByText(/^(Timing|Pitch guide.*|Match backing audio)$/)
      .count(),
    0,
  );
  await page.getByText("-10 ms", { exact: true }).click();
  page.once("dialog", (d) => d.dismiss());
  await page.getByText("My Library", { exact: true }).click();
  await page.getByTitle("Undo", { exact: true }).click();
  await page.getByTitle("Redo", { exact: true }).click();
  await page.getByText("Save", { exact: true }).click();
  await page.getByText("Saved locally").waitFor();
  await page.reload();
  await page.locator(".labels").getByText("Vocal 2", { exact: true }).waitFor();
  await page.getByTitle("Chorus", { exact: true }).waitFor();
  for (const style of ["Rap", "Lo-Fi", "Acoustic"]) {
    const btn = page.getByRole("button", { name: style, exact: true });
    await btn.click();
    assert.equal(
      await page.getByLabel("Vocal preset", { exact: true }).inputValue(),
      style === "Rap" ? "Rapper" : style,
    );
    await page.getByTitle("Undo", { exact: true }).click();
  }
  for (const width of [1440, 1024, 800, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
    await page.screenshot({ path: ".test-profile/studio-" + width + ".png" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
      "Overflow at " + width,
    );
  }
  await page.getByRole("button", { name: "Master", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "Natural", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await page.locator(".timing input").inputValue(), "-10");
  assert.equal(await page.locator(".lane").nth(1).locator(".grip").count(), 3);
  assert.match(
    await page.locator(".lane").nth(3).locator(".grip").innerText(),
    /-1 dB/,
  );
  const adlib = await page.evaluate(async () => {
    const id = location.hash.split("/")[1];
    const db = await new Promise((resolve) => {
      const req = indexedDB.open("overbeat");
      req.onsuccess = () => resolve(req.result);
    });
    const read = (name, key) =>
      new Promise((resolve) => {
        const req = db.transaction(name).objectStore(name).get(key);
        req.onsuccess = () => resolve(req.result);
      });
    const p = await read("projects", id),
      samples = (await read("audio", [id, 1e9]))[1],
      clip = p.mix.tracks[3].clips[0];
    return {
      shift: clip.shift,
      inside: samples.some((x) => x !== 0),
      leading: samples
        .slice(0, Math.round(clip.a * p.rate))
        .every((x) => x === 0),
      trailing: samples
        .slice(Math.round(clip.b * p.rate))
        .every((x) => x === 0),
    };
  });
  assert.deepEqual(adlib, {
    shift: 0.01,
    inside: true,
    leading: true,
    trailing: true,
  });
  console.log("Ad-lib audio and timing survived reload");
  await page.getByTitle("Play or pause").click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: ".test-profile/studio.png" });
  await page.getByText("Export", { exact: true }).click();
  for (const format of ["WAV", "MP3", "WAV"]) {
    const original =
      format === "WAV" &&
      (await page.locator(".overlay select").nth(1).inputValue()) === "MP3";
    if (original)
      await page
        .locator(".overlay select")
        .first()
        .selectOption("Original vocals");
    await page.locator(".overlay select").nth(1).selectOption(format);
    const download = page.waitForEvent("download");
    await page.locator(".overlay").getByText("Export", { exact: true }).click();
    const buf = await fs.readFile(await (await download).path());
    const result = await page.evaluate(async (data) => {
      const c = new AudioContext();
      const b = await c.decodeAudioData(
        Uint8Array.from(atob(data), (v) => v.charCodeAt(0)).buffer,
      );
      const x = b.getChannelData(0);
      return [
        b.duration,
        ...[220, 440, 330].map((f) => {
          // Sum magnitudes, since pausing can reverse phase between sections.
          const window = Math.round(b.sampleRate / 10);
          let sum = 0;
          for (let start = 0; start + window <= x.length; start += window) {
            let a = 0,
              d = 0;
            for (let i = start; i < start + window; i++) {
              const t = (i * 2 * Math.PI * f) / b.sampleRate;
              a += x[i] * Math.sin(t);
              d += x[i] * Math.cos(t);
            }
            sum += Math.hypot(a, d);
          }
          return sum / x.length;
        }),
      ];
    }, buf.toString("base64"));
    console.log(original ? "Original vocal" : format, result);
    assert.ok(
      result[0] > 2 &&
        result[0] < 3.2 &&
        result[1] > 0.005 &&
        (original
          ? result[2] < 0.005 && result[3] < 0.005
          : result[2] > 0.005 && result[3] > 0.005),
    );
  }
  await page.locator(".overlay").getByText("Close").click();
  await page.getByText("My Library", { exact: true }).click();
  await page.getByTitle("Favourite", { exact: true }).first().click();
  await page.getByText("Favourites", { exact: true }).click();
  await page.locator("article").nth(1).waitFor({ state: "detached" });
  await page.getByTitle("Project actions").first().click();
  const pending = page.waitForEvent("download");
  await page.getByText("Backup", { exact: true }).first().click();
  const file = await pending;
  await page.getByText("Settings", { exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "fixture.zip",
    mimeType: "application/zip",
    buffer: await fs.readFile(await file.path()),
  });
  await page.locator("article").nth(2).waitFor();
  await page.getByTitle("Change view").click();
  await page.getByPlaceholder("Search recordings").fill("missing");
  await page.getByText("No matching recordings").waitFor();
  await page.getByPlaceholder("Search recordings").fill("");
  await page.getByTitle("Project actions").first().click();
  page.once("dialog", (d) => d.accept());
  await page.getByText("Delete", { exact: true }).click();
  await page.locator("article").nth(2).waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Popup, microphone setup, navigation guard, backup, restore, search and delete passed",
  );
} finally {
  await ctx.close();
}
