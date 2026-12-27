import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ClassId, Team, WeaponId } from '../types';
import { CLASSES } from '../config/weapons';
import type { TextureLibrary } from '../engine/textures';
import type { AssetBank, ModelAssetId } from '../engine/assetLoader';

interface CachedMergedPart {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  castShadow: boolean;
}

export interface TuxAssetCache {
  geos: Record<string, THREE.BufferGeometry>;
  mats: Record<string, THREE.Material>;
  muzzleSpriteMat: THREE.SpriteMaterial;
  vertexPhongMat: THREE.MeshStandardMaterial;
  vertexMatteMat: THREE.MeshStandardMaterial;
  vertexGlossMat: THREE.MeshStandardMaterial;
  vertexBasicMat: THREE.MeshBasicMaterial;
  mergedParts: Map<string, CachedMergedPart[]>;
  weaponMuzzles: Map<WeaponId, number>;
  assets?: AssetBank;
  dispose: () => void;
}

export interface TuxSoldierRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftFoot: THREE.Group;
  rightFoot: THREE.Group;
  leftFlipper: THREE.Group;
  rightFlipper: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  weaponPivot: THREE.Group;
  muzzleFlash: THREE.Sprite;
  muzzleWorldPos: THREE.Vector3;
  muzzleTimer: number;
  walkCycle: number;
  idlePhase: number;
  reloadPhase: number;
  recoilKick: number;
  flinchTimer: number;
  flinchSide: number;
  deathProgress: number;
  deathRollDir: number;
  deathFallSign: number;
  setPose: (
    dt: number,
    moveSpeed: number,
    crouching: boolean,
    aimPitch: number,
    alive: boolean,
    lodFar: boolean,
    reloading?: boolean
  ) => void;
  triggerMuzzleFlash: () => void;
  triggerFlinch: () => void;
  setCastShadow: (enabled: boolean) => void;
  getWorldMuzzlePos: (out: THREE.Vector3) => THREE.Vector3;
}

/**
 * Sculpts a natural, expressive golden-orange Tux upper & lower beak
 * with a gently arched bridge, soft tapered tip, and subtle smile corners.
 */
function buildSculptedTuxBeak(upper: boolean): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 16, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    if (upper) {
      // Natural penguin bill: clean cheek base tapering smoothly to a rounded tip at +Z
      const fwd = Math.max(0, z);
      const widthTaper = 1.0 - Math.pow(fwd, 0.9) * 0.52;
      x *= 0.108 * widthTaper;
      if (y < 0) {
        y *= 0.022;
      } else {
        // Gentle dorsal ridge curving down toward tip
        y *= 0.052 * (1.0 - fwd * 0.34);
      }
      // Subtle upturned smile corners near cheeks
      const cheekFactor = Math.min(1, Math.abs(x) / 0.095);
      y += cheekFactor * cheekFactor * 0.01 * (1 - fwd * 0.72);
      // Slight downward hook at the very tip
      y -= fwd * fwd * 0.013;
      z *= 0.128;
      if (z < 0) z *= 0.42;
    } else {
      // Soft lower mandible tucked cleanly underneath
      const fwd = Math.max(0, z);
      const widthTaper = 1.0 - Math.pow(fwd, 0.9) * 0.54;
      x *= 0.088 * widthTaper;
      y *= y < 0 ? 0.03 : 0.014;
      const cheekFactor = Math.min(1, Math.abs(x) / 0.08);
      y += cheekFactor * cheekFactor * 0.008;
      z *= 0.104;
      if (z < 0) z *= 0.4;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpts the iconic plump 3-toed webbed golden-orange Tux foot with concave webbing membranes.
 * Lies flat on XZ plane with heel near z = -0.055 and fanned toes extending toward +Z.
 */
function buildWebbedTuxFootGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.06);
  s.bezierCurveTo(0.072, -0.06, 0.112, 0.015, 0.146, 0.112);
  s.bezierCurveTo(0.162, 0.158, 0.136, 0.198, 0.094, 0.188);
  s.bezierCurveTo(0.068, 0.176, 0.058, 0.166, 0.045, 0.198);
  s.bezierCurveTo(0.032, 0.228, -0.032, 0.228, -0.045, 0.198);
  s.bezierCurveTo(-0.058, 0.166, -0.068, 0.176, -0.094, 0.188);
  s.bezierCurveTo(-0.136, 0.198, -0.162, 0.158, -0.146, 0.112);
  s.bezierCurveTo(-0.112, 0.015, -0.072, -0.06, 0, -0.06);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.048, 0.022);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Single source of truth for the athletic, naturally rounded Tux torso silhouette [y, radius].
 */
const TORSO_PROFILE_PTS: ReadonlyArray<[number, number]> = [
  [0.0, 0.0],
  [0.02, 0.21],
  [0.09, 0.33],
  [0.23, 0.395],
  [0.39, 0.405],
  [0.56, 0.38],
  [0.72, 0.335],
  [0.86, 0.285],
  [0.98, 0.242],
  [1.05, 0.195],
  [1.08, 0.0],
];

/**
 * Computes the exact horizontal radius of the sculpted Tux torso lathe at local height y in [0, 1.08].
 */
function sampleTorsoRadius(y: number): number {
  if (y <= TORSO_PROFILE_PTS[0][0]) return TORSO_PROFILE_PTS[0][1];
  for (let i = 1; i < TORSO_PROFILE_PTS.length; i++) {
    if (y <= TORSO_PROFILE_PTS[i][0]) {
      const t = (y - TORSO_PROFILE_PTS[i - 1][0]) / (TORSO_PROFILE_PTS[i][0] - TORSO_PROFILE_PTS[i - 1][0]);
      return TORSO_PROFILE_PTS[i - 1][1] + (TORSO_PROFILE_PTS[i][1] - TORSO_PROFILE_PTS[i - 1][1]) * t;
    }
  }
  return 0;
}

/**
 * Sculpts a smooth teardrop white Tux belly shell facing +Z (front) that conforms
 * tightly to the black torso contour — flush at the edges so it blends like natural plumage!
 */
function buildTuxBellyGeo(): THREE.BufferGeometry {
  const rows = 20;
  const cols = 18;
  const yMin = 0.06;
  const yMax = 0.96;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const y = yMin + v * (yMax - yMin);
    const baseR = sampleTorsoRadius(y);
    const halfAngle = Math.sin(Math.pow(v, 0.76) * Math.PI) * 0.9;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const norm = u * 2 - 1;
      const ang = norm * halfAngle;
      // Subtle organic lift (+0.007 at center, tapering flush into torso at perimeter)
      const edgeFade = Math.cos(norm * Math.PI * 0.5) * Math.sin(v * Math.PI);
      const rad = baseR + 0.008 * Math.pow(Math.max(0, edgeFade), 0.7) - 0.001;
      const x = Math.sin(ang) * rad;
      const z = Math.cos(ang) * rad;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;
      indices.push(a, b, e);
      indices.push(a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpts a contoured, body-hugging ballistic plate carrier shell that wraps smoothly
 * around Tux's upper chest curvature with beveled edges instead of a flat floating box.
 */
function buildCurvedChestPlateGeo(
  yMin = 0.62,
  yMax = 0.87,
  halfAngle = 0.5,
  radialOffset = 0.006,
  thickness = 0.024
): THREE.BufferGeometry {
  const rows = 8;
  const cols = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const gridCount = (rows + 1) * (cols + 1);
  // Layer 0: outer surface, Layer 1: inner surface
  for (let layer = 0; layer < 2; layer++) {
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const y = yMin + v * (yMax - yMin);
      const baseR = sampleTorsoRadius(y);
      // Taper slightly narrower at upper collar for classic plate-carrier silhouette
      const rowAngle = halfAngle * (1.0 - v * 0.18);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const norm = u * 2 - 1;
        const ang = norm * rowAngle;
        const edgeBevel =
          layer === 0
            ? Math.sin(Math.min(1, Math.min(u, 1 - u) * 5.0) * Math.PI * 0.5) *
              Math.sin(Math.min(1, Math.min(v, 1 - v) * 4.5) * Math.PI * 0.5)
            : 0;
        const rad = baseR + radialOffset + (layer === 0 ? thickness * (0.45 + 0.55 * edgeBevel) : 0);
        positions.push(Math.sin(ang) * rad, y, Math.cos(ang) * rad);
        uvs.push(u, v);
      }
    }
  }

  // Front face (outward +Z)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;
      indices.push(a, b, e, a, e, d);
    }
  }
  // Back face (inward)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = gridCount + r * (cols + 1) + c;
      const b = a + 1;
      const d = gridCount + (r + 1) * (cols + 1) + c;
      const e = d + 1;
      indices.push(a, e, b, a, d, e);
    }
  }
  // Side rims (bottom, top, left, right)
  for (let c = 0; c < cols; c++) {
    const ob0 = c;
    const ob1 = c + 1;
    const ib0 = gridCount + c;
    const ib1 = gridCount + c + 1;
    indices.push(ob0, ib1, ob1, ob0, ib0, ib1);

    const ot0 = rows * (cols + 1) + c;
    const ot1 = ot0 + 1;
    const it0 = gridCount + ot0;
    const it1 = gridCount + ot1;
    indices.push(ot0, ot1, it1, ot0, it1, it0);
  }
  for (let r = 0; r < rows; r++) {
    const ol0 = r * (cols + 1);
    const ol1 = (r + 1) * (cols + 1);
    const il0 = gridCount + ol0;
    const il1 = gridCount + ol1;
    indices.push(ol0, ol1, il1, ol0, il1, il0);

    const or0 = r * (cols + 1) + cols;
    const or1 = (r + 1) * (cols + 1) + cols;
    const ir0 = gridCount + or0;
    const ir1 = gridCount + or1;
    indices.push(or0, ir1, or1, or0, ir0, ir1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpts a curved penguin flipper segment (smooth organic wing profile with rounded joint cap).
 */
function buildFlipperSegmentGeo(length: number, radiusX: number, radiusZ: number, curveZ: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 12, 9);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (1 - y) * 0.5; // 0 at top joint -> 1 at tip
    const taper = 1.0 - t * 0.28;
    // Slight upward overlap (+0.025) at top cap so shoulder/elbow joints never show gaps when bent
    const ny = 0.025 - t * (length + 0.025);
    const nx = x * radiusX * taper;
    const nz = z * radiusZ * taper + Math.sin(t * Math.PI) * curveZ;
    pos.setXYZ(i, nx, ny, nz);
  }
  geo.computeVertexNormals();
  return geo;
}

function createContactShadowFallbackTex(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - d, 1.8) * 145;
      const idx = (y * size + x) * 4;
      data[idx] = 10;
      data[idx + 1] = 16;
      data[idx + 2] = 26;
      data[idx + 3] = Math.round(a);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

export function createTuxAssetCache(textures: TextureLibrary, assets?: AssetBank): TuxAssetCache {
  // Athletic, naturally rounded 3D Tux torso (28 radial segments for silky curves)
  const torsoProfile = TORSO_PROFILE_PTS.map(([y, r]) => new THREE.Vector2(r, y));
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 28);

  // Seamless Tux head dome flowing continuously out of the upper torso neck slope
  const headProfile = [
    new THREE.Vector2(0.0, -0.05),
    new THREE.Vector2(0.228, -0.03),
    new THREE.Vector2(0.252, 0.05),
    new THREE.Vector2(0.256, 0.15),
    new THREE.Vector2(0.246, 0.25),
    new THREE.Vector2(0.218, 0.345),
    new THREE.Vector2(0.168, 0.42),
    new THREE.Vector2(0.092, 0.468),
    new THREE.Vector2(0.0, 0.485),
  ];
  const headGeo = new THREE.LatheGeometry(headProfile, 26);
  headGeo.scale(0.98, 1.0, 1.03);

  // Iconic plump white teardrop belly curving seamlessly from under chin down between feet
  const bellyGeo = buildTuxBellyGeo();

  // Soft tapered penguin tail
  const tailGeo = new THREE.ConeGeometry(0.105, 0.25, 10);
  tailGeo.rotateX(-Math.PI * 0.66);

  // Natural expressive oval Tux eyes (inset smoothly into the face contour)
  const eyeSocketGeo = new THREE.SphereGeometry(0.066, 12, 8);
  eyeSocketGeo.scale(0.76, 1.12, 0.32);

  const eyeWhiteGeo = new THREE.SphereGeometry(0.061, 12, 8);
  eyeWhiteGeo.scale(0.74, 1.1, 0.36);

  const eyeIrisGeo = new THREE.SphereGeometry(0.039, 10, 8);
  eyeIrisGeo.scale(0.74, 1.05, 0.34);

  const eyePupilGeo = new THREE.SphereGeometry(0.031, 9, 7);
  eyePupilGeo.scale(0.74, 1.04, 0.36);

  const eyeGlintGeo = new THREE.SphereGeometry(0.011, 6, 5);
  const eyeGlintSmallGeo = new THREE.SphereGeometry(0.006, 5, 4);

  // Subtle curved brow ridge for focused tactical expression
  const browGeo = new THREE.CapsuleGeometry(0.01, 0.048, 3, 6);
  browGeo.rotateZ(Math.PI / 2);

  // Sculpted smiling Tux beak + nostril dimples
  const beakUpperGeo = buildSculptedTuxBeak(true);
  const beakLowerGeo = buildSculptedTuxBeak(false);
  const nostrilGeo = new THREE.SphereGeometry(0.007, 5, 4);

  // Sculpted 3-toed webbed golden-orange Tux feet + feathered ankle joints
  const webbedFootGeo = buildWebbedTuxFootGeo();
  const footAnkleGeo = new THREE.CylinderGeometry(0.078, 0.068, 0.16, 10);
  footAnkleGeo.translate(0, 0.115, -0.01);
  const ankleStrapGeo = new THREE.CylinderGeometry(0.074, 0.072, 0.032, 10);
  ankleStrapGeo.translate(0, 0.095, -0.01);

  // Articulated 2-segment Tux Flippers (Upper Wing + Lower Forearm + Tactical Glove)
  const upperFlipperGeo = buildFlipperSegmentGeo(0.285, 0.064, 0.105, 0.016);
  const lowerFlipperGeo = buildFlipperSegmentGeo(0.285, 0.05, 0.088, 0.02);
  const gloveCuffGeo = new THREE.CylinderGeometry(0.052, 0.06, 0.046, 10);
  const glovePalmGeo = new THREE.BoxGeometry(0.064, 0.082, 0.076);
  const gloveThumbGeo = new THREE.CapsuleGeometry(0.014, 0.034, 3, 5);

  // Body-Conforming Modular Tactical Rig (curved plate carrier + flush waist belt + rear pack)
  const chestPlateGeo = buildCurvedChestPlateGeo(0.62, 0.86, 0.48, 0.005, 0.022);
  const chestStripGeo = buildCurvedChestPlateGeo(0.815, 0.845, 0.34, 0.027, 0.008);
  const harnessStrapGeo = new THREE.BoxGeometry(0.056, 0.21, 0.24);
  const collarRingGeo = new THREE.TorusGeometry(0.244, 0.017, 6, 20);
  collarRingGeo.rotateX(Math.PI / 2);
  const beltRadius = sampleTorsoRadius(0.34) + 0.007;
  const beltGeo = new THREE.CylinderGeometry(beltRadius - 0.003, beltRadius + 0.004, 0.068, 24, 1, true);
  const beltBuckleGeo = new THREE.BoxGeometry(0.088, 0.06, 0.028);
  const pouchGeo = new THREE.BoxGeometry(0.068, 0.105, 0.042);
  const sidePouchGeo = new THREE.BoxGeometry(0.046, 0.105, 0.105);
  const backpackGeo = new THREE.BoxGeometry(0.32, 0.4, 0.16);
  const packTrimGeo = new THREE.BoxGeometry(0.34, 0.06, 0.17);
  const radioGeo = new THREE.BoxGeometry(0.068, 0.14, 0.052);
  const antennaGeo = new THREE.CylinderGeometry(0.006, 0.01, 0.56, 6);
  const shoulderPadGeo = new THREE.SphereGeometry(0.125, 10, 7);
  shoulderPadGeo.scale(0.82, 0.9, 1.12);
  const contactShadowGeo = new THREE.PlaneGeometry(0.96, 0.96);
  contactShadowGeo.rotateX(-Math.PI / 2);
  const chestMagGeo = new THREE.BoxGeometry(0.054, 0.095, 0.032);
  const chemLightGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.082, 5);
  const holsterGeo = new THREE.BoxGeometry(0.054, 0.13, 0.09);
  const packRollGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.31, 8);
  packRollGeo.rotateZ(Math.PI / 2);
  const packStrapGeo = new THREE.BoxGeometry(0.032, 0.41, 0.18);
  const helmetBatteryGeo = new THREE.BoxGeometry(0.115, 0.062, 0.048);
  const chinStrapGeo = new THREE.TorusGeometry(0.242, 0.009, 4, 12, Math.PI * 0.92);
  chinStrapGeo.rotateY(Math.PI * 0.5);
  const wLaserGeo = new THREE.BoxGeometry(0.028, 0.026, 0.105);
  const wLensGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.012, 6);
  wLensGeo.rotateX(Math.PI / 2);

  // Class-Specific Tactical Headgear tailored snugly to Tux's crown
  const helmetDomeGeo = new THREE.SphereGeometry(0.264, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
  helmetDomeGeo.scale(0.98, 0.94, 1.04);
  const helmetBrimGeo = new THREE.CylinderGeometry(0.258, 0.274, 0.048, 18, 1, true);
  const helmetRailGeo = new THREE.BoxGeometry(0.024, 0.044, 0.16);
  const nvgMountGeo = new THREE.BoxGeometry(0.068, 0.05, 0.046);
  const nvgTubeGeo = new THREE.CylinderGeometry(0.019, 0.022, 0.092, 8);
  nvgTubeGeo.rotateX(Math.PI / 2);
  const visorGeo = new THREE.BoxGeometry(0.28, 0.064, 0.09);
  const heavyVisorGeo = new THREE.CylinderGeometry(0.272, 0.278, 0.12, 16, 1, true, -Math.PI * 0.34, Math.PI * 0.68);
  const capBrimGeo = new THREE.BoxGeometry(0.24, 0.022, 0.19);
  const earcupGeo = new THREE.CylinderGeometry(0.064, 0.064, 0.044, 10);
  earcupGeo.rotateZ(Math.PI / 2);
  const micArmGeo = new THREE.BoxGeometry(0.012, 0.012, 0.14);
  const reconHoodGeo = new THREE.ConeGeometry(0.295, 0.21, 18);
  const monocleGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.075, 10);
  monocleGeo.rotateX(Math.PI / 2);

  // Class-Specific Individuality Props (BF2 Silhouettes: Medic Cross, 40mm Grenades, Goggles, Recon Mantle!)
  const crossVGeo = new THREE.BoxGeometry(0.036, 0.115, 0.022);
  const crossHGeo = new THREE.BoxGeometry(0.115, 0.036, 0.022);
  const medicBandGeo = new THREE.CylinderGeometry(0.28, 0.292, 0.068, 18, 1, true);
  const medicArmbandGeo = new THREE.CylinderGeometry(0.072, 0.076, 0.052, 10);
  const heRoundGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.082, 8);
  const goggleLensGeo = new THREE.BoxGeometry(0.086, 0.048, 0.032);
  const reconCloakGeo = new THREE.CylinderGeometry(0.29, 0.44, 0.42, 14, 1, true, Math.PI * 0.55, Math.PI * 0.9);

  // Detailed Third-Person Weapon Component Geometries (shared across all bots for low draw cost!)
  const wReceiverGeo = new THREE.BoxGeometry(0.074, 0.11, 0.38);
  const wHandguardGeo = new THREE.BoxGeometry(0.072, 0.082, 0.24);
  const wBarrelGeo = new THREE.CylinderGeometry(0.017, 0.02, 0.44, 8);
  wBarrelGeo.rotateX(Math.PI / 2);
  const wSuppressorGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.26, 10);
  wSuppressorGeo.rotateX(Math.PI / 2);
  const wBrakeGeo = new THREE.BoxGeometry(0.048, 0.044, 0.095);
  const wMagStraightGeo = new THREE.BoxGeometry(0.046, 0.22, 0.064);
  const wMagCurveA = new THREE.BoxGeometry(0.048, 0.125, 0.076);
  const wMagCurveB = new THREE.BoxGeometry(0.046, 0.125, 0.074);
  const wStockGeo = new THREE.BoxGeometry(0.056, 0.105, 0.24);
  const wStockBarGeo = new THREE.BoxGeometry(0.024, 0.024, 0.24);
  const wGripGeo = new THREE.BoxGeometry(0.044, 0.12, 0.056);
  const wScopeTubeGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.32, 10);
  wScopeTubeGeo.rotateX(Math.PI / 2);
  const wScopeBellGeo = new THREE.CylinderGeometry(0.036, 0.026, 0.095, 10);
  wScopeBellGeo.rotateX(Math.PI / 2);
  const wHoloGeo = new THREE.BoxGeometry(0.058, 0.058, 0.09);
  const wBoxMagGeo = new THREE.BoxGeometry(0.155, 0.16, 0.145);
  const wBeltGeo = new THREE.BoxGeometry(0.09, 0.048, 0.045);
  const wHeatshieldGeo = new THREE.BoxGeometry(0.078, 0.058, 0.34);
  const wBipodLegGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.26, 6);
  wBipodLegGeo.rotateX(Math.PI / 2);
  const wPistolSlideGeo = new THREE.BoxGeometry(0.046, 0.052, 0.25);

  const geos: Record<string, THREE.BufferGeometry> = {
    torsoGeo,
    headGeo,
    bellyGeo,
    tailGeo,
    eyeSocketGeo,
    eyeWhiteGeo,
    eyeIrisGeo,
    eyePupilGeo,
    eyeGlintGeo,
    eyeGlintSmallGeo,
    browGeo,
    beakUpperGeo,
    beakLowerGeo,
    nostrilGeo,
    webbedFootGeo,
    footAnkleGeo,
    ankleStrapGeo,
    upperFlipperGeo,
    lowerFlipperGeo,
    gloveCuffGeo,
    glovePalmGeo,
    gloveThumbGeo,
    chestPlateGeo,
    chestStripGeo,
    harnessStrapGeo,
    collarRingGeo,
    beltGeo,
    beltBuckleGeo,
    pouchGeo,
    sidePouchGeo,
    backpackGeo,
    packTrimGeo,
    radioGeo,
    antennaGeo,
    shoulderPadGeo,
    contactShadowGeo,
    chestMagGeo,
    chemLightGeo,
    holsterGeo,
    packRollGeo,
    packStrapGeo,
    helmetBatteryGeo,
    chinStrapGeo,
    wLaserGeo,
    wLensGeo,
    helmetDomeGeo,
    helmetBrimGeo,
    helmetRailGeo,
    nvgMountGeo,
    nvgTubeGeo,
    visorGeo,
    heavyVisorGeo,
    capBrimGeo,
    earcupGeo,
    micArmGeo,
    reconHoodGeo,
    monocleGeo,
    crossVGeo,
    crossHGeo,
    medicBandGeo,
    medicArmbandGeo,
    heRoundGeo,
    goggleLensGeo,
    reconCloakGeo,
    wReceiverGeo,
    wHandguardGeo,
    wBarrelGeo,
    wSuppressorGeo,
    wBrakeGeo,
    wMagStraightGeo,
    wMagCurveA,
    wMagCurveB,
    wStockGeo,
    wStockBarGeo,
    wGripGeo,
    wScopeTubeGeo,
    wScopeBellGeo,
    wHoloGeo,
    wBoxMagGeo,
    wBeltGeo,
    wHeatshieldGeo,
    wBipodLegGeo,
    wPistolSlideGeo,
  };

  const ownContactShadowTex = textures.contactShadow ? null : createContactShadowFallbackTex();

  const muzzleSpriteMat = new THREE.SpriteMaterial({
    map: textures.muzzleFlash,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });

  // 3-tier PBR vertex-colored materials so feathers look softly matte, beaks/helmets satin, and eyes wet-glossy!
  const vertexMatteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.56,
  });
  const vertexPhongMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.08,
    envMapIntensity: 0.9,
  });
  const vertexGlossMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.14,
    metalness: 0.06,
    envMapIntensity: 1.35,
  });
  const vertexBasicMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
  });
  const mergedParts = new Map<string, CachedMergedPart[]>();
  const weaponMuzzles = new Map<WeaponId, number>();

  const fabricPbr = textures.pbr?.tactical_fabric;
  const armorPbr = textures.pbr?.armor_steel;
  const woodPbr = textures.pbr?.wood_planks;

  // Physically-based 3D Tux plumage (matte), glossy eyes, satin beak/feet, tactical fabrics & metallic firearms!
  const mats: Record<string, THREE.Material> = {
    featherBlack: new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
    bellyWhite: new THREE.MeshStandardMaterial({
      color: 0xf0f3f7,
      roughness: 0.86,
      metalness: 0.01,
      envMapIntensity: 0.48,
    }),
    contactShadowMat: new THREE.MeshBasicMaterial({
      map: textures.contactShadow ?? ownContactShadowTex!,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    eyeSocket: new THREE.MeshStandardMaterial({ color: 0x0e1218, roughness: 0.78, metalness: 0.02 }),
    eyeWhite: new THREE.MeshStandardMaterial({ color: 0xfbfdff, roughness: 0.14, metalness: 0.02 }),
    eyeIrisBlue: new THREE.MeshStandardMaterial({ color: 0x1c3a63, roughness: 0.12, metalness: 0.08 }),
    eyeIrisRed: new THREE.MeshStandardMaterial({ color: 0x521a24, roughness: 0.12, metalness: 0.08 }),
    eyePupil: new THREE.MeshStandardMaterial({ color: 0x070a0f, roughness: 0.08, metalness: 0.08 }),
    eyeGlint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    beakOrange: new THREE.MeshStandardMaterial({
      color: 0xf29f27,
      roughness: 0.4,
      metalness: 0.04,
      envMapIntensity: 0.88,
    }),
    beakLowerOrange: new THREE.MeshStandardMaterial({
      color: 0xdc881a,
      roughness: 0.44,
      metalness: 0.04,
    }),
    beakNostril: new THREE.MeshStandardMaterial({ color: 0x8d4a08, roughness: 0.75, metalness: 0.0 }),
    footOrange: new THREE.MeshStandardMaterial({
      color: 0xee9a26,
      roughness: 0.46,
      metalness: 0.03,
    }),
    vestBlue: new THREE.MeshStandardMaterial({
      map: textures.vestBlue,
      normalMap: fabricPbr?.nor ?? null,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.72,
    }),
    vestRed: new THREE.MeshStandardMaterial({
      map: textures.vestRed,
      normalMap: fabricPbr?.nor ?? null,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.72,
    }),
    gearDark: new THREE.MeshStandardMaterial({ color: 0x222935, roughness: 0.76, metalness: 0.08 }),
    gearMid: new THREE.MeshStandardMaterial({ color: 0x3b485a, roughness: 0.48, metalness: 0.24 }),
    gloveMat: new THREE.MeshStandardMaterial({ color: 0x232d3b, roughness: 0.8, metalness: 0.05 }),
    helmetBlue: new THREE.MeshStandardMaterial({
      color: 0x204e7a,
      normalMap: armorPbr?.nor ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.48,
      metalness: 0.22,
      envMapIntensity: 0.92,
    }),
    helmetRed: new THREE.MeshStandardMaterial({
      color: 0x7c222c,
      normalMap: armorPbr?.nor ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.48,
      metalness: 0.22,
      envMapIntensity: 0.92,
    }),
    visorBlue: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 1.55,
      roughness: 0.22,
      metalness: 0.1,
    }),
    visorRed: new THREE.MeshStandardMaterial({
      color: 0xff4757,
      emissive: new THREE.Color(0xff4757),
      emissiveIntensity: 1.55,
      roughness: 0.22,
      metalness: 0.1,
    }),
    visorGlass: new THREE.MeshStandardMaterial({
      color: 0x142c44,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.74,
      envMapIntensity: 1.6,
    }),
    nvgGlow: new THREE.MeshStandardMaterial({
      color: 0x34f5a8,
      emissive: new THREE.Color(0x34f5a8),
      emissiveIntensity: 2.25,
      roughness: 0.18,
      metalness: 0.05,
    }),
    medicWhite: new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.44, metalness: 0.04 }),
    medicRed: new THREE.MeshStandardMaterial({
      color: 0xef233c,
      emissive: new THREE.Color(0xd91c34),
      emissiveIntensity: 0.65,
      roughness: 0.38,
      metalness: 0.05,
    }),
    engineerHazard: new THREE.MeshStandardMaterial({
      map: textures.hazardStripe,
      roughness: 0.68,
      metalness: 0.12,
    }),
    goggleAmber: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: new THREE.Color(0xd97706),
      emissiveIntensity: 0.55,
      roughness: 0.12,
      metalness: 0.35,
      envMapIntensity: 1.5,
    }),
    reconCamo: new THREE.MeshStandardMaterial({
      color: 0x3d4f43,
      roughness: 0.88,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    gunMetal: new THREE.MeshStandardMaterial({
      color: 0x262f3b,
      roughness: 0.34,
      metalness: 0.82,
      envMapIntensity: 1.25,
    }),
    gunSteel: new THREE.MeshStandardMaterial({
      color: 0x627080,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.35,
    }),
    gunAccent: new THREE.MeshStandardMaterial({ color: 0x3d4754, roughness: 0.55, metalness: 0.35 }),
    gunWood: new THREE.MeshStandardMaterial({
      map: textures.gunWood,
      normalMap: woodPbr?.nor ?? null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.58,
      metalness: 0.04,
    }),
    gunBakelite: new THREE.MeshStandardMaterial({ color: 0x9c4623, roughness: 0.38, metalness: 0.06 }),
    gunOlive: new THREE.MeshStandardMaterial({ color: 0x3e523f, roughness: 0.64, metalness: 0.12 }),
    gunTan: new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 0.68, metalness: 0.08 }),
    gunArctic: new THREE.MeshStandardMaterial({ color: 0xe2ebf3, roughness: 0.35, metalness: 0.18 }),
    gunBrass: new THREE.MeshStandardMaterial({
      color: 0xe0b446,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.35,
    }),
    gunRedShell: new THREE.MeshStandardMaterial({ color: 0xc22b2b, roughness: 0.42, metalness: 0.08 }),
    muzzleSprite: muzzleSpriteMat,
  };

  return {
    geos,
    mats,
    muzzleSpriteMat,
    vertexPhongMat,
    vertexMatteMat,
    vertexGlossMat,
    vertexBasicMat,
    mergedParts,
    weaponMuzzles,
    assets,
    dispose: () => {
      if (ownContactShadowTex) ownContactShadowTex.dispose();
      vertexPhongMat.dispose();
      vertexMatteMat.dispose();
      vertexGlossMat.dispose();
      vertexBasicMat.dispose();
      for (const list of mergedParts.values()) {
        for (const p of list) p.geo.dispose();
      }
      mergedParts.clear();
      weaponMuzzles.clear();
      for (const g of Object.values(geos)) g.dispose();
      for (const m of Object.values(mats)) m.dispose();
    },
  };
}

function attachCachedGearGlb(
  cache: TuxAssetCache,
  modelId: ModelAssetId,
  parent: THREE.Group,
  targetW: number,
  targetH: number,
  targetD: number,
  pos: [number, number, number],
  rot: [number, number, number],
  castShadow: boolean,
  shadowMeshes: THREE.Mesh[],
  tintHex?: number
): boolean {
  const loaded = cache.assets?.getModel(modelId);
  if (!loaded || loaded.parts.length === 0) return false;

  const holder = new THREE.Group();
  holder.position.set(pos[0], pos[1], pos[2]);
  holder.rotation.set(rot[0], rot[1], rot[2]);

  const sx = targetW / Math.max(0.001, loaded.dims.x);
  const sy = targetH / Math.max(0.001, loaded.dims.y);
  const sz = targetD / Math.max(0.001, loaded.dims.z);
  holder.scale.set(sx, sy, sz);

  for (let pi = 0; pi < loaded.parts.length; pi++) {
    const part = loaded.parts[pi];
    let mat: THREE.Material = part.material;
    if (tintHex !== undefined) {
      const mKey = `glbGear:${modelId}:${pi}:${tintHex}`;
      let cached = cache.mats[mKey];
      if (!cached) {
        const cloned = part.material.clone();
        cloned.color.multiply(new THREE.Color(tintHex));
        cloned.envMapIntensity = 0.92;
        cache.mats[mKey] = cloned;
        cached = cloned;
      }
      mat = cached;
    }
    const mesh = new THREE.Mesh(part.geometry, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    if (castShadow) shadowMeshes.push(mesh);
    holder.add(mesh);
  }

  parent.add(holder);
  return true;
}

/**
 * Collapses a temporary group of sub-meshes into minimal vertex-colored & per-texture merged meshes,
 * cached in TuxAssetCache so 20+ Tux soldiers share identical GPU buffers with ~11 draw calls per soldier!
 */
function bakeAndAttachCachedGroup(
  cache: TuxAssetCache,
  key: string,
  target: THREE.Group,
  castShadow: boolean,
  shadowMeshes: THREE.Mesh[],
  buildInto: (tmp: THREE.Group) => void
): void {
  let parts = cache.mergedParts.get(key);
  if (!parts) {
    const tmp = new THREE.Group();
    buildInto(tmp);
    tmp.updateMatrixWorld(true);

    const matteBuckets: THREE.BufferGeometry[] = [];
    const matteShadowBuckets: THREE.BufferGeometry[] = [];
    const satinBuckets: THREE.BufferGeometry[] = [];
    const satinShadowBuckets: THREE.BufferGeometry[] = [];
    const glossBuckets: THREE.BufferGeometry[] = [];
    const basicBuckets: THREE.BufferGeometry[] = [];
    const specialBuckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; shadow: boolean }>();

    const normalizeGeo = (mesh: THREE.Mesh, withVertexColor: boolean): THREE.BufferGeometry => {
      const cloned = mesh.geometry.clone();
      const g = cloned.index ? cloned.toNonIndexed() : cloned;
      if (g !== cloned) cloned.dispose();
      g.applyMatrix4(mesh.matrixWorld);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv' && attr !== 'color') {
          g.deleteAttribute(attr);
        }
      }
      if (withVertexColor) {
        const col = (mesh.material as THREE.MeshPhongMaterial).color ?? new THREE.Color(0xffffff);
        const count = g.attributes.position.count;
        const arr = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          arr[i * 3] = col.r;
          arr[i * 3 + 1] = col.g;
          arr[i * 3 + 2] = col.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      } else if (g.attributes.color) {
        g.deleteAttribute('color');
      }
      return g;
    };

    for (let i = 0; i < tmp.children.length; i++) {
      const child = tmp.children[i] as THREE.Mesh;
      if (!child.isMesh) continue;
      const mat = child.material as THREE.MeshStandardMaterial & THREE.MeshBasicMaterial;
      const isEmissive = typeof mat.emissiveIntensity === 'number' && mat.emissiveIntensity > 0 && mat.emissive && (mat.emissive.r > 0 || mat.emissive.g > 0 || mat.emissive.b > 0);
      const isMetallic = typeof mat.metalness === 'number' && mat.metalness >= 0.55;
      const isSpecial = Boolean(mat.map) || mat.transparent || mat.side !== THREE.FrontSide || isEmissive || isMetallic;
      if (isSpecial) {
        let bucket = specialBuckets.get(mat);
        if (!bucket) {
          bucket = { geos: [], shadow: false };
          specialBuckets.set(mat, bucket);
        }
        bucket.geos.push(normalizeGeo(child, false));
        if (child.userData.castsShadow) bucket.shadow = true;
      } else if (mat.type === 'MeshBasicMaterial') {
        basicBuckets.push(normalizeGeo(child, true));
      } else {
        const r = typeof mat.roughness === 'number' ? mat.roughness : 0.5;
        if (r <= 0.22) {
          glossBuckets.push(normalizeGeo(child, true));
        } else if (r >= 0.68) {
          if (child.userData.castsShadow) {
            matteShadowBuckets.push(normalizeGeo(child, true));
          } else {
            matteBuckets.push(normalizeGeo(child, true));
          }
        } else {
          if (child.userData.castsShadow) {
            satinShadowBuckets.push(normalizeGeo(child, true));
          } else {
            satinBuckets.push(normalizeGeo(child, true));
          }
        }
      }
    }

    parts = [];
    if (matteShadowBuckets.length > 0 || matteBuckets.length > 0) {
      const allMatte = [...matteShadowBuckets, ...matteBuckets];
      const merged = mergeGeometries(allMatte, false);
      for (const g of allMatte) g.dispose();
      if (merged) {
        parts.push({ geo: merged, mat: cache.vertexMatteMat, castShadow: matteShadowBuckets.length > 0 });
      }
    }
    if (satinShadowBuckets.length > 0 || satinBuckets.length > 0) {
      const allSatin = [...satinShadowBuckets, ...satinBuckets];
      const merged = mergeGeometries(allSatin, false);
      for (const g of allSatin) g.dispose();
      if (merged) {
        parts.push({ geo: merged, mat: cache.vertexPhongMat, castShadow: satinShadowBuckets.length > 0 });
      }
    }
    if (glossBuckets.length > 0) {
      const merged = mergeGeometries(glossBuckets, false);
      for (const g of glossBuckets) g.dispose();
      if (merged) {
        parts.push({ geo: merged, mat: cache.vertexGlossMat, castShadow: false });
      }
    }
    if (basicBuckets.length > 0) {
      const merged = mergeGeometries(basicBuckets, false);
      for (const g of basicBuckets) g.dispose();
      if (merged) parts.push({ geo: merged, mat: cache.vertexBasicMat, castShadow: false });
    }
    for (const [mat, b] of specialBuckets.entries()) {
      const merged = mergeGeometries(b.geos, false);
      for (const g of b.geos) g.dispose();
      if (merged) parts.push({ geo: merged, mat, castShadow: b.shadow });
    }
    cache.mergedParts.set(key, parts);
  }

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const m = new THREE.Mesh(p.geo, p.mat);
    if (p.castShadow) {
      shadowMeshes.push(m);
      m.castShadow = castShadow;
    } else {
      m.castShadow = false;
    }
    m.receiveShadow = false;
    target.add(m);
  }
}

/**
 * Builds an authentic third-person weapon matching real-world firearm silhouettes.
 */
function buildThirdPersonWeapon(
  weaponPivot: THREE.Group,
  weaponId: WeaponId,
  cache: TuxAssetCache,
  castShadow: boolean
): number {
  const { geos, mats } = cache;
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = castShadow;
    m.receiveShadow = false;
    return m;
  };

  if (weaponId === 'ak_tux') {
    // AK-74: Stamped receiver, laminated wood handguard, gas tube, dual-chamber brake, curved bakelite mag, triangle stock
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.position.set(0, 0, 0.08);
    weaponPivot.add(rec);

    const wood = mk(geos.wHandguardGeo, mats.gunWood);
    wood.position.set(0, 0.005, 0.34);
    weaponPivot.add(wood);

    const gasTube = mk(geos.wBarrelGeo, mats.gunMetal);
    gasTube.scale.set(0.75, 0.75, 0.56);
    gasTube.position.set(0, 0.048, 0.36);
    weaponPivot.add(gasTube);

    const barrel = mk(geos.wBarrelGeo, mats.gunSteel);
    barrel.scale.set(0.95, 0.95, 1.05);
    barrel.position.set(0, 0.012, 0.52);
    weaponPivot.add(barrel);

    // Classic AK-74 long cylindrical brake
    const brake = mk(geos.wBrakeGeo, mats.gunSteel);
    brake.scale.set(0.82, 0.82, 1.15);
    brake.position.set(0, 0.012, 0.76);
    weaponPivot.add(brake);

    // AKS-74 side-folding skeleton triangle stock
    const stTop = mk(geos.wStockBarGeo, mats.gunMetal);
    stTop.position.set(0, 0.025, -0.2);
    const stBot = mk(geos.wStockBarGeo, mats.gunMetal);
    stBot.position.set(0, -0.028, -0.2);
    stBot.rotation.x = 0.24;
    const butt = mk(geos.wGripGeo, mats.gearDark);
    butt.scale.set(0.9, 0.85, 0.45);
    butt.position.set(0, -0.01, -0.32);
    weaponPivot.add(stTop, stBot, butt);

    // Pistol grip
    const grip = mk(geos.wGripGeo, mats.gunBakelite);
    grip.position.set(0, -0.095, -0.02);
    grip.rotation.x = -0.28;
    weaponPivot.add(grip);

    // Curved 5.45mm Bakelite magazine
    const magA = mk(geos.wMagCurveA, mats.gunBakelite);
    magA.position.set(0, -0.1, 0.16);
    magA.rotation.x = 0.14;
    const magB = mk(geos.wMagCurveB, mats.gunBakelite);
    magB.position.set(0, -0.205, 0.195);
    magB.rotation.x = 0.34;
    weaponPivot.add(magA, magB);

    const holo = mk(geos.wHoloGeo, mats.gearDark);
    holo.position.set(0, 0.088, 0.06);
    const lens = mk(geos.wLensGeo, mats.goggleAmber);
    lens.scale.set(0.75, 0.75, 1.0);
    lens.position.set(0, 0.088, 0.105);
    const laser = mk(geos.wLaserGeo, mats.gearMid);
    laser.position.set(0.044, 0.015, 0.34);
    weaponPivot.add(holo, lens, laser);
    return 0.84;
  }

  if (weaponId === 'mpx_bash') {
    // SIG MPX 9mm: Compact AR receiver, M-LOK handguard, suppressor, straight mag, telescoping PDW stock
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.scale.set(0.9, 0.94, 0.76);
    rec.position.set(0, 0, 0.06);
    weaponPivot.add(rec);

    const hg = mk(geos.wHandguardGeo, mats.gunAccent);
    hg.scale.set(0.86, 0.88, 0.76);
    hg.position.set(0, 0.008, 0.27);
    weaponPivot.add(hg);

    const supp = mk(geos.wSuppressorGeo, mats.gearDark);
    supp.position.set(0, 0.014, 0.48);
    weaponPivot.add(supp);

    // Telescoping dual rods + compact buttpad
    for (const side of [-0.032, 0.032]) {
      const rod = mk(geos.wStockBarGeo, mats.gunSteel);
      rod.scale.set(0.45, 0.45, 0.88);
      rod.position.set(side, 0.01, -0.17);
      weaponPivot.add(rod);
    }
    const pad = mk(geos.wGripGeo, mats.gearDark);
    pad.scale.set(1.05, 0.78, 0.42);
    pad.position.set(0, -0.005, -0.27);
    weaponPivot.add(pad);

    const grip = mk(geos.wGripGeo, mats.gearDark);
    grip.position.set(0, -0.09, -0.03);
    grip.rotation.x = -0.24;
    weaponPivot.add(grip);

    const mag = mk(geos.wMagStraightGeo, mats.gunAccent);
    mag.scale.set(0.82, 1.05, 0.85);
    mag.position.set(0, -0.14, 0.12);
    mag.rotation.x = 0.1;
    weaponPivot.add(mag);

    const reflex = mk(geos.wHoloGeo, mats.gearDark);
    reflex.scale.set(0.82, 0.72, 0.72);
    reflex.position.set(0, 0.08, 0.06);
    weaponPivot.add(reflex);
    return 0.64;
  }

  if (weaponId === 'spas_tux') {
    // Franchi SPAS-12: Heavy angular receiver, perforated heatshield, parallel mag tube, ribbed forend, folding hook stock
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.scale.set(1.05, 1.08, 0.94);
    rec.position.set(0, 0, 0.06);
    weaponPivot.add(rec);

    const hs = mk(geos.wHeatshieldGeo, mats.gunAccent);
    hs.position.set(0, 0.036, 0.37);
    weaponPivot.add(hs);

    const barrel = mk(geos.wBarrelGeo, mats.gunSteel);
    barrel.scale.set(1.25, 1.25, 1.2);
    barrel.position.set(0, 0.03, 0.48);
    weaponPivot.add(barrel);

    const tube = mk(geos.wBarrelGeo, mats.gearDark);
    tube.scale.set(1.1, 1.1, 1.02);
    tube.position.set(0, -0.018, 0.43);
    weaponPivot.add(tube);

    const pump = mk(geos.wHandguardGeo, mats.gearDark);
    pump.scale.set(1.16, 0.9, 0.84);
    pump.position.set(0, -0.022, 0.36);
    weaponPivot.add(pump);

    // Side saddle red shells
    for (let i = 0; i < 4; i++) {
      const sh = mk(geos.wStockBarGeo, mats.gunRedShell);
      sh.scale.set(0.55, 1.9, 0.08);
      sh.position.set(-0.045, 0.008, 0.01 + i * 0.032);
      weaponPivot.add(sh);
    }

    // Iconic folding SPAS-12 stock + rear hook
    const arm = mk(geos.wStockBarGeo, mats.gunMetal);
    arm.scale.set(1.2, 0.85, 1.15);
    arm.position.set(0, 0.015, -0.22);
    const hook = mk(geos.wGripGeo, mats.gunMetal);
    hook.scale.set(0.8, 0.9, 0.45);
    hook.position.set(0, -0.045, -0.34);
    hook.rotation.x = 0.45;
    weaponPivot.add(arm, hook);

    const grip = mk(geos.wGripGeo, mats.gearDark);
    grip.position.set(0, -0.095, -0.04);
    grip.rotation.x = -0.32;
    weaponPivot.add(grip);
    return 0.78;
  }

  if (weaponId === 'm249_krnl') {
    // FN M249 SAW: Boxy receiver + feed cover, perforated heatshield, carry handle, heavy barrel, bipod, 200rd olive box + brass belt
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.scale.set(1.36, 1.24, 1.16);
    rec.position.set(0, 0.01, 0.08);
    weaponPivot.add(rec);

    const hs = mk(geos.wHeatshieldGeo, mats.gunOlive);
    hs.scale.set(1.12, 1.25, 0.94);
    hs.position.set(0, 0.015, 0.41);
    weaponPivot.add(hs);

    const barrel = mk(geos.wBarrelGeo, mats.gunSteel);
    barrel.scale.set(1.2, 1.2, 1.32);
    barrel.position.set(0, 0.032, 0.56);
    weaponPivot.add(barrel);

    const brake = mk(geos.wBrakeGeo, mats.gearDark);
    brake.position.set(0, 0.032, 0.86);
    weaponPivot.add(brake);

    // Folded bipod legs
    for (const side of [-0.056, 0.056]) {
      const leg = mk(geos.wBipodLegGeo, mats.gunSteel);
      leg.position.set(side, -0.042, 0.45);
      weaponPivot.add(leg);
    }

    // Carry handle angled off top-right
    const handle = mk(geos.wStockBarGeo, mats.gearDark);
    handle.scale.set(0.8, 0.8, 0.7);
    handle.position.set(0.065, 0.095, 0.36);
    weaponPivot.add(handle);

    const stock = mk(geos.wStockGeo, mats.gearDark);
    stock.scale.set(1.2, 1.15, 1.12);
    stock.position.set(0, -0.015, -0.24);
    weaponPivot.add(stock);

    const grip = mk(geos.wGripGeo, mats.gearDark);
    grip.position.set(0, -0.1, -0.06);
    grip.rotation.x = -0.26;
    weaponPivot.add(grip);

    const boxMag = mk(geos.wBoxMagGeo, mats.gunOlive);
    boxMag.position.set(-0.025, -0.145, 0.14);
    weaponPivot.add(boxMag);

    const belt = mk(geos.wBeltGeo, mats.gunBrass);
    belt.position.set(-0.065, -0.02, 0.14);
    belt.rotation.z = 0.65;
    weaponPivot.add(belt);

    const holo = mk(geos.wHoloGeo, mats.gearDark);
    holo.scale.set(1.18, 1.05, 1.15);
    holo.position.set(0, 0.11, 0.06);
    weaponPivot.add(holo);
    return 0.94;
  }

  if (weaponId === 'awp_ice') {
    // Accuracy International AWM .338: Arctic white thumbhole chassis, heavy fluted barrel, dual-port brake, 34mm PM II scope
    const chassis = mk(geos.wReceiverGeo, mats.gunArctic);
    chassis.scale.set(0.95, 0.9, 1.24);
    chassis.position.set(0, -0.005, 0.15);
    weaponPivot.add(chassis);

    // Thumbhole buttstock (top bridge + lower bar + buttpad)
    const stTop = mk(geos.wStockBarGeo, mats.gunArctic);
    stTop.scale.set(2.2, 1.8, 1.1);
    stTop.position.set(0, 0.012, -0.19);
    const stBot = mk(geos.wStockBarGeo, mats.gunArctic);
    stBot.scale.set(2.0, 1.15, 0.95);
    stBot.position.set(0, -0.065, -0.2);
    const pad = mk(geos.wGripGeo, mats.gearDark);
    pad.scale.set(1.25, 1.02, 0.55);
    pad.position.set(0, -0.022, -0.32);
    weaponPivot.add(stTop, stBot, pad);

    const grip = mk(geos.wGripGeo, mats.gearDark);
    grip.position.set(0, -0.08, -0.07);
    grip.rotation.x = -0.24;
    weaponPivot.add(grip);

    const barrel = mk(geos.wBarrelGeo, mats.gunSteel);
    barrel.scale.set(1.12, 1.12, 1.62);
    barrel.position.set(0, 0.03, 0.6);
    weaponPivot.add(barrel);

    const brake = mk(geos.wBrakeGeo, mats.gearDark);
    brake.scale.set(1.15, 0.96, 1.18);
    brake.position.set(0, 0.03, 0.98);
    weaponPivot.add(brake);

    const mag = mk(geos.wMagStraightGeo, mats.gearDark);
    mag.scale.set(0.92, 0.62, 1.25);
    mag.position.set(0, -0.09, 0.12);
    weaponPivot.add(mag);

    for (const side of [-0.042, 0.042]) {
      const leg = mk(geos.wBipodLegGeo, mats.gearDark);
      leg.scale.set(0.9, 0.9, 0.92);
      leg.position.set(side, -0.045, 0.42);
      weaponPivot.add(leg);
    }

    // Large 34mm tactical scope + objective bell + glowing coated lens
    const scope = mk(geos.wScopeTubeGeo, mats.gunMetal);
    scope.position.set(0, 0.108, 0.12);
    const bell = mk(geos.wScopeBellGeo, mats.gunMetal);
    bell.position.set(0, 0.108, 0.3);
    const sLens = mk(geos.wLensGeo, mats.goggleAmber);
    sLens.scale.set(1.25, 1.25, 1.0);
    sLens.position.set(0, 0.108, 0.35);
    weaponPivot.add(scope, bell, sLens);
    return 1.06;
  }

  if (weaponId === 'm4_root') {
    // M4A1 SOPMOD Block II: AR receiver, tan quad-rail panels, A2 front sight, crane stock, tan PMAG, EOTech
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.scale.set(0.92, 0.94, 0.9);
    rec.position.set(0, 0, 0.08);
    weaponPivot.add(rec);

    const hg = mk(geos.wHandguardGeo, mats.gunTan);
    hg.scale.set(0.92, 0.88, 1.05);
    hg.position.set(0, 0.006, 0.34);
    weaponPivot.add(hg);

    const barrel = mk(geos.wBarrelGeo, mats.gunSteel);
    barrel.scale.set(0.9, 0.9, 0.96);
    barrel.position.set(0, 0.012, 0.56);
    weaponPivot.add(barrel);

    const stock = mk(geos.wStockGeo, mats.gunTan);
    stock.scale.set(0.95, 0.92, 1.0);
    stock.position.set(0, -0.008, -0.2);
    weaponPivot.add(stock);

    const grip = mk(geos.wGripGeo, mats.gearDark);
    grip.position.set(0, -0.09, -0.02);
    grip.rotation.x = -0.25;
    weaponPivot.add(grip);

    const mag = mk(geos.wMagStraightGeo, mats.gunTan);
    mag.scale.set(0.86, 0.98, 1.05);
    mag.position.set(0, -0.13, 0.15);
    mag.rotation.x = 0.15;
    weaponPivot.add(mag);

    const holo = mk(geos.wHoloGeo, mats.gearDark);
    holo.position.set(0, 0.082, 0.08);
    const peq = mk(geos.wLaserGeo, mats.gunTan);
    peq.position.set(0.042, 0.018, 0.36);
    weaponPivot.add(holo, peq);
    return 0.78;
  }

  if (weaponId === 'p90_gnu') {
    // FN P90 Bullpup PDW: Compact futuristic polymer shell, top horizontal magazine, elevated optic bridge
    const hull = mk(geos.wReceiverGeo, mats.gearDark);
    hull.scale.set(0.92, 1.12, 1.12);
    hull.position.set(0, -0.01, 0.06);
    weaponPivot.add(hull);

    const topMag = mk(geos.wHandguardGeo, mats.gunBrass);
    topMag.scale.set(0.75, 0.42, 1.12);
    topMag.position.set(0, 0.06, -0.02);
    weaponPivot.add(topMag);

    const bridge = mk(geos.wHoloGeo, mats.gunMetal);
    bridge.scale.set(0.9, 1.1, 1.45);
    bridge.position.set(0, 0.075, 0.2);
    weaponPivot.add(bridge);

    const muzzle = mk(geos.wBrakeGeo, mats.gunSteel);
    muzzle.scale.set(0.75, 0.72, 0.9);
    muzzle.position.set(0, 0.01, 0.34);
    weaponPivot.add(muzzle);
    return 0.44;
  }

  if (weaponId === 'saiga_dev') {
    // Saiga-12K: Heavy AK shotgun receiver, wide 12ga barrel + breacher choke, massive 10rd box mag
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.scale.set(1.08, 1.05, 1.0);
    rec.position.set(0, 0, 0.08);
    weaponPivot.add(rec);

    const hg = mk(geos.wHandguardGeo, mats.gearDark);
    hg.scale.set(1.05, 0.96, 1.02);
    hg.position.set(0, 0.008, 0.34);
    weaponPivot.add(hg);

    const barrel = mk(geos.wBarrelGeo, mats.gunSteel);
    barrel.scale.set(1.32, 1.32, 1.08);
    barrel.position.set(0, 0.014, 0.54);
    weaponPivot.add(barrel);

    const choke = mk(geos.wBrakeGeo, mats.gearDark);
    choke.scale.set(1.12, 1.12, 1.05);
    choke.position.set(0, 0.014, 0.76);
    weaponPivot.add(choke);

    const stock = mk(geos.wStockGeo, mats.gearDark);
    stock.position.set(0, -0.01, -0.2);
    weaponPivot.add(stock);

    const grip = mk(geos.wGripGeo, mats.gearDark);
    grip.position.set(0, -0.095, -0.02);
    grip.rotation.x = -0.28;
    weaponPivot.add(grip);

    const boxMag = mk(geos.wMagStraightGeo, mats.gearDark);
    boxMag.scale.set(1.25, 1.15, 1.55);
    boxMag.position.set(0, -0.15, 0.16);
    boxMag.rotation.x = 0.12;
    weaponPivot.add(boxMag);

    const reflex = mk(geos.wHoloGeo, mats.gearDark);
    reflex.scale.set(0.85, 0.75, 0.75);
    reflex.position.set(0, 0.092, 0.08);
    weaponPivot.add(reflex);
    return 0.84;
  }

  if (weaponId === 'pkm_sys') {
    // PKM 7.62×54mmR: Heavy stamped receiver, cone flash hider, wood skeleton stock, 100rd olive box + brass belt
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.scale.set(1.28, 1.2, 1.18);
    rec.position.set(0, 0.01, 0.08);
    weaponPivot.add(rec);

    const barrel = mk(geos.wBarrelGeo, mats.gunSteel);
    barrel.scale.set(1.25, 1.25, 1.48);
    barrel.position.set(0, 0.028, 0.56);
    weaponPivot.add(barrel);

    const gas = mk(geos.wBarrelGeo, mats.gearDark);
    gas.scale.set(1.05, 1.05, 0.84);
    gas.position.set(0, -0.022, 0.42);
    weaponPivot.add(gas);

    const brake = mk(geos.wBrakeGeo, mats.gearDark);
    brake.scale.set(1.0, 1.0, 1.25);
    brake.position.set(0, 0.028, 0.9);
    weaponPivot.add(brake);

    const stock = mk(geos.wStockGeo, mats.gunWood);
    stock.scale.set(1.05, 1.05, 1.12);
    stock.position.set(0, -0.015, -0.24);
    weaponPivot.add(stock);

    const grip = mk(geos.wGripGeo, mats.gunBakelite);
    grip.position.set(0, -0.1, -0.06);
    grip.rotation.x = -0.28;
    weaponPivot.add(grip);

    const boxMag = mk(geos.wBoxMagGeo, mats.gunOlive);
    boxMag.scale.set(1.08, 1.04, 1.04);
    boxMag.position.set(0.02, -0.145, 0.14);
    weaponPivot.add(boxMag);

    const belt = mk(geos.wBeltGeo, mats.gunBrass);
    belt.position.set(0.065, -0.02, 0.14);
    belt.rotation.z = -0.62;
    weaponPivot.add(belt);

    const holo = mk(geos.wHoloGeo, mats.gearDark);
    holo.scale.set(1.15, 1.05, 1.15);
    holo.position.set(0, 0.105, 0.06);
    weaponPivot.add(holo);
    return 0.98;
  }

  if (weaponId === 'vss_ssh') {
    // VSS Vintorez: Sleek receiver, massive full-length integral cylindrical suppressor, skeleton wood thumbhole stock!
    const rec = mk(geos.wReceiverGeo, mats.gunMetal);
    rec.scale.set(0.86, 0.9, 0.86);
    rec.position.set(0, 0, 0.04);
    weaponPivot.add(rec);

    const supp = mk(geos.wSuppressorGeo, mats.gearDark);
    supp.scale.set(1.02, 1.02, 2.05);
    supp.position.set(0, 0.016, 0.45);
    weaponPivot.add(supp);

    const stTop = mk(geos.wStockBarGeo, mats.gunWood);
    stTop.scale.set(1.8, 1.6, 1.08);
    stTop.position.set(0, 0.01, -0.2);
    const stBot = mk(geos.wStockBarGeo, mats.gunWood);
    stBot.scale.set(1.7, 1.1, 0.96);
    stBot.position.set(0, -0.068, -0.2);
    weaponPivot.add(stTop, stBot);

    const grip = mk(geos.wGripGeo, mats.gunWood);
    grip.position.set(0, -0.08, -0.07);
    grip.rotation.x = -0.28;
    weaponPivot.add(grip);

    const mag = mk(geos.wMagStraightGeo, mats.gearDark);
    mag.scale.set(0.84, 0.86, 1.0);
    mag.position.set(0, -0.115, 0.12);
    mag.rotation.x = 0.14;
    weaponPivot.add(mag);

    const scope = mk(geos.wScopeTubeGeo, mats.gunMetal);
    scope.scale.set(0.82, 0.82, 0.72);
    scope.position.set(0, 0.092, 0.04);
    weaponPivot.add(scope);
    return 0.76;
  }

  if (weaponId === 'deagle_rm') {
    // Desert Eagle .50 AE: Massive brushed-chrome blocky slide & triangular barrel shroud!
    const slide = mk(geos.wPistolSlideGeo, mats.gunArctic);
    slide.scale.set(1.18, 1.22, 1.24);
    slide.position.set(0, 0.032, 0.08);
    const frame = mk(geos.wPistolSlideGeo, mats.gunSteel);
    frame.scale.set(1.06, 0.76, 1.16);
    frame.position.set(0, -0.008, 0.072);
    const grip = mk(geos.wGripGeo, mats.gearDark);
    grip.scale.set(1.02, 1.04, 1.08);
    grip.position.set(0, -0.078, -0.018);
    grip.rotation.x = -0.24;
    weaponPivot.add(slide, frame, grip);
    return 0.28;
  }

  // P99-SUDO sidearm
  const slide = mk(geos.wPistolSlideGeo, mats.gunSteel);
  slide.position.set(0, 0.028, 0.06);
  const frame = mk(geos.wPistolSlideGeo, mats.gearDark);
  frame.scale.set(0.92, 0.68, 0.94);
  frame.position.set(0, -0.008, 0.055);
  const grip = mk(geos.wGripGeo, mats.gearDark);
  grip.scale.set(0.86, 0.92, 0.92);
  grip.position.set(0, -0.072, -0.015);
  grip.rotation.x = -0.28;
  weaponPivot.add(slide, frame, grip);
  return 0.24;
}

/**
 * Builds a high-detail articulated Linux Tux tactical soldier (~1.72m tall)
 * sculpted directly from the iconic smooth 3D Tux silhouette, eyes, smiling beak & webbed feet.
 */
export function createTuxSoldierRig(
  cache: TuxAssetCache,
  team: Team,
  classId: ClassId,
  weaponId: WeaponId,
  castShadow: boolean
): TuxSoldierRig {
  const { geos, mats } = cache;
  const isBlue = team === 'blue';
  const classSpec = CLASSES[classId];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.15;
  root.add(bodyPivot);

  // Soft circular ground contact shadow (grounds Tux on snow/sand even when dynamic shadow maps are off!)
  const contactShadow = new THREE.Mesh(geos.contactShadowGeo, mats.contactShadowMat);
  contactShadow.position.set(0, 0.028, 0.02);
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  const shadowMeshes: THREE.Mesh[] = [];
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.userData.castsShadow = shadow;
    return m;
  };

  const vestMat = isBlue ? mats.vestBlue : mats.vestRed;
  const teamAccentMat = isBlue ? mats.visorBlue : mats.visorRed;
  const helmetMat = isBlue ? mats.helmetBlue : mats.helmetRed;

  const hasGlbBackpack = Boolean(cache.assets?.getModel('tactical_backpack'));
  const hasGlbHelmet = Boolean(cache.assets?.getModel('combat_helmet'));
  const hasGlbCap = Boolean(cache.assets?.getModel('baseball_cap'));
  const hasGlbGoggles = Boolean(cache.assets?.getModel('ski_goggles'));

  // --- ICONIC TEARDROP TUX TORSO, WHITE BELLY, TAIL & BODY-HUGGING TACTICAL RIG (BATCHED & CACHED!) ---
  bakeAndAttachCachedGroup(cache, `body:${team}:${classId}:${hasGlbBackpack ? 1 : 0}`, bodyPivot, castShadow, shadowMeshes, (bTmp) => {
    bTmp.add(mk(geos.torsoGeo, mats.featherBlack));

    const belly = mk(geos.bellyGeo, mats.bellyWhite, false);
    bTmp.add(belly);

    const tail = mk(geos.tailGeo, mats.featherBlack, false);
    tail.position.set(0, 0.13, -0.34);
    bTmp.add(tail);

    // Body-conforming curved plate carrier & slim integrated team IFF strip
    bTmp.add(mk(geos.chestPlateGeo, vestMat, false));
    bTmp.add(mk(geos.chestStripGeo, teamAccentMat, false));

    if (classSpec.helmetStyle !== 'tactical') {
      const magR = sampleTorsoRadius(0.7) + 0.032;
      for (let i = -1; i <= 1; i++) {
        const ang = i * 0.21;
        const mp = mk(geos.chestMagGeo, mats.gearDark, false);
        mp.position.set(Math.sin(ang) * magR, 0.7, Math.cos(ang) * magR);
        mp.rotation.set(-0.26, ang, 0);
        bTmp.add(mp);
      }
    }
    const chemR = sampleTorsoRadius(0.81) + 0.028;
    const chemAng = -0.42;
    const chem = mk(geos.chemLightGeo, isBlue ? mats.visorBlue : mats.goggleAmber, false);
    chem.position.set(Math.sin(chemAng) * chemR, 0.81, Math.cos(chemAng) * chemR);
    chem.rotation.set(-0.28, chemAng, 0.14);
    bTmp.add(chem);

    const collar = mk(geos.collarRingGeo, mats.gearDark, false);
    collar.position.set(0, 0.96, 0.005);
    bTmp.add(collar);

    for (const side of [-1, 1]) {
      const strap = mk(geos.harnessStrapGeo, mats.gearDark, false);
      strap.position.set(side * 0.155, 0.87, 0.01);
      strap.rotation.z = side * -0.18;
      bTmp.add(strap);
    }

    // Flush waist belt & tangent-fitted tactical pouches
    const beltY = 0.34;
    const beltR = sampleTorsoRadius(beltY) + 0.007;
    const belt = mk(geos.beltGeo, mats.gearDark, false);
    belt.position.set(0, beltY, 0);
    bTmp.add(belt);

    const buckle = mk(geos.beltBuckleGeo, mats.gearMid, false);
    buckle.position.set(0, beltY, beltR + 0.008);
    bTmp.add(buckle);

    for (const side of [-1, 1]) {
      const sp = mk(geos.sidePouchGeo, mats.gearMid, false);
      sp.position.set(side * (beltR + 0.012), beltY, 0.03);
      bTmp.add(sp);
      const fpAng = side * 0.56;
      const frontPouch = mk(geos.pouchGeo, mats.gearDark, false);
      frontPouch.position.set(Math.sin(fpAng) * (beltR + 0.01), beltY, Math.cos(fpAng) * (beltR + 0.01));
      frontPouch.rotation.y = fpAng;
      bTmp.add(frontPouch);
    }
    const holster = mk(geos.holsterGeo, mats.gearDark, false);
    holster.position.set(beltR - 0.005, beltY - 0.04, -0.1);
    holster.rotation.y = -0.26;
    bTmp.add(holster);

    if (!hasGlbBackpack) {
      const packMat =
        classSpec.helmetStyle === 'medic'
          ? mats.medicWhite
          : classSpec.helmetStyle === 'cap'
            ? mats.engineerHazard
            : classSpec.helmetStyle === 'heavy'
              ? mats.gunOlive
              : vestMat;
      const backpack = mk(geos.backpackGeo, packMat, false);
      backpack.position.set(0, 0.56, -0.34);
      bTmp.add(backpack);

      const packTrim = mk(geos.packTrimGeo, mats.gearDark, false);
      packTrim.position.set(0, 0.72, -0.34);
      bTmp.add(packTrim);

      for (const sx of [-0.09, 0.09]) {
        const ps = mk(geos.packStrapGeo, mats.gearDark, false);
        ps.position.set(sx, 0.56, -0.34);
        bTmp.add(ps);
      }
      const packRoll = mk(geos.packRollGeo, mats.gunOlive, false);
      packRoll.position.set(0, 0.34, -0.4);
      bTmp.add(packRoll);
    }

    const radio = mk(geos.radioGeo, mats.gearDark, false);
    radio.position.set(-0.14, 0.68, -0.4);
    bTmp.add(radio);

    const antenna = mk(geos.antennaGeo, mats.gearMid, false);
    antenna.position.set(-0.14, 1.0, -0.41);
    antenna.rotation.x = -0.09;
    bTmp.add(antenna);

    const iffBar = mk(geos.visorGeo, teamAccentMat, false);
    iffBar.scale.set(0.7, 0.38, 0.28);
    iffBar.position.set(0, 0.76, -0.435);
    bTmp.add(iffBar);

    if (classSpec.helmetStyle === 'tactical') {
      const rndR = sampleTorsoRadius(0.71) + 0.032;
      for (let i = 0; i < 4; i++) {
        const ang = -0.24 + i * 0.16;
        const rnd = mk(geos.heRoundGeo, mats.gunBrass, false);
        rnd.position.set(Math.sin(ang) * rndR, 0.71, Math.cos(ang) * rndR);
        rnd.rotation.set(-0.26, ang, 0);
        bTmp.add(rnd);
      }
    } else if (classSpec.helmetStyle === 'medic') {
      const cv = mk(geos.crossVGeo, mats.medicRed, false);
      cv.scale.set(1.3, 1.3, 1.0);
      cv.position.set(0, 0.56, -0.47);
      const ch = mk(geos.crossHGeo, mats.medicRed, false);
      ch.scale.set(1.3, 1.3, 1.0);
      ch.position.set(0, 0.56, -0.47);
      const medBeacon = mk(geos.visorGeo, mats.nvgGlow, false);
      medBeacon.scale.set(0.5, 0.28, 0.24);
      medBeacon.position.set(0, 0.8, -0.435);
      bTmp.add(cv, ch, medBeacon);
    } else if (classSpec.helmetStyle === 'heavy') {
      for (const side of [-1, 1]) {
        const pad = mk(geos.shoulderPadGeo, helmetMat, false);
        pad.position.set(side * 0.355, 0.78, 0.02);
        bTmp.add(pad);
      }
      const beltStrap = mk(geos.wBeltGeo, mats.gunBrass, false);
      beltStrap.scale.set(2.2, 1.05, 1.05);
      beltStrap.position.set(0, 0.54, -0.46);
      beltStrap.rotation.z = 0.38;
      bTmp.add(beltStrap);
    } else if (classSpec.helmetStyle === 'recon') {
      const cloak = mk(geos.reconCloakGeo, mats.reconCamo, false);
      cloak.position.set(0, 0.73, -0.02);
      const ant2 = mk(geos.antennaGeo, teamAccentMat, false);
      ant2.scale.set(0.85, 0.78, 0.85);
      ant2.position.set(0.13, 0.96, -0.4);
      ant2.rotation.x = -0.14;
      bTmp.add(cloak, ant2);
    }
  });

  if (hasGlbBackpack) {
    const packTint =
      classSpec.helmetStyle === 'medic'
        ? isBlue
          ? 0xdceeff
          : 0xf09ea6
        : isBlue
          ? 0x7cb0db
          : 0xd98088;
    attachCachedGearGlb(
      cache,
      'tactical_backpack',
      bodyPivot,
      0.36,
      0.44,
      0.2,
      [0, 0.34, -0.37],
      [0, Math.PI, 0],
      false,
      shadowMeshes,
      packTint
    );
  }

  // --- ICONIC TEARDROP TUX HEAD, EXPRESSIVE OVAL EYES & SMILING BEAK (BATCHED & CACHED!) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.99, 0.01);
  bodyPivot.add(headGroup);

  const headGlbFlags = `${hasGlbHelmet ? 1 : 0}${hasGlbCap ? 1 : 0}${hasGlbGoggles ? 1 : 0}`;
  bakeAndAttachCachedGroup(cache, `head:${team}:${classId}:${headGlbFlags}`, headGroup, castShadow, shadowMeshes, (hTmp) => {
    hTmp.add(mk(geos.headGeo, mats.featherBlack));

    const irisMat = isBlue ? mats.eyeIrisBlue : mats.eyeIrisRed;
    for (const side of [-1, 1]) {
      const socket = mk(geos.eyeSocketGeo, mats.eyeSocket, false);
      socket.position.set(side * 0.068, 0.242, 0.226);
      socket.rotation.y = side * 0.24;

      const ew = mk(geos.eyeWhiteGeo, mats.eyeWhite, false);
      ew.position.set(side * 0.067, 0.242, 0.233);
      ew.rotation.y = side * 0.22;

      const ei = mk(geos.eyeIrisGeo, irisMat, false);
      ei.position.set(side * 0.062, 0.237, 0.249);
      ei.rotation.y = side * 0.18;

      const ep = mk(geos.eyePupilGeo, mats.eyePupil, false);
      ep.position.set(side * 0.061, 0.236, 0.254);
      ep.rotation.y = side * 0.16;

      const eg1 = mk(geos.eyeGlintGeo, mats.eyeGlint, false);
      eg1.position.set(side * 0.054 - 0.008, 0.258, 0.268);
      const eg2 = mk(geos.eyeGlintSmallGeo, mats.eyeGlint, false);
      eg2.position.set(side * 0.07, 0.22, 0.266);

      const brow = mk(geos.browGeo, mats.featherBlack, false);
      brow.position.set(side * 0.07, 0.308, 0.228);
      brow.rotation.z = side * 0.14;
      brow.rotation.y = side * 0.22;

      hTmp.add(socket, ew, ei, ep, eg1, eg2, brow);
    }

    const beakTop = mk(geos.beakUpperGeo, mats.beakOrange, false);
    beakTop.position.set(0, 0.152, 0.256);
    const beakBot = mk(geos.beakLowerGeo, mats.beakLowerOrange, false);
    beakBot.position.set(0, 0.133, 0.25);
    hTmp.add(beakTop, beakBot);

    for (const side of [-1, 1]) {
      const nostril = mk(geos.nostrilGeo, mats.beakNostril, false);
      nostril.position.set(side * 0.024, 0.184, 0.312);
      hTmp.add(nostril);
    }

    if (classSpec.helmetStyle === 'tactical' || classSpec.helmetStyle === 'heavy') {
      if (!hasGlbHelmet) {
        const dome = mk(geos.helmetDomeGeo, helmetMat);
        dome.position.set(0, 0.275, -0.01);
        const brim = mk(geos.helmetBrimGeo, helmetMat, false);
        brim.position.set(0, 0.29, -0.01);
        hTmp.add(dome, brim);
        for (const side of [-1, 1]) {
          const rail = mk(geos.helmetRailGeo, mats.gearDark, false);
          rail.position.set(side * 0.248, 0.305, 0.0);
          hTmp.add(rail);
        }
      }
      const visor = mk(geos.visorGeo, teamAccentMat, false);
      visor.scale.set(0.56, 0.2, 0.2);
      visor.position.set(0, 0.34, 0.225);
      const hBat = mk(geos.helmetBatteryGeo, mats.gearDark, false);
      hBat.position.set(0, 0.31, -0.265);
      const hStrobe = mk(geos.eyeGlintGeo, mats.nvgGlow, false);
      hStrobe.scale.set(1.15, 0.9, 1.15);
      hStrobe.position.set(0, 0.515, -0.04);
      const chin = mk(geos.chinStrapGeo, mats.gearDark, false);
      chin.position.set(0, 0.21, 0.01);
      chin.rotation.x = Math.PI * 0.72;
      hTmp.add(visor, hBat, hStrobe, chin);

      if (classSpec.helmetStyle === 'tactical') {
        const mount = mk(geos.nvgMountGeo, mats.gearDark, false);
        mount.position.set(0, 0.41, 0.21);
        hTmp.add(mount);
        for (const side of [-1, 1]) {
          const tube = mk(geos.nvgTubeGeo, mats.gearMid, false);
          tube.position.set(side * 0.04, 0.432, 0.245);
          tube.rotation.x = -0.32;
          const lens = mk(geos.eyeGlintGeo, mats.nvgGlow, false);
          lens.position.set(side * 0.04, 0.445, 0.288);
          hTmp.add(tube, lens);
        }
      } else {
        const shield = mk(geos.heavyVisorGeo, mats.visorGlass, false);
        shield.position.set(0, 0.245, 0.015);
        hTmp.add(shield);
      }
    } else if (classSpec.helmetStyle === 'medic') {
      if (!hasGlbHelmet) {
        const dome = mk(geos.helmetDomeGeo, helmetMat);
        dome.position.set(0, 0.275, -0.01);
        hTmp.add(dome);
      }
      const band = mk(geos.medicBandGeo, mats.medicWhite, false);
      band.scale.set(0.95, 0.95, 0.95);
      band.position.set(0, 0.325, -0.01);
      const crossV = mk(geos.crossVGeo, mats.medicRed, false);
      crossV.scale.set(0.9, 0.9, 1.0);
      crossV.position.set(0, 0.36, 0.255);
      const crossH = mk(geos.crossHGeo, mats.medicRed, false);
      crossH.scale.set(0.9, 0.9, 1.0);
      crossH.position.set(0, 0.36, 0.255);
      hTmp.add(band, crossV, crossH);
    } else if (classSpec.helmetStyle === 'cap') {
      if (!hasGlbCap) {
        const dome = mk(geos.helmetDomeGeo, helmetMat);
        dome.scale.set(0.92, 0.8, 0.94);
        dome.position.set(0, 0.295, -0.01);
        const capPeak = mk(geos.capBrimGeo, helmetMat, false);
        capPeak.position.set(0, 0.335, 0.22);
        hTmp.add(dome, capPeak);
      }
      if (!hasGlbGoggles) {
        for (const side of [-1, 1]) {
          const gog = mk(geos.goggleLensGeo, mats.goggleAmber, false);
          gog.position.set(side * 0.068, 0.375, 0.21);
          gog.rotation.y = side * 0.22;
          hTmp.add(gog);
        }
      }
      const lEar = mk(geos.earcupGeo, teamAccentMat, false);
      lEar.position.set(-0.236, 0.235, 0.0);
      const rEar = mk(geos.earcupGeo, teamAccentMat, false);
      rEar.position.set(0.236, 0.235, 0.0);
      const mic = mk(geos.micArmGeo, mats.gearDark, false);
      mic.position.set(-0.188, 0.172, 0.115);
      mic.rotation.y = 0.54;
      hTmp.add(lEar, rEar, mic);
    } else {
      if (!hasGlbHelmet) {
        const hood = mk(geos.reconHoodGeo, helmetMat);
        hood.position.set(0, 0.43, -0.015);
        hTmp.add(hood);
      }
      const monocle = mk(geos.monocleGeo, teamAccentMat, false);
      monocle.position.set(0.068, 0.242, 0.252);
      const band = mk(geos.visorGeo, teamAccentMat, false);
      band.scale.set(0.58, 0.2, 0.24);
      band.position.set(0, 0.335, 0.215);
      hTmp.add(monocle, band);
    }
  });

  // Attach sculpted CC0 polygonal tactical headgear snugly over Tux's crown!
  const teamHelmetTint = isBlue ? 0x5ea2de : 0xd95f6b;
  if (
    hasGlbHelmet &&
    (classSpec.helmetStyle === 'tactical' || classSpec.helmetStyle === 'heavy' || classSpec.helmetStyle === 'medic')
  ) {
    attachCachedGearGlb(
      cache,
      'combat_helmet',
      headGroup,
      0.5,
      0.31,
      0.54,
      [0, 0.21, -0.015],
      [0, 0, 0],
      false,
      shadowMeshes,
      classSpec.helmetStyle === 'medic' ? (isBlue ? 0xdceeff : 0xe5737f) : teamHelmetTint
    );
  } else if (classSpec.helmetStyle === 'cap') {
    if (hasGlbCap) {
      attachCachedGearGlb(
        cache,
        'baseball_cap',
        headGroup,
        0.49,
        0.22,
        0.61,
        [0, 0.285, 0.055],
        [0, 0, 0],
        false,
        shadowMeshes,
        teamHelmetTint
      );
    }
    if (hasGlbGoggles) {
      attachCachedGearGlb(
        cache,
        'ski_goggles',
        headGroup,
        0.32,
        0.12,
        0.15,
        [0, 0.34, 0.2],
        [-0.18, 0, 0],
        false,
        shadowMeshes,
        0xffc864
      );
    }
  } else if (classSpec.helmetStyle === 'recon') {
    if (hasGlbHelmet) {
      attachCachedGearGlb(
        cache,
        'combat_helmet',
        headGroup,
        0.49,
        0.29,
        0.53,
        [0, 0.22, -0.015],
        [0, 0, 0],
        false,
        shadowMeshes,
        isBlue ? 0x507d94 : 0x8f4c52
      );
    }
    if (hasGlbGoggles) {
      attachCachedGearGlb(
        cache,
        'ski_goggles',
        headGroup,
        0.33,
        0.12,
        0.15,
        [0, 0.335, 0.208],
        [-0.16, 0, 0],
        false,
        shadowMeshes,
        isBlue ? 0x7dd3fc : 0xfca5a5
      );
    }
  }

  // --- ARTICULATED TWO-SEGMENT TUX FLIPPERS (BATCHED & CACHED!) ---
  const UPPER_LEN = 0.27;
  const LOWER_LEN = 0.27;
  const buildFlipper = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.325, 0.76, 0.085);
    const upperKey = `upperFlip:${classSpec.helmetStyle === 'medic' ? 'medic' : 'std'}`;
    bakeAndAttachCachedGroup(cache, upperKey, shoulder, castShadow, shadowMeshes, (uTmp) => {
      uTmp.add(mk(geos.upperFlipperGeo, mats.featherBlack));
      if (classSpec.helmetStyle === 'medic') {
        const armBand = mk(geos.medicArmbandGeo, mats.medicWhite, false);
        armBand.position.set(0, -0.11, 0.01);
        const stripe = mk(geos.medicArmbandGeo, mats.medicRed, false);
        stripe.scale.set(1.04, 0.42, 1.04);
        stripe.position.set(0, -0.11, 0.01);
        uTmp.add(armBand, stripe);
      }
    });

    const forearm = new THREE.Group();
    forearm.position.set(0, -UPPER_LEN, 0);
    bakeAndAttachCachedGroup(cache, `forearm:${team}:${side}`, forearm, castShadow, shadowMeshes, (fTmp) => {
      fTmp.add(mk(geos.lowerFlipperGeo, mats.featherBlack));
      const cuff = mk(geos.gloveCuffGeo, teamAccentMat, false);
      cuff.position.set(0, -0.18, 0.012);
      const palm = mk(geos.glovePalmGeo, mats.gloveMat, false);
      palm.position.set(0, -0.24, 0.016);
      const thumb = mk(geos.gloveThumbGeo, mats.gloveMat, false);
      thumb.position.set(-side * 0.032, -0.245, 0.048);
      thumb.rotation.set(0.5, 0, side * 0.4);
      fTmp.add(cuff, palm, thumb);
    });

    shoulder.add(forearm);
    bodyPivot.add(shoulder);
    return { shoulder, forearm };
  };

  const leftArm = buildFlipper(-1);
  const rightArm = buildFlipper(1);
  const leftFlipper = leftArm.shoulder;
  const leftForearm = leftArm.forearm;
  const rightFlipper = rightArm.shoulder;
  const rightForearm = rightArm.forearm;

  // --- THIRD-PERSON AUTHENTIC 3D WEAPON (BATCHED & CACHED!) ---
  const weaponPivot = new THREE.Group();
  const isPistol = weaponId === 'p99_tux' || weaponId === 'deagle_rm';
  const isLmg = weaponId === 'm249_krnl' || weaponId === 'pkm_sys';
  const isBullpup = weaponId === 'p90_gnu';
  const weaponBaseX = isPistol ? 0.12 : 0.105;
  const weaponBaseY = isLmg ? 0.56 : isPistol ? 0.64 : 0.6;
  const weaponBaseZ = isPistol ? 0.46 : 0.44;
  const weaponBaseYaw = isPistol ? -0.05 : -0.1;
  weaponPivot.position.set(weaponBaseX, weaponBaseY, weaponBaseZ);
  bodyPivot.add(weaponPivot);

  let muzzleZ = cache.weaponMuzzles.get(weaponId) ?? 0.78;
  if (cache.weaponMuzzles.has(weaponId)) {
    bakeAndAttachCachedGroup(cache, `wpn:${weaponId}`, weaponPivot, false, shadowMeshes, () => {});
  } else {
    bakeAndAttachCachedGroup(cache, `wpn:${weaponId}`, weaponPivot, false, shadowMeshes, (wTmp) => {
      muzzleZ = buildThirdPersonWeapon(wTmp, weaponId, cache, false);
    });
    cache.weaponMuzzles.set(weaponId, muzzleZ);
  }

  const muzzleFlash = new THREE.Sprite(cache.muzzleSpriteMat);
  muzzleFlash.position.set(0, 0.02, muzzleZ);
  muzzleFlash.scale.set(0.55, 0.55, 0.55);
  muzzleFlash.visible = false;
  weaponPivot.add(muzzleFlash);

  // --- SCULPTED THREE-TOED WEBBED GOLDEN-ORANGE TUX FEET (BATCHED & CACHED!) ---
  const buildFoot = (xPos: number, yawOut: number, sideTag: 'L' | 'R') => {
    const foot = new THREE.Group();
    foot.position.set(xPos, 0.0, 0.045);
    bakeAndAttachCachedGroup(cache, `foot:${sideTag}`, foot, false, shadowMeshes, (ftTmp) => {
      const pad = mk(geos.webbedFootGeo, mats.footOrange, false);
      pad.rotation.y = yawOut;
      const ankle = mk(geos.footAnkleGeo, mats.featherBlack, false);
      const strap = mk(geos.ankleStrapGeo, mats.gearDark, false);
      ftTmp.add(pad, ankle, strap);
    });
    root.add(foot);
    return foot;
  };

  const leftFoot = buildFoot(-0.195, 0.24, 'L');
  const rightFoot = buildFoot(0.195, -0.24, 'R');

  // Weapon-local grip anchors for analytical 2-bone flipper IK (zero belly/torso clipping!)
  const rightGripLocal = new THREE.Vector3(0.01, -0.08, isPistol ? -0.02 : -0.02);
  const leftGripLocal = isPistol
    ? new THREE.Vector3(-0.025, -0.085, -0.01)
    : isBullpup
      ? new THREE.Vector3(-0.03, -0.04, 0.09)
      : new THREE.Vector3(-0.03, -0.04, 0.13);

  // Pre-allocated scratch math objects for allocation-free per-frame 2-bone IK
  const _down = new THREE.Vector3(0, -1, 0);
  const _zHint = new THREE.Vector3(0, 0, 1);
  const _ikD = new THREE.Vector3();
  const _ikU = new THREE.Vector3();
  const _ikV = new THREE.Vector3();
  const _ikElbow = new THREE.Vector3();
  const _ikDir1 = new THREE.Vector3();
  const _ikDir2 = new THREE.Vector3();
  const _ikYAxis = new THREE.Vector3();
  const _ikXAxis = new THREE.Vector3();
  const _ikZAxis = new THREE.Vector3();
  const _ikMat = new THREE.Matrix4();
  const _ikInvQ = new THREE.Quaternion();
  const _ikTargetR = new THREE.Vector3();
  const _ikTargetL = new THREE.Vector3();
  const _ikPoleL = new THREE.Vector3(-0.92, -0.35, -0.2);
  const _ikPoleR = new THREE.Vector3(0.92, -0.35, -0.2);

  const solveFlipperIK = (
    shoulder: THREE.Group,
    forearm: THREE.Group,
    targetInBody: THREE.Vector3,
    poleHint: THREE.Vector3
  ) => {
    _ikD.subVectors(targetInBody, shoulder.position);
    const rawDist = _ikD.length();
    if (rawDist < 1e-4) return;
    _ikU.copy(_ikD).divideScalar(rawDist);
    const maxReach = UPPER_LEN + LOWER_LEN - 0.006;
    const d = Math.max(0.08, Math.min(maxReach, rawDist));

    const cosA = Math.max(-1, Math.min(1, (UPPER_LEN * UPPER_LEN + d * d - LOWER_LEN * LOWER_LEN) / (2 * UPPER_LEN * d)));
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    // Orthogonalize outward pole hint against shoulder->target axis so elbows never clip into torso
    _ikV.copy(poleHint).addScaledVector(_ikU, -poleHint.dot(_ikU));
    if (_ikV.lengthSq() < 1e-5) {
      _ikV.set(poleHint.x >= 0 ? 1 : -1, 0, 0);
    } else {
      _ikV.normalize();
    }

    _ikElbow
      .copy(shoulder.position)
      .addScaledVector(_ikU, UPPER_LEN * cosA)
      .addScaledVector(_ikV, UPPER_LEN * sinA);

    // Guarantee elbow stays cleanly outside the sculpted torso silhouette (zero torso clipping)
    const minElbowR = sampleTorsoRadius(_ikElbow.y) + 0.045;
    const elbowR = Math.hypot(_ikElbow.x, _ikElbow.z);
    if (elbowR > 1e-4 && elbowR < minElbowR) {
      const push = minElbowR / elbowR;
      _ikElbow.x *= push;
      _ikElbow.z *= push;
    }

    _ikDir1.subVectors(_ikElbow, shoulder.position).normalize();
    _ikDir2.subVectors(targetInBody, _ikElbow).normalize();

    // Build orthonormal basis for upper flipper (local -Y = dir1)
    _ikYAxis.copy(_ikDir1).negate();
    _ikXAxis.crossVectors(_ikYAxis, _zHint);
    if (_ikXAxis.lengthSq() < 1e-4) {
      _ikXAxis.set(1, 0, 0);
    } else {
      _ikXAxis.normalize();
    }
    _ikZAxis.crossVectors(_ikXAxis, _ikYAxis).normalize();
    _ikMat.makeBasis(_ikXAxis, _ikYAxis, _ikZAxis);
    shoulder.quaternion.setFromRotationMatrix(_ikMat);

    // Orient forearm in shoulder-local space so local -Y points along dir2
    _ikInvQ.copy(shoulder.quaternion).invert();
    _ikDir2.applyQuaternion(_ikInvQ).normalize();
    forearm.quaternion.setFromUnitVectors(_down, _ikDir2);
  };

  // At long range preserve the outline, team colours, animated feet and
  // muzzle anchor. Batch the face, pack and uniform into a shared silhouette.
  const detail = bodyPivot.children.filter(child => child !== weaponPivot);
  detail.push(...weaponPivot.children.filter(child => child !== muzzleFlash));
  const distant = new THREE.Group();
  bakeAndAttachCachedGroup(cache, `silhouette:${team}`, distant, castShadow, shadowMeshes, tmp => {
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = mk(geo, mat);
      mesh.position.set(x, y, z);
      tmp.add(mesh);
      return mesh;
    };
    part(geos.torsoGeo, mats.featherBlack, 0, 0, 0);
    part(geos.bellyGeo, mats.bellyWhite, 0, 0, 0);
    part(geos.headGeo, mats.featherBlack, 0, 0.99, 0.01);
    part(geos.helmetDomeGeo, helmetMat, 0, 1.265, 0);
    part(geos.beakUpperGeo, mats.beakOrange, 0, 1.142, 0.266);
    part(geos.chestPlateGeo, vestMat, 0, 0, 0);
    part(geos.backpackGeo, vestMat, 0, 0.56, -0.34);
    for (const side of [-1, 1]) {
      part(geos.upperFlipperGeo, mats.featherBlack, side * 0.31, 0.76, 0.075).rotation.x = -0.8;
    }
  });
  distant.visible = false;
  bodyPivot.add(distant);

  const rig: TuxSoldierRig = {
    root,
    bodyPivot,
    headGroup,
    leftFoot,
    rightFoot,
    leftFlipper,
    rightFlipper,
    leftForearm,
    rightForearm,
    weaponPivot,
    muzzleFlash,
    muzzleWorldPos: new THREE.Vector3(),
    muzzleTimer: 0,
    walkCycle: Math.random() * Math.PI * 2,
    idlePhase: Math.random() * Math.PI * 2,
    reloadPhase: 0,
    recoilKick: 0,
    flinchTimer: 0,
    flinchSide: 1,
    deathProgress: 0,
    deathRollDir: (Math.random() - 0.5) * 0.85,
    deathFallSign: Math.random() > 0.3 ? -1 : 1,
    triggerMuzzleFlash() {
      this.muzzleTimer = 0.055;
      this.recoilKick = 1.0;
      this.muzzleFlash.visible = true;
      const sx = (0.48 + Math.random() * 0.28) * (Math.random() > 0.5 ? 1 : -1);
      const sy = (0.48 + Math.random() * 0.28) * (Math.random() > 0.5 ? 1 : -1);
      this.muzzleFlash.scale.set(sx, sy, 1);
    },
    triggerFlinch() {
      this.flinchTimer = 0.16;
      this.flinchSide = Math.random() > 0.5 ? 1 : -1;
    },
    setCastShadow(enabled: boolean) {
      for (let i = 0; i < shadowMeshes.length; i++) {
        shadowMeshes[i].castShadow = enabled;
      }
    },
    getWorldMuzzlePos(out: THREE.Vector3) {
      this.muzzleFlash.getWorldPosition(out);
      return out;
    },
    setPose(dt, moveSpeed, crouching, aimPitch, alive, lodFar, reloading = false) {
      if (distant.visible !== lodFar) {
        distant.visible = lodFar;
        for (const child of detail) child.visible = !lodFar;
      }
      if (this.muzzleTimer > 0) {
        this.muzzleTimer -= dt;
        if (this.muzzleTimer <= 0) {
          this.muzzleFlash.visible = false;
        }
      }

      if (!alive) {
        this.deathProgress = Math.min(1, this.deathProgress + dt * 3.6);
        const fall = this.deathProgress * this.deathProgress;
        contactShadow.scale.set(1.0 + fall * 0.45, 1.0 + fall * 0.65, 1);
        contactShadow.position.z = this.deathFallSign * fall * 0.38;
        this.bodyPivot.rotation.x = this.deathFallSign * fall * (Math.PI * 0.48);
        this.bodyPivot.rotation.z = this.deathRollDir * fall;
        this.bodyPivot.position.y = 0.15 - fall * 0.06;
        // Keep corpse feet angled with the fallen body instead of standing rigidly upright
        this.leftFoot.rotation.x = this.deathFallSign * fall * 1.15;
        this.rightFoot.rotation.x = this.deathFallSign * fall * 1.15;
        this.leftFoot.position.y = fall * 0.06;
        this.rightFoot.position.y = fall * 0.06;
        this.leftFlipper.rotation.set(-0.35 * (1 - fall), 0, -0.35 - fall * 0.78);
        this.rightFlipper.rotation.set(-0.35 * (1 - fall), 0, 0.35 + fall * 0.78);
        this.leftForearm.rotation.set(-0.2, 0, 0);
        this.rightForearm.rotation.set(-0.2, 0, 0);
        this.muzzleFlash.visible = false;
        return;
      }

      this.deathProgress = 0;
      contactShadow.scale.set(1, 1, 1);
      contactShadow.position.z = 0.02;
      this.recoilKick *= Math.exp(-dt * 16);
      this.idlePhase += dt * 2.15;

      let flinch = 0;
      if (this.flinchTimer > 0) {
        this.flinchTimer = Math.max(0, this.flinchTimer - dt);
        flinch = (this.flinchTimer / 0.16) * 0.24;
      }

      const settle = 1 - Math.exp(-dt * 16);
      const crouchY = crouching ? 0.02 : 0.15;
      const targetScaleY = crouching ? 0.78 : 1.0;
      this.bodyPivot.scale.y += (targetScaleY - this.bodyPivot.scale.y) * settle;

      let walkSwing = 0;
      if (moveSpeed > 0.35 && !lodFar) {
        this.walkCycle += dt * (4.5 + moveSpeed * 1.18);
        const s = Math.sin(this.walkCycle);
        const c = Math.cos(this.walkCycle);
        walkSwing = s;
        this.leftFoot.rotation.x = s * 0.55;
        this.rightFoot.rotation.x = -s * 0.55;
        this.leftFoot.position.y = Math.max(0, c) * 0.072;
        this.rightFoot.position.y = Math.max(0, -c) * 0.072;
        // Authentic energetic Tux tactical waddle + gentle hip counter-twist
        this.bodyPivot.rotation.z = s * 0.075 + flinch * 0.45 * this.flinchSide;
        this.bodyPivot.rotation.y = c * 0.05;
        this.bodyPivot.position.y = crouchY + Math.abs(s) * 0.044;
        this.headGroup.rotation.y *= Math.exp(-dt * 10);
      } else if (moveSpeed > 0.35 && lodFar) {
        // Lightweight distant running stride so far bots on Iron Basin never ice-skate
        this.walkCycle += dt * (4.2 + moveSpeed * 1.05);
        const s = Math.sin(this.walkCycle);
        this.leftFoot.rotation.x = s * 0.45;
        this.rightFoot.rotation.x = -s * 0.45;
        this.leftFoot.position.y = 0;
        this.rightFoot.position.y = 0;
        this.bodyPivot.rotation.z = s * 0.05;
        this.bodyPivot.rotation.y = 0;
        this.bodyPivot.position.y = crouchY;
      } else {
        const relax = Math.exp(-dt * 12);
        this.leftFoot.rotation.x *= relax;
        this.rightFoot.rotation.x *= relax;
        this.leftFoot.position.y = 0;
        this.rightFoot.position.y = 0;
        const breath = Math.sin(this.idlePhase);
        this.bodyPivot.rotation.z = flinch * 0.45 * this.flinchSide;
        this.bodyPivot.rotation.y *= Math.exp(-dt * 10);
        this.bodyPivot.position.y = crouchY + breath * 0.011;
        if (!lodFar) {
          this.headGroup.rotation.y = Math.sin(this.idlePhase * 0.45) * 0.16;
        }
      }

      const sprintLean = moveSpeed > 4.2 ? 0.1 : 0.025;
      const targetBodyLean = (crouching ? 0.16 : sprintLean) - flinch - this.recoilKick * 0.055;
      this.bodyPivot.rotation.x += (targetBodyLean - this.bodyPivot.rotation.x) * settle;

      const clampedPitch = Math.max(-0.42, Math.min(0.48, aimPitch));
      this.headGroup.rotation.x = -clampedPitch * 0.65 - flinch * 0.8;

      // Articulated Two-Segment Flipper IK + Natural Weapon Carry/Reload
      if (reloading && !lodFar) {
        this.reloadPhase = (this.reloadPhase + dt * 0.68) % 1;
        const rp = this.reloadPhase;
        // Tilt weapon gently up-and-left in front of chest (never stabbing down into belly/feet!)
        const tilt = -0.18 - Math.sin(rp * Math.PI) * 0.12;
        this.weaponPivot.rotation.set(tilt, weaponBaseYaw + 0.24, 0.34);
        this.weaponPivot.position.set(weaponBaseX - 0.02, weaponBaseY + 0.03, weaponBaseZ + 0.03);
        this.weaponPivot.updateMatrix();

        // Right flipper stays firmly on the pistol grip
        _ikTargetR.copy(rightGripLocal).applyMatrix4(this.weaponPivot.matrix);
        solveFlipperIK(this.rightFlipper, this.rightForearm, _ikTargetR, _ikPoleR);

        // Multi-stage 3rd-person reload motion: reach waist pouch -> seat mag -> rack charging handle
        if (rp < 0.42) {
          const t = Math.sin((rp / 0.42) * Math.PI);
          _ikTargetL.set(-0.22 - t * 0.12, 0.52 - t * 0.14, 0.44 - t * 0.06);
        } else if (rp < 0.78) {
          const t = Math.sin(((rp - 0.42) / 0.36) * Math.PI);
          _ikTargetL.set(0.0, -0.14 + t * 0.06, 0.14).applyMatrix4(this.weaponPivot.matrix);
        } else {
          const rack = Math.sin(((rp - 0.78) / 0.22) * Math.PI);
          _ikTargetL.set(-0.04, 0.04, 0.12 - rack * 0.09).applyMatrix4(this.weaponPivot.matrix);
        }
        solveFlipperIK(this.leftFlipper, this.leftForearm, _ikTargetL, _ikPoleL);
      } else {
        this.reloadPhase = 0;
        const rec = this.recoilKick;
        const sway = walkSwing * 0.035;
        const breathY = moveSpeed <= 0.35 ? Math.sin(this.idlePhase) * 0.008 : 0;

        this.weaponPivot.rotation.set(-clampedPitch - rec * 0.14, weaponBaseYaw, sway * 0.5);
        this.weaponPivot.position.set(
          weaponBaseX + sway * 0.25,
          weaponBaseY + breathY + Math.abs(walkSwing) * 0.012,
          weaponBaseZ - rec * 0.055
        );

        if (!lodFar) {
          this.weaponPivot.updateMatrix();
          _ikTargetR.copy(rightGripLocal).applyMatrix4(this.weaponPivot.matrix);
          _ikTargetL.copy(leftGripLocal).applyMatrix4(this.weaponPivot.matrix);
          solveFlipperIK(this.rightFlipper, this.rightForearm, _ikTargetR, _ikPoleR);
          solveFlipperIK(this.leftFlipper, this.leftForearm, _ikTargetL, _ikPoleL);
        }
      }
    },
  };

  return rig;
}

export type TuxHitZone = 'head' | 'chest' | 'belly' | 'limb';

export interface SoldierHitResult {
  hit: boolean;
  headshot: boolean;
  zone: TuxHitZone;
  damageMult: number;
  distance: number;
  point: THREE.Vector3;
}

function intersectRayEllipsoid(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const px = (ox - cx) / rx;
  const py = (oy - cy) / ry;
  const pz = (oz - cz) / rz;
  const vx = dx / rx;
  const vy = dy / ry;
  const vz = dz / rz;
  const a = vx * vx + vy * vy + vz * vz;
  const b = 2 * (px * vx + py * vy + pz * vz);
  const c = px * px + py * py + pz * pz - 1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / (2 * a);
  if (t1 >= 0.05) return t1;
  const t2 = (-b + sqrtD) / (2 * a);
  return t2 >= 0.05 ? t2 : -1;
}

/**
 * Multi-zone sculpted Tux anatomical hitbox check:
 * conforms to Tux's pear-shaped silhouette (head dome + beak, tapered chest, plump belly, flippers & webbed feet)
 * with yaw alignment and realistic crouch compression!
 */
export function raycastTuxHitbox(
  rayOrigin: THREE.Vector3,
  rayDir: THREE.Vector3,
  soldierFeetPos: THREE.Vector3,
  crouching: boolean,
  maxDist: number,
  facingYaw = 0,
  bodyLeanX?: number
): SoldierHitResult | null {
  // Fast bounding-sphere broadphase reject (center ~0.88m up, radius ~1.16m)
  const bx = rayOrigin.x - soldierFeetPos.x;
  const by = rayOrigin.y - (soldierFeetPos.y + 0.88);
  const bz = rayOrigin.z - soldierFeetPos.z;
  const proj = bx * rayDir.x + by * rayDir.y + bz * rayDir.z;
  const cBroad = bx * bx + by * by + bz * bz - 1.35;
  if (cBroad > 0 && proj > 0) return null;
  if (proj * proj - cBroad < 0) return null;

  // Transform ray into Tux-local coordinates (centered at feet, facing +Z)
  const rx = rayOrigin.x - soldierFeetPos.x;
  const ry = rayOrigin.y - soldierFeetPos.y;
  const rz = rayOrigin.z - soldierFeetPos.z;
  const cosY = Math.cos(-facingYaw);
  const sinY = Math.sin(-facingYaw);

  const lox = rx * cosY + rz * sinY;
  const loy = ry;
  const loz = -rx * sinY + rz * cosY;

  const ldx = rayDir.x * cosY + rayDir.z * sinY;
  const ldy = rayDir.y;
  const ldz = -rayDir.x * sinY + rayDir.z * cosY;

  const bodyY = crouching ? 0.02 : 0.17;
  const sy = crouching ? 0.78 : 1.0;

  // Transform upper-body ray into bodyPivot-local coordinates so running/crouching forward lean matches visual mesh!
  const lean = bodyLeanX ?? 0;
  const cosX = Math.cos(lean);
  const sinX = Math.sin(lean);
  const py = loy - bodyY;
  const pox = lox;
  const poy = py * cosX + loz * sinX;
  const poz = -py * sinX + loz * cosX;
  const pdx = ldx;
  const pdy = ldy * cosX + ldz * sinX;
  const pdz = -ldy * sinX + ldz * cosX;

  const best: { t: number; zone: TuxHitZone; mult: number; found: boolean } = {
    t: maxDist,
    zone: 'chest',
    mult: 1.0,
    found: false,
  };

  const testZone = (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    cx: number,
    cy: number,
    cz: number,
    ex: number,
    ey: number,
    ez: number,
    zone: TuxHitZone,
    mult: number,
    headGrace = 0
  ) => {
    const t = intersectRayEllipsoid(ox, oy, oz, dx, dy, dz, cx, cy, cz, ex, ey, ez);
    if (t >= 0.05 && t < best.t + headGrace) {
      if (t < best.t || (zone === 'head' && t - best.t < headGrace)) {
        best.t = t;
        best.zone = zone;
        best.mult = mult;
        best.found = true;
      }
    }
  };

  // 1. Head dome, helmet crown & smiling beak (full headshot multiplier!)
  testZone(pox, poy, poz, pdx, pdy, pdz, 0, 1.25 * sy, 0.015, 0.275, 0.295 * sy, 0.285, 'head', 1.0, 0.03);
  testZone(pox, poy, poz, pdx, pdy, pdz, 0, 1.145 * sy, 0.285, 0.125, 0.085 * sy, 0.125, 'head', 1.0, 0.03);

  // 2. Tapered upper chest / plate carrier (1.0x full body damage — no phantom air beside neck!)
  testZone(pox, poy, poz, pdx, pdy, pdz, 0, 0.86 * sy, 0, 0.365, 0.275 * sy, 0.365, 'chest', 1.0);

  // 3. Plump lower Tux teardrop belly (0.92x damage — meets feet cleanly with no hollow waist gap!)
  testZone(pox, poy, poz, pdx, pdy, pdz, 0, 0.41 * sy, 0, 0.47, 0.39 * sy, 0.46, 'belly', 0.92);

  // 4. Articulated Flippers (bodyPivot-local) & Webbed Feet (root-local, 0.72x limb damage)
  testZone(pox, poy, poz, pdx, pdy, pdz, -0.36, 0.62 * sy, 0.14, 0.13, 0.23 * sy, 0.19, 'limb', 0.72);
  testZone(pox, poy, poz, pdx, pdy, pdz, 0.36, 0.62 * sy, 0.14, 0.13, 0.23 * sy, 0.19, 'limb', 0.72);
  testZone(lox, loy, loz, ldx, ldy, ldz, -0.175, 0.09, 0.08, 0.145, 0.11, 0.19, 'limb', 0.72);
  testZone(lox, loy, loz, ldx, ldy, ldz, 0.175, 0.09, 0.08, 0.145, 0.11, 0.19, 'limb', 0.72);

  if (!best.found) return null;
  return {
    hit: true,
    headshot: best.zone === 'head',
    zone: best.zone,
    damageMult: best.mult,
    distance: best.t,
    point: new THREE.Vector3(
      rayOrigin.x + rayDir.x * best.t,
      rayOrigin.y + rayDir.y * best.t,
      rayOrigin.z + rayDir.z * best.t
    ),
  };
}
