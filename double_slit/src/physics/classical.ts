import type { ExperimentConfig, FieldSolution, HitTag, KinematicsInfo, SampledHit } from '../types';
import { computeDetectorInteraction } from './detectorModels';
import { gaussLegendre } from './quadrature';
import type { SeededRng } from './sampler';

function effectiveParticleRadiusM(config: ExperimentConfig): number {
  return config.source === 'macro' ? Math.max(0, config.particleRadiusMm * 1e-3) : 0;
}

function effectiveSourceHalfWidthM(config: ExperimentConfig): number {
  if (config.sourceWidthM > 1e-12) return 0.5 * config.sourceWidthM;
  // Tiny physical collimator spot if user sets sourceWidth = 0
  return Math.max(1e-9, 0.15 * config.slitWidthM);
}

/**
 * Computes exact ballistic transport probability density for a single open slit at xCenter
 * evaluated at screen coordinate xScreen:
 * Integral over source emission point x0 in [x_src - ws/2, x_src + ws/2] of
 * Gaussian emission angle density p(theta) conditioned on clearing both front (z=0)
 * and rear (z=t_b) faces of the slit with effective half-clearance h = a/2 - r_p.
 */
function ballisticSlitDensityAtX(
  xScreen: number,
  slitCenterX: number,
  clearHalfWidth: number,
  sourceCenterX: number,
  sourceHalfWidth: number,
  L0: number,
  L: number,
  tB: number,
  sigmaTheta: number,
  qNodes: Float64Array,
  qWeights: Float64Array,
): number {
  if (clearHalfWidth <= 0) return 0;

  const totalDist = L0 + L;
  const invTotalDist = 1 / totalDist;
  const alpha0 = L0 * invTotalDist; // z=0 fraction from source
  const alpha1 = (L0 + tB) * invTotalDist; // z=t_b fraction from source

  // Rear face z = t_b and front face z = 0 constrain x0 linearly for fixed xScreen:
  // x(z) = (1 - alpha)*x0 + alpha*xScreen in [slitCenterX - clearHalfWidth, slitCenterX + clearHalfWidth]
  const low0 = (slitCenterX - clearHalfWidth - alpha0 * xScreen) / (1 - alpha0);
  const high0 = (slitCenterX + clearHalfWidth - alpha0 * xScreen) / (1 - alpha0);

  let x0Min = Math.max(sourceCenterX - sourceHalfWidth, low0);
  let x0Max = Math.min(sourceCenterX + sourceHalfWidth, high0);

  if (tB > 1e-12 && alpha1 < 0.999999) {
    const low1 = (slitCenterX - clearHalfWidth - alpha1 * xScreen) / (1 - alpha1);
    const high1 = (slitCenterX + clearHalfWidth - alpha1 * xScreen) / (1 - alpha1);
    x0Min = Math.max(x0Min, low1);
    x0Max = Math.min(x0Max, high1);
  }

  if (x0Max <= x0Min) return 0;

  const halfSpan = 0.5 * (x0Max - x0Min);
  const mid = 0.5 * (x0Max + x0Min);
  const invTwoSigma2 = 1 / (2 * sigmaTheta * sigmaTheta);
  const normPrefactor = 1 / (2 * sourceHalfWidth * Math.sqrt(2 * Math.PI) * sigmaTheta * totalDist);

  let acc = 0;
  for (let i = 0; i < qNodes.length; i++) {
    const x0 = mid + halfSpan * qNodes[i];
    const slope = (xScreen - x0) * invTotalDist;
    const theta = Math.atan(slope);
    const cos2 = 1 / (1 + slope * slope);
    acc += qWeights[i] * Math.exp(-theta * theta * invTwoSigma2) * cos2;
  }

  return Math.max(0, acc * halfSpan * normPrefactor);
}

/**
 * Exact classical ballistic corpuscular transport solver.
 * Produces the geometric two-band projection with zero wave interference.
 * Supports finite sphere radius (zero transmission if 2*r_p >= a),
 * barrier thickness collimation, source penumbra, and optional edge-grazing scatter.
 */
export function solveClassicalField(
  config: ExperimentConfig,
  kin: KinematicsInfo,
  numBins = 321,
  asymptoticGeometricLimit = false,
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
  const L0 = Math.max(1e-4, config.sourceDistanceM);
  const L = Math.max(1e-4, config.screenDistanceM);
  const centerShiftM = (-config.sourceOffsetM * L) / L0;
  const rP = effectiveParticleRadiusM(config);
  const clearHalf = 0.5 * config.slitWidthM - rP;

  if ((!config.slit1Open && !config.slit2Open) || clearHalf <= 0) {
    return {
      densitySampling: 'cell',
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
      asymptoticGeometricLimit,
    };
  }

  const tB = Math.max(0, Math.min(0.4 * L, config.barrierThicknessM));
  const d = Math.max(config.slitWidthM * 1.02, config.slitSeparationM);
  const wsHalf = effectiveSourceHalfWidthM(config);
  const sigmaTheta = Math.max(1e-5, config.beamDivergenceMrad * 1e-3);

  const { nodes: qNodes, weights: qWeights } = gaussLegendre(8);
  const { nodes: binNodes, weights: binWeights } = gaussLegendre(6);

  const raw1 = new Float64Array(nBins);
  const raw2 = new Float64Array(nBins);

  // Exact analytic screen support bounds intersecting front (z=0) and rear (z=t_b) barrier faces
  // so sub-bin shadows and thick collimating channels integrate accurately without aliasing
  const slitScreenSupport = (slitCenter: number): [number, number] => {
    const x0Min = config.sourceOffsetM - wsHalf;
    const x0Max = config.sourceOffsetM + wsHalf;
    let sMin = ((slitCenter - clearHalf) * (L0 + L) - x0Max * L) / L0;
    let sMax = ((slitCenter + clearHalf) * (L0 + L) - x0Min * L) / L0;
    if (tB > 1e-12) {
      const L1 = L0 + tB;
      const rearMin = ((slitCenter - clearHalf) * (L0 + L) - x0Max * (L - tB)) / L1;
      const rearMax = ((slitCenter + clearHalf) * (L0 + L) - x0Min * (L - tB)) / L1;
      sMin = Math.max(sMin, rearMin);
      sMax = Math.min(sMax, rearMax);
    }
    return [sMin, sMax];
  };
  const [s1Min, s1Max] = slitScreenSupport(-0.5 * d);
  const [s2Min, s2Max] = slitScreenSupport(+0.5 * d);

  const integrateSlitOverBin = (
    xL: number,
    xR: number,
    sMin: number,
    sMax: number,
    slitCenter: number,
  ): number => {
    const lo = Math.max(xL, sMin);
    const hi = Math.min(xR, sMax);
    if (hi <= lo) return 0;
    const mid = 0.5 * (lo + hi);
    const halfSpan = 0.5 * (hi - lo);
    let acc = 0;
    for (let b = 0; b < binNodes.length; b++) {
      acc +=
        binWeights[b] *
        ballisticSlitDensityAtX(
          mid + halfSpan * binNodes[b],
          slitCenter,
          clearHalf,
          config.sourceOffsetM,
          wsHalf,
          L0,
          L,
          tB,
          sigmaTheta,
          qNodes,
          qWeights,
        );
    }
    return (acc * halfSpan) / (xR - xL);
  };

  for (let m = 0; m < nBins; m++) {
    const xL = m === 0 ? -halfW : xAxisM[m] - 0.5 * binWidthM;
    const xR = m === nBins - 1 ? halfW : xAxisM[m] + 0.5 * binWidthM;
    if (config.slit1Open) {
      raw1[m] = integrateSlitOverBin(xL, xR, s1Min, s1Max, -0.5 * d);
    }
    if (config.slit2Open) {
      raw2[m] = integrateSlitOverBin(xL, xR, s2Min, s2Max, +0.5 * d);
    }
  }

  // Optional subtle Gaussian convolution for elastic edge-grazing scatter on macroscopic slits
  if (config.source === 'macro' && config.macroDetector.edgeScattering) {
    const edgeFrac = Math.min(0.35, (2 * rP) / Math.max(1e-6, config.slitWidthM));
    const scatterSigmaM = 0.015 * L;
    const kernelRadius = Math.ceil((4 * scatterSigmaM) / binWidthM);
    const conv1 = new Float64Array(nBins);
    const conv2 = new Float64Array(nBins);
    const kernel = new Float64Array(2 * kernelRadius + 1);
    let kSum = 0;
    for (let k = -kernelRadius; k <= kernelRadius; k++) {
      const dist = k * binWidthM;
      const v = Math.exp(-(dist * dist) / (2 * scatterSigmaM * scatterSigmaM));
      kernel[k + kernelRadius] = v;
      kSum += v;
    }
    for (let k = 0; k < kernel.length; k++) kernel[k] /= kSum;

    for (let m = 0; m < nBins; m++) {
      let s1 = 0;
      let s2 = 0;
      for (let k = -kernelRadius; k <= kernelRadius; k++) {
        const j = m + k;
        if (j < 0 || j >= nBins) continue;
        const kw = kernel[k + kernelRadius];
        s1 += raw1[j] * kw;
        s2 += raw2[j] * kw;
      }
      conv1[m] = (1 - edgeFrac) * raw1[m] + edgeFrac * s1;
      conv2[m] = (1 - edgeFrac) * raw2[m] + edgeFrac * s2;
    }
    raw1.set(conv1);
    raw2.set(conv2);
  }

  // Assign conditional readout tags based on active photogates (for macro) or open-slit knowledge
  const tagSlit1 =
    config.source === 'macro'
      ? config.macroDetector.photogate1Active || (config.slit1Open && !config.slit2Open)
      : config.slit1Open && !config.slit2Open;
  const tagSlit2 =
    config.source === 'macro'
      ? config.macroDetector.photogate2Active || (!config.slit1Open && config.slit2Open)
      : !config.slit1Open && config.slit2Open;

  let totalFlux = 0;
  let int1 = 0;
  let int2 = 0;
  let intU = 0;

  for (let m = 0; m < nBins; m++) {
    const w = m === 0 || m === nBins - 1 ? 0.5 * binWidthM : binWidthM;
    const i1 = raw1[m];
    const i2 = raw2[m];
    const tot = i1 + i2;
    totalIntensity[m] = tot;
    totalFlux += tot * w;

    const s1 = tagSlit1 ? i1 : 0;
    const s2 = tagSlit2 ? i2 : 0;
    const su = (tagSlit1 ? 0 : i1) + (tagSlit2 ? 0 : i2);

    slit1Density[m] = s1;
    slit2Density[m] = s2;
    unresolvedDensity[m] = su;

    int1 += s1 * w;
    int2 += s2 * w;
    intU += su * w;
  }

  if (totalFlux > 1e-30) {
    const inv = 1 / totalFlux;
    for (let m = 0; m < nBins; m++) {
      slit1Density[m] *= inv;
      slit2Density[m] *= inv;
      unresolvedDensity[m] *= inv;
      totalDensity[m] = slit1Density[m] + slit2Density[m] + unresolvedDensity[m];
    }
  }

  return {
    densitySampling: 'cell',
    numBins: nBins,
    xAxisM,
    binWidthM,
    totalIntensity,
    totalDensity,
    slit1Density,
    slit2Density,
    unresolvedDensity,
    outcomeProbabilities:
      totalFlux > 1e-30
        ? { slit1: int1 / totalFlux, slit2: int2 / totalFlux, unresolved: intU / totalFlux }
        : { slit1: 0, slit2: 0, unresolved: 0 },
    transmissionFactor: Math.min(1, totalFlux),
    visibilityTheory: 0,
    effectiveCoherence: 0,
    effectiveCoherenceSigned: 0,
    centerShiftM,
    detectorSummary: detSummary,
    kinematics: kin,
    asymptoticGeometricLimit,
  };
}

/**
 * Direct Monte-Carlo ballistic tracer for individual classical particles emitted from the source.
 * Checks physical geometric clearance against both open slits and barrier thickness.
 */
export function traceClassicalParticle(config: ExperimentConfig, rng: SeededRng): SampledHit {
  const L0 = Math.max(1e-4, config.sourceDistanceM);
  const L = Math.max(1e-4, config.screenDistanceM);
  const tB = Math.max(0, Math.min(0.4 * L, config.barrierThicknessM));
  const d = Math.max(config.slitWidthM * 1.02, config.slitSeparationM);
  const rP = effectiveParticleRadiusM(config);
  const clearHalf = 0.5 * config.slitWidthM - rP;
  const wsHalf = effectiveSourceHalfWidthM(config);
  const sigmaTheta = Math.max(1e-5, config.beamDivergenceMrad * 1e-3);

  const x0 = config.sourceOffsetM + (rng.next() * 2 - 1) * wsHalf;
  const theta = Math.max(-1.2, Math.min(1.2, rng.nextGaussian() * sigmaTheta));
  const slope = Math.tan(theta);

  const xFront = x0 + L0 * slope;
  const xRear = x0 + (L0 + tB) * slope;
  const yNorm = Math.max(-0.92, Math.min(0.92, rng.nextGaussian() * 0.28));

  const checkSlit = (center: number, isOpen: boolean): boolean => {
    if (!isOpen || clearHalf <= 0) return false;
    return Math.abs(xFront - center) <= clearHalf && Math.abs(xRear - center) <= clearHalf;
  };

  let passedSlit: 0 | 1 | -1 = -1;
  if (checkSlit(-0.5 * d, config.slit1Open)) {
    passedSlit = 0;
  } else if (checkSlit(+0.5 * d, config.slit2Open)) {
    passedSlit = 1;
  }

  if (passedSlit === -1) {
    return {
      xM: xFront,
      yNorm,
      tag: 'unresolved',
      slitIndex: -1,
      blocked: true,
      hitBarrierXM: xFront,
    };
  }

  let xHit = x0 + (L0 + L) * slope;

  // Optional glancing elastic edge deflection if sphere passes close to slit lip
  if (config.source === 'macro' && config.macroDetector.edgeScattering && rP > 0) {
    const edgeFrac = Math.min(0.35, (2 * rP) / Math.max(1e-6, config.slitWidthM));
    if (rng.next() < edgeFrac) {
      xHit += rng.nextGaussian() * 0.015 * L;
    }
  }

  let tag: HitTag = 'unresolved';
  if (passedSlit === 0) {
    const detected =
      config.source === 'macro'
        ? config.macroDetector.photogate1Active || (config.slit1Open && !config.slit2Open)
        : config.slit1Open && !config.slit2Open;
    tag = detected ? 'slit1' : 'unresolved';
  } else {
    const detected =
      config.source === 'macro'
        ? config.macroDetector.photogate2Active || (!config.slit1Open && config.slit2Open)
        : !config.slit1Open && config.slit2Open;
    tag = detected ? 'slit2' : 'unresolved';
  }

  return {
    xM: xHit,
    yNorm,
    tag,
    slitIndex: passedSlit,
    blocked: false,
  };
}
