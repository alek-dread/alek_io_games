import * as THREE from 'three';
import type { ClassId, Team, WeaponId } from '../types';
import { createTuxSoldierRig, type TuxAssetCache, type TuxSoldierRig } from '../entities/tuxModel';
import { stepInterpolatedTransform, type InterpolatedTransform, type NetEntityState } from './protocol';

/**
 * Replicated 3D Tux soldier (represents a remote human friend on Host/Client, or a host-synced bot on Client).
 */
export class RemoteSoldier {
  readonly id: string;
  name: string;
  isBot: boolean;
  team: Team;
  classId: ClassId;
  weaponId: WeaponId;

  rig: TuxSoldierRig;
  readonly pos = new THREE.Vector3();

  private current: InterpolatedTransform;
  private target: InterpolatedTransform;
  speed = 0;
  crouching = false;
  reloading = false;
  alive = true;
  vehicleId: string | null = null;
  hp = 100;
  kills = 0;
  deaths = 0;
  score = 0;
  spotted = false;
  spottedTimer = 0;
  firing = false;
  fireVisibleTimer = 0;

  private cache: TuxAssetCache;
  private castShadow: boolean;
  private parentScene: THREE.Scene;

  constructor(
    state: NetEntityState,
    cache: TuxAssetCache,
    parentScene: THREE.Scene,
    castShadow: boolean
  ) {
    this.id = state.id;
    this.name = state.name;
    this.isBot = state.isBot;
    this.team = state.team;
    this.classId = state.classId;
    this.weaponId = state.weaponId;
    this.cache = cache;
    this.parentScene = parentScene;
    this.castShadow = castShadow;

    this.current = { x: state.x, y: state.y, z: state.z, yaw: state.yaw, pitch: state.pitch };
    this.target = { ...this.current };
    this.pos.set(state.x, state.y, state.z);

    this.rig = createTuxSoldierRig(cache, state.team, state.classId, state.weaponId, castShadow);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = state.yaw;
    parentScene.add(this.rig.root);

    this.applyNetState(state);
  }

  applyNetState(state: NetEntityState): void {
    // Rebuild rig cleanly if friend changed team, class headgear, or equipped weapon
    if (state.team !== this.team || state.classId !== this.classId || state.weaponId !== this.weaponId) {
      this.parentScene.remove(this.rig.root);
      this.team = state.team;
      this.classId = state.classId;
      this.weaponId = state.weaponId;
      this.rig = createTuxSoldierRig(this.cache, this.team, this.classId, this.weaponId, this.castShadow);
      this.parentScene.add(this.rig.root);
    }

    this.name = state.name;
    this.isBot = state.isBot;
    this.target.x = state.x;
    this.target.y = state.y;
    this.target.z = state.z;
    this.target.yaw = state.yaw;
    this.target.pitch = state.pitch;
    this.speed = state.speed;
    this.crouching = state.crouching;
    this.reloading = state.reloading;
    this.alive = state.alive;
    this.hp = state.hp;
    this.kills = state.kills;
    this.deaths = state.deaths;
    this.score = state.score;
    this.spotted = state.spotted;
    this.firing = state.firing;
    if (state.firing) this.fireVisibleTimer = Math.max(this.fireVisibleTimer, 1.8);
  }

  getEyePosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + (this.crouching ? 1.12 : 1.42), this.pos.z);
  }

  triggerFireVisual(): void {
    this.rig.triggerMuzzleFlash();
    this.fireVisibleTimer = 2.4;
  }

  update(dt: number, cameraPos: THREE.Vector3, detailDistance = 68): void {
    stepInterpolatedTransform(this.current, this.target, dt);
    this.pos.set(this.current.x, this.current.y, this.current.z);

    this.spottedTimer = Math.max(0, this.spottedTimer - dt);
    this.fireVisibleTimer = Math.max(0, this.fireVisibleTimer - dt);

    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.current.yaw;

    const lodFar = this.pos.distanceTo(cameraPos) > detailDistance;
    // Hide long-dead remote corpses cleanly after collapse finishes
    if (this.vehicleId || (!this.alive && this.rig.deathProgress >= 0.99)) {
      this.rig.root.visible = false;
    } else {
      this.rig.root.visible = true;
      this.rig.setPose(dt, this.speed, this.crouching, this.current.pitch, this.alive, lodFar, this.reloading);
    }
  }

  setCastShadow(enabled: boolean): void {
    this.castShadow = enabled;
    this.rig.setCastShadow(enabled);
  }

  rebindAssetCache(cache: TuxAssetCache): void {
    this.parentScene.remove(this.rig.root);
    this.cache = cache;
    this.rig = createTuxSoldierRig(this.cache, this.team, this.classId, this.weaponId, this.castShadow);
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.current.yaw;
    this.rig.root.visible = this.alive;
    this.parentScene.add(this.rig.root);
  }

  dispose(): void {
    this.parentScene.remove(this.rig.root);
  }
}
