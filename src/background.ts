import { idle, type Status } from "./model";
let starting = false;
const exists = async () =>
  (
    await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    })
  ).length > 0;
async function badge(phase: string) {
  await chrome.action.setBadgeBackgroundColor({ color: "#c53254" });
  await chrome.action.setBadgeText({
    text:
      phase === "Idle"
        ? ""
        : phase === "Paused"
          ? "II"
          : phase === "Recording"
            ? "REC"
            : "…",
  });
}
async function run(m: { cmd: string; tabId: number }) {
  if (m.cmd === "start") {
    if (starting) throw Error("Already starting");
    starting = true;
    try {
      if (!(await exists()))
        await chrome.offscreen.createDocument({
          url: "offscreen.html",
          reasons: [chrome.offscreen.Reason.USER_MEDIA],
          justification:
            "Keep both audio inputs recording when the popup closes",
        });
      const s: Status = await chrome.runtime.sendMessage({
        to: "audio",
        cmd: "status",
      });
      if (s.phase !== "Idle") return s;
      const streamId = await chrome.tabCapture.getMediaStreamId({
        targetTabId: m.tabId,
      });
      return await chrome.runtime.sendMessage({ ...m, to: "audio", streamId });
    } finally {
      starting = false;
    }
  }
  if (!(await exists())) return idle;
  return chrome.runtime.sendMessage({ ...m, to: "audio" });
}
chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m.to === "badge") {
    void badge(m.phase);
    return;
  }
  if (m.to !== "worker") return;
  run(m).then(reply, (e) => reply({ ...idle, error: String(e) }));
  return true;
});
