import { useState } from "react";
import { deviceOffset, sharedOffset } from "./audio/timing";
import { Slider } from "./shared";
import { settings, type Project } from "./model";
import type { Block } from "./db";
export function Timing({
  p,
  b,
  offset,
  apply,
  lead,
}: {
  p: Project;
  b: Block;
  offset: number;
  apply: (ms: number) => void;
  lead: boolean;
}) {
  const [info, set] = useState("");
  const estimate = deviceOffset(p.latency, p.inputLatency);
  function move(ms: number) {
    apply(Math.max(-1000, Math.min(1000, ms)));
    set("");
  }
  function detect() {
    const value = sharedOffset(b[0], b[1], b[2], p.rate);
    if (value === null) {
      set(
        "No consistent backing sound in the mic. Try the device estimate or adjust by ear.",
      );
      return;
    }
    move(value);
    set(
      "Matched the backing sound at " +
        value +
        " ms. Listen to check the result.",
    );
  }
  return (
    <div className="timing">
      <Slider
        name="Vocal alignment"
        value={offset}
        min={-1000}
        max={1000}
        unit="ms"
        on={move}
      />
      <div className="tools">
        {[-10, -1, 1, 10].map((n) => (
          <button key={n} onClick={() => move(offset + n)}>
            {n > 0 ? "+" : ""}
            {n} ms
          </button>
        ))}
        <button onClick={() => move(0)}>Reset</button>
      </div>
      <small>
        Voice sounds late? Move earlier with −10 ms. Loop a phrase to check.
      </small>
      {lead && (
        <div className="tools">
          {estimate !== 0 && (
            <button onClick={() => move(estimate)}>
              Use device estimate ({estimate} ms)
            </button>
          )}
          <button onClick={detect}>Match backing audio</button>
          <button
            onClick={() => {
              localStorage.settings = JSON.stringify({
                ...settings(),
                autoTiming: false,
                offset,
              });
              set(
                "Fixed timing saved for new recordings. Re-enable automatic timing in Settings when changing devices.",
              );
            }}
          >
            Use for new takes
          </button>
        </div>
      )}
      {info && <small role="status">{info}</small>}
    </div>
  );
}
