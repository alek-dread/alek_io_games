import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { FrameTiming, renderPixelRatio } from '../src/engine/frameTiming';
import { CollisionWorld } from '../src/engine/collision';
import { PlayerController } from '../src/game/player';
import { NearbySteps } from '../src/audio/nearbySteps';
import type { SoundEngine } from '../src/audio/soundEngine';
import { declutterAllies } from '../src/ui/hud';
import type { WorldMarkerData } from '../src/game/gameEngine';

const world = new CollisionWorld({
  halfSize: 130, playableBound: 120, mapId: 'outpost_kernel', defaultSurface: 'snow',
  getNormal: () => new Vector3(0, 1, 0), isOnRoad: () => false,
  getHeight: () => 0, getZoneName: () => 'Test',
});

describe('Frame and input stability', () => {
  it('reports wall time below the simulation floor and measures a long tail', () => {
    const t = new FrameTiming();
    for (let i = 0; i < 10; i++) t.record(0.11);
    expect(t.fps).toBe(9);
    expect(t.p95).toBeCloseTo(110);
    expect(renderPixelRatio(2, 1.25, 80)).toBe(1);
    expect(renderPixelRatio(1, 0.75, 0)).toBeCloseTo(0.45);
  });

  it.each([20, 30, 60, 144])('preserves a short jump tap and its apex at %i Hz', hz => {
    const p = new PlayerController();
    p.spawnAt(new Vector3(), 0);
    p.grounded = true;
    p.setJumpHeld(true);
    p.setJumpHeld(false);
    let apex = 0;
    for (let i = 0; i < hz; i++) {
      p.update(1 / hz, i / hz, world, () => {}, () => {});
      apex = Math.max(apex, p.pos.y);
    }
    expect(Math.abs(apex - 7.45 ** 2 / 41)).toBeLessThan(0.008);
    expect(p.grounded).toBe(true);
  });

  it('resets movement and buffered inputs after respawn', () => {
    const p = new PlayerController();
    p.slideCooldown = 1;
    p.setJumpHeld(true);
    p.spawnAt(new Vector3(), 0);
    expect(p.input.jump).toBe(false);
    expect(p.slideCooldown).toBe(0);
  });
});

it('keeps objective and human labels above overlapping bot names', () => {
  const marker = (label: string, x: number, kind: WorldMarkerData['kind'] = 'ally'): WorldMarkerData =>
    ({ label, kind, id: label, team: 'blue', screenX: x, screenY: 50, distance: 20, visible: true });
  const list = [marker('Tux', 10), marker('A', 12, 'flag'), marker('Arch', 210), marker('★ Alek', 215)];
  declutterAllies(list);
  expect(list.filter(m => m.visible).map(m => m.label)).toEqual(['A', '★ Alek']);
});

it('pans nearby walking by displacement and ignores drivers and teleports', () => {
  const steps = new NearbySteps();
  const playFootstep = vi.fn();
  const sound = { playFootstep } as unknown as SoundEngine;
  const listener = new PlayerController();
  const actor = Object.assign(new PlayerController(), { vehicleId: null as string | null });
  actor.team = 'red';
  actor.pos.set(0, 0, 0);
  listener.pos.set(0, 0, 0);
  for (let i = 0; i < 12; i++) {
    actor.pos.x = i === 4 ? 14 : i;
    if (i >= 6) actor.vehicleId = 'v1';
    steps.update(actor, listener, world, sound, i);
  }
  expect(playFootstep).toHaveBeenCalledTimes(1);
  expect(playFootstep.mock.calls[0][2]).toBeGreaterThan(0);
});
