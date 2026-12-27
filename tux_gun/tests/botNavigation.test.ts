import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CollisionWorld } from '../src/engine/collision';
import type { TextureLibrary } from '../src/engine/textures';
import { createTuxAssetCache } from '../src/entities/tuxModel';
import { TuxBot, type BotCombatTarget } from '../src/game/botAI';
import { TuxGunEngine } from '../src/game/gameEngine';
import type { CapturePointState } from '../src/types';
import { buildMapById } from '../src/world/mapBuilder';

const texture = new THREE.DataTexture();
const textures = new Proxy({} as TextureLibrary, { get: () => texture });
const camera = new THREE.Vector3();
const noop = () => {};

describe('Infantry perception and routing', () => {
  it('removes suspended bots from the minimap and awards spotting points once per mark', () => {
    const cache = createTuxAssetCache(textures);
    const bot = new TuxBot('sentry', 0, 'red', 'assault', cache, false);
    bot.spawnAt(new THREE.Vector3(0, 0, -20), 0);
    // Use engine methods without constructing a WebGL renderer.
    const game: TuxGunEngine = Object.assign(Object.create(TuxGunEngine.prototype), {
      player: {
        alive: true, team: 'blue', score: 0,
        getEyePosition: (out: THREE.Vector3) => out.set(0, 1.4, 0),
      },
      bots: [bot], noBots: [], remoteSoldiers: new Map(), freeRoamBotsEnabled: true,
      camera: new THREE.PerspectiveCamera(), map: { collision: { hasLineOfSight: () => true } },
      tmpVecA: new THREE.Vector3(), tmpVecB: new THREE.Vector3(), tmpVecC: new THREE.Vector3(),
      settings: { mode: 'freeroam' }, net: { isClient: false },
      callbacks: { onBannerToast: noop, onScorePopup: noop }, sound: { playSpotPing: noop },
    });
    expect(game.toggleFreeRoamBots()).toBe(false);
    expect(game.getMinimapActors()).toHaveLength(0);
    expect(bot.rig.root.visible).toBe(false);
    game['spotEnemyUnderCrosshair']();
    expect(game.player.score).toBe(0);
    expect(game.toggleFreeRoamBots()).toBe(true);
    expect(game.getMinimapActors()).toContain(bot);
    game['spotEnemyUnderCrosshair']();
    game['spotEnemyUnderCrosshair']();
    expect(game.player.score).toBe(25);
    cache.dispose();
  });

  it('allows a quiet approach from behind, then reacts when alerted', () => {
    const cache = createTuxAssetCache(textures);
    const bot = new TuxBot('guard', 0, 'red', 'assault', cache, false);
    const collision = new CollisionWorld();
    const pos = new THREE.Vector3(0, 3, -22);
    const target: BotCombatTarget = {
      id: 'opponent', team: 'blue', pos, eyePos: pos.clone().setY(4.42), alive: true, crouching: false,
    };
    const nodes = [{ id: 0, x: 0, y: 3, z: 0, neighbors: [] }];
    bot.spawnAt(new THREE.Vector3(0, 3, 0), 0);
    const sight = vi.spyOn(collision, 'hasLineOfSight').mockReturnValue(true);
    const step = () => bot.update(1 / 30, 'tdm', 'normal', collision, nodes, [], [target], camera, noop, noop, noop);
    for (let i = 0; i < 30; i++) step();
    expect(sight).not.toHaveBeenCalled();
    bot.takeDamage(1);
    for (let i = 0; i < 4; i++) step();
    expect(sight).toHaveBeenCalled();
    cache.dispose();
  });

  it.each(['outpost_kernel', 'iron_basin'] as const)('reaches objectives through actual collisions on %s', (id) => {
    const map = buildMapById(id, textures, false);
    const cache = createTuxAssetCache(textures);
    let seed = 0;
    const rng = vi.spyOn(Math, 'random').mockImplementation(() => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
    try {
      const failed: string[] = [];
      // Each HQ to all five objectives, then all directed pairs of objectives.
      // Five deterministic infantry starts per pair, one minute at 30 ticks/s.
      for (const anchor of map.spawnAnchors) {
        const team = anchor.owner === 'red' ? 'red' : 'blue';
        for (const def of map.capturePoints) {
          if (anchor.flagId === def.id) continue;
          const flag: CapturePointState = {
            ...def, y: 0, owner: null, progress: 0, contested: false,
            capturingTeam: null, blueCount: 0, redCount: 0,
          };
          for (let i = 0; i < 5; i++) {
            const bot = new TuxBot('runner', i, team, 'assault', cache, false);
            bot.spawnAt(anchor.points[i % anchor.points.length], 0);
            bot.rig.setPose = noop;
            seed = i;
            for (let frame = 0; frame < 60 * 30; frame++) {
              bot.update(1 / 30, 'conquest', 'normal', map.collision, map.navNodes, [flag], [], camera, noop, noop, noop);
              if (Math.hypot(bot.pos.x - flag.x, bot.pos.z - flag.z) < flag.radius) break;
              if (frame === 60 * 30 - 1) failed.push(`${anchor.id} → ${flag.id} #${i}`);
            }
          }
        }
      }
      expect(failed).toEqual([]);
    } finally {
      rng.mockRestore();
      map.dispose();
      cache.dispose();
    }
  }, 20000);
});
