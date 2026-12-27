import { region } from "./dsp.ts";
import type { Track, Clip } from "../model.ts";

export type Phrase = { source: string; length: number; clips: Clip[] };
export function copyPhrase(
  track: Track,
  source: string,
  start: number,
  end: number,
  focus = -1,
): Phrase {
  const origin = start - track.offset / 1000;
  const clips = region(
    focus < 0 ? track.clips : track.clips.slice(focus, focus + 1),
    origin,
    origin + end - start,
    "Trim",
  );
  return {
    source,
    length: end - start,
    clips: clips.map((c) => ({ ...c, shift: (c.shift ?? 0) - origin })),
  };
}
// Keep source coordinates intact. Paste replaces the destination interval only.
export function pastePhrase(
  track: Track,
  phrase: Phrase,
  at: number,
  duration: number,
) {
  if (at < 0 || at + phrase.length > duration + 1e-7 || !phrase.clips.length)
    return null;
  const start = at - track.offset / 1000;
  const rest = region(track.clips, start, start + phrase.length, "Delete");
  const placed = phrase.clips.map((c) => ({
    ...c,
    shift: (c.shift ?? 0) + start,
  }));
  return [...rest, ...placed].sort(
    (a, b) => a.a + (a.shift ?? 0) - b.a - (b.shift ?? 0),
  );
}
