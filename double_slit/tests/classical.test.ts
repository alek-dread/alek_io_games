import { describe, expect, it } from 'vitest';
import { solveClassicalField, traceClassicalParticle } from '../src/physics/classical';
import { computeKinematics, defaultConfigForSource } from '../src/physics/kinematics';
import { SeededRng } from '../src/physics/sampler';

describe('Classical ballistic corpuscular model', () => {
  it('projects two distinct geometric shadow bands centered near x = +/- (d/2) * (L0 + L) / L0 with zero central interference', () => {
    const cfg = defaultConfigForSource('macro');
    cfg.slitWidthM = 0.006;
    cfg.slitSeparationM = 0.018;
    cfg.sourceDistanceM = 0.5;
    cfg.screenDistanceM = 0.8;
    cfg.screenHalfWidthM = 0.05;
    cfg.sourceWidthM = 0.003;
    cfg.particleRadiusMm = 0.5;
    cfg.beamDivergenceMrad = 55;

    const sol = solveClassicalField(cfg, computeKinematics(cfg), 251);
    const expectedCenter = (0.5 * cfg.slitSeparationM * (cfg.sourceDistanceM + cfg.screenDistanceM)) / cfg.sourceDistanceM;
    // expectedCenter = 0.009 * 1.3 / 0.5 = 0.0234 m

    const idxCenter = 125; // x = 0 (geometric shadow between slits!)
    const idxPosBand = Math.round(((expectedCenter + cfg.screenHalfWidthM) / (2 * cfg.screenHalfWidthM)) * 250);
    const idxNegBand = 250 - idxPosBand;

    expect(sol.totalDensity[idxCenter]).toBeLessThan(1e-6);
    expect(sol.totalDensity[idxPosBand]).toBeGreaterThan(10);
    expect(sol.totalDensity[idxNegBand]).toBeCloseTo(sol.totalDensity[idxPosBand], 2);
    expect(sol.visibilityTheory).toBe(0);
    expect(sol.effectiveCoherence).toBe(0);
  });

  it('produces strictly zero transmission when macroscopic sphere diameter >= slit width (2 * r_p >= a)', () => {
    const cfg = defaultConfigForSource('macro');
    cfg.slitWidthM = 0.004; // 4 mm slit
    cfg.particleRadiusMm = 2.0; // 4 mm sphere diameter -> cannot fit!

    const sol = solveClassicalField(cfg, computeKinematics(cfg), 129);
    expect(sol.transmissionFactor).toBe(0);
    for (let i = 0; i < sol.numBins; i++) {
      expect(sol.totalDensity[i]).toBe(0);
      expect(Number.isNaN(sol.totalDensity[i])).toBe(false);
    }

    const rng = new SeededRng(42);
    for (let k = 0; k < 50; k++) {
      const hit = traceClassicalParticle(cfg, rng);
      expect(hit.blocked).toBe(true);
    }
  });

  it('keeps classical distribution invariant whether optical break-beam photogates are ON or OFF', () => {
    const cfgOn = defaultConfigForSource('macro');
    cfgOn.macroDetector.photogate1Active = true;
    cfgOn.macroDetector.photogate2Active = true;

    const cfgOff = structuredClone(cfgOn);
    cfgOff.macroDetector.photogate1Active = false;
    cfgOff.macroDetector.photogate2Active = false;

    const solOn = solveClassicalField(cfgOn, computeKinematics(cfgOn), 201);
    const solOff = solveClassicalField(cfgOff, computeKinematics(cfgOff), 201);

    for (let i = 0; i < solOn.numBins; i++) {
      expect(solOn.totalDensity[i]).toBeCloseTo(solOff.totalDensity[i], 12);
    }
    expect(solOn.outcomeProbabilities.slit1).toBeCloseTo(0.5, 3);
    expect(solOn.outcomeProbabilities.slit2).toBeCloseTo(0.5, 3);
    expect(solOff.outcomeProbabilities.unresolved).toBeCloseTo(1, 3);
  });

  it('matches analytical ballistic density with direct individual particle tracing', () => {
    const cfg = defaultConfigForSource('macro');
    cfg.macroDetector.edgeScattering = false;
    const sol = solveClassicalField(cfg, computeKinematics(cfg), 201);
    const rng = new SeededRng(1337);

    let passed = 0;
    let slit1Count = 0;
    let slit2Count = 0;
    let sumAbsX = 0;
    for (let i = 0; i < 6000; i++) {
      const p = traceClassicalParticle(cfg, rng);
      if (!p.blocked && Math.abs(p.xM) <= cfg.screenHalfWidthM) {
        passed++;
        if (p.tag === 'slit1') slit1Count++;
        if (p.tag === 'slit2') slit2Count++;
        sumAbsX += Math.abs(p.xM);
      }
    }
    expect(passed).toBeGreaterThan(200);
    // Symmetric slits -> ~50/50 split
    expect(slit1Count / passed).toBeGreaterThan(0.42);
    expect(slit2Count / passed).toBeGreaterThan(0.42);

    // Mean |x| from Monte Carlo tracing matches analytical transport curve
    let theoryMeanAbsX = 0;
    for (let i = 0; i < sol.numBins; i++) {
      const w = i === 0 || i === sol.numBins - 1 ? 0.5 * sol.binWidthM : sol.binWidthM;
      theoryMeanAbsX += Math.abs(sol.xAxisM[i]) * sol.totalDensity[i] * w;
    }
    expect(sumAbsX / passed).toBeCloseTo(theoryMeanAbsX, 2);
  });
});
