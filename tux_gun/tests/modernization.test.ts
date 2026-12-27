import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CLASSES, QUALITY_PRESETS, WEAPONS } from '../src/config/weapons';
import { buildDesertSkyAndMesas, buildSkyAndMountains } from '../src/engine/terrain';
import { createTuxAssetCache } from '../src/entities/tuxModel';
import { createVehicleAssetCache, MilitaryVehicle, VehicleWreck } from '../src/entities/vehicles';
import { getBotPlayerDamageMult, TuxBot } from '../src/game/botAI';
import { EffectsManager } from '../src/game/effects';
import { PlayerController } from '../src/game/player';
import { isNetPacket } from '../src/net/packetValidation';
import { TuxGunEngine } from '../src/game/gameEngine';
import { buildMapById } from '../src/world/mapBuilder';
import type { TextureLibrary } from '../src/engine/textures';

function mockTextures(): TextureLibrary {
  const tex = new THREE.DataTexture(new Uint8Array([180, 180, 180, 255]), 1, 1);
  return new Proxy({ dispose: () => {} } as unknown as TextureLibrary, {
    get: (target, prop) => (prop in target ? (target as unknown as Record<string | symbol, unknown>)[prop] : tex),
  });
}

describe('Modernization & Regression Guards', () => {
  it('applies armorPen properly against armored AI bots and scales bot damage by difficulty', () => {
    const cache = createTuxAssetCache(mockTextures());
    const botLowAp = new TuxBot('b1', 0, 'red', 'support', cache, false);
    const botHighAp = new TuxBot('b2', 1, 'red', 'support', cache, false);

    expect(botLowAp.armor).toBe(CLASSES.support.startArmor);
    expect(botLowAp.maxHp).toBe(CLASSES.support.maxHp);

    // Same 40 raw damage: 0% AP absorbed by armor vs 85% AP (AWP) penetrating into HP!
    botLowAp.takeDamage(40, 0);
    botHighAp.takeDamage(40, WEAPONS.awp_ice.armorPen);
    expect(botHighAp.hp).toBeLessThan(botLowAp.hp);
    expect(botLowAp.armor).toBeLessThan(botHighAp.armor);

    expect(getBotPlayerDamageMult('easy')).toBeLessThan(getBotPlayerDamageMult('normal'));
    expect(getBotPlayerDamageMult('normal')).toBeLessThan(getBotPlayerDamageMult('veteran'));
    cache.dispose();
  });

  it('absorbs horizontal recoil counter-steering into recoilYawOffset without over-correcting yaw', () => {
    const player = new PlayerController();
    player.yaw = 0;
    player.recoilYawOffset = 0.05; // drifted +0.05 rad left

    // Steer mouse right (dx > 0 -> negative deltaYaw) to compensate horizontal recoil
    player.addLookDelta(10, 0, 1.0, 0, false); // deltaYaw = -0.022
    expect(player.yaw).toBeCloseTo(0, 5);
    expect(player.recoilYawOffset).toBeCloseTo(0.05 - 0.022, 4);
  });

  it('assigns SRGBColorSpace and mipmaps to procedural vehicle albedo textures and toggles wreck shadows cleanly', () => {
    const tex = mockTextures();
    const map = buildMapById('iron_basin', tex, true);
    const vCache = createVehicleAssetCache(tex);
    const tankSpawn = map.vehicleSpawns.find((s) => s.type === 'tank')!;
    const tank = new MilitaryVehicle(tankSpawn, vCache, true);
    tank.resetToSpawn(map.collision, null);

    const hullMap = vCache.hullDesertMat.map as THREE.DataTexture;
    expect(hullMap.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(hullMap.generateMipmaps).toBe(true);
    expect(hullMap.minFilter).toBe(THREE.LinearMipmapLinearFilter);

    const wreck = new VehicleWreck(tank, vCache, true);
    wreck.setCastShadow(false);
    let anyCast = false;
    wreck.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.castShadow) anyCast = true;
    });
    expect(anyCast).toBe(false);

    wreck.dispose();
    tank.dispose();
    vCache.dispose();
    map.dispose();
  });

  it('keeps mountain and mesa horizon inner rings cleanly outside terrain corners', () => {
    const alpine = buildSkyAndMountains();
    const alpinePos = (alpine.children[1] as THREE.Mesh).geometry.attributes.position;
    let minAlpineR = Infinity;
    for (let i = 0; i < alpinePos.count; i++) {
      minAlpineR = Math.min(minAlpineR, Math.hypot(alpinePos.getX(i), alpinePos.getZ(i)));
    }
    expect(minAlpineR).toBeGreaterThan(221); // Outpost terrain corner radius ~220.6m

    const desert = buildDesertSkyAndMesas();
    const desertPos = (desert.children[1] as THREE.Mesh).geometry.attributes.position;
    let minDesertR = Infinity;
    for (let i = 0; i < desertPos.count; i++) {
      minDesertR = Math.min(minDesertR, Math.hypot(desertPos.getX(i), desertPos.getZ(i)));
    }
    expect(minDesertR).toBeGreaterThan(340); // Iron Basin terrain corner radius ~339.4m
  });

  it('pre-initializes EffectsManager instanceColor buffers and resets all pools on clearAll()', () => {
    const effects = new EffectsManager(mockTextures(), QUALITY_PRESETS.high);
    effects.spawnImpact(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0), 'concrete');
    effects.spawnTracer(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, -20), 200, 0xffcc44);
    effects.clearAll();

    let visibleInstanced = 0;
    effects.root.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh && im.visible) visibleInstanced++;
    });
    expect(visibleInstanced).toBe(0);
    effects.dispose();
  });

  it('validates extended P2P wire fields (silent shotgun pellets, vehicle speed, spotted vehicles)', () => {
    expect(isNetPacket({
      type: 'shot', shooterId: 'p1', shooterName: 'Alek', team: 'blue', weaponId: 'spas_tux',
      mx: 0, my: 1, mz: 0, ex: 0, ey: 1, ez: -10, silent: true,
    })).toBe(true);
    expect(isNetPacket({
      type: 'vehicle_pose', vehicleId: 'tank_1', x: 0, y: 1, z: 0, yaw: 0,
      hullPitch: 0, hullRoll: 0, turretYaw: 0, turretPitch: 0, speed: 12.5,
    })).toBe(true);
    expect(isNetPacket({
      type: 'shot', shooterId: 'p1', shooterName: 'Alek', team: 'blue', weaponId: 'spas_tux',
      mx: 0, my: 1, mz: 0, ex: 0, ey: 1, ez: -10, silent: 'yes',
    })).toBe(false);
  });

  it('fires shot 1 along the exact pre-kick optical axis (zero self-recoil deflection on AWP-ICE)', () => {
    const player = new PlayerController();
    player.applyLoadout('recon', 'awp_ice');
    player.yaw = 0;
    player.pitch = 0;
    player.recoilPitchOffset = 0;
    player.recoilYawOffset = 0;
    player.grounded = true;

    let capturedDir: THREE.Vector3 | null = null;
    const noop = () => {};
    const game: TuxGunEngine = Object.assign(Object.create(TuxGunEngine.prototype), {
      player,
      camera: new THREE.PerspectiveCamera(),
      viewModel: {
        triggerFire: noop,
        getWorldEjectPos: (out: THREE.Vector3) => out.set(0, 1.5, 0),
        getWorldMuzzlePos: (out: THREE.Vector3) => out.set(0, 1.5, -0.5),
      },
      sound: { playWeaponFire: noop, playReloadClick: noop },
      effects: { spawnShell: noop },
      net: { isClient: false, isOnline: false, localPeerId: 'local' },
      settings: { mode: 'conquest' },
      bots: [],
      noBots: [],
      freeRoamBotsEnabled: false,
      scopeSwayX: 0,
      scopeSwayY: 0,
      hitstopShake: 0.25,
      tmpVecA: new THREE.Vector3(),
      tmpVecB: new THREE.Vector3(),
      tmpVecC: new THREE.Vector3(),
      tmpBaseDir: new THREE.Vector3(),
      tmpPelletDir: new THREE.Vector3(),
      tmpCamRight: new THREE.Vector3(),
      tmpCamUp: new THREE.Vector3(),
      spawnBallisticBullet: (_eye: THREE.Vector3, _muzzle: THREE.Vector3, dir: THREE.Vector3) => {
        capturedDir = dir.clone();
      },
    });

    game['firePlayerWeapon'](1.0, true);
    expect(capturedDir).not.toBeNull();
    // Must fire dead-level along -Z (y == 0), NOT deflected upward by AWP's 0.048 rad recoilPitch or hitstopShake!
    expect(Math.abs(capturedDir!.y)).toBeLessThan(1e-6);
    expect(Math.abs(capturedDir!.x)).toBeLessThan(1e-6);
    expect(capturedDir!.z).toBeCloseTo(-1, 6);
    // Recoil WAS still applied for subsequent shots
    expect(player.recoilPitchOffset).toBeGreaterThan(0.03);
  });
});
