import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Slot3Id, Team, WeaponId } from '../types';
import { WEAPONS } from '../config/weapons';
import type { TextureLibrary } from '../engine/textures';
import type { AssetBank } from '../engine/assetLoader';

interface TuxArmRig {
  side: -1 | 1;
  root: THREE.Group;
  forearmGroup: THREE.Group;
  palmGroup: THREE.Group;
  thumbPivot: THREE.Group;
  indexPivot: THREE.Group;
  gripFingersPivot: THREE.Group;
  heldShellMesh: THREE.Object3D | null;
  shoulderAnchor: THREE.Vector3;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  baseIndexRotX: number;
  baseGripRotX: number;
  baseThumbRotX: number;
}

interface WeaponRigInstance {
  id: WeaponId;
  group: THREE.Group;
  magMesh: THREE.Object3D | null;
  boltMesh: THREE.Object3D | null;
  feedCoverMesh: THREE.Object3D | null;
  beltMesh: THREE.Object3D | null;
  triggerMesh: THREE.Object3D | null;
  hammerMesh?: THREE.Object3D | null;
  heatMat?: THREE.MeshStandardMaterial | null;
  leftArm: TuxArmRig;
  rightArm: TuxArmRig;
  muzzleAnchor: THREE.Object3D;
  ejectAnchor: THREE.Object3D;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
  sightCenterY: number;
  baseMagPos: THREE.Vector3;
  baseMagRot: THREE.Euler;
  baseBoltPos: THREE.Vector3;
  baseBoltRot: THREE.Euler;
  baseBeltPos: THREE.Vector3 | null;
  cycleStyle: 'blowback' | 'pump' | 'bolt';
}

interface Slot3RigInstance {
  id: Slot3Id;
  group: THREE.Group;
  leftArm: TuxArmRig;
  rightArm: TuxArmRig;
  muzzleAnchor: THREE.Object3D;
  hipPos: THREE.Vector3;
  adsPos: THREE.Vector3;
  canAds: boolean;
  pulseMesh?: THREE.Object3D | null;
  readyLedMesh?: THREE.Object3D | null;
  arcMesh?: THREE.Object3D | null;
  shieldHitFlash?: THREE.Object3D | null;
  clackerLever?: THREE.Object3D | null;
  vialMesh?: THREE.Object3D | null;
  triggerMesh?: THREE.Object3D | null;
  chargeBars?: THREE.Object3D[];
  leftPart?: THREE.Object3D | null;
  rightPart?: THREE.Object3D | null;
  warheadMesh?: THREE.Object3D | null;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Generates pure-JS DataTextures for realistic metallic brushing, polymer stippling,
 * Bakelite swirl, tactical Cordura weave, and glossy Tux plumage (works in both WebGL and Node Vitest!).
 */
function makeProceduralDataTexture(
  kind:
    | 'metal'
    | 'polymer'
    | 'bakelite'
    | 'glove'
    | 'feather'
    | 'carbon'
    | 'c4wrap'
    | 'metal_bump'
    | 'polymer_bump'
    | 'glove_bump'
    | 'carbon_bump',
  size = 128
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let seed =
    kind === 'metal' || kind === 'metal_bump'
      ? 1103
      : kind === 'polymer' || kind === 'polymer_bump'
        ? 2207
        : kind === 'bakelite'
          ? 3313
          : kind === 'glove' || kind === 'glove_bump'
            ? 4421
            : kind === 'carbon' || kind === 'carbon_bump'
              ? 6637
              : kind === 'c4wrap'
                ? 7741
                : 5527;

  const nextRand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 24) / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 128;
      let g = 128;
      let b = 128;

      if (kind === 'metal') {
        const fineGrain = Math.sin(y * 0.42 + x * 0.17) * 2.5 + Math.cos(x * 0.31 - y * 0.27) * 2.0;
        const fine = (nextRand() - 0.5) * 6.5;
        const v = 56 + fineGrain + fine;
        r = v * 0.95;
        g = v * 1.0;
        b = v * 1.08;
      } else if (kind === 'metal_bump') {
        const rowNoise = Math.sin(y * 1.45 + Math.sin(y * 0.37) * 3.1) * 34;
        const fine = (nextRand() - 0.5) * 24;
        r = g = b = 128 + rowNoise + fine;
      } else if (kind === 'polymer') {
        const d1 = ((x + y) % 6 === 0 ? 1 : 0) + ((x - y + size) % 6 === 0 ? 1 : 0);
        const bump = d1 > 0 ? 11 : -7;
        const fine = (nextRand() - 0.5) * 8;
        const v = 30 + bump + fine;
        r = v * 0.95;
        g = v * 1.0;
        b = v * 1.06;
      } else if (kind === 'polymer_bump') {
        const d1 = ((x + y) % 6 === 0 ? 1 : 0) + ((x - y + size) % 6 === 0 ? 1 : 0);
        const bump = d1 > 0 ? 64 : -38;
        const fine = (nextRand() - 0.5) * 20;
        r = g = b = 128 + bump + fine;
      } else if (kind === 'bakelite') {
        const swirl =
          Math.sin(x * 0.11 + Math.sin(y * 0.08) * 2.5) * 19 +
          Math.cos(y * 0.16 - x * 0.05) * 13;
        const fine = (nextRand() - 0.5) * 9;
        r = 158 + swirl + fine;
        g = 72 + swirl * 0.45 + fine * 0.5;
        b = 34 + swirl * 0.22 + fine * 0.3;
      } else if (kind === 'glove') {
        const weave = ((x & 3) ^ (y & 3)) < 2 ? 9 : -6;
        const fine = (nextRand() - 0.5) * 6;
        const v = 40 + weave + fine;
        r = v * 0.88;
        g = v * 0.98;
        b = v * 1.15;
      } else if (kind === 'glove_bump') {
        const weave = ((x & 3) ^ (y & 3)) < 2 ? 52 : -44;
        const fine = (nextRand() - 0.5) * 18;
        r = g = b = 128 + weave + fine;
      } else if (kind === 'carbon') {
        const diag = ((x + y) >> 2) & 1;
        const fiber = ((x - y + size) & 3) < 2 ? 14 : -8;
        const fine = (nextRand() - 0.5) * 5;
        const v = 32 + (diag ? 12 : -5) + fiber * 0.55 + fine;
        r = v * 0.92;
        g = v * 0.98;
        b = v * 1.12;
      } else if (kind === 'carbon_bump') {
        const diag = ((x + y) >> 2) & 1;
        const fiber = ((x - y + size) & 3) < 2 ? 48 : -36;
        r = g = b = 128 + (diag ? 28 : -24) + fiber;
      } else if (kind === 'c4wrap') {
        const grid = x % 12 === 0 || y % 12 === 0 ? -12 : 0;
        const crease = Math.sin(x * 0.18 + y * 0.1) * 8;
        const fine = (nextRand() - 0.5) * 9;
        r = 178 + grid + crease + fine;
        g = 158 + grid + crease * 0.85 + fine;
        b = 116 + grid * 0.7 + crease * 0.6 + fine;
      } else {
        const streak = Math.sin(x * 0.28 + y * 0.05) * 4;
        const fine = (nextRand() - 0.5) * 5;
        const v = 25 + streak + fine;
        r = v * 0.95;
        g = v * 1.0;
        b = v * 1.12;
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
  const dense =
    kind === 'polymer' ||
    kind === 'polymer_bump' ||
    kind === 'glove' ||
    kind === 'glove_bump' ||
    kind === 'carbon' ||
    kind === 'carbon_bump';
  tex.repeat.set(dense ? 4 : 2, dense ? 4 : 2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-detail First-Person Real-World Weapons + Illuminated Sights + Articulated Tux Operator Hands.
 * Every weapon is modeled from real-world firearm proportions with bespoke multi-stage hand animations.
 */
export class WeaponViewModel {
  readonly root = new THREE.Group();
  private weaponHolder = new THREE.Group();
  private rigs = new Map<WeaponId, WeaponRigInstance>();
  private slot3Rigs = new Map<Slot3Id, Slot3RigInstance>();
  private currentId: WeaponId = 'ak_tux';
  private activeSlot3Id: Slot3Id | null = null;
  private slot3Anim = 0;
  private slot3AnimMode: 'primary' | 'secondary' = 'primary';
  private slot3ComboAlt = false;
  private shieldBlockFlash = 0;
  private slot3AmmoCached = 3;
  private slot3PlantedCount = 0;
  private rpgReloadAnim = 0;
  private muzzleSprite: THREE.Sprite;
  private muzzleLight: THREE.PointLight;
  private muzzleTimer = 0;

  private adsAlpha = 0;
  private recoilKickZ = 0;
  private recoilKickPitch = 0;
  private recoilRoll = 0;
  private triggerPull = 0;
  private barrelHeat = 0;
  private cycleAnim = 0; // shotgun pump / sniper bolt cycle 0..1
  private actionDip = 0; // generic action dip
  private actionKind: 'none' | 'grenade' | 'stim' = 'none';
  private actionTimer = 0;
  private actionDuration = 0.55;
  private inspectTimer = 0;
  private readonly inspectDuration = 2.45;

  private bobPhase = 0;
  private idleTime = 0;
  private swayX = 0;
  private swayY = 0;
  private strafeRoll = 0;
  private sprintAlpha = 0;
  private slideAlpha = 0;
  private wallProximity = 0;
  private drawAlpha = 0;
  private reloadProgress = 0;
  private isReloading = false;
  private lightsEnabled = true;

  private teamCuffMat!: THREE.MeshStandardMaterial;
  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];
  private disposableTexs: THREE.Texture[] = [];

  // Reusable scratch vectors/eulers/matrices for zero GC per frame
  private tmpPos = new THREE.Vector3();
  private tmpRot = new THREE.Euler(0, 0, 0, 'YXZ');
  private tmpWristPos = new THREE.Vector3();
  private tmpWristOff = new THREE.Vector3();
  private tmpLookMat = new THREE.Matrix4();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  constructor(textures: TextureLibrary, assets?: AssetBank) {
    this.root.add(this.weaponHolder);

    const flashMat = new THREE.SpriteMaterial({
      map: textures.muzzleFlash,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    this.disposableMats.push(flashMat);

    this.muzzleSprite = new THREE.Sprite(flashMat);
    this.muzzleSprite.visible = false;
    this.weaponHolder.add(this.muzzleSprite);

    this.muzzleLight = new THREE.PointLight(0xffb454, 0, 8.5);
    this.weaponHolder.add(this.muzzleLight);

    this.buildAllWeapons(textures, assets);
    this.setWeapon('ak_tux', true);
  }

  setLightsEnabled(enabled: boolean): void {
    this.lightsEnabled = enabled;
    this.muzzleLight.visible = enabled;
    if (!enabled) this.muzzleLight.intensity = 0;
  }

  setWallProximity(amount: number): void {
    const clamped = Math.max(0, Math.min(1, amount));
    this.wallProximity += (clamped - this.wallProximity) * 0.25;
  }

  setTeam(team: Team): void {
    if (this.teamCuffMat) {
      const hex = team === 'blue' ? 0x38bdf8 : 0xff4757;
      this.teamCuffMat.color.setHex(hex);
      this.teamCuffMat.emissive.setHex(hex);
    }
  }

  hasSlot3Rig(id: Slot3Id): boolean {
    return this.slot3Rigs.has(id);
  }

  getActiveSlot3Id(): Slot3Id | null {
    return this.activeSlot3Id;
  }

  getSightZeroCheck(id: WeaponId): { sightCenterY: number; adsPosY: number; groupRotationZ: number } | null {
    const rig = this.rigs.get(id);
    if (!rig) return null;
    return { sightCenterY: rig.sightCenterY, adsPosY: rig.adsPos.y, groupRotationZ: rig.group.rotation.z };
  }

  getHandOrientationCheck(id: WeaponId): {
    leftPalm: THREE.Vector3;
    rightPalm: THREE.Vector3;
    leftForearmDir: THREE.Vector3;
    rightForearmDir: THREE.Vector3;
  } | null {
    const rig = this.rigs.get(id);
    if (!rig) return null;
    const lp = new THREE.Vector3(0, -1, 0).applyEuler(rig.leftArm.root.rotation);
    const rp = new THREE.Vector3(0, -1, 0).applyEuler(rig.rightArm.root.rotation);
    const lfd = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.leftArm.forearmGroup.quaternion);
    const rfd = new THREE.Vector3(0, 0, 1).applyQuaternion(rig.rightArm.forearmGroup.quaternion);
    return { leftPalm: lp, rightPalm: rp, leftForearmDir: lfd, rightForearmDir: rfd };
  }

  private addGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeos.push(g);
    return g;
  }

  private addMat<T extends THREE.Material>(m: T): T {
    this.disposableMats.push(m);
    return m;
  }

  private addTex<T extends THREE.Texture>(t: T): T {
    this.disposableTexs.push(t);
    return t;
  }

  private buildAllWeapons(textures: TextureLibrary, assets?: AssetBank): void {
    const metalTex = this.addTex(makeProceduralDataTexture('metal', 256));
    const polymerTex = this.addTex(makeProceduralDataTexture('polymer', 128));
    const bakeliteTex = this.addTex(makeProceduralDataTexture('bakelite', 128));
    const gloveTex = this.addTex(makeProceduralDataTexture('glove', 128));
    const featherTex = this.addTex(makeProceduralDataTexture('feather', 128));

    const armorNor = textures.pbr?.armor_steel?.nor ?? null;
    const woodNor = textures.pbr?.wood_planks?.nor ?? null;
    const fabricNor = textures.pbr?.tactical_fabric?.nor ?? null;

    // Physically-based firearm finishes with Poly Haven micro-relief & HDRI specular reflections!
    const gunDark = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x8894a4,
        map: metalTex,
        normalMap: armorNor,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.35,
        metalness: 0.76,
        envMapIntensity: 1.35,
      })
    );
    const gunMid = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xaab6c6,
        map: metalTex,
        normalMap: armorNor,
        normalScale: new THREE.Vector2(0.16, 0.16),
        roughness: 0.26,
        metalness: 0.88,
        envMapIntensity: 1.35,
      })
    );
    const gunSteel = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x9aa8b8,
        normalMap: armorNor,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughness: 0.22,
        metalness: 0.92,
        envMapIntensity: 1.45,
      })
    );
    const gunChrome = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd7e4,
        roughness: 0.14,
        metalness: 0.96,
        envMapIntensity: 1.65,
      })
    );
    const gunPolymer = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4dde8,
        map: polymerTex,
        roughness: 0.68,
        metalness: 0.08,
        envMapIntensity: 0.9,
      })
    );
    const gunRubber = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x161b23,
        roughness: 0.86,
        metalness: 0.04,
      })
    );
    const gunWood = this.addMat(
      new THREE.MeshStandardMaterial({
        map: textures.gunWood,
        normalMap: woodNor,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.54,
        metalness: 0.04,
        envMapIntensity: 0.85,
      })
    );
    const gunBakelite = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bakeliteTex,
        roughness: 0.36,
        metalness: 0.08,
        envMapIntensity: 1.0,
      })
    );
    const gunArctic = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xe3ecf5,
        roughness: 0.38,
        metalness: 0.16,
        envMapIntensity: 1.0,
      })
    );
    const gunOlive = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x3f5441,
        normalMap: armorNor,
        normalScale: new THREE.Vector2(0.24, 0.24),
        roughness: 0.58,
        metalness: 0.22,
        envMapIntensity: 0.95,
      })
    );
    const gunTan = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2a878,
        roughness: 0.64,
        metalness: 0.12,
        envMapIntensity: 0.9,
      })
    );
    const smokeMagMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x27303b,
        roughness: 0.2,
        metalness: 0.12,
        transparent: true,
        opacity: 0.68,
        envMapIntensity: 1.2,
      })
    );
    const brassMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xe3b644,
        roughness: 0.2,
        metalness: 0.92,
        envMapIntensity: 1.45,
      })
    );
    const copperMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xc8743a,
        roughness: 0.24,
        metalness: 0.9,
        envMapIntensity: 1.4,
      })
    );
    const shellRedMat = this.addMat(
      new THREE.MeshStandardMaterial({ color: 0xc42828, roughness: 0.42, metalness: 0.08 })
    );

    // Tux operator glossy jet-black penguin forearms & tactile Cordura/carbon gloves
    const featherBlack = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x38414e,
        map: featherTex,
        roughness: 0.48,
        metalness: 0.04,
        envMapIntensity: 0.55,
      })
    );
    const gloveMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x9aa8ba,
        map: gloveTex,
        normalMap: fabricNor,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.82,
        metalness: 0.04,
        envMapIntensity: 0.65,
      })
    );
    const glovePalmMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a222d,
        map: polymerTex,
        normalMap: fabricNor,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.84,
        metalness: 0.04,
      })
    );
    const carbonArmorMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x151b24,
        roughness: 0.28,
        metalness: 0.42,
        envMapIntensity: 1.3,
      })
    );
    const cuffBlue = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x0ea5e9),
        emissiveIntensity: 0.85,
        roughness: 0.28,
        metalness: 0.1,
      })
    );
    this.teamCuffMat = cuffBlue;
    const watchGlassMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x0b1622,
        roughness: 0.06,
        metalness: 0.25,
        envMapIntensity: 1.7,
      })
    );

    // Optical glass & luminous HDR holographic reticle layers
    const opticTintBlue = this.addMat(
      new THREE.MeshBasicMaterial({
        color: 0x1e88e5,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      })
    );
    const opticTintAmber = this.addMat(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
      })
    );
    const scopeLensMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x0e2948,
        roughness: 0.06,
        metalness: 0.3,
        envMapIntensity: 1.85,
      })
    );

    const reticleHoloMat = this.addMat(
      new THREE.MeshBasicMaterial({
        map: textures.reticleHoloCyan,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    const reticleReflexMat = this.addMat(
      new THREE.MeshBasicMaterial({
        map: textures.reticleReflexAmber,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    const reticleLmgMat = this.addMat(
      new THREE.MeshBasicMaterial({
        map: textures.reticleLmgGreen,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );

    const glowCyan = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x38f2ff,
        emissive: new THREE.Color(0x38f2ff),
        emissiveIntensity: 1.75,
        roughness: 0.15,
      })
    );
    const glowRed = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xff3b47,
        emissive: new THREE.Color(0xff3b47),
        emissiveIntensity: 1.75,
        roughness: 0.15,
      })
    );
    const glowAmber = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xffc126,
        emissive: new THREE.Color(0xffc126),
        emissiveIntensity: 1.65,
        roughness: 0.15,
      })
    );
    const glowGreen = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x34f5a8,
        emissive: new THREE.Color(0x34f5a8),
        emissiveIntensity: 1.75,
        roughness: 0.15,
      })
    );

    const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(this.addGeo(new THREE.BoxGeometry(w, h, d)), mat);
      m.position.set(x, y, z);
      return m;
    };

    const cyl = (
      rt: number,
      rb: number,
      len: number,
      mat: THREE.Material,
      x = 0,
      y = 0,
      z = 0,
      rx = Math.PI / 2,
      segs = 14
    ) => {
      const m = new THREE.Mesh(this.addGeo(new THREE.CylinderGeometry(rt, rb, len, segs)), mat);
      m.rotation.x = rx;
      m.position.set(x, y, z);
      return m;
    };

    const addPicatinnyRail = (g: THREE.Group, y: number, zStart: number, zEnd: number, width = 0.034) => {
      const len = Math.abs(zEnd - zStart);
      const midZ = (zStart + zEnd) * 0.5;
      g.add(box(width, 0.009, len, gunDark, 0, y, midZ));
      const teeth = Math.max(4, Math.floor(len / 0.02));
      for (let i = 0; i < teeth; i++) {
        const tz = zStart + (zEnd - zStart) * ((i + 0.5) / teeth);
        g.add(box(width + 0.004, 0.005, 0.009, gunMid, 0, y + 0.0055, tz));
      }
    };

    const addTriggerAssembly = (g: THREE.Group, y: number, z: number): THREE.Group => {
      // Trigger guard loop
      g.add(box(0.015, 0.006, 0.068, gunDark, 0, y - 0.036, z));
      g.add(box(0.015, 0.034, 0.007, gunDark, 0, y - 0.02, z - 0.032));
      // Pivoting trigger blade that physically squeezes on every shot!
      const trigPivot = new THREE.Group();
      trigPivot.position.set(0, y - 0.004, z + 0.004);
      const blade = box(0.007, 0.028, 0.009, gunSteel, 0, -0.014, 0.002);
      blade.rotation.x = 0.34;
      trigPivot.add(blade);
      g.add(trigPivot);
      return trigPivot;
    };

    /**
     * Sculpted Articulated Tux Operator Hands:
     * Canonical anatomical hand frame (YXZ Euler order):
     *   -Z = fingertips forward | +Z = back to wrist | +Y = dorsal knuckles | -Y = palm grip surface
     *   -side * X = radial (thumb) side | +side * X = ulnar (pinky) side
     * Fingers always curl smoothly toward the palm (-Y via negative rotation.x) with connected
     * 2-segment knuckle joints, while glossy-black Tux forearms aim dynamically from each wrist
     * straight back to left/right shoulder anchors so they can NEVER twist or invert!
     */
    const forearmProfile = [
      new THREE.Vector2(0.036, 0.0),
      new THREE.Vector2(0.043, 0.06),
      new THREE.Vector2(0.052, 0.17),
      new THREE.Vector2(0.062, 0.30),
      new THREE.Vector2(0.066, 0.42),
      new THREE.Vector2(0.052, 0.48),
    ];
    const sharedForearmGeo = this.addGeo(new THREE.LatheGeometry(forearmProfile, 14));
    sharedForearmGeo.rotateX(Math.PI / 2);

    const sharedWristBallGeo = this.addGeo(new THREE.SphereGeometry(0.037, 10, 8));
    const sharedCuffGeo = this.addGeo(new THREE.CylinderGeometry(0.042, 0.046, 0.024, 14));
    sharedCuffGeo.rotateX(Math.PI / 2);

    const sharedWristWrapGeo = this.addGeo(new THREE.CylinderGeometry(0.044, 0.047, 0.044, 14));
    sharedWristWrapGeo.rotateX(Math.PI / 2);

    const sharedPalmGeo = this.addGeo(new THREE.SphereGeometry(0.043, 12, 10));
    sharedPalmGeo.scale(0.84, 0.56, 1.16);

    const fingerProxGeo = this.addGeo(new THREE.CapsuleGeometry(0.009, 0.018, 4, 8));
    fingerProxGeo.rotateX(Math.PI / 2);
    const fingerDistGeo = this.addGeo(new THREE.CapsuleGeometry(0.008, 0.016, 4, 8));
    fingerDistGeo.rotateX(Math.PI / 2);
    const thumbProxGeo = this.addGeo(new THREE.CapsuleGeometry(0.0115, 0.018, 4, 8));
    thumbProxGeo.rotateX(Math.PI / 2);
    const knuckleBumpGeo = this.addGeo(new THREE.SphereGeometry(0.0095, 8, 6));

    const createArticulatedTuxHands = (
      g: THREE.Group,
      leftCfg: {
        pos: [number, number, number];
        rot: [number, number, number];
        gripCurl?: number;
        indexCurl?: number;
        thumbCurl?: number;
        withShell?: boolean;
      },
      rightCfg: {
        pos: [number, number, number];
        rot: [number, number, number];
        gripCurl?: number;
        indexCurl?: number;
        thumbCurl?: number;
      }
    ): { leftArm: TuxArmRig; rightArm: TuxArmRig } => {
      const buildArm = (
        side: -1 | 1,
        cfg: {
          pos: [number, number, number];
          rot: [number, number, number];
          gripCurl?: number;
          indexCurl?: number;
          thumbCurl?: number;
          withShell?: boolean;
        }
      ): TuxArmRig => {
        const root = new THREE.Group();
        root.rotation.order = 'YXZ';
        root.position.set(...cfg.pos);
        root.rotation.set(...cfg.rot);

        // Wrist cuff & left-wrist tactical operator watch (mounted on inner-radial wrist so it's readable while aiming!)
        const wristWrap = new THREE.Mesh(sharedWristWrapGeo, gloveMat);
        wristWrap.position.set(0, 0, 0.044);
        const cuff = new THREE.Mesh(sharedCuffGeo, cuffBlue);
        cuff.position.set(0, 0, 0.068);
        root.add(wristWrap, cuff);

        if (side === -1) {
          const watch = new THREE.Group();
          watch.position.set(0.025, 0.026, 0.044);
          watch.rotation.set(0, 0, -0.78);
          watch.add(box(0.032, 0.01, 0.034, carbonArmorMat, 0, 0, 0));
          watch.add(box(0.025, 0.004, 0.027, watchGlassMat, 0, 0.005, 0));
          watch.add(box(0.015, 0.002, 0.004, glowCyan, -0.002, 0.0075, -0.004));
          watch.add(box(0.011, 0.002, 0.004, glowGreen, -0.003, 0.0075, 0.004));
          root.add(watch);
        }

        // Sculpted gloved Tux palm (-Y palmar grip surface, +Y dorsal carbon knuckle armor)
        const palmGroup = new THREE.Group();
        const palmCore = new THREE.Mesh(sharedPalmGeo, gloveMat);
        palmCore.position.set(0, 0, -0.004);
        palmGroup.add(palmCore);
        palmGroup.add(box(0.062, 0.016, 0.066, glovePalmMat, 0, -0.014, -0.008));
        // Molded carbon knuckle guard across dorsal (+Y) side of hand
        palmGroup.add(box(0.064, 0.011, 0.022, carbonArmorMat, 0, 0.022, -0.032));
        for (let k = 0; k < 4; k++) {
          const kb = new THREE.Mesh(knuckleBumpGeo, carbonArmorMat);
          kb.position.set(-0.0225 + k * 0.015, 0.024, -0.04);
          palmGroup.add(kb);
        }

        // Connected 2-segment Thumb on radial side (x = -side * 0.034), tucked cleanly along gun toward palm (-Y)
        const baseThumbRotX = -(cfg.thumbCurl ?? 0.22);
        const thumbPivot = new THREE.Group();
        thumbPivot.position.set(-side * 0.034, -0.002, -0.016);
        thumbPivot.rotation.set(baseThumbRotX, -side * 0.16, -side * 0.35);
        const thumbProx = new THREE.Mesh(thumbProxGeo, gloveMat);
        thumbProx.position.set(0, 0, -0.014);
        const thumbDistPivot = new THREE.Group();
        thumbDistPivot.position.set(0, 0, -0.026);
        thumbDistPivot.rotation.x = -0.35;
        const thumbDist = new THREE.Mesh(fingerDistGeo, glovePalmMat);
        thumbDist.position.set(0, 0, -0.011);
        thumbDistPivot.add(thumbDist);
        thumbPivot.add(thumbProx, thumbDistPivot);
        palmGroup.add(thumbPivot);

        // Connected 2-segment Index Finger (radial side; right hand trigger finger!)
        const baseIndexRotX = -(cfg.indexCurl ?? (side === 1 ? 0.28 : 0.45));
        const indexPivot = new THREE.Group();
        indexPivot.position.set(-side * 0.022, 0.008, -0.042);
        indexPivot.rotation.set(baseIndexRotX, side * 0.06, 0);
        const idxProx = new THREE.Mesh(fingerProxGeo, gloveMat);
        idxProx.position.set(0, 0, -0.014);
        const idxDistPivot = new THREE.Group();
        idxDistPivot.position.set(0, 0, -0.026);
        idxDistPivot.rotation.x = side === 1 ? -0.58 : -0.78;
        const idxDist = new THREE.Mesh(fingerDistGeo, glovePalmMat);
        idxDist.position.set(0, 0, -0.011);
        idxDistPivot.add(idxDist);
        indexPivot.add(idxProx, idxDistPivot);
        palmGroup.add(indexPivot);

        // Connected 2-segment Grip Fingers (Middle, Ring, Pinky) curling cleanly toward palm (-Y)!
        const baseGripRotX = -(cfg.gripCurl ?? 0.62);
        const gripFingersPivot = new THREE.Group();
        gripFingersPivot.position.set(side * 0.008, 0.008, -0.043);
        gripFingersPivot.rotation.set(baseGripRotX, 0, 0);
        const fingerSpecs = [
          { x: -side * 0.014, s: 1.02 },
          { x: side * 0.004, s: 0.96 },
          { x: side * 0.021, s: 0.84 },
        ];
        for (const f of fingerSpecs) {
          const fGroup = new THREE.Group();
          fGroup.position.set(f.x, 0, 0);
          const prox = new THREE.Mesh(fingerProxGeo, gloveMat);
          prox.scale.set(0.95, 0.95, f.s);
          prox.position.set(0, 0, -0.014 * f.s);
          const distPivot = new THREE.Group();
          distPivot.position.set(0, 0, -0.026 * f.s);
          distPivot.rotation.x = -0.88;
          const dist = new THREE.Mesh(fingerDistGeo, glovePalmMat);
          dist.scale.set(0.92, 0.92, f.s);
          dist.position.set(0, 0, -0.011 * f.s);
          distPivot.add(dist);
          fGroup.add(prox, distPivot);
          gripFingersPivot.add(fGroup);
        }
        palmGroup.add(gripFingersPivot);

        // Optional held 12-gauge shotgun shell (shown nestled in left palm/thumb during SPAS-12 reload!)
        let heldShellMesh: THREE.Object3D | null = null;
        if (cfg.withShell) {
          const shell = new THREE.Group();
          shell.add(cyl(0.0095, 0.0095, 0.048, shellRedMat, 0, 0, 0, Math.PI / 2, 10));
          shell.add(cyl(0.01, 0.01, 0.014, brassMat, 0, 0, 0.024, Math.PI / 2, 10));
          shell.position.set(0.01, -0.022, -0.052);
          shell.rotation.set(-0.18, -0.15, 0);
          shell.visible = false;
          palmGroup.add(shell);
          heldShellMesh = shell;
        }

        root.add(palmGroup);
        g.add(root);

        // Sibling glossy-black Tux penguin forearm aimed dynamically from wrist -> shoulderAnchor!
        const forearmGroup = new THREE.Group();
        const wristJoint = new THREE.Mesh(sharedWristBallGeo, gloveMat);
        const armMesh = new THREE.Mesh(sharedForearmGeo, featherBlack);
        armMesh.scale.set(0.92, 0.86, 1.0);
        forearmGroup.add(wristJoint, armMesh);
        g.add(forearmGroup);

        const shoulderAnchor = new THREE.Vector3(side * 0.28, -0.32, 0.5);

        const armRig: TuxArmRig = {
          side,
          root,
          forearmGroup,
          palmGroup,
          thumbPivot,
          indexPivot,
          gripFingersPivot,
          heldShellMesh,
          shoulderAnchor,
          basePos: root.position.clone(),
          baseRot: root.rotation.clone(),
          baseIndexRotX,
          baseGripRotX,
          baseThumbRotX,
        };
        this.updateForearmTransform(armRig);
        return armRig;
      };

      return {
        leftArm: buildArm(-1, leftCfg),
        rightArm: buildArm(1, rightCfg),
      };
    };

    /**
     * Armored EOTech EXPS3 Holographic Sight (wide unobstructed window + glowing 256px reticle).
     */
    const addEotechSight = (
      g: THREE.Group,
      railY: number,
      z: number,
      reticleMat: THREE.Material,
      tintMat: THREE.Material,
      winW = 0.062,
      winH = 0.048
    ): number => {
      const baseH = 0.018;
      const centerY = railY + baseH + winH * 0.5;
      g.add(box(winW + 0.008, baseH, 0.094, gunDark, 0, railY + baseH * 0.5, z));
      // Transverse CR123 battery compartment forward
      g.add(cyl(0.011, 0.011, winW + 0.01, gunMid, 0, railY + baseH * 0.72, z - 0.052, 0, 10));
      g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      // QD lever & windage turrets
      g.add(cyl(0.0065, 0.0065, 0.012, gunSteel, winW * 0.5 + 0.006, railY + baseH * 0.7, z - 0.008, 0, 8));
      g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      g.add(box(0.009, 0.011, 0.036, gunSteel, -(winW * 0.5 + 0.006), railY + baseH * 0.45, z));

      // Sleek protective twin hood walls + arched upper shield
      const wallT = 0.006;
      const hoodD = 0.056;
      g.add(box(wallT, winH + 0.006, hoodD, gunDark, -(winW * 0.5 + wallT * 0.5), centerY, z));
      g.add(box(wallT, winH + 0.006, hoodD, gunDark, winW * 0.5 + wallT * 0.5, centerY, z));
      g.add(box(winW + wallT * 2, wallT, hoodD, gunDark, 0, centerY + winH * 0.5 + wallT * 0.4, z));
      g.add(box(winW, 0.003, 0.012, gunMid, 0, centerY - winH * 0.5 + 0.002, z + 0.018));

      const lens = new THREE.Mesh(this.addGeo(new THREE.PlaneGeometry(winW, winH)), tintMat);
      lens.position.set(0, centerY, z - 0.004);
      g.add(lens);

      const retSize = Math.min(winW, winH) * 0.78;
      const reticle = new THREE.Mesh(this.addGeo(new THREE.PlaneGeometry(retSize, retSize)), reticleMat);
      reticle.position.set(0, centerY, z - 0.008);
      g.add(reticle);

      return centerY;
    };

    /**
     * Ultra-Clean Open Panoramic Micro-Reflex Sight on skeletonized riser (SIG Romeo / Deltapoint style).
     */
    const addReflexSight = (
      g: THREE.Group,
      railY: number,
      z: number,
      reticleMat: THREE.Material,
      tintMat: THREE.Material
    ): number => {
      const riserH = 0.016;
      const winW = 0.058;
      const winH = 0.044;
      const centerY = railY + riserH + winH * 0.5;

      // Skeletonized QD riser mount
      g.add(box(0.044, 0.006, 0.066, gunDark, 0, railY + 0.003, z));
      g.add(box(0.044, 0.006, 0.066, gunDark, 0, railY + riserH - 0.002, z));
      g.add(box(0.04, riserH, 0.012, gunMid, 0, railY + riserH * 0.5, z - 0.022));
      g.add(box(0.04, riserH, 0.012, gunMid, 0, railY + riserH * 0.5, z + 0.022));
      g.add(box(0.012, 0.009, 0.016, gunSteel, 0.025, railY + riserH * 0.5, z));

      const t = 0.0046;
      g.add(box(t, winH * 0.82, 0.016, gunMid, -winW * 0.5, centerY - 0.002, z - 0.01));
      g.add(box(t, winH * 0.82, 0.016, gunMid, winW * 0.5, centerY - 0.002, z - 0.01));
      g.add(box(winW * 0.86, t, 0.016, gunMid, 0, centerY + winH * 0.5, z - 0.01));
      const cL = box(0.014, t, 0.016, gunMid, -winW * 0.44, centerY + winH * 0.41, z - 0.01);
      cL.rotation.z = 0.72;
      const cR = box(0.014, t, 0.016, gunMid, winW * 0.44, centerY + winH * 0.41, z - 0.01);
      cR.rotation.z = -0.72;
      g.add(cL, cR);

      const lens = new THREE.Mesh(this.addGeo(new THREE.PlaneGeometry(winW - 0.004, winH - 0.004)), tintMat);
      lens.position.set(0, centerY, z - 0.01);
      g.add(lens);

      const reticle = new THREE.Mesh(this.addGeo(new THREE.PlaneGeometry(0.034, 0.034)), reticleMat);
      reticle.position.set(0, centerY, z - 0.013);
      g.add(reticle);

      return centerY;
    };

    // =========================================================================
    // 1. AK-TUX 74 — Authentic AK-74 / AKS-74N Assault Rifle
    // =========================================================================
    {
      const g = new THREE.Group();

      // Stamped sheet-steel receiver + side rivets + dimpled magwell + ribbed stamped dust cover
      g.add(box(0.062, 0.078, 0.34, gunDark, 0, -0.002, 0.0));
      // Stamped receiver dust cover with authentic transverse stiffening ribs
      g.add(box(0.054, 0.026, 0.31, gunMid, 0, 0.046, 0.01));
      for (let r = 0; r < 4; r++) {
        g.add(box(0.056, 0.006, 0.012, gunDark, 0, 0.059, 0.09 - r * 0.045));
      }
      // Receiver rivets along both flanks
      for (const rz of [-0.14, -0.11, 0.06, 0.13]) {
        g.add(cyl(0.004, 0.004, 0.066, gunSteel, 0, -0.018, rz, 0, 6));
        g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      }
      // Dimpled magazine well indentation + paddle magazine release catch
      g.add(box(0.065, 0.022, 0.048, gunRubber, 0, -0.016, -0.095));
      g.add(box(0.022, 0.036, 0.014, gunSteel, 0, -0.054, -0.046));
      // Iconic long right-side AK safety/fire selector lever
      const selector = box(0.007, 0.016, 0.125, gunSteel, 0.034, 0.004, 0.02);
      selector.rotation.x = 0.08;
      g.add(selector);
      // Ejection port recess revealing internal bolt carrier channel
      g.add(box(0.012, 0.026, 0.11, gunRubber, 0.028, 0.032, -0.035));

      // Warsaw-Pact left-side dovetail optic rail mount + top Picatinny bridge
      g.add(box(0.012, 0.03, 0.15, gunDark, -0.037, 0.005, 0.02));
      g.add(box(0.01, 0.058, 0.11, gunMid, -0.041, 0.038, 0.025));
      addPicatinnyRail(g, 0.068, -0.1, 0.12, 0.034);

      // Rear tangent leaf iron sight block forward of dust cover + side-rail QD throw lever + selector notches!
      g.add(box(0.046, 0.032, 0.068, gunDark, 0, 0.044, -0.185));
      g.add(box(0.028, 0.012, 0.048, gunSteel, 0, 0.062, -0.185)); // tangent rear sight leaf
      g.add(box(0.012, 0.014, 0.044, gunSteel, -0.045, 0.01, 0.05)); // side-mount QD throw lever
      g.add(box(0.004, 0.008, 0.006, gunSteel, 0.033, 0.012, -0.045)); // АВ/ОД selector detent notch
      g.add(box(0.004, 0.008, 0.006, gunSteel, 0.033, -0.002, -0.045));

      // Classic laminated wood AK-74 handguards (lower palm swell with finger groove + arched upper guard)
      g.add(box(0.068, 0.042, 0.215, gunWood, 0, -0.01, -0.3));
      // Authentic AK-74 side finger-groove recesses on lower wood handguard
      g.add(box(0.072, 0.012, 0.145, gunDark, 0, -0.006, -0.3));
      g.add(box(0.056, 0.03, 0.19, gunWood, 0, 0.032, -0.3));
      // Steel front & rear handguard ferrule retainers
      g.add(box(0.071, 0.064, 0.016, gunDark, 0, 0.01, -0.192));
      g.add(box(0.071, 0.064, 0.016, gunDark, 0, 0.01, -0.408));

      // 90-degree AK-74 gas block, gas tube, barrel & under-barrel steel cleaning rod!
      g.add(cyl(0.012, 0.013, 0.22, gunDark, 0, 0.046, -0.34));
      g.add(box(0.028, 0.056, 0.034, gunDark, 0, 0.028, -0.455));
      g.add(cyl(0.013, 0.016, 0.38, gunMid, 0, 0.012, -0.54));
      g.add(cyl(0.0045, 0.0045, 0.32, gunSteel, 0, -0.016, -0.51)); // iconic under-barrel cleaning rod!

      // Iconic AK-74 Long Dual-Chamber Cylindrical Muzzle Brake (LatheGeometry + vent cuts!)
      const brakeProfile = [
        new THREE.Vector2(0.015, 0.0),
        new THREE.Vector2(0.02, 0.008),
        new THREE.Vector2(0.022, 0.032),
        new THREE.Vector2(0.017, 0.038),
        new THREE.Vector2(0.017, 0.055),
        new THREE.Vector2(0.021, 0.06),
        new THREE.Vector2(0.021, 0.095),
        new THREE.Vector2(0.014, 0.098),
      ];
      const brakeGeo = this.addGeo(new THREE.LatheGeometry(brakeProfile, 14));
      brakeGeo.rotateX(-Math.PI / 2);
      const brakeMesh = new THREE.Mesh(brakeGeo, gunSteel);
      brakeMesh.position.set(0, 0.012, -0.68);
      g.add(brakeMesh);
      // Lateral & zigzag expansion vents on AK-74 muzzle brake
      g.add(box(0.046, 0.012, 0.02, gunRubber, 0, 0.012, -0.715));
      g.add(box(0.046, 0.01, 0.016, gunRubber, 0, 0.012, -0.752));

      // Classic hooded AK-74 front sight tower (sits cleanly below holo line of sight)
      g.add(box(0.02, 0.048, 0.03, gunDark, 0, 0.038, -0.645));
      g.add(box(0.004, 0.026, 0.014, gunDark, -0.011, 0.052, -0.645));
      g.add(box(0.004, 0.026, 0.014, gunDark, 0.011, 0.052, -0.645));
      g.add(box(0.004, 0.018, 0.004, glowCyan, 0, 0.054, -0.645));

      // AKS-74 side-folding triangular tubular steel stock
      g.add(box(0.042, 0.066, 0.028, gunDark, 0, -0.004, 0.18)); // folding hinge block
      const stTop = box(0.022, 0.018, 0.24, gunDark, 0, 0.02, 0.3);
      const stBot = box(0.02, 0.018, 0.25, gunDark, 0, -0.03, 0.3);
      stBot.rotation.x = -0.22;
      g.add(stTop, stBot);
      g.add(box(0.038, 0.095, 0.024, gunRubber, 0, -0.016, 0.42));

      // Textured AK-74 Bakelite pistol grip & trigger
      const grip = box(0.04, 0.118, 0.052, gunBakelite, 0, -0.092, 0.095);
      grip.rotation.x = 0.29;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.04, 0.035);

      // Authentic Curved 5.45×39mm Soviet Bakelite Magazine (ExtrudeGeometry banana curve!)
      const magShape = new THREE.Shape();
      magShape.moveTo(-0.036, 0.0);
      magShape.lineTo(0.036, 0.0);
      magShape.quadraticCurveTo(0.048, -0.11, 0.088, -0.215);
      magShape.lineTo(0.02, -0.235);
      magShape.quadraticCurveTo(-0.018, -0.12, -0.036, 0.0);
      const akMagGeo = this.addGeo(
        new THREE.ExtrudeGeometry(magShape, {
          depth: 0.034,
          bevelEnabled: true,
          bevelThickness: 0.004,
          bevelSize: 0.003,
          bevelSegments: 2,
        })
      );
      akMagGeo.rotateY(Math.PI / 2);
      akMagGeo.translate(-0.017, 0, 0);
      const mag = new THREE.Group();
      mag.position.set(0, -0.032, -0.098);
      mag.add(new THREE.Mesh(akMagGeo, gunBakelite));
      // Steel magazine floorplate aligned cleanly with curved Bakelite base
      const floor = box(0.044, 0.012, 0.074, gunSteel, 0, -0.226, -0.054);
      floor.rotation.x = 0.29;
      mag.add(floor);
      g.add(mag);

      // Reciprocating steel AK bolt carrier & curved charging handle
      const bolt = new THREE.Group();
      bolt.add(box(0.024, 0.02, 0.095, gunChrome, 0.028, 0.032, -0.028));
      const handle = box(0.036, 0.013, 0.018, gunSteel, 0.052, 0.034, -0.052);
      handle.rotation.z = 0.18;
      bolt.add(handle);
      g.add(bolt);

      const sightCenterY = addEotechSight(g, 0.074, 0.018, reticleHoloMat, opticTintBlue);
      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.038, -0.052, -0.285], rot: [0.08, 0.16, 2.28], gripCurl: 0.62, indexCurl: 0.56, thumbCurl: 0.16 },
        { pos: [0.04, -0.088, 0.116], rot: [0.18, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.012, -0.8);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.06, 0.035, -0.035);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('ak_tux', {
        id: 'ak_tux',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.24, -0.23, -0.43),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.30),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 1B. M4A1-ROOT — Authentic Colt M4A1 SOPMOD Block II Carbine
    // =========================================================================
    {
      const g = new THREE.Group();

      // Forged AR-15 upper & lower receiver with flared magwell, brass deflector & forward assist plunger!
      g.add(box(0.056, 0.058, 0.28, gunDark, 0, 0.018, 0.0));
      g.add(box(0.052, 0.052, 0.25, gunMid, 0, -0.022, 0.01));
      g.add(box(0.058, 0.044, 0.088, gunDark, 0, -0.052, -0.072));
      g.add(box(0.012, 0.022, 0.082, gunRubber, 0.027, 0.022, -0.02));
      g.add(box(0.016, 0.024, 0.022, gunMid, 0.032, 0.022, 0.034));
      const fwdAssist = cyl(0.0085, 0.0095, 0.036, gunSteel, 0.034, 0.006, 0.068, Math.PI / 2, 8);
      fwdAssist.rotation.y = 0.45;
      g.add(fwdAssist);
      // Left-side ping-pong bolt-catch paddle & safety selector
      g.add(box(0.01, 0.028, 0.022, gunSteel, -0.031, -0.006, -0.048));
      g.add(box(0.01, 0.012, 0.028, gunSteel, -0.03, -0.024, 0.058));

      // Continuous top Picatinny rail across receiver & KAC quad-rail RIS handguard
      addPicatinnyRail(g, 0.051, -0.4, 0.135, 0.033);

      // Quad-Rail SOPMOD RIS Handguard + Tan Rail Covers + Side AN/PEQ-15 + Left SureFire Flashlight + Delta Ring + Flip-Up BUIS!
      g.add(cyl(0.028, 0.025, 0.028, gunDark, 0, 0.014, -0.145)); // classic AR delta ring nut
      g.add(box(0.056, 0.058, 0.25, gunDark, 0, 0.012, -0.27));
      g.add(box(0.064, 0.024, 0.18, gunTan, 0, 0.012, -0.27));
      for (let i = 0; i < 6; i++) {
        const rz = -0.17 - i * 0.038;
        g.add(box(0.06, 0.008, 0.016, gunRubber, 0, 0.032, rz));
        g.add(box(0.06, 0.008, 0.016, gunRubber, 0, -0.008, rz));
      }
      g.add(box(0.026, 0.024, 0.095, gunTan, 0.042, 0.016, -0.32));
      g.add(cyl(0.006, 0.006, 0.01, glowCyan, 0.046, 0.02, -0.37));
      // Left-rail SureFire tactical flashlight with glowing white glass reflector lens
      g.add(cyl(0.012, 0.012, 0.105, gunDark, -0.041, 0.014, -0.315));
      g.add(cyl(0.014, 0.012, 0.024, gunMid, -0.041, 0.014, -0.375));
      g.add(cyl(0.01, 0.01, 0.006, glowCyan, -0.041, 0.014, -0.388));
      // Folded KAC rear flip-up backup iron sight (BUIS) behind EOTech!
      g.add(box(0.032, 0.012, 0.036, gunDark, 0, 0.062, 0.105));
      g.add(cyl(0.016, 0.014, 0.088, gunPolymer, 0, -0.058, -0.285, 0, 10));

      // Stepped M4 Carbine Barrel (M203 grenade-launcher cutout!), Iconic A2 Triangular Front Sight Post & Birdcage!
      g.add(cyl(0.0135, 0.015, 0.34, gunSteel, 0, 0.014, -0.52));
      g.add(cyl(0.011, 0.011, 0.032, gunDark, 0, 0.014, -0.6));
      g.add(cyl(0.017, 0.016, 0.056, gunDark, 0, 0.014, -0.7));
      g.add(box(0.022, 0.048, 0.045, gunDark, 0, 0.036, -0.45));
      g.add(box(0.004, 0.024, 0.014, gunDark, -0.01, 0.05, -0.45));
      g.add(box(0.004, 0.024, 0.014, gunDark, 0.01, 0.05, -0.45));

      // Buffer tube + LMT SOPMOD Crane Collapsible Buttstock (with dual cheek battery tubes!)
      g.add(cyl(0.019, 0.019, 0.24, gunDark, 0, 0.016, 0.25));
      g.add(box(0.046, 0.092, 0.17, gunPolymer, 0, -0.012, 0.32));
      g.add(cyl(0.014, 0.014, 0.16, gunTan, -0.024, 0.008, 0.315));
      g.add(cyl(0.014, 0.014, 0.16, gunTan, 0.024, 0.008, 0.315));
      g.add(box(0.05, 0.105, 0.024, gunRubber, 0, -0.016, 0.415));

      const grip = box(0.038, 0.114, 0.05, gunPolymer, 0, -0.09, 0.085);
      grip.rotation.x = 0.26;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.042, 0.026);

      // Curved 30-Round Tan PMAG 5.56 Magazine with Clear Round-Count Window!
      const mag = new THREE.Group();
      mag.position.set(0, -0.052, -0.072);
      const magTop = box(0.034, 0.115, 0.068, gunTan, 0, -0.055, -0.008);
      magTop.rotation.x = -0.08;
      const magBot = box(0.034, 0.11, 0.066, gunTan, 0, -0.155, -0.026);
      magBot.rotation.x = -0.22;
      const magWin = box(0.037, 0.065, 0.018, brassMat, 0, -0.115, -0.022);
      magWin.rotation.x = -0.16;
      const magBase = box(0.04, 0.014, 0.074, gunDark, 0, -0.212, -0.038);
      magBase.rotation.x = -0.22;
      mag.add(magTop, magBot, magWin, magBase);
      g.add(mag);

      const bolt = new THREE.Group();
      bolt.add(box(0.018, 0.018, 0.078, gunSteel, 0.024, 0.022, -0.02));
      bolt.add(box(0.054, 0.014, 0.018, gunDark, 0, 0.04, 0.145));
      g.add(bolt);

      const sightCenterY = addEotechSight(g, 0.057, 0.02, reticleHoloMat, opticTintBlue);
      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.036, -0.066, -0.27], rot: [0.14, 0.22, 1.72], gripCurl: 0.72, indexCurl: 0.62, thumbCurl: 0.18 },
        { pos: [0.038, -0.088, 0.108], rot: [0.18, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.014, -0.74);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.055, 0.024, -0.02);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('m4_root', {
        id: 'm4_root',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.24, -0.22, -0.43),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.25),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 2. MPX-BASH 9 — Authentic SIG Sauer MPX 9mm Suppressed CQB SMG
    // =========================================================================
    {
      const g = new THREE.Group();

      // Monolithic AR-style upper & lower receiver with flared 9mm magwell & brass deflector
      g.add(box(0.056, 0.064, 0.28, gunDark, 0, 0.018, 0.0)); // upper
      g.add(box(0.052, 0.054, 0.24, gunMid, 0, -0.022, 0.01)); // lower
      // Flared beveled 9mm magazine well
      g.add(box(0.058, 0.044, 0.078, gunDark, 0, -0.052, -0.072));
      // Brass deflector & ejection port dust cover on right side
      g.add(box(0.012, 0.022, 0.075, gunRubber, 0.027, 0.022, -0.02));
      g.add(box(0.016, 0.024, 0.022, gunMid, 0.032, 0.022, 0.032));
      // Ambidextrous bolt-catch paddle (left side — slapped during reload!) & AR safety selector
      g.add(box(0.01, 0.026, 0.022, gunSteel, -0.031, -0.008, -0.052));
      g.add(box(0.01, 0.012, 0.028, gunSteel, -0.03, -0.024, 0.055));

      // Continuous full-length monolithic top Picatinny rail across receiver + M-LOK handguard
      addPicatinnyRail(g, 0.054, -0.32, 0.135, 0.032);

      // Octagonal Slimline M-LOK Aluminum Handguard with recessed oblong M-LOK slots
      const mlokShape = new THREE.Shape();
      const hw = 0.028;
      const hh = 0.032;
      const ch = 0.01;
      mlokShape.moveTo(-hw + ch, hh);
      mlokShape.lineTo(hw - ch, hh);
      mlokShape.lineTo(hw, hh - ch);
      mlokShape.lineTo(hw, -hh + ch);
      mlokShape.lineTo(hw - ch, -hh);
      mlokShape.lineTo(-hw + ch, -hh);
      mlokShape.lineTo(-hw, -hh + ch);
      mlokShape.lineTo(-hw, hh - ch);
      mlokShape.closePath();
      const mlokGeo = this.addGeo(
        new THREE.ExtrudeGeometry(mlokShape, { depth: 0.195, bevelEnabled: false })
      );
      mlokGeo.translate(0, 0.012, -0.335);
      g.add(new THREE.Mesh(mlokGeo, gunMid));

      // Oblong M-LOK cooling/mounting slots along left & right flanks
      for (let i = 0; i < 3; i++) {
        const sz = -0.178 - i * 0.054;
        g.add(box(0.06, 0.011, 0.032, gunRubber, 0, 0.014, sz));
        g.add(box(0.036, 0.01, 0.032, gunRubber, 0, -0.02, sz));
      }

      // Compact rail-mounted CQB tactical weapon light/laser on right side
      g.add(cyl(0.012, 0.012, 0.088, gunDark, 0.038, 0.014, -0.27));
      g.add(cyl(0.009, 0.009, 0.008, glowAmber, 0.038, 0.014, -0.315));

      // Stepped 9mm Tactical Suppressor with wrench flats, baffle flutes & MBUS flip-up front backup sight!
      g.add(cyl(0.024, 0.024, 0.24, gunDark, 0, 0.014, -0.445));
      for (let b = 0; b < 4; b++) {
        g.add(cyl(0.0258, 0.0258, 0.009, gunMid, 0, 0.014, -0.43 - b * 0.032));
      }
      g.add(cyl(0.0265, 0.0265, 0.055, gunPolymer, 0, 0.014, -0.375));
      g.add(cyl(0.025, 0.025, 0.014, gunSteel, 0, 0.014, -0.562));
      g.add(box(0.028, 0.012, 0.032, gunDark, 0, 0.064, -0.3)); // folded front MBUS sight

      // Telescoping Dual-Rod SIG MPX PDW Collapsible Stock
      for (const sx of [-0.032, 0.032]) {
        g.add(cyl(0.006, 0.006, 0.24, gunSteel, sx, 0.008, 0.23));
      }
      g.add(box(0.062, 0.024, 0.026, gunDark, 0, 0.008, 0.145)); // rear folding/sliding block
      g.add(box(0.05, 0.105, 0.028, gunRubber, 0, -0.012, 0.355)); // compact PDW buttpad

      // Stubby angled CQB foregrip + steeply-raked AR pistol grip + flat match trigger
      const foregrip = box(0.032, 0.088, 0.04, gunPolymer, 0, -0.064, -0.235);
      foregrip.rotation.x = 0.22;
      g.add(foregrip);
      const grip = box(0.038, 0.112, 0.05, gunPolymer, 0, -0.09, 0.082);
      grip.rotation.x = 0.25;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.042, 0.022);

      // Authentic Translucent Smoked-Polymer 9mm MPX Magazine with visible stacked brass rounds!
      const mag = new THREE.Group();
      mag.position.set(0, -0.052, -0.072);
      const magShell = box(0.032, 0.235, 0.046, smokeMagMat, 0, -0.108, -0.014);
      magShell.rotation.x = -0.12;
      mag.add(magShell);
      // Visible brass 9mm cartridges stacked inside the translucent mag!
      for (let c = 0; c < 6; c++) {
        const round = cyl(0.005, 0.005, 0.034, brassMat, 0, -0.028 - c * 0.022, -0.004 - c * 0.0028, Math.PI / 2, 8);
        mag.add(round);
      }
      const magBase = box(0.036, 0.016, 0.052, gunDark, 0, -0.225, -0.029);
      magBase.rotation.x = -0.12;
      mag.add(magBase);
      g.add(mag);

      // AR-style rear T-charging handle + reciprocating bolt carrier visible in ejection port
      const bolt = new THREE.Group();
      bolt.add(box(0.018, 0.018, 0.072, gunSteel, 0.024, 0.022, -0.02));
      bolt.add(box(0.052, 0.014, 0.018, gunDark, 0, 0.042, 0.145)); // rear T-handle
      g.add(bolt);

      const sightCenterY = addReflexSight(g, 0.06, 0.015, reticleReflexMat, opticTintAmber);
      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.036, -0.072, -0.215], rot: [0.14, 0.22, 1.68], gripCurl: 0.72, indexCurl: 0.62, thumbCurl: 0.2 },
        { pos: [0.038, -0.088, 0.105], rot: [0.18, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.014, -0.58);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.052, 0.024, -0.02);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('mpx_bash', {
        id: 'mpx_bash',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.22, -0.22, -0.39),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.23),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 2B. P90-GNU 5.7 — Authentic FN P90 Bullpup PDW (Top-Loaded 50-Round Translucent Mag!)
    // =========================================================================
    {
      const g = new THREE.Group();

      // Iconic Sculpted Futuristic Bullpup Polymer Shell with Dual Thumbhole Cutouts!
      g.add(box(0.056, 0.052, 0.44, gunPolymer, 0, -0.008, -0.02));
      g.add(box(0.052, 0.096, 0.145, gunPolymer, 0, -0.058, 0.145));
      g.add(box(0.056, 0.106, 0.024, gunRubber, 0, -0.058, 0.225));
      g.add(box(0.044, 0.024, 0.34, gunPolymer, 0, -0.098, -0.03));
      const p90Grip = box(0.04, 0.096, 0.048, gunRubber, 0, -0.056, 0.015);
      p90Grip.rotation.x = 0.26;
      g.add(p90Grip);
      const p90Front = box(0.042, 0.088, 0.044, gunPolymer, 0, -0.054, -0.195);
      p90Front.rotation.x = -0.18;
      g.add(p90Front);
      const triggerMesh = addTriggerAssembly(g, -0.036, -0.068);

      // Iconic Elevated Stepped Forward Receiver Bridge + Side Mini-Laser + Slanted Ported P90 Flash Hider!
      g.add(box(0.046, 0.048, 0.14, gunDark, 0, 0.04, -0.185));
      g.add(box(0.016, 0.018, 0.068, gunMid, 0.032, 0.044, -0.19)); // side rail laser module
      g.add(cyl(0.005, 0.005, 0.008, glowCyan, 0.032, 0.044, -0.226));
      g.add(box(0.052, 0.026, 0.06, gunMid, 0, 0.024, -0.265));
      g.add(cyl(0.016, 0.016, 0.1, gunSteel, 0, 0.008, -0.295));
      g.add(box(0.032, 0.026, 0.058, gunDark, 0, 0.008, -0.345));
      g.add(box(0.036, 0.008, 0.018, gunRubber, 0, 0.012, -0.352));
      addPicatinnyRail(g, 0.066, -0.245, -0.12, 0.03);

      const bolt = new THREE.Group();
      bolt.add(box(0.072, 0.015, 0.024, gunSteel, 0, 0.014, -0.22));
      g.add(bolt);

      // ICONIC TOP-MOUNTED HORIZONTAL 50-ROUND TRANSLUCENT 5.7×28mm MAGAZINE!
      const mag = new THREE.Group();
      mag.position.set(0, 0.034, 0.055);
      mag.add(box(0.048, 0.03, 0.285, smokeMagMat, 0, 0, 0));
      mag.add(box(0.05, 0.034, 0.034, gunDark, 0, 0, -0.138));
      mag.add(box(0.05, 0.034, 0.024, gunDark, 0, 0, 0.138));
      for (let c = 0; c < 11; c++) {
        const cz = -0.105 + c * 0.021;
        const rnd = cyl(0.0042, 0.0042, 0.038, brassMat, 0, 0, cz, 0, 6);
        rnd.rotation.z = Math.PI / 2;
        mag.add(rnd);
      }
      g.add(mag);

      const sightCenterY = addReflexSight(g, 0.072, -0.18, reticleHoloMat, opticTintBlue);
      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.036, -0.064, -0.19], rot: [0.14, 0.24, 1.66], gripCurl: 0.72, indexCurl: 0.62, thumbCurl: 0.16 },
        { pos: [0.038, -0.062, 0.035], rot: [0.18, -0.08, -1.42], gripCurl: 0.74, indexCurl: 0.24, thumbCurl: 0.22 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.008, -0.39);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0, -0.11, 0.08);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('p90_gnu', {
        id: 'p90_gnu',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.21, -0.22, -0.38),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.22),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 3. SPAS-TUX 12 — Authentic Franchi SPAS-12 Combat Shotgun
    // =========================================================================
    {
      const g = new THREE.Group();

      // Heavy angular milled-alloy SPAS-12 receiver + chrome ejection port bolt + side controls
      g.add(box(0.068, 0.096, 0.33, gunDark, 0, 0.0, 0.02));
      g.add(box(0.064, 0.018, 0.3, gunMid, 0, 0.052, 0.01)); // chamfered top deck
      // Ejection port with metallic bolt carrier & slotted charging handle on right side
      g.add(box(0.01, 0.028, 0.092, gunRubber, 0.032, 0.016, -0.035));
      g.add(box(0.012, 0.024, 0.068, gunChrome, 0.03, 0.016, -0.025));
      g.add(box(0.024, 0.012, 0.016, gunSteel, 0.044, 0.016, -0.005));
      // Bottom chrome shell loading gate / carrier lifter
      g.add(box(0.032, 0.008, 0.088, gunChrome, 0, -0.048, -0.04));
      // Magazine cut-off & quick-employment safety levers
      g.add(box(0.01, 0.016, 0.032, gunSteel, -0.036, -0.025, 0.015));

      // Iconic Franchi SPAS-12 Perforated Stamped-Steel Barrel Heatshield!
      g.add(box(0.072, 0.048, 0.39, gunMid, 0, 0.034, -0.325));
      for (let i = 0; i < 8; i++) {
        const hz = -0.165 - i * 0.044;
        // Circular perforation holes along top & both sides of heatshield!
        g.add(cyl(0.008, 0.008, 0.075, gunRubber, 0, 0.036, hz, 0, 8));
        g.children[g.children.length - 1].rotation.z = Math.PI / 2;
        g.add(cyl(0.007, 0.007, 0.051, gunRubber, 0, 0.036, hz, 0, 8));
      }

      // Heavy 12-gauge barrel + twin gleaming steel pump action bars + parallel tubular magazine + barrel clamp
      g.add(cyl(0.019, 0.021, 0.6, gunSteel, 0, 0.03, -0.4));
      g.add(box(0.006, 0.012, 0.34, gunChrome, -0.034, -0.012, -0.26)); // left twin action bar
      g.add(box(0.006, 0.012, 0.34, gunChrome, 0.034, -0.012, -0.26)); // right twin action bar
      g.add(cyl(0.022, 0.022, 0.035, gunDark, 0, 0.03, -0.695)); // choke muzzle ring
      g.add(cyl(0.0175, 0.0175, 0.54, gunDark, 0, -0.015, -0.37)); // under-barrel 8-shell mag tube
      g.add(cyl(0.019, 0.019, 0.026, gunSteel, 0, -0.015, -0.642)); // knurled mag cap
      g.add(box(0.026, 0.056, 0.024, gunDark, 0, 0.008, -0.575)); // barrel/tube clamp

      // 5-shell left-side tactical side-saddle (red hulls + gleaming brass bases!)
      g.add(box(0.014, 0.042, 0.158, gunRubber, -0.039, 0.005, 0.0));
      for (let i = 0; i < 5; i++) {
        const sz = -0.056 + i * 0.028;
        g.add(cyl(0.0088, 0.0088, 0.046, shellRedMat, -0.046, 0.008, sz, 0, 10));
        g.add(cyl(0.0094, 0.0094, 0.013, brassMat, -0.046, 0.029, sz, 0, 10));
      }

      // Chunky Ribbed Wrap-Around SPAS-12 Pump Forend + bottom A/M dual-mode button
      const pump = new THREE.Group();
      pump.position.set(0, -0.024, -0.32);
      pump.add(box(0.08, 0.068, 0.215, gunPolymer, 0, 0, 0));
      for (let i = -3; i <= 3; i++) {
        pump.add(box(0.084, 0.062, 0.013, gunMid, 0, 0, i * 0.027));
      }
      pump.add(box(0.024, 0.01, 0.026, gunSteel, 0, -0.036, 0.04)); // iconic A/M selector button!
      g.add(pump);

      // Iconic Franchi SPAS-12 Perforated Steel Folding Stock + Arm-Brace Hook extending behind receiver
      g.add(box(0.052, 0.048, 0.032, gunDark, 0, 0.012, 0.195)); // rear hinge
      g.add(box(0.044, 0.024, 0.26, gunMid, 0, 0.014, 0.33)); // main folding stock strut
      for (let h = 0; h < 4; h++) {
        g.add(cyl(0.006, 0.006, 0.028, gunRubber, 0, 0.014, 0.24 + h * 0.048, 0, 8));
      }
      // Signature J-hook arm brace at butt!
      const hookArm = box(0.036, 0.095, 0.022, gunDark, 0, -0.032, 0.455);
      hookArm.rotation.x = 0.22;
      g.add(hookArm);
      g.add(box(0.036, 0.022, 0.072, gunDark, 0, -0.078, 0.42));

      // Ergonomic SPAS-12 pistol grip & trigger
      const grip = box(0.044, 0.122, 0.056, gunPolymer, 0, -0.094, 0.128);
      grip.rotation.x = 0.31;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.042, 0.065);

      // Machined Ghost-Ring Rear Sight + Protective Ears + Glowing Fiber Front Blade (zeroed at sightCenterY!)
      const sightCenterY = 0.084;
      g.add(box(0.044, 0.012, 0.034, gunDark, 0, 0.061, 0.075));
      const ghostRing = new THREE.Mesh(
        this.addGeo(new THREE.TorusGeometry(0.018, 0.0034, 8, 24)),
        gunDark
      );
      ghostRing.position.set(0, sightCenterY, 0.075);
      g.add(ghostRing);
      g.add(box(0.0045, 0.0045, 0.005, glowGreen, -0.023, sightCenterY, 0.078));
      g.add(box(0.0045, 0.0045, 0.005, glowGreen, 0.023, sightCenterY, 0.078));
      g.add(box(0.005, 0.032, 0.024, gunMid, -0.025, sightCenterY - 0.004, 0.075));
      g.add(box(0.005, 0.032, 0.024, gunMid, 0.025, sightCenterY - 0.004, 0.075));

      g.add(box(0.008, 0.036, 0.018, gunDark, 0, 0.064, -0.63));
      g.add(box(0.0065, 0.008, 0.014, glowRed, 0, sightCenterY, -0.63));
      g.add(box(0.004, 0.024, 0.016, gunMid, -0.015, sightCenterY - 0.002, -0.63));
      g.add(box(0.004, 0.024, 0.016, gunMid, 0.015, sightCenterY - 0.002, -0.63));

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.038, -0.074, -0.305], rot: [0.08, 0.15, 2.32], gripCurl: 0.62, indexCurl: 0.54, thumbCurl: 0.16, withShell: true },
        { pos: [0.042, -0.092, 0.15], rot: [0.2, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.03, -0.73);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.058, 0.022, -0.035);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('spas_tux', {
        id: 'spas_tux',
        group: g,
        magMesh: pump,
        boltMesh: pump,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.24, -0.23, -0.43),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.27),
        sightCenterY,
        baseMagPos: pump.position.clone(),
        baseMagRot: pump.rotation.clone(),
        baseBoltPos: pump.position.clone(),
        baseBoltRot: pump.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'pump',
      });
    }

    // =========================================================================
    // 3B. SAIGA-12 DEV — Authentic Izhmash Saiga-12K Magazine-Fed Semi-Auto Shotgun
    // =========================================================================
    {
      const g = new THREE.Group();

      g.add(box(0.072, 0.088, 0.36, gunDark, 0, 0.0, 0.0));
      g.add(box(0.064, 0.028, 0.32, gunMid, 0, 0.052, 0.01));
      g.add(box(0.012, 0.032, 0.12, gunRubber, 0.034, 0.032, -0.04));
      g.add(box(0.008, 0.018, 0.13, gunSteel, 0.039, 0.004, 0.02));
      addPicatinnyRail(g, 0.069, -0.34, 0.14, 0.038);

      g.add(box(0.076, 0.072, 0.25, gunPolymer, 0, 0.01, -0.3));
      for (let i = 0; i < 4; i++) {
        g.add(box(0.08, 0.012, 0.032, gunRubber, 0, 0.018, -0.21 - i * 0.056));
      }
      g.add(cyl(0.018, 0.018, 0.24, gunDark, 0, 0.048, -0.34));
      g.add(cyl(0.022, 0.024, 0.42, gunSteel, 0, 0.014, -0.52));
      g.add(cyl(0.029, 0.026, 0.09, gunDark, 0, 0.014, -0.73));
      for (let t = 0; t < 4; t++) {
        const a = (t * Math.PI) / 2;
        g.add(box(0.009, 0.009, 0.026, gunSteel, Math.cos(a) * 0.024, 0.014 + Math.sin(a) * 0.024, -0.78));
      }

      g.add(box(0.052, 0.094, 0.24, gunPolymer, 0, -0.014, 0.3));
      g.add(box(0.056, 0.106, 0.026, gunRubber, 0, -0.018, 0.425));
      const foregrip = box(0.036, 0.086, 0.044, gunRubber, 0, -0.068, -0.295);
      foregrip.rotation.x = 0.22;
      g.add(foregrip);
      const grip = box(0.044, 0.12, 0.054, gunPolymer, 0, -0.094, 0.105);
      grip.rotation.x = 0.28;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.044, 0.042);

      // MASSIVE 10-Round Detachable 12-Gauge Polymer Box Magazine + Flared Competition Magwell + Red Top Shell!
      g.add(box(0.078, 0.026, 0.125, gunMid, 0, -0.048, -0.095)); // flared competition magwell
      const mag = new THREE.Group();
      mag.position.set(0, -0.044, -0.095);
      const magCore = box(0.054, 0.25, 0.105, gunPolymer, 0, -0.115, -0.015);
      magCore.rotation.x = -0.12;
      // Visible red 12ga shell rim at top lip
      mag.add(cyl(0.01, 0.01, 0.056, shellRedMat, 0, -0.012, -0.005, Math.PI / 2, 8));
      const magRib1 = box(0.058, 0.016, 0.108, gunMid, 0, -0.08, -0.012);
      magRib1.rotation.x = -0.12;
      const magRib2 = box(0.058, 0.016, 0.108, gunMid, 0, -0.16, -0.022);
      magRib2.rotation.x = -0.12;
      const magFloor = box(0.06, 0.016, 0.112, gunSteel, 0, -0.242, -0.03);
      magFloor.rotation.x = -0.12;
      mag.add(magCore, magRib1, magRib2, magFloor);
      g.add(mag);

      const bolt = new THREE.Group();
      bolt.add(box(0.026, 0.024, 0.1, gunChrome, 0.034, 0.032, -0.035));
      bolt.add(box(0.04, 0.015, 0.02, gunSteel, 0.058, 0.034, -0.055));
      g.add(bolt);

      const sightCenterY = addReflexSight(g, 0.075, 0.02, reticleReflexMat, opticTintAmber);
      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.038, -0.074, -0.28], rot: [0.14, 0.22, 1.72], gripCurl: 0.72, indexCurl: 0.62, thumbCurl: 0.18 },
        { pos: [0.042, -0.092, 0.128], rot: [0.18, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.014, -0.82);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.065, 0.036, -0.04);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('saiga_dev', {
        id: 'saiga_dev',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.25, -0.24, -0.44),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.26),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 4. KRNL-249 — Authentic FN M249 SAW Light Machine Gun
    // =========================================================================
    {
      const g = new THREE.Group();

      // Heavy boxy stamped-steel M249 receiver + lower STANAG emergency magwell on left
      g.add(box(0.098, 0.112, 0.42, gunDark, 0, 0.0, 0.0));
      g.add(box(0.032, 0.048, 0.072, gunMid, -0.054, -0.032, -0.095)); // angled STANAG magwell detail

      // Hinged Top Feed Tray Cover (physically pivots open during reload!) + integrated Picatinny rail + optic!
      const feedCover = new THREE.Group();
      feedCover.position.set(0, 0.058, -0.16); // front hinge pivot!
      feedCover.add(box(0.09, 0.034, 0.34, gunMid, 0, 0.014, 0.17));
      // Rear cover release latches
      feedCover.add(box(0.022, 0.018, 0.022, gunSteel, -0.042, 0.018, 0.33));
      feedCover.add(box(0.022, 0.018, 0.022, gunSteel, 0.042, 0.018, 0.33));
      addPicatinnyRail(feedCover, 0.034, 0.02, 0.32, 0.042);
      const sightCenterYRel = addEotechSight(feedCover, 0.04, 0.205, reticleLmgMat, opticTintBlue, 0.07, 0.05);
      const sightCenterY = 0.058 + sightCenterYRel;
      g.add(feedCover);

      // Curved Perforated Upper Barrel Heatshield + Ribbed Lower Polymer Handguard
      const hsArch = cyl(0.046, 0.046, 0.29, gunDark, 0, 0.022, -0.34, Math.PI / 2, 12);
      hsArch.scale.set(1.0, 1.0, 0.68);
      g.add(hsArch);
      for (let i = 0; i < 6; i++) {
        const hz = -0.23 - i * 0.042;
        g.add(cyl(0.008, 0.008, 0.095, gunRubber, 0, 0.032, hz, 0, 8));
        g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      }
      g.add(box(0.084, 0.052, 0.28, gunPolymer, 0, -0.024, -0.34));

      // Iconic Quick-Change Barrel Carrying Handle angled off the top-right!
      const carryHandle = new THREE.Group();
      carryHandle.position.set(0.046, 0.068, -0.26);
      carryHandle.rotation.z = -0.58;
      carryHandle.add(box(0.012, 0.055, 0.016, gunSteel, 0, 0.022, 0.045));
      carryHandle.add(box(0.012, 0.055, 0.016, gunSteel, 0, 0.022, -0.055));
      carryHandle.add(cyl(0.014, 0.014, 0.125, gunPolymer, 0, 0.052, -0.005));
      g.add(carryHandle);

      // Heavy Fluted Quick-Change Barrel (thermal-glowing steel on long bursts!), Gas Regulator Block & Birdcage Flash Hider
      const m249HeatMat = this.addMat(
        new THREE.MeshStandardMaterial({
          color: 0x8998aa,
          roughness: 0.26,
          metalness: 0.9,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 2.2,
          envMapIntensity: 1.4,
        })
      );
      g.add(cyl(0.019, 0.023, 0.52, m249HeatMat, 0, 0.022, -0.5));
      g.add(box(0.016, 0.026, 0.042, gunSteel, -0.048, 0.036, -0.18)); // quick-change barrel lock lever
      g.add(cyl(0.015, 0.015, 0.22, gunDark, 0, -0.016, -0.52)); // under-barrel gas cylinder
      g.add(box(0.03, 0.056, 0.038, gunDark, 0, 0.012, -0.57)); // gas regulator block
      g.add(cyl(0.024, 0.022, 0.088, gunDark, 0, 0.022, -0.76)); // birdcage flash hider
      for (let s = 0; s < 3; s++) {
        g.add(box(0.05, 0.008, 0.038, gunRubber, 0, 0.022, -0.76));
        g.children[g.children.length - 1].rotation.z = (s * Math.PI) / 3;
      }

      // Stowed Dual Steel Bipod Legs with Clawed Feet along lower handguard channels
      for (const sx of [-0.054, 0.054]) {
        g.add(cyl(0.01, 0.01, 0.31, gunSteel, sx, -0.045, -0.4));
        g.add(box(0.024, 0.024, 0.036, gunDark, sx, -0.045, -0.24));
      }

      // 200-Round Olive SAW Hard Box Magazine + Detailed Linked 5.56mm Brass Ammo Belt!
      const mag = new THREE.Group();
      mag.position.set(-0.022, -0.135, -0.08);
      mag.add(box(0.148, 0.148, 0.136, gunOlive, 0, 0, 0));
      mag.add(box(0.154, 0.022, 0.142, gunDark, 0, 0.068, 0));
      // Ribbing & locking latch on ammo box
      mag.add(box(0.152, 0.016, 0.024, gunMid, 0, -0.01, 0.068));
      g.add(mag);

      // Gleaming linked 5.56mm brass belt curving up into the left feed tray!
      const belt = new THREE.Group();
      belt.position.set(-0.062, -0.052, -0.08);
      for (let c = 0; c < 7; c++) {
        const t = c / 6;
        const cx = -0.018 + t * 0.036;
        const cy = t * 0.108;
        const cart = new THREE.Group();
        cart.position.set(cx, cy, 0);
        cart.rotation.z = 0.65 - t * 0.45;
        // Brass case + copper bullet tip + dark M27 metal disintegrating link!
        cart.add(cyl(0.0055, 0.0055, 0.042, brassMat, 0, 0, 0.006, Math.PI / 2, 8));
        cart.add(cyl(0.0018, 0.0052, 0.018, copperMat, 0, 0, -0.022, Math.PI / 2, 8));
        cart.add(box(0.014, 0.013, 0.016, gunDark, 0, 0, 0.002));
        belt.add(cart);
      }
      g.add(belt);

      // M249 PIP heavy polymer buttstock with hinged shoulder wire
      g.add(box(0.062, 0.098, 0.24, gunPolymer, 0, -0.01, 0.31));
      g.add(box(0.066, 0.11, 0.026, gunRubber, 0, -0.014, 0.43));

      // Reciprocating right-side M249 charging handle
      const bolt = new THREE.Group();
      bolt.add(box(0.042, 0.02, 0.032, gunSteel, 0.062, 0.014, -0.02));
      bolt.add(cyl(0.011, 0.011, 0.032, gunRubber, 0.082, 0.014, -0.02, 0, 8));
      g.add(bolt);

      g.add(box(0.008, 0.012, 0.072, glowGreen, -0.052, 0.038, 0.04));

      const grip = box(0.048, 0.122, 0.058, gunPolymer, 0, -0.1, 0.14);
      grip.rotation.x = 0.26;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.048, 0.085);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.046, -0.072, -0.325], rot: [0.08, 0.16, 2.32], gripCurl: 0.6, indexCurl: 0.52, thumbCurl: 0.16 },
        { pos: [0.044, -0.098, 0.164], rot: [0.18, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.022, -0.82);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.082, 0.022, -0.04);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('m249_krnl', {
        id: 'm249_krnl',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: feedCover,
        beltMesh: belt,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.26, -0.25, -0.45),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.33),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: belt.position.clone(),
        heatMat: m249HeatMat,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 4B. PKM-SYS 7.62 — Authentic Soviet PKM 7.62×54mmR General-Purpose Machine Gun
    // =========================================================================
    {
      const g = new THREE.Group();

      g.add(box(0.092, 0.106, 0.44, gunDark, 0, 0.0, 0.0));
      const feedCover = new THREE.Group();
      feedCover.position.set(0, 0.055, -0.17);
      feedCover.add(box(0.084, 0.032, 0.36, gunMid, 0, 0.014, 0.18));
      for (let r = 0; r < 3; r++) {
        feedCover.add(box(0.088, 0.008, 0.018, gunDark, 0, 0.031, 0.08 + r * 0.09));
      }
      addPicatinnyRail(feedCover, 0.034, 0.04, 0.32, 0.04);
      const sightCenterYRel = addEotechSight(feedCover, 0.04, 0.21, reticleLmgMat, opticTintBlue, 0.07, 0.05);
      const sightCenterY = 0.055 + sightCenterYRel;
      g.add(feedCover);

      const pkmHeatMat = this.addMat(
        new THREE.MeshStandardMaterial({
          color: 0x8998aa,
          roughness: 0.26,
          metalness: 0.9,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 2.2,
          envMapIntensity: 1.4,
        })
      );
      g.add(cyl(0.021, 0.026, 0.62, pkmHeatMat, 0, 0.026, -0.52));
      g.add(cyl(0.018, 0.018, 0.34, gunDark, 0, -0.022, -0.39));
      g.add(box(0.034, 0.068, 0.042, gunDark, 0, 0.004, -0.55));
      g.add(cyl(0.029, 0.018, 0.115, gunDark, 0, 0.026, -0.84));
      // Classic PKM rear tangent sight block with windage drum!
      g.add(box(0.042, 0.024, 0.048, gunDark, 0, 0.068, -0.18));
      g.add(cyl(0.01, 0.01, 0.052, gunSteel, 0, 0.072, -0.18, 0, 8));
      g.children[g.children.length - 1].rotation.z = Math.PI / 2;

      const carry = new THREE.Group();
      carry.position.set(-0.048, 0.065, -0.29);
      carry.rotation.z = 0.56;
      carry.add(box(0.012, 0.055, 0.016, gunSteel, 0, 0.022, 0.045));
      carry.add(box(0.012, 0.055, 0.016, gunSteel, 0, 0.022, -0.055));
      carry.add(cyl(0.015, 0.015, 0.125, gunWood, 0, 0.054, -0.005));
      g.add(carry);

      for (const sx of [-0.046, 0.046]) {
        g.add(cyl(0.011, 0.011, 0.32, gunDark, sx, -0.048, -0.42));
      }

      // Iconic Hollowed Laminated Wood Skeleton PKM Buttstock + Bakelite Pistol Grip!
      g.add(box(0.052, 0.034, 0.25, gunWood, 0, 0.018, 0.32));
      g.add(box(0.048, 0.028, 0.24, gunWood, 0, -0.056, 0.32));
      g.add(box(0.054, 0.11, 0.028, gunRubber, 0, -0.018, 0.445));
      const grip = box(0.044, 0.12, 0.056, gunBakelite, 0, -0.1, 0.145);
      grip.rotation.x = 0.28;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.048, 0.088);

      const mag = new THREE.Group();
      mag.position.set(0.015, -0.14, -0.085);
      mag.add(box(0.158, 0.155, 0.142, gunOlive, 0, 0, 0));
      mag.add(box(0.164, 0.022, 0.148, gunDark, 0, 0.072, 0));
      mag.add(box(0.162, 0.014, 0.146, gunMid, 0, -0.01, 0));
      g.add(mag);

      const belt = new THREE.Group();
      belt.position.set(0.068, -0.05, -0.085);
      for (let c = 0; c < 7; c++) {
        const t = c / 6;
        const cart = new THREE.Group();
        cart.position.set(0.016 - t * 0.034, t * 0.105, 0);
        cart.rotation.z = -0.62 + t * 0.42;
        cart.add(cyl(0.0065, 0.0065, 0.05, brassMat, 0, 0, 0.006, Math.PI / 2, 8));
        cart.add(cyl(0.002, 0.006, 0.022, copperMat, 0, 0, -0.026, Math.PI / 2, 8));
        cart.add(box(0.016, 0.014, 0.018, gunDark, 0, 0, 0.002));
        belt.add(cart);
      }
      g.add(belt);

      const bolt = new THREE.Group();
      bolt.add(box(0.044, 0.02, 0.032, gunSteel, 0.062, 0.014, 0.0));
      bolt.add(cyl(0.011, 0.011, 0.032, gunBakelite, 0.082, 0.014, 0.0, 0, 8));
      g.add(bolt);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.044, -0.068, -0.31], rot: [0.08, 0.16, 2.32], gripCurl: 0.6, indexCurl: 0.52, thumbCurl: 0.16 },
        { pos: [0.044, -0.098, 0.168], rot: [0.18, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.026, -0.92);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(-0.075, 0.024, -0.04);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('pkm_sys', {
        id: 'pkm_sys',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: feedCover,
        beltMesh: belt,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.26, -0.25, -0.46),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.34),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: belt.position.clone(),
        heatMat: pkmHeatMat,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 4C. VSS-SSH 9×39 — Authentic VSS Vintorez Integrally Suppressed DMR
    // =========================================================================
    {
      const g = new THREE.Group();

      g.add(box(0.056, 0.074, 0.3, gunDark, 0, -0.002, 0.02));
      g.add(box(0.048, 0.022, 0.27, gunMid, 0, 0.042, 0.03));
      g.add(box(0.012, 0.024, 0.088, gunRubber, 0.026, 0.028, -0.01));
      g.add(box(0.012, 0.046, 0.12, gunDark, -0.035, 0.022, 0.03));

      g.add(box(0.058, 0.046, 0.14, gunPolymer, 0, -0.012, -0.19));
      g.add(box(0.012, 0.018, 0.036, gunSteel, -0.034, -0.008, -0.135)); // suppressor QD locking button
      g.add(box(0.009, 0.014, 0.056, gunSteel, -0.042, 0.022, 0.03)); // PSO dovetail clamp lever
      g.add(cyl(0.025, 0.025, 0.56, gunDark, 0, 0.018, -0.41, Math.PI / 2, 16));
      for (let i = 0; i < 6; i++) {
        const pz = -0.34 - i * 0.048;
        g.add(cyl(0.004, 0.004, 0.054, gunRubber, 0, 0.018, pz, 0, 6));
        g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      }
      g.add(cyl(0.027, 0.027, 0.022, gunMid, 0, 0.018, -0.64, Math.PI / 2, 14));
      g.add(box(0.014, 0.034, 0.016, gunDark, 0, 0.044, -0.64));

      // Iconic Skeletonized Laminated Russian Wood Thumbhole Buttstock!
      g.add(box(0.044, 0.038, 0.25, gunWood, 0, 0.008, 0.28));
      g.add(box(0.042, 0.026, 0.21, gunWood, 0, -0.074, 0.27));
      g.add(box(0.046, 0.112, 0.026, gunRubber, 0, -0.032, 0.4));
      const grip = box(0.038, 0.112, 0.052, gunWood, 0, -0.074, 0.135);
      grip.rotation.x = 0.28;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.038, 0.075);

      const mag = new THREE.Group();
      mag.position.set(0, -0.038, -0.068);
      const magBody = box(0.036, 0.195, 0.064, gunPolymer, 0, -0.095, -0.012);
      magBody.rotation.x = -0.14;
      for (let r = 0; r < 4; r++) {
        const rib = box(0.04, 0.01, 0.066, gunMid, 0, -0.04 - r * 0.04, -0.005 - r * 0.006);
        rib.rotation.x = -0.14;
        mag.add(rib);
      }
      mag.add(magBody);
      g.add(mag);

      const bolt = new THREE.Group();
      bolt.add(box(0.022, 0.018, 0.085, gunChrome, 0.026, 0.028, -0.01));
      bolt.add(box(0.032, 0.013, 0.016, gunSteel, 0.046, 0.03, -0.025));
      g.add(bolt);

      addPicatinnyRail(g, 0.058, -0.06, 0.12, 0.032);
      const sightCenterY = addEotechSight(g, 0.064, 0.03, reticleHoloMat, opticTintBlue, 0.066, 0.05);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.036, -0.056, -0.22], rot: [0.08, 0.16, 2.28], gripCurl: 0.62, indexCurl: 0.56, thumbCurl: 0.16 },
        { pos: [0.038, -0.082, 0.155], rot: [0.18, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.26 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.018, -0.71);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.056, 0.032, -0.015);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('vss_ssh', {
        id: 'vss_ssh',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.24, -0.22, -0.43),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.24),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 5. AWP-ICE .338 — Authentic Accuracy International AWM / L115A3 Sniper Rifle
    // =========================================================================
    {
      const g = new THREE.Group();

      // Iconic AI Arctic Warfare Thumbhole Polymer Chassis bolted onto aluminum internal backbone!
      g.add(box(0.062, 0.066, 0.44, gunArctic, 0, -0.01, -0.15)); // flat-bottomed forend & mid chassis
      g.add(box(0.066, 0.018, 0.46, gunDark, 0, 0.026, -0.13)); // dark aluminum AI internal backbone strip
      // Recessed side chassis bolts
      for (const bz of [-0.3, -0.16, -0.02, 0.12]) {
        g.add(cyl(0.0045, 0.0045, 0.066, gunSteel, 0, -0.012, bz, 0, 8));
        g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      }
      // Signature thumbhole buttstock (upper comb bridge + lower strut + buttpad spacers + monopod!)
      g.add(box(0.052, 0.046, 0.25, gunArctic, 0, 0.012, 0.205)); // upper stock bridge
      g.add(box(0.048, 0.028, 0.2, gunArctic, 0, -0.072, 0.215)); // lower thumbhole bar
      g.add(box(0.05, 0.11, 0.028, gunArctic, 0, -0.028, 0.32)); // rear butt frame
      g.add(box(0.054, 0.116, 0.016, gunMid, 0, -0.028, 0.342)); // LOP spacer
      g.add(box(0.056, 0.118, 0.028, gunRubber, 0, -0.028, 0.364)); // recoil buttpad
      // Vertically adjustable cheekpiece with dual adjustment thumbwheels
      g.add(box(0.058, 0.028, 0.145, gunPolymer, 0, 0.048, 0.215));
      g.add(cyl(0.009, 0.009, 0.064, gunSteel, 0, 0.026, 0.185, 0, 8));
      g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      g.add(cyl(0.009, 0.009, 0.064, gunSteel, 0, 0.026, 0.245, 0, 8));
      g.children[g.children.length - 1].rotation.z = Math.PI / 2;
      // Rear monopod spike tucked under buttstock
      g.add(cyl(0.008, 0.006, 0.055, gunDark, 0, -0.1, 0.295, 0, 8));
      // Ergonomic vertical thumbhole pistol grip
      const grip = box(0.044, 0.11, 0.052, gunPolymer, 0, -0.078, 0.112);
      grip.rotation.x = 0.22;
      g.add(grip);

      // Flat-bottomed octagonal steel AI receiver + 20 MOA top Picatinny rail
      g.add(box(0.048, 0.042, 0.24, gunDark, 0, 0.036, -0.03));
      g.add(box(0.012, 0.026, 0.088, gunRubber, 0.024, 0.038, -0.02)); // ejection port
      addPicatinnyRail(g, 0.058, -0.24, 0.08, 0.032);

      // Heavy Free-Floating Fluted Stainless Match Barrel (.338 Lapua) + Dual-Chamber Angled Muzzle Brake!
      g.add(cyl(0.021, 0.0165, 0.68, gunSteel, 0, 0.034, -0.54, Math.PI / 2, 16));
      // Longitudinal fluting grooves machined along the match barrel
      for (let f = 0; f < 4; f++) {
        const ang = (f * Math.PI) / 2 + Math.PI / 4;
        g.add(
          box(
            0.005,
            0.005,
            0.44,
            gunDark,
            Math.cos(ang) * 0.018,
            0.034 + Math.sin(ang) * 0.018,
            -0.54
          )
        );
      }
      // Massive dual-chamber angled-baffle .338 sniper muzzle brake
      g.add(box(0.058, 0.042, 0.105, gunDark, 0, 0.034, -0.9));
      for (const bz of [-0.875, -0.92]) {
        const baffle = box(0.064, 0.024, 0.016, gunRubber, 0, 0.034, bz);
        baffle.rotation.y = 0.22;
        g.add(baffle);
      }

      // Folded AI/Harris Tactical Bipod mounted on forend spigot
      g.add(box(0.034, 0.024, 0.042, gunDark, 0, -0.045, -0.355));
      for (const sx of [-0.042, 0.042]) {
        g.add(cyl(0.0095, 0.0095, 0.25, gunDark, sx, -0.046, -0.25));
        g.add(cyl(0.012, 0.012, 0.022, gunRubber, sx, -0.046, -0.125));
      }

      // Detachable single-stack steel 5-round .338 box magazine
      const mag = new THREE.Group();
      mag.position.set(0, -0.088, -0.068);
      mag.add(box(0.038, 0.112, 0.094, gunDark, 0, 0, 0));
      mag.add(box(0.044, 0.014, 0.1, gunSteel, 0, -0.058, 0));
      g.add(mag);
      const triggerMesh = addTriggerAssembly(g, -0.042, 0.065);

      // Oversized Spiral-Fluted Magnum Bolt-Action Handle Group (60° lift + slide back!)
      const bolt = new THREE.Group();
      bolt.position.set(0.024, 0.036, 0.058);
      bolt.add(cyl(0.012, 0.012, 0.095, gunChrome, -0.022, 0, -0.018, Math.PI / 2, 10));
      // Swept-back bolt handle + oversized textured tactical bolt knob
      const handleArm = box(0.052, 0.013, 0.016, gunSteel, 0.02, -0.008, 0.008);
      handleArm.rotation.z = -0.38;
      handleArm.rotation.y = -0.25;
      bolt.add(handleArm);
      const knob = new THREE.Mesh(this.addGeo(new THREE.SphereGeometry(0.0175, 12, 10)), gunPolymer);
      knob.position.set(0.048, -0.02, 0.016);
      bolt.add(knob);
      g.add(bolt);

      // Precision Schmidt & Bender PM II 5-25x56 Style 34mm Tactical Riflescope (zeroed at sightCenterY!)
      const sightCenterY = 0.118;
      // Heavy one-piece Spuhr-style cantilever mount + twin scope rings
      g.add(box(0.036, 0.016, 0.22, gunDark, 0, 0.068, -0.06));
      for (const rz of [0.025, -0.145]) {
        g.add(box(0.038, 0.046, 0.028, gunDark, 0, 0.092, rz));
        const ring = new THREE.Mesh(this.addGeo(new THREE.TorusGeometry(0.026, 0.006, 8, 18)), gunMid);
        ring.position.set(0, sightCenterY, rz);
        g.add(ring);
      }
      // 34mm main tube + flared 56mm objective bell + sunshade collar
      g.add(cyl(0.023, 0.023, 0.34, gunDark, 0, sightCenterY, -0.06));
      g.add(cyl(0.023, 0.037, 0.095, gunDark, 0, sightCenterY, -0.255));
      g.add(cyl(0.037, 0.038, 0.08, gunMid, 0, sightCenterY, -0.335));
      // Flared eyepiece bell + magnification throw-lever ring + anti-reflective sapphire lens
      g.add(cyl(0.033, 0.023, 0.09, gunDark, 0, sightCenterY, 0.14));
      g.add(cyl(0.036, 0.036, 0.022, gunPolymer, 0, sightCenterY, 0.095));
      g.add(box(0.008, 0.024, 0.008, gunSteel, 0.034, sightCenterY + 0.012, 0.095)); // magnification throw lever!
      g.add(cyl(0.029, 0.029, 0.008, scopeLensMat, 0, sightCenterY, 0.185));
      // Tall tactical knurled Elevation (top), Windage (right) & Parallax (left) turrets
      g.add(cyl(0.016, 0.016, 0.034, gunMid, 0, sightCenterY + 0.034, -0.06, 0, 12));
      g.add(cyl(0.017, 0.017, 0.008, gunSteel, 0, sightCenterY + 0.048, -0.06, 0, 12));
      const windage = cyl(0.014, 0.014, 0.026, gunMid, 0.032, sightCenterY, -0.06, 0, 12);
      windage.rotation.z = Math.PI / 2;
      const parallax = cyl(0.014, 0.014, 0.026, gunMid, -0.032, sightCenterY, -0.06, 0, 12);
      parallax.rotation.z = Math.PI / 2;
      g.add(windage, parallax);
      // Long-range Sniper Bubble Anti-Cant Level mounted on rear scope ring!
      g.add(box(0.026, 0.01, 0.012, gunDark, -0.034, sightCenterY - 0.002, 0.025));
      g.add(box(0.016, 0.005, 0.008, glowGreen, -0.034, sightCenterY - 0.001, 0.029));

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.038, -0.064, -0.275], rot: [0.08, 0.15, 2.34], gripCurl: 0.56, indexCurl: 0.48, thumbCurl: 0.14 },
        { pos: [0.04, -0.08, 0.136], rot: [0.16, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.28 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.034, -0.96);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.06, 0.044, 0.015);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('awp_ice', {
        id: 'awp_ice',
        group: g,
        magMesh: mag,
        boltMesh: bolt,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.25, -0.23, -0.45),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.22),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: bolt.position.clone(),
        baseBoltRot: bolt.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'bolt',
      });
    }

    // =========================================================================
    // 6. P99-SUDO — Authentic Walther P99 Tactical Sidearm
    // =========================================================================
    {
      const g = new THREE.Group();
      const sightCenterY = 0.064;

      // Sculpted beveled steel Walther P99 slide with Gen-2 wide angled rear serrations + decocker!
      const slide = new THREE.Group();
      // Chamfered slide profile (lower body + beveled upper deck)
      slide.add(box(0.042, 0.036, 0.248, gunMid, 0, 0.024, -0.04));
      slide.add(box(0.034, 0.014, 0.242, gunMid, 0, 0.045, -0.04));
      // Recessed ejection port revealing brushed steel barrel hood & red loaded-chamber indicator!
      slide.add(box(0.032, 0.016, 0.056, gunChrome, 0.004, 0.045, -0.048));
      slide.add(box(0.008, 0.005, 0.016, glowRed, 0.022, 0.038, -0.022));
      // Iconic top-left flush Walther decocking button + rear cocked-striker status pin
      slide.add(box(0.014, 0.006, 0.02, gunDark, -0.01, 0.052, 0.032));
      slide.add(cyl(0.0035, 0.0035, 0.008, glowRed, 0, 0.032, 0.086));
      // Wide angled Gen-2 Walther rear & front cocking serrations
      for (let i = 0; i < 6; i++) {
        const ser = box(0.045, 0.028, 0.006, gunDark, 0, 0.025, 0.014 + i * 0.0115);
        ser.rotation.x = 0.18;
        slide.add(ser);
      }
      for (let i = 0; i < 3; i++) {
        const fser = box(0.044, 0.024, 0.005, gunDark, 0, 0.024, -0.132 + i * 0.011);
        fser.rotation.x = 0.18;
        slide.add(fser);
      }
      // Match-grade U-notch rear tritium sights (level at y = sightCenterY!)
      slide.add(box(0.011, 0.016, 0.016, gunDark, -0.0135, 0.059, 0.072));
      slide.add(box(0.011, 0.016, 0.016, gunDark, 0.0135, 0.059, 0.072));
      slide.add(box(0.0052, 0.0052, 0.005, glowCyan, -0.013, sightCenterY, 0.08));
      slide.add(box(0.0052, 0.0052, 0.005, glowCyan, 0.013, sightCenterY, 0.08));
      // High-contrast Amber tritium front post aligned perfectly at y = sightCenterY!
      slide.add(box(0.007, 0.016, 0.016, gunDark, 0, 0.059, -0.156));
      slide.add(box(0.0052, 0.006, 0.006, glowAmber, 0, sightCenterY, -0.148));
      g.add(slide);

      // Contoured Walther P99 Polymer Frame + Signature Curved Trigger Guard + Ambi Paddle Mag Release!
      g.add(box(0.039, 0.028, 0.236, gunPolymer, 0, -0.006, -0.035));
      // Threaded tactical barrel + knurled thread protector
      g.add(cyl(0.01, 0.01, 0.044, gunSteel, 0, 0.026, -0.175));
      g.add(cyl(0.012, 0.012, 0.018, gunDark, 0, 0.026, -0.188));
      // Compact under-barrel SureFire/TLR tactical light/laser module
      g.add(box(0.034, 0.024, 0.076, gunDark, 0, -0.031, -0.105));
      g.add(cyl(0.011, 0.011, 0.012, glowCyan, 0, -0.031, -0.145));

      // Ergonomic 110° Walther Grip with molded finger grooves & interchangeable palm-swell backstrap
      g.add(cyl(0.0055, 0.0055, 0.018, gunChrome, 0, 0.004, -0.162)); // exposed steel recoil guide rod tip
      const grip = box(0.036, 0.122, 0.052, gunPolymer, 0, -0.068, 0.052);
      grip.rotation.x = 0.27;
      g.add(grip);
      for (let fg = 0; fg < 3; fg++) {
        const ridge = box(0.037, 0.008, 0.012, gunRubber, 0, -0.046 - fg * 0.024, 0.024 + fg * 0.007);
        ridge.rotation.x = 0.27;
        g.add(ridge);
      }
      // Palm-swell backstrap contour
      const backstrap = box(0.032, 0.1, 0.018, gunRubber, 0, -0.065, 0.082);
      backstrap.rotation.x = 0.27;
      g.add(backstrap);
      // Integrated ambidextrous Walther paddle magazine release along trigger guard root!
      g.add(box(0.044, 0.011, 0.028, gunSteel, 0, -0.036, 0.022));
      const triggerMesh = addTriggerAssembly(g, -0.018, -0.012);

      // Steel 15-round magazine with extended tactical basepad
      const mag = new THREE.Group();
      mag.position.set(0, -0.08, 0.056);
      const magCore = box(0.028, 0.114, 0.041, gunSteel, 0, 0, 0);
      magCore.rotation.x = 0.27;
      const magPad = box(0.036, 0.016, 0.052, gunDark, 0, -0.058, 0.016);
      magPad.rotation.x = 0.27;
      mag.add(magCore, magPad);
      g.add(mag);

      // Two-handed tactical thumbs-forward pistol grip!
      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.034, -0.074, 0.058], rot: [0.2, 0.24, 1.58], gripCurl: 0.74, indexCurl: 0.66, thumbCurl: 0.12 },
        { pos: [0.036, -0.072, 0.074], rot: [0.2, -0.08, -1.42], gripCurl: 0.74, indexCurl: 0.24, thumbCurl: 0.18 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.026, -0.22);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.046, 0.036, -0.025);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('p99_tux', {
        id: 'p99_tux',
        group: g,
        magMesh: mag,
        boltMesh: slide,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.2, -0.2, -0.35),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.24),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: slide.position.clone(),
        baseBoltRot: slide.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // 6B. DEAGLE .50 — Authentic Desert Eagle .50 AE Heavy Brushed-Chrome Hand Cannon!
    // =========================================================================
    {
      const g = new THREE.Group();
      const sightCenterY = 0.072;

      g.add(box(0.044, 0.046, 0.165, gunChrome, 0, 0.026, -0.145));
      g.add(box(0.036, 0.012, 0.158, gunSteel, 0, 0.052, -0.145));
      for (let s = 0; s < 3; s++) {
        g.add(box(0.038, 0.006, 0.012, gunDark, 0, 0.057, -0.095 - s * 0.042));
      }
      g.add(cyl(0.012, 0.012, 0.022, gunRubber, 0, 0.034, -0.228));
      g.add(cyl(0.013, 0.013, 0.16, gunSteel, 0, 0.0, -0.14));

      const slide = new THREE.Group();
      slide.add(box(0.048, 0.048, 0.155, gunChrome, 0, 0.028, 0.015));
      for (let i = 0; i < 6; i++) {
        slide.add(box(0.051, 0.034, 0.0055, gunDark, 0, 0.028, 0.032 + i * 0.0105));
      }
      slide.add(box(0.056, 0.014, 0.022, gunDark, 0, 0.038, 0.068));
      slide.add(box(0.012, 0.016, 0.016, gunDark, -0.014, 0.064, 0.078));
      slide.add(box(0.012, 0.016, 0.016, gunDark, 0.014, 0.064, 0.078));
      slide.add(box(0.0055, 0.0055, 0.005, glowAmber, -0.014, sightCenterY, 0.086));
      slide.add(box(0.0055, 0.0055, 0.005, glowAmber, 0.014, sightCenterY, 0.086));
      g.add(slide);

      g.add(box(0.008, 0.018, 0.022, gunDark, 0, 0.065, -0.214));
      g.add(box(0.006, 0.0065, 0.006, glowRed, 0, sightCenterY, -0.203));

      g.add(box(0.044, 0.03, 0.28, gunSteel, 0, -0.008, -0.06));
      const grip = box(0.044, 0.132, 0.064, gunRubber, 0, -0.076, 0.052);
      grip.rotation.x = 0.24;
      g.add(grip);
      const triggerMesh = addTriggerAssembly(g, -0.022, -0.018);

      // Iconic Exposed Skeletonized Desert Eagle Hammer (physically snaps back when firing!)
      const hammerPivot = new THREE.Group();
      hammerPivot.position.set(0, 0.018, 0.09);
      const hammerSpur = box(0.012, 0.026, 0.018, gunSteel, 0, 0.012, 0.006);
      hammerSpur.rotation.x = -0.32;
      hammerPivot.add(hammerSpur);
      g.add(hammerPivot);
      // Exposed twin-lug rotating bolt face visible inside the massive ejection port!
      g.add(cyl(0.014, 0.014, 0.042, gunSteel, 0.008, 0.032, -0.042, Math.PI / 2, 10));

      const mag = new THREE.Group();
      mag.position.set(0, -0.088, 0.056);
      const magCore = box(0.034, 0.124, 0.052, gunSteel, 0, 0, 0);
      magCore.rotation.x = 0.24;
      const magPad = box(0.042, 0.016, 0.062, gunDark, 0, -0.062, 0.015);
      magPad.rotation.x = 0.24;
      mag.add(magCore, magPad);
      g.add(mag);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.038, -0.082, 0.042], rot: [0.2, 0.24, 1.58], gripCurl: 0.72, indexCurl: 0.64, thumbCurl: 0.12 },
        { pos: [0.04, -0.08, 0.078], rot: [0.2, -0.08, -1.42], gripCurl: 0.72, indexCurl: 0.24, thumbCurl: 0.18 }
      );

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.034, -0.25);
      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.052, 0.04, -0.02);
      g.add(muzzleAnchor, ejectAnchor);

      this.rigs.set('deagle_rm', {
        id: 'deagle_rm',
        group: g,
        magMesh: mag,
        boltMesh: slide,
        feedCoverMesh: null,
        beltMesh: null,
        triggerMesh,
        hammerMesh: hammerPivot,
        leftArm,
        rightArm,
        muzzleAnchor,
        ejectAnchor,
        hipPos: new THREE.Vector3(0.21, -0.21, -0.37),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.31),
        sightCenterY,
        baseMagPos: mag.position.clone(),
        baseMagRot: mag.rotation.clone(),
        baseBoltPos: slide.position.clone(),
        baseBoltRot: slide.rotation.clone(),
        baseBeltPos: null,
        cycleStyle: 'blowback',
      });
    }

    // =========================================================================
    // UNIQUE CLASS SLOT 3 WEAPON/TOOL VIEWMODELS (5 HIGH-DETAIL 3D MODELS!)
    // =========================================================================
    const carbonTex = this.addTex(makeProceduralDataTexture('carbon', 128));
    const c4WrapTex = this.addTex(makeProceduralDataTexture('c4wrap', 128));

    const carbonPlateMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8e2ee,
        map: carbonTex,
        roughness: 0.28,
        metalness: 0.42,
        envMapIntensity: 1.3,
      })
    );
    const c4BrickMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: c4WrapTex,
        roughness: 0.78,
        metalness: 0.04,
      })
    );
    const hazardMat = this.addMat(
      new THREE.MeshStandardMaterial({ map: textures.hazardStripe, roughness: 0.62, metalness: 0.14 })
    );
    const medicWhite = this.addMat(
      new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.36, metalness: 0.08, envMapIntensity: 1.0 })
    );
    const medicTrimMat = this.addMat(
      new THREE.MeshStandardMaterial({ color: 0xcbd8e6, roughness: 0.28, metalness: 0.42, envMapIntensity: 1.15 })
    );
    const medicRed = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xef233c,
        emissive: new THREE.Color(0xef233c),
        emissiveIntensity: 0.85,
        roughness: 0.3,
      })
    );
    const biogelMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: new THREE.Color(0x10b981),
        emissiveIntensity: 1.35,
        roughness: 0.12,
        metalness: 0.08,
        transparent: true,
        opacity: 0.86,
      })
    );
    const shieldGlassMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0x4ca6eb,
        roughness: 0.06,
        metalness: 0.22,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        envMapIntensity: 1.75,
      })
    );
    const shieldCrackMat = this.addMat(
      new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    const bladeEdgeMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xd8b4fe,
        emissive: new THREE.Color(0xc084fc),
        emissiveIntensity: 1.85,
        roughness: 0.15,
        metalness: 0.5,
      })
    );
    const bladeSatinMat = this.addMat(
      new THREE.MeshStandardMaterial({
        color: 0xdbe6f2,
        map: metalTex,
        roughness: 0.16,
        metalness: 0.94,
        envMapIntensity: 1.6,
      })
    );
    const wireOrangeMat = this.addMat(
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.52, metalness: 0.08 })
    );

    // -------------------------------------------------------------------------
    // SLOT 3A: ASSAULT — SHIELD-OS Ballistic Riot Shield
    // Multi-plane beveled carbon-titanium shell, angled flank skirts, recessed
    // laminated viewport with etched brackets & hit-spark flash, twin high-lumen
    // top LED strobes, 12 recessed bolts, rear EVA pad & OLED brace status bar!
    // -------------------------------------------------------------------------
    {
      const g = new THREE.Group();
      const shieldBody = new THREE.Group();
      shieldBody.position.set(-0.07, -0.025, -0.19);
      shieldBody.rotation.set(0.03, 0.19, 0.02);

      // Lower central carbon-titanium armor slab + angled bottom deflector skirt
      shieldBody.add(box(0.36, 0.34, 0.026, carbonPlateMat, 0, -0.145, 0));
      const lowerSkirt = box(0.34, 0.07, 0.024, gunDark, 0, -0.335, 0.012);
      lowerSkirt.rotation.x = 0.28;
      shieldBody.add(lowerSkirt);

      // Swept angled ballistic side wings (wrap inward slightly toward operator for realistic shield silhouette!)
      for (const side of [-1, 1] as const) {
        const wing = new THREE.Group();
        wing.position.set(side * 0.195, -0.06, 0.022);
        wing.rotation.y = -side * 0.34;
        wing.add(box(0.062, 0.52, 0.022, gunDark, 0, 0, 0));
        wing.add(box(0.018, 0.52, 0.026, gunSteel, side * 0.026, 0, -0.002));
        // Side armor bolts
        for (const by of [-0.2, -0.05, 0.1, 0.2]) {
          wing.add(cyl(0.006, 0.006, 0.028, gunChrome, 0, by, 0, Math.PI / 2, 6));
        }
        shieldBody.add(wing);
      }

      // Upper armored brow bar + beveled crown + hazard chevron stencil trim
      shieldBody.add(box(0.38, 0.072, 0.028, carbonPlateMat, 0, 0.172, 0));
      const crown = box(0.35, 0.026, 0.03, gunMid, 0, 0.214, 0.005);
      crown.rotation.x = -0.26;
      shieldBody.add(crown);
      shieldBody.add(box(0.32, 0.018, 0.005, hazardMat, 0, 0.142, -0.015));

      // Viewport armored pillars + machined steel recessed inner frame bezel
      shieldBody.add(box(0.068, 0.128, 0.028, gunMid, -0.156, 0.075, 0));
      shieldBody.add(box(0.068, 0.128, 0.028, gunMid, 0.156, 0.075, 0));
      shieldBody.add(box(0.26, 0.014, 0.034, gunSteel, 0, 0.136, -0.002));
      shieldBody.add(box(0.26, 0.016, 0.036, gunSteel, 0, 0.014, -0.002));
      shieldBody.add(box(0.014, 0.118, 0.034, gunSteel, -0.123, 0.075, -0.002));
      shieldBody.add(box(0.014, 0.118, 0.034, gunSteel, 0.123, 0.075, -0.002));
      // 8 perimeter viewport frame bolts
      for (const bx of [-0.142, -0.07, 0.07, 0.142]) {
        shieldBody.add(cyl(0.0055, 0.0055, 0.032, gunChrome, bx, 0.165, 0, Math.PI / 2, 6));
        shieldBody.add(cyl(0.0055, 0.0055, 0.032, gunChrome, bx, -0.008, 0, Math.PI / 2, 6));
      }

      // Laminated tinted ballistic glass + subtle etched holographic corner brackets
      shieldBody.add(box(0.236, 0.112, 0.016, shieldGlassMat, 0, 0.075, 0));
      // Subtle cyan corner bracket etchings inside glass
      for (const sx of [-1, 1] as const) {
        shieldBody.add(box(0.024, 0.003, 0.002, glowCyan, sx * 0.088, 0.116, 0.009));
        shieldBody.add(box(0.003, 0.02, 0.002, glowCyan, sx * 0.098, 0.107, 0.009));
        shieldBody.add(box(0.024, 0.003, 0.002, glowCyan, sx * 0.088, 0.034, 0.009));
        shieldBody.add(box(0.003, 0.02, 0.002, glowCyan, sx * 0.098, 0.043, 0.009));
      }

      // Dynamic bullet-impact glass spark/crack flash overlay (hidden until blocking fire!)
      const shieldHitFlash = new THREE.Group();
      shieldHitFlash.position.set(0, 0.075, 0.01);
      for (let k = 0; k < 5; k++) {
        const ray = box(0.095, 0.0045, 0.002, shieldCrackMat, 0, 0, 0);
        ray.rotation.z = (k / 5) * Math.PI + 0.25;
        shieldHitFlash.add(ray);
      }
      const impactCore = new THREE.Mesh(this.addGeo(new THREE.RingGeometry(0.014, 0.028, 12)), shieldCrackMat);
      shieldHitFlash.add(impactCore);
      shieldHitFlash.visible = false;
      shieldBody.add(shieldHitFlash);

      // Twin armored high-lumen LED strobes on brow + horizontal steel stiffening ribs
      const strobeGroup = new THREE.Group();
      for (const sx of [-0.092, 0.092]) {
        shieldBody.add(box(0.078, 0.024, 0.022, gunDark, sx, 0.175, -0.016));
        strobeGroup.add(box(0.064, 0.013, 0.008, glowCyan, sx, 0.175, -0.028));
      }
      shieldBody.add(strobeGroup);
      shieldBody.add(box(0.34, 0.022, 0.032, gunSteel, 0, -0.09, -0.006));
      shieldBody.add(box(0.34, 0.02, 0.03, gunSteel, 0, -0.23, -0.006));

      // Rear operator rig: EVA foam arm cushion, dual knurled handles + glowing rear OLED telemetry bar!
      shieldBody.add(box(0.07, 0.18, 0.022, gunPolymer, -0.085, -0.07, 0.02));
      shieldBody.add(box(0.026, 0.14, 0.03, gunRubber, 0.075, -0.07, 0.036));
      shieldBody.add(box(0.026, 0.024, 0.044, gunSteel, 0.075, -0.004, 0.024));
      shieldBody.add(box(0.026, 0.024, 0.044, gunSteel, 0.075, -0.136, 0.024));
      shieldBody.add(box(0.026, 0.14, 0.03, gunRubber, -0.085, -0.07, 0.036));
      // Rear OLED integrity / brace status strip visible right under viewport!
      shieldBody.add(box(0.145, 0.022, 0.01, watchGlassMat, 0, -0.006, 0.017));
      const shieldReadyLed = box(0.118, 0.008, 0.005, glowGreen, 0, -0.006, 0.023);
      shieldBody.add(shieldReadyLed);
      g.add(shieldBody);

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.04, -0.24);
      g.add(muzzleAnchor);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.155, -0.115, -0.12], rot: [0.1, 0.22, 1.48], gripCurl: 0.8 },
        { pos: [0.025, -0.115, -0.12], rot: [0.1, -0.18, -1.48], gripCurl: 0.8 }
      );
      this.slot3Rigs.set('shield', {
        id: 'shield',
        group: g,
        leftArm,
        rightArm,
        muzzleAnchor,
        hipPos: new THREE.Vector3(-0.07, -0.08, -0.28),
        adsPos: new THREE.Vector3(0.068, -0.055, -0.23),
        canAds: true,
        pulseMesh: strobeGroup,
        readyLedMesh: shieldReadyLed,
        shieldHitFlash,
      });
    }

    // -------------------------------------------------------------------------
    // SLOT 3B: MEDIC — DEFIB-9 Twin High-Voltage Defibrillator Paddles + Stim-Dart
    // Sculpted ergonomic white-polymer paddles, copper-chrome electrode plates,
    // 3-bar capacitor LED gauges, coiled spiral cables, side-mounted emerald
    // biogel Stim-Dart injector barrel & 3-bolt crackling electric arc!
    // -------------------------------------------------------------------------
    {
      const g = new THREE.Group();
      const chargeBars: THREE.Object3D[] = [];
      let vialMesh: THREE.Object3D | null = null;

      const buildPaddle = (side: -1 | 1) => {
        const p = new THREE.Group();
        p.position.set(side * 0.12, -0.012, -0.145);
        p.rotation.set(0.19, -side * 0.28, -side * 0.24);

        // Beveled conductive copper-chrome shock plate underneath + chamfered rim
        p.add(box(0.094, 0.012, 0.132, gunChrome, 0, -0.022, 0));
        p.add(box(0.084, 0.008, 0.12, copperMat, 0, -0.028, 0));
        for (const cx of [-0.036, 0.036]) {
          for (const cz of [-0.05, 0.05]) {
            p.add(cyl(0.0035, 0.0035, 0.016, gunSteel, cx, -0.022, cz, 0, 6));
          }
        }

        // Main insulated medical-white ergonomic chassis + side carbon shock bumpers
        p.add(box(0.102, 0.032, 0.138, medicWhite, 0, 0.0, 0));
        p.add(box(0.092, 0.012, 0.124, medicTrimMat, 0, 0.019, 0.002));
        p.add(box(0.012, 0.034, 0.128, carbonPlateMat, -0.052, 0.0, 0));
        p.add(box(0.012, 0.034, 0.128, carbonPlateMat, 0.052, 0.0, 0));

        // High-voltage yellow/black warning trim at nose + raised 3D crimson medical cross
        p.add(box(0.082, 0.014, 0.014, hazardMat, 0, 0.008, -0.068));
        p.add(box(0.014, 0.006, 0.048, medicRed, 0, 0.026, -0.018));
        p.add(box(0.048, 0.006, 0.014, medicRed, 0, 0.026, -0.018));

        // 3-segment LED capacitor charge bar on top housing
        for (let b = 0; b < 3; b++) {
          const bar = box(0.016, 0.005, 0.009, b < 2 ? glowCyan : glowGreen, -0.022 + b * 0.022, 0.027, -0.054);
          p.add(bar);
          chargeBars.push(bar);
        }

        // Ergonomic arched top rubberized operator handle + thumb discharge button
        p.add(box(0.028, 0.024, 0.022, gunDark, 0, 0.032, -0.042));
        p.add(box(0.028, 0.024, 0.022, gunDark, 0, 0.032, 0.048));
        p.add(box(0.03, 0.026, 0.114, gunRubber, 0, 0.048, 0.003));
        p.add(cyl(0.007, 0.007, 0.008, side === 1 ? medicRed : glowAmber, 0, 0.062, -0.032, 0, 8));

        // Coiled heavy-duty power cable looping cleanly back from rear strain-relief boot
        p.add(cyl(0.008, 0.01, 0.026, gunRubber, 0, 0.008, 0.076, Math.PI / 2, 8));
        for (let s = 0; s < 5; s++) {
          const ring = new THREE.Mesh(
            this.addGeo(new THREE.TorusGeometry(0.011, 0.0036, 6, 10)),
            gunRubber
          );
          ring.position.set(side * (0.008 + s * 0.004), -0.006 - s * 0.012, 0.095 + s * 0.015);
          ring.rotation.set(0.35, side * 0.25, 0);
          p.add(ring);
        }

        // Left paddle outer rail: integrated Ranged Stim-Dart Micro-Launcher + glowing emerald biogel vial!
        if (side === -1) {
          const dartPod = new THREE.Group();
          dartPod.position.set(-0.068, 0.012, -0.012);
          dartPod.add(box(0.026, 0.026, 0.115, gunDark, 0, 0, 0));
          dartPod.add(cyl(0.0075, 0.0075, 0.055, gunSteel, 0, 0.002, -0.078, Math.PI / 2, 10));
          dartPod.add(cyl(0.0095, 0.0095, 0.012, glowGreen, 0, 0.002, -0.102, Math.PI / 2, 10));
          // Transparent glowing emerald biogel dart cartridge vial
          const vial = new THREE.Group();
          vial.add(cyl(0.009, 0.009, 0.066, biogelMat, 0, 0.018, 0.004, Math.PI / 2, 10));
          vial.add(cyl(0.01, 0.01, 0.009, gunChrome, 0, 0.018, -0.03, Math.PI / 2, 10));
          vial.add(cyl(0.01, 0.01, 0.009, gunChrome, 0, 0.018, 0.038, Math.PI / 2, 10));
          dartPod.add(vial);
          vialMesh = vial;
          p.add(dartPod);
        }

        return p;
      };

      const leftPart = buildPaddle(-1);
      const rightPart = buildPaddle(1);
      g.add(leftPart, rightPart);

      // Multi-bolt jagged electric arc group crackling between paddles!
      const arcGroup = new THREE.Group();
      arcGroup.position.set(0, -0.01, -0.195);
      const boltDefs: Array<[number, number, number, number, number]> = [
        [-0.045, 0.008, 0.004, 0.062, 0.28],
        [0.0, -0.004, -0.005, 0.068, -0.22],
        [0.045, 0.006, 0.004, 0.062, 0.24],
        [0.0, 0.014, 0.002, 0.13, 0.05],
      ];
      for (const [bx, by, bz, len, rz] of boltDefs) {
        const seg = box(len, 0.0085, 0.0085, glowCyan, bx, by, bz);
        seg.rotation.z = rz;
        arcGroup.add(seg);
      }
      arcGroup.visible = false;
      g.add(arcGroup);

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0, -0.24);
      g.add(muzzleAnchor);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.145, 0.025, -0.115], rot: [0.22, 0.24, 1.38], gripCurl: 0.82 },
        { pos: [0.145, 0.025, -0.115], rot: [0.22, -0.24, -1.38], gripCurl: 0.82 }
      );
      this.slot3Rigs.set('defib', {
        id: 'defib',
        group: g,
        leftArm,
        rightArm,
        muzzleAnchor,
        hipPos: new THREE.Vector3(0.0, -0.195, -0.32),
        adsPos: new THREE.Vector3(0.0, -0.195, -0.32),
        canAds: false,
        arcMesh: arcGroup,
        vialMesh,
        chargeBars,
        leftPart,
        rightPart,
      });
    }

    // -------------------------------------------------------------------------
    // SLOT 3C: ENGINEER — RPG-7X Shoulder-Fired Rocket Launcher
    // Stepped steel tube, combustion bulge, clamped Bakelite/wood heat shield,
    // conical Venturi backblast nozzle, Lathe-sculpted PG-7VL warhead with piezo
    // fuse & yellow stencil band, folding 3-rung illuminated iron ladder sight,
    // dual Bakelite pistol grips & working trigger assembly!
    // -------------------------------------------------------------------------
    {
      const g = new THREE.Group();

      // Main stepped steel launch barrel + combustion chamber bulge + barrel clamp bands
      g.add(cyl(0.0255, 0.0255, 0.74, gunDark, 0, 0.01, -0.14, Math.PI / 2, 18));
      g.add(cyl(0.032, 0.026, 0.055, gunMid, 0, 0.01, -0.16, Math.PI / 2, 16));
      g.add(cyl(0.032, 0.032, 0.14, gunMid, 0, 0.01, -0.065, Math.PI / 2, 16));
      g.add(cyl(0.026, 0.032, 0.055, gunMid, 0, 0.01, 0.032, Math.PI / 2, 16));
      // Front muzzle collar & warhead alignment notch
      g.add(cyl(0.0295, 0.0285, 0.042, gunSteel, 0, 0.01, -0.495, Math.PI / 2, 16));

      // Contoured wooden/Bakelite central heat shield + 3 stamped steel retention rings
      g.add(cyl(0.0345, 0.0345, 0.23, gunWood, 0, 0.01, -0.055, Math.PI / 2, 16));
      for (const rz of [-0.155, -0.055, 0.045]) {
        g.add(cyl(0.0365, 0.0365, 0.014, gunSteel, 0, 0.01, rz, Math.PI / 2, 16));
      }

      // Flared rear conical Venturi exhaust nozzle + protective bumper ring
      g.add(cyl(0.025, 0.038, 0.13, gunMid, 0, 0.01, 0.25, Math.PI / 2, 16));
      g.add(cyl(0.039, 0.042, 0.022, gunSteel, 0, 0.01, 0.322, Math.PI / 2, 16));
      g.add(cyl(0.027, 0.027, 0.04, gunDark, 0, 0.01, 0.175, Math.PI / 2, 14));

      // Sculpted LatheGeometry PG-7VL Warhead (aerodynamic ogive nose, copper piezo fuse, hazard band, booster tail!)
      const warhead = new THREE.Group();
      const warheadProfile = [
        new THREE.Vector2(0.004, 0.27),
        new THREE.Vector2(0.012, 0.255),
        new THREE.Vector2(0.022, 0.215),
        new THREE.Vector2(0.044, 0.145),
        new THREE.Vector2(0.048, 0.11),
        new THREE.Vector2(0.045, 0.075),
        new THREE.Vector2(0.024, 0.015),
        new THREE.Vector2(0.022, -0.045),
      ];
      const warheadGeo = this.addGeo(new THREE.LatheGeometry(warheadProfile, 16));
      warheadGeo.rotateX(-Math.PI / 2);
      const warheadShell = new THREE.Mesh(warheadGeo, gunOlive);
      warheadShell.position.set(0, 0.01, -0.52);
      warhead.add(warheadShell);
      // Yellow explosive stencil band + copper piezo-electric nose fuse cap + steel stabilizer collar
      warhead.add(cyl(0.0485, 0.0485, 0.018, hazardMat, 0, 0.01, -0.635, Math.PI / 2, 16));
      warhead.add(cyl(0.007, 0.014, 0.034, copperMat, 0, 0.01, -0.785, Math.PI / 2, 12));
      warhead.add(cyl(0.004, 0.007, 0.016, gunChrome, 0, 0.01, -0.806, Math.PI / 2, 10));
      warhead.add(cyl(0.026, 0.026, 0.018, gunSteel, 0, 0.01, -0.528, Math.PI / 2, 14));
      g.add(warhead);

      // Folding Iron Ladder Sight (zeroed to adsPos!) with 3 horizontal elevation range bars & glowing amber chevron
      const sightCenterY = 0.094;
      g.add(box(0.032, 0.014, 0.036, gunDark, 0, 0.039, -0.355)); // sight base mount
      g.add(box(0.005, 0.068, 0.006, gunSteel, -0.019, 0.078, -0.355));
      g.add(box(0.005, 0.068, 0.006, gunSteel, 0.019, 0.078, -0.355));
      g.add(box(0.042, 0.005, 0.006, gunSteel, 0, 0.112, -0.355));
      // 3 range bars (100m, 200m, 300m) + glowing fiber-optic center post
      g.add(box(0.034, 0.003, 0.004, gunChrome, 0, 0.078, -0.355));
      g.add(box(0.026, 0.003, 0.004, gunChrome, 0, 0.064, -0.355));
      g.add(box(0.036, 0.004, 0.005, glowAmber, 0, sightCenterY, -0.355));
      g.add(box(0.004, 0.012, 0.005, glowAmber, 0, sightCenterY - 0.005, -0.355));
      // Side dovetail optical bracket + rear peep leaf
      g.add(box(0.01, 0.024, 0.072, gunMid, -0.03, 0.022, -0.22));
      g.add(box(0.022, 0.028, 0.005, gunSteel, 0, 0.056, -0.18));

      // Dual Bakelite RPG pistol grips + trigger guard + working pivoting trigger + exposed hammer!
      const triggerMesh = addTriggerAssembly(g, -0.014, -0.285);
      const frontGrip = box(0.032, 0.115, 0.044, gunBakelite, 0, -0.068, -0.245);
      frontGrip.rotation.x = 0.24;
      const rearGrip = box(0.03, 0.105, 0.04, gunBakelite, 0, -0.064, -0.04);
      rearGrip.rotation.x = 0.18;
      // Hammer + grip mounting collars
      g.add(box(0.024, 0.022, 0.11, gunDark, 0, -0.018, -0.26));
      g.add(box(0.01, 0.016, 0.024, gunSteel, 0, -0.024, -0.215));
      g.add(frontGrip, rearGrip);

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.01, -0.82);
      g.add(muzzleAnchor);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.038, -0.075, -0.245], rot: [0.08, 0.12, 1.56], gripCurl: 0.8 },
        { pos: [0.038, -0.07, -0.04], rot: [0.08, -0.12, -1.52], gripCurl: 0.8 }
      );
      this.slot3Rigs.set('rpg', {
        id: 'rpg',
        group: g,
        leftArm,
        rightArm,
        muzzleAnchor,
        hipPos: new THREE.Vector3(0.21, -0.175, -0.27),
        adsPos: new THREE.Vector3(0, -sightCenterY, -0.19),
        canAds: true,
        warheadMesh: warhead,
        triggerMesh,
      });
    }

    // -------------------------------------------------------------------------
    // SLOT 3D: SUPPORT — C4-SUDO Demolition Satchel & Authentic M57 Clacker
    // Left hand: wrapped olive-tan M112 C4 brick with Cordura webbing straps,
    // steel D-rings, digital timer LCD, micro-keypad, orange blasting-cap wire
    // & blinking red LED.
    // Right hand: contoured M57 clacker with pivoting steel squeeze bail, flip-up
    // safety latch & dynamic green/amber ARMED LED reflecting planted C4 count!
    // -------------------------------------------------------------------------
    {
      const g = new THREE.Group();

      // Left hand: Multi-detail C4-SUDO demolition charge
      const leftPart = new THREE.Group();
      leftPart.position.set(-0.12, -0.015, -0.16);
      leftPart.rotation.set(0.24, 0.28, -0.16);

      // Molded explosive block + protective rubber end bumpers
      leftPart.add(box(0.118, 0.056, 0.162, c4BrickMat, 0, 0, 0));
      leftPart.add(box(0.122, 0.058, 0.016, gunRubber, 0, 0, -0.078));
      leftPart.add(box(0.122, 0.058, 0.016, gunRubber, 0, 0, 0.078));
      // Twin Cordura straps + metallic D-ring buckles
      for (const sz of [-0.044, 0.044]) {
        leftPart.add(box(0.124, 0.062, 0.022, gunDark, 0, 0, sz));
        leftPart.add(box(0.012, 0.018, 0.026, gunSteel, -0.062, 0.02, sz));
        leftPart.add(box(0.012, 0.018, 0.026, gunSteel, 0.062, 0.02, sz));
      }
      // Top digital receiver & timer keypad module
      leftPart.add(box(0.068, 0.016, 0.064, carbonPlateMat, 0, 0.034, -0.004));
      leftPart.add(box(0.046, 0.004, 0.02, watchGlassMat, -0.004, 0.043, -0.018));
      leftPart.add(box(0.032, 0.002, 0.006, glowRed, -0.004, 0.0455, -0.018)); // digital 7-seg readout bar
      // 6 miniature tactile keypad keys
      for (let kx = 0; kx < 3; kx++) {
        for (let kz = 0; kz < 2; kz++) {
          leftPart.add(box(0.01, 0.004, 0.008, gunMid, -0.016 + kx * 0.014, 0.043, 0.004 + kz * 0.013));
        }
      }
      // Blasting cap brass insert + coiled orange initiator wire plugged into charge
      leftPart.add(cyl(0.006, 0.006, 0.024, brassMat, 0.036, 0.024, 0.028, 0, 8));
      leftPart.add(box(0.022, 0.006, 0.006, wireOrangeMat, 0.026, 0.034, 0.028));
      const c4Led = box(0.012, 0.008, 0.012, glowRed, 0.024, 0.045, -0.022);
      leftPart.add(c4Led);
      g.add(leftPart);

      // Right hand: Authentic M57 Remote Detonator Clacker
      const rightPart = new THREE.Group();
      rightPart.position.set(0.125, -0.02, -0.14);
      rightPart.rotation.set(0.18, -0.24, 0.12);

      // Contoured olive-drab grip housing + tactical grip ribs + base wire port
      rightPart.add(box(0.048, 0.106, 0.064, gunOlive, 0, 0, 0));
      for (let r = 0; r < 4; r++) {
        rightPart.add(box(0.052, 0.007, 0.056, gunDark, 0, -0.032 + r * 0.018, 0));
      }
      rightPart.add(box(0.054, 0.022, 0.068, gunDark, 0, 0.048, 0));
      rightPart.add(cyl(0.009, 0.011, 0.022, gunSteel, 0, -0.06, 0.006, 0, 10)); // bottom firing-wire port
      // Protective red flip-safety guard + twin status LEDs
      rightPart.add(box(0.014, 0.02, 0.012, medicRed, -0.022, 0.056, -0.028));
      const clackerArmedLed = box(0.014, 0.01, 0.008, glowGreen, 0.012, 0.048, -0.035);
      rightPart.add(clackerArmedLed);

      // Hinged pivoting steel M57 squeeze lever (physically depresses on RMB!)
      const clackerLever = new THREE.Group();
      clackerLever.position.set(0, 0.056, 0.022);
      clackerLever.add(box(0.006, 0.048, 0.01, gunSteel, -0.016, 0.022, -0.012));
      clackerLever.add(box(0.006, 0.048, 0.01, gunSteel, 0.016, 0.022, -0.012));
      clackerLever.add(box(0.038, 0.012, 0.024, gunChrome, 0, 0.044, -0.022));
      rightPart.add(clackerLever);
      g.add(rightPart);

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0, -0.22);
      g.add(muzzleAnchor);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.145, -0.03, -0.13], rot: [0.22, 0.24, 1.52], gripCurl: 0.78 },
        { pos: [0.14, -0.03, -0.12], rot: [0.18, -0.24, -1.52], gripCurl: 0.8 }
      );
      this.slot3Rigs.set('c4', {
        id: 'c4',
        group: g,
        leftArm,
        rightArm,
        muzzleAnchor,
        hipPos: new THREE.Vector3(0.0, -0.18, -0.3),
        adsPos: new THREE.Vector3(0.0, -0.18, -0.3),
        canAds: false,
        pulseMesh: c4Led,
        readyLedMesh: clackerArmedLed,
        clackerLever,
        leftPart,
        rightPart,
      });
    }

    // -------------------------------------------------------------------------
    // SLOT 3E: RECON — TUX-BLADE Carbon Tanto Combat Knife & Kunai Throwing Knife
    // Right hand: carbon-twill tanto spine, satin beveled cutting face, glowing
    // violet mono-edge, faceted tanto tip, titanium finger-choil guard, ribbed
    // paracord grip & pommel karambit ring with glowing cyan bead!
    // Left hand: aerodynamic double-edged Kunai throwing knife with weight cutouts
    // & finger ring!
    // -------------------------------------------------------------------------
    {
      const g = new THREE.Group();

      // Right hand: High-detail TUX-BLADE Carbon Tanto
      const rightPart = new THREE.Group();
      rightPart.position.set(0.11, -0.018, -0.15);
      rightPart.rotation.set(0.3, -0.26, 0.22);

      // Ergonomic paracord-wrapped grip with diagonal cord ribs + pommel karambit ring + cyan lanyard bead
      // Right hand: CC0 Polygonal Combat Knife when loaded, else sculpted procedural Tanto!
      const glbKnife = assets?.createFittedGroup('combat_knife', 0.042, 0.34, 0.042, {
        ownedMaterials: this.disposableMats,
        castShadow: false,
        receiveShadow: false,
        uniformScale: true,
        envMapIntensity: 1.45,
      });
      if (glbKnife) {
        // Align blade forward along -Z with edge downward
        glbKnife.rotation.set(-Math.PI / 2, 0, 0);
        glbKnife.position.set(0, 0, 0.11);
        rightPart.add(glbKnife);
      } else {
        rightPart.add(box(0.021, 0.03, 0.112, gunRubber, 0, 0, 0.044));
        for (let r = 0; r < 5; r++) {
          const rib = box(0.024, 0.032, 0.009, carbonPlateMat, 0, 0, 0.004 + r * 0.02);
          rib.rotation.x = 0.22;
          rightPart.add(rib);
        }
        const pommelRing = new THREE.Mesh(
          this.addGeo(new THREE.TorusGeometry(0.017, 0.0045, 8, 14)),
          gunSteel
        );
        pommelRing.rotation.y = Math.PI / 2;
        pommelRing.position.set(0, -0.002, 0.112);
        rightPart.add(pommelRing);
        rightPart.add(cyl(0.006, 0.006, 0.012, glowCyan, 0, -0.016, 0.125, Math.PI / 2, 8));

        // Machined titanium double crossguard + thumb-ramp jimping
        rightPart.add(box(0.036, 0.048, 0.014, gunSteel, 0, 0.002, -0.014));
        rightPart.add(box(0.014, 0.01, 0.028, gunMid, 0, 0.02, -0.032));

        // Multi-layered Tanto Blade: carbon spine + recessed fuller groove + satin primary bevel + luminous violet mono-edge
        rightPart.add(box(0.0085, 0.02, 0.2, carbonPlateMat, 0, 0.012, -0.118));
        rightPart.add(box(0.0098, 0.0055, 0.145, gunRubber, 0, 0.01, -0.115)); // blood-groove fuller
        rightPart.add(box(0.0062, 0.015, 0.196, bladeSatinMat, 0, -0.004, -0.118));
        rightPart.add(box(0.0036, 0.0055, 0.194, bladeEdgeMat, 0, -0.013, -0.118));
        // Geometric faceted Tanto tip
        const tipSpine = box(0.0075, 0.018, 0.056, carbonPlateMat, 0, 0.009, -0.236);
        tipSpine.rotation.x = 0.36;
        const tipEdge = box(0.0042, 0.011, 0.058, bladeSatinMat, 0, -0.002, -0.236);
        tipEdge.rotation.x = 0.44;
        const tipGlow = box(0.003, 0.004, 0.056, bladeEdgeMat, 0, -0.006, -0.238);
        tipGlow.rotation.x = 0.44;
        rightPart.add(tipSpine, tipEdge, tipGlow);
      }
      g.add(rightPart);

      // Left hand: Balanced aerodynamic Kunai Throwing Knife
      const leftPart = new THREE.Group();
      leftPart.position.set(-0.13, -0.04, -0.15);
      leftPart.rotation.set(0.18, 0.28, -0.22);
      // Tang wrap + rear finger ring
      leftPart.add(box(0.011, 0.016, 0.062, medicRed, 0, 0, 0.045));
      const kunaiRing = new THREE.Mesh(
        this.addGeo(new THREE.TorusGeometry(0.013, 0.0036, 6, 12)),
        gunSteel
      );
      kunaiRing.rotation.y = Math.PI / 2;
      kunaiRing.position.set(0, 0, 0.088);
      leftPart.add(kunaiRing);
      // Double-edged diamond steel throwing blade + cyan edge accent
      leftPart.add(box(0.0065, 0.024, 0.11, bladeSatinMat, 0, 0, -0.04));
      leftPart.add(box(0.008, 0.006, 0.068, gunDark, 0, 0, -0.036));
      leftPart.add(box(0.0042, 0.004, 0.105, glowCyan, 0, 0.012, -0.04));
      leftPart.add(box(0.0042, 0.004, 0.105, glowCyan, 0, -0.012, -0.04));
      const kTip = new THREE.Mesh(this.addGeo(new THREE.ConeGeometry(0.0125, 0.052, 4)), bladeSatinMat);
      kTip.rotation.x = -Math.PI / 2;
      kTip.scale.set(0.34, 1, 1);
      kTip.position.set(0, 0, -0.12);
      leftPart.add(kTip);
      g.add(leftPart);

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0, -0.24);
      g.add(muzzleAnchor);

      const { leftArm, rightArm } = createArticulatedTuxHands(
        g,
        { pos: [-0.145, -0.045, -0.12], rot: [0.18, 0.24, 1.48], gripCurl: 0.72 },
        { pos: [0.135, -0.025, -0.11], rot: [0.22, -0.24, -1.48], gripCurl: 0.84 }
      );
      this.slot3Rigs.set('blade', {
        id: 'blade',
        group: g,
        leftArm,
        rightArm,
        muzzleAnchor,
        hipPos: new THREE.Vector3(0.0, -0.16, -0.28),
        adsPos: new THREE.Vector3(0.0, -0.16, -0.28),
        canAds: false,
        leftPart,
        rightPart,
      });
    }

    // Batch all static sub-meshes per material inside every weapon & slot-3 rig (cuts viewmodel draw calls ~5x!)
    const batchDirectStaticMeshes = (parent: THREE.Object3D, skip: Set<THREE.Object3D>) => {
      const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
      const toRemove: THREE.Mesh[] = [];

      for (let i = 0; i < parent.children.length; i++) {
        const child = parent.children[i] as THREE.Mesh;
        if (!child.isMesh || skip.has(child) || child.children.length > 0) continue;
        const mat = child.material as THREE.Material;
        if (!mat || Array.isArray(mat) || mat.transparent) continue;

        child.updateMatrix();
        const cloned = child.geometry.clone();
        const g = cloned.index ? cloned.toNonIndexed() : cloned;
        if (g !== cloned) cloned.dispose();
        g.applyMatrix4(child.matrix);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        }
        for (const attr of Object.keys(g.attributes)) {
          if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
            g.deleteAttribute(attr);
          }
        }
        let list = buckets.get(mat);
        if (!list) {
          list = [];
          buckets.set(mat, list);
        }
        list.push(g);
        toRemove.push(child);
      }

      if (toRemove.length <= buckets.size) {
        for (const list of buckets.values()) {
          for (const g of list) g.dispose();
        }
        return;
      }

      for (const m of toRemove) parent.remove(m);
      for (const [mat, list] of buckets.entries()) {
        const merged = mergeGeometries(list, false);
        for (const g of list) g.dispose();
        if (!merged) continue;
        this.addGeo(merged);
        parent.add(new THREE.Mesh(merged, mat));
      }
    };

    const emptySkip = new Set<THREE.Object3D>();
    for (const rig of this.rigs.values()) {
      const skip = new Set<THREE.Object3D>();
      if (rig.magMesh) skip.add(rig.magMesh);
      if (rig.boltMesh) skip.add(rig.boltMesh);
      if (rig.feedCoverMesh) skip.add(rig.feedCoverMesh);
      if (rig.beltMesh) skip.add(rig.beltMesh);
      if (rig.triggerMesh) skip.add(rig.triggerMesh);
      if (rig.hammerMesh) skip.add(rig.hammerMesh);
      batchDirectStaticMeshes(rig.group, skip);
      if (rig.magMesh && !(rig.magMesh as THREE.Mesh).isMesh) batchDirectStaticMeshes(rig.magMesh, emptySkip);
      if (rig.boltMesh && !(rig.boltMesh as THREE.Mesh).isMesh) batchDirectStaticMeshes(rig.boltMesh, emptySkip);
      batchDirectStaticMeshes(rig.leftArm.palmGroup, emptySkip);
      batchDirectStaticMeshes(rig.rightArm.palmGroup, emptySkip);
      rig.group.visible = false;
      this.weaponHolder.add(rig.group);
    }
    for (const s3Rig of this.slot3Rigs.values()) {
      const skip = new Set<THREE.Object3D>();
      if (s3Rig.pulseMesh) skip.add(s3Rig.pulseMesh);
      if (s3Rig.readyLedMesh) skip.add(s3Rig.readyLedMesh);
      if (s3Rig.arcMesh) skip.add(s3Rig.arcMesh);
      if (s3Rig.shieldHitFlash) skip.add(s3Rig.shieldHitFlash);
      if (s3Rig.clackerLever) skip.add(s3Rig.clackerLever);
      if (s3Rig.vialMesh) skip.add(s3Rig.vialMesh);
      if (s3Rig.triggerMesh) skip.add(s3Rig.triggerMesh);
      if (s3Rig.leftPart) skip.add(s3Rig.leftPart);
      if (s3Rig.rightPart) skip.add(s3Rig.rightPart);
      if (s3Rig.warheadMesh) skip.add(s3Rig.warheadMesh);
      if (s3Rig.chargeBars) for (const cb of s3Rig.chargeBars) skip.add(cb);
      batchDirectStaticMeshes(s3Rig.group, skip);
      batchDirectStaticMeshes(s3Rig.leftArm.palmGroup, emptySkip);
      batchDirectStaticMeshes(s3Rig.rightArm.palmGroup, emptySkip);
      s3Rig.group.visible = false;
      this.weaponHolder.add(s3Rig.group);
    }
  }

  private updateForearmTransform(arm: TuxArmRig): void {
    // Anchor forearm cleanly at the hand's wrist cuff (+0.055 along hand +Z) and aim straight back to shoulder!
    this.tmpWristOff.set(0, 0, 0.056).applyEuler(arm.root.rotation);
    this.tmpWristPos.copy(arm.root.position).add(this.tmpWristOff);
    arm.forearmGroup.position.copy(this.tmpWristPos);
    this.tmpLookMat.lookAt(arm.shoulderAnchor, this.tmpWristPos, this.upVec);
    arm.forearmGroup.quaternion.setFromRotationMatrix(this.tmpLookMat);
  }

  private resetArmToBase(arm: TuxArmRig): void {
    arm.root.position.copy(arm.basePos);
    arm.root.rotation.copy(arm.baseRot);
    arm.indexPivot.rotation.x = arm.baseIndexRotX;
    arm.gripFingersPivot.rotation.x = arm.baseGripRotX;
    arm.thumbPivot.rotation.x = arm.baseThumbRotX;
    if (arm.heldShellMesh) arm.heldShellMesh.visible = false;
    this.updateForearmTransform(arm);
  }

  setWeapon(id: WeaponId, instant = false): void {
    const prev = this.rigs.get(this.currentId);
    if (prev) prev.group.visible = false;
    if (this.activeSlot3Id) {
      const prevS3 = this.slot3Rigs.get(this.activeSlot3Id);
      if (prevS3) prevS3.group.visible = false;
      this.activeSlot3Id = null;
    }
    this.currentId = id;
    const next = this.rigs.get(id);
    if (next) {
      next.group.visible = true;
      if (next.magMesh) {
        next.magMesh.position.copy(next.baseMagPos);
        next.magMesh.rotation.copy(next.baseMagRot);
      }
      if (next.boltMesh) {
        next.boltMesh.position.copy(next.baseBoltPos);
        next.boltMesh.rotation.copy(next.baseBoltRot);
      }
      if (next.feedCoverMesh) next.feedCoverMesh.rotation.x = 0;
      if (next.beltMesh && next.baseBeltPos) next.beltMesh.position.copy(next.baseBeltPos);
      if (next.triggerMesh) next.triggerMesh.rotation.x = 0;
      if (next.hammerMesh) next.hammerMesh.rotation.x = 0;
      if (next.heatMat) next.heatMat.emissive.setHex(0x000000);
      this.resetArmToBase(next.leftArm);
      this.resetArmToBase(next.rightArm);
    }
    this.drawAlpha = instant ? 1 : 0;
    this.barrelHeat = 0;
    this.isReloading = false;
    this.reloadProgress = 0;
    this.cycleAnim = 0;
    this.inspectTimer = 0;
    this.slot3Anim = 0;
    this.muzzleTimer = 0;
    this.muzzleSprite.visible = false;
    this.muzzleLight.intensity = 0;
  }

  setSlot3(id: Slot3Id, instant = false): void {
    const prev = this.rigs.get(this.currentId);
    if (prev) prev.group.visible = false;
    if (this.activeSlot3Id) {
      const prevS3 = this.slot3Rigs.get(this.activeSlot3Id);
      if (prevS3) prevS3.group.visible = false;
    }
    this.activeSlot3Id = id;
    const next = this.slot3Rigs.get(id);
    if (next) {
      next.group.visible = true;
      this.resetArmToBase(next.leftArm);
      this.resetArmToBase(next.rightArm);
      if (next.arcMesh) next.arcMesh.visible = false;
      if (next.shieldHitFlash) next.shieldHitFlash.visible = false;
      if (next.clackerLever) next.clackerLever.rotation.x = 0;
      if (next.warheadMesh) next.warheadMesh.position.set(0, 0, 0);
    }
    this.drawAlpha = instant ? 1 : 0;
    this.isReloading = false;
    this.reloadProgress = 0;
    this.cycleAnim = 0;
    this.inspectTimer = 0;
    this.slot3Anim = 0;
    this.rpgReloadAnim = 0;
    this.shieldBlockFlash = 0;
    this.muzzleTimer = 0;
    this.muzzleSprite.visible = false;
    this.muzzleLight.intensity = 0;
  }

  setSlot3AmmoVisual(ammo: number, plantedCount = this.slot3PlantedCount): void {
    this.slot3AmmoCached = ammo;
    this.slot3PlantedCount = plantedCount;
    if (this.activeSlot3Id === 'rpg') {
      const rpg = this.slot3Rigs.get('rpg');
      if (rpg?.warheadMesh) {
        rpg.warheadMesh.visible = ammo > 0 && (this.slot3Anim < 0.35 || this.rpgReloadAnim > 0.05);
      }
    } else if (this.activeSlot3Id === 'c4') {
      const c4 = this.slot3Rigs.get('c4');
      if (c4?.leftPart) c4.leftPart.visible = ammo > 0;
      if (c4?.readyLedMesh) c4.readyLedMesh.visible = plantedCount > 0;
    } else if (this.activeSlot3Id === 'blade') {
      const blade = this.slot3Rigs.get('blade');
      if (blade?.leftPart) blade.leftPart.visible = ammo > 0;
    } else if (this.activeSlot3Id === 'defib') {
      const defib = this.slot3Rigs.get('defib');
      if (defib?.vialMesh) defib.vialMesh.visible = ammo > 0;
    }
  }

  triggerShieldBlockHit(): void {
    if (this.activeSlot3Id !== 'shield') return;
    this.shieldBlockFlash = 1.0;
    this.recoilKickZ = Math.min(0.075, this.recoilKickZ + 0.048);
    this.recoilKickPitch = Math.min(0.08, this.recoilKickPitch + 0.032);
    this.recoilRoll = (Math.random() - 0.5) * 0.095;
  }

  triggerSlot3Action(mode: 'primary' | 'secondary' = 'primary'): void {
    const s3 = this.activeSlot3Id ? this.slot3Rigs.get(this.activeSlot3Id) : null;
    this.slot3Anim = 1.0;
    this.slot3AnimMode = mode;
    this.inspectTimer = 0;
    if (!s3) {
      this.triggerActionDip(0.85);
      return;
    }
    if (s3.id === 'rpg') {
      this.recoilKickZ = 0.16;
      this.recoilKickPitch = 0.32;
      this.recoilRoll = (Math.random() - 0.5) * 0.09;
      this.triggerPull = 1.0;
      this.rpgReloadAnim = this.slot3AmmoCached > 1 ? 1.0 : 0;
      this.muzzleTimer = 0.09;
      this.muzzleSprite.visible = true;
      this.muzzleSprite.position.copy(s3.muzzleAnchor.position);
      this.muzzleSprite.scale.set(0.48, 0.48, 0.48);
      if (this.lightsEnabled) {
        this.muzzleLight.position.copy(s3.muzzleAnchor.position);
        this.muzzleLight.intensity = 4.2;
      }
    } else if (s3.id === 'defib') {
      this.recoilKickZ = mode === 'primary' ? -0.055 : 0.038;
      if (mode === 'primary' && s3.arcMesh) s3.arcMesh.visible = true;
      if (this.lightsEnabled) {
        this.muzzleLight.position.copy(s3.muzzleAnchor.position);
        this.muzzleLight.intensity = mode === 'primary' ? 2.6 : 1.5;
        this.muzzleTimer = 0.16;
      }
    } else if (s3.id === 'shield') {
      this.recoilKickZ = -0.1;
      this.recoilRoll = -0.16;
    } else if (s3.id === 'blade' && mode === 'primary') {
      this.slot3ComboAlt = !this.slot3ComboAlt;
      this.recoilRoll = this.slot3ComboAlt ? -0.08 : 0.08;
    }
  }

  triggerFire(): void {
    const spec = WEAPONS[this.currentId];
    const rig = this.rigs.get(this.currentId);
    if (!rig) return;

    this.inspectTimer = 0;
    // Per-weapon recoil feel: snappy light SMG/carbine vs violent magnum/shotgun/sniper kick!
    const kickScale =
      spec.category === 'shotgun' || spec.category === 'sniper'
        ? 1.9
        : spec.category === 'magnum'
          ? 1.78
          : spec.id === 'pkm_sys'
            ? 1.35
            : spec.suppressed
              ? 0.72
              : 1.0;
    this.recoilKickZ = Math.min(0.13, this.recoilKickZ + 0.038 * kickScale);
    this.recoilKickPitch = Math.min(0.3, this.recoilKickPitch + 0.075 * kickScale);
    this.recoilRoll = (Math.random() - 0.5) * 0.065 + spec.recoilBiasX * 0.055;
    this.triggerPull = 1.0;
    if (rig.heatMat) {
      this.barrelHeat = Math.min(1, this.barrelHeat + (spec.id === 'pkm_sys' ? 0.055 : 0.04));
    }

    if (rig.cycleStyle === 'pump' || rig.cycleStyle === 'bolt') {
      this.cycleAnim = 1.0;
    }

    this.muzzleTimer = spec.suppressed ? 0.026 : 0.05;
    this.muzzleSprite.visible = true;
    this.muzzleSprite.position.copy(rig.muzzleAnchor.position);
    const s = 0.22 * spec.flashScale * (0.85 + Math.random() * 0.3);
    this.muzzleSprite.scale.set(s, s, s);
    this.muzzleSprite.material.rotation = Math.random() * Math.PI * 2;

    if (this.lightsEnabled) {
      this.muzzleLight.position.copy(rig.muzzleAnchor.position);
      this.muzzleLight.intensity = spec.suppressed ? 0.45 : 2.6 * Math.min(1.6, spec.flashScale);
    }
  }

  triggerActionDip(strength = 1.0): void {
    this.actionDip = Math.min(1.2, Math.max(this.actionDip, strength));
    this.inspectTimer = 0;
  }

  triggerGrenadeThrow(): void {
    this.actionKind = 'grenade';
    this.actionDuration = 0.56;
    this.actionTimer = this.actionDuration;
    this.actionDip = 0.9;
    this.inspectTimer = 0;
  }

  triggerStimUse(): void {
    this.actionKind = 'stim';
    this.actionDuration = 0.62;
    this.actionTimer = this.actionDuration;
    this.actionDip = 0.78;
    this.inspectTimer = 0;
  }

  triggerInspect(): void {
    if (this.isReloading || this.actionTimer > 0) return;
    this.inspectTimer = this.inspectDuration;
  }

  addMouseSway(dx: number, dy: number): void {
    this.swayX = Math.max(-0.04, Math.min(0.04, this.swayX - dx * 0.00018));
    this.swayY = Math.max(-0.03, Math.min(0.03, this.swayY + dy * 0.00018));
  }

  getWorldMuzzlePos(out: THREE.Vector3): THREE.Vector3 {
    if (this.activeSlot3Id) {
      const s3 = this.slot3Rigs.get(this.activeSlot3Id);
      if (s3) return s3.muzzleAnchor.getWorldPosition(out);
    }
    const rig = this.rigs.get(this.currentId);
    if (!rig) return out.set(0, 0, 0);
    return rig.muzzleAnchor.getWorldPosition(out);
  }

  getWorldEjectPos(out: THREE.Vector3): THREE.Vector3 {
    const rig = this.rigs.get(this.currentId);
    if (!rig) return out.set(0, 0, 0);
    return rig.ejectAnchor.getWorldPosition(out);
  }

  private blendArmTransform(
    arm: TuxArmRig,
    targetPos: THREE.Vector3,
    targetRot: THREE.Euler,
    dt: number,
    speed = 20
  ): void {
    const a = Math.min(1, dt * speed);
    arm.root.position.lerp(targetPos, a);
    arm.root.rotation.x += (targetRot.x - arm.root.rotation.x) * a;
    arm.root.rotation.y += (targetRot.y - arm.root.rotation.y) * a;
    arm.root.rotation.z += (targetRot.z - arm.root.rotation.z) * a;
  }

  update(
    dt: number,
    aiming: boolean,
    sprinting: boolean,
    crouching: boolean,
    moveSpeed: number,
    strafeInput: number,
    reloading: boolean,
    reloadProgress: number,
    sliding = false
  ): { adsAlpha: number; hideForScope: boolean } {
    if (this.activeSlot3Id) {
      return this.updateSlot3ViewModel(dt, aiming, sprinting, crouching, moveSpeed, strafeInput, sliding);
    }

    const rig = this.rigs.get(this.currentId);
    const spec = WEAPONS[this.currentId];
    if (!rig) return { adsAlpha: 0, hideForScope: false };

    this.isReloading = reloading;
    this.reloadProgress = reloadProgress;
    this.idleTime += dt;

    if (aiming || sprinting || reloading) {
      this.inspectTimer = 0;
    }

    const targetAds = aiming && !reloading && !sprinting ? 1 : 0;
    this.adsAlpha += (targetAds - this.adsAlpha) * Math.min(1, dt * spec.adsSpeed);
    if (Math.abs(targetAds - this.adsAlpha) < 0.004) this.adsAlpha = targetAds;

    if (this.drawAlpha < 1) {
      this.drawAlpha = Math.min(1, this.drawAlpha + dt * 4.2 * spec.drawSpeed);
    }

    // Dynamic LMG barrel thermal cooling glow (cherry-orange glow on heavy sustained bursts!)
    if (this.barrelHeat > 0) {
      this.barrelHeat = Math.max(0, this.barrelHeat - dt * 0.14);
      if (rig.heatMat) {
        const h = this.barrelHeat * this.barrelHeat;
        rig.heatMat.emissive.setRGB(h * 0.95, h * 0.22, h * 0.02);
      }
    }

    if (rig.hammerMesh) {
      rig.hammerMesh.rotation.x = this.triggerPull * 0.72;
    }

    if (this.actionDip > 0) {
      this.actionDip = Math.max(0, this.actionDip - dt * 3.1);
    }
    if (this.actionTimer > 0) {
      this.actionTimer = Math.max(0, this.actionTimer - dt);
      if (this.actionTimer <= 0) this.actionKind = 'none';
    }
    if (this.inspectTimer > 0) {
      this.inspectTimer = Math.max(0, this.inspectTimer - dt);
    }

    // Pump / Bolt cycle decay
    if (this.cycleAnim > 0) {
      const cycleRate = rig.cycleStyle === 'bolt' ? 1.12 : 2.15;
      this.cycleAnim = Math.max(0, this.cycleAnim - dt * cycleRate);
    }

    // Spring-damper decay on recoil, trigger pull, sway, sprint/slide/strafe transitions
    const recoilDecay = Math.exp(-dt * 18);
    this.recoilKickZ *= recoilDecay;
    this.recoilKickPitch *= recoilDecay;
    this.recoilRoll *= recoilDecay;
    this.triggerPull *= Math.exp(-dt * 24);

    const swayDecay = Math.exp(-dt * 11);
    this.swayX *= swayDecay;
    this.swayY *= swayDecay;

    const targetStrafeRoll = -strafeInput * 0.052 * (1 - this.adsAlpha * 0.85);
    this.strafeRoll += (targetStrafeRoll - this.strafeRoll) * Math.min(1, dt * 10);

    const targetSprint = sprinting && this.adsAlpha < 0.15 && !reloading && !sliding ? 1 : 0;
    this.sprintAlpha += (targetSprint - this.sprintAlpha) * Math.min(1, dt * 11);

    const targetSlide = sliding && this.adsAlpha < 0.35 ? 1 : 0;
    this.slideAlpha += (targetSlide - this.slideAlpha) * Math.min(1, dt * 12);

    // Figure-8 walk/sprint bob & calm living idle breathing
    if (moveSpeed > 0.4) {
      this.bobPhase += dt * (sprinting ? 11.4 : crouching ? 5.8 : 8.4);
    } else {
      this.bobPhase += dt * 1.45;
    }
    const bobAmp = (moveSpeed > 0.4 ? (sprinting ? 0.018 : 0.0085) : 0.0018) * (1 - this.adsAlpha * 0.92);
    const bobX = Math.cos(this.bobPhase) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp * 1.12;

    // Position interpolation Hip -> Zeroed ADS
    const pos = this.weaponHolder.position;
    pos.lerpVectors(rig.hipPos, rig.adsPos, this.adsAlpha);
    pos.x += bobX + this.swayX * (1 - this.adsAlpha * 0.78);
    pos.y -= bobY - this.swayY * (1 - this.adsAlpha * 0.78) + this.actionDip * 0.12;
    pos.z += this.recoilKickZ * (1 - this.adsAlpha * 0.42);

    // Rotation baseline: recoil kick, sway, strafe roll, crouch & slide cant
    let rotX = this.recoilKickPitch * (1 - this.adsAlpha * 0.55) - this.actionDip * 0.25;
    let rotY = this.swayX * 0.65 * (1 - this.adsAlpha * 0.6);
    let rotZ =
      this.recoilRoll +
      this.strafeRoll +
      (crouching && !sliding && this.adsAlpha < 0.25 ? 0.08 : 0) +
      this.slideAlpha * 0.38;

    // Smooth sprint carry transition (tactical across-chest ready!)
    if (this.sprintAlpha > 0.001) {
      const sp = this.sprintAlpha;
      const isPistol = rig.id === 'p99_tux' || rig.id === 'deagle_rm';
      rotX += (isPistol ? -0.22 : -0.15) * sp;
      rotY += (isPistol ? 0.34 : 0.48) * sp;
      rotZ += (isPistol ? 0.14 : 0.24) * sp;
      pos.x -= 0.048 * sp;
      pos.y -= 0.032 * sp;
    }

    if (this.slideAlpha > 0.001) {
      pos.x -= 0.03 * this.slideAlpha;
      pos.y -= 0.035 * this.slideAlpha;
    }

    // Smooth close-wall barrel pullback so long rifles/LMGs/snipers never clip through walls
    const wallPull = this.wallProximity * (1 - this.adsAlpha * 0.92);
    if (wallPull > 0.005) {
      pos.z += 0.22 * wallPull;
      pos.y -= 0.06 * wallPull;
      rotX -= 0.34 * wallPull;
      rotY += 0.28 * wallPull;
    }

    // Weapon Draw / Equip sweep with left-hand slap-to-handguard settle!
    let leftHandled = false;
    let rightHandled = false;
    if (rig.leftArm.heldShellMesh) rig.leftArm.heldShellMesh.visible = false;

    if (this.drawAlpha < 1) {
      const inv = 1 - this.drawAlpha;
      const ease = inv * inv;
      pos.y -= ease * 0.25;
      rotX -= ease * 0.42;
      rotZ += ease * 0.24;
      // Left hand swings up cleanly to catch the handguard
      const catchT = smoothstep(0.15, 0.85, this.drawAlpha);
      this.tmpPos.set(
        rig.leftArm.basePos.x - (1 - catchT) * 0.14,
        rig.leftArm.basePos.y - (1 - catchT) * 0.16,
        rig.leftArm.basePos.z + (1 - catchT) * 0.12
      );
      this.tmpRot.set(
        rig.leftArm.baseRot.x - (1 - catchT) * 0.4,
        rig.leftArm.baseRot.y,
        rig.leftArm.baseRot.z - (1 - catchT) * 0.5
      );
      this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 24);
      leftHandled = true;
    }

    // Trigger blade & Right Index Finger animation (negative rx squeezes trigger; straightens safely during sprint/reload!)
    const safeTrigger = this.isReloading || this.sprintAlpha > 0.45 || this.inspectTimer > 0 || this.actionTimer > 0;
    const targetIndexRot = safeTrigger
      ? rig.rightArm.baseIndexRotX + 0.34
      : rig.rightArm.baseIndexRotX - this.triggerPull * 0.46;
    rig.rightArm.indexPivot.rotation.x += (targetIndexRot - rig.rightArm.indexPivot.rotation.x) * Math.min(1, dt * 28);
    if (rig.triggerMesh) {
      rig.triggerMesh.rotation.x = -this.triggerPull * 0.42;
    }

    // Subtle LMG ammo belt vibration while firing (M249 & PKM)
    if (rig.beltMesh && rig.baseBeltPos && !this.isReloading) {
      const vib = this.recoilKickZ * 0.22;
      rig.beltMesh.position.set(
        rig.baseBeltPos.x + Math.sin(this.idleTime * 65) * vib,
        rig.baseBeltPos.y + Math.cos(this.idleTime * 55) * vib,
        rig.baseBeltPos.z
      );
    }

    // =========================================================================
    // 1. MULTI-STAGE WEAPON-SPECIFIC TACTICAL RELOAD & HAND CHOREOGRAPHY
    // =========================================================================
    if (this.isReloading) {
      const p = this.reloadProgress;

      if ((rig.id === 'ak_tux' || rig.id === 'saiga_dev' || rig.id === 'vss_ssh') && rig.magMesh && rig.boltMesh) {
        // AK-74 Rock-and-Lock: tilt left -> grip curved mag -> rock & drop -> seat fresh mag -> rack right charging handle!
        const tilt = Math.sin(smoothstep(0.0, 0.94, p) * Math.PI);
        rotZ += tilt * 0.46;
        rotX += tilt * 0.16;
        rotY -= tilt * 0.18;
        pos.y -= tilt * 0.04;

        // Magazine rock-out and rock-in curve
        let drop = 0;
        let magRockX = 0;
        if (p >= 0.14 && p < 0.42) {
          const t = (p - 0.14) / 0.28;
          drop = smoothstep(0, 1, t);
          magRockX = -0.35 * smoothstep(0, 0.5, t);
        } else if (p >= 0.42 && p < 0.72) {
          const t = (p - 0.42) / 0.3;
          drop = 1 - smoothstep(0, 1, t);
          magRockX = -0.35 * (1 - smoothstep(0.55, 1, t));
        }
        // Satisfying tactile seat bump when mag locks home!
        const seatBump = p > 0.68 && p < 0.78 ? Math.sin(((p - 0.68) / 0.1) * Math.PI) * 0.014 : 0;
        pos.y += seatBump;

        rig.magMesh.position.set(rig.baseMagPos.x, rig.baseMagPos.y - drop * 0.28, rig.baseMagPos.z - drop * 0.04);
        rig.magMesh.rotation.x = rig.baseMagRot.x + magRockX;

        // Left Tux Hand choreography across all 4 stages (canonical YXZ: +1.70 = palm gripping right into mag!)
        if (p < 0.72) {
          const reach = smoothstep(0.0, 0.15, p);
          this.tmpPos.set(
            rig.leftArm.basePos.x - 0.008 * reach,
            rig.leftArm.basePos.y - 0.075 * reach - drop * 0.22,
            rig.leftArm.basePos.z + 0.17 * reach - drop * 0.03
          );
          this.tmpRot.set(
            rig.leftArm.baseRot.x + 0.14 * reach,
            rig.leftArm.baseRot.y + 0.12 * reach,
            rig.leftArm.baseRot.z - 0.56 * reach
          );
          rig.leftArm.gripFingersPivot.rotation.x = rig.leftArm.baseGripRotX - 0.22 * reach;
        } else if (p < 0.94) {
          // Reach over/under to right-side AK charging handle and rack sharply!
          const rackT = (p - 0.72) / 0.22;
          const pull = Math.sin(clamp01((rackT - 0.18) / 0.64) * Math.PI);
          rig.boltMesh.position.z = rig.baseBoltPos.z + pull * 0.072;
          this.tmpPos.set(0.068, 0.048, -0.04 + pull * 0.072);
          this.tmpRot.set(0.18, -0.35, 0.55);
          rotZ -= pull * 0.09;
        } else {
          this.tmpPos.copy(rig.leftArm.basePos);
          this.tmpRot.copy(rig.leftArm.baseRot);
        }
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 22);
        leftHandled = true;
      } else if ((rig.id === 'mpx_bash' || rig.id === 'm4_root') && rig.magMesh && rig.boltMesh) {
        // SIG MPX Fast CQB Swap: crisp vertical mag swap -> left palm slaps left-side bolt-release paddle!
        const tilt = Math.sin(smoothstep(0.0, 0.92, p) * Math.PI);
        rotZ += tilt * 0.42;
        rotX += tilt * 0.14;

        let drop = 0;
        if (p >= 0.12 && p < 0.42) drop = smoothstep(0.12, 0.42, p);
        else if (p >= 0.42 && p < 0.74) drop = 1 - smoothstep(0.42, 0.74, p);
        rig.magMesh.position.set(rig.baseMagPos.x, rig.baseMagPos.y - drop * 0.26, rig.baseMagPos.z);

        if (p < 0.74) {
          const reach = smoothstep(0.0, 0.14, p);
          this.tmpPos.set(
            rig.leftArm.basePos.x - 0.004 * reach,
            rig.leftArm.basePos.y - 0.045 * reach - drop * 0.22,
            rig.leftArm.basePos.z + 0.145 * reach
          );
          this.tmpRot.set(
            rig.leftArm.baseRot.x + 0.12 * reach,
            rig.leftArm.baseRot.y + 0.12 * reach,
            rig.leftArm.baseRot.z
          );
        } else if (p < 0.92) {
          // Crisp flat-palm slap (+1.62 = palm facing +X) onto left-side MPX bolt catch!
          const slap = Math.sin(((p - 0.74) / 0.18) * Math.PI);
          this.tmpPos.set(-0.056 - (1 - slap) * 0.045, -0.008, -0.052);
          this.tmpRot.set(0.06, 0.18, 1.62);
          rig.boltMesh.position.z = rig.baseBoltPos.z + (1 - slap) * 0.032;
          rotZ -= slap * 0.1;
          pos.x += slap * 0.012;
        } else {
          this.tmpPos.copy(rig.leftArm.basePos);
          this.tmpRot.copy(rig.leftArm.baseRot);
        }
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 24);
        leftHandled = true;
      } else if (rig.id === 'p90_gnu' && rig.magMesh && rig.boltMesh) {
        // Bespoke FN P90 TOP-LOADING Reload: lift horizontal 50rd translucent mag UP off spine -> drop fresh mag flat -> SLAP down -> rack front knob!
        const tilt = Math.sin(smoothstep(0.0, 0.94, p) * Math.PI);
        rotZ -= tilt * 0.34;
        rotX += tilt * 0.14;
        pos.y -= tilt * 0.04;

        let liftMag = 0;
        if (p >= 0.14 && p < 0.44) liftMag = smoothstep(0.14, 0.44, p);
        else if (p >= 0.44 && p < 0.74) liftMag = 1 - smoothstep(0.44, 0.74, p);
        rig.magMesh.position.set(
          rig.baseMagPos.x - liftMag * 0.05,
          rig.baseMagPos.y + liftMag * 0.22,
          rig.baseMagPos.z - liftMag * 0.04
        );
        rig.magMesh.rotation.x = rig.baseMagRot.x + liftMag * 0.16;

        if (p < 0.74) {
          const reach = smoothstep(0.0, 0.16, p);
          this.tmpPos.set(
            -0.03 - liftMag * 0.05,
            0.055 * reach + liftMag * 0.2,
            0.02 * reach - liftMag * 0.03
          );
          this.tmpRot.set(0.12, 0.15, 0.55);
        } else if (p < 0.84) {
          const slap = Math.sin(((p - 0.74) / 0.1) * Math.PI);
          this.tmpPos.set(-0.01, 0.095 - slap * 0.04, 0.03);
          this.tmpRot.set(0.12, 0.12, 0.35);
          pos.y -= slap * 0.018;
        } else if (p < 0.96) {
          const rack = Math.sin(((p - 0.84) / 0.12) * Math.PI);
          rig.boltMesh.position.z = rig.baseBoltPos.z + rack * 0.048;
          this.tmpPos.set(-0.048, 0.01, -0.21 + rack * 0.048);
          this.tmpRot.set(0.14, 0.2, 1.65);
        } else {
          this.tmpPos.copy(rig.leftArm.basePos);
          this.tmpRot.copy(rig.leftArm.baseRot);
        }
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 24);
        leftHandled = true;
      } else if (rig.id === 'spas_tux' && rig.boltMesh) {
        // Franchi SPAS-12: roll shotgun over to expose bottom loading gate -> thumb 3 red shells in -> final pump rack!
        if (p < 0.8) {
          const rollIn = smoothstep(0.0, 0.12, p) * (1 - smoothstep(0.72, 0.82, p));
          rotZ += rollIn * 0.92;
          rotX += rollIn * 0.24;
          pos.y -= rollIn * 0.03;

          const shellCycle = ((p - 0.1) / 0.64) * 3;
          const phase = clamp01(shellCycle - Math.floor(shellCycle));
          const insert = Math.sin(phase * Math.PI);
          if (rig.leftArm.heldShellMesh && p > 0.1 && p < 0.74) {
            rig.leftArm.heldShellMesh.visible = phase < 0.68;
          }
          this.tmpPos.set(-0.025, -0.145 + insert * 0.09, -0.05 - insert * 0.022);
          // Palm facing up-right (+2.28) thumbing shell into the underside loading gate!
          this.tmpRot.set(0.22 + insert * 0.16, 0.22, 2.28);
          pos.y += insert * 0.008;
        } else {
          // Crisp SPAS-12 final forend pump rack!
          const rack = Math.sin(((p - 0.8) / 0.2) * Math.PI);
          rig.boltMesh.position.z = rig.baseBoltPos.z + rack * 0.115;
          this.tmpPos.set(
            rig.leftArm.basePos.x,
            rig.leftArm.basePos.y,
            rig.leftArm.basePos.z + rack * 0.115
          );
          this.tmpRot.copy(rig.leftArm.baseRot);
          rotZ += rack * 0.1;
        }
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 24);
        leftHandled = true;
      } else if ((rig.id === 'm249_krnl' || rig.id === 'pkm_sys') && rig.magMesh && rig.boltMesh && rig.feedCoverMesh && rig.beltMesh && rig.baseBeltPos) {
        // Heavy LMG Reload (M249 SAW & PKM): open hinged feed cover upward -> drop box -> seat fresh box -> lay brass belt -> SLAM feed cover -> rack charging handle!
        const openAlpha = smoothstep(0.04, 0.16, p) * (1 - smoothstep(0.68, 0.78, p));
        rig.feedCoverMesh.rotation.x = -openAlpha * 0.92;
        const slamBump = p > 0.76 && p < 0.84 ? Math.sin(((p - 0.76) / 0.08) * Math.PI) : 0;
        pos.y -= slamBump * 0.025;
        rotX -= slamBump * 0.08;

        const tilt = Math.sin(smoothstep(0.0, 0.95, p) * Math.PI);
        rotZ += tilt * 0.28;
        rotX += tilt * 0.12;

        let boxDrop = 0;
        if (p >= 0.18 && p < 0.42) boxDrop = smoothstep(0.18, 0.42, p);
        else if (p >= 0.42 && p < 0.64) boxDrop = 1 - smoothstep(0.42, 0.64, p);
        rig.magMesh.position.set(rig.baseMagPos.x, rig.baseMagPos.y - boxDrop * 0.28, rig.baseMagPos.z);
        rig.beltMesh.position.set(rig.baseBeltPos.x, rig.baseBeltPos.y - boxDrop * 0.26, rig.baseBeltPos.z);

        if (p < 0.18) {
          // Left hand lifts hinged M249 feed cover upward (palm facing right/up)
          const flip = smoothstep(0.02, 0.16, p);
          this.tmpPos.set(-0.055, 0.065 + flip * 0.06, 0.04);
          this.tmpRot.set(0.12, 0.22, 1.85);
        } else if (p < 0.68) {
          // Left hand cradles & swaps heavy 200-round olive SAW box
          this.tmpPos.set(-0.08, -0.14 - boxDrop * 0.2, -0.08);
          this.tmpRot.set(0.16, 0.2, 2.25);
        } else if (p < 0.82) {
          // Left palm faces DOWN (+0.35) to slam top feed tray cover shut!
          const slam = smoothstep(0.68, 0.78, p);
          this.tmpPos.set(-0.02, 0.165 - slam * 0.075, 0.02);
          this.tmpRot.set(0.14, 0.18, 0.35);
        } else if (p < 0.96) {
          // Right hand racks right-side M249 charging handle (palm facing left -1.42!)
          const rack = Math.sin(((p - 0.82) / 0.14) * Math.PI);
          rig.boltMesh.position.z = rig.baseBoltPos.z + rack * 0.075;
          this.tmpPos.set(0.095, 0.015, -0.01 + rack * 0.075);
          this.tmpRot.set(0.14, -0.15, -1.42);
          this.blendArmTransform(rig.rightArm, this.tmpPos, this.tmpRot, dt, 24);
          rightHandled = true;
          this.tmpPos.copy(rig.leftArm.basePos);
          this.tmpRot.copy(rig.leftArm.baseRot);
        } else {
          this.tmpPos.copy(rig.leftArm.basePos);
          this.tmpRot.copy(rig.leftArm.baseRot);
        }
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 20);
        leftHandled = true;
      } else if (rig.id === 'awp_ice' && rig.magMesh && rig.boltMesh) {
        // AWP-ICE .338: pull 5-round steel mag -> seat fresh mag -> right hand cycles 60° magnum bolt!
        const tilt = Math.sin(smoothstep(0.0, 0.92, p) * Math.PI);
        rotZ += tilt * 0.36;
        rotX += tilt * 0.14;

        let drop = 0;
        if (p >= 0.12 && p < 0.42) drop = smoothstep(0.12, 0.42, p);
        else if (p >= 0.42 && p < 0.72) drop = 1 - smoothstep(0.42, 0.72, p);
        rig.magMesh.position.set(rig.baseMagPos.x, rig.baseMagPos.y - drop * 0.25, rig.baseMagPos.z);

        if (p < 0.74) {
          const reach = smoothstep(0.0, 0.14, p);
          this.tmpPos.set(
            rig.leftArm.basePos.x - 0.004 * reach,
            rig.leftArm.basePos.y - 0.055 * reach - drop * 0.22,
            rig.leftArm.basePos.z + 0.21 * reach
          );
          this.tmpRot.set(
            rig.leftArm.baseRot.x + 0.14 * reach,
            rig.leftArm.baseRot.y + 0.12 * reach,
            rig.leftArm.baseRot.z - 0.56 * reach
          );
          this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 22);
          leftHandled = true;
        } else {
          // Right hand lifts off thumbhole grip & cycles oversized magnum bolt (palm facing left/down around bolt knob!)
          const t = (p - 0.74) / 0.26;
          const lift = Math.sin(clamp01(t * 2.2) * Math.PI * 0.5) * (t < 0.82 ? 1 : (1 - t) / 0.18);
          const pull = t > 0.2 && t < 0.82 ? Math.sin(((t - 0.2) / 0.62) * Math.PI) : 0;
          rig.boltMesh.rotation.z = lift * 1.02;
          rig.boltMesh.position.z = rig.baseBoltPos.z + pull * 0.095;
          this.tmpPos.set(
            rig.rightArm.basePos.x + 0.044,
            rig.rightArm.basePos.y + 0.115 * lift,
            rig.rightArm.basePos.z - 0.062 + pull * 0.095
          );
          this.tmpRot.set(
            rig.rightArm.baseRot.x - 0.14 * lift,
            rig.rightArm.baseRot.y - 0.18 * lift,
            rig.rightArm.baseRot.z + 0.52 * lift
          );
          this.blendArmTransform(rig.rightArm, this.tmpPos, this.tmpRot, dt, 24);
          rightHandled = true;
        }
      } else if ((rig.id === 'p99_tux' || rig.id === 'deagle_rm') && rig.magMesh && rig.boltMesh) {
        // Walther P99 Tactical Reload: cant pistol -> drop steel mag -> insert fresh mag -> rack beveled slide!
        const tilt = Math.sin(smoothstep(0.0, 0.94, p) * Math.PI);
        rotZ += tilt * 0.58;
        rotX += tilt * 0.22;

        let drop = 0;
        if (p >= 0.1 && p < 0.36) drop = smoothstep(0.1, 0.36, p);
        else if (p >= 0.36 && p < 0.68) drop = 1 - smoothstep(0.36, 0.68, p);
        rig.magMesh.position.set(
          rig.baseMagPos.x,
          rig.baseMagPos.y - drop * 0.22,
          rig.baseMagPos.z + drop * 0.058
        );

        if (p < 0.72) {
          this.tmpPos.set(
            rig.leftArm.basePos.x - 0.01,
            rig.leftArm.basePos.y - 0.04 - drop * 0.2,
            rig.leftArm.basePos.z + 0.02 + drop * 0.055
          );
          // Palm facing right/up (+1.95) guiding fresh steel mag up into grip!
          this.tmpRot.set(0.24, 0.2, 1.95);
        } else if (p < 0.94) {
          // Left hand pinches rear Gen-2 P99 slide serrations (+1.25 = overhand pinch!) and racks slide!
          const rack = Math.sin(((p - 0.72) / 0.22) * Math.PI);
          rig.boltMesh.position.z = rig.baseBoltPos.z + rack * 0.055;
          this.tmpPos.set(-0.036, 0.036, 0.02 + rack * 0.055);
          this.tmpRot.set(0.12, 0.22, 1.25);
          rotX += rack * 0.08;
        } else {
          this.tmpPos.copy(rig.leftArm.basePos);
          this.tmpRot.copy(rig.leftArm.baseRot);
        }
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 26);
        leftHandled = true;
      }
    } else {
      // Smoothly restore mag & feed cover when not reloading
      if (rig.magMesh && rig.cycleStyle !== 'pump') {
        rig.magMesh.position.lerp(rig.baseMagPos, Math.min(1, dt * 16));
        rig.magMesh.rotation.x += (rig.baseMagRot.x - rig.magMesh.rotation.x) * Math.min(1, dt * 16);
      }
      if (rig.feedCoverMesh) {
        rig.feedCoverMesh.rotation.x *= Math.exp(-dt * 16);
      }

      // =========================================================================
      // 2. ACTION HAND ANIMATIONS (GRENADE THROW / STIM INJECTOR / WEAPON INSPECT)
      // =========================================================================
      if (this.actionTimer > 0 && this.actionKind === 'grenade') {
        const t = 1 - this.actionTimer / this.actionDuration; // 0 -> 1
        const windup = smoothstep(0.0, 0.35, t);
        const throwArc = smoothstep(0.35, 0.72, t);
        const recover = smoothstep(0.72, 1.0, t);
        // Right hand stabilizes tilted weapon aside while left hand winds up & hurls grenade forward!
        rotZ -= Math.sin(t * Math.PI) * 0.34;
        pos.x += Math.sin(t * Math.PI) * 0.08;
        this.tmpPos.set(
          rig.leftArm.basePos.x - 0.08 * windup + 0.04 * throwArc,
          rig.leftArm.basePos.y + 0.14 * windup + 0.06 * Math.sin(throwArc * Math.PI) - 0.14 * throwArc * (1 - recover),
          rig.leftArm.basePos.z + 0.16 * windup - 0.34 * throwArc * (1 - recover)
        );
        this.tmpRot.set(
          rig.leftArm.baseRot.x + 0.45 * windup - 0.85 * throwArc * (1 - recover),
          rig.leftArm.baseRot.y + 0.25 * (1 - recover),
          rig.leftArm.baseRot.z - 0.55 * windup
        );
        rig.leftArm.gripFingersPivot.rotation.x = rig.leftArm.baseGripRotX * (1 - throwArc * 0.75 * (1 - recover));
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 26);
        leftHandled = true;
      } else if (this.actionTimer > 0 && this.actionKind === 'stim') {
        const t = 1 - this.actionTimer / this.actionDuration;
        const jab = Math.sin(clamp01((t - 0.15) / 0.65) * Math.PI);
        rotZ -= Math.sin(t * Math.PI) * 0.28;
        pos.x += Math.sin(t * Math.PI) * 0.06;
        this.tmpPos.set(
          rig.leftArm.basePos.x - 0.04 + jab * 0.06,
          rig.leftArm.basePos.y + 0.15 * jab,
          rig.leftArm.basePos.z + 0.2 * jab
        );
        this.tmpRot.set(
          rig.leftArm.baseRot.x + 0.55 * jab,
          rig.leftArm.baseRot.y + 0.32 * jab,
          rig.leftArm.baseRot.z - 0.45 * jab
        );
        this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 24);
        leftHandled = true;
      } else if (this.inspectTimer > 0 && this.adsAlpha < 0.1) {
        // Weapon Inspect ('F'): tilt & rotate weapon cleanly to admire both sides, barrel & articulated hands!
        const t = 1 - this.inspectTimer / this.inspectDuration; // 0 -> 1
        const showLeft = Math.sin(smoothstep(0.0, 0.52, t) * Math.PI);
        const showRight = Math.sin(smoothstep(0.46, 1.0, t) * Math.PI);
        pos.x -= (showLeft * 0.09 + showRight * 0.04);
        pos.y += (showLeft * 0.04 + showRight * 0.05);
        pos.z += (showLeft * 0.06 + showRight * 0.05);
        rotY += showLeft * 0.72 - showRight * 0.52;
        rotZ += showLeft * 0.52 - showRight * 0.44;
        rotX += (showLeft + showRight) * 0.16;
      }

      // =========================================================================
      // 3. SHOT CYCLING (SPAS-12 PUMP / AWP-ICE 60° BOLT / BLOWBACK)
      // =========================================================================
      if (rig.cycleStyle === 'pump' && rig.boltMesh) {
        const pumpPull = this.cycleAnim > 0.05 ? Math.sin(((1 - this.cycleAnim) / 0.95) * Math.PI) : 0;
        rig.boltMesh.position.z = rig.baseBoltPos.z + pumpPull * 0.115;
        if (!leftHandled && pumpPull > 0.001) {
          this.tmpPos.set(
            rig.leftArm.basePos.x,
            rig.leftArm.basePos.y - pumpPull * 0.008,
            rig.leftArm.basePos.z + pumpPull * 0.115
          );
          this.tmpRot.set(
            rig.leftArm.baseRot.x - pumpPull * 0.1,
            rig.leftArm.baseRot.y,
            rig.leftArm.baseRot.z
          );
          this.blendArmTransform(rig.leftArm, this.tmpPos, this.tmpRot, dt, 30);
          leftHandled = true;
          rotZ += pumpPull * 0.075;
        }
      } else if (rig.cycleStyle === 'bolt' && rig.boltMesh) {
        const c = 1 - this.cycleAnim;
        if (this.cycleAnim > 0.02 && c > 0.16) {
          const t = (c - 0.16) / 0.84;
          const lift = Math.sin(clamp01(t * 2.1) * Math.PI * 0.5) * (t < 0.84 ? 1 : (1 - t) / 0.16);
          const pull = t > 0.2 && t < 0.84 ? Math.sin(((t - 0.2) / 0.64) * Math.PI) : 0;
          rig.boltMesh.rotation.z = lift * 1.02;
          rig.boltMesh.position.z = rig.baseBoltPos.z + pull * 0.095;
          // Right Tux hand releases thumbhole grip, grasps oversized bolt knob, lifts 60°, pulls back & locks!
          this.tmpPos.set(
            rig.rightArm.basePos.x + 0.044,
            rig.rightArm.basePos.y + 0.115 * lift,
            rig.rightArm.basePos.z - 0.062 + pull * 0.095
          );
          this.tmpRot.set(
            rig.rightArm.baseRot.x - 0.14 * lift,
            rig.rightArm.baseRot.y - 0.18 * lift,
            rig.rightArm.baseRot.z + 0.52 * lift
          );
          rig.rightArm.gripFingersPivot.rotation.x = rig.rightArm.baseGripRotX + 0.28 * lift;
          this.blendArmTransform(rig.rightArm, this.tmpPos, this.tmpRot, dt, 26);
          rightHandled = true;
          rotZ -= lift * 0.095;
        } else {
          rig.boltMesh.rotation.z *= Math.exp(-dt * 18);
          rig.boltMesh.position.lerp(rig.baseBoltPos, Math.min(1, dt * 16));
        }
      } else if (rig.boltMesh) {
        rig.boltMesh.position.z = rig.baseBoltPos.z + this.recoilKickZ * 0.58;
      }
    }

    // Smoothly return any non-overridden hands to natural organic grip pose with subtle breathing & recoil feel!
    const breathMicro = Math.sin(this.idleTime * 2.1) * 0.0022 * (1 - this.adsAlpha * 0.8);
    if (!leftHandled) {
      this.tmpPos.set(
        rig.leftArm.basePos.x,
        rig.leftArm.basePos.y + breathMicro,
        rig.leftArm.basePos.z + this.recoilKickZ * 0.08
      );
      this.blendArmTransform(rig.leftArm, this.tmpPos, rig.leftArm.baseRot, dt, 18);
      rig.leftArm.gripFingersPivot.rotation.x +=
        (rig.leftArm.baseGripRotX - rig.leftArm.gripFingersPivot.rotation.x) * Math.min(1, dt * 16);
    }
    if (!rightHandled) {
      this.tmpPos.set(
        rig.rightArm.basePos.x,
        rig.rightArm.basePos.y - breathMicro * 0.6,
        rig.rightArm.basePos.z + this.recoilKickZ * 0.14
      );
      this.tmpRot.set(
        rig.rightArm.baseRot.x + this.recoilKickPitch * 0.22,
        rig.rightArm.baseRot.y,
        rig.rightArm.baseRot.z
      );
      this.blendArmTransform(rig.rightArm, this.tmpPos, this.tmpRot, dt, 20);
      rig.rightArm.gripFingersPivot.rotation.x +=
        (rig.rightArm.baseGripRotX - rig.rightArm.gripFingersPivot.rotation.x) * Math.min(1, dt * 16);
    }

    // Dynamically aim both glossy-black Tux forearms from their wrists straight back to the shoulders!
    this.updateForearmTransform(rig.leftArm);
    this.updateForearmTransform(rig.rightArm);

    this.weaponHolder.rotation.set(rotX, rotY, rotZ);

    // Muzzle flash decay
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleSprite.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    const hideForScope = spec.hasScope && this.adsAlpha > 0.72;
    this.weaponHolder.visible = !hideForScope;

    return { adsAlpha: this.adsAlpha, hideForScope };
  }

  private updateSlot3ViewModel(
    dt: number,
    aiming: boolean,
    sprinting: boolean,
    crouching: boolean,
    moveSpeed: number,
    strafeInput: number,
    sliding: boolean
  ): { adsAlpha: number; hideForScope: boolean } {
    const s3 = this.activeSlot3Id ? this.slot3Rigs.get(this.activeSlot3Id) : null;
    if (!s3) return { adsAlpha: 0, hideForScope: false };

    this.idleTime += dt;
    if (this.drawAlpha < 1) {
      this.drawAlpha = Math.min(1, this.drawAlpha + dt * 5.0);
    }
    if (this.slot3Anim > 0) {
      const rate = s3.id === 'blade' ? 3.5 : s3.id === 'rpg' ? 1.35 : s3.id === 'defib' ? 2.1 : 2.8;
      this.slot3Anim = Math.max(0, this.slot3Anim - dt * rate);
    }
    if (this.rpgReloadAnim > 0 && this.slot3Anim < 0.35) {
      this.rpgReloadAnim = Math.max(0, this.rpgReloadAnim - dt * 0.95);
    }
    if (this.shieldBlockFlash > 0) {
      this.shieldBlockFlash = Math.max(0, this.shieldBlockFlash - dt * 5.2);
    }
    if (this.inspectTimer > 0) {
      if (aiming || sprinting || this.slot3Anim > 0.02) this.inspectTimer = 0;
      else this.inspectTimer = Math.max(0, this.inspectTimer - dt);
    }
    if (this.actionDip > 0) {
      this.actionDip = Math.max(0, this.actionDip - dt * 3.1);
    }

    const recoilDecay = Math.exp(-dt * 14);
    this.recoilKickZ *= recoilDecay;
    this.recoilKickPitch *= recoilDecay;
    this.recoilRoll *= recoilDecay;
    this.triggerPull *= Math.exp(-dt * 22);

    const swayDecay = Math.exp(-dt * 11);
    this.swayX *= swayDecay;
    this.swayY *= swayDecay;

    const targetAds = aiming && s3.canAds && !sprinting && this.rpgReloadAnim <= 0.05 ? 1 : 0;
    this.adsAlpha += (targetAds - this.adsAlpha) * Math.min(1, dt * 11);

    const targetSprint = sprinting && this.adsAlpha < 0.15 && !sliding ? 1 : 0;
    this.sprintAlpha += (targetSprint - this.sprintAlpha) * Math.min(1, dt * 11);
    const targetSlide = sliding && this.adsAlpha < 0.35 ? 1 : 0;
    this.slideAlpha += (targetSlide - this.slideAlpha) * Math.min(1, dt * 12);

    if (moveSpeed > 0.4) {
      this.bobPhase += dt * (sprinting ? 11.4 : crouching ? 5.8 : 8.2);
    } else {
      this.bobPhase += dt * 1.6;
    }
    const bobAmp = (moveSpeed > 0.4 ? (sprinting ? 0.015 : 0.008) : 0.0022) * (1 - this.adsAlpha * 0.85);
    const bobX = Math.cos(this.bobPhase) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp * 1.1;

    const pos = this.weaponHolder.position;
    pos.lerpVectors(s3.hipPos, s3.adsPos, this.adsAlpha);
    pos.x += bobX + this.swayX * (1 - this.adsAlpha * 0.8);
    pos.y -= bobY - this.swayY * (1 - this.adsAlpha * 0.8) + this.actionDip * 0.12;
    pos.z += this.recoilKickZ;

    let rotX = this.recoilKickPitch - this.actionDip * 0.28;
    let rotY = this.swayX * 0.55;
    let rotZ = this.recoilRoll - strafeInput * 0.045 * (1 - this.adsAlpha * 0.85) + this.slideAlpha * 0.28;

    if (this.sprintAlpha > 0.001) {
      rotX -= (s3.id === 'shield' ? 0.07 : s3.id === 'blade' ? 0.12 : 0.18) * this.sprintAlpha;
      rotY += (s3.id === 'rpg' ? 0.28 : 0.06) * this.sprintAlpha;
      rotZ += (s3.id === 'blade' ? 0.26 : 0.12) * this.sprintAlpha;
      pos.y -= 0.025 * this.sprintAlpha;
    }
    if (this.drawAlpha < 1) {
      const inv = 1 - this.drawAlpha;
      const ease = inv * inv;
      pos.y -= ease * 0.26;
      rotX -= ease * 0.42;
      rotZ += ease * 0.18;
    }

    // Dynamic status LEDs & reactive effects
    if (s3.pulseMesh) {
      if (s3.id === 'shield') {
        s3.pulseMesh.visible = true;
      } else {
        s3.pulseMesh.visible = Math.sin(this.idleTime * 9.5) > -0.15;
      }
    }
    if (s3.shieldHitFlash) {
      s3.shieldHitFlash.visible = this.shieldBlockFlash > 0.04;
      if (s3.shieldHitFlash.visible) {
        s3.shieldHitFlash.scale.setScalar(0.8 + (1 - this.shieldBlockFlash) * 0.55);
        s3.shieldHitFlash.rotation.z = this.idleTime * 9;
      }
    }
    if (s3.readyLedMesh && s3.id === 'shield') {
      // Rear OLED bar widens & pulses brightly when bracing RMB!
      const braceScale = 0.65 + this.adsAlpha * 0.4 + Math.sin(this.idleTime * 5) * 0.04;
      s3.readyLedMesh.scale.set(braceScale, 1, 1);
    }
    if (s3.triggerMesh) {
      s3.triggerMesh.rotation.x = -this.triggerPull * 0.45;
    }
    if (s3.chargeBars && s3.chargeBars.length > 0) {
      const pulseIdx = Math.floor(this.idleTime * 4) % 3;
      for (let i = 0; i < s3.chargeBars.length; i++) {
        s3.chargeBars[i].visible = this.slot3Anim > 0.1 ? true : (i % 3) <= pulseIdx || i % 3 < 2;
      }
    }

    const animT = 1 - this.slot3Anim; // 0 -> 1 over action
    const animSin = Math.sin(this.slot3Anim * Math.PI);
    const breathMicro = Math.sin(this.idleTime * 2.1) * 0.0022;
    let leftHandled = false;
    let rightHandled = false;

    // -------------------------------------------------------------------------
    // BESPOKE PER-SLOT-3 COMBAT, RELOAD & 'F' INSPECT CHOREOGRAPHY
    // -------------------------------------------------------------------------
    if (s3.id === 'shield') {
      if (this.slot3Anim > 0.01) {
        // 2-stage weighty Shield Bash: brief windup -> explosive forward ram + yaw follow-through!
        const wind = smoothstep(0.0, 0.22, animT) * (1 - smoothstep(0.22, 0.45, animT));
        const thrust = Math.sin(clamp01((animT - 0.18) / 0.72) * Math.PI);
        pos.z += wind * 0.04 - thrust * 0.17;
        pos.x -= wind * 0.03 - thrust * 0.11;
        rotY += wind * 0.14 - thrust * 0.36;
        rotZ -= thrust * 0.12;
      } else if (this.inspectTimer > 0) {
        const t = 1 - this.inspectTimer / this.inspectDuration;
        const swing = Math.sin(t * Math.PI);
        pos.x += swing * 0.09;
        pos.y += swing * 0.03;
        rotY -= swing * 0.48;
        rotZ += Math.sin(t * Math.PI * 2) * 0.12;
      }
    } else if (s3.id === 'defib' && s3.leftPart && s3.rightPart) {
      if (this.slot3Anim > 0.01 && this.slot3AnimMode === 'primary') {
        // Authentic Battlefield Defib Charge-Clap -> High-Voltage Forward Thrust!
        const clap = Math.sin(clamp01(animT / 0.42) * Math.PI);
        const thrust = Math.sin(clamp01((animT - 0.32) / 0.68) * Math.PI);
        const inward = clap * 0.068 + thrust * 0.035;
        const fwd = thrust * 0.115 - clap * 0.02;
        const lift = clap * 0.032 + thrust * 0.018;
        s3.leftPart.position.set(-0.12 + inward, -0.012 + lift, -0.145 - fwd);
        s3.rightPart.position.set(0.12 - inward, -0.012 + lift, -0.145 - fwd);
        s3.leftPart.rotation.set(0.19 - thrust * 0.25, 0.28 + clap * 0.28, 0.24 - clap * 0.2);
        s3.rightPart.rotation.set(0.19 - thrust * 0.25, -0.28 - clap * 0.28, -0.24 + clap * 0.2);
        if (s3.arcMesh) {
          s3.arcMesh.visible = animT > 0.12 && animT < 0.78;
          s3.arcMesh.position.set(0, -0.008 + lift, -0.195 - fwd * 0.6);
          s3.arcMesh.rotation.z = Math.sin(this.idleTime * 90) * 0.22;
          s3.arcMesh.scale.set(0.7 + Math.random() * 0.4, 0.85 + Math.random() * 0.4, 1);
        }
        this.tmpPos.set(s3.leftArm.basePos.x + inward, s3.leftArm.basePos.y + lift, s3.leftArm.basePos.z - fwd);
        this.blendArmTransform(s3.leftArm, this.tmpPos, s3.leftArm.baseRot, dt, 28);
        this.tmpPos.set(s3.rightArm.basePos.x - inward, s3.rightArm.basePos.y + lift, s3.rightArm.basePos.z - fwd);
        this.blendArmTransform(s3.rightArm, this.tmpPos, s3.rightArm.baseRot, dt, 28);
        leftHandled = true;
        rightHandled = true;
      } else if (this.slot3Anim > 0.01 && this.slot3AnimMode === 'secondary') {
        // Left paddle aims forward & snaps back firing the emerald Stim-Dart!
        const kick = animSin;
        s3.leftPart.position.set(-0.12 + kick * 0.045, -0.012 + kick * 0.032, -0.145 - kick * 0.085);
        s3.leftPart.rotation.set(0.19 + kick * 0.18, 0.28 - kick * 0.22, 0.24);
        s3.rightPart.position.set(0.12, -0.012, -0.145);
        if (s3.arcMesh) s3.arcMesh.visible = false;
        this.tmpPos.set(s3.leftArm.basePos.x + kick * 0.045, s3.leftArm.basePos.y + kick * 0.032, s3.leftArm.basePos.z - kick * 0.085);
        this.blendArmTransform(s3.leftArm, this.tmpPos, s3.leftArm.baseRot, dt, 28);
        leftHandled = true;
      } else if (this.inspectTimer > 0) {
        // Diagnostic test spark rub!
        const t = 1 - this.inspectTimer / this.inspectDuration;
        const rub = Math.sin(smoothstep(0.12, 0.85, t) * Math.PI);
        const jitter = Math.sin(t * Math.PI * 10) * 0.012 * rub;
        s3.leftPart.position.set(-0.12 + rub * 0.062, -0.012 + rub * 0.03 + jitter, -0.145 - rub * 0.02);
        s3.rightPart.position.set(0.12 - rub * 0.062, -0.012 + rub * 0.03 - jitter, -0.145 - rub * 0.02);
        if (s3.arcMesh) {
          s3.arcMesh.visible = t > 0.28 && t < 0.72;
          s3.arcMesh.rotation.z = Math.sin(this.idleTime * 80) * 0.25;
        }
        this.tmpPos.set(s3.leftArm.basePos.x + rub * 0.062, s3.leftArm.basePos.y + rub * 0.03 + jitter, s3.leftArm.basePos.z);
        this.blendArmTransform(s3.leftArm, this.tmpPos, s3.leftArm.baseRot, dt, 24);
        this.tmpPos.set(s3.rightArm.basePos.x - rub * 0.062, s3.rightArm.basePos.y + rub * 0.03 - jitter, s3.rightArm.basePos.z);
        this.blendArmTransform(s3.rightArm, this.tmpPos, s3.rightArm.baseRot, dt, 24);
        leftHandled = true;
        rightHandled = true;
      } else {
        s3.leftPart.position.set(-0.12, -0.012, -0.145);
        s3.rightPart.position.set(0.12, -0.012, -0.145);
        s3.leftPart.rotation.set(0.19, 0.28, 0.24);
        s3.rightPart.rotation.set(0.19, -0.28, -0.24);
        if (s3.arcMesh) s3.arcMesh.visible = false;
      }
    } else if (s3.id === 'rpg') {
      if (this.rpgReloadAnim > 0.01 && this.slot3Anim < 0.35 && s3.warheadMesh) {
        // Authentic RPG-7 Warhead Muzzle Load Animation!
        const p = 1 - this.rpgReloadAnim; // 0 -> 1
        const tilt = Math.sin(smoothstep(0.0, 0.95, p) * Math.PI);
        rotZ += tilt * 0.38;
        rotX -= tilt * 0.22;
        rotY += tilt * 0.24;
        pos.y -= tilt * 0.05;
        const slideIn = smoothstep(0.18, 0.76, p);
        s3.warheadMesh.visible = p > 0.12 && this.slot3AmmoCached > 0;
        s3.warheadMesh.position.set(0, 0, -(1 - slideIn) * 0.28);
        // Left hand reaches forward to push fresh PG-7V rocket into the front steel tube
        const reach = Math.sin(smoothstep(0.06, 0.88, p) * Math.PI);
        this.tmpPos.set(
          s3.leftArm.basePos.x - 0.03 * reach,
          s3.leftArm.basePos.y + 0.075 * reach,
          s3.leftArm.basePos.z - 0.22 * reach + slideIn * 0.14 * reach
        );
        this.tmpRot.set(s3.leftArm.baseRot.x + 0.18 * reach, s3.leftArm.baseRot.y + 0.2 * reach, s3.leftArm.baseRot.z);
        this.blendArmTransform(s3.leftArm, this.tmpPos, this.tmpRot, dt, 22);
        leftHandled = true;
      } else {
        if (s3.warheadMesh) s3.warheadMesh.position.set(0, 0, 0);
        if (this.inspectTimer > 0 && this.adsAlpha < 0.1) {
          const t = 1 - this.inspectTimer / this.inspectDuration;
          const show = Math.sin(t * Math.PI);
          pos.x -= show * 0.08;
          pos.y += show * 0.04;
          rotY += show * 0.62;
          rotZ += show * 0.35;
        }
      }
    } else if (s3.id === 'c4' && s3.leftPart && s3.rightPart) {
      if (this.slot3Anim > 0.01 && this.slot3AnimMode === 'primary') {
        // Left hand winds up & whips sticky C4 brick forward cleanly!
        const wind = smoothstep(0.0, 0.24, animT) * (1 - smoothstep(0.24, 0.45, animT));
        const toss = Math.sin(clamp01((animT - 0.18) / 0.72) * Math.PI);
        s3.leftPart.position.set(-0.12 + toss * 0.08, -0.015 - wind * 0.04 + toss * 0.085, -0.16 + wind * 0.06 - toss * 0.22);
        s3.leftPart.rotation.set(0.24 - toss * 0.65, 0.28 - toss * 0.25, -0.16);
        this.tmpPos.set(s3.leftArm.basePos.x + toss * 0.08, s3.leftArm.basePos.y + toss * 0.08, s3.leftArm.basePos.z - toss * 0.22);
        this.blendArmTransform(s3.leftArm, this.tmpPos, s3.leftArm.baseRot, dt, 28);
        leftHandled = true;
      } else {
        s3.leftPart.position.set(-0.12, -0.015, -0.16);
        s3.leftPart.rotation.set(0.24, 0.28, -0.16);
      }

      if (this.slot3Anim > 0.01 && this.slot3AnimMode === 'secondary') {
        // Right hand raises M57 clacker centrally & physically double-squeezes the hinged steel bail!
        const raise = Math.sin(animT * Math.PI);
        const doubleClick = Math.abs(Math.sin(animT * Math.PI * 2));
        s3.rightPart.position.set(0.125 - raise * 0.055, -0.02 + raise * 0.052, -0.14 - raise * 0.035);
        s3.rightPart.rotation.set(0.18 - raise * 0.22, -0.24 + raise * 0.18, 0.12);
        if (s3.clackerLever) s3.clackerLever.rotation.x = doubleClick * 0.58;
        this.tmpPos.set(s3.rightArm.basePos.x - raise * 0.055, s3.rightArm.basePos.y + raise * 0.052, s3.rightArm.basePos.z - raise * 0.035);
        this.blendArmTransform(s3.rightArm, this.tmpPos, s3.rightArm.baseRot, dt, 28);
        s3.rightArm.gripFingersPivot.rotation.x = s3.rightArm.baseGripRotX - doubleClick * 0.32;
        rightHandled = true;
      } else if (this.inspectTimer > 0) {
        const t = 1 - this.inspectTimer / this.inspectDuration;
        const checkC4 = Math.sin(smoothstep(0.0, 0.52, t) * Math.PI);
        const checkClacker = Math.sin(smoothstep(0.45, 1.0, t) * Math.PI);
        s3.leftPart.position.set(-0.12 + checkC4 * 0.07, -0.015 + checkC4 * 0.055, -0.16 + checkC4 * 0.02);
        s3.leftPart.rotation.set(0.24 + checkC4 * 0.45, 0.28 - checkC4 * 0.35, -0.16);
        s3.rightPart.position.set(0.125 - checkClacker * 0.06, -0.02 + checkClacker * 0.05, -0.14);
        if (s3.clackerLever) s3.clackerLever.rotation.x = Math.sin(checkClacker * Math.PI * 2) * 0.35;
        this.tmpPos.set(s3.leftArm.basePos.x + checkC4 * 0.07, s3.leftArm.basePos.y + checkC4 * 0.055, s3.leftArm.basePos.z + checkC4 * 0.02);
        this.blendArmTransform(s3.leftArm, this.tmpPos, s3.leftArm.baseRot, dt, 20);
        this.tmpPos.set(s3.rightArm.basePos.x - checkClacker * 0.06, s3.rightArm.basePos.y + checkClacker * 0.05, s3.rightArm.basePos.z);
        this.blendArmTransform(s3.rightArm, this.tmpPos, s3.rightArm.baseRot, dt, 20);
        leftHandled = true;
        rightHandled = true;
      } else {
        s3.rightPart.position.set(0.125, -0.02, -0.14);
        s3.rightPart.rotation.set(0.18, -0.24, 0.12);
        if (s3.clackerLever) s3.clackerLever.rotation.x *= Math.exp(-dt * 18);
      }
    } else if (s3.id === 'blade' && s3.leftPart && s3.rightPart) {
      if (this.slot3Anim > 0.01 && this.slot3AnimMode === 'primary') {
        // Alternating 2-combo tactical blade slash (Diagonal Downward -> Reverse Backhand Sweep!)
        const slash = Math.sin(clamp01(animT / 0.85) * Math.PI);
        if (!this.slot3ComboAlt) {
          s3.rightPart.position.set(0.11 - slash * 0.26, -0.018 - slash * 0.055, -0.15 - slash * 0.14);
          s3.rightPart.rotation.set(0.3 - slash * 0.95, -0.26 + slash * 1.18, 0.22 + slash * 1.05);
          this.tmpPos.set(s3.rightArm.basePos.x - slash * 0.23, s3.rightArm.basePos.y - slash * 0.05, s3.rightArm.basePos.z - slash * 0.14);
        } else {
          // Crisp horizontal backhand sweep across chest!
          s3.rightPart.position.set(0.11 - 0.18 * (1 - animT) + slash * 0.12, -0.018 + slash * 0.03, -0.15 - slash * 0.15);
          s3.rightPart.rotation.set(0.3 - slash * 0.42, -0.26 - slash * 1.08, 0.22 - slash * 1.35);
          this.tmpPos.set(s3.rightArm.basePos.x - 0.12 + slash * 0.14, s3.rightArm.basePos.y + slash * 0.03, s3.rightArm.basePos.z - slash * 0.14);
        }
        this.blendArmTransform(s3.rightArm, this.tmpPos, s3.rightArm.baseRot, dt, 32);
        rightHandled = true;
      } else if (this.inspectTimer > 0) {
        // Stylish Recon Tanto wrist-roll blade inspect!
        const t = 1 - this.inspectTimer / this.inspectDuration;
        const lift = Math.sin(t * Math.PI);
        const twirl = smoothstep(0.15, 0.85, t) * Math.PI * 2;
        s3.rightPart.position.set(0.11 - lift * 0.08, -0.018 + lift * 0.055, -0.15 + lift * 0.02);
        s3.rightPart.rotation.set(0.3 + lift * 0.35, -0.26 + lift * 0.55, 0.22 + twirl);
        this.tmpPos.set(s3.rightArm.basePos.x - lift * 0.08, s3.rightArm.basePos.y + lift * 0.055, s3.rightArm.basePos.z + lift * 0.02);
        this.blendArmTransform(s3.rightArm, this.tmpPos, s3.rightArm.baseRot, dt, 22);
        rightHandled = true;
      } else {
        s3.rightPart.position.set(0.11, -0.018, -0.15);
        s3.rightPart.rotation.set(0.3, -0.26, 0.22);
      }

      if (this.slot3Anim > 0.01 && this.slot3AnimMode === 'secondary') {
        // Left hand winds up & whips aerodynamic throwing knife forward!
        const throwArc = animSin;
        s3.leftPart.position.set(-0.13 + throwArc * 0.11, -0.04 + throwArc * 0.095, -0.15 - throwArc * 0.24);
        s3.leftPart.rotation.set(0.18 - throwArc * 1.1, 0.28 - throwArc * 0.25, -0.22);
        this.tmpPos.set(s3.leftArm.basePos.x + throwArc * 0.11, s3.leftArm.basePos.y + throwArc * 0.09, s3.leftArm.basePos.z - throwArc * 0.23);
        this.blendArmTransform(s3.leftArm, this.tmpPos, s3.leftArm.baseRot, dt, 32);
        leftHandled = true;
      } else {
        s3.leftPart.position.set(-0.13, -0.04, -0.15);
        s3.leftPart.rotation.set(0.18, 0.28, -0.22);
      }
    }

    if (!leftHandled) {
      this.tmpPos.set(s3.leftArm.basePos.x, s3.leftArm.basePos.y + breathMicro, s3.leftArm.basePos.z);
      this.blendArmTransform(s3.leftArm, this.tmpPos, s3.leftArm.baseRot, dt, 18);
    }
    if (!rightHandled) {
      this.tmpPos.set(s3.rightArm.basePos.x, s3.rightArm.basePos.y - breathMicro * 0.6, s3.rightArm.basePos.z);
      this.blendArmTransform(s3.rightArm, this.tmpPos, s3.rightArm.baseRot, dt, 18);
      s3.rightArm.gripFingersPivot.rotation.x +=
        (s3.rightArm.baseGripRotX - s3.rightArm.gripFingersPivot.rotation.x) * Math.min(1, dt * 16);
    }

    this.updateForearmTransform(s3.leftArm);
    this.updateForearmTransform(s3.rightArm);
    this.weaponHolder.rotation.set(rotX, rotY, rotZ);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleSprite.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    this.weaponHolder.visible = true;
    return { adsAlpha: this.adsAlpha, hideForScope: false };
  }

  dispose(): void {
    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    for (const t of this.disposableTexs) t.dispose();
  }
}
