import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import {
  House,
  Mic2,
  SlidersHorizontal,
  Library,
  AudioLines,
  ChartNoAxesColumn,
  Settings,
  Square,
  ArrowRight,
  Heart,
  Play,
  Pause,
  LayoutGrid,
  List,
  MoreHorizontal,
  Star,
} from "lucide-react";
import { Logo, useStatus, useSettings } from "./shared";
import { type Project, command, time, presets, initial } from "./model";
import { list, updateDetails, remove, read, duplicate } from "./db";
import { backup } from "./backup";
import { render } from "./audio/render";
import { Config } from "./Config";
import { Editor } from "./Editor";
import "./style.css";
import "./dashboard.css";
const pages = [
  "Home",
  "Record",
  "Studio",
  "My Library",
  "Vocal Presets",
  "Singing Insights",
  "Settings",
];
const icons = [
  House,
  Mic2,
  SlidersHorizontal,
  Library,
  AudioLines,
  ChartNoAxesColumn,
  Settings,
];
const route = () => {
  try {
    const path = decodeURIComponent(location.hash.slice(1));
    return pages.includes(path.split("/")[0]) ? path : "Home";
  } catch {
    return "Home";
  }
};
const go = (path: string) => (location.hash = path);
const useLibrary = create<{ all: Project[]; reload: () => Promise<void> }>(
  (set) => ({ all: [], reload: async () => set({ all: await list() }) }),
);
function App() {
  const [path, navigate] = useState(route),
    [notice, set] = useState(""),
    { all, reload } = useLibrary(),
    st = useStatus(),
    { s, change } = useSettings();
  const [page, id, action] = path.split("/"),
    active = st.phase !== "Idle",
    projects = all.filter((p) => !(active && p.id === st.id)),
    p = id ? projects.find((p) => p.id === id) : projects[0];
  useEffect(() => {
    let current = route();
    const update = () => {
      const next = route();
      if (
        next !== current &&
        !window.dispatchEvent(new Event("leave-editor", { cancelable: true }))
      ) {
        history.replaceState(null, "", "#" + current);
        return;
      }
      current = next;
      navigate(next);
      void reload();
    };
    const error = (e: PromiseRejectionEvent) => {
      set(String(e.reason));
      e.preventDefault();
    };
    window.addEventListener("hashchange", update);
    window.addEventListener("focus", update);
    window.addEventListener("unhandledrejection", error);
    update();
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("unhandledrejection", error);
    };
  }, []);
  useEffect(() => {
    if (page === "Studio" && !id && p) go("Studio/" + p.id);
  }, [page, id, p?.id]);
  useEffect(() => {
    void reload();
  }, [active, st.id]);
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", s.accent);
  }, [s.accent]);
  return (
    <div className={page === "Studio" && p ? "shell editing" : "shell"}>
      <aside>
        <Logo />
        <nav>
          {pages.map((label, i) => {
            const Icon = icons[i];
            return (
              <button
                className={page === label ? "on" : ""}
                key={label}
                title={label}
                aria-label={label}
                onClick={() => {
                  if (page !== label) go(label);
                }}
              >
                <Icon />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
        <div className="session">
          <small>
            <i className={active ? "live" : ""} />
            {active ? st.phase + " · " + time(st.seconds) : "Recorder idle"}
          </small>
          {active ? (
            <button
              title="Stop take"
              aria-label="Stop take"
              onClick={() => command("stop")}
              disabled={st.phase === "Saving" || st.phase === "Connecting"}
            >
              <Square />
              Stop take
            </button>
          ) : (
            <button
              title="New recording"
              aria-label="New recording"
              onClick={() => go("Record")}
            >
              <Mic2 />
              New recording
            </button>
          )}
        </div>
      </aside>
      <main className="workspace">
        <header className="row">
          <h1>{page}</h1>
          <small>On this device</small>
        </header>
        {notice && (
          <button role="alert" onClick={() => set("")}>
            {notice} ×
          </button>
        )}
        {st.error && <p role="alert">{st.error}</p>}
        {page === "Home" && (
          <>
            <div className="hero homeHero">
              <div className="sleeve" aria-hidden="true">
                <div />
              </div>
              <h2>{p ? "Start a new take" : "Record your first song"}</h2>
              <p>Record your voice and browser audio on separate tracks.</p>
              <div className="tools">
                <button className="primary" onClick={() => go("Record")}>
                  <Mic2 /> Start recording
                </button>
                {p && (
                  <button onClick={() => go("Studio/" + p.id)}>
                    Continue last project <ArrowRight />
                  </button>
                )}
              </div>
            </div>
            {projects.length > 0 && <Insights projects={projects} />}
            {projects.length > 0 && (
              <>
                <div className="row">
                  <h2>Recent recordings</h2>
                  <button onClick={() => go("My Library")}>
                    View library <ArrowRight />
                  </button>
                </div>
                <Collection items={projects.slice(0, 3)} />
              </>
            )}
            {projects.some((q) => q.fav) && (
              <>
                <h2>Favourites</h2>
                <Collection items={projects.filter((q) => q.fav).slice(0, 3)} />
              </>
            )}
            <h2>Vocal presets</h2>
          </>
        )}
        {(page === "Vocal Presets" || page === "Home") && (
          <>
            <p>
              Choose a starting sound for new takes. Fine-tune it in Studio.
            </p>
            <div className="cards presets">
              {Object.entries(presets())
                .slice(0, page === "Home" ? 3 : undefined)
                .map(([name, fx], i) => (
                  <button
                    className={"preset " + (name === s.preset ? "on" : "")}
                    key={name}
                    onClick={() => change({ preset: name })}
                  >
                    <Art index={i} />
                    <b>{name}</b>
                    <small>
                      {Object.keys(fx)
                        .filter((k) => fx[k as keyof typeof fx])
                        .slice(0, 3)
                        .join(" · ") || "No processing"}
                    </small>
                  </button>
                ))}
            </div>
          </>
        )}
        {page === "My Library" && <Collection items={projects} full />}
        {page === "Singing Insights" && <Insights projects={projects} full />}
        {(page === "Record" || page === "Settings") && (
          <Config
            key={page}
            record={page === "Record"}
            {...{ s, change, projects, reload }}
          />
        )}
        {page === "Studio" &&
          (p ? (
            <Editor
              key={p.id}
              project={p}
              reload={reload}
              exporting={action === "export"}
            />
          ) : (
            <Empty />
          ))}
      </main>
    </div>
  );
}
function Art({ index }: { index: number }) {
  return (
    <div
      className="art"
      style={{ color: ["#efb664", "#79beb0", "#d68a76", "#9baed2"][index % 4] }}
    >
      {Array.from({ length: 36 }, (_, i) => (
        <i
          key={i}
          style={{
            height:
              8 +
              Math.sin((i + index) * 2.6) ** 2 *
                (1 - Math.abs(i - 18) / 18) *
                85 +
              "%",
          }}
        />
      ))}
    </div>
  );
}
function Empty() {
  return (
    <div className="panel empty">
      <AudioLines />
      <h3>No recordings yet</h3>
      <p>
        Connect your mic, play a song in another tab, then start Overbeat from
        the toolbar.
      </p>
      <button onClick={() => go("Record")}>
        Set up recording <ArrowRight />
      </button>
    </div>
  );
}
function Collection({
  items,
  full = false,
}: {
  items: Project[];
  full?: boolean;
}) {
  const [q, search] = useState(""),
    [sort, order] = useState("Newest"),
    [fav, filter] = useState(false),
    [rows, toggle] = useState(false),
    [album, choose] = useState(""),
    [menu, expand] = useState(""),
    [playing, play] = useState("");
  const { reload } = useLibrary();
  const [player] = useState<{ src?: AudioBufferSourceNode; ticket: number }>(
    () => ({ ticket: 0 }),
  );
  const [ctx] = useState(() => new AudioContext());
  useEffect(
    () => () => {
      void ctx.close();
    },
    [],
  );
  async function quick(p: Project) {
    if (playing) {
      player.src?.stop();
      player.ticket++;
      play("");
      return;
    }
    const ticket = ++player.ticket;
    player.src = undefined;
    play(p.id);
    try {
      await ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = await render(await read(p), p.rate, p.mix || initial(p));
      if (ticket !== player.ticket) return;
      src.connect(ctx.destination);
      player.src = src;
      src.onended = () => {
        if (player.src === src) play("");
      };
      src.start();
    } catch (e) {
      play("");
      throw e;
    }
  }
  async function edit(p: Project, key: "name" | "album") {
    const v = prompt(
      key === "album" ? "Album name (blank removes)" : "Project name",
      p[key],
    )?.trim();
    if (v !== undefined && (v || key === "album")) {
      await updateDetails(p.id, { [key]: v });
      await reload();
    }
  }
  const shown = items
    .filter(
      (p) =>
        (!fav || p.fav) &&
        (!album || album === p.album) &&
        (p.name + " " + p.title).toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Longest"
          ? b.frames / b.rate - a.frames / a.rate
          : b.date - a.date,
    );
  return (
    <>
      {full && (
        <div className="tools">
          <input
            placeholder="Search recordings"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <select value={sort} onChange={(e) => order(e.target.value)}>
            <option>Newest</option>
            <option>Name</option>
            <option>Longest</option>
          </select>
          <select value={album} onChange={(e) => choose(e.target.value)}>
            <option value="">All albums</option>
            {[...new Set(items.map((p) => p.album).filter(Boolean))].map(
              (a) => (
                <option key={a}>{a}</option>
              ),
            )}
          </select>
          <button className={fav ? "on" : ""} onClick={() => filter(!fav)}>
            <Heart /> Favourites
          </button>
          <button title="Change view" onClick={() => toggle(!rows)}>
            {rows ? <LayoutGrid /> : <List />}
          </button>
        </div>
      )}
      {!items.length ? (
        <Empty />
      ) : !shown.length ? (
        <p>No matching recordings</p>
      ) : (
        <div className={rows ? "rows" : "cards"}>
          {shown.map((p, i) => (
            <article className="panel" key={p.id}>
              {!rows && <Art index={i} />}
              <div className="grow min-w-0">
                <h3 className="ellipsis" title={p.title}>
                  {p.name}
                </h3>
                <small>
                  {new Date(p.date).toLocaleDateString()} ·{" "}
                  {time(p.frames / p.rate)} {p.album && " · " + p.album}{" "}
                  {!p.finished && " · Recovered"}
                </small>
                {p.note && <small>{p.note}</small>}
              </div>
              <div className="tools">
                <button
                  title="Quick playback"
                  disabled={!!playing && playing !== p.id}
                  onClick={() => quick(p)}
                >
                  {playing === p.id ? <Pause /> : <Play />}
                </button>
                <button onClick={() => go("Studio/" + p.id)}>Open</button>
                <button
                  title="Favourite"
                  onClick={async () => {
                    await updateDetails(p.id, { fav: !p.fav });
                    await reload();
                  }}
                >
                  <Star fill={p.fav ? "gold" : "none"} />
                </button>
                <button
                  title="Project actions"
                  onClick={() => expand(menu === p.id ? "" : p.id)}
                >
                  <MoreHorizontal />
                </button>
              </div>
              {menu === p.id && (
                <div className="tools">
                  <button onClick={() => edit(p, "name")}>Rename</button>
                  <button onClick={() => edit(p, "album")}>Album</button>
                  <button
                    onClick={async () => {
                      await duplicate(
                        { ...p, name: p.name + " copy", date: Date.now() },
                        await read(p),
                      );
                      await reload();
                    }}
                  >
                    Duplicate
                  </button>
                  <button onClick={() => go("Studio/" + p.id + "/export")}>
                    Export
                  </button>
                  <button onClick={() => backup(p)}>Backup</button>
                  <button
                    onClick={async () => {
                      if (confirm("Delete " + p.name + " and its audio?")) {
                        await remove(p.id);
                        await reload();
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function Insights({
  projects,
  full = false,
}: {
  projects: Project[];
  full?: boolean;
}) {
  const [space, set] = useState(0);
  useEffect(() => {
    navigator.storage.estimate().then((e) => set(e.usage || 0));
  }, [projects.length]);
  const days = Array.from({ length: full ? 30 : 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - i);
    return d;
  });
  const totals = days.map((d) =>
    projects.reduce(
      (t, p) =>
        t +
        (new Date(p.date).toDateString() === d.toDateString()
          ? p.frames / p.rate
          : 0),
      0,
    ),
  );
  const dates = new Set(projects.map((p) => new Date(p.date).toDateString()));
  let streak = 0;
  const d = new Date();
  if (!totals[0]) d.setDate(d.getDate() - 1);
  while (dates.has(d.toDateString())) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  const counts: Record<string, number> = {};
  projects.forEach((p) => {
    const k = p.mix?.tracks[1].preset || p.preset;
    counts[k] = (counts[k] || 0) + 1;
  });
  return (
    <>
      <div className="stats">
        {Object.entries({
          "Recording time": time(
            projects.reduce((t, p) => t + p.frames / p.rate, 0),
          ),
          "Saved takes": projects.length,
          "Practice streak": streak + " days",
          "Local storage": (space / 1048576).toFixed(1) + " MB",
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="panel activity">
        <small>
          Last {days.length} days · {time(totals.reduce((a, b) => a + b, 0))}
        </small>
        <div>
          {totals
            .map((n, i) => (
              <i
                key={i}
                title={days[i].toLocaleDateString() + " · " + time(n)}
                style={{
                  height: Math.max(5, (100 * n) / Math.max(1, ...totals)) + "%",
                  background: n ? "var(--mint)" : "var(--line)",
                }}
              />
            ))
            .reverse()}
        </div>
      </div>
      {full && (
        <>
          <h2>Preset usage</h2>
          {Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => (
              <p key={k}>
                {k} · {v}
              </p>
            ))}
          <small>
            Based on saved recordings, excluding paused time. No reference
            melody is available for scoring.
          </small>
        </>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
