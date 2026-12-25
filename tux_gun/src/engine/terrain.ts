import * as THREE from 'three';
import { getZoneLabel } from '../i18n';
import type { Language, MapId } from '../types';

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
    const ridgeNoise = 1 + 0.35 * Math.sin(x * 0.09) * Math.cos(z * 0.08);
    h += rim * rim * 26 * ridgeNoise;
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
    const mesaStep = 1 + 0.3 * Math.sin(x * 0.06) * Math.cos(z * 0.065);
    h += rim * rim * 34 * mesaStep;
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
 * Generates the single vertex-colored alpine terrain mesh (1 draw call!).
 */
export function buildTerrainMesh(snowTexture: THREE.Texture, segments = 112): THREE.Mesh {
  const totalSize = MAP_HALF_SIZE * 2 + 56;
  const geom = new THREE.PlaneGeometry(totalSize, totalSize, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const normalTmp = new THREE.Vector3();

  const snowCol = new THREE.Color(0xf1f7fd);
  const snowShadowCol = new THREE.Color(0xc2d6e8);
  const vergeCol = new THREE.Color(0x8291a0);
  const roadCol = new THREE.Color(0x4b5664);
  const rockCol = new THREE.Color(0x5d6a78);
  const rockDarkCol = new THREE.Color(0x424d59);
  const iceCol = new THREE.Color(0x88b9d8);
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    getTerrainNormal(x, z, normalTmp);
    const slope = 1 - normalTmp.y;
    const roadMix = getRoadBlend(x, z);

    // Base alpine snow with subtle wind-drift tonal shading
    const drift = 0.5 + 0.5 * Math.sin(x * 0.068 + Math.cos(z * 0.04) * 1.3) * Math.cos(z * 0.056);
    col.copy(snowShadowCol).lerp(snowCol, drift * 0.72 + 0.28);

    if (y < -0.25) {
      const iceMix = Math.min(1, (-0.25 - y) * 1.1);
      col.lerp(iceCol, iceMix);
    }

    if (slope > 0.11) {
      const rockMix = Math.min(1, (slope - 0.11) * 5.2);
      const darkCliff = Math.min(1, Math.max(0, (slope - 0.24) * 4.5));
      col.lerp(rockCol, rockMix).lerp(rockDarkCol, darkCliff * 0.55);
    }

    // Smooth road shoulder gravel/slush transition into crisp tarmac center
    if (roadMix > 0.01 && y >= -0.45) {
      if (roadMix < 0.65) {
        col.lerp(vergeCol, roadMix / 0.65);
      } else {
        col.lerp(vergeCol, 1).lerp(roadCol, (roadMix - 0.65) / 0.35);
      }
    }

    if (y > 8) {
      col.lerp(snowCol, Math.min(0.48, (y - 8) * 0.03));
    }

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  const mat = new THREE.MeshLambertMaterial({
    map: snowTexture,
    vertexColors: true,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

/**
 * Generates the single vertex-colored desert-steppe canyon terrain mesh for Iron Arc Basin (1 draw call!).
 */
export function buildIronTerrainMesh(desertTexture: THREE.Texture, segments = 128): THREE.Mesh {
  const totalSize = IRON_MAP_HALF_SIZE * 2 + 80;
  const geom = new THREE.PlaneGeometry(totalSize, totalSize, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const normalTmp = new THREE.Vector3();

  const sandLight = new THREE.Color(0xdec598);
  const sandWarm = new THREE.Color(0xc29b68);
  const wadiClay = new THREE.Color(0x8e6742);
  const vergeDust = new THREE.Color(0x8a7964);
  const roadCol = new THREE.Color(0x484e56);
  const cliffRock = new THREE.Color(0x8b5235);
  const cliffDark = new THREE.Color(0x633a25);
  const ridgeCap = new THREE.Color(0xd7b382);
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
    col.copy(sandWarm).lerp(sandLight, patch * 0.76 + 0.24);

    if (y < -0.9) {
      const wadiMix = Math.min(1, (-0.9 - y) * 0.42);
      col.lerp(wadiClay, wadiMix);
    }

    if (slope > 0.095) {
      const rockMix = Math.min(1, (slope - 0.095) * 5.6);
      const strata = 0.5 + 0.5 * Math.sin(y * 2.4);
      col.lerp(cliffRock, rockMix).lerp(cliffDark, rockMix * strata * 0.38);
    }

    if (roadMix > 0.01) {
      if (roadMix < 0.55) {
        col.lerp(vergeDust, roadMix / 0.55);
      } else {
        col.lerp(vergeDust, 1).lerp(roadCol, (roadMix - 0.55) / 0.45);
      }
    }

    if (y > 9) {
      col.lerp(cliffRock, Math.min(0.68, (y - 9) * 0.032));
    } else if (y > 4.5 && slope <= 0.1 && roadMix < 0.2) {
      col.lerp(ridgeCap, 0.36);
    }

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.computeVertexNormals();

  const mat = new THREE.MeshLambertMaterial({
    map: desertTexture,
    vertexColors: true,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain_iron_basin';
  return mesh;
}

/**
 * Lightweight gradient sky dome + multi-ridge crisp alpine mountain silhouette horizon ring (2 draw calls total).
 */
export function buildSkyAndMountains(): THREE.Group {
  const group = new THREE.Group();

  const skyGeo = new THREE.SphereGeometry(430, 28, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1f568e) },
      midColor: { value: new THREE.Color(0x7cb2dc) },
      horizonColor: { value: new THREE.Color(0xddebf7) },
      sunDir: { value: new THREE.Vector3(0.55, 0.52, -0.65).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        float sunAmt = max(dot(d, sunDir), 0.0);

        vec3 sky = mix(horizonColor, midColor, smoothstep(0.0, 0.27, h));
        sky = mix(sky, topColor, smoothstep(0.22, 0.86, h));
        // Soft atmospheric horizon scattering glow toward the sun
        sky += vec3(0.95, 0.88, 0.78) * pow(sunAmt, 4.0) * (1.0 - smoothstep(0.0, 0.42, h)) * 0.24;

        if (d.y > 0.03) {
          vec2 uv = d.xz / (d.y + 0.21) * 1.48;
          float n1 = vnoise(uv);
          float n2 = vnoise(uv * 2.35 + vec2(4.1, 1.7));
          float n3 = vnoise(uv * 5.2 - vec2(2.3, 6.4));
          float fbm = n1 * 0.56 + n2 * 0.30 + n3 * 0.14;
          float cloudMask = smoothstep(0.52, 0.80, fbm) * smoothstep(0.03, 0.20, d.y) * (1.0 - smoothstep(0.70, 0.96, d.y));
          // Silver-lined backlit sunlit cumulus rim & cool alpine underside
          float cloudLit = smoothstep(0.42, 0.86, n1 * 0.65 + sunAmt * 0.42);
          vec3 cloudShadow = vec3(0.74, 0.83, 0.92);
          vec3 cloudBright = mix(vec3(0.96, 0.98, 1.0), vec3(1.0, 0.96, 0.88), pow(sunAmt, 3.0));
          vec3 cloudCol = mix(cloudShadow, cloudBright, cloudLit);
          sky = mix(sky, cloudCol, cloudMask * 0.66);
        }

        sky += vec3(1.0, 0.94, 0.80) * pow(sunAmt, 28.0) * 0.52;
        sky += vec3(1.0, 0.98, 0.92) * smoothstep(0.9965, 0.9992, sunAmt) * 0.98;
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // Two-tier layered Alpine mountain horizon (foothill ridge + dramatic snow-capped peaks in 1 draw call!)
  const ringSegs = 88;
  const r0 = 172;
  const r1 = 212;
  const r2 = 278;
  const r3 = 345;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const footCol = new THREE.Color(0x556c82);
  const rockMidCol = new THREE.Color(0x6d8299);
  const peakCol = new THREE.Color(0xf2f8fd);
  const tmpCol = new THREE.Color();

  for (let i = 0; i <= ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    const footH = 17 + Math.sin(a * 7 + 1.1) * 7 + Math.cos(a * 15 - 0.5) * 4.5;
    const peakH =
      44 +
      Math.sin(a * 5 + 0.4) * 20 +
      Math.cos(a * 11 - 1.2) * 15 +
      Math.sin(a * 19 + 2.3) * 9;

    // Row 0: inner valley floor base
    positions.push(ca * r0, 2, sa * r0);
    colors.push(footCol.r, footCol.g, footCol.b);

    // Row 1: mid-ground rocky foothill ridge
    positions.push(ca * r1, footH, sa * r1);
    tmpCol.copy(footCol).lerp(rockMidCol, 0.55).lerp(peakCol, Math.min(0.45, Math.max(0, (footH - 16) / 24)));
    colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

    // Row 2: towering jagged snow-capped alpine crest
    positions.push(ca * r2, peakH, sa * r2);
    tmpCol.copy(rockMidCol).lerp(peakCol, Math.min(1, Math.max(0.15, (peakH - 18) / 40)));
    colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

    // Row 3: far backdrop skirt
    positions.push(ca * r3, -16, sa * r3);
    colors.push(rockMidCol.r * 0.85, rockMidCol.g * 0.88, rockMidCol.b * 0.94);
  }

  for (let i = 0; i < ringSegs; i++) {
    const b = i * 4;
    const n = (i + 1) * 4;
    for (let k = 0; k < 3; k++) {
      indices.push(b + k, n + k, b + k + 1);
      indices.push(b + k + 1, n + k, n + k + 1);
    }
  }

  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mGeo.setIndex(indices);
  mGeo.computeVertexNormals();

  const mMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const mountains = new THREE.Mesh(mGeo, mMat);
  group.add(mountains);

  return group;
}

/**
 * Warm golden desert sky dome + stratified red-ochre sandstone mesa ring for Iron Arc Basin (2 draw calls total!).
 */
export function buildDesertSkyAndMesas(): THREE.Group {
  const group = new THREE.Group();

  const skyGeo = new THREE.SphereGeometry(560, 28, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x1d5890) },
      midColor: { value: new THREE.Color(0x73a5ce) },
      horizonColor: { value: new THREE.Color(0xedcf9e) },
      sunDir: { value: new THREE.Vector3(0.62, 0.44, -0.65).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      varying vec3 vWorldDir;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        float sunAmt = max(dot(d, sunDir), 0.0);

        vec3 sky = mix(horizonColor, midColor, smoothstep(0.0, 0.30, h));
        sky = mix(sky, topColor, smoothstep(0.25, 0.88, h));
        // Warm golden-amber desert horizon dust scatter
        sky += vec3(1.0, 0.78, 0.46) * pow(sunAmt, 3.2) * (1.0 - smoothstep(0.0, 0.44, h)) * 0.34;

        if (d.y > 0.05) {
          vec2 uv = d.xz / (d.y + 0.24) * 1.25;
          float n1 = vnoise(uv);
          float n2 = vnoise(uv * 2.4 + vec2(3.2, 1.4));
          float n3 = vnoise(uv * 5.0 - vec2(1.8, 4.9));
          float fbm = n1 * 0.58 + n2 * 0.28 + n3 * 0.14;
          float cloud = smoothstep(0.58, 0.84, fbm) * smoothstep(0.05, 0.24, d.y) * (1.0 - smoothstep(0.65, 0.94, d.y));
          float lit = smoothstep(0.38, 0.84, n1 * 0.6 + sunAmt * 0.45);
          vec3 cloudCol = mix(vec3(0.86, 0.78, 0.67), vec3(1.0, 0.95, 0.84), lit);
          sky = mix(sky, cloudCol, cloud * 0.48);
        }

        sky += vec3(1.0, 0.84, 0.56) * pow(sunAmt, 20.0) * 0.68;
        sky += vec3(1.0, 0.96, 0.86) * smoothstep(0.996, 0.999, sunAmt) * 0.98;
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // Distant 360-degree terraced two-tier sandstone mesas with geological strata bands (1 draw call!)
  const ringSegs = 92;
  const r0 = 258;
  const r1 = 315;
  const r2 = 385;
  const r3 = 468;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const baseCol = new THREE.Color(0x8e6142);
  const strataCol = new THREE.Color(0xa6633d);
  const cliffCol = new THREE.Color(0xbf7d4f);
  const capCol = new THREE.Color(0xe0b988);
  const tmpCol = new THREE.Color();

  for (let i = 0; i <= ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    const lowShelfH = Math.min(28, Math.max(10, Math.round((18 + Math.sin(a * 6 + 0.3) * 8 + Math.cos(a * 13) * 4) / 5) * 5));
    const rawH =
      46 +
      Math.sin(a * 4 + 0.8) * 19 +
      Math.cos(a * 9 - 0.6) * 13 +
      Math.sin(a * 17 + 1.4) * 7;
    const mesaH = Math.min(68, Math.max(24, Math.round(rawH / 8) * 8));

    positions.push(ca * r0, 2, sa * r0);
    colors.push(baseCol.r, baseCol.g, baseCol.b);

    positions.push(ca * r1, lowShelfH, sa * r1);
    tmpCol.copy(baseCol).lerp(strataCol, 0.65);
    colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

    positions.push(ca * r2, mesaH, sa * r2);
    tmpCol.copy(cliffCol).lerp(capCol, Math.min(1, (mesaH - 22) / 38));
    colors.push(tmpCol.r, tmpCol.g, tmpCol.b);

    positions.push(ca * r3, -18, sa * r3);
    colors.push(baseCol.r * 0.82, baseCol.g * 0.78, baseCol.b * 0.72);
  }

  for (let i = 0; i < ringSegs; i++) {
    const b = i * 4;
    const n = (i + 1) * 4;
    for (let k = 0; k < 3; k++) {
      indices.push(b + k, n + k, b + k + 1);
      indices.push(b + k + 1, n + k, n + k + 1);
    }
  }

  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mGeo.setIndex(indices);
  mGeo.computeVertexNormals();

  const mMat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const mesas = new THREE.Mesh(mGeo, mMat);
  group.add(mesas);

  return group;
}
