import { Vector3 } from 'three';
import type { CollisionWorld } from '../engine/collision';
import { computeStereoPan, type SoundEngine } from './soundEngine';

interface Walker {
  pos: Vector3;
  crouching: boolean;
  alive: boolean;
  team: string;
  vehicleId?: string | null;
  getEyePosition(out: Vector3): Vector3;
}

// Derive footsteps from actual travel, including interpolated network actors.
// No packets or per-frame raycasts. Weak keys let replaced squads be collected.
export class NearbySteps {
  private tracks = new WeakMap<Walker, { x: number; z: number; travel: number }>();
  private ear = new Vector3();
  private source = new Vector3();
  private nextVoice = 0;

  update(actor: Walker, listener: Walker & { yaw: number }, world: CollisionWorld,
    sound: SoundEngine, time: number): void {
    const p = actor.pos;
    const distanceSq = p.distanceToSquared(listener.pos);
    if (!actor.alive || actor.vehicleId || distanceSq > 18 * 18) {
      this.tracks.delete(actor);
      return;
    }
    const track = this.tracks.get(actor);
    if (!track) {
      this.tracks.set(actor, { x: p.x, z: p.z, travel: 0 });
      return;
    }
    const delta = Math.hypot(p.x - track.x, p.z - track.z);
    track.x = p.x;
    track.z = p.z;
    if (delta > 1.5) {
      track.travel = 0;
      return;
    }
    track.travel += delta;
    const stride = actor.crouching ? 2.5 : 2.75;
    if (track.travel < stride) return;
    track.travel -= stride;
    if (time < this.nextVoice) return;
    const floor = world.sampleFloorHeight(p.x, p.y, p.z, 0.32);
    if (Math.abs(p.y - floor.y) > 0.22) return;
    const clear = world.hasLineOfSight(listener.getEyePosition(this.ear), actor.getEyePosition(this.source));
    const gain = (1 - Math.sqrt(distanceSq) / 18) ** 2 * (actor.crouching ? 0.28 : 0.95)
      * (actor.team === listener.team ? 0.55 : 1) * (clear ? 1 : 0.3);
    if (gain < 0.04) return;
    this.nextVoice = time + 0.055;
    sound.playFootstep(floor.surface === 'snow', gain, computeStereoPan(p, listener.pos, listener.yaw), !clear);
  }
}
