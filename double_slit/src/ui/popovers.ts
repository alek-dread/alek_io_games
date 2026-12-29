import { type I18n, formatCompactSci, formatLengthSI } from '../i18n';
import type { ElectronProbeMode, ExperimentConfig, FieldSolution } from '../types';
import {
  ELECTRON_PROBE_LAMBDA_RANGE,
  ELECTRON_VOLTAGE_RANGE,
  SOURCE_PARAM_SPECS,
} from './paramSpecs';

export type PopoverKind = 'source' | 'slits' | 'detector';

export interface PopoverCallbacks {
  onConfigPatch: (patch: Partial<ExperimentConfig>, resetHits?: boolean) => void;
  onClose: () => void;
}

/**
 * Compact contextual popover anchored right beside clicked 3D laboratory equipment.
 * Lets users adjust wavelength, voltage, slit geometry, shutters, HWP angles, Quantum Eraser,
 * or Heisenberg probe directly in the 3D workspace without opening a full sidebar.
 */
export class EquipmentPopover {
  private readonly host: HTMLElement;
  private readonly i18n: I18n;
  private readonly callbacks: PopoverCallbacks;
  private activeKind: PopoverKind | null = null;
  private anchorX = 0;
  private anchorY = 0;
  private structureKey = '';

  constructor(host: HTMLElement, i18n: I18n, callbacks: PopoverCallbacks) {
    this.host = host;
    this.i18n = i18n;
    this.callbacks = callbacks;
    document.addEventListener('pointerdown', this.onOutsidePointerDown, true);
  }

  private readonly onOutsidePointerDown = (e: PointerEvent): void => {
    if (!this.activeKind) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (this.host.contains(target) || target.closest('.scene-pin') || target.closest('#viewport')) {
      return;
    }
    this.close();
  };

  isOpen(): boolean {
    return this.activeKind !== null;
  }

  getActiveKind(): PopoverKind | null {
    return this.activeKind;
  }

  open(
    kind: PopoverKind,
    clientX: number,
    clientY: number,
    config: ExperimentConfig,
    solution: FieldSolution,
  ): void {
    if (this.activeKind === kind) {
      this.close();
      return;
    }
    this.activeKind = kind;
    this.anchorX = clientX;
    this.anchorY = clientY;
    this.structureKey = '';
    this.host.classList.remove('hidden');
    this.sync(config, solution);
    this.positionCard();
  }

  close(): void {
    if (!this.activeKind) return;
    this.activeKind = null;
    this.structureKey = '';
    this.host.classList.add('hidden');
    this.callbacks.onClose();
  }

  dispose(): void {
    document.removeEventListener('pointerdown', this.onOutsidePointerDown, true);
  }

  private positionCard(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = 286;
    const h = this.host.offsetHeight || 260;
    const left = Math.max(14, Math.min(vw - w - 14, this.anchorX + 18));
    const top = Math.max(66, Math.min(vh - h - 108, this.anchorY - 40));
    this.host.style.left = `${left}px`;
    this.host.style.top = `${top}px`;
  }

  sync(config: ExperimentConfig, solution: FieldSolution): void {
    if (!this.activeKind) return;
    const key = [
      this.activeKind,
      this.i18n.getLang(),
      config.source,
      config.electronDetector.mode,
      config.photonDetector.hwp1Active ? 1 : 0,
      config.photonDetector.hwp2Active ? 1 : 0,
      config.photonDetector.analyzerActive ? 1 : 0,
    ].join('|');

    if (key !== this.structureKey) {
      this.structureKey = key;
      this.renderFull(config, solution);
      this.positionCard();
    } else {
      this.updateReadouts(config, solution);
    }
  }

  private renderFull(config: ExperimentConfig, solution: FieldSolution): void {
    const t = (k: Parameters<I18n['t']>[0]) => this.i18n.t(k);
    const lang = this.i18n.getLang();
    const specs = SOURCE_PARAM_SPECS[config.source];
    this.host.innerHTML = '';

    const titleMap: Record<PopoverKind, string> = {
      source: t('popSourceTitle'),
      slits: t('popSlitsTitle'),
      detector: t('popDetectorTitle'),
    };

    const head = document.createElement('div');
    head.className = 'pop-head';
    head.innerHTML = `<h3>${titleMap[this.activeKind!]}</h3><button type="button" class="pop-close" aria-label="Close">×</button>`;
    head.querySelector('.pop-close')?.addEventListener('click', () => this.close());
    this.host.appendChild(head);

    const body = document.createElement('div');
    body.className = 'pop-body';

    if (this.activeKind === 'source') {
      if (config.source === 'photons') {
        body.appendChild(
          this.makeSlider(
            'pop-wl',
            t('wavelength'),
            380,
            780,
            1,
            config.wavelengthNm,
            `${Math.round(config.wavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`,
            true,
            (v) => this.callbacks.onConfigPatch({ wavelengthNm: v }),
          ),
        );
      } else if (config.source === 'electrons') {
        body.appendChild(
          this.makeSlider(
            'pop-u',
            t('voltage'),
            ELECTRON_VOLTAGE_RANGE.min,
            ELECTRON_VOLTAGE_RANGE.max,
            ELECTRON_VOLTAGE_RANGE.step,
            Math.log10(Math.max(100, config.acceleratingVoltageV)),
            `${Math.round(config.acceleratingVoltageV)} V`,
            false,
            (v) => this.callbacks.onConfigPatch({ acceleratingVoltageV: Math.pow(10, v) }),
          ),
        );
      } else {
        body.appendChild(
          this.makeSlider(
            'pop-v',
            t('particleVelocity'),
            1,
            50,
            1,
            config.particleVelocityMps,
            `${Math.round(config.particleVelocityMps)} ${lang === 'ru' ? 'м/с' : 'm/s'}`,
            false,
            (v) => this.callbacks.onConfigPatch({ particleVelocityMps: v }),
          ),
        );
        body.appendChild(
          this.makeSlider(
            'pop-r',
            t('particleRadius'),
            0.2,
            3.5,
            0.1,
            config.particleRadiusMm,
            `${config.particleRadiusMm.toFixed(1)} ${lang === 'ru' ? 'мм' : 'mm'}`,
            false,
            (v) => this.callbacks.onConfigPatch({ particleRadiusMm: v }),
          ),
        );
      }
      const meta = document.createElement('div');
      meta.className = 'pop-readout';
      meta.id = 'pop-live-readout';
      body.appendChild(meta);
    } else if (this.activeKind === 'slits') {
      const shutRow = document.createElement('div');
      shutRow.className = 'shutter-pair';
      const b1 = document.createElement('button');
      b1.type = 'button';
      b1.id = 'pop-s1';
      b1.textContent = t('slit1Open');
      b1.addEventListener('click', () => this.callbacks.onConfigPatch({ slit1Open: !config.slit1Open }));
      const b2 = document.createElement('button');
      b2.type = 'button';
      b2.id = 'pop-s2';
      b2.textContent = t('slit2Open');
      b2.addEventListener('click', () => this.callbacks.onConfigPatch({ slit2Open: !config.slit2Open }));
      shutRow.append(b1, b2);
      body.appendChild(shutRow);

      body.appendChild(
        this.makeSlider(
          'pop-a',
          t('slitWidth'),
          specs.slitWidth.min,
          specs.slitWidth.max,
          specs.slitWidth.step,
          specs.slitWidth.toSlider(config),
          specs.slitWidth.format(config, lang),
          false,
          (v) => this.callbacks.onConfigPatch(specs.slitWidth.fromSlider(v)),
        ),
      );
      body.appendChild(
        this.makeSlider(
          'pop-d',
          t('slitSeparation'),
          specs.slitSep.min,
          specs.slitSep.max,
          specs.slitSep.step,
          specs.slitSep.toSlider(config),
          specs.slitSep.format(config, lang),
          false,
          (v) => this.callbacks.onConfigPatch(specs.slitSep.fromSlider(v)),
        ),
      );
    } else if (this.activeKind === 'detector') {
      if (config.source === 'photons') {
        const pd = config.photonDetector;
        const quickRow = document.createElement('div');
        quickRow.className = 'pop-quick-grid';

        const addQuick = (lbl: string, patch: Partial<ExperimentConfig['photonDetector']>) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'quick-pill';
          btn.textContent = lbl;
          btn.addEventListener('click', () =>
            this.callbacks.onConfigPatch({ photonDetector: { ...pd, ...patch } }),
          );
          quickRow.appendChild(btn);
        };

        addQuick(t('popQuickClearTags'), {
          hwp1Active: false,
          hwp2Active: false,
          analyzerActive: false,
        });
        addQuick(t('popQuickOrthogonal'), {
          hwp1Active: true,
          hwp1AngleDeg: 0,
          hwp2Active: true,
          hwp2AngleDeg: 45,
          analyzerActive: false,
        });
        addQuick(t('popQuickEraser45'), {
          hwp1Active: true,
          hwp1AngleDeg: 0,
          hwp2Active: true,
          hwp2AngleDeg: 45,
          analyzerActive: true,
          analyzerAngleDeg: 45,
        });
        addQuick(t('popQuickEraser135'), {
          hwp1Active: true,
          hwp1AngleDeg: 0,
          hwp2Active: true,
          hwp2AngleDeg: 45,
          analyzerActive: true,
          analyzerAngleDeg: 135,
        });
        body.appendChild(quickRow);

        if (pd.hwp2Active) {
          body.appendChild(
            this.makeSlider(
              'pop-hwp2',
              t('hwp2Angle'),
              0,
              90,
              0.5,
              pd.hwp2AngleDeg,
              `${pd.hwp2AngleDeg.toFixed(1)}°`,
              false,
              (v) =>
                this.callbacks.onConfigPatch({ photonDetector: { ...pd, hwp2AngleDeg: v } }),
            ),
          );
        }
        if (pd.analyzerActive) {
          body.appendChild(
            this.makeSlider(
              'pop-phi',
              t('analyzerAngle'),
              0,
              180,
              1,
              pd.analyzerAngleDeg,
              `${Math.round(pd.analyzerAngleDeg)}°`,
              false,
              (v) =>
                this.callbacks.onConfigPatch({ photonDetector: { ...pd, analyzerAngleDeg: v } }),
            ),
          );
        }
      } else if (config.source === 'electrons') {
        const ed = config.electronDetector;
        const modeGrp = document.createElement('div');
        modeGrp.className = 'seg-group';
        for (const [mVal, mLbl] of [
          ['off', t('eProbeOff')],
          ['wide_beam', t('eProbeWide')],
          ['localized_slits', t('eProbeLoc')],
        ] as Array<[ElectronProbeMode, string]>) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `seg-btn${ed.mode === mVal ? ' active' : ''}`;
          b.textContent = mLbl;
          b.addEventListener('click', () =>
            this.callbacks.onConfigPatch({ electronDetector: { ...ed, mode: mVal } }),
          );
          modeGrp.appendChild(b);
        }
        body.appendChild(modeGrp);

        if (ed.mode === 'wide_beam') {
          const quickRow = document.createElement('div');
          quickRow.className = 'pop-quick-grid';
          for (const [lbl, lam] of [
            [t('popQuickProbeShort'), 80],
            [t('popQuickProbeLong'), 2600],
          ] as Array<[string, number]>) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'quick-pill';
            btn.textContent = lbl;
            btn.addEventListener('click', () =>
              this.callbacks.onConfigPatch({
                electronDetector: { ...ed, probeWavelengthNm: lam, probeFlux1e25: 1.6 },
              }),
            );
            quickRow.appendChild(btn);
          }
          body.appendChild(quickRow);

          body.appendChild(
            this.makeSlider(
              'pop-plam',
              t('eProbeLambda'),
              ELECTRON_PROBE_LAMBDA_RANGE.min,
              ELECTRON_PROBE_LAMBDA_RANGE.max,
              ELECTRON_PROBE_LAMBDA_RANGE.step,
              Math.log10(Math.max(35, ed.probeWavelengthNm)),
              `${Math.round(ed.probeWavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`,
              false,
              (v) =>
                this.callbacks.onConfigPatch({
                  electronDetector: { ...ed, probeWavelengthNm: Math.pow(10, v) },
                }),
            ),
          );
          body.appendChild(
            this.makeSlider(
              'pop-pflux',
              t('eProbeFlux'),
              0,
              6,
              0.05,
              ed.probeFlux1e25,
              `${ed.probeFlux1e25.toFixed(2)}×10²⁵`,
              false,
              (v) =>
                this.callbacks.onConfigPatch({
                  electronDetector: { ...ed, probeFlux1e25: v },
                }),
            ),
          );
        } else if (ed.mode === 'localized_slits') {
          body.appendChild(
            this.makeSlider(
              'pop-pf1',
              t('eProbeFlux1'),
              0,
              6,
              0.05,
              ed.slit1Flux1e25,
              `${ed.slit1Flux1e25.toFixed(2)}×10²⁵`,
              false,
              (v) =>
                this.callbacks.onConfigPatch({
                  electronDetector: { ...ed, slit1Flux1e25: v },
                }),
            ),
          );
          body.appendChild(
            this.makeSlider(
              'pop-pf2',
              t('eProbeFlux2'),
              0,
              6,
              0.05,
              ed.slit2Flux1e25,
              `${ed.slit2Flux1e25.toFixed(2)}×10²⁵`,
              false,
              (v) =>
                this.callbacks.onConfigPatch({
                  electronDetector: { ...ed, slit2Flux1e25: v },
                }),
            ),
          );
        }
      } else {
        const md = config.macroDetector;
        const makeChk = (lbl: string, checked: boolean, onChange: (c: boolean) => void) => {
          const row = document.createElement('label');
          row.className = 'toggle-row';
          row.innerHTML = `<span>${lbl}</span>`;
          const inp = document.createElement('input');
          inp.type = 'checkbox';
          inp.checked = checked;
          inp.addEventListener('change', () => onChange(inp.checked));
          row.appendChild(inp);
          return row;
        };
        body.appendChild(
          makeChk(t('pg1Toggle'), md.photogate1Active, (c) =>
            this.callbacks.onConfigPatch({ macroDetector: { ...md, photogate1Active: c } }),
          ),
        );
        body.appendChild(
          makeChk(t('pg2Toggle'), md.photogate2Active, (c) =>
            this.callbacks.onConfigPatch({ macroDetector: { ...md, photogate2Active: c } }),
          ),
        );
      }

      const meta = document.createElement('div');
      meta.className = 'pop-readout';
      meta.id = 'pop-live-readout';
      body.appendChild(meta);
    }

    this.host.appendChild(body);
    this.updateReadouts(config, solution);
  }

  private updateReadouts(config: ExperimentConfig, solution: FieldSolution): void {
    const lang = this.i18n.getLang();
    const b1 = this.host.querySelector<HTMLButtonElement>('#pop-s1');
    const b2 = this.host.querySelector<HTMLButtonElement>('#pop-s2');
    if (b1) b1.className = `shutter-btn${config.slit1Open ? ' open-s1' : ''}`;
    if (b2) b2.className = `shutter-btn${config.slit2Open ? ' open-s2' : ''}`;

    const setVal = (id: string, text: string) => {
      const el = this.host.querySelector(`#${id}-val`);
      if (el) el.textContent = text;
    };
    setVal('pop-wl', `${Math.round(config.wavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`);
    setVal('pop-u', `${Math.round(config.acceleratingVoltageV)} V`);
    setVal('pop-v', `${Math.round(config.particleVelocityMps)} ${lang === 'ru' ? 'м/с' : 'm/s'}`);
    setVal('pop-r', `${config.particleRadiusMm.toFixed(1)} ${lang === 'ru' ? 'мм' : 'mm'}`);
    setVal('pop-a', formatLengthSI(config.slitWidthM, lang));
    setVal('pop-d', formatLengthSI(config.slitSeparationM, lang));
    setVal('pop-hwp2', `${config.photonDetector.hwp2AngleDeg.toFixed(1)}°`);
    setVal('pop-phi', `${Math.round(config.photonDetector.analyzerAngleDeg)}°`);
    setVal('pop-plam', `${Math.round(config.electronDetector.probeWavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`);
    setVal('pop-pflux', `${config.electronDetector.probeFlux1e25.toFixed(2)}×10²⁵`);
    setVal('pop-pf1', `${config.electronDetector.slit1Flux1e25.toFixed(2)}×10²⁵`);
    setVal('pop-pf2', `${config.electronDetector.slit2Flux1e25.toFixed(2)}×10²⁵`);

    const meta = this.host.querySelector('#pop-live-readout');
    if (meta) {
      const ds = solution.detectorSummary;
      if (this.activeKind === 'source') {
        meta.textContent = `λ = ${formatLengthSI(solution.kinematics.wavelengthM, lang)}  •  Δx = ${formatLengthSI(solution.kinematics.expectedFringeSpacingM, lang)}`;
      } else if (this.activeKind === 'detector') {
        if (config.source === 'electrons' && config.electronDetector.mode === 'wide_beam') {
          const ratio = (config.electronDetector.probeWavelengthNm * 1e-9) / config.slitSeparationM;
          meta.textContent = `n̄ = ${ds.meanScatteredPhotons.toFixed(2)}  •  λ/d = ${formatCompactSci(ratio)}  •  |Γ| = ${solution.effectiveCoherence.toFixed(2)}  •  D = ${ds.distinguishability.toFixed(2)}`;
        } else {
          meta.textContent = `|Γ| = ${solution.effectiveCoherence.toFixed(2)}  •  D = ${ds.distinguishability.toFixed(2)}  •  V = ${solution.visibilityTheory.toFixed(2)}`;
        }
      }
    }
  }

  private makeSlider(
    id: string,
    label: string,
    min: number,
    max: number,
    step: number,
    value: number,
    display: string,
    spectrum: boolean,
    onChange: (v: number) => void,
  ): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'slider-row';
    const head = document.createElement('div');
    head.className = 'slider-head';
    head.innerHTML = `<label for="${id}">${label}</label><span class="slider-val" id="${id}-val">${display}</span>`;
    const inp = document.createElement('input');
    inp.type = 'range';
    inp.id = id;
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(value);
    inp.addEventListener('input', () => onChange(parseFloat(inp.value)));
    wrap.append(head, inp);
    if (spectrum) {
      const bar = document.createElement('div');
      bar.className = 'spectrum-bar';
      wrap.appendChild(bar);
    }
    return wrap;
  }
}
