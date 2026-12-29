import { describe, expect, it } from 'vitest';
import { solveDiffractionField } from '../src/physics/diffraction';
import { computeKinematics, defaultConfigForSource } from '../src/physics/kinematics';
import { BornSampler, SeededRng } from '../src/physics/sampler';
import { HitAccumulator } from '../src/physics/statistics';
import { serializeRunCsv, serializeRunsJson } from '../src/ui/exportData';

describe('Born inverse-CDF sampler & HitAccumulator statistics', () => {
  it('converges statistically to exact theoretical Rayleigh-Sommerfeld P(x) with chi^2/dof < 2.2', () => {
    const cfg = defaultConfigForSource('photons');
    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 201);
    const rng = new SeededRng(20261229);
    const sampler = new BornSampler(sol);
    const acc = new HitAccumulator(sol.numBins, cfg.screenHalfWidthM);

    const N = 25000;
    for (let i = 0; i < N; i++) {
      const hit = sampler.sample(rng);
      expect(hit).not.toBeNull();
      if (hit) acc.record(hit);
    }

    const stats = acc.summarize(sol);
    expect(stats.totalHits).toBe(N);
    expect(stats.chiSquaredPerDof).not.toBeNull();
    expect(stats.chiSquaredPerDof!).toBeLessThan(2.2);
    expect(stats.empiricalVisibility).not.toBeNull();
    expect(stats.empiricalVisibility!).toBeGreaterThan(0.92);
  });

  it('reproduces exact conditional tag ratios for partial polarization HWP markers', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.photonDetector.hwp1Active = true;
    cfg.photonDetector.hwp1AngleDeg = 0;
    cfg.photonDetector.hwp2Active = true;
    cfg.photonDetector.hwp2AngleDeg = 30; // 2*Delta = 60 deg -> cos(60) = 0.5 -> 50% unresolved, 25% slit1, 25% slit2
    cfg.photonDetector.polarizationReadout = true;

    const sol = solveDiffractionField(cfg, computeKinematics(cfg), 201);
    const rng = new SeededRng(99);
    const sampler = new BornSampler(sol);
    const acc = new HitAccumulator(sol.numBins, cfg.screenHalfWidthM);

    for (let i = 0; i < 12000; i++) {
      const hit = sampler.sample(rng);
      if (hit) acc.record(hit);
    }

    const stats = acc.summarize(sol);
    expect(stats.unresolvedHits / stats.totalHits).toBeCloseTo(0.5, 1);
    expect(stats.slit1Hits / stats.totalHits).toBeCloseTo(0.25, 1);
    expect(stats.slit2Hits / stats.totalHits).toBeCloseTo(0.25, 1);
  });

  it('serializes complete scientific CSV and JSON datasets with metadata and raw hits', () => {
    const cfg = defaultConfigForSource('electrons');
    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 65);
    const rng = new SeededRng(7);
    const sampler = new BornSampler(sol);
    const acc = new HitAccumulator(sol.numBins, cfg.screenHalfWidthM);

    for (let i = 0; i < 150; i++) {
      const hit = sampler.sample(rng);
      if (hit) acc.record(hit);
    }

    const snapshot = acc.createSnapshot('run-1', 'Electrons 600V Coherent', cfg, sol);
    const csv = serializeRunCsv(snapshot);
    expect(csv).toContain('# Young Double-Slit 3D Lab Export');
    expect(csv).toContain('# source: electrons');
    expect(csv).toContain('# coherence_gamma_signed:');
    expect(csv).toContain('# englert_D2_plus_V2:');
    expect(csv).toContain('# source_offset_m:');
    expect(csv).toContain(
      'bin_index,x_m,p_theory_per_m,p_slit1_per_m,p_slit2_per_m,p_unresolved_per_m,hits_total,hits_slit1,hits_slit2,hits_unresolved,empirical_density_per_m',
    );
    const dataLines = csv.split('\n').filter((l) => l.length > 0 && !l.startsWith('#'));
    // Header + 65 bins
    expect(dataLines.length).toBe(66);

    const jsonStr = serializeRunsJson([snapshot]);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.schemaVersion).toBe('1.1');
    expect(parsed.approximations.length).toBeGreaterThanOrEqual(4);
    expect(parsed.scientificReferences.length).toBeGreaterThanOrEqual(5);
    expect(parsed.runs.length).toBe(1);
    expect(parsed.runs[0].statistics.totalHits).toBe(150);
    expect(parsed.runs[0].rawHitsSample.length).toBe(150);
  });
});
