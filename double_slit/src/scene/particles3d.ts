import * as THREE from 'three';
import type { RgbColor, SampledHit } from '../types';
import { BEAM_Y, SCREEN_WORLD_H, SCREEN_WORLD_W, Z_DETECTOR, Z_SLIT, Z_SRC } from './materials';
import { tagDisplayColor } from './screenTexture';

const MAX_FLIGHT_PARTICLES = 180;
const MAX_SCINTILLATIONS = 112;

interface FlightSlot {
  active: boolean;
  age: number;
  duration: number;
  blocked: boolean;
  startX: number;
  startY: number;
  slitX: number;
  slitY: number;
  endX: number;
  endY: number;
  endZ: number;
  bounceVx: number;
  bounceVy: number;
  bounceVz: number;
  hit: SampledHit | null;
  detectorTriggered: boolean;
  color: THREE.Color;
  radius: number;
}

interface ScintillationSlot {
  active: boolean;
  age: number;
  duration: number;
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
}

/**
 * High-performance InstancedMesh manager for:
 * - Gleaming metallic ballistic spheres & barrier ricochets in Classical mode
 * - Crisp 3D phosphor scintillation flashes on the observation screen & detector-click sparks at the slits
 */
export class Particles3DManager {
  readonly root = new THREE.Group();

  private readonly flightMesh: THREE.InstancedMesh;
  private readonly scintMesh: THREE.InstancedMesh;
  private readonly flights: FlightSlot[] = [];
  private readonly scints: ScintillationSlot[] = [];
  private nextFlight = 0;
  private nextScint = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();

  constructor() {
    const sphereGeom = new THREE.SphereGeometry(0.036, 14, 12);
    const sphereMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.42,
      roughness: 0.2,
      metalness: 0.72,
    });
    this.flightMesh = new THREE.InstancedMesh(sphereGeom, sphereMat, MAX_FLIGHT_PARTICLES);
    this.flightMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flightMesh.frustumCulled = false;

    const ringGeom = new THREE.RingGeometry(0.012, 0.046, 22);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.scintMesh = new THREE.InstancedMesh(ringGeom, ringMat, MAX_SCINTILLATIONS);
    this.scintMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scintMesh.frustumCulled = false;

    for (let i = 0; i < MAX_FLIGHT_PARTICLES; i++) {
      this.flights.push({
        active: false,
        age: 0,
        duration: 0.5,
        blocked: false,
        startX: 0,
        startY: BEAM_Y,
        slitX: 0,
        slitY: BEAM_Y,
        endX: 0,
        endY: BEAM_Y,
        endZ: 2.5,
        bounceVx: 0,
        bounceVy: 0,
        bounceVz: 0,
        hit: null,
        detectorTriggered: false,
        color: new THREE.Color(0xffffff),
        radius: 1,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.flightMesh.setMatrixAt(i, this.dummy.matrix);
      this.flightMesh.setColorAt(i, this.tempColor.setHex(0xffffff));
    }

    for (let i = 0; i < MAX_SCINTILLATIONS; i++) {
      this.scints.push({
        active: false,
        age: 0,
        duration: 0.35,
        x: 0,
        y: BEAM_Y,
        z: 2.5,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.scintMesh.setMatrixAt(i, this.dummy.matrix);
      this.scintMesh.setColorAt(i, this.tempColor.setHex(0xffffff));
    }

    this.root.add(this.flightMesh, this.scintMesh);
  }

  clear(): void {
    for (let i = 0; i < MAX_FLIGHT_PARTICLES; i++) {
      this.flights[i].active = false;
      this.flights[i].hit = null;
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.flightMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < MAX_SCINTILLATIONS; i++) {
      this.scints[i].active = false;
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.scintMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.flightMesh.instanceMatrix.needsUpdate = true;
    this.scintMesh.instanceMatrix.needsUpdate = true;
  }

  spawnBallisticParticle(
    hit: SampledHit,
    screenHalfWidthM: number,
    screenZ: number,
    visualSlitHalfSep: number,
    baseColor: RgbColor,
    colorByTag: boolean,
    isMacro: boolean,
  ): void {
    const slot = this.flights[this.nextFlight];
    this.nextFlight = (this.nextFlight + 1) % MAX_FLIGHT_PARTICLES;

    const c = tagDisplayColor(hit.tag, baseColor, colorByTag);
    slot.active = true;
    slot.age = 0;
    slot.duration = isMacro ? 0.54 : 0.36;
    slot.blocked = Boolean(hit.blocked);
    slot.startX = (Math.random() - 0.5) * 0.08;
    slot.startY = BEAM_Y + (Math.random() - 0.5) * 0.08;
    slot.hit = hit;
    slot.detectorTriggered = false;
    slot.radius = isMacro ? 0.76 : 0.54;
    slot.color.setRGB(c.r, c.g, c.b);

    const screenY = BEAM_Y + hit.yNorm * (SCREEN_WORLD_H * 0.48);

    if (hit.blocked) {
      const bx = Math.max(
        -0.72,
        Math.min(0.72, ((hit.hitBarrierXM ?? 0) / Math.max(1e-6, screenHalfWidthM)) * 0.9),
      );
      slot.slitX = bx;
      slot.slitY = screenY;
      slot.endX = bx;
      slot.endY = screenY;
      slot.endZ = Z_SLIT - 0.08;
      slot.bounceVx = (Math.random() - 0.5) * 1.6;
      slot.bounceVy = -0.6 - Math.random() * 1.0;
      slot.bounceVz = -1.4 - Math.random() * 1.0;
      slot.color.setHex(0xcbd5e1);
    } else {
      const slitSign = hit.slitIndex === 0 ? -1 : 1;
      slot.slitX = slitSign * visualSlitHalfSep;
      slot.slitY = BEAM_Y + hit.yNorm * 0.35;
      slot.endX = Math.max(-1, Math.min(1, hit.xM / screenHalfWidthM)) * (SCREEN_WORLD_W * 0.5);
      slot.endY = screenY;
      slot.endZ = screenZ - 0.032;
    }
  }

  spawnScintillation(
    hit: SampledHit,
    screenHalfWidthM: number,
    screenZ: number,
    baseColor: RgbColor,
    colorByTag: boolean,
  ): void {
    if (hit.blocked) return;
    const slot = this.scints[this.nextScint];
    this.nextScint = (this.nextScint + 1) % MAX_SCINTILLATIONS;

    const c = tagDisplayColor(hit.tag, baseColor, colorByTag);
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.36;
    slot.x = Math.max(-1, Math.min(1, hit.xM / screenHalfWidthM)) * (SCREEN_WORLD_W * 0.5);
    slot.y = BEAM_Y + hit.yNorm * (SCREEN_WORLD_H * 0.48);
    slot.z = screenZ - 0.035;
    slot.color.setRGB(Math.min(1, c.r + 0.3), Math.min(1, c.g + 0.3), Math.min(1, c.b + 0.3));
  }

  /**
   * Spawns a crisp visual flash ring right at Slit 1 or Slit 2 when a which-way detector clicks!
   */
  spawnDetectorSpark(slitIndex: 0 | 1, visualSlitHalfSep: number): void {
    const slot = this.scints[this.nextScint];
    this.nextScint = (this.nextScint + 1) % MAX_SCINTILLATIONS;
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.28;
    slot.x = (slitIndex === 0 ? -1 : 1) * visualSlitHalfSep;
    slot.y = BEAM_Y;
    slot.z = Z_DETECTOR;
    slot.color.setHex(slitIndex === 0 ? 0x22d3ee : 0xf59e0b);
  }

  update(
    dt: number,
    onLand: (hit: SampledHit) => void,
    onDetectorPass: (hit: SampledHit) => void,
  ): void {
    let flightDirty = false;
    let scintDirty = false;

    for (let i = 0; i < MAX_FLIGHT_PARTICLES; i++) {
      const f = this.flights[i];
      if (!f.active) continue;
      flightDirty = true;
      f.age += dt;

      if (f.blocked) {
        const hitTime = f.duration * 0.45;
        if (f.age <= hitTime) {
          const t = f.age / hitTime;
          this.dummy.position.set(
            f.startX + (f.slitX - f.startX) * t,
            f.startY + (f.slitY - f.startY) * t,
            Z_SRC + (Z_SLIT - 0.08 - Z_SRC) * t,
          );
          this.dummy.scale.setScalar(f.radius);
        } else {
          const tb = f.age - hitTime;
          if (tb > 0.35) {
            f.active = false;
            this.dummy.scale.setScalar(0);
          } else {
            const fade = Math.max(0, 1 - tb / 0.35);
            this.dummy.position.set(
              f.slitX + f.bounceVx * tb,
              Math.max(0.05, f.slitY + f.bounceVy * tb - 2.4 * tb * tb),
              Z_SLIT - 0.08 + f.bounceVz * tb,
            );
            this.dummy.scale.setScalar(f.radius * fade);
          }
        }
        this.dummy.updateMatrix();
        this.flightMesh.setMatrixAt(i, this.dummy.matrix);
        this.flightMesh.setColorAt(i, f.color);
        continue;
      }

      const u = f.age / f.duration;
      if (u >= 1) {
        f.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.flightMesh.setMatrixAt(i, this.dummy.matrix);
        if (f.hit) {
          onLand(f.hit);
          f.hit = null;
        }
        continue;
      }

      const zTotal = f.endZ - Z_SRC;
      const slitFrac = (Z_SLIT - Z_SRC) / zTotal;
      let x: number;
      let y: number;
      let z: number;
      if (u < slitFrac) {
        const t = u / slitFrac;
        x = f.startX + (f.slitX - f.startX) * t;
        y = f.startY + (f.slitY - f.startY) * t;
        z = Z_SRC + (Z_SLIT - Z_SRC) * t;
      } else {
        const t = (u - slitFrac) / Math.max(1e-4, 1 - slitFrac);
        x = f.slitX + (f.endX - f.slitX) * t;
        y = f.slitY + (f.endY - f.slitY) * t;
        z = Z_SLIT + (f.endZ - Z_SLIT) * t;
      }

      if (!f.detectorTriggered && z >= Z_DETECTOR && f.hit) {
        f.detectorTriggered = true;
        onDetectorPass(f.hit);
      }

      this.dummy.position.set(x, y, z);
      this.dummy.scale.setScalar(f.radius);
      this.dummy.updateMatrix();
      this.flightMesh.setMatrixAt(i, this.dummy.matrix);
      this.flightMesh.setColorAt(i, f.color);
    }

    for (let i = 0; i < MAX_SCINTILLATIONS; i++) {
      const s = this.scints[i];
      if (!s.active) continue;
      scintDirty = true;
      s.age += dt;
      const u = s.age / s.duration;
      if (u >= 1) {
        s.active = false;
        this.dummy.scale.setScalar(0);
      } else {
        const scale = 0.5 + u * 2.1;
        this.dummy.position.set(s.x, s.y, s.z);
        this.dummy.rotation.set(0, Math.PI, 0);
        this.dummy.scale.setScalar(scale * (1 - u));
      }
      this.dummy.updateMatrix();
      this.scintMesh.setMatrixAt(i, this.dummy.matrix);
      this.scintMesh.setColorAt(i, s.color);
    }

    if (flightDirty) {
      this.flightMesh.instanceMatrix.needsUpdate = true;
      if (this.flightMesh.instanceColor) this.flightMesh.instanceColor.needsUpdate = true;
    }
    if (scintDirty) {
      this.scintMesh.instanceMatrix.needsUpdate = true;
      if (this.scintMesh.instanceColor) this.scintMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.flightMesh.geometry.dispose();
    (this.flightMesh.material as THREE.Material).dispose();
    this.scintMesh.geometry.dispose();
    (this.scintMesh.material as THREE.Material).dispose();
  }
}
