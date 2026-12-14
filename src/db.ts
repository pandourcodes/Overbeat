import { openDB, type DBSchema } from "idb";
import type { Project } from "./model";
export type Block = Float32Array[];
interface Schema extends DBSchema {
  projects: { key: string; value: Project };
  audio: { key: [string, number]; value: Block };
}
export const db = openDB<Schema>("overbeat", 1, {
  upgrade(d) {
    d.createObjectStore("projects", { keyPath: "id" });
    d.createObjectStore("audio");
  },
});
export const list = async () =>
  (await (await db).getAll("projects"))
    .filter((p) => p.frames)
    .sort((a, b) => b.date - a.date);
export const save = async (p: Project) => (await db).put("projects", p);
export async function updateDetails(
  id: string,
  fields: Partial<Pick<Project, "album" | "name" | "fav">>,
) {
  const tx = (await db).transaction("projects", "readwrite");
  const latest = await tx.store.get(id);
  if (!latest) throw Error("This project was deleted. Refresh the library.");
  await Promise.all([tx.store.put({ ...latest, ...fields }), tx.done]);
}
export async function append(p: Project, block: Block) {
  const tx = (await db).transaction(["audio", "projects"], "readwrite");
  const next = {
    ...p,
    chunks: p.chunks + 1,
    frames: p.frames + block[0].length,
  };
  await Promise.all([
    tx.objectStore("audio").add(block, [p.id, p.chunks]),
    tx.objectStore("projects").put(next),
    tx.done,
  ]);
  Object.assign(p, next);
}
export async function remove(id: string) {
  const t = (await db).transaction(["audio", "projects"], "readwrite");
  await Promise.all([
    t.objectStore("audio").delete(IDBKeyRange.bound([id, 0], [id, Infinity])),
    t.objectStore("projects").delete(id),
    t.done,
  ]);
}
export async function read(p: Project) {
  const out: Block = Array.from(
    { length: 3 },
    () => new Float32Array(p.frames),
  );
  let at = 0;
  for (let i = 0; i < p.chunks; i++) {
    const b = await (await db).get("audio", [p.id, i]);
    if (!b) throw Error("Missing audio chunk");
    b.forEach((x, j) => out[j].set(x, at));
    at += b[0].length;
  }
  if ((p.mix?.tracks.length || 0) > 2) {
    const extra = await (await db).get("audio", [p.id, 1e9]);
    if (!extra) throw Error("Missing vocal layers");
    out.push(...extra);
  }
  return out;
}
export async function saveMix(p: Project, b: Block, previous?: Project) {
  const t = (await db).transaction(["projects", "audio"], "readwrite");
  const latest = await t.objectStore("projects").get(p.id);
  if (!latest) throw Error("Project no longer available");
  if (
    previous &&
    (JSON.stringify(previous.mix) !== JSON.stringify(latest.mix) ||
      previous.name !== latest.name)
  )
    throw Error(
      "Another tab saved this project. Reopen it before saving again. Export your current mix first to keep a copy.",
    );
  const next = { ...latest, name: p.name, mix: p.mix };
  await Promise.all([
    t.objectStore("projects").put(next),
    t.objectStore("audio").put(b.slice(3), [p.id, 1e9]),
    t.done,
  ]);
}
export async function duplicate(p: Project, b: Block) {
  const copy = {
    ...p,
    id: crypto.randomUUID(),
    finished: true,
    chunks: 0,
    frames: 0,
  };
  try {
    for (let i = 0; i < p.frames; i += p.rate * 2)
      await append(
        copy,
        b.slice(0, 3).map((x) => x.subarray(i, i + p.rate * 2)),
      );
    await saveMix(copy, b);
  } catch (e) {
    await remove(copy.id);
    throw e;
  }
  return copy;
}
