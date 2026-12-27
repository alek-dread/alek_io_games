import * as THREE from 'three';
import { getZoneLabel } from '../i18n';
import type { Language, MapId } from '../types';
import type { PbrTexturePack } from './assetLoader';

export const MAP_HALF_SIZE = 128; // Outpost Kernel: 256m x 256m open alpine basin
export const PLAYABLE_BOUND = 118; // Outpost Kernel natural ridge border

export const IRON_MAP_HALF_SIZE = 200; // Iron Arc Basin: 400m x 400m armored theater
export const IRON_PLAYABLE_BOUND = 186; // Iron Arc Basin sandstone mesa rim

export interface TerrainProvider {
  mapId: MapId;
  halfSize: number;
  playableBound: number;
  defaultSurface: 'snow' | 'rock';
  getHeight: (x: number, z: number) => number;
  getNormal: (x: number, z: number, target?: THREE.Vector3) => THREE.Vector3;
  isOnRoad: (x: number, z: number) => boolean;
  getZoneName: (x: number, z: number, lang?: Language) => string;
}

interface FlatPad {
  x: number;
  z: number;
  rx: number;
  rz: number;
  targetY: number;
  feather: number;
}

/**
 * Deterministic level pads for Map 1: Outpost Kernel (Alpine).
 */
const FLAT_PADS: FlatPad[] = [
  // HQ Blue (South)
  { x: 0, z: 96, rx: 24, rz: 18, targetY: 1.0, feather: 14 },
  // HQ Red (North)
  { x: 0, z: -96, rx: 24, rz: 18, targetY: 1.0, feather: 14 },
  // Point A — Hangar (West)
  { x: -66, z: 6, rx: 24, rz: 26, targetY: 1.2, feather: 14 },
  // Point B — Radar Hill (East elevated plateau)
  { x: 64, z: -12, rx: 19, rz: 19, targetY: 6.2, feather: 17 },
  // Point C — Command Hub (Center)
  { x: 0, z: 0, rx: 25, rz: 25, targetY: 0.9, feather: 13 },
  // Point D — Cargo Yard (South-West)
  { x: -40, z: 54, rx: 22, rz: 19, targetY: 0.7, feather: 13 },
  // Point E — Bridge & Checkpoint (North-East, flanking the shallow frozen ravine)
  { x: 38, z: -54, rx: 22, rz: 18, targetY: 1.1, feather: 13 },
];

/**
 * Deterministic level pads for Map 2: Iron Arc Basin (Armored Warfare Steppe/Canyon).
 */
const IRON_FLAT_PADS: FlatPad[] = [
  // HQ Blue Armor Motorpool (South)
  { x: 0, z: 154, rx: 32, rz: 22, targetY: 1.5, feather: 18 },
  // HQ Red Armor Staging (North)
  { x: 0, z: -154, rx: 32, rz: 22, targetY: 1.5, feather: 18 },
  // Sector A — Tank Foundry (West Armor Lane)
  { x: -112, z: 10, rx: 28, rz: 28, targetY: 1.8, feather: 18 },
  // Sector B — Fuel Refinery (East Flank Lane)
  { x: 112, z: -10, rx: 28, rz: 26, targetY: 2.0, feather: 18 },
  // Sector D — Southern Redoubt (SW Hull-Down Ridge)
  { x: -64, z: 84, rx: 22, rz: 20, targetY: 5.5, feather: 24 },
  // Sector E — Artillery Ridge (NE Hull-Down Ridge)
  { x: 64, z: -84, rx: 22, rz: 20, targetY: 5.5, feather: 24 },
  // Bridge C South Approach Apron (flush with Iron Viaduct South ramp)
  { x: 0, z: 36, rx: 16, rz: 12, targetY: 1.2, feather: 14 },
  // Bridge C North Approach Apron (flush with Iron Viaduct North ramp)
  { x: 0, z: -36, rx: 16, rz: 12, targetY: 1.2, feather: 14 },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function distanceToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

// ============================================================================
// MAP 1: OUTPOST KERNEL (ALPINE SNOW)
// ============================================================================

/**
 * Pure O(1) deterministic terrain height at world (x, z) for Outpost Kernel.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Base gently rolling alpine basin
  let h =
    Math.sin(x * 0.028) * Math.cos(z * 0.025) * 2.1 +
    Math.sin(x * 0.062 + 1.1) * Math.sin(z * 0.058 - 0.5) * 0.95 +
    Math.cos((x + z) * 0.019) * 1.4;

  // Scenic tactical mid-ridges for flanking cover
  const wnDist = Math.hypot((x + 56) / 26, (z + 52) / 22);
  if (wnDist < 1.3) {
    h += (1 - smoothstep(0.25, 1.3, wnDist)) * 4.4;
  }

  const seDist = Math.hypot((x - 58) / 28, (z - 52) / 25);
  if (seDist < 1.35) {
    h += (1 - smoothstep(0.2, 1.35, seDist)) * 5.2;
  }

  // Shallow frozen ravine running beneath Point E bridge
  const ravineAxis = (x - 38) * 0.65 - (z + 54) * 0.76;
  const ravineAlong = Math.abs((x - 38) * 0.76 + (z + 54) * 0.65);
  if (ravineAlong < 24 && Math.abs(ravineAxis) < 11) {
    const acrossFactor = 1 - smoothstep(2.5, 11, Math.abs(ravineAxis));
    const alongFactor = 1 - smoothstep(12, 24, ravineAlong);
    h -= acrossFactor * alongFactor * 2.8;
  }

  for (let i = 0; i < FLAT_PADS.length; i++) {
    const pad = FLAT_PADS[i];
    const dx = Math.max(0, Math.abs(x - pad.x) - pad.rx);
    const dz = Math.max(0, Math.abs(z - pad.z) - pad.rz);
    const dist = Math.hypot(dx, dz);
    if (dist < pad.feather) {
      const blend = 1 - smoothstep(0, pad.feather, dist);
      h = h * (1 - blend) + pad.targetY * blend;
    }
  }

  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > PLAYABLE_BOUND - 8) {
    const rim = smoothstep(PLAYABLE_BOUND - 8, MAP_HALF_SIZE + 28, edgeDist);
    // Natural multi-octave alpine ridge modulation (eliminates symmetrical dome humps!)
    const ridgeNoise =
      0.84 +
      0.22 * Math.sin(x * 0.065 + Math.cos(z * 0.05) * 1.4) +
      0.15 * Math.cos(z * 0.095 - x * 0.055) +
      0.09 * Math.sin((x + z) * 0.16);
    h += rim * rim * 17 * ridgeNoise;
  }

  return h;
}

export function getTerrainNormal(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.6;
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}

export type GroundSurface = 'snow' | 'road' | 'rock' | 'ice' | 'sand';

export function isOnRoad(x: number, z: number): boolean {
  if (Math.abs(x) < 4.5 && Math.abs(z) < 98) return true;
  if (Math.abs(z - 2) < 4.2 && x > -68 && x < 54) return true;
  if (distanceToSegment2D(x, z, 0, 74, -40, 54) < 4.2) return true;
  if (distanceToSegment2D(x, z, -40, 54, -66, 6) < 3.8) return true;
  if (distanceToSegment2D(x, z, 0, -72, 38, -54) < 4.2) return true;
  if (distanceToSegment2D(x, z, 38, -54, 64, -12) < 3.8) return true;
  return false;
}

export function getGroundSurface(x: number, z: number): GroundSurface {
  const h = getTerrainHeight(x, z);
  if (h < -0.5) return 'ice';
  if (isOnRoad(x, z)) return 'road';
  const normal = getTerrainNormal(x, z);
  if (normal.y < 0.87) return 'rock';
  return 'snow';
}

export function getZoneName(x: number, z: number, lang?: Language, mapId: MapId = 'outpost_kernel'): string {
  if (mapId === 'iron_basin') {
    return getIronZoneName(x, z, lang);
  }
  if (z > 76 && Math.abs(x) < 42) return getZoneLabel('hq_blue', lang);
  if (z < -76 && Math.abs(x) < 42) return getZoneLabel('hq_red', lang);
  if (Math.hypot(x + 66, z - 6) < 28) return getZoneLabel('flag_a', lang);
  if (Math.hypot(x - 64, z + 12) < 26) return getZoneLabel('flag_b', lang);
  if (Math.hypot(x, z) < 28) return getZoneLabel('flag_c', lang);
  if (Math.hypot(x + 40, z - 54) < 25) return getZoneLabel('flag_d', lang);
  if (Math.hypot(x - 38, z + 54) < 25) return getZoneLabel('flag_e', lang);
  if (x < -30 && z < -20) return getZoneLabel('nw_ridge', lang);
  if (x > 30 && z > 20) return getZoneLabel('se_slope', lang);
  return getZoneLabel('outpost', lang);
}

// ============================================================================
// MAP 2: IRON ARC BASIN (400x400m ARMORED VEHICLE THEATER)
// ============================================================================

/**
 * Pure O(1) deterministic terrain height for Iron Arc Basin:
 * - Wide drivable steppe plains & gently undulating tank dunes
 * - East-West central dry canyon / wadi (z ≈ -18..+18) dipped to y = -3.4m so tanks can drive under Viaduct C
 * - Gentle tank-grade hull-down ridges at Sector D (-64, +84) and Sector E (+64, -84)
 * - Outer flanking hills (NW Mesa & SE Dune Ridge) for long-range tank duels
 * - Steep sandstone mesa rim beyond IRON_PLAYABLE_BOUND (186m)
 */
export function getIronTerrainHeight(x: number, z: number): number {
  // Base wide gently rolling steppe (smooth enough for high-speed buggy/tank chases!)
  let h =
    1.4 +
    Math.sin(x * 0.017) * Math.cos(z * 0.016) * 2.2 +
    Math.sin(x * 0.036 + 0.8) * Math.sin(z * 0.034 - 0.6) * 0.95 +
    Math.cos((x - z) * 0.013) * 1.1;

  // Flanking tactical tank hull-down hills:
  // SE Overlook Dune (x=+76, z=+76)
  const seDist = Math.hypot((x - 76) / 36, (z - 76) / 30);
  if (seDist < 1.35) {
    h += (1 - smoothstep(0.22, 1.35, seDist)) * 5.0;
  }
  // NW Overlook Mesa (x=-76, z=-76)
  const nwDist = Math.hypot((x + 76) / 36, (z + 76) / 30);
  if (nwDist < 1.35) {
    h += (1 - smoothstep(0.22, 1.35, nwDist)) * 5.0;
  }

  // Central East-West Dry Canyon / Wadi running under Iron Viaduct (x=0, z=0)
  // Curves gently between Tank Foundry A (-112, 10) and Fuel Refinery B (+112, -10)
  const wadiCenterZ = Math.sin(x * 0.018) * 5.0;
  const wadiDistZ = Math.abs(z - wadiCenterZ);
  const wadiSpanX = Math.abs(x);
  if (wadiSpanX < 138 && wadiDistZ < 24) {
    const across = 1 - smoothstep(7.5, 24, wadiDistZ);
    const along = 1 - smoothstep(82, 138, wadiSpanX);
    // Flatten the wadi floor cleanly around -3.3m under the bridge so vehicles drive smoothly through!
    const wadiDepth = across * along;
    h = h * (1 - wadiDepth) + -3.3 * wadiDepth;
  }

  // Blend cleanly into flattened strategic landmark pads
  for (let i = 0; i < IRON_FLAT_PADS.length; i++) {
    const pad = IRON_FLAT_PADS[i];
    const dx = Math.max(0, Math.abs(x - pad.x) - pad.rx);
    const dz = Math.max(0, Math.abs(z - pad.z) - pad.rz);
    const dist = Math.hypot(dx, dz);
    if (dist < pad.feather) {
      const blend = 1 - smoothstep(0, pad.feather, dist);
      h = h * (1 - blend) + pad.targetY * blend;
    }
  }

  // Natural terraced sandstone mesa border outside playable arena
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > IRON_PLAYABLE_BOUND - 10) {
    const rim = smoothstep(IRON_PLAYABLE_BOUND - 10, IRON_MAP_HALF_SIZE + 34, edgeDist);
    const mesaStep =
      0.86 +
      0.22 * Math.sin(x * 0.048 + Math.cos(z * 0.042) * 1.3) +
      0.14 * Math.cos(z * 0.072 - x * 0.038) +
      0.08 * Math.sin((x - z) * 0.12);
    h += rim * rim * 23 * mesaStep;
  }

  return h;
}

export function getIronTerrainNormal(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.8;
  const hL = getIronTerrainHeight(x - eps, z);
  const hR = getIronTerrainHeight(x + eps, z);
  const hD = getIronTerrainHeight(x, z - eps);
  const hU = getIronTerrainHeight(x, z + eps);
  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}

/**
 * Wide armored highway & tank-trail network across Iron Arc Basin.
 */
export function isOnIronRoad(x: number, z: number): boolean {
  // Central North-South Armored Highway (HQ Blue <-> Iron Viaduct C <-> HQ Red)
  if (Math.abs(x) < 7.5 && Math.abs(z) < 158) return true;
  // West Armor Loop: HQ Blue -> Redoubt D -> Tank Foundry A -> NW Crossing -> HQ Red
  if (distanceToSegment2D(x, z, 0, 144, -64, 84) < 6.2) return true;
  if (distanceToSegment2D(x, z, -64, 84, -112, 10) < 6.2) return true;
  if (distanceToSegment2D(x, z, -112, 10, -82, -78) < 6.2) return true;
  if (distanceToSegment2D(x, z, -82, -78, 0, -144) < 6.2) return true;
  // East Armor Loop: HQ Blue -> SE Crossing -> Fuel Refinery B -> Artillery Ridge E -> HQ Red
  if (distanceToSegment2D(x, z, 0, 144, 82, 78) < 6.2) return true;
  if (distanceToSegment2D(x, z, 82, 78, 112, -10) < 6.2) return true;
  if (distanceToSegment2D(x, z, 112, -10, 64, -84) < 6.2) return true;
  if (distanceToSegment2D(x, z, 64, -84, 0, -144) < 6.2) return true;
  // Mid-map East-West Wadi Tank Trail (A <-> Wadi Underpass <-> B)
  if (Math.abs(z - Math.sin(x * 0.018) * 5.0) < 5.2 && Math.abs(x) < 112) return true;
  // Cross connectors from D/E toward Central Viaduct approaches
  if (distanceToSegment2D(x, z, -64, 84, 0, 42) < 5.2) return true;
  if (distanceToSegment2D(x, z, 64, -84, 0, -42) < 5.2) return true;
  return false;
}

export function getIronZoneName(x: number, z: number, lang?: Language): string {
  if (z > 122 && Math.abs(x) < 62) return getZoneLabel('iron_hq_blue', lang);
  if (z < -122 && Math.abs(x) < 62) return getZoneLabel('iron_hq_red', lang);
  if (Math.hypot(x + 112, z - 10) < 38) return getZoneLabel('iron_flag_a', lang);
  if (Math.hypot(x - 112, z + 10) < 38) return getZoneLabel('iron_flag_b', lang);
  if (Math.hypot(x, z) < 34) return getZoneLabel('iron_flag_c', lang);
  if (Math.hypot(x + 64, z - 84) < 34) return getZoneLabel('iron_flag_d', lang);
  if (Math.hypot(x - 64, z + 84) < 34) return getZoneLabel('iron_flag_e', lang);
  if (Math.abs(z) < 22 && Math.abs(x) < 130) return getZoneLabel('iron_wadi', lang);
  if (x < -36 && z < -36) return getZoneLabel('iron_nw_mesa', lang);
  if (x > 36 && z > 36) return getZoneLabel('iron_se_dunes', lang);
  return getZoneLabel('iron_basin', lang);
}

export const OUTPOST_TERRAIN: TerrainProvider = {
  mapId: 'outpost_kernel',
  halfSize: MAP_HALF_SIZE,
  playableBound: PLAYABLE_BOUND,
  defaultSurface: 'snow',
  getHeight: getTerrainHeight,
  getNormal: getTerrainNormal,
  isOnRoad,
  getZoneName: (x, z, lang) => getZoneName(x, z, lang, 'outpost_kernel'),
};

export const IRON_BASIN_TERRAIN: TerrainProvider = {
  mapId: 'iron_basin',
  halfSize: IRON_MAP_HALF_SIZE,
  playableBound: IRON_PLAYABLE_BOUND,
  defaultSurface: 'rock',
  getHeight: getIronTerrainHeight,
  getNormal: getIronTerrainNormal,
  isOnRoad: isOnIronRoad,
  getZoneName: (x, z, lang) => getIronZoneName(x, z, lang),
};

export function getTerrainProvider(mapId: MapId): TerrainProvider {
  return mapId === 'iron_basin' ? IRON_BASIN_TERRAIN : OUTPOST_TERRAIN;
}

function getRoadBlend(x: number, z: number): number {
  let minD = 999;
  if (Math.abs(z) < 98) minD = Math.min(minD, Math.abs(x) / 4.5);
  if (x > -68 && x < 54) minD = Math.min(minD, Math.abs(z - 2) / 4.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, 0, 74, -40, 54) / 4.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, -40, 54, -66, 6) / 3.8);
  minD = Math.min(minD, distanceToSegment2D(x, z, 0, -72, 38, -54) / 4.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, 38, -54, 64, -12) / 3.8);
  if (minD >= 1.48) return 0;
  return 1 - smoothstep(0.76, 1.48, minD);
}

function getIronRoadBlend(x: number, z: number): number {
  let minD = 999;
  if (Math.abs(z) < 158) minD = Math.min(minD, Math.abs(x) / 7.5);
  minD = Math.min(minD, distanceToSegment2D(x, z, 0, 144, -64, 84) / 6.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, -64, 84, -112, 10) / 6.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, -112, 10, -82, -78) / 6.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, -82, -78, 0, -144) / 6.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, 0, 144, 82, 78) / 6.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, 82, 78, 112, -10) / 6.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, 112, -10, 64, -84) / 6.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, 64, -84, 0, -144) / 6.2);
  if (Math.abs(x) < 112) {
    minD = Math.min(minD, Math.abs(z - Math.sin(x * 0.018) * 5.0) / 5.2);
  }
  minD = Math.min(minD, distanceToSegment2D(x, z, -64, 84, 0, 42) / 5.2);
  minD = Math.min(minD, distanceToSegment2D(x, z, 64, -84, 0, -42) / 5.2);
  if (minD >= 1.45) return 0;
  return 1 - smoothstep(0.78, 1.45, minD);
}

/**
 * Creates a multi-layer PBR terrain MeshStandardMaterial with dual-scale anti-tiling splat blending
 * (Snow / Granite Rock / Asphalt Road / Frozen Ice on Alpine, or Sand / Sandstone Cliff / Asphalt / Wadi Clay on Desert).
 * Falls back cleanly to single-map PBR MeshStandardMaterial in Node Vitest / offline mode.
 */
function createTerrainMaterial(
  fallbackMap: THREE.Texture,
  mapId: MapId,
  pbr?: PbrTexturePack
): THREE.MeshStandardMaterial {
  const isDesert = mapId === 'iron_basin';
  const baseSet = isDesert ? pbr?.desert_sand : pbr?.snow;
  const rockSet = isDesert ? pbr?.sandstone_cliff : pbr?.alpine_rock;
  const roadSet = pbr?.asphalt;

  if (!baseSet || !rockSet || !roadSet) {
    return new THREE.MeshStandardMaterial({
      map: fallbackMap,
      vertexColors: true,
      roughness: isDesert ? 0.92 : 0.86,
      metalness: 0.02,
      envMapIntensity: 0.65,
    });
  }

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: isDesert ? 0.92 : 0.85,
    metalness: 0.02,
    envMapIntensity: isDesert ? 0.78 : 0.82,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBaseDiff = { value: baseSet.diff };
    shader.uniforms.uBaseNor = { value: baseSet.nor };
    shader.uniforms.uBaseArm = { value: baseSet.arm };
    shader.uniforms.uRockDiff = { value: rockSet.diff };
    shader.uniforms.uRockNor = { value: rockSet.nor };
    shader.uniforms.uRoadDiff = { value: roadSet.diff };
    shader.uniforms.uRoadNor = { value: roadSet.nor };
    shader.uniforms.uIsDesert = { value: isDesert ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aSplat;
        varying vec4 vSplat;
        varying vec3 vTerrainWorldPos;
        varying vec3 vViewTangent;
        varying vec3 vViewTangentZ;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSplat = aSplat;
        vTerrainWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vViewTangent = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vViewTangentZ = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uBaseDiff;
        uniform sampler2D uBaseNor;
        uniform sampler2D uBaseArm;
        uniform sampler2D uRockDiff;
        uniform sampler2D uRockNor;
        uniform sampler2D uRoadDiff;
        uniform sampler2D uRoadNor;
        uniform float uIsDesert;
        varying vec4 vSplat;
        varying vec3 vTerrainWorldPos;
        varying vec3 vViewTangent;
        varying vec3 vViewTangentZ;

        vec2 rotUv(vec2 uv) {
          return vec2(uv.x * 0.7986 - uv.y * 0.6018, uv.x * 0.6018 + uv.y * 0.7986);
        }

        vec3 sampleDualAlbedo(sampler2D tex, vec2 wp, float nearScale, float farScale) {
          vec3 cNear = texture2D(tex, wp * nearScale).rgb;
          vec3 cFar = texture2D(tex, rotUv(wp * farScale) + vec2(0.37, 0.71)).rgb;
          return mix(cNear, cNear * cFar * 1.48, 0.34);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 twp = vTerrainWorldPos.xz;
        float wRock = clamp(vSplat.y, 0.0, 1.0);
        float wRoad = smoothstep(0.18, 0.85, vSplat.z);
        float wSpec = clamp(vSplat.w, 0.0, 1.0);

        vec3 baseCol = sampleDualAlbedo(uBaseDiff, twp, uIsDesert > 0.5 ? 0.11 : 0.14, 0.028);
        if (uIsDesert < 0.5) {
          baseCol = mix(baseCol, vec3(0.72, 0.77, 0.83), 0.24);
        } else {
          float sandL = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));
          baseCol = mix(vec3(sandL), baseCol, 0.84) * vec3(1.03, 0.94, 0.82);
        }

        vec3 splatCol = baseCol;
        // Coherent branch: skip rock/road texture fetches where weight is zero (~85% of terrain pixels).
        if (wRock > 0.005) {
          vec2 cliffUv = vec2((twp.x + twp.y) * 0.72, vTerrainWorldPos.y * 1.15);
          vec3 rockCol = wRock > 0.2
            ? sampleDualAlbedo(uRockDiff, cliffUv, 0.13, 0.036)
            : texture2D(uRockDiff, cliffUv * 0.13).rgb;
          if (uIsDesert < 0.5) {
            rockCol = mix(rockCol * vec3(0.90, 0.94, 0.99), vec3(0.32, 0.36, 0.41), 0.14);
          } else {
            float strata = 0.86 + 0.14 * sin(vTerrainWorldPos.y * 2.1 + sin(twp.x * 0.06 + twp.y * 0.05) * 1.8);
            float rockL = dot(rockCol, vec3(0.2126, 0.7152, 0.0722));
            rockCol = mix(vec3(rockL), rockCol, 0.84) * vec3(1.04, 0.87, 0.71) * strata;
          }
          splatCol = mix(splatCol, rockCol, wRock);
        }
        if (wRoad > 0.005) {
          vec3 roadCol = wRoad > 0.2
            ? sampleDualAlbedo(uRoadDiff, twp, 0.22, 0.065)
            : texture2D(uRoadDiff, twp * 0.22).rgb;
          if (uIsDesert < 0.5) {
            // Harmonize road tarmac brightness & cool grey tone with the paved HQ aprons
            vec3 roadGrey = vec3(dot(roadCol, vec3(0.3, 0.6, 0.1)));
            roadCol = mix(roadCol, roadGrey * vec3(0.97, 1.07, 1.19), 0.82) + vec3(0.042);
            roadCol = mix(roadCol, vec3(0.36, 0.41, 0.46), 0.26);
          } else {
            vec3 roadGrey = vec3(dot(roadCol, vec3(0.3, 0.6, 0.1)));
            roadCol = mix(roadCol * vec3(1.18, 1.12, 1.02), roadGrey * vec3(1.04, 1.01, 0.96) + vec3(0.04), 0.42);
          }
          splatCol = mix(splatCol, roadCol, wRoad);
          // Mottled verge at the asphalt transition, using existing albedo samples.
          float verge = 4.0 * wRoad * (1.0 - wRoad);
          splatCol = mix(splatCol, baseCol, verge * clamp((baseCol.g - roadCol.g) * 0.35, 0.0, 0.25));
        }

        // Macro organic breakup modulation (completely eliminates large-scale flat uniformity)
        float macro = 0.91 + 0.14 * sin(twp.x * 0.031 + sin(twp.y * 0.027) * 1.8) * cos(twp.y * 0.029);

        // Frozen glacier ice (Alpine) or dark damp clay silt (Desert Wadi)
        if (wSpec > 0.01) {
          vec3 specCol = uIsDesert > 0.5 ? (baseCol * vec3(0.68, 0.58, 0.46)) : vec3(0.56, 0.76, 0.90);
          splatCol = mix(splatCol, specCol, wSpec * 0.78);
        }

        diffuseColor.rgb *= splatCol * macro;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float armR = texture2D(uBaseArm, vTerrainWorldPos.xz * (uIsDesert > 0.5 ? 0.11 : 0.14)).g;
        float baseR = uIsDesert > 0.5 ? mix(0.82, 0.98, armR) : mix(0.62, 0.90, armR);
        float targetR = mix(baseR, 0.88, clamp(vSplat.y, 0.0, 1.0));
        targetR = mix(targetR, 0.74, clamp(vSplat.z, 0.0, 1.0));
        if (uIsDesert < 0.5 && vSplat.w > 0.05) {
          // Glossy frozen alpine ravine ice
          targetR = mix(targetR, 0.22, clamp(vSplat.w, 0.0, 1.0));
        }
        roughnessFactor = clamp(targetR, 0.18, 0.98);`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec2 nwp = vTerrainWorldPos.xz;
        float nwRock = clamp(vSplat.y, 0.0, 1.0);
        float nwRoad = clamp(vSplat.z, 0.0, 1.0);
        vec3 nMix = texture2D(uBaseNor, nwp * (uIsDesert > 0.5 ? 0.11 : 0.14)).xyz * 2.0 - 1.0;
        if (nwRock > 0.005) {
          vec2 rockNormUv = vec2((nwp.x + nwp.y) * 0.72, vTerrainWorldPos.y * 1.15) * 0.13;
          vec3 nRock = texture2D(uRockNor, rockNormUv).xyz * 2.0 - 1.0;
          nMix = mix(nMix, nRock, nwRock);
        }
        if (nwRoad > 0.005) {
          vec3 nRoad = texture2D(uRoadNor, nwp * 0.22).xyz * 2.0 - 1.0;
          nMix = mix(nMix, nRoad, nwRoad);
        }
        float nStrength = mix(uIsDesert > 0.5 ? 0.42 : 0.36, 0.72, nwRock);
        // Guard East/West steep cliff singularity & orient bitangent along +Z (+V) for OpenGL normal maps.
        vec3 refTan = abs(dot(normal, vViewTangent)) > 0.95 ? vViewTangentZ : vViewTangent;
        vec3 nTan = normalize(refTan - normal * dot(normal, refTan));
        vec3 nBitan = normalize(cross(nTan, normal));
        normal = normalize(normal + (nTan * nMix.x + nBitan * nMix.y) * (nStrength * 0.55));`
      );
  };
  mat.customProgramCacheKey = () => `tux_terrain_splat_${mapId}`;
  return mat;
}

/**
 * Generates the single multi-layer PBR alpine terrain mesh (1 draw call!).
 */
export function buildTerrainMesh(
  snowTexture: THREE.Texture,
  segments = 148,
  pbr?: PbrTexturePack
): THREE.Mesh {
  const totalSize = MAP_HALF_SIZE * 2 + 56;
  const geom = new THREE.PlaneGeometry(totalSize, totalSize, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const splats = new Float32Array(pos.count * 4);
  const normalTmp = new THREE.Vector3();

  const snowCol = new THREE.Color(0xd8e2ee);
  const snowShadowCol = new THREE.Color(0xb6cade);
  const vergeCol = new THREE.Color(0x9aa6b4);
  const roadCol = new THREE.Color(0x8e98a6);
  const rockCol = new THREE.Color(0x8894a2);
  const rockDarkCol = new THREE.Color(0x647080);
  const iceCol = new THREE.Color(0x98c8e6);
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    getTerrainNormal(x, z, normalTmp);
    const slope = 1 - normalTmp.y;
    const roadMix = getRoadBlend(x, z);

    const drift = 0.5 + 0.5 * Math.sin(x * 0.068 + Math.cos(z * 0.04) * 1.3) * Math.cos(z * 0.056);
    col.copy(snowShadowCol).lerp(snowCol, drift * 0.72 + 0.28);

    let wIce = 0;
    if (y < -0.25) {
      wIce = Math.min(1, (-0.25 - y) * 1.1);
      col.lerp(iceCol, wIce * 0.75);
    }

    let wRock = 0;
    if (slope > 0.1) {
      wRock = Math.min(1, (slope - 0.1) * 5.0);
      const darkCliff = Math.min(1, Math.max(0, (slope - 0.24) * 4.2));
      col.lerp(rockCol, wRock * 0.65).lerp(rockDarkCol, darkCliff * 0.45);
    }

    let wRoad = 0;
    if (roadMix > 0.01 && y >= -0.45) {
      wRoad = roadMix;
      if (roadMix < 0.6) {
        col.lerp(vergeCol, (roadMix / 0.6) * 0.75);
      } else {
        col.lerp(vergeCol, 0.75).lerp(roadCol, ((roadMix - 0.6) / 0.4) * 0.7);
      }
    }

    if (y > 8) {
      const cap = Math.min(0.45, (y - 8) * 0.03);
      col.lerp(snowCol, cap);
      wRock *= 1 - cap * 0.45;
    }

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;

    splats[i * 4] = Math.max(0, 1 - Math.max(wRock, wRoad));
    splats[i * 4 + 1] = wRock;
    splats[i * 4 + 2] = wRoad;
    splats[i * 4 + 3] = wIce;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
  geom.computeVertexNormals();

  const mat = createTerrainMaterial(snowTexture, 'outpost_kernel', pbr);

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/**
 * Generates the single multi-layer PBR desert-steppe canyon terrain mesh for Iron Arc Basin (1 draw call!).
 */
export function buildIronTerrainMesh(
  desertTexture: THREE.Texture,
  segments = 168,
  pbr?: PbrTexturePack
): THREE.Mesh {
  const totalSize = IRON_MAP_HALF_SIZE * 2 + 80;
  const geom = new THREE.PlaneGeometry(totalSize, totalSize, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const splats = new Float32Array(pos.count * 4);
  const normalTmp = new THREE.Vector3();

  const sandLight = new THREE.Color(0xebe2d0);
  const sandWarm = new THREE.Color(0xd7c4a6);
  const wadiClay = new THREE.Color(0xb2987c);
  const vergeDust = new THREE.Color(0xbdb09c);
  const roadCol = new THREE.Color(0xada394);
  const cliffRock = new THREE.Color(0xb69072);
  const cliffDark = new THREE.Color(0x906d52);
  const ridgeCap = new THREE.Color(0xe5d3b6);
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getIronTerrainHeight(x, z);
    pos.setY(i, y);

    getIronTerrainNormal(x, z, normalTmp);
    const slope = 1 - normalTmp.y;
    const roadMix = y > -3.5 ? getIronRoadBlend(x, z) : 0;

    const patch = 0.5 + 0.5 * Math.sin(x * 0.042 + 0.5) * Math.cos(z * 0.038 - 0.3);
    col.copy(sandWarm).lerp(sandLight, patch * 0.74 + 0.26);

    let wWadi = 0;
    if (y < -0.9) {
      wWadi = Math.min(1, (-0.9 - y) * 0.42);
      col.lerp(wadiClay, wWadi * 0.65);
    }

    let wRock = 0;
    if (slope > 0.09) {
      wRock = Math.min(1, (slope - 0.09) * 5.2);
      const strata = 0.5 + 0.5 * Math.sin(y * 2.4);
      col.lerp(cliffRock, wRock * 0.65).lerp(cliffDark, wRock * strata * 0.3);
    }

    let wRoad = 0;
    if (roadMix > 0.01) {
      wRoad = roadMix;
      if (roadMix < 0.55) {
        col.lerp(vergeDust, (roadMix / 0.55) * 0.65);
      } else {
        col.lerp(vergeDust, 0.65).lerp(roadCol, ((roadMix - 0.55) / 0.45) * 0.65);
      }
    }

    if (y > 9) {
      const highRock = Math.min(0.8, (y - 9) * 0.038);
      wRock = Math.max(wRock, highRock);
      col.lerp(cliffRock, highRock * 0.55);
    } else if (y > 4.5 && slope <= 0.1 && roadMix < 0.2) {
      col.lerp(ridgeCap, 0.32);
    }

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;

    splats[i * 4] = Math.max(0, 1 - Math.max(wRock, wRoad));
    splats[i * 4 + 1] = wRock;
    splats[i * 4 + 2] = wRoad;
    splats[i * 4 + 3] = wWadi;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
  geom.computeVertexNormals();

  const mat = createTerrainMaterial(desertTexture, 'iron_basin', pbr);

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain_iron_basin';
  return mesh;
}

// Share vertices across the 2π seam so both sides contribute to the same normals.
function buildHorizonRing(positions: number[], colors: number[], bands: number): THREE.BufferGeometry {
  const ringSegs = positions.length / (3 * bands);
  const indices: number[] = [];
  for (let i = 0; i < ringSegs; i++) {
    const base = i * bands;
    const next = ((i + 1) % ringSegs) * bands;
    for (let b = 0; b < bands - 1; b++) {
      indices.push(base + b, next + b, base + b + 1);
      indices.push(base + b + 1, next + b, next + b + 1);
    }
  }

  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mGeo.setIndex(indices);
  mGeo.computeVertexNormals();
  return mGeo;
}

/**
 * Physically-inspired Rayleigh/Mie sky dome + high-detail ridged-fBM multi-tier Alpine mountain massif (2 draw calls total).
 */
export function buildSkyAndMountains(): THREE.Group {
  const group = new THREE.Group();

  const skyGeo = new THREE.SphereGeometry(560, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2f6cb0) },
      midColor: { value: new THREE.Color(0x70a5d6) },
      horizonColor: { value: new THREE.Color(0xcde0f0) },
      sunDir: { value: new THREE.Vector3(78, 92, -68).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        // Ignore camera translation so the horizon and solar disc stay at infinity.
        vWorldDir = normalize(position);
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      float hash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = m * p * 2.08 + vec2(3.1, 1.9);
          a *= 0.48;
        }
        return v;
      }
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        float sunAmt = max(dot(d, sunDir), 0.0);

        // Crisp alpine Rayleigh scattering gradient + soft aerial horizon haze
        vec3 sky = mix(horizonColor, midColor, pow(smoothstep(0.0, 0.34, h), 0.85));
        sky = mix(sky, topColor, smoothstep(0.20, 0.90, h));
        // Gentle Mie forward-scatter warmth near the sun
        float mie = pow(sunAmt, 4.5) * (1.0 - smoothstep(0.0, 0.65, h));
        sky += vec3(0.85, 0.78, 0.66) * mie * 0.22;

        // Soft airy daytime alpine clouds (4-octave fBM with natural sunlit top + cool sky underside)
        if (d.y > 0.03) {
          vec2 uv = d.xz / (d.y + 0.18) * 1.12;
          float baseN = fbm4(uv);
          float detailN = fbm4(uv * 2.2 + sunDir.xz * 0.25);
          float cloudMask = smoothstep(0.50, 0.79, baseN) * smoothstep(0.03, 0.20, d.y) * (1.0 - smoothstep(0.72, 0.96, d.y));
          float selfShadow = clamp((baseN - detailN) * 1.6 + 0.56 + sunAmt * 0.28, 0.0, 1.0);
          vec3 cloudShadow = vec3(0.48, 0.56, 0.66);
          vec3 cloudLit = vec3(0.84, 0.87, 0.90) + vec3(0.08, 0.07, 0.04) * pow(sunAmt, 8.0);
          vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.18, 0.88, selfShadow));
          sky = mix(sky, cloudCol, cloudMask * 0.65);
        }

        // Soft physical solar corona + realistic glowing sun disk
        sky += vec3(0.85, 0.78, 0.64) * pow(sunAmt, 42.0) * 0.26;
        sky += vec3(1.85, 1.75, 1.55) * smoothstep(0.9991, 0.99985, sunAmt);
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 100; // Let opaque surfaces reject expensive cloud fragments.
  group.add(skyMesh);

  // High-detail sculpted smooth ridged-fBM 7-band Alpine Massif Panorama placed cleanly outside terrain corners (r > 221m)!
  const ringSegs = 480;
  const radii = [228, 254, 286, 322, 364, 410, 464];
  const bands = radii.length;
  const positions: number[] = [];
  const colors: number[] = [];

  const valleyCol = new THREE.Color(0xb8cee2);
  const slateCol = new THREE.Color(0x4a5d72);
  const graniteCol = new THREE.Color(0x6c7f94);
  const snowPeakCol = new THREE.Color(0xeef5fc);
  const hazeCol = new THREE.Color(0xc9dff2);
  const tmpCol = new THREE.Color();

  const ridgeNoise = (ang: number, phase: number) => {
    const r1 = 1.0 - Math.abs(Math.sin(ang * 5.0 + phase));
    const r2 = 1.0 - Math.abs(Math.cos(ang * 11.0 - phase * 1.4));
    const r3 = 1.0 - Math.abs(Math.sin(ang * 21.0 + phase * 2.1));
    const r4 = 0.5 + 0.5 * Math.cos(ang * 37.0 - phase * 0.7);
    return r1 * 0.44 + r2 * 0.28 + r3 * 0.18 + r4 * 0.10;
  };

  for (let i = 0; i < ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const nearPeak = 18 + ridgeNoise(a, 0.6) * 34;
    const spine = 1 - Math.abs(Math.sin(a * 2 + 0.7)) ** 0.7;
    const scree = Math.sin(a * 87 + 1.6 * Math.cos(a * 17)) * 1.9 + Math.cos(a * 147) * 1.2;
    const mainPeak = 37 + ridgeNoise(a, 1.9) * 72 + 48 * spine + scree;
    const farPeak = 52 + ridgeNoise(a, 3.4) * 72 - scree;

    const heights = [
      -10,
      nearPeak * 0.72,
      nearPeak,
      Math.max(14, mainPeak * 0.52),
      mainPeak,
      farPeak * 0.85,
      -24,
    ];

    for (let b = 0; b < bands; b++) {
      const r = radii[b];
      const y = heights[b];
      positions.push(ca * r, y, sa * r);

      const snowLine = 17 + Math.sin(a * 6.0 + b) * 4.5;
      const snowBlend = Math.max(0, Math.min(1, (y - snowLine) / 20));
      const rockBlend = Math.max(0, Math.min(1, (y - 5) / 16));
      tmpCol.copy(valleyCol).lerp(slateCol, rockBlend * 0.78).lerp(graniteCol, Math.sin(a * 13 + b) * 0.16 + 0.22);
      tmpCol.lerp(snowPeakCol, snowBlend);
      const distFade = b >= 4 ? (b - 3) * 0.22 : 0;
      tmpCol.lerp(hazeCol, distFade);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  const mGeo = buildHorizonRing(positions, colors, bands);

  // Smooth painterly alpine massif shader with crisp sunlit ridges, glacial blue shadow faces & aerial horizon haze!
  const mMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(78, 92, -68).normalize() },
      uFogColor: { value: new THREE.Color(0xcce0f0) },
    },
    vertexShader: `
      attribute vec3 color;
      varying vec3 vCol;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      void main() {
        vCol = color;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vWNorm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      varying vec3 vCol;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(vWNorm);
        float crag = vnoise(vWPos.xz * 0.045 + vec2(0.0, vWPos.y * 0.08)) * 0.65
                   + vnoise(vWPos.xz * 0.14 + vec2(vWPos.y * 0.18, 0.0)) * 0.35;
        float ndl = clamp(dot(n, uSunDir) * 0.72 + 0.38 + (crag - 0.5) * 0.28, 0.0, 1.0);
        float snowMask = smoothstep(14.0, 48.0, vWPos.y + (crag - 0.5) * 27.0)
                       * smoothstep(0.38, 0.82, n.y + (crag - 0.45) * 0.55);
        vec3 rockBase = mix(vec3(0.20, 0.25, 0.32), vec3(0.36, 0.42, 0.49), crag);
        vec3 snowBase = vec3(0.68, 0.74, 0.81);
        vec3 albedo = mix(rockBase * 0.87, snowBase, snowMask) * mix(vec3(1.0), vCol, 0.11);
        vec3 lit = albedo * mix(vec3(0.48, 0.58, 0.74), vec3(0.94, 0.93, 0.90), ndl);
        float dist = length(vWPos - cameraPosition);
        float haze = smoothstep(215.0, 470.0, dist) * 0.52 + (1.0 - smoothstep(0.0, 28.0, vWPos.y)) * 0.42;
        vec3 finalCol = mix(lit, uFogColor, clamp(haze, 0.0, 0.88));
        gl_FragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mountains = new THREE.Mesh(mGeo, mMat);
  group.add(mountains);

  return group;
}

/**
 * Physically-inspired desert sky dome + sculpted stratified red-ochre Monument Valley sandstone mesas (2 draw calls total!).
 */
export function buildDesertSkyAndMesas(): THREE.Group {
  const group = new THREE.Group();

  const skyGeo = new THREE.SphereGeometry(740, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3872b0) },
      midColor: { value: new THREE.Color(0x7fb0d6) },
      horizonColor: { value: new THREE.Color(0xdfceb2) },
      sunDir: { value: new THREE.Vector3(82, 98, -62).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        // Ignore camera translation so the horizon and solar disc stay at infinity.
        vWorldDir = normalize(position);
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      float hash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 m = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = m * p * 2.05 + vec2(2.7, 1.3);
          a *= 0.48;
        }
        return v;
      }
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        float sunAmt = max(dot(d, sunDir), 0.0);

        vec3 sky = mix(horizonColor, midColor, pow(smoothstep(0.0, 0.36, h), 0.84));
        sky = mix(sky, topColor, smoothstep(0.24, 0.90, h));
        float mie = pow(sunAmt, 4.0) * (1.0 - smoothstep(0.0, 0.58, h));
        sky += vec3(0.88, 0.74, 0.54) * mie * 0.24;

        if (d.y > 0.04) {
          vec2 uv = d.xz / (d.y + 0.22) * 0.96;
          float baseN = fbm4(uv);
          float detailN = fbm4(uv * 2.3 + sunDir.xz * 0.2);
          float cloud = smoothstep(0.56, 0.84, baseN) * smoothstep(0.04, 0.22, d.y) * (1.0 - smoothstep(0.68, 0.94, d.y));
          float lit = clamp((baseN - detailN) * 1.5 + 0.56 + sunAmt * 0.30, 0.0, 1.0);
          vec3 cloudCol = mix(vec3(0.58, 0.57, 0.55), vec3(0.86, 0.84, 0.79), smoothstep(0.18, 0.86, lit));
          sky = mix(sky, cloudCol, cloud * 0.50);
        }

        // Soft desert sun corona + bright HDR solar disk (clean realistic scale!)
        sky += vec3(0.88, 0.74, 0.52) * pow(sunAmt, 40.0) * 0.28;
        sky += vec3(1.95, 1.78, 1.48) * smoothstep(0.9990, 0.99985, sunAmt);
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 100; // Let opaque surfaces reject expensive cloud fragments.
  group.add(skyMesh);

  // High-detail terraced 7-band Red Sandstone Canyon Mesa Panorama placed cleanly outside terrain corners (r > 340m)!
  const ringSegs = 360;
  const radii = [346, 380, 420, 466, 516, 568, 622];
  const bands = radii.length;
  const positions: number[] = [];
  const colors: number[] = [];

  const talusCol = new THREE.Color(0xa67c56);
  const strataRedCol = new THREE.Color(0x9e5332);
  const cliffOchreCol = new THREE.Color(0xc57f4e);
  const capSandCol = new THREE.Color(0xe6c391);
  const desertHazeCol = new THREE.Color(0xe6c89d);
  const tmpCol = new THREE.Color();

  const mesaProfile = (ang: number, phase: number) => {
    const raw =
      0.52 +
      Math.sin(ang * 5.0 + phase) * 0.24 +
      Math.cos(ang * 11.0 - phase * 1.2) * 0.16 +
      Math.sin(ang * 23.0 + phase * 1.7) * 0.08;
    const clamped = Math.max(0.08, Math.min(1.0, raw));
    return Math.round(clamped * 6.0) / 6.0;
  };

  for (let i = 0; i < ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const lowShelf = 16 + mesaProfile(a, 0.4) * 32;
    const midMesa = 28 + mesaProfile(a, 1.8) * 68 + 45 * smoothstep(0.8, 0.98, Math.sin(a * 3 + 0.5));
    const farButte = 40 + mesaProfile(a, 3.1) * 70;

    const heights = [-12, lowShelf * 0.65, lowShelf, lowShelf * 0.85, midMesa, farButte * 0.88, -26];

    for (let b = 0; b < bands; b++) {
      const r = radii[b];
      const y = heights[b];
      positions.push(ca * r, y, sa * r);

      const strata = 0.5 + 0.5 * Math.sin(y * 0.55);
      tmpCol.copy(talusCol).lerp(strataRedCol, strata * 0.65).lerp(cliffOchreCol, Math.min(1, y / 44));
      if (b === 2 || b === 4) {
        tmpCol.lerp(capSandCol, 0.42);
      }
      const distFade = b >= 4 ? (b - 3) * 0.22 : 0;
      tmpCol.lerp(desertHazeCol, distFade);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  const mGeo = buildHorizonRing(positions, colors, bands);

  // Smooth stratified red-rock sandstone canyon shader + golden desert atmospheric haze!
  const mMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(82, 98, -62).normalize() },
      uFogColor: { value: new THREE.Color(0xdfceb2) },
    },
    vertexShader: `
      attribute vec3 color;
      varying vec3 vCol;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      void main() {
        vCol = color;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vWNorm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      varying vec3 vCol;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      void main() {
        vec3 n = normalize(vWNorm);
        float n1 = vnoise(vWPos.xz * 0.035);
        float strata = 0.5 + 0.5 * sin(vWPos.y * 0.62 + n1 * 3.5);
        float fineBand = 0.5 + 0.5 * sin(vWPos.y * 2.1 + n1 * 5.0);
        vec3 redRock = vec3(0.30, 0.19, 0.13);
        vec3 ochreRock = vec3(0.44, 0.31, 0.21);
        vec3 capSand = vec3(0.55, 0.44, 0.33);
        vec3 albedo = mix(redRock, ochreRock, strata * 0.72 + fineBand * 0.28) * mix(vec3(1.0), vCol, 0.18);
        albedo = mix(albedo, capSand, smoothstep(0.68, 0.92, n.y));
        float ndl = clamp(dot(n, uSunDir) * 0.65 + 0.45 + (fineBand - 0.5) * 0.16, 0.0, 1.0);
        vec3 lit = albedo * mix(vec3(0.58, 0.54, 0.54), vec3(1.04, 0.97, 0.88), ndl);
        float dist = length(vWPos - cameraPosition);
        float haze = smoothstep(320.0, 620.0, dist) * 0.50 + (1.0 - smoothstep(0.0, 26.0, vWPos.y)) * 0.38;
        vec3 finalCol = mix(lit, uFogColor, clamp(haze, 0.0, 0.88));
        gl_FragColor = vec4(finalCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesas = new THREE.Mesh(mGeo, mMat);
  group.add(mesas);

  return group;
}
