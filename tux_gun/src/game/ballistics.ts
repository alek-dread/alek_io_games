import * as THREE from 'three';
import type { BallisticSpec } from '../types';

/**
 * Computes the slight upward zeroing elevation (radians) so a horizontal shot
 * with given muzzle speed, gravity, and quadratic air drag crosses the optical
 * line of sight cleanly at `zeroRange` meters.
 */
export function computeZeroElevationRad(
  muzzleSpeed: number,
  gravity: number,
  drag: number,
  zeroRange: number
): number {
  if (zeroRange <= 0 || gravity <= 0 || muzzleSpeed <= 1) return 0;
  // Exact flight time to zeroRange under quadratic drag: x(t) = ln(1 + k*v0*t) / k
  const tZero =
    drag > 1e-7
      ? (Math.exp(drag * zeroRange) - 1) / (drag * muzzleSpeed)
      : zeroRange / muzzleSpeed;
  // First-order drop compensation refined by one drag-aware step
  let pitch = Math.atan((0.5 * gravity * tZero * tZero) / zeroRange);

  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const next = new THREE.Vector3();
  const dt = 1 / 120;

  for (let iter = 0; iter < 2; iter++) {
    pos.set(0, 0, 0);
    vel.set(Math.cos(pitch) * muzzleSpeed, Math.sin(pitch) * muzzleSpeed, 0);
    let prevX = 0;
    let prevY = 0;
    let yAtZero = 0;
    for (let s = 0; s < 600; s++) {
      stepBallisticBullet(pos, vel, dt, gravity, drag, next);
      if (next.x >= zeroRange) {
        const frac = (zeroRange - prevX) / Math.max(1e-6, next.x - prevX);
        yAtZero = prevY + (next.y - prevY) * frac;
        break;
      }
      prevX = next.x;
      prevY = next.y;
      pos.copy(next);
    }
    pitch -= Math.atan(yAtZero / zeroRange);
  }
  return pitch;
}

/**
 * Builds the initial 3D velocity vector for a ballistic round fired along `aimDir`,
 * applying scope zeroing elevation scaled by horizontal aim projection.
 */
export function computeZeroedVelocity(
  aimDir: THREE.Vector3,
  muzzleSpeed: number,
  spec: BallisticSpec,
  outVel = new THREE.Vector3()
): THREE.Vector3 {
  const horiz = Math.hypot(aimDir.x, aimDir.z);
  const zeroRad = computeZeroElevationRad(muzzleSpeed, spec.gravity, spec.drag, spec.zeroRange);

  if (zeroRad > 1e-6 && horiz > 0.05) {
    // Rotate aimDir slightly upward in the vertical plane containing aimDir & world +Y
    const liftAngle = zeroRad * horiz;
    const ux = -aimDir.x * aimDir.y;
    const uy = horiz * horiz;
    const uz = -aimDir.z * aimDir.y;
    const uLen = Math.hypot(ux, uy, uz);
    const cosA = Math.cos(liftAngle);
    const sinA = Math.sin(liftAngle);
    outVel
      .set(
        aimDir.x * cosA + (ux / uLen) * sinA,
        aimDir.y * cosA + (uy / uLen) * sinA,
        aimDir.z * cosA + (uz / uLen) * sinA
      )
      .normalize()
      .multiplyScalar(muzzleSpeed);
  } else {
    outVel.copy(aimDir).normalize().multiplyScalar(muzzleSpeed);
  }
  return outVel;
}

/**
 * Advances a ballistic projectile by `dt` seconds using 2nd-order midpoint (RK2)
 * integration under gravity and quadratic aerodynamic drag (`a_drag = -drag * |v| * v`).
 * Updates `vel` in place, writes the new position to `outNextPos`, and returns the step length.
 */
export function stepBallisticBullet(
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  dt: number,
  gravity: number,
  drag: number,
  outNextPos: THREE.Vector3
): number {
  const vx = vel.x;
  const vy = vel.y;
  const vz = vel.z;
  const spd1 = Math.hypot(vx, vy, vz);
  const k1 = drag * spd1;
  const ax1 = -k1 * vx;
  const ay1 = -gravity - k1 * vy;
  const az1 = -k1 * vz;

  const halfDt = 0.5 * dt;
  const vmx = vx + ax1 * halfDt;
  const vmy = vy + ay1 * halfDt;
  const vmz = vz + az1 * halfDt;

  const spdM = Math.hypot(vmx, vmy, vmz);
  const k2 = drag * spdM;
  const ax2 = -k2 * vmx;
  const ay2 = -gravity - k2 * vmy;
  const az2 = -k2 * vmz;

  const dx = vmx * dt;
  const dy = vmy * dt;
  const dz = vmz * dt;
  outNextPos.set(pos.x + dx, pos.y + dy, pos.z + dz);
  vel.set(vx + ax2 * dt, vy + ay2 * dt, vz + az2 * dt);
  return Math.hypot(dx, dy, dz);
}
