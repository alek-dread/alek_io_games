import * as THREE from 'three';
import type { QualityConfig, Team } from '../types';
import type { CollisionWorld } from '../engine/collision';
import type { TextureLibrary } from '../engine/textures';
import type { AssetBank } from '../engine/assetLoader';

interface Tracer {
  active: boolean;
  start: THREE.Vector3;
  end: THREE.Vector3;
  dir: THREE.Vector3;
  totalDist: number;
  traveled: number;
  speed: number;
  color: THREE.Color;
}

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  rot: number;
  rotSpeed: number;
  expand: boolean;
  drag: number;
  color: THREE.Color;
}

interface BlastLight {
  light: THREE.PointLight;
  age: number;
  maxAge: number;
  peakIntensity: number;
}

interface ShellCasing {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  life: number;
}

export type ProjectileKind =
  | 'frag'
  | 'ubgl'
  | 'airstrike'
  | 'rpg'
  | 'c4_flight'
  | 'knife'
  | 'tank_shell'
  | 'ifv_shell'
  | 'atgm';

export interface ActiveGrenade {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  ownerId: string;
  ownerName: string;
  team: Team;
  radius: number;
  maxDamage: number;
  isAirstrike: boolean;
  impactDetonate: boolean;
  kind: ProjectileKind;
  trailAccum: number;
  directHitVehicleId?: string;
}

export type DeployableKind = 'medbag' | 'ammobox' | 'mine' | 'sensor' | 'c4';

export interface AttachableVehicleTarget {
  readonly id: string;
  readonly alive: boolean;
  readonly root: THREE.Object3D;
  readonly hullGroup: THREE.Object3D;
  readonly turretGroup: THREE.Object3D;
}

export interface C4BlastInfo {
  pos: THREE.Vector3;
  attachedVehicleId: string | null;
  attachedRearHit: boolean;
  ownerId: string;
  ownerName: string;
  team: Team;
}

export interface ActiveDeployable {
  id: number;
  kind: DeployableKind;
  ownerId: string;
  ownerName: string;
  team: Team;
  pos: THREE.Vector3;
  group: THREE.Group;
  ringMesh: THREE.Mesh | null;
  ringMatOwned: THREE.Material | null;
  spinnerMesh: THREE.Object3D | null;
  ledMesh: THREE.Mesh | null;
  ttl: number;
  age: number;
  tickAccum: number;
  attachedVehicleId: string | null;
  attachedPart: 'hull' | 'turret';
  attachedLocalPos: THREE.Vector3 | null;
  attachedLocalQuat: THREE.Quaternion | null;
  attachedRearHit: boolean;
}

const MAX_TRACERS = 44;
const MAX_SHELLS = 28;
const MAX_PARTICLES_CAP = 180;
const MAX_ADD_PARTICLES_CAP = 96;
const MAX_DECALS_CAP = 120;
const MAX_BLAST_LIGHTS = 3;

function attachInstancedAlphaShader(mat: THREE.MeshBasicMaterial, cacheTag: string): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      attribute float aAlpha;
      varying float vInstAlpha;`
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vInstAlpha = aAlpha;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying float vInstAlpha;`
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `gl_FragColor.a *= vInstAlpha;
      #include <dithering_fragment>`
    );
  };
  mat.customProgramCacheKey = () => cacheTag;
}

/**
 * Pooled InstancedMesh VFX system: soft camera-facing volumetric smoke/dust & HDR additive fire/spark billboards,
 * luminous tracers, dynamic blast point lights, PBR/GLB deployables — zero GC allocations during firefights!
 */
export class EffectsManager {
  readonly root = new THREE.Group();

  private tracerMesh: THREE.InstancedMesh;
  private tracers: Tracer[] = [];

  private particleMesh: THREE.InstancedMesh;
  private particleAlphas: Float32Array;
  private particleAlphaAttr: THREE.InstancedBufferAttribute;
  private particles: Particle[] = [];
  private particleLimit = 110;

  private addParticleMesh: THREE.InstancedMesh;
  private addParticleAlphas: Float32Array;
  private addParticleAlphaAttr: THREE.InstancedBufferAttribute;
  private addParticles: Particle[] = [];
  private addParticleLimit = 64;

  private blastLights: BlastLight[] = [];
  private dynamicLightsEnabled = true;

  private shellMesh: THREE.InstancedMesh;
  private shells: ShellCasing[] = [];

  private decalMesh: THREE.InstancedMesh;
  private decalIndex = 0;
  private decalLimit = 64;

  private snowPoints: THREE.Points | null = null;
  private snowPositions: Float32Array | null = null;
  private snowCount = 0;
  private weatherKind: 'snow' | 'dust' = 'snow';

  readonly grenades: ActiveGrenade[] = [];
  readonly deployables: ActiveDeployable[] = [];
  private stuckProps: Array<{ obj: THREE.Object3D; ttl: number }> = [];
  private nextDeployableId = 1;
  private grenadeGeo: THREE.SphereGeometry;
  private grenadeMat: THREE.MeshStandardMaterial;
  private ubglMat: THREE.MeshStandardMaterial;
  private rpgMat: THREE.MeshStandardMaterial;
  private c4FlyMat: THREE.MeshStandardMaterial;
  private knifeMat: THREE.MeshStandardMaterial;
  private airstrikeMat: THREE.MeshBasicMaterial;
  private deployGeos: THREE.BufferGeometry[] = [];
  private deployMats: THREE.Material[] = [];
  private sharedDeployGeos = new Map<string, THREE.BufferGeometry>();
  private sharedDeployMats = new Map<string, THREE.Material>();

  private shockwaves: Array<{ mesh: THREE.Mesh; age: number; maxAge: number; maxScale: number }> = [];
  private shockGeo: THREE.BufferGeometry;
  private shockMat: THREE.MeshBasicMaterial;
  private ownDecalFallbackTex: THREE.DataTexture | null = null;

  private dummy = new THREE.Object3D();
  private tmpQuat = new THREE.Quaternion();
  private tmpRollQuat = new THREE.Quaternion();
  private tmpWorldQuat = new THREE.Quaternion();
  private tmpVec = new THREE.Vector3();
  private tmpVel = new THREE.Vector3();
  private decalHasAny = false;
  private readonly unitZ = new THREE.Vector3(0, 0, 1);
  private readonly unitY = new THREE.Vector3(0, 1, 0);

  private textures: TextureLibrary;
  private assets?: AssetBank;

  constructor(textures: TextureLibrary, quality: QualityConfig, assets?: AssetBank) {
    this.textures = textures;
    this.assets = assets;
    this.particleLimit = Math.min(MAX_PARTICLES_CAP, quality.maxParticles);
    this.addParticleLimit = Math.min(MAX_ADD_PARTICLES_CAP, Math.round(quality.maxParticles * 0.58));
    this.decalLimit = Math.min(MAX_DECALS_CAP, quality.maxDecals);

    // 1. Pooled Luminous HDR Bullet Tracers (1 draw call!)
    const tracerGeo = new THREE.BoxGeometry(0.036, 0.036, 3.6);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, MAX_TRACERS);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.visible = false;
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const initWhite = new THREE.Color(0xffffff);
    this.tracerMesh.setColorAt(0, initWhite);
    for (let i = 0; i < MAX_TRACERS; i++) {
      this.tracers.push({
        active: false,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        dir: new THREE.Vector3(),
        totalDist: 0,
        traveled: 0,
        speed: 220,
        color: new THREE.Color(0xfff1a8),
      });
      this.hideInstance(this.tracerMesh, i);
    }
    this.root.add(this.tracerMesh);

    // 2A. Pooled Soft Volumetric Smoke / Dust / Snow / Feather Billboards (1 draw call!)
    const partGeo = new THREE.PlaneGeometry(0.62, 0.62);
    this.particleAlphas = new Float32Array(MAX_PARTICLES_CAP);
    this.particleAlphaAttr = new THREE.InstancedBufferAttribute(this.particleAlphas, 1);
    this.particleAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    partGeo.setAttribute('aAlpha', this.particleAlphaAttr);
    const partMat = new THREE.MeshBasicMaterial({
      map: textures.smokePuff ?? textures.softParticle,
      color: 0xffffff,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    attachInstancedAlphaShader(partMat, 'vfx_alpha_smoke');
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES_CAP);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.visible = false;
    this.particleMesh.renderOrder = 2;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.setColorAt(0, initWhite);
    for (let i = 0; i < MAX_PARTICLES_CAP; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 1,
        gravity: 9.8,
        rot: 0,
        rotSpeed: 0,
        expand: false,
        drag: 0,
        color: new THREE.Color(0xffffff),
      });
      this.particleAlphas[i] = 0;
      this.hideInstance(this.particleMesh, i);
    }
    this.root.add(this.particleMesh);

    // 2B. Pooled HDR Additive Fire / Spark / Muzzle Blast Billboards (1 draw call, triggers real bloom!)
    const addPartGeo = new THREE.PlaneGeometry(0.56, 0.56);
    this.addParticleAlphas = new Float32Array(MAX_ADD_PARTICLES_CAP);
    this.addParticleAlphaAttr = new THREE.InstancedBufferAttribute(this.addParticleAlphas, 1);
    this.addParticleAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    addPartGeo.setAttribute('aAlpha', this.addParticleAlphaAttr);
    const addPartMat = new THREE.MeshBasicMaterial({
      map: textures.softParticle,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    attachInstancedAlphaShader(addPartMat, 'vfx_alpha_add');
    this.addParticleMesh = new THREE.InstancedMesh(addPartGeo, addPartMat, MAX_ADD_PARTICLES_CAP);
    this.addParticleMesh.frustumCulled = false;
    this.addParticleMesh.visible = false;
    this.addParticleMesh.renderOrder = 3;
    this.addParticleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.addParticleMesh.setColorAt(0, initWhite);
    for (let i = 0; i < MAX_ADD_PARTICLES_CAP; i++) {
      this.addParticles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 1,
        gravity: 4.0,
        rot: 0,
        rotSpeed: 0,
        expand: true,
        drag: 1.5,
        color: new THREE.Color(0xffaa33),
      });
      this.addParticleAlphas[i] = 0;
      this.hideInstance(this.addParticleMesh, i);
    }
    this.root.add(this.addParticleMesh);

    // 2C. Pooled Dynamic Explosion & Cannon Blast PointLights (zero runtime allocation!)
    for (let i = 0; i < MAX_BLAST_LIGHTS; i++) {
      const light = new THREE.PointLight(0xff8a2b, 0, 32, 1.7);
      light.visible = false;
      this.root.add(light);
      this.blastLights.push({ light, age: 1, maxAge: 1, peakIntensity: 0 });
    }

    // 3. Pooled Metallic PBR Brass Shell Casings (1 draw call!)
    const shellGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.045, 5);
    shellGeo.rotateZ(Math.PI / 2);
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xe6b84a,
      roughness: 0.24,
      metalness: 0.9,
      envMapIntensity: 1.35,
    });
    this.shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, MAX_SHELLS);
    this.shellMesh.frustumCulled = false;
    this.shellMesh.visible = false;
    this.shellMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_SHELLS; i++) {
      this.shells.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        life: 0,
      });
      this.hideInstance(this.shellMesh, i);
    }
    this.root.add(this.shellMesh);

    // 4. Pooled Crisp Circular Bullet Impact Crater Decals (1 draw call!)
    let decalTex: THREE.Texture | undefined = textures.bulletDecal;
    if (!decalTex) {
      const sz = 16;
      const d = new Uint8Array(sz * sz * 4);
      for (let y = 0; y < sz; y++) {
        for (let x = 0; x < sz; x++) {
          const dist = Math.hypot((x + 0.5 - sz * 0.5) / (sz * 0.5), (y + 0.5 - sz * 0.5) / (sz * 0.5));
          const a = dist < 0.35 ? 245 : dist < 0.9 ? Math.round((1 - (dist - 0.35) / 0.55) * 165) : 0;
          const idx = (y * sz + x) * 4;
          d[idx] = 16;
          d[idx + 1] = 20;
          d[idx + 2] = 24;
          d[idx + 3] = a;
        }
      }
      this.ownDecalFallbackTex = new THREE.DataTexture(d, sz, sz, THREE.RGBAFormat);
      this.ownDecalFallbackTex.needsUpdate = true;
      decalTex = this.ownDecalFallbackTex;
    }
    const decalGeo = new THREE.PlaneGeometry(0.28, 0.28);
    const decalMat = new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, MAX_DECALS_CAP);
    this.decalMesh.frustumCulled = false;
    this.decalMesh.visible = false;
    for (let i = 0; i < MAX_DECALS_CAP; i++) {
      this.hideInstance(this.decalMesh, i);
    }
    this.root.add(this.decalMesh);

    // 5. Grenade, UBGL, RPG, C4, Knife & Soft Radial Shockwave assets (PBR + HDR glow!)
    this.grenadeGeo = new THREE.SphereGeometry(0.14, 10, 8);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x2f4f35, roughness: 0.58, metalness: 0.3 });
    this.ubglMat = new THREE.MeshStandardMaterial({ color: 0xd9a738, roughness: 0.35, metalness: 0.72 });
    this.rpgMat = new THREE.MeshStandardMaterial({ color: 0x4b5f43, roughness: 0.55, metalness: 0.35 });
    this.c4FlyMat = new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 0.78, metalness: 0.06 });
    this.knifeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.92 });
    this.airstrikeMat = new THREE.MeshBasicMaterial({ color: 0xff7b2b, toneMapped: false });
    if (textures.shockRing) {
      this.shockGeo = new THREE.PlaneGeometry(2.2, 2.2);
      this.shockGeo.rotateX(-Math.PI / 2);
      this.shockMat = new THREE.MeshBasicMaterial({
        map: textures.shockRing,
        color: 0xffcf7a,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
    } else {
      this.shockGeo = new THREE.RingGeometry(0.4, 1.0, 20);
      this.shockGeo.rotateX(-Math.PI / 2);
      this.shockMat = new THREE.MeshBasicMaterial({
        color: 0xffb74d,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      });
    }

    this.applyQuality(quality);
  }

  setDynamicLightsEnabled(enabled: boolean): void {
    this.dynamicLightsEnabled = enabled;
    for (let i = 0; i < this.blastLights.length; i++) {
      // Keep visible fixed to dynamicLightsEnabled so WebGL never recompiles shaders on explosion!
      this.blastLights[i].light.visible = enabled;
      if (!enabled) {
        this.blastLights[i].light.intensity = 0;
        this.blastLights[i].age = this.blastLights[i].maxAge;
      }
    }
  }

  private spawnBlastLight(pos: THREE.Vector3, colorHex: number, peakIntensity: number, distance: number, duration: number): void {
    if (!this.dynamicLightsEnabled) return;
    let slot = this.blastLights[0];
    let oldestFrac = -1;
    for (let i = 0; i < this.blastLights.length; i++) {
      const b = this.blastLights[i];
      const frac = b.age / Math.max(0.01, b.maxAge);
      if (frac >= 1) {
        slot = b;
        break;
      }
      if (frac > oldestFrac) {
        oldestFrac = frac;
        slot = b;
      }
    }
    slot.light.position.set(pos.x, pos.y + 0.9, pos.z);
    slot.light.color.setHex(colorHex);
    slot.light.distance = distance;
    slot.light.intensity = peakIntensity;
    slot.light.visible = true;
    slot.age = 0;
    slot.maxAge = duration;
    slot.peakIntensity = peakIntensity;
  }

  private hideInstance(mesh: THREE.InstancedMesh, i: number): void {
    this.dummy.position.set(0, -500, 0);
    this.dummy.scale.set(0.0001, 0.0001, 0.0001);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(i, this.dummy.matrix);
  }

  setWeatherKind(kind: 'snow' | 'dust'): void {
    this.weatherKind = kind;
    if (this.snowPoints) {
      const mat = this.snowPoints.material as THREE.PointsMaterial;
      mat.color.setHex(kind === 'dust' ? 0xd8b482 : 0xf4f9ff);
      mat.opacity = kind === 'dust' ? 0.22 : 0.72;
      mat.size = kind === 'dust' ? 0.24 : 0.34;
    }
  }

  applyQuality(quality: QualityConfig): void {
    const prevPartLimit = this.particleLimit;
    const prevAddLimit = this.addParticleLimit;
    const prevDecalLimit = this.decalLimit;
    this.particleLimit = Math.min(MAX_PARTICLES_CAP, quality.maxParticles);
    this.addParticleLimit = Math.min(MAX_ADD_PARTICLES_CAP, Math.round(quality.maxParticles * 0.58));
    this.decalLimit = Math.min(MAX_DECALS_CAP, quality.maxDecals);

    // Hide any orphaned instances if quality preset shrank pool caps mid-match
    if (this.particleLimit < prevPartLimit) {
      for (let i = this.particleLimit; i < prevPartLimit; i++) {
        this.particles[i].active = false;
        this.hideInstance(this.particleMesh, i);
      }
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.addParticleLimit < prevAddLimit) {
      for (let i = this.addParticleLimit; i < prevAddLimit; i++) {
        this.addParticles[i].active = false;
        this.hideInstance(this.addParticleMesh, i);
      }
      this.addParticleMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.decalLimit < prevDecalLimit) {
      for (let i = this.decalLimit; i < prevDecalLimit; i++) {
        this.hideInstance(this.decalMesh, i);
      }
      this.decalMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.snowPoints) {
      this.root.remove(this.snowPoints);
      this.snowPoints.geometry.dispose();
      (this.snowPoints.material as THREE.Material).dispose();
      this.snowPoints = null;
      this.snowPositions = null;
    }

    this.snowCount = quality.snowCount;
    if (this.snowCount > 0) {
      const positions = new Float32Array(this.snowCount * 3);
      for (let i = 0; i < this.snowCount; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 90;
        positions[i * 3 + 1] = Math.random() * 28;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        map: this.textures.softParticle,
        color: this.weatherKind === 'dust' ? 0xd8b482 : 0xf4f9ff,
        size: this.weatherKind === 'dust' ? 0.24 : 0.34,
        transparent: true,
        opacity: this.weatherKind === 'dust' ? 0.22 : 0.72,
        depthWrite: false,
      });
      this.snowPositions = positions;
      this.snowPoints = new THREE.Points(geo, mat);
      this.snowPoints.frustumCulled = false;
      this.root.add(this.snowPoints);
    }
  }

  spawnTracer(start: THREE.Vector3, end: THREE.Vector3, speed: number, colorHex: number): void {
    for (let i = 0; i < MAX_TRACERS; i++) {
      const t = this.tracers[i];
      if (!t.active) {
        const dist = start.distanceTo(end);
        if (dist < 1.2) return;
        t.active = true;
        t.start.copy(start);
        t.end.copy(end);
        t.dir.subVectors(end, start).divideScalar(dist);
        t.totalDist = dist;
        t.traveled = 0;
        t.speed = speed;
        t.color.setHex(colorHex).multiplyScalar(1.55);
        this.tracerMesh.setColorAt(i, t.color);
        if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
        this.tracerMesh.visible = true;
        return;
      }
    }
  }

  /** Subtle supersonic vapor wake emitted along a flying sniper bullet's parabolic arc. */
  spawnBulletWake(pos: THREE.Vector3, colorHex = 0xe9d5ff): void {
    this.tmpVel.set((Math.random() - 0.5) * 0.25, 0.12, (Math.random() - 0.5) * 0.25);
    this.spawnAdditiveParticle(pos, this.tmpVel, colorHex, 0.22, 0.18, 0, true, 1.35);
  }

  spawnShell(pos: THREE.Vector3, rightDir: THREE.Vector3, upDir: THREE.Vector3): void {
    for (let i = 0; i < MAX_SHELLS; i++) {
      const s = this.shells[i];
      if (!s.active) {
        s.active = true;
        s.pos.copy(pos);
        s.vel
          .copy(rightDir)
          .multiplyScalar(1.8 + Math.random() * 1.0)
          .addScaledVector(upDir, 1.3 + Math.random() * 0.7);
        s.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        s.rotVel.set(12 + Math.random() * 10, 8 + Math.random() * 10, 14);
        s.life = 0.75;
        this.shellMesh.visible = true;
        return;
      }
    }
  }

  spawnImpact(point: THREE.Vector3, normal: THREE.Vector3, surface: string): void {
    // Decal on hard surfaces
    if (surface !== 'snow' && this.decalLimit > 0) {
      const idx = this.decalIndex % this.decalLimit;
      this.decalIndex++;
      this.dummy.position.copy(point).addScaledVector(normal, 0.02);
      this.tmpQuat.setFromUnitVectors(this.unitZ, normal);
      this.dummy.quaternion.copy(this.tmpQuat);
      this.dummy.rotateZ(Math.random() * Math.PI * 2);
      const s = 0.75 + Math.random() * 0.5;
      this.dummy.scale.set(s, s, s);
      this.dummy.updateMatrix();
      this.decalMesh.setMatrixAt(idx, this.dummy.matrix);
      this.decalMesh.instanceMatrix.needsUpdate = true;
      this.decalHasAny = true;
      this.decalMesh.visible = true;
    }

    const col =
      surface === 'metal'
        ? 0xffcf54
        : surface === 'snow'
          ? 0xe8f4ff
          : surface === 'wood'
            ? 0xb88652
            : 0x9aa4b2;
    this.spawnBurst(point, normal, surface === 'metal' ? 6 : 4, col, 4.2, 0.35, 0.65, surface === 'metal');
  }

  /**
   * Iconic Tux Hit Effect: crisp black & white penguin feathers + team spark!
   */
  spawnTuxHitFeathers(point: THREE.Vector3, headshot: boolean): void {
    const count = headshot ? 11 : 6;
    for (let i = 0; i < count; i++) {
      const color = i % 3 === 0 ? 0x161b24 : i % 3 === 1 ? 0xf8fafc : headshot ? 0xffb703 : 0xdcebf7;
      this.tmpVel.set((Math.random() - 0.5) * 4.5, 1.5 + Math.random() * 3.2, (Math.random() - 0.5) * 4.5);
      if (headshot && i % 3 === 2) {
        this.spawnAdditiveParticle(point, this.tmpVel, 0xffc83b, 0.32, 0.65, 6.0, false, 1.4);
      } else {
        this.spawnOneParticle(
          point,
          this.tmpVel,
          color,
          0.55 + Math.random() * 0.4,
          headshot ? 0.52 : 0.42,
          5.5,
          false,
          1.2
        );
      }
    }
  }

  spawnExplosion(center: THREE.Vector3, scale = 1.0): void {
    // Dynamic fiery orange blast PointLight illuminating nearby snow, walls, vehicles & Tux!
    this.spawnBlastLight(center, 0xff8a2b, 22 * scale, 26 + 10 * scale, 0.42);

    // Volumetric rising dark smoke + glowing incandescent HDR fireball core!
    const total = Math.floor(22 * scale);
    for (let i = 0; i < total; i++) {
      const speed = (2.8 + Math.random() * 8.2) * scale;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.65;
      const vx = Math.cos(theta) * Math.sin(phi) * speed;
      const vy = Math.cos(phi) * speed + 2.2;
      const vz = Math.sin(theta) * Math.sin(phi) * speed;
      const isFire = i % 5 < 3;
      this.tmpVel.set(vx, vy, vz);
      if (isFire) {
        this.spawnAdditiveParticle(
          center,
          this.tmpVel,
          i % 3 === 0 ? 0xffdf7a : i % 2 === 0 ? 0xff8c1a : 0xff3b14,
          0.34 + Math.random() * 0.28,
          (2.2 + Math.random() * 1.1) * scale,
          1.6,
          true,
          2.2
        );
      } else {
        this.spawnOneParticle(
          center,
          this.tmpVel,
          i % 2 === 0 ? 0x262a32 : 0x454c58,
          0.95 + Math.random() * 0.65,
          (2.6 + Math.random() * 1.2) * scale,
          -1.5,
          true,
          1.9
        );
      }
    }

    // Expanding ground shockwave ring
    const ringMat = this.shockMat.clone();
    const ring = new THREE.Mesh(this.shockGeo, ringMat);
    ring.position.set(center.x, center.y + 0.15, center.z);
    ring.scale.setScalar(0.5);
    this.root.add(ring);
    this.shockwaves.push({ mesh: ring, age: 0, maxAge: 0.38, maxScale: 7.5 * scale });
  }

  spawnVehicleSmoke(pos: THREE.Vector3, burning: boolean, heavyColumn = false): void {
    const rise = heavyColumn ? 3.8 + Math.random() * 2.2 : 2.2 + Math.random() * 1.4;
    const spread = heavyColumn ? 1.9 : 1.3;
    this.tmpVel.set((Math.random() - 0.5) * spread, rise, (Math.random() - 0.5) * spread);
    this.spawnOneParticle(
      pos,
      this.tmpVel,
      burning ? 0x1b1e23 : 0x3f4652,
      heavyColumn ? 1.85 : 1.0,
      heavyColumn ? 3.1 : burning ? 2.2 : 1.5,
      heavyColumn ? -1.35 : -1.1,
      true,
      0.85
    );
    if (burning) {
      this.tmpVel.set((Math.random() - 0.5) * 1.3, 2.8 + Math.random() * 1.8, (Math.random() - 0.5) * 1.3);
      this.spawnAdditiveParticle(
        pos,
        this.tmpVel,
        Math.random() > 0.35 ? 0xff6b1a : 0xffc13b,
        heavyColumn ? 0.45 : 0.34,
        heavyColumn ? 1.95 : 1.35,
        -0.75,
        true,
        1.1
      );
    }
  }

  /**
   * Warm desert/alpine wheel & track dust plume kicked up behind moving military vehicles!
   */
  spawnVehicleDust(pos: THREE.Vector3, speedRatio: number): void {
    const col = this.weatherKind === 'dust' ? 0xcab086 : 0xdcebf7;
    this.tmpVel.set(
      (Math.random() - 0.5) * 1.6,
      0.85 + Math.random() * 1.15 * speedRatio,
      (Math.random() - 0.5) * 1.6
    );
    this.spawnOneParticle(pos, this.tmpVel, col, 0.62 + Math.random() * 0.25, 1.35 + speedRatio * 1.3, -0.35, true, 1.4);
  }

  /**
   * Directional 125mm cannon muzzle overpressure dust & fire blast cloud!
   */
  spawnCannonBlast(muzzle: THREE.Vector3, dir: THREE.Vector3, scale = 1.0): void {
    this.spawnBlastLight(muzzle, 0xffaa38, 15 * scale, 22 * scale, 0.18);
    for (let i = 0; i < Math.round(10 * scale); i++) {
      const fwd = (5.0 + Math.random() * 7.5) * scale;
      const spread = (1.6 + Math.random() * 2.8) * scale;
      this.tmpVel.set(
        dir.x * fwd + (Math.random() - 0.5) * spread,
        dir.y * fwd + 0.5 + (Math.random() - 0.5) * spread,
        dir.z * fwd + (Math.random() - 0.5) * spread
      );
      if (i < 5) {
        this.spawnAdditiveParticle(muzzle, this.tmpVel, 0xffb84d, 0.22, 1.9 * scale, 0.4, true, 3.2);
      } else {
        this.spawnOneParticle(muzzle, this.tmpVel, 0x9ca3af, 0.72, 2.2 * scale, -0.5, true, 2.4);
      }
    }
  }

  private spawnBurst(
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    count: number,
    colorHex: number,
    speed: number,
    life: number,
    size: number,
    additive = false
  ): void {
    for (let i = 0; i < count; i++) {
      const vx = normal.x * speed * 0.7 + (Math.random() - 0.5) * speed;
      const vy = normal.y * speed * 0.7 + Math.random() * speed * 0.7;
      const vz = normal.z * speed * 0.7 + (Math.random() - 0.5) * speed;
      this.tmpVel.set(vx, vy, vz);
      if (additive) {
        this.spawnAdditiveParticle(origin, this.tmpVel, colorHex, life * (0.7 + Math.random() * 0.5), size, 10.5, false, 1.5);
      } else {
        this.spawnOneParticle(origin, this.tmpVel, colorHex, life * (0.7 + Math.random() * 0.6), size, 8.5, true, 1.6);
      }
    }
  }

  private spawnOneParticle(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    maxLife: number,
    size: number,
    gravity: number,
    expand = true,
    drag = 0.8
  ): void {
    for (let i = 0; i < this.particleLimit; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        p.vel.copy(vel);
        p.life = maxLife;
        p.maxLife = maxLife;
        p.size = size;
        p.gravity = gravity;
        p.rot = Math.random() * Math.PI * 2;
        p.rotSpeed = (Math.random() - 0.5) * 2.4;
        p.expand = expand;
        p.drag = drag;
        p.color.setHex(colorHex);
        this.particleMesh.setColorAt(i, p.color);
        if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
        this.particleMesh.visible = true;
        return;
      }
    }
  }

  private spawnAdditiveParticle(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    maxLife: number,
    size: number,
    gravity: number,
    expand = true,
    drag = 1.6
  ): void {
    for (let i = 0; i < this.addParticleLimit; i++) {
      const p = this.addParticles[i];
      if (!p.active) {
        p.active = true;
        p.pos.copy(origin);
        p.vel.copy(vel);
        p.life = maxLife;
        p.maxLife = maxLife;
        p.size = size;
        p.gravity = gravity;
        p.rot = Math.random() * Math.PI * 2;
        p.rotSpeed = (Math.random() - 0.5) * 3.8;
        p.expand = expand;
        p.drag = drag;
        p.color.setHex(colorHex).multiplyScalar(1.65);
        this.addParticleMesh.setColorAt(i, p.color);
        if (this.addParticleMesh.instanceColor) this.addParticleMesh.instanceColor.needsUpdate = true;
        this.addParticleMesh.visible = true;
        return;
      }
    }
  }

  spawnHealBurst(pos: THREE.Vector3, colorHex = 0x34f5a8): void {
    this.spawnBurst(pos, this.unitY, 10, colorHex, 3.6, 0.55, 0.72, true);
    const ringMat = this.shockMat.clone();
    ringMat.color.setHex(colorHex);
    const ring = new THREE.Mesh(this.shockGeo, ringMat);
    ring.position.set(pos.x, pos.y + 0.14, pos.z);
    this.root.add(ring);
    this.shockwaves.push({ mesh: ring, age: 0, maxAge: 0.42, maxScale: 3.2 });
  }

  spawnShieldSparks(point: THREE.Vector3, normal: THREE.Vector3): void {
    this.spawnBurst(point, normal, 7, 0xffd166, 5.4, 0.28, 0.55, true);
    this.spawnBurst(point, normal, 5, 0x38f2ff, 4.6, 0.25, 0.5, true);
  }

  spawnElectricBurst(pos: THREE.Vector3): void {
    this.spawnBlastLight(pos, 0x38f2ff, 12, 16, 0.24);
    this.spawnBurst(pos, this.unitY, 12, 0x38f2ff, 4.8, 0.36, 0.65, true);
    this.spawnBurst(pos, this.unitY, 6, 0xffffff, 4.0, 0.24, 0.45, true);
    const ringMat = this.shockMat.clone();
    ringMat.color.setHex(0x38f2ff);
    const ring = new THREE.Mesh(this.shockGeo, ringMat);
    ring.position.set(pos.x, pos.y + 0.2, pos.z);
    this.root.add(ring);
    this.shockwaves.push({ mesh: ring, age: 0, maxAge: 0.34, maxScale: 2.9 });
  }

  private buildWorldRpgMesh(): THREE.Group {
    const g = new THREE.Group();
    const addCyl = (rt: number, rb: number, h: number, color: number, z: number, basic = false) => {
      const m = new THREE.Mesh(this.getSharedCylGeo(rt, rb, h, 8), this.getSharedDeployMat(color, basic));
      m.rotation.x = Math.PI / 2;
      m.position.z = z;
      g.add(m);
      return m;
    };
    // Nose piezo fuse + tapered olive PG-7V warhead + yellow band + tail motor + 4 fins + fiery exhaust cone!
    addCyl(0.012, 0.028, 0.09, 0xd97706, 0.46);
    addCyl(0.028, 0.072, 0.16, 0x4b5f43, 0.33);
    addCyl(0.074, 0.074, 0.032, 0xfacc15, 0.24, true);
    addCyl(0.072, 0.034, 0.16, 0x4b5f43, 0.16);
    addCyl(0.026, 0.026, 0.34, 0x64748b, -0.09);
    // 4 cruciform stabilizer fins
    const finMat = this.getSharedDeployMat(0x94a3b8, false);
    const f1 = new THREE.Mesh(this.getSharedBoxGeo(0.22, 0.012, 0.12), finMat);
    f1.position.z = -0.22;
    const f2 = new THREE.Mesh(this.getSharedBoxGeo(0.012, 0.22, 0.12), finMat);
    f2.position.z = -0.22;
    g.add(f1, f2);
    // Blazing rocket motor exhaust plume
    addCyl(0.048, 0.006, 0.24, 0xff9f1c, -0.37, true);
    return g;
  }

  private buildWorldC4Mesh(includeRing = false): { group: THREE.Group; led: THREE.Mesh } {
    const group = new THREE.Group();
    const addBox = (w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, basic = false) => {
      const m = new THREE.Mesh(this.getSharedBoxGeo(w, h, d), this.getSharedDeployMat(color, basic));
      m.position.set(x, y, z);
      group.add(m);
      return m;
    };
    // Olive-tan C4 composition block + rubber bumpers + twin dark Cordura straps + silver buckles
    addBox(0.32, 0.13, 0.42, 0xc2a878, 0, 0.065, 0);
    addBox(0.33, 0.135, 0.035, 0x151a22, 0, 0.065, -0.2);
    addBox(0.33, 0.135, 0.035, 0x151a22, 0, 0.065, 0.2);
    addBox(0.34, 0.145, 0.055, 0x1e293b, 0, 0.068, -0.105);
    addBox(0.34, 0.145, 0.055, 0x1e293b, 0, 0.068, 0.105);
    addBox(0.035, 0.04, 0.062, 0x94a3b8, -0.165, 0.11, -0.105);
    addBox(0.035, 0.04, 0.062, 0x94a3b8, 0.165, 0.11, 0.105);
    // Digital receiver module + orange blasting-cap wire + bright blinking red arming LED
    addBox(0.16, 0.04, 0.14, 0x26313e, 0, 0.148, 0);
    addBox(0.08, 0.012, 0.045, 0x0b1622, -0.02, 0.172, -0.025);
    addBox(0.055, 0.015, 0.015, 0xf97316, 0.065, 0.142, 0.06);
    const led = addBox(0.05, 0.028, 0.05, 0xff2e44, 0.045, 0.178, -0.02, true);
    if (includeRing) {
      const ring = new THREE.Mesh(
        this.getSharedRingGeo(0.42),
        this.getSharedDeployMat(0xff2e44, true, true, 0.34)
      );
      ring.position.y = 0.025;
      group.add(ring);
    }
    return { group, led };
  }

  private buildWorldKnifeMesh(): THREE.Group {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(this.getSharedBoxGeo(0.024, 0.065, 0.34), this.getSharedDeployMat(0xe2e8f0, false));
    blade.position.z = 0.09;
    const spine = new THREE.Mesh(this.getSharedBoxGeo(0.028, 0.022, 0.24), this.getSharedDeployMat(0x1e293b, false));
    spine.position.set(0, 0.02, 0.06);
    const edgeGlow = new THREE.Mesh(this.getSharedBoxGeo(0.012, 0.014, 0.32), this.getSharedDeployMat(0x38f2ff, true));
    edgeGlow.position.set(0, -0.032, 0.09);
    const handle = new THREE.Mesh(this.getSharedBoxGeo(0.034, 0.044, 0.16), this.getSharedDeployMat(0xef233c, false));
    handle.position.z = -0.15;
    g.add(blade, spine, edgeGlow, handle);
    return g;
  }

  spawnStuckKnife(point: THREE.Vector3, dir: THREE.Vector3): void {
    // Keep at most 12 embedded knives in the arena for zero performance impact
    while (this.stuckProps.length >= 12) {
      const oldest = this.stuckProps.shift()!;
      this.root.remove(oldest.obj);
    }
    const knife = this.buildWorldKnifeMesh();
    knife.position.copy(point).addScaledVector(dir, -0.06);
    this.tmpVel.copy(point).add(dir);
    knife.lookAt(this.tmpVel);
    this.root.add(knife);
    this.stuckProps.push({ obj: knife, ttl: 4.5 });
  }

  private getSharedBoxGeo(w: number, h: number, d: number): THREE.BufferGeometry {
    const key = `box:${w}:${h}:${d}`;
    let geo = this.sharedDeployGeos.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      this.sharedDeployGeos.set(key, geo);
      this.deployGeos.push(geo);
    }
    return geo;
  }

  private getSharedCylGeo(rt: number, rb: number, h: number, segs: number): THREE.BufferGeometry {
    const key = `cyl:${rt}:${rb}:${h}:${segs}`;
    let geo = this.sharedDeployGeos.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(rt, rb, h, segs);
      this.sharedDeployGeos.set(key, geo);
      this.deployGeos.push(geo);
    }
    return geo;
  }

  private getSharedRingGeo(radius: number): THREE.BufferGeometry {
    const key = `ring:${radius}`;
    let geo = this.sharedDeployGeos.get(key);
    if (!geo) {
      geo = new THREE.RingGeometry(radius - 0.12, radius, 24);
      geo.rotateX(-Math.PI / 2);
      this.sharedDeployGeos.set(key, geo);
      this.deployGeos.push(geo);
    }
    return geo;
  }

  private getSharedDeployMat(color: number, basic: boolean, transparent = false, opacity = 1): THREE.Material {
    const key = `${basic ? 'b' : 's'}:${color}:${transparent ? opacity : 1}`;
    let mat = this.sharedDeployMats.get(key);
    if (!mat) {
      mat = basic
        ? new THREE.MeshBasicMaterial({
            color,
            transparent,
            opacity,
            side: transparent ? THREE.DoubleSide : THREE.FrontSide,
            depthWrite: !transparent,
            toneMapped: false,
          })
        : new THREE.MeshStandardMaterial({
            color,
            roughness: 0.55,
            metalness: 0.26,
            envMapIntensity: 0.95,
          });
      this.sharedDeployMats.set(key, mat);
      this.deployMats.push(mat);
    }
    return mat;
  }

  deployGadget(
    kind: DeployableKind,
    pos: THREE.Vector3,
    ownerId: string,
    ownerName: string,
    team: Team,
    normal?: THREE.Vector3
  ): ActiveDeployable {
    // BF2 limit per player: 1 active medbag/ammobox/sensor, up to 3 active proximity mines or C4 bricks
    const maxSame = kind === 'mine' || kind === 'c4' ? 3 : 1;
    const owned = this.deployables.filter((d) => d.ownerId === ownerId && d.kind === kind);
    while (owned.length >= maxSame) {
      const oldest = owned.shift()!;
      const idx = this.deployables.indexOf(oldest);
      if (idx >= 0) this.removeDeployableAt(idx);
    }

    const group = new THREE.Group();
    group.position.copy(pos);
    if (normal && normal.lengthSq() > 0.01) {
      this.tmpVec.copy(normal).normalize();
      group.quaternion.setFromUnitVectors(this.unitY, this.tmpVec);
    }

    const addBox = (w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, basic = false) => {
      const geo = this.getSharedBoxGeo(w, h, d);
      const mat = this.getSharedDeployMat(color, basic);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      group.add(m);
      return m;
    };

    let ringMesh: THREE.Mesh | null = null;
    let ringMatOwned: THREE.Material | null = null;
    let spinnerMesh: THREE.Object3D | null = null;
    let ledMesh: THREE.Mesh | null = null;

    const addAuraRing = (radius: number, color: number, uniqueMaterial = false) => {
      const geo = this.getSharedRingGeo(radius);
      const mat = uniqueMaterial
        ? new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.34,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        : this.getSharedDeployMat(color, true, true, 0.34);
      if (uniqueMaterial) ringMatOwned = mat;
      const m = new THREE.Mesh(geo, mat);
      m.position.y = 0.06;
      group.add(m);
      return m;
    };

    if (kind === 'medbag') {
      // CC0 Polygonal Medkit when loaded, fallback crisp white BF2 Medical Bag + green healing aura!
      const glbMed = this.assets?.createFittedGroup('med_kit', 0.62, 0.3, 0.44, {
        castShadow: true,
        receiveShadow: true,
      });
      if (glbMed) {
        group.add(glbMed);
      } else {
        addBox(0.56, 0.24, 0.38, 0xf4f8fc, 0, 0.12, 0);
        addBox(0.58, 0.05, 0.4, 0xdbe5ef, 0, 0.03, 0);
        addBox(0.08, 0.025, 0.24, 0xef233c, 0, 0.25, 0, true);
        addBox(0.24, 0.025, 0.08, 0xef233c, 0, 0.25, 0, true);
        addBox(0.18, 0.07, 0.04, 0x1e293b, 0, 0.27, -0.17);
      }
      ringMesh = addAuraRing(5.5, 0x34f5a8);
    } else if (kind === 'ammobox') {
      // CC0 Photogrammetry Military Ammo Box when loaded, fallback BF2 Ammo Crate + amber resupply aura!
      const glbAmmo = this.assets?.createFittedGroup('ammo_box', 0.68, 0.34, 0.44, {
        castShadow: true,
        receiveShadow: true,
      });
      if (glbAmmo) {
        group.add(glbAmmo);
      } else {
        addBox(0.64, 0.3, 0.42, 0x3f5441, 0, 0.15, 0);
        addBox(0.68, 0.06, 0.45, 0x2d3d2f, 0, 0.29, 0);
        addBox(0.09, 0.31, 0.43, 0xe0b446, -0.18, 0.15, 0);
        addBox(0.09, 0.31, 0.43, 0xe0b446, 0.18, 0.15, 0);
        addBox(0.22, 0.025, 0.12, 0xfbbf24, 0, 0.33, 0, true);
      }
      ringMesh = addAuraRing(5.5, 0xfbbf24);
    } else if (kind === 'mine') {
      // Low-profile Anti-Personnel Proximity Mine with blinking danger LED!
      const disc = new THREE.Mesh(this.getSharedCylGeo(0.22, 0.25, 0.085, 12), this.getSharedDeployMat(0x28313c, false));
      disc.position.y = 0.045;
      const cap = new THREE.Mesh(this.getSharedCylGeo(0.11, 0.13, 0.04, 10), this.getSharedDeployMat(0x4b5563, false));
      cap.position.y = 0.095;
      group.add(disc, cap);
      ledMesh = addBox(0.055, 0.04, 0.055, team === 'blue' ? 0x38bdf8 : 0xff3b47, 0, 0.125, 0, true);
      ringMesh = addAuraRing(0.45, team === 'blue' ? 0x38bdf8 : 0xff3b47);
    } else if (kind === 'c4') {
      // High-detail Sticky Remote C4 Explosive Satchel (sticks flush to walls, crates, barrels & floors!)
      const built = this.buildWorldC4Mesh(false);
      group.add(built.group);
      ledMesh = built.led;
      ringMesh = addAuraRing(0.46, 0xff2e44);
      ringMesh.position.y = 0.025;
    } else {
      // Recon Motion Sensor Beacon: tripod base + mast + spinning cyan radar vane!
      const mast = new THREE.Mesh(this.getSharedCylGeo(0.032, 0.042, 0.92, 8), this.getSharedDeployMat(0x26313e, false));
      mast.position.y = 0.46;
      group.add(mast);
      addBox(0.42, 0.05, 0.06, 0x1e293b, 0, 0.04, 0);
      addBox(0.06, 0.05, 0.42, 0x1e293b, 0, 0.04, 0);

      const spinner = new THREE.Group();
      spinner.position.y = 0.92;
      const dish = new THREE.Mesh(this.getSharedBoxGeo(0.32, 0.12, 0.05), this.getSharedDeployMat(0x38bdf8, true));
      spinner.add(dish);
      group.add(spinner);
      spinnerMesh = spinner;
      ringMesh = addAuraRing(2.8, 0x38bdf8, true);
    }

    this.root.add(group);
    const dep: ActiveDeployable = {
      id: this.nextDeployableId++,
      kind,
      ownerId,
      ownerName,
      team,
      pos: pos.clone(),
      group,
      ringMesh,
      ringMatOwned,
      spinnerMesh,
      ledMesh,
      ttl: kind === 'mine' || kind === 'c4' ? 90 : kind === 'sensor' ? 24 : kind === 'ammobox' ? 22 : 18,
      age: 0,
      tickAccum: 0,
      attachedVehicleId: null,
      attachedPart: 'hull',
      attachedLocalPos: null,
      attachedLocalQuat: null,
      attachedRearHit: false,
    };
    this.deployables.push(dep);
    return dep;
  }

  /**
   * Attaches a sticky C4 brick flush onto a live military vehicle's hull or rotating turret!
   * Stores exact local position & orientation so the C4 rides along seamlessly as the vehicle drives & turns.
   */
  deployGadgetOnVehicle(
    kind: DeployableKind,
    vehicle: AttachableVehicleTarget,
    part: 'hull' | 'turret',
    worldPos: THREE.Vector3,
    worldNormal: THREE.Vector3,
    ownerId: string,
    ownerName: string,
    team: Team,
    rearHit = false
  ): ActiveDeployable {
    const dep = this.deployGadget(kind, worldPos, ownerId, ownerName, team, worldNormal);
    vehicle.root.updateMatrixWorld(true);
    const parentObj = part === 'turret' ? vehicle.turretGroup : vehicle.hullGroup;
    const invParentMat = new THREE.Matrix4().copy(parentObj.matrixWorld).invert();
    const localPos = worldPos.clone().applyMatrix4(invParentMat);

    const parentWorldQuat = new THREE.Quaternion();
    parentObj.getWorldQuaternion(parentWorldQuat);
    const localQuat = parentWorldQuat.clone().invert().multiply(dep.group.quaternion);

    dep.attachedVehicleId = vehicle.id;
    dep.attachedPart = part;
    dep.attachedLocalPos = localPos;
    dep.attachedLocalQuat = localQuat;
    dep.attachedRearHit = rearHit;
    return dep;
  }

  /**
   * Updates world transform of every C4 brick stuck to a moving vehicle hull or rotating turret!
   */
  syncAttachedDeployables(vehicles: ReadonlyArray<AttachableVehicleTarget>): void {
    const worldQuat = this.tmpWorldQuat;
    for (let i = this.deployables.length - 1; i >= 0; i--) {
      const dep = this.deployables[i];
      if (!dep.attachedVehicleId || !dep.attachedLocalPos || !dep.attachedLocalQuat) continue;

      let veh: AttachableVehicleTarget | null = null;
      for (let vi = 0; vi < vehicles.length; vi++) {
        if (vehicles[vi].id === dep.attachedVehicleId) {
          veh = vehicles[vi];
          break;
        }
      }
      if (!veh || !veh.alive) {
        this.removeDeployableAt(i);
        continue;
      }

      veh.root.updateMatrixWorld(true);
      const parentObj = dep.attachedPart === 'turret' ? veh.turretGroup : veh.hullGroup;
      dep.pos.copy(dep.attachedLocalPos).applyMatrix4(parentObj.matrixWorld);
      dep.group.position.copy(dep.pos);
      parentObj.getWorldQuaternion(worldQuat);
      dep.group.quaternion.copy(worldQuat).multiply(dep.attachedLocalQuat);
    }
  }

  detonateOwnerC4Detailed(ownerId: string): C4BlastInfo[] {
    const blasts: C4BlastInfo[] = [];
    for (let i = this.deployables.length - 1; i >= 0; i--) {
      const d = this.deployables[i];
      if (d.kind === 'c4' && d.ownerId === ownerId) {
        blasts.push({
          pos: d.pos.clone(),
          attachedVehicleId: d.attachedVehicleId,
          attachedRearHit: d.attachedRearHit,
          ownerId: d.ownerId,
          ownerName: d.ownerName,
          team: d.team,
        });
        this.spawnExplosion(d.pos, 1.95);
        this.removeDeployableAt(i);
      }
    }
    return blasts;
  }

  detonateVehicleAttachedC4(vehicleId: string): C4BlastInfo[] {
    const blasts: C4BlastInfo[] = [];
    for (let i = this.deployables.length - 1; i >= 0; i--) {
      const d = this.deployables[i];
      if (d.kind === 'c4' && d.attachedVehicleId === vehicleId) {
        blasts.push({
          pos: d.pos.clone(),
          attachedVehicleId: d.attachedVehicleId,
          attachedRearHit: d.attachedRearHit,
          ownerId: d.ownerId,
          ownerName: d.ownerName,
          team: d.team,
        });
        this.spawnExplosion(d.pos, 1.75);
        this.removeDeployableAt(i);
      }
    }
    return blasts;
  }

  removeDeployableAt(index: number): void {
    const dep = this.deployables[index];
    if (!dep) return;
    this.root.remove(dep.group);
    if (dep.ringMatOwned) {
      dep.ringMatOwned.dispose();
      dep.ringMatOwned = null;
    }
    this.deployables.splice(index, 1);
  }

  countOwnerC4(ownerId: string): number {
    let n = 0;
    for (let i = 0; i < this.deployables.length; i++) {
      const d = this.deployables[i];
      if (d.kind === 'c4' && d.ownerId === ownerId) n++;
    }
    return n;
  }

  detonateOwnerC4(ownerId: string): THREE.Vector3[] {
    return this.detonateOwnerC4Detailed(ownerId).map((b) => b.pos);
  }

  throwGrenade(
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    ownerId: string,
    ownerName: string,
    team: Team,
    fuse = 2.2,
    isAirstrike = false,
    impactDetonate = false,
    kind?: ProjectileKind
  ): void {
    const projKind: ProjectileKind =
      kind ?? (isAirstrike ? 'airstrike' : impactDetonate ? 'ubgl' : 'frag');

    let mesh: THREE.Object3D;
    if (projKind === 'rpg' || projKind === 'atgm') {
      mesh = this.buildWorldRpgMesh();
      if (projKind === 'atgm') mesh.scale.setScalar(1.3);
    } else if (projKind === 'c4_flight') {
      const built = this.buildWorldC4Mesh(false);
      built.group.scale.setScalar(0.88);
      mesh = built.group;
    } else if (projKind === 'knife') {
      mesh = this.buildWorldKnifeMesh();
    } else if (projKind === 'tank_shell' || projKind === 'ifv_shell') {
      // Sculpted glowing APFSDS/HEAT shell with tracer tail core (reusing shared cached geos/mats!)
      const sg = new THREE.Group();
      const s = projKind === 'tank_shell' ? 1.0 : 0.62;
      const body = new THREE.Mesh(
        this.getSharedCylGeo(0.055 * s, 0.08 * s, 0.56 * s, 8),
        this.getSharedDeployMat(0xffe194, true)
      );
      body.rotation.x = Math.PI / 2;
      body.position.z = 0.1 * s;
      const tail = new THREE.Mesh(
        this.getSharedCylGeo(0.075 * s, 0.015 * s, 0.92 * s, 6),
        this.getSharedDeployMat(0xff7a1a, true)
      );
      tail.rotation.x = Math.PI / 2;
      tail.position.z = -0.58 * s;
      sg.add(body, tail);
      mesh = sg;
    } else {
      const mat =
        projKind === 'airstrike'
          ? this.airstrikeMat
          : projKind === 'ubgl'
            ? this.ubglMat
            : this.grenadeMat;
      const sphereMesh = new THREE.Mesh(this.grenadeGeo, mat);
      if (projKind === 'airstrike') sphereMesh.scale.set(1.8, 3.0, 1.8);
      else if (projKind === 'ubgl') sphereMesh.scale.set(0.85, 0.85, 1.35);
      mesh = sphereMesh;
    }
    mesh.position.copy(origin);
    if (
      projKind === 'rpg' ||
      projKind === 'atgm' ||
      projKind === 'knife' ||
      projKind === 'tank_shell' ||
      projKind === 'ifv_shell'
    ) {
      this.tmpVel.copy(origin).add(velocity);
      mesh.lookAt(this.tmpVel);
    }
    this.root.add(mesh);

    const radius =
      projKind === 'airstrike'
        ? 11.5
        : projKind === 'tank_shell'
          ? 8.2
          : projKind === 'atgm'
            ? 7.2
            : projKind === 'ifv_shell'
              ? 3.6
              : projKind === 'rpg'
                ? 9.2
                : projKind === 'ubgl'
                  ? 6.6
                  : 8.2;
    const maxDamage =
      projKind === 'airstrike'
        ? 150
        : projKind === 'tank_shell'
          ? 220
          : projKind === 'atgm'
            ? 180
            : projKind === 'ifv_shell'
              ? 56
              : projKind === 'rpg'
                ? 165
                : projKind === 'ubgl'
                  ? 115
                  : 125;

    this.grenades.push({
      mesh,
      pos: origin.clone(),
      vel: velocity.clone(),
      fuse,
      ownerId,
      ownerName,
      team,
      radius,
      maxDamage,
      isAirstrike,
      impactDetonate:
        impactDetonate ||
        projKind === 'rpg' ||
        projKind === 'atgm' ||
        projKind === 'tank_shell' ||
        projKind === 'ifv_shell' ||
        projKind === 'c4_flight' ||
        projKind === 'knife',
      kind: projKind,
      trailAccum: 0,
    });
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    collision: CollisionWorld,
    onDetonate: (g: ActiveGrenade) => void,
    onProjectileStep?: (g: ActiveGrenade, nextPos: THREE.Vector3) => boolean,
    onSurfaceStick?: (kind: 'c4' | 'knife', pos: THREE.Vector3, surface: string) => void,
    cameraQuat?: THREE.Quaternion
  ): void {
    // 1. Update tracers
    let tracerDirty = false;
    let tracerActive = 0;
    for (let i = 0; i < MAX_TRACERS; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      tracerDirty = true;
      t.traveled += t.speed * dt;
      if (t.traveled >= t.totalDist) {
        t.active = false;
        this.hideInstance(this.tracerMesh, i);
        continue;
      }
      tracerActive++;
      this.tmpVec.copy(t.start).addScaledVector(t.dir, t.traveled);
      this.dummy.position.copy(this.tmpVec);
      this.dummy.lookAt(t.end);
      const remain = Math.min(1, (t.totalDist - t.traveled) / 3.6);
      this.dummy.scale.set(1, 1, Math.max(0.15, remain));
      this.dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (tracerDirty) this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.tracerMesh.visible = tracerActive > 0;

    // 2A. Update volumetric soft smoke/dust/feather billboards
    let partDirty = false;
    let partActive = 0;
    for (let i = 0; i < this.particleLimit; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      partDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.particleAlphas[i] = 0;
        this.hideInstance(this.particleMesh, i);
        continue;
      }
      partActive++;
      if (p.drag > 0) {
        const damp = Math.exp(-p.drag * dt);
        p.vel.x *= damp;
        p.vel.z *= damp;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot += p.rotSpeed * dt;
      const frac = p.life / p.maxLife;
      const ageNorm = 1 - frac;
      const sc = p.expand ? p.size * (0.58 + ageNorm * 1.15) : p.size * Math.max(0.2, frac);
      this.particleAlphas[i] = Math.min(1, ageNorm * 6.5) * Math.pow(frac, 0.85);
      this.dummy.position.copy(p.pos);
      if (cameraQuat) {
        this.tmpRollQuat.setFromAxisAngle(this.unitZ, p.rot);
        this.dummy.quaternion.copy(cameraQuat).multiply(this.tmpRollQuat);
      } else {
        this.dummy.rotation.set(0, 0, p.rot);
      }
      this.dummy.scale.setScalar(Math.max(0.05, sc));
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (partDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      this.particleAlphaAttr.needsUpdate = true;
    }
    this.particleMesh.visible = partActive > 0;

    // 2B. Update HDR additive fire/spark billboards
    let addDirty = false;
    let addActive = 0;
    for (let i = 0; i < this.addParticleLimit; i++) {
      const p = this.addParticles[i];
      if (!p.active) continue;
      addDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.addParticleAlphas[i] = 0;
        this.hideInstance(this.addParticleMesh, i);
        continue;
      }
      addActive++;
      if (p.drag > 0) {
        const damp = Math.exp(-p.drag * dt);
        p.vel.x *= damp;
        p.vel.z *= damp;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot += p.rotSpeed * dt;
      const frac = p.life / p.maxLife;
      const ageNorm = 1 - frac;
      const sc = p.expand ? p.size * (0.5 + ageNorm * 0.95) : p.size * Math.max(0.15, frac);
      this.addParticleAlphas[i] = Math.pow(frac, 1.15);
      this.dummy.position.copy(p.pos);
      if (cameraQuat) {
        this.tmpRollQuat.setFromAxisAngle(this.unitZ, p.rot);
        this.dummy.quaternion.copy(cameraQuat).multiply(this.tmpRollQuat);
      } else {
        this.dummy.rotation.set(0, 0, p.rot);
      }
      this.dummy.scale.setScalar(Math.max(0.04, sc));
      this.dummy.updateMatrix();
      this.addParticleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (addDirty) {
      this.addParticleMesh.instanceMatrix.needsUpdate = true;
      this.addParticleAlphaAttr.needsUpdate = true;
    }
    this.addParticleMesh.visible = addActive > 0;

    // 2C. Decay dynamic explosion / cannon flash point lights (intensity-only toggle -> zero shader recompile!)
    for (let i = 0; i < this.blastLights.length; i++) {
      const bl = this.blastLights[i];
      if (!bl.light.visible || bl.light.intensity <= 0) continue;
      bl.age += dt;
      if (bl.age >= bl.maxAge) {
        bl.light.intensity = 0;
      } else {
        const remain = 1 - bl.age / bl.maxAge;
        bl.light.intensity = bl.peakIntensity * remain * remain;
      }
    }

    // 3. Update shell casings
    let shellDirty = false;
    let shellActive = 0;
    for (let i = 0; i < MAX_SHELLS; i++) {
      const s = this.shells[i];
      if (!s.active) continue;
      shellDirty = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this.hideInstance(this.shellMesh, i);
        continue;
      }
      shellActive++;
      s.vel.y -= 14 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.rot.x += s.rotVel.x * dt;
      s.rot.y += s.rotVel.y * dt;
      this.dummy.position.copy(s.pos);
      this.dummy.rotation.copy(s.rot);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.shellMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (shellDirty) this.shellMesh.instanceMatrix.needsUpdate = true;
    this.shellMesh.visible = shellActive > 0;

    // 4. Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        this.root.remove(sw.mesh);
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const f = sw.age / sw.maxAge;
      sw.mesh.scale.setScalar(0.5 + f * sw.maxScale);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.75;
    }

    // 5. Update flying grenades, RPG rockets, sticky C4 bricks, throwing knives & airstrike ordnance
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      const grav =
        g.kind === 'rpg' || g.kind === 'atgm'
          ? 2.2
          : g.kind === 'tank_shell'
            ? 8.8
            : g.kind === 'ifv_shell'
              ? 4.2
              : g.kind === 'knife'
                ? 6.8
                : g.isAirstrike
                  ? 24
                  : 18.5;
      g.vel.y -= grav * dt;

      // Blazing exhaust fire + billowing smoke trail behind RPG/ATGM/Tank shells!
      if (g.kind === 'rpg' || g.kind === 'atgm') {
        g.trailAccum += dt;
        if (g.trailAccum >= 0.014) {
          g.trailAccum = 0;
          this.tmpVel.set((Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 0.9, (Math.random() - 0.5) * 1.4);
          this.spawnAdditiveParticle(g.pos, this.tmpVel, 0xff9f1c, 0.16, 0.9, -0.2, true, 1.8);
          this.tmpVel.set((Math.random() - 0.5) * 2.2, 0.7 + Math.random() * 1.1, (Math.random() - 0.5) * 2.2);
          this.spawnOneParticle(g.pos, this.tmpVel, 0xd4dde8, 0.62, 1.25, -0.8, true, 1.4);
        }
      } else if (g.kind === 'tank_shell') {
        g.trailAccum += dt;
        if (g.trailAccum >= 0.016) {
          g.trailAccum = 0;
          this.tmpVel.set((Math.random() - 0.5) * 0.8, 0.3, (Math.random() - 0.5) * 0.8);
          this.spawnAdditiveParticle(g.pos, this.tmpVel, 0xffc864, 0.2, 0.95, 0.1, true, 1.6);
        }
      } else if (g.kind === 'knife') {
        g.trailAccum += dt;
        if (g.trailAccum >= 0.025) {
          g.trailAccum = 0;
          this.tmpVel.set(0, 0.15, 0);
          this.spawnAdditiveParticle(g.pos, this.tmpVel, 0x38f2ff, 0.14, 0.3, 0.1, false, 1.0);
        }
      }

      const stepDist = g.vel.length() * dt;
      let consumedEarly = false;
      if (stepDist > 0.01) {
        const dir = this.tmpVec.copy(g.vel).divideScalar(stepDist / dt);
        const hit = collision.raycast(g.pos, dir, stepDist + 0.16);
        const endPos = hit ? hit.point : this.tmpVel.copy(g.pos).addScaledVector(g.vel, dt);

        // Allow direct soldier/vehicle hit checks for rockets, shells, grenades, UBGL, C4 & throwing knives!
        const directCheck =
          g.kind === 'rpg' ||
          g.kind === 'atgm' ||
          g.kind === 'tank_shell' ||
          g.kind === 'ifv_shell' ||
          g.kind === 'knife' ||
          g.kind === 'c4_flight' ||
          g.kind === 'frag' ||
          g.kind === 'ubgl';
        if (directCheck && onProjectileStep && onProjectileStep(g, endPos)) {
          this.root.remove(g.mesh);
          this.grenades.splice(i, 1);
          if (g.kind !== 'knife' && g.kind !== 'c4_flight') {
            const blastScale =
              g.kind === 'tank_shell' ? 1.65 : g.kind === 'ifv_shell' ? 0.68 : 1.45;
            this.spawnExplosion(g.pos, blastScale);
            onDetonate(g);
          }
          consumedEarly = true;
        }

        if (!consumedEarly) {
          if (hit) {
            if (g.kind === 'c4_flight') {
              // Stick C4 charge flush onto vertical walls, crates, barrels & floors using hit surface normal!
              const stickPos = hit.point.clone().addScaledVector(hit.normal, 0.02);
              this.deployGadget('c4', stickPos, g.ownerId, g.ownerName, g.team, hit.normal);
              if (onSurfaceStick) onSurfaceStick('c4', stickPos, hit.surface);
              this.root.remove(g.mesh);
              this.grenades.splice(i, 1);
              consumedEarly = true;
            } else if (g.kind === 'knife') {
              this.spawnImpact(hit.point, hit.normal, hit.surface);
              this.spawnStuckKnife(hit.point, dir);
              if (onSurfaceStick) onSurfaceStick('knife', hit.point, hit.surface);
              this.root.remove(g.mesh);
              this.grenades.splice(i, 1);
              consumedEarly = true;
            } else if (g.isAirstrike || g.impactDetonate) {
              g.pos.copy(hit.point);
              g.fuse = 0; // detonate on impact!
            } else {
              // Bounce off walls/floor with realistic damping
              g.pos.copy(hit.point).addScaledVector(hit.normal, 0.15);
              const vn = g.vel.dot(hit.normal);
              if (vn < 0) {
                g.vel.addScaledVector(hit.normal, -1.55 * vn);
                g.vel.multiplyScalar(0.62);
              }
            }
          } else {
            g.pos.addScaledVector(g.vel, dt);
          }
        }
      }
      if (consumedEarly) continue;

      // Defense-in-depth floor safety clamp so projectiles never slip beneath terrain on any map
      const groundY = collision.sampleTerrainHeight(g.pos.x, g.pos.z) + 0.14;
      if (g.pos.y < groundY) {
        g.pos.y = groundY;
        if (g.kind === 'c4_flight') {
          this.deployGadget('c4', g.pos.clone(), g.ownerId, g.ownerName, g.team, this.unitY);
          if (onSurfaceStick) onSurfaceStick('c4', g.pos, 'snow');
          this.root.remove(g.mesh);
          this.grenades.splice(i, 1);
          continue;
        } else if (g.kind === 'knife') {
          this.tmpVec.copy(g.vel).normalize();
          this.spawnStuckKnife(g.pos, this.tmpVec);
          if (onSurfaceStick) onSurfaceStick('knife', g.pos, 'snow');
          this.root.remove(g.mesh);
          this.grenades.splice(i, 1);
          continue;
        } else if (g.isAirstrike || g.impactDetonate) {
          g.fuse = 0;
        } else if (g.vel.y < 0) {
          g.vel.y = -g.vel.y * 0.42;
          g.vel.x *= 0.72;
          g.vel.z *= 0.72;
        }
      }

      g.mesh.position.copy(g.pos);
      if (g.kind === 'rpg' || g.kind === 'atgm' || g.kind === 'tank_shell' || g.kind === 'ifv_shell') {
        this.tmpVel.copy(g.pos).add(g.vel);
        g.mesh.lookAt(this.tmpVel);
      } else if (g.kind === 'knife') {
        g.mesh.rotation.x += dt * 18;
      } else {
        g.mesh.rotation.x += dt * 7;
        g.mesh.rotation.z += dt * 5;
      }

      if (g.fuse <= 0) {
        this.root.remove(g.mesh);
        this.grenades.splice(i, 1);
        if (g.kind !== 'knife' && g.kind !== 'c4_flight') {
          const blastScale =
            g.kind === 'tank_shell'
              ? 1.6
              : g.kind === 'ifv_shell'
                ? 0.65
                : g.isAirstrike
                  ? 1.45
                  : g.kind === 'rpg' || g.kind === 'atgm'
                    ? 1.35
                    : 1.0;
          this.spawnExplosion(g.pos, blastScale);
          onDetonate(g);
        }
      }
    }

    // 5b. Animate deployed BF2 gadgets (pulsing aura rings, spinning sensor radar, blinking mines)
    for (let i = this.deployables.length - 1; i >= 0; i--) {
      const d = this.deployables[i];
      d.age += dt;
      d.ttl -= dt;
      if (d.ttl <= 0) {
        this.removeDeployableAt(i);
        continue;
      }
      if (d.spinnerMesh) {
        d.spinnerMesh.rotation.y += dt * 3.8;
      }
      if (d.ringMesh) {
        const pulse = 0.88 + Math.sin(d.age * 3.8) * 0.12;
        if (d.kind === 'sensor') {
          const sweep = (d.age * 0.75) % 1;
          d.ringMesh.scale.setScalar(0.35 + sweep * 2.1);
          (d.ringMesh.material as THREE.MeshBasicMaterial).opacity = (1 - sweep) * 0.42;
        } else {
          d.ringMesh.scale.setScalar(pulse);
        }
      }
      if (d.ledMesh) {
        d.ledMesh.visible = d.age > 1.0 ? Math.sin(d.age * 9) > 0 : true;
      }
    }

    // 5c. Decay stuck world throwing knives
    for (let i = this.stuckProps.length - 1; i >= 0; i--) {
      this.stuckProps[i].ttl -= dt;
      if (this.stuckProps[i].ttl <= 0) {
        this.root.remove(this.stuckProps[i].obj);
        this.stuckProps.splice(i, 1);
      }
    }

    // 6. Lightweight localized weather particles (alpine snow OR desert dust motes)
    if (this.snowPoints && this.snowPositions && this.snowCount > 0) {
      const arr = this.snowPositions;
      const cx = playerPos.x;
      const cy = playerPos.y;
      const cz = playerPos.z;
      const isDust = this.weatherKind === 'dust';
      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        if (isDust) {
          arr[idx] += (3.8 + (i % 4) * 0.6) * dt;
          arr[idx + 1] -= (0.35 + (i % 3) * 0.12) * dt;
          arr[idx + 2] += 1.4 * dt;
        } else {
          arr[idx] += 0.9 * dt;
          arr[idx + 1] -= (2.4 + (i % 5) * 0.25) * dt;
          arr[idx + 2] += 0.45 * dt;
        }

        if (arr[idx] - cx > 44) arr[idx] -= 88;
        else if (arr[idx] - cx < -44) arr[idx] += 88;
        if (arr[idx + 2] - cz > 44) arr[idx + 2] -= 88;
        else if (arr[idx + 2] - cz < -44) arr[idx + 2] += 88;
        if (arr[idx + 1] < cy - 5) arr[idx + 1] = cy + (isDust ? 14 : 20) + Math.random() * 6;
        else if (arr[idx + 1] > cy + 28) arr[idx + 1] = cy + 4;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  clearAll(): void {
    this.clearProjectiles();
    for (let i = 0; i < MAX_TRACERS; i++) {
      if (this.tracers[i].active) {
        this.tracers[i].active = false;
        this.hideInstance(this.tracerMesh, i);
      }
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.tracerMesh.visible = false;

    for (let i = 0; i < MAX_PARTICLES_CAP; i++) {
      if (this.particles[i].active) {
        this.particles[i].active = false;
        this.particleAlphas[i] = 0;
        this.hideInstance(this.particleMesh, i);
      }
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.particleAlphaAttr.needsUpdate = true;
    this.particleMesh.visible = false;

    for (let i = 0; i < MAX_ADD_PARTICLES_CAP; i++) {
      if (this.addParticles[i].active) {
        this.addParticles[i].active = false;
        this.addParticleAlphas[i] = 0;
        this.hideInstance(this.addParticleMesh, i);
      }
    }
    this.addParticleMesh.instanceMatrix.needsUpdate = true;
    this.addParticleAlphaAttr.needsUpdate = true;
    this.addParticleMesh.visible = false;

    for (let i = 0; i < MAX_SHELLS; i++) {
      if (this.shells[i].active) {
        this.shells[i].active = false;
        this.hideInstance(this.shellMesh, i);
      }
    }
    this.shellMesh.instanceMatrix.needsUpdate = true;
    this.shellMesh.visible = false;

    if (this.decalHasAny) {
      for (let i = 0; i < MAX_DECALS_CAP; i++) {
        this.hideInstance(this.decalMesh, i);
      }
      this.decalMesh.instanceMatrix.needsUpdate = true;
      this.decalIndex = 0;
      this.decalHasAny = false;
      this.decalMesh.visible = false;
    }

    for (let i = 0; i < this.blastLights.length; i++) {
      this.blastLights[i].light.intensity = 0;
      this.blastLights[i].age = this.blastLights[i].maxAge;
    }
  }

  clearProjectiles(): void {
    for (const g of this.grenades) this.root.remove(g.mesh);
    this.grenades.length = 0;
    for (const d of this.deployables) {
      this.root.remove(d.group);
      if (d.ringMatOwned) {
        d.ringMatOwned.dispose();
        d.ringMatOwned = null;
      }
    }
    this.deployables.length = 0;
    for (const sw of this.shockwaves) {
      this.root.remove(sw.mesh);
      (sw.mesh.material as THREE.Material).dispose();
    }
    this.shockwaves.length = 0;
    for (const st of this.stuckProps) {
      this.root.remove(st.obj);
    }
    this.stuckProps.length = 0;
  }

  dispose(): void {
    this.clearProjectiles();
    this.tracerMesh.geometry.dispose();
    (this.tracerMesh.material as THREE.Material).dispose();
    this.tracerMesh.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.particleMesh.dispose();
    this.addParticleMesh.geometry.dispose();
    (this.addParticleMesh.material as THREE.Material).dispose();
    this.addParticleMesh.dispose();
    for (const bl of this.blastLights) {
      this.root.remove(bl.light);
    }
    this.blastLights.length = 0;
    this.shellMesh.geometry.dispose();
    (this.shellMesh.material as THREE.Material).dispose();
    this.shellMesh.dispose();
    this.decalMesh.geometry.dispose();
    (this.decalMesh.material as THREE.Material).dispose();
    this.decalMesh.dispose();
    this.grenadeGeo.dispose();
    this.grenadeMat.dispose();
    this.ubglMat.dispose();
    this.rpgMat.dispose();
    this.c4FlyMat.dispose();
    this.knifeMat.dispose();
    this.airstrikeMat.dispose();
    this.shockGeo.dispose();
    this.shockMat.dispose();
    if (this.ownDecalFallbackTex) {
      this.ownDecalFallbackTex.dispose();
      this.ownDecalFallbackTex = null;
    }
    for (const g of this.deployGeos) g.dispose();
    for (const m of this.deployMats) m.dispose();
    this.deployGeos.length = 0;
    this.deployMats.length = 0;
    this.sharedDeployGeos.clear();
    this.sharedDeployMats.clear();
    if (this.snowPoints) {
      this.snowPoints.geometry.dispose();
      (this.snowPoints.material as THREE.Material).dispose();
    }
  }
}
