import * as THREE from 'three';
import { wavelengthToRgb } from '../physics/constants';
import type { ExperimentConfig, FieldSolution, HitTag } from '../types';
import {
  type ApparatusVisualMetrics,
  type LabApparatus,
  disposeGroup,
  tagInteractive,
} from './apparatusTypes';
import { createFlexCable, createHexBolt } from './hardware';
import {
  BEAM_Y,
  type LabMaterialKit,
  Z_COLLIMATOR,
  Z_DETECTOR,
  Z_SLIT,
  Z_SRC,
  createMiniReadoutTexture,
} from './materials';

/**
 * Museum-grade 3D Ultra-High-Vacuum (UHV) Electron Diffraction Chamber:
 * - Brushed stainless ConFlat (CF-150) knife-edge bolted flanges with copper gaskets & structural aluminum cradles
 * - Internal stainless optical bench tie-rods rigidly holding gun, Einzel lens (on alumina ceramic standoffs!),
 *   and nanofabricated gold/SiN double-slit carrier (ZERO floating parts!)
 * - Finned turbo-molecular vacuum pump + readable analog UHV ion gauge ("1.2e-9 Torr")
 * - Ribbed alumina porcelain HV feedthrough + braided HV coaxial cable + live voltage OLED readout
 * - Welded side CF viewport with orthogonal Heisenberg Probe Laser & dual upper localized slit fiber probes
 */
export class ElectronChamberApparatus implements LabApparatus {
  readonly kind = 'electrons' as const;
  readonly root = new THREE.Group();

  private readonly sharedMats: Set<THREE.Material>;
  private readonly filamentMat: THREE.MeshStandardMaterial;
  private readonly hvGlowMat: THREE.MeshStandardMaterial;
  private readonly oledReadout: ReturnType<typeof createMiniReadoutTexture>;
  private lastOledV = -1;

  // Dynamic gold/SiN double-slit membrane
  private readonly leftWall: THREE.Mesh;
  private readonly rightWall: THREE.Mesh;
  private readonly centerSeptum: THREE.Mesh;
  private readonly slitGlow1: THREE.Mesh;
  private readonly slitGlow2: THREE.Mesh;
  private readonly shutter1Group = new THREE.Group();
  private readonly shutter2Group = new THREE.Group();
  private readonly shutter1LedMat: THREE.MeshStandardMaterial;
  private readonly shutter2LedMat: THREE.MeshStandardMaterial;

  // Heisenberg probe beams
  private readonly wideProbeBeam: THREE.Mesh;
  private readonly wideProbeMat: THREE.MeshBasicMaterial;
  private readonly probe1Beam: THREE.Mesh;
  private readonly probe2Beam: THREE.Mesh;
  private readonly probe1Mat: THREE.MeshBasicMaterial;
  private readonly probe2Mat: THREE.MeshBasicMaterial;
  private readonly probe1LedMat: THREE.MeshStandardMaterial;
  private readonly probe2LedMat: THREE.MeshStandardMaterial;
  private readonly probe1Group = new THREE.Group();
  private readonly probe2Group = new THREE.Group();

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
      kit.goldFoilMat,
      kit.ceramicMat,
      kit.cableMat,
      kit.vacuumGlassMat,
      kit.shutterBladeMat,
      kit.vacuumGaugeMat,
    ]);

    const chamberRadius = 1.04;
    // Runs strictly from rear ConFlat flange (-3.80) to front ConFlat flange (+1.38):
    // zero glass overhang and guaranteed clearance from observation screen at Z_SCREEN_MIN = 1.45!
    const chamberCenterZ = -1.21;
    const chamberLen = 5.18;

    // 1. Crystal-Clear Borosilicate Glass Vacuum Tube
    const glassTube = new THREE.Mesh(
      new THREE.CylinderGeometry(chamberRadius, chamberRadius, chamberLen, 44, 1, true),
      kit.vacuumGlassMat,
    );
    glassTube.rotation.x = Math.PI / 2;
    glassTube.position.set(0, BEAM_Y, chamberCenterZ);
    glassTube.renderOrder = 6;
    this.root.add(glassTube);

    // 2. Heavy Bolted ConFlat (CF) Stainless Flanges + Copper Gaskets + Table Support Saddles
    for (const fz of [-3.8, -0.8, 1.38]) {
      const flange = new THREE.Mesh(
        new THREE.CylinderGeometry(chamberRadius + 0.14, chamberRadius + 0.14, 0.14, 40, 1, true),
        kit.brushedSteelMat,
      );
      flange.rotation.x = Math.PI / 2;
      flange.position.set(0, BEAM_Y, fz);
      this.root.add(flange);

      for (const dz of [-0.07, 0.07]) {
        const face = new THREE.Mesh(
          new THREE.RingGeometry(chamberRadius - 0.02, chamberRadius + 0.14, 40),
          kit.brushedSteelMat,
        );
        face.position.set(0, BEAM_Y, fz + dz);
        if (dz < 0) face.rotation.y = Math.PI;
        this.root.add(face);
      }

      // Authentic OFHC copper ConFlat knife-edge gasket peeking between flange halves
      const gasket = new THREE.Mesh(
        new THREE.TorusGeometry(chamberRadius + 0.135, 0.012, 8, 40),
        kit.copperMat,
      );
      gasket.position.set(0, BEAM_Y, fz);
      this.root.add(gasket);

      // 12 perimeter stainless hex flange bolts
      for (let b = 0; b < 12; b++) {
        const ang = (b / 12) * Math.PI * 2 + 0.15;
        const bolt = createHexBolt(kit, 0.024, 0.2);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(
          Math.cos(ang) * (chamberRadius + 0.085),
          BEAM_Y + Math.sin(ang) * (chamberRadius + 0.085),
          fz,
        );
        this.root.add(bolt);
      }

      // Machined aluminum U-cradle bolted cleanly to the optical breadboard
      const cradleBase = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.14, 0.34), kit.anodizedCharcoalMat);
      cradleBase.position.set(0, 0.07, fz);
      cradleBase.castShadow = true;
      this.root.add(cradleBase);

      for (const sx of [-0.48, 0.48]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.24), kit.machinedAlumMat);
        strut.position.set(sx, 0.24, fz);
        strut.rotation.z = sx * -0.45;
        this.root.add(strut);
      }
    }

    // 3. Four Internal Stainless Optical-Bench Tie-Rods spanning the entire vacuum chamber!
    // Every internal component mounts directly onto these precision rods (zero floating geometry!)
    const rodR = 0.72;
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const rod = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.02, chamberLen - 0.12, 12),
        kit.chromePostMat,
      );
      rod.rotation.x = Math.PI / 2;
      rod.position.set(Math.cos(ang) * rodR, BEAM_Y + Math.sin(ang) * rodR, chamberCenterZ);
      this.root.add(rod);
    }

    // 4. Finned Turbo-Molecular Vacuum Pump + Analog UHV Ion Gauge on left flank
    const pumpNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.56, 22), kit.brushedSteelMat);
    pumpNeck.rotation.z = Math.PI / 2;
    pumpNeck.position.set(-chamberRadius - 0.26, BEAM_Y - 0.2, -2.35);
    this.root.add(pumpNeck);

    const pumpBody = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.94, 24), kit.anodizedCharcoalMat);
    pumpBody.position.set(-chamberRadius - 0.58, 0.47, -2.35);
    pumpBody.castShadow = true;
    this.root.add(pumpBody);

    for (let f = 0; f < 6; f++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.026, 24), kit.machinedAlumMat);
      fin.position.set(-chamberRadius - 0.58, 0.22 + f * 0.12, -2.35);
      this.root.add(fin);
    }

    // Analog UHV pressure gauge dial facing the viewer
    const gaugeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 24), kit.brushedSteelMat);
    gaugeBody.rotation.z = Math.PI / 2;
    gaugeBody.position.set(-chamberRadius - 0.58, 1.08, -2.35);
    this.root.add(gaugeBody);

    const gaugeFace = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), kit.vacuumGaugeMat);
    gaugeFace.rotation.y = Math.PI / 2;
    gaugeFace.position.set(-chamberRadius - 0.535, 1.08, -2.35);
    this.root.add(gaugeFace);

    // 5. Thermionic Electron Gun + Ribbed Ceramic HV Feedthrough + Live Voltage OLED
    const gunGroup = new THREE.Group();
    const gunHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.72, 28), kit.brushedSteelMat);
    gunHousing.rotation.x = Math.PI / 2;
    gunHousing.position.set(0, BEAM_Y, Z_SRC - 0.22);
    gunGroup.add(gunHousing);

    // Rear ceramic HV porcelain insulator stack with ribs
    const hvCore = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.72, 20), kit.ceramicMat);
    hvCore.rotation.x = Math.PI / 2;
    hvCore.position.set(0, BEAM_Y, Z_SRC - 0.88);
    gunGroup.add(hvCore);
    for (let r = 0; r < 5; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.026, 10, 24), kit.ceramicMat);
      rib.position.set(0, BEAM_Y, Z_SRC - 0.64 - r * 0.12);
      gunGroup.add(rib);
    }

    // Braided HV power cable exiting the ceramic feedthrough
    gunGroup.add(
      createFlexCable(
        kit,
        [
          new THREE.Vector3(0, BEAM_Y, Z_SRC - 1.24),
          new THREE.Vector3(0.28, BEAM_Y - 0.35, Z_SRC - 1.55),
          new THREE.Vector3(0.85, 0.12, Z_SRC - 1.45),
          new THREE.Vector3(1.5, 0.03, Z_SRC - 1.65),
        ],
        0.028,
      ),
    );

    // Live Voltage OLED display mounted on the rear flange side
    this.oledReadout = createMiniReadoutTexture('600 V', '#34d399');
    const oledMat = new THREE.MeshBasicMaterial({ map: this.oledReadout.texture });
    const oledFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.52), kit.anodizedDarkMat);
    oledFrame.position.set(chamberRadius + 0.18, BEAM_Y - 0.45, -3.55);
    gunGroup.add(oledFrame);
    const oledFace = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.23), oledMat);
    oledFace.rotation.y = Math.PI / 2;
    oledFace.position.set(chamberRadius + 0.215, BEAM_Y - 0.45, -3.55);
    gunGroup.add(oledFace);

    // Glowing hot tungsten cathode filament inside Wehnelt aperture
    this.filamentMat = new THREE.MeshStandardMaterial({
      color: 0xffc870,
      emissive: 0xff922b,
      emissiveIntensity: 3.6,
    });
    const cathode = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), this.filamentMat);
    cathode.position.set(0, BEAM_Y, Z_SRC + 0.12);
    gunGroup.add(cathode);

    this.hvGlowMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 2.2,
    });
    const anodeRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 14, 28), this.hvGlowMat);
    anodeRing.position.set(0, BEAM_Y, Z_SRC + 0.34);
    gunGroup.add(anodeRing);

    tagInteractive(gunGroup, { kind: 'source', tooltipKey: 'tipSource' });
    this.root.add(gunGroup);

    // 6. Electrostatic Einzel Lens rigidly mounted on alumina ceramic standoffs to the 4 tie-rods!
    for (const dz of [-0.28, 0, 0.28]) {
      const zPos = Z_COLLIMATOR + dz;
      const electrode = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.15, 32, 1, true),
        dz === 0 ? kit.goldFoilMat : kit.copperMat,
      );
      electrode.rotation.x = Math.PI / 2;
      electrode.position.set(0, BEAM_Y, zPos);
      this.root.add(electrode);

      // Ceramic standoffs connecting each cylinder radially to all 4 tie-rods
      for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
        const standoff = new THREE.Mesh(
          new THREE.CylinderGeometry(0.024, 0.024, rodR - 0.36, 10),
          kit.ceramicMat,
        );
        const midR = 0.5 * (0.36 + rodR);
        standoff.position.set(Math.cos(ang) * midR, BEAM_Y + Math.sin(ang) * midR, zPos);
        standoff.rotation.z = ang - Math.PI / 2;
        this.root.add(standoff);
      }
    }

    // 7. Nanofabricated Gold/SiN Double-Slit Membrane Carrier clamped to the 4 tie-rods at Z_SLIT
    const membraneMount = new THREE.Group();
    membraneMount.position.set(0, 0, Z_SLIT);

    const carrierRing = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.052, 16, 40), kit.machinedAlumMat);
    carrierRing.position.y = BEAM_Y;
    membraneMount.add(carrierRing);

    const plateH = 1.02;
    const plateGeom = new THREE.BoxGeometry(1, plateH, 0.028);
    this.leftWall = new THREE.Mesh(plateGeom, kit.goldFoilMat);
    this.leftWall.position.y = BEAM_Y;
    tagInteractive(this.leftWall, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    membraneMount.add(this.leftWall);

    this.rightWall = new THREE.Mesh(plateGeom, kit.goldFoilMat);
    this.rightWall.position.y = BEAM_Y;
    tagInteractive(this.rightWall, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    membraneMount.add(this.rightWall);

    this.centerSeptum = new THREE.Mesh(plateGeom, kit.goldFoilMat);
    this.centerSeptum.position.y = BEAM_Y;
    tagInteractive(this.centerSeptum, { kind: 'slits_stage', tooltipKey: 'tipSlitsStage' });
    membraneMount.add(this.centerSeptum);

    // Subtle emerald slit glow indicating electron beam transmission
    const eGlowMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const glowGeom = new THREE.PlaneGeometry(1, plateH * 0.72);
    this.slitGlow1 = new THREE.Mesh(glowGeom, eGlowMat);
    this.slitGlow1.position.set(-0.24, BEAM_Y, 0.022);
    this.slitGlow2 = new THREE.Mesh(glowGeom, eGlowMat);
    this.slitGlow2.position.set(0.24, BEAM_Y, 0.022);
    membraneMount.add(this.slitGlow1, this.slitGlow2);

    // Clickable piezo micro-shutters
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

    const buildPiezoShutter = (
      group: THREE.Group,
      ledMat: THREE.MeshStandardMaterial,
      kind: 'shutter1' | 'shutter2',
    ) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.78, 0.024), kit.shutterBladeMat);
      group.add(blade);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.07), kit.anodizedDarkMat);
      cap.position.set(0, 0.42, 0.02);
      group.add(cap);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), ledMat);
      led.position.set(0, 0.42, 0.065);
      group.add(led);
      tagInteractive(group, { kind, tooltipKey: kind === 'shutter1' ? 'tipShutter1' : 'tipShutter2' });
    };

    buildPiezoShutter(this.shutter1Group, this.shutter1LedMat, 'shutter1');
    buildPiezoShutter(this.shutter2Group, this.shutter2LedMat, 'shutter2');
    this.shutter1Group.position.set(-0.24, BEAM_Y + 0.86, -0.045);
    this.shutter2Group.position.set(0.24, BEAM_Y + 0.86, -0.045);
    membraneMount.add(this.shutter1Group, this.shutter2Group);
    this.root.add(membraneMount);

    // 8. Vertical Top CF-40 Optical Viewport + Overhead Heisenberg Probe Laser at Z_DETECTOR
    // Firing strictly along -Y (perpendicular to both beam axis Z and slit separation X) so k_{i,x} = 0
    // physically matches isotropic recoil j_0(k_p * Delta x) with zero directional lateral fringe shift,
    // while keeping the foreground 3/4 view completely unobstructed!
    const probePortGroup = new THREE.Group();
    probePortGroup.position.set(0, BEAM_Y + chamberRadius, Z_DETECTOR);

    const topCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.22, 0.16, 24),
      kit.brushedSteelMat,
    );
    topCollar.position.y = 0.06;
    probePortGroup.add(topCollar);

    const topFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.06, 24),
      kit.brushedSteelMat,
    );
    topFlange.position.y = 0.15;
    probePortGroup.add(topFlange);

    const topGasket = new THREE.Mesh(
      new THREE.TorusGeometry(0.275, 0.01, 8, 24),
      kit.copperMat,
    );
    topGasket.rotation.x = Math.PI / 2;
    topGasket.position.y = 0.18;
    probePortGroup.add(topGasket);

    for (let b = 0; b < 6; b++) {
      const ang = (b / 6) * Math.PI * 2;
      const bolt = createHexBolt(kit, 0.018, 0.09);
      bolt.position.set(Math.cos(ang) * 0.23, 0.17, Math.sin(ang) * 0.23);
      probePortGroup.add(bolt);
    }

    const laserBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.15, 0.5, 24),
      kit.anodizedCharcoalMat,
    );
    laserBarrel.position.y = 0.44;
    laserBarrel.castShadow = true;
    probePortGroup.add(laserBarrel);

    const brassFocusRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.148, 0.148, 0.085, 24),
      kit.knurledBrassMat,
    );
    brassFocusRing.position.y = 0.29;
    probePortGroup.add(brassFocusRing);

    const laserCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.08, 24),
      kit.anodizedDarkMat,
    );
    laserCap.position.y = 0.72;
    probePortGroup.add(laserCap);

    // Optical fiber delivery cable curving cleanly off the top laser head toward the rear
    probePortGroup.add(
      createFlexCable(
        kit,
        [
          new THREE.Vector3(0, 0.75, 0),
          new THREE.Vector3(-0.35, 0.92, -0.35),
          new THREE.Vector3(-1.15, 0.3, -0.55),
          new THREE.Vector3(-1.55, -BEAM_Y - chamberRadius + 0.03, -0.75),
        ],
        0.02,
      ),
    );

    tagInteractive(probePortGroup, { kind: 'detector1', tooltipKey: 'tipElectronProbe' });
    this.root.add(probePortGroup);

    // Matching lower CF-40 optical beam-dump flange underneath the chamber at Z_DETECTOR
    const beamDump = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.19, 0.16, 22),
      kit.anodizedDarkMat,
    );
    beamDump.position.set(0, BEAM_Y - chamberRadius - 0.04, Z_DETECTOR);
    this.root.add(beamDump);

    // Vertical Heisenberg probe laser sheet crossing cleanly along -Y through both slit paths
    this.wideProbeMat = new THREE.MeshBasicMaterial({
      color: 0x8b5cf6,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wideProbeBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, chamberRadius * 2.0, 20),
      this.wideProbeMat,
    );
    this.wideProbeBeam.scale.set(2.4, 1, 0.7); // Elliptical light sheet spanning both slits along X!
    this.wideProbeBeam.position.set(0, BEAM_Y, Z_DETECTOR);
    this.root.add(this.wideProbeBeam);

    // Dual upper localized slit fiber micro-probes
    this.probe1LedMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.2,
    });
    this.probe2LedMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.2,
    });
    this.probe1Mat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.probe2Mat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const buildMicroProbe = (
      group: THREE.Group,
      ledMat: THREE.MeshStandardMaterial,
      beamMat: THREE.MeshBasicMaterial,
      kind: 'detector1' | 'detector2',
    ): THREE.Mesh => {
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.028, 0.34, 16), kit.machinedAlumMat);
      ferrule.position.y = 0.66;
      group.add(ferrule);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.012, 10, 18), ledMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.52;
      group.add(collar);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.72, 18, 1, true), beamMat);
      beam.position.y = 0.14;
      group.add(beam);
      tagInteractive(group, { kind, tooltipKey: kind === 'detector1' ? 'tipProbe1' : 'tipProbe2' });
      this.root.add(group);
      return beam;
    };

    this.probe1Beam = buildMicroProbe(this.probe1Group, this.probe1LedMat, this.probe1Mat, 'detector1');
    this.probe2Beam = buildMicroProbe(this.probe2Group, this.probe2LedMat, this.probe2Mat, 'detector2');
    this.probe1Group.position.set(-0.24, BEAM_Y, Z_DETECTOR);
    this.probe2Group.position.set(0.24, BEAM_Y, Z_DETECTOR);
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

    const vRound = Math.round(config.acceleratingVoltageV);
    if (vRound !== this.lastOledV) {
      this.lastOledV = vRound;
      const vLabel = vRound >= 1000 ? `${(vRound / 1000).toFixed(1)} kV` : `${vRound} V`;
      this.oledReadout.update('HV GUN', vLabel, '#34d399');
    }

    const uNorm = Math.max(0, Math.min(1, Math.log10(config.acceleratingVoltageV / 100) / 2.3));
    this.hvGlowMat.emissiveIntensity = 1.2 + uNorm * 3.0;

    const halfFrame = 0.72;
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

    const showSlits = config.model !== 'classical';
    this.slitGlow1.visible = showSlits && config.slit1Open;
    this.slitGlow2.visible = showSlits && config.slit2Open;
    this.slitGlow1.position.x = -sep;
    this.slitGlow2.position.x = +sep;
    this.slitGlow1.scale.x = Math.max(0.028, slit1Right - slit1Left);
    this.slitGlow2.scale.x = Math.max(0.028, slit2Right - slit2Left);

    const s1Y = config.slit1Open ? BEAM_Y + 0.86 : BEAM_Y;
    const s2Y = config.slit2Open ? BEAM_Y + 0.86 : BEAM_Y;
    this.shutter1Group.position.x = -sep;
    this.shutter2Group.position.x = +sep;
    this.shutter1Group.position.y += (s1Y - this.shutter1Group.position.y) * smooth;
    this.shutter2Group.position.y += (s2Y - this.shutter2Group.position.y) * smooth;
    this.shutter1LedMat.emissive.setHex(config.slit1Open ? 0x22d3ee : 0xf43f5e);
    this.shutter2LedMat.emissive.setHex(config.slit2Open ? 0xf59e0b : 0xf43f5e);

    const det = config.electronDetector;
    const pRgb = wavelengthToRgb(det.probeWavelengthNm);
    this.flash1 = Math.max(0, this.flash1 - dt * 5.0);
    this.flash2 = Math.max(0, this.flash2 - dt * 5.0);

    const isWide = det.mode === 'wide_beam' && det.probeFlux1e25 > 0.001;
    this.wideProbeBeam.visible = isWide;
    if (isWide) {
      this.wideProbeMat.color.setRGB(pRgb.r, pRgb.g, pRgb.b);
      const baseOp = Math.min(0.72, 0.18 + Math.min(1, det.probeFlux1e25 / 3.5) * 0.45);
      this.wideProbeMat.opacity = Math.min(0.95, baseOp + Math.max(this.flash1, this.flash2) * 0.35);
    }

    const isLoc = det.mode === 'localized_slits';
    this.probe1Group.position.x = -sep;
    this.probe2Group.position.x = +sep;
    this.probe1Group.visible = isLoc;
    this.probe2Group.visible = isLoc;
    if (isLoc) {
      this.probe1Beam.visible = det.slit1Flux1e25 > 0.001;
      this.probe2Beam.visible = det.slit2Flux1e25 > 0.001;
      this.probe1Mat.opacity = Math.min(0.95, 0.16 + Math.min(1, det.slit1Flux1e25 / 3.5) * 0.45 + this.flash1 * 0.38);
      this.probe2Mat.opacity = Math.min(0.95, 0.16 + Math.min(1, det.slit2Flux1e25 / 3.5) * 0.45 + this.flash2 * 0.38);
      this.probe1LedMat.emissiveIntensity = (det.slit1Flux1e25 > 0 ? 1.6 : 0.15) + this.flash1 * 3.0;
      this.probe2LedMat.emissiveIntensity = (det.slit2Flux1e25 > 0 ? 1.6 : 0.15) + this.flash2 * 3.0;
    }
  }

  dispose(): void {
    this.oledReadout.texture.dispose();
    disposeGroup(this.root, this.sharedMats);
  }
}
