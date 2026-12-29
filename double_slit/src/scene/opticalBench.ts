import * as THREE from 'three';
import { rgbToHex } from '../physics/constants';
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
  createPrecisionRotaryMount,
  createRailRider,
} from './hardware';
import {
  BEAM_Y,
  type LabMaterialKit,
  Z_ANALYZER,
  Z_COLLIMATOR,
  Z_DETECTOR,
  Z_SLIT,
  Z_SRC,
  createMiniReadoutTexture,
} from './materials';

/**
 * Museum-grade 3D Optical Laser Bench apparatus (Photons):
 * - Chamfered DPSS laser head with cooling fins, live OLED wavelength readout ("532 nm"), power cable & brass emitter nozzle
 * - Motorized 6-slot Neutral-Density (ND) single-photon filter wheel on optical post
 * - Machined collimating lens tube with AR-coated bi-convex glass
 * - Precision machined steel double-slit translation stage with gleaming slit-edge highlights, turned brass micrometer head,
 *   and twin sliding shutters riding on stainless guide rods
 * - Authentic black-anodized 360° Vernier rotary Half-Wave Plate flip-mounts (HWP1, HWP2) & Quantum Eraser Polarizer
 */
export class OpticalBenchApparatus implements LabApparatus {
  readonly kind = 'photons' as const;
  readonly root = new THREE.Group();

  private readonly sharedMats: Set<THREE.Material>;
  private readonly laserApertureMat: THREE.MeshStandardMaterial;
  private readonly slitGlow1Mat: THREE.MeshBasicMaterial;
  private readonly slitGlow2Mat: THREE.MeshBasicMaterial;
  private readonly oledReadout: ReturnType<typeof createMiniReadoutTexture>;
  private lastOledNm = -1;

  // Motorized ND attenuator wheel
  private readonly ndFlipPivot = new THREE.Group();
  private readonly ndWheelRotor = new THREE.Group();

  // Dynamic double-slit stage
  private readonly leftWall: THREE.Mesh;
  private readonly rightWall: THREE.Mesh;
  private readonly centerSeptum: THREE.Mesh;
  private readonly slitGlow1: THREE.Mesh;
  private readonly slitGlow2: THREE.Mesh;
  private readonly micrometerDrum: THREE.Group;
  private readonly shutter1Group = new THREE.Group();
  private readonly shutter2Group = new THREE.Group();
  private readonly shutter1LedMat: THREE.MeshStandardMaterial;
  private readonly shutter2LedMat: THREE.MeshStandardMaterial;

  // Authentic flip-mounted HWP1 & HWP2 rotary mounts
  private readonly hwp1FlipPivot = new THREE.Group();
  private readonly hwp2FlipPivot = new THREE.Group();
  private readonly hwp1Rotor: THREE.Group;
  private readonly hwp2Rotor: THREE.Group;
  private readonly hwp1MountWrap = new THREE.Group();
  private readonly hwp2MountWrap = new THREE.Group();
  private readonly hwp1LedMat: THREE.MeshStandardMaterial;
  private readonly hwp2LedMat: THREE.MeshStandardMaterial;

  // Quantum Eraser polarizing analyzer flip-mount
  private readonly analyzerFlipPivot = new THREE.Group();
  private readonly analyzerRotor: THREE.Group;
  private readonly analyzerLedMat: THREE.MeshStandardMaterial;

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
      kit.cableMat,
      kit.glassLensMat,
      kit.waveplateGlassMat,
      kit.shutterBladeMat,
      kit.vernierRingMat,
    ]);

    // 1. Tunable DPSS Laser Source on Rail Rider at Z_SRC
    const laserGroup = new THREE.Group();
    laserGroup.position.set(0, 0, Z_SRC - 0.52);

    laserGroup.add(createRailRider(kit, 0.92, 1.24));

    for (const dz of [-0.34, 0.34]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.058, BEAM_Y - 0.34, 18),
        kit.chromePostMat,
      );
      post.position.set(0, 0.16 + (BEAM_Y - 0.34) * 0.5, dz);
      post.castShadow = true;
      laserGroup.add(post);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.1, 18), kit.anodizedDarkMat);
      collar.position.set(0, 0.22, dz);
      laserGroup.add(collar);
    }

    // Beveled extruded aluminum laser head housing
    const bodyShape = new THREE.Shape();
    const bw = 0.34;
    const bh = 0.24;
    const ch = 0.045;
    bodyShape.moveTo(-bw + ch, -bh);
    bodyShape.lineTo(bw - ch, -bh);
    bodyShape.lineTo(bw, -bh + ch);
    bodyShape.lineTo(bw, bh - ch);
    bodyShape.lineTo(bw - ch, bh);
    bodyShape.lineTo(-bw + ch, bh);
    bodyShape.lineTo(-bw, bh - ch);
    bodyShape.lineTo(-bw, -bh + ch);
    bodyShape.closePath();

    const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.12,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    bodyGeom.translate(0, 0, -0.56);
    const laserBody = new THREE.Mesh(bodyGeom, kit.anodizedCharcoalMat);
    laserBody.position.set(0, BEAM_Y, 0);
    laserBody.castShadow = true;
    laserGroup.add(laserBody);

    // Brushed aluminum faceplate & rear panel
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.4, 0.04), kit.machinedAlumMat);
    frontPlate.position.set(0, BEAM_Y, 0.57);
    laserGroup.add(frontPlate);

    // Cooling heatsink fins along top
    for (let i = 0; i < 10; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.055, 0.036), kit.anodizedDarkMat);
      fin.position.set(0, BEAM_Y + 0.265, -0.46 + i * 0.1);
      laserGroup.add(fin);
    }

    // Dynamic OLED wavelength readout panel on the right flank (facing default camera!)
    this.oledReadout = createMiniReadoutTexture('532 nm');
    const oledMat = new THREE.MeshBasicMaterial({ map: this.oledReadout.texture });
    const oledPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), oledMat);
    oledPlane.rotation.y = Math.PI / 2;
    oledPlane.position.set(bw + 0.024, BEAM_Y, 0.04);
    laserGroup.add(oledPlane);

    // Brass precision optical output collimator nozzle
    const nozzleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.12, 24), kit.machinedAlumMat);
    nozzleBase.rotation.x = Math.PI / 2;
    nozzleBase.position.set(0, BEAM_Y, 0.64);
    laserGroup.add(nozzleBase);

    const nozzleTip = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.108, 0.15, 24), kit.knurledBrassMat);
    nozzleTip.rotation.x = Math.PI / 2;
    nozzleTip.position.set(0, BEAM_Y, 0.76);
    laserGroup.add(nozzleTip);

    this.laserApertureMat = new THREE.MeshStandardMaterial({
      color: 0x22ff66,
      emissive: 0x22ff66,
      emissiveIntensity: 3.4,
      roughness: 0.15,
    });
    const apertureGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.03, 20), this.laserApertureMat);
    apertureGlow.rotation.x = Math.PI / 2;
    apertureGlow.position.set(0, BEAM_Y, 0.84);
    laserGroup.add(apertureGlow);

    // Braided power cable curving off rear of laser onto breadboard
    const powerCable = createFlexCable(
      kit,
      [
        new THREE.Vector3(0, BEAM_Y - 0.05, -0.58),
        new THREE.Vector3(-0.18, BEAM_Y - 0.28, -0.95),
        new THREE.Vector3(-0.62, 0.12, -1.05),
        new THREE.Vector3(-1.35, 0.03, -1.25),
      ],
      0.026,
    );
    laserGroup.add(powerCable);

    tagInteractive(laserGroup, { kind: 'source', tooltipKey: 'tipSource' });
    this.root.add(laserGroup);

    // 2. Motorized 6-Slot Neutral-Density Single-Photon Attenuator Wheel
    const ndPost = createOpticalPost(kit, BEAM_Y - 0.34, 0.036);
    ndPost.position.set(-0.68, 0, Z_SRC + 0.56);
    this.root.add(ndPost);

    this.ndFlipPivot.position.set(-0.68, BEAM_Y - 0.34, Z_SRC + 0.56);
    const ndArm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.055), kit.anodizedCharcoalMat);
    ndArm.position.set(0.26, 0.14, 0);
    ndArm.rotation.z = 0.48;
    this.ndFlipPivot.add(ndArm);

    this.ndWheelRotor.position.set(0.68, 0.34, 0);
    const ndDiscRing = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.032, 14, 32), kit.anodizedCharcoalMat);
    this.ndWheelRotor.add(ndDiscRing);
    const ndGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.72,
      envMap: kit.envMap,
    });
    const ndGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.018, 24), ndGlassMat);
    ndGlass.rotation.x = Math.PI / 2;
    this.ndWheelRotor.add(ndGlass);
    this.ndFlipPivot.add(this.ndWheelRotor);
    this.root.add(this.ndFlipPivot);

    // 3. Machined Collimating Lens Tube on Rail Rider at Z_COLLIMATOR
    const collGroup = new THREE.Group();
    collGroup.position.set(0, 0, Z_COLLIMATOR);
    collGroup.add(createRailRider(kit, 0.74, 0.36));

    const collPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, BEAM_Y - 0.52, 18),
      kit.chromePostMat,
    );
    collPost.position.y = 0.16 + (BEAM_Y - 0.52) * 0.5;
    collGroup.add(collPost);

    const lensBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.41, 0.41, 0.18, 36, 1, true),
      kit.anodizedCharcoalMat,
    );
    lensBarrel.rotation.x = Math.PI / 2;
    lensBarrel.position.y = BEAM_Y;
    collGroup.add(lensBarrel);

    for (const dz of [-0.09, 0.09]) {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.028, 12, 36), kit.machinedAlumMat);
      bezel.position.set(0, BEAM_Y, dz);
      collGroup.add(bezel);
    }
    const collLens = new THREE.Mesh(new THREE.SphereGeometry(0.37, 32, 20), kit.glassLensMat);
    collLens.scale.set(1, 1, 0.22);
    collLens.position.y = BEAM_Y;
    collGroup.add(collLens);
    this.root.add(collGroup);

    // 4. Precision Machined Double-Slit Micrometer Stage at Z_SLIT
    const slitMount = new THREE.Group();
    slitMount.position.set(0, 0, Z_SLIT);

    // Heavy rail carrier + machined baseplate
    slitMount.add(createRailRider(kit, 1.48, 0.52));

    const frameH = 1.22;
    const frameBottomY = BEAM_Y - frameH * 0.5;

    // Brushed aluminum precision gantry pillars with hex socket cap screws
    for (const sx of [-0.94, 0.94]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, BEAM_Y + frameH * 0.5 - 0.14, 0.18),
        kit.machinedAlumMat,
      );
      pillar.position.set(sx, 0.14 + (BEAM_Y + frameH * 0.5 - 0.14) * 0.5, 0);
      pillar.castShadow = true;
      slitMount.add(pillar);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.34), kit.anodizedCharcoalMat);
      foot.position.set(sx, 0.16, 0);
      slitMount.add(foot);
      const b = createHexBolt(kit, 0.02, 0.03);
      b.position.set(sx, 0.21, 0.11);
      slitMount.add(b);
    }

    const topRail = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.11, 0.18), kit.anodizedCharcoalMat);
    topRail.position.set(0, BEAM_Y + frameH * 0.5 + 0.04, 0);
    topRail.castShadow = true;
    slitMount.add(topRail);

    const botRail = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.1, 0.18), kit.anodizedCharcoalMat);
    botRail.position.set(0, frameBottomY - 0.04, 0);
    slitMount.add(botRail);

    // Turned brass micrometer head mounted cleanly on right gantry pillar (facing camera!)
    this.micrometerDrum = createMicrometerHead(kit);
    this.micrometerDrum.position.set(1.0, BEAM_Y, 0);
    tagInteractive(this.micrometerDrum, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    slitMount.add(this.micrometerDrum);

    // Machined brushed-steel aperture mask plates (lighter metallic contrast so slits read crisply!)
    const plateGeom = new THREE.BoxGeometry(1, frameH, 0.046);
    this.leftWall = new THREE.Mesh(plateGeom, kit.anodizedCharcoalMat);
    this.leftWall.position.y = BEAM_Y;
    this.leftWall.castShadow = true;
    tagInteractive(this.leftWall, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    slitMount.add(this.leftWall);

    this.rightWall = new THREE.Mesh(plateGeom, kit.anodizedCharcoalMat);
    this.rightWall.position.y = BEAM_Y;
    this.rightWall.castShadow = true;
    tagInteractive(this.rightWall, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    slitMount.add(this.rightWall);

    this.centerSeptum = new THREE.Mesh(plateGeom, kit.machinedAlumMat);
    this.centerSeptum.position.y = BEAM_Y;
    this.centerSeptum.castShadow = true;
    tagInteractive(this.centerSeptum, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    slitMount.add(this.centerSeptum);

    // Subtle luminous light-edge ribbons glowing inside the open slits!
    this.slitGlow1Mat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.slitGlow2Mat = this.slitGlow1Mat.clone();

    const glowGeom = new THREE.PlaneGeometry(1, frameH * 0.76);
    this.slitGlow1 = new THREE.Mesh(glowGeom, this.slitGlow1Mat);
    this.slitGlow1.position.set(-0.24, BEAM_Y, 0.028);
    slitMount.add(this.slitGlow1);

    this.slitGlow2 = new THREE.Mesh(glowGeom, this.slitGlow2Mat);
    this.slitGlow2.position.set(0.24, BEAM_Y, 0.028);
    slitMount.add(this.slitGlow2);

    // Twin vertical stainless shutter guide rods mounted above the top bar
    for (const gx of [-0.52, -0.08, 0.08, 0.52]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.78, 12), kit.chromePostMat);
      rod.position.set(gx, BEAM_Y + frameH * 0.5 + 0.44, -0.055);
      slitMount.add(rod);
    }

    // Clickable machined sliding shutters with subtle jewel status LEDs
    this.shutter1LedMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.2,
    });
    this.shutter2LedMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 2.2,
    });

    const buildShutter = (group: THREE.Group, ledMat: THREE.MeshStandardMaterial, kind: 'shutter1' | 'shutter2') => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.94, 0.026), kit.shutterBladeMat);
      blade.castShadow = true;
      group.add(blade);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.06), kit.anodizedDarkMat);
      collar.position.set(0, 0.48, 0.01);
      group.add(collar);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.12, 16), kit.knurledBrassMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(0, 0.56, 0.03);
      group.add(handle);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), ledMat);
      led.position.set(0, 0.48, 0.05);
      group.add(led);
      tagInteractive(group, { kind, tooltipKey: kind === 'shutter1' ? 'tipShutter1' : 'tipShutter2' });
    };

    buildShutter(this.shutter1Group, this.shutter1LedMat, 'shutter1');
    buildShutter(this.shutter2Group, this.shutter2LedMat, 'shutter2');
    this.shutter1Group.position.set(-0.24, BEAM_Y + 0.96, -0.055);
    this.shutter2Group.position.set(0.24, BEAM_Y + 0.96, -0.055);
    slitMount.add(this.shutter1Group, this.shutter2Group);
    this.root.add(slitMount);

    // 5. Authentic Precision Rotary Flip-Mounts for HWP1 & HWP2 at Z_DETECTOR
    this.hwp1LedMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.9,
    });
    this.hwp2LedMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
    });

    const buildHwpFlipMount = (
      flipPivot: THREE.Group,
      mountWrap: THREE.Group,
      ledMat: THREE.MeshStandardMaterial,
      sideSign: -1 | 1,
      kind: 'detector1' | 'detector2',
    ): THREE.Group => {
      const postX = sideSign * 1.05;
      const post = createOpticalPost(kit, BEAM_Y - 0.14, 0.036);
      post.position.set(postX, 0, Z_DETECTOR);
      this.root.add(post);

      // Motorized flip-mount hinge block atop the optical post
      const hingeBlock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), kit.anodizedCharcoalMat);
      hingeBlock.position.set(postX, BEAM_Y - 0.1, Z_DETECTOR);
      this.root.add(hingeBlock);

      flipPivot.position.set(postX, BEAM_Y, Z_DETECTOR);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.044, 0.042), kit.machinedAlumMat);
      arm.position.set(-sideSign * 0.4, 0, 0);
      flipPivot.add(arm);

      const { group: rotary, rotor } = createPrecisionRotaryMount(kit, 0.21, ledMat, false);
      mountWrap.add(rotary);
      mountWrap.position.set(-sideSign * 0.8, 0, 0);
      flipPivot.add(mountWrap);

      tagInteractive(flipPivot, { kind, tooltipKey: kind === 'detector1' ? 'tipHwp1' : 'tipHwp2' });
      this.root.add(flipPivot);
      return rotor;
    };

    this.hwp1Rotor = buildHwpFlipMount(
      this.hwp1FlipPivot,
      this.hwp1MountWrap,
      this.hwp1LedMat,
      -1,
      'detector1',
    );
    this.hwp2Rotor = buildHwpFlipMount(
      this.hwp2FlipPivot,
      this.hwp2MountWrap,
      this.hwp2LedMat,
      1,
      'detector2',
    );

    // 6. Authentic Precision Polarizing Quantum Eraser Flip-Mount on FAR side (-X) at Z_ANALYZER
    // Mounted on the far side so it never blocks the hero 3/4 view when retracted!
    const anPost = createOpticalPost(kit, BEAM_Y - 0.14, 0.04);
    anPost.position.set(-1.18, 0, Z_ANALYZER);
    this.root.add(anPost);

    const anHinge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), kit.anodizedCharcoalMat);
    anHinge.position.set(-1.18, BEAM_Y - 0.1, Z_ANALYZER);
    this.root.add(anHinge);

    this.analyzerLedMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0xa855f7,
      emissiveIntensity: 0.9,
    });
    this.analyzerFlipPivot.position.set(-1.18, BEAM_Y, Z_ANALYZER);
    const anArm = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.052, 0.046), kit.machinedAlumMat);
    anArm.position.set(0.59, 0, 0);
    this.analyzerFlipPivot.add(anArm);

    const { group: anRotary, rotor: anRotor } = createPrecisionRotaryMount(
      kit,
      0.46,
      this.analyzerLedMat,
      true,
    );
    anRotary.position.set(1.18, 0, 0);
    this.analyzerFlipPivot.add(anRotary);
    this.analyzerRotor = anRotor;
    tagInteractive(this.analyzerFlipPivot, { kind: 'analyzer', tooltipKey: 'tipAnalyzer' });
    this.root.add(this.analyzerFlipPivot);
  }

  triggerDetectorFlash(tag: HitTag): void {
    if (tag === 'slit1') this.flash1 = 1.0;
    else if (tag === 'slit2') this.flash2 = 1.0;
  }

  syncFromState(
    config: ExperimentConfig,
    solution: FieldSolution,
    metrics: ApparatusVisualMetrics,
    dt: number,
  ): void {
    const smooth = 1 - Math.exp(-dt * 11);

    const sc = solution.kinematics.spectralColor;
    this.laserApertureMat.color.setRGB(sc.r, sc.g, sc.b);
    this.laserApertureMat.emissive.setRGB(sc.r, sc.g, sc.b);

    const nmRound = Math.round(config.wavelengthNm);
    if (nmRound !== this.lastOledNm) {
      this.lastOledNm = nmRound;
      this.oledReadout.update('DPSS LASER', `${nmRound} nm`, rgbToHex(sc));
    }

    // ND attenuator wheel swings cleanly sideways out of the beam in Wave/Classical
    const ndTargetY = config.model === 'quantum' ? 0 : -1.55;
    this.ndFlipPivot.rotation.y += (ndTargetY - this.ndFlipPivot.rotation.y) * smooth;

    // Resize machined double-slit aperture plates cleanly
    const halfFrame = 0.87;
    const sep = metrics.visualSlitHalfSep;
    const halfW = metrics.visualSlitWidth * 0.5;
    const slit1Left = Math.max(-halfFrame + 0.03, -sep - halfW);
    const slit1Right = Math.min(-0.015, -sep + halfW);
    const slit2Left = Math.max(0.015, sep - halfW);
    const slit2Right = Math.min(halfFrame - 0.03, sep + halfW);

    const leftWidth = Math.max(0.03, slit1Left - -halfFrame);
    this.leftWall.scale.x = leftWidth;
    this.leftWall.position.x = -halfFrame + leftWidth * 0.5;

    const rightWidth = Math.max(0.03, halfFrame - slit2Right);
    this.rightWall.scale.x = rightWidth;
    this.rightWall.position.x = halfFrame - rightWidth * 0.5;

    const centerWidth = Math.max(0.025, slit2Left - slit1Right);
    this.centerSeptum.scale.x = centerWidth;
    this.centerSeptum.position.x = 0.5 * (slit1Right + slit2Left);

    // Luminous light-edge slits glow when beam illuminates open slits
    const showSlitLight = config.model !== 'classical';
    this.slitGlow1.visible = showSlitLight && config.slit1Open;
    this.slitGlow2.visible = showSlitLight && config.slit2Open;
    this.slitGlow1.position.x = -sep;
    this.slitGlow2.position.x = +sep;
    this.slitGlow1.scale.x = Math.max(0.028, slit1Right - slit1Left);
    this.slitGlow2.scale.x = Math.max(0.028, slit2Right - slit2Left);
    this.slitGlow1Mat.color.setRGB(sc.r, sc.g, sc.b);
    this.slitGlow2Mat.color.setRGB(sc.r, sc.g, sc.b);

    // Rotate micrometer thimble proportionally to slit separation
    this.micrometerDrum.rotation.x = sep * 22;

    // Sliding shutters
    const s1TargetY = config.slit1Open ? BEAM_Y + 0.96 : BEAM_Y;
    const s2TargetY = config.slit2Open ? BEAM_Y + 0.96 : BEAM_Y;
    this.shutter1Group.position.x = -sep;
    this.shutter2Group.position.x = +sep;
    this.shutter1Group.position.y += (s1TargetY - this.shutter1Group.position.y) * smooth;
    this.shutter2Group.position.y += (s2TargetY - this.shutter2Group.position.y) * smooth;
    this.shutter1LedMat.emissive.setHex(config.slit1Open ? 0x22d3ee : 0xf43f5e);
    this.shutter1LedMat.color.setHex(config.slit1Open ? 0x22d3ee : 0xf43f5e);
    this.shutter2LedMat.emissive.setHex(config.slit2Open ? 0xf59e0b : 0xf43f5e);
    this.shutter2LedMat.color.setHex(config.slit2Open ? 0xf59e0b : 0xf43f5e);

    // HWP1 & HWP2 flip cleanly DOWN beside their posts below the beam when inactive (Thorlabs MFF101 style!),
    // leaving a 100% unobstructed view of the glowing interference waves!
    const det = config.photonDetector;
    this.hwp1MountWrap.position.x = 1.05 - sep;
    this.hwp2MountWrap.position.x = -(1.05 - sep);

    const hwp1TargetZ = det.hwp1Active ? 0 : -1.42;
    const hwp2TargetZ = det.hwp2Active ? 0 : 1.42;
    this.hwp1FlipPivot.rotation.z += (hwp1TargetZ - this.hwp1FlipPivot.rotation.z) * smooth;
    this.hwp2FlipPivot.rotation.z += (hwp2TargetZ - this.hwp2FlipPivot.rotation.z) * smooth;

    const th1Rad = (det.hwp1AngleDeg * Math.PI) / 180;
    const th2Rad = (det.hwp2AngleDeg * Math.PI) / 180;
    this.hwp1Rotor.rotation.z += (th1Rad - this.hwp1Rotor.rotation.z) * smooth;
    this.hwp2Rotor.rotation.z += (th2Rad - this.hwp2Rotor.rotation.z) * smooth;

    // Quantum Eraser polarizer swings cleanly back on the far side when inactive
    const anTargetY = det.analyzerActive ? 0 : -1.52;
    this.analyzerFlipPivot.rotation.y += (anTargetY - this.analyzerFlipPivot.rotation.y) * smooth;
    const phiRad = (det.analyzerAngleDeg * Math.PI) / 180;
    this.analyzerRotor.rotation.z += (phiRad - this.analyzerRotor.rotation.z) * smooth;

    // Subtle status halo glow & detector click flashes
    this.flash1 = Math.max(0, this.flash1 - dt * 5.0);
    this.flash2 = Math.max(0, this.flash2 - dt * 5.0);
    this.hwp1LedMat.emissiveIntensity = (det.hwp1Active ? 1.4 : 0.15) + this.flash1 * 4.0;
    this.hwp2LedMat.emissiveIntensity = (det.hwp2Active ? 1.4 : 0.15) + this.flash2 * 4.0;
    this.analyzerLedMat.emissiveIntensity = det.analyzerActive ? 2.0 : 0.15;
  }

  dispose(): void {
    this.oledReadout.texture.dispose();
    disposeGroup(this.root, this.sharedMats);
  }
}
