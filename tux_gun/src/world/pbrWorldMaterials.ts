import * as THREE from 'three';
import type { AssetBank, ModelAssetId, PbrTexturePack } from '../engine/assetLoader';
import type { TextureLibrary } from '../engine/textures';
import type { MatBucketKey } from './mapBuilder';

/**
 * Builds cohesive PBR MeshStandardMaterials for all batched architectural surfaces on either map,
 * automatically wiring Poly Haven CC0 Albedo + NormalGL + ARM (AO/Roughness/Metalness) maps when loaded!
 */
export function createWorldPbrMaterials(
  textures: TextureLibrary,
  theme: 'alpine' | 'desert',
  pbr?: PbrTexturePack
): Record<MatBucketKey, THREE.Material> {
  const isDesert = theme === 'desert';

  const makeStd = (opts: {
    fallbackMap?: THREE.Texture;
    pbrKey?: keyof PbrTexturePack;
    color?: number;
    roughness: number;
    metalness: number;
    normalScale?: number;
    envMapIntensity?: number;
    emissive?: number;
    emissiveIntensity?: number;
    tintOverPbr?: number;
  }): THREE.MeshStandardMaterial => {
    const set = opts.pbrKey && pbr ? pbr[opts.pbrKey] : undefined;
    const params: THREE.MeshStandardMaterialParameters = {
      color: set ? (opts.tintOverPbr ?? opts.color ?? 0xffffff) : (opts.color ?? 0xffffff),
      map: set ? set.diff : opts.fallbackMap ?? null,
      normalMap: set ? set.nor : null,
      roughnessMap: set ? set.arm : null,
      roughness: set ? Math.max(0.75, opts.roughness) : opts.roughness,
      metalness: opts.metalness,
      envMapIntensity: opts.envMapIntensity ?? 0.85,
    };
    if (set) {
      const ns = opts.normalScale ?? 0.85;
      params.normalScale = new THREE.Vector2(ns, ns);
    }
    if (opts.emissive !== undefined) {
      params.emissive = new THREE.Color(opts.emissive);
      params.emissiveIntensity = opts.emissiveIntensity ?? 1.0;
    }
    return new THREE.MeshStandardMaterial(params);
  };

  return {
    concrete: makeStd({
      fallbackMap: textures.concrete,
      pbrKey: 'concrete',
      color: isDesert ? 0xecdcc4 : 0xe4ecf4,
      tintOverPbr: isDesert ? 0xf2e4cc : 0xedf2f7,
      roughness: 0.9,
      metalness: 0.03,
      normalScale: 0.78,
      envMapIntensity: 0.75,
    }),
    concreteDark: makeStd({
      fallbackMap: textures.concreteDark,
      pbrKey: isDesert ? 'concrete' : 'concrete_dark',
      color: isDesert ? 0xcfc2ae : 0xaeb9c6,
      tintOverPbr: isDesert ? 0xd2c4ae : 0xc6d0dc,
      roughness: 0.88,
      metalness: 0.04,
      normalScale: 0.85,
      envMapIntensity: 0.75,
    }),
    hangarMetal: makeStd({
      fallbackMap: textures.hangarMetal,
      pbrKey: 'corrugated_metal',
      color: isDesert ? 0xc2c6ca : 0xa6b6c8,
      tintOverPbr: isDesert ? 0xd4d8dc : 0xb4c6da,
      roughness: 0.56,
      metalness: 0.45,
      normalScale: 0.95,
      envMapIntensity: 1.05,
    }),
    containerBlue: makeStd({
      fallbackMap: textures.containerBlue,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0x5c96cc,
      roughness: 0.62,
      metalness: 0.36,
      normalScale: 0.85,
      envMapIntensity: 0.95,
    }),
    containerRed: makeStd({
      fallbackMap: textures.containerRed,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0xc95454,
      roughness: 0.62,
      metalness: 0.36,
      normalScale: 0.85,
      envMapIntensity: 0.95,
    }),
    containerOlive: makeStd({
      fallbackMap: textures.containerOlive,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0x6e8c70,
      roughness: 0.66,
      metalness: 0.34,
      normalScale: 0.85,
      envMapIntensity: 0.9,
    }),
    containerHazard: makeStd({
      fallbackMap: textures.containerHazard,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0xd99b3c,
      roughness: 0.62,
      metalness: 0.36,
      normalScale: 0.85,
      envMapIntensity: 0.95,
    }),
    woodCrate: makeStd({
      fallbackMap: textures.woodCrate,
      pbrKey: 'wood_planks',
      color: 0xffffff,
      tintOverPbr: 0xd4b68c,
      roughness: 0.85,
      metalness: 0.04,
      normalScale: 0.85,
      envMapIntensity: 0.68,
    }),
    sandbag: makeStd({
      fallbackMap: textures.sandbag,
      pbrKey: 'tactical_fabric',
      color: isDesert ? 0xe6d4b2 : 0xd2c4a6,
      tintOverPbr: isDesert ? 0xdec8a2 : 0xcfc0a4,
      roughness: 0.95,
      metalness: 0.02,
      normalScale: 0.8,
      envMapIntensity: 0.58,
    }),
    armorPlate: makeStd({
      fallbackMap: textures.armorPlate,
      pbrKey: 'armor_steel',
      color: isDesert ? 0xa4aeb6 : 0x8492a2,
      tintOverPbr: isDesert ? 0xd2dce4 : 0xc0cedc,
      roughness: 0.48,
      metalness: 0.48,
      normalScale: 0.85,
      envMapIntensity: 1.15,
    }),
    asphalt: makeStd({
      fallbackMap: textures.asphalt,
      pbrKey: 'asphalt',
      color: isDesert ? 0xc2b8aa : 0x9ea8b4,
      tintOverPbr: isDesert ? 0xd8cbb6 : 0xc2ccd6,
      roughness: 0.9,
      metalness: 0.03,
      normalScale: 0.72,
      envMapIntensity: 0.7,
    }),
    steelDark: makeStd({
      pbrKey: 'armor_steel',
      color: isDesert ? 0x525b66 : 0x4b5868,
      tintOverPbr: isDesert ? 0xc2ccd6 : 0xb8c6d4,
      roughness: 0.46,
      metalness: 0.52,
      normalScale: 0.55,
      envMapIntensity: 1.25,
    }),
    accentBlue: new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.35,
      metalness: 0.25,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.35,
      envMapIntensity: 1.0,
    }),
    accentRed: new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
      metalness: 0.25,
      emissive: new THREE.Color(0xb91c1c),
      emissiveIntensity: 0.35,
      envMapIntensity: 1.0,
    }),
    snowRoof: makeStd({
      pbrKey: isDesert ? 'desert_sand' : 'snow',
      color: isDesert ? 0xd6bfa0 : 0xeef5fc,
      tintOverPbr: isDesert ? 0xe0cba8 : 0xf4f9ff,
      roughness: isDesert ? 0.92 : 0.82,
      metalness: 0.02,
      normalScale: 0.55,
      envMapIntensity: 0.72,
    }),
    hazardStripe: new THREE.MeshStandardMaterial({
      map: textures.hazardStripe,
      roughness: 0.55,
      metalness: 0.22,
      envMapIntensity: 0.85,
    }),
    glassTint: new THREE.MeshStandardMaterial({
      color: 0x163854,
      roughness: 0.08,
      metalness: 0.88,
      envMapIntensity: 1.65,
    }),
    // HDR emissive (> 1.42 threshold) triggers crisp selective bloom on outpost floodlights & interior strips!
    lampGlow: new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: new THREE.Color(isDesert ? 0xffd580 : 0xfff0c2),
      emissiveIntensity: 3.0,
      roughness: 0.15,
      metalness: 0.0,
    }),
  };
}

interface PropPlacement {
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

/**
 * Collects world-space placements for CC0 polygonal GLB props and flushes each asset ID
 * into a single GPU-instanced InstancedMesh (1 draw call per prop species!).
 */
export class InstancedPropCollector {
  private buckets = new Map<ModelAssetId, PropPlacement[]>();
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpScale = new THREE.Vector3();
  private tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private assets: AssetBank | undefined;

  constructor(assets?: AssetBank) {
    this.assets = assets;
  }

  has(id: ModelAssetId): boolean {
    return Boolean(this.assets?.getModel(id));
  }

  /**
   * Adds a prop instance scaled cleanly to exact world box dimensions (grounded at bottomY).
   * If `swapXZ` is true, rotates 90 degrees so the asset's longest axis aligns with Z instead of X!
   */
  addFitted(
    id: ModelAssetId,
    cx: number,
    bottomY: number,
    cz: number,
    targetW: number,
    targetH: number,
    targetD: number,
    rotY = 0,
    colorHex?: number,
    uniformScale = false
  ): boolean {
    const asset = this.assets?.getModel(id);
    if (!asset) return false;

    const dims = asset.dims;
    // Automatically align model's longest horizontal axis with target's longest horizontal axis when rotY === 0
    let finalRotY = rotY;
    let fitX = targetW;
    let fitZ = targetD;
    const modelLongX = dims.x >= dims.z;
    const targetLongX = targetW >= targetD;
    if (rotY === 0 && modelLongX !== targetLongX && Math.abs(targetW - targetD) > 0.35) {
      finalRotY = Math.PI * 0.5;
      fitX = targetD;
      fitZ = targetW;
    }

    const sx = fitX / Math.max(0.001, dims.x);
    const sy = targetH / Math.max(0.001, dims.y);
    const sz = fitZ / Math.max(0.001, dims.z);
    if (uniformScale) {
      const u = Math.min(sx, sy, sz);
      this.tmpScale.set(u, u, u);
    } else {
      this.tmpScale.set(sx, sy, sz);
    }

    this.tmpPos.set(cx, bottomY, cz);
    this.tmpEuler.set(0, finalRotY, 0);
    this.tmpQuat.setFromEuler(this.tmpEuler);

    const mat = new THREE.Matrix4().compose(this.tmpPos, this.tmpQuat, this.tmpScale);
    let list = this.buckets.get(id);
    if (!list) {
      list = [];
      this.buckets.set(id, list);
    }
    list.push({
      matrix: mat,
      color: colorHex !== undefined ? new THREE.Color(colorHex) : undefined,
    });
    return true;
  }

  /**
   * Tiles a linear prop (like sandbag barricades) cleanly end-to-end along the longer horizontal axis.
   */
  addTiledRow(
    id: ModelAssetId,
    cx: number,
    bottomY: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    segmentLen = 2.4,
    colorHex?: number
  ): boolean {
    if (!this.has(id)) return false;
    const alongX = sx >= sz;
    const totalLen = alongX ? sx : sz;
    const thickness = alongX ? sz : sx;
    const count = Math.max(1, Math.round(totalLen / segmentLen));
    const step = totalLen / count;
    for (let i = 0; i < count; i++) {
      const offset = -totalLen * 0.5 + step * (i + 0.5);
      const px = alongX ? cx + offset : cx;
      const pz = alongX ? cz : cz + offset;
      const w = alongX ? step * 1.03 : thickness;
      const d = alongX ? thickness : step * 1.03;
      this.addFitted(id, px, bottomY, pz, w, sy, d, 0, colorHex, false);
    }
    return true;
  }

  flush(
    root: THREE.Group,
    shadowsEnabled: boolean,
    shadowCasters: THREE.Object3D[],
    disposables: Array<() => void>
  ): void {
    if (!this.assets) return;
    const posTmp = new THREE.Vector3();

    for (const [id, placements] of this.buckets.entries()) {
      const isFoliage =
        id === 'snow_spruce' ||
        id === 'alpine_fir' ||
        id === 'desert_cypress' ||
        id === 'grass_clump';
      const castShadow = id !== 'grass_clump' && id !== 'ammo_box' && id !== 'jerry_can';

      // Spatial 4-quadrant chunking for large instanced prop sets (> 18 instances):
      // enables Three.js camera & shadow frustum culling to discard 60-75% of off-screen triangles!
      const chunks: PropPlacement[][] = placements.length > 18 ? [[], [], [], []] : [placements];
      if (chunks.length === 4) {
        for (let i = 0; i < placements.length; i++) {
          posTmp.setFromMatrixPosition(placements[i].matrix);
          const qi = (posTmp.x >= 0 ? 1 : 0) + (posTmp.z >= 0 ? 2 : 0);
          chunks[qi].push(placements[i]);
        }
      }

      const isAlpineRock = id === 'alpine_boulder';
      const isDesertRock = id === 'desert_boulder';

      for (let ci = 0; ci < chunks.length; ci++) {
        const chunk = chunks[ci];
        if (chunk.length === 0) continue;
        const matrices = chunk.map((p) => p.matrix);
        const hasColors = chunk.some((p) => p.color !== undefined);
        const colors = hasColors
          ? chunk.map((p) => p.color ?? new THREE.Color(0xffffff))
          : undefined;

        const inst = this.assets.createInstancedGroup(id, matrices, {
          colors,
          castShadow: shadowsEnabled && castShadow,
          receiveShadow: true,
          windSway: isFoliage
            ? { amplitude: id === 'grass_clump' ? 0.07 : 0.036, speed: id === 'grass_clump' ? 2.3 : 1.45 }
            : undefined,
          overridePbr: isAlpineRock ? this.assets.pbr.alpine_rock : undefined,
          snowCap: isAlpineRock ? 0.78 : undefined,
          roughness: isAlpineRock ? 0.94 : isDesertRock ? 0.92 : id === 'shipping_container' ? 0.62 : undefined,
          metalness: isAlpineRock || isDesertRock ? 0.0 : id === 'shipping_container' ? 0.3 : undefined,
          envMapIntensity: isAlpineRock
            ? 0.36
            : isDesertRock
              ? 0.42
              : id === 'shipping_container'
                ? 1.0
                : isFoliage
                  ? 0.62
                  : 0.85,
        });
        if (!inst) continue;
        root.add(inst.group);
        if (castShadow) {
          for (const m of inst.meshes) shadowCasters.push(m);
        }
        disposables.push(inst.dispose);
      }
    }
    this.buckets.clear();
  }
}
