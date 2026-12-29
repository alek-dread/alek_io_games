import type { FieldSolution, HitTag, SampledHit } from '../types';

/**
 * Deterministic fast PRNG (Mulberry32) for reproducible tests and smooth real-time sampling.
 */
export class SeededRng {
  private state: number;

  constructor(seed = Date.now() >>> 0) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  /** Uniform float in [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Standard normal N(0, 1) via Box-Muller transform */
  nextGaussian(): number {
    const u1 = Math.max(1e-12, this.next());
    const u2 = this.next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
}

/**
 * Inverse-CDF sampling of a linear wave density or cell-averaged ballistic density.
 * Samples x continuously across the screen bins according to P(x), then assigns
 * the conditional detector tag (slit1 / slit2 / unresolved) strictly according to
 * the local POVM probabilities p_1(x), p_2(x), p_0(x) at the sampled coordinate.
 */
export class BornSampler {
  private readonly solution: FieldSolution;
  private readonly cdf: Float64Array;
  private readonly valid: boolean;

  constructor(solution: FieldSolution) {
    this.solution = solution;
    const cells = solution.densitySampling === 'cell';
    const n = solution.numBins + (cells ? 1 : 0);
    this.cdf = new Float64Array(n);
    const dens = solution.totalDensity;

    let cum = 0;
    this.cdf[0] = 0;
    for (let i = 1; i < n; i++) {
      const mean = cells
        ? dens[i - 1] * (i === 1 || i === n - 1 ? 0.5 : 1)
        : 0.5 * (dens[i - 1] + dens[i]);
      const seg = mean * solution.binWidthM;
      cum += Math.max(0, seg);
      this.cdf[i] = cum;
    }

    if (cum > 1e-15) {
      const inv = 1 / cum;
      for (let i = 0; i < n; i++) {
        this.cdf[i] *= inv;
      }
      this.cdf[n - 1] = 1;
      this.valid = true;
    } else {
      this.valid = false;
    }
  }

  isValid(): boolean {
    return this.valid;
  }

  sample(rng: SeededRng): SampledHit | null {
    if (!this.valid) return null;

    const u = rng.next();
    const cdf = this.cdf;
    const n = cdf.length;

    // Binary search for segment [lo, lo + 1] containing u
    let lo = 0;
    let hi = n - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (cdf[mid] <= u) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const c0 = cdf[lo];
    const c1 = cdf[lo + 1];
    const segArea = c1 - c0;
    const localU = segArea > 0 ? Math.max(0, Math.min(1, (u - c0) / segArea)) : 0;
    const { totalDensity, binWidthM, xAxisM, densitySampling } = this.solution;
    let xM: number;
    let t = 0;
    if (densitySampling === 'cell') {
      const left = lo === 0 ? 0 : -0.5;
      const right = lo === n - 2 ? 0 : 0.5;
      xM = xAxisM[lo] + (left + localU * (right - left)) * binWidthM;
    } else {
      // Rationalized inverse avoids cancellation for nearly flat segments.
      const f0 = totalDensity[lo];
      const f1 = totalDensity[hi];
      const root = Math.sqrt((1 - localU) * f0 * f0 + localU * f1 * f1);
      t = f0 + root > 0 ? localU * (f0 + f1) / (f0 + root) : 0;
      xM = xAxisM[lo] + t * binWidthM;
    }

    const weight = (a: Float64Array) => t === 0 ? a[lo] : (1 - t) * a[lo] + t * a[hi];
    const p1 = weight(this.solution.slit1Density);
    const p2 = weight(this.solution.slit2Density);
    const p0 = weight(this.solution.unresolvedDensity);
    const pTot = p1 + p2 + p0;

    let tag: HitTag = 'unresolved';
    if (pTot > 1e-24) {
      const rTag = rng.next() * pTot;
      if (rTag < p1) {
        tag = 'slit1';
      } else if (rTag < p1 + p2) {
        tag = 'slit2';
      } else {
        tag = 'unresolved';
      }
    }

    // Realistic vertical Gaussian beam profile along the long slit axis (clamped to screen height [-0.92, 0.92])
    const yNorm = Math.max(-0.92, Math.min(0.92, rng.nextGaussian() * 0.28));

    return {
      xM,
      yNorm,
      tag,
      slitIndex: tag === 'slit1' ? 0 : tag === 'slit2' ? 1 : -1,
      blocked: false,
    };
  }
}
