import WaveSurfer from "wavesurfer.js";
import { useEffect, useRef } from "react";
import type { Track } from "./model";
export function Wave({
  audio,
  duration,
  track,
  index,
}: {
  audio: Float32Array;
  duration: number;
  track: Track;
  index: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const step = Math.max(1, Math.floor(audio.length / 80000)),
      peaks = new Float32Array(Math.ceil(audio.length / step));
    for (let i = 0; i < audio.length; i++) {
      const j = Math.floor(i / step);
      if (Math.abs(audio[i]) > Math.abs(peaks[j])) peaks[j] = audio[i];
    }
    const wave = WaveSurfer.create({
      container: el.current!,
      waveColor: index ? "#66ddbf" : "#ad8aff",
      height: 112,
      cursorWidth: 0,
      normalize: true,
      interact: false,
      peaks: [peaks],
      duration,
    });
    return () => wave.destroy();
  }, [audio, duration, index]);
  const pct = (n: number) => (n / duration) * 100 + "%";
  return (
    <div className="lane">
      <div
        style={{
          position: "absolute",
          width: "100%",
          left: pct(track.offset / 1000),
        }}
        ref={el}
      />
      {[0, ...track.clips.map((c) => c.b)].map((start, i) => {
        const end = track.clips[i]?.a ?? duration;
        return end > start ? (
          <div
            key={i}
            style={{
              position: "absolute",
              insetBlock: 0,
              left: pct(start + track.offset / 1000),
              width: pct(end - start),
              background: "#11131d",
            }}
          />
        ) : null;
      })}
      {track.clips.map((c) => (
        <div
          key={c.a}
          className="clip"
          style={{
            left: pct(c.a + track.offset / 1000),
            width: pct(c.b - c.a),
          }}
        >
          <i style={{ width: (c.fadeIn / (c.b - c.a)) * 100 + "%" }} />
          <i style={{ width: (c.fadeOut / (c.b - c.a)) * 100 + "%" }} />
        </div>
      ))}
    </div>
  );
}
