class Recorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.active = false;
    this.reset();
    this.port.onmessage = ({ data }) => {
      this.active = data === "record";
      if (data === "stop") {
        this.flush();
        this.port.postMessage("done");
      }
    };
  }
  reset() {
    this.data = Array.from(
      { length: 3 },
      () => new Float32Array(sampleRate * 2),
    );
    this.n = 0;
    this.peak = [0, 0];
  }
  flush() {
    if (!this.n) return;
    const b = this.data.map((x) => x.slice(0, this.n));
    this.port.postMessage(
      { block: b },
      b.map((x) => x.buffer),
    );
    this.reset();
  }
  process([tab, mic], out) {
    if (this.active) {
      for (let i = 0; i < out[0][0].length; i++) {
        const l = tab[0]?.[i] || 0,
          r = tab[1]?.[i] ?? l,
          v = mic[0]?.[i] || 0;
        this.data[0][this.n] = l;
        this.data[1][this.n] = r;
        this.data[2][this.n++] = v;
        this.peak[0] = Math.max(this.peak[0], Math.abs(l), Math.abs(r));
        this.peak[1] = Math.max(this.peak[1], Math.abs(v));
        if (this.n === this.data[0].length) this.flush();
      }
      if (currentFrame % 4096 === 0) {
        this.port.postMessage({ levels: this.peak, n: this.n });
        this.peak = [0, 0];
      }
    }
    return true;
  }
}
registerProcessor("recorder", Recorder);
