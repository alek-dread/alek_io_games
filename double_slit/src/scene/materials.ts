import * as THREE from 'three';

export const BEAM_Y = 1.18;
export const Z_SRC = -3.75;
export const Z_COLLIMATOR = -2.25;
export const Z_SLIT = -0.8;
export const Z_DETECTOR = -0.18;
export const Z_ANALYZER = 0.56;
export const Z_SCREEN_MIN = 1.45;
export const Z_SCREEN_MAX = 4.35;
export const SCREEN_WORLD_W = 2.45;
export const SCREEN_WORLD_H = 1.38;

export interface LabMaterialKit {
  envMap: THREE.Texture;
  breadboardMat: THREE.MeshStandardMaterial;
  tableEdgeMat: THREE.MeshStandardMaterial;
  railMat: THREE.MeshStandardMaterial;
  anodizedDarkMat: THREE.MeshStandardMaterial;
  anodizedCharcoalMat: THREE.MeshStandardMaterial;
  machinedAlumMat: THREE.MeshStandardMaterial;
  brushedSteelMat: THREE.MeshStandardMaterial;
  chromePostMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  knurledBrassMat: THREE.MeshStandardMaterial;
  copperMat: THREE.MeshStandardMaterial;
  goldFoilMat: THREE.MeshStandardMaterial;
  ceramicMat: THREE.MeshStandardMaterial;
  cableMat: THREE.MeshStandardMaterial;
  glassLensMat: THREE.MeshPhysicalMaterial;
  vacuumGlassMat: THREE.MeshPhysicalMaterial;
  waveplateGlassMat: THREE.MeshPhysicalMaterial;
  shutterBladeMat: THREE.MeshStandardMaterial;
  vernierRingMat: THREE.MeshStandardMaterial;
  vacuumGaugeMat: THREE.MeshStandardMaterial;
  floorMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

/**
 * Generates a realistic architectural physics-lab PMREM studio environment map
 * with warm overhead softboxes and crisp cool side reflections so brushed steel,
 * anodized aluminum, brass micrometers, and anti-reflective glass look authentic.
 */
function createProceduralLabEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b111e);

  const addPanel = (
    color: number,
    intensity: number,
    pos: [number, number, number],
    scale: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
  ) => {
    const geom = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(...pos);
    mesh.scale.set(...scale);
    mesh.rotation.set(...rot);
    envScene.add(mesh);
  };

  // Overhead twin architectural linear studio diffusers
  addPanel(0xf8fafc, 3.6, [-1.5, 8.5, 0], [3.2, 12.0, 1], [Math.PI / 2, 0, 0]);
  addPanel(0xfff7ed, 3.1, [2.2, 8.5, 0], [2.8, 12.0, 1], [Math.PI / 2, 0, 0]);
  // Warm side studio bounce card
  addPanel(0xfde68a, 1.45, [9, 3.8, -2], [8, 3.5, 1], [0, -Math.PI / 2, 0]);
  // Cool architectural lab window fill on opposite side
  addPanel(0x7dd3fc, 1.85, [-9, 4.2, 1.5], [10, 4.0, 1], [0, Math.PI / 2, 0]);
  // Back & front subtle horizon strips for chamfer highlights
  addPanel(0x94a3b8, 1.25, [0, 2.2, -10], [14, 2.4, 1], [0, 0, 0]);
  addPanel(0x64748b, 1.0, [0, 2.0, 10], [14, 2.0, 1], [0, Math.PI, 0]);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });
  return rt.texture;
}

/**
 * High-craft Newport/Thorlabs stainless-steel honeycomb optical breadboard texture:
 * matte brushed steel finish, precision M6 threaded mounting hole grid with chamfered rings.
 */
function createBreadboardTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // Matte dark graphite-stainless anodized surface (light enough to read equipment contrast!)
  ctx.fillStyle = '#252d3b';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#787878';
  rctx.fillRect(0, 0, size, size);

  // Fine horizontal brushed grain
  for (let y = 0; y < size; y++) {
    const delta = ((Math.sin(y * 0.9) * 5 + ((y * 29) % 11)) | 0) - 5;
    const base = 36 + delta;
    ctx.fillStyle = `rgb(${base}, ${base + 7}, ${base + 17})`;
    ctx.fillRect(0, y, size, 1);
    const rv = 114 + delta * 2;
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(0, y, size, 1);
  }

  // Subtle laser-etched 25mm metric grid hairlines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
  ctx.lineWidth = 1;
  for (let p = 0; p < size; p += 32) {
    ctx.beginPath();
    ctx.moveTo(p + 0.5, 0);
    ctx.lineTo(p + 0.5, size);
    ctx.moveTo(0, p + 0.5);
    ctx.lineTo(size, p + 0.5);
    ctx.stroke();
  }

  // M6 tapped holes with machined metallic bevel rings
  const step = 32;
  for (let gx = step / 2; gx < size; gx += step) {
    for (let gy = step / 2; gy < size; gy += step) {
      ctx.beginPath();
      ctx.arc(gx, gy, 5.4, 0, Math.PI * 2);
      ctx.fillStyle = '#475569';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(gx, gy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#090d16';
      ctx.fill();

      bctx.beginPath();
      bctx.arc(gx, gy, 5.2, 0, Math.PI * 2);
      bctx.fillStyle = '#1a1a1a';
      bctx.fill();

      rctx.beginPath();
      rctx.arc(gx, gy, 5.2, 0, Math.PI * 2);
      rctx.fillStyle = '#383838';
      rctx.fill();
    }
  }

  const setupTex = (c: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 13);
    t.anisotropy = 8;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  return {
    map: setupTex(colorCanvas, true),
    bumpMap: setupTex(bumpCanvas, false),
    roughnessMap: setupTex(roughCanvas, false),
  };
}

/**
 * Precision graduated aluminum optical rail texture with clear millimeter & numbered centimeter scale.
 */
function createRailTexture(): THREE.CanvasTexture {
  const w = 192;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Matte black dovetail core
  ctx.fillStyle = '#1c2433';
  ctx.fillRect(0, 0, w, h);

  // Machined silver-anodized ruler edges
  ctx.fillStyle = '#64748b';
  ctx.fillRect(0, 0, 32, h);
  ctx.fillRect(w - 32, 0, 32, h);

  // Crisp inner bevel strips
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(32, 0, 4, h);
  ctx.fillRect(w - 36, 0, 4, h);

  // Recessed central guide channel
  ctx.fillStyle = '#0e1422';
  ctx.fillRect(62, 0, w - 124, h);

  // High-contrast millimeter / centimeter ticks
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 11px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  for (let y = 0; y < h; y += 8) {
    const isMajor = y % 64 === 0;
    const isMid = y % 32 === 0;
    const len = isMajor ? 22 : isMid ? 14 : 8;
    ctx.fillRect(32 - len, y, len, isMajor ? 2 : 1);
    ctx.fillRect(w - 32, y, len, isMajor ? 2 : 1);
  }

  // Subtle etched center index dots
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  for (let y = 32; y < h; y += 64) {
    ctx.beginPath();
    ctx.arc(w / 2, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Fine machined knurling bump texture for brass micrometer thimbles & locking thumbscrews.
 */
function createKnurlBumpTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (let i = -size; i < size * 2; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * Laser-engraved 360-degree Vernier scale texture for rotary optical mounts (HWPs & Quantum Eraser).
 */
function createVernierRingTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#e2e8f0';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';

  const ticks = 72; // Every 5 degrees
  for (let i = 0; i < ticks; i++) {
    const x = (i / ticks) * w;
    const deg = i * 5;
    const major = deg % 45 === 0;
    const mid = deg % 15 === 0;
    const th = major ? 22 : mid ? 14 : 8;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x, h - th);
    ctx.stroke();
    if (major) {
      ctx.fillText(`${deg}°`, x, 24);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Realistic analog UHV ion-gauge dial face reading ~1.2e-9 Torr.
 */
function createVacuumGaugeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.stroke();

  // Green UHV safe arc
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 94, Math.PI * 0.78, Math.PI * 1.35);
  ctx.stroke();

  // Scale ticks
  ctx.strokeStyle = '#0f172a';
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI * 0.75 + (i / 20) * Math.PI * 1.5;
    const r0 = i % 5 === 0 ? 78 : 88;
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * 102, cy + Math.sin(a) * 102);
    ctx.stroke();
  }

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('UHV TORR', cx, cy + 54);
  ctx.font = 'bold 16px ui-monospace, Consolas, monospace';
  ctx.fillStyle = '#059669';
  ctx.fillText('1.2e-9', cx, cy + 78);

  // Indicator needle pointing deep into UHV zone
  const needleAng = Math.PI * 0.96;
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleAng) * 84, cy + Math.sin(needleAng) * 84);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrushedMetalBump(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const v = 114 + ((Math.sin(y * 1.9) * 12 + ((y * 41) % 17)) | 0);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createFloorTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0a101d';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Helper to create a crisp dynamic OLED screen texture (e.g. "532 nm" on the laser chassis).
 */
export function createMiniReadoutTexture(initialText: string, accentHex = '#34d399'): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  update: (line1: string, line2: string, colorHex: string) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const update = (line1: string, line2: string, colorHex: string) => {
    ctx.fillStyle = '#070c16';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 120);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(line1, 18, 40);

    ctx.fillStyle = colorHex;
    ctx.font = 'bold 42px ui-monospace, Consolas, monospace';
    ctx.fillText(line2, 18, 96);
    texture.needsUpdate = true;
  };

  update('DPSS LASER', initialText, accentHex);
  return { canvas, ctx, texture, update };
}

export function createLabMaterialKit(renderer: THREE.WebGLRenderer): LabMaterialKit {
  const envMap = createProceduralLabEnvMap(renderer);
  const { map: bbMap, bumpMap: bbBump, roughnessMap: bbRough } = createBreadboardTextures();
  const railMap = createRailTexture();
  const brushedBump = createBrushedMetalBump();
  const knurlBump = createKnurlBumpTexture();
  const vernierMap = createVernierRingTexture();
  const gaugeMap = createVacuumGaugeTexture();
  const floorMap = createFloorTexture();

  const breadboardMat = new THREE.MeshStandardMaterial({
    map: bbMap,
    bumpMap: bbBump,
    bumpScale: 0.014,
    roughnessMap: bbRough,
    metalness: 0.68,
    roughness: 0.52,
    envMap,
    envMapIntensity: 0.9,
  });

  const tableEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x3b475a,
    bumpMap: brushedBump,
    bumpScale: 0.006,
    metalness: 0.82,
    roughness: 0.32,
    envMap,
    envMapIntensity: 1.05,
  });

  const railMat = new THREE.MeshStandardMaterial({
    map: railMap,
    metalness: 0.72,
    roughness: 0.36,
    envMap,
    envMapIntensity: 0.95,
  });

  const anodizedDarkMat = new THREE.MeshStandardMaterial({
    color: 0x222c3c,
    bumpMap: brushedBump,
    bumpScale: 0.004,
    metalness: 0.65,
    roughness: 0.38,
    envMap,
    envMapIntensity: 1.0,
  });

  const anodizedCharcoalMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    bumpMap: brushedBump,
    bumpScale: 0.005,
    metalness: 0.7,
    roughness: 0.34,
    envMap,
    envMapIntensity: 1.05,
  });

  const machinedAlumMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    bumpMap: brushedBump,
    bumpScale: 0.007,
    metalness: 0.86,
    roughness: 0.28,
    envMap,
    envMapIntensity: 1.15,
  });

  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    bumpMap: brushedBump,
    bumpScale: 0.007,
    metalness: 0.92,
    roughness: 0.24,
    envMap,
    envMapIntensity: 1.2,
  });

  const chromePostMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.96,
    roughness: 0.14,
    envMap,
    envMapIntensity: 1.35,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a84e,
    metalness: 0.9,
    roughness: 0.24,
    envMap,
    envMapIntensity: 1.2,
  });

  const knurledBrassMat = new THREE.MeshStandardMaterial({
    color: 0xcf9b3e,
    bumpMap: knurlBump,
    bumpScale: 0.018,
    metalness: 0.88,
    roughness: 0.34,
    envMap,
    envMapIntensity: 1.15,
  });

  const copperMat = new THREE.MeshStandardMaterial({
    color: 0xcf7a48,
    bumpMap: brushedBump,
    bumpScale: 0.006,
    metalness: 0.9,
    roughness: 0.26,
    envMap,
    envMapIntensity: 1.2,
  });

  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    bumpMap: brushedBump,
    bumpScale: 0.005,
    metalness: 0.94,
    roughness: 0.2,
    envMap,
    envMapIntensity: 1.25,
  });

  const ceramicMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.04,
    roughness: 0.22,
    envMap,
    envMapIntensity: 0.75,
  });

  const cableMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.15,
    roughness: 0.72,
    envMap,
    envMapIntensity: 0.4,
  });

  const glassLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x99f6e4,
    metalness: 0.02,
    roughness: 0.05,
    transmission: 0.82,
    transparent: true,
    opacity: 0.48,
    ior: 1.52,
    thickness: 0.16,
    envMap,
    envMapIntensity: 1.5,
  });

  const vacuumGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xe0f2fe,
    metalness: 0.04,
    roughness: 0.06,
    transparent: true,
    opacity: 0.14,
    ior: 1.47,
    reflectivity: 0.9,
    envMap,
    envMapIntensity: 1.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const waveplateGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    metalness: 0.05,
    roughness: 0.08,
    transparent: true,
    opacity: 0.42,
    envMap,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide,
  });

  const shutterBladeMat = new THREE.MeshStandardMaterial({
    color: 0x3b485c,
    bumpMap: brushedBump,
    bumpScale: 0.005,
    metalness: 0.78,
    roughness: 0.3,
    envMap,
    envMapIntensity: 1.0,
  });

  const vernierRingMat = new THREE.MeshStandardMaterial({
    map: vernierMap,
    metalness: 0.72,
    roughness: 0.32,
    envMap,
    envMapIntensity: 1.05,
  });

  const vacuumGaugeMat = new THREE.MeshStandardMaterial({
    map: gaugeMap,
    roughness: 0.3,
    metalness: 0.1,
    envMap,
    envMapIntensity: 0.6,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorMap,
    metalness: 0.2,
    roughness: 0.82,
    envMap,
    envMapIntensity: 0.35,
  });

  const disposables = [
    envMap,
    bbMap,
    bbBump,
    bbRough,
    railMap,
    brushedBump,
    knurlBump,
    vernierMap,
    gaugeMap,
    floorMap,
    breadboardMat,
    tableEdgeMat,
    railMat,
    anodizedDarkMat,
    anodizedCharcoalMat,
    machinedAlumMat,
    brushedSteelMat,
    chromePostMat,
    brassMat,
    knurledBrassMat,
    copperMat,
    goldFoilMat,
    ceramicMat,
    cableMat,
    glassLensMat,
    vacuumGlassMat,
    waveplateGlassMat,
    shutterBladeMat,
    vernierRingMat,
    vacuumGaugeMat,
    floorMat,
  ];

  return {
    envMap,
    breadboardMat,
    tableEdgeMat,
    railMat,
    anodizedDarkMat,
    anodizedCharcoalMat,
    machinedAlumMat,
    brushedSteelMat,
    chromePostMat,
    brassMat,
    knurledBrassMat,
    copperMat,
    goldFoilMat,
    ceramicMat,
    cableMat,
    glassLensMat,
    vacuumGlassMat,
    waveplateGlassMat,
    shutterBladeMat,
    vernierRingMat,
    vacuumGaugeMat,
    floorMat,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}
