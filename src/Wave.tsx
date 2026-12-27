import WaveSurfer from "wavesurfer.js";
import { useEffect, useMemo, useRef } from "react";
import type { Track } from "./model";
export function Wave({
  audio,
  duration,
  track,
  index,
  onClip,
  focus,
}: {
  audio: Float32Array;
  duration: number;
  track: Track;
  index: number;
  focus: number;
  onClip: (i: number, delta: number) => void;
}) {
  const drag = useRef(0);
  const el = useRef<HTMLDivElement>(null);
  const peaks = useMemo(() => {
    const step = Math.max(1, Math.floor(audio.length / 80000)),
      peaks = new Float32Array(Math.ceil(audio.length / step));
    for (let i = 0; i < audio.length; i++) {
      const j = Math.floor(i / step);
      if (Math.abs(audio[i]) > Math.abs(peaks[j])) peaks[j] = audio[i];
    }
    return peaks;
  }, [audio]);
  useEffect(() => {
    const display = new Float32Array(peaks.length);
    for (const clip of track.clips) {
      const shift = Math.round(((clip.shift || 0) / duration) * peaks.length);
      const first = Math.floor((clip.a / duration) * peaks.length),
        end = Math.min(
          peaks.length,
          Math.ceil((clip.b / duration) * peaks.length),
        );
      const gain = clip.muted ? 0 : 10 ** ((clip.gain || 0) / 20);
      for (let i = first; i < end; i++) {
        const sample = peaks[i] * gain,
          at = i + shift;
        if (
          at >= 0 &&
          at < display.length &&
          Math.abs(sample) > Math.abs(display[at])
        )
          display[at] = sample;
      }
    }
    const wave = WaveSurfer.create({
      container: el.current!,
      waveColor: ["#77bdba", "#edaf71", "#c18eab", "#9baed2"][index % 4],
      barWidth: 2,
      barGap: 1,
      barRadius: 1,
      height: 76,
      cursorWidth: 0,
      normalize: true,
      interact: false,
      peaks: [display],
      duration,
    });
    return () => wave.destroy();
  }, [peaks, duration, index, track.clips]);
  const pct = (n: number) => (n / duration) * 100 + "%";
  return (
    <div className="lane">
      <div
        style={{
          position: "absolute",
          top: 27,
          isolation: "isolate",
          width: "100%",
          left: pct(track.offset / 1000),
        }}
        ref={el}
      />

      {track.clips.map((c, i) => (
        <div
          key={i}
          className={
            "clip" +
            (focus === i ? " activeClip" : "") +
            (c.muted ? " mutedClip" : "")
          }
          style={{
            left: pct(c.a + track.offset / 1000 + (c.shift || 0)),
            width: pct(c.b - c.a),
          }}
        >
          <button
            type="button"
            className="grip"
            title="Select clip or drag to move"
            aria-label={track.name + " clip " + (i + 1)}
            onPointerDown={(e) => {
              e.stopPropagation();
              drag.current = e.clientX;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                e.currentTarget.parentElement!.style.transform =
                  "translateX(" + (e.clientX - drag.current) + "px)";
            }}
            onPointerCancel={(e) => {
              e.currentTarget.parentElement!.style.transform = "";
            }}
            onPointerUp={(e) => {
              const box = e.currentTarget.parentElement!;
              box.style.transform = "";
              const dx = e.clientX - drag.current;
              onClip(
                i,
                Math.abs(dx) < 3
                  ? 0
                  : (dx / box.parentElement!.getBoundingClientRect().width) *
                      duration,
              );
            }}
            onClick={(e) => {
              if (e.detail === 0) onClip(i, 0);
            }}
          >
            ⠿ {c.muted ? "Muted" : (c.gain ?? 0) + " dB"}
          </button>
          <i style={{ width: (c.fadeIn / (c.b - c.a)) * 100 + "%" }} />
          <i style={{ width: (c.fadeOut / (c.b - c.a)) * 100 + "%" }} />
        </div>
      ))}
    </div>
  );
}
