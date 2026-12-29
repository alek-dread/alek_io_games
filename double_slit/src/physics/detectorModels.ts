import type { DetectorInteractionSummary, ExperimentConfig, KinematicsInfo } from '../types';
import {
  EFFECTIVE_PROBE_CROSS_SECTION_M2,
  PLANCK_H,
  PROBE_BEAM_WAIST_M,
  SPEED_OF_LIGHT,
} from './constants';
import { sphericalBesselJ0 } from './quadrature';

const DEG_TO_RAD = Math.PI / 180;

export interface PhotonJonesState {
  /** Unit polarization vectors [Hx, Vy] behind slit 1 and slit 2 */
  e1x: number;
  e1y: number;
  e2x: number;
  e2y: number;
  /** Real scalar transmission weights when analyzer is active */
  amp1: number;
  amp2: number;
  analyzerActive: boolean;
  /** Dot product e1 · e2 = cos(2*(theta1 - theta2)) */
  overlap: number;
}

export function computePhotonJonesState(config: ExperimentConfig): PhotonJonesState {
  const det = config.photonDetector;
  const twoTheta1 = det.hwp1Active ? 2 * det.hwp1AngleDeg * DEG_TO_RAD : 0;
  const twoTheta2 = det.hwp2Active ? 2 * det.hwp2AngleDeg * DEG_TO_RAD : 0;

  const e1x = Math.cos(twoTheta1);
  const e1y = Math.sin(twoTheta1);
  const e2x = Math.cos(twoTheta2);
  const e2y = Math.sin(twoTheta2);
  const overlap = e1x * e2x + e1y * e2y;

  if (det.analyzerActive) {
    const phi = det.analyzerAngleDeg * DEG_TO_RAD;
    const px = Math.cos(phi);
    const py = Math.sin(phi);
    // Remove roundoff at extinction before normalizing the transmitted field.
    const project = (value: number) => Math.abs(value) < 1e-15 ? 0 : value;
    const amp1 = project(e1x * px + e1y * py);
    const amp2 = project(e2x * px + e2y * py);
    return { e1x, e1y, e2x, e2y, amp1, amp2, analyzerActive: true, overlap };
  }

  return { e1x, e1y, e2x, e2y, amp1: 1, amp2: 1, analyzerActive: false, overlap };
}

/**
 * Mean number of probe photons scattered during an electron's transit through the probe waist:
 * n_bar = Phi * sigma_eff * tau(U), where tau(U) = w_p / v_e(U).
 */
export function computeMeanScatteredPhotons(
  photonFlux1e25: number,
  electronVelocityMps: number,
): number {
  if (photonFlux1e25 <= 0 || electronVelocityMps <= 0) {
    return 0;
  }
  const photonFlux = photonFlux1e25 * 1e25; // photons / (m^2 * s)
  const transitTimeS = PROBE_BEAM_WAIST_M / electronVelocityMps;
  return photonFlux * EFFECTIVE_PROBE_CROSS_SECTION_M2 * transitTimeS;
}

export function fluxToIrradianceMWm2(photonFlux1e25: number, probeWavelengthNm: number): number {
  if (photonFlux1e25 <= 0 || probeWavelengthNm <= 0) return 0;
  const lambdaM = probeWavelengthNm * 1e-9;
  const photonEnergyJ = (PLANCK_H * SPEED_OF_LIGHT) / lambdaM;
  return photonFlux1e25 * 1e25 * photonEnergyJ * 1e-6;
}

/**
 * Exact Englert (1996, PRL 77, 2154) trace-norm distinguishability for a mixed Poissonian
 * multi-photon scattering environment:
 *   rho_D1 = direct_sum_{m>=0} P(m) |gamma_1^{otimes m}><gamma_1^{otimes m}|,  <gamma_1|gamma_2> = j_0(k_p d)
 *   D = (1/2) ||rho_D1 - rho_D2||_1 = sum_{m=1}^{inf} e^{-nBar} (nBar^m / m!) * sqrt(1 - j_0(k_p d)^{2m}).
 * Unlike the pure-state identity sqrt(1 - Gamma^2), this strictly obeys D^2 + V^2 < 1 for mixed states.
 */
export function computePoissonWideBeamDistinguishability(nBar: number, j0: number): number {
  if (nBar <= 0) return 0;
  const j0Sq = Math.min(1, j0 * j0);
  if (j0Sq >= 1 - 1e-15) return 0;
  if (j0Sq <= 1e-15) return 1 - Math.exp(-nBar);

  // Numerically stable summation for both small and large nBar:
  // For large nBar > 60, compute around the Poisson mode using log-gamma weights
  if (nBar > 60) {
    // At nBar > 60, P(m = 0) < 1e-26; sum over [nBar - 10*sqrt(nBar), nBar + 10*sqrt(nBar)]
    const mCenter = Math.round(nBar);
    const halfSpan = Math.ceil(10 * Math.sqrt(nBar));
    const mLo = Math.max(1, mCenter - halfSpan);
    const mHi = mCenter + halfSpan;
    // Stirling log(mCenter!) via exact recurrence or Lanczos isn't needed if we normalize relative to mCenter:
    // Start w = 1 at mCenter, step down & up, then divide by total weight sum!
    let wSum = 1;
    let dNum = Math.sqrt(Math.max(0, 1 - Math.pow(j0Sq, mCenter)));
    let w = 1;
    for (let m = mCenter - 1; m >= mLo; m--) {
      w *= (m + 1) / nBar;
      wSum += w;
      dNum += w * Math.sqrt(Math.max(0, 1 - Math.pow(j0Sq, m)));
      if (w < 1e-16) break;
    }
    w = 1;
    for (let m = mCenter + 1; m <= mHi; m++) {
      w *= nBar / m;
      wSum += w;
      dNum += w * Math.sqrt(Math.max(0, 1 - Math.pow(j0Sq, m)));
      if (w < 1e-16) break;
    }
    return Math.max(0, Math.min(1, dNum / wSum));
  }

  let prob = Math.exp(-nBar); // P(m = 0)
  let sum = 0;
  let j0Pow2m = 1;
  const maxM = Math.max(80, Math.ceil(nBar + 12 * Math.sqrt(Math.max(1, nBar))));
  for (let m = 1; m <= maxM; m++) {
    prob *= nBar / m;
    j0Pow2m *= j0Sq;
    sum += prob * Math.sqrt(Math.max(0, 1 - j0Pow2m));
    if (m > nBar && prob < 1e-16) break;
  }
  return Math.max(0, Math.min(1, sum));
}

/**
 * Exact Englert trace-norm distinguishability for independent localized Poissonian slit probes:
 *   rho_D1 = sum_{m1>=0} P_1(m1) |m1, 0><m1, 0|,  rho_D2 = sum_{m2>=0} P_2(m2) |0, m2><0, m2|
 *   D = (1/2) ||rho_D1 - rho_D2||_1 = 1 - min(e^{-n1}, e^{-n2}) = 1 - exp(-max(n1, n2)).
 */
export function computeLocalizedProbesDistinguishability(n1: number, n2: number): number {
  const maxN = Math.max(0, n1, n2);
  return Math.max(0, Math.min(1, 1 - Math.exp(-maxN)));
}

/**
 * Applies exact aperture-level a priori path predictability (Englert 1996):
 * - Both slits closed: D = 0, |Gamma| = 0, transmission = 0.
 * - Exactly one slit open: path is 100% known a priori (P = D = 1), coherence = 0.
 */
function applyAperturePathPredictability(
  summary: DetectorInteractionSummary,
  slit1Open: boolean,
  slit2Open: boolean,
  slit1Transmission = summary.detectorTransmission,
  slit2Transmission = summary.detectorTransmission,
): DetectorInteractionSummary {
  if (!slit1Open && !slit2Open) {
    return {
      ...summary,
      coherenceMagnitude: 0,
      coherenceSigned: 0,
      distinguishability: 0,
      detectorTransmission: 0,
    };
  }
  if (slit1Open !== slit2Open) {
    return {
      ...summary,
      coherenceMagnitude: 0,
      coherenceSigned: 0,
      distinguishability: 1,
      detectorTransmission: slit1Open ? slit1Transmission : slit2Transmission,
    };
  }
  return summary;
}

/**
 * Computes exact physical detector-particle interaction quantities.
 * Decoherence is strictly derived from:
 * - Photons: Jones polarization inner product <chi_1 | chi_2> = cos(2*(theta_1 - theta_2))
 *   or coherent projection onto linear analyzer |phi> (Quantum Eraser).
 * - Electrons: Joos-Zeh / Hornberger collisional decoherence with transit time tau(U) = w_p / v_e(U),
 *   isotropic scattered-photon spatial overlap j_0(k_p * d) (vertical probe beam, k_{i,x} = 0),
 *   and exact mixed-Fock Englert trace-norm distinguishability D.
 * - Macro: Optical break-beam photogates (non-disturbing classical readout).
 */
export function computeDetectorInteraction(
  config: ExperimentConfig,
  kin: KinematicsInfo,
): DetectorInteractionSummary {
  const { slit1Open, slit2Open } = config;

  if (config.source === 'photons') {
    const jones = computePhotonJonesState(config);
    const th1Eff = config.photonDetector.hwp1Active ? config.photonDetector.hwp1AngleDeg : 0;
    const th2Eff = config.photonDetector.hwp2Active ? config.photonDetector.hwp2AngleDeg : 0;
    const deltaPolDeg = Math.abs(2 * (th1Eff - th2Eff)) % 360;
    const normDeltaDeg = deltaPolDeg > 180 ? 360 - deltaPolDeg : deltaPolDeg;

    if (jones.analyzerActive) {
      const p1 = jones.amp1 * jones.amp1;
      const p2 = jones.amp2 * jones.amp2;
      const sumP = p1 + p2;
      const signedCoh = sumP > 1e-15 ? (2 * jones.amp1 * jones.amp2) / sumP : 0;
      const cohMag = Math.min(1, Math.abs(signedCoh));
      const distinguishability = sumP > 1e-15 ? Math.abs(p1 - p2) / sumP : 0;

      return applyAperturePathPredictability(
        {
          kind: 'photon_eraser',
          coherenceMagnitude: cohMag,
          coherenceSigned: signedCoh,
          distinguishability,
          transitTimeS: 0,
          meanScatteredPhotons: 0,
          meanScatteredSlit1: 0,
          meanScatteredSlit2: 0,
          probeSpatialOverlap: 1,
          probeIrradianceMWm2: 0,
          polarizationDeltaDeg: normDeltaDeg,
          detectorTransmission: 0.5 * sumP,
        },
        slit1Open,
        slit2Open,
        p1,
        p2,
      );
    }

    const cohSigned = Math.max(-1, Math.min(1, jones.overlap));
    const cohMag = Math.abs(cohSigned);
    // Pure polarization states behind slits -> exact equality D = sqrt(1 - |<chi_1|chi_2>|^2)
    const distinguishability = Math.sqrt(Math.max(0, 1 - cohMag * cohMag));
    const active = config.photonDetector.hwp1Active || config.photonDetector.hwp2Active;

    return applyAperturePathPredictability(
      {
        kind: active ? 'photon_hwp' : 'none',
        coherenceMagnitude: cohMag,
        coherenceSigned: cohSigned,
        distinguishability,
        transitTimeS: 0,
        meanScatteredPhotons: 0,
        meanScatteredSlit1: 0,
        meanScatteredSlit2: 0,
        probeSpatialOverlap: 1,
        probeIrradianceMWm2: 0,
        polarizationDeltaDeg: normDeltaDeg,
        detectorTransmission: 1.0,
      },
      slit1Open,
      slit2Open,
    );
  }

  if (config.source === 'electrons') {
    const det = config.electronDetector;
    const transitTimeS = PROBE_BEAM_WAIST_M / Math.max(1, kin.velocityMps);
    const lambdaProbeM = Math.max(1e-9, det.probeWavelengthNm * 1e-9);
    const kProbe = (2 * Math.PI) / lambdaProbeM;
    const j0d = sphericalBesselJ0(kProbe * config.slitSeparationM);

    if (det.mode === 'off') {
      return applyAperturePathPredictability(
        {
          kind: 'none',
          coherenceMagnitude: 1,
          coherenceSigned: 1,
          distinguishability: 0,
          transitTimeS,
          meanScatteredPhotons: 0,
          meanScatteredSlit1: 0,
          meanScatteredSlit2: 0,
          probeSpatialOverlap: j0d,
          probeIrradianceMWm2: 0,
          polarizationDeltaDeg: 0,
          detectorTransmission: 1.0,
        },
        slit1Open,
        slit2Open,
      );
    }

    if (det.mode === 'wide_beam') {
      const nBar = computeMeanScatteredPhotons(det.probeFlux1e25, kin.velocityMps);
      const irradiance = fluxToIrradianceMWm2(det.probeFlux1e25, det.probeWavelengthNm);
      const gamma = Math.exp(-nBar * (1 - j0d));
      const cohMag = Math.max(0, Math.min(1, gamma));
      const distinguishability = computePoissonWideBeamDistinguishability(nBar, j0d);

      return applyAperturePathPredictability(
        {
          kind: 'electron_wide',
          coherenceMagnitude: cohMag,
          coherenceSigned: cohMag,
          distinguishability,
          transitTimeS,
          meanScatteredPhotons: nBar,
          meanScatteredSlit1: nBar,
          meanScatteredSlit2: nBar,
          probeSpatialOverlap: j0d,
          probeIrradianceMWm2: irradiance,
          polarizationDeltaDeg: 0,
          detectorTransmission: 1.0,
        },
        slit1Open,
        slit2Open,
      );
    }

    // Localized independent slit probes behind Slit 1 and Slit 2
    const n1 = computeMeanScatteredPhotons(det.slit1Flux1e25, kin.velocityMps);
    const n2 = computeMeanScatteredPhotons(det.slit2Flux1e25, kin.velocityMps);
    const irradiance = fluxToIrradianceMWm2(
      det.slit1Flux1e25 + det.slit2Flux1e25,
      det.probeWavelengthNm,
    );
    const gamma = Math.exp(-0.5 * (n1 + n2));
    const cohMag = Math.max(0, Math.min(1, gamma));
    const distinguishability = computeLocalizedProbesDistinguishability(n1, n2);

    return applyAperturePathPredictability(
      {
        kind: 'electron_localized',
        coherenceMagnitude: cohMag,
        coherenceSigned: cohMag,
        distinguishability,
        transitTimeS,
        meanScatteredPhotons: 0.5 * (n1 + n2),
        meanScatteredSlit1: n1,
        meanScatteredSlit2: n2,
        probeSpatialOverlap: 0,
        probeIrradianceMWm2: irradiance,
        polarizationDeltaDeg: 0,
        detectorTransmission: 1.0,
      },
      slit1Open,
      slit2Open,
    );
  }

  // Macroscopic optical break-beam photogates
  const anyGate = config.macroDetector.photogate1Active || config.macroDetector.photogate2Active;
  return applyAperturePathPredictability(
    {
      kind: anyGate ? 'macro_photogate' : 'none',
      coherenceMagnitude: 0,
      coherenceSigned: 0,
      distinguishability: anyGate ? 1 : 0,
      transitTimeS: 0,
      meanScatteredPhotons: 0,
      meanScatteredSlit1: 0,
      meanScatteredSlit2: 0,
      probeSpatialOverlap: 0,
      probeIrradianceMWm2: 0,
      polarizationDeltaDeg: 0,
      detectorTransmission: 1.0,
    },
    slit1Open,
    slit2Open,
  );
}
