import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context');
  }
  return [canvas, ctx];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
  srgb = true,
  clamp = false
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface TextureLibrary {
  snowGround: THREE.CanvasTexture;
  desertGround: THREE.CanvasTexture;
  repairPad: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  concreteDark: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  helipad: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  containerBlue: THREE.CanvasTexture;
  containerRed: THREE.CanvasTexture;
  containerOlive: THREE.CanvasTexture;
  containerHazard: THREE.CanvasTexture;
  hangarMetal: THREE.CanvasTexture;
  armorPlate: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  gunWood: THREE.CanvasTexture;
  muzzleFlash: THREE.CanvasTexture;
  softParticle: THREE.CanvasTexture;
  vestBlue: THREE.CanvasTexture;
  vestRed: THREE.CanvasTexture;
  reticleHoloCyan: THREE.CanvasTexture;
  reticleReflexAmber: THREE.CanvasTexture;
  reticleLmgGreen: THREE.CanvasTexture;
  flagEmblem: THREE.CanvasTexture;
  // Optional lightweight procedural surface bump & VFX detail maps (zero overhead on potato preset!)
  bumpConcrete?: THREE.CanvasTexture;
  bumpCorrugated?: THREE.CanvasTexture;
  bumpWood?: THREE.CanvasTexture;
  bumpArmor?: THREE.CanvasTexture;
  bulletDecal?: THREE.CanvasTexture;
  contactShadow?: THREE.CanvasTexture;
  shockRing?: THREE.CanvasTexture;
  dispose: () => void;
}

function createSnowTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(101);
  ctx.fillStyle = '#dde9f4';
  ctx.fillRect(0, 0, size, size);

  // Soft large-scale wind-sculpted alpine snowdrift undulation
  for (let i = 0; i < 48; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = size * (0.28 + rand() * 0.56);
    const h = size * (0.045 + rand() * 0.09);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0.44)');
    grad.addColorStop(0.35, 'rgba(244,250,255,0.22)');
    grad.addColorStop(0.68, 'rgba(154,184,214,0.24)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    for (const ox of [-size, 0, size]) {
      ctx.fillRect(x - w * 0.5 + ox, y, w, h);
    }
  }

  // Crisp sastrugi wind-carved snow ridge crests (tiled cleanly horizontally)
  ctx.lineWidth = Math.max(1, size / 180);
  for (let i = 0; i < 34; i++) {
    const y = rand() * size;
    const x0 = rand() * size;
    const len = size * (0.14 + rand() * 0.28);
    const curve = (rand() - 0.5) * size * 0.04;
    for (const ox of [-size, 0, size]) {
      ctx.strokeStyle = 'rgba(255,255,255,0.48)';
      ctx.beginPath();
      ctx.moveTo(x0 + ox, y);
      ctx.quadraticCurveTo(x0 + ox + len * 0.5, y + curve, x0 + ox + len, y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(136,168,200,0.22)';
      ctx.beginPath();
      ctx.moveTo(x0 + ox, y + 2);
      ctx.quadraticCurveTo(x0 + ox + len * 0.5, y + curve + 2, x0 + ox + len, y + 2);
      ctx.stroke();
    }
  }

  // Fine crystalline frost grain & ice glints
  const dots = Math.floor(size * size * 0.065);
  for (let i = 0; i < dots; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const r = rand();
    if (r > 0.94) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(x, y, 2, 2);
    } else if (r > 0.58) {
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.fillRect(x, y, 2, 1);
    } else if (r > 0.22) {
      ctx.fillStyle = 'rgba(148,176,204,0.2)';
      ctx.fillRect(x, y, 2, 2);
    } else {
      ctx.fillStyle = 'rgba(116,144,174,0.22)';
      ctx.fillRect(x, y, 1, 2);
    }
  }

  return finishTexture(c, 34, 34, aniso);
}

function createDesertGroundTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(419);
  ctx.fillStyle = '#d5b98b';
  ctx.fillRect(0, 0, size, size);

  // Broad sun-baked sand & ochre soil patches
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = size * (0.08 + rand() * 0.16);
    const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
    const light = rand() > 0.48;
    g.addColorStop(0, light ? 'rgba(246,226,190,0.24)' : 'rgba(146,104,64,0.22)');
    g.addColorStop(1, 'rgba(213,185,139,0)');
    ctx.fillStyle = g;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Wind-rippled arid dune crests (lit crest + recessed warm trough shadow)
  for (let i = 0; i < 88; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = size * (0.22 + rand() * 0.48);
    const h = size * (0.024 + rand() * 0.048);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,244,218,0.34)');
    grad.addColorStop(0.45, 'rgba(164,120,72,0.24)');
    grad.addColorStop(1, 'rgba(255,242,216,0)');
    ctx.fillStyle = grad;
    for (const ox of [-size, 0, size]) {
      ctx.fillRect(x - w * 0.5 + ox, y, w, h);
    }
  }

  // Fine sandstone grit & desert pebbles with tiny drop shadows
  const pebbles = Math.floor(size * 0.6);
  for (let i = 0; i < pebbles; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const pr = 1.2 + rand() * (size * 0.011);
    ctx.fillStyle = 'rgba(72,48,26,0.32)';
    ctx.beginPath();
    ctx.arc(x + pr * 0.45, y + pr * 0.45, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rand() > 0.5 ? 'rgba(182,146,102,0.72)' : 'rgba(132,96,62,0.68)';
    ctx.beginPath();
    ctx.arc(x, y, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  const dots = Math.floor(size * size * 0.055);
  for (let i = 0; i < dots; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const r = rand();
    ctx.fillStyle =
      r > 0.68 ? 'rgba(255,248,228,0.36)' : r > 0.25 ? 'rgba(128,92,54,0.24)' : 'rgba(84,58,34,0.3)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finishTexture(c, 48, 48, aniso);
}

function createRepairPadTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(612);
  ctx.fillStyle = '#293340';
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete pad joints & oil/tread wear
  ctx.strokeStyle = 'rgba(12,18,26,0.45)';
  ctx.lineWidth = Math.max(2, size / 110);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  for (let i = 0; i < 420; i++) {
    const shade = 34 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgba(${shade},${shade + 6},${shade + 12},0.34)`;
    ctx.fillRect(rand() * size, rand() * size, 3, 3);
  }

  // Dark tire/track wear tracks running north-south through repair bay
  ctx.fillStyle = 'rgba(12,16,22,0.28)';
  ctx.fillRect(size * 0.24, size * 0.06, size * 0.13, size * 0.88);
  ctx.fillRect(size * 0.63, size * 0.06, size * 0.13, size * 0.88);

  // Outer hazard frame with corner chevrons
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = size * 0.044;
  ctx.strokeRect(size * 0.07, size * 0.07, size * 0.86, size * 0.86);

  ctx.strokeStyle = 'rgba(15,23,32,0.55)';
  ctx.lineWidth = size * 0.012;
  ctx.strokeRect(size * 0.11, size * 0.11, size * 0.78, size * 0.78);

  // Dashed inner bay circle
  ctx.save();
  ctx.setLineDash([size * 0.06, size * 0.032]);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = size * 0.025;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Bold armor repair cross emblem with recessed dark halo
  const arm = size * 0.36;
  const thick = size * 0.1;
  ctx.fillStyle = 'rgba(10,16,24,0.45)';
  ctx.fillRect(size / 2 - thick / 2 - 2, size / 2 - arm / 2 - 2, thick + 4, arm + 4);
  ctx.fillRect(size / 2 - arm / 2 - 2, size / 2 - thick / 2 - 2, arm + 4, thick + 4);

  ctx.fillStyle = '#34d399';
  ctx.fillRect(size / 2 - thick / 2, size / 2 - arm / 2, thick, arm);
  ctx.fillRect(size / 2 - arm / 2, size / 2 - thick / 2, arm, thick);

  // Corner tie-down bolts
  for (const [bx, by] of [
    [0.15, 0.15],
    [0.85, 0.15],
    [0.15, 0.85],
    [0.85, 0.85],
  ]) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(size * bx, size * by, size * 0.026, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(size * bx, size * by, size * 0.015, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(241,245,249,0.92)';
  ctx.font = `bold ${Math.floor(size * 0.088)}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText('REPAIR BAY', size / 2, size * 0.89);

  return finishTexture(c, 1, 1, aniso, true, true);
}

function createConcreteTexture(
  size: number,
  aniso: number,
  baseHex: string,
  seamAlpha: number,
  seed: number,
  isArmor = false
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle tonal mottling (cast concrete aggregate or rolled steel patina)
  for (let i = 0; i < 360; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * (size * (isArmor ? 0.045 : 0.068));
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.055)' : 'rgba(12,18,28,0.075)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine brushed steel streaks on armor plate OR mineral pore grit on concrete
  if (isArmor) {
    for (let y = 0; y < size; y += 2) {
      const a = 0.03 + rand() * 0.05;
      ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(8,14,22,${a})`;
      ctx.fillRect(0, y, size, 1);
    }
    // Chipped paint edge micro-scratches
    ctx.strokeStyle = 'rgba(218,232,248,0.22)';
    ctx.lineWidth = Math.max(1, size / 240);
    for (let i = 0; i < 18; i++) {
      const sx = rand() * size;
      const sy = rand() * size;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * size * 0.14, sy + (rand() - 0.5) * size * 0.06);
      ctx.stroke();
    }
  } else {
    // Rainwater weathering & rust drip streaks from panel seams
    for (let i = 0; i < 28; i++) {
      const x = rand() * size;
      const startY = rand() > 0.45 ? 0 : size * 0.5;
      const w = 1 + rand() * (size * 0.022);
      const h = size * (0.16 + rand() * 0.45);
      const g = ctx.createLinearGradient(0, startY, 0, startY + h);
      g.addColorStop(0, rand() > 0.7 ? 'rgba(84,48,26,0.16)' : 'rgba(12,18,28,0.17)');
      g.addColorStop(1, 'rgba(12,18,28,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, startY, w, h);
    }
    // Hairline structural stress cracks
    ctx.strokeStyle = 'rgba(15,20,28,0.26)';
    ctx.lineWidth = Math.max(1, size / 256);
    for (let i = 0; i < 5; i++) {
      let cx = rand() * size;
      let cy = rand() * size;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let k = 0; k < 5; k++) {
        cx += (rand() - 0.5) * size * 0.12;
        cy += (rand() - 0.5) * size * 0.12;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }

  // Beveled panel expansion joints (dark groove + bright sunlit bevel highlight)
  const step = size / 2;
  const lw = Math.max(1.5, size / 110);
  ctx.strokeStyle = `rgba(10,16,24,${seamAlpha})`;
  ctx.lineWidth = lw;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.strokeStyle = isArmor ? 'rgba(235,245,255,0.24)' : 'rgba(255,255,255,0.16)';
  ctx.lineWidth = Math.max(1, lw * 0.7);
  for (let i = 0; i < size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i + lw + 1, 0);
    ctx.lineTo(i + lw + 1, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i + lw + 1);
    ctx.lineTo(size, i + lw + 1);
    ctx.stroke();
  }

  // Formwork tie-rod sockets / armor corner hex-bolts
  const inset = size * 0.075;
  const br = Math.max(2.0, size / 78);
  for (let gx = 0; gx < 2; gx++) {
    for (let gy = 0; gy < 2; gy++) {
      const bx = gx * step;
      const by = gy * step;
      for (const [dx, dy] of [
        [inset, inset],
        [step - inset, inset],
        [inset, step - inset],
        [step - inset, step - inset],
      ]) {
        ctx.fillStyle = 'rgba(10,16,24,0.52)';
        ctx.beginPath();
        ctx.arc(bx + dx, by + dy, br * 1.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isArmor ? 'rgba(180,196,214,0.45)' : 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.arc(bx + dx - br * 0.25, by + dy - br * 0.25, br * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Subtle base-edge frost/grime ambient occlusion gradient
  const topAO = ctx.createLinearGradient(0, 0, 0, size * 0.14);
  topAO.addColorStop(0, 'rgba(10,16,24,0.18)');
  topAO.addColorStop(1, 'rgba(10,16,24,0)');
  ctx.fillStyle = topAO;
  ctx.fillRect(0, 0, size, size * 0.14);

  const frost = ctx.createLinearGradient(0, size * 0.74, 0, size);
  frost.addColorStop(0, 'rgba(226,238,248,0)');
  frost.addColorStop(1, isArmor ? 'rgba(12,18,26,0.22)' : 'rgba(228,240,250,0.34)');
  ctx.fillStyle = frost;
  ctx.fillRect(0, size * 0.74, size, size * 0.26);

  return finishTexture(c, 1, 1, aniso);
}

function createAsphaltTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(303);
  ctx.fillStyle = '#343d48';
  ctx.fillRect(0, 0, size, size);

  // Subtle weathered tire-wear tonal bands
  const wear = ctx.createLinearGradient(0, 0, size, 0);
  wear.addColorStop(0, 'rgba(18,22,28,0.18)');
  wear.addColorStop(0.28, 'rgba(255,255,255,0.03)');
  wear.addColorStop(0.5, 'rgba(18,22,28,0.2)');
  wear.addColorStop(0.75, 'rgba(255,255,255,0.03)');
  wear.addColorStop(1, 'rgba(18,22,28,0.18)');
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, size, size);

  // Crisp crushed mineral aggregate speckles
  for (let i = 0; i < size * 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = 36 + Math.floor(rand() * 54);
    ctx.fillStyle = `rgba(${shade},${shade + 4},${shade + 10},0.52)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Tar-sealed cracks with darker glossy seam & bright crumbled edge
  for (let i = 0; i < 8; i++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.strokeStyle = 'rgba(12,15,20,0.52)';
    ctx.lineWidth = Math.max(1.5, size / 140);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * size * 0.16;
      cy += (rand() - 0.5) * size * 0.16;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Light frost/dust patches on weathered tarmac
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = 'rgba(218,232,246,0.12)';
    ctx.fillRect(rand() * size, rand() * size, 6 + rand() * 24, 3 + rand() * 8);
  }

  return finishTexture(c, 4, 4, aniso);
}

function createHelipadTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(818);
  ctx.fillStyle = '#363f4c';
  ctx.fillRect(0, 0, size, size);

  // Tarmac micro-grit
  for (let i = 0; i < size * 5; i++) {
    const shade = 44 + Math.floor(rand() * 32);
    ctx.fillStyle = `rgba(${shade},${shade + 5},${shade + 10},0.35)`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Concrete pad expansion joints
  ctx.strokeStyle = 'rgba(12,18,28,0.46)';
  ctx.lineWidth = Math.max(2, size / 96);
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // Rotor downwash circular scorch/wear ring
  const scorch = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.44);
  scorch.addColorStop(0, 'rgba(15,20,28,0.28)');
  scorch.addColorStop(0.7, 'rgba(15,20,28,0.08)');
  scorch.addColorStop(1, 'rgba(15,20,28,0)');
  ctx.fillStyle = scorch;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = size * 0.044;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.4, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([size * 0.05, size * 0.03]);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = size * 0.018;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.32, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Corner landing lights markers
  for (const [lx, ly] of [
    [0.12, 0.12],
    [0.88, 0.12],
    [0.12, 0.88],
    [0.88, 0.88],
  ]) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(size * lx, size * ly, size * 0.036, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(size * lx, size * ly, size * 0.018, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#f8fafc';
  const barW = size * 0.075;
  const hH = size * 0.34;
  const hW = size * 0.28;
  ctx.fillRect(size / 2 - hW / 2, size / 2 - hH / 2, barW, hH);
  ctx.fillRect(size / 2 + hW / 2 - barW, size / 2 - hH / 2, barW, hH);
  ctx.fillRect(size / 2 - hW / 2, size / 2 - barW * 0.45, hW, barW * 0.9);

  return finishTexture(c, 1, 1, aniso, true, true);
}

function createContainerTexture(
  size: number,
  aniso: number,
  baseHex: string,
  stripeHex: string,
  label: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(label.charCodeAt(0) * 97 + label.length);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // High-contrast 3D-shaded trapezoidal steel corrugation ribs
  const ribs = 16;
  const ribW = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    const grad = ctx.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.42)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.26)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.68, 'rgba(0,0,0,0.12)');
    grad.addColorStop(0.86, 'rgba(0,0,0,0.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0.46)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, ribW, size);
  }

  // Heavy top & bottom structural steel header rails + corner casting blocks
  ctx.fillStyle = 'rgba(12,18,28,0.58)';
  ctx.fillRect(0, 0, size, size * 0.09);
  ctx.fillRect(0, size * 0.91, size, size * 0.09);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, size * 0.09, size, Math.max(1.5, size * 0.012));
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, size * 0.9, size, Math.max(1.5, size * 0.012));

  // Corner ISO twist-lock castings
  const cc = size * 0.095;
  ctx.fillStyle = 'rgba(20,28,38,0.75)';
  for (const [cx, cy] of [
    [0, 0],
    [size - cc, 0],
    [0, size - cc],
    [size - cc, size - cc],
  ]) {
    ctx.fillRect(cx, cy, cc, cc);
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(cx + cc * 0.28, cy + cc * 0.28, cc * 0.44, cc * 0.44);
    ctx.fillStyle = 'rgba(20,28,38,0.75)';
  }

  // Painted logistics stripe & technical data placard
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, size * 0.72, size, size * 0.075);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, size * 0.795, size, size * 0.014);

  // Subtle dark stencil backing plate
  ctx.fillStyle = 'rgba(10,16,24,0.26)';
  ctx.fillRect(size * 0.06, size * 0.19, size * 0.56, size * 0.29);

  ctx.fillStyle = 'rgba(248,250,252,0.9)';
  ctx.font = `bold ${Math.floor(size * 0.12)}px monospace`;
  ctx.fillText(label, size * 0.08, size * 0.32);
  ctx.font = `bold ${Math.floor(size * 0.052)}px monospace`;
  ctx.fillStyle = 'rgba(248,250,252,0.65)';
  ctx.fillText('LINUX LOGISTICS // 20T', size * 0.08, size * 0.43);

  // Small warning diamond placard on right side
  ctx.save();
  ctx.translate(size * 0.84, size * 0.31);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-size * 0.045, -size * 0.045, size * 0.09, size * 0.09);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = Math.max(1.5, size / 140);
  ctx.strokeRect(-size * 0.036, -size * 0.036, size * 0.072, size * 0.072);
  ctx.restore();

  // Weathered edge scratches, rust drips & frost patina
  for (let i = 0; i < 110; i++) {
    const r = rand();
    ctx.fillStyle =
      r > 0.62
        ? 'rgba(226,238,248,0.16)'
        : r > 0.28
          ? 'rgba(72,34,14,0.22)'
          : 'rgba(20,24,30,0.22)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 16, 2 + rand() * 4);
  }

  return finishTexture(c, 1, 1, aniso);
}

function createHazardStripeTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(404);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1a2028';
  const stripe = size / 4;
  for (let i = -size; i < size * 2; i += stripe) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + stripe * 0.5, 0);
    ctx.lineTo(i - size + stripe * 0.5, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }
  // Metallic bevel & scuff wear
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(0, 0, size, size * 0.14);
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  ctx.fillRect(0, size * 0.86, size, size * 0.14);
  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(20,20,20,0.18)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 8, 2);
  }
  return finishTexture(c, 2, 1, aniso);
}

function createGunWoodTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(909);
  ctx.fillStyle = '#6e3d1e';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const lam = Math.sin(y * 0.34) * 14;
    const wave = Math.sin(y * 0.11) * 16 + (rand() - 0.5) * 9;
    const r = Math.max(40, Math.min(180, Math.round(112 + wave + lam)));
    const g = Math.max(20, Math.min(120, Math.round(58 + (wave + lam) * 0.56)));
    const b = Math.max(10, Math.min(80, Math.round(25 + (wave + lam) * 0.28)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 1);
  }
  // Fine horizontal walnut/birch resin pores
  for (let i = 0; i < size * 2; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(34,14,4,0.22)' : 'rgba(205,132,74,0.14)';
    ctx.fillRect(rand() * size, rand() * size, 8 + rand() * 24, 1);
  }
  return finishTexture(c, 1, 1, aniso);
}

function createWoodCrateTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(555);
  ctx.fillStyle = '#966d42';
  ctx.fillRect(0, 0, size, size);

  const planks = 6;
  const pH = size / planks;
  for (let i = 0; i < planks; i++) {
    const shade = (rand() - 0.5) * 24;
    const r = Math.round(150 + shade);
    const g = Math.round(108 + shade * 0.8);
    const b = Math.round(64 + shade * 0.5);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, i * pH, size, pH - 2);
    // Plank fiber grain
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = k % 2 === 0 ? 'rgba(58,34,14,0.14)' : 'rgba(235,198,148,0.1)';
      ctx.fillRect(0, i * pH + (k + 0.5) * (pH / 5.5), size, 1.5);
    }
    // Chamfer highlight & recessed groove shadow
    ctx.fillStyle = 'rgba(255,232,196,0.14)';
    ctx.fillRect(0, i * pH + 1, size, 1.5);
    ctx.fillStyle = 'rgba(24,14,6,0.6)';
    ctx.fillRect(0, (i + 1) * pH - 2, size, 2.2);
  }

  // Diagonal reinforcement strut with soft drop shadow
  const f = size * 0.1;
  ctx.beginPath();
  ctx.moveTo(f + 3, f + 3);
  ctx.lineTo(size - f + 3, size - f + 3);
  ctx.strokeStyle = 'rgba(18,10,4,0.34)';
  ctx.lineWidth = f * 0.78;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(f, f);
  ctx.lineTo(size - f, size - f);
  ctx.strokeStyle = '#7c5630';
  ctx.lineWidth = f * 0.72;
  ctx.stroke();

  // Outer perimeter wooden frame with inner shadow bevel
  ctx.strokeStyle = 'rgba(20,12,6,0.38)';
  ctx.lineWidth = f * 1.15;
  ctx.strokeRect(f / 2, f / 2, size - f, size - f);
  ctx.strokeStyle = '#6b4927';
  ctx.lineWidth = f;
  ctx.strokeRect(f / 2, f / 2, size - f, size - f);

  // Heavy steel corner brackets + rivets
  const bk = size * 0.125;
  for (const [bx, by] of [
    [0, 0],
    [size - bk, 0],
    [0, size - bk],
    [size - bk, size - bk],
  ]) {
    ctx.fillStyle = '#2d3948';
    ctx.fillRect(bx, by, bk, bk);
    ctx.fillStyle = 'rgba(226,238,248,0.28)';
    ctx.beginPath();
    ctx.arc(bx + bk * 0.5, by + bk * 0.5, bk * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(18,18,18,0.68)';
  ctx.font = `bold ${Math.floor(size * 0.105)}px monospace`;
  ctx.fillText('TUX-AMMO', size * 0.16, size * 0.28);
  ctx.font = `bold ${Math.floor(size * 0.055)}px monospace`;
  ctx.fillText('5.45 // LOT-74', size * 0.16, size * 0.36);

  return finishTexture(c, 1, 1, aniso);
}

function createSandbagTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(777);
  ctx.fillStyle = '#a69474';
  ctx.fillRect(0, 0, size, size);

  // Crisp woven burlap hessian crosshatch
  ctx.fillStyle = 'rgba(54,44,28,0.18)';
  const step = Math.max(3, Math.floor(size / 40));
  for (let x = 0; x < size; x += step) ctx.fillRect(x, 0, 1, size);
  for (let y = 0; y < size; y += step) ctx.fillRect(0, y, size, 1);

  const rows = 4;
  const rH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rH;
    // Plump cylindrical pillow shading across each course
    const g = ctx.createLinearGradient(0, y, 0, y + rH);
    g.addColorStop(0, 'rgba(24,18,10,0.42)');
    g.addColorStop(0.22, 'rgba(255,248,232,0.22)');
    g.addColorStop(0.55, 'rgba(0,0,0,0)');
    g.addColorStop(0.86, 'rgba(30,22,12,0.34)');
    g.addColorStop(1, 'rgba(18,12,6,0.52)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, rH);

    // Individual plump sack end-pinches & vertical shadows
    const offset = (r % 2) * (size / 4);
    for (let x = offset; x < size; x += size / 2) {
      const gx = ctx.createLinearGradient(x - size * 0.06, 0, x + size * 0.06, 0);
      gx.addColorStop(0, 'rgba(24,18,10,0)');
      gx.addColorStop(0.5, 'rgba(20,14,8,0.56)');
      gx.addColorStop(1, 'rgba(24,18,10,0)');
      ctx.fillStyle = gx;
      ctx.fillRect(x - size * 0.06, y, size * 0.12, rH);
    }

    ctx.strokeStyle = 'rgba(32,24,14,0.62)';
    ctx.lineWidth = Math.max(2, size / 68);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  // Subtle frost/dust speckles on upper bag ledges
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = 'rgba(235,244,252,0.18)';
    ctx.fillRect(rand() * size, rand() * size * 0.44, 4 + rand() * 14, 2 + rand() * 5);
  }

  return finishTexture(c, 2, 1, aniso);
}

function createVestTexture(size: number, aniso: number, team: 'blue' | 'red'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const isBlue = team === 'blue';
  ctx.fillStyle = isBlue ? '#172536' : '#301920';
  ctx.fillRect(0, 0, size, size);

  // Ripstop Cordura micro-grid weave
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  const grid = Math.max(4, Math.floor(size / 32));
  for (let x = 0; x < size; x += grid) ctx.fillRect(x, 0, 1, size);
  for (let y = 0; y < size; y += grid) ctx.fillRect(0, y, size, 1);

  // 3D-shaded horizontal MOLLE PALS webbing straps with bar-tack stitching
  const rows = 9;
  const rowH = size / rows;
  for (let i = 0; i < rows; i++) {
    const ry = i * rowH + 2;
    const strapH = rowH * 0.48;
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, ry + strapH, size, 2);
    ctx.fillStyle = isBlue ? '#28415c' : '#522833';
    ctx.fillRect(0, ry, size, strapH);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(0, ry, size, 1.5);
  }

  // Vertical MOLLE bar-tack dividers
  ctx.strokeStyle = 'rgba(8,12,18,0.48)';
  ctx.lineWidth = Math.max(2, size / 96);
  for (let x = 0; x < size; x += size / 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  // Bright team IFF strip with recessed seam
  ctx.fillStyle = isBlue ? '#0ea5e9' : '#ef4444';
  ctx.fillRect(0, size * 0.13, size, size * 0.09);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, size * 0.13, size, size * 0.015);

  // Tactical velcro morale patch + Linux root/shell emblem
  ctx.save();
  ctx.translate(size * 0.5, size * 0.53);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.arc(0, 2, size * 0.185, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isBlue ? '#38bdf8' : '#f87171';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.175, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d1524';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.125, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = `bold ${Math.floor(size * 0.13)}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isBlue ? '#>' : '/>', 0, 1);
  ctx.restore();

  return finishTexture(c, 1, 1, aniso);
}

function createHoloReticleTexture(
  colorMain: string,
  colorGlow: string,
  style: 'eotech' | 'chevron' | 'lmg'
): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.shadowColor = colorGlow;
  ctx.shadowBlur = 10;
  ctx.strokeStyle = colorMain;
  ctx.fillStyle = colorMain;
  ctx.lineCap = 'round';

  if (style === 'eotech') {
    const r = 64;
    ctx.lineWidth = 4.2;
    const gap = 0.22;
    for (let k = 0; k < 4; k++) {
      const a0 = k * (Math.PI / 2) + gap;
      const a1 = (k + 1) * (Math.PI / 2) - gap;
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a1);
      ctx.stroke();
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * (r - 12), cy + dy * (r - 12));
      ctx.lineTo(cx + dx * (r + 14), cy + dy * (r + 14));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'chevron') {
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy + 20);
    ctx.lineTo(cx, cy - 2);
    ctx.lineTo(cx + 26, cy + 20);
    ctx.stroke();

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx - 72, cy);
    ctx.lineTo(cx - 42, cy);
    ctx.moveTo(cx + 42, cy);
    ctx.lineTo(cx + 72, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 52, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 52, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();

    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 78, cy);
    ctx.lineTo(cx - 18, cy);
    ctx.moveTo(cx + 18, cy);
    ctx.lineTo(cx + 78, cy);
    ctx.moveTo(cx, cy + 16);
    ctx.lineTo(cx, cy + 62);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 5.0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return finishTexture(c, 1, 1, 4, true, true);
}

function createFlagEmblemTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven fabric horizontal texture
  ctx.fillStyle = 'rgba(0,0,0,0.035)';
  for (let y = 0; y < size; y += 4) ctx.fillRect(0, y, size, 1);

  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 0, size, size * 0.13);
  ctx.fillRect(0, size * 0.87, size, size * 0.13);

  // Crisp stitched emblem ring
  ctx.strokeStyle = 'rgba(15,23,42,0.34)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.5, size * 0.3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(15,23,42,0.68)';
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.56, size * 0.17, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.31, size * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.59, size * 0.1, size * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff9900';
  ctx.beginPath();
  ctx.moveTo(size * 0.45, size * 0.34);
  ctx.lineTo(size * 0.55, size * 0.34);
  ctx.lineTo(size * 0.5, size * 0.41);
  ctx.closePath();
  ctx.fill();

  return finishTexture(c, 1, 1, 2, true, true);
}

function createMuzzleFlashTexture(): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
  glow.addColorStop(0, 'rgba(255,255,250,1)');
  glow.addColorStop(0.22, 'rgba(255,232,148,0.96)');
  glow.addColorStop(0.55, 'rgba(255,126,28,0.48)');
  glow.addColorStop(0.84, 'rgba(255,68,0,0.12)');
  glow.addColorStop(1, 'rgba(255,60,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    const spikeGrad = ctx.createLinearGradient(0, 0, cx * 0.94, 0);
    spikeGrad.addColorStop(0, 'rgba(255,255,236,0.98)');
    spikeGrad.addColorStop(0.55, 'rgba(255,204,96,0.75)');
    spikeGrad.addColorStop(1, 'rgba(255,110,20,0)');
    ctx.fillStyle = spikeGrad;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(cx * 0.95, 0);
    ctx.lineTo(0, 6.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const [c, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.68)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.2)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBulletDecalTexture(): THREE.CanvasTexture {
  const size = 64;
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(991);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  // Outer smoky scorch halo
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx * 0.92);
  halo.addColorStop(0, 'rgba(10,12,16,0.92)');
  halo.addColorStop(0.36, 'rgba(24,28,34,0.72)');
  halo.addColorStop(0.68, 'rgba(42,46,52,0.26)');
  halo.addColorStop(1, 'rgba(42,46,52,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, cx * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // Radial spall / hairline fracture rays
  ctx.strokeStyle = 'rgba(18,22,28,0.62)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const len = cx * (0.48 + rand() * 0.38);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * 4, cy + Math.sin(ang) * 4);
    ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Bright chipped rim + pitch-black deep bullet cavity
  ctx.strokeStyle = 'rgba(180,188,198,0.42)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, cx * 0.28, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(6,8,12,0.98)';
  ctx.beginPath();
  ctx.arc(cx, cy, cx * 0.22, 0, Math.PI * 2);
  ctx.fill();

  return finishTexture(c, 1, 1, 2, true, true);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const [c, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
  g.addColorStop(0, 'rgba(8,14,24,0.62)');
  g.addColorStop(0.52, 'rgba(10,16,26,0.34)');
  g.addColorStop(0.82, 'rgba(10,16,26,0.09)');
  g.addColorStop(1, 'rgba(10,16,26,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finishTexture(c, 1, 1, 1, true, true);
}

function createShockRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;
  const g = ctx.createRadialGradient(cx, cy, cx * 0.22, cx, cy, cx);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.54, 'rgba(255,220,160,0.16)');
  g.addColorStop(0.76, 'rgba(255,248,225,0.94)');
  g.addColorStop(0.89, 'rgba(255,180,90,0.52)');
  g.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finishTexture(c, 1, 1, 1, true, true);
}

function createBumpMapTexture(
  kind: 'concrete' | 'corrugated' | 'wood' | 'armor',
  size: number,
  aniso: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(kind === 'concrete' ? 1201 : kind === 'corrugated' ? 1301 : kind === 'wood' ? 1401 : 1501);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (kind === 'corrugated') {
    const ribs = 16;
    const ribW = size / ribs;
    for (let i = 0; i < ribs; i++) {
      const x = i * ribW;
      const grad = ctx.createLinearGradient(x, 0, x + ribW, 0);
      grad.addColorStop(0, '#2a2a2a');
      grad.addColorStop(0.24, '#e4e4e4');
      grad.addColorStop(0.55, '#dcdcdc');
      grad.addColorStop(0.82, '#3a3a3a');
      grad.addColorStop(1, '#262626');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, ribW, size);
    }
    ctx.fillStyle = '#b4b4b4';
    ctx.fillRect(0, 0, size, size * 0.088);
    ctx.fillRect(0, size * 0.912, size, size * 0.088);
  } else if (kind === 'wood') {
    const planks = 6;
    const pH = size / planks;
    for (let i = 0; i < planks; i++) {
      const base = 132 + Math.floor((rand() - 0.5) * 26);
      ctx.fillStyle = `rgb(${base},${base},${base})`;
      ctx.fillRect(0, i * pH, size, pH - 2);
      ctx.fillStyle = '#202020';
      ctx.fillRect(0, (i + 1) * pH - 2, size, 2.5);
    }
    const f = size * 0.1;
    ctx.strokeStyle = '#d8d8d8';
    ctx.lineWidth = f;
    ctx.strokeRect(f / 2, f / 2, size - f, size - f);
    ctx.beginPath();
    ctx.moveTo(f, f);
    ctx.lineTo(size - f, size - f);
    ctx.strokeStyle = '#c8c8c8';
    ctx.lineWidth = f * 0.72;
    ctx.stroke();
  } else {
    // Concrete or Armor plate recessed joints + bolts + surface grain
    for (let i = 0; i < size * 10; i++) {
      const v = 110 + Math.floor(rand() * 38);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
    const step = size / 2;
    ctx.strokeStyle = '#1c1c1c';
    ctx.lineWidth = Math.max(2, size / 96);
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    const inset = size * 0.075;
    const br = Math.max(2, size / 75);
    for (let gx = 0; gx < 2; gx++) {
      for (let gy = 0; gy < 2; gy++) {
        const bx = gx * step;
        const by = gy * step;
        for (const [dx, dy] of [
          [inset, inset],
          [step - inset, inset],
          [inset, step - inset],
          [step - inset, step - inset],
        ]) {
          ctx.fillStyle = kind === 'armor' ? '#e6e6e6' : '#262626';
          ctx.beginPath();
          ctx.arc(bx + dx, by + dy, br, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  return finishTexture(c, 1, 1, aniso, false);
}

export function createTextureLibrary(size: number, maxAnisotropy: number): TextureLibrary {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const texSize = Math.max(128, Math.min(512, size));
  const bumpSize = Math.min(256, texSize);

  const snowGround = createSnowTexture(texSize, aniso);
  const desertGround = createDesertGroundTexture(texSize, aniso);
  const repairPad = createRepairPadTexture(texSize, aniso);
  const concrete = createConcreteTexture(texSize, aniso, '#96a1ad', 0.42, 201, false);
  const concreteDark = createConcreteTexture(texSize, aniso, '#5b6674', 0.52, 202, false);
  const asphalt = createAsphaltTexture(texSize, aniso);
  const helipad = createHelipadTexture(texSize, aniso);
  const woodCrate = createWoodCrateTexture(texSize, aniso);
  const sandbag = createSandbagTexture(texSize, aniso);
  const containerBlue = createContainerTexture(texSize, aniso, '#24588c', '#38bdf8', 'KRNL-01');
  const containerRed = createContainerTexture(texSize, aniso, '#8c2d2d', '#f59e0b', 'ROOT-99');
  const containerOlive = createContainerTexture(texSize, aniso, '#3c5540', '#d9f99d', 'GNU-42');
  const containerHazard = createContainerTexture(texSize, aniso, '#b4741c', '#18181b', 'BASH-07');
  const hangarMetal = createContainerTexture(texSize, aniso, '#647180', '#38bdf8', 'BAY-A');
  const armorPlate = createConcreteTexture(texSize, aniso, '#3d4c5b', 0.58, 808, true);
  const hazardStripe = createHazardStripeTexture(Math.min(256, texSize), aniso);
  const gunWood = createGunWoodTexture(Math.min(256, texSize), aniso);
  const muzzleFlash = createMuzzleFlashTexture();
  const softParticle = createSoftParticleTexture();
  const vestBlue = createVestTexture(Math.min(256, texSize), aniso, 'blue');
  const vestRed = createVestTexture(Math.min(256, texSize), aniso, 'red');
  const reticleHoloCyan = createHoloReticleTexture('#38f2ff', '#00d4ff', 'eotech');
  const reticleReflexAmber = createHoloReticleTexture('#ffbf24', '#ff7b00', 'chevron');
  const reticleLmgGreen = createHoloReticleTexture('#34f5a8', '#00d97e', 'lmg');
  const flagEmblem = createFlagEmblemTexture();
  const bumpConcrete = createBumpMapTexture('concrete', bumpSize, aniso);
  const bumpCorrugated = createBumpMapTexture('corrugated', bumpSize, aniso);
  const bumpWood = createBumpMapTexture('wood', bumpSize, aniso);
  const bumpArmor = createBumpMapTexture('armor', bumpSize, aniso);
  const bulletDecal = createBulletDecalTexture();
  const contactShadow = createContactShadowTexture();
  const shockRing = createShockRingTexture();

  const all = [
    snowGround,
    desertGround,
    repairPad,
    concrete,
    concreteDark,
    asphalt,
    helipad,
    woodCrate,
    sandbag,
    containerBlue,
    containerRed,
    containerOlive,
    containerHazard,
    hangarMetal,
    armorPlate,
    hazardStripe,
    gunWood,
    muzzleFlash,
    softParticle,
    vestBlue,
    vestRed,
    reticleHoloCyan,
    reticleReflexAmber,
    reticleLmgGreen,
    flagEmblem,
    bumpConcrete,
    bumpCorrugated,
    bumpWood,
    bumpArmor,
    bulletDecal,
    contactShadow,
    shockRing,
  ];

  return {
    snowGround,
    desertGround,
    repairPad,
    concrete,
    concreteDark,
    asphalt,
    helipad,
    woodCrate,
    sandbag,
    containerBlue,
    containerRed,
    containerOlive,
    containerHazard,
    hangarMetal,
    armorPlate,
    hazardStripe,
    gunWood,
    muzzleFlash,
    softParticle,
    vestBlue,
    vestRed,
    reticleHoloCyan,
    reticleReflexAmber,
    reticleLmgGreen,
    flagEmblem,
    bumpConcrete,
    bumpCorrugated,
    bumpWood,
    bumpArmor,
    bulletDecal,
    contactShadow,
    shockRing,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
