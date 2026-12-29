import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { InteractiveKind, InteractiveMeta } from './apparatusTypes';
import { Z_SCREEN_MAX, Z_SCREEN_MIN } from './materials';

export interface SceneInteractionCallbacks {
  onClickEquipment: (kind: InteractiveKind, clientX: number, clientY: number) => void;
  onEmptyCanvasClick?: () => void;
  onDragScreenZ: (newScreenZ: number, clientX: number, clientY: number) => void;
  onDragScreenEnd: () => void;
  onHoverChange: (meta: InteractiveMeta | null, clientX: number, clientY: number) => void;
}

/**
 * Direct 3D mouse/touch interaction with laboratory hardware:
 * - Click shutters to open/close Slit 1 or Slit 2 immediately
 * - Click Source, Slit Stage, or Detector modules to open compact contextual popovers right beside them
 * - Drag the observation screen carriage smoothly along the graduated Z rail
 */
export class SceneInteractionController {
  private readonly dom: HTMLElement;
  private readonly camera: THREE.Camera;
  private readonly controls: OrbitControls;
  private readonly getPickTargets: () => THREE.Object3D[];
  private readonly callbacks: SceneInteractionCallbacks;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
  private readonly hitPoint = new THREE.Vector3();

  private isDraggingScreen = false;
  private dragOffsetZ = 0;
  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownInCanvas = false;
  private pointerDownMeta: InteractiveMeta | null = null;
  private currentHover: InteractiveMeta | null = null;

  constructor(
    dom: HTMLElement,
    camera: THREE.Camera,
    controls: OrbitControls,
    getPickTargets: () => THREE.Object3D[],
    callbacks: SceneInteractionCallbacks,
  ) {
    this.dom = dom;
    this.camera = camera;
    this.controls = controls;
    this.getPickTargets = getPickTargets;
    this.callbacks = callbacks;

    this.dom.addEventListener('pointermove', this.onPointerMove);
    this.dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  private updateNdc(e: PointerEvent): void {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickInteractive(e: PointerEvent): { meta: InteractiveMeta; point: THREE.Vector3 } | null {
    this.updateNdc(e);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.getPickTargets(), true);
    for (const h of hits) {
      if (!h.object.visible) continue;
      let curr: THREE.Object3D | null = h.object;
      while (curr) {
        if (!curr.visible) break;
        if (curr.userData?.interactive) {
          return { meta: curr.userData.interactive as InteractiveMeta, point: h.point };
        }
        curr = curr.parent;
      }
    }
    return null;
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.isDraggingScreen) {
      this.updateNdc(e);
      this.raycaster.setFromCamera(this.ndc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.hitPoint)) {
        const clampedZ = Math.max(Z_SCREEN_MIN, Math.min(Z_SCREEN_MAX, this.hitPoint.z + this.dragOffsetZ));
        this.callbacks.onDragScreenZ(clampedZ, e.clientX, e.clientY);
      }
      return;
    }

    const picked = this.pickInteractive(e);
    const nextMeta = picked ? picked.meta : null;
    this.dom.style.cursor = nextMeta
      ? nextMeta.kind === 'screen_carriage'
        ? 'ew-resize'
        : 'pointer'
      : 'grab';

    if (
      nextMeta?.kind !== this.currentHover?.kind ||
      nextMeta?.tooltipKey !== this.currentHover?.tooltipKey ||
      nextMeta !== null
    ) {
      this.currentHover = nextMeta;
      this.callbacks.onHoverChange(nextMeta, e.clientX, e.clientY);
    }
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerDownInCanvas = true;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    const picked = this.pickInteractive(e);
    this.pointerDownMeta = picked ? picked.meta : null;

    if (picked && picked.meta.kind === 'screen_carriage') {
      this.isDraggingScreen = true;
      this.controls.enabled = false;
      this.dom.style.cursor = 'grabbing';
      this.dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), picked.point);
      this.dragOffsetZ = 0;
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (this.isDraggingScreen) {
      this.isDraggingScreen = false;
      this.controls.enabled = true;
      this.dom.style.cursor = 'grab';
      this.pointerDownMeta = null;
      this.callbacks.onDragScreenEnd();
      return;
    }

    if (this.pointerDownMeta) {
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist < 7) {
        this.callbacks.onClickEquipment(this.pointerDownMeta.kind, e.clientX, e.clientY);
      }
      this.pointerDownMeta = null;
      this.pointerDownInCanvas = false;
      return;
    }

    if (this.pointerDownInCanvas) {
      this.pointerDownInCanvas = false;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist < 7) {
        this.callbacks.onEmptyCanvasClick?.();
      }
    }
  };

  dispose(): void {
    this.dom.removeEventListener('pointermove', this.onPointerMove);
    this.dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
  }
}
