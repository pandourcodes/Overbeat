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
  await page.getByText("Vocal 2", { exact: true }).waitFor();
  await page.getByText("Magic Mix").click();
  await page.getByText("Mix & Master", { exact: true }).click();
  await page.locator(".labels").getByText("Lead vocal").click();
  await page.getByText("Match backing audio").click();
  await page.getByText(/No consistent backing/).waitFor();
  await page.getByText("-10 ms", { exact: true }).click();
  page.once("dialog", (d) => d.dismiss());
  await page.getByText("My Library", { exact: true }).click();
  await page.getByTitle("Undo", { exact: true }).click();
  await page.getByTitle("Redo", { exact: true }).click();
  await page.getByText("Save", { exact: true }).click();
  await page.getByText("Saved locally").waitFor();
  await page.reload();
  await page.getByText("Vocal 2", { exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Natural", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await page.locator(".timing input").inputValue(), "-10");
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
