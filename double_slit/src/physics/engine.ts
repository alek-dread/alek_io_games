import type {
  ExperimentConfig,
  FieldSolution,
  HistogramData,
  PhysicsModel,
  SampledHit,
  SavedRunSnapshot,
  SourceKind,
  StatisticsSummary,
} from '../types';
import { solveClassicalField, traceClassicalParticle } from './classical';
import { solveDiffractionField } from './diffraction';
import { computeKinematics, defaultConfigForSource } from './kinematics';
import { BornSampler, SeededRng } from './sampler';
import { HitAccumulator } from './statistics';

export class SimulationEngine {
  private config: ExperimentConfig;
  private readonly numBins: number;
  private readonly rng: SeededRng;
  private solution!: FieldSolution;
  private sampler!: BornSampler;
  private readonly accumulator: HitAccumulator;
  private savedRuns: SavedRunSnapshot[] = [];
  private nextRunSeq = 1;
  private lastNonMacroModel: PhysicsModel;

  constructor(
    initialConfig: ExperimentConfig = defaultConfigForSource('photons'),
    numBins = 321,
    seed?: number,
  ) {
    this.config = structuredClone(initialConfig);
    this.lastNonMacroModel = initialConfig.source !== 'macro' ? initialConfig.model : 'quantum';
    this.numBins = Math.max(33, Math.floor(numBins));
    this.rng = new SeededRng(seed);
    this.accumulator = new HitAccumulator(this.numBins, this.config.screenHalfWidthM);
    this.enforceGeometryConstraints();
    this.recomputeField(true);
  }

  getConfig(): ExperimentConfig {
    return this.config;
  }

  getSolution(): FieldSolution {
    return this.solution;
  }

  getHistogram(): HistogramData {
    return this.accumulator.getHistogram();
  }

  getStatistics(): StatisticsSummary {
    return this.accumulator.summarize(this.solution);
  }

  getSavedRuns(): ReadonlyArray<SavedRunSnapshot> {
    return this.savedRuns;
  }

  clearHits(): void {
    this.accumulator.reset(this.config.screenHalfWidthM);
  }

  switchSource(source: SourceKind, preserveModel = true): void {
    const prevSource = this.config.source;
    const prevModel = this.config.model;
    if (prevSource !== 'macro') {
      this.lastNonMacroModel = prevModel;
    }

    const next = defaultConfigForSource(source);
    if (preserveModel) {
      if (source === 'macro') {
        next.model = 'classical';
      } else if (prevSource === 'macro') {
        // Restore the user's prior non-macro model instead of staying stuck in forced 'classical'
        next.model = this.lastNonMacroModel;
      } else {
        next.model = prevModel;
      }
    }

    if (next.source !== 'macro' && next.model === 'classical') {
      next.screenHalfWidthM = this.computeClassicalMicroHalfWidth(next);
    }

    this.config = next;
    this.recomputeField(true);
  }

  setConfig(fullConfig: ExperimentConfig, resetHits = true): void {
    this.config = structuredClone(fullConfig);
    if (this.config.source !== 'macro') {
      this.lastNonMacroModel = this.config.model;
    }
    this.enforceGeometryConstraints();
    this.recomputeField(resetHits);
  }

  updateConfig(patch: Partial<ExperimentConfig>, resetHits = true): void {
    if (patch.emissionRateHz !== undefined && Object.keys(patch).length === 1) {
      this.config = { ...this.config, emissionRateHz: patch.emissionRateHz };
      if (resetHits) this.clearHits();
      return;
    }
    const prevModel = this.config.model;
    const prevSource = this.config.source;

    this.config = {
      ...this.config,
      ...patch,
      photonDetector: patch.photonDetector
        ? { ...this.config.photonDetector, ...patch.photonDetector }
        : this.config.photonDetector,
      electronDetector: patch.electronDetector
        ? { ...this.config.electronDetector, ...patch.electronDetector }
        : this.config.electronDetector,
      macroDetector: patch.macroDetector
        ? { ...this.config.macroDetector, ...patch.macroDetector }
        : this.config.macroDetector,
    };

    // Auto-adjust screen half-width when switching between classical ballistic and wave/quantum on micro slits
    // so the user immediately sees the geometric bands at authentic SI units without manual zooming
    if (
      patch.model &&
      patch.model !== prevModel &&
      patch.screenHalfWidthM === undefined &&
      this.config.source === prevSource &&
      this.config.source !== 'macro'
    ) {
      if (patch.model === 'classical') {
        this.config.screenHalfWidthM = this.computeClassicalMicroHalfWidth(this.config);
      } else if (prevModel === 'classical') {
        this.config.screenHalfWidthM = defaultConfigForSource(this.config.source).screenHalfWidthM;
      }
    }

    if (this.config.source !== 'macro' && patch.model) {
      this.lastNonMacroModel = patch.model;
    }

    this.enforceGeometryConstraints();
    this.recomputeField(resetHits);
  }

  private computeClassicalMicroHalfWidth(cfg: ExperimentConfig): number {
    const proj =
      0.5 *
      cfg.slitSeparationM *
      ((cfg.sourceDistanceM + cfg.screenDistanceM) / Math.max(1e-4, cfg.sourceDistanceM));
    return Math.max(proj * 3.2, cfg.slitSeparationM * 4);
  }

  private enforceGeometryConstraints(): void {
    // Physical geometry: slit separation d must exceed slit width a so the center septum remains solid
    const minSep = this.config.slitWidthM * 1.15;
    if (this.config.slitSeparationM < minSep) {
      this.config.slitSeparationM = minSep;
    }
  }

  private recomputeField(resetHits: boolean): void {
    const kin = computeKinematics(this.config);

    if (this.config.model === 'classical') {
      this.solution = solveClassicalField(this.config, kin, this.numBins, false);
    } else if (this.config.source === 'macro' || kin.fresnelNumber > 1e6) {
      // Rigorous asymptotic stationary-phase geometric limit for macroscopic de Broglie waves
      this.solution = solveClassicalField(this.config, kin, this.numBins, true);
    } else {
      this.solution = solveDiffractionField(this.config, kin, this.numBins);
    }

    this.sampler = new BornSampler(this.solution);
    if (resetHits) {
      this.accumulator.reset(this.config.screenHalfWidthM);
    }
  }

  /**
   * Emits a single physical particle/quantum according to the active model:
   * - Classical: direct ballistic ray/sphere tracing (returns blocked hits for barrier ricochet visualization)
   * - Quantum: exact Born inverse-CDF sampling from the Rayleigh-Sommerfeld density matrix
   */
  emitSingle(recordImmediately = true): SampledHit | null {
    if (!this.config.slit1Open && !this.config.slit2Open) {
      return {
        xM: 0,
        yNorm: (this.rng.next() - 0.5) * 0.4,
        tag: 'unresolved',
        slitIndex: -1,
        blocked: true,
        hitBarrierXM: (this.rng.next() - 0.5) * this.config.slitSeparationM,
      };
    }

    if (this.config.model === 'classical' || this.solution.asymptoticGeometricLimit) {
      const hit = traceClassicalParticle(this.config, this.rng);
      if (recordImmediately && !hit.blocked) {
        this.accumulator.record(hit);
      }
      return hit;
    }

    const hit = this.sampler.sample(this.rng);
    if (hit && recordImmediately) {
      this.accumulator.record(hit);
    }
    return hit;
  }

  /**
   * Records a pre-sampled hit once its 3D flight/wavepacket reaches the observation screen.
   */
  recordHit(hit: SampledHit): boolean {
    return this.accumulator.record(hit);
  }

  /** Trace incident ballistic particles without allocating 3D flight slots. */
  traceBatch(count: number): SampledHit[] {
    const hits: SampledHit[] = [];
    for (let i = 0; i < count; i++) {
      const hit = traceClassicalParticle(this.config, this.rng);
      if (this.accumulator.record(hit)) hits.push(hit);
    }
    return hits;
  }

  /** Bursts sample the discretized density conditional on reaching the screen. */
  emitBurst(count: number): SampledHit[] {
    const out: SampledHit[] = [];
    if (!this.sampler.isValid() || this.solution.transmissionFactor <= 0) return out;
    for (let i = 0; i < count; i++) {
      const hit = this.sampler.sample(this.rng);
      if (hit) {
        this.accumulator.record(hit);
        out.push(hit);
      }
    }
    return out;
  }

  saveCurrentRun(customLabel?: string): SavedRunSnapshot {
    const id = `run-${this.nextRunSeq++}`;
    const label = customLabel?.trim() || `#${this.savedRuns.length + 1} ${this.config.source} (${this.config.model})`;
    const snapshot = this.accumulator.createSnapshot(id, label, this.config, this.solution);
    this.savedRuns.push(snapshot);
    return snapshot;
  }

  createLiveSnapshot(label = 'Live'): SavedRunSnapshot {
    return this.accumulator.createSnapshot('live', label, this.config, this.solution);
  }

  deleteSavedRun(id: string): void {
    this.savedRuns = this.savedRuns.filter((r) => r.id !== id);
  }

  renameSavedRun(id: string, newLabel: string): void {
    const run = this.savedRuns.find((r) => r.id === id);
    if (run && newLabel.trim()) {
      run.label = newLabel.trim();
    }
  }
}
