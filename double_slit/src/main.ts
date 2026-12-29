import './styles.css';
import { I18n, type I18nKey, formatCompactSci, formatLengthSI } from './i18n';
import { rgbToHex } from './physics/constants';
import { SimulationEngine } from './physics/engine';
import { defaultConfigForSource } from './physics/kinematics';
import { EXPERIMENT_PRESETS } from './presets';
import type { InteractiveKind } from './scene/apparatusTypes';
import { type CameraPresetId, LabScene } from './scene/labScene';
import type { PhysicsModel, SourceKind } from './types';
import { DistributionChart } from './ui/chart';
import { ComparisonModal } from './ui/comparison';
import { ControlsPanel, type DisplayState } from './ui/controls';
import { GuidedTourCard } from './ui/guidedTour';
import { renderExportModal, renderPhysicsModal } from './ui/physicsModal';
import { EquipmentPopover, type PopoverKind } from './ui/popovers';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

class DoubleSlitApp {
  private readonly i18n = new I18n();
  private readonly engine = new SimulationEngine(defaultConfigForSource('photons'), 321);
  private readonly labScene: LabScene;
  private readonly controls: ControlsPanel;
  private readonly chart: DistributionChart;
  private readonly comparisonModal: ComparisonModal;
  private readonly guidedTour: GuidedTourCard;
  private readonly popover: EquipmentPopover;

  private readonly display: DisplayState = {
    showWavefield: true,
    colorByTag: true,
    showTheory: true,
    tagFilter: 'all',
    exposure: 1.08,
  };

  private isPlaying = true;
  private showPins = true;
  private analyticsOpen = false;
  private controlsOpen = false;
  private emitCarry = 0;
  private flightBudget = 0;
  private lastFrameTime = performance.now();
  private elapsed = 0;
  private uiRefreshAccum = 0;
  private uiDirty = true;
  private lastSyncedHits = -1;
  private toastTimer: number | null = null;
  private readonly pinCache: Record<
    'source' | 'slits' | 'detector' | 'screen',
    { text: string; x: number; y: number; visible: boolean }
  > = {
    source: { text: '', x: -9999, y: -9999, visible: false },
    slits: { text: '', x: -9999, y: -9999, visible: false },
    detector: { text: '', x: -9999, y: -9999, visible: false },
    screen: { text: '', x: -9999, y: -9999, visible: false },
  };

  private readonly hoverTooltip = byId<HTMLElement>('hover-tooltip');
  private readonly dragBadge = byId<HTMLElement>('drag-badge');
  private readonly toastBanner = byId<HTMLElement>('toast-banner');
  private readonly insightRibbon = byId<HTMLElement>('insight-ribbon');
  private readonly telemetryGrid = byId<HTMLElement>('telemetry-grid');
  private readonly chartLegend = byId<HTMLElement>('chart-legend');
  private readonly headerRegimePill = byId<HTMLElement>('header-regime-pill');
  private readonly brandDot = byId<HTMLElement>('brand-spectral-dot');
  private readonly savedBadge = byId<HTMLElement>('saved-count-badge');
  private readonly playPauseLabel = byId<HTMLElement>('play-pause-label');
  private readonly controlsDrawer = byId<HTMLElement>('controls-drawer');
  private readonly analyticsCard = byId<HTMLElement>('analytics-card');
  private readonly pinsContainer = byId<HTMLElement>('scene-pins');
  private readonly pinEls = {
    source: byId<HTMLButtonElement>('pin-source'),
    slits: byId<HTMLButtonElement>('pin-slits'),
    detector: byId<HTMLButtonElement>('pin-detector'),
    screen: byId<HTMLButtonElement>('pin-screen'),
  };

  constructor() {
    this.labScene = new LabScene(byId('viewport'), {
      onEquipmentClick: (kind, cx, cy) => this.handle3DEquipmentClick(kind, cx, cy),
      onEmptyCanvasClick: () => this.popover.close(),
      onScreenDistanceDrag: (newL, cx, cy) => {
        this.engine.updateConfig({ screenDistanceM: newL }, true);
        this.onFieldChanged();
        const lang = this.i18n.getLang();
        const dx = this.engine.getSolution().kinematics.expectedFringeSpacingM;
        this.dragBadge.textContent = `L = ${formatLengthSI(newL, lang)}  •  Δx = ${formatLengthSI(dx, lang)}`;
        this.dragBadge.style.left = `${cx}px`;
        this.dragBadge.style.top = `${cy}px`;
        this.dragBadge.classList.remove('hidden');
      },
      onScreenDistanceDragEnd: () => {
        this.dragBadge.classList.add('hidden');
      },
      onHoverTooltip: (meta, x, y) => {
        // Highlight the matching 3D equipment pin for immediate spatial feedback
        const hoverPinId: 'source' | 'slits' | 'detector' | 'screen' | null = !meta
          ? null
          : meta.kind === 'source'
            ? 'source'
            : meta.kind === 'slits_stage' || meta.kind === 'shutter1' || meta.kind === 'shutter2'
              ? 'slits'
              : meta.kind === 'screen_carriage'
                ? 'screen'
                : 'detector';
        for (const id of ['source', 'slits', 'detector', 'screen'] as const) {
          this.pinEls[id].classList.toggle('pin-hovered', id === hoverPinId);
        }

        if (!meta) {
          this.hoverTooltip.classList.add('hidden');
          return;
        }
        this.hoverTooltip.textContent = this.i18n.t(meta.tooltipKey as I18nKey);
        this.hoverTooltip.style.left = `${x}px`;
        this.hoverTooltip.style.top = `${y}px`;
        this.hoverTooltip.classList.remove('hidden');
      },
      onBallisticParticleLand: (hit) => {
        this.engine.recordHit(hit);
        this.uiDirty = true;
      },
    });

    this.chart = new DistributionChart(
      byId<HTMLCanvasElement>('distribution-chart'),
      byId('chart-hover-readout'),
      this.i18n,
    );

    this.controls = new ControlsPanel(byId('controls-body'), this.i18n, {
      onPresetSelect: (presetId) => {
        const preset = EXPERIMENT_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        this.engine.setConfig(preset.config, true);
        this.controls.invalidate();
        this.onFieldChanged();
      },
      onConfigPatch: (patch, resetHits = true) => {
        this.engine.updateConfig(patch, resetHits);
        if (resetHits) this.onFieldChanged();
        else this.syncUI();
      },
      onDisplayChange: (patch) => {
        Object.assign(this.display, patch);
        this.labScene.setDisplayOptions({
          showWavefield: this.display.showWavefield,
          colorByTag: this.display.colorByTag,
          tagFilter: this.display.tagFilter,
          exposure: this.display.exposure,
        });
        this.syncUI();
      },
    });

    this.popover = new EquipmentPopover(byId('equipment-popover'), this.i18n, {
      onConfigPatch: (patch, resetHits = true) => {
        this.engine.updateConfig(patch, resetHits);
        if (resetHits) this.onFieldChanged();
        else this.syncUI();
      },
      onClose: () => {},
    });

    this.guidedTour = new GuidedTourCard(byId('guided-tour-card'), this.i18n, {
      onApplyStep: (cfg, initialBurst) => {
        this.popover.close();
        this.engine.setConfig(cfg, true);
        this.controls.invalidate();
        this.onFieldChanged();
        if (initialBurst && initialBurst > 0 && cfg.model !== 'wave') {
          this.triggerBurst(initialBurst);
        }
      },
      onStepAction: (patch, burst) => {
        if (patch) {
          this.engine.updateConfig(patch, true);
          this.controls.invalidate();
          this.onFieldChanged();
        }
        if (burst && burst > 0) {
          this.triggerBurst(burst);
        }
      },
      onClose: () => {
        byId('btn-toggle-guide').classList.remove('active');
      },
    });

    this.comparisonModal = new ComparisonModal(
      byId('compare-modal-body'),
      this.engine,
      this.i18n,
      () => this.updateSavedCountBadge(),
    );

    this.bindUIAndShortcuts();
    this.i18n.onChange(() => this.applyLanguage());

    this.applyLanguage();
    // Initialize Step 1 of the Guided Discovery tour (hero 532 nm optical wave bench)
    this.guidedTour.goTo(0);
    this.loop(performance.now());
  }

  private handle3DEquipmentClick(kind: InteractiveKind, cx: number, cy: number): void {
    const cfg = this.engine.getConfig();
    if (kind === 'shutter1') {
      this.engine.updateConfig({ slit1Open: !cfg.slit1Open }, true);
      this.onFieldChanged();
      return;
    }
    if (kind === 'shutter2') {
      this.engine.updateConfig({ slit2Open: !cfg.slit2Open }, true);
      this.onFieldChanged();
      return;
    }
    if (kind === 'source') {
      this.popover.open('source', cx, cy, cfg, this.engine.getSolution());
      return;
    }
    if (kind === 'slits_stage') {
      this.popover.open('slits', cx, cy, cfg, this.engine.getSolution());
      return;
    }
    if (kind === 'detector1' || kind === 'detector2' || kind === 'analyzer') {
      this.popover.open('detector', cx, cy, cfg, this.engine.getSolution());
    }
  }

  private bindUIAndShortcuts(): void {
    // 3D Floating Pin Click Handlers
    const openPinPopover = (kind: PopoverKind, btn: HTMLElement) => {
      const rect = btn.getBoundingClientRect();
      this.popover.open(kind, rect.right, rect.top, this.engine.getConfig(), this.engine.getSolution());
    };
    this.pinEls.source.addEventListener('click', () => openPinPopover('source', this.pinEls.source));
    this.pinEls.slits.addEventListener('click', () => openPinPopover('slits', this.pinEls.slits));
    this.pinEls.detector.addEventListener('click', () =>
      openPinPopover('detector', this.pinEls.detector),
    );
    this.pinEls.screen.addEventListener('click', () => this.activateCameraPreset('screen'));

    // Top-left & Top-right progressive-disclosure toggles
    byId('btn-toggle-guide').addEventListener('click', () => {
      const next = !this.guidedTour.isOpen();
      this.guidedTour.setOpen(next, false);
      byId('btn-toggle-guide').classList.toggle('active', next);
    });

    byId('btn-toggle-controls').addEventListener('click', () => this.setControlsOpen(!this.controlsOpen));
    byId('btn-close-controls').addEventListener('click', () => this.setControlsOpen(false));

    byId('btn-toggle-analytics').addEventListener('click', () =>
      this.setAnalyticsOpen(!this.analyticsOpen),
    );
    byId('btn-close-analytics').addEventListener('click', () => this.setAnalyticsOpen(false));

    // Bottom Studio Capsule: Source & Model selectors
    document.querySelectorAll<HTMLButtonElement>('#cap-source-group .cap-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.source as SourceKind;
        this.popover.close();
        if (src === this.engine.getConfig().source) return;
        this.engine.switchSource(src, true);
        this.controls.invalidate();
        this.onFieldChanged();
      });
    });

    document.querySelectorAll<HTMLButtonElement>('#cap-model-group .cap-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mod = btn.dataset.model as PhysicsModel;
        if (mod === this.engine.getConfig().model) return;
        this.engine.updateConfig({ model: mod }, true);
        this.controls.invalidate();
        this.onFieldChanged();
      });
    });

    // Camera presets & pin toggle
    document.querySelectorAll<HTMLButtonElement>('.cam-btn[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activateCameraPreset(btn.dataset.cam as CameraPresetId);
      });
    });
    byId('btn-toggle-pins').addEventListener('click', () => {
      this.showPins = !this.showPins;
      byId('btn-toggle-pins').classList.toggle('active', this.showPins);
      this.pinsContainer.classList.toggle('hidden', !this.showPins);
    });

    // Playback & Burst actions
    byId('btn-play-pause').addEventListener('click', () => this.togglePlay());
    byId('btn-shot-1').addEventListener('click', () => this.triggerSingleShot());
    byId('btn-shot-1k').addEventListener('click', () => this.triggerBurst(1000));
    byId('btn-shot-10k').addEventListener('click', () => this.triggerBurst(10000));
    byId('btn-clear').addEventListener('click', () => this.clearScreen());

    // Scientific tools inside Analytics & Top Bar
    byId('btn-save-run').addEventListener('click', () => {
      const snap = this.engine.saveCurrentRun();
      this.comparisonModal.selectRun(snap.id);
      this.updateSavedCountBadge();
      this.showToast(`${this.i18n.t('savedToast')}: ${snap.label}`);
    });

    byId('btn-open-compare').addEventListener('click', () => {
      this.comparisonModal.render();
      byId('compare-modal').classList.remove('hidden');
    });

    byId('btn-open-export').addEventListener('click', () => {
      renderExportModal(byId('export-modal-body'), this.engine, this.i18n);
      byId('export-modal').classList.remove('hidden');
    });

    byId('btn-open-physics').addEventListener('click', () => {
      renderPhysicsModal(byId('physics-modal-body'), this.i18n);
      byId('physics-modal').classList.remove('hidden');
    });

    // Modals close
    document.querySelectorAll<HTMLElement>('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.closeModal;
        if (id) byId(id).classList.add('hidden');
      });
    });
    document.querySelectorAll<HTMLElement>('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // Language switch
    document.querySelectorAll<HTMLButtonElement>('.lang-btn[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const l = btn.dataset.lang;
        if (l === 'ru' || l === 'en') this.i18n.setLang(l);
      });
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const modal = document.querySelector<HTMLElement>('.modal-backdrop:not(.hidden)');
      if (e.key === 'Escape') {
        if (modal) modal.classList.add('hidden');
        else if (this.popover.isOpen()) this.popover.close();
        else if (this.controlsOpen) this.setControlsOpen(false);
        else if (this.analyticsOpen) this.setAnalyticsOpen(false);
        return;
      }
      if (modal || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea, [contenteditable]')) return;
      if (e.code === 'Space') {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === 'c' || e.key === 'C') {
        this.clearScreen();
      } else if (e.key === 's' || e.key === 'S') {
        this.triggerSingleShot();
      } else if (e.key === '1') {
        this.activateCameraPreset('overview');
      } else if (e.key === '2') {
        this.activateCameraPreset('slits');
      } else if (e.key === '3') {
        this.activateCameraPreset('screen');
      } else if (e.key === '4') {
        this.activateCameraPreset('top');
      }
    });
  }

  private setControlsOpen(open: boolean): void {
    if (open && window.innerWidth < 1024) this.setAnalyticsOpen(false);
    this.controlsOpen = open;
    this.controlsDrawer.classList.toggle('hidden', !open);
    byId('btn-toggle-controls').classList.toggle('active', open);
    if (open) {
      this.popover.close();
      this.syncUI();
    }
  }

  private setAnalyticsOpen(open: boolean): void {
    if (open && window.innerWidth < 1024) this.setControlsOpen(false);
    this.analyticsOpen = open;
    this.analyticsCard.classList.toggle('hidden', !open);
    byId('btn-toggle-analytics').classList.toggle('active', open);
    if (open) {
      requestAnimationFrame(() => this.syncUI());
    }
  }

  private activateCameraPreset(cam: CameraPresetId): void {
    this.labScene.setCameraPreset(cam);
    document.querySelectorAll<HTMLButtonElement>('.cam-btn[data-cam]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.cam === cam);
    });
  }

  private togglePlay(): void {
    this.isPlaying = !this.isPlaying;
    this.playPauseLabel.textContent = this.i18n.t(this.isPlaying ? 'pause' : 'play');
  }

  private clearScreen(): void {
    this.engine.clearHits();
    this.labScene.clearScreen(this.engine.getConfig().screenHalfWidthM);
    this.syncUI();
  }

  private triggerSingleShot(): void {
    const cfg = this.engine.getConfig();
    if (cfg.model === 'wave') return;
    const isBallistic = cfg.model === 'classical' || this.engine.getSolution().asymptoticGeometricLimit;
    const hit = this.engine.emitSingle(!isBallistic);
    if (hit) {
      this.labScene.visualizeEmittedHit(hit, cfg, this.engine.getSolution());
    }
    this.syncUI();
  }

  private triggerBurst(count: number): void {
    const cfg = this.engine.getConfig();
    if (cfg.model === 'wave') return;
    const hits = this.engine.emitBurst(count);
    this.labScene.stampHitBatch(hits, cfg, this.engine.getSolution());
    this.syncUI();
  }

  private onFieldChanged(): void {
    this.emitCarry = 0;
    this.flightBudget = 0;
    this.labScene.clearScreen(this.engine.getConfig().screenHalfWidthM);
    this.syncUI();
  }

  private updateSavedCountBadge(): void {
    this.savedBadge.textContent = String(this.engine.getSavedRuns().length);
  }

  private showToast(msg: string): void {
    this.toastBanner.textContent = msg;
    this.toastBanner.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastBanner.classList.add('hidden');
    }, 2400);
  }

  private applyLanguage(): void {
    document.title = this.i18n.t('pageTitle');
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const k = el.dataset.i18n as I18nKey;
      if (k) el.textContent = this.i18n.t(k);
    });
    document.querySelectorAll<HTMLButtonElement>('.lang-btn[data-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.lang === this.i18n.getLang());
    });
    this.playPauseLabel.textContent = this.i18n.t(this.isPlaying ? 'pause' : 'play');
    this.controls.invalidate();
    this.guidedTour.render();
    this.syncUI();
  }

  private computeLiveInsight(): string {
    const cfg = this.engine.getConfig();
    const sol = this.engine.getSolution();
    const ds = sol.detectorSummary;
    const t = (k: I18nKey, vars?: Record<string, string>) => this.i18n.t(k, vars);

    if (!cfg.slit1Open && !cfg.slit2Open) return t('insightClosed');
    if (cfg.source === 'macro' && 2 * cfg.particleRadiusMm * 1e-3 >= cfg.slitWidthM) {
      return t('insightSphereBig');
    }
    if (sol.transmissionFactor === 0) return t('insightDark');
    if (sol.resolutionLimited) return t('insightResolution');
    if (cfg.slit1Open !== cfg.slit2Open) return t('insightOneSlit');
    if (cfg.model === 'classical' || sol.asymptoticGeometricLimit) return t('insightClassical');

    if (cfg.source === 'photons' && ds.kind === 'photon_eraser' && sol.effectiveCoherence > 0.99 && ds.polarizationDeltaDeg === 90) {
      const phi = String(Math.round(cfg.photonDetector.analyzerAngleDeg));
      return sol.effectiveCoherenceSigned < 0
        ? t('insightEraserMinus', { phi })
        : t('insightEraserPlus', { phi });
    }

    if (
      cfg.source === 'electrons' &&
      cfg.electronDetector.mode === 'wide_beam' &&
      ds.meanScatteredPhotons > 0.4
    ) {
      const ratio = (cfg.electronDetector.probeWavelengthNm * 1e-9) / cfg.slitSeparationM;
      if (ratio > 3.5 && sol.visibilityTheory > 0.5) {
        return t('insightElectronLongProbe', { ratio: formatCompactSci(ratio) });
      }
    }

    if (ds.distinguishability > 0.999 && sol.effectiveCoherence < 0.01) {
      return t('insightQuantumWhichWay', { D: ds.distinguishability.toFixed(2) });
    }
    if (cfg.sourceWidthM > 0 || ds.kind === 'photon_eraser') {
      return t('insightContrast', { G: sol.effectiveCoherence.toFixed(2), D: ds.distinguishability.toFixed(2) });
    }
    if (ds.distinguishability > 0.15) {
      return t('insightQuantumPartial', {
        D: ds.distinguishability.toFixed(2),
        G: sol.effectiveCoherence.toFixed(2),
      });
    }

    return cfg.model === 'wave' ? t('insightWaveFull') : t('insightQuantumFull');
  }

  private updatePinPositionsAndLabels(): void {
    if (!this.showPins) return;
    const cfg = this.engine.getConfig();
    const sol = this.engine.getSolution();
    const lang = this.i18n.getLang();
    const t = (k: I18nKey) => this.i18n.t(k);

    const texts: Record<'source' | 'slits' | 'detector' | 'screen', string> = {
      source: '',
      slits: '',
      detector: '',
      screen: `${t('pinScreen')} ${formatLengthSI(cfg.screenDistanceM, lang)}`,
    };

    if (cfg.source === 'photons') {
      texts.source = `${t('pinSourceLaser')} · ${Math.round(cfg.wavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'}`;
    } else if (cfg.source === 'electrons') {
      const u = Math.round(cfg.acceleratingVoltageV);
      texts.source = `${t('pinSourceElectron')} · ${u >= 1000 ? `${(u / 1000).toFixed(1)} kV` : `${u} V`}`;
    } else {
      texts.source = `${t('pinSourceMacro')} · ${Math.round(cfg.particleVelocityMps)} ${lang === 'ru' ? 'м/с' : 'm/s'}`;
    }

    const slitStatus =
      cfg.slit1Open && cfg.slit2Open
        ? `${formatLengthSI(cfg.slitWidthM, lang)} / ${formatLengthSI(cfg.slitSeparationM, lang)}`
        : cfg.slit1Open || cfg.slit2Open
          ? lang === 'ru'
            ? '1 щель'
            : '1 slit'
          : lang === 'ru'
            ? 'закрыты'
            : 'closed';
    texts.slits = `${t('pinSlits')} · ${slitStatus}`;

    const ds = sol.detectorSummary;
    let detTxt = t('pinDetectorOff');
    if (cfg.source === 'photons') {
      if (ds.kind === 'photon_eraser') detTxt = `Eraser ${Math.round(cfg.photonDetector.analyzerAngleDeg)}°`;
      else if (ds.kind === 'photon_hwp') detTxt = `HWP Δα=${Math.round(ds.polarizationDeltaDeg)}°`;
    } else if (cfg.source === 'electrons') {
      if (cfg.electronDetector.mode === 'wide_beam') {
        detTxt = `${Math.round(cfg.electronDetector.probeWavelengthNm)} ${lang === 'ru' ? 'нм' : 'nm'} · n̄=${ds.meanScatteredPhotons.toFixed(1)}`;
      } else if (cfg.electronDetector.mode === 'localized_slits') {
        detTxt = `n̄₁=${ds.meanScatteredSlit1.toFixed(1)}, n̄₂=${ds.meanScatteredSlit2.toFixed(1)}`;
      }
    } else {
      const nGates =
        (cfg.macroDetector.photogate1Active ? 1 : 0) + (cfg.macroDetector.photogate2Active ? 1 : 0);
      detTxt = nGates > 0 ? `${nGates}/2 ON` : t('pinDetectorOff');
    }
    texts.detector = `${t('pinDetector')} · ${detTxt}`;

    // Dirty-checked GPU-composited pin updates (zero layout reflow & zero idle DOM churn!)
    const projected = this.labScene.getProjectedPins();
    for (const p of projected) {
      const el = this.pinEls[p.id];
      const cache = this.pinCache[p.id];
      const nextText = texts[p.id];
      if (cache.text !== nextText) {
        cache.text = nextText;
        el.textContent = nextText;
      }
      if (cache.visible !== p.visible) {
        cache.visible = p.visible;
        el.classList.toggle('hidden', !p.visible);
      }
      if (p.visible) {
        const rx = Math.round(p.x);
        const ry = Math.round(p.y);
        if (cache.x !== rx || cache.y !== ry) {
          cache.x = rx;
          cache.y = ry;
          el.style.setProperty('--pin-x', `${rx}px`);
          el.style.setProperty('--pin-y', `${ry}px`);
        }
      }
    }
  }

  private syncUI(): void {
    this.uiDirty = false;
    const cfg = this.engine.getConfig();
    const sol = this.engine.getSolution();
    const hist = this.engine.getHistogram();
    this.lastSyncedHits = hist.totalHits;
    const lang = this.i18n.getLang();
    const t = (k: I18nKey) => this.i18n.t(k);

    // Sync bottom studio capsule pills
    document.querySelectorAll<HTMLButtonElement>('#cap-source-group .cap-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.source === cfg.source));
      b.classList.toggle('active', b.dataset.source === cfg.source);
    });
    document.querySelectorAll<HTMLButtonElement>('#cap-model-group .cap-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.model === cfg.model));
      b.classList.toggle('active', b.dataset.model === cfg.model);
    });
    document.querySelectorAll<HTMLElement>('.discrete-only').forEach((el) => {
      el.classList.toggle('hidden', cfg.model === 'wave');
    });

    // Live 1-line human-friendly insight caption
    const hitBadge = cfg.model !== 'wave' && hist.totalHits > 0 ? `  •  N = ${hist.totalHits.toLocaleString()}` : '';
    this.insightRibbon.textContent = `${this.computeLiveInsight()}${hitBadge}`;

    // Brand spectral dot & regime pill
    const hex = rgbToHex(sol.kinematics.spectralColor);
    this.brandDot.style.background = hex;
    this.brandDot.style.boxShadow = `0 0 10px ${hex}`;
    this.headerRegimePill.textContent = this.i18n.regimeLabel(cfg.model === 'classical' ? 'geometric' : sol.kinematics.regime);
    const warning = byId('resolution-warning');
    warning.classList.toggle('hidden', !sol.resolutionLimited);
    warning.textContent = sol.resolutionLimited ? t('insightResolution') : '';

    // Sync contextual popover & open inspector drawer
    if (this.popover.isOpen()) {
      this.popover.sync(cfg, sol);
    }
    if (this.controlsOpen) {
      this.controls.sync(cfg, sol, this.display);
    }

    // Sync live Analytics chart & telemetry when open
    if (this.analyticsOpen) {
      const stats = this.engine.getStatistics();
      this.chart.render(cfg, sol, hist, {
        showTheory: this.display.showTheory,
        colorByTag: this.display.colorByTag,
        tagFilter: this.display.tagFilter,
      });

      this.chartLegend.innerHTML = `
        <span class="legend-item"><span class="legend-swatch" style="background:#f8fafc"></span>${t('tagLegendAll')}</span>
        <span class="legend-item"><span class="legend-swatch" style="background:${hex}"></span>${t('tagLegendU')} (${stats.unresolvedHits})</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#22d3ee"></span>${t('tagLegendS1')} (${stats.slit1Hits})</span>
        <span class="legend-item"><span class="legend-swatch" style="background:#f59e0b"></span>${t('tagLegendS2')} (${stats.slit2Hits})</span>
      `;

      const kin = sol.kinematics;
      const ds = sol.detectorSummary;
      const velStr =
        cfg.source === 'photons'
          ? `c / ${kin.energyEv.toFixed(2)} eV`
          : cfg.source === 'electrons'
            ? `${(kin.beta * 100).toFixed(1)}% c / ${Math.round(kin.energyEv)} eV`
            : `${kin.velocityMps.toFixed(0)} m/s`;
      const visEmpStr = stats.empiricalVisibility !== null ? stats.empiricalVisibility.toFixed(2) : '—';
      const chiStr =
        stats.chiSquaredPerDof !== null ? `${stats.chiSquaredPerDof.toFixed(2)}` : '—';

      this.telemetryGrid.innerHTML = `
        <div class="stat-card"><span class="stat-label">${t('statWavelength')}</span><span class="stat-value accent">${formatLengthSI(kin.wavelengthM, lang)}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statVelocity')}</span><span class="stat-value">${velStr}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statFresnel')}</span><span class="stat-value">${formatCompactSci(kin.fresnelNumber)}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statFringe')}</span><span class="stat-value">${sol.densitySampling === 'cell' ? '—' : formatLengthSI(kin.expectedFringeSpacingM, lang)}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statCoherence')}</span><span class="stat-value good">${sol.effectiveCoherence.toFixed(3)}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statDistinguish')}</span><span class="stat-value warn">${ds.distinguishability.toFixed(3)}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statVisibility')}</span><span class="stat-value">${sol.visibilityTheory.toFixed(3)} / ${visEmpStr}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statEnglert')}</span><span class="stat-value">${stats.englertSum.toFixed(3)} ≤ 1</span></div>
        <div class="stat-card"><span class="stat-label">${t('statHits')}</span><span class="stat-value accent">${stats.totalHits.toLocaleString()}</span></div>
        <div class="stat-card"><span class="stat-label">${t('statChi2')}</span><span class="stat-value">${chiStr}</span></div>
      `;
    }
  }

  private readonly loop = (now: number): void => {
    requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    if (this.isPlaying) {
      this.elapsed += dt;
    }

    const cfg = this.engine.getConfig();
    const sol = this.engine.getSolution();

    if (this.isPlaying && cfg.model !== 'wave') {
      this.emitCarry += cfg.emissionRateHz * dt;
      this.flightBudget = Math.min(10, this.flightBudget + 180 * dt);
      const toEmit = Math.floor(this.emitCarry);
      this.emitCarry -= toEmit;

      if (toEmit > 0) {
        const isBallisticFlight = cfg.model === 'classical' || sol.asymptoticGeometricLimit;
        if (isBallisticFlight) {
          // Limit animated flights, never replace incident rays with guaranteed hits.
          const visualCount = Math.min(toEmit, Math.floor(this.flightBudget));
          this.flightBudget -= visualCount;
          for (let i = 0; i < visualCount; i++) {
            const hit = this.engine.emitSingle(false);
            if (hit) this.labScene.visualizeEmittedHit(hit, cfg, sol);
          }
          if (toEmit > visualCount) {
            const hits = this.engine.traceBatch(toEmit - visualCount);
            this.labScene.stampHitBatch(hits, cfg, sol);
          }
        } else {
          const visualCount = toEmit <= 12 ? toEmit : 4;
          if (toEmit > visualCount) {
            this.labScene.stampHitBatch(this.engine.emitBurst(toEmit - visualCount), cfg, sol);
          }
          for (let i = 0; i < visualCount; i++) {
            const hit = this.engine.emitSingle();
            if (hit) this.labScene.visualizeEmittedHit(hit, cfg, sol);
          }
        }
      }
    }

    this.labScene.update(dt, this.elapsed, cfg, sol, this.isPlaying);
    this.updatePinPositionsAndLabels();

    this.uiRefreshAccum += dt;
    if (this.uiRefreshAccum >= 0.08) {
      this.uiRefreshAccum = 0;
      const curHits = this.engine.getHistogram().totalHits;
      if (this.uiDirty || curHits !== this.lastSyncedHits) {
        this.syncUI();
      }
    }
  };
}

new DoubleSlitApp();
