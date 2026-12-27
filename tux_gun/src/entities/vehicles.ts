import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Language, Team, VehicleHudState, VehicleType } from '../types';
import type { CollisionWorld } from '../engine/collision';
import type { TextureLibrary } from '../engine/textures';
import type { AssetBank, ModelAssetId } from '../engine/assetLoader';
import type { VehicleSpawnDef } from '../world/mapBuilder';
import { getVehicleText } from '../i18n';

export interface VehicleSpec {
  type: VehicleType;
  codeName: string;
  maxHp: number;
  maxSpeed: number;
  boostMult: number;
  reverseSpeed: number;
  accel: number;
  brake: number;
  turnRate: number;
  pivotInPlace: boolean;
  wheelbase: number;
  maxSteerRad: number;
  highSpeedSteerScale: number;
  yawAccel: number;
  lateralGripRoad: number;
  lateralGripOffroad: number;
  offroadSpeedMult: number;
  rollingDrag: number;
  aeroDrag: number;
  slopeGravityMult: number;
  gearCount: number;
  turretTurnRate: number;
  turretYawAccel: number;
  minGunPitch: number;
  maxGunPitch: number;
  stabilized: boolean;
  radius: number;
  halfW: number;
  halfL: number;
  height: number;
  turretY: number;
  turretRoofHeight: number;
  camPivotClearance: number;
  gunEyeForward: number;
  cameraDist: number;
  cameraHeight: number;
  primaryAmmo: number;
  primaryReloadSec: number;
  primaryCooldownSec: number;
  primaryDamage: number;
  primarySplashRadius: number;
  primaryShellSpeed: number;
  secondaryCooldownSec: number;
  secondaryDamage: number;
  hasSecondary: boolean;
  smallArmsMult: number;
  heavyApMult: number;
  explosiveMult: number;
  rearCritMult: number;
  ramMinSpeed: number;
  ramKillSpeed: number;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  tank: {
    type: 'tank',
    codeName: 'MBT «TUX-90M»',
    maxHp: 520,
    maxSpeed: 16.4, // ~59 km/h road, ~67 km/h boost (authentic T-90M)
    boostMult: 1.14,
    reverseSpeed: 7.8,
    accel: 9.8,
    brake: 18.5,
    turnRate: 1.38,
    pivotInPlace: true,
    wheelbase: 4.5,
    maxSteerRad: 0.34,
    highSpeedSteerScale: 0.72,
    yawAccel: 5.2,
    lateralGripRoad: 17.5,
    lateralGripOffroad: 15.2, // Wide tracks bite hard even in desert sand
    offroadSpeedMult: 0.94,
    rollingDrag: 1.85,
    aeroDrag: 0.011,
    slopeGravityMult: 0.92,
    gearCount: 5,
    turretTurnRate: 2.75,
    turretYawAccel: 14.0,
    minGunPitch: -0.14, // -8 deg depression
    maxGunPitch: 0.35, // +20 deg elevation
    stabilized: true,
    radius: 2.75,
    halfW: 1.95,
    halfL: 3.4,
    height: 2.65,
    turretY: 1.58,
    turretRoofHeight: 1.36,
    camPivotClearance: 1.38,
    gunEyeForward: 0.7,
    cameraDist: 10.6,
    cameraHeight: 4.35,
    primaryAmmo: 1,
    primaryReloadSec: 2.35,
    primaryCooldownSec: 2.35,
    primaryDamage: 225,
    primarySplashRadius: 7.8,
    primaryShellSpeed: 112,
    secondaryCooldownSec: 0.1,
    secondaryDamage: 24,
    hasSecondary: true,
    smallArmsMult: 0.0,
    heavyApMult: 0.0,
    explosiveMult: 1.0,
    rearCritMult: 1.5,
    ramMinSpeed: 2.8,
    ramKillSpeed: 5.5,
  },
  ifv: {
    type: 'ifv',
    codeName: 'IFV «BASH-80»',
    maxHp: 340,
    maxSpeed: 22.4, // ~81 km/h road, ~98 km/h boost (authentic BTR-82A / Bumerang)
    boostMult: 1.2,
    reverseSpeed: 10.2,
    accel: 13.8,
    brake: 21.0,
    turnRate: 1.72,
    pivotInPlace: false, // Authentic 8x8 wheeled steering (with low-speed tight assist)
    wheelbase: 3.9,
    maxSteerRad: 0.44,
    highSpeedSteerScale: 0.48,
    yawAccel: 7.4,
    lateralGripRoad: 11.2,
    lateralGripOffroad: 7.4,
    offroadSpeedMult: 0.89,
    rollingDrag: 1.35,
    aeroDrag: 0.0085,
    slopeGravityMult: 0.95,
    gearCount: 6,
    turretTurnRate: 4.2,
    turretYawAccel: 22.0,
    minGunPitch: -0.16, // -9 deg depression
    maxGunPitch: 0.58, // +33 deg anti-ridge / anti-air elevation
    stabilized: true,
    radius: 2.45,
    halfW: 1.72,
    halfL: 3.08,
    height: 2.48,
    turretY: 1.78,
    turretRoofHeight: 1.06,
    camPivotClearance: 1.28,
    gunEyeForward: 0.55,
    cameraDist: 9.4,
    cameraHeight: 4.05,
    primaryAmmo: 10,
    primaryReloadSec: 2.2,
    primaryCooldownSec: 0.22,
    primaryDamage: 56,
    primarySplashRadius: 3.4,
    primaryShellSpeed: 138,
    secondaryCooldownSec: 4.5,
    secondaryDamage: 180,
    hasSecondary: true,
    smallArmsMult: 0.0,
    heavyApMult: 0.22,
    explosiveMult: 1.12,
    rearCritMult: 1.45,
    ramMinSpeed: 3.4,
    ramKillSpeed: 6.5,
  },
  buggy: {
    type: 'buggy',
    codeName: 'HMMWV «SUDO-4x4»',
    maxHp: 220,
    maxSpeed: 29.4, // ~106 km/h road, ~125 km/h boost (fast M1151 desert patrol)
    boostMult: 1.22,
    reverseSpeed: 12.2,
    accel: 20.5,
    brake: 26.5,
    turnRate: 2.35,
    pivotInPlace: false,
    wheelbase: 3.05,
    maxSteerRad: 0.52,
    highSpeedSteerScale: 0.42,
    yawAccel: 10.5,
    lateralGripRoad: 9.6,
    lateralGripOffroad: 5.8, // Expressive controlled desert drift!
    offroadSpeedMult: 0.91,
    rollingDrag: 1.05,
    aeroDrag: 0.0068,
    slopeGravityMult: 1.0,
    gearCount: 5,
    turretTurnRate: 6.0,
    turretYawAccel: 34.0,
    minGunPitch: -0.18,
    maxGunPitch: 0.68,
    stabilized: false, // Manual roof M2HB pintle turret
    radius: 1.95,
    halfW: 1.35,
    halfL: 2.38,
    height: 2.25,
    turretY: 1.94,
    turretRoofHeight: 0.86,
    camPivotClearance: 1.14,
    gunEyeForward: 0.35,
    cameraDist: 7.8,
    cameraHeight: 3.55,
    primaryAmmo: 50,
    primaryReloadSec: 2.1,
    primaryCooldownSec: 0.11,
    primaryDamage: 30,
    primarySplashRadius: 0,
    primaryShellSpeed: 235,
    secondaryCooldownSec: 0,
    secondaryDamage: 0,
    hasSecondary: false,
    smallArmsMult: 0.14,
    heavyApMult: 0.45,
    explosiveMult: 1.28,
    rearCritMult: 1.2,
    ramMinSpeed: 4.2,
    ramKillSpeed: 8.0,
  },
};

/**
 * Pure-JS procedural 128×128 military vehicle surface albedo & bump textures (zero DOM Canvas dependency —
 * works identically in WebGL and Node Vitest!).
 */
function makeVehicleDataTexture(
  kind: 'rha_desert' | 'rha_olive' | 'era_tile' | 'track_tread' | 'louver' | 'rha_bump' | 'era_bump' | 'track_bump',
  size = 128
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let seed =
    kind === 'rha_desert' || kind === 'rha_bump'
      ? 1901
      : kind === 'rha_olive'
        ? 2803
        : kind === 'era_tile' || kind === 'era_bump'
          ? 3709
          : kind === 'track_tread' || kind === 'track_bump'
            ? 4603
            : 5507;

  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 24) / 255;
  };

  const panelStep = Math.max(32, size >> 1);
  const eraStep = Math.max(16, size >> 2);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 128;
      let g = 128;
      let b = 128;
      const n = (rand() - 0.5) * 11;
      const px = x % panelStep;
      const py = y % panelStep;

      if (kind === 'rha_desert') {
        const blotch =
          Math.sin(x * 0.065 + Math.cos(y * 0.055) * 2.1) * 11 +
          Math.cos((x - y) * 0.048) * 7;
        const seam =
          px === 0 || py === 0
            ? -32
            : px === 1 || py === 1
              ? 14
              : px === panelStep - 1 || py === panelStep - 1
                ? -14
                : 0;
        const bolt =
          (px === 5 || px === panelStep - 5 || px === 6 || px === panelStep - 6) &&
          (py === 5 || py === panelStep - 5 || py === 6 || py === panelStep - 6)
            ? -30
            : 0;
        const grime = Math.sin(x * 0.22) * (y > size * 0.65 ? -10 : 0);
        const edgeWear = (px === 2 || py === 2) && rand() > 0.72 ? 20 : 0;
        r = 194 + blotch + seam + bolt + grime + edgeWear + n;
        g = 171 + blotch * 0.85 + seam + bolt + grime + edgeWear * 0.9 + n * 0.9;
        b = 132 + blotch * 0.6 + seam + bolt + grime + edgeWear * 0.85 + n * 0.8;
      } else if (kind === 'rha_olive') {
        const camo =
          Math.sin(x * 0.06 + y * 0.045) + Math.cos(x * 0.04 - y * 0.075) > 0.42 ? -17 : 6;
        const seam = px === 0 || py === 0 ? -28 : px === 1 || py === 1 ? 12 : 0;
        const rivet =
          (x % (panelStep >> 1) === 4 || x % (panelStep >> 1) === (panelStep >> 1) - 4) &&
          (py === 4 || py === panelStep - 4)
            ? -26
            : 0;
        const wear = (px === 2 || py === 2) && rand() > 0.75 ? 18 : 0;
        r = 104 + camo * 0.85 + seam + rivet + wear + n * 0.8;
        g = 118 + camo + seam + rivet + wear + n * 0.9;
        b = 92 + camo * 0.7 + seam + rivet + wear + n * 0.8;
      } else if (kind === 'rha_bump') {
        const seam = px === 0 || py === 0 ? -95 : px === 1 || py === 1 ? 38 : 0;
        const bolt =
          (px === 5 || px === panelStep - 5) && (py === 5 || py === panelStep - 5) ? 75 : 0;
        const v = 128 + seam + bolt + n * 1.4;
        r = g = b = v;
      } else if (kind === 'era_tile') {
        const bx = x % eraStep;
        const by = y % eraStep;
        const border =
          bx === 0 || by === 0
            ? -44
            : bx === 1 || by === 1
              ? 18
              : bx === eraStep - 1 || by === eraStep - 1
                ? -22
                : 0;
        const stud =
          (bx === 4 || bx === eraStep - 4) && (by === 4 || by === eraStep - 4) ? -28 : 0;
        const centerPlate = bx > 5 && bx < eraStep - 5 && by > 5 && by < eraStep - 5 ? 6 : 0;
        r = 148 + border + stud + centerPlate + n * 0.75;
        g = 138 + border + stud + centerPlate + n * 0.75;
        b = 110 + border * 0.8 + stud + centerPlate * 0.8 + n * 0.7;
      } else if (kind === 'era_bump') {
        const bx = x % eraStep;
        const by = y % eraStep;
        const border =
          bx === 0 || by === 0
            ? -110
            : bx === 1 || by === 1
              ? 45
              : bx === eraStep - 1 || by === eraStep - 1
                ? -45
                : 10;
        const stud = (bx === 4 || bx === eraStep - 4) && (by === 4 || by === eraStep - 4) ? 80 : 0;
        const v = 128 + border + stud + n;
        r = g = b = v;
      } else if (kind === 'track_tread') {
        const ty = y % 12;
        const rib = ty < 3 ? 28 : ty === 3 ? -22 : 0;
        const centerGuide = Math.abs(x - size * 0.5) < 6 ? 18 : 0;
        const padGap = Math.abs(x - size * 0.25) < 3 || Math.abs(x - size * 0.75) < 3 ? -16 : 0;
        const v = 38 + rib + centerGuide + padGap + n * 0.5;
        r = v * 1.04;
        g = v * 1.0;
        b = v * 0.96;
      } else if (kind === 'track_bump') {
        const ty = y % 12;
        const rib = ty < 3 ? 95 : ty === 3 ? -75 : -10;
        const centerGuide = Math.abs(x - size * 0.5) < 6 ? 45 : 0;
        const v = 128 + rib + centerGuide + n;
        r = g = b = v;
      } else {
        const ly = y % 8;
        const slat = ly < 3 ? -34 : ly === 3 ? 22 : 5;
        const frame = x < 4 || x > size - 5 ? 18 : 0;
        const v = 46 + slat + frame + n * 0.4;
        r = v * 0.96;
        g = v * 1.0;
        b = v * 1.06;
      }

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  if (!kind.endsWith('_bump')) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  const isTrack = kind === 'track_tread' || kind === 'track_bump';
  tex.repeat.set(isTrack ? 1 : 2, isTrack ? 6 : 2);
  tex.needsUpdate = true;
  return tex;
}

function makeVehicleShadowFallbackTex(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x + 0.5 - half) / half;
      const dy = Math.abs(y + 0.5 - half) / half;
      const boxDist = Math.hypot(Math.max(0, dx - 0.35) / 0.65, Math.max(0, dy - 0.35) / 0.65);
      const a = Math.pow(Math.max(0, 1 - boxDist), 1.65) * 168;
      const idx = (y * size + x) * 4;
      data[idx] = 8;
      data[idx + 1] = 12;
      data[idx + 2] = 18;
      data[idx + 3] = Math.round(a);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

export interface VehicleAssetCache {
  hullMat: THREE.MeshStandardMaterial;
  hullDesertMat: THREE.MeshStandardMaterial;
  hullAccentMat: THREE.MeshStandardMaterial;
  eraMat: THREE.MeshStandardMaterial;
  rubberMat: THREE.MeshStandardMaterial;
  trackMat: THREE.MeshStandardMaterial;
  louverMat: THREE.MeshStandardMaterial;
  rimMat: THREE.MeshStandardMaterial;
  steelDarkMat: THREE.MeshStandardMaterial;
  steelBrightMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  ballisticGlassMat: THREE.MeshStandardMaterial;
  opticLensMat: THREE.MeshStandardMaterial;
  opticAmberMat: THREE.MeshStandardMaterial;
  lampOnMat: THREE.MeshStandardMaterial;
  lampOffMat: THREE.MeshStandardMaterial;
  turnSignalMat: THREE.MeshStandardMaterial;
  brakeOffMat: THREE.MeshStandardMaterial;
  brakeOnMat: THREE.MeshStandardMaterial;
  hazardMat: THREE.MeshStandardMaterial;
  crateMat: THREE.MeshStandardMaterial;
  woodLogMat: THREE.MeshStandardMaterial;
  jerrycanMat: THREE.MeshStandardMaterial;
  missileTipMat: THREE.MeshStandardMaterial;
  stripeBlueMat: THREE.MeshStandardMaterial;
  stripeRedMat: THREE.MeshStandardMaterial;
  stripeNeutralMat: THREE.MeshStandardMaterial;
  muzzleFlashMat: THREE.MeshBasicMaterial;
  contactShadowMat: THREE.MeshBasicMaterial;
  wheelVertexMat: THREE.MeshStandardMaterial;
  // Destruction & scorched wreck shared materials
  wreckCharMat: THREE.MeshStandardMaterial;
  wreckRustMat: THREE.MeshStandardMaterial;
  wreckEmberMat: THREE.MeshBasicMaterial;
  // Shared debris geometries
  debrisPlateGeo: THREE.BoxGeometry;
  debrisWheelGeo: THREE.CylinderGeometry;
  mergedGroups: Map<string, Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }>>;
  sharedGeos: Map<string, THREE.BufferGeometry>;
  getSharedGeo: <T extends THREE.BufferGeometry>(key: string, factory: () => T) => T;
  disposableGeos: THREE.BufferGeometry[];
  disposableTexs: THREE.Texture[];
  assets?: AssetBank;
  dispose: () => void;
}

export function createVehicleAssetCache(textures: TextureLibrary, assets?: AssetBank): VehicleAssetCache {
  const desertTex = makeVehicleDataTexture('rha_desert', 128);
  const oliveTex = makeVehicleDataTexture('rha_olive', 128);
  const eraTex = makeVehicleDataTexture('era_tile', 128);
  const trackTex = makeVehicleDataTexture('track_tread', 128);
  const louverTex = makeVehicleDataTexture('louver', 128);
  const shadowTex = makeVehicleShadowFallbackTex();
  const disposableTexs: THREE.Texture[] = [
    desertTex,
    oliveTex,
    eraTex,
    trackTex,
    louverTex,
    shadowTex,
  ];

  const armorPbr = textures.pbr?.armor_steel;
  const woodPbr = textures.pbr?.wood_planks;
  const armorNor = armorPbr?.nor ?? null;
  const armorNorScale = new THREE.Vector2(0.42, 0.42);

  // Full PBR military vehicle materials with Poly Haven armored steel micro-relief & HDRI sky reflections!
  const hullMat = new THREE.MeshStandardMaterial({
    map: oliveTex,
    normalMap: armorNor,
    normalScale: armorNorScale,
    color: 0xc2ccb8,
    roughness: 0.64,
    metalness: 0.28,
    envMapIntensity: 0.95,
  });
  const hullDesertMat = new THREE.MeshStandardMaterial({
    map: desertTex,
    normalMap: armorNor,
    normalScale: armorNorScale,
    color: 0xe8dcc2,
    roughness: 0.68,
    metalness: 0.22,
    envMapIntensity: 0.9,
  });
  const hullAccentMat = new THREE.MeshStandardMaterial({
    map: textures.armorPlate,
    normalMap: armorNor,
    normalScale: armorNorScale,
    color: 0x4a5560,
    roughness: 0.52,
    metalness: 0.48,
    envMapIntensity: 1.05,
  });
  const eraMat = new THREE.MeshStandardMaterial({
    map: eraTex,
    normalMap: armorNor,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: 0xd4cab2,
    roughness: 0.62,
    metalness: 0.26,
    envMapIntensity: 0.92,
  });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.88, metalness: 0.04 });
  const trackMat = new THREE.MeshStandardMaterial({
    map: trackTex,
    color: 0x8b929c,
    roughness: 0.72,
    metalness: 0.44,
    envMapIntensity: 0.85,
  });
  const wheelVertexMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.22,
    envMapIntensity: 0.85,
  });
  const louverMat = new THREE.MeshStandardMaterial({
    map: louverTex,
    color: 0x8e98a4,
    roughness: 0.54,
    metalness: 0.52,
    envMapIntensity: 1.0,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x62707d,
    roughness: 0.34,
    metalness: 0.78,
    envMapIntensity: 1.25,
  });
  const steelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2c343e,
    normalMap: armorNor,
    normalScale: new THREE.Vector2(0.3, 0.3),
    roughness: 0.38,
    metalness: 0.78,
    envMapIntensity: 1.2,
  });
  const steelBrightMat = new THREE.MeshStandardMaterial({
    color: 0x9aa8b8,
    roughness: 0.22,
    metalness: 0.92,
    envMapIntensity: 1.45,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdca836,
    roughness: 0.22,
    metalness: 0.9,
    envMapIntensity: 1.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0c263e,
    roughness: 0.08,
    metalness: 0.28,
    envMapIntensity: 1.75,
  });
  const ballisticGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1e5070,
    roughness: 0.08,
    metalness: 0.22,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    envMapIntensity: 1.7,
  });
  const opticLensMat = new THREE.MeshStandardMaterial({
    color: 0x22e8c8,
    emissive: new THREE.Color(0x22e8c8),
    emissiveIntensity: 1.85,
    roughness: 0.1,
    metalness: 0.2,
  });
  const opticAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.65,
    roughness: 0.14,
    metalness: 0.2,
  });
  const lampOnMat = new THREE.MeshStandardMaterial({
    color: 0xfff6d1,
    emissive: new THREE.Color(0xfff0b8),
    emissiveIntensity: 2.35,
    roughness: 0.12,
    metalness: 0.05,
  });
  const lampOffMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b0,
    roughness: 0.22,
    metalness: 0.35,
  });
  const turnSignalMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: new THREE.Color(0xb45309),
    emissiveIntensity: 0.5,
    roughness: 0.24,
    metalness: 0.1,
  });
  const brakeOffMat = new THREE.MeshStandardMaterial({ color: 0x6b1717, roughness: 0.28, metalness: 0.12 });
  const brakeOnMat = new THREE.MeshStandardMaterial({
    color: 0xff2e2e,
    emissive: new THREE.Color(0xff2222),
    emissiveIntensity: 2.4,
    roughness: 0.15,
    metalness: 0.05,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: textures.hazardStripe,
    roughness: 0.64,
    metalness: 0.16,
  });
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.woodCrate,
    normalMap: woodPbr?.nor ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.78,
    metalness: 0.04,
  });
  const woodLogMat = new THREE.MeshStandardMaterial({
    map: textures.gunWood,
    normalMap: woodPbr?.nor ?? null,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0x8b6748,
    roughness: 0.85,
    metalness: 0.02,
  });
  const jerrycanMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.42,
    metalness: 0.42,
    envMapIntensity: 1.0,
  });
  const missileTipMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.28 });
  const stripeBlueMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: new THREE.Color(0x0284c7),
    emissiveIntensity: 0.35,
    roughness: 0.42,
    metalness: 0.18,
  });
  const stripeRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: new THREE.Color(0xdc2626),
    emissiveIntensity: 0.35,
    roughness: 0.42,
    metalness: 0.18,
  });
  const stripeNeutralMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.46,
    metalness: 0.16,
  });
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    map: textures.muzzleFlash,
    color: 0xffdf7a,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const wreckCharMat = new THREE.MeshStandardMaterial({
    map: textures.armorPlate,
    normalMap: armorNor,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: 0x1d2026,
    roughness: 0.88,
    metalness: 0.25,
  });
  const wreckRustMat = new THREE.MeshStandardMaterial({
    map: textures.armorPlate,
    normalMap: armorNor,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: 0x523122,
    roughness: 0.9,
    metalness: 0.22,
  });
  const wreckEmberMat = new THREE.MeshBasicMaterial({ color: 0xff5e1a, toneMapped: false });

  const debrisPlateGeo = new THREE.BoxGeometry(0.95, 0.16, 0.72);
  const debrisWheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.36, 10);
  debrisWheelGeo.rotateZ(Math.PI / 2);

  const disposableGeos: THREE.BufferGeometry[] = [debrisPlateGeo, debrisWheelGeo];

  const allMats: THREE.Material[] = [
    hullMat,
    hullDesertMat,
    hullAccentMat,
    eraMat,
    rubberMat,
    trackMat,
    louverMat,
    rimMat,
    steelDarkMat,
    steelBrightMat,
    brassMat,
    glassMat,
    ballisticGlassMat,
    opticLensMat,
    opticAmberMat,
    lampOnMat,
    lampOffMat,
    turnSignalMat,
    brakeOffMat,
    brakeOnMat,
    hazardMat,
    crateMat,
    woodLogMat,
    jerrycanMat,
    missileTipMat,
    stripeBlueMat,
    stripeRedMat,
    stripeNeutralMat,
    muzzleFlashMat,
    contactShadowMat,
    wheelVertexMat,
    wreckCharMat,
    wreckRustMat,
    wreckEmberMat,
  ];

  const mergedGroups = new Map<string, Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }>>();
  const sharedGeos = new Map<string, THREE.BufferGeometry>();
  const getSharedGeo = <T extends THREE.BufferGeometry>(key: string, factory: () => T): T => {
    const existing = sharedGeos.get(key);
    if (existing) return existing as T;
    const created = factory();
    sharedGeos.set(key, created);
    disposableGeos.push(created);
    return created;
  };

  return {
    hullMat,
    hullDesertMat,
    hullAccentMat,
    eraMat,
    rubberMat,
    trackMat,
    louverMat,
    rimMat,
    steelDarkMat,
    steelBrightMat,
    brassMat,
    glassMat,
    ballisticGlassMat,
    opticLensMat,
    opticAmberMat,
    lampOnMat,
    lampOffMat,
    turnSignalMat,
    brakeOffMat,
    brakeOnMat,
    hazardMat,
    crateMat,
    woodLogMat,
    jerrycanMat,
    missileTipMat,
    stripeBlueMat,
    stripeRedMat,
    stripeNeutralMat,
    muzzleFlashMat,
    contactShadowMat,
    wheelVertexMat,
    wreckCharMat,
    wreckRustMat,
    wreckEmberMat,
    debrisPlateGeo,
    debrisWheelGeo,
    mergedGroups,
    sharedGeos,
    getSharedGeo,
    disposableGeos,
    disposableTexs,
    assets,
    dispose: () => {
      mergedGroups.clear();
      sharedGeos.clear();
      for (const g of disposableGeos) g.dispose();
      for (const m of allMats) m.dispose();
      for (const t of disposableTexs) t.dispose();
    },
  };
}

/**
 * Lightweight per-group static mesh batcher: merges dozens of sculpted armor plates, louvers, ERA
 * tiles, slat bars, and extruded hulls per material into ~5–8 draw calls for buttery 60 FPS!
 */
class VehiclePartBatcher {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private tmpMat = new THREE.Matrix4();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  private tmpScale = new THREE.Vector3(1, 1, 1);

  private pushGeo(
    mat: THREE.Material,
    raw: THREE.BufferGeometry,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): void {
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (g !== raw) raw.dispose();
    // Ensure consistent position/normal/uv attributes across Box/Cylinder/Extrude geometries
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }

    if (x !== 0 || y !== 0 || z !== 0 || rx !== 0 || ry !== 0 || rz !== 0) {
      this.tmpPos.set(x, y, z);
      this.tmpEuler.set(rx, ry, rz, 'XYZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      g.applyMatrix4(this.tmpMat);
    }

    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(g);
  }

  addBox(
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): void {
    this.pushGeo(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  }

  addCyl(
    mat: THREE.Material,
    rt: number,
    rb: number,
    h: number,
    segs: number,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): void {
    this.pushGeo(mat, new THREE.CylinderGeometry(rt, rb, h, segs), x, y, z, rx, ry, rz);
  }

  addCone(
    mat: THREE.Material,
    r: number,
    h: number,
    segs: number,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0
  ): void {
    this.pushGeo(mat, new THREE.ConeGeometry(r, h, segs), x, y, z, rx, ry, rz);
  }

  /**
   * Extrudes a 2D side silhouette [(z, y), ...] symmetrically across width along X!
   * Ideal for authentic sloped glacis MBT hulls, boat-shaped amphibious IFVs, and angled hoods.
   */
  addSideProfile(
    mat: THREE.Material,
    pts: Array<[number, number]>,
    width: number,
    x = 0,
    y = 0,
    z = 0,
    bevel = 0.035
  ): void {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.closePath();
    const depth = Math.max(0.05, width - bevel * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
      curveSegments: 1,
    });
    g.translate(0, 0, -depth * 0.5);
    g.rotateY(-Math.PI / 2);
    // Normalize extruded UVs to world-meter scale so armor textures tile cleanly
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 0.42, uv.getY(i) * 0.42);
    }
    this.pushGeo(mat, g, x, y, z);
  }

  /**
   * Extrudes a 2D top-down plan silhouette [(x, forwardDist = -z), ...] upward along +Y!
   * Ideal for sculpted welded arrowhead MBT turrets & faceted unmanned IFV combat modules!
   */
  addPlanProfile(
    mat: THREE.Material,
    pts: Array<[number, number]>,
    height: number,
    x = 0,
    y = 0,
    z = 0,
    bevel = 0.04
  ): void {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.closePath();
    const depth = Math.max(0.04, height - bevel * 2);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 1,
      curveSegments: 1,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, bevel, 0);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * 0.48, uv.getY(i) * 0.48);
    }
    this.pushGeo(mat, g, x, y, z);
  }

  buildSingleVertexColoredGeo(): THREE.BufferGeometry | null {
    const all: THREE.BufferGeometry[] = [];
    for (const [mat, geos] of this.buckets.entries()) {
      const col = (mat as THREE.MeshPhongMaterial).color ?? new THREE.Color(0x808080);
      for (const g of geos) {
        const count = g.attributes.position.count;
        const arr = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          arr[i * 3] = col.r;
          arr[i * 3 + 1] = col.g;
          arr[i * 3 + 2] = col.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        all.push(g);
      }
    }
    this.buckets.clear();
    if (all.length === 0) return null;
    const merged = mergeGeometries(all, false);
    for (const g of all) g.dispose();
    return merged ?? null;
  }

  /**
   * Flushes all accumulated parts into a SINGLE vertex-colored mesh (1 draw call total!),
   * used to collapse multi-material military wheels into 1 draw call per wheel!
   */
  flushSingleVertexColored(
    parent: THREE.Object3D,
    sharedVertexMat: THREE.Material,
    castShadow: boolean,
    disposableGeos: THREE.BufferGeometry[]
  ): THREE.Mesh | null {
    const merged = this.buildSingleVertexColoredGeo();
    if (!merged) return null;
    disposableGeos.push(merged);
    const mesh = new THREE.Mesh(merged, sharedVertexMat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  flush(parent: THREE.Object3D, castShadow: boolean, disposableGeos: THREE.BufferGeometry[]): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [mat, geos] of this.buckets.entries()) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      disposableGeos.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow && !mat.transparent;
      mesh.receiveShadow = !mat.transparent;
      parent.add(mesh);
      out.push(mesh);
    }
    this.buckets.clear();
    return out;
  }

  flushCached(cache: VehicleAssetCache, key: string, parent: THREE.Object3D, castShadow: boolean): THREE.Mesh[] {
    let entries = cache.mergedGroups.get(key);
    if (!entries) {
      entries = [];
      for (const [mat, geos] of this.buckets.entries()) {
        if (geos.length === 0) continue;
        const merged = mergeGeometries(geos, false);
        for (const g of geos) g.dispose();
        if (!merged) continue;
        cache.disposableGeos.push(merged);
        entries.push({ geo: merged, mat });
      }
      cache.mergedGroups.set(key, entries);
    } else {
      for (const geos of this.buckets.values()) {
        for (const g of geos) g.dispose();
      }
    }
    this.buckets.clear();
    const out: THREE.Mesh[] = [];
    for (let i = 0; i < entries.length; i++) {
      const mat = entries[i].mat;
      const mesh = new THREE.Mesh(entries[i].geo, mat);
      mesh.castShadow = castShadow && !mat.transparent;
      mesh.receiveShadow = !mat.transparent;
      parent.add(mesh);
      out.push(mesh);
    }
    return out;
  }

  static attachCached(
    cache: VehicleAssetCache,
    key: string,
    parent: THREE.Object3D,
    castShadow: boolean,
    buildFn: (b: VehiclePartBatcher) => void
  ): THREE.Mesh[] {
    const existing = cache.mergedGroups.get(key);
    if (existing) {
      const out: THREE.Mesh[] = [];
      for (let i = 0; i < existing.length; i++) {
        const mat = existing[i].mat;
        const mesh = new THREE.Mesh(existing[i].geo, mat);
        mesh.castShadow = castShadow && !mat.transparent;
        mesh.receiveShadow = !mat.transparent;
        parent.add(mesh);
        out.push(mesh);
      }
      return out;
    }
    const b = new VehiclePartBatcher();
    buildFn(b);
    return b.flushCached(cache, key, parent, castShadow);
  }
}

export interface VehicleRaycastHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  localZ: number;
  rearHit: boolean;
  part: 'hull' | 'turret';
}

export interface VehicleActorCollisionResult {
  collided: boolean;
  groundedOnRoof: boolean;
  normalX: number;
  normalZ: number;
}

export interface VehicleRamHit {
  damage: number;
  lethal: boolean;
  closingSpeed: number;
  normalX: number;
  normalZ: number;
  knockbackX: number;
  knockbackY: number;
  knockbackZ: number;
  contactX: number;
  contactY: number;
  contactZ: number;
}

export interface VehicleDamageResult {
  appliedDamage: number;
  destroyed: boolean;
  ricochet: boolean;
  rearCrit: boolean;
}

export interface VehicleCameraPose {
  position: THREE.Vector3;
  lookTarget: THREE.Vector3;
  direction: THREE.Vector3;
  fellBackToFirstPerson: boolean;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Reusable exact OBB raycast helper shared by both live MilitaryVehicle (hull & turret) and persistent VehicleWreck cover!
 */
function raycastYawAlignedBox(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  pos: THREE.Vector3,
  yaw: number,
  halfW: number,
  halfL: number,
  height: number,
  minY = 0.12,
  part: 'hull' | 'turret' = 'hull'
): VehicleRaycastHit | null {
  const cx = pos.x;
  const cy = pos.y + (minY + height) * 0.5;
  const cz = pos.z;
  const rx = cx - origin.x;
  const ry = cy - origin.y;
  const rz = cz - origin.z;
  const proj = rx * dir.x + ry * dir.y + rz * dir.z;
  const boundR = Math.hypot(halfW, halfL, (height - minY) * 0.5) + 0.6;
  if (proj < -boundR || proj > maxDist + boundR) return null;
  const perpSq = rx * rx + ry * ry + rz * rz - proj * proj;
  if (perpSq > boundR * boundR) return null;

  const c = Math.cos(-yaw);
  const s = Math.sin(-yaw);
  const ox = (origin.x - pos.x) * c + (origin.z - pos.z) * s;
  const oy = origin.y - pos.y;
  const oz = -(origin.x - pos.x) * s + (origin.z - pos.z) * c;

  const dx = dir.x * c + dir.z * s;
  const dy = dir.y;
  const dz = -dir.x * s + dir.z * c;

  const minX = -halfW;
  const maxX = halfW;
  const maxY = height;
  const minZ = -halfL;
  const maxZ = halfL;

  const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : 1e12;
  const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : 1e12;
  const invDz = Math.abs(dz) > 1e-8 ? 1 / dz : 1e12;

  let t1 = (minX - ox) * invDx;
  let t2 = (maxX - ox) * invDx;
  let nx = -1;
  if (t1 > t2) {
    const tmp = t1;
    t1 = t2;
    t2 = tmp;
    nx = 1;
  }
  let tmin = t1;
  let tmax = t2;
  let hitNx = nx;
  let hitNy = 0;
  let hitNz = 0;

  t1 = (minY - oy) * invDy;
  t2 = (maxY - oy) * invDy;
  let ny = -1;
  if (t1 > t2) {
    const tmp = t1;
    t1 = t2;
    t2 = tmp;
    ny = 1;
  }
  if (t1 > tmin) {
    tmin = t1;
    hitNx = 0;
    hitNy = ny;
    hitNz = 0;
  }
  if (t2 < tmax) tmax = t2;
  if (tmin > tmax) return null;

  t1 = (minZ - oz) * invDz;
  t2 = (maxZ - oz) * invDz;
  let nz = -1;
  if (t1 > t2) {
    const tmp = t1;
    t1 = t2;
    t2 = tmp;
    nz = 1;
  }
  if (t1 > tmin) {
    tmin = t1;
    hitNx = 0;
    hitNy = 0;
    hitNz = nz;
  }
  if (t2 < tmax) tmax = t2;
  if (tmin > tmax || tmin < 0.05 || tmin > maxDist) return null;

  const localHitZ = oz + dz * tmin;
  const rearHit = localHitZ > halfL * 0.42;

  const cw = Math.cos(yaw);
  const sw = Math.sin(yaw);
  const worldNx = hitNx * cw + hitNz * sw;
  const worldNz = -hitNx * sw + hitNz * cw;

  return {
    distance: tmin,
    point: new THREE.Vector3().copy(origin).addScaledVector(dir, tmin),
    normal: new THREE.Vector3(worldNx, hitNy, worldNz).normalize(),
    localZ: localHitZ,
    rearHit,
    part,
  };
}

function getVehicleMass(type: VehicleType): number {
  return type === 'tank' ? 46 : type === 'ifv' ? 16 : 5.5;
}

/**
 * Exact 2D Oriented Bounding Box Separating Axis Theorem (SAT) collision between two vehicles!
 * Handles rectangular hull profiles, vertical bridge/wadi separation, mass-weighted pushout,
 * momentum transfer, and realistic suspension shock jolts.
 */
function resolveVehicleVsVehicleOBB(a: MilitaryVehicle, b: MilitaryVehicle): boolean {
  if (Math.abs(a.pos.y - b.pos.y) > 2.8) return false;
  const dx = a.pos.x - b.pos.x;
  const dz = a.pos.z - b.pos.z;
  const broadR = a.spec.halfL + b.spec.halfL + 1.5;
  if (dx * dx + dz * dz > broadR * broadR) return false;

  const arx = Math.cos(a.yaw);
  const arz = -Math.sin(a.yaw);
  const afx = -Math.sin(a.yaw);
  const afz = -Math.cos(a.yaw);

  const brx = Math.cos(b.yaw);
  const brz = -Math.sin(b.yaw);
  const bfx = -Math.sin(b.yaw);
  const bfz = -Math.cos(b.yaw);

  const axes: Array<[number, number]> = [
    [arx, arz],
    [afx, afz],
    [brx, brz],
    [bfx, bfz],
  ];

  let minOverlap = Infinity;
  let mtvX = 0;
  let mtvZ = 0;

  for (let i = 0; i < 4; i++) {
    const ux = axes[i][0];
    const uz = axes[i][1];
    const centerProj = dx * ux + dz * uz;
    const projA =
      a.spec.halfW * Math.abs(arx * ux + arz * uz) +
      a.spec.halfL * Math.abs(afx * ux + afz * uz);
    const projB =
      b.spec.halfW * Math.abs(brx * ux + brz * uz) +
      b.spec.halfL * Math.abs(bfx * ux + bfz * uz);
    const overlap = projA + projB - Math.abs(centerProj);
    if (overlap <= 0) return false;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = centerProj >= 0 ? 1 : -1;
      mtvX = ux * sign;
      mtvZ = uz * sign;
    }
  }

  const invA = 1 / getVehicleMass(a.type);
  const invB = 1 / getVehicleMass(b.type);
  const invSum = invA + invB;
  const wA = invA / invSum;
  const wB = invB / invSum;

  a.pos.x += mtvX * minOverlap * wA;
  a.pos.z += mtvZ * minOverlap * wA;
  b.pos.x -= mtvX * minOverlap * wB;
  b.pos.z -= mtvZ * minOverlap * wB;

  const relVn = (a.vel.x - b.vel.x) * mtvX + (a.vel.z - b.vel.z) * mtvZ;
  if (relVn < 0) {
    const restitution = 0.16;
    const j = (-(1 + restitution) * relVn) / invSum;
    a.vel.x += mtvX * j * invA;
    a.vel.z += mtvZ * j * invA;
    b.vel.x -= mtvX * j * invB;
    b.vel.z -= mtvZ * j * invB;

    a.speed = a.vel.x * afx + a.vel.z * afz;
    a.latSpeed = a.vel.x * arx + a.vel.z * arz;
    b.speed = b.vel.x * bfx + b.vel.z * bfz;
    b.latSpeed = b.vel.x * brx + b.vel.z * brz;

    const impactMag = Math.min(0.6, Math.abs(relVn) * 0.04);
    if (impactMag > 0.08) {
      a.applyCollisionShock(mtvX, mtvZ, impactMag * wA * 1.4);
      b.applyCollisionShock(-mtvX, -mtvZ, impactMag * wB * 1.4);
    }
  }

  return true;
}

export class MilitaryVehicle {
  readonly id: string;
  readonly type: VehicleType;
  readonly spec: VehicleSpec;
  readonly spawnDef: VehicleSpawnDef;
  readonly root = new THREE.Group();
  readonly hullGroup = new THREE.Group();
  readonly turretGroup = new THREE.Group();
  readonly gunPivot = new THREE.Group();
  readonly muzzleNode = new THREE.Object3D();
  /** Exact 3D optical aperture mounted on gunPivot — guaranteed unobstructed across all pitches & slopes! */
  readonly gunnerOpticNode = new THREE.Object3D();

  private cache: VehicleAssetCache;
  private ownedGeos: THREE.BufferGeometry[] = [];
  private instancedWheelGroups: Array<{
    mesh: THREE.InstancedMesh;
    slots: Array<{ x: number; y: number; z: number; isLeft: boolean; steerable: boolean; sideIdx: number; spin: number }>;
  }> = [];
  private pendingWheelMap = new Map<
    string,
    {
      geo: THREE.BufferGeometry;
      castShadow: boolean;
      slots: Array<{ x: number; y: number; z: number; isLeft: boolean; steerable: boolean; sideIdx: number; spin: number }>;
    }
  >();
  private totalWheelCount = 0;
  private leftWheelCount = 0;
  private rightWheelCount = 0;
  private steerWheelCount = 0;
  private wheelsDirty = true;
  private wheelDummy = new THREE.Object3D();
  private antennas: THREE.Group[] = [];
  private headlightMeshes: THREE.Mesh[] = [];
  private brakeLightMeshes: THREE.Mesh[] = [];
  private teamStripeMeshes: THREE.Mesh[] = [];
  private barrelGroup = new THREE.Group();
  private atgmPodGroup: THREE.Group | null = null;
  private muzzleFlashGroup = new THREE.Group();
  private muzzleFlashTimer = 0;

  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  hullPitch = 0;
  hullRoll = 0;
  /** Longitudinal forward speed in hull local frame (m/s). */
  speed = 0;
  /** Lateral tire/track slip velocity in hull local frame (m/s). */
  latSpeed = 0;
  /** Hull angular yaw velocity (rad/s, negative = turning right). */
  yawRate = 0;
  /** Current automatic transmission gear: -1 = R, 0 = N, 1..gearCount = forward. */
  gear = 0;
  /** Normalized live engine RPM (0..1) for sound & HUD telemetry. */
  rpmRatio = 0.14;
  handbrakeActive = false;
  drifting = false;
  onPavedSurface = false;

  turretYaw = 0;
  turretPitch = 0;
  private turretYawRate = 0;
  barrelRecoil = 0;
  atgmRecoil = 0;

  // Dynamic suspension, steering, recoil chassis rock & whip antenna oscillation states!
  steerAngle = 0;
  suspPitch = 0;
  suspRoll = 0;
  suspBounceY = 0;
  private suspPitchVel = 0;
  private suspRollVel = 0;
  private suspVertY = 0;
  private suspVertVel = 0;
  private prevGroundY = 0;
  antennaPitch = 0;
  antennaRoll = 0;
  private antennaPitchVel = 0;
  private antennaRollVel = 0;
  private idlePhase = 0;
  private brakingActive = false;
  private wasGrounded = false;

  hp: number;
  readonly maxHp: number;
  alive = true;
  respawnTimer = 0;

  team: Team | null;
  driverId: string | null = null;
  driverIsBot = false;
  driverName = '';
  lastDriverId: string | null = null;
  lastDriverName = '';
  lastDriverTeam: Team | null = null;
  ghostCoastTimer = 0;

  weaponSlot: 'primary' | 'secondary' = 'primary';
  primaryAmmo: number;
  primaryCooldown = 0;
  primaryReloadTimer = 0;
  secondaryCooldown = 0;

  smokeAccum = 0;
  dustAccum = 0;
  engineSoundAccum = 0;
  abandonedTimer = 0;
  repairing = false;
  spottedTimer = 0;
  fireVisibleTimer = 0;

  // Scratch vectors for zero-GC camera math
  private camTmpA = new THREE.Vector3();
  private camTmpB = new THREE.Vector3();
  private camTmpC = new THREE.Vector3();

  constructor(spawnDef: VehicleSpawnDef, cache: VehicleAssetCache, castShadow: boolean) {
    this.id = spawnDef.id;
    this.type = spawnDef.type;
    this.spec = VEHICLE_SPECS[spawnDef.type];
    this.spawnDef = spawnDef;
    this.cache = cache;
    this.maxHp = this.spec.maxHp;
    this.hp = this.maxHp;
    this.primaryAmmo = this.spec.primaryAmmo;
    this.team = spawnDef.owner === 'flag' ? null : spawnDef.owner;

    this.root.add(this.hullGroup);
    this.hullGroup.add(this.turretGroup);
    const turretZ = this.type === 'buggy' ? 0.08 : this.type === 'ifv' ? -0.22 : -0.18;
    this.turretGroup.position.set(0, this.spec.turretY, turretZ);
    this.turretGroup.add(this.gunPivot);
    this.gunPivot.add(this.barrelGroup);
    this.gunPivot.add(this.gunnerOpticNode);

    // Crisp multi-plane additive star muzzle flash (shared geometry per vehicle type)
    const flashSize = this.type === 'tank' ? 2.15 : this.type === 'ifv' ? 1.08 : 0.68;
    const planeGeo = cache.getSharedGeo(`flash:${this.type}`, () => new THREE.PlaneGeometry(flashSize, flashSize));
    const f1 = new THREE.Mesh(planeGeo, cache.muzzleFlashMat);
    const f2 = new THREE.Mesh(planeGeo, cache.muzzleFlashMat);
    f2.rotation.y = Math.PI / 2;
    const f3 = new THREE.Mesh(planeGeo, cache.muzzleFlashMat);
    f3.rotation.x = Math.PI / 2;
    this.muzzleFlashGroup.add(f1, f2, f3);
    this.muzzleFlashGroup.visible = false;
    this.muzzleNode.add(this.muzzleFlashGroup);

    this.wheelDummy.rotation.order = 'YXZ';
    if (this.type === 'tank') this.buildTankMesh(castShadow);
    else if (this.type === 'ifv') this.buildIfvMesh(castShadow);
    else this.buildBuggyMesh(castShadow);
    this.finalizeInstancedWheels();

    // Soft undercarriage ambient-occlusion contact shadow (shared geometry per vehicle type!)
    const shadowGeo = cache.getSharedGeo(`shadow:${this.type}`, () => {
      const g = new THREE.PlaneGeometry(this.spec.halfW * 2.48, this.spec.halfL * 2.38);
      g.rotateX(-Math.PI / 2);
      return g;
    });
    const contactShadow = new THREE.Mesh(shadowGeo, cache.contactShadowMat);
    contactShadow.position.set(0, 0.045, 0);
    contactShadow.renderOrder = 1;
    contactShadow.raycast = () => {};
    this.hullGroup.add(contactShadow);

    this.setVisualTeam(this.team);
    this.updateLightsVisual();
  }

  private addStowageGlb(
    parent: THREE.Object3D,
    modelId: ModelAssetId,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    castShadow = false
  ): boolean {
    const fitted = this.cache.assets?.createFittedGroup(modelId, w, h, d, {
      castShadow,
      receiveShadow: true,
      rotY,
    });
    if (!fitted) return false;
    fitted.position.set(x, y, z);
    // Keep external stowage out of camera self-occlusion raycasts and shadow passes
    fitted.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.raycast = () => {};
        if (!castShadow) obj.userData.noShadow = true;
      }
    });
    parent.add(fitted);
    return true;
  }

  private addDynamicPart(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow: boolean,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
    isTeamStripe = false,
    shared = false
  ): THREE.Mesh {
    if (!shared) this.ownedGeos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rotX, rotY, rotZ);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    if (isTeamStripe) this.teamStripeMeshes.push(m);
    return m;
  }

  private addDynamicBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow: boolean,
    rotX = 0,
    rotY = 0,
    rotZ = 0,
    isTeamStripe = false
  ): THREE.Mesh {
    const geo = this.cache.getSharedGeo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
    return this.addDynamicPart(parent, geo, mat, x, y, z, castShadow, rotX, rotY, rotZ, isTeamStripe, true);
  }

  private addDynamicCyl(
    parent: THREE.Object3D,
    rt: number,
    rb: number,
    h: number,
    segs: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow: boolean,
    rotX = 0,
    rotY = 0,
    rotZ = 0
  ): THREE.Mesh {
    const geo = this.cache.getSharedGeo(`cyl:${rt}:${rb}:${h}:${segs}`, () => new THREE.CylinderGeometry(rt, rb, h, segs));
    return this.addDynamicPart(parent, geo, mat, x, y, z, castShadow, rotX, rotY, rotZ, false, true);
  }

  /**
   * Detailed real-world military wheel/roadwheel assembly:
   * Shares cached merged wheel geometry across all vehicles and batches per-vehicle wheels into InstancedMeshes!
   */
  private addDetailedWheel(
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    isLeft: boolean,
    steerable: boolean,
    style: 'tank_road' | 'tank_sprocket' | 'ctis_ifv' | 'hmmwv_offroad',
    castShadow: boolean
  ): void {
    const c = this.cache;
    const symmetric = style === 'tank_road' || style === 'tank_sprocket';
    const geoKey = `whl:${style}:${radius.toFixed(3)}:${width.toFixed(3)}:${symmetric ? 'S' : isLeft ? 'L' : 'R'}`;
    const geo = c.getSharedGeo(geoKey, () => {
      const wb = new VehiclePartBatcher();
      const outSign = isLeft ? -1 : 1;
      if (style === 'tank_road') {
        wb.addCyl(c.rubberMat, radius, radius, width * 0.44, 14, -width * 0.25, 0, 0, 0, 0, Math.PI / 2);
        wb.addCyl(c.rubberMat, radius, radius, width * 0.44, 14, width * 0.25, 0, 0, 0, 0, Math.PI / 2);
        wb.addCyl(c.rubberMat, radius * 0.28, radius * 0.34, width + 0.08, 8, 0, 0, 0, 0, 0, Math.PI / 2);
        wb.addCyl(c.hullDesertMat, radius * 0.78, radius * 0.78, width + 0.02, 12, 0, 0, 0, 0, 0, Math.PI / 2);
        for (let a = 0; a < 3; a++) {
          wb.addBox(c.rubberMat, width + 0.05, radius * 1.38, radius * 0.13, 0, 0, 0, (a * Math.PI) / 3, 0, 0);
        }
      } else if (style === 'tank_sprocket') {
        wb.addCyl(c.steelDarkMat, radius * 0.96, radius * 0.96, width, 12, 0, 0, 0, 0, 0, Math.PI / 2);
        wb.addCyl(c.rimMat, radius * 0.54, radius * 0.54, width + 0.08, 10, 0, 0, 0, 0, 0, Math.PI / 2);
        for (let a = 0; a < 4; a++) {
          wb.addBox(c.rimMat, width + 0.04, radius * 2.12, radius * 0.14, 0, 0, 0, (a * Math.PI) / 4, 0, 0);
        }
      } else {
        wb.addCyl(c.rubberMat, radius, radius, width, 14, 0, 0, 0, 0, 0, Math.PI / 2);
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2;
          wb.addBox(
            c.trackMat,
            width * 0.94,
            0.08,
            radius * 0.24,
            0,
            Math.sin(ang) * (radius - 0.01),
            Math.cos(ang) * (radius - 0.01),
            -ang,
            0,
            0
          );
        }
        const rimColor = style === 'ctis_ifv' ? c.hullMat : c.hullDesertMat;
        wb.addCyl(rimColor, radius * 0.58, radius * 0.58, width + 0.03, 12, 0, 0, 0, 0, 0, Math.PI / 2);
        wb.addCyl(c.steelDarkMat, radius * 0.28, radius * 0.34, width + 0.1, 8, outSign * 0.02, 0, 0, 0, 0, Math.PI / 2);
        wb.addBox(c.rimMat, width + 0.06, radius * 0.96, radius * 0.13, 0, 0, 0);
        wb.addBox(c.rimMat, width + 0.06, radius * 0.13, radius * 0.96, 0, 0, 0);
      }
      return wb.buildSingleVertexColoredGeo() ?? new THREE.BoxGeometry(0.1, 0.1, 0.1);
    });

    const sideIdx = isLeft ? this.leftWheelCount++ : this.rightWheelCount++;
    this.totalWheelCount++;
    if (steerable) this.steerWheelCount++;

    let bucket = this.pendingWheelMap.get(geoKey);
    if (!bucket) {
      bucket = { geo, castShadow, slots: [] };
      this.pendingWheelMap.set(geoKey, bucket);
    }
    bucket.slots.push({ x, y, z, isLeft, steerable, sideIdx, spin: 0 });
  }

  private finalizeInstancedWheels(): void {
    for (const bucket of this.pendingWheelMap.values()) {
      const im = new THREE.InstancedMesh(bucket.geo, this.cache.wheelVertexMat, bucket.slots.length);
      im.castShadow = bucket.castShadow;
      im.receiveShadow = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.hullGroup.add(im);
      this.instancedWheelGroups.push({ mesh: im, slots: bucket.slots });
    }
    this.pendingWheelMap.clear();
    this.wheelsDirty = true;
    this.updateWheelInstances();
  }

  private updateWheelInstances(): void {
    const d = this.wheelDummy;
    for (let gi = 0; gi < this.instancedWheelGroups.length; gi++) {
      const grp = this.instancedWheelGroups[gi];
      for (let i = 0; i < grp.slots.length; i++) {
        const s = grp.slots[i];
        d.position.set(s.x, s.y, s.z);
        d.rotation.set(s.spin, s.steerable ? this.steerAngle : 0, 0);
        d.scale.set(1, 1, 1);
        d.updateMatrix();
        grp.mesh.setMatrixAt(i, d.matrix);
      }
      grp.mesh.instanceMatrix.needsUpdate = true;
    }
    this.wheelsDirty = false;
  }

  private addWhipAntenna(parent: THREE.Object3D, x: number, y: number, z: number, height: number): void {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    parent.add(pivot);
    this.addDynamicCyl(pivot, 0.05, 0.072, 0.15, 6, this.cache.steelDarkMat, 0, 0.075, 0, false);
    this.addDynamicCyl(pivot, 0.011, 0.024, height, 5, this.cache.rubberMat, 0, height * 0.5 + 0.1, 0, false);
    this.antennas.push(pivot);
  }

  // =========================================================================
  // MODEL 1: T-90M «PRORYV» MAIN BATTLE TANK (MBT «TUX-90M»)
  // =========================================================================
  private buildTankMesh(castShadow: boolean): void {
    const c = this.cache;
    const hb = new VehiclePartBatcher();

    // 1. Extruded Real-World Sloped T-90M Hull Tub (low, wide, sharp 68° glacis, undercut nose!)
    hb.addSideProfile(
      c.hullDesertMat,
      [
        [-3.52, 1.06], // front glacis beak
        [-2.25, 1.54], // upper glacis crest
        [1.15, 1.54], // main hull roof
        [1.38, 1.62], // raised engine deck step
        [3.12, 1.6], // rear deck
        [3.35, 1.32], // rear upper bevel
        [3.24, 0.62], // rear lower hull
        [2.72, 0.44], // rear belly
        [-2.62, 0.44], // flat belly pan
        [-3.25, 0.64], // lower front glacis base
      ],
      3.16,
      0,
      0,
      0,
      0.04
    );

    // Upper glacis V-shaped «Relikt» ERA brick array (2 tiered rows of angled reactive tiles!)
    for (const gx of [-1.14, -0.57, 0, 0.57, 1.14]) {
      hb.addBox(c.eraMat, 0.53, 0.16, 0.72, gx, 1.34, -2.86, -0.36, 0, 0);
      hb.addBox(c.eraMat, 0.53, 0.14, 0.55, gx, 1.14, -3.32, -0.36, 0, 0);
    }
    // Lower front glacis armored dozer/mine-blade lip + spare track links + V-wave splash breaker + tow shackles & draped tow cable
    hb.addBox(c.hullAccentMat, 3.05, 0.22, 0.16, 0, 0.62, -3.44, 0.55, 0, 0);
    for (const tx of [-0.62, 0, 0.62]) {
      hb.addBox(c.trackMat, 0.42, 0.09, 0.24, tx, 0.84, -3.52, 0.55, 0, 0); // spare track link cleats
    }
    hb.addBox(c.steelDarkMat, 1.85, 0.08, 0.08, 0, 1.44, -2.54, 0, 0, 0);
    for (const sx of [-1.08, 1.08]) {
      hb.addBox(c.steelDarkMat, 0.22, 0.2, 0.38, sx, 0.88, -3.64);
      hb.addCyl(c.steelBrightMat, 0.04, 0.04, 0.28, 6, sx, 0.88, -3.78, 0, 0, Math.PI / 2);
    }
    hb.addCyl(c.steelBrightMat, 0.032, 0.032, 2.24, 6, 0, 0.82, -3.66, 0, 0, Math.PI / 2); // braided front tow cable
    // Upper rear fender stowage toolboxes & spare oil canisters
    for (const side of [-1, 1] as const) {
      hb.addBox(c.hullAccentMat, 0.42, 0.26, 1.15, side * 1.66, 1.37, 0.42);
      hb.addBox(c.hullMat, 0.36, 0.22, 0.92, side * 1.66, 1.35, -1.15);
    }

    // Recessed Driver Centerline Hatch + Triple Emerald Vision Periscope Block
    hb.addBox(c.hullAccentMat, 0.82, 0.14, 0.52, 0, 1.59, -2.02);
    for (const px of [-0.22, 0, 0.22]) {
      hb.addBox(c.steelDarkMat, 0.18, 0.16, 0.18, px, 1.66, -2.26);
      hb.addBox(c.opticLensMat, 0.13, 0.08, 0.04, px, 1.67, -2.35);
    }

    // Contoured Track Assemblies, Rubber Mudflaps, Relikt ERA Side Skirts & Rear Engine Slat/Cage Armor!
    for (const side of [-1, 1] as const) {
      const sx = side * 1.72;
      const isLeft = side < 0;

      // Continuous closed armored track belt wrapping road wheels, front idler, return rollers & rear drive sprocket
      const trackPts: Array<[number, number]> = [];
      // 1. Bottom ground-contact run beneath the 6 road wheels (front -> rear)
      trackPts.push([-2.35, 0.055], [2.35, 0.055]);
      // 2. Rear lower tangent + smooth wrap around rear toothed drive sprocket (center z=3.14, y=0.68, R=0.355)
      const rearSteps = 5;
      for (let i = 0; i <= rearSteps; i++) {
        const a = -1.24 + (i / rearSteps) * (Math.PI * 0.5 + 1.24);
        trackPts.push([3.14 + Math.cos(a) * 0.355, 0.68 + Math.sin(a) * 0.355]);
      }
      // 3. Top return run + smooth wrap around front idler wheel (center z=-3.14, y=0.68, R=0.34)
      const frontSteps = 5;
      for (let i = 0; i <= frontSteps; i++) {
        const a = Math.PI * 0.5 + (i / frontSteps) * (Math.PI * 0.5 + 1.26);
        trackPts.push([-3.14 + Math.cos(a) * 0.34, 0.68 + Math.sin(a) * 0.34]);
      }

      const trackThick = 0.085;
      for (let i = 0; i < trackPts.length; i++) {
        const [z0, y0] = trackPts[i];
        const [z1, y1] = trackPts[(i + 1) % trackPts.length];
        const dz = z1 - z0;
        const dy = y1 - y0;
        const len = Math.hypot(dz, dy);
        if (len < 1e-4) continue;
        // Three.js +X rotation maps local +Z to (0, -sin(rx), cos(rx)), so rx = atan2(-dy, dz)
        const rx = Math.atan2(-dy, dz);
        hb.addBox(c.trackMat, 0.68, trackThick, len + 0.035, sx, (y0 + y1) * 0.5, (z0 + z1) * 0.5, rx, 0, 0);
      }

      // Heavy armored top sponson fenders + hinged rubberized front & rear mudflaps
      hb.addBox(c.hullDesertMat, 0.88, 0.18, 6.95, sx, 1.15, 0.0);
      hb.addBox(c.rubberMat, 0.84, 0.34, 0.07, sx, 0.94, -3.55, 0.14, 0, 0);
      hb.addBox(c.rubberMat, 0.84, 0.34, 0.07, sx, 0.94, 3.55, -0.14, 0, 0);
      // Forward thick Relikt modular ERA side skirt panels (4 heavy armored modules)
      for (const ez of [-2.42, -1.48, -0.54, 0.4]) {
        hb.addBox(c.eraMat, 0.16, 0.56, 0.88, sx + side * 0.46, 0.9, ez);
        hb.addBox(c.rubberMat, 0.08, 0.24, 0.88, sx + side * 0.46, 0.5, ez); // lower flexible rubber skirt
      }
      // Rear Anti-RPG Slat / Cage Bar Armor over Engine Compartment (signature T-90M feature!)
      const cageX = sx + side * 0.48;
      hb.addBox(c.steelDarkMat, 0.08, 0.62, 0.08, cageX, 0.88, 1.05);
      hb.addBox(c.steelDarkMat, 0.08, 0.62, 0.08, cageX, 0.88, 2.08);
      hb.addBox(c.steelDarkMat, 0.08, 0.62, 0.08, cageX, 0.88, 3.12);
      for (let bar = 0; bar < 5; bar++) {
        hb.addBox(c.steelBrightMat, 0.05, 0.04, 2.15, cageX + side * 0.03, 0.62 + bar * 0.125, 2.08);
      }
      // 3 Upper track return rollers supporting the top track run
      for (const rz of [-1.7, 0.0, 1.7]) {
        hb.addCyl(c.steelDarkMat, 0.1, 0.1, 0.56, 8, sx, 0.89, rz, 0, 0, Math.PI / 2);
      }
      // 6 Dual-Rubberized Road Wheels + Front Idler + Rear Toothed Drive Sprocket (= 8 per side, 16 total!)
      for (const wz of [-2.35, -1.41, -0.47, 0.47, 1.41, 2.35]) {
        this.addDetailedWheel(sx, 0.45, wz, 0.39, 0.62, isLeft, false, 'tank_road', false);
      }
      this.addDetailedWheel(sx, 0.68, -3.14, 0.32, 0.6, isLeft, false, 'tank_sprocket', false);
      this.addDetailedWheel(sx, 0.68, 3.14, 0.33, 0.6, isLeft, false, 'tank_sprocket', false);

      // Headlight brush-guard cage on front fenders
      hb.addBox(c.steelDarkMat, 0.44, 0.28, 0.24, side * 1.38, 1.35, -3.38);
    }

    // Rear Engine Radiator Deck Louvers, Circular Fan Cover, Left Exhaust Port, Twin Fuel Drums & Unditching Log!
    hb.addBox(c.louverMat, 2.55, 0.1, 1.62, 0, 1.66, 2.12);
    hb.addCyl(c.steelDarkMat, 0.52, 0.56, 0.14, 12, 0, 1.68, 1.68); // cooling fan hatch
    // Authentic T-90 left-rear armored exhaust port
    hb.addBox(c.steelDarkMat, 0.26, 0.34, 0.92, -1.68, 1.38, 2.28);
    hb.addBox(c.rubberMat, 0.1, 0.22, 0.72, -1.8, 1.38, 2.28);
    // Twin 200L external cylindrical fuel drums in mounting brackets
    for (const dx of [-0.76, 0.76]) {
      hb.addCyl(c.hullMat, 0.3, 0.3, 1.12, 12, dx, 1.3, 3.44, 0, 0, Math.PI / 2);
      hb.addBox(c.steelDarkMat, 0.08, 0.64, 0.42, dx - 0.38, 1.24, 3.36);
      hb.addBox(c.steelDarkMat, 0.08, 0.64, 0.42, dx + 0.38, 1.24, 3.36);
    }
    // Iconic Russian Wooden Self-Recovery Unditching Log strapped under rear drums!
    hb.addCyl(c.woodLogMat, 0.14, 0.15, 2.86, 10, 0, 0.84, 3.46, 0, 0, Math.PI / 2);
    hb.addBox(c.steelDarkMat, 0.08, 0.32, 0.32, -1.02, 0.84, 3.46);
    hb.addBox(c.steelDarkMat, 0.08, 0.32, 0.32, 1.02, 0.84, 3.46);

    hb.flushCached(c, 'tank:hull', this.hullGroup, castShadow);
    // Attach realistic CC0 stowage canisters on rear hull fender when assets are loaded
    this.addStowageGlb(this.hullGroup, 'jerry_can', 0.34, 0.46, 0.22, -1.66, 1.48, 0.42, Math.PI * 0.5, false);
    this.addStowageGlb(this.hullGroup, 'ammo_box', 0.44, 0.28, 0.3, 1.66, 1.48, 0.42, 0, false);

    // Dynamic lights & team identification stripes on hull
    this.headlightMeshes.push(
      this.addDynamicBox(this.hullGroup, 0.32, 0.18, 0.08, c.lampOffMat, -1.38, 1.35, -3.51, false),
      this.addDynamicBox(this.hullGroup, 0.32, 0.18, 0.08, c.lampOffMat, 1.38, 1.35, -3.51, false)
    );
    this.brakeLightMeshes.push(
      this.addDynamicBox(this.hullGroup, 0.28, 0.16, 0.1, c.brakeOffMat, -1.42, 1.28, 3.42, false),
      this.addDynamicBox(this.hullGroup, 0.28, 0.16, 0.1, c.brakeOffMat, 1.42, 1.28, 3.42, false)
    );
    this.addDynamicBox(this.hullGroup, 0.1, 0.18, 3.9, c.stripeNeutralMat, -2.23, 1.18, -0.3, false, 0, 0, 0, true);
    this.addDynamicBox(this.hullGroup, 0.1, 0.18, 3.9, c.stripeNeutralMat, 2.23, 1.18, -0.3, false, 0, 0, 0, true);

    // 2. T-90M Welded Arrowhead Turret (Extruded sharp wedge profile + Relikt ERA chevrons + bustle + chain net!)
    const tb = new VehiclePartBatcher();
    tb.addPlanProfile(
      c.hullDesertMat,
      [
        [-0.58, 1.56], // front mantlet left
        [0.58, 1.56], // front mantlet right
        [1.42, 0.65], // right arrowhead cheek
        [1.38, -0.82], // right side
        [1.04, -1.48], // rear right taper
        [-1.04, -1.48], // rear left taper
        [-1.38, -0.82], // left side
        [-1.42, 0.65], // left arrowhead cheek
      ],
      0.74,
      0,
      0.02,
      0,
      0.045
    );
    // Angled Relikt ERA Chevron Cheek Armor Modules (unmistakable T-90M sharp wedge!)
    for (const side of [-1, 1] as const) {
      tb.addBox(c.eraMat, 1.12, 0.64, 0.36, side * 0.94, 0.36, -1.24, -0.18, side * -0.58, 0);
      tb.addBox(c.eraMat, 0.72, 0.54, 0.24, side * 1.38, 0.36, -0.36, 0, side * -0.16, 0);
      // Roof ERA anti-top-attack tiles
      tb.addBox(c.eraMat, 0.84, 0.12, 1.05, side * 0.62, 0.79, -0.52, -0.08, side * -0.22, 0);
    }
    // Rear Bustle Blowout Ammunition Box + Side Stowage Rails + Snorkel Tube + Rolled Camo Tarp + Chain Net!
    tb.addBox(c.hullAccentMat, 2.16, 0.56, 0.96, 0, 0.4, 1.84);
    tb.addBox(c.eraMat, 2.02, 0.08, 0.82, 0, 0.71, 1.84); // blowout roof panels
    // Deep-wading snorkel tube strapped across rear bustle + rolled desert tarp + steel turret lifting eyes
    tb.addCyl(c.hullMat, 0.11, 0.11, 1.92, 10, 0, 0.52, 2.4, 0, 0, Math.PI / 2);
    tb.addCyl(c.hullDesertMat, 0.125, 0.125, 1.54, 8, 0, 0.8, 2.18, 0, 0, Math.PI / 2);
    for (const side of [-1, 1] as const) {
      tb.addCyl(c.steelBrightMat, 0.055, 0.055, 0.08, 8, side * 1.16, 0.74, -0.45, 0, 0, Math.PI / 2); // turret lifting eye
      tb.addBox(c.steelDarkMat, 0.05, 0.18, 0.78, side * 1.12, 0.58, 1.82); // bustle rail frame
    }
    // Hanging vertical anti-RPG steel chain bars beneath turret rear & sides
    for (let k = -6; k <= 6; k++) {
      tb.addBox(c.steelDarkMat, 0.035, 0.28, 0.035, k * 0.16, 0.04, 2.28);
    }
    for (const side of [-1, 1] as const) {
      for (let k = 0; k < 5; k++) {
        tb.addBox(c.steelDarkMat, 0.035, 0.26, 0.035, side * 1.12, 0.04, 1.35 + k * 0.22);
      }
    }

    // 12x 902B «Tucha» 81mm Smoke Grenade Dischargers (6 fanned tubes per turret cheek on armored brackets!)
    for (const side of [-1, 1] as const) {
      tb.addBox(c.hullAccentMat, 0.18, 0.14, 0.68, side * 1.38, 0.54, -0.58, 0, side * -0.35, 0);
      for (let k = 0; k < 6; k++) {
        const row = k < 3 ? 0 : 1;
        const col = k % 3;
        tb.addCyl(
          c.steelDarkMat,
          0.048,
          0.048,
          0.36,
          6,
          side * (1.42 + col * 0.05),
          0.56 + row * 0.11 + col * 0.03,
          -0.84 + col * 0.18,
          -0.62 - row * 0.14,
          side * (-0.36 - col * 0.12),
          0
        );
      }
    }

    // PNM-U «Sosna-U» Main Gunner Thermal Sight (left-front roof with armored hood & emerald coated lens!)
    tb.addBox(c.hullAccentMat, 0.44, 0.36, 0.54, -0.56, 0.92, -0.68);
    tb.addBox(c.steelDarkMat, 0.36, 0.24, 0.1, -0.56, 0.92, -0.95);
    tb.addBox(c.opticLensMat, 0.28, 0.18, 0.04, -0.56, 0.92, -0.99);
    // Hinged armored shutter doors folded open beside Sosna-U aperture
    tb.addBox(c.eraMat, 0.05, 0.28, 0.16, -0.78, 0.92, -0.98, 0, 0.4, 0);
    tb.addBox(c.eraMat, 0.05, 0.28, 0.16, -0.34, 0.92, -0.98, 0, -0.4, 0);

    // PK PAN Commander Panoramic Thermal Sight (left-rear roof pedestal + rotating turret head!)
    tb.addCyl(c.hullAccentMat, 0.22, 0.26, 0.28, 10, -0.46, 0.9, 0.46);
    tb.addBox(c.steelDarkMat, 0.34, 0.26, 0.38, -0.46, 1.12, 0.46);
    tb.addBox(c.opticAmberMat, 0.24, 0.1, 0.05, -0.46, 1.13, 0.26);

    // Commander Cupola + 6 Armored Vision Periscope Blocks + UDP T05BV-1 12.7mm Kord Remote Weapon Station!
    tb.addCyl(c.hullAccentMat, 0.44, 0.48, 0.24, 12, 0.62, 0.86, 0.34);
    tb.addCyl(c.steelDarkMat, 0.4, 0.4, 0.07, 12, 0.62, 1.0, 0.34);
    for (let p = 0; p < 6; p++) {
      const pa = (p / 6) * Math.PI * 2;
      tb.addBox(
        c.opticLensMat,
        0.1,
        0.055,
        0.04,
        0.62 + Math.sin(pa) * 0.44,
        0.88,
        0.34 + Math.cos(pa) * 0.44,
        0,
        pa,
        0
      );
    }
    // Kord 12.7mm RWS cradle, receiver, ammo box & heavy barrel
    tb.addBox(c.steelDarkMat, 0.26, 0.22, 0.28, 0.62, 1.12, 0.24);
    tb.addBox(c.steelDarkMat, 0.14, 0.16, 0.66, 0.62, 1.24, 0.02);
    tb.addBox(c.hullMat, 0.18, 0.2, 0.28, 0.78, 1.22, 0.06); // 12.7mm ammo box
    tb.addCyl(c.rubberMat, 0.026, 0.034, 1.05, 6, 0.62, 1.26, -0.78, Math.PI / 2, 0, 0);

    // Crosswind Meteorological Sensor Mast on rear turret deck
    tb.addCyl(c.steelBrightMat, 0.024, 0.032, 0.56, 6, 0.12, 1.0, 1.22);
    tb.addCyl(c.steelDarkMat, 0.065, 0.065, 0.08, 8, 0.12, 1.28, 1.22);

    tb.flushCached(c, 'tank:turret', this.turretGroup, castShadow);

    // Team IFF stripe on turret bustle sides
    this.addDynamicBox(this.turretGroup, 2.24, 0.16, 0.78, c.stripeNeutralMat, 0, 0.46, 1.84, false, 0, 0, 0, true);

    // Twin flexible whip radio antennas on outer rear bustle corners (keeps screen center 100% clear!)
    this.addWhipAntenna(this.turretGroup, -1.08, 0.7, 1.88, 1.52);
    this.addWhipAntenna(this.turretGroup, 1.08, 0.7, 1.88, 1.25);

    // 3. 125mm 2A46M-5 Smoothbore Main Cannon + Thermal Sleeve + Clamp Bands + Bore Evacuator + MRS!
    this.gunPivot.position.set(0, 0.34, -1.56);
    const bb = new VehiclePartBatcher();
    bb.addBox(c.hullAccentMat, 0.84, 0.54, 0.66, 0, 0, -0.14); // heavy armored mantlet
    bb.addBox(c.rubberMat, 0.92, 0.58, 0.14, 0, 0, 0.18); // canvas dust mantlet seal
    bb.addCyl(c.hullDesertMat, 0.145, 0.168, 1.58, 12, 0, 0, -1.12, Math.PI / 2); // rear thermal sleeve
    bb.addCyl(c.steelBrightMat, 0.16, 0.16, 0.06, 12, 0, 0, -0.74, Math.PI / 2); // sleeve clamp 1
    bb.addCyl(c.steelBrightMat, 0.155, 0.155, 0.06, 12, 0, 0, -1.48, Math.PI / 2); // sleeve clamp 2
    bb.addCyl(c.eraMat, 0.198, 0.198, 0.84, 12, 0, 0, -2.28, Math.PI / 2); // cylindrical bore evacuator (эжектор)
    bb.addCyl(c.hullDesertMat, 0.118, 0.136, 1.75, 12, 0, 0, -3.52, Math.PI / 2); // forward thermal sleeve
    bb.addCyl(c.steelBrightMat, 0.132, 0.132, 0.055, 12, 0, 0, -3.12, Math.PI / 2); // sleeve clamp 3
    bb.addCyl(c.steelDarkMat, 0.104, 0.114, 0.55, 12, 0, 0, -4.6, Math.PI / 2); // bare gunsteel tip
    bb.addCyl(c.rubberMat, 0.122, 0.116, 0.16, 10, 0, 0, -4.88, Math.PI / 2); // muzzle crown
    bb.addBox(c.steelBrightMat, 0.038, 0.14, 0.04, 0, 0.15, -4.82); // MRS muzzle reference mirror
    // Coaxial 7.62mm PKTM barrel beside mantlet
    bb.addCyl(c.rubberMat, 0.036, 0.036, 1.22, 6, 0.34, -0.04, -0.82, Math.PI / 2);
    bb.flushCached(c, 'tank:barrel', this.barrelGroup, castShadow);

    this.muzzleNode.position.set(0, 0, -5.06);
    this.barrelGroup.add(this.muzzleNode);

    // Unobstructed Sosna-U optical aperture mounted at the exact emerald thermal sight face!
    this.gunnerOpticNode.position.set(-0.54, 0.58, -0.62);
  }

  // =========================================================================
  // MODEL 2: BTR-82A / VPK-7829 «BUMERANG» 8x8 AMPHIBIOUS IFV («BASH-80»)
  // =========================================================================
  private buildIfvMesh(castShadow: boolean): void {
    const c = this.cache;
    const hb = new VehiclePartBatcher();

    // 1. Authentic Boat-Shaped Amphibious 8x8 Hull (faceted nose prow + undercut keel + sloped roof!)
    hb.addSideProfile(
      c.hullMat,
      [
        [-3.28, 1.14], // sharp amphibious boat-nose prow
        [-2.24, 1.72], // steep front upper glacis
        [1.92, 1.74], // flat roof deck
        [2.98, 1.56], // sloped rear engine deck
        [3.12, 1.02], // stern transom
        [2.78, 0.56], // rear belly ramp
        [-2.35, 0.56], // flat amphibious hull keel
        [-3.18, 0.94], // sharply undercut lower prow
      ],
      2.66,
      0,
      0,
      0,
      0.04
    );

    // Sloped tumblehome armored side skirts & flared mudguard wheel-arch brows!
    for (const side of [-1, 1] as const) {
      hb.addBox(c.hullMat, 0.36, 0.62, 5.15, side * 1.4, 1.38, 0.08, 0, 0, side * 0.28);
      // Flared mudguard brows over all 4 axles
      for (const wz of [-2.05, -0.68, 0.68, 2.05]) {
        hb.addBox(c.hullAccentMat, 0.48, 0.1, 1.18, side * 1.54, 1.19, wz);
        // Suspension axle strut connecting hull keel to wheel hub
        hb.addCyl(c.steelDarkMat, 0.08, 0.08, 0.52, 6, side * 1.25, 0.58, wz, 0, 0, Math.PI / 2);
      }
      // Side armored infantry firing ports (embrasures) & vision blocks
      for (const fz of [-1.25, -0.2, 0.85]) {
        hb.addCyl(c.steelDarkMat, 0.09, 0.11, 0.12, 8, side * 1.54, 1.46, fz, 0, 0, Math.PI / 2);
        hb.addBox(c.glassMat, 0.06, 0.12, 0.26, side * 1.51, 1.62, fz);
      }
      // Side stowage pannier box + pioneer shovel/tow-cable + armored exhaust manifold + fender mirror stalk
      hb.addBox(c.hullAccentMat, 0.24, 0.34, 1.45, side * 1.55, 1.48, 1.92);
      hb.addCyl(c.woodLogMat, 0.028, 0.028, 1.25, 6, side * 1.56, 1.62, 0.45, Math.PI / 2); // pioneer shovel handle
      hb.addBox(c.steelBrightMat, 0.04, 0.16, 0.22, side * 1.57, 1.62, -0.22); // shovel blade
      hb.addCyl(c.steelDarkMat, 0.085, 0.085, 1.62, 8, side * 1.44, 1.68, 1.85, Math.PI / 2);
      hb.addBox(c.louverMat, 0.14, 0.18, 1.42, side * 1.52, 1.68, 1.85);
      // Armored rearview mirror stalk & brush guards on front prow corners
      hb.addBox(c.steelDarkMat, 0.12, 0.24, 0.08, side * 1.48, 1.56, -2.55);
      hb.addBox(c.steelDarkMat, 0.4, 0.24, 0.2, side * 1.06, 1.24, -3.22);
    }
    // Roof troop escape hatches + armored boarding grab rails on rear deck
    for (const hx of [-0.58, 0.58]) {
      hb.addBox(c.hullAccentMat, 0.72, 0.08, 0.66, hx, 1.79, 1.08);
      hb.addBox(c.steelBrightMat, 0.26, 0.04, 0.04, hx, 1.85, 1.08);
    }

    // Folding Front Amphibious Trim Vane (волноотражательный щиток) + Twin Hydraulic Struts + Tow Hooks
    hb.addBox(c.hazardMat, 2.52, 0.38, 0.09, 0, 1.18, -3.44, -0.32, 0, 0);
    hb.addCyl(c.steelBrightMat, 0.035, 0.035, 0.42, 6, -0.82, 1.12, -3.26, 0.8, 0, 0);
    hb.addCyl(c.steelBrightMat, 0.035, 0.035, 0.42, 6, 0.82, 1.12, -3.26, 0.8, 0, 0);
    hb.addBox(c.steelDarkMat, 0.18, 0.18, 0.32, -0.96, 0.94, -3.34);
    hb.addBox(c.steelDarkMat, 0.18, 0.18, 0.32, 0.96, 0.94, -3.34);

    // Armored Driver & Commander Twin Windshields with Hinged Raised Eyebrow Visors + Periscopes!
    for (const wx of [-0.56, 0.56]) {
      hb.addBox(c.steelDarkMat, 0.86, 0.34, 0.16, wx, 1.52, -2.56, -0.52, 0, 0);
      hb.addBox(c.glassMat, 0.72, 0.22, 0.08, wx, 1.54, -2.62, -0.52, 0, 0);
      hb.addBox(c.eraMat, 0.88, 0.08, 0.34, wx, 1.72, -2.58, -0.15, 0, 0); // flip-up armored visor brow
      hb.addBox(c.steelDarkMat, 0.24, 0.16, 0.22, wx, 1.82, -2.02); // roof periscope hood
      hb.addBox(c.opticLensMat, 0.16, 0.08, 0.04, wx, 1.83, -2.14);
    }

    // Rear Twin Armored Infantry Doors + Boarding Step + Engine Intake Louvers + Shrouded Twin Amphibious Hydro-Jets!
    hb.addBox(c.louverMat, 2.15, 0.1, 1.25, 0, 1.72, 2.08);
    hb.addBox(c.hullAccentMat, 1.06, 0.98, 0.14, -0.58, 1.16, 3.12);
    hb.addBox(c.hullAccentMat, 1.06, 0.98, 0.14, 0.58, 1.16, 3.12);
    hb.addBox(c.steelDarkMat, 0.12, 0.42, 0.16, 0, 1.18, 3.16); // door latch bar
    hb.addBox(c.steelBrightMat, 1.12, 0.06, 0.18, 0, 0.62, 3.22); // rear troop boarding step
    hb.addCyl(c.steelBrightMat, 0.025, 0.025, 0.68, 6, -1.16, 1.16, 3.18); // rear grab rail L
    hb.addCyl(c.steelBrightMat, 0.025, 0.025, 0.68, 6, 1.16, 1.16, 3.18); // rear grab rail R
    for (const jx of [-0.88, 0.88]) {
      hb.addCyl(c.steelDarkMat, 0.24, 0.28, 0.44, 10, jx, 0.76, 3.18, Math.PI / 2);
      hb.addCyl(c.rubberMat, 0.17, 0.17, 0.46, 8, jx, 0.76, 3.2, Math.PI / 2);
      hb.addBox(c.steelBrightMat, 0.04, 0.34, 0.16, jx, 0.76, 3.4); // hydro-jet steering rudder
    }

    hb.flushCached(c, 'ifv:hull', this.hullGroup, castShadow);
    // Attach realistic CC0 stowage on IFV rear deck when assets are loaded
    this.addStowageGlb(this.hullGroup, 'jerry_can', 0.34, 0.44, 0.22, -1.16, 1.72, 2.38, 0, false);
    this.addStowageGlb(this.hullGroup, 'ammo_box', 0.46, 0.28, 0.32, 1.12, 1.72, 2.38, 0, false);

    // Dynamic lights & team stripes
    this.headlightMeshes.push(
      this.addDynamicBox(this.hullGroup, 0.3, 0.16, 0.08, c.lampOffMat, -1.06, 1.24, -3.33, false),
      this.addDynamicBox(this.hullGroup, 0.3, 0.16, 0.08, c.lampOffMat, 1.06, 1.24, -3.33, false)
    );
    this.brakeLightMeshes.push(
      this.addDynamicBox(this.hullGroup, 0.28, 0.16, 0.1, c.brakeOffMat, -1.2, 1.48, 3.14, false),
      this.addDynamicBox(this.hullGroup, 0.28, 0.16, 0.1, c.brakeOffMat, 1.2, 1.48, 3.14, false)
    );
    this.addDynamicBox(this.hullGroup, 0.1, 0.2, 3.6, c.stripeNeutralMat, -1.56, 1.56, -0.1, false, 0, 0, 0, true);
    this.addDynamicBox(this.hullGroup, 0.1, 0.2, 3.6, c.stripeNeutralMat, 1.56, 1.56, -0.1, false, 0, 0, 0, true);

    // 8 Heavy Armored CTIS Wheels (front 2 axles = 4 wheels physically steer!)
    const axleZs = [-2.05, -0.68, 0.68, 2.05];
    for (let ai = 0; ai < axleZs.length; ai++) {
      const wz = axleZs[ai];
      const steerable = ai < 2;
      this.addDetailedWheel(-1.58, 0.56, wz, 0.56, 0.44, true, steerable, 'ctis_ifv', castShadow);
      this.addDetailedWheel(1.58, 0.56, wz, 0.56, 0.44, false, steerable, 'ctis_ifv', castShadow);
    }

    // 2. Bumerang-BM / BPPU Faceted Low-Profile Autocannon Combat Module!
    const tb = new VehiclePartBatcher();
    tb.addPlanProfile(
      c.hullMat,
      [
        [-0.48, 1.18],
        [0.48, 1.18],
        [1.04, 0.46],
        [0.98, -0.78],
        [0.72, -1.16],
        [-0.72, -1.16],
        [-0.98, -0.78],
        [-1.04, 0.46],
      ],
      0.64,
      0,
      0.02,
      0,
      0.04
    );
    // Applique cheek armor + roof commander panoramic hatch
    tb.addBox(c.eraMat, 0.72, 0.48, 0.16, -0.76, 0.34, -0.82, -0.2, 0.62, 0);
    tb.addBox(c.eraMat, 0.72, 0.48, 0.16, 0.76, 0.34, -0.82, -0.2, -0.62, 0);
    tb.addCyl(c.hullAccentMat, 0.32, 0.36, 0.18, 10, 0.34, 0.74, 0.32);
    // Stabilized Gunner Electro-Optical Thermal & Laser Sight Pod (left turret roof!)
    tb.addBox(c.steelDarkMat, 0.4, 0.34, 0.48, -0.52, 0.82, -0.34);
    tb.addBox(c.opticLensMat, 0.24, 0.14, 0.05, -0.52, 0.84, -0.59);
    tb.addBox(c.opticAmberMat, 0.08, 0.08, 0.05, -0.36, 0.84, -0.59);
    // 6x 81mm «Tucha» Smoke Grenade Dischargers (3 per side)
    for (const side of [-1, 1] as const) {
      for (let k = 0; k < 3; k++) {
        tb.addCyl(
          c.steelDarkMat,
          0.048,
          0.048,
          0.34,
          6,
          side * (0.98 + k * 0.04),
          0.42 + k * 0.06,
          -0.68 + k * 0.2,
          -0.58,
          side * -0.4,
          0
        );
      }
    }
    tb.flushCached(c, 'ifv:turret', this.turretGroup, castShadow);

    this.addDynamicBox(this.turretGroup, 1.98, 0.16, 1.18, c.stripeNeutralMat, 0, 0.42, 0.1, false, 0, 0, 0, true);
    this.addWhipAntenna(this.turretGroup, -0.82, 0.66, 0.94, 1.48);

    // Side Twin-Tube «Kornet-EM» ATGM Pod (elevation yoke + twin launch tubes + flared nozzles!)
    const atgm = new THREE.Group();
    atgm.position.set(1.18, 0.36, -0.1);
    this.turretGroup.add(atgm);
    const ab = new VehiclePartBatcher();
    ab.addBox(c.steelDarkMat, 0.26, 0.14, 0.24, -0.22, -0.02, 0); // mounting yoke
    ab.addBox(c.hullAccentMat, 0.48, 0.46, 1.18, 0, 0, 0); // armored pod shroud
    ab.addCyl(c.hullDesertMat, 0.095, 0.095, 1.62, 10, -0.1, 0.11, -0.04, Math.PI / 2);
    ab.addCyl(c.hullDesertMat, 0.095, 0.095, 1.62, 10, 0.1, -0.11, -0.04, Math.PI / 2);
    ab.addCyl(c.steelDarkMat, 0.115, 0.095, 0.18, 8, -0.1, 0.11, 0.8, Math.PI / 2); // rear exhaust flare
    ab.addCyl(c.steelDarkMat, 0.115, 0.095, 0.18, 8, 0.1, -0.11, 0.8, Math.PI / 2);
    ab.addCone(c.missileTipMat, 0.084, 0.2, 8, -0.1, 0.11, -0.92, -Math.PI / 2);
    ab.addCone(c.missileTipMat, 0.084, 0.2, 8, 0.1, -0.11, -0.92, -Math.PI / 2);
    ab.flushCached(c, 'ifv:atgm', atgm, castShadow);
    this.atgmPodGroup = atgm;

    // 3. 30mm 2A72 / 2A42 Dual-Feed Autocannon + Twin Recoil Cylinders + Cooling Shroud + Double-Baffle Brake!
    this.gunPivot.position.set(0, 0.32, -1.12);
    const bb = new VehiclePartBatcher();
    bb.addBox(c.steelDarkMat, 0.48, 0.34, 0.56, 0, 0, -0.16);
    bb.addCyl(c.steelBrightMat, 0.055, 0.055, 0.85, 8, -0.16, -0.05, -0.58, Math.PI / 2); // recoil buffer L
    bb.addCyl(c.steelBrightMat, 0.055, 0.055, 0.85, 8, 0.16, -0.05, -0.58, Math.PI / 2); // recoil buffer R
    bb.addCyl(c.hullAccentMat, 0.095, 0.11, 1.24, 10, 0, 0, -0.95, Math.PI / 2); // ventilated cradle shroud
    bb.addCyl(c.steelDarkMat, 0.058, 0.072, 1.98, 10, 0, 0, -2.42, Math.PI / 2); // 30mm slender barrel
    // Iconic 2A42/2A72 slotted double-baffle muzzle brake
    bb.addBox(c.rubberMat, 0.17, 0.14, 0.34, 0, 0, -3.44);
    bb.addBox(c.steelBrightMat, 0.19, 0.04, 0.06, 0, 0.06, -3.36);
    bb.addBox(c.steelBrightMat, 0.19, 0.04, 0.06, 0, 0.06, -3.52);
    // Coaxial 7.62mm PKTM barrel
    bb.addCyl(c.rubberMat, 0.028, 0.028, 1.02, 6, 0.24, 0.02, -0.78, Math.PI / 2);
    bb.flushCached(c, 'ifv:barrel', this.barrelGroup, castShadow);

    this.muzzleNode.position.set(0, 0, -3.68);
    this.barrelGroup.add(this.muzzleNode);

    // Unobstructed stabilized thermal optic aperture aligned with the roof thermal sight lens!
    this.gunnerOpticNode.position.set(-0.48, 0.56, -0.56);
  }

  // =========================================================================
  // MODEL 3: HMMWV M1151 UP-ARMORED RECON GUN-TRUCK («SUDO-4x4»)
  // =========================================================================
  private buildBuggyMesh(castShadow: boolean): void {
    const c = this.cache;
    const hb = new VehiclePartBatcher();

    // 1. Iconic Wide Low-Slung HMMWV M1151 Chassis, Sloped Clamshell Hood & Armored Cab!
    // Lower armored belly tub & rock-slider sills
    hb.addBox(c.hullAccentMat, 2.18, 0.36, 4.46, 0, 0.66, 0.02);
    // Main wide body flanks with flared boxy wheel-arch wells
    hb.addBox(c.hullDesertMat, 2.26, 0.56, 4.42, 0, 1.06, 0.02);
    // Iconic wide sloped HMMWV clamshell hood
    hb.addSideProfile(
      c.hullDesertMat,
      [
        [-2.28, 1.18],
        [-2.2, 1.34],
        [-0.78, 1.44],
        [-0.78, 1.18],
      ],
      2.18,
      0,
      0,
      0,
      0.03
    );
    // Recessed central hood radiator intake louver grille + twin hood latches
    hb.addBox(c.louverMat, 1.08, 0.08, 0.78, 0, 1.41, -1.52, 0.07, 0, 0);
    hb.addBox(c.steelDarkMat, 0.14, 0.12, 0.2, -1.04, 1.34, -0.98);
    hb.addBox(c.steelDarkMat, 0.14, 0.12, 0.2, 1.04, 1.34, -0.98);

    // Signature 7-Slot Armored HMMWV Front Grille + Recessed Round Military Headlamps + Turn Signals
    hb.addBox(c.steelDarkMat, 1.24, 0.44, 0.12, 0, 1.08, -2.26);
    for (let s = -3; s <= 3; s++) {
      hb.addBox(c.hullDesertMat, 0.07, 0.38, 0.15, s * 0.16, 1.08, -2.27);
    }
    hb.addBox(c.turnSignalMat, 0.18, 0.09, 0.08, -0.96, 1.24, -2.28);
    hb.addBox(c.turnSignalMat, 0.18, 0.09, 0.08, 0.96, 1.24, -2.28);

    // Heavy-Duty Angled Tubular Front Brush Guard + Recovery Winch + Rhino Anti-IED Sensor Boom + Tow Shackles
    hb.addBox(c.steelDarkMat, 2.38, 0.24, 0.24, 0, 0.78, -2.38);
    hb.addBox(c.steelDarkMat, 0.08, 0.56, 0.08, -0.78, 1.06, -2.44, -0.14, 0, 0);
    hb.addBox(c.steelDarkMat, 0.08, 0.56, 0.08, 0.78, 1.06, -2.44, -0.14, 0, 0);
    hb.addCyl(c.steelDarkMat, 0.045, 0.045, 2.18, 8, 0, 1.32, -2.46, 0, 0, Math.PI / 2);
    hb.addCyl(c.steelDarkMat, 0.04, 0.04, 1.56, 8, 0, 1.08, -2.46, 0, 0, Math.PI / 2);
    hb.addCyl(c.steelBrightMat, 0.14, 0.14, 0.52, 10, 0, 0.88, -2.48, 0, 0, Math.PI / 2); // winch drum
    // Authentic Iraq/Desert Storm HMMWV "Rhino" front anti-IED sensor boom & glowing thermal box
    hb.addBox(c.steelDarkMat, 0.08, 0.08, 0.72, 0.56, 0.84, -2.76);
    hb.addBox(c.hullAccentMat, 0.26, 0.22, 0.26, 0.56, 0.9, -3.14);
    hb.addBox(c.opticAmberMat, 0.16, 0.08, 0.05, 0.56, 0.92, -3.27);
    hb.addBox(c.steelDarkMat, 0.16, 0.16, 0.26, -0.94, 0.82, -2.54);
    hb.addBox(c.steelDarkMat, 0.16, 0.16, 0.26, 0.94, 0.82, -2.54);

    // Interior Crew Cab Silhouette visible through ballistic glass (dashboard, steering wheel, armored seats!)
    hb.addBox(c.rubberMat, 1.88, 0.26, 0.42, 0, 1.38, -0.52); // dashboard console
    hb.addCyl(c.steelDarkMat, 0.18, 0.18, 0.05, 10, -0.52, 1.48, -0.34, Math.PI * 0.35); // steering wheel
    hb.addBox(c.hullAccentMat, 0.48, 0.52, 0.18, -0.52, 1.44, 0.04); // driver seatback
    hb.addBox(c.hullAccentMat, 0.48, 0.52, 0.18, 0.52, 1.44, 0.04); // passenger seatback

    // Armored Crew Cab: Split Twin Ballistic Windshields + Armored Doors + Side Mirrors + Roof Deck!
    hb.addBox(c.hullDesertMat, 2.16, 0.12, 1.88, 0, 1.92, 0.18); // armored cab roof
    // Front split windshield frame + center mullion + wiper blades + tinted armored panes
    hb.addBox(c.hullAccentMat, 2.14, 0.58, 0.12, 0, 1.66, -0.74, -0.16, 0, 0);
    hb.addBox(c.glassMat, 0.86, 0.42, 0.14, -0.49, 1.66, -0.74, -0.16, 0, 0);
    hb.addBox(c.glassMat, 0.86, 0.42, 0.14, 0.49, 1.66, -0.74, -0.16, 0, 0);
    hb.addBox(c.steelDarkMat, 0.03, 0.34, 0.04, -0.45, 1.64, -0.82, -0.16, 0, 0.48); // wiper L
    hb.addBox(c.steelDarkMat, 0.03, 0.34, 0.04, 0.52, 1.64, -0.82, -0.16, 0, 0.48); // wiper R
    // Iconic Right-Side Raised Desert Snorkel Air Intake with Mushroom Cap!
    hb.addCyl(c.rubberMat, 0.065, 0.072, 0.82, 8, 1.16, 1.64, -0.76, -0.12, 0, 0);
    hb.addCyl(c.steelDarkMat, 0.11, 0.08, 0.14, 10, 1.16, 2.04, -0.82);

    // Up-Armored Side Doors (front + rear crew doors with thick ballistic windows, hinges, mirrors & step rails)
    for (const side of [-1, 1] as const) {
      // A, B, C armored pillars
      hb.addBox(c.hullDesertMat, 0.14, 0.62, 0.14, side * 1.04, 1.64, -0.72);
      hb.addBox(c.hullDesertMat, 0.14, 0.62, 0.18, side * 1.04, 1.64, 0.18);
      hb.addBox(c.hullDesertMat, 0.14, 0.62, 0.22, side * 1.04, 1.64, 1.02);
      // Lower up-armored steel door plates (contrasting armor appliqué!)
      hb.addBox(c.eraMat, 0.12, 0.56, 1.72, side * 1.14, 1.12, 0.16);
      // Ballistic glass door windows (front & rear doors) + heavy exterior door handles & hinges
      hb.addBox(c.glassMat, 0.1, 0.38, 0.68, side * 1.06, 1.64, -0.26);
      hb.addBox(c.glassMat, 0.1, 0.38, 0.64, side * 1.06, 1.64, 0.6);
      hb.addBox(c.steelDarkMat, 0.08, 0.06, 0.16, side * 1.21, 1.32, -0.06); // front door handle
      hb.addBox(c.steelDarkMat, 0.08, 0.06, 0.16, side * 1.21, 1.32, 0.84); // rear door handle
      hb.addBox(c.steelBrightMat, 0.08, 0.08, 0.1, side * 1.18, 1.26, -0.68); // external door hinge
      hb.addBox(c.steelBrightMat, 0.08, 0.08, 0.1, side * 1.18, 0.96, -0.68);
      // External side mirrors & tubular rock-slider step bars
      hb.addBox(c.steelDarkMat, 0.16, 0.24, 0.06, side * 1.24, 1.54, -0.76);
      hb.addCyl(c.steelDarkMat, 0.042, 0.042, 1.78, 6, side * 1.22, 0.62, 0.15, Math.PI / 2);
    }

    // Rear Slant-Back Cargo Deck + Swing-Arm Spare Wheel + NATO Red Jerrycan + Ammo Crate + Rear Bumper!
    hb.addSideProfile(
      c.hullDesertMat,
      [
        [1.06, 1.92],
        [2.24, 1.32],
        [2.24, 1.14],
        [1.06, 1.14],
      ],
      2.06,
      0,
      0,
      0,
      0.03
    );
    // Swing-arm spare off-road tire on rear tailgate
    hb.addCyl(c.rubberMat, 0.45, 0.45, 0.32, 12, 0.08, 1.32, 2.34, Math.PI / 2 - 0.18, 0, 0);
    hb.addCyl(c.hullDesertMat, 0.26, 0.26, 0.34, 10, 0.08, 1.32, 2.34, Math.PI / 2 - 0.18, 0, 0);
    // NATO red fuel jerrycan, strapped wooden ammo box & rolled field tarp on rear slant deck
    const hasGlbCan = this.addStowageGlb(this.hullGroup, 'jerry_can', 0.32, 0.46, 0.38, -0.76, 1.32, 1.84, 0.12, castShadow);
    const hasGlbAmmo = this.addStowageGlb(this.hullGroup, 'ammo_box', 0.62, 0.36, 0.46, 0.66, 1.32, 1.78, -0.1, castShadow);
    if (!hasGlbCan) hb.addBox(c.jerrycanMat, 0.28, 0.46, 0.4, -0.76, 1.56, 1.84);
    if (!hasGlbAmmo) hb.addBox(c.crateMat, 0.64, 0.38, 0.48, 0.66, 1.52, 1.78);
    hb.addCyl(c.hullMat, 0.12, 0.12, 1.32, 8, 0, 1.84, 1.22, 0, 0, Math.PI / 2); // rolled desert tarp
    hb.addBox(c.steelDarkMat, 2.32, 0.22, 0.2, 0, 0.78, 2.32); // rear steel bumper
    hb.addBox(c.steelBrightMat, 0.56, 0.06, 0.16, 0, 0.78, 2.46); // rear step plate

    // Visible Heavy-Duty Double-Wishbone Coil-Over Suspension Struts & Portal Axles!
    for (const [sx, sz] of [
      [-1.02, -1.48],
      [1.02, -1.48],
      [-1.02, 1.48],
      [1.02, 1.48],
    ]) {
      hb.addCyl(c.hazardMat, 0.072, 0.072, 0.62, 8, sx, 0.72, sz, 0, 0, sx < 0 ? 0.24 : -0.24);
      hb.addCyl(c.steelDarkMat, 0.065, 0.065, 0.54, 6, sx * 0.96, 0.56, sz, 0, 0, Math.PI / 2);
    }

    hb.flushCached(c, 'buggy:hull', this.hullGroup, castShadow);

    // Dynamic lights & team stripes
    this.headlightMeshes.push(
      this.addDynamicCyl(this.hullGroup, 0.11, 0.11, 0.08, 10, c.lampOffMat, -0.82, 1.06, -2.28, false, Math.PI / 2),
      this.addDynamicCyl(this.hullGroup, 0.11, 0.11, 0.08, 10, c.lampOffMat, 0.82, 1.06, -2.28, false, Math.PI / 2)
    );
    this.brakeLightMeshes.push(
      this.addDynamicBox(this.hullGroup, 0.3, 0.16, 0.1, c.brakeOffMat, -0.94, 1.04, 2.28, false),
      this.addDynamicBox(this.hullGroup, 0.3, 0.16, 0.1, c.brakeOffMat, 0.94, 1.04, 2.28, false)
    );
    this.addDynamicBox(this.hullGroup, 0.1, 0.18, 2.85, c.stripeNeutralMat, -1.22, 1.02, 0.12, false, 0, 0, 0, true);
    this.addDynamicBox(this.hullGroup, 0.1, 0.18, 2.85, c.stripeNeutralMat, 1.22, 1.02, 0.12, false, 0, 0, 0, true);
    this.addWhipAntenna(this.hullGroup, -1.06, 1.34, 2.14, 1.48);

    // 4 Oversized 37" MT/R Deep-Tread Off-Road Wheels (front 2 physically steer!)
    this.addDetailedWheel(-1.26, 0.56, -1.48, 0.56, 0.44, true, true, 'hmmwv_offroad', castShadow);
    this.addDetailedWheel(1.26, 0.56, -1.48, 0.56, 0.44, false, true, 'hmmwv_offroad', castShadow);
    this.addDetailedWheel(-1.26, 0.56, 1.48, 0.56, 0.44, true, false, 'hmmwv_offroad', castShadow);
    this.addDetailedWheel(1.26, 0.56, 1.48, 0.56, 0.44, false, false, 'hmmwv_offroad', castShadow);

    // 2. M1151 OGPK 360-Degree Armored Roof Turret + Transparent Ballistic-Glass Viewport Shield!
    const tb = new VehiclePartBatcher();
    tb.addCyl(c.steelDarkMat, 0.56, 0.6, 0.14, 14, 0, 0.08, 0); // armored roof ring
    // Lower armored steel gun shield panels (front + angled side cheeks)
    tb.addBox(c.hullDesertMat, 0.88, 0.34, 0.07, 0, 0.34, -0.44);
    tb.addBox(c.eraMat, 0.42, 0.34, 0.07, -0.58, 0.34, -0.26, 0, 0.72, 0);
    tb.addBox(c.eraMat, 0.42, 0.34, 0.07, 0.58, 0.34, -0.26, 0, -0.72, 0);
    // Upper OGPK armored window frames around transparent ballistic-glass viewports!
    tb.addBox(c.steelDarkMat, 0.92, 0.05, 0.07, 0, 0.74, -0.44); // top brow bar
    tb.addBox(c.steelDarkMat, 0.06, 0.24, 0.07, -0.43, 0.62, -0.44);
    tb.addBox(c.steelDarkMat, 0.06, 0.24, 0.07, 0.43, 0.62, -0.44);
    tb.addBox(c.ballisticGlassMat, 0.8, 0.22, 0.04, 0, 0.62, -0.44); // transparent armored glass!
    tb.addBox(c.ballisticGlassMat, 0.34, 0.22, 0.04, -0.58, 0.62, -0.26, 0, 0.72, 0);
    tb.addBox(c.ballisticGlassMat, 0.34, 0.22, 0.04, 0.58, 0.62, -0.26, 0, -0.72, 0);
    tb.addBox(c.steelDarkMat, 0.42, 0.05, 0.07, -0.58, 0.74, -0.26, 0, 0.72, 0);
    tb.addBox(c.steelDarkMat, 0.42, 0.05, 0.07, 0.58, 0.74, -0.26, 0, -0.72, 0);
    tb.flushCached(c, 'buggy:turret', this.turretGroup, castShadow);

    // 3. Detailed M2HB .50cal Browning Heavy Machine Gun (receiver, ammo can, brass belt, cooling jacket, spade grips!)
    this.gunPivot.position.set(0, 0.52, -0.14);
    const bb = new VehiclePartBatcher();
    bb.addBox(c.steelDarkMat, 0.22, 0.22, 0.8, 0, 0, -0.18); // riveted steel receiver
    bb.addBox(c.steelBrightMat, 0.18, 0.05, 0.58, 0, 0.12, -0.16); // top feed cover
    bb.addBox(c.hullMat, 0.24, 0.28, 0.34, -0.25, -0.04, -0.16); // 100-rd .50cal olive ammo box
    bb.addBox(c.brassMat, 0.14, 0.04, 0.16, -0.14, 0.08, -0.16, 0, 0, 0.38); // gleaming brass ammo belt!
    // Twin rear spade grips + butterfly trigger
    bb.addCyl(c.rubberMat, 0.024, 0.024, 0.22, 6, -0.09, -0.02, 0.28);
    bb.addCyl(c.rubberMat, 0.024, 0.024, 0.22, 6, 0.09, -0.02, 0.28);
    bb.addBox(c.steelBrightMat, 0.18, 0.04, 0.06, 0, 0.06, 0.26);
    // Heavy perforated barrel support jacket + long flanged .50cal barrel + conical flash hider
    bb.addCyl(c.hullAccentMat, 0.062, 0.068, 0.62, 10, 0, 0.02, -0.84, Math.PI / 2);
    bb.addCyl(c.steelDarkMat, 0.032, 0.042, 1.18, 8, 0, 0.02, -1.64, Math.PI / 2);
    bb.addCone(c.rubberMat, 0.052, 0.16, 8, 0, 0.02, -2.26, Math.PI / 2); // conical flash suppressor
    bb.flushCached(c, 'buggy:barrel', this.barrelGroup, castShadow);

    this.muzzleNode.position.set(0, 0.02, -2.38);
    this.barrelGroup.add(this.muzzleNode);

    // Unobstructed gunner sight mounted cleanly IN FRONT of the OGPK shield & ABOVE the M2HB barrel!
    this.gunnerOpticNode.position.set(0, 0.38, -0.62);
  }

  private updateLightsVisual(): void {
    const headMat = this.driverId ? this.cache.lampOnMat : this.cache.lampOffMat;
    for (let i = 0; i < this.headlightMeshes.length; i++) {
      this.headlightMeshes[i].material = headMat;
    }
    const tailMat = this.brakingActive || this.handbrakeActive ? this.cache.brakeOnMat : this.cache.brakeOffMat;
    for (let i = 0; i < this.brakeLightMeshes.length; i++) {
      this.brakeLightMeshes[i].material = tailMat;
    }
  }

  setVisualTeam(team: Team | null): void {
    this.team = team;
    const mat =
      team === 'blue'
        ? this.cache.stripeBlueMat
        : team === 'red'
          ? this.cache.stripeRedMat
          : this.cache.stripeNeutralMat;
    for (const m of this.teamStripeMeshes) {
      m.material = mat;
    }
  }

  setCastShadow(enabled: boolean): void {
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.parent !== this.muzzleFlashGroup && !mesh.userData.noShadow) {
        const mat = mesh.material as THREE.Material;
        mesh.castShadow = enabled && !mat.transparent;
      }
    });
  }

  resetToSpawn(collision: CollisionWorld, flagOwner?: Team | null): void {
    const sy = collision.sampleFloorHeight(
      this.spawnDef.x,
      collision.sampleTerrainHeight(this.spawnDef.x, this.spawnDef.z) + 4,
      this.spawnDef.z,
      1.2
    ).y;
    this.pos.set(this.spawnDef.x, sy, this.spawnDef.z);
    this.vel.set(0, 0, 0);
    this.yaw = this.spawnDef.yaw;
    this.turretYaw = this.spawnDef.yaw;
    this.turretPitch = 0;
    this.turretYawRate = 0;
    this.hullPitch = 0;
    this.hullRoll = 0;
    this.speed = 0;
    this.latSpeed = 0;
    this.yawRate = 0;
    this.gear = 0;
    this.rpmRatio = 0.14;
    this.handbrakeActive = false;
    this.drifting = false;
    this.onPavedSurface = false;
    this.barrelRecoil = 0;
    this.atgmRecoil = 0;
    this.steerAngle = 0;
    this.suspPitch = 0;
    this.suspRoll = 0;
    this.suspBounceY = 0;
    this.suspPitchVel = 0;
    this.suspRollVel = 0;
    this.suspVertY = 0;
    this.suspVertVel = 0;
    this.prevGroundY = sy;
    this.antennaPitch = 0;
    this.antennaRoll = 0;
    this.antennaPitchVel = 0;
    this.antennaRollVel = 0;
    this.brakingActive = false;
    this.hp = this.maxHp;
    this.alive = true;
    this.respawnTimer = 0;
    this.driverId = null;
    this.driverIsBot = false;
    this.driverName = '';
    this.lastDriverId = null;
    this.lastDriverName = '';
    this.lastDriverTeam = null;
    this.ghostCoastTimer = 0;
    this.weaponSlot = 'primary';
    this.primaryAmmo = this.spec.primaryAmmo;
    this.primaryCooldown = 0;
    this.primaryReloadTimer = 0;
    this.secondaryCooldown = 0;
    this.abandonedTimer = 0;
    this.repairing = false;
    this.spottedTimer = 0;
    this.fireVisibleTimer = 0;
    const initialTeam: Team | null =
      this.spawnDef.owner === 'flag' ? (flagOwner ?? null) : this.spawnDef.owner;
    this.setVisualTeam(initialTeam);
    this.updateLightsVisual();
    this.root.visible = true;
    this.syncTransforms();
  }

  board(driverId: string, driverName: string, team: Team, isBot: boolean): void {
    this.driverId = driverId;
    this.driverName = driverName;
    this.driverIsBot = isBot;
    this.lastDriverId = driverId;
    this.lastDriverName = driverName;
    this.lastDriverTeam = team;
    this.ghostCoastTimer = 0;
    this.abandonedTimer = 0;
    this.setVisualTeam(team);
    this.updateLightsVisual();
  }

  disembark(): void {
    if (this.driverId && Math.hypot(this.speed, this.latSpeed) > 1.2) {
      this.lastDriverId = this.driverId;
      this.lastDriverName = this.driverName;
      this.lastDriverTeam = this.team;
      this.ghostCoastTimer = 14.0;
    } else {
      this.ghostCoastTimer = 0;
    }
    this.driverId = null;
    this.driverIsBot = false;
    this.driverName = '';
    this.brakingActive = false;
    this.handbrakeActive = false;
    this.drifting = false;
    this.updateLightsVisual();
  }

  triggerMuzzleVisual(recoilMag = 0.55, isAtgm = false): void {
    if (isAtgm) {
      this.atgmRecoil = 0.34;
    } else {
      this.barrelRecoil = Math.min(0.82, recoilMag);
    }
    this.muzzleFlashTimer = this.type === 'tank' ? 0.1 : 0.06;
    this.muzzleFlashGroup.visible = true;
    this.muzzleFlashGroup.rotation.z = Math.random() * Math.PI * 2;
    this.muzzleFlashGroup.scale.setScalar(0.88 + Math.random() * 0.42);
    this.fireVisibleTimer = 3.2;

    // Physical recoil chassis rocking projected onto hull axes from turret angle!
    const rockStrength = this.type === 'tank' ? (recoilMag > 0.3 ? 1.55 : 0.14) : this.type === 'ifv' ? 0.38 : 0.09;
    const relTurret = normalizeAngle(this.turretYaw - this.yaw);
    this.suspPitchVel += Math.cos(relTurret) * rockStrength;
    this.suspRollVel += Math.sin(relTurret) * rockStrength * 0.92;
    this.suspVertVel -= rockStrength * 0.18;
    this.antennaPitchVel -= Math.cos(relTurret) * rockStrength * 3.0;
    this.antennaRollVel -= Math.sin(relTurret) * rockStrength * 3.0;
  }

  canFirePrimary(): boolean {
    return this.alive && this.primaryCooldown <= 0 && this.primaryReloadTimer <= 0 && this.primaryAmmo > 0;
  }

  startPrimaryReload(): boolean {
    if (!this.alive || this.primaryReloadTimer > 0 || this.primaryAmmo >= this.spec.primaryAmmo) {
      return false;
    }
    this.primaryReloadTimer = this.spec.primaryReloadSec;
    return true;
  }

  consumePrimaryShot(): void {
    this.primaryAmmo = Math.max(0, this.primaryAmmo - 1);
    this.primaryCooldown = this.spec.primaryCooldownSec;
    if (this.primaryAmmo <= 0) {
      this.primaryReloadTimer = this.spec.primaryReloadSec;
    }
    this.triggerMuzzleVisual(this.type === 'tank' ? 0.72 : this.type === 'ifv' ? 0.24 : 0.09, false);
  }

  canFireSecondary(): boolean {
    return this.alive && this.spec.hasSecondary && this.secondaryCooldown <= 0;
  }

  consumeSecondaryShot(): void {
    this.secondaryCooldown = this.spec.secondaryCooldownSec;
    this.triggerMuzzleVisual(this.type === 'ifv' ? 0.32 : 0.06, this.type === 'ifv');
  }

  getGearLabel(): string {
    if (this.gear < 0) return 'R';
    if (this.gear === 0) return 'N';
    return String(this.gear);
  }

  /**
   * Realistic military vehicle driving physics:
   * - Automatic multi-gear engine torque curve + aerodynamic & rolling drag
   * - True surface traction (paved concrete/asphalt vs loose desert sand/snow)
   * - Real longitudinal slope gravity (uphill load, downhill coasting, automatic hill-hold)
   * - Differential tracked steering with rotational inertia (Tank) vs Ackermann speed-sensitive
   *   4-wheel/2-wheel steering + lateral tire slip/drift + tactical handbrake (IFV / HMMWV)
   * - True lateral G-force body roll, braking nose-dive, vertical bump/landing shock absorption,
   *   and 2-axis gyro-stabilized turret slew inertia!
   */
  updatePhysics(
    dt: number,
    throttle: number,
    steer: number,
    boost: boolean,
    desiredTurretYaw: number | null,
    desiredTurretPitch: number | null,
    collision: CollisionWorld,
    allVehicles: MilitaryVehicle[],
    handbrake = false
  ): void {
    if (!this.alive) return;
    const clampedDt = Math.min(0.08, Math.max(0.001, dt));

    this.spottedTimer = Math.max(0, this.spottedTimer - clampedDt);
    this.fireVisibleTimer = Math.max(0, this.fireVisibleTimer - clampedDt);
    this.primaryCooldown = Math.max(0, this.primaryCooldown - clampedDt);
    this.secondaryCooldown = Math.max(0, this.secondaryCooldown - clampedDt);
    this.barrelRecoil *= Math.exp(-clampedDt * (this.type === 'tank' ? 4.4 : 11.5));
    this.atgmRecoil *= Math.exp(-clampedDt * 7.5);
    this.idlePhase += clampedDt * (this.driverId ? 20 + this.rpmRatio * 24 : 0);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= clampedDt;
      if (this.muzzleFlashTimer <= 0) this.muzzleFlashGroup.visible = false;
    }

    if (this.primaryReloadTimer > 0) {
      this.primaryReloadTimer -= clampedDt;
      if (this.primaryReloadTimer <= 0) {
        this.primaryAmmo = this.spec.primaryAmmo;
        this.primaryReloadTimer = 0;
      }
    }

    // 1. Sample surface type beneath vehicle for real paved-road vs loose-sand/snow traction!
    const centerFloor = collision.sampleFloorHeight(this.pos.x, this.pos.y + 0.6, this.pos.z, this.spec.radius * 0.5);
    this.onPavedSurface = centerFloor.surface === 'concrete' || centerFloor.surface === 'metal';
    const surfaceSpeedMult = this.onPavedSurface ? 1.0 : this.spec.offroadSpeedMult;
    const baseLatGrip = this.onPavedSurface ? this.spec.lateralGripRoad : this.spec.lateralGripOffroad;
    const rollingMult = this.onPavedSurface ? 1.0 : this.type === 'tank' ? 1.15 : 1.48;

    // Handbrake applies on wheeled vehicles (primarily HMMWV tactical powerslide)
    const useHandbrake = Boolean(handbrake && this.driverId && !this.spec.pivotInPlace);
    const prevHandbrake = this.handbrakeActive;
    this.handbrakeActive = useHandbrake;

    // Decompose existing world horizontal velocity into current hull basis (preserves real inertia!)
    const prevFwdX = -Math.sin(this.yaw);
    const prevFwdZ = -Math.cos(this.yaw);
    const prevRightX = Math.cos(this.yaw);
    const prevRightZ = -Math.sin(this.yaw);
    let vLong = this.vel.x * prevFwdX + this.vel.z * prevFwdZ;
    let vLat = this.vel.x * prevRightX + this.vel.z * prevRightZ;
    const prevSpeed = vLong;

    // 2. Smooth speed-sensitive steering rack angle
    const absSpd = Math.abs(vLong);
    const speedNorm = Math.min(1, absSpd / Math.max(1, this.spec.maxSpeed));
    const speedSteerAuthority = 1 - speedNorm * (1 - this.spec.highSpeedSteerScale);
    const maxSteerNow = this.spec.maxSteerRad * speedSteerAuthority;
    const targetSteerAngle = -steer * maxSteerNow;
    const steerRackSpeed = this.type === 'buggy' ? 11.5 : this.type === 'ifv' ? 8.2 : 9.0;
    this.steerAngle += (targetSteerAngle - this.steerAngle) * Math.min(1, clampedDt * steerRackSpeed);

    // 3. Hull Yaw Dynamics (Tracked differential inertia vs Ackermann wheeled kinematics!)
    let targetYawRate = 0;
    if (this.spec.pivotInPlace) {
      // Tracked MBT: counter-rotating neutral turn when stationary; progressive differential steer at speed
      const highSpdDamp = 1 - speedNorm * 0.24;
      const revSign = vLong < -0.9 ? -1 : 1;
      targetYawRate = -steer * this.spec.turnRate * highSpdDamp * revSign;
    } else {
      // Ackermann bicycle model: yawRate = vLong * tan(steerAngle) / wheelbase
      // Note: steerAngle < 0 (turning right) produces negative yawRate (clockwise right!)
      const effectiveSpeed = Math.abs(vLong) > 0.25 ? vLong : 0;
      let ackermannRate = (effectiveSpeed * Math.tan(this.steerAngle)) / Math.max(1.5, this.spec.wheelbase);
      // Handbrake oversteer kick on HMMWV when steering at speed!
      if (useHandbrake && Math.abs(steer) > 0.1 && absSpd > 4.5) {
        ackermannRate *= 1.48;
      }
      // Subtle low-speed tight-maneuver assist on 8x8 IFV so bots & players never wedge in tight yards
      if (this.type === 'ifv' && Math.abs(steer) > 0.05 && absSpd < 2.2) {
        const assistSign = vLong < -0.35 ? -1 : 1;
        const lowAssist = -steer * 0.58 * (1 - absSpd / 2.2) * assistSign;
        ackermannRate += lowAssist;
      }
      targetYawRate = Math.max(-this.spec.turnRate * 1.25, Math.min(this.spec.turnRate * 1.25, ackermannRate));
    }

    const yawAlpha = 1 - Math.exp(-this.spec.yawAccel * clampedDt);
    this.yawRate += (targetYawRate - this.yawRate) * yawAlpha;
    if (Math.abs(steer) < 0.02 && Math.abs(this.yawRate) < 0.015) this.yawRate = 0;

    // Integrate hull yaw & rotate existing world velocity vector into the NEW hull frame!
    // Rotating the basis automatically transfers forward momentum into real lateral slip (centripetal inertia!)
    const prevYaw = this.yaw;
    this.yaw = normalizeAngle(this.yaw + this.yawRate * clampedDt);
    const dYaw = normalizeAngle(this.yaw - prevYaw);
    if (Math.abs(dYaw) > 1e-6) {
      const cd = Math.cos(dYaw);
      const sd = Math.sin(dYaw);
      // Express world velocity in newly rotated hull frame
      const newLong = vLong * cd - vLat * sd;
      const newLat = vLong * sd + vLat * cd;
      vLong = newLong;
      vLat = newLat;
    }

    // 4. Longitudinal Engine Torque Curve, Automatic Gears, Slope Gravity, Braking & Drag!
    const maxFwd = this.spec.maxSpeed * surfaceSpeedMult * (boost ? this.spec.boostMult : 1.0);
    const maxRev = this.spec.reverseSpeed * surfaceSpeedMult;
    const hasThrottle = Math.abs(throttle) > 0.05;
    let braking = false;

    // Longitudinal gravity force along sloped hull (hullPitch > 0 = uphill -> pulls backward!)
    const slopeAccel = -9.81 * Math.sin(this.hullPitch) * this.spec.slopeGravityMult;

    if (useHandbrake) {
      braking = absSpd > 0.4;
      const hbDecel = this.spec.brake * 0.68;
      if (Math.abs(vLong) <= hbDecel * clampedDt) vLong = 0;
      else vLong -= Math.sign(vLong) * hbDecel * clampedDt;
      vLong += slopeAccel * 0.25 * clampedDt;
    } else if (hasThrottle) {
      const opposing = (throttle > 0 && vLong < -0.65) || (throttle < 0 && vLong > 0.65);
      if (opposing) {
        // Service hydraulic brakes engage first before reversing gear!
        braking = true;
        const decel = this.spec.brake * (this.onPavedSurface ? 1.0 : 0.84);
        if (Math.abs(vLong) <= decel * clampedDt) vLong = 0;
        else vLong -= Math.sign(vLong) * decel * clampedDt;
        vLong += slopeAccel * 0.35 * clampedDt;
      } else if (throttle > 0) {
        // Forward drive with realistic multi-gear torque curve (strong low-end launch, tapering near top speed!)
        const spdRatio = Math.max(0, Math.min(1.2, vLong / Math.max(1, maxFwd)));
        const torqueMult = Math.max(0.28, 1.32 - spdRatio * 0.78) * (boost ? 1.18 : 1.0);
        const driveAccel = this.spec.accel * torqueMult * throttle * (this.onPavedSurface ? 1.0 : 0.92);
        const drag = this.spec.rollingDrag * rollingMult + this.spec.aeroDrag * vLong * Math.abs(vLong);
        const trackTurnScrub =
          this.spec.pivotInPlace && Math.abs(steer) > 0.1 && vLong > 2.0 ? Math.abs(steer) * 3.4 : 0;
        vLong += (driveAccel + slopeAccel - Math.sign(vLong || 1) * (drag + trackTurnScrub)) * clampedDt;
        if (vLong > maxFwd) {
          vLong += (maxFwd - vLong) * Math.min(1, clampedDt * 4.5);
        }
      } else {
        // Reverse gear
        braking = false;
        const revRatio = Math.max(0, Math.min(1.2, -vLong / Math.max(1, maxRev)));
        const revTorque = Math.max(0.35, 1.15 - revRatio * 0.65);
        const revAccel = -this.spec.accel * 0.78 * revTorque * Math.abs(throttle);
        const drag = this.spec.rollingDrag * rollingMult;
        vLong += (revAccel + slopeAccel + (vLong < 0 ? drag : 0)) * clampedDt;
        if (vLong < -maxRev) {
          vLong += (-maxRev - vLong) * Math.min(1, clampedDt * 5.0);
        }
      }
    } else {
      // Coasting with realistic rolling resistance, aerodynamic drag & slope gravity!
      if (!this.driverId) {
        if (this.ghostCoastTimer > 0) {
          this.ghostCoastTimer = Math.max(0, this.ghostCoastTimer - clampedDt);
        }
        // Unoccupied vehicle rolls freely in neutral when bailed out on the move (classic C4-Jeep coasting!)
        if (Math.abs(vLong) < 0.42 && Math.abs(slopeAccel) < 4.5) {
          vLong = 0;
          this.ghostCoastTimer = 0;
        } else {
          const coastScale = this.type === 'buggy' ? 0.68 : this.type === 'ifv' ? 0.85 : 1.18;
          const coastDrag = this.spec.rollingDrag * rollingMult * coastScale;
          const aero = this.spec.aeroDrag * vLong * Math.abs(vLong);
          const nextLong = vLong + (slopeAccel - Math.sign(vLong || 1) * (coastDrag + Math.abs(aero))) * clampedDt;
          if (Math.sign(nextLong) !== Math.sign(vLong) && Math.abs(slopeAccel) < 2.2) {
            vLong = 0;
            this.ghostCoastTimer = 0;
          } else {
            vLong = nextLong;
          }
        }
      } else if (Math.abs(vLong) < 0.45 && Math.abs(slopeAccel) < 4.5) {
        // Automatic hill-hold when parked on moderate slopes so gunners can aim steadily!
        vLong = 0;
      } else {
        const engineBrake = (this.type === 'tank' ? 4.4 : 2.8) + this.spec.rollingDrag * rollingMult;
        const aero = this.spec.aeroDrag * vLong * Math.abs(vLong);
        const nextLong = vLong + (slopeAccel - Math.sign(vLong) * (engineBrake + Math.abs(aero))) * clampedDt;
        // Don't oscillate sign from coasting drag on flat ground
        if (Math.sign(nextLong) !== Math.sign(vLong) && Math.abs(slopeAccel) < 2.2) vLong = 0;
        else vLong = nextLong;
      }
    }

    if (braking !== this.brakingActive || prevHandbrake !== this.handbrakeActive) {
      this.brakingActive = braking;
      this.updateLightsVisual();
    }

    // 5. Lateral Tire / Track Slip Damping (Pacejka-like progressive grip saturation!)
    const effLatGrip = useHandbrake ? baseLatGrip * 0.24 : baseLatGrip;
    const slipSoftness = this.type === 'tank' ? 0.03 : this.type === 'ifv' ? 0.08 : 0.14;
    const gripFactor = 1 / (1 + Math.abs(vLat) * slipSoftness);
    vLat *= Math.exp(-effLatGrip * gripFactor * clampedDt);
    if (Math.abs(vLat) < 0.02) vLat = 0;

    // Slight lateral gravity creep only on extreme side-slopes while sliding
    const sideSlopeAccel = -9.81 * Math.sin(this.hullRoll) * (this.type === 'tank' ? 0.08 : 0.22);
    if (Math.abs(vLong) > 1.2 || Math.abs(vLat) > 0.5) {
      vLat += sideSlopeAccel * clampedDt;
    }

    this.speed = vLong;
    this.latSpeed = vLat;
    this.drifting = Math.abs(vLat) > (this.type === 'buggy' ? 2.4 : 3.2) && absSpd > 5.0;

    // Update automatic gear & live engine RPM ratio (for HUD & engine audio cadence!)
    if (!this.driverId) {
      this.gear = 0;
      this.rpmRatio = 0.0;
    } else if (vLong < -0.5 || (throttle < -0.1 && vLong <= 0.5)) {
      this.gear = -1;
      this.rpmRatio = Math.min(1, 0.22 + (Math.abs(vLong) / Math.max(1, maxRev)) * 0.72);
    } else if (Math.abs(vLong) < 0.35 && !hasThrottle) {
      this.gear = 0;
      this.rpmRatio = 0.16;
    } else {
      const norm = Math.max(0, Math.min(0.999, Math.abs(vLong) / Math.max(1, this.spec.maxSpeed)));
      const gIdx = Math.min(this.spec.gearCount, Math.max(1, Math.floor(norm * this.spec.gearCount) + 1));
      this.gear = gIdx;
      const gearFloor = (gIdx - 1) / this.spec.gearCount;
      const gearSpan = 1 / this.spec.gearCount;
      const inGearProg = Math.max(0, Math.min(1, (norm - gearFloor) / gearSpan));
      const loadBump = hasThrottle ? 0.18 : 0;
      this.rpmRatio = Math.min(1, 0.24 + inGearProg * 0.58 + loadBump + (boost ? 0.12 : 0));
    }

    // 6. Reconstruct world horizontal velocity from (vLong, vLat) & resolve collisions!
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    this.vel.x = fwdX * vLong + rightX * vLat;
    this.vel.z = fwdZ * vLong + rightZ * vLat;
    const preVy = this.vel.y;
    this.vel.y -= 24.0 * clampedDt;

    const preX = this.pos.x;
    const preZ = this.pos.z;
    const moveRes = collision.resolveCharacterMove(
      this.pos,
      this.vel,
      this.spec.radius,
      this.spec.height,
      clampedDt,
      this.wasGrounded
    );
    this.wasGrounded = moveRes.grounded;
    if (moveRes.hitWall) {
      const actualVx = (this.pos.x - preX) / clampedDt;
      const actualVz = (this.pos.z - preZ) / clampedDt;
      const impactDrop = Math.hypot(this.vel.x - actualVx, this.vel.z - actualVz);
      this.speed = actualVx * fwdX + actualVz * fwdZ;
      this.latSpeed = actualVx * rightX + actualVz * rightZ;
      this.vel.x = fwdX * this.speed + rightX * this.latSpeed;
      this.vel.z = fwdZ * this.speed + rightZ * this.latSpeed;
      // Physical collision bump jolt into chassis suspension!
      if (impactDrop > 2.5) {
        this.suspPitchVel -= Math.sign(prevSpeed || 1) * Math.min(0.65, impactDrop * 0.045);
      }
    }

    // Landing / vertical bump shock absorption into spring-damper suspension!
    if (moveRes.grounded && preVy < -2.2) {
      this.suspVertVel += Math.max(-2.2, preVy * 0.24);
    }
    const groundDelta = this.pos.y - this.prevGroundY;
    this.prevGroundY = this.pos.y;
    if (Math.abs(groundDelta) > 0.015 && absSpd > 2.0) {
      this.suspVertVel -= Math.max(-1.2, Math.min(1.2, (groundDelta / clampedDt) * 0.08));
    }

    // Vehicle-vs-vehicle exact 2D OBB SAT collision with mass-weighted momentum transfer!
    for (let i = 0; i < allVehicles.length; i++) {
      const other = allVehicles[i];
      if (other === this || !other.alive) continue;
      if (resolveVehicleVsVehicleOBB(this, other)) {
        other.syncTransforms();
      }
    }

    // 7. 4-Corner Terrain/Bridge Conformance (with corrected right-handed roll sign!)
    const sampleY = (ox: number, oz: number) =>
      collision.sampleFloorHeight(this.pos.x + ox, this.pos.y + 0.85, this.pos.z + oz, 0.5).y;
    const hFront = sampleY(fwdX * this.spec.halfL * 0.84, fwdZ * this.spec.halfL * 0.84);
    const hBack = sampleY(-fwdX * this.spec.halfL * 0.84, -fwdZ * this.spec.halfL * 0.84);
    const hRight = sampleY(rightX * this.spec.halfW * 0.84, rightZ * this.spec.halfW * 0.84);
    const hLeft = sampleY(-rightX * this.spec.halfW * 0.84, -rightZ * this.spec.halfW * 0.84);

    // +X pitch raises front (-Z); +Z roll raises right (+X) -> atan2(hRight - hLeft)!
    const targetPitch = Math.max(-0.34, Math.min(0.34, Math.atan2(hFront - hBack, this.spec.halfL * 1.68)));
    const targetRoll = Math.max(-0.28, Math.min(0.28, Math.atan2(hRight - hLeft, this.spec.halfW * 1.68)));
    const alignAlpha = Math.min(1, clampedDt * 8.5);
    this.hullPitch += (targetPitch - this.hullPitch) * alignAlpha;
    this.hullRoll += (targetRoll - this.hullRoll) * alignAlpha;

    // 8. Spring-Damper Suspension Weight Transfer (accel squat, braking nose-dive, REAL lateral-G roll!)
    const longAccel = (this.speed - prevSpeed) / clampedDt;
    const latCentripetalG = this.speed * -this.yawRate; // positive when turning right at forward speed -> rolls left (+Z)
    const suspStiff = this.type === 'buggy' ? 36 : this.type === 'ifv' ? 30 : 25;
    const suspDamp = this.type === 'buggy' ? 6.6 : 6.4;
    const targetSuspPitch = Math.max(
      -0.095,
      Math.min(0.095, longAccel * (this.type === 'buggy' ? 0.0038 : this.type === 'ifv' ? 0.003 : 0.0026))
    );
    const targetSuspRoll = Math.max(
      -0.13,
      Math.min(0.13, latCentripetalG * (this.type === 'buggy' ? 0.0072 : this.type === 'ifv' ? 0.0044 : 0.0024))
    );
    this.suspPitchVel += ((targetSuspPitch - this.suspPitch) * suspStiff - this.suspPitchVel * suspDamp) * clampedDt;
    this.suspRollVel += ((targetSuspRoll - this.suspRoll) * suspStiff - this.suspRollVel * suspDamp) * clampedDt;
    this.suspPitch = Math.max(-0.16, Math.min(0.16, this.suspPitch + this.suspPitchVel * clampedDt));
    this.suspRoll = Math.max(-0.16, Math.min(0.16, this.suspRoll + this.suspRollVel * clampedDt));

    // Vertical suspension spring-damper for crests & landings
    const vertStiff = this.type === 'buggy' ? 44 : 36;
    const vertDamp = this.type === 'buggy' ? 7.0 : 7.8;
    this.suspVertVel += (-this.suspVertY * vertStiff - this.suspVertVel * vertDamp) * clampedDt;
    this.suspVertY = Math.max(-0.22, Math.min(0.22, this.suspVertY + this.suspVertVel * clampedDt));

    const idleVib = this.driverId ? Math.sin(this.idlePhase) * (this.type === 'tank' ? 0.012 : 0.008) : 0;
    const roadRumble =
      absSpd > 1.5
        ? Math.sin(this.idlePhase * 0.65) * Math.min(0.032, absSpd * (this.onPavedSurface ? 0.0009 : 0.0018))
        : 0;
    this.suspBounceY = this.suspVertY + idleVib + roadRumble;

    // 9. Flexible Whip Radio Antenna 2D Spring Oscillation (driven by true longitudinal & lateral G!)
    const antTargetPitch = Math.max(-0.4, Math.min(0.4, -longAccel * 0.022 - this.speed * 0.008));
    const antTargetRoll = Math.max(-0.36, Math.min(0.36, -latCentripetalG * 0.018 - steer * 0.06));
    this.antennaPitchVel += ((antTargetPitch - this.antennaPitch) * 28 - this.antennaPitchVel * 4.4) * clampedDt;
    this.antennaRollVel += ((antTargetRoll - this.antennaRoll) * 28 - this.antennaRollVel * 4.4) * clampedDt;
    this.antennaPitch = Math.max(-0.52, Math.min(0.52, this.antennaPitch + this.antennaPitchVel * clampedDt));
    this.antennaRoll = Math.max(-0.52, Math.min(0.52, this.antennaRoll + this.antennaRollVel * clampedDt));

    // 10. Differential Track Spin on Tank, Realistic Wheel Roll (Rear Locks on Buggy Handbrake!)
    const wheelRadius = this.type === 'tank' ? 0.4 : 0.56;
    const diffRate = this.type === 'tank' ? -this.yawRate * 2.4 : 0;
    const leftDelta = ((this.speed + diffRate) * clampedDt) / wheelRadius;
    const rightDelta = ((this.speed - diffRate) * clampedDt) / wheelRadius;
    if (Math.abs(leftDelta) > 1e-5 || Math.abs(rightDelta) > 1e-5 || Math.abs(this.steerAngle) > 1e-4) {
      for (let gi = 0; gi < this.instancedWheelGroups.length; gi++) {
        const slots = this.instancedWheelGroups[gi].slots;
        for (let i = 0; i < slots.length; i++) {
          const s = slots[i];
          if (useHandbrake && this.type === 'buggy' && s.sideIdx >= 1) continue;
          s.spin -= s.isLeft ? leftDelta : rightDelta;
        }
      }
      this.wheelsDirty = true;
    }

    // 11. Stabilized Turret Slew Inertia & Gun Elevation Envelope!
    if (desiredTurretYaw !== null) {
      const diff = normalizeAngle(desiredTurretYaw - this.turretYaw);
      // Smooth braking curve so heavy turrets accelerate & settle cleanly onto target with zero overshoot
      const desiredRate = Math.max(
        -this.spec.turretTurnRate,
        Math.min(this.spec.turretTurnRate, diff * (this.type === 'tank' ? 8.5 : 12.0))
      );
      const maxAccelStep = this.spec.turretYawAccel * clampedDt;
      const rateDelta = desiredRate - this.turretYawRate;
      if (Math.abs(rateDelta) <= maxAccelStep) this.turretYawRate = desiredRate;
      else this.turretYawRate += Math.sign(rateDelta) * maxAccelStep;

      const stepYaw = this.turretYawRate * clampedDt;
      if (Math.abs(diff) <= Math.abs(stepYaw) && Math.sign(diff) === Math.sign(stepYaw)) {
        this.turretYaw = desiredTurretYaw;
        this.turretYawRate = 0;
      } else {
        this.turretYaw = normalizeAngle(this.turretYaw + stepYaw);
      }
    } else {
      this.turretYawRate *= Math.exp(-clampedDt * 12);
    }

    if (desiredTurretPitch !== null) {
      const clampedPitch = Math.max(this.spec.minGunPitch, Math.min(this.spec.maxGunPitch, desiredTurretPitch));
      const pitchSpeed = this.type === 'tank' ? 9.0 : 12.5;
      this.turretPitch += (clampedPitch - this.turretPitch) * Math.min(1, clampedDt * pitchSpeed);
    }

    this.syncTransforms();
  }

  syncTransforms(): void {
    this.root.position.copy(this.pos);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = this.yaw;

    const totalPitch = this.hullPitch + this.suspPitch;
    const totalRoll = this.hullRoll + this.suspRoll;
    this.hullGroup.position.y = this.suspBounceY;
    this.hullGroup.rotation.order = 'XYZ';
    this.hullGroup.rotation.x = totalPitch;
    this.hullGroup.rotation.z = totalRoll;

    if (this.wheelsDirty) {
      this.updateWheelInstances();
    }
    for (let i = 0; i < this.antennas.length; i++) {
      this.antennas[i].rotation.x = this.antennaPitch;
      this.antennas[i].rotation.z = this.antennaRoll;
    }

    const relYaw = normalizeAngle(this.turretYaw - this.yaw);
    this.turretGroup.rotation.y = relYaw;

    // 2-Axis Gyro-Stabilizer: compensate hull pitch & roll along turret axis so the 3D barrel AND
    // gunnerOpticNode stay locked on true world turretPitch across slopes, ramps, and recoil bumps!
    const hullTiltSin = Math.max(
      -0.88,
      Math.min(0.88, -Math.sin(relYaw) * Math.sin(totalRoll) + Math.cos(relYaw) * Math.sin(totalPitch) * Math.cos(totalRoll))
    );
    const hullTiltRad = Math.asin(hullTiltSin);
    const localGunPitch = Math.max(
      this.spec.minGunPitch - 0.14,
      Math.min(this.spec.maxGunPitch + 0.16, this.turretPitch - hullTiltRad)
    );
    this.gunPivot.rotation.x = localGunPitch;

    this.barrelGroup.position.z = this.barrelRecoil;
    if (this.atgmPodGroup) {
      this.atgmPodGroup.position.z = -0.1 + this.atgmRecoil;
    }
  }

  getDustEmitterPositions(): [THREE.Vector3, THREE.Vector3] {
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const back = this.spec.halfL * 0.88;
    const side = this.spec.halfW * 0.82;
    return [
      new THREE.Vector3(this.pos.x - fwdX * back - rightX * side, this.pos.y + 0.28, this.pos.z - fwdZ * back - rightZ * side),
      new THREE.Vector3(this.pos.x - fwdX * back + rightX * side, this.pos.y + 0.28, this.pos.z - fwdZ * back + rightZ * side),
    ];
  }

  takeDamage(
    rawAmount: number,
    isSmallArms: boolean,
    isHeavyAp: boolean,
    isExplosive: boolean,
    rearHit = false
  ): VehicleDamageResult {
    if (!this.alive) return { appliedDamage: 0, destroyed: false, ricochet: false, rearCrit: false };
    let mult = isExplosive
      ? this.spec.explosiveMult
      : isHeavyAp
        ? this.spec.heavyApMult
        : isSmallArms
          ? this.spec.smallArmsMult
          : 1.0;

    if (mult <= 0.001) {
      return { appliedDamage: 0, destroyed: false, ricochet: true, rearCrit: false };
    }
    const rearCrit = rearHit && this.spec.rearCritMult > 1.05;
    if (rearCrit) mult *= this.spec.rearCritMult;

    const applied = Math.max(1, Math.round(rawAmount * mult));
    this.hp = Math.max(0, this.hp - applied);
    if (this.hp <= 0) {
      this.alive = false;
      this.respawnTimer = this.spawnDef.respawnSec;
      this.root.visible = false;
      this.speed = 0;
      this.latSpeed = 0;
      this.yawRate = 0;
      return { appliedDamage: applied, destroyed: true, ricochet: false, rearCrit };
    }
    return { appliedDamage: applied, destroyed: false, ricochet: false, rearCrit };
  }

  getHullDeckHeight(): number {
    return this.type === 'tank' ? 1.62 : this.type === 'ifv' ? 1.78 : 1.94;
  }

  applyCollisionShock(worldNx: number, worldNz: number, magnitude: number): void {
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const fwdDot = worldNx * fwdX + worldNz * fwdZ;
    const rightDot = worldNx * rightX + worldNz * rightZ;
    this.suspPitchVel += fwdDot * magnitude;
    this.suspRollVel -= rightDot * magnitude;
  }

  /**
   * Solid oriented bounding box (OBB) collision between an on-foot soldier/bot and this vehicle!
   * Blocks walking through tracks/hull/bumpers AND lets soldiers jump onto and ride atop the hull deck.
   */
  resolveActorCollision(
    actorPos: THREE.Vector3,
    actorVel: THREE.Vector3,
    actorRadius: number,
    actorHeight: number,
    dt = 0.016
  ): VehicleActorCollisionResult {
    if (!this.alive) return { collided: false, groundedOnRoof: false, normalX: 0, normalZ: 0 };

    const deckH = this.getHullDeckHeight();
    const ly = actorPos.y - this.pos.y;
    if (ly + actorHeight <= 0.12 || ly >= deckH + 0.24) {
      return { collided: false, groundedOnRoof: false, normalX: 0, normalZ: 0 };
    }

    const dx = actorPos.x - this.pos.x;
    const dz = actorPos.z - this.pos.z;
    const broadR = this.spec.halfL + actorRadius + 0.8;
    if (dx * dx + dz * dz > broadR * broadR) {
      return { collided: false, groundedOnRoof: false, normalX: 0, normalZ: 0 };
    }

    const c = Math.cos(-this.yaw);
    const s = Math.sin(-this.yaw);
    const lx = dx * c + dz * s;
    const lz = -dx * s + dz * c;

    // 1. Walkable armored roof deck (soldiers can jump onto tanks/IFVs/HMMWVs & ride atop them!)
    if (
      ly >= deckH - 0.56 &&
      actorVel.y <= 0.65 &&
      Math.abs(lx) <= this.spec.halfW + actorRadius * 0.55 &&
      Math.abs(lz) <= this.spec.halfL + actorRadius * 0.55
    ) {
      actorPos.y = this.pos.y + deckH;
      actorVel.y = Math.max(0, actorVel.y);
      if (dt > 0 && (Math.abs(this.vel.x) > 0.05 || Math.abs(this.vel.z) > 0.05)) {
        actorPos.x += this.vel.x * dt;
        actorPos.z += this.vel.z * dt;
      }
      return { collided: true, groundedOnRoof: true, normalX: 0, normalZ: 0 };
    }

    // 2. Horizontal OBB pushout against hull sides/front/rear
    const closestX = Math.max(-this.spec.halfW, Math.min(lx, this.spec.halfW));
    const closestZ = Math.max(-this.spec.halfL, Math.min(lz, this.spec.halfL));
    const ox = lx - closestX;
    const oz = lz - closestZ;
    const distSq = ox * ox + oz * oz;

    if (distSq >= actorRadius * actorRadius) {
      return { collided: false, groundedOnRoof: false, normalX: 0, normalZ: 0 };
    }

    let nlx = 0;
    let nlz = 0;
    let push = 0;
    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      nlx = ox / dist;
      nlz = oz / dist;
      push = actorRadius - dist;
    } else {
      const penLeft = Math.abs(lx + this.spec.halfW);
      const penRight = Math.abs(this.spec.halfW - lx);
      const penFront = Math.abs(lz + this.spec.halfL);
      const penBack = Math.abs(this.spec.halfL - lz);
      const minPen = Math.min(penLeft, penRight, penFront, penBack);
      if (minPen === penLeft) {
        nlx = -1;
        push = penLeft + actorRadius;
      } else if (minPen === penRight) {
        nlx = 1;
        push = penRight + actorRadius;
      } else if (minPen === penFront) {
        nlz = -1;
        push = penFront + actorRadius;
      } else {
        nlz = 1;
        push = penBack + actorRadius;
      }
    }

    const cw = Math.cos(this.yaw);
    const sw = Math.sin(this.yaw);
    const nwx = nlx * cw + nlz * sw;
    const nwz = -nlx * sw + nlz * cw;

    actorPos.x += nwx * push;
    actorPos.z += nwz * push;

    const relVn = (actorVel.x - this.vel.x) * nwx + (actorVel.z - this.vel.z) * nwz;
    if (relVn < 0) {
      actorVel.x -= nwx * relVn;
      actorVel.z -= nwz * relVn;
    }

    return { collided: true, groundedOnRoof: false, normalX: nwx, normalZ: nwz };
  }

  /**
   * Exact OBB-based infantry ramming evaluation aligned with the solid hull collider.
   * Uses closing speed along the outward hull normal so front/rear bumper & drift impacts
   * register reliably while roof-riders and side grazes are protected.
   */
  evaluateInfantryRam(
    actorPos: THREE.Vector3,
    actorVel: THREE.Vector3,
    actorRadius: number,
    actorHeight: number
  ): VehicleRamHit | null {
    if (!this.alive) return null;

    let vx = this.vel.x;
    let vz = this.vel.z;
    if (vx * vx + vz * vz < 1e-4 && Math.abs(this.speed) > 0.01) {
      vx = -Math.sin(this.yaw) * this.speed;
      vz = -Math.cos(this.yaw) * this.speed;
    }
    const vehSpeedSq = vx * vx + vz * vz;
    if (vehSpeedSq < this.spec.ramMinSpeed * this.spec.ramMinSpeed * 0.25) return null;

    const deckH = this.getHullDeckHeight();
    const ly = actorPos.y - this.pos.y;
    if (ly + actorHeight <= 0.12 || ly >= deckH - 0.35) return null;

    const ramMargin = 0.24;
    const hitRadius = actorRadius + ramMargin;
    const dx = actorPos.x - this.pos.x;
    const dz = actorPos.z - this.pos.z;
    const broadR = this.spec.halfL + hitRadius + 0.5;
    if (dx * dx + dz * dz > broadR * broadR) return null;

    const c = Math.cos(-this.yaw);
    const s = Math.sin(-this.yaw);
    const lx = dx * c + dz * s;
    const lz = -dx * s + dz * c;

    const closestX = Math.max(-this.spec.halfW, Math.min(lx, this.spec.halfW));
    const closestZ = Math.max(-this.spec.halfL, Math.min(lz, this.spec.halfL));
    const ox = lx - closestX;
    const oz = lz - closestZ;
    const distSq = ox * ox + oz * oz;
    if (distSq > hitRadius * hitRadius) return null;

    let nlx = 0;
    let nlz = 0;
    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      nlx = ox / dist;
      nlz = oz / dist;
    } else {
      const penLeft = Math.abs(lx + this.spec.halfW);
      const penRight = Math.abs(this.spec.halfW - lx);
      const penFront = Math.abs(lz + this.spec.halfL);
      const penBack = Math.abs(this.spec.halfL - lz);
      const minPen = Math.min(penLeft, penRight, penFront, penBack);
      if (minPen === penLeft) nlx = -1;
      else if (minPen === penRight) nlx = 1;
      else if (minPen === penFront) nlz = -1;
      else nlz = 1;
    }

    const cw = Math.cos(this.yaw);
    const sw = Math.sin(this.yaw);
    const nwx = nlx * cw + nlz * sw;
    const nwz = -nlx * sw + nlz * cw;

    const closingSpeed = (vx - actorVel.x) * nwx + (vz - actorVel.z) * nwz;
    if (closingSpeed < this.spec.ramMinSpeed) return null;

    const lethal = closingSpeed >= this.spec.ramKillSpeed;
    const damage = lethal
      ? 180
      : Math.round(
          28 +
            ((closingSpeed - this.spec.ramMinSpeed) /
              Math.max(0.1, this.spec.ramKillSpeed - this.spec.ramMinSpeed)) *
              52
        );

    const vehSpd = Math.sqrt(vehSpeedSq);
    const vDirX = vehSpd > 0.01 ? vx / vehSpd : nwx;
    const vDirZ = vehSpd > 0.01 ? vz / vehSpd : nwz;
    let pushX = nwx * 0.7 + vDirX * 0.3;
    let pushZ = nwz * 0.7 + vDirZ * 0.3;
    const pushLen = Math.hypot(pushX, pushZ);
    if (pushLen > 1e-4) {
      pushX /= pushLen;
      pushZ /= pushLen;
    } else {
      pushX = nwx;
      pushZ = nwz;
    }

    const horizLaunch = Math.min(22, Math.max(7.5, closingSpeed * 1.15 + (lethal ? 4.5 : 2.0)));
    const vertLaunch = lethal
      ? Math.min(8.5, 4.2 + closingSpeed * 0.22)
      : Math.min(5.2, 2.8 + closingSpeed * 0.16);

    const contactX = this.pos.x + closestX * cw + closestZ * sw;
    const contactZ = this.pos.z - closestX * sw + closestZ * cw;
    const contactY = actorPos.y + Math.min(1.0, actorHeight * 0.55);

    return {
      damage,
      lethal,
      closingSpeed,
      normalX: nwx,
      normalZ: nwz,
      knockbackX: pushX * horizLaunch,
      knockbackY: vertLaunch,
      knockbackZ: pushZ * horizLaunch,
      contactX,
      contactY,
      contactZ,
    };
  }

  /**
   * Mass-weighted momentum loss & suspension recoil when the vehicle rams infantry.
   */
  applyInfantryRamReaction(normalX: number, normalZ: number, closingSpeed: number): void {
    const drag = this.type === 'tank' ? 0.025 : this.type === 'ifv' ? 0.055 : 0.11;
    const retain = 1 - drag;
    this.speed *= retain;
    this.latSpeed *= retain;
    this.vel.x *= retain;
    this.vel.z *= retain;

    const joltBase = this.type === 'tank' ? 0.28 : this.type === 'ifv' ? 0.45 : 0.72;
    const scale = Math.min(1.6, closingSpeed / Math.max(1, this.spec.ramKillSpeed));
    this.applyCollisionShock(-normalX, -normalZ, joltBase * scale);
  }

  /**
   * Two-part exact OBB raycast: checks BOTH the lower armored hull AND the independently rotated
   * turret box so bullets, rockets, and sticky C4 attach flush onto real hull & turret armor plates!
   */
  raycastHitbox(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): VehicleRaycastHit | null {
    if (!this.alive) return null;

    const deckH = this.getHullDeckHeight();
    const hullHit = raycastYawAlignedBox(
      origin,
      dir,
      maxDist,
      this.pos,
      this.yaw,
      this.spec.halfW,
      this.spec.halfL,
      deckH,
      0.12,
      'hull'
    );

    this.root.updateMatrixWorld(true);
    const turretCenter = this.turretGroup.getWorldPosition(this.camTmpA);
    const tHalfW = this.type === 'tank' ? 1.44 : this.type === 'ifv' ? 1.06 : 0.68;
    const tHalfL = this.type === 'tank' ? 1.88 : this.type === 'ifv' ? 1.24 : 0.62;
    const tHeight = this.type === 'tank' ? 0.96 : this.type === 'ifv' ? 0.78 : 0.76;
    const turretHit = raycastYawAlignedBox(
      origin,
      dir,
      hullHit ? hullHit.distance : maxDist,
      turretCenter,
      this.turretYaw,
      tHalfW,
      tHalfL,
      tHeight,
      0.0,
      'turret'
    );

    if (turretHit) {
      // Evaluate rear-armor crit relative to the hull's rear engine deck direction
      const c = Math.cos(-this.yaw);
      const s = Math.sin(-this.yaw);
      const hullLocalZ = -(turretHit.point.x - this.pos.x) * s + (turretHit.point.z - this.pos.z) * c;
      turretHit.localZ = hullLocalZ;
      turretHit.rearHit = hullLocalZ > this.spec.halfL * 0.42;
      return turretHit;
    }

    return hullHit;
  }

  getMuzzleWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.muzzleNode.getWorldPosition(out);
  }

  getTurretPivotWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.gunPivot.getWorldPosition(out);
  }

  getGunForwardDir(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.turretPitch);
    return out
      .set(-Math.sin(this.turretYaw) * cp, Math.sin(this.turretPitch), -Math.cos(this.turretYaw) * cp)
      .normalize();
  }

  /**
   * Returns the exact world-space position of the vehicle's forward-mounted optical aperture!
   * Because gunnerOpticNode is anchored on gunPivot ahead of all turret cheeks/shields and clear of
   * the barrel, 1st-person and 2.5x FCS optics NEVER clip into the vehicle mesh on any slope or pitch!
   */
  getGunnerEyePos(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.gunnerOpticNode.getWorldPosition(out);
  }

  /**
   * Computes exact unobstructed 1st-person / 2.5x Gunner Optics camera pose.
   */
  computeFirstPersonCameraPose(out?: VehicleCameraPose): VehicleCameraPose {
    const res: VehicleCameraPose = out ?? {
      position: new THREE.Vector3(),
      lookTarget: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      fellBackToFirstPerson: false,
    };
    this.getGunnerEyePos(res.position);
    this.getGunForwardDir(res.direction);
    res.lookTarget.copy(res.position).addScaledVector(res.direction, 120);
    res.fellBackToFirstPerson = false;
    return res;
  }

  /**
   * Computes slope-aware, wall-safe 3rd-person Armored Chase Camera pose engineered so the vehicle
   * silhouette stays framed comfortably in the lower third of the viewport and NEVER occludes the
   * center crosshair across all look pitches, turret angles, terrain slopes, or wall pullbacks!
   */
  computeThirdPersonCameraPose(
    lookYaw: number,
    lookPitch: number,
    collision: CollisionWorld,
    out?: VehicleCameraPose
  ): VehicleCameraPose {
    const res: VehicleCameraPose = out ?? {
      position: new THREE.Vector3(),
      lookTarget: new THREE.Vector3(),
      direction: new THREE.Vector3(),
      fellBackToFirstPerson: false,
    };

    this.root.updateMatrixWorld(true);
    const turretWorld = this.turretGroup.getWorldPosition(this.camTmpA);
    const totalPitch = this.hullPitch + this.suspPitch;
    const totalRoll = this.hullRoll + this.suspRoll;
    const slopeLift =
      Math.abs(Math.sin(totalPitch)) * this.spec.halfL * 0.55 +
      Math.abs(Math.sin(totalRoll)) * this.spec.halfW * 0.45;
    const vehicleSolidTopY = turretWorld.y + this.spec.turretRoofHeight + slopeLift;

    const clampedPitch = Math.max(-0.36, Math.min(0.42, lookPitch));
    const cp = Math.cos(clampedPitch);
    const sp = Math.sin(clampedPitch);
    const fwdX = -Math.sin(lookYaw);
    const fwdZ = -Math.cos(lookYaw);

    res.direction.set(fwdX * cp, sp, fwdZ * cp).normalize();

    const pivot = this.camTmpB.set(turretWorld.x, vehicleSolidTopY + this.spec.camPivotClearance, turretWorld.z);
    const dist = this.spec.cameraDist;
    const horizDist = dist * Math.max(0.84, cp);

    // Elevate gracefully when aiming down so center ray stays cleanly ABOVE the turret & long cannon tip;
    // Clamp floor when aiming up so the camera NEVER dips behind the turret roof or whip antennas!
    const pitchLift = sp < 0 ? -sp * dist * 0.86 : -sp * dist * 0.28;
    const desiredCamY = Math.max(vehicleSolidTopY + 1.28, pivot.y + 1.08 + pitchLift);

    const rawOffset = this.camTmpC.set(-fwdX * horizDist, desiredCamY - pivot.y, -fwdZ * horizDist);
    const rawLen = rawOffset.length();
    const offsetDir = rawOffset.clone().divideScalar(Math.max(0.001, rawLen));

    const camHit = collision.raycast(pivot, offsetDir, rawLen);
    const actualDist = camHit ? Math.max(0.4, camHit.distance - 0.55) : rawLen;
    res.position.copy(pivot).addScaledVector(offsetDir, actualDist);

    const minFloorY = collision.sampleTerrainHeight(res.position.x, res.position.z) + 1.15;
    if (res.position.y < minFloorY) {
      res.position.y = minFloorY;
    }

    // Verify center crosshair ray from camera stays strictly clear above the vehicle's upper silhouette
    // (including long gun barrel reach when aiming steeply downward or squeezed against a wall/roof!)
    const barrelReach = this.type === 'tank' ? 6.8 : this.type === 'ifv' ? 5.0 : 3.2;
    const distToFrontBarrel = actualDist * Math.hypot(offsetDir.x, offsetDir.z) + barrelReach;
    const rayYAtFront = res.position.y + (sp / Math.max(0.25, cp)) * distToFrontBarrel;
    const minBarrelClearY = turretWorld.y + 0.72 + Math.max(0, Math.sin(this.turretPitch) * barrelReach);

    if (rayYAtFront < minBarrelClearY && sp < -0.05) {
      const neededLift = minBarrelClearY - rayYAtFront + 0.25;
      const roofHit = collision.raycast(res.position, new THREE.Vector3(0, 1, 0), neededLift + 0.45);
      const allowedLift = roofHit ? Math.max(0, roofHit.distance - 0.35) : neededLift;
      res.position.y += allowedLift;
    }

    // If trapped tight against a wall/low ceiling where camera would clip inside the turret silhouette,
    // cleanly switch to the unobstructed forward gunner optic view for this frame!
    const distHorizToTurret = Math.hypot(res.position.x - turretWorld.x, res.position.z - turretWorld.z);
    if (res.position.y < vehicleSolidTopY + 0.55 || (distHorizToTurret < this.spec.halfL * 0.75 && res.position.y < vehicleSolidTopY + 1.05)) {
      this.computeFirstPersonCameraPose(res);
      res.fellBackToFirstPerson = true;
      return res;
    }

    res.lookTarget.copy(res.position).addScaledVector(res.direction, 120);
    res.fellBackToFirstPerson = false;
    return res;
  }

  getSafeExitPosition(
    collision: CollisionWorld,
    out = new THREE.Vector3(),
    otherVehicles?: readonly MilitaryVehicle[],
    wrecks?: readonly VehicleWreck[]
  ): THREE.Vector3 {
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const sideD = this.spec.halfW + 1.45;
    const endD = this.spec.halfL + 1.5;
    const diagW = this.spec.halfW + 1.2;
    const diagL = this.spec.halfL * 0.72;
    const candidates: Array<[number, number]> = [
      [this.pos.x - rightX * sideD, this.pos.z - rightZ * sideD],
      [this.pos.x + rightX * sideD, this.pos.z + rightZ * sideD],
      [this.pos.x - fwdX * endD, this.pos.z - fwdZ * endD],
      [this.pos.x + fwdX * endD, this.pos.z + fwdZ * endD],
      [this.pos.x - rightX * diagW - fwdX * diagL, this.pos.z - rightZ * diagW - fwdZ * diagL],
      [this.pos.x + rightX * diagW - fwdX * diagL, this.pos.z + rightZ * diagW - fwdZ * diagL],
    ];
    const centerOrigin = new THREE.Vector3(this.pos.x, this.pos.y + 1.25, this.pos.z);
    const probeEye = new THREE.Vector3();
    const probe = new THREE.Vector3();
    const vel = new THREE.Vector3();
    for (const [cx, cz] of candidates) {
      const clampedX = Math.max(-collision.playableBound + 2, Math.min(collision.playableBound - 2, cx));
      const clampedZ = Math.max(-collision.playableBound + 2, Math.min(collision.playableBound - 2, cz));
      const cy = collision.sampleFloorHeight(clampedX, this.pos.y + 1.0, clampedZ, 0.45).y;
      if (Math.abs(cy - this.pos.y) > 2.4) continue;
      if (!collision.hasHeadroom(clampedX, cy, clampedZ, 0.44, 1.78)) continue;
      probeEye.set(clampedX, cy + 1.25, clampedZ);
      if (!collision.hasLineOfSight(centerOrigin, probeEye)) continue;
      // Avoid ejecting inside another live vehicle or burning wreck
      let blockedByVeh = false;
      if (otherVehicles) {
        for (let i = 0; i < otherVehicles.length; i++) {
          const ov = otherVehicles[i];
          if (!ov.alive || ov === this) continue;
          if (Math.hypot(clampedX - ov.pos.x, clampedZ - ov.pos.z) < ov.spec.radius + 0.6) {
            blockedByVeh = true;
            break;
          }
        }
      }
      if (!blockedByVeh && wrecks) {
        for (let i = 0; i < wrecks.length; i++) {
          const w = wrecks[i];
          if (Math.hypot(clampedX - w.pos.x, clampedZ - w.pos.z) < w.spec.radius + 0.6) {
            blockedByVeh = true;
            break;
          }
        }
      }
      if (blockedByVeh) continue;
      probe.set(clampedX, cy + 0.05, clampedZ);
      vel.set(0, 0, 0);
      const res = collision.resolveCharacterMove(probe, vel, 0.44, 1.78, 0.016);
      if (!res.hitWall) {
        return out.copy(probe);
      }
    }
    // Roof fallback: ensure we don't clip into low hangar/bridge ceilings
    const roofY = this.pos.y + this.getHullDeckHeight() + 0.15;
    if (collision.hasHeadroom(this.pos.x, roofY, this.pos.z, 0.44, 1.78)) {
      return out.set(this.pos.x, roofY, this.pos.z);
    }
    return out.set(this.pos.x, this.pos.y + 0.25, this.pos.z);
  }

  getHudState(
    cameraMode: 'third' | 'first',
    opticsActive: boolean,
    opticsRange: number | null,
    lang?: Language,
    gunReticle?: { x: number; y: number; visible: boolean; aligned: boolean }
  ): VehicleHudState {
    const vt = getVehicleText(this.type, lang);
    const reloadProg =
      this.primaryReloadTimer > 0
        ? Math.max(0, Math.min(1, 1 - this.primaryReloadTimer / Math.max(0.1, this.spec.primaryReloadSec)))
        : 0;
    const totalSpeedMs = Math.hypot(this.speed, this.latSpeed);
    return {
      id: this.id,
      type: this.type,
      name: vt.name,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      speedKmh: Math.round(totalSpeedMs * 3.6),
      gearLabel: this.getGearLabel(),
      rpmRatio: this.rpmRatio,
      handbrake: this.handbrakeActive,
      drifting: this.drifting,
      weaponSlot: this.weaponSlot,
      primaryName: vt.primaryWeapon,
      primaryAmmo: this.primaryAmmo,
      primaryMaxAmmo: this.spec.primaryAmmo,
      primaryReloading: this.primaryReloadTimer > 0,
      primaryReloadProgress: reloadProg,
      secondaryName: this.spec.hasSecondary ? vt.secondaryWeapon : null,
      secondaryCooldown: this.secondaryCooldown,
      secondaryCooldownMax: this.spec.secondaryCooldownSec,
      cameraMode,
      opticsActive,
      opticsRange,
      turretRelYaw: normalizeAngle(this.turretYaw - this.yaw),
      repairing: this.repairing,
      gunReticleX: gunReticle?.x ?? 0,
      gunReticleY: gunReticle?.y ?? 0,
      gunReticleVisible: gunReticle?.visible ?? false,
      gunAligned: gunReticle?.aligned ?? true,
    };
  }

  getPartCounts(): { wheels: number; steerPivots: number; antennas: number; meshes: number } {
    let meshes = 0;
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes++;
    });
    return {
      wheels: this.totalWheelCount,
      steerPivots: this.steerWheelCount,
      antennas: this.antennas.length,
      meshes,
    };
  }

  dispose(): void {
    for (let i = 0; i < this.instancedWheelGroups.length; i++) {
      this.instancedWheelGroups[i].mesh.dispose();
    }
    this.instancedWheelGroups.length = 0;
    for (let i = 0; i < this.ownedGeos.length; i++) {
      this.ownedGeos[i].dispose();
    }
    this.ownedGeos.length = 0;
  }
}

// ============================================================================
// PERSISTENT SCORCHED VEHICLE WRECKS & BALLISTIC TURRET COOK-OFF PHYSICS!
// ============================================================================

interface FlyingDebrisPiece {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  radius: number;
  settled: boolean;
  isTurret: boolean;
}

export interface WreckSmokeCallback {
  (pos: THREE.Vector3, burning: boolean, heavyColumn: boolean): void;
}

export class VehicleWreck {
  readonly type: VehicleType;
  readonly spec: VehicleSpec;
  readonly root = new THREE.Group();
  readonly hullGroup = new THREE.Group();
  readonly pos = new THREE.Vector3();
  readonly yaw: number;

  private emberCore: THREE.Mesh;
  private emberMat: THREE.MeshBasicMaterial;
  readonly debris: FlyingDebrisPiece[] = [];
  private ownGeos: THREE.BufferGeometry[] = [];

  age = 0;
  readonly maxAge = 24.0;
  private smokeAccum = 0;
  private turretSmokeAccum = 0;
  private secondaryCookoffDone = false;
  private tmpSmokePos = new THREE.Vector3();

  constructor(source: MilitaryVehicle, cache: VehicleAssetCache, castShadow: boolean) {
    this.type = source.type;
    this.spec = source.spec;
    this.pos.copy(source.pos);
    this.yaw = source.yaw;

    // 1. Charred Burned-Out Real-World Hull Wreck (stays at exact impact spot as solid tactical cover!)
    this.hullGroup.position.copy(this.pos);
    this.hullGroup.rotation.order = 'YXZ';
    this.hullGroup.rotation.y = source.yaw;
    this.hullGroup.rotation.x = source.hullPitch + (Math.random() - 0.5) * 0.08;
    this.hullGroup.rotation.z = source.hullRoll + (Math.random() - 0.5) * 0.1;
    this.root.add(this.hullGroup);

    const wb = new VehiclePartBatcher();
    if (this.type === 'tank') {
      wb.addSideProfile(
        cache.wreckCharMat,
        [
          [-3.48, 1.02],
          [-2.2, 1.5],
          [3.15, 1.54],
          [3.22, 0.55],
          [-2.6, 0.44],
          [-3.22, 0.62],
        ],
        3.12,
        0,
        0,
        0,
        0.04
      );
      for (const side of [-1, 1] as const) {
        wb.addBox(cache.trackMat, 0.68, 0.86, 6.45, side * 1.72, 0.52, 0, 0, 0, side * 0.09);
        wb.addBox(cache.wreckRustMat, 0.14, 0.5, 3.8, side * 2.15, 0.86, -0.4);
      }
      wb.addCyl(cache.wreckRustMat, 0.98, 1.08, 0.24, 12, 0, 1.62, -0.18);
    } else if (this.type === 'ifv') {
      wb.addSideProfile(
        cache.wreckCharMat,
        [
          [-3.24, 1.12],
          [-2.2, 1.68],
          [2.95, 1.54],
          [3.08, 0.98],
          [2.72, 0.54],
          [-2.32, 0.54],
          [-3.14, 0.92],
        ],
        2.64,
        0,
        0,
        0,
        0.04
      );
      for (const side of [-1, 1] as const) {
        wb.addBox(cache.trackMat, 0.52, 0.72, 5.4, side * 1.54, 0.48, 0, 0, 0, side * 0.08);
      }
      wb.addCyl(cache.wreckRustMat, 0.82, 0.92, 0.22, 12, 0, 1.76, -0.22);
    } else {
      wb.addBox(cache.wreckCharMat, 2.24, 0.68, 4.38, 0, 0.96, 0.02);
      wb.addBox(cache.wreckRustMat, 2.12, 0.36, 1.5, 0, 1.24, -1.48, 0.08, 0, 0);
      wb.addBox(cache.wreckCharMat, 2.12, 0.66, 1.72, 0, 1.6, 0.18);
      wb.addCyl(cache.wreckRustMat, 0.58, 0.64, 0.16, 10, 0, 1.94, 0.08);
    }
    wb.flush(this.hullGroup, castShadow, this.ownGeos);

    // Glowing molten ammo-rack ember core inside the blown-open turret ring!
    this.emberMat = cache.wreckEmberMat.clone();
    const emberGeo = new THREE.CylinderGeometry(
      this.type === 'buggy' ? 0.44 : 0.76,
      this.type === 'buggy' ? 0.5 : 0.85,
      0.26,
      10
    );
    this.ownGeos.push(emberGeo);
    this.emberCore = new THREE.Mesh(emberGeo, this.emberMat);
    this.emberCore.position.set(
      0,
      this.type === 'tank' ? 1.64 : this.type === 'ifv' ? 1.78 : 1.96,
      this.type === 'buggy' ? 0.08 : -0.18
    );
    this.hullGroup.add(this.emberCore);

    // 2. Iconic Turret Cook-Off / Blow-Off! (Matching T-90M Arrowhead / BTR Epoch / HMMWV OGPK silhouette!)
    const turretPiece = new THREE.Group();
    turretPiece.position.set(this.pos.x, this.pos.y + this.spec.turretY + 0.35, this.pos.z);
    turretPiece.rotation.y = source.turretYaw;
    const tb = new VehiclePartBatcher();
    if (this.type === 'tank') {
      tb.addPlanProfile(
        cache.wreckCharMat,
        [
          [-0.56, 1.52],
          [0.56, 1.52],
          [1.38, 0.62],
          [1.32, -0.82],
          [0.98, -1.44],
          [-0.98, -1.44],
          [-1.32, -0.82],
          [-1.38, 0.62],
        ],
        0.72,
        0,
        0,
        0,
        0.04
      );
      tb.addBox(cache.wreckRustMat, 2.08, 0.52, 0.9, 0, 0.36, 1.76);
      tb.addCyl(cache.wreckCharMat, 0.11, 0.15, 4.45, 8, 0, 0.3, -3.55, Math.PI / 2);
    } else if (this.type === 'ifv') {
      tb.addPlanProfile(
        cache.wreckCharMat,
        [
          [-0.46, 1.14],
          [0.46, 1.14],
          [1.0, 0.44],
          [0.94, -0.76],
          [0.68, -1.12],
          [-0.68, -1.12],
          [-0.94, -0.76],
          [-1.0, 0.44],
        ],
        0.6,
        0,
        0,
        0,
        0.04
      );
      tb.addCyl(cache.wreckCharMat, 0.068, 0.09, 3.1, 8, 0, 0.28, -2.25, Math.PI / 2);
      tb.addBox(cache.wreckRustMat, 0.46, 0.44, 1.12, 1.12, 0.32, -0.1);
    } else {
      tb.addCyl(cache.wreckCharMat, 0.56, 0.58, 0.14, 10, 0, 0.08, 0);
      tb.addBox(cache.wreckRustMat, 0.86, 0.42, 0.08, 0, 0.36, -0.4);
      tb.addCyl(cache.wreckCharMat, 0.04, 0.055, 1.75, 6, 0, 0.44, -1.25, Math.PI / 2);
    }
    tb.flush(turretPiece, castShadow, this.ownGeos);
    this.root.add(turretPiece);

    const launchAng = Math.random() * Math.PI * 2;
    const launchSpeed = this.type === 'tank' ? 4.5 + Math.random() * 4.5 : 3.5 + Math.random() * 4.0;
    const launchUp = this.type === 'tank' ? 12.5 + Math.random() * 3.8 : 9.8 + Math.random() * 3.2;
    this.debris.push({
      mesh: turretPiece,
      vel: new THREE.Vector3(Math.cos(launchAng) * launchSpeed, launchUp, Math.sin(launchAng) * launchSpeed),
      angVel: new THREE.Vector3(
        (Math.random() - 0.5) * 6.5,
        (Math.random() - 0.5) * 5.0,
        (Math.random() > 0.5 ? 1 : -1) * (3.2 + Math.random() * 3.5)
      ),
      radius: this.type === 'tank' ? 0.72 : 0.52,
      settled: false,
      isTurret: true,
    });

    // 3. Flying Scorched Armor Plates & Detached Wheels!
    const chunkCount = this.type === 'tank' ? 6 : 5;
    for (let i = 0; i < chunkCount; i++) {
      const isWheel = i < 2;
      const piece = new THREE.Mesh(
        isWheel ? cache.debrisWheelGeo : cache.debrisPlateGeo,
        isWheel ? cache.rubberMat : i % 2 === 0 ? cache.wreckCharMat : cache.wreckRustMat
      );
      piece.position.set(
        this.pos.x + (Math.random() - 0.5) * 2.2,
        this.pos.y + 1.1 + Math.random() * 0.9,
        this.pos.z + (Math.random() - 0.5) * 2.2
      );
      piece.castShadow = castShadow;
      this.root.add(piece);

      const a = (i / chunkCount) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 6.5 + Math.random() * 8.5;
      this.debris.push({
        mesh: piece,
        vel: new THREE.Vector3(Math.cos(a) * spd, 7.5 + Math.random() * 6.5, Math.sin(a) * spd),
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 11,
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 11
        ),
        radius: isWheel ? 0.44 : 0.24,
        settled: false,
        isTurret: false,
      });
    }
  }

  /**
   * Advances turret/debris flight physics, fire/smoke column emission, and end-of-life sinking.
   * Returns false once expired and ready to be removed/disposed.
   */
  update(
    dt: number,
    collision: CollisionWorld,
    onSmoke: WreckSmokeCallback,
    onSecondaryCookoff?: (pos: THREE.Vector3) => void
  ): boolean {
    this.age += dt;
    if (this.age >= this.maxAge) return false;

    // Dramatic secondary ammo-rack flare burst 0.36s after Tank destruction!
    if (!this.secondaryCookoffDone && this.type === 'tank' && this.age >= 0.36) {
      this.secondaryCookoffDone = true;
      onSecondaryCookoff?.(new THREE.Vector3(this.pos.x, this.pos.y + 1.85, this.pos.z));
    }

    // Step ballistic flight & ground bounce of blown-off turret and armor chunks
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (d.settled) continue;
      d.vel.y -= 21.5 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.angVel.x * dt;
      d.mesh.rotation.y += d.angVel.y * dt;
      d.mesh.rotation.z += d.angVel.z * dt;

      if (d.isTurret) {
        this.turretSmokeAccum += dt;
        if (this.turretSmokeAccum >= 0.045) {
          this.turretSmokeAccum = 0;
          onSmoke(d.mesh.position, true, false);
        }
      }

      const floorY = collision.sampleFloorHeight(d.mesh.position.x, d.mesh.position.y + 1.5, d.mesh.position.z, d.radius).y;
      if (d.mesh.position.y <= floorY + d.radius) {
        d.mesh.position.y = floorY + d.radius;
        if (Math.abs(d.vel.y) > 2.4) {
          d.vel.y = -d.vel.y * 0.34;
          d.vel.x *= 0.58;
          d.vel.z *= 0.58;
          d.angVel.multiplyScalar(0.55);
          if (d.isTurret) onSmoke(d.mesh.position, true, false);
        } else {
          d.vel.set(0, 0, 0);
          d.angVel.set(0, 0, 0);
          d.settled = true;
        }
      }
    }

    // Flickering molten ember core + rising Battlefield black smoke column
    const burning = this.age < 11.5;
    const flicker = 0.72 + 0.28 * Math.sin(this.age * 18.0 + this.pos.x);
    if (burning) {
      this.emberMat.color.setRGB(2.1 * flicker, 0.72 * flicker, 0.14 * flicker);
      this.emberCore.visible = true;
    } else if (this.age < 19.5) {
      const cool = 1 - (this.age - 11.5) / 8.0;
      this.emberMat.color.setRGB(1.1 * cool, 0.22 * cool, 0.04 * cool);
      this.emberCore.visible = cool > 0.08;
    } else {
      this.emberCore.visible = false;
    }

    this.smokeAccum += dt;
    const smokeInterval = burning ? 0.11 : this.age < 19.5 ? 0.26 : 99;
    if (this.smokeAccum >= smokeInterval) {
      this.smokeAccum = 0;
      this.tmpSmokePos.set(this.pos.x, this.pos.y + 1.45, this.pos.z);
      onSmoke(this.tmpSmokePos, burning, true);
    }

    // Smoothly sink wreck into desert floor during final 3 seconds before cleanup
    if (this.age > this.maxAge - 3.0) {
      const sinkT = (this.age - (this.maxAge - 3.0)) / 3.0;
      this.root.position.y = -sinkT * 2.4;
    }

    return true;
  }

  /**
   * Solid tactical cover: bullets, rockets, and grenades collide cleanly with the scorched hull!
   */
  raycastHitbox(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): VehicleRaycastHit | null {
    if (this.age > this.maxAge - 2.2) return null;
    return raycastYawAlignedBox(
      origin,
      dir,
      maxDist,
      this.pos,
      this.yaw,
      this.spec.halfW * 0.96,
      this.spec.halfL * 0.95,
      this.type === 'buggy' ? 1.2 : 1.65
    );
  }

  /**
   * Gently prevents soldiers & live vehicles from clipping through the burned-out hull wreck.
   */
  pushOutCircle(actorPos: THREE.Vector3, actorRadius: number): boolean {
    if (this.age > this.maxAge - 2.2) return false;
    if (Math.abs(actorPos.y - this.pos.y) > 2.2) return false;
    const dx = actorPos.x - this.pos.x;
    const dz = actorPos.z - this.pos.z;
    const minDist = this.spec.radius * 0.88 + actorRadius;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDist * minDist && dSq > 1e-6) {
      const d = Math.sqrt(dSq);
      const push = minDist - d;
      actorPos.x += (dx / d) * push;
      actorPos.z += (dz / d) * push;
      return true;
    }
    return false;
  }

  setCastShadow(enabled: boolean): void {
    this.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh !== this.emberCore) {
        mesh.castShadow = enabled;
      }
    });
  }

  dispose(): void {
    this.emberMat.dispose();
    for (const g of this.ownGeos) g.dispose();
    this.ownGeos.length = 0;
  }
}

/**
 * Finds the nearest live, unoccupied vehicle within boarding reach — regardless of team
 * (friendly, neutral, or empty enemy vehicles can all be entered / hijacked).
 */
export function findNearestEnterableVehicle(
  vehicles: readonly MilitaryVehicle[],
  actorPos: THREE.Vector3,
  maxDist = 5.4,
  maxHeightDiff = 3.5
): MilitaryVehicle | null {
  let best: MilitaryVehicle | null = null;
  let bestDist = maxDist;
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (!v.alive || v.driverId !== null) continue;
    const d = Math.hypot(v.pos.x - actorPos.x, v.pos.z - actorPos.z);
    if (d < bestDist && Math.abs(v.pos.y - actorPos.y) < maxHeightDiff) {
      bestDist = d;
      best = v;
    }
  }
  return best;
}
