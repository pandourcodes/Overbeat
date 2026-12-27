import { useMemo } from "react";
import { pitch, correction } from "./audio/dsp";
import { time, type Track } from "./model";
export function PitchView({
  input,
  rate,
  t,
}: {
  input: Float32Array;
  rate: number;
  t: Track;
}) {
  const points = useMemo(() => {
    const step = Math.max(
      Math.round(rate * 0.06),
      Math.ceil(input.length / 800),
    );
    return Array.from({ length: Math.floor(input.length / step) }, (_, i) => ({
      hz: pitch(input, i * step, rate),
      at: (i * step) / rate,
    }));
  }, [input, rate]);
  const notes = points
    .filter((p) => p.hz)
    .map((p) => p.hz)
    .sort((a, b) => a - b);
  if (notes.length < 4)
    return <small>Not enough clear vocal pitch for an estimate.</small>;
  const delta = (hz: number) =>
    t.bypass.includes("tune") ? 0 : correction(hz, t.fx);
  const y = (hz: number) => 100 - (90 * Math.log2(hz / 65)) / 4.2;
  return (
    <section className="panel mt-4">
      <h3>Pitch guide · experimental</h3>
      <small>
        Estimated range {Math.round(notes[Math.floor(notes.length * 0.05)])}–
        {Math.round(notes[Math.floor(notes.length * 0.95)])} Hz · central 90% of
        voiced samples
      </small>
      <svg
        viewBox="0 0 760 110"
        className="w-full"
        role="img"
        aria-label="Detected vocal pitch and correction target"
      >
        {points.map(({ hz, at }, i) =>
          hz ? (
            <g key={i}>
              <title>
                {time(at)} · {Math.round(hz)} Hz
              </title>
              <circle
                cx={(i / points.length) * 760}
                cy={y(hz)}
                r={2}
                fill="var(--mint)"
              />
              {!!delta(hz) && (
                <circle
                  cx={(i / points.length) * 760}
                  cy={y(hz * 2 ** (delta(hz) / 12))}
                  r={1.5}
                  fill="var(--accent)"
                />
              )}
            </g>
          ) : null,
        )}
      </svg>
      <small>
        Teal shows original pitch. The accent color shows the tuning target
        before smoothing and pitch shift. Background sounds can affect
        detection.
      </small>
    </section>
  );
}
