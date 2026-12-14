import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Settings,
  AudioLines,
  Library,
  Globe,
  Youtube,
  Pause,
  Play,
  Square,
  Circle,
  CheckCircle2,
  Mic,
} from "lucide-react";
import { time, command, openPage, presets } from "./model";
import { Device, Logo, useMic, useSettings, useStatus } from "./shared";
import "./style.css";
function Meter({
  label,
  level,
  info,
}: {
  label: string;
  level: number;
  info: string;
}) {
  return (
    <div className="meter">
      <div className="row">
        {label}
        <small>{level >= 1 ? "Clipping" : info}</small>
      </div>
      <div>
        {Array.from({ length: 28 }, (_, i) => (
          <i
            key={i}
            style={{
              background:
                i < 28 * Math.sqrt(level)
                  ? i > 25
                    ? "#ff718e"
                    : label === "Browser audio"
                      ? "var(--purple)"
                      : "var(--mint)"
                  : undefined,
            }}
          />
        ))}
      </div>
    </div>
  );
}
function Popup() {
  const st = useStatus(),
    { permission, devices } = useMic(),
    prefs = useSettings(),
    { s } = prefs;
  const [tab, set] = useState<chrome.tabs.Tab>(),
    [error, err] = useState(""),
    [busy, lock] = useState(false),
    [count, tick] = useState(0);
  useEffect(() => {
    chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([t]) => set(t));
  }, []);
  const active = st.phase !== "Idle",
    allowed = ["granted", "tested"].includes(permission),
    title = active ? st.title : tab?.title || "Current tab";
  async function act(cmd: string) {
    err("");
    lock(true);
    try {
      if (cmd === "start" && !allowed) {
        await openPage("Record");
        return;
      }
      if (cmd === "start")
        for (let n = s.count; n > 0; n--) {
          tick(n);
          await new Promise((r) => setTimeout(r, 1000));
        }
      tick(0);
      const fx = presets()[s.preset] || {};
      const result = await command(cmd, {
        settings: s,
        fx: { ...fx, gain: (fx.gain || 0) + s.gain },
        tabId: tab?.id,
        title,
      });
      if (
        result.error?.includes("Microphone") &&
        result.error.includes("NotAllowedError")
      )
        localStorage.removeItem("micChecked");
      if (result.error)
        err(
          result.error + " Try a normal media tab and check microphone access.",
        );
    } catch (e) {
      err(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <main
      className="popup"
      style={{ "--purple": s.accent } as React.CSSProperties}
    >
      <div className="row">
        <Logo />
        <button title="Input settings" onClick={() => openPage("Settings")}>
          <Settings />
        </button>
      </div>
      <p>Your browser. Your studio.</p>
      <div className="source">
        {/youtube/i.test(title) ? <Youtube color="#ff5159" /> : <Globe />}
        <div>
          <b title={title}>{title}</b>
          <small>
            {active ? "Capturing tab audio" : "Selected browser tab"}
          </small>
        </div>
        {active && <CheckCircle2 color="var(--mint)" />}
      </div>
      <Meter
        label="Browser audio"
        level={st.levels[0]}
        info={active ? st.phase : "Selected"}
      />
      <Meter
        label="Your microphone"
        level={st.levels[1]}
        info={permission === "granted" ? "Allowed" : permission}
      />
      {!active && (
        <div className="flex items-center gap-2 mt-3">
          <Mic />
          <Device {...prefs} devices={devices} />
        </div>
      )}
      <section className="timer">
        <strong>{count || time(st.seconds)}</strong>
        {count
          ? "Keep this popup open"
          : active
            ? st.phase
            : st.id
              ? "Take saved"
              : allowed
                ? "Ready to record"
                : "Microphone access required"}
      </section>
      {(error || st.error) && <p role="alert">{error || st.error}</p>}
      {active ? (
        <div className="flex gap-2">
          <button
            disabled={busy || !["Paused", "Recording"].includes(st.phase)}
            onClick={() => act("pause")}
          >
            {st.phase === "Paused" ? (
              <>
                <Play /> Resume
              </>
            ) : (
              <>
                <Pause /> Pause
              </>
            )}
          </button>
          <button
            disabled={busy || !["Paused", "Recording"].includes(st.phase)}
            className="danger grow"
            onClick={() => act("stop")}
          >
            <Square /> Stop
          </button>
        </div>
      ) : (
        <button
          disabled={busy || !tab}
          className="primary w-full"
          onClick={() => act("start")}
        >
          <Circle fill="white" size={16} />
          {allowed ? "Start recording" : "Set up microphone"}
        </button>
      )}
      <footer className="row">
        <button
          onClick={() =>
            openPage(!active && st.id ? "Studio/" + st.id : "Studio")
          }
        >
          <AudioLines /> Open Studio
        </button>
        <button onClick={() => openPage("My Library")}>
          <Library /> Library
        </button>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Popup />);
