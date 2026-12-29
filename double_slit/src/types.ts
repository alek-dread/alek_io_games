export type SourceKind = 'photons' | 'electrons' | 'macro';
export type PhysicsModel = 'classical' | 'wave' | 'quantum';
export type HitTag = 'slit1' | 'slit2' | 'unresolved';
export type DiffractionRegime = 'fraunhofer' | 'intermediate' | 'fresnel' | 'geometric';
export type ElectronProbeMode = 'off' | 'wide_beam' | 'localized_slits';
export type TagFilter = 'all' | HitTag;
export type Lang = 'ru' | 'en';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface PhotonDetectorConfig {
  hwp1Active: boolean;
  hwp1AngleDeg: number;
  hwp2Active: boolean;
  hwp2AngleDeg: number;
  analyzerActive: boolean;
  analyzerAngleDeg: number;
  polarizationReadout: boolean;
}

export interface ElectronDetectorConfig {
  mode: ElectronProbeMode;
  probeWavelengthNm: number;
  /** Probe beam photon flux density in units of 10^25 photons / (m^2 * s) */
  probeFlux1e25: number;
  /** Localized slit-1 probe photon flux density in 10^25 photons / (m^2 * s) */
  slit1Flux1e25: number;
  /** Localized slit-2 probe photon flux density in 10^25 photons / (m^2 * s) */
  slit2Flux1e25: number;
}

export interface MacroDetectorConfig {
  photogate1Active: boolean;
  photogate2Active: boolean;
  edgeScattering: boolean;
}

export interface ExperimentConfig {
  source: SourceKind;
  model: PhysicsModel;

  // Source-specific physical inputs
  wavelengthNm: number; // Photons: 380 - 780 nm
  acceleratingVoltageV: number; // Electrons: 100 - 20000 V
  particleMassMg: number; // Macro: 0.1 - 10 mg
  particleVelocityMps: number; // Macro: 1 - 50 m/s
  particleRadiusMm: number; // Macro: 0.2 - 2.5 mm

  // Apparatus geometry in SI meters
  slitWidthM: number;
  slitSeparationM: number;
  screenDistanceM: number;
  sourceDistanceM: number;
  screenHalfWidthM: number;
  barrierThicknessM: number;
  sourceWidthM: number; // Finite source transverse width (Van Cittert-Zernike / ballistic penumbra)
  sourceOffsetM: number; // Transverse offset of emitter
  beamDivergenceMrad: number; // Classical angular divergence (1-sigma, mrad)

  // Independent shutters
  slit1Open: boolean;
  slit2Open: boolean;

  // Emission rate for discrete hits (particles / second)
  emissionRateHz: number;

  // Physically modeled which-way detectors per apparatus
  photonDetector: PhotonDetectorConfig;
  electronDetector: ElectronDetectorConfig;
  macroDetector: MacroDetectorConfig;
}

export interface KinematicsInfo {
  wavelengthM: number;
  wavevectorRadPerM: number;
  velocityMps: number;
  beta: number;
  gamma: number;
  momentumKgMs: number;
  energyJ: number;
  energyEv: number;
  fresnelNumber: number;
  expectedFringeSpacingM: number;
  regime: DiffractionRegime;
  spectralColor: RgbColor;
}

export interface DetectorInteractionSummary {
  kind: 'none' | 'photon_hwp' | 'photon_eraser' | 'electron_wide' | 'electron_localized' | 'macro_photogate';
  /** Theoretical inter-slit coherence magnitude |Gamma| in [0, 1] */
  coherenceMagnitude: number;
  /** Signed inter-slit coherence Gamma in [-1, 1] (can be negative in sinc lobe or rotated HWP) */
  coherenceSigned: number;
  /** Path distinguishability D in [0, 1] strictly obeying D^2 + V_coh^2 <= 1 */
  distinguishability: number;
  /** Photon/probe transit time through probe beam (electrons, seconds) */
  transitTimeS: number;
  /** Mean scattered probe photons (electrons wide beam or average) */
  meanScatteredPhotons: number;
  /** Per-slit mean scattered photons (localized electron probes) */
  meanScatteredSlit1: number;
  meanScatteredSlit2: number;
  /** Scattered-photon spatial overlap j0(k_p * d) */
  probeSpatialOverlap: number;
  /** Derived probe optical irradiance I = Phi * h*c / lambda_probe (MW/m^2) */
  probeIrradianceMWm2: number;
  /** Relative polarization rotation 2*(theta1 - theta2) in degrees (photons) */
  polarizationDeltaDeg: number;
  /** Fraction of incident flux transmitted through analyzer / detector */
  detectorTransmission: number;
}

export interface FieldSolution {
  /** Ballistic quadrature returns cell averages, diffraction returns nodal samples. */
  densitySampling: 'cell' | 'linear';
  resolutionLimited?: boolean;
  numBins: number;
  xAxisM: Float64Array;
  binWidthM: number;
  /** Total unnormalized physical intensity/irradiance profile on screen */
  totalIntensity: Float64Array;
  /** Normalized probability density P(x) such that sum(P(x) * dx) = 1 (or all 0 if blocked) */
  totalDensity: Float64Array;
  /** Conditional probability density weights (p1 + p2 + p0 === totalDensity) */
  slit1Density: Float64Array;
  slit2Density: Float64Array;
  unresolvedDensity: Float64Array;
  /** Probability of each detector outcome per detected particle */
  outcomeProbabilities: {
    slit1: number;
    slit2: number;
    unresolved: number;
  };
  /** Overall transmission fraction through slits + analyzer (0 if both slits closed or sphere too big) */
  transmissionFactor: number;
  /** Theoretical fringe visibility V = (I_max - I_min)/(I_max + I_min) around central region */
  visibilityTheory: number;
  /** Inter-slit coherence magnitude |Gamma| derived from detector + source spatial coherence */
  effectiveCoherence: number;
  /** Signed inter-slit coherence Gamma in [-1, 1] (negative for anti-fringes or Van Cittert-Zernike reversal) */
  effectiveCoherenceSigned: number;
  /** Geometric center shift of pattern due to off-axis source offset: -x_0 * L / L_0 */
  centerShiftM: number;
  detectorSummary: DetectorInteractionSummary;
  kinematics: KinematicsInfo;
  /** True when macro wave/quantum triggers asymptotic geometric limit due to F >> 1e6 */
  asymptoticGeometricLimit: boolean;
}

export interface SampledHit {
  xM: number;
  yNorm: number; // Vertical screen coordinate normalized in [-1, 1]
  tag: HitTag;
  /** Optional ballistic flight metadata for classical 3D trajectories */
  slitIndex?: 0 | 1 | -1; // 0 = slit1 (-d/2), 1 = slit2 (+d/2), -1 = unknown/quantum
  blocked?: boolean;
  hitBarrierXM?: number;
}

export interface HistogramData {
  numBins: number;
  totalCounts: Uint32Array;
  slit1Counts: Uint32Array;
  slit2Counts: Uint32Array;
  unresolvedCounts: Uint32Array;
  totalHits: number;
  slit1Hits: number;
  slit2Hits: number;
  unresolvedHits: number;
}

export interface StatisticsSummary {
  totalHits: number;
  slit1Hits: number;
  slit2Hits: number;
  unresolvedHits: number;
  empiricalVisibility: number | null;
  chiSquaredPerDof: number | null;
  chiSquaredDof: number;
  englertSum: number; // D^2 + V_coh^2
}

export interface SavedRunSnapshot {
  densitySampling: FieldSolution['densitySampling'];
  resolutionLimited: boolean;
  id: string;
  label: string;
  timestampIso: string;
  config: ExperimentConfig;
  kinematics: KinematicsInfo;
  detectorSummary: DetectorInteractionSummary;
  visibilityTheory: number;
  effectiveCoherence: number;
  effectiveCoherenceSigned: number;
  statistics: StatisticsSummary;
  xAxisM: number[];
  totalDensity: number[];
  slit1Density: number[];
  slit2Density: number[];
  unresolvedDensity: number[];
  totalCounts: number[];
  slit1Counts: number[];
  slit2Counts: number[];
  unresolvedCounts: number[];
  rawHitsSample: Array<{ xM: number; yNorm: number; tag: HitTag }>;
}

export interface PresetDefinition {
  id: string;
  nameRu: string;
  nameEn: string;
  descRu: string;
  descEn: string;
  config: ExperimentConfig;
}
