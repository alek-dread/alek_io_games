import * as THREE from 'three';
import type { ExperimentConfig, FieldSolution, HitTag } from '../types';
import {
  type ApparatusVisualMetrics,
  type LabApparatus,
  disposeGroup,
  tagInteractive,
} from './apparatusTypes';
import {
  createFlexCable,
  createHexBolt,
  createMicrometerHead,
  createOpticalPost,
  createRailRider,
} from './hardware';
import { BEAM_Y, type LabMaterialKit, Z_DETECTOR, Z_SLIT, Z_SRC, createMiniReadoutTexture } from './materials';

/**
 * Museum-grade 3D Macroscopic Ballistic Bench apparatus:
 * - Machined aluminum mechanical pellet launcher with clear glass feed hopper (with metallic spheres inside!),
 *   brass regulator collar, anodized collimator barrel & velocity readout
 * - Thick chamfered brushed-steel double-slit baffle with micrometer screw, stainless guide rods & steel shutter gates
 * - Authentic anodized U-frame optical break-beam photogates mounted cleanly on optical posts behind Slit 1 & Slit 2
 */
export class ClassicalBenchApparatus implements LabApparatus {
  readonly kind = 'macro' as const;
  readonly root = new THREE.Group();

  private readonly sharedMats: Set<THREE.Material>;
  private readonly oledReadout: ReturnType<typeof createMiniReadoutTexture>;
  private lastVel = -1;

  private readonly leftWall: THREE.Mesh;
  private readonly rightWall: THREE.Mesh;
  private readonly centerSeptum: THREE.Mesh;
  private readonly micrometerDrum: THREE.Group;
  private readonly shutter1Group = new THREE.Group();
  private readonly shutter2Group = new THREE.Group();
  private readonly shutter1LedMat: THREE.MeshStandardMaterial;
  private readonly shutter2LedMat: THREE.MeshStandardMaterial;

  private readonly gate1Group = new THREE.Group();
  private readonly gate2Group = new THREE.Group();
  private readonly gate1Beam: THREE.Mesh;
  private readonly gate2Beam: THREE.Mesh;
  private readonly gate1BeamMat: THREE.MeshBasicMaterial;
  private readonly gate2BeamMat: THREE.MeshBasicMaterial;
  private readonly gate1LedMat: THREE.MeshStandardMaterial;
  private readonly gate2LedMat: THREE.MeshStandardMaterial;

  private flash1 = 0;
  private flash2 = 0;

  constructor(kit: LabMaterialKit) {
    this.sharedMats = new Set([
      kit.anodizedDarkMat,
      kit.anodizedCharcoalMat,
      kit.machinedAlumMat,
      kit.brushedSteelMat,
      kit.chromePostMat,
      kit.brassMat,
      kit.knurledBrassMat,
      kit.copperMat,
      kit.cableMat,
      kit.vacuumGlassMat,
      kit.shutterBladeMat,
    ]);

    // 1. Precision Mechanical Pellet Launcher at Z_SRC
    const launcher = new THREE.Group();
    launcher.position.set(0, 0, Z_SRC - 0.45);
    launcher.add(createRailRider(kit, 0.96, 1.24));

    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, BEAM_Y - 0.28, 0.72),
      kit.anodizedCharcoalMat,
    );
    pedestal.position.y = 0.16 + (BEAM_Y - 0.28) * 0.5;
    pedestal.castShadow = true;
    launcher.add(pedestal);

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.44, 0.96), kit.machinedAlumMat);
    receiver.position.y = BEAM_Y;
    receiver.castShadow = true;
    launcher.add(receiver);

    // Clear glass feed hopper with visible gleaming steel micro-pellets inside!
    const hopperNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.14, 18), kit.brassMat);
    hopperNeck.position.set(0, BEAM_Y + 0.27, -0.14);
    launcher.add(hopperNeck);

    const hopperGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.11, 0.36, 22, 1, true),
      kit.vacuumGlassMat,
    );
    hopperGlass.position.set(0, BEAM_Y + 0.5, -0.14);
    launcher.add(hopperGlass);

    const hopperRim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.02, 10, 24), kit.anodizedDarkMat);
    hopperRim.rotation.x = Math.PI / 2;
    hopperRim.position.set(0, BEAM_Y + 0.68, -0.14);
    launcher.add(hopperRim);

    // Small cluster of visible metallic spheres resting inside the hopper
    const pelletGeom = new THREE.SphereGeometry(0.036, 10, 8);
    for (let p = 0; p < 14; p++) {
      const a = p * 1.9;
      const r = (p % 3) * 0.055;
      const sphere = new THREE.Mesh(pelletGeom, kit.chromePostMat);
      sphere.position.set(
        Math.cos(a) * r,
        BEAM_Y + 0.38 + Math.floor(p / 5) * 0.06,
        -0.14 + Math.sin(a) * r,
      );
      launcher.add(sphere);
    }

    // Velocity readout on right flank of launcher
    this.oledReadout = createMiniReadoutTexture('10 m/s', '#f59e0b');
    const oledMat = new THREE.MeshBasicMaterial({ map: this.oledReadout.texture });
    const oledPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.21), oledMat);
    oledPlane.rotation.y = Math.PI / 2;
    oledPlane.position.set(0.295, BEAM_Y, 0.06);
    launcher.add(oledPlane);

    // Anodized collimator barrel with knurled brass muzzle ring
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.58, 24), kit.anodizedDarkMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, BEAM_Y, 0.72);
    launcher.add(barrel);

    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.08, 24), kit.knurledBrassMat);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, BEAM_Y, 1.0);
    launcher.add(muzzle);

    // Pneumatic hose curving off the rear
    launcher.add(
      createFlexCable(
        kit,
        [
          new THREE.Vector3(0, BEAM_Y - 0.08, -0.48),
          new THREE.Vector3(-0.25, BEAM_Y - 0.32, -0.88),
          new THREE.Vector3(-0.78, 0.1, -0.96),
          new THREE.Vector3(-1.45, 0.03, -1.15),
        ],
        0.028,
      ),
    );

    tagInteractive(launcher, { kind: 'source', tooltipKey: 'tipSource' });
    this.root.add(launcher);

    // 2. Heavy Machined Steel Double-Slit Baffle at Z_SLIT
    const baffle = new THREE.Group();
    baffle.position.set(0, 0, Z_SLIT);
    baffle.add(createRailRider(kit, 1.62, 0.58));

    const frameH = 1.26;
    for (const sx of [-0.96, 0.96]) {
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, BEAM_Y + frameH * 0.5 - 0.14, 0.24),
        kit.brushedSteelMat,
      );
      col.position.set(sx, 0.14 + (BEAM_Y + frameH * 0.5 - 0.14) * 0.5, 0);
      col.castShadow = true;
      baffle.add(col);
      const b = createHexBolt(kit, 0.024, 0.03);
      b.position.set(sx, BEAM_Y + frameH * 0.5 + 0.12, 0);
      baffle.add(b);
    }

    const header = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.12, 0.24), kit.anodizedCharcoalMat);
    header.position.set(0, BEAM_Y + frameH * 0.5 + 0.05, 0);
    baffle.add(header);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.12, 0.24), kit.anodizedCharcoalMat);
    sill.position.set(0, BEAM_Y - frameH * 0.5 - 0.05, 0);
    baffle.add(sill);

    this.micrometerDrum = createMicrometerHead(kit);
    this.micrometerDrum.position.set(1.04, BEAM_Y, 0);
    tagInteractive(this.micrometerDrum, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    baffle.add(this.micrometerDrum);

    const plateGeom = new THREE.BoxGeometry(1, frameH, 0.11);
    this.leftWall = new THREE.Mesh(plateGeom, kit.machinedAlumMat);
    this.leftWall.position.y = BEAM_Y;
    this.leftWall.castShadow = true;
    tagInteractive(this.leftWall, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    baffle.add(this.leftWall);

    this.rightWall = new THREE.Mesh(plateGeom, kit.machinedAlumMat);
    this.rightWall.position.y = BEAM_Y;
    this.rightWall.castShadow = true;
    tagInteractive(this.rightWall, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    baffle.add(this.rightWall);

    this.centerSeptum = new THREE.Mesh(plateGeom, kit.brushedSteelMat);
    this.centerSeptum.position.y = BEAM_Y;
    this.centerSeptum.castShadow = true;
    tagInteractive(this.centerSeptum, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    baffle.add(this.centerSeptum);

    // Clickable steel sliding shutters
    this.shutter1LedMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.0,
    });
    this.shutter2LedMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.0,
    });

    const buildGateShutter = (
      group: THREE.Group,
      ledMat: THREE.MeshStandardMaterial,
      kind: 'shutter1' | 'shutter2',
    ) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.96, 0.045), kit.shutterBladeMat);
      plate.castShadow = true;
      group.add(plate);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.08), kit.anodizedDarkMat);
      bar.position.set(0, 0.49, 0.02);
      group.add(bar);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.14, 16), kit.knurledBrassMat);
      knob.rotation.z = Math.PI / 2;
      knob.position.set(0, 0.57, 0.04);
      group.add(knob);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), ledMat);
      led.position.set(0, 0.49, 0.07);
      group.add(led);
      tagInteractive(group, { kind, tooltipKey: kind === 'shutter1' ? 'tipShutter1' : 'tipShutter2' });
    };

    buildGateShutter(this.shutter1Group, this.shutter1LedMat, 'shutter1');
    buildGateShutter(this.shutter2Group, this.shutter2LedMat, 'shutter2');
    this.shutter1Group.position.set(-0.28, BEAM_Y + 0.98, -0.095);
    this.shutter2Group.position.set(0.28, BEAM_Y + 0.98, -0.095);
    baffle.add(this.shutter1Group, this.shutter2Group);
    this.root.add(baffle);

    // 3. Industrial Anodized U-Frame Optical Break-Beam Photogates at Z_DETECTOR
    this.gate1BeamMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.gate2BeamMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.gate1LedMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.8,
    });
    this.gate2LedMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
    });

    const buildPhotogate = (
      group: THREE.Group,
      beamMat: THREE.MeshBasicMaterial,
      ledMat: THREE.MeshStandardMaterial,
      sideSign: -1 | 1,
      kind: 'detector1' | 'detector2',
    ): THREE.Mesh => {
      // Grounded optical post supporting the lower sensor housing
      const post = createOpticalPost(kit, BEAM_Y - 0.56, 0.032);
      post.position.set(0, -BEAM_Y, 0);
      group.add(post);

      // U-shaped anodized aluminum sensor frame (side spine + upper/lower optics heads)
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.18, 0.1), kit.anodizedCharcoalMat);
      spine.position.set(sideSign * 0.13, 0, 0);
      group.add(spine);

      const topHead = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.13), kit.anodizedDarkMat);
      topHead.position.set(sideSign * 0.05, 0.56, 0);
      group.add(topHead);

      const botHead = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.13), kit.anodizedDarkMat);
      botHead.position.set(sideSign * 0.05, -0.56, 0);
      group.add(botHead);

      const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), ledMat);
      led.position.set(sideSign * 0.05, 0.62, 0.05);
      group.add(led);

      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.04, 12), beamMat);
      group.add(beam);

      tagInteractive(group, { kind, tooltipKey: kind === 'detector1' ? 'tipPhotogate1' : 'tipPhotogate2' });
      this.root.add(group);
      return beam;
    };

    this.gate1Beam = buildPhotogate(this.gate1Group, this.gate1BeamMat, this.gate1LedMat, -1, 'detector1');
    this.gate2Beam = buildPhotogate(this.gate2Group, this.gate2BeamMat, this.gate2LedMat, 1, 'detector2');
    this.gate1Group.position.set(-0.28, BEAM_Y, Z_DETECTOR);
    this.gate2Group.position.set(0.28, BEAM_Y, Z_DETECTOR);
  }

  triggerDetectorFlash(tag: HitTag): void {
    if (tag === 'slit1') this.flash1 = 1.0;
    else if (tag === 'slit2') this.flash2 = 1.0;
  }

  syncFromState(
    config: ExperimentConfig,
    _solution: FieldSolution,
    metrics: ApparatusVisualMetrics,
    dt: number,
  ): void {
    const smooth = 1 - Math.exp(-dt * 11);

    const vRound = Math.round(config.particleVelocityMps);
    if (vRound !== this.lastVel) {
      this.lastVel = vRound;
      this.oledReadout.update('BALLISTIC', `${vRound} m/s`, '#f59e0b');
    }

    const halfFrame = 0.88;
    const sep = metrics.visualSlitHalfSep;
    const halfW = metrics.visualSlitWidth * 0.5;
    const slit1Left = Math.max(-halfFrame + 0.03, -sep - halfW);
    const slit1Right = Math.min(-0.02, -sep + halfW);
    const slit2Left = Math.max(0.02, sep - halfW);
    const slit2Right = Math.min(halfFrame - 0.03, sep + halfW);

    const thickScale = Math.max(0.55, Math.min(2.1, (config.barrierThicknessM * 1e3) / 4.0));

    const leftWidth = Math.max(0.03, slit1Left - -halfFrame);
    this.leftWall.scale.set(leftWidth, 1, thickScale);
    this.leftWall.position.x = -halfFrame + leftWidth * 0.5;

    const rightWidth = Math.max(0.03, halfFrame - slit2Right);
    this.rightWall.scale.set(rightWidth, 1, thickScale);
    this.rightWall.position.x = halfFrame - rightWidth * 0.5;

    const centerWidth = Math.max(0.03, slit2Left - slit1Right);
    this.centerSeptum.scale.set(centerWidth, 1, thickScale);
    this.centerSeptum.position.x = 0.5 * (slit1Right + slit2Left);

    this.micrometerDrum.rotation.x = sep * 20;

    const s1Y = config.slit1Open ? BEAM_Y + 0.98 : BEAM_Y;
    const s2Y = config.slit2Open ? BEAM_Y + 0.98 : BEAM_Y;
    this.shutter1Group.position.x = -sep;
    this.shutter2Group.position.x = +sep;
    this.shutter1Group.position.y += (s1Y - this.shutter1Group.position.y) * smooth;
    this.shutter2Group.position.y += (s2Y - this.shutter2Group.position.y) * smooth;
    this.shutter1LedMat.emissive.setHex(config.slit1Open ? 0x22d3ee : 0xf43f5e);
    this.shutter2LedMat.emissive.setHex(config.slit2Open ? 0xf59e0b : 0xf43f5e);

    this.gate1Group.position.x = -sep;
    this.gate2Group.position.x = +sep;
    this.flash1 = Math.max(0, this.flash1 - dt * 6.0);
    this.flash2 = Math.max(0, this.flash2 - dt * 6.0);

    const g1On = config.macroDetector.photogate1Active;
    const g2On = config.macroDetector.photogate2Active;
    this.gate1Beam.visible = g1On;
    this.gate2Beam.visible = g2On;
    this.gate1BeamMat.opacity = g1On ? Math.min(1, 0.55 + this.flash1 * 0.45) : 0;
    this.gate2BeamMat.opacity = g2On ? Math.min(1, 0.55 + this.flash2 * 0.45) : 0;
    this.gate1LedMat.emissiveIntensity = g1On ? 1.4 + this.flash1 * 3.5 : 0.12;
    this.gate2LedMat.emissiveIntensity = g2On ? 1.4 + this.flash2 * 3.5 : 0.12;
  }

  dispose(): void {
    this.oledReadout.texture.dispose();
    disposeGroup(this.root, this.sharedMats);
  }
}
