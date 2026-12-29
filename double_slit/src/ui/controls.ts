import { type I18n, formatCompactSci } from '../i18n';
import { EXPERIMENT_PRESETS } from '../presets';
import type {
  ElectronProbeMode,
  ExperimentConfig,
  FieldSolution,
  TagFilter,
} from '../types';
import {
  ELECTRON_PROBE_LAMBDA_RANGE,
  ELECTRON_VOLTAGE_RANGE,
  SOURCE_PARAM_SPECS,
} from './paramSpecs';

export interface DisplayState {
  showWavefield: boolean;
  colorByTag: boolean;
  showTheory: boolean;
  tagFilter: TagFilter;
  exposure: number;
}

export interface ControlsCallbacks {
  onPresetSelect: (presetId: string) => void;
  onConfigPatch: (patch: Partial<ExperimentConfig>, resetHits?: boolean) => void;
  onDisplayChange: (patch: Partial<DisplayState>) => void;
}

interface SliderSpec {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string;
  spectrumBar?: boolean;
  onChange: (val: number) => void;
}

/**
 * Progressive-disclosure Slide-Over Lab Inspector Drawer.
 * Shows essential apparatus controls (Beam, Slits, Which-Way Detector) cleanly on top,
 * while tucking advanced scientific controls (11 presets, screen window X_max, spatial
 * coherence width w_s, POVM options, tag filters, exposure) inside an expandable accordion.
 */
export class ControlsPanel {
  private readonly root: HTMLElement;
  private readonly i18n: I18n;
  private readonly callbacks: ControlsCallbacks;
  private structureKey = '';
  private advancedOpen = false;

  constructor(root: HTMLElement, i18n: I18n, callbacks: ControlsCallbacks) {
    this.root = root;
    this.i18n = i18n;
    this.callbacks = callbacks;
  }

  invalidate(): void {
    this.structureKey = '';
  }

  sync(config: ExperimentConfig, solution: FieldSolution, display: DisplayState): void {
    const key = [
      this.i18n.getLang(),
      config.source,
      config.model,
      config.electronDetector.mode,
      config.photonDetector.hwp1Active ? 1 : 0,
      config.photonDetector.hwp2Active ? 1 : 0,
      config.photonDetector.analyzerActive ? 1 : 0,
    ].join('|');

    if (key !== this.structureKey) {
      this.structureKey = key;
      this.renderFull(config, solution, display);
    } else {
      this.updateLiveReadouts(config, solution, display);
    }
  }

  private renderFull(config: ExperimentConfig, solution: FieldSolution, display: DisplayState): void {
    const t = (k: Parameters<I18n['t']>[0], v?: Record<string, string>) => this.i18n.t(k, v);
    const lang = this.i18n.getLang();
    this.root.innerHTML = '';

    // Notice banner host (only renders when slits closed / macro limit / sphere > slit)
    const noticeHost = document.createElement('div');
    noticeHost.id = 'ctrl-notice-host';
    this.root.appendChild(noticeHost);

    // 1. Essential Beam & Slit Geometry
    const secGeo = this.makeSection(t('secGeometry'));
    const specs = SOURCE_PARAM_SPECS[config.source];

    if (config.source === 'photons') {
      secGeo.appendChild(
        this.makeSlider({
          id: 'sl-wavelength',
          label: t('wavelength'),
          min: 380,
          max: 780,
          step: 1,
          value: config.wavelengthNm,
          display: `${Math.round(config.wavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`,
          spectrumBar: true,
          onChange: (v) => this.callbacks.onConfigPatch({ wavelengthNm: v }),
        }),
      );
    } else if (config.source === 'electrons') {
      secGeo.appendChild(
        this.makeSlider({
          id: 'sl-voltage',
          label: t('voltage'),
          min: ELECTRON_VOLTAGE_RANGE.min,
          max: ELECTRON_VOLTAGE_RANGE.max,
          step: ELECTRON_VOLTAGE_RANGE.step,
          value: Math.log10(Math.max(100, config.acceleratingVoltageV)),
          display: `${Math.round(config.acceleratingVoltageV)} V`,
          onChange: (v) => this.callbacks.onConfigPatch({ acceleratingVoltageV: Math.pow(10, v) }),
        }),
      );
    } else {
      secGeo.appendChild(
        this.makeSlider({
          id: 'sl-vel',
          label: t('particleVelocity'),
          min: 1,
          max: 50,
          step: 1,
          value: config.particleVelocityMps,
          display: `${config.particleVelocityMps.toFixed(0)} ${lang === 'ru' ? 'м/с' : 'm/s'}`,
          onChange: (v) => this.callbacks.onConfigPatch({ particleVelocityMps: v }),
        }),
      );
      secGeo.appendChild(
        this.makeSlider({
          id: 'sl-radius',
          label: t('particleRadius'),
          min: 0.2,
          max: 3.5,
          step: 0.1,
          value: config.particleRadiusMm,
          display: `${config.particleRadiusMm.toFixed(1)} ${lang === 'ru' ? 'мм' : 'mm'}`,
          onChange: (v) => this.callbacks.onConfigPatch({ particleRadiusMm: v }),
        }),
      );
    }

    secGeo.appendChild(
      this.makeSlider({
        id: 'sl-slit-width',
        label: t('slitWidth'),
        min: specs.slitWidth.min,
        max: specs.slitWidth.max,
        step: specs.slitWidth.step,
        value: specs.slitWidth.toSlider(config),
        display: specs.slitWidth.format(config, lang),
        onChange: (v) => this.callbacks.onConfigPatch(specs.slitWidth.fromSlider(v)),
      }),
    );
    secGeo.appendChild(
      this.makeSlider({
        id: 'sl-slit-sep',
        label: t('slitSeparation'),
        min: specs.slitSep.min,
        max: specs.slitSep.max,
        step: specs.slitSep.step,
        value: specs.slitSep.toSlider(config),
        display: specs.slitSep.format(config, lang),
        onChange: (v) => this.callbacks.onConfigPatch(specs.slitSep.fromSlider(v)),
      }),
    );
    secGeo.appendChild(
      this.makeSlider({
        id: 'sl-screen-dist',
        label: t('screenDistance'),
        min: specs.screenDist.min,
        max: specs.screenDist.max,
        step: specs.screenDist.step,
        value: specs.screenDist.toSlider(config),
        display: specs.screenDist.format(config, lang),
        onChange: (v) => this.callbacks.onConfigPatch(specs.screenDist.fromSlider(v)),
      }),
    );

    // Slit shutters
    const shutPair = document.createElement('div');
    shutPair.className = 'shutter-pair';
    const b1 = document.createElement('button');
    b1.type = 'button';
    b1.id = 'btn-shutter-1';
    b1.textContent = t('slit1Open');
    b1.addEventListener('click', () => this.callbacks.onConfigPatch({ slit1Open: !config.slit1Open }));

    const b2 = document.createElement('button');
    b2.type = 'button';
    b2.id = 'btn-shutter-2';
    b2.textContent = t('slit2Open');
    b2.addEventListener('click', () => this.callbacks.onConfigPatch({ slit2Open: !config.slit2Open }));
    shutPair.append(b1, b2);
    secGeo.appendChild(shutPair);
    this.root.appendChild(secGeo);

    // 2. Physically Modeled Which-Way Detector Panel
    const secDet = this.makeSection(t('secDetector'));

    if (config.source === 'photons') {
      const pd = config.photonDetector;
      secDet.appendChild(
        this.makeToggle('chk-hwp1', t('hwp1Toggle'), pd.hwp1Active, (checked) =>
          this.callbacks.onConfigPatch({ photonDetector: { ...pd, hwp1Active: checked } }),
        ),
      );
      if (pd.hwp1Active) {
        secDet.appendChild(
          this.makeSlider({
            id: 'sl-hwp1-ang',
            label: t('hwp1Angle'),
            min: 0,
            max: 90,
            step: 0.5,
            value: pd.hwp1AngleDeg,
            display: `${pd.hwp1AngleDeg.toFixed(1)}°`,
            onChange: (v) =>
              this.callbacks.onConfigPatch({ photonDetector: { ...pd, hwp1AngleDeg: v } }),
          }),
        );
      }
      secDet.appendChild(
        this.makeToggle('chk-hwp2', t('hwp2Toggle'), pd.hwp2Active, (checked) =>
          this.callbacks.onConfigPatch({ photonDetector: { ...pd, hwp2Active: checked } }),
        ),
      );
      if (pd.hwp2Active) {
        secDet.appendChild(
          this.makeSlider({
            id: 'sl-hwp2-ang',
            label: t('hwp2Angle'),
            min: 0,
            max: 90,
            step: 0.5,
            value: pd.hwp2AngleDeg,
            display: `${pd.hwp2AngleDeg.toFixed(1)}°`,
            onChange: (v) =>
              this.callbacks.onConfigPatch({ photonDetector: { ...pd, hwp2AngleDeg: v } }),
          }),
        );
      }
      secDet.appendChild(
        this.makeToggle('chk-analyzer', t('analyzerToggle'), pd.analyzerActive, (checked) =>
          this.callbacks.onConfigPatch({ photonDetector: { ...pd, analyzerActive: checked } }),
        ),
      );
      if (pd.analyzerActive) {
        secDet.appendChild(
          this.makeSlider({
            id: 'sl-analyzer-ang',
            label: t('analyzerAngle'),
            min: 0,
            max: 180,
            step: 1,
            value: pd.analyzerAngleDeg,
            display: `${Math.round(pd.analyzerAngleDeg)}°`,
            onChange: (v) =>
              this.callbacks.onConfigPatch({ photonDetector: { ...pd, analyzerAngleDeg: v } }),
          }),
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
        const mb = document.createElement('button');
        mb.type = 'button';
        mb.className = `seg-btn${ed.mode === mVal ? ' active' : ''}`;
        mb.textContent = mLbl;
        mb.addEventListener('click', () =>
          this.callbacks.onConfigPatch({ electronDetector: { ...ed, mode: mVal } }),
        );
        modeGrp.appendChild(mb);
      }
      secDet.appendChild(modeGrp);

      if (ed.mode !== 'off') {
        secDet.appendChild(
          this.makeSlider({
            id: 'sl-probe-lam',
            label: t('eProbeLambda'),
            min: ELECTRON_PROBE_LAMBDA_RANGE.min,
            max: ELECTRON_PROBE_LAMBDA_RANGE.max,
            step: ELECTRON_PROBE_LAMBDA_RANGE.step,
            value: Math.log10(Math.max(35, ed.probeWavelengthNm)),
            display: `${Math.round(ed.probeWavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`,
            onChange: (v) =>
              this.callbacks.onConfigPatch({
                electronDetector: { ...ed, probeWavelengthNm: Math.pow(10, v) },
              }),
          }),
        );
      }
      if (ed.mode === 'wide_beam') {
        secDet.appendChild(
          this.makeSlider({
            id: 'sl-probe-flux',
            label: t('eProbeFlux'),
            min: 0,
            max: 6,
            step: 0.05,
            value: ed.probeFlux1e25,
            display: `${ed.probeFlux1e25.toFixed(2)}×10²⁵`,
            onChange: (v) =>
              this.callbacks.onConfigPatch({
                electronDetector: { ...ed, probeFlux1e25: v },
              }),
          }),
        );
      } else if (ed.mode === 'localized_slits') {
        secDet.appendChild(
          this.makeSlider({
            id: 'sl-probe-flux1',
            label: t('eProbeFlux1'),
            min: 0,
            max: 6,
            step: 0.05,
            value: ed.slit1Flux1e25,
            display: `${ed.slit1Flux1e25.toFixed(2)}×10²⁵`,
            onChange: (v) =>
              this.callbacks.onConfigPatch({
                electronDetector: { ...ed, slit1Flux1e25: v },
              }),
          }),
        );
        secDet.appendChild(
          this.makeSlider({
            id: 'sl-probe-flux2',
            label: t('eProbeFlux2'),
            min: 0,
            max: 6,
            step: 0.05,
            value: ed.slit2Flux1e25,
            display: `${ed.slit2Flux1e25.toFixed(2)}×10²⁵`,
            onChange: (v) =>
              this.callbacks.onConfigPatch({
                electronDetector: { ...ed, slit2Flux1e25: v },
              }),
          }),
        );
      }
    } else {
      const md = config.macroDetector;
      secDet.appendChild(
        this.makeToggle('chk-pg1', t('pg1Toggle'), md.photogate1Active, (checked) =>
          this.callbacks.onConfigPatch({ macroDetector: { ...md, photogate1Active: checked } }),
        ),
      );
      secDet.appendChild(
        this.makeToggle('chk-pg2', t('pg2Toggle'), md.photogate2Active, (checked) =>
          this.callbacks.onConfigPatch({ macroDetector: { ...md, photogate2Active: checked } }),
        ),
      );
      secDet.appendChild(
        this.makeToggle('chk-edge', t('edgeScatter'), md.edgeScattering, (checked) =>
          this.callbacks.onConfigPatch({ macroDetector: { ...md, edgeScattering: checked } }),
        ),
      );
    }

    const detMetricsBox = document.createElement('div');
    detMetricsBox.className = 'detector-metrics';
    detMetricsBox.id = 'ctrl-det-metrics';
    secDet.appendChild(detMetricsBox);
    this.root.appendChild(secDet);

    // 3. Progressive Disclosure Accordion: Advanced Parameters, Presets & Visual Filters
    const advDetails = document.createElement('details');
    advDetails.className = 'advanced-details';
    advDetails.open = this.advancedOpen;
    advDetails.addEventListener('toggle', () => {
      this.advancedOpen = advDetails.open;
    });

    const summary = document.createElement('summary');
    summary.textContent = t('advancedSummary');
    advDetails.appendChild(summary);

    const advBody = document.createElement('div');
    advBody.className = 'advanced-content';

    // Curated Scientific Presets dropdown
    advBody.appendChild(this.makeFieldLabel(t('presetLabel')));
    const presetSel = document.createElement('select');
    presetSel.className = 'preset-select';
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = t('presetPlaceholder');
    presetSel.appendChild(defOpt);
    for (const p of EXPERIMENT_PRESETS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = lang === 'ru' ? p.nameRu : p.nameEn;
      presetSel.appendChild(opt);
    }
    presetSel.addEventListener('change', () => {
      if (presetSel.value) {
        this.callbacks.onPresetSelect(presetSel.value);
        presetSel.value = '';
      }
    });
    advBody.appendChild(presetSel);

    // Emission rate (for Quantum & Classical)
    if (config.model !== 'wave') {
      advBody.appendChild(
        this.makeSlider({
          id: 'sl-rate',
          label: t('emissionRate'),
          min: 0,
          max: Math.log10(4000),
          step: 0.05,
          value: Math.log10(Math.max(1, config.emissionRateHz)),
          display: `${Math.round(config.emissionRateHz)} /s`,
          onChange: (v) => this.callbacks.onConfigPatch({ emissionRateHz: Math.pow(10, v) }, false),
        }),
      );
    }

    // Shared advanced scientific knobs (screen window X_max, source width w_s, off-axis source offset x_0)
    advBody.appendChild(
      this.makeSlider({
        id: 'sl-screen-win',
        label: t('screenWindow'),
        min: specs.screenWindow.min,
        max: specs.screenWindow.max,
        step: specs.screenWindow.step,
        value: specs.screenWindow.toSlider(config),
        display: specs.screenWindow.format(config, lang),
        onChange: (v) => this.callbacks.onConfigPatch(specs.screenWindow.fromSlider(v)),
      }),
    );
    advBody.appendChild(
      this.makeSlider({
        id: 'sl-src-width',
        label: t('sourceWidth'),
        min: specs.sourceWidth.min,
        max: specs.sourceWidth.max,
        step: specs.sourceWidth.step,
        value: specs.sourceWidth.toSlider(config),
        display: specs.sourceWidth.format(config, lang),
        onChange: (v) => this.callbacks.onConfigPatch(specs.sourceWidth.fromSlider(v)),
      }),
    );
    advBody.appendChild(
      this.makeSlider({
        id: 'sl-src-offset',
        label: t('sourceOffset'),
        min: specs.sourceOffset.min,
        max: specs.sourceOffset.max,
        step: specs.sourceOffset.step,
        value: specs.sourceOffset.toSlider(config),
        display: specs.sourceOffset.format(config, lang),
        onChange: (v) => this.callbacks.onConfigPatch(specs.sourceOffset.fromSlider(v)),
      }),
    );

    if (config.source === 'photons') {
      if (!config.photonDetector.analyzerActive) {
        advBody.appendChild(
          this.makeToggle(
            'chk-pol-readout',
            t('polReadout'),
            config.photonDetector.polarizationReadout,
            (checked) =>
              this.callbacks.onConfigPatch({
                photonDetector: { ...config.photonDetector, polarizationReadout: checked },
              }),
          ),
        );
      }
    } else if (config.source === 'macro') {
      advBody.appendChild(
        this.makeSlider({
          id: 'sl-mass',
          label: t('particleMass'),
          min: 0.1,
          max: 10,
          step: 0.1,
          value: config.particleMassMg,
          display: `${config.particleMassMg.toFixed(1)} ${lang === 'ru' ? 'мг' : 'mg'}`,
          onChange: (v) => this.callbacks.onConfigPatch({ particleMassMg: v }),
        }),
      );
      advBody.appendChild(
        this.makeSlider({
          id: 'sl-beam-div',
          label: t('beamDiv'),
          min: 10,
          max: 90,
          step: 1,
          value: config.beamDivergenceMrad,
          display: `${Math.round(config.beamDivergenceMrad)} mrad`,
          onChange: (v) => this.callbacks.onConfigPatch({ beamDivergenceMrad: v }),
        }),
      );
    }

    // Visual & Tag Filter Controls
    advBody.appendChild(
      this.makeToggle('chk-wavefield', t('showWavefield'), display.showWavefield, (checked) =>
        this.callbacks.onDisplayChange({ showWavefield: checked }),
      ),
    );
    advBody.appendChild(
      this.makeToggle('chk-color-tag', t('colorByTag'), display.colorByTag, (checked) =>
        this.callbacks.onDisplayChange({ colorByTag: checked }),
      ),
    );
    advBody.appendChild(
      this.makeToggle('chk-theory', t('showTheory'), display.showTheory, (checked) =>
        this.callbacks.onDisplayChange({ showTheory: checked }),
      ),
    );
    advBody.appendChild(
      this.makeSlider({
        id: 'sl-exposure',
        label: t('exposure'),
        min: 0.35,
        max: 2.6,
        step: 0.05,
        value: display.exposure,
        display: `${display.exposure.toFixed(2)}×`,
        onChange: (v) => this.callbacks.onDisplayChange({ exposure: v }),
      }),
    );

    advBody.appendChild(this.makeFieldLabel(t('tagFilterLabel')));
    const filtGrp = document.createElement('div');
    filtGrp.className = 'seg-group seg-group-4';
    filtGrp.id = 'tag-filter-group';
    for (const [fVal, fLbl] of [
      ['all', t('filterAll')],
      ['slit1', t('filterS1')],
      ['slit2', t('filterS2')],
      ['unresolved', t('filterUnres')],
    ] as Array<[TagFilter, string]>) {
      const fb = document.createElement('button');
      fb.type = 'button';
      fb.dataset.filter = fVal;
      fb.className = `seg-btn${display.tagFilter === fVal ? ' active' : ''}`;
      fb.textContent = fLbl;
      fb.addEventListener('click', () => this.callbacks.onDisplayChange({ tagFilter: fVal }));
      filtGrp.appendChild(fb);
    }
    advBody.appendChild(filtGrp);

    advDetails.appendChild(advBody);
    this.root.appendChild(advDetails);

    this.updateLiveReadouts(config, solution, display);
  }

  private updateLiveReadouts(
    config: ExperimentConfig,
    solution: FieldSolution,
    display: DisplayState,
  ): void {
    const lang = this.i18n.getLang();
    const t = (k: Parameters<I18n['t']>[0], v?: Record<string, string>) => this.i18n.t(k, v);

    const b1 = this.root.querySelector<HTMLButtonElement>('#btn-shutter-1');
    const b2 = this.root.querySelector<HTMLButtonElement>('#btn-shutter-2');
    if (b1) b1.className = `shutter-btn${config.slit1Open ? ' open-s1' : ''}`;
    if (b2) b2.className = `shutter-btn${config.slit2Open ? ' open-s2' : ''}`;

    const setSliderVal = (id: string, numVal: number, text: string) => {
      const inp = this.root.querySelector<HTMLInputElement>(`#${id}`);
      const lbl = this.root.querySelector<HTMLElement>(`#${id}-val`);
      if (inp && document.activeElement !== inp) inp.value = String(numVal);
      if (lbl) lbl.textContent = text;
    };

    const specs = SOURCE_PARAM_SPECS[config.source];
    setSliderVal('sl-slit-width', specs.slitWidth.toSlider(config), specs.slitWidth.format(config, lang));
    setSliderVal('sl-slit-sep', specs.slitSep.toSlider(config), specs.slitSep.format(config, lang));
    setSliderVal('sl-screen-dist', specs.screenDist.toSlider(config), specs.screenDist.format(config, lang));
    setSliderVal('sl-screen-win', specs.screenWindow.toSlider(config), specs.screenWindow.format(config, lang));
    setSliderVal('sl-src-width', specs.sourceWidth.toSlider(config), specs.sourceWidth.format(config, lang));
    setSliderVal('sl-src-offset', specs.sourceOffset.toSlider(config), specs.sourceOffset.format(config, lang));

    if (config.source === 'photons') {
      setSliderVal('sl-wavelength', config.wavelengthNm, `${Math.round(config.wavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`);
      setSliderVal('sl-hwp1-ang', config.photonDetector.hwp1AngleDeg, `${config.photonDetector.hwp1AngleDeg.toFixed(1)}°`);
      setSliderVal('sl-hwp2-ang', config.photonDetector.hwp2AngleDeg, `${config.photonDetector.hwp2AngleDeg.toFixed(1)}°`);
      setSliderVal('sl-analyzer-ang', config.photonDetector.analyzerAngleDeg, `${Math.round(config.photonDetector.analyzerAngleDeg)}°`);
    } else if (config.source === 'electrons') {
      setSliderVal('sl-voltage', Math.log10(Math.max(100, config.acceleratingVoltageV)), `${Math.round(config.acceleratingVoltageV)} V`);
      setSliderVal('sl-probe-lam', Math.log10(Math.max(35, config.electronDetector.probeWavelengthNm)), `${Math.round(config.electronDetector.probeWavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`);
      setSliderVal('sl-probe-flux', config.electronDetector.probeFlux1e25, `${config.electronDetector.probeFlux1e25.toFixed(2)}×10²⁵`);
      setSliderVal('sl-probe-flux1', config.electronDetector.slit1Flux1e25, `${config.electronDetector.slit1Flux1e25.toFixed(2)}×10²⁵`);
      setSliderVal('sl-probe-flux2', config.electronDetector.slit2Flux1e25, `${config.electronDetector.slit2Flux1e25.toFixed(2)}×10²⁵`);
    } else {
      setSliderVal('sl-vel', config.particleVelocityMps, `${Math.round(config.particleVelocityMps)} ${lang === 'ru' ? 'м/с' : 'm/s'}`);
      setSliderVal('sl-radius', config.particleRadiusMm, `${config.particleRadiusMm.toFixed(1)} ${lang === 'ru' ? 'мм' : 'mm'}`);
      setSliderVal('sl-mass', config.particleMassMg, `${config.particleMassMg.toFixed(1)} ${lang === 'ru' ? 'мг' : 'mg'}`);
      setSliderVal('sl-beam-div', config.beamDivergenceMrad, `${Math.round(config.beamDivergenceMrad)} mrad`);
    }

    setSliderVal('sl-rate', Math.log10(Math.max(1, config.emissionRateHz)), `${Math.round(config.emissionRateHz)} /s`);
    setSliderVal('sl-exposure', display.exposure, `${display.exposure.toFixed(2)}×`);

    this.root.querySelectorAll<HTMLButtonElement>('#tag-filter-group .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.filter === display.tagFilter);
    });

    const noticeHost = this.root.querySelector('#ctrl-notice-host');
    if (noticeHost) {
      if (!config.slit1Open && !config.slit2Open) {
        noticeHost.innerHTML = `<div class="notice-box">${t('bothClosedNotice')}</div>`;
      } else if (config.source === 'macro' && 2 * config.particleRadiusMm * 1e-3 >= config.slitWidthM) {
        noticeHost.innerHTML = `<div class="notice-box">${t('sphereTooBigNotice')}</div>`;
      } else if (solution.resolutionLimited) {
        noticeHost.innerHTML = `<div class="notice-box">${t('insightResolution')}</div>`;
      } else if (solution.asymptoticGeometricLimit) {
        noticeHost.innerHTML = `<div class="notice-box">${t('macroLimitNotice', {
          lambda: `${solution.kinematics.wavelengthM.toExponential(1)} m`,
          fresnel: solution.kinematics.fresnelNumber.toExponential(1),
        })}</div>`;
      } else {
        noticeHost.innerHTML = '';
      }
    }

    const detBox = this.root.querySelector('#ctrl-det-metrics');
    if (detBox) {
      const ds = solution.detectorSummary;
      if (config.source === 'photons') {
        detBox.innerHTML = `
          <div class="det-metric"><span>${t('detPolDelta')}</span><strong>${ds.polarizationDeltaDeg.toFixed(1)}°</strong></div>
          <div class="det-metric"><span>⟨χ₁|χ₂⟩ / Γ</span><strong>${ds.coherenceSigned.toFixed(3)}</strong></div>
          <div class="det-metric"><span>${t('detTrans')}</span><strong>${(ds.detectorTransmission * 100).toFixed(1)}%</strong></div>
          <div class="det-metric"><span>D / |Γ|</span><strong>${ds.distinguishability.toFixed(3)} / ${ds.coherenceMagnitude.toFixed(3)}</strong></div>
        `;
      } else if (config.source === 'electrons') {
        const lamRatio = (config.electronDetector.probeWavelengthNm * 1e-9) / config.slitSeparationM;
        detBox.innerHTML = `
          <div class="det-metric"><span>${t('detTransit')}</span><strong>${(ds.transitTimeS * 1e12).toFixed(2)} ps</strong></div>
          <div class="det-metric"><span>${t('detNbar')}</span><strong>${ds.meanScatteredPhotons.toFixed(2)}</strong></div>
          <div class="det-metric"><span>${t('detOverlap')}</span><strong>${ds.probeSpatialOverlap.toFixed(3)} (λ/d=${formatCompactSci(lamRatio)})</strong></div>
          <div class="det-metric"><span>${t('detIrradiance')}</span><strong>${ds.probeIrradianceMWm2.toFixed(1)} MW/m²</strong></div>
        `;
      } else {
        detBox.innerHTML = `
          <div class="det-metric"><span>P(slit 1)</span><strong>${(solution.outcomeProbabilities.slit1 * 100).toFixed(1)}%</strong></div>
          <div class="det-metric"><span>P(slit 2)</span><strong>${(solution.outcomeProbabilities.slit2 * 100).toFixed(1)}%</strong></div>
        `;
      }
    }
  }

  private makeSection(title: string): HTMLElement {
    const sec = document.createElement('div');
    sec.className = 'ctrl-section';
    const h = document.createElement('h3');
    h.className = 'ctrl-section-title';
    h.textContent = title;
    sec.appendChild(h);
    return sec;
  }

  private makeFieldLabel(text: string): HTMLElement {
    const el = document.createElement('span');
    el.className = 'field-label';
    el.textContent = text;
    return el;
  }

  private makeToggle(
    id: string,
    label: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
  ): HTMLElement {
    const row = document.createElement('label');
    row.className = 'toggle-row';
    const span = document.createElement('span');
    span.textContent = label;
    const inp = document.createElement('input');
    inp.type = 'checkbox';
    inp.id = id;
    inp.checked = checked;
    inp.addEventListener('change', () => onChange(inp.checked));
    row.append(span, inp);
    return row;
  }

  private makeSlider(spec: SliderSpec): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'slider-row';

    const head = document.createElement('div');
    head.className = 'slider-head';
    const lbl = document.createElement('label');
    lbl.htmlFor = spec.id;
    lbl.textContent = spec.label;
    const val = document.createElement('span');
    val.className = 'slider-val';
    val.id = `${spec.id}-val`;
    val.textContent = spec.display;
    head.append(lbl, val);

    const inp = document.createElement('input');
    inp.type = 'range';
    inp.id = spec.id;
    inp.min = String(spec.min);
    inp.max = String(spec.max);
    inp.step = String(spec.step);
    inp.value = String(spec.value);
    inp.addEventListener('input', () => spec.onChange(parseFloat(inp.value)));

    wrap.append(head, inp);
    if (spec.spectrumBar) {
      const bar = document.createElement('div');
      bar.className = 'spectrum-bar';
      wrap.appendChild(bar);
    }
    return wrap;
  }
}
