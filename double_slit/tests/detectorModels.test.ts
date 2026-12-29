import { describe, expect, it } from 'vitest';
import { computeDetectorInteraction } from '../src/physics/detectorModels';
import { solveDiffractionField } from '../src/physics/diffraction';
import { computeKinematics, defaultConfigForSource } from '../src/physics/kinematics';

describe('Photon polarization which-way markers (Jones calculus) & Quantum Eraser', () => {
  it('gives full coherence when HWP angles match and zero coherence when orthogonal (Delta theta = 45 deg)', () => {
    const cfgSame = defaultConfigForSource('photons');
    cfgSame.photonDetector.hwp1Active = true;
    cfgSame.photonDetector.hwp1AngleDeg = 0;
    cfgSame.photonDetector.hwp2Active = true;
    cfgSame.photonDetector.hwp2AngleDeg = 0;
    const detSame = computeDetectorInteraction(cfgSame, computeKinematics(cfgSame));
    expect(detSame.coherenceSigned).toBeCloseTo(1, 12);
    expect(detSame.distinguishability).toBeCloseTo(0, 12);

    const cfgOrth = defaultConfigForSource('photons');
    cfgOrth.photonDetector.hwp1Active = true;
    cfgOrth.photonDetector.hwp1AngleDeg = 0;
    cfgOrth.photonDetector.hwp2Active = true;
    cfgOrth.photonDetector.hwp2AngleDeg = 45;
    const detOrth = computeDetectorInteraction(cfgOrth, computeKinematics(cfgOrth));
    expect(detOrth.coherenceSigned).toBeCloseTo(0, 12);
    expect(detOrth.distinguishability).toBeCloseTo(1, 12);

    const solOrth = solveDiffractionField(cfgOrth, computeKinematics(cfgOrth), 256);
    expect(solOrth.visibilityTheory).toBeLessThan(0.02);
    for (let i = 0; i < solOrth.numBins; i++) {
      const sum = solOrth.slit1Density[i] + solOrth.slit2Density[i] + solOrth.unresolvedDensity[i];
      expect(sum).toBeCloseTo(solOrth.totalDensity[i], 10);
      expect(solOrth.slit1Density[i]).toBeGreaterThanOrEqual(0);
      expect(solOrth.slit2Density[i]).toBeGreaterThanOrEqual(0);
      expect(solOrth.unresolvedDensity[i]).toBeGreaterThanOrEqual(0);
    }
    expect(solOrth.outcomeProbabilities.unresolved).toBeCloseTo(0, 8);
    expect(solOrth.outcomeProbabilities.slit1).toBeCloseTo(0.5, 2);
    expect(solOrth.outcomeProbabilities.slit2).toBeCloseTo(0.5, 2);
  });

  it('restores in-phase fringes at analyzer 45 deg and anti-fringes at 135 deg (Quantum Eraser), whose sum cancels interference', () => {
    const base = defaultConfigForSource('photons');
    base.photonDetector.hwp1Active = true;
    base.photonDetector.hwp1AngleDeg = 0;
    base.photonDetector.hwp2Active = true;
    base.photonDetector.hwp2AngleDeg = 45;

    const cfgPlus = structuredClone(base);
    cfgPlus.photonDetector.analyzerActive = true;
    cfgPlus.photonDetector.analyzerAngleDeg = 45;
    const solPlus = solveDiffractionField(cfgPlus, computeKinematics(cfgPlus), 257);

    const cfgMinus = structuredClone(base);
    cfgMinus.photonDetector.analyzerActive = true;
    cfgMinus.photonDetector.analyzerAngleDeg = 135;
    const solMinus = solveDiffractionField(cfgMinus, computeKinematics(cfgMinus), 257);

    const solNoAnalyzer = solveDiffractionField(base, computeKinematics(base), 257);

    const centerIdx = 128;
    expect(solPlus.visibilityTheory).toBeGreaterThan(0.95);
    expect(solPlus.totalIntensity[centerIdx]).toBeGreaterThan(solPlus.totalIntensity[centerIdx + 6]);

    expect(solMinus.visibilityTheory).toBeGreaterThan(0.95);
    expect(solMinus.totalIntensity[centerIdx]).toBeLessThan(1e-10 * solPlus.totalIntensity[centerIdx]);

    for (let i = 0; i < solNoAnalyzer.numBins; i++) {
      expect(solPlus.totalIntensity[i] + solMinus.totalIntensity[i]).toBeCloseTo(
        solNoAnalyzer.totalIntensity[i],
        8,
      );
    }
  });

  it('strictly obeys Englert duality D^2 + V_coh^2 <= 1 across intermediate HWP angles', () => {
    for (const deg of [0, 7.5, 15, 22.5, 30, 37.5, 45, 60, 75]) {
      const cfg = defaultConfigForSource('photons');
      cfg.photonDetector.hwp1Active = true;
      cfg.photonDetector.hwp1AngleDeg = 0;
      cfg.photonDetector.hwp2Active = true;
      cfg.photonDetector.hwp2AngleDeg = deg;
      const det = computeDetectorInteraction(cfg, computeKinematics(cfg));
      const englert = det.distinguishability ** 2 + det.coherenceMagnitude ** 2;
      expect(englert).toBeCloseTo(1, 10);
    }
  });
});

describe('Electron Heisenberg probe-light scattering (Joos-Zeh / Hornberger)', () => {
  it('reduces mean scattered photons n_bar when accelerating voltage U increases (shorter transit time)', () => {
    const cfgLowU = defaultConfigForSource('electrons');
    cfgLowU.acceleratingVoltageV = 400;
    cfgLowU.electronDetector.mode = 'wide_beam';
    cfgLowU.electronDetector.probeWavelengthNm = 150;
    cfgLowU.electronDetector.probeFlux1e25 = 1.5;

    const cfgHighU = structuredClone(cfgLowU);
    cfgHighU.acceleratingVoltageV = 4000;

    const detLow = computeDetectorInteraction(cfgLowU, computeKinematics(cfgLowU));
    const detHigh = computeDetectorInteraction(cfgHighU, computeKinematics(cfgHighU));

    expect(detHigh.transitTimeS).toBeLessThan(detLow.transitTimeS);
    expect(detHigh.meanScatteredPhotons).toBeLessThan(detLow.meanScatteredPhotons);
    expect(detHigh.coherenceMagnitude).toBeGreaterThan(detLow.coherenceMagnitude);
  });

  it('destroys interference when lambda_probe << d and preserves interference when lambda_probe >> d at equal scattering count, while extreme multi-photon flux still localizes (SQL)', () => {
    const cfgShort = defaultConfigForSource('electrons');
    cfgShort.electronDetector.mode = 'wide_beam';
    cfgShort.electronDetector.probeWavelengthNm = 80; // lambda << d = 272 nm
    cfgShort.electronDetector.probeFlux1e25 = 1.6; // ~3.3 scattered photons per electron

    const cfgLong = structuredClone(cfgShort);
    cfgLong.electronDetector.probeWavelengthNm = 2600; // lambda >> d (cannot resolve slits)
    cfgLong.electronDetector.probeFlux1e25 = 1.6; // Same ~3.3 scattered photons per electron

    const cfgLongBright = structuredClone(cfgLong);
    cfgLongBright.electronDetector.probeFlux1e25 = 35; // ~72 photons -> lambda / sqrt(n) ~ d (SQL!)

    const solShort = solveDiffractionField(cfgShort, computeKinematics(cfgShort), 257);
    const solLong = solveDiffractionField(cfgLong, computeKinematics(cfgLong), 257);
    const solLongBright = solveDiffractionField(cfgLongBright, computeKinematics(cfgLongBright), 257);

    expect(solShort.detectorSummary.meanScatteredPhotons).toBeCloseTo(
      solLong.detectorSummary.meanScatteredPhotons,
      10,
    );
    expect(solShort.detectorSummary.meanScatteredPhotons).toBeGreaterThan(2.5);
    expect(solShort.visibilityTheory).toBeLessThan(0.1);

    expect(solLong.detectorSummary.probeSpatialOverlap).toBeGreaterThan(0.92);
    expect(solLong.visibilityTheory).toBeGreaterThan(0.75);

    // Multi-photon standard quantum limit restores distinguishability even for long lambda!
    expect(solLongBright.visibilityTheory).toBeLessThan(0.05);
  });

  it('maintains strictly non-negative conditional densities even in the negative sinc lobe (k_p * d in (pi, 2*pi))', () => {
    const cfg = defaultConfigForSource('electrons');
    cfg.electronDetector.mode = 'wide_beam';
    cfg.electronDetector.probeWavelengthNm = 380;
    cfg.electronDetector.probeFlux1e25 = 2.0;

    const kin = computeKinematics(cfg);
    const det = computeDetectorInteraction(cfg, kin);
    expect(det.probeSpatialOverlap).toBeLessThan(0);

    const sol = solveDiffractionField(cfg, kin, 257);
    for (let i = 0; i < sol.numBins; i++) {
      expect(sol.totalDensity[i]).toBeGreaterThanOrEqual(0);
      expect(sol.slit1Density[i]).toBeGreaterThanOrEqual(0);
      expect(sol.slit2Density[i]).toBeGreaterThanOrEqual(0);
      expect(sol.unresolvedDensity[i]).toBeGreaterThanOrEqual(0);
      expect(
        sol.slit1Density[i] + sol.slit2Density[i] + sol.unresolvedDensity[i],
      ).toBeCloseTo(sol.totalDensity[i], 10);
    }
  });

  it('exhibits exact negative-result (interaction-free) collapse for localized single-slit probe', () => {
    const cfg = defaultConfigForSource('electrons');
    cfg.electronDetector.mode = 'localized_slits';
    cfg.electronDetector.probeWavelengthNm = 180;
    cfg.electronDetector.slit1Flux1e25 = 3.0; // Strong probe on Slit 1 only (~6.2 scattered photons)
    cfg.electronDetector.slit2Flux1e25 = 0; // ZERO probe on Slit 2!

    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 257);

    const expectedGamma = Math.exp(-sol.detectorSummary.meanScatteredSlit1 / 2);
    expect(sol.detectorSummary.coherenceMagnitude).toBeCloseTo(expectedGamma, 10);
    expect(sol.detectorSummary.meanScatteredSlit2).toBe(0);
    expect(sol.outcomeProbabilities.slit2).toBeCloseTo(0, 12);
    expect(sol.outcomeProbabilities.slit1).toBeGreaterThan(0.48);
    expect(sol.outcomeProbabilities.unresolved).toBeGreaterThan(0.48);
    expect(sol.visibilityTheory).toBeLessThan(0.1);
  });
});
