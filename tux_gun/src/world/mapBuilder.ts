import * as THREE from 'three';
import { dressGround } from './groundDetail';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CapturePointDef, MapId, QualityPreset, Team, VehicleType } from '../types';
import {
  CollisionWorld,
  type BoxCollider,
  type ColliderSurface,
  type CylinderCollider,
  type RampDir,
} from '../engine/collision';
import {
  buildSkyAndMountains,
  buildTerrainMesh,
  getTerrainHeight,
  isOnRoad,
  OUTPOST_TERRAIN,
  PLAYABLE_BOUND,
  type TerrainProvider,
} from '../engine/terrain';
import type { TextureLibrary } from '../engine/textures';
import type { AssetBank } from '../engine/assetLoader';
import { createWorldPbrMaterials, InstancedPropCollector } from './pbrWorldMaterials';
import { buildIronBasinMap } from './ironBasinMap';

export interface NavNode {
  id: number;
  x: number;
  y: number;
  z: number;
  neighbors: number[];
  tag?: string;
}

export interface MinimapRect {
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
}

export interface ExplosiveBarrel {
  id: number;
  mesh: THREE.Mesh;
  collider: BoxCollider | CylinderCollider;
  position: THREE.Vector3;
  alive: boolean;
  respawnTimer: number;
  colliderTag: string;
}

export interface FlagVisual {
  pointId: string;
  code: CapturePointDef['code'];
  flagMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  poleBaseY: number;
  poleHeight: number;
}

export interface SpawnAnchor {
  id: string;
  label: string;
  owner: Team | 'flag';
  flagId?: string;
  points: THREE.Vector3[];
}

export interface VehicleSpawnDef {
  id: string;
  type: VehicleType;
  x: number;
  z: number;
  yaw: number;
  owner: Team | 'flag';
  flagId?: string;
  respawnSec: number;
}

export interface RepairPadDef {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  owner: Team | 'flag';
  flagId?: string;
}

export interface MapAtmosphere {
  bgColor: number;
  fogColor: number;
  fogDensityMult: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  weatherKind: 'snow' | 'dust';
  menuOrbitRadius: number;
  menuOrbitHeight: number;
  shadowSpan: number;
}

export interface BuiltMap {
  mapId: MapId;
  terrain: TerrainProvider;
  atmosphere: MapAtmosphere;
  hqBluePos: [number, number];
  hqRedPos: [number, number];
  root: THREE.Group;
  collision: CollisionWorld;
  capturePoints: CapturePointDef[];
  flagVisuals: FlagVisual[];
  barrels: ExplosiveBarrel[];
  navNodes: NavNode[];
  minimapRects: MinimapRect[];
  spawnAnchors: SpawnAnchor[];
  vehicleSpawns: VehicleSpawnDef[];
  repairPads: RepairPadDef[];
  radarDish: THREE.Object3D;
  beaconLight: THREE.Mesh;
  heliRotor: THREE.Object3D;
  update: (dt: number, elapsed: number) => void;
  prepareView: (camera: THREE.PerspectiveCamera, quality: QualityPreset) => void;
  updateFlagVisual: (pointId: string, owner: Team | null, progress: number, contested: boolean) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export const CAPTURE_POINT_DEFS: CapturePointDef[] = [
  { id: 'flag_a', code: 'A', name: 'Ангар', x: -66, z: 6, radius: 13.5, initialOwner: null },
  { id: 'flag_b', code: 'B', name: 'Радар', x: 64, z: -12, radius: 12.5, initialOwner: null },
  { id: 'flag_c', code: 'C', name: 'Командный пункт', x: 0, z: 0, radius: 14, initialOwner: null },
  { id: 'flag_d', code: 'D', name: 'Склад контейнеров', x: -40, z: 54, radius: 13, initialOwner: 'blue' },
  { id: 'flag_e', code: 'E', name: 'Мост и блокпост', x: 38, z: -54, radius: 13, initialOwner: 'red' },
];

export type MatBucketKey =
  | 'concrete'
  | 'concreteDark'
  | 'hangarMetal'
  | 'containerBlue'
  | 'containerRed'
  | 'containerOlive'
  | 'containerHazard'
  | 'woodCrate'
  | 'sandbag'
  | 'armorPlate'
  | 'asphalt'
  | 'steelDark'
  | 'accentBlue'
  | 'accentRed'
  | 'snowRoof'
  | 'hazardStripe'
  | 'glassTint'
  | 'lampGlow';

export function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Sculpts an organic conifer bough tier with irregular drooping branch tips & inner-bough vertex AO.
 * Open-ended 8-segment cone keeps triangle & shadow-pass cost ultra-low (~16 tris/tier) while preserving jagged pine boughs!
 */
export function buildSculptedConiferTierGeo(
  radius: number,
  height: number,
  yOffset: number,
  radialSegs = 8,
  seed = 17,
  snowTint = false
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(radius, height, radialSegs, 1, true);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(snowTint ? 0xf5fbff : 0xffffff);
  const cBot = new THREE.Color(snowTint ? 0x99b3cc : 0x627c6c);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const normY = (y + height * 0.5) / height; // 0 bottom -> 1 apex
    const ang = Math.atan2(z, x);
    const r = Math.hypot(x, z);

    if (r > 0.01 && normY < 0.9) {
      const lobe = Math.sin(ang * 4 + seed * 1.7) * 0.16 + Math.cos(ang * 3 - seed * 0.9) * 0.07;
      const scaleR = 1.0 + lobe;
      x *= scaleR;
      z *= scaleR;
      y -= Math.max(0, lobe) * height * 0.14;
    }
    pos.setXYZ(i, x, y + yOffset, z);

    tmp.copy(cBot).lerp(cTop, Math.max(0, Math.min(1, normY)));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpts a faceted craggy natural boulder (32 tris — fewer than dodecahedron!) with snow caps or sedimentary strata.
 */
export function buildCraggyBoulderGeo(kind: 'alpine' | 'sandstone'): THREE.BufferGeometry {
  const geo = new THREE.OctahedronGeometry(1.0, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cBase = new THREE.Color(kind === 'alpine' ? 0x556270 : 0x7d4c31);
  const cMid = new THREE.Color(kind === 'alpine' ? 0x7b8998 : 0xb1764c);
  const cTop = new THREE.Color(kind === 'alpine' ? 0xeaf4fc : 0xdcb384);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const n1 = Math.sin(x * 3.1 + y * 2.4) * Math.cos(z * 2.9 - y * 1.7);
    const n2 = Math.sin(z * 5.2 - x * 4.3) * 0.5;
    const disp = 1.0 + n1 * 0.18 + n2 * 0.08;
    x *= disp;
    y *= disp * (y < 0 ? 0.68 : 0.94);
    z *= disp;
    pos.setXYZ(i, x, y, z);

    if (kind === 'alpine') {
      const snowCap = Math.max(0, Math.min(1, (y - 0.25) * 2.1));
      tmp.copy(cBase).lerp(cMid, Math.max(0, Math.min(1, (y + 0.5) * 0.85))).lerp(cTop, snowCap);
    } else {
      const strata = 0.5 + 0.5 * Math.sin(y * 7.5 + 0.6);
      tmp.copy(cBase).lerp(cMid, strata * 0.78 + 0.22);
      if (y > 0.4) tmp.lerp(cTop, Math.min(0.75, (y - 0.4) * 1.6));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ultra-lightweight 16-triangle scrub/rubble cluster for single-draw-call instanced ground clutter.
 */
export function buildGroundClutterGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const specs: Array<[number, number, number, number, number, number]> = [
    [0, 0.22, 0, 0.46, 0.34, 0.46],
    [0.24, 0.16, 0.14, 0.32, 0.25, 0.32],
  ];
  for (const [x, y, z, sx, sy, sz] of specs) {
    const g = new THREE.OctahedronGeometry(1, 0);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged!;
}

export class StaticGeometryBatcher {
  private buckets = new Map<MatBucketKey, THREE.BufferGeometry[]>();

  addBox(
    mat: MatBucketKey,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    rotY = 0,
    rotX = 0,
    rotZ = 0
  ): void {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    // Scale UVs proportionally to world size so concrete/crates don't stretch awkwardly
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const tile = mat.startsWith('container') || mat === 'woodCrate' ? 0 : 0.25;
    if (tile > 0) {
      for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(norm.getX(i));
        const ny = Math.abs(norm.getY(i));
        let uScale = sx * tile;
        let vScale = sy * tile;
        if (nx > 0.5) {
          uScale = sz * tile;
          vScale = sy * tile;
        } else if (ny > 0.5) {
          uScale = sx * tile;
          vScale = sz * tile;
        }
        uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
      }
    }

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ));
    m.compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);

    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(g);
  }

  addCylinder(
    mat: MatBucketKey,
    cx: number,
    cy: number,
    cz: number,
    rt: number,
    rb: number,
    height: number,
    segs = 10,
    rotX = 0,
    rotY = 0,
    rotZ = 0
  ): void {
    const g = new THREE.CylinderGeometry(rt, rb, height, segs);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ));
    m.compose(new THREE.Vector3(cx, cy, cz), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(g);
  }

  addRampPrism(
    mat: MatBucketKey,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    lowY: number,
    highY: number,
    dir: RampDir
  ): void {
    // Build a clean solid wedge mesh (6 vertices -> 8 triangles) so ramps look solid from all angles
    const x0 = minX;
    const x1 = maxX;
    const z0 = minZ;
    const z1 = maxZ;
    const y0 = lowY;
    const y1 = highY;

    // Height at each of the 4 corners
    const h00 = dir === '-x' || dir === '-z' ? y1 : y0;
    const h10 = dir === '+x' || dir === '-z' ? y1 : y0;
    const h01 = dir === '+z' || dir === '-x' ? y1 : y0;
    const h11 = dir === '+x' || dir === '+z' ? y1 : y0;

    // 8 vertices (bottom 4 + top 4) gives completely watertight UV-mapped box warped into a wedge!
    const g = new THREE.BoxGeometry(1, 1, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i) > 0 ? 1 : 0;
      const vy = pos.getY(i) > 0 ? 1 : 0;
      const vz = pos.getZ(i) > 0 ? 1 : 0;
      const wx = vx === 0 ? x0 : x1;
      const wz = vz === 0 ? z0 : z1;
      const topY =
        vx === 0 && vz === 0
          ? h00
          : vx === 1 && vz === 0
            ? h10
            : vx === 0 && vz === 1
              ? h01
              : h11;
      const wy = vy === 0 ? y0 - 0.15 : topY;
      pos.setXYZ(i, wx, wy, wz);
    }
    g.computeVertexNormals();

    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(g);
  }

  /** Recessed service panels and inward-facing guide chevrons at the HQ exits. */
  addGateTrim(z: number, y: number, innerEdge: number, depth: number, height: number): void {
    const side = Math.sign(z);
    const accent = side > 0 ? 'accentBlue' : 'accentRed';
    const face = z + side * depth * 0.5;
    for (const dx of [-1, 1]) {
      const x = dx * (innerEdge + 2.25);
      this.addBox('steelDark', x, y + height * 0.52, face, 4.5, 1.52, 0.09);
      this.addBox(accent, x, y + height - 0.14, face, 4.5, 0.24, 0.16);
      this.addBox('concreteDark', x, y + 0.22, face, 4.5, 0.44, 0.12);
      this.addBox('lampGlow', x - dx * 1.82, y + height * 0.52, face + side * 0.06, 0.085, 0.94, 0.05);
      for (let i = -1; i <= 1; i++) {
        for (const up of [-1, 1]) {
          this.addBox(accent, x + i * 0.95, y + height * 0.52 + up * 0.24, face + side * 0.06,
            0.22, 0.77, 0.06, 0, 0, -up * dx * 0.72);
        }
      }
    }
  }

  buildMeshes(materials: Record<MatBucketKey, THREE.Material>, targetGroup: THREE.Group): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [key, geos] of this.buckets.entries()) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.castShadow = key !== 'asphalt' && key !== 'snowRoof';
      mesh.receiveShadow = true;
      mesh.name = `static_${key}`;
      targetGroup.add(mesh);
      meshes.push(mesh);
    }
    return meshes;
  }
}

export function buildTuxOutpostMap(
  textures: TextureLibrary,
  shadowsEnabled: boolean,
  assets?: AssetBank
): BuiltMap {
  const root = new THREE.Group();
  const collision = new CollisionWorld();
  const batcher = new StaticGeometryBatcher();
  const props = new InstancedPropCollector(assets);
  const minimapRects: MinimapRect[] = [];
  const barrels: ExplosiveBarrel[] = [];
  const flagVisuals: FlagVisual[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const extraDisposers: Array<() => void> = [];
  const extraShadowCasters: THREE.Object3D[] = [];
  const pbr = assets?.pbr ?? textures.pbr;

  // 1. Sky dome + mountain massif + multi-layer PBR alpine terrain
  const skyGroup = buildSkyAndMountains();
  root.add(skyGroup);
  skyGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      disposableGeos.push(mesh.geometry);
      if (Array.isArray(mesh.material)) disposableMats.push(...mesh.material);
      else if (mesh.material) disposableMats.push(mesh.material);
    }
  });

  const terrainMesh = buildTerrainMesh(textures.snowGround, 148, pbr);
  terrainMesh.receiveShadow = shadowsEnabled;
  root.add(terrainMesh);
  disposableGeos.push(terrainMesh.geometry);
  disposableMats.push(terrainMesh.material as THREE.Material);

  // Full Poly Haven PBR MeshStandardMaterials with Albedo + NormalGL + ARM maps!
  const mats: Record<MatBucketKey, THREE.Material> = createWorldPbrMaterials(textures, 'alpine', pbr);
  disposableMats.push(...Object.values(mats));

  const containerTintMap: Partial<Record<MatBucketKey, number>> = {
    containerBlue: 0x86aed2,
    containerRed: 0xcf7870,
    containerOlive: 0x94ab8f,
    containerHazard: 0xdcb16a,
  };

  // Helper to place solid box with visual (upgrading solid containers/sandbags/crates to CC0 GLB instances!) + exact collision + minimap
  const addSolid = (
    mat: MatBucketKey,
    cx: number,
    bottomY: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    surface: ColliderSurface,
    mapColor?: string
  ) => {
    const cy = bottomY + sy * 0.5;
    let placedGlb = false;

    if (
      mat in containerTintMap &&
      Math.min(sx, sz) >= 2.2 &&
      Math.max(sx, sz) >= 5.5 &&
      sy >= 2.4 &&
      props.has('shipping_container')
    ) {
      placedGlb = props.addFitted('shipping_container', cx, bottomY, cz, sx, sy, sz, 0, containerTintMap[mat]);
    } else if (mat === 'sandbag' && props.has('sandbag_wall')) {
      placedGlb = props.addTiledRow('sandbag_wall', cx, bottomY, cz, sx, sy, sz, 2.35, 0xe8dfd0);
    } else if (mat === 'woodCrate' && props.has('military_crate')) {
      placedGlb = props.addFitted('military_crate', cx, bottomY, cz, sx, sy, sz, 0);
    }

    if (!placedGlb) {
      batcher.addBox(mat, cx, cy, cz, sx, sy, sz);
    }
    collision.addBox(cx, cy, cz, sx, sy, sz, surface);
    if (mapColor) {
      minimapRects.push({ x: cx, z: cz, w: sx, d: sz, color: mapColor });
    }
  };

  // Helper for walkable ramp (visual wedge + exact analytic sloped ramp collider for players & bullets!)
  const addWalkableRamp = (
    mat: MatBucketKey,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    lowY: number,
    highY: number,
    dir: RampDir,
    surface: ColliderSurface
  ) => {
    batcher.addRampPrism(mat, minX, maxX, minZ, maxZ, lowY, highY, dir);
    collision.addRamp(minX, maxX, minZ, maxZ, lowY, highY, dir, surface);
  };

  const addSandbagLine = (cx: number, cz: number, sx: number, sz: number) => {
    const y = getTerrainHeight(cx, cz);
    addSolid('sandbag', cx, y - 0.1, cz, sx, 1.18, sz, 'sandbag');
  };

  const addCrateCluster = (x: number, z: number, baseY?: number) => {
    const y = baseY ?? getTerrainHeight(x, z);
    addSolid('woodCrate', x, y, z, 1.8, 1.5, 1.8, 'wood');
    addSolid('woodCrate', x + 1.9, y, z + 0.35, 1.5, 1.2, 1.5, 'wood');
    addSolid('woodCrate', x + 0.2, y + 1.5, z - 0.1, 1.2, 1.1, 1.2, 'wood');
    // Military storytelling clutter: Poly Haven 7.62mm ammo box & fuel jerrycan nestled beside crates!
    if (props.has('ammo_box')) {
      props.addFitted('ammo_box', x - 1.05, y, z + 0.65, 0.38, 0.44, 0.72, 0.45);
    }
    if (props.has('jerry_can')) {
      props.addFitted('jerry_can', x + 1.45, y, z - 0.85, 0.32, 0.56, 0.45, -0.35);
    }
  };

  // Tactical outpost floodlight mast (clean CC0 street_lamp poles in yards; realistic mobile light_tower at HQs!)
  const getUniformHeight = (id: 'light_tower' | 'street_lamp', tw: number, th: number, td: number): number => {
    const m = assets?.getModel(id);
    if (!m) return th;
    const u = Math.min(tw / Math.max(1e-4, m.dims.x), th / Math.max(1e-4, m.dims.y), td / Math.max(1e-4, m.dims.z));
    return m.dims.y * u;
  };
  const addLampPost = (x: number, z: number, facingRad = 0) => {
    const y = getTerrainHeight(x, z);
    const isHqPad = Math.abs(z) > 72;
    const useLightTower = isHqPad && props.has('light_tower');
    const mastH = useLightTower ? getUniformHeight('light_tower', 1.75, 4.9, 2.25) : 6.8;
    collision.addBox(x, y + 0.32, z, 0.72, 0.64, 0.72, 'concrete');
    collision.addCylinder(x, y + 0.64, y + mastH, z, 0.16, 'metal');
    if (useLightTower) {
      props.addFitted('light_tower', x, y, z, 1.75, 4.9, 2.25, facingRad, undefined, true);
      batcher.addBox('lampGlow', x + Math.sin(facingRad) * 0.16, y + mastH * 0.88, z + Math.cos(facingRad) * 0.16, 0.62, 0.16, 0.22, facingRad);
    } else if (props.has('street_lamp')) {
      props.addFitted('street_lamp', x, y, z, 3.6, 6.9, 0.9, facingRad + Math.PI * 0.5, 0x8ea0b2, true);
      const h = getUniformHeight('street_lamp', 3.6, 6.9, 0.9);
      for (const s of [-1, 1]) {
        batcher.addBox('lampGlow', x + s * Math.sin(facingRad) * 1.15, y + h * 0.96, z + s * Math.cos(facingRad) * 1.15, 0.48, 0.12, 0.28, facingRad);
      }
    } else {
      batcher.addCylinder('steelDark', x, y + 3.4, z, 0.12, 0.18, 6.8, 7);
      batcher.addBox('concreteDark', x, y + 0.32, z, 0.72, 0.64, 0.72);
      const armX = x + Math.sin(facingRad) * 0.75;
      const armZ = z + Math.cos(facingRad) * 0.75;
      batcher.addBox('steelDark', armX, y + 6.72, armZ, 0.34, 0.18, 1.6, facingRad);
      batcher.addBox('lampGlow', x + Math.sin(facingRad) * 1.25, y + 6.58, z + Math.cos(facingRad) * 1.25, 0.56, 0.12, 0.34, facingRad);
    }
  };

  // Shared barrel geometry/material (upgraded to ribbed PBR oil_drum_red GLB when loaded!)
  const drumAsset = assets?.getModel('oil_drum_red');
  const useDrumGlb = Boolean(drumAsset && drumAsset.parts.length > 0);
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.22, 12);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.45 });
  const barrelStripeGeo = new THREE.CylinderGeometry(0.435, 0.435, 0.22, 12);
  const barrelStripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55, metalness: 0.15 });
  disposableGeos.push(barrelGeo, barrelStripeGeo);
  disposableMats.push(barrelMat, barrelStripeMat);

  let nextBarrelId = 1;
  const addExplosiveBarrel = (x: number, z: number, overrideY?: number) => {
    const y = overrideY ?? getTerrainHeight(x, z);
    const id = nextBarrelId++;
    const tag = `barrel:${id}`;
    let mesh: THREE.Mesh;
    if (useDrumGlb && drumAsset) {
      const p = drumAsset.parts[0];
      mesh = new THREE.Mesh(p.geometry, p.material);
      const sx = 0.86 / Math.max(0.001, drumAsset.dims.x);
      const sy = 1.24 / Math.max(0.001, drumAsset.dims.y);
      const sz = 0.86 / Math.max(0.001, drumAsset.dims.z);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(x, y, z);
      mesh.rotation.y = id * 1.37;
    } else {
      mesh = new THREE.Mesh(barrelGeo, barrelMat);
      const stripe = new THREE.Mesh(barrelStripeGeo, barrelStripeMat);
      mesh.add(stripe);
      mesh.position.set(x, y + 0.61, z);
    }
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    root.add(mesh);

    // Exact cylindrical barrel hitbox (no invisible square corners!)
    const collider = collision.addCylinder(x, y, y + 1.22, z, 0.43, 'metal', tag);
    barrels.push({
      id,
      mesh,
      collider,
      position: new THREE.Vector3(x, y + 0.61, z),
      alive: true,
      respawnTimer: 0,
      colliderTag: tag,
    });
  };

  // =========================================================================
  // ZONE 1: HQ BLUE — «БАЗА ЯДРО» (South: x=0, z=+96)
  // =========================================================================
  const hqBlueY = getTerrainHeight(0, 96);
  // Concrete base apron (top flush at +0.015m so feet, contact shadows & deployable rings sit cleanly above)
  batcher.addBox('asphalt', 0, hqBlueY - 0.045, 96, 36, 0.12, 26);

  // Helipad decal plane (PBR concrete-tarmac matte sheen with polygonOffset to prevent distance Z-fighting)
  const helipadMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.MeshStandardMaterial({
      map: textures.helipad,
      roughness: 0.82,
      metalness: 0.06,
      envMapIntensity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  helipadMesh.rotation.x = -Math.PI / 2;
  helipadMesh.position.set(-10, hqBlueY + 0.032, 97);
  helipadMesh.receiveShadow = true;
  root.add(helipadMesh);
  disposableGeos.push(helipadMesh.geometry);
  disposableMats.push(helipadMesh.material as THREE.Material);

  // Parked Tactical Rescue Helicopter on Blue Helipad (CC0 military-transport-helicopter GLB + matched hitboxes!)
  const heliX = -10;
  const heliZ = 97;
  const heliGlb = assets?.createFittedGroup('helicopter', 11.4, 4.4, 12.6, {
    ownedMaterials: disposableMats,
    castShadow: shadowsEnabled,
    receiveShadow: true,
    uniformScale: true,
    rotY: Math.PI,
    colorTint: 0x9ec0d8,
    envMapIntensity: 1.05,
  });
  const heliOffZ = heliGlb ? 0.6 : 0;
  collision.addBox(heliX, hqBlueY + 1.85, heliZ + heliOffZ, 2.9, 2.5, 6.2, 'metal');
  minimapRects.push({ x: heliX, z: heliZ + heliOffZ, w: 2.9, d: 6.2, color: '#335c81' });
  collision.addBox(heliX, hqBlueY + 1.35, heliZ + heliOffZ - 3.3, 2.45, 1.2, 1.4, 'metal');
  collision.addBox(heliX, hqBlueY + 2.1, heliZ + heliOffZ - 2.65, 2.35, 1.0, 1.45, 'metal');
  collision.addBox(heliX, hqBlueY + 3.25, heliZ + heliOffZ - 0.5, 2.15, 1.2, 2.6, 'metal');
  collision.addBox(heliX, hqBlueY + 1.9, heliZ + heliOffZ + 5.2, 0.85, 1.0, 4.7, 'metal');
  collision.addBox(heliX, hqBlueY + 2.75, heliZ + heliOffZ + 7.3, 0.28, 2.3, 1.35, 'metal');
  collision.addBox(heliX, hqBlueY + 1.95, heliZ + heliOffZ + 6.4, 2.6, 0.16, 0.65, 'metal');

  if (heliGlb) {
    heliGlb.position.set(heliX, hqBlueY + 0.04, heliZ + heliOffZ);
    root.add(heliGlb);
    heliGlb.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) extraShadowCasters.push(o);
    });
    batcher.addBox('lampGlow', heliX, hqBlueY + 1.05, heliZ + heliOffZ - 3.9, 0.52, 0.2, 0.12);
  } else {
    batcher.addBox('armorPlate', heliX, hqBlueY + 1.65, heliZ, 2.8, 2.1, 6.2);
    batcher.addBox('accentBlue', heliX, hqBlueY + 1.35, heliZ - 3.3, 2.45, 1.1, 1.4);
    batcher.addBox('glassTint', heliX, hqBlueY + 2.05, heliZ - 2.65, 2.35, 0.9, 1.6, 0, 0.35);
    batcher.addCylinder('steelDark', heliX - 0.75, hqBlueY + 2.75, heliZ - 0.5, 0.34, 0.38, 2.2, 8, Math.PI / 2);
    batcher.addCylinder('steelDark', heliX + 0.75, hqBlueY + 2.75, heliZ - 0.5, 0.34, 0.38, 2.2, 8, Math.PI / 2);
    batcher.addBox('armorPlate', heliX, hqBlueY + 1.85, heliZ + 5.2, 0.85, 0.95, 4.7);
    batcher.addBox('accentBlue', heliX, hqBlueY + 2.65, heliZ + 7.3, 0.26, 2.2, 1.35);
    batcher.addBox('steelDark', heliX + 0.24, hqBlueY + 3.15, heliZ + 7.35, 0.14, 1.45, 0.14);
    batcher.addBox('steelDark', heliX + 0.24, hqBlueY + 3.15, heliZ + 7.35, 0.14, 0.14, 1.45);
    batcher.addBox('glassTint', heliX - 1.42, hqBlueY + 1.85, heliZ - 0.5, 0.08, 0.85, 2.1);
    batcher.addBox('glassTint', heliX + 1.42, hqBlueY + 1.85, heliZ - 0.5, 0.08, 0.85, 2.1);
    batcher.addBox('hazardStripe', heliX + 1.48, hqBlueY + 2.48, heliZ - 0.8, 0.28, 0.22, 0.55);
    batcher.addCylinder('steelDark', heliX - 0.75, hqBlueY + 2.75, heliZ + 0.78, 0.24, 0.3, 0.45, 8, Math.PI / 2);
    batcher.addCylinder('steelDark', heliX + 0.75, hqBlueY + 2.75, heliZ + 0.78, 0.24, 0.3, 0.45, 8, Math.PI / 2);
    batcher.addBox('armorPlate', heliX, hqBlueY + 1.95, heliZ + 6.4, 2.6, 0.14, 0.65);
    batcher.addBox('lampGlow', heliX, hqBlueY + 1.1, heliZ - 4.02, 0.65, 0.24, 0.1);
    batcher.addBox('steelDark', heliX - 1.5, hqBlueY + 0.22, heliZ, 0.22, 0.22, 5.6);
    batcher.addBox('steelDark', heliX + 1.5, hqBlueY + 0.22, heliZ, 0.22, 0.22, 5.6);
    batcher.addBox('steelDark', heliX - 1.15, hqBlueY + 0.55, heliZ - 1.4, 0.18, 0.75, 0.18, 0, 0, 0.35);
    batcher.addBox('steelDark', heliX + 1.15, hqBlueY + 0.55, heliZ - 1.4, 0.18, 0.75, 0.18, 0, 0, -0.35);
    batcher.addBox('steelDark', heliX - 1.15, hqBlueY + 0.55, heliZ + 1.4, 0.18, 0.75, 0.18, 0, 0, 0.35);
    batcher.addBox('steelDark', heliX + 1.15, hqBlueY + 0.55, heliZ + 1.4, 0.18, 0.75, 0.18, 0, 0, -0.35);
  }

  const heliRotor = new THREE.Group();
  heliRotor.position.set(heliX, hqBlueY + 3.05, heliZ);
  heliRotor.visible = !heliGlb; // GLB helicopter already includes static rotor blades!
  const bladeGeo = new THREE.BoxGeometry(10.8, 0.06, 0.32);
  const hubGeo = new THREE.CylinderGeometry(0.36, 0.44, 0.3, 10);
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.65 });
  const b1 = new THREE.Mesh(bladeGeo, bladeMat);
  const b2 = new THREE.Mesh(bladeGeo, bladeMat);
  const hub = new THREE.Mesh(hubGeo, bladeMat);
  b2.rotation.y = Math.PI / 2;
  heliRotor.add(b1, b2, hub);
  root.add(heliRotor);
  disposableGeos.push(bladeGeo, hubGeo);
  disposableMats.push(bladeMat);

  // HQ Blue protective perimeter walls & bunkers (3 clean exits: W, C, E)
  addSolid('concrete', -12, hqBlueY, 83, 12, 2.8, 1.2, 'concrete', '#64748b');
  addSolid('concrete', 12, hqBlueY, 83, 12, 2.8, 1.2, 'concrete', '#64748b');
  addSolid('accentBlue', -12, hqBlueY + 2.5, 82.9, 11.8, 0.35, 1.3, 'concrete');
  addSolid('accentBlue', 12, hqBlueY + 2.5, 82.9, 11.8, 0.35, 1.3, 'concrete');
  addSolid('containerBlue', 12, hqBlueY, 96, 3.2, 3.1, 8.2, 'metal', '#24588c');
  addCrateCluster(6.5, 92, hqBlueY);
  addSandbagLine(0, 80, 6.2, 1.1);

  // =========================================================================
  // ZONE 2: HQ RED — «ПЛАЦДАРМ РУТ» (North: x=0, z=-96)
  // =========================================================================
  const hqRedY = getTerrainHeight(0, -96);
  batcher.addBox('asphalt', 0, hqRedY - 0.045, -96, 36, 0.12, 26);

  addSolid('concrete', -12, hqRedY, -83, 12, 2.8, 1.2, 'concrete', '#64748b');
  addSolid('concrete', 12, hqRedY, -83, 12, 2.8, 1.2, 'concrete', '#64748b');
  addSolid('accentRed', -12, hqRedY + 2.5, -82.9, 11.8, 0.35, 1.3, 'concrete');
  addSolid('accentRed', 12, hqRedY + 2.5, -82.9, 11.8, 0.35, 1.3, 'concrete');
  batcher.addGateTrim(83, hqBlueY, 6, 1.2, 2.8);
  batcher.addGateTrim(-83, hqRedY, 6, 1.2, 2.8);
  addSolid('containerRed', -12, hqRedY, -96, 3.2, 3.1, 8.2, 'metal', '#8c2d2d');
  addSolid('containerOlive', 12, hqRedY, -98, 7.6, 3.1, 3.2, 'metal', '#3c5540');
  // Parked Red Armored Transport Truck (CC0 army-cargo-truck GLB + matched colliders!)
  collision.addBox(9, hqRedY + 1.75, -90, 3.1, 2.4, 7.2, 'metal');
  collision.addBox(9, hqRedY + 2.25, -86.65, 2.6, 0.72, 0.5, 'metal');
  minimapRects.push({ x: 9, z: -90, w: 3.1, d: 7.2, color: '#475569' });
  const truckGlb = assets?.createFittedGroup('cargo_truck', 3.2, 3.3, 7.5, {
    ownedMaterials: disposableMats,
    castShadow: shadowsEnabled,
    receiveShadow: true,
    rotY: 0,
    colorTint: 0xc2b4aa,
  });
  if (truckGlb) {
    truckGlb.position.set(9, hqRedY + 0.05, -90);
    root.add(truckGlb);
    truckGlb.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) extraShadowCasters.push(o);
    });
  } else {
    batcher.addBox('armorPlate', 9, hqRedY + 1.75, -90, 3.1, 2.4, 7.2);
    batcher.addBox('glassTint', 9, hqRedY + 2.25, -86.65, 2.6, 0.72, 0.45);
    batcher.addBox('accentRed', 9, hqRedY + 1.72, -86.35, 2.9, 0.32, 0.25);
    batcher.addBox('lampGlow', 7.9, hqRedY + 1.25, -86.32, 0.48, 0.24, 0.12);
    batcher.addBox('lampGlow', 10.1, hqRedY + 1.25, -86.32, 0.48, 0.24, 0.12);
    for (const wz of [-92.2, -90.0, -87.6]) {
      batcher.addCylinder('steelDark', 7.35, hqRedY + 0.58, wz, 0.58, 0.58, 0.46, 10, 0, 0, Math.PI / 2);
      batcher.addCylinder('steelDark', 10.65, hqRedY + 0.58, wz, 0.58, 0.58, 0.46, 10, 0, 0, Math.PI / 2);
    }
  }
  addLampPost(-15, 86, 0.4);
  addLampPost(15, 86, -0.4);
  addLampPost(-15, -86, Math.PI - 0.4);
  addLampPost(15, -86, Math.PI + 0.4);
  addCrateCluster(-6, -91, hqRedY);
  addSandbagLine(0, -80, 6.2, 1.1);

  // =========================================================================
  // ZONE 3: POINT C — «КОМАНДНЫЙ ПУНКТ» (Center: 0, 0) — Two-Story Fortified Bunker
  // =========================================================================
  const cY = getTerrainHeight(0, 0);
  // Concrete courtyard plaza
  batcher.addBox('asphalt', 0, cY - 0.045, 0, 34, 0.12, 34);

  // Main Command Bunker sits slightly NW of exact center (centered at -4, -3) so Flag C stands in an open tactical plaza at (5, 4)!
  const bx = -4;
  const bz = -3;
  const bW = 16; // X span: -12 to +4
  const bD = 16; // Z span: -11 to +5
  const floorH = 4.2;
  const wallT = 0.9;

  // Ground walls with 4 wide 4.4m doorways (North, South, East, West) — inset lintels avoid coplanar Z-fighting
  // North wall (z = bz - bD/2 = -11)
  addSolid('concrete', bx - 5.2, cY, bz - 8, 5.6, floorH, wallT, 'concrete', '#94a3b8');
  addSolid('concrete', bx + 5.2, cY, bz - 8, 5.6, floorH, wallT, 'concrete', '#94a3b8');
  addSolid('concreteDark', bx, cY + 3.0, bz - 8, 4.76, 1.18, wallT - 0.04, 'concrete'); // door lintel
  // South wall (z = bz + 8 = +5)
  addSolid('concrete', bx - 5.2, cY, bz + 8, 5.6, floorH, wallT, 'concrete', '#94a3b8');
  addSolid('concrete', bx + 5.2, cY, bz + 8, 5.6, floorH, wallT, 'concrete', '#94a3b8');
  addSolid('concreteDark', bx, cY + 3.0, bz + 8, 4.76, 1.18, wallT - 0.04, 'concrete');
  // West wall (x = bx - 8 = -12)
  addSolid('concrete', bx - 8, cY, bz - 5.2, wallT, floorH, 5.6, 'concrete', '#94a3b8');
  addSolid('concrete', bx - 8, cY, bz + 5.2, wallT, floorH, 5.6, 'concrete', '#94a3b8');
  addSolid('concreteDark', bx - 8, cY + 3.0, bz, wallT - 0.04, 1.18, 4.76, 'concrete');
  // East wall (x = bx + 8 = +4)
  addSolid('concrete', bx + 8, cY, bz - 5.2, wallT, floorH, 5.6, 'concrete', '#94a3b8');
  addSolid('concrete', bx + 8, cY, bz + 5.2, wallT, floorH, 5.6, 'concrete', '#94a3b8');
  addSolid('concreteDark', bx + 8, cY + 3.0, bz, wallT - 0.04, 1.18, 4.76, 'concrete');

  // Interior cover pillars & Linux mainframe console inside Bunker C
  addSolid('concreteDark', bx - 3.2, cY, bz - 2.8, 1.3, floorH, 1.3, 'concrete');
  addSolid('concreteDark', bx + 3.2, cY, bz + 2.8, 1.3, floorH, 1.3, 'concrete');
  addSolid('armorPlate', bx, cY, bz, 3.2, 1.45, 1.4, 'metal'); // tactical command table
  batcher.addBox('accentBlue', bx, cY + 1.5, bz, 2.4, 0.12, 0.8);
  batcher.addBox('glassTint', bx, cY + 1.95, bz, 1.8, 0.72, 0.08); // holographic tactical display!
  // Doorway hazard headers, reinforced corner pilasters, interior Linux server racks & steel ceiling rafters!
  batcher.addBox('hazardStripe', bx, cY + 3.15, bz - 8.48, 5.0, 0.32, 0.12);
  batcher.addBox('hazardStripe', bx, cY + 3.15, bz + 8.48, 5.0, 0.32, 0.12);
  batcher.addBox('hazardStripe', bx - 8.48, cY + 3.15, bz, 0.12, 0.32, 5.0);
  batcher.addBox('hazardStripe', bx + 8.48, cY + 3.15, bz, 0.12, 0.32, 5.0);
  for (const [px, pz] of [
    [bx - 8.2, bz - 8.2],
    [bx + 8.2, bz - 8.2],
    [bx - 8.2, bz + 8.2],
    [bx + 8.2, bz + 8.2],
  ]) {
    batcher.addBox('concreteDark', px, cY + floorH * 0.5, pz, 1.25, floorH + 0.5, 1.25);
  }
  for (const rz of [bz - 3.6, bz + 3.6]) {
    batcher.addBox('steelDark', bx, cY + floorH - 0.16, rz, bW - 1.2, 0.32, 0.38); // interior ceiling I-beam
  }
  batcher.addBox('lampGlow', bx, cY + floorH - 0.08, bz, 2.8, 0.08, 0.45); // interior tactical overhead strip light
  // Linux mainframe server rack along interior corner (CC0 data-center-server-rack GLB!)
  collision.addBox(bx - 6.6, cY + 1.3, bz - 6.4, 1.1, 2.6, 1.6, 'metal');
  if (props.has('server_rack')) {
    props.addFitted('server_rack', bx - 6.6, cY, bz - 6.4, 1.1, 2.6, 1.4, Math.PI * 0.5);
  } else {
    batcher.addBox('steelDark', bx - 6.6, cY + 1.3, bz - 6.4, 1.1, 2.6, 1.6);
    batcher.addBox('accentBlue', bx - 6.02, cY + 1.85, bz - 6.4, 0.06, 0.32, 1.1);
    batcher.addBox('lampGlow', bx - 6.02, cY + 1.25, bz - 6.4, 0.06, 0.12, 0.85);
  }

  // Second-story walkable Roof Deck (solid slab y = cY + floorH to +0.45)
  addSolid('concreteDark', bx, cY + floorH, bz, bW + 0.4, 0.45, bD + 0.4, 'concrete');
  const roofY = cY + floorH + 0.45;

  // Waist-high tactical roof parapets (with open entries at the two ramps!)
  addSolid('concrete', bx - 3.5, roofY, bz - 8, 9.2, 1.15, 0.6, 'concrete'); // N parapet (leaves NE gap for ramp)
  addSolid('concrete', bx + 3.5, roofY, bz + 8, 9.2, 1.15, 0.6, 'concrete'); // S parapet (leaves SW gap for ramp)
  addSolid('concrete', bx - 8, roofY, bz - 2, 0.6, 1.15, 11.5, 'concrete'); // W parapet
  addSolid('concrete', bx + 8, roofY, bz + 2, 0.6, 1.15, 11.5, 'concrete'); // E parapet
  // Central rooftop cover crates, sandbags, HVAC unit & tactical comm mast
  addSolid('sandbag', bx, roofY, bz, 3.6, 1.1, 1.0, 'sandbag');
  addSolid('woodCrate', bx - 4.5, roofY, bz + 3.5, 1.6, 1.35, 1.6, 'wood');
  addSolid('armorPlate', bx + 4.4, roofY, bz - 4.2, 2.4, 1.3, 1.8, 'metal'); // rooftop HVAC generator
  batcher.addCylinder('steelDark', bx + 4.4, roofY + 1.45, bz - 4.2, 0.55, 0.55, 0.3, 10);
  collision.addCylinder(bx + 4.4, roofY + 1.3, roofY + 1.6, bz - 4.2, 0.55, 'metal');
  batcher.addCylinder('steelDark', bx - 6.6, roofY + 3.4, bz - 6.6, 0.08, 0.14, 6.8, 6); // roof antenna mast
  collision.addCylinder(bx - 6.6, roofY, roofY + 6.8, bz - 6.6, 0.12, 'metal');
  addLampPost(13.5, 12.5, -2.2);
  addLampPost(-15.5, -13.5, 0.8);

  // Two wide walkable exterior ramps up to Bunker C Roof!
  // Ramp 1: East side climbing South->North toward NE corner
  addWalkableRamp('concreteDark', bx + 8.4, bx + 11.2, bz - 8.2, bz + 1.2, cY, roofY, '-z', 'concrete');
  // Small bridge landing connecting ramp top to NE roof gap
  addSolid('concreteDark', bx + 8.4, roofY - 0.45, bz - 7.4, 3.0, 0.45, 2.4, 'concrete');

  // Ramp 2: West side climbing North->South toward SW corner
  addWalkableRamp('concreteDark', bx - 11.2, bx - 8.4, bz - 1.2, bz + 8.2, cY, roofY, '+z', 'concrete');
  addSolid('concreteDark', bx - 8.4, roofY - 0.45, bz + 7.4, 3.0, 0.45, 2.4, 'concrete');

  // Courtyard cover around Point C Plaza
  addSolid('containerBlue', 10.5, cY, -5.5, 2.8, 2.9, 6.8, 'metal', '#24588c');
  addSolid('sandbag', 9.0, cY, 8.5, 5.2, 1.15, 1.0, 'sandbag');
  addSolid('concrete', -13.5, cY, 12.0, 5.4, 1.25, 0.9, 'concrete');
  addCrateCluster(6.5, 11.5, cY);
  addExplosiveBarrel(7.6, -2.5, cY);
  addExplosiveBarrel(-13.8, -7.2, cY);
  addExplosiveBarrel(1.2, 8.5, cY);

  // =========================================================================
  // ZONE 4: POINT A — «АНГАР» (West: x=-66, z=+6) — Large Enterable Aircraft Hangar
  // =========================================================================
  const aX = -66;
  const aZ = 6;
  const aY = getTerrainHeight(aX, aZ);
  batcher.addBox('asphalt', aX, aY - 0.045, aZ, 28, 0.12, 34);

  const hW = 20; // x: -76 to -56
  const hD = 26; // z: -7 to +19
  const hH = 7.4;

  // West solid metal wall (with middle alcove windows blocked at knee height)
  addSolid('hangarMetal', aX - 10, aY, aZ, 0.9, hH, hD, 'metal', '#647180');
  // East metal wall with wide 5m central breach door!
  addSolid('hangarMetal', aX + 10, aY, aZ - 8.0, 0.9, hH, 10.0, 'metal', '#647180');
  addSolid('hangarMetal', aX + 10, aY, aZ + 8.0, 0.9, hH, 10.0, 'metal', '#647180');
  addSolid('hangarMetal', aX + 10, aY + 3.4, aZ, 0.9, hH - 3.4, 6.0, 'metal');

  // North & South hangar gable fronts with huge 10m open bay doors
  addSolid('hangarMetal', aX - 7.5, aY, aZ - 13, 5.0, hH, 0.9, 'metal', '#647180');
  addSolid('hangarMetal', aX + 7.5, aY, aZ - 13, 5.0, hH, 0.9, 'metal', '#647180');
  addSolid('steelDark', aX, aY + 4.8, aZ - 13, 10.2, 2.6, 0.9, 'metal');

  addSolid('hangarMetal', aX - 7.5, aY, aZ + 13, 5.0, hH, 0.9, 'metal', '#647180');
  addSolid('hangarMetal', aX + 7.5, aY, aZ + 13, 5.0, hH, 0.9, 'metal', '#647180');
  addSolid('steelDark', aX, aY + 4.8, aZ + 13, 10.2, 2.6, 0.9, 'metal');

  // Hangar roof + snow cap + industrial steel buttresses, door hazard headers & roof vents!
  addSolid('steelDark', aX, aY + hH, aZ, hW + 1.4, 0.55, hD + 1.0, 'metal');
  batcher.addBox('snowRoof', aX, aY + hH + 0.65, aZ, hW + 1.0, 0.25, hD + 0.6);
  batcher.addBox('hazardStripe', aX, aY + 4.9, aZ - 13.5, 10.4, 0.45, 0.14);
  batcher.addBox('hazardStripe', aX, aY + 4.9, aZ + 13.5, 10.4, 0.45, 0.14);
  for (const bzOff of [-9, -3, 3, 9]) {
    batcher.addBox('steelDark', aX - 10.65, aY + hH * 0.5, aZ + bzOff, 0.55, hH, 0.65);
    collision.addBox(aX - 10.65, aY + hH * 0.5, aZ + bzOff, 0.55, hH, 0.65, 'metal');
    if (Math.abs(bzOff) > 4) {
      batcher.addBox('steelDark', aX + 10.65, aY + hH * 0.5, aZ + bzOff, 0.55, hH, 0.65);
      collision.addBox(aX + 10.65, aY + hH * 0.5, aZ + bzOff, 0.55, hH, 0.65, 'metal');
    }
  }
  for (const vz of [-6, 0, 6]) {
    batcher.addBox('concreteDark', aX - 3.5, aY + hH + 1.15, aZ + vz, 2.2, 0.85, 2.2);
    collision.addBox(aX - 3.5, aY + hH + 1.15, aZ + vz, 2.2, 0.85, 2.2, 'concrete');
    batcher.addCylinder('steelDark', aX + 3.8, aY + hH + 1.35, aZ + vz, 0.55, 0.65, 1.3, 8);
    collision.addCylinder(aX + 3.8, aY + hH + 0.7, aY + hH + 2.0, aZ + vz, 0.62, 'metal');
    // Interior steel roof trusses & overhead hangar work lamps!
    batcher.addBox('steelDark', aX, aY + hH - 0.35, aZ + vz, hW - 1.2, 0.42, 0.36);
    batcher.addBox('lampGlow', aX, aY + hH - 0.58, aZ + vz, 3.6, 0.1, 0.35);
  }
  // Overhead industrial yellow gantry crane bridge inside Hangar A (safe high clearance at +6.1m!)
  batcher.addBox('hazardStripe', aX, aY + 6.1, aZ - 2.5, hW - 1.4, 0.55, 0.75);
  batcher.addBox('steelDark', aX + 2.4, aY + 5.65, aZ - 2.5, 1.4, 0.55, 0.95);
  // Doorway bumper bollards flanking North & South Hangar gates
  for (const gx of [aX - 5.4, aX + 5.4]) {
    for (const gz of [aZ - 13.9, aZ + 13.9]) {
      batcher.addCylinder('hazardStripe', gx, aY + 0.55, gz, 0.22, 0.24, 1.1, 8);
      collision.addCylinder(gx, aY, aY + 1.1, gz, 0.25, 'metal');
    }
  }
  addLampPost(aX + 15.5, aZ + 14.5, -2.4);
  addLampPost(aX - 15.5, aZ - 14.5, 0.8);

  // Interior Hangar Catwalk Mezzanine along the West wall (elevated +3.4m, fully inside bay)
  const catY = aY + 3.4;
  addSolid('steelDark', aX - 7.6, catY - 0.3, aZ - 3.5, 3.8, 0.3, 16.0, 'metal');
  addSolid('steelDark', aX - 5.8, catY, aZ - 7.2, 0.25, 1.05, 7.6, 'metal'); // chest-high rail cover
  addSolid('steelDark', aX - 5.8, catY, aZ + 1.2, 0.25, 1.05, 5.4, 'metal');
  // Walkable ramp up to hangar catwalk cleanly inside the south bay interior
  addWalkableRamp('steelDark', aX - 9.2, aX - 6.0, aZ + 4.5, aZ + 11.6, aY, catY, '-z', 'metal');

  // Interior Hangar CQB cover
  addSolid('containerHazard', aX + 4.8, aY, aZ - 6.5, 2.8, 2.9, 6.6, 'metal', '#b4741c');
  addSolid('containerOlive', aX - 1.2, aY, aZ + 5.5, 6.2, 2.9, 2.8, 'metal', '#3c5540');
  addCrateCluster(aX + 3.8, aZ + 6.5, aY);
  addSandbagLine(aX - 16, aZ + 4, 1.1, 6.5);
  addSandbagLine(aX + 16, aZ - 4, 1.1, 6.5);
  addExplosiveBarrel(aX + 2.5, aZ - 2.0, aY);
  addExplosiveBarrel(aX - 4.2, aZ - 8.5, aY);

  // =========================================================================
  // ZONE 5: POINT B — «РАДАР» (East Elevated Plateau: x=+64, z=-12, y=6.2m)
  // =========================================================================
  const bX = 64;
  const bZ = -12;
  const bY = getTerrainHeight(bX, bZ);
  batcher.addBox('asphalt', bX, bY - 0.045, bZ, 26, 0.12, 26);

  // Radar Bunker Base (enterable small side cover + solid radar pedestal)
  addSolid('concrete', bX + 5.5, bY, bZ - 4.5, 6.8, 3.8, 6.8, 'concrete', '#94a3b8');
  addSolid('concreteDark', bX + 5.5, bY + 3.8, bZ - 4.5, 7.2, 0.45, 7.2, 'concrete');

  // Rotating 3D Parabolic Radar Dish on top of Radar Bunker (CC0 satellite-dish-antenna GLB!)
  const radarDish = new THREE.Group();
  radarDish.position.set(bX + 5.5, bY + 5.8, bZ - 4.5);
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 });
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.35, side: THREE.DoubleSide });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.4 });
  disposableMats.push(mastMat, dishMat, accentMat);

  const pedGeo = new THREE.CylinderGeometry(0.45, 0.7, 2.2, 10);
  const dishGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.1, 0.25),
      new THREE.Vector2(2.1, 0.8),
      new THREE.Vector2(2.7, 1.45),
    ],
    14
  );
  const feedGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.8, 8);
  disposableGeos.push(pedGeo, dishGeo, feedGeo);

  const pedMesh = new THREE.Mesh(pedGeo, mastMat);
  pedMesh.position.y = -0.6;
  const radarGlb = assets?.createFittedGroup('radar_dish', 4.6, 4.6, 3.4, {
    ownedMaterials: disposableMats,
    castShadow: shadowsEnabled,
    receiveShadow: true,
    uniformScale: true,
  });
  if (radarGlb) {
    radarGlb.position.set(0, -0.35, 0);
    radarDish.add(pedMesh, radarGlb);
    radarGlb.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) extraShadowCasters.push(o);
    });
  } else {
    const dishMesh = new THREE.Mesh(dishGeo, dishMat);
    dishMesh.rotation.x = Math.PI * 0.36;
    dishMesh.position.set(0, 0.7, 0.2);
    const feedMesh = new THREE.Mesh(feedGeo, accentMat);
    feedMesh.rotation.x = Math.PI * 0.36;
    feedMesh.position.set(0, 1.25, 1.0);
    radarDish.add(pedMesh, dishMesh, feedMesh);
  }
  root.add(radarDish);
  // Accurate pedestal cylinder + radar dish dome hitboxes!
  collision.addCylinder(bX + 5.5, bY + 4.2, bY + 6.3, bZ - 4.5, 0.62, 'metal');
  collision.addEllipsoid(bX + 5.5, bY + 6.8, bZ - 4.5, 2.4, 1.75, 2.4, 'metal');

  // Tall Red/White Communications Tower with open lattice cross-bracing, microwave drums & Blinking Beacon!
  const towerX = bX - 8.5;
  const towerZ = bZ - 8.5;
  addSolid('steelDark', towerX, bY, towerZ, 1.8, 16.5, 1.8, 'metal', '#475569');
  batcher.addBox('accentRed', towerX, bY + 13.5, towerZ, 2.0, 2.2, 2.0);
  batcher.addBox('snowRoof', towerX, bY + 9.5, towerZ, 2.0, 2.2, 2.0);
  batcher.addBox('accentRed', towerX, bY + 5.5, towerZ, 2.0, 1.8, 2.0);
  batcher.addCylinder('snowRoof', towerX + 1.25, bY + 11.4, towerZ, 0.62, 0.62, 0.42, 10, 0, 0, Math.PI / 2);
  batcher.addCylinder('snowRoof', towerX, bY + 12.6, towerZ + 1.25, 0.56, 0.56, 0.38, 10, Math.PI / 2, 0, 0);
  batcher.addBox('steelDark', towerX, bY + 15.2, towerZ, 2.65, 0.18, 2.65);
  batcher.addBox('concreteDark', towerX, bY + 0.4, towerZ, 2.9, 0.8, 2.9);
  // Backup diesel generator unit beside Radar Bunker (CC0 portable-generator GLB!)
  collision.addBox(bX + 9.6, bY + 0.8, bZ - 4.5, 1.6, 1.6, 3.2, 'metal');
  if (props.has('generator')) {
    props.addFitted('generator', bX + 9.6, bY, bZ - 4.5, 1.7, 1.7, 2.5, Math.PI * 0.5);
  } else {
    batcher.addBox('armorPlate', bX + 9.6, bY + 0.8, bZ - 4.5, 1.6, 1.6, 3.2);
    batcher.addCylinder('steelDark', bX + 9.6, bY + 2.2, bZ - 3.6, 0.14, 0.16, 1.4, 8);
    batcher.addBox('hazardStripe', bX + 8.78, bY + 1.2, bZ - 4.5, 0.08, 0.25, 2.6);
  }
  const beaconGeo = new THREE.SphereGeometry(0.45, 10, 8);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff3b3b,
    emissive: new THREE.Color(0xff2222),
    emissiveIntensity: 3.2,
    roughness: 0.2,
  });
  const beaconLight = new THREE.Mesh(beaconGeo, beaconMat);
  beaconLight.position.set(towerX, bY + 17.0, towerZ);
  root.add(beaconLight);
  disposableGeos.push(beaconGeo);
  disposableMats.push(beaconMat);

  // Hilltop perimeter defensive sandbags & equipment shelter
  addSolid('containerBlue', bX - 6.5, bY, bZ + 6.5, 6.2, 2.9, 2.8, 'metal', '#24588c');
  addSandbagLine(bX - 11.5, bZ - 1.5, 1.1, 6.8);
  addSandbagLine(bX + 2.0, bZ + 11.0, 7.2, 1.1);
  addSandbagLine(bX + 11.5, bZ + 3.5, 1.1, 6.2);
  addSandbagLine(bX - 2.0, bZ - 11.5, 6.8, 1.1);
  addCrateCluster(bX + 3.5, bZ + 4.5, bY);
  addExplosiveBarrel(bX - 2.2, bZ + 6.2, bY);
  addExplosiveBarrel(bX + 1.5, bZ - 6.5, bY);

  // =========================================================================
  // ZONE 6: POINT D — «СКЛАД КОНТЕЙНЕРОВ» (South-West: x=-40, z=+54)
  // =========================================================================
  const dX = -40;
  const dZ = 54;
  const dY = getTerrainHeight(dX, dZ);
  batcher.addBox('asphalt', dX, dY - 0.045, dZ, 32, 0.12, 28);

  // CoD Shipment/Cargo-inspired shipping container cluster (clear flanking alleys!)
  addSolid('containerRed', dX - 10, dY, dZ - 7, 3.0, 3.0, 7.8, 'metal', '#8c2d2d');
  addSolid('containerBlue', dX - 10, dY + 3.0, dZ - 7, 3.0, 3.0, 7.8, 'metal'); // stacked!
  addSolid('containerOlive', dX - 9, dY, dZ + 7.5, 7.8, 3.0, 3.0, 'metal', '#3c5540');
  addSolid('containerHazard', dX + 8.5, dY, dZ - 6.5, 7.8, 3.0, 3.0, 'metal', '#b4741c');
  addSolid('containerBlue', dX + 10, dY, dZ + 6.5, 3.0, 3.0, 7.8, 'metal', '#24588c');
  // Walk-through hollow container near center-west (roof + 2 side walls)
  addSolid('containerRed', dX - 1.5, dY, dZ - 1.8, 6.4, 3.0, 0.4, 'metal', '#8c2d2d');
  addSolid('containerRed', dX - 1.5, dY, dZ + 1.8, 6.4, 3.0, 0.4, 'metal');
  addSolid('containerRed', dX - 1.5, dY + 2.75, dZ, 6.4, 0.35, 4.0, 'metal');

  // Guard Watchtower with walkable ramp overlooking Point D
  const wtX = dX + 13.5;
  const wtZ = dZ - 12.5;
  const wtH = 3.8;
  addSolid('steelDark', wtX, dY + wtH - 0.35, wtZ, 4.4, 0.35, 4.4, 'metal', '#475569');
  addSolid('steelDark', wtX - 2.0, dY, wtZ - 2.0, 0.38, wtH, 0.38, 'metal');
  addSolid('steelDark', wtX + 2.0, dY, wtZ - 2.0, 0.38, wtH, 0.38, 'metal');
  addSolid('steelDark', wtX - 2.0, dY, wtZ + 2.0, 0.38, wtH, 0.38, 'metal');
  addSolid('steelDark', wtX + 2.0, dY, wtZ + 2.0, 0.38, wtH, 0.38, 'metal');
  addSolid('sandbag', wtX, dY + wtH, wtZ - 2.0, 4.4, 1.05, 0.45, 'sandbag');
  addSolid('sandbag', wtX - 2.0, dY + wtH, wtZ, 0.45, 1.05, 4.0, 'sandbag');
  addSolid('sandbag', wtX + 2.0, dY + wtH, wtZ, 0.45, 1.05, 4.0, 'sandbag');
  addWalkableRamp('steelDark', wtX - 1.2, wtX + 1.2, wtZ + 2.2, wtZ + 8.6, dY, dY + wtH, '-z', 'metal');

  addCrateCluster(dX + 2.5, dZ + 9.0, dY);
  addExplosiveBarrel(dX + 3.8, dZ - 3.2, dY);
  addExplosiveBarrel(dX - 4.8, dZ + 4.8, dY);

  // =========================================================================
  // ZONE 7: POINT E — «МОСТ И БЛОКПОСТ» (North-East: x=+38, z=-54)
  // =========================================================================
  const eX = 38;
  const eZ = -54;
  const eY = getTerrainHeight(eX, eZ);
  batcher.addBox('asphalt', eX, eY - 0.045, eZ, 28, 0.12, 24);

  // Elevated Concrete Tactical Overpass Bridge (walk over OR duck beneath!)
  const brY = eY + 3.1;
  addSolid('concreteDark', eX, brY - 0.4, eZ - 5.5, 12.0, 0.45, 5.2, 'concrete', '#64748b');
  addSolid('concrete', eX, brY, eZ - 8.0, 12.0, 1.05, 0.45, 'concrete'); // North bridge wall
  addSolid('concrete', eX, brY, eZ - 3.0, 12.0, 1.05, 0.45, 'concrete'); // South bridge wall
  // Bridge piers
  addSolid('concreteDark', eX - 5.2, eY - 2.0, eZ - 5.5, 1.4, 5.0, 5.0, 'concrete');
  addSolid('concreteDark', eX + 5.2, eY - 2.0, eZ - 5.5, 1.4, 5.0, 5.0, 'concrete');
  // Bridge approaches (West and East ramps)
  addWalkableRamp('concreteDark', eX - 12.5, eX - 6.0, eZ - 7.8, eZ - 3.2, eY, brY, '+x', 'concrete');
  addWalkableRamp('concreteDark', eX + 6.0, eX + 12.5, eZ - 7.8, eZ - 3.2, eY, brY, '-x', 'concrete');

  // Checkpoint Guardhouse South of bridge
  const ghX = eX - 5.5;
  const ghZ = eZ + 5.5;
  addSolid('concrete', ghX, eY, ghZ - 2.6, 6.2, 3.2, 0.55, 'concrete', '#94a3b8');
  addSolid('concrete', ghX - 2.8, eY, ghZ, 0.55, 3.2, 5.2, 'concrete');
  addSolid('concrete', ghX + 2.8, eY, ghZ, 0.55, 3.2, 5.2, 'concrete');
  addSolid('concreteDark', ghX, eY + 3.2, ghZ, 6.6, 0.4, 5.8, 'concrete');

  // Armored Tactical Snow-APC parked at Checkpoint E (CC0 armored-personnel-carrier GLB + full hitboxes!)
  const apcX = eX + 6.5;
  const apcZ = eZ + 4.8;
  collision.addBox(apcX, eY + 1.55, apcZ, 3.1, 1.95, 6.8, 'metal');
  minimapRects.push({ x: apcX, z: apcZ, w: 3.1, d: 6.8, color: '#3e4c59' });
  collision.addBox(apcX, eY + 1.52, apcZ - 3.65, 2.85, 1.05, 0.9, 'metal');
  collision.addBox(apcX, eY + 2.72, apcZ - 0.3, 1.75, 0.82, 2.1, 'metal');
  collision.addBox(apcX, eY + 2.82, apcZ - 2.55, 0.26, 0.26, 2.8, 'metal');
  const apcGlb = assets?.createFittedGroup('apc_vehicle', 3.25, 2.9, 7.2, {
    ownedMaterials: disposableMats,
    castShadow: shadowsEnabled,
    receiveShadow: true,
    rotY: Math.PI,
    colorTint: 0xb2bec8,
  });
  if (apcGlb) {
    apcGlb.position.set(apcX, eY + 0.04, apcZ);
    root.add(apcGlb);
    apcGlb.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) extraShadowCasters.push(o);
    });
  } else {
    batcher.addBox('armorPlate', apcX, eY + 1.55, apcZ, 3.1, 1.95, 6.8);
    batcher.addBox('armorPlate', apcX, eY + 1.52, apcZ - 3.65, 2.85, 1.15, 0.9, 0, -0.55);
    batcher.addBox('glassTint', apcX, eY + 2.08, apcZ - 2.95, 2.1, 0.34, 0.25);
    batcher.addBox('steelDark', apcX, eY + 2.72, apcZ - 0.3, 1.75, 0.82, 2.1);
    batcher.addCylinder('steelDark', apcX, eY + 2.82, apcZ - 2.55, 0.11, 0.13, 2.8, 8, Math.PI / 2);
    batcher.addBox('lampGlow', apcX - 1.0, eY + 1.55, apcZ - 3.92, 0.42, 0.22, 0.12);
    batcher.addBox('lampGlow', apcX + 1.0, eY + 1.55, apcZ - 3.92, 0.42, 0.22, 0.12);
    batcher.addBox('accentRed', apcX, eY + 2.1, apcZ + 3.42, 2.6, 0.25, 0.18);
    for (const wz of [-2.1, 0.0, 2.1]) {
      batcher.addCylinder('steelDark', apcX - 1.62, eY + 0.56, apcZ + wz, 0.56, 0.56, 0.44, 10, 0, 0, Math.PI / 2);
      batcher.addCylinder('steelDark', apcX + 1.62, eY + 0.56, apcZ + wz, 0.56, 0.56, 0.44, 10, 0, 0, Math.PI / 2);
    }
  }
  addLampPost(eX - 12.5, eZ + 9.5, 0.6);
  addLampPost(dX + 15.0, dZ + 11.0, -2.1);

  addSandbagLine(eX + 1.5, eZ + 9.5, 6.2, 1.1);
  addCrateCluster(eX - 10.5, eZ + 4.0, eY);
  addExplosiveBarrel(eX + 2.2, eZ + 3.5, eY);
  addExplosiveBarrel(eX - 1.0, eZ - 5.2, brY);

  // =========================================================================
  // ROADWAY TACTICAL COVER & FLANKING BUNKERS (preventing empty dead zones!)
  // =========================================================================
  const roadBarriers: Array<[number, number, number, number]> = [
    // North-South Spine cover
    [-3.5, 42, 3.4, 0.85],
    [3.8, 30, 3.4, 0.85],
    [-3.8, -32, 3.4, 0.85],
    [3.6, -46, 3.4, 0.85],
    // West road cover (C <-> A)
    [-34, 4.8, 0.9, 3.8],
    [-26, -3.5, 0.9, 3.8],
    [-46, -2.5, 3.6, 0.9],
    // East road cover (C <-> B)
    [28, -5.2, 0.9, 3.8],
    [38, 2.5, 0.9, 3.8],
    // NW Ridge sniper nest sandbags
    [-54, -48, 5.5, 1.0],
    [-44, -44, 1.0, 4.8],
    // SE Slope overlook sandbags
    [52, 48, 5.5, 1.0],
    [42, 44, 1.0, 4.8],
    // Between D and C
    [-22, 28, 4.2, 1.0],
    // Between E and C
    [22, -28, 4.2, 1.0],
  ];
  for (const [rx, rz, sx, sz] of roadBarriers) {
    const ry = getTerrainHeight(rx, rz);
    if (props.has('jersey_barrier')) {
      props.addFitted('jersey_barrier', rx, ry - 0.12, rz, sx, 1.28, sz, 0);
      collision.addBox(rx, ry - 0.15 + 0.625, rz, sx, 1.25, sz, 'concrete');
    } else {
      addSolid('concrete', rx, ry - 0.15, rz, sx, 1.25, sz, 'concrete');
      batcher.addBox('hazardStripe', rx, ry + 0.96, rz, sx + 0.04, 0.22, sz + 0.04);
    }
  }

  // Extra roadside supply crates & barrels on flanks
  addCrateCluster(-26, 36);
  addCrateCluster(28, 36);
  addCrateCluster(-32, -34);
  addCrateCluster(32, 22);
  addExplosiveBarrel(-33, 5.5);
  addExplosiveBarrel(29, -4.5);
  addExplosiveBarrel(-22, 26);
  addExplosiveBarrel(23, -26);

  // Merge all static architectural geometry into ~14 batched meshes!
  const staticMeshes = batcher.buildMeshes(mats, root);
  const shadowCasterMeshes: THREE.Mesh[] = [];
  for (const m of staticMeshes) {
    if (m.castShadow) shadowCasterMeshes.push(m);
    m.castShadow = shadowsEnabled && m.castShadow;
    disposableGeos.push(m.geometry);
  }

  // =========================================================================
  // INSTANCED ALPINE PINE TREES & BOULDERS (Ultra-low draw calls!)
  // =========================================================================
  const rand = seededRand(20261223);
  const treePositions: Array<{ x: number; y: number; z: number; scale: number; rot: number }> = [];
  const rockPositions: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];

  const isClearOfStructures = (x: number, z: number, margin: number): boolean => {
    if (Math.abs(x) > PLAYABLE_BOUND - 4 || Math.abs(z) > PLAYABLE_BOUND - 4) return false;
    if (isOnRoad(x, z)) return false;
    // Keep clear of HQs and major landmark interiors
    const zones: Array<[number, number, number]> = [
      [0, 96, 24],
      [0, -96, 24],
      [-66, 6, 24],
      [64, -12, 19],
      [0, 0, 23],
      [-40, 54, 22],
      [38, -54, 21],
    ];
    for (const [zx, zz, zr] of zones) {
      if (Math.hypot(x - zx, z - zz) < zr + margin) return false;
    }
    return true;
  };

  for (let attempt = 0; attempt < 480 && treePositions.length < 135; attempt++) {
    const x = (rand() * 2 - 1) * (PLAYABLE_BOUND - 6);
    const z = (rand() * 2 - 1) * (PLAYABLE_BOUND - 6);
    if (!isClearOfStructures(x, z, 1.5)) continue;
    let tooClose = false;
    for (const t of treePositions) {
      if (Math.hypot(x - t.x, z - t.z) < 6.4) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const y = getTerrainHeight(x, z);
    if (y < -0.3) continue; // not in frozen ravine water
    const scale = 0.8 + rand() * 0.65;
    treePositions.push({ x, y, z, scale, rot: rand() * Math.PI * 2 });
    // Exact cylindrical pine trunk collider matching visual CylinderGeometry(0.22, 0.38)
    collision.addCylinder(x, y - 0.15, y + 3.2 * scale, z, 0.32 * scale, 'wood');
  }

  for (let attempt = 0; attempt < 260 && rockPositions.length < 52; attempt++) {
    const x = (rand() * 2 - 1) * (PLAYABLE_BOUND - 8);
    const z = (rand() * 2 - 1) * (PLAYABLE_BOUND - 8);
    if (!isClearOfStructures(x, z, 0.5)) continue;
    let tooClose = false;
    for (const r of rockPositions) {
      if (Math.hypot(x - r.x, z - r.z) < 9.5) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const y = getTerrainHeight(x, z);
    const sx = 1.6 + rand() * 2.2;
    const sy = 1.1 + rand() * 1.6;
    const sz = 1.6 + rand() * 2.2;
    rockPositions.push({ x, y, z, sx, sy, sz, rot: rand() * Math.PI * 2 });
    // Ellipsoid boulder collider matched to GLB alpine_boulder height (top ~y + 1.55*sy)
    collision.addEllipsoid(x, y + sy * 0.58, z, sx * 0.9, sy * 0.92, sz * 0.9, 'rock');
  }

  const dummy = new THREE.Object3D();
  const useNatureGlbs = props.has('snow_spruce') && props.has('alpine_fir') && props.has('alpine_boulder');
  let instTrunk: THREE.InstancedMesh | null = null;
  let instFoliage: THREE.InstancedMesh | null = null;
  let instFoliageMid: THREE.InstancedMesh | null = null;
  let instSnowTop: THREE.InstancedMesh | null = null;
  let instRocks: THREE.InstancedMesh | null = null;
  let instClutter: THREE.InstancedMesh | null = null;

  if (useNatureGlbs) {
    // 1. Photorealistic CC0 Snow-Covered Spruces & Alpine Firs with GPU wind sway (2 instanced draw calls!)
    for (let i = 0; i < treePositions.length; i++) {
      const t = treePositions[i];
      const useSnow = i % 3 !== 2;
      const h = (7.2 + (i % 5) * 0.45) * t.scale;
      const w = (useSnow ? 4.8 : 3.9) * t.scale;
      props.addFitted(useSnow ? 'snow_spruce' : 'alpine_fir', t.x, t.y - 0.22, t.z, w, h, w, t.rot);
    }
    // 2. Poly Haven Photogrammetry Cold Alpine Granite Boulders with GPU snow dusting!
    const rockTints = [0x9eb0c2, 0xb0c0d0, 0x8ea2b6];
    for (let i = 0; i < rockPositions.length; i++) {
      const r = rockPositions[i];
      props.addFitted('alpine_boulder', r.x, r.y - 0.35, r.z, r.sx * 2.1, r.sy * 1.9, r.sz * 2.1, r.rot, rockTints[i % rockTints.length]);
    }
    // 3. Instanced Alpine Frost Scrub Clutter (spatially chunked!)
    const scrubTints = [0x6a8072, 0x80968c, 0xa8bac8];
    for (let attempt = 0; attempt < 110; attempt++) {
      const x = (rand() * 2 - 1) * (PLAYABLE_BOUND - 6);
      const z = (rand() * 2 - 1) * (PLAYABLE_BOUND - 6);
      if (!isClearOfStructures(x, z, 0.2)) continue;
      const y = getTerrainHeight(x, z);
      if (y < -0.2) continue;
      const s = 0.65 + rand() * 0.75;
      props.addFitted('grass_clump', x, y - 0.08, z, s * 1.2, s * 0.8, s * 1.2, rand() * Math.PI * 2, scrubTints[attempt % scrubTints.length]);
    }
  } else {
    // Synchronous fallback for Node Vitest (zero network dependencies!)
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.4, 3.1, 7);
    trunkGeo.translate(0, 1.5, 0);
    const foliageLowerGeo = buildSculptedConiferTierGeo(2.55, 3.9, 3.65, 8, 11, false);
    const foliageMidGeo = buildSculptedConiferTierGeo(2.02, 3.45, 5.25, 8, 23, false);
    const foliageTopGeo = buildSculptedConiferTierGeo(1.42, 2.95, 6.85, 7, 37, true);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x543a2a, roughness: 0.92 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 });
    const foliageSnowMat = new THREE.MeshStandardMaterial({ color: 0xf2f8fd, vertexColors: true, roughness: 0.82 });
    disposableGeos.push(trunkGeo, foliageLowerGeo, foliageMidGeo, foliageTopGeo);
    disposableMats.push(trunkMat, foliageMat, foliageSnowMat);

    const treeCount = treePositions.length;
    instTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    instFoliage = new THREE.InstancedMesh(foliageLowerGeo, foliageMat, treeCount);
    instFoliageMid = new THREE.InstancedMesh(foliageMidGeo, foliageMat, treeCount);
    instSnowTop = new THREE.InstancedMesh(foliageTopGeo, foliageSnowMat, treeCount);
    instTrunk.castShadow = shadowsEnabled;
    instFoliage.castShadow = shadowsEnabled;
    instFoliage.receiveShadow = true;
    instFoliageMid.castShadow = shadowsEnabled;
    instSnowTop.castShadow = shadowsEnabled;

    const pinePalette = [new THREE.Color(0x214734), new THREE.Color(0x2a5741), new THREE.Color(0x1b3c2d), new THREE.Color(0x315f48)];
    for (let i = 0; i < treeCount; i++) {
      const t = treePositions[i];
      dummy.position.set(t.x, t.y - 0.15, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      instTrunk.setMatrixAt(i, dummy.matrix);
      instFoliage.setMatrixAt(i, dummy.matrix);
      instFoliageMid.setMatrixAt(i, dummy.matrix);
      instSnowTop.setMatrixAt(i, dummy.matrix);
      const tint = pinePalette[i % pinePalette.length];
      instFoliage.setColorAt(i, tint);
      instFoliageMid.setColorAt(i, tint.clone().multiplyScalar(1.14));
    }
    instTrunk.instanceMatrix.needsUpdate = true;
    instFoliage.instanceMatrix.needsUpdate = true;
    instFoliageMid.instanceMatrix.needsUpdate = true;
    instSnowTop.instanceMatrix.needsUpdate = true;
    if (instFoliage.instanceColor) instFoliage.instanceColor.needsUpdate = true;
    if (instFoliageMid.instanceColor) instFoliageMid.instanceColor.needsUpdate = true;
    root.add(instTrunk, instFoliage, instFoliageMid, instSnowTop);

    const rockGeo = buildCraggyBoulderGeo('alpine');
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, roughness: 0.9 });
    disposableGeos.push(rockGeo);
    disposableMats.push(rockMat);
    instRocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
    instRocks.castShadow = shadowsEnabled;
    instRocks.receiveShadow = true;
    const rockPalette = [new THREE.Color(0xdde4ec), new THREE.Color(0xedf2f7), new THREE.Color(0xcad5e0)];
    for (let i = 0; i < rockPositions.length; i++) {
      const r = rockPositions[i];
      dummy.position.set(r.x, r.y + r.sy * 0.28, r.z);
      dummy.rotation.set(0.08, r.rot, 0.06);
      dummy.scale.set(r.sx, r.sy, r.sz);
      dummy.updateMatrix();
      instRocks.setMatrixAt(i, dummy.matrix);
      instRocks.setColorAt(i, rockPalette[i % rockPalette.length]);
    }
    instRocks.instanceMatrix.needsUpdate = true;
    if (instRocks.instanceColor) instRocks.instanceColor.needsUpdate = true;
    root.add(instRocks);

    const clutterGeo = buildGroundClutterGeo();
    const clutterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 });
    disposableGeos.push(clutterGeo);
    disposableMats.push(clutterMat);
    const clutterSpots: Array<{ x: number; y: number; z: number; s: number; rot: number; col: number }> = [];
    const clutterColors = [0x3c5848, 0x4f685a, 0x8ea0b2, 0xc8daea];
    for (let attempt = 0; attempt < 340 && clutterSpots.length < 130; attempt++) {
      const x = (rand() * 2 - 1) * (PLAYABLE_BOUND - 6);
      const z = (rand() * 2 - 1) * (PLAYABLE_BOUND - 6);
      if (!isClearOfStructures(x, z, 0.2)) continue;
      const y = getTerrainHeight(x, z);
      if (y < -0.2) continue;
      clutterSpots.push({
        x,
        y,
        z,
        s: 0.55 + rand() * 0.9,
        rot: rand() * Math.PI * 2,
        col: clutterColors[attempt % clutterColors.length],
      });
    }
    instClutter = new THREE.InstancedMesh(clutterGeo, clutterMat, clutterSpots.length);
    instClutter.receiveShadow = true;
    const cTmp = new THREE.Color();
    for (let i = 0; i < clutterSpots.length; i++) {
      const cl = clutterSpots[i];
      dummy.position.set(cl.x, cl.y - 0.05, cl.z);
      dummy.rotation.set(0, cl.rot, 0);
      dummy.scale.set(cl.s * 1.1, cl.s * 0.72, cl.s * 1.1);
      dummy.updateMatrix();
      instClutter.setMatrixAt(i, dummy.matrix);
      instClutter.setColorAt(i, cTmp.setHex(cl.col));
    }
    instClutter.instanceMatrix.needsUpdate = true;
    if (instClutter.instanceColor) instClutter.instanceColor.needsUpdate = true;
    root.add(instClutter);
  }

  // Flush all batched GPU-instanced CC0 polygonal props (containers, sandbags, barriers, crates, trees, rocks, lamps!)
  props.flush(root, shadowsEnabled, extraShadowCasters, extraDisposers);
  extraDisposers.push(dressGround(collision, terrainMesh.material as THREE.Material, mats.asphalt));

  // =========================================================================
  // CAPTURE POINT FLAGPOLES (A - E)
  // =========================================================================
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.14, 11.5, 10);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.78 });
  const ringGeo = new THREE.RingGeometry(1.8, 2.25, 24);
  ringGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(poleGeo, ringGeo);
  disposableMats.push(poleMat);

  // Place Flag C in the courtyard slightly offset from bunker center so it stands cleanly outdoors!
  const flagPositions: Record<string, [number, number]> = {
    flag_a: [-66, 6],
    flag_b: [64, -12],
    flag_c: [5.5, 5.5],
    flag_d: [-40, 54],
    flag_e: [38, -54],
  };

  const capturePoints: CapturePointDef[] = CAPTURE_POINT_DEFS.map((d) => {
    const [fx, fz] = flagPositions[d.id] ?? [d.x, d.z];
    return { ...d, x: fx, z: fz };
  });

  const flagPoles: THREE.Mesh[] = [];
  for (const cp of capturePoints) {
    const y = getTerrainHeight(cp.x, cp.z);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(cp.x, y + 5.75, cp.z);
    pole.castShadow = shadowsEnabled;
    root.add(pole);
    flagPoles.push(pole);
    collision.addCylinder(cp.x, y, y + 11.5, cp.z, 0.14, 'metal');

    const fGeo = new THREE.PlaneGeometry(3.2, 1.8, 8, 2);
    fGeo.translate(1.6, 0, 0);
    disposableGeos.push(fGeo);
    const flagMat = new THREE.MeshStandardMaterial({
      map: textures.flagEmblem,
      color: cp.initialOwner === 'blue' ? 0x3596d4 : cp.initialOwner === 'red' ? 0xd25252 : 0xd0d8e2,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const flagMesh = new THREE.Mesh(fGeo, flagMat);
    flagMesh.position.set(cp.x, y + (cp.initialOwner ? 10.1 : 5.5), cp.z);
    root.add(flagMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: cp.initialOwner === 'blue' ? 0x38bdf8 : cp.initialOwner === 'red' ? 0xf87171 : 0xf8fafc,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(cp.x, y + 0.055, cp.z);
    root.add(ringMesh);
    disposableMats.push(flagMat, ringMat);

    flagVisuals.push({
      pointId: cp.id,
      code: cp.code,
      flagMesh,
      ringMesh,
      poleBaseY: y + 2.2,
      poleHeight: 8.1,
    });
  }

  // =========================================================================
  // TACTICAL NAVIGATION GRAPH (Smart open-map routing for Tux AI Squads!)
  // =========================================================================
  const rawNodes: Array<[number, number, string?]> = [
    // HQ Blue & South exits (0..4)
    [0, 96, 'hq_blue'],
    [-18, 86],
    [0, 76],
    [18, 86],
    [-26, 70],
    // Point D Cargo approaches & lanes (5..10)
    [-40, 54, 'flag_d'],
    [-55, 56],
    [-25, 48],
    [-40, 34],
    [-58, 32],
    [-16, 52],
    // South-East flank & hill (11..15)
    [26, 68],
    [48, 52],
    [60, 32],
    [32, 34],
    [12, 46],
    // Point A Hangar approaches & interior (16..22)
    [-66, 25],
    [-66, 6, 'flag_a'],
    [-66, -14],
    [-48, 6],
    [-82, 6],
    [-44, -18],
    [-62, -38],
    // Center Point C courtyard & approaches (23..30)
    [5.5, 5.5, 'flag_c'],
    [0, 22],
    [-24, 6],
    [22, 4],
    [0, -22],
    [16, 18],
    [-18, -18],
    [18, -18],
    // Point B Radar Hill & approaches (31..37)
    [46, -6],
    [64, -12, 'flag_b'],
    [56, 8],
    [76, -12],
    [56, -32],
    [42, -26],
    [78, 12],
    // Point E Bridge & North-East approaches (38..43)
    [38, -54, 'flag_e'],
    [18, -50],
    [56, -54],
    [34, -74],
    [18, -74],
    [52, -74],
    // North-West Ridge & HQ Red approaches (44..50)
    [-44, -56],
    [-22, -52],
    [-20, -76],
    [0, -74],
    [-18, -88],
    [18, -88],
    [0, -96, 'hq_red'],
  ];

  const navNodes: NavNode[] = rawNodes.map(([x, z, tag], id) => ({
    id,
    x,
    y: getTerrainHeight(x, z),
    z,
    neighbors: [],
    tag,
  }));

  // Connect nearby nodes that have clear walkability (radius <= 32m, plus explicit long sightline links)
  for (let i = 0; i < navNodes.length; i++) {
    for (let j = i + 1; j < navNodes.length; j++) {
      const a = navNodes[i];
      const b = navNodes[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d <= 33) {
        // Quick mid-height obstruction check so nav edges don't slice right through walls
        const from = new THREE.Vector3(a.x, a.y + 1.2, a.z);
        const to = new THREE.Vector3(b.x, b.y + 1.2, b.z);
        if (collision.hasLineOfSight(from, to)) {
          a.neighbors.push(j);
          b.neighbors.push(i);
        }
      }
    }
  }

  // Ensure every node has at least 2 connections (fallback nearest neighbor if tight cover blocked straight LOS)
  for (let i = 0; i < navNodes.length; i++) {
    const a = navNodes[i];
    if (a.neighbors.length < 2) {
      const sorted = navNodes
        .filter((n) => n.id !== a.id && !a.neighbors.includes(n.id))
        .sort((u, v) => Math.hypot(u.x - a.x, u.z - a.z) - Math.hypot(v.x - a.x, v.z - a.z));
      for (const n of sorted.slice(0, 2 - a.neighbors.length)) {
        a.neighbors.push(n.id);
        if (!n.neighbors.includes(a.id)) n.neighbors.push(a.id);
      }
    }
  }

  // =========================================================================
  // SPAWN ANCHORS (HQ + Controlled Flags — Battlefield Deploy System!)
  // =========================================================================
  const makePt = (x: number, z: number) => new THREE.Vector3(x, getTerrainHeight(x, z) + 0.05, z);
  const spawnAnchors: SpawnAnchor[] = [
    {
      id: 'hq_blue',
      label: 'База «Ядро» (HQ)',
      owner: 'blue',
      points: [makePt(-4, 92), makePt(4, 92), makePt(0, 99), makePt(-15, 89), makePt(15, 89)],
    },
    {
      id: 'hq_red',
      label: 'Плацдарм «Рут» (HQ)',
      owner: 'red',
      points: [makePt(-4, -92), makePt(4, -92), makePt(0, -99), makePt(-15, -89), makePt(15, -89)],
    },
    {
      id: 'flag_a',
      label: 'Точка A • Ангар',
      owner: 'flag',
      flagId: 'flag_a',
      points: [makePt(-66, 24), makePt(-50, 8), makePt(-78, 12), makePt(-66, -12)],
    },
    {
      id: 'flag_b',
      label: 'Точка B • Радар',
      owner: 'flag',
      flagId: 'flag_b',
      points: [makePt(55, -8), makePt(62, -19.5), makePt(72, -10), makePt(58, 1)],
    },
    {
      id: 'flag_c',
      label: 'Точка C • Командный пункт',
      owner: 'flag',
      flagId: 'flag_c',
      points: [makePt(14, 11), makePt(15, -6), makePt(-15, 11), makePt(2, 16)],
    },
    {
      id: 'flag_d',
      label: 'Точка D • Склад',
      owner: 'flag',
      flagId: 'flag_d',
      points: [makePt(-38, 67), makePt(-24, 54), makePt(-53, 52), makePt(-38, 39)],
    },
    {
      id: 'flag_e',
      label: 'Точка E • Мост',
      owner: 'flag',
      flagId: 'flag_e',
      points: [makePt(38, -68), makePt(22, -52), makePt(52, -52), makePt(34, -39)],
    },
  ];

  // Animated update (radar dish spin, heli idle rotor, blinking aviation beacon, waving flags)
  const update = (dt: number, elapsed: number) => {
    radarDish.rotation.y += dt * 0.75;
    heliRotor.rotation.y += dt * 1.6;
    const blink = Math.sin(elapsed * 4.5) > 0.25;
    beaconLight.visible = blink;

    for (let i = 0; i < flagVisuals.length; i++) {
      const fv = flagVisuals[i];
      // Smooth cloth ripple in alpine wind (only 14 vertices per flag -> negligible CPU cost!)
      const pos = fv.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const ripple = Math.sin(elapsed * 5.2 - vx * 1.9 + i * 1.3) * (vx * 0.11);
        pos.setZ(v, ripple);
      }
      pos.needsUpdate = true;
    }
  };

  const updateFlagVisual = (pointId: string, owner: Team | null, progress: number, contested: boolean) => {
    const fv = flagVisuals.find((f) => f.pointId === pointId);
    if (!fv) return;
    const heightNorm = Math.abs(progress);
    const targetY = fv.poleBaseY + fv.poleHeight * Math.max(0.12, heightNorm);
    fv.flagMesh.position.y += (targetY - fv.flagMesh.position.y) * 0.15;

    const fMat = fv.flagMesh.material as THREE.MeshLambertMaterial;
    const rMat = fv.ringMesh.material as THREE.MeshBasicMaterial;
    if (contested) {
      fMat.color.setHex(0xe5bd38);
      rMat.color.setHex(0xe5bd38);
    } else if (owner === 'blue' || progress > 0.15) {
      fMat.color.setHex(0x3596d4);
      rMat.color.setHex(0x4ea6dc);
    } else if (owner === 'red' || progress < -0.15) {
      fMat.color.setHex(0xd25252);
      rMat.color.setHex(0xdf6a6a);
    } else {
      fMat.color.setHex(0xd8e0e8);
      rMat.color.setHex(0xe8eef4);
    }
  };

  const setShadowsEnabled = (enabled: boolean) => {
    terrainMesh.receiveShadow = enabled;
    for (const m of shadowCasterMeshes) m.castShadow = enabled;
    for (const o of extraShadowCasters) o.castShadow = enabled;
    for (const b of barrels) b.mesh.castShadow = enabled;
    for (const pole of flagPoles) pole.castShadow = enabled;
    if (instTrunk) instTrunk.castShadow = enabled;
    if (instFoliage) instFoliage.castShadow = enabled;
    if (instFoliageMid) instFoliageMid.castShadow = enabled;
    if (instSnowTop) instSnowTop.castShadow = enabled;
    if (instRocks) instRocks.castShadow = enabled;
  };

  const dispose = () => {
    instTrunk?.dispose();
    instFoliage?.dispose();
    instFoliageMid?.dispose();
    instSnowTop?.dispose();
    instRocks?.dispose();
    instClutter?.dispose();
    for (const fn of extraDisposers) fn();
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
  };

  return {
    mapId: 'outpost_kernel',
    terrain: OUTPOST_TERRAIN,
    atmosphere: {
      bgColor: 0xcde0f0,
      fogColor: 0xcde0f0,
      fogDensityMult: 0.72,
      sunColor: 0xfff6e8,
      sunIntensity: 1.98,
      hemiSky: 0xd2e6f9,
      hemiGround: 0x9cb0c4,
      hemiIntensity: 1.06,
      weatherKind: 'snow',
      menuOrbitRadius: 72,
      menuOrbitHeight: 34,
      shadowSpan: 128,
    },
    hqBluePos: [0, 96],
    hqRedPos: [0, -96],
    root,
    collision,
    capturePoints,
    flagVisuals,
    barrels,
    navNodes,
    minimapRects,
    spawnAnchors,
    vehicleSpawns: [],
    repairPads: [],
    radarDish,
    beaconLight,
    heliRotor,
    update,
    prepareView: props.visibility.prepareView,
    updateFlagVisual,
    setShadowsEnabled,
    dispose,
  };
}

export function buildMapById(
  mapId: MapId,
  textures: TextureLibrary,
  shadowsEnabled: boolean,
  assets?: AssetBank
): BuiltMap {
  if (mapId === 'iron_basin') {
    return buildIronBasinMap(textures, shadowsEnabled, assets);
  }
  return buildTuxOutpostMap(textures, shadowsEnabled, assets);
}
