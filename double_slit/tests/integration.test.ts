import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../src/physics/engine';
import { defaultConfigForSource } from '../src/physics/kinematics';
import { EXPERIMENT_PRESETS } from '../src/presets';
import type { PhysicsModel, SourceKind } from '../src/types';

describe('SimulationEngine 3x3 Source x Model integration & presets', () => {
  const sources: SourceKind[] = ['photons', 'electrons', 'macro'];
  const models: PhysicsModel[] = ['classical', 'wave', 'quantum'];

  it('evaluates every Source x Model combination cleanly without NaNs or exceptions', () => {
    for (const source of sources) {
      for (const model of models) {
        const cfg = defaultConfigForSource(source);
        cfg.model = model;
        const engine = new SimulationEngine(cfg, 129, 1234);
        const sol = engine.getSolution();

        expect(sol.numBins).toBe(129);
        expect(sol.transmissionFactor).toBeGreaterThan(0);
        for (let i = 0; i < sol.numBins; i++) {
          expect(Number.isFinite(sol.totalDensity[i])).toBe(true);
          expect(sol.totalDensity[i]).toBeGreaterThanOrEqual(0);
        }

        if (source === 'macro' && model !== 'classical') {
          // Rigorous correspondence limit: F >> 1e6 -> asymptotic geometric shadow
          expect(sol.asymptoticGeometricLimit).toBe(true);
          expect(sol.visibilityTheory).toBe(0);
        }

        if (model !== 'wave') {
          const hits = engine.emitBurst(200);
          expect(hits.length).toBe(200);
          expect(engine.getStatistics().totalHits).toBeGreaterThan(0);
        }
      }
    }
  });

  it('emits zero screen hits when both slits are closed and supports independent saved run snapshots', () => {
    const engine = new SimulationEngine(defaultConfigForSource('photons'), 129, 77);
    engine.emitBurst(500);
    const snapA = engine.saveCurrentRun('Coherent 532 nm');
    expect(snapA.statistics.totalHits).toBe(500);

    // Mutate apparatus: orthogonal HWP markers -> clears hits & recomputes field
    engine.updateConfig({
      photonDetector: {
        ...engine.getConfig().photonDetector,
        hwp1Active: true,
        hwp1AngleDeg: 0,
        hwp2Active: true,
        hwp2AngleDeg: 45,
      },
    });
    expect(engine.getStatistics().totalHits).toBe(0);
    engine.emitBurst(500);
    const snapB = engine.saveCurrentRun('Orthogonal HWP');

    // Saved snapshot A must remain completely immutable and distinct from B
    expect(snapA.visibilityTheory).toBeGreaterThan(0.95);
    expect(snapB.visibilityTheory).toBeLessThan(0.05);
    expect(engine.getSavedRuns().length).toBe(2);

    // Close both slits
    engine.updateConfig({ slit1Open: false, slit2Open: false });
    const closedHits = engine.emitBurst(100);
    const landed = closedHits.filter((h) => !h.blocked);
    expect(landed.length).toBe(0);
    expect(engine.getStatistics().totalHits).toBe(0);
  });

  it('loads every built-in experiment preset cleanly without pre-baked fake data', () => {
    expect(EXPERIMENT_PRESETS.length).toBeGreaterThanOrEqual(7);
    for (const preset of EXPERIMENT_PRESETS) {
      const engine = new SimulationEngine(structuredClone(preset.config), 129, 55);
      expect(engine.getStatistics().totalHits).toBe(0); // Never pre-baked!
      expect(engine.getSolution().transmissionFactor).toBeGreaterThan(0);
    }
  });

  it('restores the previous non-macro physical model when switching away from macro particles back to photons or electrons', () => {
    const startCfg = defaultConfigForSource('photons');
    startCfg.model = 'wave';
    const engine = new SimulationEngine(startCfg, 129, 11);

    // Switching to macro forces classical ballistic corpuscles
    engine.switchSource('macro', true);
    expect(engine.getConfig().source).toBe('macro');
    expect(engine.getConfig().model).toBe('classical');

    // Switching back to photons/electrons must restore 'wave' instead of staying stuck in 'classical'!
    engine.switchSource('photons', true);
    expect(engine.getConfig().source).toBe('photons');
    expect(engine.getConfig().model).toBe('wave');
    expect(engine.getSolution().visibilityTheory).toBeGreaterThan(0.95);

    engine.updateConfig({ model: 'quantum' });
    engine.switchSource('macro', true);
    expect(engine.getConfig().model).toBe('classical');
    engine.switchSource('electrons', true);
    expect(engine.getConfig().source).toBe('electrons');
    expect(engine.getConfig().model).toBe('quantum');
    expect(engine.getSolution().visibilityTheory).toBeGreaterThan(0.9);

    // Explicit classical choice on photons still preserves classical when switching to electrons
    engine.switchSource('photons', true);
    engine.updateConfig({ model: 'classical' });
    engine.switchSource('electrons', true);
    expect(engine.getConfig().model).toBe('classical');
  });
});
