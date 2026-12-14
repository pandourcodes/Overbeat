import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { read, duplicate } from "./db";
import type { Project } from "./model";
import { download } from "./audio/export";
export async function backup(p: Project) {
  const audio = await read(p);
  const zip = zipSync(
    {
      "project.json": strToU8(JSON.stringify(p)),
      ...Object.fromEntries(
        audio.map((a, i) => [i + ".pcm", new Uint8Array(a.buffer)]),
      ),
    },
    { level: 0 },
  );
  download(
    new Blob([new Uint8Array(zip)], { type: "application/zip" }),
    p.name,
  );
}
export async function restore(file: File) {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) =>
      (f.name === "project.json" || /^[0-8]\.pcm$/.test(f.name)) &&
      f.originalSize < 512e6,
  });
  const p: Project = JSON.parse(strFromU8(files["project.json"]));
  if (
    p.mix &&
    (!Array.isArray(p.mix.tracks) ||
      p.mix.tracks.length < 2 ||
      p.mix.tracks.length > 8)
  )
    throw Error("Invalid tracks");
  const b = Array.from(
    { length: (p.mix?.tracks.length || 2) + 1 },
    (_, i) => new Float32Array(files[i + ".pcm"].slice().buffer),
  );
  if (
    !p.name ||
    typeof p.name !== "string" ||
    typeof p.title !== "string" ||
    !Number.isInteger(p.frames) ||
    !p.frames ||
    !Number.isInteger(p.rate) ||
    p.rate < 8000 ||
    p.rate > 192000 ||
    b.some((x) => x.length !== p.frames)
  )
    throw Error("Invalid project");
  return duplicate(p, b);
}
