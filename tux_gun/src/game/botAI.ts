import * as THREE from 'three';
import type { CapturePointState, ClassId, Difficulty, GameMode, Team, WeaponId } from '../types';
import { BLUE_BOT_NAMES, CLASSES, RED_BOT_NAMES, WEAPONS } from '../config/weapons';
import type { CollisionWorld } from '../engine/collision';
import type { NavNode } from '../world/mapBuilder';
import { createTuxSoldierRig, type TuxAssetCache, type TuxSoldierRig } from '../entities/tuxModel';

export interface BotCombatTarget {
  id: string;
  team: Team;
  pos: THREE.Vector3;
  eyePos: THREE.Vector3;
  alive: boolean;
  crouching: boolean;
}

export interface BotShotEvent {
  bot: TuxBot;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  weaponId: WeaponId;
}

export interface BotGrenadeEvent {
  bot: TuxBot;
  origin: THREE.Vector3;
  vel: THREE.Vector3;
}

const BOT_RADIUS = 0.44;
const BOT_HEIGHT = 1.72;

const DIFFICULTY_TUNING: Record<
  Difficulty,
  { spreadMult: number; reactionSec: number; sightRange: number; burstCadence: number }
> = {
  easy: { spreadMult: 2.05, reactionSec: 0.72, sightRange: 64, burstCadence: 1.45 },
  normal: { spreadMult: 1.32, reactionSec: 0.42, sightRange: 84, burstCadence: 1.15 },
  veteran: { spreadMult: 0.85, reactionSec: 0.24, sightRange: 108, burstCadence: 0.96 },
};

export interface BotVehicleTuning {
  vehicleSightRange: number;
  infantrySightRange: number;
  reactionSec: number;
  flankReactionMult: number;
  aimJitterRad: number;
  tankShotPauseSec: number;
  rapidBurstRounds: number;
  rapidBurstPauseSec: number;
  atgmMinCooldownSec: number;
  cruiseThrottle: number;
  maxBotVehiclesPerTeam: number;
}

/**
 * Measured, fair tuning for AI-crewed military vehicles so infantry can flank with RPG/C4
 * and armored duels remain tactical rather than instant aimbot suppression.
 */
export const BOT_VEHICLE_TUNING: Record<Difficulty, BotVehicleTuning> = {
  easy: {
    vehicleSightRange: 84,
    infantrySightRange: 50,
    reactionSec: 1.65,
    flankReactionMult: 1.85,
    aimJitterRad: 0.1,
    tankShotPauseSec: 2.6,
    rapidBurstRounds: 3,
    rapidBurstPauseSec: 1.9,
    atgmMinCooldownSec: 9.5,
    cruiseThrottle: 0.56,
    maxBotVehiclesPerTeam: 2,
  },
  normal: {
    vehicleSightRange: 98,
    infantrySightRange: 64,
    reactionSec: 1.15,
    flankReactionMult: 1.65,
    aimJitterRad: 0.072,
    tankShotPauseSec: 1.75,
    rapidBurstRounds: 4,
    rapidBurstPauseSec: 1.45,
    atgmMinCooldownSec: 7.5,
    cruiseThrottle: 0.64,
    maxBotVehiclesPerTeam: 3,
  },
  veteran: {
    vehicleSightRange: 116,
    infantrySightRange: 78,
    reactionSec: 0.68,
    flankReactionMult: 1.4,
    aimJitterRad: 0.046,
    tankShotPauseSec: 1.05,
    rapidBurstRounds: 5,
    rapidBurstPauseSec: 1.0,
    atgmMinCooldownSec: 5.8,
    cruiseThrottle: 0.72,
    maxBotVehiclesPerTeam: 3,
  },
};

/**
 * Lightweight A* on our 51-node tactical NavGraph with slight stochastic route jitter
 * so squads flank across Hangar, Radar Hill, Cargo Yard & Bridge instead of stacking!
 */
export function findNavPath(nodes: NavNode[], startId: number, goalId: number, jitterSeed = 0): number[] {
  if (startId === goalId || startId < 0 || goalId < 0 || startId >= nodes.length || goalId >= nodes.length) {
    return [goalId];
  }
  const goal = nodes[goalId];
  const open: number[] = [startId];
  const cameFrom = new Int32Array(nodes.length).fill(-1);
  const gScore = new Float32Array(nodes.length).fill(Infinity);
  const fScore = new Float32Array(nodes.length).fill(Infinity);
  const closed = new Uint8Array(nodes.length);

  gScore[startId] = 0;
  fScore[startId] = Math.hypot(nodes[startId].x - goal.x, nodes[startId].z - goal.z);

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
    }
    const current = open[bestIdx];
    if (current === goalId) {
      const path: number[] = [];
      let cur = current;
      while (cur !== -1 && cur !== startId) {
        path.push(cur);
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }
    open.splice(bestIdx, 1);
    closed[current] = 1;

    const curNode = nodes[current];
    for (let i = 0; i < curNode.neighbors.length; i++) {
      const nbId = curNode.neighbors[i];
      if (closed[nbId]) continue;
      const nb = nodes[nbId];
      const baseDist = Math.hypot(nb.x - curNode.x, nb.z - curNode.z);
      // Deterministic lightweight flank variance per bot
      const jitter = 1 + (((nbId * 37 + jitterSeed * 13) % 11) / 11) * 0.28;
      const tentative = gScore[current] + baseDist * jitter;
      if (tentative < gScore[nbId]) {
        cameFrom[nbId] = current;
        gScore[nbId] = tentative;
        fScore[nbId] = tentative + Math.hypot(nb.x - goal.x, nb.z - goal.z);
        if (!open.includes(nbId)) open.push(nbId);
      }
    }
  }
  return [goalId];
}

export function findNearestNavNode(nodes: NavNode[], x: number, z: number): number {
  let best = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const dx = nodes[i].x - x;
    const dz = nodes[i].z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = i;
    }
  }
  return best;
}

export class TuxBot {
  readonly id: string;
  readonly name: string;
  readonly team: Team;
  readonly classId: ClassId;
  readonly weaponId: WeaponId;
  readonly rig: TuxSoldierRig;
  readonly seed: number;

  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  aimPitch = 0;

  alive = true;
  hp = 100;
  maxHp = 100;
  crouching = false;
  respawnTimer = 0;
  corpseTimer = 0;

  kills = 0;
  deaths = 0;
  score = 0;

  spottedTimer = 0;
  fireVisibleTimer = 0;
  vehicleId: string | null = null;
  vehicleExitCooldown = 0;

  private path: number[] = [];
  private pathTargetFlagId: string | null = null;
  private goalPoint = new THREE.Vector3();
  private repathTimer = 0;
  private scanTimer = 0;
  private targetId: string | null = null;
  private reactionTimer = 0;
  private fireCooldown = 0;
  private magAmmo = 30;
  private reloadTimer = 0;
  private strafeDir = 1;
  private strafeTimer = 0;
  private grenadeCooldown = 14;
  private supportCooldown = 9;
  private stuckTimer = 0;
  private lastCheckPos = new THREE.Vector3();

  private tmpEye = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();

  constructor(
    id: string,
    index: number,
    team: Team,
    classId: ClassId,
    cache: TuxAssetCache,
    castShadow: boolean
  ) {
    this.id = id;
    this.seed = index + (team === 'red' ? 50 : 1);
    const pool = team === 'blue' ? BLUE_BOT_NAMES : RED_BOT_NAMES;
    this.name = pool[index % pool.length];
    this.team = team;
    this.classId = classId;
    const clsSpec = CLASSES[classId];
    // Vary bot primary weapons across each class's authentic arsenal!
    this.weaponId = clsSpec.allowedWeapons[index % clsSpec.allowedWeapons.length] ?? clsSpec.defaultPrimary;
    this.maxHp = clsSpec.maxHp + Math.round(clsSpec.startArmor * 0.5);
    this.hp = this.maxHp;
    this.magAmmo = WEAPONS[this.weaponId].magSize;
    this.rig = createTuxSoldierRig(cache, team, classId, this.weaponId, castShadow);
    this.scanTimer = Math.random() * 0.35;
    this.repathTimer = Math.random() * 1.5;
    this.grenadeCooldown = classId === 'assault' || classId === 'engineer' ? 6 + Math.random() * 10 : 10 + Math.random() * 14;
    this.supportCooldown = 5 + Math.random() * 6;
  }

  get isReloading(): boolean {
    return this.reloadTimer > 0;
  }

  getEyePosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + (this.crouching ? 1.12 : 1.42), this.pos.z);
  }

  spawnAt(point: THREE.Vector3, lookYaw: number): void {
    this.pos.copy(point);
    this.vel.set(0, 0, 0);
    this.lastCheckPos.copy(point);
    this.yaw = lookYaw;
    this.aimPitch = 0;
    this.alive = true;
    this.hp = this.maxHp;
    this.crouching = false;
    this.respawnTimer = 0;
    this.corpseTimer = 0;
    this.path = [];
    this.targetId = null;
    this.repathTimer = 0.2;
    this.magAmmo = WEAPONS[this.weaponId].magSize;
    this.reloadTimer = 0;
    this.spottedTimer = 0;
    this.fireVisibleTimer = 0;
    this.vehicleId = null;
    this.vehicleExitCooldown = 0;
    this.rig.root.visible = true;
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
  }

  reviveInPlace(): void {
    this.alive = true;
    this.hp = Math.round(this.maxHp * 0.8);
    this.respawnTimer = 0;
    this.corpseTimer = 0;
    this.vel.set(0, 0, 0);
    this.crouching = false;
    this.rig.deathProgress = 0;
    this.rig.root.visible = true;
    this.rig.root.position.copy(this.pos);
  }

  takeDamage(amount: number): boolean {
    if (!this.alive) return false;
    this.hp -= amount;
    this.rig.triggerFlinch();
    // Alert bot when hit so it reacts rapidly
    this.scanTimer = Math.min(this.scanTimer, 0.08);
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deaths++;
      this.respawnTimer = 6.0 + Math.random() * 2.5;
      this.corpseTimer = 5.5; // BF2 revive window for Medics!
      this.spottedTimer = 0;
      return true;
    }
    return false;
  }

  update(
    dt: number,
    mode: GameMode,
    difficulty: Difficulty,
    collision: CollisionWorld,
    navNodes: NavNode[],
    flags: CapturePointState[],
    targets: BotCombatTarget[],
    cameraPos: THREE.Vector3,
    onShot: (ev: BotShotEvent) => void,
    onGrenade: (ev: BotGrenadeEvent) => void,
    onRequestRespawn: (bot: TuxBot) => void
  ): void {
    const distToCam = this.pos.distanceTo(cameraPos);
    const lodFar = distToCam > 68;

    if (!this.alive) {
      this.vehicleId = null;
      this.respawnTimer -= dt;
      this.corpseTimer -= dt;
      if (this.corpseTimer <= 0) {
        this.rig.root.visible = false;
      } else {
        this.rig.setPose(dt, 0, false, 0, false, lodFar);
      }
      if (this.respawnTimer <= 0) {
        onRequestRespawn(this);
      }
      return;
    }

    const tune = DIFFICULTY_TUNING[difficulty];
    const wep = WEAPONS[this.weaponId];
    const cls = CLASSES[this.classId];

    this.spottedTimer = Math.max(0, this.spottedTimer - dt);
    this.fireVisibleTimer = Math.max(0, this.fireVisibleTimer - dt);
    this.vehicleExitCooldown = Math.max(0, this.vehicleExitCooldown - dt);
    if (this.vehicleId !== null) {
      // Bot is operating a military vehicle; vehicle AI handles movement & turret fire.
      this.rig.root.visible = false;
      return;
    }
    this.rig.root.visible = true;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.grenadeCooldown = Math.max(0, this.grenadeCooldown - dt);
    this.supportCooldown = Math.max(0, this.supportCooldown - dt);
    this.repathTimer -= dt;
    this.scanTimer -= dt;
    this.strafeTimer -= dt;

    // Medic bots passively self-heal faster (BF2 field medic trait!)
    if (this.classId === 'medic' && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 7.5 * dt);
    }

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.magAmmo = wep.magSize;
      }
    }

    // 1. Periodic target acquisition (throttled ~3–4 Hz per bot for rock-solid weak-PC FPS!)
    const eye = this.getEyePosition(this.tmpEye);
    let activeTarget: BotCombatTarget | null = null;
    if (this.targetId) {
      const found = targets.find((t) => t.id === this.targetId);
      if (found && found.alive && found.team !== this.team) {
        activeTarget = found;
      } else {
        this.targetId = null;
      }
    }

    if (this.scanTimer <= 0) {
      this.scanTimer = 0.24 + Math.random() * 0.16;
      let bestTarget: BotCombatTarget | null = null;
      let bestScore = Infinity;

      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        if (!t.alive || t.team === this.team) continue;
        const d = eye.distanceTo(t.eyePos);
        if (d > tune.sightRange) continue;
        if (d < bestScore && collision.hasLineOfSight(eye, t.eyePos)) {
          bestScore = d;
          bestTarget = t;
        }
      }

      if (bestTarget) {
        if (bestTarget.id !== this.targetId) {
          this.targetId = bestTarget.id;
          this.reactionTimer = tune.reactionSec * (0.75 + Math.random() * 0.5);
        }
        activeTarget = bestTarget;
      } else if (activeTarget) {
        // Lose target if out of sight or range
        if (eye.distanceTo(activeTarget.eyePos) > tune.sightRange * 1.15 || !collision.hasLineOfSight(eye, activeTarget.eyePos)) {
          this.targetId = null;
          activeTarget = null;
        }
      }
    }

    // 2. Strategic Objective & Navigation Path Planning
    if (this.repathTimer <= 0 || this.path.length === 0) {
      this.repathTimer = 3.2 + Math.random() * 2.5;
      const startNode = findNearestNavNode(navNodes, this.pos.x, this.pos.z);
      const goalNode = this.chooseStrategicGoalNode(mode, navNodes, flags);
      this.path = findNavPath(navNodes, startNode, goalNode, this.seed);
      if (this.path.length > 0) {
        const first = navNodes[this.path[0]];
        this.goalPoint.set(first.x, first.y, first.z);
      }
    }

    // Advance waypoint when reached
    if (this.path.length > 0) {
      const wp = navNodes[this.path[0]];
      if (Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 3.6) {
        this.path.shift();
        if (this.path.length > 0) {
          const next = navNodes[this.path[0]];
          // Add minor lateral offset so bots don't march single-file
          const jitterX = (((this.seed * 19 + next.id * 7) % 9) - 4) * 0.45;
          const jitterZ = (((this.seed * 23 + next.id * 11) % 9) - 4) * 0.45;
          this.goalPoint.set(next.x + jitterX, next.y, next.z + jitterZ);
        }
      }
    }

    // 3. Movement & Tactical Combat Maneuvering
    const moveSpeedBase = 5.4 * cls.speedMult * wep.moveSpeedMult;
    let wishX = 0;
    let wishZ = 0;
    let targetYaw = this.yaw;
    let targetPitch = 0;

    if (activeTarget) {
      const dx = activeTarget.eyePos.x - eye.x;
      const dy = activeTarget.eyePos.y - eye.y;
      const dz = activeTarget.eyePos.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      const horizDist = Math.max(0.1, Math.hypot(dx, dz));

      // Three.js Tux faces +Z locally!
      targetYaw = Math.atan2(dx, dz);
      targetPitch = Math.atan2(dy, horizDist);

      // Strafe & range control based on class/weapon
      if (this.strafeTimer <= 0) {
        this.strafeTimer = 0.8 + Math.random() * 1.1;
        this.strafeDir = Math.random() > 0.5 ? 1 : -1;
      }

      const idealMin =
        this.classId === 'recon'
          ? 34
          : this.classId === 'engineer'
            ? 6
            : this.classId === 'support'
              ? 18
              : this.classId === 'medic'
                ? 14
                : 15;
      const idealMax =
        this.classId === 'recon'
          ? 72
          : this.classId === 'engineer'
            ? 19
            : this.classId === 'support'
              ? 44
              : this.classId === 'medic'
                ? 34
                : 36;
      const nx = dx / horizDist;
      const nz = dz / horizDist;

      // Sideways strafe
      wishX += -nz * this.strafeDir * 0.72;
      wishZ += nx * this.strafeDir * 0.72;

      if (this.hp < this.maxHp * 0.38 || horizDist < idealMin) {
        // Fall back tactically
        wishX -= nx * 0.65;
        wishZ -= nz * 0.65;
      } else if (horizDist > idealMax) {
        wishX += nx * 0.75;
        wishZ += nz * 0.75;
      }

      this.crouching =
        this.hp < this.maxHp * 0.55 ||
        (this.classId === 'recon' && horizDist > 26) ||
        (this.classId === 'support' && horizDist > 20);

      // Fire weapon once reaction elapsed!
      this.reactionTimer -= dt;
      if (this.reactionTimer <= 0 && this.reloadTimer <= 0 && this.fireCooldown <= 0) {
        if (this.magAmmo <= 0) {
          this.reloadTimer = (wep.reloadTime / cls.reloadSpeedMult) * 1.12;
        } else if (dist < wep.range * 0.92) {
          this.magAmmo--;
          const classCadence = this.classId === 'support' ? 0.86 : 1.0;
          this.fireCooldown = (60 / wep.rpm) * tune.burstCadence * classCadence * (0.9 + Math.random() * 0.35);
          this.fireVisibleTimer = 2.6;
          this.rig.triggerMuzzleFlash();

          // Compute shot direction with fair spread
          const spread = (wep.adsSpread * 3.8 + 0.018) * tune.spreadMult;
          this.tmpDir.set(dx / dist, dy / dist, dz / dist);
          this.tmpDir.x += (Math.random() - 0.5) * spread * 2;
          this.tmpDir.y += (Math.random() - 0.5) * spread * 1.6;
          this.tmpDir.z += (Math.random() - 0.5) * spread * 2;
          this.tmpDir.normalize();

          onShot({
            bot: this,
            origin: eye.clone(),
            dir: this.tmpDir.clone(),
            weaponId: this.weaponId,
          });
        }
      }

      // Occasional tactical grenade at medium distance
      if (
        this.grenadeCooldown <= 0 &&
        horizDist > 12 &&
        horizDist < 32 &&
        Math.random() < 0.015
      ) {
        this.grenadeCooldown = 20 + Math.random() * 14;
        const throwVel = new THREE.Vector3(dx / horizDist, 0.42, dz / horizDist)
          .normalize()
          .multiplyScalar(Math.min(22, horizDist * 0.85));
        onGrenade({ bot: this, origin: eye.clone(), vel: throwVel });
      }
    } else {
      // Tactical out-of-combat reload if magazine is low while moving between flags
      if (this.reloadTimer <= 0 && this.magAmmo < Math.ceil(wep.magSize * 0.4)) {
        this.reloadTimer = (wep.reloadTime / cls.reloadSpeedMult) * 1.1;
      }
      // Navigate toward objective waypoint
      this.crouching = false;
      const dx = this.goalPoint.x - this.pos.x;
      const dz = this.goalPoint.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.2) {
        wishX = dx / dist;
        wishZ = dz / dist;
        targetYaw = Math.atan2(wishX, wishZ);
      }
    }

    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.01) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const spd = activeTarget ? moveSpeedBase * (this.crouching ? 0.55 : 0.78) : moveSpeedBase;
    this.vel.x += (wishX * spd - this.vel.x) * Math.min(1, dt * 8.5);
    this.vel.z += (wishZ * spd - this.vel.z) * Math.min(1, dt * 8.5);
    this.vel.y -= 20.5 * dt;

    const moveRes = collision.resolveCharacterMove(this.pos, this.vel, BOT_RADIUS, BOT_HEIGHT, dt);

    // Anti-stuck nudge: if bot barely moved while navigating, hop/pick new path!
    if (!activeTarget && wishLen > 0.2) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.35) {
        const moved = Math.hypot(this.pos.x - this.lastCheckPos.x, this.pos.z - this.lastCheckPos.z);
        this.lastCheckPos.copy(this.pos);
        this.stuckTimer = 0;
        if (moved < 0.7) {
          if (moveRes.grounded) this.vel.y = 6.4;
          this.repathTimer = 0;
        }
      }
    }

    // Smooth yaw turn
    let deltaYaw = targetYaw - this.yaw;
    while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
    this.yaw += deltaYaw * Math.min(1, dt * 8.5);
    this.aimPitch += (targetPitch - this.aimPitch) * Math.min(1, dt * 9);

    // Update 3D Tux rig transform & animation (including reload posture!)
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.yaw;
    const horizSpd = Math.hypot(this.vel.x, this.vel.z);
    this.rig.setPose(dt, horizSpd, this.crouching, this.aimPitch, true, lodFar, this.reloadTimer > 0);
  }

  private chooseStrategicGoalNode(mode: GameMode, navNodes: NavNode[], flags: CapturePointState[]): number {
    if (mode === 'conquest' && flags.length > 0) {
      // Score each flag: strongly prefer neutral/enemy flags or contested friendly flags, weighted by distance!
      let bestFlag = flags[0];
      let bestScore = -Infinity;
      for (let i = 0; i < flags.length; i++) {
        const f = flags[i];
        const dist = Math.hypot(f.x - this.pos.x, f.z - this.pos.z);
        let urgency = 0;
        if (f.owner !== this.team) urgency += 65;
        if (f.owner === null) urgency += 18;
        if (f.contested) urgency += 35;
        if (f.owner === this.team && !f.contested) urgency += 12; // occasional patrol defense
        // Slight per-bot affinity so the whole team doesn't clump onto 1 flag
        const affinity = ((this.seed * 17 + i * 31) % 29) * 1.45;
        const score = urgency + affinity - dist * 0.42;
        if (score > bestScore) {
          bestScore = score;
          bestFlag = f;
        }
      }
      this.pathTargetFlagId = bestFlag.id;
      const tagged = navNodes.findIndex((n) => n.tag === bestFlag.id);
      if (tagged >= 0) return tagged;
      return findNearestNavNode(navNodes, bestFlag.x, bestFlag.z);
    }

    // TDM / FreeRoam: patrol strategic mid-map landmarks (C, A, B, D, E)
    const landmarkNodes = navNodes.filter((n) => n.tag && n.tag.startsWith('flag_'));
    if (landmarkNodes.length > 0) {
      const pick = landmarkNodes[(this.seed + Math.floor(Math.random() * landmarkNodes.length)) % landmarkNodes.length];
      return pick.id;
    }
    return Math.floor(Math.random() * navNodes.length);
  }

  canTriggerBotClassSupport(): boolean {
    if (!this.alive || this.supportCooldown > 0) return false;
    this.supportCooldown = 14 + Math.random() * 8;
    return true;
  }

  getObjectiveFlagId(): string | null {
    return this.pathTargetFlagId;
  }
}
