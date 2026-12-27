import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  getIronTerrainHeight,
  getIronTerrainNormal,
  getTerrainHeight,
  getTerrainNormal,
  getZoneName,
  isOnIronRoad,
  isOnRoad,
} from '../src/engine/terrain';
import { CollisionWorld } from '../src/engine/collision';
import { createTuxAssetCache, createTuxSoldierRig, raycastTuxHitbox } from '../src/entities/tuxModel';
import {
  createVehicleAssetCache,
  findNearestEnterableVehicle,
  MilitaryVehicle,
  VehicleWreck,
} from '../src/entities/vehicles';
import {
  CONQUEST_STARTING_TICKETS,
  CONQUEST_TICKET_BLEED_PER_FLAG,
  computeBallisticDamage,
  computeTicketBleed,
  stepCapturePoints,
} from '../src/game/conquestRules';
import { computeZeroedVelocity, stepBallisticBullet } from '../src/game/ballistics';
import { CLASS_IDS, CLASSES, QUALITY_PRESETS, WEAPONS } from '../src/config/weapons';
import { PlayerController } from '../src/game/player';
import { EffectsManager } from '../src/game/effects';
import { BOT_VEHICLE_TUNING, findNavPath, findNearestNavNode, TuxBot } from '../src/game/botAI';
import type { CapturePointState, WeaponId } from '../src/types';
import { buildMapById, buildTuxOutpostMap, type NavNode } from '../src/world/mapBuilder';
import type { TextureLibrary } from '../src/engine/textures';
import { WeaponViewModel } from '../src/entities/weaponViewModel';
import { SoundEngine } from '../src/audio/soundEngine';
import {
  getClassText,
  getFlagName,
  getLanguage,
  getModeLabel,
  getStanceLabel,
  getWeaponText,
  setLanguage,
  t,
  UI_STRINGS,
  type UiKey,
} from '../src/i18n';

describe('Alpine Terrain & Landmarks', () => {
  it('flattens key tactical pads accurately and elevates Radar Hill B', () => {
    const hqBlue = getTerrainHeight(0, 96);
    const hqRed = getTerrainHeight(0, -96);
    const hangar = getTerrainHeight(-66, 6);
    const radar = getTerrainHeight(64, -12);
    const center = getTerrainHeight(0, 0);

    expect(hqBlue).toBeCloseTo(1.0, 1);
    expect(hqRed).toBeCloseTo(1.0, 1);
    expect(hangar).toBeCloseTo(1.2, 1);
    expect(radar).toBeCloseTo(6.2, 1);
    expect(center).toBeCloseTo(0.9, 1);
    expect(radar).toBeGreaterThan(center + 4.5);
  });

  it('produces unit normals, road corridors, and zone names', () => {
    const n = getTerrainNormal(12, -18);
    expect(n.length()).toBeCloseTo(1.0, 4);
    expect(n.y).toBeGreaterThan(0.5);

    expect(isOnRoad(0, 40)).toBe(true);
    expect(getZoneName(0, 95)).toContain('ЯДРО');
    expect(getZoneName(-66, 6)).toContain('АНГАР');
    expect(getZoneName(64, -12)).toContain('РАДАР');
  });
});

describe('Spatial CollisionWorld & Ramps', () => {
  it('blocks horizontal penetration through solid walls and resolves slide cleanly', () => {
    const world = new CollisionWorld();
    world.addBox(0, 2, 0, 4, 4, 1, 'concrete');

    const pos = new THREE.Vector3(0, getTerrainHeight(0, 2), 1.0);
    const vel = new THREE.Vector3(0, 0, -10);
    const res = world.resolveCharacterMove(pos, vel, 0.44, 1.78, 0.1);

    expect(res.hitWall).toBe(true);
    expect(pos.z).toBeGreaterThanOrEqual(0.5 + 0.44 - 0.01);
  });

  it('smoothly elevates a character walking up a tactical ramp', () => {
    const world = new CollisionWorld();
    const baseY = getTerrainHeight(0, 0);
    world.addRamp(10, 16, -2, 2, baseY, baseY + 4.0, '+x', 'concrete');

    const pos = new THREE.Vector3(10.1, baseY, 0);
    const vel = new THREE.Vector3(5, 0, 0);
    for (let i = 0; i < 10; i++) {
      world.resolveCharacterMove(pos, vel, 0.44, 1.78, 0.08);
    }

    expect(pos.x).toBeGreaterThan(13.5);
    expect(pos.y).toBeGreaterThan(baseY + 2.2);
  });

  it('raycasts boxes, cylinders, ellipsoids and sloped ramps accurately without phantom square corners', () => {
    const world = new CollisionWorld();
    world.addBox(0, 2, -10, 4, 4, 2, 'metal', 'barrel:7');
    world.addCylinder(10, 0, 2, -10, 0.5, 'wood', 'trunk:1');
    world.addEllipsoid(-10, 2, -10, 2.0, 1.5, 2.0, 'rock');
    world.addRamp(20, 28, -2, 2, 0, 4, '+x', 'concrete');

    const hit = world.raycast(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 0, -1), 50);
    expect(hit).not.toBeNull();
    expect(hit?.distance).toBeCloseTo(9.0, 2);
    expect(hit?.surface).toBe('metal');
    expect(hit?.tag).toBe('barrel:7');

    // Cylinder center hits at distance 9.5, while grazing the old square corner (x=10.48, r=0.5) misses cleanly!
    const cylHit = world.raycast(new THREE.Vector3(10, 1, 0), new THREE.Vector3(0, 0, -1), 30);
    expect(cylHit?.tag).toBe('trunk:1');
    expect(cylHit?.distance).toBeCloseTo(9.5, 2);
    const cylCornerMiss = world.raycast(new THREE.Vector3(10.52, 1, 0), new THREE.Vector3(0, 0, -1), 30);
    expect(cylCornerMiss?.tag).not.toBe('trunk:1');

    // Ellipsoid boulder raycast returns outward curved normal
    const ellHit = world.raycast(new THREE.Vector3(-10, 2, 0), new THREE.Vector3(0, 0, -1), 30);
    expect(ellHit?.surface).toBe('rock');
    expect(ellHit?.distance).toBeCloseTo(8.0, 2);
    expect(ellHit?.normal.z).toBeGreaterThan(0.9);

    // Direct sloped ramp raycast hits inclined top surface (mid-ramp x=24 -> y=2.0) with angled normal!
    const rampHit = world.raycast(new THREE.Vector3(24, 6, 0), new THREE.Vector3(0, -1, 0), 10);
    expect(rampHit?.surface).toBe('concrete');
    expect(rampHit?.point.y).toBeCloseTo(2.0, 1);
    expect(rampHit?.normal.x).toBeLessThan(-0.3);
    expect(rampHit?.normal.y).toBeGreaterThan(0.7);

    expect(world.hasLineOfSight(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 2, -20))).toBe(false);
    expect(world.hasLineOfSight(new THREE.Vector3(0, 6, 0), new THREE.Vector3(0, 6, -20))).toBe(true);
  });

  it('detects short-range terrain hits (< 1.4m) so grenades never fall through snow', () => {
    const world = new CollisionWorld();
    const groundY = getTerrainHeight(15, 20);
    const hit = world.raycast(new THREE.Vector3(15, groundY + 0.3, 20), new THREE.Vector3(0, -1, 0), 0.6);
    expect(hit).not.toBeNull();
    expect(hit?.surface).toBe('snow');
    expect(hit?.distance).toBeCloseTo(0.3, 1);
  });

  it('blocks characters from clipping sideways through the tall side of a solid ramp', () => {
    const world = new CollisionWorld();
    const baseY = getTerrainHeight(0, 0);
    world.addRamp(10, 18, -2, 2, baseY, baseY + 4.0, '+x', 'concrete');

    // Approach the tall end (x = 17, where ramp surface is ~3.5m high) from the +Z side
    const pos = new THREE.Vector3(17, baseY, 2.7);
    const vel = new THREE.Vector3(0, 0, -8);
    const res = world.resolveCharacterMove(pos, vel, 0.44, 1.78, 0.1);
    expect(res.hitWall).toBe(true);
    expect(pos.z).toBeGreaterThanOrEqual(2 + 0.44 - 0.01);
  });

  it('keeps crouching players crouched under low ceilings and buffers semi-auto clicks', () => {
    const world = new CollisionWorld();
    const baseY = getTerrainHeight(0, 0);
    // Low overhang 1.45m above ground (tall enough for crouch 1.24m, too low for stand 1.78m)
    world.addBox(0, baseY + 1.95, 0, 6, 1.0, 6, 'concrete');

    const player = new PlayerController();
    player.applyLoadout('assault', 'spas_tux'); // semi-auto shotgun
    player.spawnAt(new THREE.Vector3(0, baseY, 0), 0);
    player.crouching = true;
    player.input.crouch = false;

    player.update(0.016, 1.0, world, () => {}, () => {});
    expect(player.crouching).toBe(true);

    // Move out from under the overhang -> player stands up cleanly
    player.pos.set(10, getTerrainHeight(10, 0), 0);
    player.update(0.016, 1.02, world, () => {}, () => {});
    expect(player.crouching).toBe(false);

    // Semi-auto click pressed slightly before fireCooldown expires is buffered and fires on time
    player.fireCooldown = 0.04;
    player.input.fire = true;
    const early = player.update(0.02, 1.04, world, () => {}, () => {});
    expect(early.wantsFire).toBe(false);
    player.input.fire = false;
    const buffered = player.update(0.03, 1.07, world, () => {}, () => {});
    expect(buffered.wantsFire).toBe(true);
  });
});

describe('Tux Precision Hitboxes & Ballistics', () => {
  it('distinguishes head, chest, belly, limb hits, avoids phantom neck air, and compresses on crouch', () => {
    const feet = new THREE.Vector3(0, 1, -15);
    const forward = new THREE.Vector3(0, 0, -1);

    const headRes = raycastTuxHitbox(new THREE.Vector3(0, 2.38, 0), forward, feet, false, 60, 0);
    expect(headRes?.hit).toBe(true);
    expect(headRes?.headshot).toBe(true);
    expect(headRes?.zone).toBe('head');

    const chestRes = raycastTuxHitbox(new THREE.Vector3(0, 2.02, 0), forward, feet, false, 60, 0);
    expect(chestRes?.hit).toBe(true);
    expect(chestRes?.zone).toBe('chest');
    expect(chestRes?.damageMult).toBe(1.0);

    const bellyRes = raycastTuxHitbox(new THREE.Vector3(0, 1.58, 0), forward, feet, false, 60, 0);
    expect(bellyRes?.hit).toBe(true);
    expect(bellyRes?.zone).toBe('belly');
    expect(bellyRes?.damageMult).toBeLessThan(1.0);

    const footRes = raycastTuxHitbox(new THREE.Vector3(0.18, 1.09, 0), forward, feet, false, 60, 0);
    expect(footRes?.hit).toBe(true);
    expect(footRes?.zone).toBe('limb');
    expect(footRes?.damageMult).toBeLessThan(0.8);

    // Air next to Tux's narrow tapered neck must MISS (no oversized square/cylinder hitbox!)
    const neckAirMiss = raycastTuxHitbox(new THREE.Vector3(0.41, 2.18, 0), forward, feet, false, 60, 0);
    expect(neckAirMiss).toBeNull();

    // Same head-level ray misses over a crouching Tux!
    const crouchMiss = raycastTuxHitbox(new THREE.Vector3(0, 2.38, 0), forward, feet, true, 60, 0);
    expect(crouchMiss).toBeNull();
  });

  it('scales weapon damage with range falloff and headshot multiplier', () => {
    const sniperHead = computeBallisticDamage(WEAPONS.awp_ice, 80, true);
    const shotgunClose = computeBallisticDamage(WEAPONS.spas_tux, 6, false);
    const shotgunFar = computeBallisticDamage(WEAPONS.spas_tux, 52, false);
    const saigaClose = computeBallisticDamage(WEAPONS.saiga_dev, 6, false);
    const saigaFar = computeBallisticDamage(WEAPONS.saiga_dev, 48, false);

    expect(sniperHead).toBeGreaterThanOrEqual(200);
    expect(shotgunClose).toBeGreaterThan(shotgunFar * 2.5);
    // Shotguns are lethal up close (SPAS > Saiga per blast) yet drop off sharply at long range
    expect(shotgunClose * WEAPONS.spas_tux.pellets).toBeGreaterThanOrEqual(160);
    expect(saigaClose * WEAPONS.saiga_dev.pellets).toBeGreaterThanOrEqual(120);
    expect(saigaClose).toBeGreaterThan(saigaFar * 2.5);
    expect(WEAPONS.spas_tux.adsSpread).toBeLessThan(WEAPONS.saiga_dev.adsSpread);
  });
});

describe('Conquest Rules & Ticket Bleed', () => {
  const makeFlag = (id: string, code: 'A' | 'B' | 'C', owner: 'blue' | 'red' | null, x = 0): CapturePointState => ({
    id,
    code,
    name: id,
    x,
    y: 1,
    z: 0,
    radius: 12,
    initialOwner: owner,
    owner,
    progress: owner === 'blue' ? 1 : owner === 'red' ? -1 : 0,
    contested: false,
    capturingTeam: null,
    blueCount: 0,
    redCount: 0,
  });

  it('captures neutral flags for blue, pauses on contest, and drains losing tickets', () => {
    const flags = [makeFlag('a', 'A', null, 0), makeFlag('b', 'B', 'blue', 100), makeFlag('c', 'C', 'red', -100)];

    // Contested: 1 blue + 1 red inside radius
    stepCapturePoints(
      flags,
      [
        { team: 'blue', x: 1, z: 1, alive: true },
        { team: 'red', x: -1, z: -1, alive: true },
      ],
      2.0
    );
    expect(flags[0].contested).toBe(true);
    expect(flags[0].progress).toBe(0);

    // Uncontested blue squad captures flag A (2 soldiers: 0.14/s -> ~7.14s)
    let capturedEvents = 0;
    for (let step = 0; step < 15; step++) {
      const evs = stepCapturePoints(
        flags,
        [
          { team: 'blue', x: 1, z: 1, alive: true },
          { team: 'blue', x: 2, z: -1, alive: true },
        ],
        0.5
      );
      capturedEvents += evs.length;
    }
    expect(flags[0].owner).toBe('blue');
    expect(capturedEvents).toBe(1);

    // Blue holds 2 vs Red 1 -> red bleeds tickets at prolonged Conquest rate
    const bleed = computeTicketBleed(flags);
    expect(bleed.blueDrain).toBe(0);
    expect(bleed.redDrain).toBeCloseTo(CONQUEST_TICKET_BLEED_PER_FLAG, 5);
    expect(CONQUEST_STARTING_TICKETS).toBe(500);
  });
});

describe('Player State Machine & AI Navigation', () => {
  it('handles firing, reloading, armor absorption, and 3/5/7 killstreaks', () => {
    const player = new PlayerController();
    player.applyLoadout('assault', 'ak_tux');

    expect(player.currentAmmo.mag).toBe(WEAPONS.ak_tux.magSize);
    player.consumeShot();
    expect(player.currentAmmo.mag).toBe(WEAPONS.ak_tux.magSize - 1);
    expect(player.startReload()).toBe(true);

    // Armor absorbs incoming damage before HP (unless bypassed by armorPen!)
    player.armor = 50;
    expect(player.takeDamage(30, 1, 0)).toBe(false);
    expect(player.armor).toBe(20);
    expect(player.hp).toBe(CLASSES.assault.maxHp);

    // High armorPen (AWP .338 = 0.85) punches straight through remaining armor into HP!
    player.armor = 50;
    player.hp = 100;
    expect(player.takeDamage(40, 2, WEAPONS.awp_ice.armorPen)).toBe(false);
    expect(player.hp).toBeLessThan(70);
    expect(player.armor).toBeGreaterThan(40);

    // Unique weapon gameplay feel: LMG sustained-fire stabilization & P90 mobile accuracy
    player.applyLoadout('support', 'm249_krnl');
    player.vel.set(0, 0, 0);
    for (let s = 0; s < 3; s++) {
      player.consumeShot();
    }
    const lmgEarlyBurstSpread = player.getCurrentSpread(1);
    for (let s = 0; s < 2; s++) {
      player.consumeShot();
    }
    const lmgSustainedSpread = player.getCurrentSpread(1);
    expect(lmgSustainedSpread).toBeLessThan(lmgEarlyBurstSpread);

    // P90 run-and-gun spread stays much tighter while moving than heavy sniper AWP
    player.vel.set(6.0, 0, 0);
    player.applyLoadout('engineer', 'p90_gnu');
    const p90MoveSpread = player.getCurrentSpread(0);
    player.applyLoadout('recon', 'awp_ice');
    const awpMoveSpread = player.getCurrentSpread(0);
    expect(p90MoveSpread).toBeLessThan(awpMoveSpread * 0.62);
    player.vel.set(0, 0, 0);

    // Every weapon must expose a distinct non-empty traitSummary and valid unique feel parameters
    for (const w of Object.values(WEAPONS)) {
      expect(w.traitSummary.length).toBeGreaterThan(8);
      expect(w.armorPen).toBeGreaterThanOrEqual(0);
      expect(w.armorPen).toBeLessThanOrEqual(1);
      expect(w.drawSpeed).toBeGreaterThan(0);
      expect(w.flashScale).toBeGreaterThan(0);
      expect(w.recoilRecovery).toBeGreaterThan(0);
    }

    // Verify all 5 BF2 classes (including Medic) have distinct gadgets, armor & perks
    const seenGadgets = new Set<string>();
    for (const cid of CLASS_IDS) {
      const spec = CLASSES[cid];
      player.applyLoadout(cid, spec.defaultPrimary);
      expect(player.maxHp).toBe(spec.maxHp);
      expect(player.armor).toBe(spec.startArmor);
      const used = player.useClassGadget();
      expect(used).toBe(spec.gadgetId);
      expect(player.useClassGadget()).toBeNull(); // on cooldown
      seenGadgets.add(spec.gadgetId);
    }
    expect(seenGadgets.size).toBe(5);
    expect(CLASS_IDS).toContain('medic');

    // Killstreak unlocks at 3, 5, 7 kills
    let streak3 = null;
    let streak5 = null;
    let streak7 = null;
    for (let k = 1; k <= 7; k++) {
      const r = player.registerKill();
      if (k === 3) streak3 = r.unlockedStreak;
      if (k === 5) streak5 = r.unlockedStreak;
      if (k === 7) streak7 = r.unlockedStreak;
    }
    expect(streak3).toBe('uav');
    expect(streak5).toBe('airstrike');
    expect(streak7).toBe('armor');
  });

  it('finds valid A* routes across NavGraph nodes', () => {
    const nodes: NavNode[] = [
      { id: 0, x: 0, y: 0, z: 0, neighbors: [1] },
      { id: 1, x: 10, y: 0, z: 0, neighbors: [0, 2] },
      { id: 2, x: 20, y: 0, z: 10, neighbors: [1, 3] },
      { id: 3, x: 30, y: 0, z: 10, neighbors: [2] },
    ];
    expect(findNearestNavNode(nodes, 11, 1)).toBe(1);
    const path = findNavPath(nodes, 0, 3, 2);
    expect(path).toEqual([1, 2, 3]);
  });
});

describe('Full Map Integration (Outpost Kernel)', () => {
  const makeMockTextures = (): TextureLibrary => {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) as unknown as THREE.CanvasTexture;
    return {
      snowGround: tex,
      desertGround: tex,
      concrete: tex,
      concreteDark: tex,
      asphalt: tex,
      helipad: tex,
      repairPad: tex,
      woodCrate: tex,
      sandbag: tex,
      containerBlue: tex,
      containerRed: tex,
      containerOlive: tex,
      containerHazard: tex,
      hangarMetal: tex,
      armorPlate: tex,
      hazardStripe: tex,
      gunWood: tex,
      muzzleFlash: tex,
      softParticle: tex,
      vestBlue: tex,
      vestRed: tex,
      reticleHoloCyan: tex,
      reticleReflexAmber: tex,
      reticleLmgGreen: tex,
      flagEmblem: tex,
      dispose: () => {},
    };
  };

  it('zeros every 3D weapon sight center onto the camera optical axis and keeps upright orientation', () => {
    const vm = new WeaponViewModel(makeMockTextures());
    const allIds = Object.keys(WEAPONS) as WeaponId[];
    expect(allIds.length).toBe(12);
    for (const id of allIds) {
      const check = vm.getSightZeroCheck(id);
      expect(check, `Missing sight rig for ${id}`).not.toBeNull();
      expect(check!.adsPosY + check!.sightCenterY).toBeCloseTo(0, 5);
      expect(check!.groupRotationZ, `Weapon group ${id} must not be rolled sideways`).toBe(0);

      // Verify anatomical hand orientation: palms face inward toward weapon & forearms point down-back-outward to shoulders
      const hands = vm.getHandOrientationCheck(id)!;
      expect(hands.rightPalm.x, `${id} right palm must face left (-X) onto pistol grip`).toBeLessThan(-0.7);
      expect(hands.leftPalm.x, `${id} left palm must face right (+X) into handguard/grip`).toBeGreaterThan(0.5);
      expect(hands.leftPalm.y, `${id} left palm must not face downward away from weapon`).toBeGreaterThan(-0.05);
      expect(hands.leftForearmDir.x, `${id} left forearm must angle toward left shoulder (-X)`).toBeLessThan(-0.2);
      expect(hands.leftForearmDir.y, `${id} left forearm must angle downward (-Y)`).toBeLessThan(-0.2);
      expect(hands.leftForearmDir.z, `${id} left forearm must extend back toward player (+Z)`).toBeGreaterThan(0.4);
      expect(hands.rightForearmDir.x, `${id} right forearm must angle toward right shoulder (+X)`).toBeGreaterThan(0.2);
      expect(hands.rightForearmDir.y, `${id} right forearm must angle downward (-Y)`).toBeLessThan(-0.2);
      expect(hands.rightForearmDir.z, `${id} right forearm must extend back toward player (+Z)`).toBeGreaterThan(0.4);
    }

    // Exercise hand, reload, cycle, grenade, stim, inspect & slide animations for every weapon
    vm.setTeam('red');
    vm.setTeam('blue');
    for (const id of allIds) {
      vm.setWeapon(id, false);
      vm.update(0.016, false, false, false, 0, 0, false, 0, false);
      vm.triggerFire();
      for (let step = 0; step < 6; step++) {
        vm.update(0.08, false, false, false, 4.5, 1, false, 0, step === 2);
      }
      // Reload choreography 0..1
      for (let p = 0; p <= 1; p += 0.125) {
        vm.update(0.05, false, false, false, 1.0, 0, true, p, false);
      }
      vm.triggerGrenadeThrow();
      vm.update(0.1, false, false, false, 2.0, 0, false, 0, false);
      vm.triggerStimUse();
      vm.update(0.1, false, false, false, 0, 0, false, 0, false);
      vm.triggerInspect();
      vm.update(0.25, false, false, false, 0, 0, false, 0, false);
      const pos = vm.root.position;
      expect(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)).toBe(true);
    }
    vm.dispose();
  });

  it('builds detailed sculpted Tux soldiers across all classes and weapons with articulated flipper rigs', () => {
    const cache = createTuxAssetCache(makeMockTextures());
    // Verify sculpted Tux teardrop belly faces +Z outward (not sideways/inverted)
    const bellyPos = cache.geos.bellyGeo.attributes.position;
    const bellyNorm = cache.geos.bellyGeo.attributes.normal;
    let avgZ = 0;
    let avgNz = 0;
    for (let i = 0; i < bellyPos.count; i++) {
      avgZ += bellyPos.getZ(i);
      avgNz += bellyNorm.getZ(i);
    }
    expect(avgZ / bellyPos.count).toBeGreaterThan(0.2);
    expect(avgNz / bellyNorm.count).toBeGreaterThan(0.6);

    const classes = CLASS_IDS;
    const weapons = Object.keys(WEAPONS) as WeaponId[];

    for (let i = 0; i < Math.max(classes.length, weapons.length); i++) {
      const team = i % 2 === 0 ? 'blue' : 'red';
      const cls = classes[i % classes.length];
      const wpn = weapons[i % weapons.length];
      const rig = createTuxSoldierRig(cache, team, cls, wpn, false);
      expect(rig.leftForearm).toBeDefined();
      expect(rig.rightForearm).toBeDefined();

      // Verify idle ready stance keeps weapon clear of belly and elbows outside torso
      rig.setPose(0.05, 0.0, false, 0.0, true, false, false);
      rig.root.updateMatrixWorld(true);
      expect(rig.weaponPivot.position.z, `${wpn} weapon must sit clear in front of belly`).toBeGreaterThan(0.4);
      const lElbow = rig.bodyPivot.worldToLocal(rig.leftForearm.getWorldPosition(new THREE.Vector3()));
      const rElbow = rig.bodyPivot.worldToLocal(rig.rightForearm.getWorldPosition(new THREE.Vector3()));
      expect(Math.hypot(lElbow.x, lElbow.z), `${wpn} left elbow must stay outside torso`).toBeGreaterThan(0.36);
      expect(Math.hypot(rElbow.x, rElbow.z), `${wpn} right elbow must stay outside torso`).toBeGreaterThan(0.36);

      rig.triggerMuzzleFlash();
      rig.triggerFlinch();
      rig.setPose(0.05, 5.2, false, 0.2, true, false, false);
      rig.setPose(0.12, 0.0, true, -0.1, true, false, true);
      expect(rig.weaponPivot.rotation.x, `${wpn} reload must not stab weapon straight down`).toBeLessThan(0.05);
      rig.setPose(0.2, 0.0, false, 0, false, false, false);
      expect(rig.deathProgress).toBeGreaterThan(0);
    }

    cache.dispose();
  });

  it('merges static geometry cleanly within draw-call budget, keeps spawns unobstructed, and connects all 51 nav nodes', () => {
    const map = buildTuxOutpostMap(makeMockTextures(), false);

    // Count meshes in the entire map scene graph (must stay ultra-low for weak PCs!)
    let meshCount = 0;
    map.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount++;
    });
    expect(meshCount).toBeLessThan(105);
    expect(map.capturePoints.length).toBe(5);
    expect(map.barrels.length).toBeGreaterThanOrEqual(12);
    expect(map.collision.cylinders.length).toBeGreaterThan(140);
    expect(map.collision.ellipsoids.length).toBeGreaterThan(45);

    // Every single spawn point across HQ & all 5 flags must NOT start stuck inside a solid wall!
    for (const anchor of map.spawnAnchors) {
      for (const pt of anchor.points) {
        const probe = pt.clone();
        const vel = new THREE.Vector3();
        const res = map.collision.resolveCharacterMove(probe, vel, 0.44, 1.78, 0.016);
        expect(res.hitWall, `Spawn ${anchor.id} at (${pt.x}, ${pt.z}) overlapped obstacle`).toBe(false);
      }
    }

    // BFS reachability from HQ Blue to every single NavNode (HQ Red + all 5 capture points A..E)
    const startIdx = map.navNodes.findIndex((n) => n.tag === 'hq_blue');
    expect(startIdx).toBeGreaterThanOrEqual(0);
    const visited = new Set<number>([startIdx]);
    const queue = [startIdx];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nb of map.navNodes[cur].neighbors) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    expect(visited.size).toBe(map.navNodes.length);

    // Verify A* pathfinding from HQ Blue to HQ Red succeeds
    const redIdx = map.navNodes.findIndex((n) => n.tag === 'hq_red');
    const route = findNavPath(map.navNodes, startIdx, redIdx, 7);
    expect(route.length).toBeGreaterThan(3);
    expect(route[route.length - 1]).toBe(redIdx);

    // Verify live shadow toggle switches static/tree/barrel shadow flags cleanly
    map.setShadowsEnabled(true);
    let shadowCasters = 0;
    map.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.castShadow) shadowCasters++;
    });
    expect(shadowCasters).toBeGreaterThan(10);
    map.setShadowsEnabled(false);
    let shadowCastersOff = 0;
    map.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.castShadow) shadowCastersOff++;
    });
    expect(shadowCastersOff).toBe(0);

    // Verify EffectsManager shares deployable geometries/materials (no unbounded GPU leak) and bounces grenades on snow
    const fx = new EffectsManager(makeMockTextures(), QUALITY_PRESETS.medium);
    for (let k = 0; k < 20; k++) {
      fx.deployGadget('medbag', new THREE.Vector3(k, 1, 0), `bot_${k % 2}`, 'Medic', 'blue');
      fx.deployGadget('ammobox', new THREE.Vector3(k, 1, 2), `sup_${k % 2}`, 'Support', 'blue');
      fx.deployGadget('mine', new THREE.Vector3(k, 1, 4), 'eng_1', 'Engineer', 'blue');
      fx.deployGadget('sensor', new THREE.Vector3(k, 1, 6), 'rec_1', 'Recon', 'blue');
    }
    expect(fx.deployables.length).toBeLessThanOrEqual(8);
    const groundY = getTerrainHeight(12, 12);
    fx.throwGrenade(
      new THREE.Vector3(12, groundY + 0.6, 12),
      new THREE.Vector3(2, -4, 0),
      'p1',
      'Tux',
      'blue',
      2.0,
      false,
      false
    );
    for (let step = 0; step < 30; step++) {
      fx.update(0.016, new THREE.Vector3(12, groundY, 12), map.collision, () => {});
      if (fx.grenades.length > 0) {
        expect(fx.grenades[0].pos.y).toBeGreaterThanOrEqual(
          getTerrainHeight(fx.grenades[0].pos.x, fx.grenades[0].pos.z)
        );
      }
    }
    fx.dispose();

    map.dispose();
  });
});

describe('SoundEngine Web Audio Reliability & 12 Weapon Signatures', () => {
  it('unlocks, resumes suspended/interrupted/closed contexts, guards NaN volume, and synthesizes all 12 weapons without AudioParam errors', () => {
    let createdCount = 0;
    let resumeCalls = 0;
    let startedSources = 0;
    let convolversCreated = 0;
    let waveShapersCreated = 0;
    let buffersCreated = 0;
    const createdWeaponPeaks: number[] = [];
    let currentCtx: { state: string } | null = null;

    const makeParam = (initial = 0) => ({
      value: initial,
      setValueAtTime(v: number, t: number) {
        if (!Number.isFinite(v) || !Number.isFinite(t)) throw new TypeError('Non-finite AudioParam');
        this.value = v;
      },
      exponentialRampToValueAtTime(v: number, t: number) {
        if (!Number.isFinite(v) || v <= 0 || !Number.isFinite(t)) {
          throw new RangeError(`Invalid exponentialRamp target ${v} at ${t}`);
        }
        this.value = v;
      },
      linearRampToValueAtTime(v: number, t: number) {
        if (!Number.isFinite(v) || !Number.isFinite(t)) {
          throw new TypeError(`Non-finite linearRamp target ${v} at ${t}`);
        }
        this.value = v;
      },
      setTargetAtTime(v: number, t: number, tc: number) {
        if (!Number.isFinite(v) || !Number.isFinite(t) || !Number.isFinite(tc)) {
          throw new TypeError('Non-finite setTargetAtTime');
        }
        this.value = v;
      },
    });

    class MockAudioContext {
      state: AudioContextState = 'suspended';
      currentTime = 1.0;
      sampleRate = 44100;
      destination = {};
      constructor() {
        createdCount++;
        currentCtx = this;
      }
      resume() {
        resumeCalls++;
        this.state = 'running';
        return Promise.resolve();
      }
      close() {
        this.state = 'closed';
        return Promise.resolve();
      }
      createGain() {
        return { gain: makeParam(1), connect: () => {} };
      }
      createDynamicsCompressor() {
        return {
          threshold: makeParam(-24),
          knee: makeParam(30),
          ratio: makeParam(12),
          attack: makeParam(0.003),
          release: makeParam(0.25),
          connect: () => {},
        };
      }
      createBiquadFilter() {
        return { type: 'lowpass', frequency: makeParam(350), Q: makeParam(1), connect: () => {} };
      }
      createConvolver() {
        convolversCreated++;
        return { buffer: null as unknown, connect: () => {} };
      }
      createWaveShaper() {
        waveShapersCreated++;
        return { curve: null as unknown, oversample: 'none', connect: () => {} };
      }
      createBuffer(ch: number, len: number, _sr: number) {
        buffersCreated++;
        const channels = Array.from({ length: ch }, () => new Float32Array(len));
        const buf = { getChannelData: (idx: number) => channels[idx] ?? channels[0] };
        if (ch === 1 && len > 2000 && len < 25000) {
          // Track pre-synthesized weapon PCM buffers (verified non-silent below)
          setTimeout(() => {
            let peak = 0;
            for (let k = 0; k < channels[0].length; k++) peak = Math.max(peak, Math.abs(channels[0][k]));
            createdWeaponPeaks.push(peak);
          }, 0);
        }
        return buf;
      }
      createBufferSource() {
        return {
          buffer: null,
          loop: false,
          playbackRate: { value: 1 },
          connect: () => {},
          start: () => {
            startedSources++;
          },
          stop: () => {},
        };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: makeParam(440),
          connect: () => {},
          start: () => {
            startedSources++;
          },
          stop: () => {},
        };
      }
    }

    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      AudioContext: MockAudioContext,
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    try {
      const sfx = new SoundEngine();
      sfx.setVolume(Number.NaN);
      expect(sfx.getVolume()).toBe(0.7);

      sfx.unlock();
      expect(createdCount).toBe(1);
      expect(resumeCalls).toBe(1);
      expect(sfx.getState()).toBe('running');

      // Exercise every weapon at close range and distant range
      const allIds = Object.keys(WEAPONS) as WeaponId[];
      for (const wid of allIds) {
        sfx.playWeaponFire(wid, 0);
        sfx.playWeaponFire(wid, 45);
      }

      // Exercise every other SFX cue including realistic military foley
      sfx.playLauncherThump();
      sfx.playBulletWhiz(0.85);
      sfx.playWeaponSwitch();
      sfx.playGrenadeThrow();
      sfx.playGadgetDeploy();
      sfx.playDefibZap();
      sfx.playRocketLaunch();
      sfx.playShieldClang();
      sfx.playShieldBash(false);
      sfx.playShieldBash(true);
      sfx.playBladeSlash(false);
      sfx.playBladeSlash(true);
      sfx.playKnifeImpact(true);
      sfx.playKnifeImpact(false);
      sfx.playC4Clacker();
      sfx.playC4Stick();
      sfx.playHitmarker(false, false);
      sfx.playHitmarker(true, true);
      sfx.playReloadClick('start');
      sfx.playReloadClick('finish');
      sfx.playFootstep(true);
      sfx.playFootstep(false);
      sfx.playExplosion(12);
      sfx.playDamageTaken();
      sfx.playCaptureChime(true);
      sfx.playCaptureChime(false);
      sfx.playUavSonar();
      sfx.playStimHeal();
      sfx.playSpotPing();
      sfx.playTankCannon(0);
      sfx.playTankCannon(55);
      sfx.playAutocannon(10);
      sfx.playHeavyMg(15);
      sfx.playArmorRicochet(8);
      sfx.playVehicleEnginePulse(true, 0.7);
      sfx.playVehicleEnginePulse(false, 0.4);
      expect(convolversCreated).toBeGreaterThanOrEqual(1);
      expect(buffersCreated).toBeGreaterThanOrEqual(14); // noise + 12 unique weapon PCM samples + stereo IR!
      expect(waveShapersCreated).toBeGreaterThanOrEqual(2);
      expect(startedSources).toBeGreaterThan(45);
      expect(createdWeaponPeaks.every((p) => Number.isFinite(p))).toBe(true);

      // Recovery from browser/PipeWire audio suspend ('interrupted') and 'closed' context!
      currentCtx!.state = 'interrupted';
      sfx.playSpotPing();
      expect(resumeCalls).toBe(2);

      currentCtx!.state = 'closed';
      sfx.playWeaponFire('ak_tux', 0);
      expect(createdCount).toBe(2);
      expect(sfx.getState()).toBe('running');

      sfx.dispose();
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });
});

describe('RU / EN Interface Localization (i18n)', () => {
  it('maintains complete key parity across RU and EN dictionaries and translates weapons, classes, zones, and stances', () => {
    const ruKeys = Object.keys(UI_STRINGS.ru).sort();
    const enKeys = Object.keys(UI_STRINGS.en).sort();
    expect(enKeys).toEqual(ruKeys);

    // No empty translations in either language
    for (const key of ruKeys as UiKey[]) {
      expect(UI_STRINGS.ru[key].trim().length, `Empty RU string for ${key}`).toBeGreaterThan(0);
      expect(UI_STRINGS.en[key].trim().length, `Empty EN string for ${key}`).toBeGreaterThan(0);
    }

    const prev = getLanguage();
    try {
      setLanguage('en');
      expect(getLanguage()).toBe('en');
      expect(t('btnStart')).toBe('DEPLOY');
      expect(t('popupKill', { pts: 100, name: 'Root-Daemon' })).toBe('+100 ELIMINATION (Root-Daemon)');
      expect(getModeLabel('conquest')).toBe('CONQUEST');
      expect(getStanceLabel('slide')).toBe('SLIDE');
      expect(getFlagName('flag_c', 'Командный пункт')).toBe('Command Hub');
      expect(getZoneName(-66, 6)).toContain('HANGAR');
      expect(getZoneName(64, -12)).toContain('RADAR');

      for (const cid of CLASS_IDS) {
        const ct = getClassText(cid, CLASSES[cid], 'en');
        expect(ct.name).not.toBe(CLASSES[cid].name);
        expect(ct.gadgetName.length).toBeGreaterThan(2);
      }
      for (const wid of Object.keys(WEAPONS) as WeaponId[]) {
        const wt = getWeaponText(wid, WEAPONS[wid].roleLabel, WEAPONS[wid].traitSummary, 'en');
        expect(wt.roleLabel).not.toBe(WEAPONS[wid].roleLabel);
        expect(wt.traitSummary.length).toBeGreaterThan(8);
      }

      setLanguage('ru');
      expect(t('btnStart')).toBe('В БОЙ');
      expect(getStanceLabel('slide')).toBe('ПОДКАТ');
      expect(getZoneName(-66, 6)).toContain('АНГАР');
    } finally {
      setLanguage(prev);
    }
  });
});

describe('Unique Class 3rd Equipment Slot (Independent from E Gadget)', () => {
  it('gives each of the 5 classes a distinct Slot 3 tool separate from E, with independent ammo/cooldowns and C4/RPG/Shield mechanics', () => {
    const world = new CollisionWorld();
    const player = new PlayerController();
    const seenSlot3 = new Set<string>();
    const seenGadgets = new Set<string>();

    for (const cid of CLASS_IDS) {
      const spec = CLASSES[cid];
      player.applyLoadout(cid, spec.defaultPrimary);
      expect(player.activeSlot).toBe('primary');
      expect(player.slot3Ammo).toBe(spec.slot3MaxAmmo);
      expect(player.currentSlot3Id).toBe(spec.slot3Id);
      expect(spec.slot3Id).not.toBe(spec.gadgetId);
      seenSlot3.add(spec.slot3Id);
      seenGadgets.add(spec.gadgetId);

      // Cycle primary -> secondary -> gadget (slot 3) -> primary
      expect(player.cycleSlot(1)).toBe('secondary');
      expect(player.cycleSlot(1)).toBe('gadget');
      expect(player.startReload()).toBe(false);
      expect(player.cycleSlot(1)).toBe('primary');

      // Direct switch to Slot 3 and verify LMB triggers Slot 3 without touching E gadget cooldown!
      expect(player.switchSlot('gadget')).toBe(true);
      player.fireCooldown = 0;
      player.input.fire = true;
      const step = player.update(0.016, 1.0, world, () => {}, () => {});
      expect(step.wantsFire).toBe(false);
      expect(step.wantsGadgetPrimary).toBe(true);
      player.input.fire = false;

      if (spec.slot3MaxAmmo > 0) {
        expect(player.consumeSlot3Action(0.5, true)).toBe(true);
        expect(player.slot3Ammo).toBe(spec.slot3MaxAmmo - 1);
        expect(player.gadgetCooldown).toBe(0); // E gadget stays completely independent!
        // Advance time slightly and verify smooth recharge progress reporting!
        player.update(1.0, 2.0, world, () => {}, () => {});
        expect(player.getSlot3RechargeProgress()).toBeGreaterThan(0);
        expect(player.getSlot3RechargeProgress()).toBeLessThan(1);
        expect(player.refillFromAmmoBox(true)).toBe(true);
        expect(player.slot3Ammo).toBe(spec.slot3MaxAmmo);
        expect(player.getSlot3RechargeProgress()).toBe(0);
      } else {
        // Assault's ballistic shield has unlimited uses + frontal block states!
        expect(player.isHoldingShield).toBe(true);
        player.input.aim = true;
        expect(player.isBracingShield).toBe(true);
        player.input.aim = false;
        expect(player.consumeSlot3Action(0.5, false)).toBe(true);
        expect(player.consumeSlot3Action(0.5, false)).toBe(false);
      }
      if (cid === 'recon') {
        player.vel.set(0, 0, 0);
        player.applyForwardLunge(0, -1, 3.8);
        expect(player.vel.z).toBeCloseTo(-3.8, 3);
      }
    }
    expect(seenSlot3.size).toBe(5);
    expect(seenGadgets.size).toBe(5);
  });

  it('builds and animates 5 distinct 3D Slot-3 models (Shield, Defib, RPG-7X, C4, Blade) and supports sticky C4 detonation', () => {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) as unknown as THREE.CanvasTexture;
    const mockTex = {
      snowGround: tex,
      desertGround: tex,
      repairPad: tex,
      concrete: tex,
      concreteDark: tex,
      asphalt: tex,
      helipad: tex,
      woodCrate: tex,
      sandbag: tex,
      containerBlue: tex,
      containerRed: tex,
      containerOlive: tex,
      containerHazard: tex,
      hangarMetal: tex,
      armorPlate: tex,
      hazardStripe: tex,
      gunWood: tex,
      muzzleFlash: tex,
      softParticle: tex,
      vestBlue: tex,
      vestRed: tex,
      reticleHoloCyan: tex,
      reticleReflexAmber: tex,
      reticleLmgGreen: tex,
      flagEmblem: tex,
      dispose: () => {},
    } as TextureLibrary;

    const vm = new WeaponViewModel(mockTex);
    for (const cid of CLASS_IDS) {
      const s3id = CLASSES[cid].slot3Id;
      expect(vm.hasSlot3Rig(s3id), `Missing Slot-3 3D rig for ${s3id}`).toBe(true);
      vm.setSlot3(s3id, false);
      expect(vm.getActiveSlot3Id()).toBe(s3id);
      vm.setSlot3AmmoVisual(2, 1);
      if (s3id === 'shield') vm.triggerShieldBlockHit();
      vm.triggerSlot3Action('primary');
      for (let i = 0; i < 8; i++) {
        vm.update(0.06, true, false, false, 2.0, 0.5, false, 0, false);
      }
      if (s3id === 'blade') {
        // Verify alternating second combo slash!
        vm.triggerSlot3Action('primary');
        for (let i = 0; i < 5; i++) vm.update(0.05, false, false, false, 3.0, 0, false, 0, false);
      }
      vm.triggerSlot3Action('secondary');
      for (let i = 0; i < 6; i++) {
        vm.update(0.05, false, false, false, 2.0, 0, false, 0, false);
      }
      // Exercise bespoke 'F' inspect animation on every Slot-3 tool!
      vm.triggerInspect();
      for (let i = 0; i < 6; i++) {
        vm.update(0.2, false, false, false, 0, 0, false, 0, false);
      }
    }
    vm.setWeapon('ak_tux', true);
    expect(vm.getActiveSlot3Id()).toBeNull();
    vm.dispose();

    // Verify Support wall-normal sticky C4, 3D RPG/knife world projectiles & Shield/Electric VFX
    const world = new CollisionWorld();
    world.addBox(4.5, 2, 0, 1, 4, 4, 'concrete', 'test-wall');
    const fx = new EffectsManager(mockTex, QUALITY_PRESETS.medium);
    fx.spawnShieldSparks(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 0, 1));
    fx.spawnElectricBurst(new THREE.Vector3(1, 1.2, 0));

    // Flying RPG rocket, C4 satchel, and throwing knife build multi-part 3D groups (not single stretched spheres!)
    fx.throwGrenade(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(20, 0, 0), 'eng1', 'Eng', 'blue', 3, false, true, 'rpg');
    fx.throwGrenade(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(14, 1, 0), 'sup1', 'Sup', 'blue', 3, false, true, 'c4_flight');
    fx.throwGrenade(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(25, 0, 0), 'rec1', 'Rec', 'blue', 3, false, true, 'knife');
    expect(fx.grenades.every((g) => g.mesh.children.length >= 4)).toBe(true);

    // Step simulation until C4 & knife strike the vertical wall at x=4
    const sticks: string[] = [];
    for (let s = 0; s < 35; s++) {
      fx.update(
        0.02,
        new THREE.Vector3(0, 1.5, 0),
        world,
        () => {},
        undefined,
        (kind) => sticks.push(kind)
      );
    }
    expect(sticks).toContain('c4');
    expect(sticks).toContain('knife');
    expect(fx.countOwnerC4('sup1')).toBe(1);

    // Wall-mounted C4 must be rotated flush against the vertical wall normal (-X), not flat upright!
    const wallC4 = fx.deployables.find((d) => d.kind === 'c4')!;
    expect(Math.abs(wallC4.group.quaternion.z)).toBeGreaterThan(0.5);

    fx.deployGadget('c4', new THREE.Vector3(2, 1, 2), 'sup1', 'Sup', 'blue');
    expect(fx.countOwnerC4('sup1')).toBe(2);
    const blasts = fx.detonateOwnerC4('sup1');
    expect(blasts.length).toBe(2);
    expect(fx.countOwnerC4('sup1')).toBe(0);
    fx.dispose();
  });
});

describe('Map 2: Iron Arc Basin (400×400m Armored Vehicle Warfare)', () => {
  const makeMockTextures = (): TextureLibrary => {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1) as unknown as THREE.CanvasTexture;
    return {
      snowGround: tex,
      desertGround: tex,
      repairPad: tex,
      concrete: tex,
      concreteDark: tex,
      asphalt: tex,
      helipad: tex,
      woodCrate: tex,
      sandbag: tex,
      containerBlue: tex,
      containerRed: tex,
      containerOlive: tex,
      containerHazard: tex,
      hangarMetal: tex,
      armorPlate: tex,
      hazardStripe: tex,
      gunWood: tex,
      muzzleFlash: tex,
      softParticle: tex,
      vestBlue: tex,
      vestRed: tex,
      reticleHoloCyan: tex,
      reticleReflexAmber: tex,
      reticleLmgGreen: tex,
      flagEmblem: tex,
      dispose: () => {},
    };
  };

  it('sculpts armored highway flats, hull-down tank ridges D/E, and depressed central canyon wadi', () => {
    const hqBlue = getIronTerrainHeight(0, 154);
    const hqRed = getIronTerrainHeight(0, -154);
    const foundry = getIronTerrainHeight(-112, 10);
    const refinery = getIronTerrainHeight(112, -10);
    const redoubtD = getIronTerrainHeight(-64, 84);
    const artilleryE = getIronTerrainHeight(64, -84);
    const wadiCenter = getIronTerrainHeight(0, 0);

    expect(hqBlue).toBeCloseTo(1.5, 1);
    expect(hqRed).toBeCloseTo(1.5, 1);
    expect(foundry).toBeCloseTo(1.8, 1);
    expect(refinery).toBeCloseTo(2.0, 1);
    expect(redoubtD).toBeCloseTo(5.5, 1);
    expect(artilleryE).toBeCloseTo(5.5, 1);
    expect(wadiCenter).toBeLessThan(-2.5);
    expect(redoubtD).toBeGreaterThan(foundry + 3.0);

    const n = getIronTerrainNormal(40, 40);
    expect(n.length()).toBeCloseTo(1.0, 4);
    expect(isOnIronRoad(0, 90)).toBe(true);
    expect(getZoneName(-112, 10, 'ru', 'iron_basin')).toContain('ЗАВОД');
    expect(getZoneName(-112, 10, 'en', 'iron_basin')).toContain('FOUNDRY');
    expect(getZoneName(112, -10, 'ru', 'iron_basin')).toContain('НЕФТЕБАЗА');
    expect(getZoneName(0, 0, 'en', 'iron_basin')).toContain('VIADUCT');
  });

  it('builds Iron Arc Basin within draw-call budget, keeps all infantry & vehicle spawns unobstructed, and connects all NavNodes', () => {
    const map = buildMapById('iron_basin', makeMockTextures(), false);
    expect(map.mapId).toBe('iron_basin');
    expect(map.capturePoints.length).toBe(5);
    expect(map.vehicleSpawns.length).toBe(12);
    expect(map.repairPads.length).toBe(4);
    expect(map.barrels.length).toBeGreaterThanOrEqual(14);

    let meshCount = 0;
    map.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshCount++;
    });
    expect(meshCount).toBeLessThan(125);

    // Every infantry spawn anchor must start cleanly unobstructed
    for (const anchor of map.spawnAnchors) {
      for (const pt of anchor.points) {
        const probe = pt.clone();
        const vel = new THREE.Vector3();
        const res = map.collision.resolveCharacterMove(probe, vel, 0.44, 1.78, 0.016);
        expect(res.hitWall, `Iron Basin spawn ${anchor.id} at (${pt.x}, ${pt.z}) overlapped obstacle`).toBe(false);
      }
    }

    // Every vehicle spawn bay must have clear maneuver room without starting wedged inside a wall!
    for (const vs of map.vehicleSpawns) {
      const sy = map.collision.sampleFloorHeight(vs.x, map.terrain.getHeight(vs.x, vs.z) + 4, vs.z, 1.0).y;
      const probe = new THREE.Vector3(vs.x, sy, vs.z);
      const vel = new THREE.Vector3();
      const res = map.collision.resolveCharacterMove(probe, vel, 2.5, 2.4, 0.016);
      expect(res.hitWall, `Vehicle spawn ${vs.id} at (${vs.x}, ${vs.z}) overlapped obstacle`).toBe(false);
    }

    // BFS reachability from HQ Blue to 100% of NavNodes
    const startIdx = map.navNodes.findIndex((n) => n.tag === 'hq_blue');
    const redIdx = map.navNodes.findIndex((n) => n.tag === 'hq_red');
    expect(startIdx).toBeGreaterThanOrEqual(0);
    expect(redIdx).toBeGreaterThanOrEqual(0);
    const visited = new Set<number>([startIdx]);
    const queue = [startIdx];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nb of map.navNodes[cur].neighbors) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    expect(visited.size).toBe(map.navNodes.length);

    const route = findNavPath(map.navNodes, startIdx, redIdx, 5);
    expect(route.length).toBeGreaterThan(4);
    expect(route[route.length - 1]).toBe(redIdx);

    // Verify Iron Viaduct upper deck at (0, 0) is elevated at y = 4.6m while wadi beneath is at y < -2.5m
    const bridgeFloor = map.collision.sampleFloorHeight(0, 5.0, 0, 1.0);
    expect(bridgeFloor.y).toBeCloseTo(4.6, 1);
    const wadiFloor = map.collision.sampleFloorHeight(0, -2.5, 0, 1.0);
    expect(wadiFloor.y).toBeLessThan(-2.5);

    map.dispose();
  });

  it('drives, aims turrets, raycasts OBB hitboxes, and enforces armor ricochet & rear-armor crits across MBT, IFV, and Buggy', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const vehicles = map.vehicleSpawns.slice(0, 3).map((def) => {
      const v = new MilitaryVehicle(def, vCache, false);
      v.resetToSpawn(map.collision, 'blue');
      return v;
    });

    const [tank, ifv, buggy] = vehicles;
    expect(tank.type).toBe('tank');
    expect(ifv.type).toBe('ifv');
    expect(buggy.type).toBe('buggy');

    // Drive Tank forward along the HQ apron & slew turret independently
    const startZ = tank.pos.z;
    tank.board('p1', 'Tux-Driver', 'blue', false);
    for (let step = 0; step < 30; step++) {
      tank.updatePhysics(0.05, 1, 0, false, 0.8, 0.12, map.collision, vehicles);
    }
    expect(tank.pos.z).toBeLessThan(startZ - 6);
    expect(tank.turretYaw).toBeCloseTo(0.8, 1);
    expect(tank.turretPitch).toBeCloseTo(0.12, 1);

    // OBB raycast detects frontal hit (rearHit=false) and rear hit (rearHit=true)
    const frontHit = tank.raycastHitbox(
      new THREE.Vector3(tank.pos.x, tank.pos.y + 1.2, tank.pos.z - 15),
      new THREE.Vector3(0, 0, 1),
      40
    );
    expect(frontHit).not.toBeNull();
    expect(frontHit?.rearHit).toBe(false);

    const rearHit = tank.raycastHitbox(
      new THREE.Vector3(tank.pos.x, tank.pos.y + 1.2, tank.pos.z + 15),
      new THREE.Vector3(0, 0, -1),
      40
    );
    expect(rearHit).not.toBeNull();
    expect(rearHit?.rearHit).toBe(true);

    // Small-arms & rifle-caliber rounds ricochet harmlessly off heavy Tank and armored IFV hulls;
    // Up-Armored HMMWV strongly resists standard infantry rifle fire!
    const ric = tank.takeDamage(28, true, false, false, false);
    expect(ric.ricochet).toBe(true);
    expect(ric.appliedDamage).toBe(0);
    expect(tank.hp).toBe(tank.maxHp);

    const tankApRic = tank.takeDamage(92, false, true, false, false);
    expect(tankApRic.ricochet).toBe(true);
    expect(tankApRic.appliedDamage).toBe(0);

    const ifvSmallArms = ifv.takeDamage(28, true, false, false, false);
    expect(ifvSmallArms.ricochet).toBe(true);
    expect(ifvSmallArms.appliedDamage).toBe(0);
    expect(ifv.hp).toBe(ifv.maxHp);

    const buggySmallArms = buggy.takeDamage(27, true, false, false, false);
    expect(buggySmallArms.ricochet).toBe(false);
    expect(buggySmallArms.appliedDamage).toBeLessThanOrEqual(5);
    buggy.resetToSpawn(map.collision, 'blue');

    // Rear-armor RPG hit deals 1.5x critical damage!
    const frontRpg = tank.takeDamage(180, false, false, true, false);
    const rearRpg = tank.takeDamage(180, false, false, true, true);
    expect(frontRpg.rearCrit).toBe(false);
    expect(rearRpg.rearCrit).toBe(true);
    expect(rearRpg.appliedDamage).toBeGreaterThan(frontRpg.appliedDamage);

    // Final explosive finishes Tank cleanly and starts respawn timer
    const killRes = tank.takeDamage(500, false, false, true, true);
    expect(killRes.destroyed).toBe(true);
    expect(tank.alive).toBe(false);
    expect(tank.respawnTimer).toBeGreaterThan(10);

    // Localized HUD state
    const hudRu = ifv.getHudState('third', false, null, 'ru');
    const hudEn = ifv.getHudState('first', true, 142, 'en');
    expect(hudRu.name).toContain('BASH-80');
    expect(hudEn.opticsRange).toBe(142);

    // Safe exit position doesn't clip into walls
    const exitPos = buggy.getSafeExitPosition(map.collision);
    expect(Number.isFinite(exitPos.x) && Number.isFinite(exitPos.y) && Number.isFinite(exitPos.z)).toBe(true);

    // Upgraded vehicle model detail & dynamic animations (steering, suspension, cannon recoil rock, antennas)
    expect(tank.getPartCounts().wheels).toBe(16);
    expect(tank.getPartCounts().antennas).toBe(2);
    expect(ifv.getPartCounts().wheels).toBe(8);
    expect(ifv.getPartCounts().steerPivots).toBe(4);
    expect(buggy.getPartCounts().wheels).toBe(4);
    expect(buggy.getPartCounts().steerPivots).toBe(2);

    buggy.board('p2', 'Tux-Scout', 'blue', false);
    for (let s = 0; s < 12; s++) {
      buggy.updatePhysics(0.05, 1, 1, true, 0, 0, map.collision, vehicles);
    }
    expect(Math.abs(buggy.steerAngle)).toBeGreaterThan(0.25);
    expect(Math.abs(buggy.suspRoll)).toBeGreaterThan(0.01);
    expect(Math.abs(buggy.antennaPitch) + Math.abs(buggy.antennaRoll)).toBeGreaterThan(0.02);

    const [dustL, dustR] = buggy.getDustEmitterPositions();
    expect(dustL.distanceTo(dustR)).toBeGreaterThan(1.5);

    // Cannon firing recoil rocks hull suspension & sways turret whip antennas
    ifv.board('p3', 'Tux-IFV', 'blue', false);
    ifv.triggerMuzzleVisual(0.7, false);
    ifv.updatePhysics(0.05, 0, 0, false, ifv.yaw, 0, map.collision, vehicles);
    expect(Math.abs(ifv.suspPitch)).toBeGreaterThan(0.0005);

    // Destruction persistent scorched wreck: turret blow-off flight, secondary cook-off, smoke & solid cover!
    const wreck = new VehicleWreck(tank, vCache, false);
    expect(wreck.debris.length).toBeGreaterThanOrEqual(7);
    const turretDebris = wreck.debris.find((d) => d.isTurret)!;
    const initialTurretY = turretDebris.mesh.position.y;
    let smokeCalls = 0;
    let cookoffFired = false;
    let maxTurretY = initialTurretY;

    for (let step = 0; step < 120; step++) {
      const alive = wreck.update(
        0.05,
        map.collision,
        () => {
          smokeCalls++;
        },
        () => {
          cookoffFired = true;
        }
      );
      expect(alive).toBe(true);
      maxTurretY = Math.max(maxTurretY, turretDebris.mesh.position.y);
    }
    expect(maxTurretY).toBeGreaterThan(initialTurretY + 2.5); // turret launched skyward!
    expect(cookoffFired).toBe(true);
    expect(smokeCalls).toBeGreaterThan(25);
    expect(turretDebris.settled).toBe(true);

    // Wreck blocks bullets as tactical cover & pushes actors cleanly out of its charred hull
    const coverHit = wreck.raycastHitbox(
      new THREE.Vector3(wreck.pos.x, wreck.pos.y + 0.9, wreck.pos.z - 12),
      new THREE.Vector3(0, 0, 1),
      30
    );
    expect(coverHit).not.toBeNull();
    const actorPos = wreck.pos.clone().add(new THREE.Vector3(0.5, 0, 0));
    expect(wreck.pushOutCircle(actorPos, 0.44)).toBe(true);
    expect(actorPos.distanceTo(wreck.pos)).toBeGreaterThan(2.5);

    // Wreck expires cleanly past maxAge
    let stillActive = true;
    for (let step = 0; step < 400 && stillActive; step++) {
      stillActive = wreck.update(0.05, map.collision, () => {});
    }
    expect(stillActive).toBe(false);
    wreck.dispose();

    for (const v of vehicles) v.dispose();
    vCache.dispose();
    map.dispose();
  });

  it('keeps 1st-person, 2.5x optics, and 3rd-person crosshairs 100% unobstructed by own vehicle mesh across all vehicles, angles & slopes', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const vehicles = map.vehicleSpawns.slice(0, 3).map((def) => {
      const v = new MilitaryVehicle(def, vCache, false);
      v.resetToSpawn(map.collision, 'blue');
      return v;
    });

    // Verify geometry batching keeps draw calls lean even with rich real-world detail
    for (const v of vehicles) {
      expect(v.getPartCounts().meshes).toBeLessThan(85);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.near = 0.01;
    raycaster.far = 60;
    const rightVec = new THREE.Vector3();
    const upVec = new THREE.Vector3();
    const guardDir = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);

    const isVisibleInHierarchy = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    const assertClearSight = (v: MilitaryVehicle, origin: THREE.Vector3, dir: THREE.Vector3, ctxLabel: string) => {
      v.root.updateMatrixWorld(true);
      rightVec.crossVectors(dir, worldUp).normalize();
      upVec.crossVectors(rightVec, dir).normalize();
      const offsets: Array<[number, number]> = [
        [0, 0],
        [0.014, 0],
        [-0.014, 0],
        [0, 0.014],
        [0, -0.014],
      ];
      for (const [ox, oy] of offsets) {
        guardDir.copy(dir).addScaledVector(rightVec, ox).addScaledVector(upVec, oy).normalize();
        raycaster.set(origin, guardDir);
        const hits = raycaster.intersectObject(v.root, true).filter((h) => isVisibleInHierarchy(h.object));
        expect(
          hits.length,
          `${ctxLabel} occluded by own ${v.type} mesh at dist=${hits[0]?.distance.toFixed(2)}m (offset ${ox},${oy})`
        ).toBe(0);
      }
    };

    for (const v of vehicles) {
      const yaws = [0, Math.PI * 0.45, Math.PI, -Math.PI * 0.5];
      const fpPitches = [v.spec.minGunPitch, 0, v.spec.maxGunPitch];
      const tpPitches = [-0.34, -0.18, 0, 0.18, 0.38];
      const slopes: Array<[number, number]> = [
        [0, 0],
        [0.22, 0.14],
        [-0.22, -0.14],
      ];

      for (const [hp, hr] of slopes) {
        v.hullPitch = hp;
        v.hullRoll = hr;

        // 1. 1st-person & 2.5x Gunner Optics unobstructed check
        for (const ty of yaws) {
          for (const tp of fpPitches) {
            v.turretYaw = v.yaw + ty;
            v.turretPitch = tp;
            v.syncTransforms();
            const fp = v.computeFirstPersonCameraPose();
            assertClearSight(v, fp.position, fp.direction, `1st-person/optics yaw=${ty.toFixed(2)} pitch=${tp.toFixed(2)} slope=(${hp},${hr})`);
          }
        }

        // 2. 3rd-person Chase Camera unobstructed check
        for (const ly of yaws) {
          for (const lp of tpPitches) {
            v.turretYaw = v.yaw + ly;
            v.turretPitch = Math.max(v.spec.minGunPitch, Math.min(v.spec.maxGunPitch, lp));
            v.syncTransforms();
            const tp = v.computeThirdPersonCameraPose(v.yaw + ly, lp, map.collision);
            assertClearSight(v, tp.position, tp.direction, `3rd-person yaw=${ly.toFixed(2)} pitch=${lp.toFixed(2)} slope=(${hp},${hr})`);
          }
        }
      }

      // 3. Tight wall & low-ceiling pullback behind vehicle still yields zero self-occlusion!
      v.hullPitch = 0;
      v.hullRoll = 0;
      v.turretYaw = v.yaw;
      v.turretPitch = 0;
      v.syncTransforms();
      const crampedWorld = new CollisionWorld(map.terrain);
      // Place solid concrete wall 1.6m behind the vehicle & a low bunker ceiling right overhead
      const backX = v.pos.x + Math.sin(v.yaw) * 1.6;
      const backZ = v.pos.z + Math.cos(v.yaw) * 1.6;
      crampedWorld.addBox(backX, v.pos.y + 3.0, backZ, 12, 8, 1.0, 'concrete');
      crampedWorld.addBox(v.pos.x, v.pos.y + 4.4, v.pos.z, 16, 0.5, 16, 'concrete');
      const backedPose = v.computeThirdPersonCameraPose(v.yaw, 0, crampedWorld);
      assertClearSight(v, backedPose.position, backedPose.direction, `3rd-person cramped wall/roof pullback`);
    }

    for (const v of vehicles) v.dispose();
    vCache.dispose();
    map.dispose();
  });

  it('simulates realistic vehicle physics: gears, tracked neutral pivot vs wheeled Ackermann, drift/handbrake, slope gravity & 2-axis stabilizer', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const vehicles = map.vehicleSpawns.slice(0, 3).map((def) => {
      const v = new MilitaryVehicle(def, vCache, false);
      v.resetToSpawn(map.collision, 'blue');
      return v;
    });
    const [tank, ifv, buggy] = vehicles;

    // 1. Tracked Tank pivots in place with angular inertia; wheeled Buggy does NOT spin in place!
    tank.board('p1', 'Tanker', 'blue', false);
    buggy.board('p2', 'Scout', 'blue', false);
    const tankYaw0 = tank.yaw;
    const buggyYaw0 = buggy.yaw;
    tank.updatePhysics(0.05, 0, 1, false, tank.yaw, 0, map.collision, vehicles);
    const earlyRate = Math.abs(tank.yawRate);
    for (let i = 0; i < 15; i++) {
      tank.updatePhysics(0.05, 0, 1, false, tank.yaw, 0, map.collision, vehicles);
      buggy.updatePhysics(0.05, 0, 1, false, buggy.yaw, 0, map.collision, vehicles);
    }
    expect(Math.abs(tank.yawRate)).toBeGreaterThan(earlyRate); // smooth rotational inertia build-up
    expect(Math.abs(tank.yaw - tankYaw0)).toBeGreaterThan(0.5); // neutral pivot works
    expect(Math.abs(buggy.yaw - buggyYaw0)).toBeLessThan(0.02); // wheeled 4x4 cannot spin stationary

    // 2. Multi-gear progression, brake-to-reverse, & HMMWV handbrake drift!
    buggy.resetToSpawn(map.collision, 'blue');
    buggy.board('p2', 'Scout', 'blue', false);
    for (let i = 0; i < 45; i++) {
      buggy.updatePhysics(0.05, 1, 0, true, buggy.yaw, 0, map.collision, vehicles, false);
    }
    expect(buggy.gear).toBeGreaterThanOrEqual(3);
    expect(buggy.rpmRatio).toBeGreaterThan(0.35);
    expect(buggy.speed).toBeGreaterThan(18);

    // Engage handbrake + steer at speed -> real lateral tire slip (drift)!
    let maxLatSlip = 0;
    let sawDrift = false;
    for (let i = 0; i < 14; i++) {
      buggy.updatePhysics(0.05, 0, 1, false, buggy.yaw, 0, map.collision, vehicles, true);
      maxLatSlip = Math.max(maxLatSlip, Math.abs(buggy.latSpeed));
      if (buggy.drifting) sawDrift = true;
    }
    expect(buggy.handbrakeActive).toBe(true);
    expect(maxLatSlip).toBeGreaterThan(2.0);
    expect(sawDrift).toBe(true);

    // Reverse engages cleanly after stopping
    for (let i = 0; i < 35; i++) {
      buggy.updatePhysics(0.05, -1, 0, false, buggy.yaw, 0, map.collision, vehicles, false);
    }
    expect(buggy.gear).toBe(-1);
    expect(buggy.getGearLabel()).toBe('R');
    expect(buggy.speed).toBeLessThan(-3);

    // 3. Longitudinal slope gravity: uphill climb accelerates slower than downhill!
    ifv.resetToSpawn(map.collision, 'blue');
    ifv.board('p3', 'Driver', 'blue', false);
    ifv.hullPitch = 0.28; // steep uphill
    ifv.updatePhysics(0.05, 0.5, 0, false, ifv.yaw, 0, map.collision, vehicles);
    const uphillSpeed = ifv.speed;

    ifv.resetToSpawn(map.collision, 'blue');
    ifv.board('p3', 'Driver', 'blue', false);
    ifv.hullPitch = -0.28; // steep downhill
    ifv.updatePhysics(0.05, 0.5, 0, false, ifv.yaw, 0, map.collision, vehicles);
    const downhillSpeed = ifv.speed;
    expect(downhillSpeed).toBeGreaterThan(uphillSpeed + 0.18);

    // 4. 2-Axis Gyro-Stabilizer: keeps 3D barrel level even when Tank hull pitches uphill!
    tank.resetToSpawn(map.collision, 'blue');
    tank.hullPitch = 0.24;
    tank.hullRoll = 0;
    tank.turretYaw = tank.yaw;
    tank.turretPitch = 0;
    tank.syncTransforms();
    expect(tank.gunPivot.rotation.x).toBeLessThan(-0.18);

    // 5. Bail-out coasting: exiting a speeding Buggy on the move lets it keep rolling forward in neutral!
    buggy.resetToSpawn(map.collision, 'blue');
    buggy.pos.set(0, map.terrain.getHeight(0, 120), 120);
    buggy.yaw = 0;
    buggy.syncTransforms();
    buggy.board('p2', 'Scout', 'blue', false);
    for (let i = 0; i < 45; i++) {
      buggy.updatePhysics(0.05, 1, 0, true, buggy.yaw, 0, map.collision, vehicles, false);
    }
    const bailPos = buggy.pos.clone();
    const bailSpeed = buggy.speed;
    expect(bailSpeed).toBeGreaterThan(18);
    buggy.disembark();
    expect(buggy.driverId).toBeNull();
    expect(buggy.ghostCoastTimer).toBeGreaterThan(5);
    expect(buggy.lastDriverId).toBe('p2');
    // Coast driverless for 2.0 seconds -> rolls smoothly far ahead instead of slamming on brakes!
    for (let i = 0; i < 40; i++) {
      buggy.updatePhysics(0.05, 0, 0, false, null, null, map.collision, vehicles, false);
    }
    expect(buggy.pos.distanceTo(bailPos)).toBeGreaterThan(28);
    expect(buggy.speed).toBeGreaterThan(10);

    for (const v of vehicles) v.dispose();
    vCache.dispose();
    map.dispose();
  });

  it('enforces solid vehicle OBB collision (actors, walkable roofs, vehicle-vs-vehicle SAT) and sticks C4 onto moving hulls & rotating turrets', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const vehicles = map.vehicleSpawns.slice(0, 3).map((def) => {
      const v = new MilitaryVehicle(def, vCache, false);
      v.resetToSpawn(map.collision, 'blue');
      return v;
    });
    const [tank, ifv, buggy] = vehicles;

    // 1. Solid OBB actor collision: soldier walking into Tank side/front is solidly pushed out (zero ghosting!)
    const soldierPos = new THREE.Vector3(tank.pos.x + tank.spec.halfW - 0.1, tank.pos.y + 0.1, tank.pos.z);
    const soldierVel = new THREE.Vector3(-4, 0, 0);
    const sideCol = tank.resolveActorCollision(soldierPos, soldierVel, 0.44, 1.78, 0.016);
    expect(sideCol.collided).toBe(true);
    expect(sideCol.groundedOnRoof).toBe(false);
    expect(Math.abs(soldierPos.x - tank.pos.x)).toBeGreaterThanOrEqual(tank.spec.halfW + 0.43);
    expect(soldierVel.x).toBeGreaterThanOrEqual(-0.01);

    // 2. Walkable roof deck: soldier jumping onto Tank hull deck lands solidly & rides with moving tank!
    tank.vel.set(0, 0, -10);
    const roofPos = new THREE.Vector3(tank.pos.x, tank.pos.y + tank.getHullDeckHeight() - 0.15, tank.pos.z);
    const roofVel = new THREE.Vector3(0, -1.5, 0);
    const roofCol = tank.resolveActorCollision(roofPos, roofVel, 0.44, 1.78, 0.05);
    expect(roofCol.collided).toBe(true);
    expect(roofCol.groundedOnRoof).toBe(true);
    expect(roofPos.y).toBeCloseTo(tank.pos.y + tank.getHullDeckHeight(), 3);
    expect(roofPos.z).toBeLessThan(tank.pos.z - 0.4); // carried along moving deck!

    // 3. Exact 2D OBB SAT Vehicle-vs-Vehicle collision with mass-weighted pushout (46t Tank vs 5.5t Buggy!)
    tank.resetToSpawn(map.collision, 'blue');
    buggy.resetToSpawn(map.collision, 'red');
    buggy.pos.set(tank.pos.x, tank.pos.y, tank.pos.z - (tank.spec.halfL + buggy.spec.halfL - 0.4));
    buggy.yaw = tank.yaw;
    buggy.syncTransforms();
    const tankZBefore = tank.pos.z;
    const buggyZBefore = buggy.pos.z;
    tank.board('p1', 'Tanker', 'blue', false);
    tank.updatePhysics(0.05, 1, 0, false, tank.yaw, 0, map.collision, vehicles);
    const tankDisp = Math.abs(tank.pos.z - tankZBefore);
    const buggyDisp = Math.abs(buggy.pos.z - buggyZBefore);
    expect(buggyDisp).toBeGreaterThan(tankDisp * 2.5); // lighter Buggy pushed far more than heavy Tank!

    // Vertical separation guard: vehicle on elevated bridge does NOT collide with vehicle beneath in canyon
    ifv.resetToSpawn(map.collision, 'blue');
    ifv.pos.set(tank.pos.x, tank.pos.y + 7.5, tank.pos.z);
    ifv.syncTransforms();
    const ifvX0 = ifv.pos.x;
    const ifvZ0 = ifv.pos.z;
    tank.updatePhysics(0.05, 0, 0, false, tank.yaw, 0, map.collision, vehicles);
    expect(Math.hypot(ifv.pos.x - ifvX0, ifv.pos.z - ifvZ0)).toBeLessThan(0.01);

    // 4. Two-part Hull & Turret OBB raycast + Sticking C4 onto live Tank hull & rotating turret!
    tank.resetToSpawn(map.collision, 'red');
    const hullHit = tank.raycastHitbox(
      new THREE.Vector3(tank.pos.x, tank.pos.y + 1.0, tank.pos.z + 10),
      new THREE.Vector3(0, 0, -1),
      20
    );
    expect(hullHit).not.toBeNull();
    expect(hullHit!.part).toBe('hull');
    expect(hullHit!.rearHit).toBe(true);

    const turretHit = tank.raycastHitbox(
      new THREE.Vector3(tank.pos.x + 8, tank.pos.y + tank.spec.turretY + 0.45, tank.pos.z - 0.18),
      new THREE.Vector3(-1, 0, 0),
      20
    );
    expect(turretHit).not.toBeNull();
    expect(turretHit!.part).toBe('turret');

    const effects = new EffectsManager(tex, QUALITY_PRESETS.low);
    const c4Hull = effects.deployGadgetOnVehicle(
      'c4',
      tank,
      hullHit!.part,
      hullHit!.point.clone().addScaledVector(hullHit!.normal, 0.02),
      hullHit!.normal,
      'p1',
      'Tux-Support',
      'blue',
      hullHit!.rearHit
    );
    const c4Turret = effects.deployGadgetOnVehicle(
      'c4',
      tank,
      turretHit!.part,
      turretHit!.point.clone().addScaledVector(turretHit!.normal, 0.02),
      turretHit!.normal,
      'p1',
      'Tux-Support',
      'blue',
      turretHit!.rearHit
    );
    expect(effects.countOwnerC4('p1')).toBe(2);
    expect(c4Hull.attachedVehicleId).toBe(tank.id);
    expect(c4Turret.attachedPart).toBe('turret');

    // Drive Tank forward AND rotate its turret 90° -> both C4 bricks stay glued to their armor plates!
    const hullC4Start = c4Hull.pos.clone();
    const turretC4OffsetBefore = c4Turret.pos.clone().sub(tank.pos);
    tank.board('bot_red', 'Red-Tank', 'red', true);
    for (let step = 0; step < 24; step++) {
      tank.updatePhysics(0.05, 1, 0, false, tank.yaw + Math.PI * 0.5, 0, map.collision, vehicles);
      effects.syncAttachedDeployables(vehicles);
    }
    expect(c4Hull.pos.distanceTo(hullC4Start)).toBeGreaterThan(4.0); // moved with Tank!
    expect(c4Hull.pos.distanceTo(tank.pos)).toBeLessThan(tank.spec.halfL + 1.8); // still glued to rear hull!
    const turretC4OffsetAfter = c4Turret.pos.clone().sub(tank.pos);
    // Because turret rotated +90 deg, local right cheek (+X) swung toward rear (+Z) or front (-Z)!
    expect(turretC4OffsetAfter.distanceTo(turretC4OffsetBefore)).toBeGreaterThan(1.2);

    // Detonate owner C4 -> returns live moved positions & vehicle attachment metadata!
    const blasts = effects.detonateOwnerC4Detailed('p1');
    expect(blasts.length).toBe(2);
    expect(blasts.every((b) => b.attachedVehicleId === tank.id)).toBe(true);
    expect(blasts.some((b) => b.attachedRearHit)).toBe(true);
    expect(blasts[0].pos.distanceTo(tank.pos)).toBeLessThan(tank.spec.halfL + 2.0);
    expect(effects.countOwnerC4('p1')).toBe(0);

    // Chain-detonation cleanup when vehicle is destroyed while C4 is stuck to it
    effects.deployGadgetOnVehicle('c4', buggy, 'hull', buggy.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), new THREE.Vector3(0, 1, 0), 'p1', 'Tux-Support', 'blue', false);
    expect(effects.countOwnerC4('p1')).toBe(1);
    const chained = effects.detonateVehicleAttachedC4(buggy.id);
    expect(chained.length).toBe(1);
    expect(effects.countOwnerC4('p1')).toBe(0);

    effects.dispose();
    for (const v of vehicles) v.dispose();
    vCache.dispose();
    map.dispose();

    // Verify restrained, difficulty-scaled bot vehicle AI tuning (reaction delay, aim dispersion, burst pauses & team cap)
    expect(BOT_VEHICLE_TUNING.easy.reactionSec).toBeGreaterThan(BOT_VEHICLE_TUNING.normal.reactionSec);
    expect(BOT_VEHICLE_TUNING.normal.reactionSec).toBeGreaterThan(BOT_VEHICLE_TUNING.veteran.reactionSec);
    expect(BOT_VEHICLE_TUNING.normal.reactionSec).toBeGreaterThanOrEqual(1.0);
    expect(BOT_VEHICLE_TUNING.normal.infantrySightRange).toBeLessThanOrEqual(70);
    expect(BOT_VEHICLE_TUNING.normal.aimJitterRad).toBeGreaterThanOrEqual(0.05);
    expect(BOT_VEHICLE_TUNING.normal.rapidBurstPauseSec).toBeGreaterThanOrEqual(1.2);
    expect(BOT_VEHICLE_TUNING.normal.maxBotVehiclesPerTeam).toBeLessThanOrEqual(3);
  });

  it('allows boarding unoccupied enemy vehicles and flips vehicle team allegiance on hijack', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const vehicles = map.vehicleSpawns.map((sp) => {
      const v = new MilitaryVehicle(sp, vCache, false);
      v.resetToSpawn(map.collision, null);
      return v;
    });

    const redTank = vehicles.find((v) => v.type === 'tank' && v.team === 'red')!;
    expect(redTank).toBeDefined();
    expect(redTank.driverId).toBeNull();

    // Blue player standing right next to an unoccupied Red enemy tank CAN enter it
    const bluePlayerPos = redTank.pos.clone().add(new THREE.Vector3(3.0, 0, 0));
    const found = findNearestEnterableVehicle(vehicles, bluePlayerPos);
    expect(found).toBe(redTank);

    // Boarding flips the hijacked tank to Blue team
    redTank.board('p_blue', 'Tux-Hijacker', 'blue', false);
    expect(redTank.team).toBe('blue');
    expect(redTank.driverId).toBe('p_blue');

    // While occupied, nobody else can enter it
    expect(findNearestEnterableVehicle(vehicles, bluePlayerPos)).toBeNull();

    // After disembarking, an enemy (Red) player can enter it again and reclaim it for Red
    redTank.disembark();
    expect(findNearestEnterableVehicle(vehicles, bluePlayerPos)).toBe(redTank);
    redTank.board('p_red', 'Root-Driver', 'red', false);
    expect(redTank.team).toBe('red');

    // Occupied enemy tank remains unenterable until vacated
    expect(findNearestEnterableVehicle(vehicles, bluePlayerPos)).toBeNull();

    for (const v of vehicles) v.dispose();
    vCache.dispose();
    map.dispose();
  });

  it('reaches pinpoint AWP-ICE accuracy immediately when scope overlay opens and stays tight while strafing', () => {
    const player = new PlayerController();
    player.applyLoadout('recon', 'awp_ice');
    player.grounded = true;
    player.vel.set(0, 0, 0);

    // Hipfire retains wide sniper hipSpread
    expect(player.getCurrentSpread(0)).toBeCloseTo(WEAPONS.awp_ice.hipSpread, 4);

    // The exact moment the 4.5x scope overlay activates (adsAlpha > 0.72), spread must be at adsSpread
    expect(player.getCurrentSpread(0.73)).toBeCloseTo(WEAPONS.awp_ice.adsSpread, 5);
    expect(player.getCurrentSpread(0.85)).toBeCloseTo(WEAPONS.awp_ice.adsSpread, 5);

    // Strafing while scoped stays razor-tight and predictable (< 0.0006 rad = < 6cm at 100m)
    player.vel.set(4.5, 0, 0);
    expect(player.getCurrentSpread(0.75)).toBeLessThan(0.0006);

    // Hitbox must track Tux's forward body lean (running/crouching) and helmet crown so scoped shots never pass through
    const feet = new THREE.Vector3(0, 0, -60);
    const eye = new THREE.Vector3(0, 1.5, 0);
    // Helmet crown at y=1.68 standing still
    const crownDir = new THREE.Vector3(0, 1.68, -60).sub(eye).normalize();
    const crownHit = raycastTuxHitbox(eye, crownDir, feet, false, 300, 0, 0.03);
    expect(crownHit?.headshot).toBe(true);

    // Side-profile running Tux (yaw=PI/2, leaning forward by 0.12 rad): leading edge of head (+0.28m in X) must register
    const leanHeadDir = new THREE.Vector3(0.28, 1.48, -60).sub(eye).normalize();
    const leanHeadHit = raycastTuxHitbox(eye, leanHeadDir, feet, false, 300, Math.PI / 2, 0.12);
    expect(leanHeadHit?.headshot).toBe(true);

    // Unlimited sniper range & realistic .338 ballistic trajectory (100m zero, gravity drop, quadratic drag)
    expect(WEAPONS.awp_ice.range).toBe(Infinity);
    expect(WEAPONS.awp_ice.ballistic).toBeDefined();
    const bSpec = WEAPONS.awp_ice.ballistic!;

    const sampleYAtDist = (targetX: number) => {
      const pos = new THREE.Vector3(0, 0, 0);
      const next = new THREE.Vector3();
      const vel = computeZeroedVelocity(new THREE.Vector3(1, 0, 0), WEAPONS.awp_ice.bulletSpeed, bSpec);
      const dt = 1 / 60;
      let t = 0;
      for (let s = 0; s < 360; s++) {
        stepBallisticBullet(pos, vel, dt, bSpec.gravity, bSpec.drag, next);
        t += dt;
        if (next.x >= targetX) {
          const frac = (targetX - pos.x) / Math.max(1e-6, next.x - pos.x);
          return {
            y: pos.y + (next.y - pos.y) * frac,
            time: t - dt * (1 - frac),
            speed: vel.length(),
          };
        }
        pos.copy(next);
      }
      return { y: NaN, time: NaN, speed: NaN };
    };

    const at50 = sampleYAtDist(50);
    const at100 = sampleYAtDist(100);
    const at200 = sampleYAtDist(200);
    const at350 = sampleYAtDist(350);
    const at600 = sampleYAtDist(600);

    // Flat & deadly through 100m zero (< 5cm max arc rise, < 2cm zero error at 100m)
    expect(Math.abs(at50.y)).toBeLessThan(0.12);
    expect(Math.abs(at100.y)).toBeLessThan(0.02);
    // Realistic progressive gravity drop & drag beyond 100m
    expect(at200.y).toBeLessThan(-0.45);
    expect(at200.y).toBeGreaterThan(-1.3);
    expect(at350.y).toBeLessThan(-2.5);
    expect(at600.speed).toBeLessThan(WEAPONS.awp_ice.bulletSpeed);
    expect(at600.time).toBeGreaterThan(1.4);

    // Unlimited range damage: headshots stay lethal even at 650m+
    const farFeet = new THREE.Vector3(0, 0, -650);
    const farHeadDir = new THREE.Vector3(0, 1.42, -650).sub(eye).normalize();
    const farHit = raycastTuxHitbox(eye, farHeadDir, farFeet, false, WEAPONS.awp_ice.range, 0, 0.03);
    expect(farHit?.headshot).toBe(true);
    expect(computeBallisticDamage(WEAPONS.awp_ice, 650, true)).toBeGreaterThanOrEqual(180);
  });

  it('registers OBB vehicle-vs-infantry ramming on front/rear bumpers, scales damage & knockback, and protects roof riders & side grazes', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const vehicles = map.vehicleSpawns.slice(0, 3).map((def) => {
      const v = new MilitaryVehicle(def, vCache, false);
      v.resetToSpawn(map.collision, 'blue');
      return v;
    });
    const [tank, ifv, buggy] = vehicles;

    // 1. Front bumper lethal ram on all 3 vehicle classes right at OBB contact (where old radius circle failed!)
    for (const v of [tank, ifv, buggy]) {
      v.yaw = 0; // facing -Z
      v.speed = v.spec.ramKillSpeed + 2.5;
      v.latSpeed = 0;
      v.vel.set(0, 0, -v.speed);
      const frontEnemyPos = new THREE.Vector3(v.pos.x, v.pos.y + 0.05, v.pos.z - (v.spec.halfL + 0.44));
      const enemyVel = new THREE.Vector3(0, 0, 0);
      const hit = v.evaluateInfantryRam(frontEnemyPos, enemyVel, 0.44, 1.78);
      expect(hit).not.toBeNull();
      expect(hit!.lethal).toBe(true);
      expect(hit!.damage).toBeGreaterThanOrEqual(150);
      expect(hit!.knockbackZ).toBeLessThan(-6);
      expect(hit!.knockbackY).toBeGreaterThan(3.5);
    }

    // 2. Non-lethal medium-speed bump: partial damage + knockback
    tank.yaw = 0;
    tank.speed = (tank.spec.ramMinSpeed + tank.spec.ramKillSpeed) * 0.5;
    tank.vel.set(0, 0, -tank.speed);
    const bumpPos = new THREE.Vector3(tank.pos.x, tank.pos.y + 0.05, tank.pos.z - (tank.spec.halfL + 0.44));
    const bumpHit = tank.evaluateInfantryRam(bumpPos, new THREE.Vector3(), 0.44, 1.78);
    expect(bumpHit).not.toBeNull();
    expect(bumpHit!.lethal).toBe(false);
    expect(bumpHit!.damage).toBeGreaterThanOrEqual(25);
    expect(bumpHit!.damage).toBeLessThan(100);
    expect(bumpHit!.knockbackZ).toBeLessThan(-4);

    // 3. Driving straight past someone touching the side hull -> closingSpeed ~ 0 -> NO ram!
    tank.speed = 14;
    tank.vel.set(0, 0, -14);
    const sidePos = new THREE.Vector3(tank.pos.x + tank.spec.halfW + 0.44, tank.pos.y + 0.05, tank.pos.z);
    expect(tank.evaluateInfantryRam(sidePos, new THREE.Vector3(), 0.44, 1.78)).toBeNull();

    // 4. Reversing into an enemy behind the rear bumper -> registers ram!
    tank.speed = -7.0;
    tank.vel.set(0, 0, 7.0);
    const rearPos = new THREE.Vector3(tank.pos.x, tank.pos.y + 0.05, tank.pos.z + tank.spec.halfL + 0.44);
    const rearHit = tank.evaluateInfantryRam(rearPos, new THREE.Vector3(), 0.44, 1.78);
    expect(rearHit).not.toBeNull();
    expect(rearHit!.lethal).toBe(true);
    expect(rearHit!.knockbackZ).toBeGreaterThan(5);

    // 5. Roof-rider standing atop the moving hull deck -> completely safe!
    tank.speed = 15;
    tank.vel.set(0, 0, -15);
    const roofPos = new THREE.Vector3(tank.pos.x, tank.pos.y + tank.getHullDeckHeight(), tank.pos.z);
    expect(tank.evaluateInfantryRam(roofPos, new THREE.Vector3(), 0.44, 1.78)).toBeNull();

    // 6. Vehicle momentum reaction: lighter buggy slows down noticeably more than 46t tank
    tank.speed = 12;
    tank.vel.set(0, 0, -12);
    buggy.speed = 12;
    buggy.vel.set(0, 0, -12);
    tank.applyInfantryRamReaction(0, -1, 12);
    buggy.applyInfantryRamReaction(0, -1, 12);
    expect(tank.speed).toBeGreaterThan(buggy.speed);

    // 7. Bot knockback preserves launch momentum even on lethal hits (flies through air instead of freezing)
    const tuxCache = createTuxAssetCache(tex);
    const bot = new TuxBot('ram_bot', 0, 'red', 'assault', tuxCache, false);
    bot.spawnAt(new THREE.Vector3(0, getIronTerrainHeight(0, 0), 0), 0);
    const startZ = bot.pos.z;
    bot.applyKnockback(0, 6.0, -12.0, 0.55);
    bot.takeDamage(180, 0.9);
    expect(bot.alive).toBe(false);
    for (let i = 0; i < 12; i++) {
      bot.update(
        0.025,
        'conquest',
        'normal',
        map.collision,
        map.navNodes,
        [],
        [],
        new THREE.Vector3(0, 5, 10),
        () => {},
        () => {},
        () => {}
      );
    }
    expect(bot.pos.z).toBeLessThan(startZ - 1.5);

    tuxCache.dispose();
    for (const v of vehicles) v.dispose();
    vCache.dispose();
    map.dispose();
  });
});

