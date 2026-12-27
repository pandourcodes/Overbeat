import { Slider } from "./shared";
export function Timing({
  offset,
  apply,
}: {
  offset: number;
  apply: (ms: number) => void;
}) {
  function move(ms: number) {
    apply(Math.max(-1000, Math.min(1000, ms)));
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
    </div>
  );
}
