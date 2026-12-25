import * as THREE from 'three';
import type { Language, Team, VehicleHudState, VehicleType } from '../types';
import type { CollisionWorld } from '../engine/collision';
import type { TextureLibrary } from '../engine/textures';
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
  turretTurnRate: number;
  radius: number;
  halfW: number;
  halfL: number;
  height: number;
  turretY: number;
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
  ramKillSpeed: number;
}

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  tank: {
    type: 'tank',
    codeName: 'MBT «TUX-90»',
    maxHp: 520,
    maxSpeed: 16.5,
    boostMult: 1.15,
    reverseSpeed: 8.5,
    accel: 11.5,
    brake: 17.0,
    turnRate: 1.45,
    pivotInPlace: true,
    turretTurnRate: 3.0,
    radius: 2.75,
    halfW: 1.95,
    halfL: 3.35,
    height: 2.65,
    turretY: 2.05,
    gunEyeForward: 0.7,
    cameraDist: 10.6,
    cameraHeight: 4.3,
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
    heavyApMult: 0.24,
    explosiveMult: 1.0,
    rearCritMult: 1.5,
    ramKillSpeed: 5.5,
  },
  ifv: {
    type: 'ifv',
    codeName: 'IFV «BASH-80»',
    maxHp: 340,
    maxSpeed: 22.5,
    boostMult: 1.22,
    reverseSpeed: 11.0,
    accel: 15.5,
    brake: 20.5,
    turnRate: 1.82,
    pivotInPlace: true,
    turretTurnRate: 4.4,
    radius: 2.45,
    halfW: 1.72,
    halfL: 3.05,
    height: 2.45,
    turretY: 1.98,
    gunEyeForward: 0.55,
    cameraDist: 9.4,
    cameraHeight: 3.9,
    primaryAmmo: 10,
    primaryReloadSec: 2.2,
    primaryCooldownSec: 0.22,
    primaryDamage: 56,
    primarySplashRadius: 3.4,
    primaryShellSpeed: 138,
    secondaryCooldownSec: 4.5,
    secondaryDamage: 180,
    hasSecondary: true,
    smallArmsMult: 0.12,
    heavyApMult: 0.48,
    explosiveMult: 1.12,
    rearCritMult: 1.45,
    ramKillSpeed: 6.5,
  },
  buggy: {
    type: 'buggy',
    codeName: 'BUGGY «SUDO-4x4»',
    maxHp: 195,
    maxSpeed: 30.0,
    boostMult: 1.28,
    reverseSpeed: 13.0,
    accel: 23.0,
    brake: 27.0,
    turnRate: 2.35,
    pivotInPlace: false,
    turretTurnRate: 6.2,
    radius: 1.95,
    halfW: 1.35,
    halfL: 2.35,
    height: 2.15,
    turretY: 1.92,
    gunEyeForward: 0.35,
    cameraDist: 7.8,
    cameraHeight: 3.25,
    primaryAmmo: 50,
    primaryReloadSec: 2.1,
    primaryCooldownSec: 0.11,
    primaryDamage: 30,
    primarySplashRadius: 0,
    primaryShellSpeed: 235,
    secondaryCooldownSec: 0,
    secondaryDamage: 0,
    hasSecondary: false,
    smallArmsMult: 0.55,
    heavyApMult: 0.85,
    explosiveMult: 1.28,
    rearCritMult: 1.2,
    ramKillSpeed: 8.0,
  },
};

export interface VehicleAssetCache {
  hullMat: THREE.MeshLambertMaterial;
  hullDesertMat: THREE.MeshLambertMaterial;
  trackMat: THREE.MeshLambertMaterial;
  steelDarkMat: THREE.MeshLambertMaterial;
  glassMat: THREE.MeshPhongMaterial;
  lampMat: THREE.MeshBasicMaterial;
  tailLampMat: THREE.MeshBasicMaterial;
  stripeBlueMat: THREE.MeshLambertMaterial;
  stripeRedMat: THREE.MeshLambertMaterial;
  stripeNeutralMat: THREE.MeshLambertMaterial;
  disposableGeos: THREE.BufferGeometry[];
  dispose: () => void;
}

export function createVehicleAssetCache(textures: TextureLibrary): VehicleAssetCache {
  const hullMat = new THREE.MeshLambertMaterial({ map: textures.armorPlate, color: 0x6b7766 });
  const hullDesertMat = new THREE.MeshLambertMaterial({ map: textures.armorPlate, color: 0xb09a74 });
  const trackMat = new THREE.MeshLambertMaterial({ color: 0x22262b });
  const steelDarkMat = new THREE.MeshLambertMaterial({ color: 0x343b44 });
  const glassMat = new THREE.MeshPhongMaterial({ color: 0x16324f, specular: 0x93c5fd, shininess: 110 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff2c2 });
  const tailLampMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const stripeBlueMat = new THREE.MeshLambertMaterial({ color: 0x0ea5e9 });
  const stripeRedMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
  const stripeNeutralMat = new THREE.MeshLambertMaterial({ color: 0xeab308 });
  const disposableGeos: THREE.BufferGeometry[] = [];

  return {
    hullMat,
    hullDesertMat,
    trackMat,
    steelDarkMat,
    glassMat,
    lampMat,
    tailLampMat,
    stripeBlueMat,
    stripeRedMat,
    stripeNeutralMat,
    disposableGeos,
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      hullMat.dispose();
      hullDesertMat.dispose();
      trackMat.dispose();
      steelDarkMat.dispose();
      glassMat.dispose();
      lampMat.dispose();
      tailLampMat.dispose();
      stripeBlueMat.dispose();
      stripeRedMat.dispose();
      stripeNeutralMat.dispose();
    },
  };
}

export interface VehicleRaycastHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  localZ: number;
  rearHit: boolean;
}

export interface VehicleDamageResult {
  appliedDamage: number;
  destroyed: boolean;
  ricochet: boolean;
  rearCrit: boolean;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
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

  private cache: VehicleAssetCache;
  private wheels: THREE.Object3D[] = [];
  private teamStripeMeshes: THREE.Mesh[] = [];
  private barrelGroup = new THREE.Group();
  private muzzleFlashMesh: THREE.Mesh;
  private muzzleFlashTimer = 0;

  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  hullPitch = 0;
  hullRoll = 0;
  speed = 0;

  turretYaw = 0;
  turretPitch = 0;
  barrelRecoil = 0;

  hp: number;
  readonly maxHp: number;
  alive = true;
  respawnTimer = 0;

  team: Team | null;
  driverId: string | null = null;
  driverIsBot = false;
  driverName = '';

  weaponSlot: 'primary' | 'secondary' = 'primary';
  primaryAmmo: number;
  primaryCooldown = 0;
  primaryReloadTimer = 0;
  secondaryCooldown = 0;

  smokeAccum = 0;
  engineSoundAccum = 0;
  abandonedTimer = 0;
  repairing = false;
  spottedTimer = 0;
  fireVisibleTimer = 0;

  // Scratch vectors
  private tmpPos = new THREE.Vector3();
  private tmpNormal = new THREE.Vector3();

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
    this.turretGroup.position.set(0, this.spec.turretY, this.type === 'buggy' ? 0.15 : -0.15);
    this.turretGroup.add(this.gunPivot);
    this.gunPivot.add(this.barrelGroup);

    const flashGeo = new THREE.SphereGeometry(this.type === 'tank' ? 0.72 : this.type === 'ifv' ? 0.36 : 0.22, 6, 6);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd25a });
    cache.disposableGeos.push(flashGeo);
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlashMesh.visible = false;
    this.muzzleNode.add(this.muzzleFlashMesh);

    if (this.type === 'tank') this.buildTankMesh(castShadow);
    else if (this.type === 'ifv') this.buildIfvMesh(castShadow);
    else this.buildBuggyMesh(castShadow);

    this.setVisualTeam(this.team);
  }

  private addPart(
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
    isTeamStripe = false
  ): THREE.Mesh {
    this.cache.disposableGeos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rotX, rotY, rotZ);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    if (isTeamStripe) this.teamStripeMeshes.push(m);
    return m;
  }

  private buildTankMesh(castShadow: boolean): void {
    const c = this.cache;
    // Lower armored chassis + sloped front glacis (nose at -Z!)
    this.addPart(this.hullGroup, new THREE.BoxGeometry(3.45, 1.08, 6.2), c.hullDesertMat, 0, 1.02, 0.0, castShadow);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(3.35, 0.72, 1.45), c.hullDesertMat, 0, 1.08, -3.15, castShadow, -0.45);
    // Twin armored track sponsons + road wheels
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.68, 0.96, 6.45), c.trackMat, -1.78, 0.56, 0, castShadow);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.68, 0.96, 6.45), c.trackMat, 1.78, 0.56, 0, castShadow);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.84, 0.34, 6.55), c.hullMat, -1.76, 1.15, 0, castShadow);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.84, 0.34, 6.55), c.hullMat, 1.76, 1.15, 0, castShadow);
    // Spinning track road wheels
    for (const wz of [-2.4, -1.2, 0.0, 1.2, 2.4]) {
      const wGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.72, 10);
      wGeo.rotateZ(Math.PI / 2);
      const wL = this.addPart(this.hullGroup, wGeo, c.steelDarkMat, -1.8, 0.44, wz, false);
      const wR = this.addPart(this.hullGroup, wGeo.clone(), c.steelDarkMat, 1.8, 0.44, wz, false);
      this.wheels.push(wL, wR);
    }
    // Headlights, rear exhaust deck & team ID stripes
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.42, 0.24, 0.14), c.lampMat, -1.15, 1.32, -3.55, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.42, 0.24, 0.14), c.lampMat, 1.15, 1.32, -3.55, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(2.6, 0.25, 1.25), c.steelDarkMat, 0, 1.62, 2.25, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.28, 0.22, 0.14), c.tailLampMat, -1.25, 1.25, 3.12, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.28, 0.22, 0.14), c.tailLampMat, 1.25, 1.25, 3.12, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.14, 0.26, 4.2), c.stripeNeutralMat, -2.2, 1.16, 0, false, 0, 0, 0, true);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.14, 0.26, 4.2), c.stripeNeutralMat, 2.2, 1.16, 0, false, 0, 0, 0, true);

    // Armored Turret + ERA Cheek Plates + Commander Cupola + Radio Antenna
    this.addPart(this.turretGroup, new THREE.BoxGeometry(2.65, 0.88, 3.35), c.hullDesertMat, 0, 0.12, 0.15, castShadow);
    this.addPart(this.turretGroup, new THREE.BoxGeometry(2.45, 0.65, 1.1), c.hullMat, 0, 0.08, -1.6, castShadow, -0.32);
    this.addPart(this.turretGroup, new THREE.CylinderGeometry(0.46, 0.5, 0.34, 10), c.steelDarkMat, 0.65, 0.68, 0.55, castShadow);
    this.addPart(this.turretGroup, new THREE.BoxGeometry(2.74, 0.2, 1.6), c.stripeNeutralMat, 0, 0.38, 0.55, false, 0, 0, 0, true);
    this.addPart(this.turretGroup, new THREE.CylinderGeometry(0.03, 0.04, 2.2, 5), c.steelDarkMat, -0.95, 1.5, 1.35, false);

    // 125mm Smoothbore Main Cannon + Thermal Sleeve + Bore Evacuator + Coaxial MG
    this.gunPivot.position.set(0, 0.1, -1.65);
    this.addPart(this.barrelGroup, new THREE.BoxGeometry(0.75, 0.52, 0.72), c.steelDarkMat, 0, 0, -0.15, castShadow);
    this.addPart(this.barrelGroup, new THREE.CylinderGeometry(0.11, 0.14, 4.6, 10), c.steelDarkMat, 0, 0, -2.5, castShadow, Math.PI / 2);
    this.addPart(this.barrelGroup, new THREE.CylinderGeometry(0.18, 0.18, 0.72, 10), c.hullMat, 0, 0, -2.1, castShadow, Math.PI / 2);
    this.addPart(this.barrelGroup, new THREE.CylinderGeometry(0.045, 0.045, 1.25, 6), c.trackMat, 0.36, -0.05, -0.8, false, Math.PI / 2);
    this.muzzleNode.position.set(0, 0, -4.85);
    this.barrelGroup.add(this.muzzleNode);
  }

  private buildIfvMesh(castShadow: boolean): void {
    const c = this.cache;
    // Sloped 8x8 Amphibious IFV Hull
    this.addPart(this.hullGroup, new THREE.BoxGeometry(3.05, 1.22, 5.7), c.hullMat, 0, 1.12, 0.05, castShadow);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(2.85, 0.85, 1.2), c.hullMat, 0, 1.1, -2.85, castShadow, -0.5);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(2.1, 0.34, 0.24), c.glassMat, 0, 1.56, -2.55, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.38, 0.22, 0.14), c.lampMat, -1.02, 1.15, -3.22, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.38, 0.22, 0.14), c.lampMat, 1.02, 1.15, -3.22, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.14, 0.24, 3.8), c.stripeNeutralMat, -1.56, 1.48, 0.2, false, 0, 0, 0, true);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.14, 0.24, 3.8), c.stripeNeutralMat, 1.56, 1.48, 0.2, false, 0, 0, 0, true);

    // 8 Heavy Armored Tires (4 per side)
    for (const wz of [-2.05, -0.7, 0.7, 2.05]) {
      const wGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.44, 12);
      wGeo.rotateZ(Math.PI / 2);
      const wL = this.addPart(this.hullGroup, wGeo, c.trackMat, -1.62, 0.56, wz, castShadow);
      const wR = this.addPart(this.hullGroup, wGeo.clone(), c.trackMat, 1.62, 0.56, wz, castShadow);
      this.wheels.push(wL, wR);
    }

    // Low-Profile Autocannon Turret + Side ATGM Launcher Pod
    this.addPart(this.turretGroup, new THREE.BoxGeometry(1.95, 0.72, 2.25), c.hullDesertMat, 0, 0.15, 0.0, castShadow);
    this.addPart(this.turretGroup, new THREE.BoxGeometry(2.04, 0.18, 1.4), c.stripeNeutralMat, 0, 0.35, 0.1, false, 0, 0, 0, true);
    this.addPart(this.turretGroup, new THREE.BoxGeometry(0.48, 0.44, 1.35), c.steelDarkMat, 1.18, 0.28, -0.1, castShadow); // ATGM pod

    // 30mm Rapid Autocannon Barrel
    this.gunPivot.position.set(0, 0.18, -1.05);
    this.addPart(this.barrelGroup, new THREE.CylinderGeometry(0.075, 0.095, 3.2, 8), c.steelDarkMat, 0, 0, -1.65, castShadow, Math.PI / 2);
    this.muzzleNode.position.set(0, 0, -3.3);
    this.barrelGroup.add(this.muzzleNode);
  }

  private buildBuggyMesh(castShadow: boolean): void {
    const c = this.cache;
    // Fast Tactical Gun-Truck / Armored Recon Buggy
    this.addPart(this.hullGroup, new THREE.BoxGeometry(2.35, 0.72, 4.4), c.hullDesertMat, 0, 0.85, 0, castShadow);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(2.25, 0.52, 1.45), c.hullMat, 0, 1.05, -1.45, castShadow); // engine hood
    this.addPart(this.hullGroup, new THREE.BoxGeometry(2.45, 0.36, 0.28), c.steelDarkMat, 0, 0.82, -2.28, castShadow); // front bullbar
    this.addPart(this.hullGroup, new THREE.BoxGeometry(1.95, 0.55, 0.12), c.glassMat, 0, 1.56, -0.78, false, -0.22); // windshield
    // Roll cage posts & roof ring
    for (const [rx, rz] of [
      [-1.05, -0.68],
      [1.05, -0.68],
      [-1.05, 1.35],
      [1.05, 1.35],
    ]) {
      this.addPart(this.hullGroup, new THREE.CylinderGeometry(0.06, 0.06, 1.12, 6), c.steelDarkMat, rx, 1.65, rz, false);
    }
    this.addPart(this.hullGroup, new THREE.BoxGeometry(2.15, 0.12, 2.2), c.steelDarkMat, 0, 2.15, 0.32, castShadow);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.32, 0.2, 0.12), c.lampMat, -0.82, 1.02, -2.22, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.32, 0.2, 0.12), c.lampMat, 0.82, 1.02, -2.22, false);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.12, 0.22, 3.0), c.stripeNeutralMat, -1.21, 0.98, 0.15, false, 0, 0, 0, true);
    this.addPart(this.hullGroup, new THREE.BoxGeometry(0.12, 0.22, 3.0), c.stripeNeutralMat, 1.21, 0.98, 0.15, false, 0, 0, 0, true);

    // 4 Oversized Off-Road Tires
    for (const [wx, wz] of [
      [-1.26, -1.45],
      [1.26, -1.45],
      [-1.26, 1.45],
      [1.26, 1.45],
    ]) {
      const wGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.42, 12);
      wGeo.rotateZ(Math.PI / 2);
      const wheel = this.addPart(this.hullGroup, wGeo, c.trackMat, wx, 0.56, wz, castShadow);
      this.wheels.push(wheel);
    }

    // 360-degree Roof-Mounted .50cal Heavy Machine Gun + Gun Shield
    this.addPart(this.turretGroup, new THREE.CylinderGeometry(0.45, 0.48, 0.16, 10), c.steelDarkMat, 0, 0.28, 0, false);
    this.addPart(this.turretGroup, new THREE.BoxGeometry(0.75, 0.45, 0.08), c.hullMat, 0, 0.52, -0.35, castShadow);
    this.gunPivot.position.set(0, 0.54, -0.15);
    this.addPart(this.barrelGroup, new THREE.BoxGeometry(0.22, 0.22, 0.72), c.steelDarkMat, 0, 0, -0.2, false);
    this.addPart(this.barrelGroup, new THREE.CylinderGeometry(0.04, 0.05, 1.65, 6), c.trackMat, 0, 0.02, -1.15, false, Math.PI / 2);
    this.muzzleNode.position.set(0, 0.02, -2.02);
    this.barrelGroup.add(this.muzzleNode);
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
      if (mesh.isMesh && mesh !== this.muzzleFlashMesh) {
        mesh.castShadow = enabled;
      }
    });
  }

  resetToSpawn(collision: CollisionWorld, flagOwner?: Team | null): void {
    const sy = collision.sampleFloorHeight(this.spawnDef.x, collision.sampleTerrainHeight(this.spawnDef.x, this.spawnDef.z) + 4, this.spawnDef.z, 1.2).y;
    this.pos.set(this.spawnDef.x, sy, this.spawnDef.z);
    this.vel.set(0, 0, 0);
    this.yaw = this.spawnDef.yaw;
    this.turretYaw = this.spawnDef.yaw;
    this.turretPitch = 0;
    this.hullPitch = 0;
    this.hullRoll = 0;
    this.speed = 0;
    this.barrelRecoil = 0;
    this.hp = this.maxHp;
    this.alive = true;
    this.respawnTimer = 0;
    this.driverId = null;
    this.driverIsBot = false;
    this.driverName = '';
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
    this.root.visible = true;
    this.syncTransforms();
  }

  board(driverId: string, driverName: string, team: Team, isBot: boolean): void {
    this.driverId = driverId;
    this.driverName = driverName;
    this.driverIsBot = isBot;
    this.abandonedTimer = 0;
    this.setVisualTeam(team);
  }

  disembark(): void {
    this.driverId = null;
    this.driverIsBot = false;
    this.driverName = '';
  }

  triggerMuzzleVisual(recoilMag = 0.55): void {
    this.barrelRecoil = Math.min(0.75, recoilMag);
    this.muzzleFlashTimer = this.type === 'tank' ? 0.095 : 0.055;
    this.muzzleFlashMesh.visible = true;
    this.muzzleFlashMesh.scale.setScalar(0.85 + Math.random() * 0.45);
    this.fireVisibleTimer = 3.2;
  }

  canFirePrimary(): boolean {
    return this.alive && this.primaryCooldown <= 0 && this.primaryReloadTimer <= 0 && this.primaryAmmo > 0;
  }

  consumePrimaryShot(): void {
    this.primaryAmmo = Math.max(0, this.primaryAmmo - 1);
    this.primaryCooldown = this.spec.primaryCooldownSec;
    if (this.primaryAmmo <= 0) {
      this.primaryReloadTimer = this.spec.primaryReloadSec;
    }
    this.triggerMuzzleVisual(this.type === 'tank' ? 0.65 : this.type === 'ifv' ? 0.24 : 0.1);
  }

  canFireSecondary(): boolean {
    return this.alive && this.spec.hasSecondary && this.secondaryCooldown <= 0;
  }

  consumeSecondaryShot(): void {
    this.secondaryCooldown = this.spec.secondaryCooldownSec;
    this.triggerMuzzleVisual(this.type === 'ifv' ? 0.28 : 0.06);
  }

  /**
   * Steps vehicle driving physics, terrain pitch/roll conformance, turret tracking, and collision pushout.
   */
  updatePhysics(
    dt: number,
    throttle: number,
    steer: number,
    boost: boolean,
    desiredTurretYaw: number | null,
    desiredTurretPitch: number | null,
    collision: CollisionWorld,
    allVehicles: MilitaryVehicle[]
  ): void {
    if (!this.alive) return;

    this.spottedTimer = Math.max(0, this.spottedTimer - dt);
    this.fireVisibleTimer = Math.max(0, this.fireVisibleTimer - dt);
    this.primaryCooldown = Math.max(0, this.primaryCooldown - dt);
    this.secondaryCooldown = Math.max(0, this.secondaryCooldown - dt);
    this.barrelRecoil *= Math.exp(-dt * 9.5);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) this.muzzleFlashMesh.visible = false;
    }

    if (this.primaryReloadTimer > 0) {
      this.primaryReloadTimer -= dt;
      if (this.primaryReloadTimer <= 0) {
        this.primaryAmmo = this.spec.primaryAmmo;
        this.primaryReloadTimer = 0;
      }
    }

    // Longitudinal speed dynamics
    const maxFwd = this.spec.maxSpeed * (boost ? this.spec.boostMult : 1.0);
    if (Math.abs(throttle) > 0.05) {
      const targetSpd = throttle > 0 ? maxFwd * throttle : -this.spec.reverseSpeed * Math.abs(throttle);
      const braking = (throttle > 0 && this.speed < -0.5) || (throttle < 0 && this.speed > 0.5);
      const rate = braking ? this.spec.brake : this.spec.accel;
      if (this.speed < targetSpd) this.speed = Math.min(targetSpd, this.speed + rate * dt);
      else this.speed = Math.max(targetSpd, this.speed - rate * dt);
    } else {
      // Natural rolling drag (stops cleanly on hills when unoccupied!)
      const drag = this.driverId ? 7.5 : 15.0;
      if (Math.abs(this.speed) <= drag * dt) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * drag * dt;
    }

    // Hull steering (Tanks/IFVs pivot cleanly in place; Buggy steers proportional to rolling velocity!)
    if (Math.abs(steer) > 0.01) {
      if (this.spec.pivotInPlace) {
        const turnSign = this.speed < -1.0 ? -1 : 1;
        this.yaw = normalizeAngle(this.yaw - steer * this.spec.turnRate * turnSign * dt);
      } else {
        const speedFactor = Math.min(1, Math.abs(this.speed) / 4.2);
        const turnSign = this.speed < -0.2 ? -1 : 1;
        this.yaw = normalizeAngle(this.yaw - steer * this.spec.turnRate * speedFactor * turnSign * dt);
      }
    }

    // Forward vector: (-sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    this.vel.x = fwdX * this.speed;
    this.vel.z = fwdZ * this.speed;
    this.vel.y -= 24.0 * dt;

    // Resolve against terrain, bridges, ramps, walls & perimeter bounds!
    const preX = this.pos.x;
    const preZ = this.pos.z;
    const moveRes = collision.resolveCharacterMove(this.pos, this.vel, this.spec.radius, this.spec.height, dt);
    if (moveRes.hitWall) {
      // Dampen speed cleanly on head-on wall impact while allowing gentle wall scraping
      const actualMove = Math.hypot(this.pos.x - preX, this.pos.z - preZ) / Math.max(0.001, dt);
      this.speed = Math.sign(this.speed) * Math.min(Math.abs(this.speed), actualMove + 1.2);
    }

    // Vehicle-vs-vehicle elastic separation (prevents tanks overlapping inside each other!)
    for (let i = 0; i < allVehicles.length; i++) {
      const other = allVehicles[i];
      if (other === this || !other.alive) continue;
      const dx = this.pos.x - other.pos.x;
      const dz = this.pos.z - other.pos.z;
      const minDist = this.spec.radius + other.spec.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        const overlap = (minDist - d) * 0.55;
        const nx = dx / d;
        const nz = dz / d;
        this.pos.x += nx * overlap;
        this.pos.z += nz * overlap;
        other.pos.x -= nx * overlap * 0.45;
        other.pos.z -= nz * overlap * 0.45;
        this.speed *= 0.82;
      }
    }

    // 4-Corner Terrain/Bridge Conformance for realistic hull pitch & roll!
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const sampleY = (ox: number, oz: number) =>
      collision.sampleFloorHeight(this.pos.x + ox, this.pos.y + 0.8, this.pos.z + oz, 0.5).y;
    const hFront = sampleY(fwdX * this.spec.halfL * 0.85, fwdZ * this.spec.halfL * 0.85);
    const hBack = sampleY(-fwdX * this.spec.halfL * 0.85, -fwdZ * this.spec.halfL * 0.85);
    const hRight = sampleY(rightX * this.spec.halfW * 0.85, rightZ * this.spec.halfW * 0.85);
    const hLeft = sampleY(-rightX * this.spec.halfW * 0.85, -rightZ * this.spec.halfW * 0.85);

    const targetPitch = Math.max(-0.34, Math.min(0.34, Math.atan2(hFront - hBack, this.spec.halfL * 1.7)));
    const targetRoll = Math.max(-0.28, Math.min(0.28, Math.atan2(hLeft - hRight, this.spec.halfW * 1.7)));
    const alignAlpha = Math.min(1, dt * 8.5);
    this.hullPitch += (targetPitch - this.hullPitch) * alignAlpha;
    this.hullRoll += (targetRoll - this.hullRoll) * alignAlpha;

    // Spin wheels proportionally to forward distance traveled
    const wheelDelta = (this.speed * dt) / 0.55;
    for (let i = 0; i < this.wheels.length; i++) {
      this.wheels[i].rotation.x -= wheelDelta;
    }

    // Smooth independent turret slewing & gun elevation
    if (desiredTurretYaw !== null) {
      const diff = normalizeAngle(desiredTurretYaw - this.turretYaw);
      const maxStep = this.spec.turretTurnRate * dt;
      if (Math.abs(diff) <= maxStep) this.turretYaw = desiredTurretYaw;
      else this.turretYaw = normalizeAngle(this.turretYaw + Math.sign(diff) * maxStep);
    }
    if (desiredTurretPitch !== null) {
      const clampedPitch = Math.max(-0.15, Math.min(0.45, desiredTurretPitch));
      this.turretPitch += (clampedPitch - this.turretPitch) * Math.min(1, dt * 10);
    }

    this.syncTransforms();
  }

  syncTransforms(): void {
    this.root.position.copy(this.pos);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.y = this.yaw;
    this.hullGroup.rotation.order = 'XYZ';
    this.hullGroup.rotation.x = this.hullPitch;
    this.hullGroup.rotation.z = this.hullRoll;
    this.turretGroup.rotation.y = normalizeAngle(this.turretYaw - this.yaw);
    this.gunPivot.rotation.x = this.turretPitch;
    this.barrelGroup.position.z = this.barrelRecoil;
  }

  /**
   * Applies incoming ballistic or explosive damage respecting vehicle armor tier and rear-armor crits!
   */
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
      return { appliedDamage: applied, destroyed: true, ricochet: false, rearCrit };
    }
    return { appliedDamage: applied, destroyed: false, ricochet: false, rearCrit };
  }

  /**
   * Exact oriented bounding box (OBB) raycast in vehicle yaw-aligned space for crisp hit detection!
   */
  raycastHitbox(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): VehicleRaycastHit | null {
    if (!this.alive) return null;

    // Fast broad-phase sphere reject
    const cx = this.pos.x;
    const cy = this.pos.y + this.spec.height * 0.5;
    const cz = this.pos.z;
    const rx = cx - origin.x;
    const ry = cy - origin.y;
    const rz = cz - origin.z;
    const proj = rx * dir.x + ry * dir.y + rz * dir.z;
    const boundR = this.spec.halfL + 1.4;
    if (proj < -boundR || proj > maxDist + boundR) return null;
    const perpSq = rx * rx + ry * ry + rz * rz - proj * proj;
    if (perpSq > boundR * boundR) return null;

    // Transform ray into hull local XZ frame (rotate by -yaw)
    const c = Math.cos(-this.yaw);
    const s = Math.sin(-this.yaw);
    const ox = (origin.x - this.pos.x) * c + (origin.z - this.pos.z) * s;
    const oy = origin.y - this.pos.y;
    const oz = -(origin.x - this.pos.x) * s + (origin.z - this.pos.z) * c;

    const dx = dir.x * c + dir.z * s;
    const dy = dir.y;
    const dz = -dir.x * s + dir.z * c;

    const minX = -this.spec.halfW;
    const maxX = this.spec.halfW;
    const minY = 0.15;
    const maxY = this.spec.height;
    const minZ = -this.spec.halfL;
    const maxZ = this.spec.halfL;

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
    const rearHit = localHitZ > this.spec.halfL * 0.42;

    // Rotate local normal back to world (+yaw)
    const cw = Math.cos(this.yaw);
    const sw = Math.sin(this.yaw);
    const worldNx = hitNx * cw + hitNz * sw;
    const worldNz = -hitNx * sw + hitNz * cw;

    return {
      distance: tmin,
      point: this.tmpPos.copy(origin).addScaledVector(dir, tmin).clone(),
      normal: this.tmpNormal.set(worldNx, hitNy, worldNz).normalize().clone(),
      localZ: localHitZ,
      rearHit,
    };
  }

  getMuzzleWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.muzzleNode.getWorldPosition(out);
  }

  getGunForwardDir(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.turretPitch);
    return out
      .set(-Math.sin(this.turretYaw) * cp, Math.sin(this.turretPitch), -Math.cos(this.turretYaw) * cp)
      .normalize();
  }

  getGunnerEyePos(out = new THREE.Vector3()): THREE.Vector3 {
    const fwdX = -Math.sin(this.turretYaw);
    const fwdZ = -Math.cos(this.turretYaw);
    return out.set(
      this.pos.x + fwdX * this.spec.gunEyeForward,
      this.pos.y + this.spec.turretY + (this.type === 'buggy' ? 0.68 : 0.56),
      this.pos.z + fwdZ * this.spec.gunEyeForward
    );
  }

  getSafeExitPosition(collision: CollisionWorld, out = new THREE.Vector3()): THREE.Vector3 {
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const dist = this.spec.halfW + 1.45;
    const candidates: Array<[number, number]> = [
      [this.pos.x - rightX * dist, this.pos.z - rightZ * dist],
      [this.pos.x + rightX * dist, this.pos.z + rightZ * dist],
      [this.pos.x - fwdX * (this.spec.halfL + 1.5), this.pos.z - fwdZ * (this.spec.halfL + 1.5)],
      [this.pos.x + fwdX * (this.spec.halfL + 1.5), this.pos.z + fwdZ * (this.spec.halfL + 1.5)],
    ];
    for (const [cx, cz] of candidates) {
      const clampedX = Math.max(-collision.playableBound + 2, Math.min(collision.playableBound - 2, cx));
      const clampedZ = Math.max(-collision.playableBound + 2, Math.min(collision.playableBound - 2, cz));
      const cy = collision.sampleFloorHeight(clampedX, this.pos.y + 1.0, clampedZ, 0.45).y;
      const probe = new THREE.Vector3(clampedX, cy + 0.05, clampedZ);
      const vel = new THREE.Vector3();
      const res = collision.resolveCharacterMove(probe, vel, 0.44, 1.78, 0.016);
      if (!res.hitWall) {
        return out.copy(probe);
      }
    }
    return out.set(this.pos.x, this.pos.y + this.spec.height + 0.25, this.pos.z);
  }

  getHudState(
    cameraMode: 'third' | 'first',
    opticsActive: boolean,
    opticsRange: number | null,
    lang?: Language
  ): VehicleHudState {
    const vt = getVehicleText(this.type, lang);
    const reloadProg =
      this.primaryReloadTimer > 0
        ? Math.max(0, Math.min(1, 1 - this.primaryReloadTimer / Math.max(0.1, this.spec.primaryReloadSec)))
        : 0;
    return {
      id: this.id,
      type: this.type,
      name: vt.name,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      speedKmh: Math.round(Math.abs(this.speed) * 3.6),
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
    };
  }

  dispose(): void {
    (this.muzzleFlashMesh.material as THREE.Material).dispose();
  }
}
