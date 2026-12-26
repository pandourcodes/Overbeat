import { useRef, useState } from "react";
import { modes, render, type Mode } from "./audio/render";
import { encode, download } from "./audio/export";
import { settings, type Mix } from "./model";
import type { Block } from "./db";
export function ExportDialog({
  name,
  mix,
  b,
  rate,
  close,
}: {
  name: string;
  mix: Mix;
  b: Block;
  rate: number;
  close: () => void;
}) {
  const [mode, choose] = useState<Mode>("Full mix"),
    [filename, rename] = useState(name),
    [format, set] = useState(settings().format),
    [quality, bitrate] = useState(192),
    [message, say] = useState(""),
    [busy, lock] = useState(false),
    cancel = useRef(new AbortController());
  async function run() {
    lock(true);
    say("Rendering mix…");
    const signal = (cancel.current = new AbortController()).signal;
    try {
      const audio = await render(b, rate, mix, mode);
      signal.throwIfAborted();
      const blob = await encode(
        audio,
        format,
        quality,
        (n) => say("Encoding · " + n + "%"),
        signal,
      );
      signal.throwIfAborted();
      download(blob, filename);
      say("Encoded · download requested");
    } catch (e) {
      say(signal.aborted ? "Export cancelled" : String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div className="overlay">
      <section
        className="panel grid gap-4"
        role="dialog"
        aria-label="Export audio"
      >
        <h2>Export audio</h2>
        <input
          aria-label="File name"
          disabled={busy}
          value={filename}
          onChange={(e) => rename(e.target.value)}
        />
        <select
          aria-label="Audio source"
          disabled={busy}
          value={mode}
          onChange={(e) => choose(e.target.value as Mode)}
        >
          {modes.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <div className="tools">
          <select
            aria-label="File format"
            disabled={busy}
            value={format}
            onChange={(e) => set(e.target.value)}
          >
            <option>WAV</option>
            <option>MP3</option>
          </select>
          {format === "MP3" ? (
            <select
              aria-label="MP3 quality"
              disabled={busy}
              value={quality}
              onChange={(e) => bitrate(+e.target.value)}
            >
              {[128, 192, 256, 320].map((k) => (
                <option key={k} value={k}>
                  {k} kbps
                </option>
              ))}
            </select>
          ) : (
            <small>16-bit PCM · {rate} Hz</small>
          )}
        </div>
        <small>
          {message ||
            (mode === "Full mix"
              ? "Mastering · " +
                (mix.mastering || "Off") +
                " · follows mute and solo"
              : "Mastering excluded · stems ignore mute and solo")}
        </small>
        <div className="tools">
          <button
            disabled={busy || !filename.trim()}
            className="primary"
            onClick={run}
          >
            Export
          </button>
          <button onClick={() => (busy ? cancel.current.abort() : close())}>
            {busy ? "Cancel" : "Close"}
          </button>
        </div>
      </section>
    </div>
  );
}
