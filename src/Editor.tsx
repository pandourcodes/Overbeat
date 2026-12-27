import { useEffect, useRef, useState } from "react";
import {
  Undo2,
  SkipBack,
  BookmarkPlus,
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
import { Adlib } from "./Adlib";
import { Timing } from "./Timing";
import { styles } from "./audio/master";
import { PitchView } from "./PitchView";
import { Wave } from "./Wave";
import { Effects } from "./Effects";
import { Slider } from "./shared";
import { ExportDialog } from "./ExportDialog";
import "./editor.css";
import { copyPhrase, pastePhrase, type Phrase } from "./audio/arrange";
type Snapshot = {
  mix: Mix;
  index: number;
  range: number[];
  focus: number;
  pos: number;
};
export function Editor({
  project: p,
  reload,
  exporting,
}: {
  project: Project;
  reload: () => Promise<void>;
  exporting: boolean;
}) {
  const [tool, showTool] = useState("Edit"),
    [inspector, inspect] = useState("Track FX");
  const [adlib, record] = useState(false);
  const [clipboard, copyTo] = useState<Phrase | null>(null);
  const [focus, focusClip] = useState(-1);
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
    [past, back] = useState<Snapshot[]>([]),
    [future, forward] = useState<Snapshot[]>([]),
    [index, setIndex] = useState(1),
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
    drag = useRef<{ recorded: boolean } | null>(null);
  useEffect(() => {
    const end = () => {
      drag.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("blur", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("blur", end);
    };
  }, []);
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
  function select(i: number) {
    setIndex(i);
    if (!i) showTool("Edit");
    focusClip(-1);
  }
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
      showTool("Edit");
      select(mix.tracks.length);
      change({ ...mix, tracks: [...mix.tracks, next] });
    } finally {
      lock(false);
    }
  }
  function snapshot(): Snapshot {
    return { mix, index, range, focus, pos };
  }
  function change(m: Mix, group = false) {
    if (m.tracks.some((track) => track.clips.length > 10000)) {
      say("Clip limit reached. Undo or simplify this track.");
      return;
    }
    if (JSON.stringify(m) === JSON.stringify(mix)) return;
    if (!group || !drag.current?.recorded)
      back([...past.slice(-59), snapshot()]);
    if (group && drag.current) drag.current.recorded = true;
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
  function restore(s: Snapshot, label: string) {
    stop();
    update(s.mix);
    setIndex(s.index);
    if (!s.index) showTool("Edit");
    focusClip(s.focus);
    mark(s.range);
    seek(s.pos);
    dirty.current =
      name !== saved.current.name ||
      JSON.stringify(s.mix) !== JSON.stringify(saved.current.mix ?? initial(p));
    say(label + (dirty.current ? " · Unsaved changes" : " · Saved state"));
  }
  function undo() {
    if (!past.length) return;
    forward([snapshot(), ...future]);
    restore(past[past.length - 1], "Undone");
    back(past.slice(0, -1));
  }
  function redo() {
    if (!future.length) return;
    back([...past, snapshot()]);
    restore(future[0], "Redone");
    forward(future.slice(1));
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
  async function toggle(once = false) {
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
      node.loop = !once && loop && selected;
      node.loopStart = a;
      node.loopEnd = z;
      const start = once
        ? a
        : node.loop && (pos < a || pos >= z)
          ? a
          : pos >= duration
            ? 0
            : pos;
      src.current = node;
      node.onended = () => {
        cancelAnimationFrame(frame.current);
        src.current = null;
        play(false);
        seek(once ? a : 0);
      };
      const at = c.currentTime;
      if (once) node.start(at, start, z - a);
      else node.start(at, start);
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
        !b ||
        busy ||
        dialog ||
        adlib ||
        e.altKey ||
        e.isComposing ||
        e.defaultPrevented
      )
        return;
      const target = e.target as HTMLElement;
      const ctrl = e.ctrlKey || e.metaKey;
      const code = e.code;
      if (ctrl && code === "KeyS") {
        e.preventDefault();
        if (!e.repeat) void persist();
        return;
      }
      if (
        target.isContentEditable ||
        target.closest(
          'textarea, input:not([type="range"]):not([type="checkbox"])',
        )
      )
        return;
      if (ctrl) {
        if (!["KeyZ", "KeyY", "KeyC", "KeyX", "KeyV", "KeyD"].includes(code))
          return;
        if (["KeyC", "KeyX"].includes(code) && (!selected || !current)) return;
        if (code === "KeyV" && !clipboard) return;
        e.preventDefault();
        if (e.repeat) return;
        if (code === "KeyZ" || code === "KeyY") {
          if (code === "KeyY" || e.shiftKey) redo();
          else undo();
          return;
        }
        if (code === "KeyV") paste(clipboard, pos);
        else if (code === "KeyD") duplicate();
        else copy(code === "KeyX");
        return;
      }
      if (
        code === "Space" &&
        !e.shiftKey &&
        target.closest('button:focus-visible,select,input[type="checkbox"]')
      )
        return;
      if (target.tagName === "SELECT") return;
      if (
        !["Delete", "KeyS", "Space", "KeyL", "KeyM", "Escape", "Home"].includes(
          code,
        )
      )
        return;
      if (code === "Home" && target.tagName === "INPUT") return;
      e.preventDefault();
      if (e.repeat) return;
      if (code === "Delete" && selected) edit("Delete");
      if (code === "KeyS" && (pos > 0 || selected)) edit("Split");
      if (code === "Space") void toggle(e.shiftKey && selected);
      if (code === "KeyL" && selected) {
        stop();
        repeat(!loop);
      }
      if (code === "KeyM") addCue();
      if (code === "Escape" || code === "Home") jump(code === "Home" ? 0 : pos);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function keepAdlib(samples: Float32Array, from: number, to: number) {
    showTool("Edit");
    inspect("Track FX");
    const layer = crypto.randomUUID();
    layers.current.set(layer, samples);
    let number = 1;
    while (mix.tracks.some((v) => v.name === "Ad-lib " + number)) number++;
    const next = {
      ...track("Ad-lib " + number, duration),
      layer,
      clips: [{ a: from, b: to, fadeIn: 0, fadeOut: 0 }],
    };
    select(mix.tracks.length);
    focusClip(0);
    seek(from);
    mark([from, to]);
    repeat(false);
    change({
      ...mix,
      tracks: [...mix.tracks.map((v) => ({ ...v, solo: false })), next],
    });
    record(false);
  }
  function moveClip(i: number, j: number, delta: number) {
    stop();
    showTool("Edit");
    const v = mix.tracks[i],
      c = v.clips[j];
    const old = (c.shift || 0) + v.offset / 1000;
    const offset =
      delta === 0 ? old : Math.max(-c.a, Math.min(duration - c.b, old + delta));
    const from = Math.max(0, c.a + offset),
      to = Math.min(duration, c.b + offset);
    setIndex(i);
    focusClip(j);
    seek(from);
    mark([from, to]);
    if (offset !== old)
      patch(
        {
          clips: v.clips.map((x, k) =>
            j === k ? { ...x, shift: offset - v.offset / 1000 } : x,
          ),
        },
        i,
      );
  }
  const found = t.clips.find(
    (c) =>
      c.b + (c.shift || 0) + t.offset / 1000 > a + 1e-7 &&
      c.a + (c.shift || 0) + t.offset / 1000 < z - 1e-7,
  );
  const current = focus >= 0 ? t.clips[focus] : found;
  const trackId = t.layer || String(index);
  const cues = mix.cues || [];
  function jump(start: number, end = start) {
    stop();
    focusClip(-1);
    seek(start);
    mark([start, end]);
    repeat(false);
    const scroll = document.querySelector(".timeline .scroll");
    if (scroll)
      scroll.scrollLeft = Math.max(
        0,
        (start / duration) * scroll.scrollWidth - scroll.clientWidth * 0.2,
      );
  }
  function addCue() {
    if (cues.length >= 200) {
      say("Section limit reached");
      return;
    }
    stop();
    const name = prompt(
      "Name this section or marker",
      "Section " + (cues.length + 1),
    )
      ?.trim()
      .slice(0, 40);
    if (name)
      change({
        ...mix,
        cues: [
          ...cues,
          { name, start: selected ? a : pos, end: selected ? z : pos },
        ].sort((x, y) => x.start - y.start),
      });
  }
  function copy(cut = false) {
    if (!current || !selected) return;
    const phrase = copyPhrase(t, trackId, a, z, focus);
    if (!phrase.clips.length) return;
    copyTo(phrase);
    if (cut) {
      edit("Delete");
      jump(a);
    } else say("Copied · click the same track to place the playhead");
  }
  function paste(phrase: Phrase | null, at: number) {
    if (!phrase || phrase.source !== trackId) {
      say("Select the track you copied from.");
      return;
    }
    const clips = pastePhrase(t, phrase, at, duration);
    if (!clips) {
      say("The phrase needs more space before the song ends.");
      return;
    }
    patch({ clips });
    jump(at, Math.min(duration, at + phrase.length));
  }
  function duplicate() {
    if (!current || !selected) {
      say("Select a phrase to duplicate.");
      return;
    }
    paste(copyPhrase(t, trackId, a, z, focus), z);
  }
  function adjust(fields: { gain?: number; muted?: boolean }) {
    const from = a - t.offset / 1000,
      to = z - t.offset / 1000;
    const clips = focus >= 0 ? t.clips : region(t.clips, from, to, "Split");
    const next = clips.map((c, k) => {
      const mid = (c.a + c.b) / 2 + (c.shift || 0);
      return (focus >= 0 ? k === focus : mid >= from && mid < to)
        ? { ...c, ...fields }
        : c;
    });
    change(
      {
        ...mix,
        tracks: mix.tracks.map((v, i) =>
          i === index ? { ...v, clips: next } : v,
        ),
      },
      fields.gain !== undefined,
    );
  }
  function edit(op: string) {
    const offset = t.offset / 1000,
      lo = (op === "Split" && !selected ? pos : a) - offset,
      hi = (op === "Split" && !selected ? Infinity : z) - offset;
    const clips =
      focus >= 0 && op !== "Trim"
        ? t.clips.flatMap((c, i) =>
            i === focus ? region([c], lo, hi, op) : [c],
          )
        : region(t.clips, lo, hi, op);
    patch({ clips });
    focusClip(-1);
  }
  if (!b) return <p>{message}</p>;
  const pct = (x: number) => (100 * x) / duration + "%";
  return (
    <>
      <fieldset
        disabled={busy || dialog || adlib}
        onPointerDownCapture={(e) => {
          drag.current = (e.target as HTMLElement).matches(
            'input[type="range"]',
          )
            ? { recorded: false }
            : null;
        }}
      >
        <div className="tools projectBar">
          <small className="overline">Studio</small>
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
          <button
            title="Undo"
            aria-keyshortcuts="Control+z"
            disabled={!past.length}
            onClick={undo}
          >
            <Undo2 /> Undo
          </button>
          <button
            title="Redo"
            aria-keyshortcuts="Control+y Control+Shift+z"
            disabled={!future.length}
            onClick={redo}
          >
            <Redo2 /> Redo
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
        <div className="feedback">
          <small role="status">{busy ? "Working…" : message}</small>
        </div>
        <div className="editor">
          <div className="min-w-0">
            <section className="panel transport">
              <div className="tools">
                <button title="Return to start (Home)" onClick={() => jump(0)}>
                  <SkipBack />
                </button>
                <button
                  title="Play or pause"
                  className="primary"
                  onClick={() => toggle()}
                >
                  {playing ? <Pause /> : <Play />}
                </button>
                <strong>
                  {time(pos)}.
                  {String(Math.floor(pos * 100) % 100).padStart(2, "0")} /{" "}
                  {time(duration)}
                </strong>
                <button
                  disabled={!selected}
                  title="Play selection once (Shift+Space)"
                  onClick={() => toggle(true)}
                >
                  Play selection
                </button>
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
              </div>
            </section>
            <div className="tools layerActions">
              <button
                className="primary"
                disabled={
                  mix.tracks.length >= 8 || (!selected && pos >= duration)
                }
                onClick={() => {
                  stop();
                  record(true);
                }}
              >
                <span className="recordDot" />
                Record ad-lib
              </button>
              {mix.tracks.length >= 8 && (
                <small>
                  Eight tracks in use. Remove a layer to record another.
                </small>
              )}
              {takes.length > 0 && mix.tracks.length < 8 ? (
                <select
                  aria-label="Add vocal layer"
                  value=""
                  onChange={(e) => addLayer(e.target.value)}
                >
                  <option value="">Add vocal layer</option>
                  {takes.map((q) => (
                    <option value={q.id} key={q.id}>
                      {q.name} · {new Date(q.date).toLocaleTimeString()}
                    </option>
                  ))}
                </select>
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
              <div className="tools cues">
                <button onClick={addCue} title="Save a time or selection (M)">
                  <BookmarkPlus />
                  {selected ? "Mark section" : "Add marker"}
                </button>
                {cues.map((cue, i) => (
                  <span key={i}>
                    <button
                      onClick={() => jump(cue.start, cue.end)}
                      title={cue.name}
                    >
                      {cue.name}{" "}
                      <small>
                        {time(cue.start)}
                        {cue.end > cue.start ? " – " + time(cue.end) : ""}
                      </small>
                    </button>
                    <button
                      aria-label={"Remove marker " + cue.name}
                      onClick={() =>
                        change({ ...mix, cues: cues.filter((_, j) => j !== i) })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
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
                    focusClip(-1);
                    showTool("Edit");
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
                      <small key={i}>
                        {duration / zoom < 5
                          ? ((i * duration) / (zoom * 5)).toFixed(2) + "s"
                          : time((i * duration) / (zoom * 5))}
                      </small>
                    ))}
                  </div>
                  {mix.tracks.map((v, i) => (
                    <Wave
                      key={i}
                      index={i}
                      track={v}
                      focus={index === i ? focus : -1}
                      onClip={(j, delta) => moveClip(i, j, delta)}
                      duration={duration}
                      audio={b[i ? i + 1 : 0]}
                    />
                  ))}
                  <div
                    className="selection"
                    style={{ left: pct(a), width: pct(z - a) }}
                  />
                  {cues.map((cue, i) => (
                    <div
                      className="cueLine"
                      key={i}
                      style={{ left: pct(cue.start) }}
                    />
                  ))}
                  <div className="head" style={{ left: pct(pos) }} />
                </div>
              </div>
            </div>
            <div className="bottomTools">
              <div className="switcher">
                {(index ? ["Edit", "Timing", "Pitch"] : ["Edit"]).map((x) => (
                  <button
                    key={x}
                    aria-pressed={tool === x}
                    onClick={() => showTool(x)}
                  >
                    {x}
                  </button>
                ))}
                <small>{t.name}</small>
              </div>
              {tool === "Edit" && (
                <div className="editBody">
                  <div className="tools">
                    {["Split", "Trim", "Delete", "Fade in", "Fade out"].map(
                      (op) => (
                        <button
                          key={op}
                          disabled={
                            op === "Split" ? !pos && !selected : !selected
                          }
                          onClick={() => edit(op)}
                        >
                          {op}
                        </button>
                      ),
                    )}
                    <button
                      onClick={() => {
                        focusClip(-1);
                        patch({ clips: initial(p).tracks[0].clips });
                      }}
                    >
                      Restore clips
                    </button>
                  </div>
                  <div className="tools phrase">
                    <button
                      disabled={!selected || !current}
                      onClick={() => copy()}
                    >
                      Copy
                    </button>
                    <button
                      disabled={!selected || !current}
                      onClick={() => copy(true)}
                    >
                      Cut
                    </button>
                    <button
                      title="Replace audio at the playhead on this track"
                      disabled={!clipboard || clipboard.source !== trackId}
                      onClick={() => paste(clipboard, pos)}
                    >
                      Paste
                    </button>
                    <button
                      title="Replace the next interval with this phrase"
                      disabled={!selected || !current}
                      onClick={duplicate}
                    >
                      Duplicate
                    </button>
                    {selected && (
                      <button onClick={() => jump(pos)}>Deselect</button>
                    )}
                  </div>
                  {clipboard && (
                    <small>Paste replaces the destination on this track.</small>
                  )}
                  {selected && current && (
                    <div className="clipTools">
                      <Slider
                        name="Clip gain"
                        unit="dB"
                        min={-60}
                        max={18}
                        value={current.gain ?? 0}
                        on={(gain) => adjust({ gain })}
                      />
                      <div className="tools">
                        <button
                          onClick={() => adjust({ muted: !current.muted })}
                        >
                          {current.muted ? "Unmute clip" : "Mute clip"}
                        </button>
                        <button
                          onClick={() => adjust({ gain: 0, muted: false })}
                        >
                          Reset clip level
                        </button>
                        {focus >= 0 &&
                          [-10, 10].map((n) => (
                            <button
                              key={n}
                              onClick={() => moveClip(index, focus, n / 1000)}
                            >
                              {n < 0 ? "Earlier" : "Later"} 10 ms
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                  <small>
                    {selected
                      ? (z - a).toFixed(2) + " s selected"
                      : "Drag across a waveform to select a phrase. Drag a clip header to move it."}
                  </small>
                </div>
              )}
              {tool === "Timing" && (
                <div className="editBody">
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
                  <small>
                    {p.rate / 1000} kHz · {Math.round(1000 * p.latency)} ms
                    output · {Math.round(1000 * p.inputLatency) || "unknown"} ms
                    input
                  </small>
                </div>
              )}
              {tool === "Pitch" && (
                <>
                  {index > 0 && (
                    <PitchView input={b[index + 1]} rate={p.rate} t={t} />
                  )}
                </>
              )}
            </div>
          </div>
          <section className="inspector">
            <div className="switcher">
              {["Track FX", "Master"].map((x) => (
                <button
                  key={x}
                  aria-pressed={inspector === x}
                  onClick={() => inspect(x)}
                >
                  {x}
                </button>
              ))}
            </div>
            {inspector === "Master" ? (
              <div className="masterBody">
                <h3>Mix assistant</h3>
                <div className="tools mixerActions">
                  <button
                    className={raw ? "on" : ""}
                    onClick={() => compare(!raw)}
                  >
                    {raw ? "Bypassed" : "Bypass FX"}
                  </button>
                  <button
                    className="mixButton"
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
                <div className="mastering">
                  <div className="tools">
                    <b>Mastering</b>
                    {styles.map((style) => (
                      <button
                        key={style}
                        aria-pressed={(mix.mastering || "Off") === style}
                        className={
                          (mix.mastering || "Off") === style ? "on" : ""
                        }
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
            ) : (
              <Effects t={t} patch={patch} vocal={!!index} />
            )}
          </section>
        </div>
      </fieldset>
      {adlib && (
        <Adlib
          p={p}
          b={b}
          mix={mix}
          start={selected ? a : pos}
          end={selected ? z : duration}
          close={() => record(false)}
          keep={keepAdlib}
        />
      )}
      {dialog && (
        <ExportDialog
          {...{ name, mix, b, rate: p.rate }}
          close={() => show(false)}
        />
      )}
    </>
  );
}
