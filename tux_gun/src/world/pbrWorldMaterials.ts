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
      color: isDesert ? 0xded0bc : 0xd4dde6,
      tintOverPbr: isDesert ? 0xded0bc : 0xd0d9e2,
      roughness: 0.92,
      metalness: 0.03,
      normalScale: 0.82,
      envMapIntensity: 0.82,
    }),
    concreteDark: makeStd({
      fallbackMap: textures.concreteDark,
      pbrKey: isDesert ? 'concrete' : 'concrete_dark',
      color: isDesert ? 0xc6baa6 : 0xa6b1be,
      tintOverPbr: isDesert ? 0xc6baa6 : 0xb8c2ce,
      roughness: 0.9,
      metalness: 0.04,
      normalScale: 0.88,
      envMapIntensity: 0.82,
    }),
    hangarMetal: makeStd({
      fallbackMap: textures.hangarMetal,
      pbrKey: 'corrugated_metal',
      color: isDesert ? 0xc4c8cc : 0xaebbc9,
      tintOverPbr: isDesert ? 0xd6dadd : 0xbccbd9,
      roughness: 0.58,
      metalness: 0.42,
      normalScale: 0.9,
      envMapIntensity: 1.05,
    }),
    containerBlue: makeStd({
      fallbackMap: textures.containerBlue,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0x628db4,
      roughness: 0.64,
      metalness: 0.32,
      normalScale: 0.82,
      envMapIntensity: 0.95,
    }),
    containerRed: makeStd({
      fallbackMap: textures.containerRed,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0xb65c56,
      roughness: 0.64,
      metalness: 0.32,
      normalScale: 0.82,
      envMapIntensity: 0.95,
    }),
    containerOlive: makeStd({
      fallbackMap: textures.containerOlive,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0x768d74,
      roughness: 0.66,
      metalness: 0.3,
      normalScale: 0.82,
      envMapIntensity: 0.92,
    }),
    containerHazard: makeStd({
      fallbackMap: textures.containerHazard,
      pbrKey: 'corrugated_metal',
      color: 0xffffff,
      tintOverPbr: 0xc99a54,
      roughness: 0.64,
      metalness: 0.32,
      normalScale: 0.82,
      envMapIntensity: 0.95,
    }),
    woodCrate: makeStd({
      fallbackMap: textures.woodCrate,
      pbrKey: 'wood_planks',
      color: 0xffffff,
      tintOverPbr: 0xd0ba98,
      roughness: 0.86,
      metalness: 0.04,
      normalScale: 0.82,
      envMapIntensity: 0.8,
    }),
    sandbag: makeStd({
      fallbackMap: textures.sandbag,
      pbrKey: 'tactical_fabric',
      color: isDesert ? 0xe2d3b8 : 0xd2c6ae,
      tintOverPbr: isDesert ? 0xdccbb0 : 0xd0c4ae,
      roughness: 0.95,
      metalness: 0.02,
      normalScale: 0.78,
      envMapIntensity: 0.76,
    }),
    armorPlate: makeStd({
      fallbackMap: textures.armorPlate,
      pbrKey: 'armor_steel',
      color: isDesert ? 0xaab2ba : 0x8e9aa8,
      tintOverPbr: isDesert ? 0xd4dde4 : 0xc4d0dc,
      roughness: 0.5,
      metalness: 0.45,
      normalScale: 0.82,
      envMapIntensity: 1.15,
    }),
    asphalt: makeStd({
      fallbackMap: textures.asphalt,
      pbrKey: 'asphalt',
      color: isDesert ? 0xd2c9bc : 0xb8c2ce,
      tintOverPbr: isDesert ? 0xeae0d0 : 0xdce4ec,
      roughness: 0.9,
      metalness: 0.03,
      normalScale: 0.68,
      envMapIntensity: 0.94,
    }),
    steelDark: makeStd({
      pbrKey: 'armor_steel',
      color: isDesert ? 0x6c7680 : 0x667382,
      tintOverPbr: isDesert ? 0xd0dae4 : 0xc8d4e0,
      roughness: 0.48,
      metalness: 0.44,
      normalScale: 0.55,
      envMapIntensity: 1.3,
    }),
    accentBlue: new THREE.MeshStandardMaterial({
      color: 0x328cc2,
      roughness: 0.42,
      metalness: 0.22,
      emissive: new THREE.Color(0x1f6b9a),
      emissiveIntensity: 0.14,
      envMapIntensity: 0.95,
    }),
    accentRed: new THREE.MeshStandardMaterial({
      color: 0xc24848,
      roughness: 0.42,
      metalness: 0.22,
      emissive: new THREE.Color(0x963232),
      emissiveIntensity: 0.14,
      envMapIntensity: 0.95,
    }),
    snowRoof: makeStd({
      pbrKey: isDesert ? 'desert_sand' : 'snow',
      color: isDesert ? 0xd2bfa2 : 0xd6e0e8,
      tintOverPbr: isDesert ? 0xd4c3a8 : 0xd2dde6,
      roughness: isDesert ? 0.92 : 0.86,
      metalness: 0.02,
      normalScale: 0.55,
      envMapIntensity: 0.78,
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
    // HDR emissive (> 1.75 threshold) triggers crisp selective bloom on outpost floodlights & interior strips!
    lampGlow: new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: new THREE.Color(isDesert ? 0xffd580 : 0xfff0c2),
      emissiveIntensity: 3.4,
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
            ? 0.84
            : isDesertRock
              ? 0.88
              : id === 'shipping_container'
                ? 1.05
                : isFoliage
                  ? 0.92
                  : 0.92,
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
