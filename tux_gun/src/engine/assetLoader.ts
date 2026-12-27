import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { attachWorldLods } from './worldLod';
import type { MapId } from '../types';

export type ModelAssetId =
  | 'snow_spruce'
  | 'alpine_fir'
  | 'desert_cypress'
  | 'alpine_boulder'
  | 'desert_boulder'
  | 'grass_clump'
  | 'shipping_container'
  | 'sandbag_wall'
  | 'jersey_barrier'
  | 'oil_drum_red'
  | 'military_crate'
  | 'ammo_box'
  | 'med_kit'
  | 'jerry_can'
  | 'light_tower'
  | 'street_lamp'
  | 'generator'
  | 'server_rack'
  | 'radar_dish'
  | 'helicopter'
  | 'cargo_truck'
  | 'apc_vehicle'
  | 'utility_4x4'
  | 'combat_helmet'
  | 'tactical_vest'
  | 'tactical_backpack'
  | 'ski_goggles'
  | 'baseball_cap'
  | 'combat_knife';

export type PbrTextureSetId =
  | 'snow'
  | 'alpine_rock'
  | 'desert_sand'
  | 'sandstone_cliff'
  | 'concrete'
  | 'concrete_dark'
  | 'asphalt'
  | 'corrugated_metal'
  | 'armor_steel'
  | 'wood_planks'
  | 'tactical_fabric';

export interface PbrTextureSet {
  diff: THREE.Texture;
  nor: THREE.Texture;
  arm: THREE.Texture;
}

export type PbrTexturePack = Partial<Record<PbrTextureSetId, PbrTextureSet>>;

export interface MeshPartTemplate {
  lod?: THREE.BufferGeometry;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

export interface LoadedModelAsset {
  id: ModelAssetId;
  scene: THREE.Group;
  parts: MeshPartTemplate[];
  dims: THREE.Vector3;
  box: THREE.Box3;
}

export interface EnvironmentPack {
  envMap: THREE.Texture;
  dispose: () => void;
}

export interface WindUniformRef {
  uWindTime: { value: number };
}

/**
 * Injects lightweight GPU vertex wind sway into any MeshStandardMaterial (instanced trees/grass/foliage).
 * Sway amplitude increases smoothly with local vertex height above the base (y = 0).
 */
export function attachWindSwayShader(
  mat: THREE.MeshStandardMaterial,
  windRef: WindUniformRef,
  amplitude = 0.045,
  speed = 1.65
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windRef.uWindTime;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uWindTime;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wPhase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.29;
      #else
        float wPhase = 0.0;
      #endif
      float hFactor = smoothstep(0.25, 1.85, position.y);
      float sway = sin(uWindTime * ${speed.toFixed(2)} + wPhase + position.y * 1.4) * ${amplitude.toFixed(4)} * hFactor;
      float swayZ = cos(uWindTime * ${(speed * 0.78).toFixed(2)} + wPhase * 1.3 + position.x * 1.1) * ${(amplitude * 0.65).toFixed(4)} * hFactor;
      transformed.x += sway;
      transformed.z += swayZ;`
    );
  };
  mat.customProgramCacheKey = () => `wind_${amplitude.toFixed(3)}_${speed.toFixed(2)}`;
}

/**
 * Injects world-space top-surface snow dusting onto alpine rock/boulder MeshStandardMaterials
 * so cold granite boulders blend seamlessly into alpine snowdrifts!
 */
export function attachSnowCapShader(mat: THREE.MeshStandardMaterial, strength = 0.65): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSnowWorldNorm;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        #ifdef USE_INSTANCING
          mat3 instNMat = mat3(instanceMatrix);
          vec3 lengthsSq = vec3(dot(instNMat[0], instNMat[0]), dot(instNMat[1], instNMat[1]), dot(instNMat[2], instNMat[2]));
          vSnowWorldNorm = normalize(mat3(modelMatrix) * (instNMat * (objectNormal / lengthsSq)));
        #else
          vSnowWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSnowWorldNorm;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float snowAmt = smoothstep(0.32, 0.72, normalize(vSnowWorldNorm).y) * ${strength.toFixed(3)};
        // Cool desaturation on granite sides + crisp alpine snow dusting on top surfaces!
        float rockLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 coldGranite = mix(diffuseColor.rgb, vec3(rockLuma) * vec3(0.92, 0.96, 1.04), 0.70);
        coldGranite = max(coldGranite, vec3(0.11, 0.12, 0.14));
        diffuseColor.rgb = mix(coldGranite, vec3(0.74, 0.79, 0.85), snowAmt);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float snowAmtR = smoothstep(0.32, 0.72, normalize(vSnowWorldNorm).y) * ${strength.toFixed(3)};
        roughnessFactor = mix(roughnessFactor, 0.84, snowAmtR);`
      );
  };
  mat.customProgramCacheKey = () => `snowcap_${strength.toFixed(2)}`;
}

/**
 * Centralized browser asset loader & GPU cache for CC0 optimized GLBs, Poly Haven PBR maps, and HDRIs.
 * Safe no-op fallback in headless Node/Vitest environments.
 */
export class AssetBank {
  readonly models = new Map<ModelAssetId, LoadedModelAsset>();
  readonly pbr: PbrTexturePack = {};
  readonly windUniforms: WindUniformRef = { uWindTime: { value: 0 } };

  private gltfLoader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();
  private rgbeLoader = new RGBELoader();
  private envCache = new Map<MapId, EnvironmentPack>();
  private modelPromises = new Map<ModelAssetId, Promise<LoadedModelAsset | null>>();
  private pbrPromise: Promise<PbrTexturePack> | null = null;
  private readyPromise: Promise<void> | null = null;
  private isLoaded = false;

  get loaded(): boolean {
    return this.isLoaded;
  }

  private get canFetchBrowserAssets(): boolean {
    return typeof window !== 'undefined' && typeof fetch === 'function' && typeof document !== 'undefined';
  }

  private configureTexture(
    tex: THREE.Texture,
    srgb: boolean,
    anisotropy: number,
    repeatX = 1,
    repeatY = 1
  ): THREE.Texture {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  async loadPbrTextures(maxAnisotropy: number): Promise<PbrTexturePack> {
    if (!this.canFetchBrowserAssets) return this.pbr;
    if (this.pbrPromise) return this.pbrPromise;

    const sets: PbrTextureSetId[] = [
      'snow',
      'alpine_rock',
      'desert_sand',
      'sandstone_cliff',
      'concrete',
      'concrete_dark',
      'asphalt',
      'corrugated_metal',
      'armor_steel',
      'wood_planks',
      'tactical_fabric',
    ];

    this.pbrPromise = Promise.all(
      sets.map(async (id) => {
        try {
          const [diff, nor, arm] = await Promise.all([
            this.texLoader.loadAsync(`./assets/textures/${id}_diff.webp`),
            this.texLoader.loadAsync(`./assets/textures/${id}_nor.webp`),
            this.texLoader.loadAsync(`./assets/textures/${id}_arm.webp`),
          ]);
          this.configureTexture(diff, true, maxAnisotropy);
          this.configureTexture(nor, false, maxAnisotropy);
          this.configureTexture(arm, false, maxAnisotropy);
          this.pbr[id] = { diff, nor, arm };
        } catch (err) {
          console.warn(`[AssetBank] PBR set "${id}" failed to load:`, err);
        }
      })
    ).then(() => this.pbr);

    return this.pbrPromise;
  }

  async loadEnvironment(renderer: THREE.WebGLRenderer, mapId: MapId): Promise<EnvironmentPack | null> {
    if (!this.canFetchBrowserAssets) return null;
    const cached = this.envCache.get(mapId);
    if (cached) return cached;

    const hdriName = mapId === 'iron_basin' ? 'desert_sky' : 'alpine_sky';
    try {
      const hdrTex = await this.rgbeLoader.loadAsync(`./assets/hdri/${hdriName}.hdr`);
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;

      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromEquirectangular(hdrTex);
      pmrem.dispose();
      // Raw equirectangular HDR texture is no longer needed once baked into PMREM envMap (saves megabytes of VRAM!)
      hdrTex.dispose();

      const pack: EnvironmentPack = {
        envMap: rt.texture,
        dispose: () => {
          rt.dispose();
        },
      };
      this.envCache.set(mapId, pack);
      return pack;
    } catch (err) {
      console.warn(`[AssetBank] HDRI "${hdriName}" failed to load:`, err);
      return null;
    }
  }

  async loadModel(id: ModelAssetId): Promise<LoadedModelAsset | null> {
    if (!this.canFetchBrowserAssets) return null;
    const existing = this.models.get(id);
    if (existing) return existing;

    const inflight = this.modelPromises.get(id);
    if (inflight) return inflight;

    const promise = this.gltfLoader
      .loadAsync(`./assets/models/${id}.glb`)
      .then((gltf) => {
        const scene = gltf.scene;
        const parts: MeshPartTemplate[] = [];
        const box = new THREE.Box3();

        scene.updateMatrixWorld(true);
        scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;

          // Bake any residual node matrix into a clean template geometry for zero-overhead instancing
          const rawGeo = mesh.geometry;
          const geo = rawGeo.clone();
          rawGeo.dispose();
          if (!mesh.matrixWorld.equals(new THREE.Matrix4())) {
            geo.applyMatrix4(mesh.matrixWorld);
          }
          if (!geo.attributes.normal) geo.computeVertexNormals();
          // Ensure uv2 exists when aoMap is present on Poly Haven models
          if (geo.attributes.uv && !geo.attributes.uv1) {
            geo.setAttribute('uv1', geo.attributes.uv);
          }

          const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          let stdMat: THREE.MeshStandardMaterial;
          if (rawMat && (rawMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            stdMat = rawMat as THREE.MeshStandardMaterial;
          } else {
            stdMat = new THREE.MeshStandardMaterial({
              color: 0xd8dee6,
              roughness: 0.72,
              metalness: 0.08,
            });
          }

          // Clean PBR defaults for balanced lighting under HDRI IBL + directional sun
          stdMat.envMapIntensity = 0.85;
          if (stdMat.map) {
            stdMat.map.colorSpace = THREE.SRGBColorSpace;
            stdMat.map.anisotropy = 4;
          }
          if (stdMat.normalMap) {
            stdMat.normalMap.anisotropy = 4;
          }
          if (stdMat.roughnessMap) {
            stdMat.roughness = Math.max(stdMat.roughness, 0.85);
          }
          if (stdMat.aoMap) {
            stdMat.aoMapIntensity = 0.85;
          }
          // Calibrate specific CC0 asset finishes for cohesive battlefield lighting
          if (id === 'oil_drum_red') {
            stdMat.color.setHex(0xb03e3a);
            stdMat.roughness = 0.5;
            stdMat.metalness = 0.34;
            stdMat.envMapIntensity = 0.9;
          } else if (id === 'shipping_container') {
            stdMat.roughness = 0.64;
            stdMat.metalness = 0.28;
            stdMat.envMapIntensity = 0.95;
          } else if (id === 'snow_spruce') {
            stdMat.color.setHex(0xdce3ec);
            stdMat.roughness = Math.max(stdMat.roughness, 0.88);
            stdMat.envMapIntensity = 0.82;
          } else if (id === 'alpine_fir') {
            stdMat.color.setHex(0xc8d2c4);
            stdMat.roughness = Math.max(stdMat.roughness, 0.86);
            stdMat.envMapIntensity = 0.88;
          } else if (id === 'desert_cypress') {
            stdMat.color.setHex(0xe2ead8);
            stdMat.roughness = Math.max(stdMat.roughness, 0.84);
            stdMat.envMapIntensity = 0.96;
          } else if (id === 'military_crate') {
            stdMat.color.setHex(0xd6cab6);
            stdMat.roughness = Math.max(stdMat.roughness, 0.84);
            stdMat.envMapIntensity = 0.82;
          } else if (id === 'sandbag_wall' || id === 'jersey_barrier') {
            stdMat.color.setHex(0xdcd6ca);
            stdMat.roughness = Math.max(stdMat.roughness, 0.9);
            stdMat.envMapIntensity = 0.78;
          }
          stdMat.needsUpdate = true;

          geo.computeBoundingBox();
          if (geo.boundingBox) box.union(geo.boundingBox);

          parts.push({ geometry: geo, material: stdMat });
        });

        const dims = new THREE.Vector3(1, 1, 1);
        if (!box.isEmpty()) {
          box.getSize(dims);
        }

        const loaded: LoadedModelAsset = { id, scene, parts, dims, box };
        this.models.set(id, loaded);
        return loaded;
      })
      .catch((err) => {
        console.warn(`[AssetBank] Model "${id}" failed to load:`, err);
        return null;
      });

    this.modelPromises.set(id, promise);
    return promise;
  }

  /**
   * Preloads all core PBR textures and optimized GLB models concurrently.
   */
  preloadAll(maxAnisotropy: number): Promise<void> {
    if (!this.canFetchBrowserAssets) {
      this.isLoaded = true;
      return Promise.resolve();
    }
    if (this.readyPromise) return this.readyPromise;

    const allModels: ModelAssetId[] = [
      'snow_spruce',
      'alpine_fir',
      'desert_cypress',
      'alpine_boulder',
      'desert_boulder',
      'grass_clump',
      'shipping_container',
      'sandbag_wall',
      'jersey_barrier',
      'oil_drum_red',
      'military_crate',
      'ammo_box',
      'med_kit',
      'jerry_can',
      'light_tower',
      'street_lamp',
      'generator',
      'server_rack',
      'radar_dish',
      'helicopter',
      'cargo_truck',
      'apc_vehicle',
      'combat_helmet',
      'tactical_backpack',
      'ski_goggles',
      'baseball_cap',
      'combat_knife',
    ];

    const lod = fetch('./assets/world-lod.bin')
      .then(async response => response.ok ? new Uint16Array(await response.arrayBuffer()) : null)
      .catch(() => null);
    this.readyPromise = Promise.all([
      lod,
      this.loadPbrTextures(maxAnisotropy),
      ...allModels.map((id) => this.loadModel(id)),
    ]).then(([indices]) => {
      if (indices) attachWorldLods(this.models, indices);
      this.isLoaded = true;
    });

    return this.readyPromise;
  }

  getModel(id: ModelAssetId): LoadedModelAsset | null {
    return this.models.get(id) ?? null;
  }

  /**
   * Builds a clean fitted clone Group of a cached GLB model scaled cleanly to target meters (grounded at y=0).
   */
  createFittedGroup(
    id: ModelAssetId,
    targetW: number,
    targetH: number,
    targetD: number,
    options?: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      colorTint?: number;
      uniformScale?: boolean;
      rotY?: number;
      envMapIntensity?: number;
      roughnessMult?: number;
      /** Ownership of tinted copies belongs to the caller, shared templates stay cached. */
      ownedMaterials?: THREE.Material[];
    }
  ): THREE.Group | null {
    const asset = this.models.get(id);
    if (!asset || asset.parts.length === 0) return null;

    const group = new THREE.Group();
    const sx = targetW / Math.max(0.001, asset.dims.x);
    const sy = targetH / Math.max(0.001, asset.dims.y);
    const sz = targetD / Math.max(0.001, asset.dims.z);
    const inner = new THREE.Group();
    if (options?.uniformScale) {
      const s = Math.min(sx, sy, sz);
      inner.scale.set(s, s, s);
    } else {
      inner.scale.set(sx, sy, sz);
    }
    if (options?.rotY) inner.rotation.y = options.rotY;

    for (const part of asset.parts) {
      const needsCloneMat =
        options?.colorTint !== undefined ||
        options?.envMapIntensity !== undefined ||
        options?.roughnessMult !== undefined;
      const mat = needsCloneMat ? part.material.clone() : part.material;
      if (needsCloneMat) options?.ownedMaterials?.push(mat);
      if (options?.colorTint !== undefined) mat.color.multiply(new THREE.Color(options.colorTint));
      if (options?.envMapIntensity !== undefined) mat.envMapIntensity = options.envMapIntensity;
      if (options?.roughnessMult !== undefined) mat.roughness = Math.min(1, mat.roughness * options.roughnessMult);

      const mesh = new THREE.Mesh(part.geometry, mat);
      mesh.castShadow = options?.castShadow ?? true;
      mesh.receiveShadow = options?.receiveShadow ?? true;
      inner.add(mesh);
    }

    group.add(inner);
    return group;
  }

  /**
   * Creates batched InstancedMesh(es) from a loaded GLB asset for ultra-fast rendering (1 draw call per material!).
   */
  createInstancedGroup(
    id: ModelAssetId,
    matrices: THREE.Matrix4[],
    options?: {
      colors?: THREE.Color[];
      castShadow?: boolean;
      receiveShadow?: boolean;
      windSway?: { amplitude: number; speed?: number };
      roughness?: number;
      metalness?: number;
      envMapIntensity?: number;
      colorTint?: number;
      overridePbr?: PbrTextureSet;
      snowCap?: number;
    }
  ): { group: THREE.Group; meshes: THREE.InstancedMesh[]; dispose: () => void } | null {
    const asset = this.models.get(id);
    if (!asset || asset.parts.length === 0 || matrices.length === 0) return null;

    const group = new THREE.Group();
    const meshes: THREE.InstancedMesh[] = [];
    const ownedMats: THREE.Material[] = [];

    for (const part of asset.parts) {
      const mat = part.material.clone();
      if (options?.overridePbr) {
        mat.map = options.overridePbr.diff;
        mat.normalMap = options.overridePbr.nor;
        mat.normalScale = new THREE.Vector2(0.85, 0.85);
        mat.roughnessMap = options.overridePbr.arm;
        mat.metalnessMap = null;
        mat.aoMap = null;
        mat.vertexColors = false;
        mat.color.setHex(0xffffff);
      }
      if (options?.colorTint !== undefined) mat.color.multiply(new THREE.Color(options.colorTint));
      if (options?.roughness !== undefined) mat.roughness = options.roughness;
      if (options?.metalness !== undefined) mat.metalness = options.metalness;
      if (options?.envMapIntensity !== undefined) mat.envMapIntensity = options.envMapIntensity;
      if (options?.windSway) {
        attachWindSwayShader(mat, this.windUniforms, options.windSway.amplitude, options.windSway.speed ?? 1.6);
      } else if (options?.snowCap && options.snowCap > 0) {
        attachSnowCapShader(mat, options.snowCap);
      }
      ownedMats.push(mat);

      const inst = new THREE.InstancedMesh(part.geometry, mat, matrices.length);
      inst.castShadow = options?.castShadow ?? true;
      inst.receiveShadow = options?.receiveShadow ?? true;
      for (let i = 0; i < matrices.length; i++) {
        inst.setMatrixAt(i, matrices[i]);
        if (options?.colors && options.colors[i]) {
          inst.setColorAt(i, options.colors[i]);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
      meshes.push(inst);
    }

    return {
      group,
      meshes,
      dispose: () => {
        for (const m of meshes) m.dispose();
        for (const mat of ownedMats) mat.dispose();
      },
    };
  }

  dispose(): void {
    for (const env of this.envCache.values()) {
      env.dispose();
    }
    this.envCache.clear();
    const modelTextures = new Set<THREE.Texture>();
    for (const loaded of this.models.values()) {
      for (const p of loaded.parts) {
        p.lod?.dispose();
        p.geometry.dispose();
        for (const value of Object.values(p.material)) {
          if (value instanceof THREE.Texture) modelTextures.add(value);
        }
        p.material.dispose();
      }
    }
    for (const texture of modelTextures) texture.dispose();
    this.models.clear();
    this.modelPromises.clear();
    for (const set of Object.values(this.pbr)) {
      if (!set) continue;
      set.diff.dispose();
      set.nor.dispose();
      set.arm.dispose();
    }
  }
}
