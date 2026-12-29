import * as THREE from 'three';
import type { LabMaterialKit } from './materials';

/**
 * Reusable machined optical-lab hardware primitives so every apparatus looks
 * structurally grounded, bolted, chamfered, and authentic.
 */

export function createHexBolt(kit: LabMaterialKit, radius = 0.024, height = 0.03): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, 6),
    kit.brushedSteelMat,
  );
}

/**
 * Thorlabs-style optical rail rider with dovetail side cheeks, top mounting deck,
 * and a knurled brass locking thumbscrew on the right side.
 */
export function createRailRider(kit: LabMaterialKit, width = 0.78, length = 0.44): THREE.Group {
  const g = new THREE.Group();

  // Main carrier deck sitting cleanly over the optical rail (rail top is y = 0.075)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, length), kit.anodizedCharcoalMat);
  deck.position.y = 0.12;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Machined silver chamfer rail cheeks hugging the dovetail sides
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, length * 0.92), kit.machinedAlumMat);
    cheek.position.set(sx * (width * 0.5 - 0.03), 0.06, 0);
    g.add(cheek);
  }

  // Knurled brass rail locking thumbscrew
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 12), kit.brushedSteelMat);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.set(width * 0.5 + 0.04, 0.1, 0);
  g.add(shaft);

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.075, 20), kit.knurledBrassMat);
  knob.rotation.z = Math.PI / 2;
  knob.position.set(width * 0.5 + 0.11, 0.1, 0);
  g.add(knob);

  // Corner socket cap bolts on top deck
  for (const bx of [-width * 0.36, width * 0.36]) {
    for (const bz of [-length * 0.34, length * 0.34]) {
      const b = createHexBolt(kit, 0.018, 0.022);
      b.position.set(bx, 0.17, bz);
      g.add(b);
    }
  }

  return g;
}

/**
 * Authentic stainless optical post + anodized pedestal holder + knurled clamping collar.
 */
export function createOpticalPost(
  kit: LabMaterialKit,
  totalHeight: number,
  radius = 0.042,
): THREE.Group {
  const g = new THREE.Group();
  const baseH = 0.055;
  const holderH = Math.min(0.46, totalHeight * 0.48);

  // Clamping pedestal flange bolted to the breadboard
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(radius * 3.1, radius * 3.4, baseH, 24), kit.anodizedCharcoalMat);
  foot.position.y = baseH * 0.5;
  foot.castShadow = true;
  g.add(foot);

  for (const a of [0.4, Math.PI + 0.4]) {
    const bolt = createHexBolt(kit, 0.02, 0.03);
    bolt.position.set(Math.cos(a) * radius * 2.4, baseH + 0.01, Math.sin(a) * radius * 2.4);
    g.add(bolt);
  }

  // Black anodized post holder barrel
  const holder = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.65, radius * 1.65, holderH, 22), kit.anodizedDarkMat);
  holder.position.y = baseH + holderH * 0.5;
  holder.castShadow = true;
  g.add(holder);

  // Knurled brass height-lock thumbscrew on the post holder
  const lockKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.06, 18), kit.knurledBrassMat);
  lockKnob.rotation.z = Math.PI / 2;
  lockKnob.position.set(radius * 1.65 + 0.045, baseH + holderH * 0.78, 0);
  g.add(lockKnob);

  // Gleaming precision ground stainless post extending up to mount
  const postLen = Math.max(0.1, totalHeight - baseH - holderH * 0.5);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, postLen, 20), kit.chromePostMat);
  post.position.y = baseH + holderH * 0.5 + postLen * 0.5;
  post.castShadow = true;
  g.add(post);

  return g;
}

/**
 * Precision turned brass & steel micrometer head (for fine double-slit separation adjustment).
 */
export function createMicrometerHead(kit: LabMaterialKit): THREE.Group {
  const g = new THREE.Group();

  // Locking collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.088, 0.08, 22), kit.machinedAlumMat);
  collar.rotation.z = Math.PI / 2;
  collar.position.x = 0.04;
  g.add(collar);

  // Graduated chrome sleeve
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.16, 20), kit.chromePostMat);
  sleeve.rotation.z = Math.PI / 2;
  sleeve.position.x = 0.15;
  g.add(sleeve);

  // Tapered vernier cone + knurled brass thimble
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.074, 0.055, 22), kit.brassMat);
  cone.rotation.z = Math.PI / 2;
  cone.position.x = 0.255;
  g.add(cone);

  const thimble = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.17, 24), kit.knurledBrassMat);
  thimble.rotation.z = Math.PI / 2;
  thimble.position.x = 0.365;
  g.add(thimble);

  // Speed-ratchet end cap
  const ratchet = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.07, 18), kit.brassMat);
  ratchet.rotation.z = Math.PI / 2;
  ratchet.position.x = 0.48;
  g.add(ratchet);

  return g;
}

/**
 * Smooth flexible power / HV / sensor cable rendered along a 3D spline.
 */
export function createFlexCable(
  kit: LabMaterialKit,
  points: THREE.Vector3[],
  radius = 0.022,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geom = new THREE.TubeGeometry(curve, 24, radius, 10, false);
  const mesh = new THREE.Mesh(geom, kit.cableMat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Authentic Thorlabs-style precision rotary optical mount (for HWPs & Polarizing Analyzer):
 * - Matte anodized housing ring + engraved 360-degree Vernier outer collar
 * - Subtle thin illuminated indicator ring (instead of chunky neon plastic)
 * - Knurled brass fine-rotation drive knob
 */
export function createPrecisionRotaryMount(
  kit: LabMaterialKit,
  outerRadius: number,
  indicatorMat: THREE.MeshStandardMaterial,
  withPolarizerGrid = false,
): { group: THREE.Group; rotor: THREE.Group } {
  const group = new THREE.Group();
  const innerR = outerRadius * 0.74;

  // Outer stationary anodized bezel housing
  const outerBezel = new THREE.Mesh(
    new THREE.CylinderGeometry(outerRadius, outerRadius, 0.068, 36, 1, true),
    kit.vernierRingMat,
  );
  outerBezel.rotation.x = Math.PI / 2;
  group.add(outerBezel);

  // Front & rear chamfered metal trim rings
  for (const dz of [-0.032, 0.032]) {
    const face = new THREE.Mesh(
      new THREE.RingGeometry(innerR, outerRadius, 36),
      kit.anodizedCharcoalMat,
    );
    face.position.z = dz;
    if (dz < 0) face.rotation.y = Math.PI;
    group.add(face);
  }

  // Subtle precision thin LED status halo inset along the front rim
  const ledRing = new THREE.Mesh(
    new THREE.TorusGeometry(innerR + (outerRadius - innerR) * 0.45, 0.0085, 10, 36),
    indicatorMat,
  );
  ledRing.position.z = 0.035;
  group.add(ledRing);

  // Knurled brass tangential vernier drive screw on top edge
  const driveKnob = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.09, 16),
    kit.knurledBrassMat,
  );
  driveKnob.position.set(0, outerRadius + 0.04, 0);
  group.add(driveKnob);

  // Rotating inner optical crystal cell
  const rotor = new THREE.Group();
  const innerCell = new THREE.Mesh(
    new THREE.TorusGeometry(innerR, 0.014, 12, 32),
    kit.machinedAlumMat,
  );
  rotor.add(innerCell);

  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(innerR - 0.008, innerR - 0.008, 0.016, 28),
    kit.waveplateGlassMat,
  );
  glass.rotation.x = Math.PI / 2;
  rotor.add(glass);

  if (withPolarizerGrid) {
    // Ultra-fine wire-grid polarizer lines + gold alignment arrow
    for (let k = -4; k <= 4; k++) {
      const yOff = (k / 5) * (innerR - 0.02);
      const chord = Math.sqrt(Math.max(0.005, (innerR - 0.015) ** 2 - yOff * yOff)) * 2;
      const wire = new THREE.Mesh(new THREE.BoxGeometry(chord, 0.0055, 0.02), kit.chromePostMat);
      wire.position.y = yOff;
      rotor.add(wire);
    }
    const indexTick = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.032), kit.brassMat);
    indexTick.position.set(innerR, 0, 0);
    rotor.add(indexTick);
  } else {
    // Birefringent crystal fast-axis gold hairline + alignment index pointer
    const fastAxis = new THREE.Mesh(new THREE.BoxGeometry(innerR * 1.85, 0.009, 0.022), kit.brassMat);
    rotor.add(fastAxis);
    const arrowTip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.022, 0.03), kit.brassMat);
    arrowTip.position.set(innerR * 0.96, 0, 0);
    rotor.add(arrowTip);
  }

  group.add(rotor);
  return { group, rotor };
}
