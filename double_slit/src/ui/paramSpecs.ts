import { formatLengthSI } from '../i18n';
import type { ExperimentConfig, Lang, SourceKind } from '../types';

export interface ParamRangeSpec {
  min: number;
  max: number;
  step: number;
  toSlider: (cfg: ExperimentConfig) => number;
  fromSlider: (val: number) => Partial<ExperimentConfig>;
  format: (cfg: ExperimentConfig, lang: Lang) => string;
}

export interface SourceParamSet {
  slitWidth: ParamRangeSpec;
  slitSep: ParamRangeSpec;
  screenDist: ParamRangeSpec;
  screenWindow: ParamRangeSpec;
  sourceWidth: ParamRangeSpec;
  sourceOffset: ParamRangeSpec;
}

export const SOURCE_PARAM_SPECS: Record<SourceKind, SourceParamSet> = {
  photons: {
    slitWidth: {
      min: 2,
      max: 240,
      step: 1,
      toSlider: (c) => c.slitWidthM * 1e6,
      fromSlider: (v) => ({ slitWidthM: v * 1e-6 }),
      format: (c, l) => formatLengthSI(c.slitWidthM, l),
    },
    slitSep: {
      min: 15,
      max: 700,
      step: 1,
      toSlider: (c) => c.slitSeparationM * 1e6,
      fromSlider: (v) => ({ slitSeparationM: v * 1e-6 }),
      format: (c, l) => formatLengthSI(c.slitSeparationM, l),
    },
    screenDist: {
      min: Math.log10(0.005),
      max: Math.log10(2.5),
      step: 0.005,
      toSlider: (c) => Math.log10(Math.max(0.005, c.screenDistanceM)),
      fromSlider: (v) => ({ screenDistanceM: Math.pow(10, v) }),
      format: (c, l) => formatLengthSI(c.screenDistanceM, l),
    },
    screenWindow: {
      min: Math.log10(0.0002),
      max: Math.log10(0.12),
      step: 0.01,
      toSlider: (c) => Math.log10(Math.max(0.0002, c.screenHalfWidthM)),
      fromSlider: (v) => ({ screenHalfWidthM: Math.pow(10, v) }),
      format: (c, l) => `±${formatLengthSI(c.screenHalfWidthM, l)}`,
    },
    sourceWidth: {
      min: 0,
      max: 6,
      step: 0.05,
      toSlider: (c) => c.sourceWidthM * 1e3,
      fromSlider: (v) => ({ sourceWidthM: v * 1e-3 }),
      format: (c, l) => (c.sourceWidthM === 0 ? '0 (ideal)' : formatLengthSI(c.sourceWidthM, l)),
    },
    sourceOffset: {
      min: -8,
      max: 8,
      step: 0.1,
      toSlider: (c) => c.sourceOffsetM * 1e3,
      fromSlider: (v) => ({ sourceOffsetM: v * 1e-3 }),
      format: (c, l) => formatLengthSI(c.sourceOffsetM, l),
    },
  },
  electrons: {
    slitWidth: {
      min: 20,
      max: 300,
      step: 2,
      toSlider: (c) => c.slitWidthM * 1e9,
      fromSlider: (v) => ({ slitWidthM: v * 1e-9 }),
      format: (c, l) => formatLengthSI(c.slitWidthM, l),
    },
    slitSep: {
      min: 100,
      max: 1400,
      step: 4,
      toSlider: (c) => c.slitSeparationM * 1e9,
      fromSlider: (v) => ({ slitSeparationM: v * 1e-9 }),
      format: (c, l) => formatLengthSI(c.slitSeparationM, l),
    },
    screenDist: {
      min: Math.log10(0.005),
      max: Math.log10(1.5),
      step: 0.005,
      toSlider: (c) => Math.log10(Math.max(0.005, c.screenDistanceM)),
      fromSlider: (v) => ({ screenDistanceM: Math.pow(10, v) }),
      format: (c, l) => formatLengthSI(c.screenDistanceM, l),
    },
    screenWindow: {
      min: Math.log10(1e-6),
      max: Math.log10(0.0012),
      step: 0.01,
      toSlider: (c) => Math.log10(Math.max(1e-6, c.screenHalfWidthM)),
      fromSlider: (v) => ({ screenHalfWidthM: Math.pow(10, v) }),
      format: (c, l) => `±${formatLengthSI(c.screenHalfWidthM, l)}`,
    },
    sourceWidth: {
      min: 0,
      max: 80,
      step: 1,
      toSlider: (c) => c.sourceWidthM * 1e6,
      fromSlider: (v) => ({ sourceWidthM: v * 1e-6 }),
      format: (c, l) => (c.sourceWidthM === 0 ? '0 (ideal)' : formatLengthSI(c.sourceWidthM, l)),
    },
    sourceOffset: {
      min: -80,
      max: 80,
      step: 1,
      toSlider: (c) => c.sourceOffsetM * 1e6,
      fromSlider: (v) => ({ sourceOffsetM: v * 1e-6 }),
      format: (c, l) => formatLengthSI(c.sourceOffsetM, l),
    },
  },
  macro: {
    slitWidth: {
      min: 2,
      max: 20,
      step: 0.5,
      toSlider: (c) => c.slitWidthM * 1e3,
      fromSlider: (v) => ({ slitWidthM: v * 1e-3 }),
      format: (c, l) => formatLengthSI(c.slitWidthM, l),
    },
    slitSep: {
      min: 8,
      max: 56,
      step: 1,
      toSlider: (c) => c.slitSeparationM * 1e3,
      fromSlider: (v) => ({ slitSeparationM: v * 1e-3 }),
      format: (c, l) => formatLengthSI(c.slitSeparationM, l),
    },
    screenDist: {
      min: 0.2,
      max: 2.0,
      step: 0.02,
      toSlider: (c) => c.screenDistanceM,
      fromSlider: (v) => ({ screenDistanceM: v }),
      format: (c, l) => formatLengthSI(c.screenDistanceM, l),
    },
    screenWindow: {
      min: 0.015,
      max: 0.14,
      step: 0.005,
      toSlider: (c) => c.screenHalfWidthM,
      fromSlider: (v) => ({ screenHalfWidthM: v }),
      format: (c, l) => `±${formatLengthSI(c.screenHalfWidthM, l)}`,
    },
    sourceWidth: {
      min: 0.5,
      max: 12,
      step: 0.5,
      toSlider: (c) => c.sourceWidthM * 1e3,
      fromSlider: (v) => ({ sourceWidthM: v * 1e-3 }),
      format: (c, l) => formatLengthSI(c.sourceWidthM, l),
    },
    sourceOffset: {
      min: -15,
      max: 15,
      step: 0.5,
      toSlider: (c) => c.sourceOffsetM * 1e3,
      fromSlider: (v) => ({ sourceOffsetM: v * 1e-3 }),
      format: (c, l) => formatLengthSI(c.sourceOffsetM, l),
    },
  },
};

export const ELECTRON_PROBE_LAMBDA_RANGE = {
  min: Math.log10(35),
  max: Math.log10(3200),
  step: 0.01,
} as const;

export const ELECTRON_VOLTAGE_RANGE = {
  min: Math.log10(100),
  max: Math.log10(20000),
  step: 0.01,
} as const;
