class Adlib extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(4096);
    this.used = 0;
    this.port.onmessage = ({ data }) => {
      if (data.stop) this.finish();
      else {
        this.start = data.start;
        this.end = data.end;
      }
    };
  }
  flush() {
    if (!this.used) return;
    const chunk = this.samples.slice(0, this.used);
    this.port.postMessage(chunk, [chunk.buffer]);
    this.used = 0;
  }
  finish() {
    this.flush();
    this.port.postMessage("done");
    this.finished = true;
  }
  process([input], outputs) {
    if (this.finished) return false;
    if (this.start === undefined) return true;
    for (let i = 0; i < outputs[0][0].length; i++) {
      const at = currentFrame + i;
      if (at < this.start) continue;
      if (at >= this.end) {
        this.finish();
        return false;
      }
      this.samples[this.used++] = input[0]?.[i] || 0;
      if (this.used === this.samples.length) this.flush();
    }
    return true;
  }
}
registerProcessor("adlib", Adlib);
