import type { DiffractionRegime, ExperimentConfig, KinematicsInfo, SourceKind } from '../types';
import {
  ELECTRON_MASS,
  ELECTRON_REST_ENERGY_J,
  ELEMENTARY_CHARGE,
  PLANCK_H,
  SPEED_OF_LIGHT,
  wavelengthToRgb,
} from './constants';

/**
 * Returns physically authentic default apparatus configurations for each source:
 * - Photons: 532 nm Nd:YAG optical bench, 15 um slits, 75 um separation, 1.0 m screen
 * - Electrons: Bach et al. (2013) scale: 600 V (lambda ~ 50.05 pm), 62 nm slits, 272 nm separation, 0.24 m screen
 * - Macro: 1 mg steel micro-spheres at 10 m/s, 6 mm slits, 18 mm separation, 0.8 m screen
 */
export function defaultConfigForSource(source: SourceKind): ExperimentConfig {
  const basePhotonDet = {
    hwp1Active: false,
    hwp1AngleDeg: 0,
    hwp2Active: false,
    hwp2AngleDeg: 45,
    analyzerActive: false,
    analyzerAngleDeg: 45,
    polarizationReadout: true,
  };
  const baseElectronDet = {
    mode: 'off' as const,
    probeWavelengthNm: 180,
    probeFlux1e25: 1.5,
    slit1Flux1e25: 2.5,
    slit2Flux1e25: 0,
  };
  const baseMacroDet = {
    photogate1Active: true,
    photogate2Active: true,
    edgeScattering: false,
  };

  if (source === 'photons') {
    return {
      source: 'photons',
      model: 'quantum',
      wavelengthNm: 532,
      acceleratingVoltageV: 600,
      particleMassMg: 1.0,
      particleVelocityMps: 10.0,
      particleRadiusMm: 0.6,
      slitWidthM: 15e-6,
      slitSeparationM: 75e-6,
      screenDistanceM: 1.0,
      sourceDistanceM: 0.5,
      screenHalfWidthM: 0.04, // +/- 40 mm
      barrierThicknessM: 50e-6,
      sourceWidthM: 0,
      sourceOffsetM: 0,
      beamDivergenceMrad: 18,
      slit1Open: true,
      slit2Open: true,
      emissionRateHz: 180,
      photonDetector: { ...basePhotonDet },
      electronDetector: { ...baseElectronDet },
      macroDetector: { ...baseMacroDet },
    };
  }

  if (source === 'electrons') {
    return {
      source: 'electrons',
      model: 'quantum',
      wavelengthNm: 532,
      acceleratingVoltageV: 600,
      particleMassMg: 1.0,
      particleVelocityMps: 10.0,
      particleRadiusMm: 0.6,
      slitWidthM: 62e-9,
      slitSeparationM: 272e-9,
      screenDistanceM: 0.24,
      sourceDistanceM: 0.2,
      screenHalfWidthM: 2.5e-4, // +/- 250 um imaged onto MCP/P43 phosphor
      barrierThicknessM: 100e-9,
      sourceWidthM: 0,
      sourceOffsetM: 0,
      beamDivergenceMrad: 1.8,
      slit1Open: true,
      slit2Open: true,
      emissionRateHz: 180,
      photonDetector: { ...basePhotonDet },
      electronDetector: { ...baseElectronDet },
      macroDetector: { ...baseMacroDet },
    };
  }

  return {
    source: 'macro',
    model: 'classical',
    wavelengthNm: 532,
    acceleratingVoltageV: 600,
    particleMassMg: 1.0,
    particleVelocityMps: 10.0,
    particleRadiusMm: 0.6,
    slitWidthM: 0.006, // 6 mm
    slitSeparationM: 0.018, // 18 mm
    screenDistanceM: 0.8,
    sourceDistanceM: 0.5,
    screenHalfWidthM: 0.05, // +/- 50 mm
    barrierThicknessM: 0.004, // 4 mm steel plate
    sourceWidthM: 0.004, // 4 mm launcher aperture
    sourceOffsetM: 0,
    beamDivergenceMrad: 38,
    slit1Open: true,
    slit2Open: true,
    emissionRateHz: 140,
    photonDetector: { ...basePhotonDet },
    electronDetector: { ...baseElectronDet },
    macroDetector: { ...baseMacroDet },
  };
}

export function classifyFresnelRegime(fresnelNumber: number, source: SourceKind): DiffractionRegime {
  if (source === 'macro' || fresnelNumber > 1e6) return 'geometric';
  if (fresnelNumber < 0.05) return 'fraunhofer';
  if (fresnelNumber <= 1.0) return 'intermediate';
  return 'fresnel';
}

export function computeKinematics(config: ExperimentConfig): KinematicsInfo {
  const a = Math.max(1e-12, config.slitWidthM);
  const d = Math.max(1e-12, config.slitSeparationM);
  const L = Math.max(1e-6, config.screenDistanceM);

  if (config.source === 'photons') {
    const wavelengthM = Math.max(1e-10, config.wavelengthNm * 1e-9);
    const wavevectorRadPerM = (2 * Math.PI) / wavelengthM;
    const momentumKgMs = PLANCK_H / wavelengthM;
    const energyJ = momentumKgMs * SPEED_OF_LIGHT;
    const energyEv = energyJ / ELEMENTARY_CHARGE;
    const fresnelNumber = (a * a) / (wavelengthM * L);
    const expectedFringeSpacingM = (wavelengthM * L) / d;
    return {
      wavelengthM,
      wavevectorRadPerM,
      velocityMps: SPEED_OF_LIGHT,
      beta: 1.0,
      gamma: Infinity,
      momentumKgMs,
      energyJ,
      energyEv,
      fresnelNumber,
      expectedFringeSpacingM,
      regime: classifyFresnelRegime(fresnelNumber, 'photons'),
      spectralColor: wavelengthToRgb(config.wavelengthNm),
    };
  }

  if (config.source === 'electrons') {
    const voltageV = Math.max(1, config.acceleratingVoltageV);
    const kineticJ = ELEMENTARY_CHARGE * voltageV;
    const gamma = 1 + kineticJ / ELECTRON_REST_ENERGY_J;
    // Exact relativistic momentum p = sqrt(2 m K (1 + K / (2 m c^2)))
    const momentumKgMs = Math.sqrt(
      2 * ELECTRON_MASS * kineticJ * (1 + kineticJ / (2 * ELECTRON_REST_ENERGY_J)),
    );
    const velocityMps = momentumKgMs / (gamma * ELECTRON_MASS);
    const beta = velocityMps / SPEED_OF_LIGHT;
    const wavelengthM = PLANCK_H / momentumKgMs;
    const wavevectorRadPerM = (2 * Math.PI) / wavelengthM;
    const fresnelNumber = (a * a) / (wavelengthM * L);
    const expectedFringeSpacingM = (wavelengthM * L) / d;

    return {
      wavelengthM,
      wavevectorRadPerM,
      velocityMps,
      beta,
      gamma,
      momentumKgMs,
      energyJ: kineticJ,
      energyEv: voltageV,
      fresnelNumber,
      expectedFringeSpacingM,
      regime: classifyFresnelRegime(fresnelNumber, 'electrons'),
      // P43 green-emerald phosphor color signature
      spectralColor: { r: 0.16, g: 0.96, b: 0.56 },
    };
  }

  // Macroscopic classical corpuscles
  const massKg = Math.max(1e-12, config.particleMassMg * 1e-6);
  const velocityMps = Math.max(0.01, config.particleVelocityMps);
  const momentumKgMs = massKg * velocityMps;
  const energyJ = 0.5 * massKg * velocityMps * velocityMps;
  const energyEv = energyJ / ELEMENTARY_CHARGE;
  const wavelengthM = PLANCK_H / momentumKgMs;
  const wavevectorRadPerM = (2 * Math.PI) / wavelengthM;
  const fresnelNumber = (a * a) / (wavelengthM * L);
  const expectedFringeSpacingM = (wavelengthM * L) / d;

  return {
    wavelengthM,
    wavevectorRadPerM,
    velocityMps,
    beta: velocityMps / SPEED_OF_LIGHT,
    gamma: 1.0,
    momentumKgMs,
    energyJ,
    energyEv,
    fresnelNumber,
    expectedFringeSpacingM,
    regime: 'geometric',
    // Warm copper/amber ballistic glow
    spectralColor: { r: 0.98, g: 0.68, b: 0.22 },
  };
}
