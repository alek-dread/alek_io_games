import type { ExperimentConfig, FieldSolution, KinematicsInfo } from '../types';
import { computeDetectorInteraction, computePhotonJonesState } from './detectorModels';
import {
  compositeGaussLegendre,
  pivotedCholeskyModes,
  sphericalBesselJ0,
} from './quadrature';

/**
 * Cancellation-free optical path difference:
 * sqrt(L^2 + delta^2) - L === delta^2 / (sqrt(L^2 + delta^2) + L).
 * Preserves full IEEE-754 53-bit precision even when k * L > 1e11.
 */
export function pathLengthDifference(delta: number, L: number): number {
  const r = Math.hypot(delta, L);
  return (delta * delta) / (r + L);
}

interface SlitQuadrature {
  n: number;
  xs: Float64Array;
  ws: Float64Array;
  incidentRe: Float64Array;
  incidentIm: Float64Array;
}

function buildSlitQuadrature(
  centerX: number,
  slitWidth: number,
  panels: number,
  pointsPerPanel: number,
  k: number,
  sourceOffsetM: number,
  sourceDistanceM: number,
): SlitQuadrature {
  const { nodes, weights } = compositeGaussLegendre(panels, pointsPerPanel);
  const n = nodes.length;
  const halfA = 0.5 * slitWidth;
  const xs = new Float64Array(n);
  const ws = new Float64Array(n);
  const incidentRe = new Float64Array(n);
  const incidentIm = new Float64Array(n);

  // A collimator converts lateral source displacement into a plane-wave tilt.
  // sin(theta) is continuous at zero and keeps the exact geometric center shift.
  const kx = -k * sourceOffsetM / Math.hypot(sourceDistanceM, sourceOffsetM);
  for (let i = 0; i < n; i++) {
    const x = centerX + halfA * nodes[i];
    xs[i] = x;
    ws[i] = halfA * weights[i];
    incidentRe[i] = Math.cos(kx * x);
    incidentIm[i] = Math.sin(kx * x);
  }

  return { n, xs, ws, incidentRe, incidentIm };
}

/**
 * Evaluates Rayleigh-Sommerfeld slit amplitudes u_i(x_m) = w_i * in_i * K(x_m, x_i) for one slit.
 */
function fillSlitAmplitudes(
  slit: SlitQuadrature,
  xm: number,
  L: number,
  k: number,
  normScale: number,
  outRe: Float64Array,
  outIm: Float64Array,
): void {
  const n = slit.n;
  const xs = slit.xs;
  const ws = slit.ws;
  const inReArr = slit.incidentRe;
  const inImArr = slit.incidentIm;
  for (let i = 0; i < n; i++) {
    const delta = xm - xs[i];
    const r = Math.hypot(delta, L);
    const amp = ((ws[i] * L) / (r * Math.sqrt(r))) * normScale;
    const phase = k * pathLengthDifference(delta, L);
    const c = Math.cos(phase);
    const s = Math.sin(phase);
    const inRe = inReArr[i];
    const inIm = inImArr[i];
    outRe[i] = amp * (inRe * c - inIm * s);
    outIm[i] = amp * (inRe * s + inIm * c);
  }
}

/**
 * Evaluates single-slit Mercer coherent-mode sum sum_r |<v_r, u>|^2 >= 0.
 */
function evalSingleSlitModes(
  modes: Float64Array[],
  uRe: Float64Array,
  uIm: Float64Array,
  n: number,
): number {
  let acc = 0;
  for (let r = 0; r < modes.length; r++) {
    const v = modes[r];
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const vi = v[i];
      re += vi * uRe[i];
      im += vi * uIm[i];
    }
    acc += re * re + im * im;
  }
  return acc;
}

/**
 * Evaluates two-slit Mercer coherent-mode decomposition for combined 2*n coherence modes:
 * Returns exact non-negative { i11, i22, crossRe } where i11 + i22 + 2*crossRe = sum_r |a1_r + a2_r|^2 >= 0.
 */
function evalTwoSlitModes(
  modes: Float64Array[],
  u1Re: Float64Array | null,
  u1Im: Float64Array | null,
  u2Re: Float64Array | null,
  u2Im: Float64Array | null,
  n1: number,
  n2: number,
): { i11: number; i22: number; crossRe: number } {
  let i11 = 0;
  let i22 = 0;
  let crossRe = 0;
  const off2 = u1Re ? n1 : 0;

  for (let r = 0; r < modes.length; r++) {
    const v = modes[r];
    let a1Re = 0;
    let a1Im = 0;
    let a2Re = 0;
    let a2Im = 0;

    if (u1Re && u1Im) {
      for (let i = 0; i < n1; i++) {
        const vi = v[i];
        a1Re += vi * u1Re[i];
        a1Im += vi * u1Im[i];
      }
      i11 += a1Re * a1Re + a1Im * a1Im;
    }

    if (u2Re && u2Im) {
      for (let j = 0; j < n2; j++) {
        const vj = v[off2 + j];
        a2Re += vj * u2Re[j];
        a2Im += vj * u2Im[j];
      }
      i22 += a2Re * a2Re + a2Im * a2Im;
    }

    if (u1Re && u2Re) {
      crossRe += a1Re * a2Re + a1Im * a2Im;
    }
  }

  return { i11, i22, crossRe };
}

/**
 * Computes envelope-normalized fringe visibility V in [0, 1] around the central interference region.
 */
function computeCentralVisibility(
  xAxisM: Float64Array,
  totalI: Float64Array,
  incohI: Float64Array,
  centerShiftM: number,
  fringeSpacingM: number,
  bothOpen: boolean,
): number {
  if (!bothOpen || fringeSpacingM <= 0) return 0;

  const span = Math.max(fringeSpacingM * 1.35, 3 * (xAxisM[1] - xAxisM[0]));
  let maxMod = -Infinity;
  let minMod = Infinity;
  let found = 0;

  for (let i = 0; i < xAxisM.length; i++) {
    if (Math.abs(xAxisM[i] - centerShiftM) <= span && incohI[i] > 1e-24) {
      const mod = totalI[i] / incohI[i];
      if (mod > maxMod) maxMod = mod;
      if (mod < minMod) minMod = mod;
      found++;
    }
  }

  if (found < 3 || maxMod + minMod <= 1e-18) return 0;
  const v = (maxMod - minMod) / (maxMod + minMod);
  return Math.max(0, Math.min(1, v));
}

/**
 * Exact 1D Rayleigh-Sommerfeld diffraction solver with positive-semidefinite
 * two-point coherence kernel C(x_i, x_j) derived strictly from physical interaction models:
 * - Adaptive composite Gauss-Legendre quadrature (linear + Fresnel + coherence phase tracking)
 * - Matrix-free Pivoted Cholesky coherent-mode (Mercer) solver guaranteeing I(x) >= 0
 * - Van Cittert-Zernike finite source spatial coherence (including signed contrast reversal)
 * - Photon HWP polarization entanglement & Quantum Eraser linear analyzer
 * - Electron Joos-Zeh / Hornberger probe-light collisional decoherence & localized slit probes
 */
export function solveDiffractionField(
  config: ExperimentConfig,
  kin: KinematicsInfo,
  numBins = 321,
): FieldSolution {
  const nBins = Math.max(33, numBins);
  const xAxisM = new Float64Array(nBins);
  const halfW = Math.max(1e-7, config.screenHalfWidthM);
  const binWidthM = (2 * halfW) / (nBins - 1);
  for (let i = 0; i < nBins; i++) {
    xAxisM[i] = -halfW + i * binWidthM;
  }

  const totalIntensity = new Float64Array(nBins);
  const totalDensity = new Float64Array(nBins);
  const slit1Density = new Float64Array(nBins);
  const slit2Density = new Float64Array(nBins);
  const unresolvedDensity = new Float64Array(nBins);

  const detSummary = computeDetectorInteraction(config, kin);
  const L = Math.max(1e-4, config.screenDistanceM);
  const L0 = Math.max(1e-4, config.sourceDistanceM);
  const centerShiftM = (-config.sourceOffsetM * L) / L0;

  // Edge case: closed slits or crossed analyzer -> exact zero field everywhere
  if (detSummary.detectorTransmission === 0) {
    return {
      densitySampling: 'linear',
      numBins: nBins,
      xAxisM,
      binWidthM,
      totalIntensity,
      totalDensity,
      slit1Density,
      slit2Density,
      unresolvedDensity,
      outcomeProbabilities: { slit1: 0, slit2: 0, unresolved: 0 },
      transmissionFactor: 0,
      visibilityTheory: 0,
      effectiveCoherence: 0,
      effectiveCoherenceSigned: 0,
      centerShiftM,
      detectorSummary: detSummary,
      kinematics: kin,
      asymptoticGeometricLimit: false,
    };
  }

  const k = kin.wavevectorRadPerM;
  const lambda = kin.wavelengthM;
  const a = Math.max(1e-10, config.slitWidthM);
  const d = Math.max(a * 1.02, config.slitSeparationM);

  const hasSourceWidth = config.sourceWidthM > 1e-15;
  const needsMatrixIntegral =
    hasSourceWidth ||
    (config.source === 'electrons' &&
      config.electronDetector.mode !== 'off' &&
      (detSummary.meanScatteredSlit1 > 0 || detSummary.meanScatteredSlit2 > 0));

  // Complete phase-cycle estimate across a single slit width a:
  // 1) Linear diffraction phase at outer screen edge X_max
  const maxScreenDelta = halfW + 0.5 * d + 0.5 * a;
  const linearScreenCycles = (a * maxScreenDelta) / (lambda * Math.hypot(maxScreenDelta, L));
  // 2) Linear incident phase from off-axis source offset
  const linearSrcCycles =
    (a * Math.abs(config.sourceOffsetM)) / (lambda * Math.hypot(config.sourceOffsetM, L0));
  // 3) Quadratic Fresnel curvature across slit width
  const fresnelCycles = (a * a) / (2 * lambda * L);
  // 4) Coherence kernel oscillations across slit width (probe + finite source)
  const probeK =
    config.source === 'electrons' && config.electronDetector.mode !== 'off'
      ? (2 * Math.PI) / Math.max(1e-9, config.electronDetector.probeWavelengthNm * 1e-9)
      : 0;
  const srcK = hasSourceWidth ? (k * config.sourceWidthM) / (2 * L0) : 0;
  const kernelCycles = (probeK * a) / (2 * Math.PI) + (srcK * a) / (2 * Math.PI);

  const totalCycles = linearScreenCycles + linearSrcCycles + fresnelCycles + kernelCycles;

  // Composite 12-point Gauss-Legendre panels (>= 6 nodes per full oscillation cycle)
  const pointsPerPanel = 12;
  const maxPanels = needsMatrixIntegral ? 16 : 32; // up to 192 pts/slit (matrix) or 384 pts/slit (fast)
  const panels = Math.max(2, Math.min(maxPanels, Math.ceil((totalCycles * 6) / pointsPerPanel)));

  const slit1 = config.slit1Open
    ? buildSlitQuadrature(-0.5 * d, a, panels, pointsPerPanel, k, config.sourceOffsetM, L0)
    : null;
  const slit2 = config.slit2Open
    ? buildSlitQuadrature(+0.5 * d, a, panels, pointsPerPanel, k, config.sourceOffsetM, L0)
    : null;

  const qOrder = (slit1 ?? slit2)!.n;
  const srcCoherenceFactor = (dx: number) => (hasSourceWidth ? sphericalBesselJ0(srcK * dx) : 1);
  const srcCoherenceInterSlitSigned = srcCoherenceFactor(d);

  // Normalize kernel amplitude scale so totalIntensity stays numerically O(1) across nm/um/m scales
  const normScale = 1 / (a * Math.sqrt(L));

  // Allocate per-bin raw channel intensities
  const rawS1 = new Float64Array(nBins);
  const rawS2 = new Float64Array(nBins);
  const rawU = new Float64Array(nBins);
  const incohI = new Float64Array(nBins);

  if (!needsMatrixIntegral) {
    // Fast path: rank-1 coherence within each slit (no electron scattering & point source)
    const jones = config.source === 'photons' ? computePhotonJonesState(config) : null;

    for (let m = 0; m < nBins; m++) {
      const xm = xAxisM[m];
      let psi1Re = 0;
      let psi1Im = 0;
      let psi2Re = 0;
      let psi2Im = 0;

      if (slit1) {
        const xs = slit1.xs;
        const ws = slit1.ws;
        const inReArr = slit1.incidentRe;
        const inImArr = slit1.incidentIm;
        for (let i = 0; i < qOrder; i++) {
          const delta = xm - xs[i];
          const r = Math.hypot(delta, L);
          const amp = ((ws[i] * L) / (r * Math.sqrt(r))) * normScale;
          const phase = k * pathLengthDifference(delta, L);
          const c = Math.cos(phase);
          const s = Math.sin(phase);
          const inRe = inReArr[i];
          const inIm = inImArr[i];
          psi1Re += amp * (inRe * c - inIm * s);
          psi1Im += amp * (inRe * s + inIm * c);
        }
      }

      if (slit2) {
        const xs = slit2.xs;
        const ws = slit2.ws;
        const inReArr = slit2.incidentRe;
        const inImArr = slit2.incidentIm;
        for (let i = 0; i < qOrder; i++) {
          const delta = xm - xs[i];
          const r = Math.hypot(delta, L);
          const amp = ((ws[i] * L) / (r * Math.sqrt(r))) * normScale;
          const phase = k * pathLengthDifference(delta, L);
          const c = Math.cos(phase);
          const s = Math.sin(phase);
          const inRe = inReArr[i];
          const inIm = inImArr[i];
          psi2Re += amp * (inRe * c - inIm * s);
          psi2Im += amp * (inRe * s + inIm * c);
        }
      }

      if (config.source === 'photons' && jones) {
        if (jones.analyzerActive) {
          const totRe = jones.amp1 * psi1Re + jones.amp2 * psi2Re;
          const totIm = jones.amp1 * psi1Im + jones.amp2 * psi2Im;
          const i1 = jones.amp1 * jones.amp1 * (psi1Re * psi1Re + psi1Im * psi1Im);
          const i2 = jones.amp2 * jones.amp2 * (psi2Re * psi2Re + psi2Im * psi2Im);
          const tot = totRe * totRe + totIm * totIm;
          totalIntensity[m] = tot;
          incohI[m] = i1 + i2;
          if (config.slit1Open && !config.slit2Open) {
            rawS1[m] = tot;
          } else if (!config.slit1Open && config.slit2Open) {
            rawS2[m] = tot;
          } else {
            rawU[m] = tot;
          }
        } else {
          const i1 = psi1Re * psi1Re + psi1Im * psi1Im;
          const i2 = psi2Re * psi2Re + psi2Im * psi2Im;
          const crossRe = psi1Re * psi2Re + psi1Im * psi2Im;
          const sOverlap = jones.overlap;
          const tot = Math.max(0, i1 + i2 + 2 * sOverlap * crossRe);
          totalIntensity[m] = tot;
          incohI[m] = i1 + i2;

          if (config.slit1Open && !config.slit2Open) {
            rawS1[m] = tot;
          } else if (!config.slit1Open && config.slit2Open) {
            rawS2[m] = tot;
          } else if (config.photonDetector.polarizationReadout) {
            // Exact Ivanovic-Dieks-Peres unambiguous polarization POVM
            const absS = Math.abs(sOverlap);
            const signS = sOverlap >= 0 ? 1 : -1;
            const p1 = (1 - absS) * i1;
            const p2 = (1 - absS) * i2;
            const uRe = psi1Re + signS * psi2Re;
            const uIm = psi1Im + signS * psi2Im;
            const p0 = absS * (uRe * uRe + uIm * uIm);
            rawS1[m] = p1;
            rawS2[m] = p2;
            rawU[m] = p0;
          } else {
            rawU[m] = tot;
          }
        }
      } else {
        // Coherent electrons (probe off)
        const i1 = psi1Re * psi1Re + psi1Im * psi1Im;
        const i2 = psi2Re * psi2Re + psi2Im * psi2Im;
        const totRe = psi1Re + psi2Re;
        const totIm = psi1Im + psi2Im;
        const tot = totRe * totRe + totIm * totIm;
        totalIntensity[m] = tot;
        incohI[m] = i1 + i2;
        if (config.slit1Open && !config.slit2Open) {
          rawS1[m] = tot;
        } else if (!config.slit1Open && config.slit2Open) {
          rawS2[m] = tot;
        } else {
          rawU[m] = tot;
        }
      }
    }
  } else {
    // Matrix-free Pivoted Cholesky coherent-mode (Mercer) solver:
    // O(R * N_q * M) with strictly PSD sum-of-squares evaluation across all open slits!
    const isElecWide =
      config.source === 'electrons' && config.electronDetector.mode === 'wide_beam';
    const isElecLoc =
      config.source === 'electrons' && config.electronDetector.mode === 'localized_slits';
    const jones = config.source === 'photons' ? computePhotonJonesState(config) : null;

    const n1 = slit1 ? slit1.n : 0;
    const n2 = slit2 ? slit2.n : 0;
    const nTot = n1 + n2;
    const combinedXs = new Float64Array(nTot);
    if (slit1) combinedXs.set(slit1.xs, 0);
    if (slit2) combinedXs.set(slit2.xs, n1);

    const nBar = detSummary.meanScatteredPhotons;
    const nSlit1 = detSummary.meanScatteredSlit1;
    const nSlit2 = detSummary.meanScatteredSlit2;
    const expNegN = Math.exp(-nBar);
    const expNegHalfN1 = Math.exp(-0.5 * nSlit1);
    const expNegHalfN2 = Math.exp(-0.5 * nSlit2);
    const expNegN1 = Math.exp(-nSlit1);
    const expNegN2 = Math.exp(-nSlit2);

    // 1. Decompose no-scattering coherence block (exact rank-1 when point source!)
    let noScatModes: Float64Array[];
    if (!hasSourceWidth) {
      const mode = new Float64Array(nTot);
      if (isElecWide) {
        mode.fill(Math.sqrt(expNegN));
      } else if (isElecLoc) {
        for (let i = 0; i < n1; i++) mode[i] = expNegHalfN1;
        for (let j = 0; j < n2; j++) mode[n1 + j] = expNegHalfN2;
      } else {
        mode.fill(1);
      }
      noScatModes = [mode];
    } else {
      const baseSrcModes = pivotedCholeskyModes(
        nTot,
        (i, j) => srcCoherenceFactor(combinedXs[i] - combinedXs[j]),
        64,
        1e-7,
      );
      if (isElecWide) {
        const s = Math.sqrt(expNegN);
        noScatModes = baseSrcModes.map((m) => {
          const out = new Float64Array(nTot);
          for (let i = 0; i < nTot; i++) out[i] = m[i] * s;
          return out;
        });
      } else if (isElecLoc) {
        noScatModes = baseSrcModes.map((m) => {
          const out = new Float64Array(nTot);
          for (let i = 0; i < n1; i++) out[i] = m[i] * expNegHalfN1;
          for (let j = 0; j < n2; j++) out[n1 + j] = m[n1 + j] * expNegHalfN2;
          return out;
        });
      } else {
        noScatModes = baseSrcModes;
      }
    }

    // 2. Decompose scattered coherence block(s) via matrix-free Pivoted Cholesky
    let wideScatModes: Float64Array[] = [];
    let locScat1Modes: Float64Array[] = [];
    let locScat2Modes: Float64Array[] = [];

    if (isElecWide && nBar > 0) {
      wideScatModes = pivotedCholeskyModes(
        nTot,
        (i, j) => {
          const dx = combinedXs[i] - combinedXs[j];
          const scat = Math.exp(-nBar * (1 - sphericalBesselJ0(probeK * dx))) - expNegN;
          return srcCoherenceFactor(dx) * scat;
        },
        64,
        1e-7,
      );
    } else if (isElecLoc) {
      if (slit1 && nSlit1 > 0) {
        locScat1Modes = pivotedCholeskyModes(
          n1,
          (i, j) => {
            const dx = slit1.xs[i] - slit1.xs[j];
            const scat = Math.exp(-nSlit1 * (1 - sphericalBesselJ0(probeK * dx))) - expNegN1;
            return srcCoherenceFactor(dx) * scat;
          },
          48,
          1e-7,
        );
      }
      if (slit2 && nSlit2 > 0) {
        locScat2Modes = pivotedCholeskyModes(
          n2,
          (i, j) => {
            const dx = slit2.xs[i] - slit2.xs[j];
            const scat = Math.exp(-nSlit2 * (1 - sphericalBesselJ0(probeK * dx))) - expNegN2;
            return srcCoherenceFactor(dx) * scat;
          },
          48,
          1e-7,
        );
      }
    }

    const u1Re = slit1 ? new Float64Array(n1) : null;
    const u1Im = slit1 ? new Float64Array(n1) : null;
    const u2Re = slit2 ? new Float64Array(n2) : null;
    const u2Im = slit2 ? new Float64Array(n2) : null;

    const sc11Arr = new Float64Array(nBins);
    const sc22Arr = new Float64Array(nBins);
    const sc12ReArr = new Float64Array(nBins);
    const noScatTotArr = new Float64Array(nBins);

    for (let m = 0; m < nBins; m++) {
      const xm = xAxisM[m];
      if (slit1 && u1Re && u1Im) {
        fillSlitAmplitudes(slit1, xm, L, k, normScale, u1Re, u1Im);
      }
      if (slit2 && u2Re && u2Im) {
        fillSlitAmplitudes(slit2, xm, L, k, normScale, u2Re, u2Im);
      }

      const ns = evalTwoSlitModes(noScatModes, u1Re, u1Im, u2Re, u2Im, n1, n2);

      if (isElecWide) {
        const sc = evalTwoSlitModes(wideScatModes, u1Re, u1Im, u2Re, u2Im, n1, n2);
        const nsTot = Math.max(0, ns.i11 + ns.i22 + 2 * ns.crossRe);
        const scTot = Math.max(0, sc.i11 + sc.i22 + 2 * sc.crossRe);
        noScatTotArr[m] = nsTot;
        sc11Arr[m] = sc.i11;
        sc22Arr[m] = sc.i22;
        sc12ReArr[m] = sc.crossRe;
        totalIntensity[m] = nsTot + scTot;
        incohI[m] = ns.i11 + ns.i22 + sc.i11 + sc.i22;
      } else if (isElecLoc) {
        const sc11 = slit1 && u1Re && u1Im ? evalSingleSlitModes(locScat1Modes, u1Re, u1Im, n1) : 0;
        const sc22 = slit2 && u2Re && u2Im ? evalSingleSlitModes(locScat2Modes, u2Re, u2Im, n2) : 0;
        const nsTot = Math.max(0, ns.i11 + ns.i22 + 2 * ns.crossRe);
        totalIntensity[m] = nsTot + sc11 + sc22;
        incohI[m] = ns.i11 + ns.i22 + sc11 + sc22;
        if (config.slit1Open && !config.slit2Open) {
          rawS1[m] = totalIntensity[m];
        } else if (!config.slit1Open && config.slit2Open) {
          rawS2[m] = totalIntensity[m];
        } else {
          rawS1[m] = sc11;
          rawS2[m] = sc22;
          rawU[m] = nsTot;
        }
      } else if (config.source === 'photons' && jones) {
        if (jones.analyzerActive) {
          const i1 = jones.amp1 * jones.amp1 * ns.i11;
          const i2 = jones.amp2 * jones.amp2 * ns.i22;
          const cross = jones.amp1 * jones.amp2 * ns.crossRe;
          const tot = Math.max(0, i1 + i2 + 2 * cross);
          totalIntensity[m] = tot;
          incohI[m] = i1 + i2;
          if (config.slit1Open && !config.slit2Open) rawS1[m] = tot;
          else if (!config.slit1Open && config.slit2Open) rawS2[m] = tot;
          else rawU[m] = tot;
        } else {
          const sOverlap = jones.overlap;
          const tot = Math.max(0, ns.i11 + ns.i22 + 2 * sOverlap * ns.crossRe);
          totalIntensity[m] = tot;
          incohI[m] = ns.i11 + ns.i22;
          if (config.slit1Open && !config.slit2Open) {
            rawS1[m] = tot;
          } else if (!config.slit1Open && config.slit2Open) {
            rawS2[m] = tot;
          } else if (config.photonDetector.polarizationReadout) {
            const absS = Math.abs(sOverlap);
            const p1 = (1 - absS) * ns.i11;
            const p2 = (1 - absS) * ns.i22;
            const p0 = Math.max(0, tot - p1 - p2);
            rawS1[m] = p1;
            rawS2[m] = p2;
            rawU[m] = p0;
          } else {
            rawU[m] = tot;
          }
        }
      } else {
        // Electrons with probe off but finite source width
        const tot = Math.max(0, ns.i11 + ns.i22 + 2 * ns.crossRe);
        totalIntensity[m] = tot;
        incohI[m] = ns.i11 + ns.i22;
        if (config.slit1Open && !config.slit2Open) rawS1[m] = tot;
        else if (!config.slit1Open && config.slit2Open) rawS2[m] = tot;
        else rawU[m] = tot;
      }
    }

    // Wide-beam electron probe POVM resolution fraction alpha_const
    if (isElecWide) {
      if (config.slit1Open && !config.slit2Open) {
        for (let m = 0; m < nBins; m++) rawS1[m] = totalIntensity[m];
      } else if (!config.slit1Open && config.slit2Open) {
        for (let m = 0; m < nBins; m++) rawS2[m] = totalIntensity[m];
      } else {
        const pScat = 1 - expNegN;
        const gammaTotal = detSummary.coherenceMagnitude;
        const gammaCond = pScat > 1e-12 ? (gammaTotal - expNegN) / pScat : 1;
        let alphaConst = Math.max(0, Math.min(1, 1 - Math.abs(gammaCond)));

        for (let m = 0; m < nBins; m++) {
          const sumSc = sc11Arr[m] + sc22Arr[m];
          if (sumSc > 1e-24 && sc12ReArr[m] < 0) {
            const maxAlphaBin = Math.max(0, 1 + (2 * sc12ReArr[m]) / sumSc);
            if (maxAlphaBin < alphaConst) {
              alphaConst = maxAlphaBin;
            }
          }
        }

        for (let m = 0; m < nBins; m++) {
          const p1 = alphaConst * sc11Arr[m];
          const p2 = alphaConst * sc22Arr[m];
          const scRem = Math.max(0, sc11Arr[m] + sc22Arr[m] + 2 * sc12ReArr[m] - p1 - p2);
          rawS1[m] = p1;
          rawS2[m] = p2;
          rawU[m] = noScatTotArr[m] + scRem;
          totalIntensity[m] = rawS1[m] + rawS2[m] + rawU[m];
        }
      }
    }
  }

  // Integrate total probability via trapezoidal rule to normalize P(x)
  let integral = 0;
  let int1 = 0;
  let int2 = 0;
  let intU = 0;
  for (let m = 0; m < nBins; m++) {
    const w = m === 0 || m === nBins - 1 ? 0.5 * binWidthM : binWidthM;
    integral += totalIntensity[m] * w;
    int1 += rawS1[m] * w;
    int2 += rawS2[m] * w;
    intU += rawU[m] * w;
  }

  if (integral > 1e-30) {
    const inv = 1 / integral;
    for (let m = 0; m < nBins; m++) {
      slit1Density[m] = rawS1[m] * inv;
      slit2Density[m] = rawS2[m] * inv;
      unresolvedDensity[m] = rawU[m] * inv;
      totalDensity[m] = slit1Density[m] + slit2Density[m] + unresolvedDensity[m];
    }
  }

  const openSlitsFraction = (config.slit1Open ? 0.5 : 0) + (config.slit2Open ? 0.5 : 0);
  const transmissionFactor = openSlitsFraction * detSummary.detectorTransmission;
  const bothOpen = config.slit1Open && config.slit2Open;
  const visibilityTheory = computeCentralVisibility(
    xAxisM,
    totalIntensity,
    incohI,
    centerShiftM,
    kin.expectedFringeSpacingM,
    bothOpen,
  );

  const effectiveCoherenceSigned = bothOpen
    ? detSummary.coherenceSigned * srcCoherenceInterSlitSigned
    : 0;
  const effectiveCoherence = Math.abs(effectiveCoherenceSigned);

  return {
    densitySampling: 'linear',
    numBins: nBins,
    xAxisM,
    binWidthM,
    totalIntensity,
    totalDensity,
    slit1Density,
    slit2Density,
    unresolvedDensity,
    outcomeProbabilities:
      integral > 1e-30
        ? { slit1: int1 / integral, slit2: int2 / integral, unresolved: intU / integral }
        : { slit1: 0, slit2: 0, unresolved: 0 },
    resolutionLimited: totalCycles * 6 > maxPanels * pointsPerPanel ||
      (bothOpen && kin.expectedFringeSpacingM < 4 * binWidthM),
    transmissionFactor,
    visibilityTheory,
    effectiveCoherence,
    effectiveCoherenceSigned,
    centerShiftM,
    detectorSummary: detSummary,
    kinematics: kin,
    asymptoticGeometricLimit: false,
  };
}
