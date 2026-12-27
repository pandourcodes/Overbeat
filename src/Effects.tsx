import { flat, presets, type FX, type Track } from "./model";
import { Slider } from "./shared";
const controls: Partial<Record<keyof FX, [string, number, number, string]>> = {
  gain: ["Gain", -30, 30, "dB"],
  pan: ["Pan · L / R", -100, 100, "%"],
  filter: ["Low cut", 0, 600, "Hz"],
  lowpass: ["High cut", 1000, 20000, "Hz"],
  gate: ["Noise gate", -80, -15, "dB"],
  compression: ["Compression", 0, 100, "%"],
  clarity: ["Clarity", 0, 12, "dB"],
  bass: ["Bass", -12, 12, "dB"],
  mid: ["Midrange", -12, 12, "dB"],
  treble: ["Treble", -12, 12, "dB"],
  reverb: ["Reverb", 0, 100, "%"],
  delay: ["Echo · 280 ms", 0, 100, "%"],
  shift: ["Pitch shift", -12, 12, "st"],
  tune: ["Pitch correction", 0, 100, "%"],
  speed: ["Correction speed", 5, 250, "ms"],
};
const groups: [string, (keyof FX)[]][] = [
  ["Level & pan", ["gain", "pan"]],
  ["Equalizer", ["bass", "mid", "treble", "clarity", "filter", "lowpass"]],
  ["Dynamics", ["compression", "gate"]],
  ["Space", ["reverb", "delay"]],
  ["Pitch", ["shift", "tune", "speed"]],
];
export function Effects({
  t,
  patch,
  vocal,
}: {
  t: Track;
  patch: (x: Partial<Track>) => void;
  vocal: boolean;
}) {
  function apply(preset: string) {
    patch({ preset, fx: { ...flat, ...presets()[preset] }, bypass: [] });
  }
  function store() {
    const name = prompt("New preset name")?.trim();
    if (!name) return;
    if (name in presets()) return alert("Choose an unused name.");
    const fx = { ...t.fx };
    for (const k of t.bypass) fx[k] = flat[k];
    localStorage.custom = JSON.stringify({
      ...JSON.parse(localStorage.custom || "{}"),
      [name]: fx,
    });
    apply(name);
  }
  return (
    <section className="fx">
      <h3>{t.name}</h3>
      {vocal && (
        <>
          <small>Vocal style</small>
          <div className="styles" role="group" aria-label="Vocal style">
            {["Rapper", "Lo-Fi", "Acoustic"].map((k) => (
              <button
                key={k}
                aria-pressed={t.preset === k}
                onClick={() => apply(k)}
              >
                {k === "Rapper" ? "Rap" : k}
              </button>
            ))}
          </div>
          <select
            className="w-full"
            aria-label="Vocal preset"
            value={t.preset}
            onChange={(e) => apply(e.target.value)}
          >
            {Object.keys(presets())
              .concat(t.preset in presets() ? [] : [t.preset])
              .map((k) => (
                <option key={k} value={k}>
                  {k === "Rapper" ? "Rap" : k}
                </option>
              ))}
          </select>
          <button onClick={store}>Save preset</button>
        </>
      )}
      <button onClick={() => apply("Dry")}>Reset</button>
      {groups
        .filter(([group]) => vocal || group !== "Pitch")
        .map(([group, keys]) => (
          <details
            key={group}
            open={group === "Level & pan" || group === "Space"}
          >
            <summary>{group}</summary>
            {keys.map((k) => {
              if (!vocal && ["gate", "shift", "tune", "speed"].includes(k))
                return null;
              const [name, min, max, unit] = controls[k]!,
                off = t.bypass.includes(k);
              return (
                <div key={k}>
                  {k === "shift" && (
                    <small>Experimental · solo voice only</small>
                  )}
                  <div className="flex gap-2">
                    <input
                      aria-label={"Enable " + name}
                      type="checkbox"
                      checked={!off}
                      onChange={() =>
                        patch({
                          bypass: off
                            ? t.bypass.filter((x) => x !== k)
                            : [...t.bypass, k],
                        })
                      }
                    />
                    <div className={"grow " + (off ? "opacity-50" : "")}>
                      <Slider
                        {...{ name, min, max, unit }}
                        value={t.fx[k]}
                        on={(v) => patch({ fx: { ...t.fx, [k]: v } })}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
            {group === "Pitch" && (
              <div className="tools">
                {(["scale", "key"] as const).map((k, i) => (
                  <select
                    key={k}
                    aria-label={k}
                    value={t.fx[k]}
                    onChange={(e) =>
                      patch({ fx: { ...t.fx, [k]: +e.target.value } })
                    }
                  >
                    {(i
                      ? "C C# D D# E F F# G G# A A# B".split(" ")
                      : ["Chromatic", "Major", "Minor"]
                    ).map((v, j) => (
                      <option key={v} value={j}>
                        {v}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            )}
          </details>
        ))}{" "}
    </section>
  );
}
