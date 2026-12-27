import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { command, settings, time, type Mix, type Project } from "./model";
import { deviceOffset } from "./audio/timing";
import { render } from "./audio/render";
import type { Block } from "./db";
type Props = {
  p: Project;
  b: Block;
  mix: Mix;
  start: number;
  end: number;
  close: () => void;
  keep: (samples: Float32Array, from: number, to: number) => void;
};
export function Adlib({ p, b, mix, start, end, close, keep }: Props) {
  const [phase, set] = useState("Ready"),
    [position, seek] = useState(start),
    [error, report] = useState(""),
    [peak, meter] = useState(0);
  const session = useRef<{ release: () => void; stop: () => void } | null>(
    null,
  );
  useEffect(() => {
    const guard = (e: Event) => {
      if (session.current) e.preventDefault();
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (session.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("leave-editor", guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("leave-editor", guard);
      window.removeEventListener("beforeunload", unload);
      session.current?.release();
    };
  }, []);
  async function record() {
    if (session.current) return;
    set("Preparing");
    report("");
    const s = settings();
    let stream: MediaStream | undefined,
      ctx: AudioContext | undefined,
      frame = 0,
      done = false;
    function release() {
      done = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      session.current = null;
    }
    function fail(e: unknown) {
      if (done) return;
      release();
      report(String(e));
      set("Ready");
    }
    session.current = { release, stop: () => {} };
    try {
      if ((await command("status")).phase !== "Idle")
        throw Error("Stop the tab recorder before adding an ad-lib.");
      if (done) return;
      const c = (ctx = new AudioContext({ sampleRate: p.rate }));
      await c.resume();
      const song = await render(b, p.rate, mix);
      if (done) return;
      await c.audioWorklet.addModule("adlib.js");
      if (done) return;
      const mic = (stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          deviceId: s.device ? { exact: s.device } : undefined,
          autoGainControl: false,
          echoCancellation: s.echo,
          noiseSuppression: s.noise,
        },
      }));
      if (done) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      const input = mic.getAudioTracks()[0];
      const latency =
        (input.getSettings() as { latency?: number }).latency || 0;
      const offset = s.autoTiming
        ? deviceOffset((c.baseLatency || 0) + (c.outputLatency || 0), latency)
        : s.offset;
      const node = new AudioWorkletNode(c, "adlib", {
        channelCount: 1,
        channelCountMode: "explicit",
      });
      const player = c.createBufferSource();
      player.buffer = song;
      player.connect(c.destination);
      c.createMediaStreamSource(mic).connect(node).connect(c.destination);
      const data = new Float32Array(p.frames);
      const first = Math.round(start * p.rate),
        last = Math.round(end * p.rate);
      let at = first;
      const when = c.currentTime + 2;
      const captureStart = Math.round((when - offset / 1000) * p.rate);
      function stop() {
        if (!done) {
          cancelAnimationFrame(frame);
          set("Finishing");
          node.port.postMessage({ stop: true });
        }
      }
      session.current = { release, stop };
      input.onended = stop;
      node.onprocessorerror = () => fail("Audio input stopped. Try again.");
      c.onstatechange = () => {
        if (!done && c.state !== "running")
          fail("Audio device interrupted. Try again.");
      };
      node.port.onmessage = ({ data: chunk }) => {
        if (done) return;
        if (chunk === "done") {
          if (at === first) {
            fail("No audio captured. Try again.");
            return;
          }
          release();
          keep(data, first / p.rate, at / p.rate);
          return;
        }
        data.set(chunk, at);
        at += chunk.length;
        let max = 0;
        for (const x of chunk) max = Math.max(max, Math.abs(x));
        meter(max);
      };
      node.port.postMessage({
        start: captureStart,
        end: captureStart + last - first,
      });
      const lead = Math.min(start, 2);
      player.start(when - lead, start - lead, end - start + lead);
      function tick() {
        if (done) return;
        const elapsed = c.currentTime - when;
        seek(Math.min(end, start + elapsed));
        set(elapsed < 0 ? "Get ready" : "Recording");
        frame = requestAnimationFrame(tick);
      }
      tick();
    } catch (e) {
      fail(e);
    }
  }
  return (
    <div className="overlay">
      <section
        className="panel grid gap-4"
        role="dialog"
        aria-label="Record ad-lib"
      >
        <h2>Record ad-lib</h2>
        <small>
          {start.toFixed(2)} s – {end.toFixed(2)} s · New vocal layer
        </small>
        {phase === "Ready" ? (
          <>
            <p>
              Use headphones. You’ll hear up to two seconds of your mix before
              recording starts. Only your mic goes on the new layer.
            </p>
            <button className="primary" onClick={record}>
              <Mic />
              Start ad-lib
            </button>
          </>
        ) : (
          <>
            <strong role="status">
              {phase === "Get ready"
                ? "Get ready · " + Math.ceil(start - position)
                : phase === "Recording"
                  ? "● Recording · " + time(position)
                  : phase}
            </strong>
            <progress
              value={Math.max(0, position - start)}
              max={end - start}
              className="w-full"
            />
            <meter
              aria-label="Microphone level"
              className="w-full"
              value={peak}
              max={1}
            />
            {phase === "Recording" && (
              <button
                className="danger"
                onClick={() => session.current?.stop()}
              >
                <Square />
                Stop &amp; keep
              </button>
            )}
          </>
        )}
        {error && <small role="alert">{error}</small>}
        <button
          onClick={() => {
            session.current?.release();
            close();
          }}
        >
          {phase === "Ready" ? "Cancel" : "Discard"}
        </button>
      </section>
    </div>
  );
}
