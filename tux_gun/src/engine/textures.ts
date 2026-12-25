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
  dispose: () => void;
}

function createSnowTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(101);
  ctx.fillStyle = '#e0eaf4';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 85; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = size * (0.2 + rand() * 0.5);
    const h = size * (0.03 + rand() * 0.075);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0.34)');
    grad.addColorStop(0.5, 'rgba(176,200,224,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    for (const ox of [-size, 0, size]) {
      ctx.fillRect(x - w * 0.5 + ox, y, w, h);
    }
  }

  const dots = Math.floor(size * size * 0.055);
  for (let i = 0; i < dots; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const r = rand();
    ctx.fillStyle =
      r > 0.65 ? 'rgba(255,255,255,0.45)' : r > 0.25 ? 'rgba(155,180,204,0.2)' : 'rgba(128,154,182,0.24)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finishTexture(c, 34, 34, aniso);
}

function createDesertGroundTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(419);
  ctx.fillStyle = '#d8be92';
  ctx.fillRect(0, 0, size, size);

  // Wind-rippled arid sand/earth striations
  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = size * (0.24 + rand() * 0.52);
    const h = size * (0.025 + rand() * 0.055);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,242,216,0.28)');
    grad.addColorStop(0.5, 'rgba(154,116,74,0.2)');
    grad.addColorStop(1, 'rgba(255,242,216,0)');
    ctx.fillStyle = grad;
    for (const ox of [-size, 0, size]) {
      ctx.fillRect(x - w * 0.5 + ox, y, w, h);
    }
  }

  // Grit & desert pebbles
  const dots = Math.floor(size * size * 0.06);
  for (let i = 0; i < dots; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const r = rand();
    ctx.fillStyle =
      r > 0.68 ? 'rgba(255,246,226,0.34)' : r > 0.25 ? 'rgba(130,96,58,0.22)' : 'rgba(92,66,40,0.28)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finishTexture(c, 48, 48, aniso);
}

function createRepairPadTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#2d3744';
  ctx.fillRect(0, 0, size, size);

  // Outer hazard frame
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = size * 0.045;
  ctx.strokeRect(size * 0.07, size * 0.07, size * 0.86, size * 0.86);

  // Dashed inner bay circle
  ctx.save();
  ctx.setLineDash([size * 0.06, size * 0.035]);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = size * 0.024;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Bold armor repair cross/wrench emblem
  ctx.fillStyle = '#34d399';
  const arm = size * 0.36;
  const thick = size * 0.1;
  ctx.fillRect(size / 2 - thick / 2, size / 2 - arm / 2, thick, arm);
  ctx.fillRect(size / 2 - arm / 2, size / 2 - thick / 2, arm, thick);

  ctx.fillStyle = 'rgba(241,245,249,0.9)';
  ctx.font = `bold ${Math.floor(size * 0.09)}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText('REPAIR BAY', size / 2, size * 0.88);

  return finishTexture(c, 1, 1, aniso, true, true);
}

function createConcreteTexture(
  size: number,
  aniso: number,
  baseHex: string,
  seamAlpha: number,
  seed: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(seed);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + rand() * (size * 0.07);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(15,23,42,0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 24; i++) {
    const x = rand() * size;
    const w = 1 + rand() * (size * 0.025);
    const h = size * (0.2 + rand() * 0.55);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(15,23,42,0.14)');
    g.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, h);
  }

  const step = size / 2;
  const lw = Math.max(1, size / 128);
  ctx.strokeStyle = `rgba(12,18,28,${seamAlpha})`;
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
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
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

  const inset = size * 0.07;
  const br = Math.max(1.8, size / 85);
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
        ctx.fillStyle = 'rgba(15,23,36,0.45)';
        ctx.beginPath();
        ctx.arc(bx + dx, by + dy, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(bx + dx - br * 0.25, by + dy - br * 0.25, br * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const frost = ctx.createLinearGradient(0, size * 0.74, 0, size);
  frost.addColorStop(0, 'rgba(226,238,248,0)');
  frost.addColorStop(1, 'rgba(228,240,250,0.34)');
  ctx.fillStyle = frost;
  ctx.fillRect(0, size * 0.74, size, size * 0.26);

  return finishTexture(c, 1, 1, aniso);
}

function createAsphaltTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(303);
  ctx.fillStyle = '#363f4b';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < size * 14; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = 42 + Math.floor(rand() * 44);
    ctx.fillStyle = `rgba(${shade},${shade + 4},${shade + 10},0.48)`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(15,20,28,0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * size * 0.16;
      cy += (rand() - 0.5) * size * 0.16;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  for (let i = 0; i < 32; i++) {
    ctx.fillStyle = 'rgba(218,232,246,0.11)';
    ctx.fillRect(rand() * size, rand() * size, 6 + rand() * 22, 3 + rand() * 8);
  }

  return finishTexture(c, 4, 4, aniso);
}

function createHelipadTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#38414e';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(15,23,35,0.42)';
  ctx.lineWidth = Math.max(2, size / 96);
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = size * 0.042;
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

  const ribs = 16;
  const ribW = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    const grad = ctx.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.34)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.2)');
    grad.addColorStop(0.52, 'rgba(0,0,0,0.02)');
    grad.addColorStop(0.84, 'rgba(0,0,0,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, ribW, size);
  }

  ctx.fillStyle = 'rgba(15,23,42,0.52)';
  ctx.fillRect(0, 0, size, size * 0.085);
  ctx.fillRect(0, size * 0.915, size, size * 0.085);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, size * 0.085, size, Math.max(1, size * 0.01));

  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, size * 0.72, size, size * 0.075);

  ctx.fillStyle = 'rgba(248,250,252,0.86)';
  ctx.font = `bold ${Math.floor(size * 0.12)}px monospace`;
  ctx.fillText(label, size * 0.08, size * 0.32);
  ctx.font = `bold ${Math.floor(size * 0.055)}px monospace`;
  ctx.fillStyle = 'rgba(248,250,252,0.55)';
  ctx.fillText('LINUX LOGISTICS // 20T', size * 0.08, size * 0.43);

  for (let i = 0; i < 85; i++) {
    ctx.fillStyle = rand() > 0.45 ? 'rgba(226,238,248,0.15)' : 'rgba(28,18,12,0.18)';
    ctx.fillRect(rand() * size, rand() * size, 3 + rand() * 14, 2 + rand() * 4);
  }

  return finishTexture(c, 1, 1, aniso);
}

function createHazardStripeTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1e242c';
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
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 0, size, size * 0.15);
  return finishTexture(c, 2, 1, aniso);
}

function createGunWoodTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(909);
  ctx.fillStyle = '#734222';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.14) * 14 + (rand() - 0.5) * 10;
    ctx.fillStyle = `rgba(${104 + wave},${56 + wave * 0.6},${26 + wave * 0.3},0.55)`;
    ctx.fillRect(0, y, size, 2);
  }
  return finishTexture(c, 1, 1, aniso);
}

function createWoodCrateTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(555);
  ctx.fillStyle = '#9c7448';
  ctx.fillRect(0, 0, size, size);

  const planks = 6;
  const pH = size / planks;
  for (let i = 0; i < planks; i++) {
    const shade = (rand() - 0.5) * 22;
    ctx.fillStyle = `rgb(${152 + shade},${112 + shade * 0.8},${68 + shade * 0.5})`;
    ctx.fillRect(0, i * pH, size, pH - 2);
    ctx.fillStyle = 'rgba(65,40,18,0.14)';
    ctx.fillRect(0, i * pH + pH * 0.35, size, 2);
    ctx.fillStyle = 'rgba(30,18,8,0.52)';
    ctx.fillRect(0, (i + 1) * pH - 2, size, 2);
  }

  const f = size * 0.1;
  ctx.strokeStyle = '#6c4b29';
  ctx.lineWidth = f;
  ctx.strokeRect(f / 2, f / 2, size - f, size - f);

  ctx.beginPath();
  ctx.moveTo(f, f);
  ctx.lineTo(size - f, size - f);
  ctx.strokeStyle = '#7e5933';
  ctx.lineWidth = f * 0.72;
  ctx.stroke();

  ctx.fillStyle = '#334155';
  const bk = size * 0.11;
  ctx.fillRect(0, 0, bk, bk);
  ctx.fillRect(size - bk, 0, bk, bk);
  ctx.fillRect(0, size - bk, bk, bk);
  ctx.fillRect(size - bk, size - bk, bk, bk);

  ctx.fillStyle = 'rgba(20,20,20,0.62)';
  ctx.font = `bold ${Math.floor(size * 0.11)}px monospace`;
  ctx.fillText('TUX-AMMO', size * 0.16, size * 0.28);

  return finishTexture(c, 1, 1, aniso);
}

function createSandbagTexture(size: number, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const rand = mulberry32(777);
  ctx.fillStyle = '#a89878';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(60,50,35,0.16)';
  const step = Math.max(4, Math.floor(size / 32));
  for (let x = 0; x < size; x += step) ctx.fillRect(x, 0, 1, size);
  for (let y = 0; y < size; y += step) ctx.fillRect(0, y, size, 1);

  const rows = 4;
  const rH = size / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rH;
    const g = ctx.createLinearGradient(0, y, 0, y + rH);
    g.addColorStop(0, 'rgba(255,255,255,0.16)');
    g.addColorStop(0.5, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(30,24,16,0.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, rH);

    ctx.strokeStyle = 'rgba(38,31,20,0.58)';
    ctx.lineWidth = Math.max(2, size / 64);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    const offset = (r % 2) * (size / 4);
    for (let x = offset; x < size; x += size / 2) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + rH);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 95; i++) {
    ctx.fillStyle = 'rgba(235,244,252,0.18)';
    ctx.fillRect(rand() * size, rand() * size * 0.42, 5 + rand() * 14, 2 + rand() * 5);
  }

  return finishTexture(c, 2, 1, aniso);
}

function createVestTexture(size: number, aniso: number, team: 'blue' | 'red'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const isBlue = team === 'blue';
  ctx.fillStyle = isBlue ? '#1b2a3c' : '#331c22';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = isBlue ? '#283e57' : '#4d2730';
  const rows = 9;
  for (let i = 0; i < rows; i++) {
    ctx.fillRect(0, i * (size / rows) + 2, size, (size / rows) * 0.45);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  for (let x = 0; x < size; x += size / 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  ctx.fillStyle = isBlue ? '#0ea5e9' : '#ef4444';
  ctx.fillRect(0, size * 0.13, size, size * 0.09);

  ctx.save();
  ctx.translate(size * 0.5, size * 0.52);
  ctx.fillStyle = isBlue ? '#38bdf8' : '#f87171';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.12, 0, Math.PI * 2);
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

  ctx.fillStyle = 'rgba(0,0,0,0.1)';
  ctx.fillRect(0, 0, size, size * 0.13);
  ctx.fillRect(0, size * 0.87, size, size * 0.13);

  ctx.fillStyle = 'rgba(15,23,42,0.58)';
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.56, size * 0.17, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.31, size * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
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
  glow.addColorStop(0, 'rgba(255,255,245,1)');
  glow.addColorStop(0.26, 'rgba(255,222,120,0.95)');
  glow.addColorStop(0.6, 'rgba(255,122,25,0.45)');
  glow.addColorStop(1, 'rgba(255,80,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(255,248,204,0.94)';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(cx * 0.94, 0);
    ctx.lineTo(0, 6);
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
  grad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextureLibrary(size: number, maxAnisotropy: number): TextureLibrary {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const texSize = Math.max(128, Math.min(512, size));

  const snowGround = createSnowTexture(texSize, aniso);
  const desertGround = createDesertGroundTexture(texSize, aniso);
  const repairPad = createRepairPadTexture(texSize, aniso);
  const concrete = createConcreteTexture(texSize, aniso, '#96a1ad', 0.38, 201);
  const concreteDark = createConcreteTexture(texSize, aniso, '#5b6674', 0.48, 202);
  const asphalt = createAsphaltTexture(texSize, aniso);
  const helipad = createHelipadTexture(texSize, aniso);
  const woodCrate = createWoodCrateTexture(texSize, aniso);
  const sandbag = createSandbagTexture(texSize, aniso);
  const containerBlue = createContainerTexture(texSize, aniso, '#24588c', '#38bdf8', 'KRNL-01');
  const containerRed = createContainerTexture(texSize, aniso, '#8c2d2d', '#f59e0b', 'ROOT-99');
  const containerOlive = createContainerTexture(texSize, aniso, '#3c5540', '#d9f99d', 'GNU-42');
  const containerHazard = createContainerTexture(texSize, aniso, '#b4741c', '#18181b', 'BASH-07');
  const hangarMetal = createContainerTexture(texSize, aniso, '#647180', '#38bdf8', 'BAY-A');
  const armorPlate = createConcreteTexture(texSize, aniso, '#3d4c5b', 0.56, 808);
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
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
