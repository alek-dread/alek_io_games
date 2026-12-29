import type { I18n } from '../i18n';
import { defaultConfigForSource } from '../physics/kinematics';
import type { ExperimentConfig } from '../types';

export interface TourStep {
  id: string;
  titleRu: string;
  titleEn: string;
  bodyRu: string;
  bodyEn: string;
  actionLabelRu?: string;
  actionLabelEn?: string;
  undoActionLabelRu?: string;
  undoActionLabelEn?: string;
  buildConfig: () => ExperimentConfig;
  initialBurst?: number;
  actionBurst?: number;
  actionPatch?: Partial<ExperimentConfig>;
  undoActionPatch?: Partial<ExperimentConfig>;
}

export const GUIDED_TOUR_STEPS: TourStep[] = [
  {
    id: 'step_wave',
    titleRu: 'Свет как волна — интерференция',
    titleEn: 'Light as a Wave — Interference',
    bodyRu:
      'Лазерная волна проходит сразу через обе щели. Две волны складываются: там, где гребни совпадают — яркая полоса, где гасят друг друга — темнота.',
    bodyEn:
      'A laser wave passes through both slits at once. Where crests meet they reinforce into bright bands; where crest meets trough they cancel out.',
    actionLabelRu: 'Закрыть щель 2 (проверить с одной)',
    actionLabelEn: 'Close Slit 2 (Test One Slit)',
    undoActionLabelRu: 'Снова открыть обе щели',
    undoActionLabelEn: 'Re-open Both Slits',
    buildConfig: () => {
      const c = defaultConfigForSource('photons');
      c.model = 'wave';
      c.wavelengthNm = 532;
      return c;
    },
    actionPatch: { slit2Open: false },
    undoActionPatch: { slit2Open: true },
  },
  {
    id: 'step_classical',
    titleRu: 'Для сравнения: обычные шарики',
    titleEn: 'For Contrast: Everyday Pellets',
    bodyRu:
      'Твёрдые микросферы летят строго по прямой. Проходя через две прорези, они оставляют на экране ровно две геометрические полосы — никакой интерференции.',
    bodyEn:
      'Solid spheres fly in straight lines. Passing through two slits, they leave exactly two geometric bands — zero interference.',
    actionLabelRu: 'Выпустить ещё +800 частиц',
    actionLabelEn: 'Fire +800 More Pellets',
    buildConfig: () => {
      const c = defaultConfigForSource('macro');
      c.model = 'classical';
      c.emissionRateHz = 70;
      return c;
    },
    initialBurst: 450,
    actionBurst: 800,
  },
  {
    id: 'step_quantum',
    titleRu: 'Загадка одиночных фотонов',
    titleEn: 'The Single-Photon Mystery',
    bodyRu:
      'Мы ввели ослабитель — теперь фотоны летят по одному и дают точечные вспышки. Накопите тысячу попаданий: из случайных точек проступит волновая интерференция!',
    bodyEn:
      'With an attenuator in place, photons arrive one by one as single dots. Accumulate a thousand hits and watch wave fringes emerge from individual particles!',
    actionLabelRu: 'Выпустить +1 500 фотонов',
    actionLabelEn: 'Fire +1,500 Photons',
    buildConfig: () => {
      const c = defaultConfigForSource('photons');
      c.model = 'quantum';
      c.wavelengthNm = 532;
      c.emissionRateHz = 120;
      return c;
    },
    initialBurst: 180,
    actionBurst: 1500,
  },
  {
    id: 'step_whichway_eraser',
    titleRu: 'Подсмотрим за щелью и «сотрём» след',
    titleEn: 'Peek at the Path — Then Erase It',
    bodyRu:
      'Поворотные пластинки λ/2 пометили путь поляризацией — не поглотив ни одного фотона, полосы исчезли! Нажмите кнопку ниже, чтобы ввести анализатор и вернуть интерференцию.',
    bodyEn:
      'Half-wave plates tag each slit with orthogonal polarization — fringes vanish without absorbing a single photon! Insert the analyzer below to erase the tag and restore fringes.',
    actionLabelRu: 'Ввести квантовый ластик (45°)',
    actionLabelEn: 'Insert Quantum Eraser (45°)',
    buildConfig: () => {
      const c = defaultConfigForSource('photons');
      c.model = 'quantum';
      c.wavelengthNm = 532;
      c.photonDetector.hwp1Active = true;
      c.photonDetector.hwp1AngleDeg = 0;
      c.photonDetector.hwp2Active = true;
      c.photonDetector.hwp2AngleDeg = 45;
      c.photonDetector.analyzerActive = false;
      c.photonDetector.polarizationReadout = true;
      return c;
    },
    initialBurst: 2000,
    actionPatch: {
      photonDetector: {
        hwp1Active: true,
        hwp1AngleDeg: 0,
        hwp2Active: true,
        hwp2AngleDeg: 45,
        analyzerActive: true,
        analyzerAngleDeg: 45,
        polarizationReadout: true,
      },
    },
    actionBurst: 2500,
  },
  {
    id: 'step_electrons',
    titleRu: 'Волны материи: электроны в вакууме',
    titleEn: 'Matter Waves: Electrons in Vacuum',
    bodyRu:
      'Даже частицы с массой — одиночные электроны в вакуумной камере — интерферируют сами с собой. Нажмите на зонд Гейзенберга, чтобы проверить, как длина волны света влияет на наблюдение.',
    bodyEn:
      'Even massive particles — single electrons in an ultra-high-vacuum chamber — interfere with themselves. Try toggling the Heisenberg probe to see how probe wavelength limits observation.',
    actionLabelRu: 'Включить зонд Гейзенберга (80 нм)',
    actionLabelEn: 'Enable Heisenberg Probe (80 nm)',
    buildConfig: () => {
      const c = defaultConfigForSource('electrons');
      c.model = 'quantum';
      c.acceleratingVoltageV = 600;
      c.electronDetector.mode = 'off';
      return c;
    },
    initialBurst: 2500,
    actionPatch: {
      electronDetector: {
        mode: 'wide_beam',
        probeWavelengthNm: 80,
        probeFlux1e25: 1.6,
        slit1Flux1e25: 2.5,
        slit2Flux1e25: 0,
      },
    },
    actionBurst: 2500,
  },
];

export interface GuidedTourCallbacks {
  onApplyStep: (cfg: ExperimentConfig, initialBurst?: number) => void;
  onStepAction: (patch?: Partial<ExperimentConfig>, burst?: number) => void;
  onClose: () => void;
}

export class GuidedTourCard {
  private readonly host: HTMLElement;
  private readonly i18n: I18n;
  private readonly callbacks: GuidedTourCallbacks;
  private currentIndex = 0;
  private open = true;
  private actionUsed = false;

  constructor(host: HTMLElement, i18n: I18n, callbacks: GuidedTourCallbacks) {
    this.host = host;
    this.i18n = i18n;
    this.callbacks = callbacks;
  }

  isOpen(): boolean {
    return this.open;
  }

  setOpen(open: boolean, applyCurrent = false): void {
    this.open = open;
    this.host.classList.toggle('hidden', !open);
    if (open) {
      if (applyCurrent) this.goTo(this.currentIndex);
      else this.render();
    }
  }

  goTo(idx: number): void {
    this.currentIndex = Math.max(0, Math.min(GUIDED_TOUR_STEPS.length - 1, idx));
    this.actionUsed = false;
    const step = GUIDED_TOUR_STEPS[this.currentIndex];
    this.callbacks.onApplyStep(step.buildConfig(), step.initialBurst);
    this.render();
  }

  render(): void {
    if (!this.open) return;
    const isRu = this.i18n.getLang() === 'ru';
    const step = GUIDED_TOUR_STEPS[this.currentIndex];
    const total = GUIDED_TOUR_STEPS.length;

    const dotsHtml = GUIDED_TOUR_STEPS.map(
      (_, i) =>
        `<button type="button" class="tour-dot${i === this.currentIndex ? ' active' : ''}" data-tour-idx="${i}" aria-label="Step ${i + 1}"></button>`,
    ).join('');

    const actionLabel = isRu ? step.actionLabelRu : step.actionLabelEn;
    const undoLabel = isRu ? step.undoActionLabelRu : step.undoActionLabelEn;
    const showAction = actionLabel && !this.actionUsed;
    const showUndo = Boolean(undoLabel && this.actionUsed);
    const actionHtml = showAction
      ? `<button type="button" class="tour-action-btn" id="tour-step-action">${actionLabel}</button>`
      : showUndo
        ? `<button type="button" class="tour-action-btn" id="tour-step-undo">${undoLabel}</button>`
        : '';

    const isLast = this.currentIndex === total - 1;

    this.host.innerHTML = `
      <div class="tour-top">
        <span class="tour-kicker">${this.i18n.t('tourStepLabel', { n: String(this.currentIndex + 1), total: String(total) })}</span>
        <div class="tour-dots">${dotsHtml}</div>
        <button type="button" class="tour-close" id="tour-close-btn" aria-label="Close">×</button>
      </div>
      <h3 class="tour-title">${isRu ? step.titleRu : step.titleEn}</h3>
      <p class="tour-body">${isRu ? step.bodyRu : step.bodyEn}</p>
      ${actionHtml}
      <div class="tour-nav">
        <button type="button" class="ghost-btn" id="tour-prev-btn" ${this.currentIndex === 0 ? 'disabled' : ''}>← ${this.i18n.t('tourPrev')}</button>
        <button type="button" class="pill-primary-btn" id="tour-next-btn">${isLast ? this.i18n.t('tourDone') : `${this.i18n.t('tourNext')} →`}</button>
      </div>
    `;

    this.host.querySelector('#tour-close-btn')?.addEventListener('click', () => {
      this.setOpen(false);
      this.callbacks.onClose();
    });
    this.host.querySelector('#tour-prev-btn')?.addEventListener('click', () => {
      if (this.currentIndex > 0) this.goTo(this.currentIndex - 1);
    });
    this.host.querySelector('#tour-next-btn')?.addEventListener('click', () => {
      if (isLast) {
        this.setOpen(false);
        this.callbacks.onClose();
      } else {
        this.goTo(this.currentIndex + 1);
      }
    });
    this.host.querySelector('#tour-step-action')?.addEventListener('click', () => {
      this.actionUsed = true;
      this.callbacks.onStepAction(step.actionPatch, step.actionBurst);
      this.render();
    });
    this.host.querySelector('#tour-step-undo')?.addEventListener('click', () => {
      this.actionUsed = false;
      this.callbacks.onStepAction(step.undoActionPatch, 0);
      this.render();
    });
    this.host.querySelectorAll<HTMLButtonElement>('.tour-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        const idx = Number(dot.dataset.tourIdx);
        if (!Number.isNaN(idx)) this.goTo(idx);
      });
    });
  }
}
