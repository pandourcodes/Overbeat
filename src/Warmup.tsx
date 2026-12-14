import { useEffect, useRef, useState } from "react";
import { Mic, Music2, Square } from "lucide-react";
import { measure, pitch } from "./audio/dsp";
import type { Settings } from "./model";
const names = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
const note = (m: number) => names[m % 12] + (Math.floor(m / 12) - 1);
export function Warmup({ s }: { s: Settings }) {
  const [target, setTarget] = useState(60),
    [active, start] = useState(false),
    [hz, hear] = useState(0),
    [peak, level] = useState(0),
    [problem, report] = useState("");
  const tone = useRef<AudioContext | null>(null);
  useEffect(
    () => () => {
      void tone.current?.close();
    },
    [],
  );
  useEffect(() => {
    if (!active) return;
    let done = false,
      stream: MediaStream | undefined,
      ctx: AudioContext | undefined,
      interval: number | undefined;
    const hide = () => {
      if (document.hidden) start(false);
    };
    document.addEventListener("visibilitychange", hide);
    async function listen() {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: s.device ? { exact: s.device } : undefined,
          autoGainControl: false,
          echoCancellation: s.echo,
          noiseSuppression: s.noise,
        },
      });
      if (done) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.getAudioTracks()[0].onended = () => start(false);
      ctx = new AudioContext();
      const meter = ctx.createAnalyser();
      meter.fftSize = 8192;
      ctx.createMediaStreamSource(stream).connect(meter);
      const samples = new Float32Array(meter.fftSize),
        rate = ctx.sampleRate;
      await ctx.resume();
      if (done) return;
      interval = window.setInterval(() => {
        meter.getFloatTimeDomainData(samples);
        hear(pitch(samples, 0, rate));
        level(measure(samples).peak);
      }, 90);
    }
    listen().catch(() => {
      if (!done) {
        report("Check microphone access and select an available input.");
        start(false);
      }
    });
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", hide);
      clearInterval(interval);
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close();
      hear(0);
      level(0);
    };
  }, [active, s.device, s.noise, s.echo]);
  async function play() {
    const ctx = (tone.current ??= new AudioContext());
    await ctx.resume();
    const o = ctx.createOscillator(),
      gain = ctx.createGain(),
      now = ctx.currentTime;
    o.frequency.value = 440 * 2 ** ((target - 69) / 12);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
    o.connect(gain).connect(ctx.destination);
    o.start();
    o.stop(now + 1.3);
  }
  const midi = hz ? 69 + 12 * Math.log2(hz / 440) : 0,
    cents = Math.round((midi - target) * 100);
  return (
    <section className="panel warmup">
      <div className="row">
        <h3>Vocal warm-up</h3>
        <small>{active ? "● Mic live · no recording" : "Practice mode"}</small>
      </div>
      <p>
        Play a note, then hum it back. Use headphones so the microphone only
        hears you.
      </p>
      <div className="tools">
        <select
          aria-label="Target note"
          value={target}
          onChange={(e) => setTarget(+e.target.value)}
        >
          {Array.from({ length: 37 }, (_, i) => (
            <option key={i} value={i + 40}>
              {note(i + 40)}
            </option>
          ))}
        </select>
        <button onClick={play}>
          <Music2 /> Play note
        </button>
        <button
          className={active ? "danger" : "primary"}
          onClick={() => {
            report("");
            start(!active);
          }}
        >
          {active ? (
            <>
              <Square />
              Stop listening
            </>
          ) : (
            <>
              <Mic />
              Check my pitch
            </>
          )}
        </button>
      </div>
      {active && (
        <>
          <div className="row mt-4">
            <strong>
              {hz
                ? note(Math.round(midi)) + " · " + Math.round(hz) + " Hz"
                : "Listening…"}
            </strong>
            <span>
              {peak >= 0.99
                ? "Input clipping"
                : !hz
                  ? "Hold a steady note"
                  : Math.abs(cents) <= 15
                    ? "On target!"
                    : Math.abs(cents) +
                      " cents " +
                      (cents > 0 ? "high" : "low")}
            </span>
          </div>
          <div className="tuning">
            <i
              style={{
                opacity: hz ? 1 : 0,
                left: Math.max(1, Math.min(99, 50 + cents / 2)) + "%",
              }}
            />
          </div>
          <small>
            Estimated pitch · target {note(target)} · input{" "}
            {peak ? Math.round(20 * Math.log10(peak)) + " dBFS" : "silent"}
          </small>
        </>
      )}
      {problem && <p role="alert">{problem}</p>}
    </section>
  );
}
