import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { ExperimentConfig, FieldSolution, SampledHit, SourceKind, TagFilter } from '../types';
import {
  type InteractiveKind,
  type InteractiveMeta,
  type LabApparatus,
  computeVisualSlitMetrics,
  tagInteractive,
  zToScreenDistance,
} from './apparatusTypes';
import { ClassicalBenchApparatus } from './classicalBench';
import { ElectronChamberApparatus } from './electronChamber';
import { createRailRider } from './hardware';
import { SceneInteractionController } from './interaction';
import {
  BEAM_Y,
  type LabMaterialKit,
  SCREEN_WORLD_H,
  SCREEN_WORLD_W,
  Z_DETECTOR,
  Z_SLIT,
  Z_SRC,
  createLabMaterialKit,
} from './materials';
import { OpticalBenchApparatus } from './opticalBench';
import { Particles3DManager } from './particles3d';
import { DetectorScreenTexture } from './screenTexture';
import { createIncidentBeamMaterial, createWavefieldMaterial } from './shaders';

export type CameraPresetId = 'overview' | 'slits' | 'screen' | 'top' | 'source';

export interface ProjectedPin {
  id: 'source' | 'slits' | 'detector' | 'screen';
  x: number;
  y: number;
  visible: boolean;
}

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

// Centered full-bench hero framing showing Source (with OLED) -> Slits -> Detectors -> Hooded Screen!
const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  overview: {
    pos: new THREE.Vector3(8.5, 3.85, -1.75),
    target: new THREE.Vector3(0.0, 0.88, -0.35),
  },
  slits: {
    pos: new THREE.Vector3(2.55, 1.85, -1.75),
    target: new THREE.Vector3(0.0, 1.15, -0.35),
  },
  screen: {
    pos: new THREE.Vector3(0.35, 1.38, 0.45),
    target: new THREE.Vector3(0.0, 1.14, 3.6),
  },
  top: {
    pos: new THREE.Vector3(0.02, 9.2, 0.25),
    target: new THREE.Vector3(0.0, 0.55, 0.35),
  },
  source: {
    pos: new THREE.Vector3(3.8, 2.15, -5.2),
    target: new THREE.Vector3(0.0, 1.12, -1.1),
  },
};

export interface LabSceneCallbacks {
  onEquipmentClick: (kind: InteractiveKind, clientX: number, clientY: number) => void;
  onEmptyCanvasClick?: () => void;
  onScreenDistanceDrag: (newDistanceM: number, clientX: number, clientY: number) => void;
  onScreenDistanceDragEnd: () => void;
  onHoverTooltip: (meta: InteractiveMeta | null, x: number, y: number) => void;
  onBallisticParticleLand: (hit: SampledHit) => void;
}

/**
 * Full-bleed museum-grade Three.js Laboratory Viewport:
 * - Architectural physics-lab lighting, procedural PMREM reflections, and subtle optical UnrealBloomPass
 * - Machined optical breadboard table with pneumatic isolation legs & laser-etched aluminum dovetail rail
 * - Seamless switching between Optical Bench, UHV Electron Chamber, and Macro Ballistic Bench
 * - Crossed volumetric incident beam + high-res silky Huygens-Fresnel 3D wavefield
 * - Hooded draggable observation screen carriage with high-res phosphor hit/irradiance texture
 * - 3D-to-2D anchor projection for clean subtle on-equipment interactive pins
 */
export class LabScene {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly kit: LabMaterialKit;
  private readonly callbacks: LabSceneCallbacks;

  private readonly apparatuses: Record<SourceKind, LabApparatus>;
  private activeSource: SourceKind = 'photons';

  // Grounded optical table environment group (for complete GPU disposal)
  private readonly benchEnvGroup = new THREE.Group();

  // Hooded observation screen carriage
  private readonly screenCarriage = new THREE.Group();
  private readonly screenTexture: DetectorScreenTexture;
  private readonly screenMat: THREE.MeshBasicMaterial;
  private readonly screenLight: THREE.PointLight;
  private readonly sourceLight: THREE.PointLight;
  private lastScreenSolution: FieldSolution | null = null;
  private lastScreenMode: 'wave' | 'discrete' | null = null;

  // Dual-plane volumetric incident beam + silky high-res interference wavefield
  private readonly wavefieldMesh: THREE.Mesh;
  private readonly wavefieldMat: THREE.ShaderMaterial;
  private readonly incidentBeamGroup = new THREE.Group();
  private readonly incidentBeamMat: THREE.ShaderMaterial;

  private readonly particles3d: Particles3DManager;
  private readonly interaction: SceneInteractionController;

  private cameraPreset: CameraPresetId = 'overview';
  private camLerpActive = false;
  private camTargetPos = new THREE.Vector3();
  private camTargetLook = new THREE.Vector3();

  private showWavefield = true;
  private colorByTag = true;
  private wavepacketPulsePhase = 0;
  private currentScreenZ = 3.2;
  private currentHalfWidthM = 0.04;
  private currentVisualSlitHalfSep = 0.22;

  private readonly projVec = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: LabSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const initW = container.clientWidth || 1280;
    const initH = container.clientHeight || 720;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(initW, initH);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090f1c);
    this.scene.fog = new THREE.FogExp2(0x090f1c, 0.026);

    this.camera = new THREE.PerspectiveCamera(40, initW / initH, 0.08, 80);
    this.camera.position.copy(CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.target.copy(CAMERA_PRESETS.overview.target);
    this.controls.addEventListener('start', () => {
      this.camLerpActive = false;
    });

    // Subtle, museum-grade half-res selective optical bloom (4x faster + silkier halo!)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, initW * 0.5), Math.max(1, initH * 0.5)),
      0.34,
      0.48,
      0.72,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.kit = createLabMaterialKit(this.renderer);
    this.scene.environment = this.kit.envMap;

    // Architectural studio lighting (warm overhead key + cool lab window fill + subtle rim)
    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 1.15);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.9);
    keyLight.position.set(5.5, 9.2, -3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -6.5;
    keyLight.shadow.camera.right = 6.5;
    keyLight.shadow.camera.top = 6.5;
    keyLight.shadow.camera.bottom = -6.5;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const coolFill = new THREE.DirectionalLight(0x7dd3fc, 0.95);
    coolFill.position.set(-6.0, 5.0, 4.0);
    this.scene.add(coolFill);

    const backRim = new THREE.DirectionalLight(0xe2e8f0, 0.65);
    backRim.position.set(0, 4.0, 7.5);
    this.scene.add(backRim);

    this.sourceLight = new THREE.PointLight(0x22ff66, 2.2, 6.2, 1.8);
    this.sourceLight.position.set(0, BEAM_Y, Z_SRC + 0.35);
    this.scene.add(this.sourceLight);

    this.screenLight = new THREE.PointLight(0x22ff66, 1.35, 4.8, 1.8);
    this.screenLight.position.set(0, BEAM_Y, 3.0);
    this.scene.add(this.screenLight);

    // Build grounded Newport-style optical table & graduated rail
    this.buildBenchEnvironment();
    this.scene.add(this.benchEnvGroup);

    // Build all three precision laboratory apparatuses
    this.apparatuses = {
      photons: new OpticalBenchApparatus(this.kit),
      electrons: new ElectronChamberApparatus(this.kit),
      macro: new ClassicalBenchApparatus(this.kit),
    };
    for (const key of ['photons', 'electrons', 'macro'] as SourceKind[]) {
      this.apparatuses[key].root.visible = key === this.activeSource;
      this.scene.add(this.apparatuses[key].root);
    }

    // Build hooded draggable Observation Screen carriage
    this.screenTexture = new DetectorScreenTexture();
    this.screenMat = new THREE.MeshBasicMaterial({
      map: this.screenTexture.texture,
      toneMapped: false,
    });
    this.buildScreenCarriage();
    this.scene.add(this.screenCarriage);

    // Build silky high-resolution 3D interference wavefield (slits -> screen)
    this.wavefieldMat = createWavefieldMaterial();
    const wfGeom = new THREE.PlaneGeometry(1, 1, 136, 96);
    wfGeom.rotateX(-Math.PI / 2);
    const uvAttr = wfGeom.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setY(i, 1 - uvAttr.getY(i));
    }
    this.wavefieldMesh = new THREE.Mesh(wfGeom, this.wavefieldMat);
    this.wavefieldMesh.position.set(0, BEAM_Y, 1.0);
    this.wavefieldMesh.renderOrder = 3;
    this.scene.add(this.wavefieldMesh);

    // Build crossed dual-plane volumetric incident beam (source -> slits)
    this.incidentBeamMat = createIncidentBeamMaterial();
    const incLen = Z_SLIT - Z_SRC;
    const makeBeamRibbon = (rotateZ: number) => {
      const g = new THREE.PlaneGeometry(0.46, incLen, 1, 1);
      g.rotateX(-Math.PI / 2);
      const u = g.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i));
      if (rotateZ !== 0) g.rotateZ(rotateZ);
      return new THREE.Mesh(g, this.incidentBeamMat);
    };
    this.incidentBeamGroup.add(makeBeamRibbon(0), makeBeamRibbon(Math.PI / 2));
    this.incidentBeamGroup.position.set(0, BEAM_Y, 0.5 * (Z_SRC + Z_SLIT));
    this.incidentBeamGroup.renderOrder = 2;
    this.scene.add(this.incidentBeamGroup);

    // Build 3D instanced particles & scintillations
    this.particles3d = new Particles3DManager();
    this.scene.add(this.particles3d.root);

    // Wire direct 3D raycast interaction
    this.interaction = new SceneInteractionController(
      this.renderer.domElement,
      this.camera,
      this.controls,
      () => [this.apparatuses[this.activeSource].root, this.screenCarriage],
      {
        onClickEquipment: (kind, cx, cy) => this.callbacks.onEquipmentClick(kind, cx, cy),
        onEmptyCanvasClick: () => this.callbacks.onEmptyCanvasClick?.(),
        onDragScreenZ: (newZ, cx, cy) => {
          const newL = zToScreenDistance(this.activeSource, newZ);
          this.callbacks.onScreenDistanceDrag(newL, cx, cy);
        },
        onDragScreenEnd: () => this.callbacks.onScreenDistanceDragEnd(),
        onHoverChange: (meta, x, y) => this.callbacks.onHoverTooltip(meta, x, y),
      },
    );

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private buildBenchEnvironment(): void {
    const env = this.benchEnvGroup;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), this.kit.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.2;
    floor.receiveShadow = true;
    env.add(floor);

    // Newport-style honeycomb optical table slab (top surface strictly at y = 0)
    const tableW = 4.9;
    const tableL = 11.2;
    const slabH = 0.32;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(tableW, slabH, tableL), this.kit.breadboardMat);
    slab.position.set(0, -slabH * 0.5, 0.15);
    slab.receiveShadow = true;
    env.add(slab);

    // Machined brushed-steel side apron & subtle brass corner bumpers
    const apronFront = new THREE.Mesh(new THREE.BoxGeometry(tableW + 0.08, 0.24, 0.06), this.kit.tableEdgeMat);
    apronFront.position.set(0, -0.15, 0.15 + tableL * 0.5);
    const apronBack = apronFront.clone();
    apronBack.position.z = 0.15 - tableL * 0.5;
    const apronLeft = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, tableL + 0.08), this.kit.tableEdgeMat);
    apronLeft.position.set(-tableW * 0.5, -0.15, 0.15);
    const apronRight = apronLeft.clone();
    apronRight.position.x = tableW * 0.5;
    env.add(apronFront, apronBack, apronLeft, apronRight);

    // Pneumatic vibration-isolation legs with chrome air-spring bellows collars
    for (const lx of [-1.95, 1.95]) {
      for (const lz of [-4.4, 4.7]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 1.88, 22), this.kit.anodizedDarkMat);
        leg.position.set(lx, -0.32 - 0.94, lz);
        env.add(leg);
        for (const cy of [-0.46, -0.62]) {
          const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 22), this.kit.brushedSteelMat);
          collar.position.set(lx, cy, lz);
          env.add(collar);
        }
      }
    }

    // Precision graduated extruded-aluminum optical rail bolted down the table centerline
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.076, 9.8), this.kit.railMat);
    rail.position.set(0, 0.038, 0.15);
    rail.receiveShadow = true;
    env.add(rail);

    // Machined rail end-stops at both ends
    for (const ez of [-4.76, 5.06]) {
      const stop = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.11, 0.12), this.kit.anodizedCharcoalMat);
      stop.position.set(0, 0.055, ez);
      env.add(stop);
    }
  }

  private buildScreenCarriage(): void {
    // Precision draggable optical rail rider with knurled brass lock knobs
    this.screenCarriage.add(createRailRider(this.kit, 1.18, 0.58));

    // Twin chrome support posts with anodized collars
    for (const px of [-0.88, 0.88]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, BEAM_Y - 0.44, 18),
        this.kit.chromePostMat,
      );
      post.position.set(px, 0.16 + (BEAM_Y - 0.44) * 0.5, 0.04);
      this.screenCarriage.add(post);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 18), this.kit.anodizedDarkMat);
      collar.position.set(px, 0.22, 0.04);
      this.screenCarriage.add(collar);
    }

    // Chamfered scientific detector chassis
    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(SCREEN_WORLD_W + 0.18, SCREEN_WORLD_H + 0.18, 0.11),
      this.kit.anodizedCharcoalMat,
    );
    bezel.position.set(0, BEAM_Y, 0.05);
    bezel.castShadow = true;
    this.screenCarriage.add(bezel);

    // Optical stray-light baffle hood (top & side visors framing the glowing detector face!)
    const hoodDepth = 0.26;
    const topVisor = new THREE.Mesh(
      new THREE.BoxGeometry(SCREEN_WORLD_W + 0.18, 0.045, hoodDepth),
      this.kit.anodizedDarkMat,
    );
    topVisor.position.set(0, BEAM_Y + SCREEN_WORLD_H * 0.5 + 0.075, -hoodDepth * 0.5 + 0.02);
    this.screenCarriage.add(topVisor);

    for (const sx of [-1, 1]) {
      const sideVisor = new THREE.Mesh(
        new THREE.BoxGeometry(0.045, SCREEN_WORLD_H + 0.18, hoodDepth * 0.8),
        this.kit.anodizedDarkMat,
      );
      sideVisor.position.set(
        sx * (SCREEN_WORLD_W * 0.5 + 0.075),
        BEAM_Y,
        -hoodDepth * 0.4 + 0.02,
      );
      this.screenCarriage.add(sideVisor);
    }

    // Brushed aluminum accent trim along bottom & top edges
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(SCREEN_WORLD_W + 0.2, 0.032, 0.12),
      this.kit.machinedAlumMat,
    );
    trim.position.set(0, BEAM_Y - SCREEN_WORLD_H * 0.5 - 0.085, 0.05);
    this.screenCarriage.add(trim);

    // Active front luminescent detector screen surface (facing -Z toward the slits)
    const screenPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN_WORLD_W, SCREEN_WORLD_H),
      this.screenMat,
    );
    screenPlane.position.set(0, BEAM_Y, -0.01);
    screenPlane.rotation.y = Math.PI;
    this.screenCarriage.add(screenPlane);

    // Rear diagnostic preview mirror so the pattern stays readable from behind the bench
    const rearPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(SCREEN_WORLD_W * 0.94, SCREEN_WORLD_H * 0.94),
      this.screenMat,
    );
    rearPlane.position.set(0, BEAM_Y, 0.112);
    this.screenCarriage.add(rearPlane);

    tagInteractive(this.screenCarriage, {
      kind: 'screen_carriage',
      tooltipKey: 'tipScreenCarriage',
    });
  }

  /**
   * Projects key 3D hardware anchor points into viewport pixel coordinates
   * for subtle, non-intrusive floating 3D labels / click affordances.
   */
  getProjectedPins(): ProjectedPin[] {
    const w = this.container.clientWidth || 1280;
    const h = this.container.clientHeight || 720;

    const project = (id: ProjectedPin['id'], wx: number, wy: number, wz: number): ProjectedPin => {
      this.projVec.set(wx, wy, wz).project(this.camera);
      const visible =
        this.projVec.z >= -1 &&
        this.projVec.z <= 1 &&
        this.projVec.x >= -0.96 &&
        this.projVec.x <= 0.96 &&
        this.projVec.y >= -0.92 &&
        this.projVec.y <= 0.92;
      return {
        id,
        x: (this.projVec.x * 0.5 + 0.5) * w,
        y: (-this.projVec.y * 0.5 + 0.5) * h,
        visible,
      };
    };

    const isElec = this.activeSource === 'electrons';
    return [
      project('source', 0, BEAM_Y + 0.62, Z_SRC - 0.35),
      project('slits', 0, isElec ? BEAM_Y + 1.24 : BEAM_Y + 1.18, isElec ? Z_SLIT - 0.25 : Z_SLIT),
      project('detector', isElec ? 0.0 : 0.48, isElec ? BEAM_Y + 1.98 : BEAM_Y + 0.68, Z_DETECTOR + 0.08),
      project('screen', 0, BEAM_Y + SCREEN_WORLD_H * 0.5 + 0.34, this.currentScreenZ),
    ];
  }

  setCameraPreset(id: CameraPresetId): void {
    const preset = CAMERA_PRESETS[id];
    if (!preset) return;
    this.cameraPreset = id;
    this.fitCamera();
    this.camTargetPos.copy(preset.pos);
    this.camTargetLook.copy(preset.target);
    if (id === 'screen') {
      this.camTargetPos.set(0.35, 1.38, this.currentScreenZ - 3.35);
      this.camTargetLook.set(0, BEAM_Y, this.currentScreenZ);
    }
    this.camLerpActive = true;
  }

  setDisplayOptions(opts: {
    showWavefield?: boolean;
    colorByTag?: boolean;
    tagFilter?: TagFilter;
    exposure?: number;
  }): void {
    if (opts.showWavefield !== undefined) this.showWavefield = opts.showWavefield;
    if (opts.colorByTag !== undefined) this.colorByTag = opts.colorByTag;
    this.screenTexture.setDisplayOptions({
      colorByTag: opts.colorByTag,
      tagFilter: opts.tagFilter,
      exposure: opts.exposure,
    });
  }

  clearScreen(screenHalfWidthM: number): void {
    this.currentHalfWidthM = screenHalfWidthM;
    this.screenTexture.clear(screenHalfWidthM);
    this.particles3d.clear();
    this.wavepacketPulsePhase = 0;
  }

  visualizeEmittedHit(hit: SampledHit, config: ExperimentConfig, solution: FieldSolution): void {
    const baseColor = solution.kinematics.spectralColor;
    if (config.model === 'classical' || solution.asymptoticGeometricLimit) {
      this.particles3d.spawnBallisticParticle(
        hit,
        config.screenHalfWidthM,
        this.currentScreenZ,
        this.currentVisualSlitHalfSep,
        baseColor,
        this.colorByTag,
        config.source === 'macro',
      );
      return;
    }

    if (!hit.blocked) {
      this.screenTexture.stampHit(hit, true);
      if (!this.screenTexture.accepts(hit)) return;
      this.particles3d.spawnScintillation(
        hit,
        config.screenHalfWidthM,
        this.currentScreenZ,
        baseColor,
        this.colorByTag,
      );
      if (hit.tag === 'slit1' || hit.tag === 'slit2') {
        this.apparatuses[this.activeSource].triggerDetectorFlash(hit.tag);
        this.particles3d.spawnDetectorSpark(
          hit.tag === 'slit1' ? 0 : 1,
          this.currentVisualSlitHalfSep,
        );
      }

    }
  }

  stampHitBatch(hits: ReadonlyArray<SampledHit>, config: ExperimentConfig, solution: FieldSolution): void {
    this.screenTexture.stampBatch(hits);
    const tail = hits.slice(-10);
    for (const h of tail) {
      if (!this.screenTexture.accepts(h)) continue;
      this.particles3d.spawnScintillation(
        h,
        config.screenHalfWidthM,
        this.currentScreenZ,
        solution.kinematics.spectralColor,
        this.colorByTag,
      );
    }
  }

  update(dt: number, elapsed: number, config: ExperimentConfig, solution: FieldSolution, playing: boolean): void {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));

    if (config.source !== this.activeSource) {
      this.apparatuses[this.activeSource].root.visible = false;
      this.activeSource = config.source;
      this.apparatuses[this.activeSource].root.visible = true;
      this.particles3d.clear();
    }

    this.currentHalfWidthM = config.screenHalfWidthM;
    const metrics = computeVisualSlitMetrics(config);
    this.currentVisualSlitHalfSep = metrics.visualSlitHalfSep;

    const smooth = 1 - Math.exp(-clampedDt * 14);
    this.currentScreenZ += (metrics.screenZ - this.currentScreenZ) * smooth;
    this.screenCarriage.position.z = this.currentScreenZ;

    this.apparatuses[this.activeSource].syncFromState(config, solution, metrics, clampedDt, elapsed);

    const sc = solution.kinematics.spectralColor;
    this.sourceLight.color.setRGB(sc.r, sc.g, sc.b);
    this.screenLight.color.setRGB(sc.r, sc.g, sc.b);
    this.screenLight.position.z = this.currentScreenZ - 0.65;
    this.screenLight.intensity = solution.transmissionFactor > 0 ? 1.4 : 0.2;

    const isWaveVis =
      this.showWavefield &&
      config.model !== 'classical' &&
      !solution.asymptoticGeometricLimit &&
      (config.slit1Open || config.slit2Open);

    this.wavefieldMesh.visible = isWaveVis;
    this.incidentBeamGroup.visible =
      this.showWavefield && config.model !== 'classical' && !solution.asymptoticGeometricLimit;

    if (this.incidentBeamGroup.visible) {
      const isQuantum = config.model === 'quantum';
      if (isQuantum && playing) {
        this.wavepacketPulsePhase = (this.wavepacketPulsePhase + clampedDt * 1.15) % 1.0;
      }

      const incU = this.incidentBeamMat.uniforms;
      incU.uTime.value = elapsed;
      incU.uColor.value.setRGB(sc.r, sc.g, sc.b);
      incU.uOpacity.value = isQuantum ? 0.45 : 0.72;
      incU.uPulseMode.value = isQuantum ? 1.0 : 0.0;
      incU.uPulseZ.value = Math.min(1.25, this.wavepacketPulsePhase * 2.5);
    }

    if (isWaveVis) {
      const fieldLen = Math.max(0.5, this.currentScreenZ - Z_SLIT - 0.04);
      this.wavefieldMesh.scale.set(SCREEN_WORLD_W, 1, fieldLen);
      this.wavefieldMesh.position.set(0, BEAM_Y, Z_SLIT + fieldLen * 0.5);

      const expectedFringesAcrossScreen =
        solution.kinematics.expectedFringeSpacingM > 1e-18
          ? (2 * config.screenHalfWidthM) / solution.kinematics.expectedFringeSpacingM
          : 8;
      const clampedFringes = Math.max(2, Math.min(20, expectedFringesAcrossScreen));
      const visualK =
        (clampedFringes * Math.PI * fieldLen) /
        Math.max(0.2, 2 * metrics.visualSlitHalfSep * SCREEN_WORLD_W);

      // Exact signed coherence including Quantum Eraser anti-fringes AND Van Cittert-Zernike reversal lobes
      const signedCoh = solution.effectiveCoherenceSigned;

      const isQuantum = config.model === 'quantum';
      const u = this.wavefieldMat.uniforms;
      u.uTime.value = elapsed;
      u.uColor.value.setRGB(sc.r, sc.g, sc.b);
      u.uSlit1Open.value = config.slit1Open ? 1.0 : 0.0;
      u.uSlit2Open.value = config.slit2Open ? 1.0 : 0.0;
      u.uSlitHalfSep.value = metrics.visualSlitHalfSep;
      u.uSlitWidth.value = metrics.visualSlitWidth;
      u.uFieldLength.value = fieldLen;
      u.uFieldWidth.value = SCREEN_WORLD_W;
      u.uVisualK.value = Math.max(8, Math.min(48, visualK));
      u.uCoherence.value = signedCoh;
      u.uOpacity.value = isQuantum ? 0.65 : 0.92;
      u.uPulseMode.value = isQuantum ? 1.0 : 0.0;
      u.uPulseZ.value = Math.max(-0.1, (this.wavepacketPulsePhase - 0.25) / 0.75);
    }

    this.particles3d.update(
      clampedDt,
      (landedHit) => {
        if (Math.abs(landedHit.xM) > this.currentHalfWidthM) return;
        this.screenTexture.stampHit(landedHit, true);
        this.callbacks.onBallisticParticleLand(landedHit);
        if (!this.screenTexture.accepts(landedHit)) return;
        this.particles3d.spawnScintillation(
          landedHit,
          this.currentHalfWidthM,
          this.currentScreenZ,
          sc,
          this.colorByTag,
        );
      },
      (passedHit) => {
        if (passedHit.tag === 'slit1' || passedHit.tag === 'slit2') {
          this.apparatuses[this.activeSource].triggerDetectorFlash(passedHit.tag);
        }
      },
    );

    const screenMode = config.model === 'wave' ? 'wave' : 'discrete';
    const solutionOrModeChanged =
      solution !== this.lastScreenSolution || screenMode !== this.lastScreenMode;
    if (solutionOrModeChanged) {
      this.lastScreenSolution = solution;
      this.lastScreenMode = screenMode;
      this.screenTexture.markDirty();
    }
    this.screenTexture.update(clampedDt, screenMode, solution, sc, false);

    if (this.camLerpActive) {
      const camSmooth = 1 - Math.exp(-clampedDt * 6.5);
      this.camera.position.lerp(this.camTargetPos, camSmooth);
      this.controls.target.lerp(this.camTargetLook, camSmooth);
      if (
        this.camera.position.distanceTo(this.camTargetPos) < 0.015 &&
        this.controls.target.distanceTo(this.camTargetLook) < 0.015
      ) {
        this.camLerpActive = false;
      }
    }

    this.controls.update();
    this.composer.render();
  }

  private fitCamera(): void {
    // Preserve the horizontal field of view when the viewport gets narrower.
    const aspect = this.cameraPreset === 'overview' || this.cameraPreset === 'top' ? 1.75 : 1.1;
    this.camera.zoom = Math.min(1, this.camera.aspect / aspect);
    this.camera.updateProjectionMatrix();
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.fitCamera();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, w * 0.5), Math.max(1, h * 0.5));
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.interaction.dispose();
    this.controls.dispose();
    this.apparatuses.photons.dispose();
    this.apparatuses.electrons.dispose();
    this.apparatuses.macro.dispose();
    this.particles3d.dispose();
    this.screenTexture.dispose();
    this.screenMat.dispose();
    this.wavefieldMesh.geometry.dispose();
    this.wavefieldMat.dispose();
    this.incidentBeamGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.incidentBeamMat.dispose();
    const disposeMeshesOnly = (grp: THREE.Group) => {
      grp.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    };
    disposeMeshesOnly(this.benchEnvGroup);
    disposeMeshesOnly(this.screenCarriage);
    this.kit.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
