import type {
  ExperimentConfig,
  FieldSolution,
  HistogramData,
  HitTag,
  SampledHit,
  SavedRunSnapshot,
  StatisticsSummary,
} from '../types';

const MAX_RAW_HITS_STORED = 50000;

export class HitAccumulator {
  readonly numBins: number;
  private screenHalfWidthM: number;
  readonly totalCounts: Uint32Array;
  readonly slit1Counts: Uint32Array;
  readonly slit2Counts: Uint32Array;
  readonly unresolvedCounts: Uint32Array;
  totalHits = 0;
  slit1Hits = 0;
  slit2Hits = 0;
  unresolvedHits = 0;
  private rawHits: Array<{ xM: number; yNorm: number; tag: HitTag }> = [];

  constructor(numBins: number, screenHalfWidthM: number) {
    this.numBins = numBins;
    this.screenHalfWidthM = screenHalfWidthM;
    this.totalCounts = new Uint32Array(numBins);
    this.slit1Counts = new Uint32Array(numBins);
    this.slit2Counts = new Uint32Array(numBins);
    this.unresolvedCounts = new Uint32Array(numBins);
  }

  reset(screenHalfWidthM?: number): void {
    if (screenHalfWidthM !== undefined) {
      this.screenHalfWidthM = screenHalfWidthM;
    }
    this.totalCounts.fill(0);
    this.slit1Counts.fill(0);
    this.slit2Counts.fill(0);
    this.unresolvedCounts.fill(0);
    this.totalHits = 0;
    this.slit1Hits = 0;
    this.slit2Hits = 0;
    this.unresolvedHits = 0;
    this.rawHits = [];
  }

  record(hit: SampledHit): boolean {
    if (hit.blocked) return false;
    const halfW = this.screenHalfWidthM;
    if (hit.xM < -halfW || hit.xM > halfW) return false;

    const norm = (hit.xM + halfW) / (2 * halfW);
    const bin = Math.max(0, Math.min(this.numBins - 1, Math.round(norm * (this.numBins - 1))));

    this.totalCounts[bin]++;
    this.totalHits++;
    if (hit.tag === 'slit1') {
      this.slit1Counts[bin]++;
      this.slit1Hits++;
    } else if (hit.tag === 'slit2') {
      this.slit2Counts[bin]++;
      this.slit2Hits++;
    } else {
      this.unresolvedCounts[bin]++;
      this.unresolvedHits++;
    }

    if (this.rawHits.length < MAX_RAW_HITS_STORED) {
      this.rawHits.push({ xM: hit.xM, yNorm: hit.yNorm, tag: hit.tag });
    }
    return true;
  }

  getHistogram(): HistogramData {
    return {
      numBins: this.numBins,
      totalCounts: this.totalCounts,
      slit1Counts: this.slit1Counts,
      slit2Counts: this.slit2Counts,
      unresolvedCounts: this.unresolvedCounts,
      totalHits: this.totalHits,
      slit1Hits: this.slit1Hits,
      slit2Hits: this.slit2Hits,
      unresolvedHits: this.unresolvedHits,
    };
  }

  getRawHits(): ReadonlyArray<{ xM: number; yNorm: number; tag: HitTag }> {
    return this.rawHits;
  }

  summarize(solution: FieldSolution): StatisticsSummary {
    const N = this.totalHits;
    const D = solution.detectorSummary.distinguishability;
    const Vcoh = solution.effectiveCoherence;
    const englertSum = D * D + Vcoh * Vcoh;

    // Pearson chi-squared goodness-of-fit over dynamically merged groups (E_k >= 5)
    // Tail remainder is merged into the final group so sum(E_k) === N and sum(O_k) === N strictly
    let chiSq = 0;
    let dof = 0;
    if (N >= 60 && solution.transmissionFactor > 0) {
      const obsGroups: number[] = [];
      const expGroups: number[] = [];
      let accObs = 0;
      let accExp = 0;
      const dx = solution.binWidthM;
      const density = solution.totalDensity;
      for (let i = 0; i < this.numBins; i++) {
        // record() rounds to the nearest node. Integrate the sampler's linear
        // density over the two adjacent half segments (one at each boundary).
        const left = i > 0 ? density[i - 1] + 3 * density[i] : 0;
        const right = i + 1 < this.numBins ? 3 * density[i] + density[i + 1] : 0;
        const expBin = solution.densitySampling === 'cell'
          ? N * dx * density[i] * (i === 0 || i === this.numBins - 1 ? 0.5 : 1)
          : N * dx * (left + right) / 8;
        accExp += expBin;
        accObs += this.totalCounts[i];
        if (accExp >= 8) {
          obsGroups.push(accObs);
          expGroups.push(accExp);
          accObs = 0;
          accExp = 0;
        }
      }
      if (accExp > 0 || accObs > 0) {
        if (accExp >= 5 || expGroups.length === 0) {
          if (accExp > 0) {
            obsGroups.push(accObs);
            expGroups.push(accExp);
          }
        } else {
          const last = expGroups.length - 1;
          obsGroups[last] += accObs;
          expGroups[last] += accExp;
        }
      }
      for (let g = 0; g < expGroups.length; g++) {
        const diff = obsGroups[g] - expGroups[g];
        chiSq += (diff * diff) / expGroups[g];
      }
      dof = Math.max(0, expGroups.length - 1);
    }

    // Empirical fringe visibility measured around the predicted pattern center (supports off-axis & anti-fringes)
    let empiricalVisibility: number | null = null;
    if (
      N >= 200 &&
      solution.visibilityTheory > 0.01 &&
      solution.kinematics.expectedFringeSpacingM > 2 * solution.binWidthM
    ) {
      const df = solution.kinematics.expectedFringeSpacingM;
      const span = df * 1.1;
      const centerX = solution.centerShiftM;
      // Find bin of theoretical peak and adjacent theoretical trough inside central span
      let peakIdx = -1;
      let peakVal = -1;
      let troughIdx = -1;
      let troughVal = Infinity;

      for (let i = 0; i < this.numBins; i++) {
        if (Math.abs(solution.xAxisM[i] - centerX) <= span) {
          const dVal = solution.totalDensity[i];
          if (dVal > peakVal) {
            peakVal = dVal;
            peakIdx = i;
          }
        }
      }
      if (peakIdx >= 0) {
        const peakX = solution.xAxisM[peakIdx];
        for (let i = 0; i < this.numBins; i++) {
          const dist = Math.abs(solution.xAxisM[i] - peakX);
          if (dist >= 0.35 * df && dist <= 0.65 * df) {
            const dVal = solution.totalDensity[i];
            if (dVal < troughVal) {
              troughVal = dVal;
              troughIdx = i;
            }
          }
        }
      }

      if (peakIdx >= 0 && troughIdx >= 0) {
        const halfWin = Math.max(0, Math.floor((0.055 * df) / solution.binWidthM));
        const avgWindow = (idx: number) => {
          let sum = 0;
          let cnt = 0;
          for (let j = Math.max(0, idx - halfWin); j <= Math.min(this.numBins - 1, idx + halfWin); j++) {
            sum += this.totalCounts[j];
            cnt += j === 0 || j === this.numBins - 1 ? 0.5 : 1;
          }
          return cnt > 0 ? sum / cnt : 0;
        };
        const cMax = avgWindow(peakIdx);
        const cMin = avgWindow(troughIdx);
        if (cMax + cMin > 2) {
          empiricalVisibility = Math.max(0, Math.min(1, (cMax - cMin) / (cMax + cMin)));
        }
      }
    }

    return {
      totalHits: N,
      slit1Hits: this.slit1Hits,
      slit2Hits: this.slit2Hits,
      unresolvedHits: this.unresolvedHits,
      empiricalVisibility,
      chiSquaredPerDof: dof >= 3 ? chiSq / dof : null,
      chiSquaredDof: dof,
      englertSum,
    };
  }

  createSnapshot(
    id: string,
    label: string,
    config: ExperimentConfig,
    solution: FieldSolution,
  ): SavedRunSnapshot {
    return {
      id,
      label,
      densitySampling: solution.densitySampling,
      resolutionLimited: !!solution.resolutionLimited,
      timestampIso: new Date().toISOString(),
      config: structuredClone(config),
      kinematics: structuredClone(solution.kinematics),
      detectorSummary: structuredClone(solution.detectorSummary),
      visibilityTheory: solution.visibilityTheory,
      effectiveCoherence: solution.effectiveCoherence,
      effectiveCoherenceSigned: solution.effectiveCoherenceSigned,
      statistics: this.summarize(solution),
      xAxisM: Array.from(solution.xAxisM),
      totalDensity: Array.from(solution.totalDensity),
      slit1Density: Array.from(solution.slit1Density),
      slit2Density: Array.from(solution.slit2Density),
      unresolvedDensity: Array.from(solution.unresolvedDensity),
      totalCounts: Array.from(this.totalCounts),
      slit1Counts: Array.from(this.slit1Counts),
      slit2Counts: Array.from(this.slit2Counts),
      unresolvedCounts: Array.from(this.unresolvedCounts),
      rawHitsSample: this.rawHits.map((h) => ({ ...h })),
    };
  }
}
