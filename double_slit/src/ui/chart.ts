import { type I18n, formatLengthSI } from '../i18n';
import { rgbToHex } from '../physics/constants';
import type { ExperimentConfig, FieldSolution, HistogramData, TagFilter } from '../types';

export interface ChartDisplayOptions {
  showTheory: boolean;
  colorByTag: boolean;
  tagFilter: TagFilter;
}

/**
 * High-DPI Canvas 2D distribution chart comparing:
 * - Empirical accumulated hit histogram (with optional stacked Slit 1 / Slit 2 / Unresolved channels)
 * - Exact theoretical probability density P(x) (matching active conditional tag filter)
 * Includes interactive hover crosshair and physical x-axis scale.
 */
export class DistributionChart {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly hoverReadout: HTMLElement;
  private readonly i18n: I18n;

  private hoverNormX: number | null = null;
  private lastConfig: ExperimentConfig | null = null;
  private lastSolution: FieldSolution | null = null;
  private lastHist: HistogramData | null = null;
  private lastOpts: ChartDisplayOptions = { showTheory: true, colorByTag: true, tagFilter: 'all' };

  constructor(canvas: HTMLCanvasElement, hoverReadout: HTMLElement, i18n: I18n) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.hoverReadout = hoverReadout;
    this.i18n = i18n;

    new ResizeObserver(() => this.redrawLast()).observe(canvas);
    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const padL = 42;
      const padR = 14;
      const plotW = Math.max(1, rect.width - padL - padR);
      const nx = (e.clientX - rect.left - padL) / plotW;
      this.hoverNormX = nx >= 0 && nx <= 1 ? nx : null;
      this.redrawLast();
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.hoverNormX = null;
      this.hoverReadout.textContent = '';
      this.redrawLast();
    });
  }

  private redrawLast(): void {
    if (this.lastConfig && this.lastSolution && this.lastHist) {
      this.render(this.lastConfig, this.lastSolution, this.lastHist, this.lastOpts);
    }
  }

  render(
    config: ExperimentConfig,
    solution: FieldSolution,
    hist: HistogramData,
    opts: ChartDisplayOptions,
  ): void {
    this.lastConfig = config;
    this.lastSolution = solution;
    this.lastHist = hist;
    this.lastOpts = opts;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(100, this.canvas.clientWidth);
    const cssH = Math.max(60, this.canvas.clientHeight);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const padL = 42;
    const padR = 14;
    const padT = 10;
    const padB = 22;
    const plotW = Math.max(10, cssW - padL - padR);
    const plotH = Math.max(10, cssH - padT - padB);

    // Background grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let gy = 0; gy <= 3; gy++) {
      const y = padT + (gy / 3) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
    }
    for (let gx = 0; gx <= 4; gx++) {
      const x = padL + (gx / 4) * plotW;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
    }

    // Center x=0 dashed guide
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL + plotW * 0.5, padT);
    ctx.lineTo(padL + plotW * 0.5, padT + plotH);
    ctx.stroke();
    ctx.restore();

    const nBins = solution.numBins;
    const dx = solution.binWidthM;
    const theoryArr =
      opts.tagFilter === 'slit1'
        ? solution.slit1Density
        : opts.tagFilter === 'slit2'
          ? solution.slit2Density
          : opts.tagFilter === 'unresolved'
            ? solution.unresolvedDensity
            : solution.totalDensity;

    // Determine Y peak scale shared between theoretical P(x) and empirical density counts / (N * dx)
    let yMax = 0;
    for (let i = 0; i < nBins; i++) {
      if (solution.totalDensity[i] > yMax) yMax = solution.totalDensity[i];
      if (theoryArr[i] > yMax) yMax = theoryArr[i];
    }

    const totalHits = hist.totalHits;
    const empScale = totalHits > 0 && dx > 0 ? 1 / (totalHits * dx) : 0;
    if (totalHits > 0 && config.model !== 'wave') {
      for (let i = 0; i < nBins; i++) {
        const c =
          opts.tagFilter === 'slit1'
            ? hist.slit1Counts[i]
            : opts.tagFilter === 'slit2'
              ? hist.slit2Counts[i]
              : opts.tagFilter === 'unresolved'
                ? hist.unresolvedCounts[i]
                : hist.totalCounts[i];
        const empD = c * empScale;
        if (empD > yMax) yMax = Math.min(empD, yMax > 0 ? yMax * 1.85 : empD);
      }
    }
    if (yMax <= 1e-24) yMax = 1;
    yMax *= 1.08;

    const baseHex = rgbToHex(solution.kinematics.spectralColor);

    // 1. Empirical Histogram Bars (for Quantum & Classical discrete hit accumulation)
    if (config.model !== 'wave' && totalHits > 0) {
      // Group bins visually into ~120 readable bars so bars stay crisp at any viewport width
      const stride = Math.max(1, Math.floor(nBins / 130));
      const numGroups = Math.ceil(nBins / stride);


      for (let g = 0; g < numGroups; g++) {
        const iStart = g * stride;
        const iEnd = Math.min(nBins, iStart + stride);
        let c1 = 0;
        let c2 = 0;
        let cu = 0;
        const left = Math.max(0, iStart - 0.5);
        const right = Math.min(nBins - 1, iEnd - 0.5);
        const span = right - left;
        const barW = plotW * span / (nBins - 1);
        for (let i = iStart; i < iEnd; i++) {
          c1 += hist.slit1Counts[i];
          c2 += hist.slit2Counts[i];
          cu += hist.unresolvedCounts[i];
        }
        const d1 = (opts.tagFilter === 'all' || opts.tagFilter === 'slit1' ? c1 / span : 0) * empScale;
        const d2 = (opts.tagFilter === 'all' || opts.tagFilter === 'slit2' ? c2 / span : 0) * empScale;
        const du = (opts.tagFilter === 'all' || opts.tagFilter === 'unresolved' ? cu / span : 0) * empScale;

        const bx = padL + left * plotW / (nBins - 1);
        let baseY = padT + plotH;

        const drawSeg = (density: number, fill: string) => {
          if (density <= 0) return;
          const h = Math.min(baseY - padT, (density / yMax) * plotH);
          ctx.fillStyle = fill;
          ctx.fillRect(bx, baseY - h, barW * 0.9, h);
          baseY -= h;
        };

        if (opts.colorByTag) {
          drawSeg(du, `${baseHex}b8`);
          drawSeg(d1, 'rgba(34, 211, 238, 0.78)');
          drawSeg(d2, 'rgba(245, 158, 11, 0.78)');
        } else {
          drawSeg(d1 + d2 + du, `${baseHex}b8`);
        }
      }
    }

    // 2. Theoretical Curve P(x)
    if (opts.showTheory && solution.transmissionFactor > 0) {
      ctx.beginPath();
      for (let i = 0; i < nBins; i++) {
        const px = padL + (i / (nBins - 1)) * plotW;
        const py = padT + plotH - Math.min(1, theoryArr[i] / yMax) * plotH;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }

      if (config.model === 'wave') {
        // Fill translucent spectral area under the wave curve
        ctx.save();
        ctx.lineTo(padL + plotW, padT + plotH);
        ctx.lineTo(padL, padT + plotH);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
        grad.addColorStop(0, `${baseHex}66`);
        grad.addColorStop(1, `${baseHex}06`);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }

      ctx.strokeStyle =
        opts.tagFilter === 'slit1'
          ? '#22d3ee'
          : opts.tagFilter === 'slit2'
            ? '#f59e0b'
            : config.model === 'wave'
              ? baseHex
              : '#f8fafc';
      ctx.lineWidth = config.model === 'wave' ? 2.1 : 1.7;
      ctx.stroke();
    }

    // 3. Axis Ticks & Labels (automatically omit quarter ticks on compact plot widths so labels never collide)
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px ui-monospace, Consolas, monospace';
    const lang = this.i18n.getLang();
    const halfW = config.screenHalfWidthM;
    const tickIndices = plotW < 360 ? [0, 2, 4] : [0, 1, 2, 3, 4];
    for (const gx of tickIndices) {
      const frac = gx / 4;
      const xVal = -halfW + frac * 2 * halfW;
      const px = padL + frac * plotW;
      const label = gx === 2 ? '0' : formatLengthSI(xVal, lang);
      ctx.textAlign = gx === 0 ? 'left' : gx === 4 ? 'right' : 'center';
      ctx.fillText(label, px, cssH - 6);
    }

    ctx.textAlign = 'right';
    ctx.fillText('P(x)', padL - 6, padT + 9);
    ctx.fillText('0', padL - 6, padT + plotH);

    // 4. Interactive Hover Crosshair
    if (this.hoverNormX !== null) {
      const hx = padL + this.hoverNormX * plotW;
      const binIdx = Math.max(0, Math.min(nBins - 1, Math.round(this.hoverNormX * (nBins - 1))));
      const xM = solution.xAxisM[binIdx];
      const pVal = theoryArr[binIdx];
      const cTot = opts.tagFilter === 'all' ? hist.totalCounts[binIdx]
        : hist[`${opts.tagFilter}Counts`][binIdx];

      ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padT);
      ctx.lineTo(hx, padT + plotH);
      ctx.stroke();

      const py = padT + plotH - Math.min(1, pVal / yMax) * plotH;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(hx, py, 3.5, 0, Math.PI * 2);
      ctx.fill();

      this.hoverReadout.textContent = `x = ${formatLengthSI(xM, lang)} | P = ${pVal.toExponential(2)} | n = ${cTot}`;
    }

    ctx.restore();
  }
}
