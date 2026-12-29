import { describe, expect, it } from 'vitest';
import {
  ELECTRON_MASS,
  ELEMENTARY_CHARGE,
  PLANCK_H,
  SPEED_OF_LIGHT,
  wavelengthToRgb,
} from '../src/physics/constants';
import { computeKinematics, defaultConfigForSource } from '../src/physics/kinematics';
import { gaussLegendre, sphericalBesselJ0 } from '../src/physics/quadrature';

describe('Physical constants & CIE spectral mapping', () => {
  it('uses exact CODATA 2018 values', () => {
    expect(PLANCK_H).toBeCloseTo(6.62607015e-34, 42);
    expect(SPEED_OF_LIGHT).toBe(299792458);
    expect(ELEMENTARY_CHARGE).toBeCloseTo(1.602176634e-19, 27);
    expect(ELECTRON_MASS).toBeCloseTo(9.1093837015e-31, 39);
  });

  it('maps visible wavelengths to physically recognizable spectral RGB', () => {
    const violet = wavelengthToRgb(410);
    expect(violet.b).toBeGreaterThan(violet.g);
    const green = wavelengthToRgb(532);
    expect(green.g).toBeGreaterThan(0.8);
    expect(green.g).toBeGreaterThan(green.r);
    expect(green.g).toBeGreaterThan(green.b);
    const red = wavelengthToRgb(650);
    expect(red.r).toBeGreaterThan(0.8);
    expect(red.r).toBeGreaterThan(red.g);
  });
});

describe('Quadrature & special functions', () => {
  it('integrates polynomials up to degree 15 accurately with 8-point Gauss-Legendre', () => {
    const { nodes, weights } = gaussLegendre(8);
    expect(nodes.length).toBe(8);
    expect(weights.length).toBe(8);
    // Integral of x^14 over [-1, 1] is 2/15
    let sum = 0;
    for (let i = 0; i < nodes.length; i++) {
      sum += weights[i] * Math.pow(nodes[i], 14);
    }
    expect(sum).toBeCloseTo(2 / 15, 12);
  });

  it('computes spherical Bessel j0(x) = sin(x)/x cleanly including x -> 0', () => {
    expect(sphericalBesselJ0(0)).toBe(1);
    expect(sphericalBesselJ0(1e-12)).toBeCloseTo(1, 15);
    expect(sphericalBesselJ0(Math.PI)).toBeCloseTo(0, 14);
    expect(sphericalBesselJ0(Math.PI / 2)).toBeCloseTo(2 / Math.PI, 12);
    // First negative lobe at 3*pi/2
    expect(sphericalBesselJ0(1.5 * Math.PI)).toBeCloseTo(-2 / (3 * Math.PI), 12);
  });
});

describe('Kinematics across all three physical sources', () => {
  it('computes exact photon energy, momentum, and wavevector', () => {
    const cfg = defaultConfigForSource('photons');
    cfg.wavelengthNm = 532;
    const kin = computeKinematics(cfg);
    expect(kin.wavelengthM).toBeCloseTo(532e-9, 15);
    expect(kin.velocityMps).toBe(SPEED_OF_LIGHT);
    expect(kin.momentumKgMs).toBeCloseTo(PLANCK_H / 532e-9, 36);
    expect(kin.energyEv).toBeCloseTo((PLANCK_H * SPEED_OF_LIGHT) / (532e-9 * ELEMENTARY_CHARGE), 4);
    expect(kin.energyEv).toBeCloseTo(2.3305, 3);
  });

  it('computes exact relativistic de Broglie wavelength for 600 V (Bach et al.) and 10 kV electrons', () => {
    const cfg600 = defaultConfigForSource('electrons');
    cfg600.acceleratingVoltageV = 600;
    const kin600 = computeKinematics(cfg600);
    // Bach et al. (2013): 600 eV electrons -> lambda ≈ 50.05 pm
    expect(kin600.wavelengthM * 1e12).toBeCloseTo(50.05, 1);
    expect(kin600.velocityMps).toBeCloseTo(1.452e7, -5);
    expect(kin600.beta).toBeCloseTo(kin600.velocityMps / SPEED_OF_LIGHT, 6);

    const cfg10k = defaultConfigForSource('electrons');
    cfg10k.acceleratingVoltageV = 10000;
    const kin10k = computeKinematics(cfg10k);
    // Non-relativistic would be 12.264 pm; relativistic is 12.204 pm
    expect(kin10k.wavelengthM * 1e12).toBeCloseTo(12.204, 2);
    expect(kin10k.gamma).toBeGreaterThan(1.019);
  });

  it('computes macroscopic de Broglie wavelength and enormous Fresnel number for classical spheres', () => {
    const cfg = defaultConfigForSource('macro');
    cfg.particleMassMg = 1.0; // 1e-6 kg
    cfg.particleVelocityMps = 10.0;
    const kin = computeKinematics(cfg);
    expect(kin.momentumKgMs).toBeCloseTo(1e-5, 12);
    expect(kin.wavelengthM).toBeCloseTo(PLANCK_H / 1e-5, 38);
    expect(kin.fresnelNumber).toBeGreaterThan(1e20);
    expect(kin.regime).toBe('geometric');
  });
});
