import { deviceOffset } from "./audio/timing";
import { append, save } from "./db";
import {
  idle,
  type Project,
  type Status,
  type Settings,
  type FX,
} from "./model";
let state = { ...idle },
  ctx: AudioContext | undefined,
  node: AudioWorkletNode | undefined,
  p: Project | undefined;
let watchdog: number | undefined;
let streams: MediaStream[] = [],
  pending = Promise.resolve(),
  written = 0,
  failed = "",
  reason = "";
function phase(phase: string) {
  state.phase = phase;
  void chrome.runtime.sendMessage({ to: "badge", phase }).catch(() => {});
}
function release() {
  clearTimeout(watchdog);
  streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
  streams = [];
  void ctx?.close();
  ctx = undefined;
  node = undefined;
}
async function finish() {
  if (!ctx) return;
  release();
  await pending;
  if (p?.frames) {
    p.finished = true;
    p.note = failed || reason;
    try {
      await save(p);
    } catch {
      failed = "Could only save earlier chunks. Check free space.";
    }
  }
  state = {
    ...idle,
    error: failed || reason,
    id: p?.frames ? p.id : undefined,
  };
  p = undefined;
  phase("Idle");
}
function stop(why = "") {
  if (!node || state.phase === "Saving") return;
  watchdog = window.setTimeout(() => {
    failed = "Recording interrupted. Saved completed chunks.";
    void finish();
  }, 3500);
  reason = why;
  phase("Saving");
  node.port.postMessage("stop");
}
async function start(m: {
  title: string;
  streamId: string;
  settings: Settings;
  fx: Partial<FX>;
}) {
  const s = m.settings;
  state = { ...idle, title: m.title };
  phase("Connecting");
  written = 0;
  failed = reason = "";
  try {
    const tab = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: m.streamId,
        },
      } as MediaTrackConstraints,
    });
    streams.push(tab);
    ctx = new AudioContext();
    await ctx.resume();
    const source = ctx.createMediaStreamSource(tab);
    source.connect(ctx.destination);
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: s.device ? { exact: s.device } : undefined,
        echoCancellation: s.echo,
        noiseSuppression: s.noise,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    streams.push(mic);
    await ctx.audioWorklet.addModule("recorder.js");
    const rate = ctx.sampleRate;
    p = {
      id: crypto.randomUUID(),
      title: m.title,
      name: m.title,
      date: Date.now(),
      frames: 0,
      chunks: 0,
      finished: false,
      rate,
      album: "",
      fav: false,
      latency: (ctx.baseLatency || 0) + (ctx.outputLatency || 0),
      inputLatency:
        (mic.getAudioTracks()[0].getSettings() as { latency?: number })
          .latency || 0,
      offset: s.offset,
      preset: s.preset,
      fx: m.fx,
    };
    if (s.autoTiming) p.offset = deviceOffset(p.latency, p.inputLatency);
    state.id = p.id;
    node = new AudioWorkletNode(ctx, "recorder", { numberOfInputs: 2 });
    source.connect(node, 0, 0);
    const voice = ctx.createMediaStreamSource(mic);
    voice.connect(node, 0, 1);
    if (s.monitor) {
      const g = ctx.createGain();
      g.gain.value = 10 ** (s.gain / 20);
      voice.connect(g).connect(ctx.destination);
    }
    node.connect(ctx.destination);
    node.port.onmessage = ({ data }) => {
      if (data === "done") {
        void finish();
        return;
      }
      if (data.block) {
        written += data.block[0].length;
        pending = pending
          .then(async () => {
            if (!failed) await append(p!, data.block);
          })
          .catch((e) => {
            failed = "Storage write failed. Earlier chunks retained. " + e;
            stop();
          });
      } else {
        state.seconds = (written + data.n) / rate;
        state.levels = data.levels;
      }
    };
    node.onprocessorerror = () => {
      failed = "Audio engine interrupted";
      phase("Saving");
      void finish();
    };
    for (const stream of streams)
      for (const t of stream.getTracks()) {
        if (t.readyState === "ended") throw Error("Audio source closed");
        t.onended = () => stop("Audio source disconnected");
      }
    ctx.onstatechange = () => {
      if (ctx && ctx.state !== "running" && state.phase !== "Saving")
        stop("Audio device interrupted");
    };
    phase("Recording");
    node.port.postMessage("record");
  } catch (e) {
    const stage = ["Tab audio", "Microphone", "Audio processing"][
      streams.length
    ];
    release();
    p = undefined;
    state = { ...idle, error: stage + " · " + String(e) };
    phase("Idle");
  }
}
chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m.to !== "audio") return;
  if (m.cmd === "start" && state.phase === "Idle") {
    start(m).then(() => reply(state));
    return true;
  }
  if (["Recording", "Paused"].includes(state.phase)) {
    if (m.cmd === "stop") stop();
    if (m.cmd === "pause") {
      const pause = state.phase === "Recording";
      phase(pause ? "Paused" : "Recording");
      node?.port.postMessage(pause ? "pause" : "record");
      state.levels = [0, 0];
    }
  }
  reply(state);
});
