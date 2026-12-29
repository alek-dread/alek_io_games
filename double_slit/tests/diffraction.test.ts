import { describe, expect, it } from 'vitest';
import { solveDiffractionField } from '../src/physics/diffraction';
import { computeKinematics, defaultConfigForSource } from '../src/physics/kinematics';

describe('Rayleigh-Sommerfeld diffraction solver', () => {
  it('converges to exact analytical Fraunhofer cos^2 * sinc^2 formula when F << 1', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.wavelengthNm = 532;
    cfg.slitWidthM = 12e-6;
    cfg.slitSeparationM = 72e-6;
    cfg.screenDistanceM = 1.5;
    cfg.screenHalfWidthM = 0.04;

    const kin = computeKinematics(cfg);
    expect(kin.fresnelNumber).toBeLessThan(0.001);

    const sol = solveDiffractionField(cfg, kin, 401);
    const centerIdx = 200;
    const peakIntensity = sol.totalIntensity[centerIdx];
    expect(peakIntensity).toBeGreaterThan(0);

    // Compare normalized Rayleigh-Sommerfeld intensity against exact analytical Fraunhofer expression
    let maxErr = 0;
    for (let i = 0; i < sol.numBins; i++) {
      const x = sol.xAxisM[i];
      const sinTheta = x / Math.hypot(x, cfg.screenDistanceM);
      const beta = (Math.PI * cfg.slitWidthM * sinTheta) / kin.wavelengthM;
      const alpha = (Math.PI * cfg.slitSeparationM * sinTheta) / kin.wavelengthM;
      const sinc = Math.abs(beta) < 1e-12 ? 1 : Math.sin(beta) / beta;
      const analytical = Math.pow(Math.cos(alpha) * sinc, 2);
      const numerical = sol.totalIntensity[i] / peakIntensity;
      maxErr = Math.max(maxErr, Math.abs(numerical - analytical));
    }
    expect(maxErr).toBeLessThan(0.004);
    expect(sol.visibilityTheory).toBeGreaterThan(0.99);
  });

  it('reduces cleanly to single-slit diffraction when one shutter is closed', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.slit1Open = true;
    cfg.slit2Open = false;
    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 257);

    expect(sol.visibilityTheory).toBeLessThan(0.02);
    expect(sol.outcomeProbabilities.slit1).toBeCloseTo(1, 8);
    expect(sol.outcomeProbabilities.slit2).toBeCloseTo(0, 8);

    // Compare against single-slit sinc^2(pi a x / (lambda L))
    const center = sol.totalIntensity[128];
    const firstZeroX = (kin.wavelengthM * cfg.screenDistanceM) / cfg.slitWidthM;
    // Find bin closest to firstZeroX
    let zeroIdx = 128;
    let bestDist = Infinity;
    for (let i = 0; i < sol.numBins; i++) {
      const dist = Math.abs(sol.xAxisM[i] - firstZeroX);
      if (dist < bestDist) {
        bestDist = dist;
        zeroIdx = i;
      }
    }
    expect(sol.totalIntensity[zeroIdx] / center).toBeLessThan(0.01);
  });

  it('handles both slits closed cleanly with zero density and no NaNs', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.slit1Open = false;
    cfg.slit2Open = false;
    const sol = solveDiffractionField(cfg, computeKinematics(cfg), 129);
    expect(sol.transmissionFactor).toBe(0);
    expect(sol.visibilityTheory).toBe(0);
    for (let i = 0; i < sol.numBins; i++) {
      expect(sol.totalDensity[i]).toBe(0);
      expect(Number.isNaN(sol.totalDensity[i])).toBe(false);
    }
  });

  it('captures genuine near-field Fresnel diffraction (two slit shadows with edge ripples) when F > 2', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.wavelengthNm = 532;
    cfg.slitWidthM = 180e-6;
    cfg.slitSeparationM = 500e-6;
    cfg.screenDistanceM = 0.01; // 1 cm -> F = (180e-6)^2 / (532e-9 * 0.01) ≈ 6.09
    cfg.screenHalfWidthM = 700e-6;

    const kin = computeKinematics(cfg);
    expect(kin.fresnelNumber).toBeGreaterThan(5);
    expect(kin.regime).toBe('fresnel');

    const sol = solveDiffractionField(cfg, kin, 301);
    const centerIdx = 150; // x = 0 is deep in the geometric shadow between the two slits at +/- 250 um!
    // Find intensity near slit center x = +250 um
    const slitIdx = Math.round(((250e-6 + cfg.screenHalfWidthM) / (2 * cfg.screenHalfWidthM)) * 300);
    // In near-field Fresnel regime, x=0 (shadow between slits) is MUCH dimmer than behind the open slit!
    // (Whereas a naive Fraunhofer formula would falsely place its global maximum at x=0!)
    expect(sol.totalIntensity[slitIdx]).toBeGreaterThan(sol.totalIntensity[centerIdx] * 5);
  });

  it('stays numerically accurate without phase cancellation for 20 kV electrons at L = 1.5 m (k*L > 1e11)', () => {
    const cfg = defaultConfigForSource('electrons');
    cfg.acceleratingVoltageV = 20000;
    cfg.slitWidthM = 60e-9;
    cfg.slitSeparationM = 300e-9;
    cfg.screenDistanceM = 1.5;
    cfg.screenHalfWidthM = 200e-6;

    const kin = computeKinematics(cfg);
    expect(kin.wavevectorRadPerM * cfg.screenDistanceM).toBeGreaterThan(1e11);

    const sol = solveDiffractionField(cfg, kin, 401);
    const centerIdx = 200;
    // Symmetry: I(x) === I(-x) to high precision
    for (let k = 1; k <= 50; k++) {
      expect(sol.totalDensity[centerIdx + k]).toBeCloseTo(sol.totalDensity[centerIdx - k], 6);
    }
    // High fringe visibility in coherent far-field
    expect(sol.visibilityTheory).toBeGreaterThan(0.95);
    // First bright fringe near expectedFringeSpacingM = lambda * L / d
    const dxExpected = kin.expectedFringeSpacingM;
    const peakBin = Math.round(((dxExpected + cfg.screenHalfWidthM) / (2 * cfg.screenHalfWidthM)) * 400);
    const halfBin = Math.round(((0.5 * dxExpected + cfg.screenHalfWidthM) / (2 * cfg.screenHalfWidthM)) * 400);
    expect(sol.totalDensity[peakBin]).toBeGreaterThan(sol.totalDensity[halfBin] * 10);
  });

  it('shifts interference fringes laterally when source is offset off-axis', () => {
    const cfg0 = defaultConfigForSource('photons');
    cfg0.sourceOffsetM = 0;
    const sol0 = solveDiffractionField(cfg0, computeKinematics(cfg0), 257);

    const cfgShift = defaultConfigForSource('photons');
    // Offset by half a fringe shift: d * (x_src / L_0) = lambda / 2 -> x_src = lambda * L_0 / (2 * d)
    cfgShift.sourceOffsetM = (532e-9 * cfgShift.sourceDistanceM) / (2 * cfgShift.slitSeparationM);
    const solShift = solveDiffractionField(cfgShift, computeKinematics(cfgShift), 257);

    const centerIdx = 128;
    // Center x = 0 flips from constructive peak to destructive dark trough!
    expect(sol0.totalDensity[centerIdx]).toBeGreaterThan(0);
    expect(solShift.totalDensity[centerIdx]).toBeLessThan(sol0.totalDensity[centerIdx] * 0.02);
  });

  it('reduces fringe contrast via Van Cittert-Zernike spatial coherence when source width increases', () => {
    const cfgPoint = defaultConfigForSource('photons');
    cfgPoint.sourceWidthM = 0;
    const solPoint = solveDiffractionField(cfgPoint, computeKinematics(cfgPoint), 257);

    const cfgWide = defaultConfigForSource('photons');
    // Coherence width l_c = lambda * L_0 / w_s ~ d when w_s = lambda * L_0 / d
    cfgWide.sourceWidthM = (532e-9 * cfgWide.sourceDistanceM) / cfgWide.slitSeparationM;
    const solWide = solveDiffractionField(cfgWide, computeKinematics(cfgWide), 257);

    expect(solPoint.visibilityTheory).toBeGreaterThan(0.98);
    expect(solWide.visibilityTheory).toBeLessThan(0.15);
  });
});
