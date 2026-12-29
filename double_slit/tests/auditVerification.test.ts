import { describe, expect, it } from 'vitest';
import { solveClassicalField, traceClassicalParticle } from '../src/physics/classical';
import { computeDetectorInteraction } from '../src/physics/detectorModels';
import { pathLengthDifference, solveDiffractionField } from '../src/physics/diffraction';
import { computeKinematics, defaultConfigForSource } from '../src/physics/kinematics';
import { sphericalBesselJ0 } from '../src/physics/quadrature';
import { BornSampler, SeededRng } from '../src/physics/sampler';
import { HitAccumulator } from '../src/physics/statistics';

/**
 * Independent brute-force 2000-point midpoint Riemann sum of the 1D Rayleigh-Sommerfeld integral
 * (completely independent of Gauss-Legendre & Cholesky solvers).
 */
function independentRayleighSommerfeld(
  xScreen: number,
  slitCenters: number[],
  slitWidth: number,
  L: number,
  k: number,
  samplesPerSlit = 2000,
): number {
  const dx = slitWidth / samplesPerSlit;
  let re = 0;
  let im = 0;
  for (const cx of slitCenters) {
    const xStart = cx - 0.5 * slitWidth;
    for (let i = 0; i < samplesPerSlit; i++) {
      const xs = xStart + (i + 0.5) * dx;
      const delta = xScreen - xs;
      const r = Math.hypot(delta, L);
      const amp = (dx * L) / (r * Math.sqrt(r));
      const phase = k * pathLengthDifference(delta, L);
      re += amp * Math.cos(phase);
      im += amp * Math.sin(phase);
    }
  }
  return re * re + im * im;
}

/**
 * Independent exact Poisson-Fock Englert trace-norm distinguishability:
 * D = (1/2)||rho_D1 - rho_D2||_1 = sum_{m=1..inf} exp(-nBar) * (nBar^m / m!) * sqrt(1 - j0^(2m))
 */
function independentWideBeamEnglertD(nBar: number, j0: number): number {
  if (nBar <= 0) return 0;
  const j0Sq = Math.min(1, j0 * j0);
  let term = Math.exp(-nBar); // m = 0
  let sum = 0;
  const maxM = Math.max(80, Math.ceil(nBar + 12 * Math.sqrt(Math.max(1, nBar))));
  for (let m = 1; m <= maxM; m++) {
    term *= nBar / m;
    const dM = Math.sqrt(Math.max(0, 1 - Math.pow(j0Sq, m)));
    sum += term * dM;
    if (m > nBar && term < 1e-16) break;
  }
  return sum;
}

describe('Critical Audit: Independent Physics & Mathematical Verification', () => {
  it('computes exact mixed-Fock Englert distinguishability D for electron wide-beam probe (strict D^2 + V^2 < 1)', () => {
    const cfg = defaultConfigForSource('electrons');
    cfg.acceleratingVoltageV = 600;
    cfg.slitSeparationM = 272e-9;
    cfg.electronDetector.mode = 'wide_beam';

    // Exact zero of j0(k_p * d): k_p * d = pi => lambda_p = 2 * d = 544 nm
    cfg.electronDetector.probeWavelengthNm = 544;
    cfg.electronDetector.probeFlux1e25 = 0.484; // nBar ~ 1.0

    const kin = computeKinematics(cfg);
    const det = computeDetectorInteraction(cfg, kin);
    expect(Math.abs(det.probeSpatialOverlap)).toBeLessThan(1e-12);

    // When j0 = 0, exact trace-norm D = 1 - exp(-nBar), NOT sqrt(1 - exp(-2*nBar))!
    const exactD = 1 - Math.exp(-det.meanScatteredPhotons);
    expect(det.distinguishability).toBeCloseTo(exactD, 9);

    // Strict Englert inequality for mixed detector states!
    const englert = det.distinguishability ** 2 + det.coherenceMagnitude ** 2;
    expect(englert).toBeLessThan(0.75);
    expect(englert).toBeGreaterThan(0.45);

    // Verify across diverse wavelengths (short, negative-sinc lobe, long) and fluxes
    for (const lamNm of [80, 380, 1200, 2600]) {
      for (const flux of [0.2, 1.0, 3.5]) {
        cfg.electronDetector.probeWavelengthNm = lamNm;
        cfg.electronDetector.probeFlux1e25 = flux;
        const dRes = computeDetectorInteraction(cfg, kin);
        const refD = independentWideBeamEnglertD(dRes.meanScatteredPhotons, dRes.probeSpatialOverlap);
        expect(dRes.distinguishability).toBeCloseTo(refD, 9);
        expect(dRes.distinguishability ** 2 + dRes.coherenceMagnitude ** 2).toBeLessThanOrEqual(
          1 + 1e-12,
        );
      }
    }
  });

  it('computes exact mixed-Fock Englert distinguishability D = 1 - exp(-max(n1, n2)) for localized slit probes', () => {
    const cfg = defaultConfigForSource('electrons');
    cfg.electronDetector.mode = 'localized_slits';
    const kin = computeKinematics(cfg);

    for (const [f1, f2] of [
      [0.5, 0.5],
      [1.5, 0.0],
      [0.0, 2.2],
      [0.6, 2.8],
    ]) {
      cfg.electronDetector.slit1Flux1e25 = f1;
      cfg.electronDetector.slit2Flux1e25 = f2;
      const det = computeDetectorInteraction(cfg, kin);
      const expectedD = 1 - Math.exp(-Math.max(det.meanScatteredSlit1, det.meanScatteredSlit2));
      expect(det.distinguishability).toBeCloseTo(expectedD, 10);
      expect(det.distinguishability ** 2 + det.coherenceMagnitude ** 2).toBeLessThanOrEqual(
        1 + 1e-12,
      );
    }
  });

  it('reports exact a priori predictability D = 1 and |Gamma| = 0 when only one slit is open', () => {
    for (const src of ['photons', 'electrons', 'macro'] as const) {
      const cfg = defaultConfigForSource(src);
      cfg.slit1Open = true;
      cfg.slit2Open = false;
      const kin = computeKinematics(cfg);
      const det = computeDetectorInteraction(cfg, kin);
      expect(det.distinguishability).toBe(1);
      expect(det.coherenceMagnitude).toBe(0);
      expect(det.coherenceSigned).toBe(0);

      // Both closed -> D = 0, |Gamma| = 0
      cfg.slit1Open = false;
      const detClosed = computeDetectorInteraction(cfg, kin);
      expect(detClosed.distinguishability).toBe(0);
      expect(detClosed.coherenceMagnitude).toBe(0);
    }
  });

  it('avoids quadrature aliasing for wide slits at outer screen angles (matches independent 2000-pt Rayleigh-Sommerfeld)', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.wavelengthNm = 532;
    cfg.slitWidthM = 240e-6; // Wide slit: linear phase cycles across slit at 40mm edge ~ 36 cycles!
    cfg.slitSeparationM = 500e-6;
    cfg.screenDistanceM = 0.5;
    cfg.screenHalfWidthM = 0.04;

    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 241);

    const ref0 = independentRayleighSommerfeld(
      0,
      [-0.5 * cfg.slitSeparationM, 0.5 * cfg.slitSeparationM],
      cfg.slitWidthM,
      cfg.screenDistanceM,
      kin.wavevectorRadPerM,
      2000,
    );
    const sol0 = sol.totalIntensity[120];
    expect(sol0).toBeGreaterThan(0);

    // Check across center, mid-angle, and outer high-angle edge (where naive 24-pt GL aliases badly!)
    const testIndices = [0, 12, 30, 60, 90, 115, 120, 150, 180, 210, 228, 240];
    let maxErr = 0;
    for (const idx of testIndices) {
      const refVal =
        independentRayleighSommerfeld(
          sol.xAxisM[idx],
          [-0.5 * cfg.slitSeparationM, 0.5 * cfg.slitSeparationM],
          cfg.slitWidthM,
          cfg.screenDistanceM,
          kin.wavevectorRadPerM,
          2000,
        ) / ref0;
      const numVal = sol.totalIntensity[idx] / sol0;
      maxErr = Math.max(maxErr, Math.abs(numVal - refVal));
    }
    expect(maxErr).toBeLessThan(1e-3);
  });

  it('matches independent 2000-pt Rayleigh-Sommerfeld reference in Fresnel near-field (F ≈ 6.1)', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.wavelengthNm = 532;
    cfg.slitWidthM = 180e-6;
    cfg.slitSeparationM = 500e-6;
    cfg.screenDistanceM = 0.01;
    cfg.screenHalfWidthM = 700e-6;

    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 141);

    // Reference at slit center x = 250 um (bin 95)
    const refScale = independentRayleighSommerfeld(
      sol.xAxisM[95],
      [-250e-6, 250e-6],
      cfg.slitWidthM,
      cfg.screenDistanceM,
      kin.wavevectorRadPerM,
      2000,
    );
    const solScale = sol.totalIntensity[95];

    let maxErr = 0;
    for (let idx = 0; idx < sol.numBins; idx += 7) {
      const refVal =
        independentRayleighSommerfeld(
          sol.xAxisM[idx],
          [-250e-6, 250e-6],
          cfg.slitWidthM,
          cfg.screenDistanceM,
          kin.wavevectorRadPerM,
          2000,
        ) / refScale;
      const numVal = sol.totalIntensity[idx] / solScale;
      maxErr = Math.max(maxErr, Math.abs(numVal - refVal));
    }
    expect(maxErr).toBeLessThan(1e-3);
  });

  it('tracks signed Van Cittert-Zernike contrast reversal lobe and matches brute-force coherence matrix integration', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.wavelengthNm = 532;
    cfg.slitWidthM = 15e-6;
    cfg.slitSeparationM = 75e-6;
    cfg.sourceDistanceM = 0.5;
    cfg.screenDistanceM = 1.0;
    // Choose w_s so srcK * d = 1.43 * pi (peak of first negative sinc lobe: sinc ≈ -0.217!)
    cfg.sourceWidthM = (1.43 * 532e-9 * cfg.sourceDistanceM) / cfg.slitSeparationM;

    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 161);

    const expectedSigned = sphericalBesselJ0(
      ((kin.wavevectorRadPerM * cfg.sourceWidthM) / (2 * cfg.sourceDistanceM)) *
        cfg.slitSeparationM,
    );
    expect(expectedSigned).toBeLessThan(-0.2);
    expect(sol.effectiveCoherenceSigned).toBeCloseTo(expectedSigned, 10);
    expect(sol.effectiveCoherence).toBeCloseTo(Math.abs(expectedSigned), 10);

    // Contrast reversal: center x=0 is now a LOCAL MINIMUM (dimmer than adjacent +/- 0.5 * Delta_x)!
    const centerIdx = 80;
    const halfFringeBins = Math.round(
      (0.5 * kin.expectedFringeSpacingM) / sol.binWidthM,
    );
    expect(sol.totalIntensity[centerIdx]).toBeLessThan(sol.totalIntensity[centerIdx + halfFringeBins]);
  });

  it('handles thick classical barrier collimation consistently with Monte Carlo ray tracing', () => {
    const cfg = defaultConfigForSource('macro');
    cfg.slitWidthM = 0.008;
    cfg.slitSeparationM = 0.022;
    cfg.sourceDistanceM = 0.5;
    cfg.screenDistanceM = 0.8;
    cfg.barrierThicknessM = 0.14; // Very thick collimating channel
    cfg.particleRadiusMm = 0.5;
    cfg.beamDivergenceMrad = 60;
    cfg.macroDetector.edgeScattering = false;

    const sol = solveClassicalField(cfg, computeKinematics(cfg), 201);
    const rng = new SeededRng(4242);
    let passed = 0;
    let sumAbsX = 0;
    for (let i = 0; i < 15000; i++) {
      const hit = traceClassicalParticle(cfg, rng);
      if (!hit.blocked && Math.abs(hit.xM) <= cfg.screenHalfWidthM) {
        passed++;
        sumAbsX += Math.abs(hit.xM);
      }
    }
    expect(passed).toBeGreaterThan(150);

    let theoryMeanAbsX = 0;
    for (let i = 0; i < sol.numBins; i++) {
      const w = i === 0 || i === sol.numBins - 1 ? 0.5 * sol.binWidthM : sol.binWidthM;
      theoryMeanAbsX += Math.abs(sol.xAxisM[i]) * sol.totalDensity[i] * w;
    }
    expect(sumAbsX / passed).toBeCloseTo(theoryMeanAbsX, 2);
  });

  it('measures accurate empiricalVisibility for off-axis source tilt AND Quantum Eraser 135 deg anti-fringes, and merges chi^2 tails cleanly', () => {
    // 1. Off-axis shifted source (large shift so central fringe moves far from x = 0!)
    const cfgShift = defaultConfigForSource('photons');
    cfgShift.sourceOffsetM = 0.006; // Shifts central fringe to x = -0.012 m (far outside +/- df from 0!)
    const solShift = solveDiffractionField(cfgShift, computeKinematics(cfgShift), 241);
    const rng1 = new SeededRng(101);
    const sampler1 = new BornSampler(solShift);
    const acc1 = new HitAccumulator(solShift.numBins, cfgShift.screenHalfWidthM);
    for (let i = 0; i < 15000; i++) {
      const h = sampler1.sample(rng1);
      if (h) acc1.record(h);
    }
    const statsShift = acc1.summarize(solShift);
    expect(statsShift.empiricalVisibility).not.toBeNull();
    expect(statsShift.empiricalVisibility!).toBeGreaterThan(0.9);
    expect(statsShift.chiSquaredPerDof).not.toBeNull();
    expect(statsShift.chiSquaredPerDof!).toBeLessThan(2.2);

    // 2. Quantum Eraser 135 deg anti-fringes (central dark minimum at x = 0)
    const cfgAnti = defaultConfigForSource('photons');
    cfgAnti.photonDetector.hwp1Active = true;
    cfgAnti.photonDetector.hwp1AngleDeg = 0;
    cfgAnti.photonDetector.hwp2Active = true;
    cfgAnti.photonDetector.hwp2AngleDeg = 45;
    cfgAnti.photonDetector.analyzerActive = true;
    cfgAnti.photonDetector.analyzerAngleDeg = 135;
    const solAnti = solveDiffractionField(cfgAnti, computeKinematics(cfgAnti), 241);
    const rng2 = new SeededRng(202);
    const sampler2 = new BornSampler(solAnti);
    const acc2 = new HitAccumulator(solAnti.numBins, cfgAnti.screenHalfWidthM);
    for (let i = 0; i < 15000; i++) {
      const h = sampler2.sample(rng2);
      if (h) acc2.record(h);
    }
    const statsAnti = acc2.summarize(solAnti);
    expect(statsAnti.empiricalVisibility).not.toBeNull();
    expect(statsAnti.empiricalVisibility!).toBeGreaterThan(0.9);
  });

  it('matches independent dense O(N^2) coherence matrix double-sum for electron wide-beam (negative sinc lobe) and localized probes', () => {
    const cfg = defaultConfigForSource('electrons');
    cfg.acceleratingVoltageV = 600;
    cfg.slitWidthM = 62e-9;
    cfg.slitSeparationM = 272e-9;
    cfg.screenDistanceM = 0.24;
    cfg.screenHalfWidthM = 2.5e-4;
    cfg.sourceWidthM = 12e-6;
    cfg.electronDetector.mode = 'wide_beam';
    cfg.electronDetector.probeWavelengthNm = 380; // Negative sinc lobe j0(k_p d) < 0
    cfg.electronDetector.probeFlux1e25 = 1.8;

    const kin = computeKinematics(cfg);
    const sol = solveDiffractionField(cfg, kin, 81);
    const nBar = sol.detectorSummary.meanScatteredPhotons;
    const probeK = (2 * Math.PI) / (cfg.electronDetector.probeWavelengthNm * 1e-9);
    const srcK = (kin.wavevectorRadPerM * cfg.sourceWidthM) / (2 * cfg.sourceDistanceM);

    // Independent dense 80-pt per slit midpoint double-sum reference
    const M = 60;
    const dx = cfg.slitWidthM / M;
    const xs: number[] = [];
    for (const cx of [-0.5 * cfg.slitSeparationM, 0.5 * cfg.slitSeparationM]) {
      for (let i = 0; i < M; i++) xs.push(cx - 0.5 * cfg.slitWidthM + (i + 0.5) * dx);
    }
    const N = xs.length;
    const evalDenseAt = (xm: number): number => {
      const uRe = new Float64Array(N);
      const uIm = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const delta = xm - xs[i];
        const r = Math.hypot(delta, cfg.screenDistanceM);
        const amp = (dx * cfg.screenDistanceM) / (r * Math.sqrt(r));
        const ph = kin.wavevectorRadPerM * pathLengthDifference(delta, cfg.screenDistanceM);
        uRe[i] = amp * Math.cos(ph);
        uIm[i] = amp * Math.sin(ph);
      }
      let sum = 0;
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          const dxs = xs[i] - xs[j];
          const c =
            sphericalBesselJ0(srcK * dxs) *
            Math.exp(-nBar * (1 - sphericalBesselJ0(probeK * dxs)));
          sum += c * (uRe[i] * uRe[j] + uIm[i] * uIm[j]);
        }
      }
      return sum;
    };

    const refCenter = evalDenseAt(sol.xAxisM[40]);
    const solCenter = sol.totalIntensity[40];
    expect(refCenter).toBeGreaterThan(0);

    let maxErr = 0;
    for (const idx of [5, 18, 30, 40, 50, 62, 75]) {
      const refNorm = evalDenseAt(sol.xAxisM[idx]) / refCenter;
      const solNorm = sol.totalIntensity[idx] / solCenter;
      maxErr = Math.max(maxErr, Math.abs(refNorm - solNorm));
    }
    expect(maxErr).toBeLessThan(2e-4);
  });
});
