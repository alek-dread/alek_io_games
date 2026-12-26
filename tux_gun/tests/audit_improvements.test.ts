import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CollisionWorld } from '../src/engine/collision';
import { PlayerController } from '../src/game/player';
import { createVehicleAssetCache, MilitaryVehicle } from '../src/entities/vehicles';
import { buildMapById } from '../src/world/mapBuilder';
import { shouldShieldBlockDamage } from '../src/game/conquestRules';
import { shouldShowVehicleOnMinimap } from '../src/ui/minimap';
import { computeStereoPan } from '../src/audio/soundEngine';
import { computeMarkerCenterOpacity } from '../src/ui/hud';
import { WeaponViewModel } from '../src/entities/weaponViewModel';
import { createTuxAssetCache, createTuxSoldierRig } from '../src/entities/tuxModel';
import { EffectsManager } from '../src/game/effects';
import { RemoteSoldier } from '../src/net/remoteSoldier';
import { QUALITY_PRESETS } from '../src/config/weapons';
import type { TextureLibrary } from '../src/engine/textures';

function makeMockTextures(): TextureLibrary {
  const mk = () => new THREE.DataTexture(new Uint8Array([180, 180, 180, 255]), 1, 1) as unknown as THREE.CanvasTexture;
  return {
    snowGround: mk(),
    desertGround: mk(),
    repairPad: mk(),
    concrete: mk(),
    concreteDark: mk(),
    asphalt: mk(),
    helipad: mk(),
    woodCrate: mk(),
    sandbag: mk(),
    containerBlue: mk(),
    containerRed: mk(),
    containerOlive: mk(),
    containerHazard: mk(),
    hangarMetal: mk(),
    armorPlate: mk(),
    hazardStripe: mk(),
    gunWood: mk(),
    muzzleFlash: mk(),
    softParticle: mk(),
    vestBlue: mk(),
    vestRed: mk(),
    reticleHoloCyan: mk(),
    reticleReflexAmber: mk(),
    reticleLmgGreen: mk(),
    flagEmblem: mk(),
    dispose: () => {},
  };
}

describe('Task 1: Combat Integrity, Vehicle Mechanics & Movement Feel', () => {
  it('keeps player grounded via step-down snap when running downhill on a ramp, but detaches on cliff drop or jump', () => {
    const flatTerrain = {
      mapId: 'outpost_kernel' as const,
      halfSize: 130,
      playableBound: 120,
      defaultSurface: 'snow' as const,
      getHeight: () => 0,
      getNormal: (_x: number, _z: number, out = new THREE.Vector3()) => out.set(0, 1, 0),
      isOnRoad: () => false,
      getZoneName: () => 'Test',
    };
    const world = new CollisionWorld(flatTerrain);
    // Ramp rising from z=10 (y=0) to z=0 (y=5), slope 0.5
    world.addRamp(-4, 4, 0, 10, 0, 5, '-z', 'concrete');

    // Stepping down a 0.32m stair step (<= STEP_HEIGHT) while running forward at 60 FPS (isolated at x = -15)
    world.addBox(-15, 0.16, 0, 4, 0.32, 4, 'concrete'); // top at y = 0.32, z in [-2, 2]
    const pos = new THREE.Vector3(-15, 0.32, 2.38); // just past edge of step onto y=0 floor
    const vel = new THREE.Vector3(0, 0, 9.0);
    const res = world.resolveCharacterMove(pos, vel, 0.44, 1.78, 0.0167, true);
    expect(res.grounded).toBe(true);
    expect(pos.y).toBeCloseTo(0, 2);

    // Jumping while grounded (vel.y > 0.25) must NOT snap back down
    const jumpPos = new THREE.Vector3(0, 2.0, 5.0);
    const jumpVel = new THREE.Vector3(0, 6.0, 4.0);
    const jumpRes = world.resolveCharacterMove(jumpPos, jumpVel, 0.44, 1.78, 0.05, true);
    expect(jumpRes.grounded).toBe(false);
    expect(jumpPos.y).toBeGreaterThan(2.1);

    // Stepping off a high ledge (> STEP_HEIGHT) must NOT teleport to ground
    world.addBox(15, 1.0, 0, 4, 2.0, 4, 'concrete'); // top at y=2.0, x in [13,17]
    const ledgePos = new THREE.Vector3(17.5, 2.0, 0);
    const ledgeVel = new THREE.Vector3(4.0, 0, 0);
    const ledgeRes = world.resolveCharacterMove(ledgePos, ledgeVel, 0.44, 1.78, 0.05, true);
    expect(ledgeRes.grounded).toBe(false);
    expect(ledgePos.y).toBeGreaterThan(1.5);
  });

  it('absorbs downward mouse pull into active recoilPitchOffset instead of driving base pitch into the floor', () => {
    const player = new PlayerController();
    player.pitch = 0.0;
    player.recoilPitchOffset = 0.08; // active upward recoil climb

    // Pull mouse down (dy > 0) to compensate recoil: deltaPitch ~ -0.044 rad
    player.addLookDelta(0, 20, 1.0, 0, false);
    // Base pitch should stay near 0, and recoilPitchOffset should drop by the compensation amount!
    expect(player.pitch).toBeCloseTo(0.0, 4);
    expect(player.recoilPitchOffset).toBeCloseTo(0.08 - 20 * 0.0022, 4);

    // Excess downward pull beyond remaining recoilPitchOffset should affect base pitch normally
    player.addLookDelta(0, 40, 1.0, 0, false);
    expect(player.recoilPitchOffset).toBe(0);
    expect(player.pitch).toBeCloseTo(-(60 * 0.0022 - 0.08), 4);
  });

  it('supports manual primary reload on partial vehicle magazines (IFV / Buggy)', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const ifvSpawn = map.vehicleSpawns.find((s) => s.type === 'ifv')!;
    const ifv = new MilitaryVehicle(ifvSpawn, vCache, false);

    // Full mag cannot reload
    expect(ifv.startPrimaryReload()).toBe(false);
    expect(ifv.primaryReloadTimer).toBe(0);

    // Spend 3 rounds -> manual reload succeeds
    ifv.primaryAmmo = ifv.spec.primaryAmmo - 3;
    expect(ifv.startPrimaryReload()).toBe(true);
    expect(ifv.primaryReloadTimer).toBeGreaterThan(0);

    // Calling again while already reloading returns false
    expect(ifv.startPrimaryReload()).toBe(false);

    ifv.dispose();
    vCache.dispose();
    map.dispose();
  });

  it('classifies SHIELD-OS blocking by explicit damageKind rather than localized weapon strings', () => {
    // Player facing -Z (yaw = 0); threat directly in front at (0, -10) -> dx=0, dz=-10
    expect(shouldShieldBlockDamage(true, 'ballistic', 0, -10, 0)).toBe(true);
    // Threat behind player -> not blocked
    expect(shouldShieldBlockDamage(true, 'ballistic', 0, 10, 0)).toBe(false);
    // Heavy ordnance / explosives / vehicle rams NEVER blocked even from front
    expect(shouldShieldBlockDamage(true, 'explosive', 0, -10, 0)).toBe(false);
    expect(shouldShieldBlockDamage(true, 'ram', 0, -10, 0)).toBe(false);
    expect(shouldShieldBlockDamage(true, 'melee', 0, -10, 0)).toBe(false);
    // Not holding shield -> never blocked
    expect(shouldShieldBlockDamage(false, 'ballistic', 0, -10, 0)).toBe(false);
  });
});

describe('Task 2: Rendering Pipeline, Visual Clarity & Resource Safety', () => {
  it('assigns SRGBColorSpace to procedural viewmodel albedo textures so dark metals/gloves are not washed out', () => {
    const tex = makeMockTextures();
    const vm = new WeaponViewModel(tex);
    const albedoMaps: THREE.DataTexture[] = [];
    vm.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && (std.map as THREE.DataTexture).isDataTexture && (std.map.image?.width ?? 0) >= 64) {
          albedoMaps.push(std.map as THREE.DataTexture);
        }
      }
    });
    expect(albedoMaps.length).toBeGreaterThan(0);
    for (const m of albedoMaps) {
      expect(m.colorSpace).toBe(THREE.SRGBColorSpace);
    }
    vm.dispose();
  });

  it('rotates Tux corpse feet with body fall on death and keeps simplified leg swing when lodFar running', () => {
    const tex = makeMockTextures();
    const cache = createTuxAssetCache(tex);
    const rig = createTuxSoldierRig(cache, 'red', 'recon', 'awp_ice', false);

    // Distant running Tux (lodFar = true) should still animate legs instead of gliding like a statue
    for (let i = 0; i < 6; i++) {
      rig.setPose(0.08, 6.5, false, 0, true, true);
    }
    expect(Math.abs(rig.leftFoot.rotation.x) + Math.abs(rig.rightFoot.rotation.x)).toBeGreaterThan(0.05);

    // Dead Tux corpse feet must tilt with the falling body instead of remaining upright at 0
    for (let i = 0; i < 15; i++) {
      rig.setPose(0.05, 0, false, 0, false, false);
    }
    expect(Math.abs(rig.leftFoot.rotation.x)).toBeGreaterThan(0.5);
    expect(Math.abs(rig.rightFoot.rotation.x)).toBeGreaterThan(0.5);

    cache.dispose();
  });

  it('keeps EffectsManager blast lights visible with intensity=0 after fade to avoid shader recompilation hitches', () => {
    const tex = makeMockTextures();
    const flatTerrain = {
      mapId: 'outpost_kernel' as const,
      halfSize: 130,
      playableBound: 120,
      defaultSurface: 'snow' as const,
      getHeight: () => 0,
      getNormal: (_x: number, _z: number, out = new THREE.Vector3()) => out.set(0, 1, 0),
      isOnRoad: () => false,
      getZoneName: () => 'Test',
    };
    const collision = new CollisionWorld(flatTerrain);
    const effects = new EffectsManager(tex, QUALITY_PRESETS.high);
    effects.setDynamicLightsEnabled(true);
    effects.spawnExplosion(new THREE.Vector3(0, 1, 0), 1.0);

    // Step past blast light decay duration
    effects.update(2.0, new THREE.Vector3(0, 1, 10), collision, () => {});

    const pointLights: THREE.PointLight[] = [];
    effects.root.traverse((o) => {
      if ((o as THREE.PointLight).isPointLight) pointLights.push(o as THREE.PointLight);
    });
    expect(pointLights.length).toBeGreaterThan(0);
    for (const pl of pointLights) {
      expect(pl.visible).toBe(true);
      expect(pl.intensity).toBe(0);
    }
    effects.dispose();
  });

  it('rebinds RemoteSoldier rig to a fresh TuxAssetCache cleanly during asset upgrades', () => {
    const tex = makeMockTextures();
    const scene = new THREE.Scene();
    const cache1 = createTuxAssetCache(tex);
    const cache2 = createTuxAssetCache(tex);
    const remote = new RemoteSoldier(
      {
        id: 'peer_1',
        name: 'Friend',
        isBot: false,
        team: 'red',
        classId: 'medic',
        weaponId: 'm4_root',
        x: 10,
        y: 2,
        z: -5,
        yaw: 0.4,
        pitch: 0,
        speed: 0,
        crouching: false,
        reloading: false,
        alive: true,
        hp: 100,
        kills: 0,
        deaths: 0,
        score: 0,
        spotted: false,
        firing: false,
      },
      cache1,
      scene,
      false
    );

    const oldRoot = remote.rig.root;
    expect(scene.children).toContain(oldRoot);

    remote.rebindAssetCache(cache2);
    expect(remote.rig.root).not.toBe(oldRoot);
    expect(scene.children).not.toContain(oldRoot);
    expect(scene.children).toContain(remote.rig.root);

    remote.dispose();
    cache1.dispose();
    cache2.dispose();
  });
});

describe('Task 3: Vehicle Geometry Sharing, Wheel Instancing & Collision Fast Paths', () => {
  it('shares vehicle hull/turret/barrel/wheel geometries across all 12 Iron Basin vehicles and batches wheels via InstancedMesh', () => {
    const tex = makeMockTextures();
    const map = buildMapById('iron_basin', tex, false);
    const vCache = createVehicleAssetCache(tex);
    const vehicles = map.vehicleSpawns.map((sp) => {
      const v = new MilitaryVehicle(sp, vCache, false);
      v.resetToSpawn(map.collision, null);
      return v;
    });

    const uniqueGeos = new Set<THREE.BufferGeometry>();
    let tankMeshCount = 0;
    for (const v of vehicles) {
      let meshCount = 0;
      v.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry) {
          uniqueGeos.add(m.geometry);
          meshCount++;
        }
      });
      if (v.type === 'tank' && tankMeshCount === 0) tankMeshCount = meshCount;
    }

    // Before optimization: 525 unique geometries and 59 meshes per tank.
    // With shared VehicleAssetCache geometries + instanced wheels: <= 110 unique geos (>80% reduction) and <= 46 meshes/tank!
    expect(uniqueGeos.size).toBeLessThanOrEqual(110);
    expect(tankMeshCount).toBeLessThanOrEqual(46);

    // Wheel count stats must remain 100% preserved (16 tank, 8 ifv, 4 buggy)
    const tank = vehicles.find((v) => v.type === 'tank')!;
    const ifv = vehicles.find((v) => v.type === 'ifv')!;
    const buggy = vehicles.find((v) => v.type === 'buggy')!;
    expect(tank.getPartCounts().wheels).toBe(16);
    expect(ifv.getPartCounts().wheels).toBe(8);
    expect(buggy.getPartCounts().wheels).toBe(4);

    // Disposing one tank must not affect shared geometries used by another tank
    const otherTank = vehicles.find((v) => v.type === 'tank' && v !== tank)!;
    tank.dispose();
    let otherValidGeos = 0;
    otherTank.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry?.attributes?.position?.count > 0) otherValidGeos++;
    });
    expect(otherValidGeos).toBeGreaterThan(5);

    for (const v of vehicles) {
      if (v !== tank) v.dispose();
    }
    vCache.dispose();
    map.dispose();
  });

  it('CollisionWorld.hasLineOfSight matches raycast obstruction across boxes, cylinders, ramps, and terrain', () => {
    const tex = makeMockTextures();
    const map = buildMapById('outpost_kernel', tex, false);
    const col = map.collision;

    // Clear sky sightline high above terrain
    expect(col.hasLineOfSight(new THREE.Vector3(-40, 35, -40), new THREE.Vector3(40, 38, 40))).toBe(true);

    // Obstructed through Command Bunker C solid center wall
    const cY = col.terrain.getHeight(0, 0);
    expect(col.hasLineOfSight(new THREE.Vector3(-12, cY + 1.5, 0), new THREE.Vector3(12, cY + 1.5, 0))).toBe(false);

    // Obstructed through solid ground hill (underground chord)
    const hA = col.terrain.getHeight(30, 30);
    const hB = col.terrain.getHeight(-30, -30);
    expect(col.hasLineOfSight(new THREE.Vector3(30, hA - 1.5, 30), new THREE.Vector3(-30, hB - 1.5, -30))).toBe(false);

    // Short unobstructed sightline in open HQ apron
    const hqY = col.terrain.getHeight(0, 92);
    expect(col.hasLineOfSight(new THREE.Vector3(-4, hqY + 1.4, 92), new THREE.Vector3(4, hqY + 1.4, 92))).toBe(true);

    map.dispose();
  });
});

describe('Task 4: HUD Readability, Minimap Fairness & Stereo Audio', () => {
  it('hides unspotted enemy vehicles on minimap while showing friendly, empty, firing, spotted, and UAV-revealed vehicles', () => {
    const base = { x: 0, z: 0, yaw: 0, type: 'tank' as const, alive: true };
    // Empty/neutral vehicle -> visible
    expect(shouldShowVehicleOnMinimap({ ...base, team: null, occupied: false }, 'blue', false)).toBe(true);
    // Friendly occupied vehicle -> visible
    expect(shouldShowVehicleOnMinimap({ ...base, team: 'blue', occupied: true }, 'blue', false)).toBe(true);
    // Enemy occupied vehicle, unspotted, not firing, no UAV -> HIDDEN
    expect(shouldShowVehicleOnMinimap({ ...base, team: 'red', occupied: true, spottedTimer: 0, fireVisibleTimer: 0 }, 'blue', false)).toBe(false);
    // Enemy occupied vehicle firing -> visible
    expect(shouldShowVehicleOnMinimap({ ...base, team: 'red', occupied: true, spottedTimer: 0, fireVisibleTimer: 1.5 }, 'blue', false)).toBe(true);
    // Enemy occupied vehicle spotted -> visible
    expect(shouldShowVehicleOnMinimap({ ...base, team: 'red', occupied: true, spottedTimer: 4.0, fireVisibleTimer: 0 }, 'blue', false)).toBe(true);
    // Enemy occupied vehicle under UAV -> visible
    expect(shouldShowVehicleOnMinimap({ ...base, team: 'red', occupied: true, spottedTimer: 0, fireVisibleTimer: 0 }, 'blue', true)).toBe(true);
  });

  it('fades flag and ally world markers near screen center and during ADS while keeping spotted enemies crisp', () => {
    // Flag dead center at hipfire -> heavily faded so it does not obscure targets
    const flagCenterHip = computeMarkerCenterOpacity('flag', 640, 360, 1280, 720, 0);
    expect(flagCenterHip).toBeLessThanOrEqual(0.38);
    // Flag dead center during ADS -> faded even more
    const flagCenterAds = computeMarkerCenterOpacity('flag', 640, 360, 1280, 720, 1);
    expect(flagCenterAds).toBeLessThanOrEqual(0.22);
    // Flag far from center -> full opacity
    expect(computeMarkerCenterOpacity('flag', 200, 120, 1280, 720, 0)).toBeCloseTo(1.0, 2);
    // Spotted enemy near center -> stays highly readable
    expect(computeMarkerCenterOpacity('spotted', 640, 360, 1280, 720, 1)).toBeGreaterThanOrEqual(0.75);
  });

  it('computes accurate left/right stereo pan relative to listener yaw', () => {
    const listener = new THREE.Vector3(0, 0, 0);
    // Facing -Z (yaw = 0): +X is RIGHT, -X is LEFT, -Z is AHEAD
    expect(computeStereoPan(new THREE.Vector3(20, 0, 0), listener, 0)).toBeGreaterThan(0.7);
    expect(computeStereoPan(new THREE.Vector3(-20, 0, 0), listener, 0)).toBeLessThan(-0.7);
    expect(computeStereoPan(new THREE.Vector3(0, 0, -20), listener, 0)).toBeCloseTo(0, 3);
    expect(computeStereoPan(new THREE.Vector3(0, 0, 20), listener, 0)).toBeCloseTo(0, 3);
    // Own weapon at distance < 0.5 -> centered 0
    expect(computeStereoPan(new THREE.Vector3(0.2, 0, 0), listener, 0)).toBe(0);
  });
});
