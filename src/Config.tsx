import { Device, Slider, useMic, useSettings } from "./shared";
import { presets, type Project } from "./model";
import { remove } from "./db";
import { restore, backup } from "./backup";
export function Config({
  record,
  s,
  change,
  projects,
  reload,
}: ReturnType<typeof useSettings> & {
  record: boolean;
  projects: Project[];
  reload: () => Promise<void>;
}) {
  const { permission, devices } = useMic();
  async function grant() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      localStorage.micChecked = "yes";
      location.reload();
    } catch {
      localStorage.removeItem("micChecked");
      alert(
        "Allow microphone access for Overbeat in browser site settings and check your system microphone permissions.",
      );
    }
  }
  return (
    <div className="config">
      {record && (
        <div className="hero">
          <h2>Record from a browser tab</h2>
          <p>1. Allow your microphone below and put on headphones.</p>
          <p>
            2. Open a karaoke track or another playable page. Start playback.
          </p>
          <p>
            3. Click Overbeat in that tab’s toolbar and choose Start recording.
          </p>
          <p>
            4. Reopen the popup to pause or stop. Your take will appear in My
            Library.
          </p>
        </div>
      )}
      <div className="panel">
        <h3>Microphone · {permission}</h3>
        {!["granted", "tested"].includes(permission) ? (
          <button className="primary" onClick={grant}>
            Allow microphone
          </button>
        ) : (
          <div className="tools">
            <Device {...{ s, change, devices }} />
            <button onClick={grant}>Check access</button>
          </div>
        )}
        <Slider
          name="Vocal gain in new mixes"
          min={-18}
          max={18}
          unit="dB"
          value={s.gain}
          on={(gain) => change({ gain })}
        />
        <label>
          <input
            type="checkbox"
            checked={s.autoTiming}
            onChange={(e) => change({ autoTiming: e.target.checked })}
          />{" "}
          Automatically move new vocals earlier using device latency
        </label>
        {s.autoTiming ? (
          <small>
            Uses the browser’s estimated input and output delay. Switch off to
            set a fixed offset.
          </small>
        ) : (
          <Slider
            name="Vocal alignment · negative moves vocals earlier"
            min={-1000}
            max={1000}
            unit="ms"
            value={s.offset}
            on={(offset) => change({ offset })}
          />
        )}
        <Slider
          name="Popup countdown"
          min={0}
          max={10}
          unit="s"
          value={s.count}
          on={(count) => change({ count })}
        />
        {(["noise", "echo", "monitor"] as const).map((k, i) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={s[k]}
              onChange={(e) => {
                if (
                  k !== "monitor" ||
                  !e.target.checked ||
                  confirm(
                    "Use headphones to avoid loud feedback. Enable live monitoring?",
                  )
                )
                  change({ [k]: e.target.checked });
              }}
            />{" "}
            {
              [
                "Browser noise suppression",
                "Echo cancellation",
                "Monitor microphone through headphones",
              ][i]
            }
          </label>
        ))}
        <small>
          Suppression and echo cancellation alter the recording and may soften
          singing. Gain and alignment leave the original intact. To calibrate
          manually, record sharp clicks from a tab near the mic and match their
          waveform peaks in Studio.
        </small>
      </div>
      {!record && (
        <>
          <div className="panel">
            <h3>Preferences</h3>
            <label>
              Vocal preset{" "}
              <select
                value={s.preset}
                onChange={(e) => change({ preset: e.target.value })}
              >
                {Object.keys(presets()).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Export format{" "}
              <select
                value={s.format}
                onChange={(e) => change({ format: e.target.value })}
              >
                <option>WAV</option>
                <option>MP3</option>
              </select>
            </label>
            <label>
              Accent colour{" "}
              <input
                type="color"
                value={s.accent}
                onChange={(e) => change({ accent: e.target.value })}
              />
            </label>
          </div>
          <div className="panel">
            <h3>Local projects</h3>
            <p>
              Only this browser profile stores your projects. Back up before
              uninstalling or clearing data.
            </p>
            {projects.map((p) => (
              <div className="row" key={p.id}>
                <span className="ellipsis">
                  {p.name} ·{" "}
                  {(
                    (p.frames * 4 * ((p.mix?.tracks.length || 2) + 1)) /
                    1048576
                  ).toFixed(1)}{" "}
                  MB
                </span>
                <button onClick={() => backup(p)}>Backup</button>
              </div>
            ))}
            <label>
              Import trusted Overbeat backup{" "}
              <input
                type="file"
                accept=".zip"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) {
                    await restore(f);
                    await reload();
                    location.hash = "My Library";
                  }
                }}
              />
            </label>
            <button
              className="danger"
              disabled={!projects.length}
              onClick={async () => {
                if (
                  confirm(
                    "Permanently delete all " +
                      projects.length +
                      " saved projects?",
                  )
                ) {
                  for (const p of projects) await remove(p.id);
                  await reload();
                }
              }}
            >
              Delete saved recordings
            </button>
          </div>
          <div className="panel">
            <h3>Studio shortcuts</h3>
            <p>
              Ctrl+Z · Undo &nbsp; Ctrl+Y or Ctrl+Shift+Z · Redo &nbsp; Ctrl+S ·
              Save
            </p>
            <p>
              Space · Play / pause &nbsp; Shift+Space · Preview selection &nbsp;
              L · Loop &nbsp; Home · Start
            </p>
            <p>
              S · Split &nbsp; Delete · Remove selection &nbsp; Esc · Clear
              selection &nbsp; M · Mark section
            </p>
            <p>
              Ctrl+C / X / V · Copy, cut or paste on the same track &nbsp;
              Ctrl+D · Duplicate after selection
            </p>
          </div>
        </>
      )}
    </div>
  );
}
