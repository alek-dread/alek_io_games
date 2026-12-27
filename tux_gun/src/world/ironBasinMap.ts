import * as THREE from 'three';
import { dressGround } from './groundDetail';
import type { CapturePointDef, Team } from '../types';
import { CollisionWorld, type ColliderSurface, type RampDir } from '../engine/collision';
import {
  buildDesertSkyAndMesas,
  buildIronTerrainMesh,
  getIronTerrainHeight,
  IRON_BASIN_TERRAIN,
  IRON_PLAYABLE_BOUND,
  isOnIronRoad,
} from '../engine/terrain';
import type { TextureLibrary } from '../engine/textures';
import type { AssetBank } from '../engine/assetLoader';
import { createWorldPbrMaterials, InstancedPropCollector } from './pbrWorldMaterials';
import {
  buildCraggyBoulderGeo,
  buildGroundClutterGeo,
  buildSculptedConiferTierGeo,
  StaticGeometryBatcher,
  seededRand,
  type BuiltMap,
  type ExplosiveBarrel,
  type FlagVisual,
  type MatBucketKey,
  type MinimapRect,
  type NavNode,
  type RepairPadDef,
  type SpawnAnchor,
  type VehicleSpawnDef,
} from './mapBuilder';

export const IRON_CAPTURE_POINT_DEFS: CapturePointDef[] = [
  { id: 'iron_a', code: 'A', name: 'Танковый завод', x: -102, z: 10, radius: 18, initialOwner: null },
  { id: 'iron_b', code: 'B', name: 'Нефтебаза', x: 108, z: -10, radius: 18, initialOwner: null },
  { id: 'iron_c', code: 'C', name: 'Железный мост', x: 8.6, z: 0, radius: 20, initialOwner: null },
  { id: 'iron_d', code: 'D', name: 'Передовой редут', x: -64, z: 84, radius: 16.5, initialOwner: 'blue' },
  { id: 'iron_e', code: 'E', name: 'Высота «Артиллерия»', x: 64, z: -84, radius: 16.5, initialOwner: 'red' },
];

/**
 * Builds Map 2: «Железная Дуга» / Iron Arc Basin (400×400m Combined-Arms Armored Warfare Theater).
 *
 * Design pillars:
 * 1. Three wide armored highway lanes + driveable East-West dry canyon (wadi) under Iron Viaduct C.
 * 2. Hull-down concrete tank berms on elevated ridges D & E and mid-map overlooks.
 * 3. Infantry safe cover (catwalks, pipe bridges, pillboxes, dragon's teeth tank traps) so RPG/C4/Mines shine.
 * 4. 12 playable military vehicle spawns (MBTs, IFVs, Recon Buggies) + 4 glowing Armor Repair Pads.
 * 5. Strictly batched static geometry + instanced desert cypress & canyon boulders for weak-PC 60 FPS!
 */
export function buildIronBasinMap(
  textures: TextureLibrary,
  shadowsEnabled: boolean,
  assets?: AssetBank
): BuiltMap {
  const root = new THREE.Group();
  const collision = new CollisionWorld(IRON_BASIN_TERRAIN);
  const batcher = new StaticGeometryBatcher();
  const props = new InstancedPropCollector(assets);
  const minimapRects: MinimapRect[] = [];
  const barrels: ExplosiveBarrel[] = [];
  const flagVisuals: FlagVisual[] = [];
  const repairPads: RepairPadDef[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const extraDisposers: Array<() => void> = [];
  const extraShadowCasters: THREE.Object3D[] = [];
  const pbr = assets?.pbr ?? textures.pbr;

  // 1. Warm Desert Sky Dome + Terraced Sandstone Mesa Ring
  const skyGroup = buildDesertSkyAndMesas();
  root.add(skyGroup);
  skyGroup.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      disposableGeos.push(mesh.geometry);
      if (Array.isArray(mesh.material)) disposableMats.push(...mesh.material);
      else if (mesh.material) disposableMats.push(mesh.material);
    }
  });

  // 2. 400x400m Multi-Layer PBR Desert Steppe & Wadi Canyon Terrain (1 draw call!)
  const terrainMesh = buildIronTerrainMesh(textures.desertGround, 168, pbr);
  terrainMesh.receiveShadow = shadowsEnabled;
  root.add(terrainMesh);
  disposableGeos.push(terrainMesh.geometry);
  disposableMats.push(terrainMesh.material as THREE.Material);

  // Full Poly Haven PBR MeshStandardMaterials!
  const mats: Record<MatBucketKey, THREE.Material> = createWorldPbrMaterials(textures, 'desert', pbr);
  disposableMats.push(...Object.values(mats));

  const containerTintMap: Partial<Record<MatBucketKey, number>> = {
    containerBlue: 0x86aed2,
    containerRed: 0xcf7870,
    containerOlive: 0x94ab8f,
    containerHazard: 0xdcb16a,
  };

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
      placedGlb = props.addTiledRow('sandbag_wall', cx, bottomY, cz, sx, sy, sz, 2.35, 0xe8d8be);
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

  // Concrete Hull-Down Tank Berm (CC0 photogrammetry Jersey barriers tiled across tank firing position!)
  const addHullDownBerm = (cx: number, cz: number, sx: number, sz: number) => {
    const y = getIronTerrainHeight(cx, cz);
    if (props.has('jersey_barrier')) {
      props.addTiledRow('jersey_barrier', cx, y - 0.25, cz, sx, 1.68, sz, 3.2, 0xe8dcc8);
      collision.addBox(cx, y - 0.3 + 0.86, cz, sx, 1.72, sz, 'concrete');
      minimapRects.push({ x: cx, z: cz, w: sx, d: sz, color: '#948673' });
    } else {
      addSolid('concrete', cx, y - 0.3, cz, sx, 1.72, sz, 'concrete', '#948673');
      batcher.addBox('hazardStripe', cx, y + 1.28, cz, sx + 0.05, 0.2, sz + 0.05);
    }
  };

  // Anti-Tank Dragon's Teeth row (blocks vehicles, infantry can weave or vault between gaps!)
  const addDragonsTeeth = (startX: number, startZ: number, stepX: number, stepZ: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const tx = startX + stepX * i;
      const tz = startZ + stepZ * i;
      const ty = getIronTerrainHeight(tx, tz);
      addSolid('concreteDark', tx, ty - 0.15, tz, 1.15, 1.25, 1.15, 'concrete');
      batcher.addBox('concrete', tx, ty + 1.25, tz, 0.7, 0.35, 0.7);
    }
  };

  const addSandbagLine = (cx: number, cz: number, sx: number, sz: number) => {
    const y = getIronTerrainHeight(cx, cz);
    addSolid('sandbag', cx, y - 0.15, cz, sx, 1.22, sz, 'sandbag');
  };

  const addCrateCluster = (x: number, z: number, baseY?: number) => {
    const y = baseY ?? getIronTerrainHeight(x, z);
    addSolid('woodCrate', x, y, z, 1.9, 1.5, 1.9, 'wood');
    addSolid('woodCrate', x + 2.0, y, z + 0.3, 1.5, 1.25, 1.5, 'wood');
    addSolid('woodCrate', x + 0.2, y + 1.5, z - 0.1, 1.25, 1.1, 1.25, 'wood');
    if (props.has('ammo_box')) {
      props.addFitted('ammo_box', x - 1.1, y, z + 0.7, 0.4, 0.46, 0.76, 0.3);
    }
    if (props.has('jerry_can')) {
      props.addFitted('jerry_can', x + 1.5, y, z - 0.9, 0.34, 0.58, 0.48, -0.4);
    }
  };

  const getUniformHeight = (id: 'light_tower' | 'street_lamp', tw: number, th: number, td: number): number => {
    const m = assets?.getModel(id);
    if (!m) return th;
    const u = Math.min(tw / Math.max(1e-4, m.dims.x), th / Math.max(1e-4, m.dims.y), td / Math.max(1e-4, m.dims.z));
    return m.dims.y * u;
  };
  const addFloodlightMast = (x: number, z: number, facingRad = 0) => {
    const y = getIronTerrainHeight(x, z);
    const isHqPad = Math.abs(z) > 118;
    const useLightTower = isHqPad && props.has('light_tower');
    const mastH = useLightTower ? getUniformHeight('light_tower', 1.85, 5.2, 2.35) : 8.8;
    collision.addBox(x, y + 0.375, z, 0.9, 0.75, 0.9, 'concrete');
    collision.addCylinder(x, y + 0.75, y + mastH, z, 0.2, 'metal');
    if (useLightTower) {
      props.addFitted('light_tower', x, y, z, 1.85, 5.2, 2.35, facingRad, undefined, true);
      batcher.addBox('lampGlow', x + Math.sin(facingRad) * 0.16, y + mastH * 0.88, z + Math.cos(facingRad) * 0.16, 0.68, 0.18, 0.24, facingRad);
    } else if (props.has('street_lamp')) {
      props.addFitted('street_lamp', x, y, z, 4.4, 8.6, 1.1, facingRad + Math.PI * 0.5, 0x9aa4ac, true);
      const h = getUniformHeight('street_lamp', 4.4, 8.6, 1.1);
      for (const s of [-1, 1]) {
        batcher.addBox('lampGlow', x + s * Math.sin(facingRad) * 1.35, y + h * 0.96, z + s * Math.cos(facingRad) * 1.35, 0.68, 0.14, 0.32, facingRad);
      }
    } else {
      batcher.addCylinder('steelDark', x, y + 4.4, z, 0.15, 0.24, 8.8, 7);
      batcher.addBox('concreteDark', x, y + 0.375, z, 0.9, 0.75, 0.9);
      const armX = x + Math.sin(facingRad) * 0.9;
      const armZ = z + Math.cos(facingRad) * 0.9;
      batcher.addBox('steelDark', armX, y + 8.7, armZ, 0.48, 0.22, 1.8, facingRad);
      batcher.addBox('lampGlow', x + Math.sin(facingRad) * 1.4, y + 8.52, z + Math.cos(facingRad) * 1.4, 0.85, 0.16, 0.42, facingRad);
    }
  };

  // Repair Pad helper (visual PBR decal + glowing perimeter + repair zone!)
  const repairPadGeo = new THREE.PlaneGeometry(11.5, 11.5);
  repairPadGeo.rotateX(-Math.PI / 2);
  const repairPadMat = new THREE.MeshStandardMaterial({
    map: textures.repairPad,
    roughness: 0.78,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    envMapIntensity: 0.75,
  });
  disposableGeos.push(repairPadGeo);
  disposableMats.push(repairPadMat);

  const addRepairPad = (
    id: string,
    x: number,
    z: number,
    owner: Team | 'flag',
    flagId?: string
  ) => {
    const y = getIronTerrainHeight(x, z);
    const padMesh = new THREE.Mesh(repairPadGeo, repairPadMat);
    padMesh.position.set(x, y + 0.032, z);
    padMesh.receiveShadow = true;
    root.add(padMesh);
    minimapRects.push({ x, z, w: 11, d: 11, color: '#22c55e' });
    repairPads.push({ id, x, y, z, radius: 7.5, owner, flagId });
  };

  // Explosive Fuel Barrels (upgraded to ribbed PBR oil_drum_red GLB!)
  const drumAsset = assets?.getModel('oil_drum_red');
  const useDrumGlb = Boolean(drumAsset && drumAsset.parts.length > 0);
  const barrelGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.28, 12);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48, metalness: 0.45 });
  const barrelStripeGeo = new THREE.CylinderGeometry(0.465, 0.465, 0.24, 12);
  const barrelStripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55, metalness: 0.15 });
  disposableGeos.push(barrelGeo, barrelStripeGeo);
  disposableMats.push(barrelMat, barrelStripeMat);

  let nextBarrelId = 1;
  const addExplosiveBarrel = (x: number, z: number, overrideY?: number) => {
    const y = overrideY ?? getIronTerrainHeight(x, z);
    const id = nextBarrelId++;
    const tag = `barrel:${id}`;
    let mesh: THREE.Mesh;
    if (useDrumGlb && drumAsset) {
      const p = drumAsset.parts[0];
      mesh = new THREE.Mesh(p.geometry, p.material);
      const sx = 0.9 / Math.max(0.001, drumAsset.dims.x);
      const sy = 1.28 / Math.max(0.001, drumAsset.dims.y);
      const sz = 0.9 / Math.max(0.001, drumAsset.dims.z);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(x, y, z);
      mesh.rotation.y = id * 1.15;
    } else {
      mesh = new THREE.Mesh(barrelGeo, barrelMat);
      const stripe = new THREE.Mesh(barrelStripeGeo, barrelStripeMat);
      mesh.add(stripe);
      mesh.position.set(x, y + 0.64, z);
    }
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    root.add(mesh);
    const collider = collision.addCylinder(x, y, y + 1.28, z, 0.46, 'metal', tag);
    barrels.push({
      id,
      mesh,
      collider,
      position: new THREE.Vector3(x, y + 0.64, z),
      alive: true,
      respawnTimer: 0,
      colliderTag: tag,
    });
  };

  // =========================================================================
  // ZONE 1: HQ BLUE — «БРОНЕБАЗА ЯДРО» (South: x=0, z=+154)
  // =========================================================================
  const hqBlueY = getIronTerrainHeight(0, 154);
  batcher.addBox('asphalt', 0, hqBlueY - 0.055, 154, 62, 0.14, 38);

  // Protective revetments leaving 3 wide 16m+ tank exits (West, Center, East)
  addSolid('concrete', -24, hqBlueY, 134, 14, 3.2, 1.5, 'concrete', '#7c766b');
  addSolid('concrete', 24, hqBlueY, 134, 14, 3.2, 1.5, 'concrete', '#7c766b');
  addSolid('accentBlue', -24, hqBlueY + 2.85, 133.9, 13.8, 0.38, 1.6, 'concrete');
  addSolid('accentBlue', 24, hqBlueY + 2.85, 133.9, 13.8, 0.38, 1.6, 'concrete');
  // Rear supply containers & armor workshop canopy (far behind vehicle bays)
  addSolid('containerBlue', -28, hqBlueY, 168, 9.0, 3.2, 3.2, 'metal', '#24588c');
  addSolid('containerOlive', 28, hqBlueY, 168, 9.0, 3.2, 3.2, 'metal', '#3c5540');
  // Open-bay Repair Canopy at (0, 168)
  addSolid('steelDark', -7.2, hqBlueY, 168, 0.7, 5.8, 0.7, 'metal');
  addSolid('steelDark', 7.2, hqBlueY, 168, 0.7, 5.8, 0.7, 'metal');
  addSolid('steelDark', -7.2, hqBlueY, 174, 0.7, 5.8, 0.7, 'metal');
  addSolid('steelDark', 7.2, hqBlueY, 174, 0.7, 5.8, 0.7, 'metal');
  addSolid('hangarMetal', 0, hqBlueY + 5.8, 171, 16.0, 0.5, 8.2, 'metal', '#52606e');
  batcher.addBox('hazardStripe', 0, hqBlueY + 5.95, 166.85, 15.8, 0.36, 0.14);
  batcher.addBox('lampGlow', 0, hqBlueY + 5.65, 171, 8.5, 0.12, 0.55); // repair bay overhead light strip
  addRepairPad('repair_hq_blue', 0, 167, 'blue');
  addFloodlightMast(-31, 138, 0.6);
  addFloodlightMast(31, 138, -0.6);
  addCrateCluster(-18, 166, hqBlueY);
  addCrateCluster(16, 166, hqBlueY);

  // =========================================================================
  // ZONE 2: HQ RED — «ТАНКОВЫЙ ПЛАЦДАРМ РУТ» (North: x=0, z=-154)
  // =========================================================================
  const hqRedY = getIronTerrainHeight(0, -154);
  batcher.addBox('asphalt', 0, hqRedY - 0.055, -154, 62, 0.14, 38);

  addSolid('concrete', -24, hqRedY, -134, 14, 3.2, 1.5, 'concrete', '#7c766b');
  addSolid('concrete', 24, hqRedY, -134, 14, 3.2, 1.5, 'concrete', '#7c766b');
  addSolid('accentRed', -24, hqRedY + 2.85, -133.9, 13.8, 0.38, 1.6, 'concrete');
  addSolid('accentRed', 24, hqRedY + 2.85, -133.9, 13.8, 0.38, 1.6, 'concrete');
  batcher.addGateTrim(134, hqBlueY, 17, 1.5, 3.2);
  batcher.addGateTrim(-134, hqRedY, 17, 1.5, 3.2);
  addSolid('containerRed', -28, hqRedY, -168, 9.0, 3.2, 3.2, 'metal', '#8c2d2d');
  addSolid('containerHazard', 28, hqRedY, -168, 9.0, 3.2, 3.2, 'metal', '#b4741c');
  addSolid('steelDark', -7.2, hqRedY, -168, 0.7, 5.8, 0.7, 'metal');
  addSolid('steelDark', 7.2, hqRedY, -168, 0.7, 5.8, 0.7, 'metal');
  addSolid('steelDark', -7.2, hqRedY, -174, 0.7, 5.8, 0.7, 'metal');
  addSolid('steelDark', 7.2, hqRedY, -174, 0.7, 5.8, 0.7, 'metal');
  addSolid('hangarMetal', 0, hqRedY + 5.8, -171, 16.0, 0.5, 8.2, 'metal', '#52606e');
  batcher.addBox('hazardStripe', 0, hqRedY + 5.95, -166.85, 15.8, 0.36, 0.14);
  batcher.addBox('lampGlow', 0, hqRedY + 5.65, -171, 8.5, 0.12, 0.55);
  addRepairPad('repair_hq_red', 0, -167, 'red');
  addFloodlightMast(-31, -138, Math.PI - 0.6);
  addFloodlightMast(31, -138, Math.PI + 0.6);
  addCrateCluster(-18, -166, hqRedY);
  addCrateCluster(16, -166, hqRedY);

  // =========================================================================
  // ZONE 3: SECTOR C — «ЖЕЛЕЗНЫЙ МОСТ» (Center: x=0, z=0) — Two-Tier Armored Viaduct!
  // =========================================================================
  // Upper deck at y = 4.6m (wide 20m roadway for twin tanks!) over dry wadi floor at y = -3.3m (7.5m clearance!)
  const bridgeDeckY = 4.6;
  const approachY = 1.2; // matches FLAT_PADS at (0, ±36)
  // Main Armored Viaduct Span (z = -17..+17, x = -10.4..+10.4) — asphalt flush with deck collider
  addSolid('concreteDark', 0, bridgeDeckY - 0.7, 0, 20.8, 0.7, 34.0, 'concrete', '#6c727a');
  batcher.addBox('asphalt', 0, bridgeDeckY + 0.008, 0, 18.8, 0.016, 33.8);
  // Low armored Jersey guardrails along East & West bridge edges (leave clean 18.8m lane inside!)
  addSolid('concrete', -10.1, bridgeDeckY, 0, 0.8, 1.15, 34.0, 'concrete');
  addSolid('concrete', 10.1, bridgeDeckY, 0, 0.8, 1.15, 34.0, 'concrete');
  batcher.addBox('hazardStripe', -9.65, bridgeDeckY + 0.9, 0, 0.14, 0.24, 33.6);
  batcher.addBox('hazardStripe', 9.65, bridgeDeckY + 0.9, 0, 0.14, 0.24, 33.6);

  // Massive Reinforced Bridge Piers + Beveled Capitals + Under-Deck Steel Stringers!
  for (const px of [-9.4, 9.4]) {
    for (const pz of [-15.2, 15.2]) {
      addSolid('concreteDark', px, -4.5, pz, 2.2, bridgeDeckY + 3.9, 3.2, 'concrete');
      batcher.addBox('concrete', px, bridgeDeckY - 1.0, pz, 2.8, 0.55, 3.8); // pier capital
    }
  }
  for (const sx of [-6.0, 0, 6.0]) {
    batcher.addBox('steelDark', sx, bridgeDeckY - 0.95, 0, 0.42, 0.55, 33.4); // under-bridge I-beam girders
  }
  // Steel truss arch girders + diagonal cross-bracing flanking the sides (purely overhead/edge visuals!)
  for (const gx of [-10.3, 10.3]) {
    batcher.addBox('steelDark', gx, bridgeDeckY + 4.8, 0, 0.45, 0.55, 28.0);
    for (const gz of [-14, -7, 0, 7, 14]) {
      batcher.addBox('steelDark', gx, bridgeDeckY + 2.4, gz, 0.45, 4.8, 0.45);
    }
    // Crisp diagonal Warren-truss struts between vertical bays
    for (const gz of [-10.5, -3.5, 3.5, 10.5]) {
      batcher.addBox('steelDark', gx, bridgeDeckY + 2.55, gz, 0.28, 0.28, 7.6, 0, 0.58, 0);
      batcher.addBox('steelDark', gx, bridgeDeckY + 2.55, gz, 0.28, 0.28, 7.6, 0, -0.58, 0);
    }
  }
  // Overhead steel cross-beams + hazard clearance headers at +5.8m above deck (plenty of clearance for MBT turret!)
  for (const gz of [-10, 0, 10]) {
    batcher.addBox('steelDark', 0, bridgeDeckY + 5.8, gz, 21.0, 0.45, 0.45);
  }
  batcher.addBox('hazardStripe', 0, bridgeDeckY + 5.8, 10.28, 16.4, 0.42, 0.12);
  batcher.addBox('hazardStripe', 0, bridgeDeckY + 5.8, -10.28, 16.4, 0.42, 0.12);

  // Gentle 16m-long Armored Bridge Approach Ramps (North & South, flush with bridgeDeckY + 0.08 asphalt deck!)
  addWalkableRamp('concreteDark', -9.8, 9.8, 17.0, 33.5, approachY, bridgeDeckY + 0.08, '-z', 'concrete');
  addWalkableRamp('concreteDark', -9.8, 9.8, -33.5, -17.0, approachY, bridgeDeckY + 0.08, '+z', 'concrete');
  // Approach side concrete wing walls
  addSolid('concrete', -10.1, approachY - 0.5, 25.0, 0.7, 2.8, 16.0, 'concrete');
  addSolid('concrete', 10.1, approachY - 0.5, 25.0, 0.7, 2.8, 16.0, 'concrete');
  addSolid('concrete', -10.1, approachY - 0.5, -25.0, 0.7, 2.8, 16.0, 'concrete');
  addSolid('concrete', 10.1, approachY - 0.5, -25.0, 0.7, 2.8, 16.0, 'concrete');

  // Infantry Canyon Pillboxes tucked safely outside the wadi tank road (West & East of Viaduct)
  for (const [pbX, pbZ] of [
    [-23, -15],
    [23, 15],
  ] as const) {
    const pby = getIronTerrainHeight(pbX, pbZ);
    addSolid('concrete', pbX, pby, pbZ - 3.0, 7.0, 3.2, 0.7, 'concrete', '#8c8376');
    addSolid('concrete', pbX, pby, pbZ + 3.0, 7.0, 3.2, 0.7, 'concrete');
    addSolid('concrete', pbX - 3.2, pby, pbZ, 0.7, 3.2, 5.4, 'concrete');
    addSolid('concreteDark', pbX, pby + 3.2, pbZ, 7.4, 0.45, 6.8, 'concrete');
    addSandbagLine(pbX + (pbX < 0 ? 4.5 : -4.5), pbZ, 1.0, 4.4);
  }
  addExplosiveBarrel(-7.8, 11.5, bridgeDeckY);
  addExplosiveBarrel(7.8, -11.5, bridgeDeckY);
  addExplosiveBarrel(-14.5, -3.5);
  addExplosiveBarrel(14.5, 3.5);

  // =========================================================================
  // ZONE 4: SECTOR A — «ТАНКОВЫЙ ЗАВОД» (West: x=-112, z=+10)
  // =========================================================================
  const aBaseX = -124;
  const aBaseZ = 10;
  const aY = getIronTerrainHeight(-112, 10);
  batcher.addBox('asphalt', -112, aY - 0.055, 10, 46, 0.14, 48);

  // Giant Drive-Through Tank Assembly Hall (x: -135..-113, z: -8..+28, h: 9.2m)
  // Tanks can roll straight through North/South 14m gates OR exit East toward Courtyard Flag A!
  const fH = 9.2;
  // West solid industrial wall
  addSolid('hangarMetal', aBaseX - 11, aY, aBaseZ, 1.0, fH, 36, 'metal', '#5a6672');
  // East wall with massive 16m central bay opening facing Flag A
  addSolid('hangarMetal', aBaseX + 11, aY, aBaseZ - 13, 1.0, fH, 10, 'metal', '#5a6672');
  addSolid('hangarMetal', aBaseX + 11, aY, aBaseZ + 13, 1.0, fH, 10, 'metal', '#5a6672');
  addSolid('steelDark', aBaseX + 11, aY + 6.0, aBaseZ, 1.0, fH - 6.0, 16.2, 'metal');
  // North & South gables with 14m wide, 6.2m tall armored drive-through doors
  for (const gz of [aBaseZ - 18, aBaseZ + 18]) {
    addSolid('hangarMetal', aBaseX - 9.0, aY, gz, 4.2, fH, 1.0, 'metal');
    addSolid('hangarMetal', aBaseX + 9.0, aY, gz, 4.2, fH, 1.0, 'metal');
    addSolid('steelDark', aBaseX, aY + 6.2, gz, 14.2, fH - 6.2, 1.0, 'metal');
    batcher.addBox('hazardStripe', aBaseX, aY + 6.3, gz + (gz < aBaseZ ? -0.55 : 0.55), 14.2, 0.45, 0.14);
  }
  // Foundry Roof + Industrial Skylight Clerestory + Overhead Yellow Gantry Crane (+7.6m clearance) & Smokestacks!
  addSolid('steelDark', aBaseX, aY + fH, aBaseZ, 23.2, 0.6, 37.2, 'metal');
  batcher.addBox('snowRoof', aBaseX, aY + fH + 0.7, aBaseZ, 22.6, 0.25, 36.6);
  batcher.addBox('steelDark', aBaseX, aY + fH + 1.45, aBaseZ, 7.6, 1.2, 26.0); // roof clerestory monitor
  batcher.addBox('glassTint', aBaseX + 3.85, aY + fH + 1.45, aBaseZ, 0.14, 0.85, 24.5);
  batcher.addBox('hazardStripe', aBaseX, aY + 7.75, aBaseZ - 3.5, 21.2, 0.72, 1.05); // interior gantry crane bridge
  batcher.addBox('steelDark', aBaseX + 1.8, aY + 7.15, aBaseZ - 3.5, 1.8, 0.7, 1.25); // crane winch trolley
  for (const sz of [-10, 10]) {
    batcher.addCylinder('steelDark', aBaseX - 7.5, aY + fH + 3.6, aBaseZ + sz, 0.85, 1.05, 6.4, 9);
    batcher.addCylinder('hazardStripe', aBaseX - 7.5, aY + fH + 5.9, aBaseZ + sz, 0.96, 0.98, 0.65, 9);
    collision.addCylinder(aBaseX - 7.5, aY + fH, aY + fH + 6.8, aBaseZ + sz, 1.0, 'metal');
    batcher.addBox('lampGlow', aBaseX, aY + fH - 0.12, aBaseZ + sz, 5.2, 0.14, 0.55); // foundry ceiling lamps
  }
  for (const bzOff of [-12, -4, 4, 12]) {
    batcher.addBox('steelDark', aBaseX - 11.7, aY + fH * 0.5, aBaseZ + bzOff, 0.65, fH, 0.75); // exterior wall buttresses
    collision.addBox(aBaseX - 11.7, aY + fH * 0.5, aBaseZ + bzOff, 0.65, fH, 0.75, 'metal');
  }

  // Interior West Infantry Catwalk (+4.2m elevation, safe from tanks, ideal for RPG/C4 ambush!)
  const fCatY = aY + 4.2;
  addSolid('steelDark', aBaseX - 8.2, fCatY - 0.35, aBaseZ - 4.0, 4.2, 0.35, 20.0, 'metal');
  addSolid('steelDark', aBaseX - 6.1, fCatY, aBaseZ - 8.5, 0.3, 1.08, 9.0, 'metal');
  addSolid('steelDark', aBaseX - 6.1, fCatY, aBaseZ + 1.5, 0.3, 1.08, 7.0, 'metal');
  addWalkableRamp('steelDark', aBaseX - 10.0, aBaseX - 6.4, aBaseZ + 6.0, aBaseZ + 15.2, aY, fCatY, '-z', 'metal');

  // Courtyard flanking cover & dragon's teeth protecting infantry doorway
  addSolid('containerBlue', -94, aY, 24, 3.2, 3.1, 8.4, 'metal', '#24588c');
  addSolid('containerHazard', -92, aY, -6, 8.4, 3.1, 3.2, 'metal', '#b4741c');
  addHullDownBerm(-86, 12, 1.4, 7.2);
  addDragonsTeeth(-109, -11, 2.2, 0, 4);
  addCrateCluster(-105, -2, aY);
  addExplosiveBarrel(-96, 18, aY);
  addExplosiveBarrel(-116, 4, aY);
  addFloodlightMast(-90, 26, -2.3);
  addFloodlightMast(-90, -10, -0.7);

  // =========================================================================
  // ZONE 5: SECTOR B — «НЕФТЕБАЗА» (East: x=+112, z=-10)
  // =========================================================================
  const bY = getIronTerrainHeight(112, -10);
  batcher.addBox('asphalt', 112, bY - 0.055, -10, 48, 0.14, 46);

  // Three Massive Cylindrical Fuel Silos + Interconnecting Overhead Transfer Pipelines & Dome Vents!
  for (const [sx, sz, colMat] of [
    [127, -23, 'concrete'] as const,
    [127, -10, 'concreteDark'] as const,
    [127, 3, 'concrete'] as const,
  ]) {
    batcher.addCylinder(colMat, sx, bY + 4.8, sz, 4.6, 4.6, 9.6, 14);
    batcher.addCylinder('hazardStripe', sx, bY + 8.6, sz, 4.68, 4.68, 0.65, 14);
    batcher.addCylinder('steelDark', sx, bY + 9.8, sz, 4.4, 4.7, 0.5, 14);
    batcher.addCylinder('steelDark', sx, bY + 10.35, sz, 0.85, 1.15, 0.7, 10); // dome pressure relief vent
    batcher.addBox('steelDark', sx - 4.72, bY + 5.0, sz, 0.24, 9.6, 0.72); // vertical maintenance ladder frame
    collision.addCylinder(sx, bY, bY + 10.0, sz, 4.65, 'metal');
    minimapRects.push({ x: sx, z: sz, w: 9.2, d: 9.2, color: '#78716c' });
  }
  // Elevated interconnecting refinery steel transfer pipes bridging all 3 silos!
  batcher.addCylinder('steelDark', 127, bY + 8.9, -10, 0.32, 0.32, 26.5, 8, Math.PI / 2);
  batcher.addCylinder('accentRed', 124.2, bY + 7.6, -10, 0.22, 0.22, 26.5, 8, Math.PI / 2);

  // Refinery Control Bunker on SW corner (infantry strongpoint)
  const rcX = 95;
  const rcZ = 6;
  addSolid('concrete', rcX, bY, rcZ - 4.0, 9.0, 3.8, 0.75, 'concrete', '#8c8376');
  addSolid('concrete', rcX, bY, rcZ + 4.0, 9.0, 3.8, 0.75, 'concrete');
  addSolid('concrete', rcX - 4.2, bY, rcZ, 0.75, 3.8, 7.2, 'concrete');
  addSolid('concreteDark', rcX, bY + 3.8, rcZ, 9.6, 0.45, 8.8, 'concrete');
  batcher.addBox('glassTint', rcX - 4.55, bY + 2.3, rcZ, 0.14, 1.1, 4.5);

  // Elevated Steel Pipe-Bridge spanning across the Refinery Yard (5.4m clearance for tanks beneath!)
  const pipeY = bY + 5.4;
  addSolid('steelDark', 108, pipeY - 0.35, -10, 3.4, 0.35, 22.0, 'metal', '#475569');
  addSolid('steelDark', 106.4, pipeY, -10, 0.25, 1.05, 21.6, 'metal'); // West rail cover
  addSolid('steelDark', 109.6, pipeY, -10, 0.25, 1.05, 21.6, 'metal'); // East rail cover
  // Support columns outside the central tank lane
  addSolid('steelDark', 108, bY, -20.5, 1.1, 5.4, 1.1, 'metal');
  addSolid('steelDark', 108, bY, 0.5, 1.1, 5.4, 1.1, 'metal');
  // Walkable ramps up onto the Pipe-Bridge from North & South
  addWalkableRamp('steelDark', 106.5, 109.5, -31.5, -21.0, bY, pipeY, '+z', 'metal');
  addWalkableRamp('steelDark', 106.5, 109.5, 1.0, 11.5, bY, pipeY, '-z', 'metal');

  // Refinery containment walls, containers & volatile fuel drum clusters
  addSolid('containerRed', 94, bY, -24, 8.2, 3.1, 3.2, 'metal', '#8c2d2d');
  addSolid('containerOlive', 117, bY, 10, 8.2, 3.1, 3.2, 'metal', '#3c5540');
  addHullDownBerm(88, -12, 1.4, 7.6);
  addCrateCluster(116, -22, bY);
  addExplosiveBarrel(119, -15, bY);
  addExplosiveBarrel(119, -5, bY);
  addExplosiveBarrel(101, -14, bY);
  addExplosiveBarrel(102, -2, bY);
  addFloodlightMast(90, 12, 0.8);
  addFloodlightMast(90, -28, 2.4);

  // =========================================================================
  // ZONE 6: SECTOR D — «ПЕРЕДОВОЙ РЕДУТ» (South-West Elevated Hull-Down Ridge: -64, +84)
  // =========================================================================
  const dX = -64;
  const dZ = 84;
  const dY = getIronTerrainHeight(dX, dZ);
  batcher.addBox('asphalt', dX, dY - 0.055, dZ, 38, 0.14, 34);

  // Hull-Down Tank Berms facing North & East across the Wadi & Central Highway!
  addHullDownBerm(dX - 10, dZ - 16, 9.5, 1.5);
  addHullDownBerm(dX + 10, dZ - 16, 9.5, 1.5);
  addHullDownBerm(dX + 18, dZ - 3, 1.5, 9.5);

  // Infantry Fortified Bunker on SW corner (protected from tanks by dragon's teeth)
  addSolid('concrete', dX - 14, dY, dZ + 11, 8.2, 3.4, 0.75, 'concrete', '#8c8376');
  addSolid('concrete', dX - 18, dY, dZ + 7, 0.75, 3.4, 8.2, 'concrete');
  addSolid('concreteDark', dX - 14, dY + 3.4, dZ + 7, 8.6, 0.45, 8.6, 'concrete');
  addDragonsTeeth(dX - 18, dZ + 1, 2.3, 0, 4);
  addSolid('containerBlue', dX + 14, dY, dZ + 12, 7.8, 3.1, 3.2, 'metal', '#24588c');
  addRepairPad('repair_flag_d', dX - 13, dZ - 5, 'flag', 'iron_d');
  addSandbagLine(dX - 3, dZ + 14, 7.2, 1.1);
  addCrateCluster(dX - 6, dZ + 9, dY);
  addExplosiveBarrel(dX + 7, dZ - 11, dY);
  addFloodlightMast(dX + 19, dZ + 14, -2.4);

  // =========================================================================
  // ZONE 7: SECTOR E — «ВЫСОТА АРТИЛЛЕРИЯ» (North-East Elevated Hull-Down Ridge: +64, -84)
  // =========================================================================
  const eX = 64;
  const eZ = -84;
  const eY = getIronTerrainHeight(eX, eZ);
  batcher.addBox('asphalt', eX, eY - 0.055, eZ, 38, 0.14, 34);

  // Hull-Down Tank Berms facing South & West across the Wadi & Central Highway!
  addHullDownBerm(eX - 10, eZ + 16, 9.5, 1.5);
  addHullDownBerm(eX + 10, eZ + 16, 9.5, 1.5);
  addHullDownBerm(eX - 18, eZ + 3, 1.5, 9.5);

  // Infantry Command Bunker + Spinning Tactical Radar Dish landmark on NE corner
  addSolid('concrete', eX + 14, eY, eZ - 11, 8.2, 3.8, 0.75, 'concrete', '#8c8376');
  addSolid('concrete', eX + 18, eY, eZ - 7, 0.75, 3.8, 8.2, 'concrete');
  addSolid('concreteDark', eX + 14, eY + 3.8, eZ - 7, 8.6, 0.45, 8.6, 'concrete');
  addDragonsTeeth(eX + 11, eZ - 1, 2.3, 0, 4);
  addSolid('containerRed', eX - 14, eY, eZ - 12, 7.8, 3.1, 3.2, 'metal', '#8c2d2d');
  addRepairPad('repair_flag_e', eX + 13, eZ + 5, 'flag', 'iron_e');
  addSandbagLine(eX + 3, eZ - 14, 7.2, 1.1);
  addCrateCluster(eX + 4, eZ - 9, eY);
  addExplosiveBarrel(eX - 7, eZ + 11, eY);
  addFloodlightMast(eX - 19, eZ - 14, 0.8);

  // Rotating Artillery Fire-Control Radar Dish atop Bunker E (CC0 satellite-dish-antenna GLB!)
  const radarDish = new THREE.Group();
  radarDish.position.set(eX + 14, eY + 5.7, eZ - 7);
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.72 });
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.48, metalness: 0.3, side: THREE.DoubleSide });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.35 });
  disposableMats.push(mastMat, dishMat, accentMat);
  const pedGeo = new THREE.CylinderGeometry(0.45, 0.72, 2.1, 10);
  const dishGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.1, 0.25),
      new THREE.Vector2(2.2, 0.82),
      new THREE.Vector2(2.8, 1.5),
    ],
    14
  );
  const feedGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.8, 8);
  disposableGeos.push(pedGeo, dishGeo, feedGeo);
  const pedMesh = new THREE.Mesh(pedGeo, mastMat);
  pedMesh.position.y = -0.55;
  const ironRadarGlb = assets?.createFittedGroup('radar_dish', 4.8, 4.8, 3.6, {
    ownedMaterials: disposableMats,
    castShadow: shadowsEnabled,
    receiveShadow: true,
    uniformScale: true,
    colorTint: 0xe6d8c0,
  });
  if (ironRadarGlb) {
    ironRadarGlb.position.set(0, -0.3, 0);
    radarDish.add(pedMesh, ironRadarGlb);
    ironRadarGlb.traverse((o) => {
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
  collision.addCylinder(eX + 14, eY + 4.2, eY + 6.2, eZ - 7, 0.65, 'metal');
  collision.addEllipsoid(eX + 14, eY + 6.8, eZ - 7, 2.35, 1.95, 2.35, 'metal');

  // Tall Radio Tower + Blinking Aviation Beacon near Sector E (HDR emissive bloom!)
  const towerX = eX + 20;
  const towerZ = eZ - 15;
  addSolid('steelDark', towerX, eY, towerZ, 1.8, 19.0, 1.8, 'metal', '#475569');
  batcher.addBox('accentRed', towerX, eY + 15.8, towerZ, 2.0, 2.4, 2.0);
  batcher.addBox('snowRoof', towerX, eY + 11.4, towerZ, 2.0, 2.4, 2.0);
  const beaconGeo = new THREE.SphereGeometry(0.5, 10, 8);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff4526,
    emissive: new THREE.Color(0xff3318),
    emissiveIntensity: 3.2,
    roughness: 0.2,
  });
  const beaconLight = new THREE.Mesh(beaconGeo, beaconMat);
  beaconLight.position.set(towerX, eY + 19.5, towerZ);
  root.add(beaconLight);
  disposableGeos.push(beaconGeo);
  disposableMats.push(beaconMat);

  // Dummy rotor group (interface compatibility with BuiltMap)
  const heliRotor = new THREE.Group();
  root.add(heliRotor);

  // =========================================================================
  // MID-MAP ARMORED HULL-DOWN POSITIONS, OVERLOOKS & ROAD CHECKPOINTS
  // =========================================================================
  const midBerms: Array<[number, number, number, number]> = [
    // Flanking highway hull-down positions (kept off road centerlines so tanks roll past cleanly!)
    [-16, 64, 7.2, 1.4],
    [16, 64, 7.2, 1.4],
    [-16, -64, 7.2, 1.4],
    [16, -64, 7.2, 1.4],
    // SE Dunes Overlook tank revetment
    [76, 64, 9.2, 1.5],
    [62, 78, 1.5, 8.2],
    // NW Mesa Overlook tank revetment
    [-76, -64, 9.2, 1.5],
    [-62, -78, 1.5, 8.2],
    // Wadi mid-flank cover blocks (allowing tank peek-a-boo!)
    [-54, -14, 6.4, 1.4],
    [54, 14, 6.4, 1.4],
  ];
  for (const [bx, bz, sx, sz] of midBerms) {
    addHullDownBerm(bx, bz, sx, sz);
  }

  // Roadside supply clusters & explosive barrels at tactical ambush junctions
  addCrateCluster(72, 74);
  addCrateCluster(-72, -74);
  addCrateCluster(-44, 34);
  addCrateCluster(44, -34);
  addExplosiveBarrel(-15, 60);
  addExplosiveBarrel(15, -60);
  addExplosiveBarrel(70, 66);
  addExplosiveBarrel(-70, -66);
  addExplosiveBarrel(-54, -11);
  addExplosiveBarrel(54, 11);

  // Merge all static architectural geometry into ~16 draw calls!
  const staticMeshes = batcher.buildMeshes(mats, root);
  const shadowCasterMeshes: THREE.Mesh[] = [];
  for (const m of staticMeshes) {
    if (m.castShadow) shadowCasterMeshes.push(m);
    m.castShadow = shadowsEnabled && m.castShadow;
    disposableGeos.push(m.geometry);
  }

  // =========================================================================
  // INSTANCED ARID CYPRESS/SCRUB PINES & SANDSTONE CANYON BOULDERS
  // =========================================================================
  const rand = seededRand(20261225);
  const treePositions: Array<{ x: number; y: number; z: number; scale: number; rot: number }> = [];
  const rockPositions: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];

  const isClearOfZones = (x: number, z: number, margin: number): boolean => {
    if (Math.abs(x) > IRON_PLAYABLE_BOUND - 8 || Math.abs(z) > IRON_PLAYABLE_BOUND - 8) return false;
    if (isOnIronRoad(x, z)) return false;
    // Keep wide armored clearance around HQs, flags, bridge, and wadi driving lane!
    if (Math.abs(z) < 20 && Math.abs(x) < 125) return false;
    if (Math.abs(x) < 24 && Math.abs(z) < 48) return false;
    const zones: Array<[number, number, number]> = [
      [0, 154, 42],
      [0, -154, 42],
      [-112, 10, 38],
      [112, -10, 38],
      [-64, 84, 30],
      [64, -84, 30],
      [76, 72, 18],
      [-76, -72, 18],
    ];
    for (const [zx, zz, zr] of zones) {
      if (Math.hypot(x - zx, z - zz) < zr + margin) return false;
    }
    return true;
  };

  for (let attempt = 0; attempt < 520 && treePositions.length < 110; attempt++) {
    const x = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
    const z = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
    if (!isClearOfZones(x, z, 3.0)) continue;
    let tooClose = false;
    for (const t of treePositions) {
      if (Math.hypot(x - t.x, z - t.z) < 11.0) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const y = getIronTerrainHeight(x, z);
    const scale = 0.85 + rand() * 0.7;
    treePositions.push({ x, y, z, scale, rot: rand() * Math.PI * 2 });
    collision.addCylinder(x, y - 0.15, y + 3.4 * scale, z, 0.34 * scale, 'wood');
  }

  for (let attempt = 0; attempt < 420 && rockPositions.length < 72; attempt++) {
    const x = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
    const z = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
    if (!isClearOfZones(x, z, 2.0)) continue;
    let tooClose = false;
    for (const r of rockPositions) {
      if (Math.hypot(x - r.x, z - r.z) < 13.5) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const y = getIronTerrainHeight(x, z);
    const sx = 2.0 + rand() * 3.0;
    const sy = 1.4 + rand() * 2.2;
    const sz = 2.0 + rand() * 3.0;
    rockPositions.push({ x, y, z, sx, sy, sz, rot: rand() * Math.PI * 2 });
    collision.addEllipsoid(x, y + sy * 0.6, z, sx * 0.9, sy * 0.92, sz * 0.9, 'rock');
  }

  const dummy = new THREE.Object3D();
  const useDesertNatureGlbs = props.has('desert_cypress') && props.has('desert_boulder');
  let instTrunk: THREE.InstancedMesh | null = null;
  let instCrownLow: THREE.InstancedMesh | null = null;
  let instCrownTop: THREE.InstancedMesh | null = null;
  let instRocks: THREE.InstancedMesh | null = null;
  let instClutter: THREE.InstancedMesh | null = null;

  if (useDesertNatureGlbs) {
    // 1. Real CC0 Arid Mediterranean Cypress Trees with GPU wind sway (1 instanced draw call!)
    const cypressTints = [0x9eb078, 0xb2be84, 0x8ea06e, 0xc2c48a];
    for (let i = 0; i < treePositions.length; i++) {
      const t = treePositions[i];
      const h = (8.4 + (i % 4) * 0.6) * t.scale;
      const w = 3.1 * t.scale;
      props.addFitted('desert_cypress', t.x, t.y - 0.25, t.z, w, h, w, t.rot, cypressTints[i % cypressTints.length]);
    }
    // 2. Poly Haven Photogrammetry Sandstone Canyon Boulders (1 instanced draw call!)
    const sandstoneTints = [0xe8d4be, 0xdcc4aa, 0xf2dfc8];
    for (let i = 0; i < rockPositions.length; i++) {
      const r = rockPositions[i];
      props.addFitted('desert_boulder', r.x, r.y - 0.4, r.z, r.sx * 2.15, r.sy * 1.95, r.sz * 2.15, r.rot, sandstoneTints[i % sandstoneTints.length]);
    }
    // 3. Instanced Arid Steppe Grass / Sagebrush Clutter (spatially chunked!)
    const aridScrubTints = [0xa89b62, 0x918a58, 0xb89a66];
    for (let attempt = 0; attempt < 130; attempt++) {
      const x = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
      const z = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
      if (!isClearOfZones(x, z, 0.2)) continue;
      const y = getIronTerrainHeight(x, z);
      const s = 0.8 + rand() * 0.95;
      props.addFitted('grass_clump', x, y - 0.1, z, s * 1.35, s * 0.9, s * 1.35, rand() * Math.PI * 2, aridScrubTints[attempt % aridScrubTints.length]);
    }
  } else {
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.38, 3.25, 7);
    trunkGeo.translate(0, 1.6, 0);
    const crownLowGeo = buildSculptedConiferTierGeo(2.2, 4.3, 4.05, 8, 41, false);
    const crownTopGeo = buildSculptedConiferTierGeo(1.52, 3.55, 6.25, 7, 53, false);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d422e, roughness: 0.92 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 });
    disposableGeos.push(trunkGeo, crownLowGeo, crownTopGeo);
    disposableMats.push(trunkMat, foliageMat);

    const treeCount = treePositions.length;
    instTrunk = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    instCrownLow = new THREE.InstancedMesh(crownLowGeo, foliageMat, treeCount);
    instCrownTop = new THREE.InstancedMesh(crownTopGeo, foliageMat, treeCount);
    instTrunk.castShadow = shadowsEnabled;
    instCrownLow.castShadow = shadowsEnabled;
    instCrownLow.receiveShadow = true;
    instCrownTop.castShadow = shadowsEnabled;

    const aridPalette = [
      new THREE.Color(0x4a5e32),
      new THREE.Color(0x5d6e39),
      new THREE.Color(0x3f532c),
      new THREE.Color(0x6b743e),
    ];
    for (let i = 0; i < treeCount; i++) {
      const t = treePositions[i];
      dummy.position.set(t.x, t.y - 0.15, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      instTrunk.setMatrixAt(i, dummy.matrix);
      instCrownLow.setMatrixAt(i, dummy.matrix);
      instCrownTop.setMatrixAt(i, dummy.matrix);
      const tint = aridPalette[i % aridPalette.length];
      instCrownLow.setColorAt(i, tint);
      instCrownTop.setColorAt(i, tint.clone().multiplyScalar(1.16));
    }
    instTrunk.instanceMatrix.needsUpdate = true;
    instCrownLow.instanceMatrix.needsUpdate = true;
    instCrownTop.instanceMatrix.needsUpdate = true;
    if (instCrownLow.instanceColor) instCrownLow.instanceColor.needsUpdate = true;
    if (instCrownTop.instanceColor) instCrownTop.instanceColor.needsUpdate = true;
    root.add(instTrunk, instCrownLow, instCrownTop);

    const rockGeo = buildCraggyBoulderGeo('sandstone');
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, roughness: 0.92 });
    disposableGeos.push(rockGeo);
    disposableMats.push(rockMat);
    instRocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
    instRocks.castShadow = shadowsEnabled;
    instRocks.receiveShadow = true;
    const rockPalette = [new THREE.Color(0xf2e4d5), new THREE.Color(0xfff0dc), new THREE.Color(0xdfcbb6)];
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
    const clutterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.92 });
    disposableGeos.push(clutterGeo);
    disposableMats.push(clutterMat);
    const clutterSpots: Array<{ x: number; y: number; z: number; s: number; rot: number; col: number }> = [];
    const clutterColors = [0x6e7444, 0x7e7648, 0x9b6e4b, 0x8a6443];
    for (let attempt = 0; attempt < 460 && clutterSpots.length < 160; attempt++) {
      const x = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
      const z = (rand() * 2 - 1) * (IRON_PLAYABLE_BOUND - 10);
      if (!isClearOfZones(x, z, 0.2)) continue;
      const y = getIronTerrainHeight(x, z);
      clutterSpots.push({
        x,
        y,
        z,
        s: 0.7 + rand() * 1.15,
        rot: rand() * Math.PI * 2,
        col: clutterColors[attempt % clutterColors.length],
      });
    }
    instClutter = new THREE.InstancedMesh(clutterGeo, clutterMat, clutterSpots.length);
    instClutter.receiveShadow = true;
    const cTmp = new THREE.Color();
    for (let i = 0; i < clutterSpots.length; i++) {
      const cl = clutterSpots[i];
      dummy.position.set(cl.x, cl.y - 0.06, cl.z);
      dummy.rotation.set(0, cl.rot, 0);
      dummy.scale.set(cl.s * 1.15, cl.s * 0.75, cl.s * 1.15);
      dummy.updateMatrix();
      instClutter.setMatrixAt(i, dummy.matrix);
      instClutter.setColorAt(i, cTmp.setHex(cl.col));
    }
    instClutter.instanceMatrix.needsUpdate = true;
    if (instClutter.instanceColor) instClutter.instanceColor.needsUpdate = true;
    root.add(instClutter);
  }

  // Flush all batched GPU-instanced CC0 polygonal props!
  props.flush(root, shadowsEnabled, extraShadowCasters, extraDisposers);
  extraDisposers.push(dressGround(collision, terrainMesh.material as THREE.Material, mats.asphalt));

  // =========================================================================
  // CAPTURE POINT FLAGPOLES (A - E)
  // =========================================================================
  const poleGeo = new THREE.CylinderGeometry(0.13, 0.16, 13.0, 10);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.36, metalness: 0.76 });
  const ringGeo = new THREE.RingGeometry(2.2, 2.75, 24);
  ringGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(poleGeo, ringGeo);
  disposableMats.push(poleMat);

  const capturePoints: CapturePointDef[] = IRON_CAPTURE_POINT_DEFS.map((d) => ({ ...d }));
  const flagPoles: THREE.Mesh[] = [];
  for (const cp of capturePoints) {
    const y = cp.id === 'iron_c' ? bridgeDeckY : getIronTerrainHeight(cp.x, cp.z);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(cp.x, y + 6.5, cp.z);
    pole.castShadow = shadowsEnabled;
    root.add(pole);
    flagPoles.push(pole);
    collision.addCylinder(cp.x, y, y + 13.0, cp.z, 0.16, 'metal');

    const fGeo = new THREE.PlaneGeometry(3.8, 2.1, 8, 2);
    fGeo.translate(1.9, 0, 0);
    disposableGeos.push(fGeo);
    const flagMat = new THREE.MeshStandardMaterial({
      map: textures.flagEmblem,
      color: cp.initialOwner === 'blue' ? 0x3596d4 : cp.initialOwner === 'red' ? 0xd25252 : 0xe4e8ee,
      roughness: 0.82,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    const flagMesh = new THREE.Mesh(fGeo, flagMat);
    flagMesh.position.set(cp.x, y + (cp.initialOwner ? 11.4 : 6.2), cp.z);
    root.add(flagMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: cp.initialOwner === 'blue' ? 0x38bdf8 : cp.initialOwner === 'red' ? 0xf87171 : 0xf8fafc,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.set(cp.x, y + 0.06, cp.z);
    root.add(ringMesh);
    disposableMats.push(flagMat, ringMat);

    flagVisuals.push({
      pointId: cp.id,
      code: cp.code,
      flagMesh,
      ringMesh,
      poleBaseY: y + 2.5,
      poleHeight: 9.1,
    });
  }

  // =========================================================================
  // ARMORED & INFANTRY TACTICAL NAVIGATION GRAPH (66 Connected Nodes!)
  // =========================================================================
  const rawNodes: Array<[number, number, string?, number?]> = [
    // HQ Blue & 3 Wide South Exits
    [0, 154, 'hq_blue'],
    [-28, 146],
    [0, 128],
    [28, 146],
    [-46, 118],
    [46, 118],
    // Central Armored Highway South
    [0, 96],
    [0, 62],
    [0, 38],
    // Iron Viaduct Deck (Flag C)
    [0, 14, undefined, bridgeDeckY],
    [0, 0, 'iron_c', bridgeDeckY],
    [0, -14, undefined, bridgeDeckY],
    // Central Armored Highway North
    [0, -38],
    [0, -62],
    [0, -96],
    [0, -128],
    // HQ Red & 3 Wide North Exits
    [0, -154, 'hq_red'],
    [-28, -146],
    [28, -146],
    [-46, -118],
    [46, -118],
    // Sector D — Southern Redoubt & Approaches
    [-64, 84, 'iron_d'],
    [-34, 84],
    [-86, 84],
    [-64, 54],
    [-34, 52],
    [-90, 50],
    // Sector A — Tank Foundry Courtyard & Highway
    [-102, 10, 'iron_a'],
    [-102, 34],
    [-102, -18],
    [-124, 34],
    [-124, 10],
    [-124, -16],
    [-74, 12],
    [-74, -22],
    // NW Flank & Overlook Mesa
    [-94, -52],
    [-82, -78],
    [-50, -82],
    [-48, -50],
    [-34, -104],
    // SE Flank & Overlook Dunes
    [40, 92],
    [76, 82],
    [94, 52],
    [52, 50],
    [82, 24],
    // Sector B — Fuel Refinery & Approaches
    [108, -10, 'iron_b'],
    [102, 20],
    [102, -36],
    [74, -12],
    [74, 22],
    // Sector E — Artillery Ridge & Approaches
    [64, -84, 'iron_e'],
    [34, -84],
    [88, -84],
    [64, -54],
    [34, -52],
    [90, -50],
    // East-West Dry Canyon Wadi Tank Floor (runs right under Iron Viaduct!)
    [-52, 2],
    [-28, 0],
    [0, 0, undefined, getIronTerrainHeight(0, 0)],
    [28, 0],
    [52, -2],
    // Outer Wide Armor Flanking Corridors
    [-144, 62],
    [-144, -44],
    [144, 44],
    [144, -62],
  ];

  const navNodes: NavNode[] = rawNodes.map(([x, z, tag, overrideY], id) => ({
    id,
    x,
    y: overrideY ?? getIronTerrainHeight(x, z),
    z,
    neighbors: [],
    tag,
  }));

  for (let i = 0; i < navNodes.length; i++) {
    for (let j = i + 1; j < navNodes.length; j++) {
      const a = navNodes[i];
      const b = navNodes[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      // Avoid vertically bridging directly between upper Viaduct deck and lower wadi floor
      if (Math.abs(a.y - b.y) > 5.0 && d < 22) continue;
      if (d <= 48) {
        const from = new THREE.Vector3(a.x, a.y + 1.4, a.z);
        const to = new THREE.Vector3(b.x, b.y + 1.4, b.z);
        if (collision.hasLineOfSight(from, to)) {
          a.neighbors.push(j);
          b.neighbors.push(i);
        }
      }
    }
  }

  // Ensure full connectivity
  for (let i = 0; i < navNodes.length; i++) {
    const a = navNodes[i];
    if (a.neighbors.length < 2) {
      const sorted = navNodes
        .filter((n) => n.id !== a.id && !a.neighbors.includes(n.id) && Math.abs(n.y - a.y) < 5.5)
        .sort((u, v) => Math.hypot(u.x - a.x, u.z - a.z) - Math.hypot(v.x - a.x, v.z - a.z));
      for (const n of sorted.slice(0, 2 - a.neighbors.length)) {
        a.neighbors.push(n.id);
        if (!n.neighbors.includes(a.id)) n.neighbors.push(a.id);
      }
    }
  }

  // =========================================================================
  // SPAWN ANCHORS (Infantry HQ + Controlled Flags — all verified unobstructed!)
  // =========================================================================
  const makePt = (x: number, z: number, overrideY?: number) =>
    new THREE.Vector3(x, (overrideY ?? getIronTerrainHeight(x, z)) + 0.05, z);

  const spawnAnchors: SpawnAnchor[] = [
    {
      id: 'hq_blue',
      label: 'Бронебаза «Ядро» (HQ)',
      owner: 'blue',
      points: [makePt(-6, 154), makePt(6, 154), makePt(0, 144), makePt(-22, 148), makePt(22, 148)],
    },
    {
      id: 'hq_red',
      label: 'Плацдарм «Рут» (HQ)',
      owner: 'red',
      points: [makePt(-6, -154), makePt(6, -154), makePt(0, -144), makePt(-22, -148), makePt(22, -148)],
    },
    {
      id: 'iron_a',
      label: 'Точка A • Танковый завод',
      owner: 'flag',
      flagId: 'iron_a',
      points: [makePt(-102, 24), makePt(-102, -4), makePt(-122, 10), makePt(-88, 4)],
    },
    {
      id: 'iron_b',
      label: 'Точка B • Нефтебаза',
      owner: 'flag',
      flagId: 'iron_b',
      points: [makePt(102, -18), makePt(114, -20), makePt(98, -6), makePt(112, 2)],
    },
    {
      id: 'iron_c',
      label: 'Точка C • Железный мост',
      owner: 'flag',
      flagId: 'iron_c',
      points: [
        makePt(-4, 8, bridgeDeckY),
        makePt(4, -8, bridgeDeckY),
        makePt(-18, 2),
        makePt(18, -2),
      ],
    },
    {
      id: 'iron_d',
      label: 'Точка D • Передовой редут',
      owner: 'flag',
      flagId: 'iron_d',
      points: [makePt(-58, 92), makePt(-72, 92), makePt(-54, 78), makePt(-64, 74)],
    },
    {
      id: 'iron_e',
      label: 'Точка E • Высота «Артиллерия»',
      owner: 'flag',
      flagId: 'iron_e',
      points: [makePt(58, -92), makePt(72, -92), makePt(54, -78), makePt(64, -74)],
    },
  ];

  // =========================================================================
  // 12 PLAYABLE MILITARY VEHICLE SPAWN PADS (MBT, IFV, RECON BUGGY!)
  // =========================================================================
  // Yaw convention: vehicle forward is (-sin(yaw), -cos(yaw)); yaw=0 faces North (-Z), yaw=PI faces South (+Z)!
  const vehicleSpawns: VehicleSpawnDef[] = [
    // HQ Blue Motorpool (facing North toward battle)
    { id: 'v_blue_tank', type: 'tank', x: -13, z: 145, yaw: 0, owner: 'blue', respawnSec: 34 },
    { id: 'v_blue_ifv', type: 'ifv', x: 13, z: 145, yaw: 0, owner: 'blue', respawnSec: 28 },
    { id: 'v_blue_buggy_w', type: 'buggy', x: -26, z: 155, yaw: 0.35, owner: 'blue', respawnSec: 20 },
    { id: 'v_blue_buggy_e', type: 'buggy', x: 26, z: 155, yaw: -0.35, owner: 'blue', respawnSec: 20 },

    // HQ Red Staging Base (facing South toward battle)
    { id: 'v_red_tank', type: 'tank', x: 13, z: -145, yaw: Math.PI, owner: 'red', respawnSec: 34 },
    { id: 'v_red_ifv', type: 'ifv', x: -13, z: -145, yaw: Math.PI, owner: 'red', respawnSec: 28 },
    { id: 'v_red_buggy_e', type: 'buggy', x: 26, z: -155, yaw: Math.PI - 0.35, owner: 'red', respawnSec: 20 },
    { id: 'v_red_buggy_w', type: 'buggy', x: -26, z: -155, yaw: Math.PI + 0.35, owner: 'red', respawnSec: 20 },

    // Forward Sector Armored Reinforcements!
    { id: 'v_flag_a_tank', type: 'tank', x: -108, z: 32, yaw: -Math.PI * 0.5, owner: 'flag', flagId: 'iron_a', respawnSec: 38 },
    { id: 'v_flag_b_ifv', type: 'ifv', x: 108, z: -34, yaw: Math.PI * 0.5, owner: 'flag', flagId: 'iron_b', respawnSec: 32 },
    { id: 'v_flag_d_buggy', type: 'buggy', x: -49, z: 88, yaw: -0.35, owner: 'flag', flagId: 'iron_d', respawnSec: 22 },
    { id: 'v_flag_e_buggy', type: 'buggy', x: 49, z: -88, yaw: Math.PI - 0.35, owner: 'flag', flagId: 'iron_e', respawnSec: 22 },
  ];

  // Animated map elements (radar dish, aviation beacon, wind-rippled flags)
  const update = (dt: number, elapsed: number) => {
    radarDish.rotation.y += dt * 0.65;
    beaconLight.visible = Math.sin(elapsed * 4.2) > 0.25;

    for (let i = 0; i < flagVisuals.length; i++) {
      const fv = flagVisuals[i];
      const pos = fv.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const ripple = Math.sin(elapsed * 5.6 - vx * 1.7 + i * 1.5) * (vx * 0.12);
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
      fMat.color.setHex(0xe4e8ee);
      rMat.color.setHex(0xeef2f6);
    }
  };

  const setShadowsEnabled = (enabled: boolean) => {
    terrainMesh.receiveShadow = enabled;
    for (const m of shadowCasterMeshes) m.castShadow = enabled;
    for (const o of extraShadowCasters) o.castShadow = enabled;
    for (const b of barrels) b.mesh.castShadow = enabled;
    for (const pole of flagPoles) pole.castShadow = enabled;
    if (instTrunk) instTrunk.castShadow = enabled;
    if (instCrownLow) instCrownLow.castShadow = enabled;
    if (instCrownTop) instCrownTop.castShadow = enabled;
    if (instRocks) instRocks.castShadow = enabled;
  };

  const dispose = () => {
    instTrunk?.dispose();
    instCrownLow?.dispose();
    instCrownTop?.dispose();
    instRocks?.dispose();
    instClutter?.dispose();
    for (const fn of extraDisposers) fn();
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
  };

  return {
    mapId: 'iron_basin',
    terrain: IRON_BASIN_TERRAIN,
    atmosphere: {
      bgColor: 0xdfceb2,
      fogColor: 0xdfceb2,
      fogDensityMult: 0.44, // clearer long-range sightlines for armored tank duels!
      sunColor: 0xfff2dc,
      sunIntensity: 2.12,
      hemiSky: 0xd2e4f6,
      hemiGround: 0xbea68a,
      hemiIntensity: 1.08,
      weatherKind: 'dust',
      menuOrbitRadius: 118,
      menuOrbitHeight: 50,
      shadowSpan: 195,
    },
    hqBluePos: [0, 154],
    hqRedPos: [0, -154],
    root,
    collision,
    capturePoints,
    flagVisuals,
    barrels,
    navNodes,
    minimapRects,
    spawnAnchors,
    vehicleSpawns,
    repairPads,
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
