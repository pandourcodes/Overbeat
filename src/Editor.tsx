import { useEffect, useRef, useState } from "react";
import {
  Undo2,
  Redo2,
  Play,
  Pause,
  Download,
  Save,
  WandSparkles,
  Repeat,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  track,
  type Project,
  type Track,
  type Mix,
  initial,
  time,
} from "./model";
import { read, saveMix, list, type Block } from "./db";
import { region } from "./audio/dsp";
import { magic, render } from "./audio/render";
import { Timing } from "./Timing";
import { styles } from "./audio/master";
import { PitchView } from "./PitchView";
import { Wave } from "./Wave";
import { Effects } from "./Effects";
import { Slider } from "./shared";
import { ExportDialog } from "./ExportDialog";
import "./editor.css";
export function Editor({
  project: p,
  reload,
  exporting,
}: {
  project: Project;
  reload: () => Promise<void>;
  exporting: boolean;
}) {
  const saved = useRef(p);
  const dirty = useRef(false);
  useEffect(() => {
    function guard(e: Event) {
      if (dirty.current && !confirm("Discard your unsaved Studio edits?"))
        e.preventDefault();
    }
    function unload(e: BeforeUnloadEvent) {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("leave-editor", guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("leave-editor", guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);
  const [takes, choices] = useState<Project[]>([]);
  useEffect(() => {
    list().then((items) =>
      choices(items.filter((q) => q.finished && q.id !== p.id)),
    );
  }, [p.id]);
  const layers = useRef(new Map<string, Float32Array>());
  const [base, set] = useState<Block>(),
    [name, rename] = useState(p.name),
    [mix, update] = useState(p.mix || initial(p)),
    [past, back] = useState<Mix[]>([]),
    [future, forward] = useState<Mix[]>([]),
    [index, select] = useState(1),
    [zoom, scale] = useState(1),
    [raw, compare] = useState(false),
    [dialog, show] = useState(exporting);
  const [pos, seek] = useState(0),
    [range, mark] = useState([0, 0]),
    [loop, repeat] = useState(false),
    [playing, play] = useState(false),
    [busy, lock] = useState(false),
    [message, say] = useState("Loading tracks…");
  const ctx = useRef<AudioContext | null>(null),
    src = useRef<AudioBufferSourceNode | null>(null),
    frame = useRef(0),
    cache = useRef<AudioBuffer | null>(null),
    anchor = useRef(0),
    lastChange = useRef(0);
  const b = base
    ? [
        ...base.slice(0, 3),
        ...mix.tracks.slice(2).map((v) => layers.current.get(v.layer)!),
      ]
    : undefined;
  const duration = p.frames / p.rate,
    t = mix.tracks[index],
    [a, z] = range,
    selected = z - a > 0.005;
  useEffect(() => {
    let alive = true;
    read(p).then(
      (data) => {
        if (alive) {
          p.mix?.tracks
            .slice(2)
            .forEach((v, i) => layers.current.set(v.layer, data[i + 3]));
          set(data);
          say("");
        }
      },
      (e) => say(String(e)),
    );
    return () => {
      alive = false;
      cancelAnimationFrame(frame.current);
      void ctx.current?.close();
    };
  }, [p.id]);
  function stop() {
    cancelAnimationFrame(frame.current);
    if (src.current) {
      src.current.onended = null;
      src.current.stop();
      src.current = null;
    }
    play(false);
  }
  useEffect(() => {
    stop();
    cache.current = null;
  }, [mix, raw]);
  async function addLayer(id: string) {
    const take = takes.find((q) => q.id === id);
    if (!take) return;
    stop();
    lock(true);
    try {
      const source = (await read(take))[2],
        x = new Float32Array(p.frames);
      for (let i = 0; i < x.length; i++) {
        const j = (i * take.rate) / p.rate,
          k = Math.floor(j);
        if (k >= source.length) break;
        x[i] = source[k] + ((source[k + 1] ?? source[k]) - source[k]) * (j - k);
      }
      const layer = crypto.randomUUID();
      layers.current.set(layer, x);
      const next = {
        ...track(
          "Vocal " + mix.tracks.length,
          duration,
          take.mix?.tracks[1].offset ?? take.offset,
        ),
        layer,
      };
      select(mix.tracks.length);
      change({ ...mix, tracks: [...mix.tracks, next] });
    } finally {
      lock(false);
    }
  }
  function change(m: Mix, group = false) {
    const now = Date.now();
    if (!group || now - lastChange.current > 320)
      back([...past.slice(-59), mix]);
    lastChange.current = group ? now : 0;
    forward([]);
    update(m);
    dirty.current = true;
    say("Unsaved changes");
  }
  function patch(x: Partial<Track>, i = index) {
    change(
      {
        ...mix,
        tracks: mix.tracks.map((v, j) => (i === j ? { ...v, ...x } : v)),
      },
      !!((x.fx && !x.preset) || x.volume != null || x.offset != null),
    );
  }
  function undo() {
    if (!past.length) return;
    select(1);
    forward([mix, ...future]);
    update(past[past.length - 1]);
    back(past.slice(0, -1));
    dirty.current = true;
    say("Unsaved changes");
  }
  function redo() {
    if (!future.length) return;
    select(1);
    back([...past, mix]);
    update(future[0]);
    forward(future.slice(1));
    dirty.current = true;
    say("Unsaved changes");
  }
  async function persist() {
    if (!b || busy) return;
    lock(true);
    try {
      const next = {
        ...saved.current,
        name: name.trim() || saved.current.name,
        mix,
      };
      await saveMix(next, b, saved.current);
      saved.current = next;
      rename(next.name);
      dirty.current = false;
      await reload();
      say("Saved locally");
    } finally {
      lock(false);
    }
  }
  async function toggle() {
    if (playing) {
      stop();
      return;
    }
    if (!b || busy) return;
    lock(true);
    try {
      const c = (ctx.current ??= new AudioContext());
      await c.resume();
      const buffer = (cache.current ??= await render(
        b,
        p.rate,
        mix,
        "Full mix",
        raw,
      ));
      if (c.state === "closed") return;
      const node = c.createBufferSource();
      node.buffer = buffer;
      node.connect(c.destination);
      node.loop = loop && selected;
      node.loopStart = a;
      node.loopEnd = z;
      const start =
        node.loop && (pos < a || pos >= z) ? a : pos >= duration ? 0 : pos;
      src.current = node;
      node.onended = () => {
        cancelAnimationFrame(frame.current);
        src.current = null;
        play(false);
        seek(0);
      };
      const at = c.currentTime;
      node.start(at, start);
      play(true);
      function tick() {
        const n = start + c.currentTime - at;
        seek(
          node.loop && n >= z ? a + ((n - a) % (z - a)) : Math.min(n, duration),
        );
        frame.current = requestAnimationFrame(tick);
      }
      tick();
    } catch (e) {
      say(String(e));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        busy ||
        dialog ||
        (!e.ctrlKey &&
          /INPUT|BUTTON|SELECT/.test((e.target as HTMLElement).tagName)) ||
        (e.code === "KeyZ" && (e.target as HTMLElement).tagName === "INPUT")
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        void toggle();
      }
      if (e.ctrlKey && e.code === "KeyZ") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      }
      if (e.ctrlKey && e.code === "KeyS") {
        e.preventDefault();
        void persist();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function edit(op: string) {
    const offset = t.offset / 1000,
      lo = (op === "Split" ? pos : a) - offset,
      hi = (op === "Split" ? duration : z) - offset;
    patch({ clips: region(t.clips, lo, hi, op) });
  }
  if (!b) return <p>{message}</p>;
  const pct = (x: number) => (100 * x) / duration + "%";
  return (
    <>
      <fieldset disabled={busy || dialog}>
        <div className="tools">
          <input
            className="grow"
            aria-label="Project name"
            value={name}
            onChange={(e) => {
              rename(e.target.value);
              dirty.current = true;
              say("Unsaved changes");
            }}
          />
          <button title="Undo" disabled={!past.length} onClick={undo}>
            <Undo2 />
          </button>
          <button title="Redo" disabled={!future.length} onClick={redo}>
            <Redo2 />
          </button>
          <button onClick={persist}>
            <Save /> Save
          </button>
          <button
            className="primary"
            onClick={() => {
              stop();
              show(true);
            }}
          >
            <Download /> Export
          </button>
        </div>
        <div className="row my-4">
          <small>
            {p.rate / 1000} kHz · {Math.round(1000 * p.latency)} ms output ·{" "}
            {Math.round(1000 * p.inputLatency) || "unknown"} ms input
          </small>
          <small>{busy ? "Working…" : message}</small>
        </div>
        <div className="editor">
          <div className="min-w-0">
            <section className="panel transport">
              <div className="tools">
                <button
                  title="Play or pause"
                  className="primary"
                  onClick={toggle}
                >
                  {playing ? <Pause /> : <Play />}
                </button>
                <strong>
                  {time(pos)}.
                  {String(Math.floor(pos * 100) % 100).padStart(2, "0")} /{" "}
                  {time(duration)}
                </strong>
                <button
                  title="Loop selection"
                  disabled={!selected}
                  className={loop ? "on" : ""}
                  onClick={() => {
                    stop();
                    repeat(!loop);
                  }}
                >
                  <Repeat />
                </button>
                <button
                  title="Zoom out"
                  disabled={zoom === 1}
                  onClick={() => scale(zoom / 2)}
                >
                  <ZoomOut />
                </button>
                <button
                  title="Zoom in"
                  disabled={zoom === 32}
                  onClick={() => scale(zoom * 2)}
                >
                  <ZoomIn />
                </button>
                <button
                  className={raw ? "on" : ""}
                  onClick={() => compare(!raw)}
                >
                  {raw ? "Bypassed" : "Bypass FX"}
                </button>
                <button
                  className="on"
                  onClick={() => {
                    compare(false);
                    change(magic(mix, b));
                  }}
                >
                  <WandSparkles />
                  Magic Mix
                </button>
                <button
                  className="primary"
                  title="Balance tracks and apply Natural mastering"
                  onClick={() => {
                    compare(false);
                    change({
                      ...magic(mix, b),
                      master: 0,
                      mastering: "Natural",
                    });
                  }}
                >
                  Mix &amp; Master
                </button>
              </div>
            </section>
            <div className="tools mt-3">
              {takes.length > 0 && mix.tracks.length < 8 ? (
                <select
                  aria-label="Add vocal layer"
                  value=""
                  onChange={(e) => addLayer(e.target.value)}
                >
                  <option value="">+ Layer vocals from another take</option>
                  {takes.map((q) => (
                    <option value={q.id} key={q.id}>
                      {q.name} · {new Date(q.date).toLocaleTimeString()}
                    </option>
                  ))}
                </select>
              ) : !takes.length ? (
                <small>Save another take to layer its vocals here.</small>
              ) : null}
              {index > 1 && (
                <button
                  onClick={() => {
                    select(1);
                    change({
                      ...mix,
                      tracks: mix.tracks.filter((_, i) => i !== index),
                    });
                  }}
                >
                  Remove layer
                </button>
              )}
            </div>
            <div className="timeline">
              <div className="labels">
                {mix.tracks.map((v, i) => (
                  <div
                    key={i}
                    className={index === i ? "chosen" : ""}
                    onClick={() => select(i)}
                  >
                    <b>{v.name}</b>
                    <div className="tools">
                      <button
                        title="Mute"
                        className={v.mute ? "on" : ""}
                        onClick={() => patch({ mute: !v.mute }, i)}
                      >
                        M
                      </button>
                      <button
                        title="Solo"
                        className={v.solo ? "on" : ""}
                        onClick={() => patch({ solo: !v.solo }, i)}
                      >
                        S
                      </button>
                      <small>{v.volume} dB</small>
                    </div>
                    <input
                      aria-label={v.name + " volume"}
                      type="range"
                      min={-60}
                      max={12}
                      value={v.volume}
                      onChange={(e) => patch({ volume: +e.target.value }, i)}
                    />
                  </div>
                ))}
              </div>
              <div className="scroll">
                <div
                  className="waves"
                  style={{ width: zoom * 100 + "%" }}
                  onPointerDown={(e) => {
                    if (busy) return;
                    stop();
                    const el = e.currentTarget,
                      r = el.getBoundingClientRect();
                    el.setPointerCapture(e.pointerId);
                    const x = ((e.clientX - r.left) / r.width) * duration;
                    anchor.current = x;
                    seek(x);
                    mark([x, x]);
                    if (e.clientY > r.top + 27)
                      select(
                        Math.min(
                          mix.tracks.length - 1,
                          Math.floor((e.clientY - r.top - 27) / 112),
                        ),
                      );
                  }}
                  onPointerMove={(e) => {
                    const el = e.currentTarget;
                    if (!el.hasPointerCapture(e.pointerId)) return;
                    const r = el.getBoundingClientRect(),
                      x = Math.max(
                        0,
                        Math.min(
                          duration,
                          ((e.clientX - r.left) / r.width) * duration,
                        ),
                      );
                    if (e.clientY < r.top + 27) {
                      seek(x);
                      mark([x, x]);
                    } else {
                      const l = Math.min(anchor.current, x);
                      mark([l, Math.max(x, anchor.current)]);
                      seek(l);
                    }
                  }}
                >
                  <div className="ruler">
                    {Array.from({ length: zoom * 5 }, (_, i) => (
                      <small key={i}>{time((i * duration) / (zoom * 5))}</small>
                    ))}
                  </div>
                  {mix.tracks.map((v, i) => (
                    <Wave
                      key={i}
                      index={i}
                      track={v}
                      duration={duration}
                      audio={b[i ? i + 1 : 0]}
                    />
                  ))}
                  <div
                    className="selection"
                    style={{ left: pct(a), width: pct(z - a) }}
                  />
                  <div className="head" style={{ left: pct(pos) }} />
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="tools">
                {["Split", "Trim", "Delete", "Fade in", "Fade out"].map(
                  (op) => (
                    <button
                      key={op}
                      disabled={op === "Split" ? !pos : !selected}
                      onClick={() => edit(op)}
                    >
                      {op}
                    </button>
                  ),
                )}
                <button
                  onClick={() => patch({ clips: initial(p).tracks[0].clips })}
                >
                  Restore clips
                </button>
              </div>
              <small className="mt-3">
                {selected
                  ? (z - a).toFixed(3) + " s selected · " + t.name
                  : "Drag a waveform to select a region. Drag the ruler to seek."}{" "}
                Changes pause playback. Press play to preview.
              </small>
              {index > 0 && (
                <Timing
                  key={index}
                  p={p}
                  b={b}
                  offset={t.offset}
                  lead={index === 1}
                  apply={(offset) => patch({ offset })}
                />
              )}
              <div className="mastering">
                <div className="tools">
                  <b>Mastering</b>
                  {styles.map((style) => (
                    <button
                      key={style}
                      aria-pressed={(mix.mastering || "Off") === style}
                      className={(mix.mastering || "Off") === style ? "on" : ""}
                      onClick={() => {
                        compare(false);
                        change({ ...mix, mastering: style });
                      }}
                    >
                      {style}
                    </button>
                  ))}
                </div>
                <small>
                  {raw
                    ? "Preview bypassed. Export uses the selected master."
                    : mix.mastering === "Natural"
                      ? "Gentle compression and level balancing · −1.2 dBFS peak ceiling"
                      : mix.mastering === "Punchy"
                        ? "Louder with firmer compression · −1.2 dBFS peak ceiling"
                        : "Choose a sound for the full mix. Stems stay unmastered."}
                </small>
              </div>
              <Slider
                name="Master output"
                min={-60}
                max={12}
                unit="dB"
                value={mix.master}
                on={(master) => change({ ...mix, master }, true)}
              />
            </div>
            {index > 0 && (
              <PitchView input={b[index + 1]} rate={p.rate} t={t} />
            )}
          </div>
          <Effects t={t} patch={patch} vocal={!!index} />
        </div>
      </fieldset>
      {dialog && (
        <ExportDialog
          {...{ name, mix, b, rate: p.rate }}
          close={() => show(false)}
        />
      )}
    </>
  );
}
