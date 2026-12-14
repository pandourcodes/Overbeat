import { Mp3Encoder } from "@breezystack/lamejs";
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download =
    (name
      .replace(/[^\p{L}\p{N} ._-]/gu, "_")
      .replace(/^\.+/, "")
      .slice(0, 140) || "Overbeat") +
    "." +
    (blob.type === "audio/wav"
      ? "wav"
      : blob.type === "audio/mpeg"
        ? "mp3"
        : "zip");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function encode(
  buf: AudioBuffer,
  format: string,
  kbps: number,
  progress: (p: number) => void,
  signal: AbortSignal,
) {
  if (format === "MP3" && ![32000, 44100, 48000].includes(buf.sampleRate)) {
    const c = new OfflineAudioContext(
      buf.numberOfChannels,
      Math.ceil(buf.duration * 48000),
      48000,
    );
    const source = c.createBufferSource();
    source.buffer = buf;
    source.connect(c.destination);
    source.start();
    buf = await c.startRendering();
  }
  const mp3 = format === "MP3",
    n = buf.numberOfChannels,
    rate = buf.sampleRate,
    parts: BlobPart[] = [];
  const channels = Array.from({ length: n }, (_, i) => buf.getChannelData(i));
  const encoder = mp3 ? new Mp3Encoder(n, rate, kbps) : null;
  if (!mp3) {
    const h = new DataView(new ArrayBuffer(44));
    function tag(i: number, s: string) {
      for (const ch of s) h.setUint8(i++, ch.charCodeAt(0));
    }
    tag(0, "RIFF");
    tag(8, "WAVEfmt ");
    tag(36, "data");
    const size = buf.length * n * 2;
    for (const [i, x] of [
      [4, size + 36],
      [16, 16],
      [24, rate],
      [28, rate * n * 2],
      [40, size],
    ])
      h.setUint32(i, x, true);
    for (const [i, x] of [
      [20, 1],
      [22, n],
      [32, n * 2],
      [34, 16],
    ])
      h.setUint16(i, x, true);
    parts.push(h);
  }
  for (let i = 0; i < buf.length; i += 1152) {
    signal.throwIfAborted();
    const len = Math.min(1152, buf.length - i),
      data = Array.from(
        { length: mp3 ? n : 1 },
        () => new Int16Array(mp3 ? len : len * n),
      );
    for (let j = 0; j < len; j++)
      for (let k = 0; k < n; k++)
        data[mp3 ? k : 0][mp3 ? j : j * n + k] = Math.round(
          Math.max(-1, Math.min(1, channels[k][i + j])) * 32767,
        );
    parts.push(
      encoder
        ? new Uint8Array(encoder.encodeBuffer(data[0], data[1] || data[0]))
        : data[0],
    );
    if (i % (1152 * 48) === 0) {
      progress(Math.floor((i * 100) / buf.length));
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  if (encoder) parts.push(new Uint8Array(encoder.flush()));
  return new Blob(parts, { type: mp3 ? "audio/mpeg" : "audio/wav" });
}
