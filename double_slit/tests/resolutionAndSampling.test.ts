import { expect, it } from 'vitest';
import { SimulationEngine } from '../src/physics/engine';
import { computeKinematics, defaultConfigForSource } from '../src/physics/kinematics';

it('agrees with the energy-momentum calculation in eV and pm', () => {
  const cfg = defaultConfigForSource('electrons');
  // Independent reference: hc / sqrt(K(K + 2mc²)), hc in eV nm.
  for (const voltage of [100, 600, 20000]) {
    cfg.acceleratingVoltageV = voltage;
    const pm = 1239841.984332 / Math.sqrt(voltage * (voltage + 2 * 510998.95));
    expect(computeKinematics(cfg).wavelengthM * 1e12).toBeCloseTo(pm, 6);
  }
});

it('keeps collimated illumination continuous through zero tilt', () => {
  const cfg = defaultConfigForSource('photons');
  cfg.slitWidthM = 200e-6;
  cfg.slitSeparationM = 600e-6;
  cfg.screenHalfWidthM = 0.004;
  const engine = new SimulationEngine(cfg);
  const before = engine.getSolution().totalIntensity;
  engine.updateConfig({ sourceOffsetM: 1e-13 });
  const after = engine.getSolution().totalIntensity;
  expect(Math.max(...after.map((v, i) => Math.abs(v - before[i])))).toBeLessThan(1e-7);
});

it('does not amplify floating point residue behind a crossed analyzer', () => {
  const cfg = defaultConfigForSource('photons');
  cfg.photonDetector.analyzerActive = true;
  cfg.photonDetector.analyzerAngleDeg = 90;
  cfg.screenDistanceM = 0.005;
  const engine = new SimulationEngine(cfg);
  expect(engine.getSolution().transmissionFactor).toBe(0);
  expect(engine.emitSingle()).toBeNull();
  expect(engine.emitBurst(1000)).toHaveLength(0);
});

it('flags undersampling and preserves the field on a rate-only update', () => {
  const engine = new SimulationEngine(defaultConfigForSource('photons'), 321, 123);
  expect(engine.getSolution().resolutionLimited).toBe(false);
  engine.updateConfig({ screenDistanceM: 0.005 });
  const field = engine.getSolution();
  engine.emitBurst(100);
  engine.updateConfig({ emissionRateHz: 4000 }, false);
  expect(engine.getSolution()).toBe(field);
  expect(engine.createLiveSnapshot().resolutionLimited).toBe(true);
  expect(engine.getHistogram().totalHits).toBe(100);
});

it('matches single-ray tracing for batched incident particles with the same seed', () => {
  const cfg = defaultConfigForSource('macro');
  const a = new SimulationEngine(cfg, 321, 42);
  const b = new SimulationEngine(cfg, 321, 42);
  for (let i = 0; i < 10000; i++) a.emitSingle();
  const hits = b.traceBatch(10000);
  expect(hits.length).toBeGreaterThan(100);
  expect(hits.length).toBeLessThan(3000);
  expect(b.getHistogram()).toEqual(a.getHistogram());
});

it('fits both linear wave samples and cell-averaged classical bursts on coarse grids', () => {
  for (const source of ['photons', 'macro'] as const) {
    const engine = new SimulationEngine(defaultConfigForSource(source), 17, 11);
    expect(engine.getSolution().numBins).toBe(engine.getHistogram().numBins);
    engine.emitBurst(50000);
    const stat = engine.getStatistics();
    expect(stat.totalHits).toBe(50000);
    expect(stat.chiSquaredPerDof).toBeGreaterThan(0);
    expect(stat.chiSquaredPerDof).toBeLessThan(2.5);
  }
});
