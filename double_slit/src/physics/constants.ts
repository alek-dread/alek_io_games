import type { RgbColor } from '../types';

/** Exact CODATA 2018 physical constants (SI units) */
export const PLANCK_H = 6.62607015e-34; // J·s
export const REDUCED_PLANCK_HBAR = PLANCK_H / (2 * Math.PI); // J·s
export const SPEED_OF_LIGHT = 299792458; // m/s
export const ELEMENTARY_CHARGE = 1.602176634e-19; // C
export const ELECTRON_MASS = 9.1093837015e-31; // kg
export const ELECTRON_REST_ENERGY_J = ELECTRON_MASS * SPEED_OF_LIGHT * SPEED_OF_LIGHT;
export const THOMSON_CROSS_SECTION_M2 = 6.6524587321e-29; // m^2

/**
 * Effective cavity / resonant dipole scattering cross-section calibrated for
 * Feynman's Heisenberg-microscope electron probe demonstration.
 * Comparable to resonant optical dipole cross-section sigma_res = 3 * lambda^2 / (2 * pi) ~ 3e-13 m^2.
 * Documented explicitly in the Physics & Approximations reference.
 */
export const EFFECTIVE_PROBE_CROSS_SECTION_M2 = 3.0e-13; // m^2
export const PROBE_BEAM_WAIST_M = 1.0e-5; // 10 micrometers

/**
 * Physically grounded piecewise approximation of the CIE 1931 visible spectrum
 * (Bruton / CIE perceptual spectral mapping with gamma correction).
 * Outside 380-780 nm returns clearly distinguishable UV (deep violet) / IR (deep crimson) indicator hues.
 */
export function wavelengthToRgb(wavelengthNm: number): RgbColor {
  let r = 0;
  let g = 0;
  let b = 0;
  let factor = 1.0;

  if (wavelengthNm < 380) {
    // Near-UV visual indicator
    return { r: 0.42, g: 0.16, b: 0.95 };
  }
  if (wavelengthNm > 780) {
    // Near-IR visual indicator
    return { r: 0.68, g: 0.08, b: 0.12 };
  }

  if (wavelengthNm >= 380 && wavelengthNm < 440) {
    r = -(wavelengthNm - 440) / (440 - 380);
    g = 0.0;
    b = 1.0;
  } else if (wavelengthNm >= 440 && wavelengthNm < 490) {
    r = 0.0;
    g = (wavelengthNm - 440) / (490 - 440);
    b = 1.0;
  } else if (wavelengthNm >= 490 && wavelengthNm < 510) {
    r = 0.0;
    g = 1.0;
    b = -(wavelengthNm - 510) / (510 - 490);
  } else if (wavelengthNm >= 510 && wavelengthNm < 580) {
    r = (wavelengthNm - 510) / (580 - 510);
    g = 1.0;
    b = 0.0;
  } else if (wavelengthNm >= 580 && wavelengthNm < 645) {
    r = 1.0;
    g = -(wavelengthNm - 645) / (645 - 580);
    b = 0.0;
  } else {
    r = 1.0;
    g = 0.0;
    b = 0.0;
  }

  // Perceptual intensity roll-off near spectral edges (kept visible for UI clarity)
  if (wavelengthNm >= 380 && wavelengthNm < 420) {
    factor = 0.45 + 0.55 * ((wavelengthNm - 380) / (420 - 380));
  } else if (wavelengthNm > 700 && wavelengthNm <= 780) {
    factor = 0.45 + 0.55 * ((780 - wavelengthNm) / (780 - 700));
  }

  const gamma = 0.8;
  return {
    r: r > 0 ? Math.pow(r * factor, gamma) : 0,
    g: g > 0 ? Math.pow(g * factor, gamma) : 0,
    b: b > 0 ? Math.pow(b * factor, gamma) : 0,
  };
}

export function rgbToHex(c: RgbColor): string {
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const hex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${hex(toByte(c.r))}${hex(toByte(c.g))}${hex(toByte(c.b))}`;
}
