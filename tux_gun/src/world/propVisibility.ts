import * as THREE from 'three';
import type { QualityPreset } from '../types';

export interface PropPlacement {
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

interface Bucket {
  near: InstanceList;
  far?: InstanceList;
  bounds: THREE.Sphere[];
  placements: PropPlacement[];
  grass: boolean;
  detailed: Uint8Array;
}

// Keep instance buffers fixed in size. Only rewrite a slot when its source
// changes, so an idle camera doesn't trigger matrix or color uploads.
class InstanceList {
  private sources: Int32Array;
  private count = 0;
  private dirty = false;

  constructor(readonly mesh: THREE.InstancedMesh, capacity: number) {
    this.sources = new Int32Array(capacity).fill(-1);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (mesh.instanceColor) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  }

  push(index: number, placement: PropPlacement): void {
    const slot = this.count++;
    if (this.sources[slot] === index) return;
    this.sources[slot] = index;
    this.mesh.setMatrixAt(slot, placement.matrix);
    if (this.mesh.instanceColor) this.mesh.setColorAt(slot, placement.color ?? WHITE);
    this.dirty = true;
  }

  finish(): void {
    this.mesh.visible = this.count > 0;
    this.mesh.count = this.count;
    if (this.dirty && this.count > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
    this.count = 0;
    this.dirty = false;
  }
}

const WHITE = new THREE.Color();
const DETAIL_RANGE = { potato: 5, low: 7, medium: 9, high: 10 };

export class PropVisibility {
  private readonly buckets: Bucket[] = [];
  private readonly clip = new THREE.Matrix4();
  private readonly view = new THREE.Frustum();
  private readonly padded = new THREE.Sphere();

  register(
    near: THREE.InstancedMesh,
    far: THREE.InstancedMesh | undefined,
    placements: PropPlacement[],
    grass: boolean
  ): void {
    const geometry = near.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = placements.map(({ matrix }) =>
      geometry.boundingBox!.clone().applyMatrix4(matrix).getBoundingSphere(new THREE.Sphere())
    );
    this.buckets.push({
      near: new InstanceList(near, placements.length),
      far: far ? new InstanceList(far, placements.length) : undefined,
      bounds, placements, grass, detailed: new Uint8Array(placements.length),
    });
  }

  prepareView = (camera: THREE.PerspectiveCamera, quality: QualityPreset): void => {
    if (!this.buckets.length) return;
    camera.updateWorldMatrix(true, false);
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.view.setFromProjectionMatrix(this.clip);
    const zoom = Math.max(1, camera.projectionMatrix.elements[5] * 0.8);
    const range = DETAIL_RANGE[quality] * zoom;
    const grassRangeSq = (range * 7) ** 2;
    for (const { near, far, bounds, placements, grass, detailed } of this.buckets) {
      for (let i = 0; i < bounds.length; i++) {
        const sphere = bounds[i];
        const distSq = sphere.center.distanceToSquared(camera.position);
        if (grass && distSq > grassRangeSq) continue;
        // Pad for wind and off-screen objects that may cast into view.
        this.padded.copy(sphere);
        this.padded.radius += near.mesh.castShadow ? sphere.radius * 2.5 + 2 : 0.5;
        if (!this.view.intersectsSphere(this.padded)) continue;

        // Projected size with hysteresis. Preserve silhouettes at all ranges.
        const switchAt = Math.max(grass ? 1.6 : 3, sphere.radius) * range * (detailed[i] ? 1.12 : 1);
        if (far && distSq > switchAt * switchAt) {
          detailed[i] = 0;
          far.push(i, placements[i]);
        } else {
          detailed[i] = 1;
          near.push(i, placements[i]);
        }
      }
      near.finish();
      far?.finish();
    }
  };
}
