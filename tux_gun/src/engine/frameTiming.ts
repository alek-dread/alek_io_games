// Keep wall time independent of the bounded simulation step. Collect percentiles
// without sorting or allocating on every animation frame.
export class FrameTiming {
  private samples = new Float32Array(256);
  private sorted = new Float32Array(256);
  private count = 0;
  private elapsed = 0;
  fps = 0;
  p95 = 0;

  record(seconds: number): void {
    if (seconds <= 0) return;
    this.samples[this.count++] = seconds * 1000;
    this.elapsed += seconds;
    if (this.elapsed < 1 && this.count < this.samples.length) return;
    this.fps = Math.round(this.count / this.elapsed);
    const window = this.sorted.subarray(0, this.count);
    window.set(this.samples.subarray(0, this.count));
    window.sort();
    this.p95 = window[Math.ceil(this.count * 0.95) - 1];
    this.elapsed = this.count = 0;
  }
}

export function renderPixelRatio(dpr: number, cap: number, scale = 100): number {
  return Math.min(dpr || 1, cap) * (Number.isFinite(scale) ? Math.min(100, Math.max(60, scale)) / 100 : 1);
}
