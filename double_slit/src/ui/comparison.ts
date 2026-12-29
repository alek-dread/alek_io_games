import { type I18n, formatLengthSI } from '../i18n';
import type { SimulationEngine } from '../physics/engine';
import type { SavedRunSnapshot } from '../types';
import { serializeRunCsv, serializeRunsJson, triggerFileDownload } from './exportData';

const PALETTE = ['#38bdf8', '#34d399', '#f59e0b', '#f43f5e', '#a855f7', '#ec4899', '#eab308', '#22d3ee'];

type AxisMode = 'physical' | 'normalized';
type CurveMode = 'theory' | 'empirical' | 'both';

/**
 * Multi-experiment Comparison Modal:
 * Overlays saved experimental runs (plus optional Live state) on a unified Canvas 2D chart
 * alongside a structured parameter & observable comparison table and per-run CSV/JSON exports.
 */
export class ComparisonModal {
  private readonly body: HTMLElement;
  private readonly engine: SimulationEngine;
  private readonly i18n: I18n;
  private readonly onRunsMutated: () => void;

  private selectedIds = new Set<string>(['live']);
  private includeLive = true;
  private axisMode: AxisMode = 'normalized';
  private curveMode: CurveMode = 'both';

  constructor(
    body: HTMLElement,
    engine: SimulationEngine,
    i18n: I18n,
    onRunsMutated: () => void,
  ) {
    this.body = body;
    this.engine = engine;
    this.i18n = i18n;
    this.onRunsMutated = onRunsMutated;
  }

  selectRun(id: string): void {
    this.selectedIds.add(id);
  }

  render(): void {
    const t = (k: Parameters<I18n['t']>[0]) => this.i18n.t(k);
    const lang = this.i18n.getLang();
    const saved = this.engine.getSavedRuns();
    const liveSnap = this.engine.createLiveSnapshot(lang === 'ru' ? 'Текущий (Live)' : 'Current (Live)');
    const allRuns: SavedRunSnapshot[] = this.includeLive ? [liveSnap, ...saved] : [...saved];

    // Ensure newly saved runs are selected by default up to 6
    for (const r of saved) {
      if (!this.selectedIds.has(r.id) && this.selectedIds.size < 6) {
        this.selectedIds.add(r.id);
      }
    }

    this.body.innerHTML = '';

    // Toolbar: Save Current Run form + Axis/Curve mode switches
    const toolbar = document.createElement('div');
    toolbar.className = 'compare-toolbar';

    const saveForm = document.createElement('div');
    saveForm.className = 'compare-save-form';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'text-input';
    input.placeholder = t('compareSavePlaceholder');
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'chip-btn accent-btn';
    saveBtn.textContent = t('compareSaveNow');
    saveBtn.addEventListener('click', () => {
      const snap = this.engine.saveCurrentRun(input.value);
      this.selectedIds.add(snap.id);
      this.onRunsMutated();
      this.render();
    });
    saveForm.append(input, saveBtn);
    toolbar.appendChild(saveForm);

    const modeControls = document.createElement('div');
    modeControls.className = 'btn-group';
    for (const [m, lbl] of [
      ['normalized', t('compareAxisNorm')],
      ['physical', t('compareAxisPhys')],
    ] as Array<[AxisMode, string]>) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip-btn${this.axisMode === m ? ' active' : ''}`;
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.axisMode = m;
        this.render();
      });
      modeControls.appendChild(b);
    }

    const layerControls = document.createElement('div');
    layerControls.className = 'btn-group';
    for (const [c, lbl] of [
      ['theory', t('compareCurveTheory')],
      ['empirical', t('compareCurveEmp')],
      ['both', t('compareCurveBoth')],
    ] as Array<[CurveMode, string]>) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip-btn${this.curveMode === c ? ' active' : ''}`;
      b.textContent = lbl;
      b.addEventListener('click', () => {
        this.curveMode = c;
        this.render();
      });
      layerControls.appendChild(b);
    }

    const liveToggle = document.createElement('label');
    liveToggle.className = 'toggle-row';
    const liveChk = document.createElement('input');
    liveChk.type = 'checkbox';
    liveChk.checked = this.includeLive;
    liveChk.addEventListener('change', () => {
      this.includeLive = liveChk.checked;
      if (this.includeLive) this.selectedIds.add('live');
      this.render();
    });
    const liveSpan = document.createElement('span');
    liveSpan.textContent = t('compareIncludeLive');
    liveToggle.append(liveChk, liveSpan);

    toolbar.append(modeControls, layerControls, liveToggle);
    this.body.appendChild(toolbar);

    // Multi-Run Comparison Overlay Canvas
    const chartBox = document.createElement('div');
    chartBox.className = 'compare-chart-box';
    const canvas = document.createElement('canvas');
    chartBox.appendChild(canvas);
    this.body.appendChild(chartBox);

    if (saved.length === 0) {
      const hint = document.createElement('div');
      hint.className = 'notice-box';
      hint.textContent = t('compareEmpty');
      this.body.appendChild(hint);
    }

    // Side-by-Side Table
    const table = document.createElement('table');
    table.className = 'data-table';
    table.innerHTML = `
      <thead>
        <tr>
          <th></th>
          <th>${t('colRun')}</th>
          <th>${t('colSetup')}</th>
          <th>${t('colParams')}</th>
          <th>${t('colDetector')}</th>
          <th>${t('colMetrics')}</th>
          <th>${t('colStats')}</th>
          <th>${t('colActions')}</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tbody = table.querySelector('tbody')!;

    allRuns.forEach((run, idx) => {
      const color = PALETTE[idx % PALETTE.length];
      const tr = document.createElement('tr');

      const tdChk = document.createElement('td');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = this.selectedIds.has(run.id);
      chk.addEventListener('change', () => {
        if (chk.checked) this.selectedIds.add(run.id);
        else this.selectedIds.delete(run.id);
        this.drawComparisonChart(canvas, allRuns);
      });
      tdChk.appendChild(chk);

      const c = run.config;
      const ds = run.detectorSummary;
      const st = run.statistics;

      const tdName = document.createElement('td');
      tdName.innerHTML = `<span class="color-dot" style="background:${color}"></span><strong>${this.escapeHtml(run.label)}</strong>`;

      const tdSetup = document.createElement('td');
      tdSetup.textContent = `${c.source} / ${c.model}`;

      const tdParams = document.createElement('td');
      tdParams.className = 'mono';
      tdParams.textContent = `λ=${formatLengthSI(run.kinematics.wavelengthM, lang)}, a=${formatLengthSI(c.slitWidthM, lang)}, d=${formatLengthSI(c.slitSeparationM, lang)}, L=${formatLengthSI(c.screenDistanceM, lang)}`;

      const tdDet = document.createElement('td');
      tdDet.className = 'mono';
      tdDet.textContent =
        ds.kind === 'photon_hwp'
          ? `HWP Δα=${ds.polarizationDeltaDeg.toFixed(0)}°`
          : ds.kind === 'photon_eraser'
            ? `Eraser φ=${c.photonDetector.analyzerAngleDeg.toFixed(0)}°`
            : ds.kind === 'electron_wide'
              ? `Probe λ=${Math.round(c.electronDetector.probeWavelengthNm)}nm, n̄=${ds.meanScatteredPhotons.toFixed(1)}`
              : ds.kind === 'electron_localized'
                ? `Loc n̄₁=${ds.meanScatteredSlit1.toFixed(1)}, n̄₂=${ds.meanScatteredSlit2.toFixed(1)}`
                : ds.kind;

      const tdMetrics = document.createElement('td');
      tdMetrics.className = 'mono';
      tdMetrics.textContent = `${run.effectiveCoherence.toFixed(2)} / ${ds.distinguishability.toFixed(2)} / ${run.visibilityTheory.toFixed(2)}`;

      const tdStats = document.createElement('td');
      tdStats.className = 'mono';
      const chi = st.chiSquaredPerDof !== null ? st.chiSquaredPerDof.toFixed(2) : '—';
      tdStats.textContent = `N=${st.totalHits} / χ²=${chi}`;

      const tdAct = document.createElement('td');
      const btnCsv = document.createElement('button');
      btnCsv.type = 'button';
      btnCsv.className = 'chip-btn mono-btn';
      btnCsv.textContent = 'CSV';
      btnCsv.addEventListener('click', () => {
        triggerFileDownload(`${run.id}.csv`, serializeRunCsv(run), 'text/csv;charset=utf-8');
      });
      tdAct.appendChild(btnCsv);

      if (run.id !== 'live') {
        const btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'chip-btn danger-btn mono-btn';
        btnDel.style.marginLeft = '4px';
        btnDel.textContent = '×';
        btnDel.addEventListener('click', () => {
          this.selectedIds.delete(run.id);
          this.engine.deleteSavedRun(run.id);
          this.onRunsMutated();
          this.render();
        });
        tdAct.appendChild(btnDel);
      }

      tr.append(tdChk, tdName, tdSetup, tdParams, tdDet, tdMetrics, tdStats, tdAct);
      tbody.appendChild(tr);
    });

    this.body.appendChild(table);

    // Export Selected JSON footer button
    const foot = document.createElement('div');
    foot.style.display = 'flex';
    foot.style.justifyContent = 'flex-end';
    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'primary-btn';
    expBtn.textContent = t('exportAllJson');
    expBtn.addEventListener('click', () => {
      const chosen = allRuns.filter((r) => this.selectedIds.has(r.id));
      triggerFileDownload(
        'double_slit_comparison.json',
        serializeRunsJson(chosen.length > 0 ? chosen : allRuns),
        'application/json;charset=utf-8',
      );
    });
    foot.appendChild(expBtn);
    this.body.appendChild(foot);

    // Draw comparison chart after layout frame
    requestAnimationFrame(() => this.drawComparisonChart(canvas, allRuns));
  }

  private drawComparisonChart(canvas: HTMLCanvasElement, allRuns: SavedRunSnapshot[]): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(300, canvas.clientWidth || 720);
    const cssH = Math.max(160, canvas.clientHeight || 248);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    const ctx = canvas.getContext('2d')!;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const padL = 44;
    const padR = 16;
    const padT = 16;
    const padB = 26;
    const plotW = cssW - padL - padR;
    const plotH = cssH - padT - padB;

    // Grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padT + (i / 4) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      const x = padL + (i / 4) * plotW;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
    }

    const activeRuns = allRuns
      .map((run, idx) => ({ run, color: PALETTE[idx % PALETTE.length] }))
      .filter((entry) => this.selectedIds.has(entry.run.id));

    if (activeRuns.length === 0) {
      ctx.restore();
      return;
    }

    // Determine X domain
    let maxAbsX = 1e-6;
    for (const { run } of activeRuns) {
      const hw = run.config.screenHalfWidthM;
      if (hw > maxAbsX) maxAbsX = hw;
    }

    // Normalize each curve to its own peak (0..1) so optical (1/m ~ 50) & electron (1/m ~ 10^4) overlay cleanly!
    for (const { run, color } of activeRuns) {
      const n = run.xAxisM.length;
      let peakTheory = 0;
      for (let i = 0; i < n; i++) {
        if (run.totalDensity[i] > peakTheory) peakTheory = run.totalDensity[i];
      }
      let peakEmp = 0;
      const dx = n > 1 ? run.xAxisM[1] - run.xAxisM[0] : 1;
      const N = run.statistics.totalHits;
      if (N > 0) {
        for (let i = 0; i < n; i++) {
          const d = run.totalCounts[i] / (N * dx);
          if (d > peakEmp) peakEmp = d;
        }
      }
      const normY = Math.max(1e-30, peakTheory > 0 ? peakTheory : peakEmp);

      const xToPx = (i: number) => {
        if (this.axisMode === 'normalized') {
          return padL + (i / (n - 1)) * plotW;
        }
        const xNorm = (run.xAxisM[i] + maxAbsX) / (2 * maxAbsX);
        return padL + xNorm * plotW;
      };

      // Empirical polyline (translucent dotted/step)
      if ((this.curveMode === 'empirical' || this.curveMode === 'both') && N > 0) {
        ctx.save();
        ctx.strokeStyle = `${color}88`;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        const stride = Math.max(1, Math.floor(n / 120));
        let started = false;
        for (let i = 0; i < n; i += stride) {
          let sum = 0;
          const end = Math.min(n, i + stride);
          for (let j = i; j < end; j++) sum += run.totalCounts[j];
          const span = end - i - (i === 0 ? 0.5 : 0) - (end === n ? 0.5 : 0);
          const avgD = sum / (span * N * dx);
          const px = xToPx(Math.min(n - 1, Math.floor(i + 0.5 * (end - i))));
          const py = padT + plotH - Math.min(1.15, avgD / normY) * (plotH * 0.88);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      // Theoretical curve
      if (this.curveMode === 'theory' || this.curveMode === 'both') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const px = xToPx(i);
          const py = padT + plotH - Math.min(1.05, run.totalDensity[i] / normY) * (plotH * 0.88);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }

    // Axis Labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px ui-monospace, Consolas, monospace';
    const lang = this.i18n.getLang();
    for (let i = 0; i <= 4; i++) {
      const frac = i / 4;
      const px = padL + frac * plotW;
      const label =
        this.axisMode === 'normalized'
          ? `${(-1 + 2 * frac).toFixed(1)}`
          : i === 2
            ? '0'
            : formatLengthSI(-maxAbsX + frac * 2 * maxAbsX, lang);
      ctx.textAlign = i === 0 ? 'left' : i === 4 ? 'right' : 'center';
      ctx.fillText(label, px, cssH - 8);
    }
    ctx.textAlign = 'right';
    ctx.fillText('1.0', padL - 6, padT + plotH * 0.12);
    ctx.fillText('0', padL - 6, padT + plotH);

    ctx.restore();
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
