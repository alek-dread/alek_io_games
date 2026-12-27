import * as THREE from 'three';
import type { ClassId, GadgetId, Slot3Id, StanceId, Team, WeaponId, WeaponSlot, WeaponSpec } from '../types';
import { CLASSES, WEAPONS } from '../config/weapons';
import type { CollisionWorld } from '../engine/collision';

export interface WeaponAmmoState {
  id: WeaponId;
  mag: number;
  reserve: number;
}

export interface PlayerInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  crouch: boolean;
  jump: boolean;
  fire: boolean;
  aim: boolean;
}

export const PLAYER_RADIUS = 0.44;
export const STAND_HEIGHT = 1.78;
export const CROUCH_HEIGHT = 1.24;
export const STAND_EYE = 1.56;
export const CROUCH_EYE = 1.04;
export const SLIDE_EYE = 0.82;

export class PlayerController {
  readonly pos = new THREE.Vector3(0, 2, 92);
  readonly vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;

  alive = true;
  team: Team = 'blue';
  name = 'Tux-Player';
  hp = 100;
  maxHp = 100;
  armor = 0;
  classId: ClassId = 'assault';

  primary: WeaponAmmoState = { id: 'ak_tux', mag: 30, reserve: 150 };
  secondary: WeaponAmmoState = { id: 'p99_tux', mag: 15, reserve: 75 };
  activeSlot: WeaponSlot = 'primary';

  grenades = 2;
  gadgetCooldown = 0;
  slot3Ammo = 0;
  slot3MaxAmmo = 0;
  slot3ActionCooldown = 0;
  private slot3RechargeTimer = 0;
  private prevAim = false;
  private currentReloadDuration = 2.0;

  grounded = false;
  crouching = false;
  sprinting = false;
  sliding = false;
  slideTimer = 0;
  slideCooldown = 0;
  private slideDir = new THREE.Vector3();
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private prevJump = false;
  private jumpQueued = false;

  setJumpHeld(held: boolean): void {
    if (held && !this.input.jump) this.jumpQueued = true;
    this.input.jump = held;
  }

  cancelJumpInput(): void {
    this.jumpQueued = this.prevJump = this.input.jump = false;
    this.jumpBufferTimer = 0;
  }

  eyeHeight = STAND_EYE;
  private landBob = 0;
  private footstepAccum = 0;
  private lastDamageTime = 0;

  // Firing & Recoil
  fireCooldown = 0;
  private prevFire = false;
  private semiFireBuffer = 0;
  reloading = false;
  reloadTimer = 0;
  recoilPitchOffset = 0;
  recoilYawOffset = 0;
  bloom = 0;
  burstShots = 0;
  private burstResetTimer = 0;

  // Killstreak & Match stats
  kills = 0;
  deaths = 0;
  score = 0;
  streak = 0;
  uavReady = false;
  airstrikeReady = false;
  armorReady = false;

  readonly input: PlayerInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    crouch: false,
    jump: false,
    fire: false,
    aim: false,
  };

  get currentAmmo(): WeaponAmmoState {
    return this.activeSlot === 'secondary' ? this.secondary : this.primary;
  }

  get currentWeapon(): WeaponSpec {
    return WEAPONS[this.currentAmmo.id];
  }

  get currentGadgetId(): GadgetId {
    return CLASSES[this.classId].gadgetId;
  }

  get currentSlot3Id(): Slot3Id {
    return CLASSES[this.classId].slot3Id;
  }

  get isHoldingShield(): boolean {
    return this.alive && this.activeSlot === 'gadget' && this.currentSlot3Id === 'shield';
  }

  get isBracingShield(): boolean {
    return this.isHoldingShield && this.input.aim && !this.sprinting;
  }

  getSlot3RechargeProgress(): number {
    const cls = CLASSES[this.classId];
    if (this.slot3MaxAmmo <= 0 || cls.slot3RechargeSec <= 0 || this.slot3Ammo >= this.slot3MaxAmmo) {
      return 0;
    }
    if (this.slot3RechargeTimer <= 0) return 0;
    return Math.max(0, Math.min(1, 1 - this.slot3RechargeTimer / cls.slot3RechargeSec));
  }

  applyForwardLunge(dirX: number, dirZ: number, impulse = 4.2): void {
    const len = Math.hypot(dirX, dirZ);
    if (len < 0.01) return;
    this.vel.x += (dirX / len) * impulse;
    this.vel.z += (dirZ / len) * impulse;
  }

  applyLoadout(classId: ClassId, primaryId: WeaponId): void {
    this.classId = classId;
    const cls = CLASSES[classId];
    const pSpec = WEAPONS[primaryId];
    const secId = cls.defaultSecondary;
    const sSpec = WEAPONS[secId];

    this.maxHp = cls.maxHp;
    this.hp = cls.maxHp;
    this.armor = cls.startArmor;
    this.grenades = cls.grenades;
    this.primary = { id: primaryId, mag: pSpec.magSize, reserve: pSpec.reserveAmmo };
    this.secondary = { id: secId, mag: sSpec.magSize, reserve: sSpec.reserveAmmo };
    this.activeSlot = 'primary';
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0.15;
    this.gadgetCooldown = 0;
    this.slot3MaxAmmo = cls.slot3MaxAmmo;
    this.slot3Ammo = cls.slot3MaxAmmo;
    this.slot3ActionCooldown = 0;
    this.slot3RechargeTimer = 0;
    this.bloom = 0;
    this.burstShots = 0;
    this.burstResetTimer = 0;
    this.semiFireBuffer = 0;
    this.prevFire = false;
    this.prevAim = false;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
  }

  resupplyAll(): void {
    const cls = CLASSES[this.classId];
    const pSpec = WEAPONS[this.primary.id];
    const sSpec = WEAPONS[this.secondary.id];
    this.primary.mag = pSpec.magSize;
    this.primary.reserve = pSpec.reserveAmmo;
    this.secondary.mag = sSpec.magSize;
    this.secondary.reserve = sSpec.reserveAmmo;
    this.grenades = Math.max(this.grenades, cls.grenades);
    this.slot3MaxAmmo = cls.slot3MaxAmmo;
    this.slot3Ammo = cls.slot3MaxAmmo;
    this.slot3ActionCooldown = 0;
    this.slot3RechargeTimer = 0;
    this.gadgetCooldown = 0;
    this.hp = this.maxHp;
    this.armor = Math.max(this.armor, cls.startArmor);
    this.reloading = false;
  }

  refillFromAmmoBox(grantGrenade: boolean): boolean {
    const cls = CLASSES[this.classId];
    const pSpec = WEAPONS[this.primary.id];
    const sSpec = WEAPONS[this.secondary.id];
    let changed = false;
    if (this.primary.reserve < pSpec.reserveAmmo) {
      this.primary.reserve = Math.min(pSpec.reserveAmmo, this.primary.reserve + Math.ceil(pSpec.magSize * 0.75));
      changed = true;
    }
    if (this.secondary.reserve < sSpec.reserveAmmo) {
      this.secondary.reserve = Math.min(sSpec.reserveAmmo, this.secondary.reserve + sSpec.magSize);
      changed = true;
    }
    if (grantGrenade && this.grenades < cls.grenades) {
      this.grenades++;
      changed = true;
    }
    if (grantGrenade && this.slot3MaxAmmo > 0 && this.slot3Ammo < this.slot3MaxAmmo) {
      this.slot3Ammo++;
      if (this.slot3Ammo >= this.slot3MaxAmmo) this.slot3RechargeTimer = 0;
      changed = true;
    }
    if (this.armor < Math.max(15, cls.startArmor)) {
      this.armor = Math.min(Math.max(15, cls.startArmor), this.armor + 15);
      changed = true;
    }
    return changed;
  }

  spawnAt(point: THREE.Vector3, lookYaw: number): void {
    this.pos.copy(point);
    this.vel.set(0, 0, 0);
    this.cancelJumpInput();
    this.grounded = this.sprinting = false;
    this.slideCooldown = this.coyoteTimer = this.jumpBufferTimer = 0;
    this.footstepAccum = this.landBob = 0;
    this.yaw = lookYaw;
    this.pitch = 0;
    this.alive = true;
    this.hp = this.maxHp;
    this.armor = CLASSES[this.classId].startArmor;
    this.sliding = false;
    this.slideTimer = 0;
    this.crouching = false;
    this.eyeHeight = STAND_EYE;
    this.reloading = false;
    this.reloadTimer = 0;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.bloom = 0;
    this.burstShots = 0;
    this.burstResetTimer = 0;
    this.semiFireBuffer = 0;
    this.prevFire = false;
    this.prevAim = false;
    this.resupplyAll();
  }

  switchSlot(slot: WeaponSlot): boolean {
    if (this.activeSlot === slot) return false;
    this.activeSlot = slot;
    this.reloading = false;
    this.reloadTimer = 0;
    this.bloom = 0;
    this.burstShots = 0;
    this.burstResetTimer = 0;
    this.semiFireBuffer = 0;
    this.fireCooldown = slot === 'gadget' ? 0.16 : Math.max(0.14, 0.24 / this.currentWeapon.drawSpeed);
    return true;
  }

  cycleSlot(delta: number): WeaponSlot {
    const order: WeaponSlot[] = ['primary', 'secondary', 'gadget'];
    const idx = order.indexOf(this.activeSlot);
    const next = order[(idx + (delta >= 0 ? 1 : -1) + order.length) % order.length];
    this.switchSlot(next);
    return next;
  }

  startReload(): boolean {
    if (this.reloading || this.activeSlot === 'gadget') return false;
    const ammo = this.currentAmmo;
    const spec = this.currentWeapon;
    if (ammo.mag >= spec.magSize || ammo.reserve <= 0) return false;
    const cls = CLASSES[this.classId];
    this.reloading = true;
    this.currentReloadDuration = spec.reloadTime / cls.reloadSpeedMult;
    this.reloadTimer = this.currentReloadDuration;
    return true;
  }

  useClassGadget(): GadgetId | null {
    if (!this.alive || this.gadgetCooldown > 0) return null;
    const cls = CLASSES[this.classId];
    this.gadgetCooldown = cls.gadgetCooldownSec;
    return cls.gadgetId;
  }

  consumeSlot3Action(cooldownSec: number, consumeAmmo: boolean): boolean {
    if (!this.alive || this.slot3ActionCooldown > 0) return false;
    if (consumeAmmo) {
      if (this.slot3Ammo <= 0) return false;
      this.slot3Ammo--;
      const cls = CLASSES[this.classId];
      if (cls.slot3RechargeSec > 0 && this.slot3RechargeTimer <= 0) {
        this.slot3RechargeTimer = cls.slot3RechargeSec;
      }
    }
    this.slot3ActionCooldown = cooldownSec;
    return true;
  }

  takeDamage(amount: number, nowSec: number, armorPen = 0): boolean {
    if (!this.alive) return false;
    this.lastDamageTime = nowSec;

    const pen = Math.max(0, Math.min(0.95, armorPen));
    const directDmg = Math.round(amount * pen);
    let armorBlockable = amount - directDmg;
    if (this.armor > 0 && armorBlockable > 0) {
      const absorbed = Math.min(this.armor, armorBlockable);
      this.armor -= absorbed;
      armorBlockable -= absorbed;
    }
    const rem = directDmg + armorBlockable;
    this.hp = Math.max(0, this.hp - rem);
    if (this.hp <= 0) {
      this.alive = false;
      this.deaths++;
      this.streak = 0;
      this.reloading = false;
      return true; // died
    }
    return false;
  }

  registerKill(): { unlockedStreak: 'uav' | 'airstrike' | 'armor' | null } {
    this.kills++;
    this.streak++;
    let unlockedStreak: 'uav' | 'airstrike' | 'armor' | null = null;
    if (this.streak === 3 && !this.uavReady) {
      this.uavReady = true;
      unlockedStreak = 'uav';
    } else if (this.streak === 5 && !this.airstrikeReady) {
      this.airstrikeReady = true;
      unlockedStreak = 'airstrike';
    } else if (this.streak === 7 && !this.armorReady) {
      this.armorReady = true;
      unlockedStreak = 'armor';
    }
    return { unlockedStreak };
  }

  addLookDelta(dx: number, dy: number, sensitivity: number, adsAlpha: number, isScoped: boolean): void {
    const sensScale = 0.0022 * sensitivity * (isScoped ? 0.34 : 1 - adsAlpha * 0.38);
    let deltaYaw = -dx * sensScale;
    // Absorb horizontal counter-steering against active recoil yaw drift so stopping fire never snaps past center
    if (deltaYaw !== 0 && this.recoilYawOffset !== 0 && Math.sign(deltaYaw) !== Math.sign(this.recoilYawOffset)) {
      const absorbedYaw = Math.min(Math.abs(this.recoilYawOffset), Math.abs(deltaYaw));
      this.recoilYawOffset -= Math.sign(this.recoilYawOffset) * absorbedYaw;
      deltaYaw -= Math.sign(deltaYaw) * absorbedYaw;
    }
    this.yaw += deltaYaw;
    let deltaPitch = -dy * sensScale;
    // Absorb manual downward recoil compensation against active recoil climb so stopping fire never slams aim down
    if (deltaPitch < 0 && this.recoilPitchOffset > 0) {
      const absorbed = Math.min(this.recoilPitchOffset, -deltaPitch);
      this.recoilPitchOffset -= absorbed;
      deltaPitch += absorbed;
    }
    this.pitch = Math.max(-1.46, Math.min(1.46, this.pitch + deltaPitch));
  }

  getEyePosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + this.eyeHeight + this.landBob, this.pos.z);
  }

  getLookDirection(out = new THREE.Vector3()): THREE.Vector3 {
    const p = this.pitch + this.recoilPitchOffset;
    const y = this.yaw + this.recoilYawOffset;
    const cp = Math.cos(p);
    return out.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp).normalize();
  }

  getCurrentSpread(adsAlpha: number): number {
    const spec = this.currentWeapon;
    // Scoped optics activate at adsAlpha > 0.72: reach full adsSpread the instant the scope overlay opens
    const effectiveAds = spec.hasScope ? Math.min(1, Math.max(0, adsAlpha / 0.72)) : adsAlpha;
    const scoped = spec.hasScope && adsAlpha > 0.72;
    const base = spec.hipSpread * (1 - effectiveAds) + spec.adsSpread * effectiveAds;
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const moveCoeff = scoped ? 0.00008 : adsAlpha > 0.5 ? 0.0014 : 0.0042;
    const movePenalty = horizSpeed * moveCoeff * spec.moveSpreadMult;
    // Ignore 1-frame terrain micro-hops while coyote time is active; keep scoped air penalty tight & predictable
    const airborne = !this.grounded && this.coyoteTimer <= 0;
    const airPenalty = airborne ? (scoped ? 0.006 : 0.032) : 0;
    const crouchBonus = this.crouching || this.sliding ? 0.68 : 1.0;
    // LMG sustained-fire hyper-stabilization: tightens spread once settled into a burst!
    const sustainedFactor = spec.sustainedBonus && this.burstShots >= 4 ? 0.64 : 1.0;
    const bloomPart = scoped ? 0 : this.bloom * sustainedFactor;
    const minSpread = scoped ? 0 : 0.0005;
    return Math.max(minSpread, (base + movePenalty + airPenalty + bloomPart) * crouchBonus);
  }

  update(
    dt: number,
    nowSec: number,
    collision: CollisionWorld,
    onFootstep: (onSnow: boolean) => void,
    onReloadComplete: () => void
  ): {
    wantsFire: boolean;
    wantsGadgetPrimary: boolean;
    wantsGadgetSecondary: boolean;
    stance: StanceId;
    horizSpeed: number;
    reloadProgress: number;
  } {
    if (!this.alive) {
      return {
        wantsFire: false,
        wantsGadgetPrimary: false,
        wantsGadgetSecondary: false,
        stance: 'stand',
        horizSpeed: 0,
        reloadProgress: 0,
      };
    }

    // Timers
    const cls = CLASSES[this.classId];
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.gadgetCooldown = Math.max(0, this.gadgetCooldown - dt);
    this.slot3ActionCooldown = Math.max(0, this.slot3ActionCooldown - dt);
    if (this.slot3MaxAmmo > 0 && cls.slot3RechargeSec > 0 && this.slot3Ammo < this.slot3MaxAmmo) {
      if (this.slot3RechargeTimer <= 0) {
        this.slot3RechargeTimer = cls.slot3RechargeSec;
      } else {
        this.slot3RechargeTimer -= dt;
        if (this.slot3RechargeTimer <= 0) {
          this.slot3Ammo++;
          this.slot3RechargeTimer = this.slot3Ammo < this.slot3MaxAmmo ? cls.slot3RechargeSec : 0;
        }
      }
    } else {
      this.slot3RechargeTimer = 0;
    }
    this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    this.bloom = Math.max(0, this.bloom - dt * 0.09);
    if (this.burstResetTimer > 0) {
      this.burstResetTimer -= dt;
      if (this.burstResetTimer <= 0) this.burstShots = 0;
    }

    // Per-weapon spring recoil recovery speed!
    const recDecay = Math.exp(-dt * this.currentWeapon.recoilRecovery);
    this.recoilPitchOffset *= recDecay;
    this.recoilYawOffset *= recDecay;
    this.landBob *= Math.exp(-dt * 14);

    // Class-tuned health regen (Medic starts healing twice as fast & +55% stronger!)
    if (this.hp < this.maxHp && nowSec - this.lastDamageTime > cls.regenDelaySec) {
      this.hp = Math.min(this.maxHp, this.hp + 20 * cls.regenRateMult * dt);
    }

    // Reload timer (scaled by class reloadSpeedMult!)
    let reloadProgress = 0;
    if (this.reloading) {
      const spec = this.currentWeapon;
      this.reloadTimer -= dt;
      reloadProgress = Math.max(0, Math.min(1, 1 - this.reloadTimer / Math.max(0.1, this.currentReloadDuration)));
      if (this.reloadTimer <= 0) {
        const ammo = this.currentAmmo;
        const needed = spec.magSize - ammo.mag;
        const load = Math.min(needed, ammo.reserve);
        ammo.mag += load;
        ammo.reserve -= load;
        this.reloading = false;
        reloadProgress = 0;
        onReloadComplete();
      }
    }

    // Movement input basis
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    let wishX = 0;
    let wishZ = 0;
    if (this.input.forward) {
      wishX += forwardX;
      wishZ += forwardZ;
    }
    if (this.input.backward) {
      wishX -= forwardX;
      wishZ -= forwardZ;
    }
    if (this.input.right) {
      wishX += rightX;
      wishZ += rightZ;
    }
    if (this.input.left) {
      wishX -= rightX;
      wishZ -= rightZ;
    }
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0.001) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const wep = this.currentWeapon;
    const slot3MoveMult =
      this.currentSlot3Id === 'blade'
        ? 1.18
        : this.currentSlot3Id === 'shield'
          ? 0.86
          : this.currentSlot3Id === 'rpg'
            ? 0.9
            : 1.06;
    const slotMoveMult = this.activeSlot === 'gadget' ? slot3MoveMult : wep.moveSpeedMult;
    const speedBase = 6.9 * cls.speedMult * slotMoveMult;

    // Trigger CoD Tactical Slide when pressing crouch while sprinting!
    const horizSpeedBefore = Math.hypot(this.vel.x, this.vel.z);
    if (
      !this.sliding &&
      this.grounded &&
      this.input.crouch &&
      this.sprinting &&
      this.slideCooldown <= 0 &&
      horizSpeedBefore > 7.2
    ) {
      this.sliding = true;
      this.slideTimer = 0.56;
      this.slideCooldown = 1.25;
      this.slideDir.set(this.vel.x / horizSpeedBefore, 0, this.vel.z / horizSpeedBefore);
    }

    if (this.sliding) {
      this.slideTimer -= dt;
      const maxSlideSpd = Math.max(9.6, Math.min(12.2, speedBase * 1.62));
      const slideSpd = maxSlideSpd * (0.45 + 0.55 * Math.max(0, this.slideTimer / 0.56));
      this.vel.x = this.slideDir.x * slideSpd;
      this.vel.z = this.slideDir.z * slideSpd;
      this.crouching = true;
      this.sprinting = false;
      if (this.slideTimer <= 0 || !this.grounded) {
        this.sliding = false;
      }
    } else {
      if (this.input.crouch) {
        this.crouching = true;
      } else if (this.crouching) {
        // Stay crouched under low overhangs/bridges until there is room to stand cleanly!
        this.crouching = !collision.hasHeadroom(this.pos.x, this.pos.y, this.pos.z, PLAYER_RADIUS, STAND_HEIGHT);
      }
      this.sprinting =
        this.input.sprint &&
        this.input.forward &&
        !this.crouching &&
        !this.input.aim &&
        !this.input.fire &&
        wishLen > 0.1;

      let targetSpeed = speedBase;
      if (this.sprinting) targetSpeed *= 1.46;
      else if (this.crouching) targetSpeed *= 0.56;
      else if (this.input.aim) targetSpeed *= 0.68;

      const accel = this.grounded ? 15.0 : 4.2;
      const targetVx = wishX * targetSpeed;
      const targetVz = wishZ * targetSpeed;
      // Match the original 60 Hz response regardless of refresh rate.
      const alpha = 1 - Math.pow(1 - accel / 60, dt * 60);
      this.vel.x += (targetVx - this.vel.x) * alpha;
      this.vel.z += (targetVz - this.vel.z) * alpha;
    }

    // Jump with coyote time & jump buffer
    const jumpPressed = this.jumpQueued || (this.input.jump && !this.prevJump);
    this.jumpQueued = false;
    this.prevJump = this.input.jump;
    if (jumpPressed) this.jumpBufferTimer = 0.14;
    else this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (this.grounded) this.coyoteTimer = 0.12;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vel.y = 7.45;
      this.grounded = false;
      this.sliding = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    // Gravity & collision sweep
    const wasGrounded = this.grounded;
    const preVy = this.vel.y;
    // Sweep at midpoint velocity so jump height stays stable at low frame rates.
    const halfGravity = 0.5 * 20.5 * dt;
    this.vel.y -= halfGravity;

    const charH = this.crouching || this.sliding ? CROUCH_HEIGHT : STAND_HEIGHT;
    const moveRes = collision.resolveCharacterMove(this.pos, this.vel, PLAYER_RADIUS, charH, dt, wasGrounded);
    this.grounded = moveRes.grounded;
    if (this.sliding && moveRes.hitWall) {
      this.sliding = false;
    }
    if (!this.grounded) this.vel.y -= halfGravity;

    if (!wasGrounded && this.grounded && preVy < -4.0) {
      this.landBob = Math.max(-0.18, preVy * 0.015);
      onFootstep(moveRes.surface === 'snow');
    }

    // Smooth eye height interpolation
    const targetEye = this.sliding ? SLIDE_EYE : this.crouching ? CROUCH_EYE : STAND_EYE;
    this.eyeHeight += (targetEye - this.eyeHeight) * (1 - Math.pow(0.75, dt * 60));

    // Footstep cadence (natural unhurried stride so footsteps stay subtle)
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && !this.sliding && horizSpeed > 1.35) {
      this.footstepAccum += horizSpeed * dt;
      const stride = this.sprinting ? 3.25 : this.crouching ? 2.5 : 2.75;
      if (this.footstepAccum >= stride) {
        this.footstepAccum -= stride;
        onFootstep(moveRes.surface === 'snow');
      }
    }

    // Firing trigger (automatic vs buffered semi-auto edge detect so rapid clicks never get dropped)
    const firePressedEdge = this.input.fire && !this.prevFire;
    this.prevFire = this.input.fire;
    const aimPressedEdge = this.input.aim && !this.prevAim;
    this.prevAim = this.input.aim;

    if (firePressedEdge) {
      this.semiFireBuffer = 0.095;
    } else {
      this.semiFireBuffer = Math.max(0, this.semiFireBuffer - dt);
    }

    let wantsFire = false;
    let wantsGadgetPrimary = false;
    let wantsGadgetSecondary = false;

    if (this.activeSlot === 'gadget') {
      if (this.fireCooldown <= 0 && this.semiFireBuffer > 0) {
        wantsGadgetPrimary = true;
        this.semiFireBuffer = 0;
      }
      if (this.fireCooldown <= 0 && aimPressedEdge) {
        wantsGadgetSecondary = true;
      }
    } else {
      wantsFire =
        !this.reloading &&
        this.fireCooldown <= 0 &&
        (wep.automatic ? this.input.fire : this.semiFireBuffer > 0);
      if (wantsFire && !wep.automatic) {
        this.semiFireBuffer = 0;
      }
    }

    const stance: StanceId = this.sliding
      ? 'slide'
      : this.crouching
        ? 'crouch'
        : this.sprinting
          ? 'sprint'
          : 'stand';

    return { wantsFire, wantsGadgetPrimary, wantsGadgetSecondary, stance, horizSpeed, reloadProgress };
  }

  consumeShot(): void {
    const wep = this.currentWeapon;
    const ammo = this.currentAmmo;
    ammo.mag = Math.max(0, ammo.mag - 1);
    this.fireCooldown = 60 / wep.rpm;
    this.burstShots++;
    this.burstResetTimer = Math.max(0.28, (60 / wep.rpm) * 2.6);

    const bloomStep =
      wep.category === 'shotgun'
        ? 0.014
        : wep.sustainedBonus && this.burstShots >= 4
          ? 0.0025
          : 0.0082;
    this.bloom = Math.min(0.065, this.bloom + bloomStep);

    // Per-weapon recoil personality: bias climb, LMG sustained stabilization & class recoil bonus!
    const cls = CLASSES[this.classId];
    const sustainedScale = wep.sustainedBonus && this.burstShots >= 4 ? 0.62 : 1.0;
    const crouchFactor = (this.crouching ? 0.72 : 1.0) * cls.recoilMult * sustainedScale;
    this.recoilPitchOffset = Math.min(0.26, this.recoilPitchOffset + wep.recoilPitch * crouchFactor);
    const jitter = (Math.random() - 0.5) * 2 + wep.recoilBiasX;
    this.recoilYawOffset += jitter * wep.recoilYaw * crouchFactor;
  }
}
