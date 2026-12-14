import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { validate } from "./validate";
import { read, duplicate } from "./db";
import type { Project } from "./model";
import { download } from "./audio/export";
export async function backup(p: Project) {
  const audio = await read(p);
  if (audio.length * p.frames * 4 > 511 * 1024 * 1024)
    throw Error("Project exceeds archive size limit. Export stems instead.");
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
  const limit = 512 * 1024 * 1024;
  if (file.size > limit) throw Error("Backup exceeds the 512 MB import limit.");
  const seen = new Set();
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (
        seen.has(f.name) ||
        f.compression !== 0 ||
        f.originalSize !== f.size ||
        !(f.name === "project.json"
          ? f.size <= 4e6
          : /^[0-8]\.pcm$/.test(f.name))
      )
        throw Error("Unexpected Overbeat archive entry.");
      seen.add(f.name);
      return true;
    },
  });
  if (!files["project.json"]) throw Error("Missing project details.");
  const p: Project = JSON.parse(strFromU8(files["project.json"]));
  validate(p);
  const b = Array.from({ length: (p.mix?.tracks.length || 2) + 1 }, (_, i) => {
    const bytes = files[i + ".pcm"];
    if (!bytes || bytes.length !== p.frames * 4)
      throw Error("Missing or incomplete audio channel.");
    const samples = new Float32Array(bytes.slice().buffer);
    for (const sample of samples)
      if (!Number.isFinite(sample)) throw Error("Invalid audio data.");
    return samples;
  });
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
