import * as THREE from 'three';
import { OUTPOST_TERRAIN, type TerrainProvider } from './terrain';

export type ColliderSurface = 'concrete' | 'metal' | 'wood' | 'rock' | 'snow' | 'sandbag';

export interface BoxCollider {
  id: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  surface: ColliderSurface;
  tag?: string;
  enabled: boolean;
}

export interface CylinderCollider {
  id: number;
  x: number;
  z: number;
  minY: number;
  maxY: number;
  radius: number;
  surface: ColliderSurface;
  tag?: string;
  enabled: boolean;
}

export interface EllipsoidCollider {
  id: number;
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  surface: ColliderSurface;
  tag?: string;
  enabled: boolean;
}

export type RampDir = '+x' | '-x' | '+z' | '-z';

export interface RampCollider {
  id: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  lowY: number;
  highY: number;
  dir: RampDir; // direction going UP
  surface: ColliderSurface;
}

export interface WorldRaycastHit {
  distance: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
  surface: ColliderSurface;
  tag?: string;
}

export interface CapsuleMoveResult {
  grounded: boolean;
  hitWall: boolean;
  surface: ColliderSurface;
}

const CELL_SIZE = 12;
const STEP_HEIGHT = 0.58;

export class CollisionWorld {
  readonly terrain: TerrainProvider;
  readonly playableBound: number;
  readonly boxes: BoxCollider[] = [];
  readonly cylinders: CylinderCollider[] = [];
  readonly ellipsoids: EllipsoidCollider[] = [];
  readonly ramps: RampCollider[] = [];

  private maxTerrainY = 40;

  constructor(terrain: TerrainProvider = OUTPOST_TERRAIN) {
    this.terrain = terrain;
    this.playableBound = terrain.playableBound;
    let maxY = -Infinity;
    const step = 12;
    for (let x = -this.playableBound; x <= this.playableBound; x += step) {
      for (let z = -this.playableBound; z <= this.playableBound; z += step) {
        const h = terrain.getHeight(x, z);
        if (h > maxY) maxY = h;
      }
    }
    this.maxTerrainY = Number.isFinite(maxY) ? maxY + 3.0 : 40;
  }

  sampleTerrainHeight(x: number, z: number): number {
    return this.terrain.getHeight(x, z);
  }

  private boxGrid = new Map<number, number[]>();
  private cylGrid = new Map<number, number[]>();
  private ellGrid = new Map<number, number[]>();
  private nextId = 1;

  // Reusable zero-allocation raycast/query scratch state
  private rayStamp = 0;
  private boxStamp = new Uint32Array(256);
  private cylStamp = new Uint32Array(256);
  private ellStamp = new Uint32Array(256);
  private rayBoxCandidates: number[] = [];
  private rayCylCandidates: number[] = [];
  private rayEllCandidates: number[] = [];
  private tmpNormal = new THREE.Vector3();
  private tmpLosDir = new THREE.Vector3();

  private cellKey(cx: number, cz: number): number {
    return ((cx + 2048) << 12) | ((cz + 2048) & 0xfff);
  }

  private ensureStampCapacity(kind: 'box' | 'cyl' | 'ell', needed: number): void {
    const arr = kind === 'box' ? this.boxStamp : kind === 'cyl' ? this.cylStamp : this.ellStamp;
    if (needed <= arr.length) return;
    let nextLen = arr.length;
    while (nextLen < needed) nextLen *= 2;
    const grown = new Uint32Array(nextLen);
    grown.set(arr);
    if (kind === 'box') this.boxStamp = grown;
    else if (kind === 'cyl') this.cylStamp = grown;
    else this.ellStamp = grown;
  }

  private nextRayStamp(): number {
    this.rayStamp = (this.rayStamp + 1) >>> 0;
    if (this.rayStamp === 0) {
      this.boxStamp.fill(0);
      this.cylStamp.fill(0);
      this.ellStamp.fill(0);
      this.rayStamp = 1;
    }
    return this.rayStamp;
  }

  addBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    surface: ColliderSurface = 'concrete',
    tag?: string
  ): BoxCollider {
    const box: BoxCollider = {
      id: this.nextId++,
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minY: cy - sy * 0.5,
      maxY: cy + sy * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
      surface,
      tag,
      enabled: true,
    };
    const index = this.boxes.length;
    this.boxes.push(box);
    this.ensureStampCapacity('box', this.boxes.length);
    this.indexIntoGrid(this.boxGrid, box.minX, box.maxX, box.minZ, box.maxZ, index);
    return box;
  }

  addBoxMinMax(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    surface: ColliderSurface = 'concrete',
    tag?: string
  ): BoxCollider {
    const box: BoxCollider = {
      id: this.nextId++,
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      surface,
      tag,
      enabled: true,
    };
    const index = this.boxes.length;
    this.boxes.push(box);
    this.ensureStampCapacity('box', this.boxes.length);
    this.indexIntoGrid(this.boxGrid, minX, maxX, minZ, maxZ, index);
    return box;
  }

  addCylinder(
    x: number,
    minY: number,
    maxY: number,
    z: number,
    radius: number,
    surface: ColliderSurface = 'metal',
    tag?: string
  ): CylinderCollider {
    const cyl: CylinderCollider = {
      id: this.nextId++,
      x,
      z,
      minY,
      maxY,
      radius,
      surface,
      tag,
      enabled: true,
    };
    const index = this.cylinders.length;
    this.cylinders.push(cyl);
    this.ensureStampCapacity('cyl', this.cylinders.length);
    this.indexIntoGrid(this.cylGrid, x - radius, x + radius, z - radius, z + radius, index);
    return cyl;
  }

  addEllipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    surface: ColliderSurface = 'rock',
    tag?: string
  ): EllipsoidCollider {
    const ell: EllipsoidCollider = {
      id: this.nextId++,
      cx,
      cy,
      cz,
      rx,
      ry,
      rz,
      surface,
      tag,
      enabled: true,
    };
    const index = this.ellipsoids.length;
    this.ellipsoids.push(ell);
    this.ensureStampCapacity('ell', this.ellipsoids.length);
    this.indexIntoGrid(this.ellGrid, cx - rx, cx + rx, cz - rz, cz + rz, index);
    return ell;
  }

  addRamp(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    lowY: number,
    highY: number,
    dir: RampDir,
    surface: ColliderSurface = 'concrete'
  ): RampCollider {
    const ramp: RampCollider = {
      id: this.nextId++,
      minX,
      maxX,
      minZ,
      maxZ,
      lowY,
      highY,
      dir,
      surface,
    };
    this.ramps.push(ramp);
    return ramp;
  }

  private indexIntoGrid(
    grid: Map<number, number[]>,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    idx: number
  ): void {
    const cMinX = Math.floor(minX / CELL_SIZE);
    const cMaxX = Math.floor(maxX / CELL_SIZE);
    const cMinZ = Math.floor(minZ / CELL_SIZE);
    const cMaxZ = Math.floor(maxZ / CELL_SIZE);
    for (let gx = cMinX; gx <= cMaxX; gx++) {
      for (let gz = cMinZ; gz <= cMaxZ; gz++) {
        const key = this.cellKey(gx, gz);
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(idx);
      }
    }
  }

  private queryGridIndices(
    grid: Map<number, number[]>,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    out: Set<number>
  ): void {
    out.clear();
    const cMinX = Math.floor(minX / CELL_SIZE);
    const cMaxX = Math.floor(maxX / CELL_SIZE);
    const cMinZ = Math.floor(minZ / CELL_SIZE);
    const cMaxZ = Math.floor(maxZ / CELL_SIZE);
    for (let gx = cMinX; gx <= cMaxX; gx++) {
      for (let gz = cMinZ; gz <= cMaxZ; gz++) {
        const bucket = grid.get(this.cellKey(gx, gz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          out.add(bucket[i]);
        }
      }
    }
  }

  getRampHeightAt(ramp: RampCollider, x: number, z: number): number {
    let t = 0;
    if (ramp.dir === '+x') t = (x - ramp.minX) / Math.max(0.001, ramp.maxX - ramp.minX);
    else if (ramp.dir === '-x') t = (ramp.maxX - x) / Math.max(0.001, ramp.maxX - ramp.minX);
    else if (ramp.dir === '+z') t = (z - ramp.minZ) / Math.max(0.001, ramp.maxZ - ramp.minZ);
    else t = (ramp.maxZ - z) / Math.max(0.001, ramp.maxZ - ramp.minZ);
    t = Math.max(0, Math.min(1, t));
    return ramp.lowY + (ramp.highY - ramp.lowY) * t;
  }

  private boxQuerySet = new Set<number>();
  private cylQuerySet = new Set<number>();
  private ellQuerySet = new Set<number>();

  /**
   * Checks whether an upright character standing at (x, feetY, z) has enough vertical clearance
   * to stand up to `targetHeight` without clipping into a low ceiling or overhang.
   */
  hasHeadroom(x: number, feetY: number, z: number, radius: number, targetHeight: number): boolean {
    const r = radius * 0.82;
    this.queryGridIndices(this.boxGrid, x - r, x + r, z - r, z + r, this.boxQuerySet);
    for (const idx of this.boxQuerySet) {
      const b = this.boxes[idx];
      if (!b.enabled) continue;
      if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ) {
        if (b.minY < feetY + targetHeight && b.maxY > feetY + STEP_HEIGHT) {
          return false;
        }
      }
    }
    this.queryGridIndices(this.cylGrid, x - r, x + r, z - r, z + r, this.cylQuerySet);
    for (const idx of this.cylQuerySet) {
      const c = this.cylinders[idx];
      if (!c.enabled) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const rSum = c.radius + r * 0.8;
      if (dx * dx + dz * dz < rSum * rSum) {
        if (c.minY < feetY + targetHeight && c.maxY > feetY + STEP_HEIGHT) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Computes highest walkable surface directly beneath (x, feetY, z) within step tolerance.
   */
  sampleFloorHeight(x: number, feetY: number, z: number, radius: number): { y: number; surface: ColliderSurface } {
    let bestY = this.terrain.getHeight(x, z);
    let bestSurface: ColliderSurface = this.terrain.defaultSurface;

    // Check ramps
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (x + radius >= r.minX && x - radius <= r.maxX && z + radius >= r.minZ && z - radius <= r.maxZ) {
        const clampedX = Math.max(r.minX, Math.min(r.maxX, x));
        const clampedZ = Math.max(r.minZ, Math.min(r.maxZ, z));
        const ry = this.getRampHeightAt(r, clampedX, clampedZ);
        if (ry <= feetY + STEP_HEIGHT + 0.35 && ry > bestY) {
          bestY = ry;
          bestSurface = r.surface;
        }
      }
    }

    // Check walkable boxes
    this.queryGridIndices(this.boxGrid, x - radius, x + radius, z - radius, z + radius, this.boxQuerySet);
    for (const idx of this.boxQuerySet) {
      const b = this.boxes[idx];
      if (!b.enabled) continue;
      if (x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ) {
        if (b.maxY <= feetY + STEP_HEIGHT && b.maxY > bestY) {
          bestY = b.maxY;
          bestSurface = b.surface;
        }
      }
    }

    // Check walkable cylinders (e.g., barrels, vents, pedestals)
    this.queryGridIndices(this.cylGrid, x - radius, x + radius, z - radius, z + radius, this.cylQuerySet);
    for (const idx of this.cylQuerySet) {
      const c = this.cylinders[idx];
      if (!c.enabled) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const rSum = c.radius + radius * 0.7;
      if (dx * dx + dz * dz <= rSum * rSum) {
        if (c.maxY <= feetY + STEP_HEIGHT && c.maxY > bestY) {
          bestY = c.maxY;
          bestSurface = c.surface;
        }
      }
    }

    // Check walkable ellipsoids (smooth climbing onto low boulders!)
    this.queryGridIndices(this.ellGrid, x - radius, x + radius, z - radius, z + radius, this.ellQuerySet);
    for (const idx of this.ellQuerySet) {
      const e = this.ellipsoids[idx];
      if (!e.enabled) continue;
      const nx = (x - e.cx) / (e.rx + radius * 0.35);
      const nz = (z - e.cz) / (e.rz + radius * 0.35);
      const h2 = nx * nx + nz * nz;
      if (h2 < 0.96) {
        const topY = e.cy + e.ry * Math.sqrt(Math.max(0, 1 - h2));
        if (topY <= feetY + STEP_HEIGHT && topY > bestY) {
          bestY = topY;
          bestSurface = e.surface;
        }
      }
    }

    return { y: bestY, surface: bestSurface };
  }

  /**
   * Resolves horizontal + vertical movement of an upright character cylinder (feet at pos.y).
   * Sub-steps fast horizontal moves so sprinting/sliding never tunnels through thin walls or poles.
   */
  resolveCharacterMove(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    radius: number,
    height: number,
    dt: number,
    wasGrounded = false
  ): CapsuleMoveResult {
    let hitWall = false;

    const totalDx = vel.x * dt;
    const totalDz = vel.z * dt;
    const horizStepDist = Math.hypot(totalDx, totalDz);
    const subSteps = Math.max(1, Math.min(8, Math.ceil(horizStepDist / (radius * 0.42))));
    const subDt = dt / subSteps;

    for (let step = 0; step < subSteps; step++) {
      // 1. Apply horizontal sub-step
      pos.x += vel.x * subDt;
      pos.z += vel.z * subDt;

      // Clamp to playable map perimeter
      const bound = this.playableBound;
      if (pos.x < -bound) {
        pos.x = -bound;
        vel.x = Math.max(0, vel.x);
        hitWall = true;
      } else if (pos.x > bound) {
        pos.x = bound;
        vel.x = Math.min(0, vel.x);
        hitWall = true;
      }
      if (pos.z < -bound) {
        pos.z = -bound;
        vel.z = Math.max(0, vel.z);
        hitWall = true;
      } else if (pos.z > bound) {
        pos.z = bound;
        vel.z = Math.min(0, vel.z);
        hitWall = true;
      }

      // Check ramp elevation before obstacle pushout so stepping onto a ramp lifts smoothly
      for (let i = 0; i < this.ramps.length; i++) {
        const r = this.ramps[i];
        if (
          pos.x + radius * 0.6 >= r.minX &&
          pos.x - radius * 0.6 <= r.maxX &&
          pos.z + radius * 0.6 >= r.minZ &&
          pos.z - radius * 0.6 <= r.maxZ
        ) {
          const cx = Math.max(r.minX, Math.min(r.maxX, pos.x));
          const cz = Math.max(r.minZ, Math.min(r.maxZ, pos.z));
          const ry = this.getRampHeightAt(r, cx, cz);
          if (ry >= pos.y - 0.1 && ry <= pos.y + STEP_HEIGHT + 0.35 && vel.y <= 0.5) {
            pos.y = ry;
          }
        }
      }

      // 2. Push out of overlapping horizontal boxes, cylinders, and ellipsoids (2 relaxation passes!)
      const qPad = radius + 0.6;
      this.queryGridIndices(this.boxGrid, pos.x - qPad, pos.x + qPad, pos.z - qPad, pos.z + qPad, this.boxQuerySet);
      this.queryGridIndices(this.cylGrid, pos.x - qPad, pos.x + qPad, pos.z - qPad, pos.z + qPad, this.cylQuerySet);
      this.queryGridIndices(this.ellGrid, pos.x - qPad, pos.x + qPad, pos.z - qPad, pos.z + qPad, this.ellQuerySet);

      for (let iter = 0; iter < 2; iter++) {
        // A. Box pushout
        for (const idx of this.boxQuerySet) {
          const b = this.boxes[idx];
          if (!b.enabled) continue;
          if (b.maxY <= pos.y + STEP_HEIGHT) continue;
          if (b.minY >= pos.y + height - 0.05) continue;

          const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
          const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
          const dx = pos.x - closestX;
          const dz = pos.z - closestZ;
          const distSq = dx * dx + dz * dz;

          if (distSq < radius * radius) {
            hitWall = true;
            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              const push = radius - dist;
              const nx = dx / dist;
              const nz = dz / dist;
              pos.x += nx * push;
              pos.z += nz * push;
              const vn = vel.x * nx + vel.z * nz;
              if (vn < 0) {
                vel.x -= nx * vn;
                vel.z -= nz * vn;
              }
            } else {
              const penLeft = Math.abs(pos.x - b.minX);
              const penRight = Math.abs(b.maxX - pos.x);
              const penBack = Math.abs(pos.z - b.minZ);
              const penFront = Math.abs(b.maxZ - pos.z);
              const minPen = Math.min(penLeft, penRight, penBack, penFront);
              if (minPen === penLeft) pos.x = b.minX - radius;
              else if (minPen === penRight) pos.x = b.maxX + radius;
              else if (minPen === penBack) pos.z = b.minZ - radius;
              else pos.z = b.maxZ + radius;
            }
          }
        }

        // B. Smooth Cylinder pushout (barrels, tree trunks, poles, pedestals)
        for (const idx of this.cylQuerySet) {
          const c = this.cylinders[idx];
          if (!c.enabled) continue;
          if (c.maxY <= pos.y + STEP_HEIGHT) continue;
          if (c.minY >= pos.y + height - 0.05) continue;

          const dx = pos.x - c.x;
          const dz = pos.z - c.z;
          const minDist = c.radius + radius;
          const distSq = dx * dx + dz * dz;
          if (distSq < minDist * minDist) {
            hitWall = true;
            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq);
              const nx = dx / dist;
              const nz = dz / dist;
              const push = minDist - dist;
              pos.x += nx * push;
              pos.z += nz * push;
              const vn = vel.x * nx + vel.z * nz;
              if (vn < 0) {
                vel.x -= nx * vn;
                vel.z -= nz * vn;
              }
            } else {
              pos.x += minDist;
            }
          }
        }

        // C. Smooth Ellipsoid pushout (rounded alpine boulders — zero invisible square corners!)
        for (const idx of this.ellQuerySet) {
          const e = this.ellipsoids[idx];
          if (!e.enabled) continue;
          const ellMaxY = e.cy + e.ry;
          const ellMinY = e.cy - e.ry;
          if (ellMaxY <= pos.y + STEP_HEIGHT) continue;
          if (ellMinY >= pos.y + height - 0.05) continue;

          // Compute exact horizontal ellipse cross-section at the character's closest vertical band
          const sampleY = Math.max(pos.y + STEP_HEIGHT, Math.min(pos.y + height * 0.55, e.cy));
          const dyNorm = (sampleY - e.cy) / e.ry;
          if (Math.abs(dyNorm) >= 0.99) continue;
          const sliceScale = Math.sqrt(Math.max(0.05, 1 - dyNorm * dyNorm));
          const effRx = e.rx * sliceScale + radius;
          const effRz = e.rz * sliceScale + radius;

          const dx = pos.x - e.cx;
          const dz = pos.z - e.cz;
          const nx = dx / effRx;
          const nz = dz / effRz;
          const k2 = nx * nx + nz * nz;
          if (k2 < 1.0) {
            hitWall = true;
            if (k2 > 1e-8) {
              const k = Math.sqrt(k2);
              // Push radially out to ellipse boundary along outward gradient
              const targetX = e.cx + (dx / k);
              const targetZ = e.cz + (dz / k);
              const gx = nx / effRx;
              const gz = nz / effRz;
              const gLen = Math.hypot(gx, gz) || 1;
              const outNx = gx / gLen;
              const outNz = gz / gLen;
              pos.x = targetX;
              pos.z = targetZ;
              const vn = vel.x * outNx + vel.z * outNz;
              if (vn < 0) {
                vel.x -= outNx * vn;
                vel.z -= outNz * vn;
              }
            } else {
              pos.x = e.cx + effRx;
            }
          }
        }

        // D. Solid Ramp Side/Back Pushout (blocks walking sideways/underneath into tall ramp wedges!)
        for (let i = 0; i < this.ramps.length; i++) {
          const r = this.ramps[i];
          if (r.highY <= pos.y + STEP_HEIGHT) continue;
          if (r.lowY >= pos.y + height - 0.05) continue;

          const closestX = Math.max(r.minX, Math.min(pos.x, r.maxX));
          const closestZ = Math.max(r.minZ, Math.min(pos.z, r.maxZ));
          const dx = pos.x - closestX;
          const dz = pos.z - closestZ;
          const distSq = dx * dx + dz * dz;
          if (distSq >= radius * radius) continue;

          // If the sloped ramp surface right here is low enough to walk onto, allow smooth climb!
          const ry = this.getRampHeightAt(r, closestX, closestZ);
          if (ry <= pos.y + STEP_HEIGHT + 0.35) continue;

          hitWall = true;
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            const nx = dx / dist;
            const nz = dz / dist;
            pos.x += nx * push;
            pos.z += nz * push;
            const vn = vel.x * nx + vel.z * nz;
            if (vn < 0) {
              vel.x -= nx * vn;
              vel.z -= nz * vn;
            }
          } else {
            const penLeft = Math.abs(pos.x - r.minX);
            const penRight = Math.abs(r.maxX - pos.x);
            const penBack = Math.abs(pos.z - r.minZ);
            const penFront = Math.abs(r.maxZ - pos.z);
            const minPen = Math.min(penLeft, penRight, penBack, penFront);
            if (minPen === penLeft) pos.x = r.minX - radius;
            else if (minPen === penRight) pos.x = r.maxX + radius;
            else if (minPen === penBack) pos.z = r.minZ - radius;
            else pos.z = r.maxZ + radius;
          }
        }
      }
    }

    // 3. Apply vertical movement & check ceiling/floor
    pos.y += vel.y * dt;

    // Ceiling check against boxes & cylinders
    if (vel.y > 0) {
      for (const idx of this.boxQuerySet) {
        const b = this.boxes[idx];
        if (!b.enabled) continue;
        if (
          pos.x + radius * 0.85 > b.minX &&
          pos.x - radius * 0.85 < b.maxX &&
          pos.z + radius * 0.85 > b.minZ &&
          pos.z - radius * 0.85 < b.maxZ
        ) {
          if (pos.y + height > b.minY && pos.y < b.minY) {
            pos.y = b.minY - height;
            vel.y = 0;
          }
        }
      }
      for (const idx of this.cylQuerySet) {
        const c = this.cylinders[idx];
        if (!c.enabled) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const rSum = c.radius + radius * 0.7;
        if (dx * dx + dz * dz < rSum * rSum) {
          if (pos.y + height > c.minY && pos.y < c.minY) {
            pos.y = c.minY - height;
            vel.y = 0;
          }
        }
      }
    }

    // Ground & walkable surface snap (includes downhill step-down snapping when already grounded)
    const floor = this.sampleFloorHeight(pos.x, pos.y, pos.z, radius * 0.82);
    let grounded = false;
    const snapTolerance = wasGrounded ? STEP_HEIGHT : 0.04;
    if (pos.y <= floor.y + snapTolerance && vel.y <= 0.25) {
      pos.y = floor.y;
      vel.y = 0;
      grounded = true;
    }

    return { grounded, hitWall, surface: floor.surface };
  }

  /**
   * Analytic ray-vs-solid-wedge ramp intersection (exact sloped top plane + vertical side/end walls).
   */
  private raycastRamp(
    r: RampCollider,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    bestDist: number,
    outNormal: THREE.Vector3
  ): number {
    // Define the 6 half-space planes of the solid wedge prism:
    // x >= minX, x <= maxX, z >= minZ, z <= maxZ, y >= lowY - 0.2, and sloped top: y - (a*x + b*z + c) <= 0
    const dxSpan = Math.max(0.001, r.maxX - r.minX);
    const dzSpan = Math.max(0.001, r.maxZ - r.minZ);
    const dySpan = r.highY - r.lowY;

    let slopeX = 0;
    let slopeZ = 0;
    let planeD = 0;
    if (r.dir === '+x') {
      slopeX = -dySpan / dxSpan;
      planeD = r.lowY - (dySpan / dxSpan) * r.minX;
    } else if (r.dir === '-x') {
      slopeX = dySpan / dxSpan;
      planeD = r.lowY + (dySpan / dxSpan) * r.maxX;
    } else if (r.dir === '+z') {
      slopeZ = -dySpan / dzSpan;
      planeD = r.lowY - (dySpan / dzSpan) * r.minZ;
    } else {
      slopeZ = dySpan / dzSpan;
      planeD = r.lowY + (dySpan / dzSpan) * r.maxZ;
    }
    const nLen = Math.hypot(slopeX, 1, slopeZ);
    const topNx = slopeX / nLen;
    const topNy = 1 / nLen;
    const topNz = slopeZ / nLen;
    const topOffset = planeD / nLen;

    let tMin = 0.01;
    let tMax = bestDist;
    let hitNx = 0;
    let hitNy = 1;
    let hitNz = 0;

    const clipPlane = (nx: number, ny: number, nz: number, d: number): boolean => {
      // Half-space: n · p <= d
      const num = d - (nx * origin.x + ny * origin.y + nz * origin.z);
      const denom = nx * dir.x + ny * dir.y + nz * dir.z;
      if (Math.abs(denom) < 1e-8) {
        return num >= 0;
      }
      const t = num / denom;
      if (denom < 0) {
        // Entering half-space
        if (t > tMin) {
          tMin = t;
          hitNx = nx;
          hitNy = ny;
          hitNz = nz;
        }
      } else {
        // Exiting half-space
        if (t < tMax) tMax = t;
      }
      return tMin <= tMax;
    };

    if (!clipPlane(-1, 0, 0, -r.minX)) return -1;
    if (!clipPlane(1, 0, 0, r.maxX)) return -1;
    if (!clipPlane(0, 0, -1, -r.minZ)) return -1;
    if (!clipPlane(0, 0, 1, r.maxZ)) return -1;
    if (!clipPlane(0, -1, 0, -(r.lowY - 0.2))) return -1;
    if (!clipPlane(topNx, topNy, topNz, topOffset)) return -1;

    if (tMin >= 0.01 && tMin < bestDist) {
      outNormal.set(hitNx, hitNy, hitNz);
      return tMin;
    }
    return -1;
  }

  private collectCellCandidates(gx: number, gz: number, stamp: number): void {
    const key = this.cellKey(gx, gz);
    const bBucket = this.boxGrid.get(key);
    if (bBucket) {
      for (let i = 0; i < bBucket.length; i++) {
        const idx = bBucket[i];
        if (this.boxStamp[idx] !== stamp) {
          this.boxStamp[idx] = stamp;
          this.rayBoxCandidates.push(idx);
        }
      }
    }
    const cBucket = this.cylGrid.get(key);
    if (cBucket) {
      for (let i = 0; i < cBucket.length; i++) {
        const idx = cBucket[i];
        if (this.cylStamp[idx] !== stamp) {
          this.cylStamp[idx] = stamp;
          this.rayCylCandidates.push(idx);
        }
      }
    }
    const eBucket = this.ellGrid.get(key);
    if (eBucket) {
      for (let i = 0; i < eBucket.length; i++) {
        const idx = eBucket[i];
        if (this.ellStamp[idx] !== stamp) {
          this.ellStamp[idx] = stamp;
          this.rayEllCandidates.push(idx);
        }
      }
    }
  }

  /**
   * High-precision raycast against static boxes, cylinders, ellipsoids, sloped ramps, and terrain heightmap.
   * Uses exact 2D Amanatides-Woo DDA grid traversal + timestamp stamping for zero GC overhead.
   */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): WorldRaycastHit | null {
    if (maxDist <= 0.005) return null;
    let bestDist = maxDist;
    let bestSurface: ColliderSurface = 'concrete';
    let bestTag: string | undefined;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    const tmpNormal = this.tmpNormal;
    let hitFound = false;

    const invDx = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : 1e12;
    const invDy = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : 1e12;
    const invDz = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : 1e12;

    // Exact 2D DDA grid traversal along ray XZ projection (zero string/Set allocations!)
    const stamp = this.nextRayStamp();
    this.rayBoxCandidates.length = 0;
    this.rayCylCandidates.length = 0;
    this.rayEllCandidates.length = 0;

    const endX = origin.x + dir.x * maxDist;
    const endZ = origin.z + dir.z * maxDist;
    let gx = Math.floor(origin.x / CELL_SIZE);
    let gz = Math.floor(origin.z / CELL_SIZE);
    const endGx = Math.floor(endX / CELL_SIZE);
    const endGz = Math.floor(endZ / CELL_SIZE);

    this.collectCellCandidates(gx, gz, stamp);

    const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;
    const tDeltaX = stepX !== 0 ? Math.abs(CELL_SIZE / dir.x) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(CELL_SIZE / dir.z) : Infinity;

    let tMaxX =
      stepX > 0
        ? ((gx + 1) * CELL_SIZE - origin.x) / dir.x
        : stepX < 0
          ? (gx * CELL_SIZE - origin.x) / dir.x
          : Infinity;
    let tMaxZ =
      stepZ > 0
        ? ((gz + 1) * CELL_SIZE - origin.z) / dir.z
        : stepZ < 0
          ? (gz * CELL_SIZE - origin.z) / dir.z
          : Infinity;

    const maxCells = Math.abs(endGx - gx) + Math.abs(endGz - gz) + 2;
    for (let iter = 0; iter < maxCells && (gx !== endGx || gz !== endGz); iter++) {
      if (tMaxX < tMaxZ) {
        if (tMaxX > maxDist) break;
        gx += stepX;
        tMaxX += tDeltaX;
      } else {
        if (tMaxZ > maxDist) break;
        gz += stepZ;
        tMaxZ += tDeltaZ;
      }
      this.collectCellCandidates(gx, gz, stamp);
    }

    // 1. Exact slab ray-AABB intersection on candidate boxes
    for (let bi = 0; bi < this.rayBoxCandidates.length; bi++) {
      const b = this.boxes[this.rayBoxCandidates[bi]];
      if (!b.enabled) continue;
      let t1 = (b.minX - origin.x) * invDx;
      let t2 = (b.maxX - origin.x) * invDx;
      let nx = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nx = 1;
      }

      let tmin = t1;
      let tmax = t2;
      let hitNx = nx;
      let hitNy = 0;
      let hitNz = 0;

      t1 = (b.minY - origin.y) * invDy;
      t2 = (b.maxY - origin.y) * invDy;
      let ny = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        ny = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        hitNx = 0;
        hitNy = ny;
        hitNz = 0;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;

      t1 = (b.minZ - origin.z) * invDz;
      t2 = (b.maxZ - origin.z) * invDz;
      let nz = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nz = 1;
      }
      if (t1 > tmin) {
        tmin = t1;
        hitNx = 0;
        hitNy = 0;
        hitNz = nz;
      }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;

      if (tmin >= 0.01 && tmin < bestDist) {
        bestDist = tmin;
        bestNx = hitNx;
        bestNy = hitNy;
        bestNz = hitNz;
        bestSurface = b.surface;
        bestTag = b.tag;
        hitFound = true;
      }
    }

    // 2. Exact capped ray-cylinder intersection (barrels, tree trunks, flagpoles, floodlight poles)
    for (let ci = 0; ci < this.rayCylCandidates.length; ci++) {
      const c = this.cylinders[this.rayCylCandidates[ci]];
      if (!c.enabled) continue;

      const ox = origin.x - c.x;
      const oz = origin.z - c.z;
      const a = dir.x * dir.x + dir.z * dir.z;
      const rSq = c.radius * c.radius;

      // Side wall intersection
      if (a > 1e-8) {
        const b = 2 * (ox * dir.x + oz * dir.z);
        const k = ox * ox + oz * oz - rSq;
        const disc = b * b - 4 * a * k;
        if (disc >= 0) {
          const sqrtD = Math.sqrt(disc);
          const t = (-b - sqrtD) / (2 * a);
          if (t >= 0.01 && t < bestDist) {
            const hy = origin.y + dir.y * t;
            if (hy >= c.minY && hy <= c.maxY) {
              bestDist = t;
              const hx = origin.x + dir.x * t - c.x;
              const hz = origin.z + dir.z * t - c.z;
              const invR = 1 / Math.max(0.0001, Math.hypot(hx, hz));
              bestNx = hx * invR;
              bestNy = 0;
              bestNz = hz * invR;
              bestSurface = c.surface;
              bestTag = c.tag;
              hitFound = true;
            }
          }
        }
      }

      // Top & bottom cap disk intersections (zero-allocation inline check)
      if (Math.abs(dir.y) > 1e-8) {
        for (let capIdx = 0; capIdx < 2; capIdx++) {
          const capY = capIdx === 0 ? c.maxY : c.minY;
          const capNy = capIdx === 0 ? 1 : -1;
          const t = (capY - origin.y) / dir.y;
          if (t >= 0.01 && t < bestDist) {
            const hx = origin.x + dir.x * t - c.x;
            const hz = origin.z + dir.z * t - c.z;
            if (hx * hx + hz * hz <= rSq) {
              bestDist = t;
              bestNx = 0;
              bestNy = capNy;
              bestNz = 0;
              bestSurface = c.surface;
              bestTag = c.tag;
              hitFound = true;
            }
          }
        }
      }
    }

    // 3. Exact analytic ray-ellipsoid intersection (alpine boulders, radar dome)
    for (let ei = 0; ei < this.rayEllCandidates.length; ei++) {
      const e = this.ellipsoids[this.rayEllCandidates[ei]];
      if (!e.enabled) continue;

      const ox = (origin.x - e.cx) / e.rx;
      const oy = (origin.y - e.cy) / e.ry;
      const oz = (origin.z - e.cz) / e.rz;
      const dx = dir.x / e.rx;
      const dy = dir.y / e.ry;
      const dz = dir.z / e.rz;

      const a = dx * dx + dy * dy + dz * dz;
      const b = 2 * (ox * dx + oy * dy + oz * dz);
      const c = ox * ox + oy * oy + oz * oz - 1;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;

      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0.01 && t < bestDist) {
        bestDist = t;
        const hx = (origin.x + dir.x * t - e.cx) / (e.rx * e.rx);
        const hy = (origin.y + dir.y * t - e.cy) / (e.ry * e.ry);
        const hz = (origin.z + dir.z * t - e.cz) / (e.rz * e.rz);
        const invL = 1 / Math.max(1e-6, Math.hypot(hx, hy, hz));
        bestNx = hx * invL;
        bestNy = hy * invL;
        bestNz = hz * invL;
        bestSurface = e.surface;
        bestTag = e.tag;
        hitFound = true;
      }
    }

    // 4. Exact sloped ramp wedge intersections
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      const t = this.raycastRamp(r, origin, dir, bestDist, tmpNormal);
      if (t >= 0.01 && t < bestDist) {
        bestDist = t;
        bestNx = tmpNormal.x;
        bestNy = tmpNormal.y;
        bestNz = tmpNormal.z;
        bestSurface = r.surface;
        bestTag = undefined;
        hitFound = true;
      }
    }

    // 5. Raymarch terrain up to bestDist (skip completely when ray stays above maxTerrainY!)
    const skipTerrain = origin.y > this.maxTerrainY && dir.y >= 0;
    const marchStep = 1.4;
    let prevT = 0;
    let prevAbove = skipTerrain ? 1 : origin.y - this.terrain.getHeight(origin.x, origin.z);
    if (skipTerrain) {
      // Ray stays entirely above maximum possible terrain elevation
    } else if (prevAbove <= 0 && dir.y <= 0) {
      // Ray starts embedded at/below ground heading downward: hit terrain immediately
      if (0.01 < bestDist) {
        bestDist = 0.01;
        this.terrain.getNormal(origin.x, origin.z, tmpNormal);
        bestNx = tmpNormal.x;
        bestNy = tmpNormal.y;
        bestNz = tmpNormal.z;
        bestSurface = this.terrain.defaultSurface;
        bestTag = undefined;
        hitFound = true;
      }
    } else {
      let done = false;
      while (!done) {
        let t = prevT + marchStep;
        if (t >= bestDist) {
          t = bestDist;
          done = true;
        }
        const px = origin.x + dir.x * t;
        const py = origin.y + dir.y * t;
        const pz = origin.z + dir.z * t;
        const above = py - this.terrain.getHeight(px, pz);
        if (above <= 0 && prevAbove >= 0) {
          let lo = prevT;
          let hi = t;
          for (let k = 0; k < 6; k++) {
            const mid = (lo + hi) * 0.5;
            const mx = origin.x + dir.x * mid;
            const my = origin.y + dir.y * mid;
            const mz = origin.z + dir.z * mid;
            if (my - this.terrain.getHeight(mx, mz) > 0) lo = mid;
            else hi = mid;
          }
          const hitT = (lo + hi) * 0.5;
          if (hitT < bestDist) {
            bestDist = hitT;
            const hx = origin.x + dir.x * hitT;
            const hz = origin.z + dir.z * hitT;
            this.terrain.getNormal(hx, hz, tmpNormal);
            bestNx = tmpNormal.x;
            bestNy = tmpNormal.y;
            bestNz = tmpNormal.z;
            bestSurface = this.terrain.defaultSurface;
            bestTag = undefined;
            hitFound = true;
          }
          break;
        }
        prevT = t;
        prevAbove = above;
      }
    }

    if (!hitFound) return null;

    return {
      distance: bestDist,
      point: new THREE.Vector3(
        origin.x + dir.x * bestDist,
        origin.y + dir.y * bestDist,
        origin.z + dir.z * bestDist
      ),
      normal: new THREE.Vector3(bestNx, bestNy, bestNz),
      surface: bestSurface,
      tag: bestTag,
    };
  }

  /**
   * Fast zero-allocation early-out line-of-sight visibility test for AI bots & blast cover.
   * Returns false on the very first static obstacle or terrain intersection (skips exact distance sorting & normal math).
   */
  hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.2) return true;
    const maxDist = dist - 0.3;
    if (maxDist <= 0.01) return true;

    const dir = this.tmpLosDir.set(dx / dist, dy / dist, dz / dist);
    const invX = Math.abs(dir.x) > 1e-8 ? 1 / dir.x : 1e8;
    const invY = Math.abs(dir.y) > 1e-8 ? 1 / dir.y : 1e8;
    const invZ = Math.abs(dir.z) > 1e-8 ? 1 / dir.z : 1e8;

    const boxCandidates = this.rayBoxCandidates;
    const cylCandidates = this.rayCylCandidates;
    const ellCandidates = this.rayEllCandidates;
    boxCandidates.length = 0;
    cylCandidates.length = 0;
    ellCandidates.length = 0;

    if (this.boxStamp.length < this.boxes.length) this.boxStamp = new Uint32Array(this.boxes.length + 64);
    if (this.cylStamp.length < this.cylinders.length) this.cylStamp = new Uint32Array(this.cylinders.length + 64);
    if (this.ellStamp.length < this.ellipsoids.length) this.ellStamp = new Uint32Array(this.ellipsoids.length + 32);
    const stamp = ++this.rayStamp;

    let cx = Math.floor(from.x / CELL_SIZE);
    let cz = Math.floor(from.z / CELL_SIZE);
    const endCx = Math.floor((from.x + dir.x * maxDist) / CELL_SIZE);
    const endCz = Math.floor((from.z + dir.z * maxDist) / CELL_SIZE);

    const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;
    let tMaxX =
      stepX !== 0
        ? ((cx + (stepX > 0 ? 1 : 0)) * CELL_SIZE - from.x) / dir.x
        : Infinity;
    let tMaxZ =
      stepZ !== 0
        ? ((cz + (stepZ > 0 ? 1 : 0)) * CELL_SIZE - from.z) / dir.z
        : Infinity;
    const tDeltaX = stepX !== 0 ? Math.abs(CELL_SIZE / dir.x) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(CELL_SIZE / dir.z) : Infinity;

    const addCell = (gx: number, gz: number) => {
      const k = this.cellKey(gx, gz);
      const bList = this.boxGrid.get(k);
      if (bList) {
        for (let i = 0; i < bList.length; i++) {
          const id = bList[i];
          if (this.boxStamp[id] !== stamp) {
            this.boxStamp[id] = stamp;
            boxCandidates.push(id);
          }
        }
      }
      const cList = this.cylGrid.get(k);
      if (cList) {
        for (let i = 0; i < cList.length; i++) {
          const id = cList[i];
          if (this.cylStamp[id] !== stamp) {
            this.cylStamp[id] = stamp;
            cylCandidates.push(id);
          }
        }
      }
      const eList = this.ellGrid.get(k);
      if (eList) {
        for (let i = 0; i < eList.length; i++) {
          const id = eList[i];
          if (this.ellStamp[id] !== stamp) {
            this.ellStamp[id] = stamp;
            ellCandidates.push(id);
          }
        }
      }
    };

    addCell(cx, cz);
    let guard = 0;
    while ((cx !== endCx || cz !== endCz) && guard < 96) {
      guard++;
      if (tMaxX < tMaxZ) {
        if (tMaxX > maxDist) break;
        tMaxX += tDeltaX;
        cx += stepX;
      } else {
        if (tMaxZ > maxDist) break;
        tMaxZ += tDeltaZ;
        cz += stepZ;
      }
      addCell(cx, cz);
    }

    // 1. Boxes (early-out)
    for (let bi = 0; bi < boxCandidates.length; bi++) {
      const b = this.boxes[boxCandidates[bi]];
      if (!b.enabled) continue;
      let t1 = (b.minX - from.x) * invX;
      let t2 = (b.maxX - from.x) * invX;
      let tmin = Math.min(t1, t2);
      let tmax = Math.max(t1, t2);

      t1 = (b.minY - from.y) * invY;
      t2 = (b.maxY - from.y) * invY;
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));

      t1 = (b.minZ - from.z) * invZ;
      t2 = (b.maxZ - from.z) * invZ;
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));

      if (tmax >= Math.max(0.01, tmin) && tmin < maxDist) return false;
    }

    // 2. Cylinders (early-out)
    for (let ci = 0; ci < cylCandidates.length; ci++) {
      const c = this.cylinders[cylCandidates[ci]];
      if (!c.enabled) continue;
      const ocx = from.x - c.x;
      const ocz = from.z - c.z;
      const a = dir.x * dir.x + dir.z * dir.z;
      const rSq = c.radius * c.radius;
      if (a > 1e-8) {
        const b = 2 * (ocx * dir.x + ocz * dir.z);
        const cv = ocx * ocx + ocz * ocz - rSq;
        const disc = b * b - 4 * a * cv;
        if (disc >= 0) {
          const sqrtD = Math.sqrt(disc);
          let t = (-b - sqrtD) / (2 * a);
          if (t < 0.01) t = (-b + sqrtD) / (2 * a);
          if (t >= 0.01 && t < maxDist) {
            const hy = from.y + dir.y * t;
            if (hy >= c.minY && hy <= c.maxY) return false;
          }
        }
      }
      if (Math.abs(dir.y) > 1e-8) {
        for (let capIdx = 0; capIdx < 2; capIdx++) {
          const capY = capIdx === 0 ? c.maxY : c.minY;
          const t = (capY - from.y) / dir.y;
          if (t >= 0.01 && t < maxDist) {
            const hx = from.x + dir.x * t - c.x;
            const hz = from.z + dir.z * t - c.z;
            if (hx * hx + hz * hz <= rSq) return false;
          }
        }
      }
    }

    // 3. Ellipsoids (early-out)
    for (let ei = 0; ei < ellCandidates.length; ei++) {
      const e = this.ellipsoids[ellCandidates[ei]];
      if (!e.enabled) continue;
      const ox = (from.x - e.cx) / e.rx;
      const oy = (from.y - e.cy) / e.ry;
      const oz = (from.z - e.cz) / e.rz;
      const dxE = dir.x / e.rx;
      const dyE = dir.y / e.ry;
      const dzE = dir.z / e.rz;
      const a = dxE * dxE + dyE * dyE + dzE * dzE;
      const b = 2 * (ox * dxE + oy * dyE + oz * dzE);
      const cv = ox * ox + oy * oy + oz * oz - 1;
      const disc = b * b - 4 * a * cv;
      if (disc < 0) continue;
      const sqrtD = Math.sqrt(disc);
      let t = (-b - sqrtD) / (2 * a);
      if (t < 0.01) t = (-b + sqrtD) / (2 * a);
      if (t >= 0.01 && t < maxDist) return false;
    }

    // 4. Ramps (early-out; raycastRamp returns -1 on miss!)
    for (let ri = 0; ri < this.ramps.length; ri++) {
      const rt = this.raycastRamp(this.ramps[ri], from, dir, maxDist, this.tmpNormal);
      if (rt >= 0.01 && rt < maxDist) {
        return false;
      }
    }

    // 5. Terrain raymarch (skip if both endpoints above maxTerrainY!)
    if (from.y > this.maxTerrainY && to.y > this.maxTerrainY) return true;
    const marchStep = 1.6;
    let prevT = 0;
    let prevAbove = from.y - this.terrain.getHeight(from.x, from.z);
    if (prevAbove <= 0 && dir.y <= 0) return false;
    while (prevT < maxDist) {
      const t = Math.min(maxDist, prevT + marchStep);
      const px = from.x + dir.x * t;
      const py = from.y + dir.y * t;
      const pz = from.z + dir.z * t;
      const above = py - this.terrain.getHeight(px, pz);
      if (above <= 0 && prevAbove >= 0) return false;
      prevT = t;
      prevAbove = above;
    }

    return true;
  }
}
