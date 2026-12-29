import * as THREE from 'three';
import type { ExperimentConfig, FieldSolution, HitTag, SourceKind } from '../types';
import { Z_SCREEN_MAX, Z_SCREEN_MIN } from './materials';

export type InteractiveKind =
  | 'source'
  | 'slits_stage'
  | 'shutter1'
  | 'shutter2'
  | 'detector1'
  | 'detector2'
  | 'analyzer'
  | 'screen_carriage';

export interface InteractiveMeta {
  kind: InteractiveKind;
  tooltipKey: string;
}

export interface ApparatusVisualMetrics {
  visualSlitHalfSep: number;
  visualSlitWidth: number;
  screenZ: number;
}

export interface ApparatusAnchorPoints {
  source: THREE.Vector3;
  slits: THREE.Vector3;
  detector: THREE.Vector3;
  screen: THREE.Vector3;
}

export interface LabApparatus {
  readonly kind: SourceKind;
  readonly root: THREE.Group;
  syncFromState(
    config: ExperimentConfig,
    solution: FieldSolution,
    metrics: ApparatusVisualMetrics,
    dt: number,
    elapsed: number,
  ): void;
  triggerDetectorFlash(tag: HitTag): void;
  dispose(): void;
}

export function screenDistanceToZ(source: SourceKind, L: number): number {
  if (source === 'macro') {
    const t = Math.max(0, Math.min(1, (L - 0.2) / (2.0 - 0.2)));
    return Z_SCREEN_MIN + t * (Z_SCREEN_MAX - Z_SCREEN_MIN);
  }
  const minL = 0.005;
  const maxL = source === 'photons' ? 2.5 : 1.5;
  const clamped = Math.max(minL, Math.min(maxL, L));
  const t = Math.log(clamped / minL) / Math.log(maxL / minL);
  return Z_SCREEN_MIN + t * (Z_SCREEN_MAX - Z_SCREEN_MIN);
}

export function zToScreenDistance(source: SourceKind, z: number): number {
  const t = Math.max(0, Math.min(1, (z - Z_SCREEN_MIN) / (Z_SCREEN_MAX - Z_SCREEN_MIN)));
  if (source === 'macro') {
    return 0.2 + t * (2.0 - 0.2);
  }
  const minL = 0.005;
  const maxL = source === 'photons' ? 2.5 : 1.5;
  return minL * Math.pow(maxL / minL, t);
}

export function computeVisualSlitMetrics(config: ExperimentConfig): ApparatusVisualMetrics {
  let normSep = 0.35;
  let normWidth = 0.22;

  if (config.source === 'photons') {
    normSep = Math.max(0, Math.min(1, (Math.log10(config.slitSeparationM * 1e6) - 1.3) / 1.6));
    normWidth = Math.max(0, Math.min(1, config.slitWidthM / Math.max(1e-9, config.slitSeparationM)));
  } else if (config.source === 'electrons') {
    normSep = Math.max(0, Math.min(1, (Math.log10(config.slitSeparationM * 1e9) - 2.0) / 1.2));
    normWidth = Math.max(0, Math.min(1, config.slitWidthM / Math.max(1e-11, config.slitSeparationM)));
  } else {
    normSep = Math.max(0, Math.min(1, (config.slitSeparationM * 1e3 - 8) / 52));
    normWidth = Math.max(0, Math.min(1, config.slitWidthM / Math.max(1e-6, config.slitSeparationM)));
  }

  const visualSlitHalfSep = 0.15 + normSep * 0.31;
  const maxVisWidth = visualSlitHalfSep * 1.42;
  const visualSlitWidth = Math.max(0.036, Math.min(maxVisWidth, normWidth * visualSlitHalfSep * 1.68));

  return {
    visualSlitHalfSep,
    visualSlitWidth,
    screenZ: screenDistanceToZ(config.source, config.screenDistanceM),
  };
}

export function tagInteractive(obj: THREE.Object3D, meta: InteractiveMeta): void {
  obj.userData.interactive = meta;
  obj.traverse((child) => {
    child.userData.interactive = meta;
  });
}

export function disposeGroup(root: THREE.Group, sharedMaterials: Set<THREE.Material>): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && !sharedMaterials.has(m)) {
          m.dispose();
        }
      }
    }
  });
}
