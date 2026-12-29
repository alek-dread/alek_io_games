import * as THREE from 'three';
import type { FieldSolution, HitTag, RgbColor, SampledHit, TagFilter } from '../types';

const TEX_W = 512;
const TEX_H = 256;

const TAG_SLIT1_RGB: RgbColor = { r: 0.22, g: 0.86, b: 1.0 }; // Cyan
const TAG_SLIT2_RGB: RgbColor = { r: 1.0, g: 0.65, b: 0.16 }; // Amber

/**
 * High-resolution persistent 2D phosphor / CMOS observation screen texture.
 * Renders continuous Wave irradiance OR tens of thousands of discrete quantum/ballistic hits
 * with crisp optical scintillation bloom, optional tag color-coding, and calibrated reticle ticks.
 */
export class DetectorScreenTexture {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly imageData: ImageData;

  private readonly gridS1 = new Float32Array(TEX_W * TEX_H);
  private readonly gridS2 = new Float32Array(TEX_W * TEX_H);
  private readonly gridU = new Float32Array(TEX_W * TEX_H);
  private readonly flashGrid = new Float32Array(TEX_W * TEX_H);
  private readonly rowI = new Float32Array(TEX_W);

  private screenHalfWidthM = 0.04;
  private colorByTag = true;
  private tagFilter: TagFilter = 'all';
  private exposure = 1.05;
  private dirty = true;
  private hasFlashes = false;
  private maxHitDensity = 1.0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = TEX_W;
    this.canvas.height = TEX_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.imageData = this.ctx.createImageData(TEX_W, TEX_H);

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
  }

  setDisplayOptions(opts: { colorByTag?: boolean; tagFilter?: TagFilter; exposure?: number }): void {
    if (opts.colorByTag !== undefined) this.colorByTag = opts.colorByTag;
    if (opts.tagFilter !== undefined && this.tagFilter !== opts.tagFilter) {
      this.tagFilter = opts.tagFilter;
      this.flashGrid.fill(0);
      this.hasFlashes = false;
    }
    if (opts.exposure !== undefined) this.exposure = opts.exposure;
    this.dirty = true;
  }

  markDirty(): void {
    this.dirty = true;
  }

  clear(screenHalfWidthM: number): void {
    this.screenHalfWidthM = screenHalfWidthM;
    this.gridS1.fill(0);
    this.gridS2.fill(0);
    this.gridU.fill(0);
    this.flashGrid.fill(0);
    this.maxHitDensity = 1.0;
    this.hasFlashes = false;
    this.dirty = true;
  }

  accepts(hit: SampledHit): boolean {
    return this.tagFilter === 'all' || this.tagFilter === hit.tag;
  }

  stampHit(hit: SampledHit, withFlash = true): void {
    if (hit.blocked) return;
    const u = (hit.xM + this.screenHalfWidthM) / (2 * this.screenHalfWidthM);
    if (u < 0 || u > 1) return;
    const v = 0.5 - 0.5 * hit.yNorm;

    const cx = Math.round(u * (TEX_W - 1));
    const cy = Math.round(Math.max(0.05, Math.min(0.91, v)) * (TEX_H - 1));

    const target =
      hit.tag === 'slit1' ? this.gridS1 : hit.tag === 'slit2' ? this.gridS2 : this.gridU;

    for (let dy = -1; dy <= 1; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= TEX_H) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= TEX_W) continue;
        const d2 = dx * dx + dy * dy;
        const weight = d2 === 0 ? 1.0 : d2 === 1 ? 0.38 : 0.14;
        const idx = py * TEX_W + px;
        target[idx] += weight;
        const tot = this.gridS1[idx] + this.gridS2[idx] + this.gridU[idx];
        if (tot > this.maxHitDensity) this.maxHitDensity = tot;
        if (withFlash && d2 <= 1 && this.accepts(hit)) {
          this.flashGrid[idx] = Math.min(1.5, this.flashGrid[idx] + (d2 === 0 ? 1.3 : 0.48));
          this.hasFlashes = true;
        }
      }
    }
    this.dirty = true;
  }

  stampBatch(hits: ReadonlyArray<SampledHit>): void {
    const flash = hits.length <= 24;
    for (let i = 0; i < hits.length; i++) {
      this.stampHit(hits[i], flash);
    }
  }

  update(
    dt: number,
    mode: 'wave' | 'discrete',
    solution: FieldSolution,
    baseColor: RgbColor,
    force = false,
  ): void {
    if (this.hasFlashes) {
      const decay = Math.exp(-dt * 4.2);
      let anyLeft = false;
      for (let i = 0; i < this.flashGrid.length; i++) {
        const v = this.flashGrid[i] * decay;
        if (v > 0.01) {
          this.flashGrid[i] = v;
          anyLeft = true;
        } else {
          this.flashGrid[i] = 0;
        }
      }
      this.hasFlashes = anyLeft;
      this.dirty = true;
    }

    if (!this.dirty && !force) return;
    this.dirty = false;

    const data = this.imageData.data;

    if (mode === 'wave') {
      const arr = this.tagFilter === 'all'
        ? solution.totalDensity
        : solution[`${this.tagFilter}Density`];
      const nBins = solution.numBins;
      let maxI = 1e-30;
      for (let i = 0; i < nBins; i++) {
        maxI = Math.max(maxI, solution.totalDensity[i]);
      }

      const rowI = this.rowI;
      for (let x = 0; x < TEX_W; x++) {
        const fIdx = (x / (TEX_W - 1)) * (nBins - 1);
        const i0 = Math.floor(fIdx);
        const i1 = Math.min(nBins - 1, i0 + 1);
        const t = fIdx - i0;
        rowI[x] = ((1 - t) * arr[i0] + t * arr[i1]) / maxI;
      }

      for (let y = 0; y < TEX_H; y++) {
        const yNorm = (y / (TEX_H - 1)) * 2 - 1;
        const vertEnv = Math.exp(-(yNorm * yNorm) / (2 * 0.34 * 0.34));
        const rowOff = y * TEX_W;
        for (let x = 0; x < TEX_W; x++) {
          const val = Math.pow(rowI[x] * vertEnv, 0.7) * 1.48 * this.exposure;
          const p = (rowOff + x) * 4;
          const core = Math.max(0, val - 0.82) * 0.58;
          data[p] = Math.min(255, Math.round(9 + (baseColor.r * val + core) * 244));
          data[p + 1] = Math.min(255, Math.round(13 + (baseColor.g * val + core) * 244));
          data[p + 2] = Math.min(255, Math.round(21 + (baseColor.b * val + core) * 244));
          data[p + 3] = 255;
        }
      }
    } else {
      const scale = this.exposure / Math.max(1.0, Math.pow(this.maxHitDensity, 0.6));
      const filter = this.tagFilter;
      const byTag = this.colorByTag;

      for (let i = 0; i < TEX_W * TEX_H; i++) {
        const v1 = filter === 'all' || filter === 'slit1' ? this.gridS1[i] : 0;
        const v2 = filter === 'all' || filter === 'slit2' ? this.gridS2[i] : 0;
        const vu = filter === 'all' || filter === 'unresolved' ? this.gridU[i] : 0;
        const fl = this.flashGrid[i];

        const p = i * 4;
        if (v1 === 0 && v2 === 0 && vu === 0 && fl === 0) {
          data[p] = 9;
          data[p + 1] = 13;
          data[p + 2] = 21;
          data[p + 3] = 255;
          continue;
        }

        let r = 0;
        let g = 0;
        let b = 0;

        if (byTag) {
          const e1 = 1 - Math.exp(-v1 * scale * 1.55);
          const e2 = 1 - Math.exp(-v2 * scale * 1.55);
          const eu = 1 - Math.exp(-vu * scale * 1.55);
          r = TAG_SLIT1_RGB.r * e1 + TAG_SLIT2_RGB.r * e2 + baseColor.r * eu;
          g = TAG_SLIT1_RGB.g * e1 + TAG_SLIT2_RGB.g * e2 + baseColor.g * eu;
          b = TAG_SLIT1_RGB.b * e1 + TAG_SLIT2_RGB.b * e2 + baseColor.b * eu;
        } else {
          const tot = v1 + v2 + vu;
          const e = 1 - Math.exp(-tot * scale * 1.55);
          r = baseColor.r * e;
          g = baseColor.g * e;
          b = baseColor.b * e;
        }

        const boost = fl * 0.9;
        data[p] = Math.min(255, Math.round(9 + (r + boost) * 244));
        data[p + 1] = Math.min(255, Math.round(13 + (g + boost) * 244));
        data[p + 2] = Math.min(255, Math.round(21 + (b + boost) * 244));
        data[p + 3] = 255;
      }
    }

    this.ctx.putImageData(this.imageData, 0, 0);

    // Subtle scientific detector reticle ticks & zero-axis hairline
    this.ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();
    this.ctx.moveTo(TEX_W * 0.5, 0);
    this.ctx.lineTo(TEX_W * 0.5, 11);
    this.ctx.moveTo(TEX_W * 0.5, TEX_H - 16);
    this.ctx.lineTo(TEX_W * 0.5, TEX_H);
    for (let k = 1; k < 16; k++) {
      const tx = (k / 16) * TEX_W;
      const h = k === 8 ? 16 : k % 4 === 0 ? 11 : k % 2 === 0 ? 7 : 4;
      this.ctx.moveTo(tx, TEX_H - h);
      this.ctx.lineTo(tx, TEX_H);
    }
    this.ctx.stroke();

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

export function tagDisplayColor(tag: HitTag, baseColor: RgbColor, colorByTag: boolean): RgbColor {
  if (!colorByTag) return baseColor;
  if (tag === 'slit1') return TAG_SLIT1_RGB;
  if (tag === 'slit2') return TAG_SLIT2_RGB;
  return baseColor;
}
