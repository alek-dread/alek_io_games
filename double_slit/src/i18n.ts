import type { DiffractionRegime, Lang } from './types';

export const LANG_STORAGE_KEY = 'alek_io_games_lang';

const DICT = {
  ru: {
    pageTitle: 'Двухщелевой опыт Юнга — 3D физическая лаборатория',
    backPortal: 'Портал',
    appTitle: 'Опыт Юнга 3D',
    guideBtn: 'Гид',
    analyticsBtn: 'Аналитика',
    settingsBtn: 'Параметры',
    physicsBtn: 'Физика',
    labelsToggle: 'Подписи',
    camOverview: 'Обзор',
    camSlits: 'Щели',
    camScreen: 'Экран',
    camTop: 'Сверху',
    camSource: 'Источник',
    play: 'Старт',
    pause: 'Пауза',
    clear: 'Сброс',
    saveRun: 'Снимок',
    compare: 'Сравнить',
    exportBtn: 'Экспорт',
    controlsTitle: 'Параметры установки',
    analyticsTitle: 'График и статистика',
    advancedSummary: 'Расширенные параметры и пресеты',
    secSourceModel: 'Источник и модель',
    sourceLabel: 'Источник',
    srcPhotons: 'Фотоны',
    srcElectrons: 'Электроны',
    srcMacro: 'Частицы',
    modelLabel: 'Физическая модель',
    modClassical: 'Классика',
    modWave: 'Волна',
    modQuantum: 'Кванты',
    presetLabel: 'Готовые эксперименты',
    presetPlaceholder: '— Выберите сценарий —',
    secGeometry: 'Параметры пучка и щелей',
    wavelength: 'Длина волны λ',
    voltage: 'Ускоряющее напряжение U',
    particleMass: 'Масса частицы m',
    particleVelocity: 'Скорость частицы v',
    particleRadius: 'Радиус сферы rₚ',
    slitWidth: 'Ширина щели a',
    slitSeparation: 'Расстояние между щелями d',
    screenDistance: 'Расстояние до экрана L',
    screenWindow: 'Ширина окна экрана ±Xₘₐₓ',
    sourceWidth: 'Ширина источника wₛ (когер.)',
    sourceOffset: 'Смещение источника x₀',
    beamDiv: 'Расходимость пучка σ_θ',
    barrierThick: 'Толщина барьера t_b',
    emissionRate: 'Скорость потока частиц',
    shuttersLabel: 'Шторки щелей',
    slit1Open: 'Щель 1',
    slit2Open: 'Щель 2',
    secDetector: 'Детектор пути (физическая модель)',
    hwp1Toggle: 'Пластинка λ/2 у щели 1',
    hwp2Toggle: 'Пластинка λ/2 у щели 2',
    hwp1Angle: 'Угол оси HWP₁ θ₁',
    hwp2Angle: 'Угол оси HWP₂ θ₂',
    analyzerToggle: 'Квантовый ластик (анализатор)',
    analyzerAngle: 'Угол анализатора φ',
    polReadout: 'Считывание поляризации (POVM)',
    eProbeMode: 'Зонд Гейзенберга',
    eProbeOff: 'Выкл.',
    eProbeWide: 'Общий пучок',
    eProbeLoc: 'Локальные',
    eProbeLambda: 'Длина волны зонда λ_зонда',
    eProbeFlux: 'Поток фотонов зонда Φ',
    eProbeFlux1: 'Поток у щели 1 (Φ₁)',
    eProbeFlux2: 'Поток у щели 2 (Φ₂)',
    pg1Toggle: 'Фотоворота у щели 1',
    pg2Toggle: 'Фотоворота у щели 2',
    edgeScatter: 'Касание краёв щели',
    secVisual: 'Визуализация и фильтры',
    showWavefield: '3D волновое поле / пакет Ψ',
    colorByTag: 'Цвет попаданий по пути',
    showTheory: 'Теоретическая кривая P(x)',
    exposure: 'Яркость экрана',
    tagFilterLabel: 'Показать попадания по пути',
    filterAll: 'Все',
    filterS1: 'Щель 1',
    filterS2: 'Щель 2',
    filterUnres: 'Не опред.',
    macroLimitNotice:
      'Предел соответствия: λ_дБ ≈ {lambda}, F ≈ {fresnel} ≫ 1 — квантовая волна строго сводится к классической тени.',
    bothClosedNotice: 'Обе щели закрыты — поток на экран равен нулю.',
    sphereTooBigNotice: 'Диаметр частицы 2rₚ ≥ ширины щели a — частицы не проходят.',
    statWavelength: 'Длина волны λ',
    statVelocity: 'Скорость / Энергия',
    statFresnel: 'Число Френеля F',
    statFringe: 'Шаг полос Δx',
    statCoherence: 'Когерентность |Γ|',
    statDistinguish: 'Различимость D',
    statVisibility: 'Видимость V (теор / эмп)',
    statEnglert: 'Двойственность D²+|Γ|²',
    statHits: 'Попаданий N',
    statChi2: 'Согласие χ²/dof',
    regimeFraunhofer: 'Фраунгофер',
    regimeIntermediate: 'Промежуточная',
    regimeFresnel: 'Френель',
    regimeGeometric: 'Геометрика',
    detTransit: 'Время пролёта τ(U)',
    detNbar: 'Ср. рассеяний n̄',
    detOverlap: 'Перекрытие j₀(kₚd)',
    detIrradiance: 'Интенсивность I',
    detPolDelta: 'Угол поляризаций Δα',
    detTrans: 'Пропускание',
    pinSourceLaser: 'Лазер',
    pinSourceElectron: 'Эл. пушка',
    pinSourceMacro: 'Пускатель',
    pinSlits: 'Щели',
    pinDetector: 'Детектор',
    pinDetectorOff: 'Выкл.',
    pinScreen: 'Экран ↔',
    tipSource: 'Клик: настроить источник (λ / U / скорость)',
    tipSlitsStage: 'Клик: изменить ширину и шаг щелей (a, d)',
    tipShutter1: 'Клик: открыть / закрыть щель 1',
    tipShutter2: 'Клик: открыть / закрыть щель 2',
    tipHwp1: 'Клик: настроить маркер пути HWP₁',
    tipHwp2: 'Клик: настроить маркер пути HWP₂',
    tipAnalyzer: 'Клик: настроить квантовый ластик',
    tipElectronProbe: 'Клик: настроить зонд Гейзенберга',
    tipProbe1: 'Клик: настроить зонд у щели 1',
    tipProbe2: 'Клик: настроить зонд у щели 2',
    tipPhotogate1: 'Клик: настроить фотоворота',
    tipPhotogate2: 'Клик: настроить фотоворота',
    tipScreenCarriage: 'Перетащите вдоль рельса, чтобы сдвинуть экран',
    popSourceTitle: 'Источник пучка',
    popSlitsTitle: 'Двойная щель и шторки',
    popDetectorTitle: 'Детектор пути',
    popQuickOrthogonal: 'Пометить пути (Δθ = 45°)',
    popQuickClearTags: 'Убрать метки пути',
    popQuickEraser45: 'Стереть путь (Ластик 45°)',
    popQuickEraser135: 'Антиполосы (Ластик 135°)',
    popQuickProbeShort: 'Короткий зонд (80 нм ≪ d)',
    popQuickProbeLong: 'Длинный зонд (2600 нм ≫ d)',
    insightClosed: 'Обе щели закрыты — откройте хотя бы одну щель кликом в 3D.',
    insightSphereBig: 'Сферы крупнее ширины щели — увеличьте щель a или уменьшите радиус rₚ.',
    insightDark: 'При этих настройках свет или частицы не достигают экрана.',
    insightResolution: 'Недостаточное разрешение расчёта. Уменьшите окно экрана или увеличьте L.',
    insightContrast: 'Контраст зависит от когерентности источника и маркировки пути. |Γ| = {G}, D = {D}.',
    insightOneSlit: 'Открыта только одна щель — интерференция невозможна, виден профиль одной щели.',
    insightClassical: 'Классические частицы летят по прямой и образуют две геометрические полосы без интерференции.',
    insightWaveFull: 'Волна проходит через обе щели одновременно и образует устойчивую интерференционную картину.',
    insightQuantumFull: 'Частицы прилетают по одной в случайные точки, но вместе складываются в интерференционные полосы.',
    insightQuantumWhichWay: 'Детектор позволяет определить путь частицы (D ≈ {D}) — интерференционные полосы исчезают!',
    insightQuantumPartial: 'Частичное знание пути (D = {D}) снижает контрастность интерференционных полос (|Γ| = {G}).',
    insightEraserPlus: 'Квантовый ластик (φ = {phi}°) стёр информацию о пути — интерференционные полосы вернулись!',
    insightEraserMinus: 'Квантовый ластик (φ = {phi}°) восстановил сдвинутые на π антиполосы — в центре тёмный минимум!',
    insightElectronLongProbe: 'Длина волны зонда больше расстояния d (λ/d = {ratio}) — путь неразличим, интерференция сохраняется!',
    tourPrev: 'Назад',
    tourNext: 'Далее',
    tourDone: 'Свободный режим',
    tourStepLabel: 'Шаг {n} из {total}',
    compareTitle: 'Сравнение экспериментов',
    compareEmpty: 'Сохраните хотя бы один снимок, чтобы сравнить разные условия эксперимента на одном графике.',
    compareSavePlaceholder: 'Название снимка (напр., «Ластик +45°»)',
    compareSaveNow: 'Сохранить текущий',
    compareAxisPhys: 'Физическая ось x',
    compareAxisNorm: 'Норм. ось x / Xₘₐₓ',
    compareCurveTheory: 'Теория P(x)',
    compareCurveEmp: 'Эмпирика',
    compareCurveBoth: 'Оба слоя',
    compareIncludeLive: 'Включить текущий (Live)',
    colRun: 'Эксперимент',
    colSetup: 'Установка / Модель',
    colParams: 'Ключевые параметры',
    colDetector: 'Детектор',
    colMetrics: '|Γ| / D / V_теор',
    colStats: 'N / χ²/dof',
    colActions: 'Действия',
    exportTitle: 'Экспорт исходных данных',
    exportDesc:
      'Экспортируйте гистограммы, теоретические плотности вероятности, параметры стенда, коэффициенты декогеренции и массив координат отдельных попаданий.',
    exportCurrentCsv: 'Текущий эксперимент (CSV)',
    exportCurrentJson: 'Текущий + сырые попадания (JSON)',
    exportAllJson: 'Все сохранённые снимки + Live (JSON)',
    physicsTitle: 'Физические уравнения и принятые приближения',
    savedToast: 'Снимок сохранён',
    tagLegendAll: 'Теория P(x)',
    tagLegendS1: 'Щель 1',
    tagLegendS2: 'Щель 2',
    tagLegendU: 'Не опред.',
  },
  en: {
    pageTitle: "Young's Double-Slit Experiment — 3D Physics Lab",
    backPortal: 'Portal',
    appTitle: 'Double-Slit 3D',
    guideBtn: 'Guide',
    analyticsBtn: 'Analytics',
    settingsBtn: 'Controls',
    physicsBtn: 'Physics',
    labelsToggle: 'Labels',
    camOverview: 'Overview',
    camSlits: 'Slits',
    camScreen: 'Screen',
    camTop: 'Top',
    camSource: 'Source',
    play: 'Run',
    pause: 'Pause',
    clear: 'Clear',
    saveRun: 'Save Run',
    compare: 'Compare',
    exportBtn: 'Export',
    controlsTitle: 'Apparatus Controls',
    analyticsTitle: 'Live Distribution & Stats',
    advancedSummary: 'Advanced Parameters & Presets',
    secSourceModel: 'Source & Model',
    sourceLabel: 'Source',
    srcPhotons: 'Photons',
    srcElectrons: 'Electrons',
    srcMacro: 'Pellets',
    modelLabel: 'Physical Model',
    modClassical: 'Classical',
    modWave: 'Wave',
    modQuantum: 'Quantum',
    presetLabel: 'Experiment Presets',
    presetPlaceholder: '— Select a scenario —',
    secGeometry: 'Beam & Slit Geometry',
    wavelength: 'Wavelength λ',
    voltage: 'Accelerating Voltage U',
    particleMass: 'Particle Mass m',
    particleVelocity: 'Particle Velocity v',
    particleRadius: 'Sphere Radius rₚ',
    slitWidth: 'Slit Width a',
    slitSeparation: 'Slit Separation d',
    screenDistance: 'Screen Distance L',
    screenWindow: 'Screen Window ±Xₘₐₓ',
    sourceWidth: 'Source Width wₛ (coherence)',
    sourceOffset: 'Source Offset x₀',
    beamDiv: 'Beam Divergence σ_θ',
    barrierThick: 'Barrier Thickness t_b',
    emissionRate: 'Particle Emission Rate',
    shuttersLabel: 'Slit Shutters',
    slit1Open: 'Slit 1',
    slit2Open: 'Slit 2',
    secDetector: 'Which-Way Detector (Physical Model)',
    hwp1Toggle: 'Half-Wave Plate λ/2 at Slit 1',
    hwp2Toggle: 'Half-Wave Plate λ/2 at Slit 2',
    hwp1Angle: 'HWP₁ Axis Angle θ₁',
    hwp2Angle: 'HWP₂ Axis Angle θ₂',
    analyzerToggle: 'Quantum Eraser (Analyzer)',
    analyzerAngle: 'Analyzer Angle φ',
    polReadout: 'Polarization POVM Readout',
    eProbeMode: 'Heisenberg Probe',
    eProbeOff: 'Off',
    eProbeWide: 'Wide Beam',
    eProbeLoc: 'Localized',
    eProbeLambda: 'Probe Wavelength λ_probe',
    eProbeFlux: 'Probe Photon Flux Φ',
    eProbeFlux1: 'Slit 1 Probe Flux (Φ₁)',
    eProbeFlux2: 'Slit 2 Probe Flux (Φ₂)',
    pg1Toggle: 'Break-Beam Photogate 1',
    pg2Toggle: 'Break-Beam Photogate 2',
    edgeScatter: 'Slit-Edge Grazing',
    secVisual: 'Visualization & Filters',
    showWavefield: '3D Wavefield / Ψ Packet',
    colorByTag: 'Color Hits by Path Tag',
    showTheory: 'Theory Curve P(x)',
    exposure: 'Screen Brightness',
    tagFilterLabel: 'Filter Hits by Path Tag',
    filterAll: 'All',
    filterS1: 'Slit 1',
    filterS2: 'Slit 2',
    filterUnres: 'Unresolved',
    macroLimitNotice:
      'Correspondence Limit: λ_dB ≈ {lambda}, F ≈ {fresnel} ≫ 1 — quantum diffraction reduces strictly to a classical shadow.',
    bothClosedNotice: 'Both slits are closed — zero flux reaches the screen.',
    sphereTooBigNotice: 'Sphere diameter 2rₚ ≥ slit width a — particles cannot pass.',
    statWavelength: 'Wavelength λ',
    statVelocity: 'Velocity / Energy',
    statFresnel: 'Fresnel Number F',
    statFringe: 'Fringe Spacing Δx',
    statCoherence: 'Coherence |Γ|',
    statDistinguish: 'Distinguishability D',
    statVisibility: 'Visibility V (th / emp)',
    statEnglert: 'Englert D² + |Γ|²',
    statHits: 'Detected Hits N',
    statChi2: 'Fit χ² / dof',
    regimeFraunhofer: 'Fraunhofer',
    regimeIntermediate: 'Intermediate',
    regimeFresnel: 'Fresnel',
    regimeGeometric: 'Geometric',
    detTransit: 'Transit Time τ(U)',
    detNbar: 'Mean Scatterings n̄',
    detOverlap: 'Overlap j₀(kₚd)',
    detIrradiance: 'Probe Irradiance I',
    detPolDelta: 'Polarization Angle Δα',
    detTrans: 'Transmission',
    pinSourceLaser: 'Laser',
    pinSourceElectron: 'Electron Gun',
    pinSourceMacro: 'Launcher',
    pinSlits: 'Slits',
    pinDetector: 'Detector',
    pinDetectorOff: 'Off',
    pinScreen: 'Screen ↔',
    tipSource: 'Click: tune source (λ / U / speed)',
    tipSlitsStage: 'Click: adjust slit width & spacing (a, d)',
    tipShutter1: 'Click: open / close Slit 1',
    tipShutter2: 'Click: open / close Slit 2',
    tipHwp1: 'Click: configure HWP₁ path marker',
    tipHwp2: 'Click: configure HWP₂ path marker',
    tipAnalyzer: 'Click: configure Quantum Eraser',
    tipElectronProbe: 'Click: configure Heisenberg Probe',
    tipProbe1: 'Click: configure Slit 1 probe',
    tipProbe2: 'Click: configure Slit 2 probe',
    tipPhotogate1: 'Click: configure photogates',
    tipPhotogate2: 'Click: configure photogates',
    tipScreenCarriage: 'Drag along the rail to slide the screen',
    popSourceTitle: 'Beam Source',
    popSlitsTitle: 'Double Slit & Shutters',
    popDetectorTitle: 'Which-Way Detector',
    popQuickOrthogonal: 'Tag Paths (Δθ = 45°)',
    popQuickClearTags: 'Remove Path Tags',
    popQuickEraser45: 'Erase Path (Analyzer 45°)',
    popQuickEraser135: 'Anti-Fringes (135°)',
    popQuickProbeShort: 'Short Probe (80 nm ≪ d)',
    popQuickProbeLong: 'Long Probe (2600 nm ≫ d)',
    insightClosed: 'Both slits are closed — click a shutter in 3D to open a path.',
    insightSphereBig: 'Spheres are wider than the slit — widen slit a or shrink radius rₚ.',
    insightDark: 'No light or particles reach the screen with these settings.',
    insightResolution: 'Limited numerical resolution. Narrow the screen window or increase L.',
    insightContrast: 'Source coherence and path marking affect contrast. |Γ| = {G}, D = {D}.',
    insightOneSlit: 'Only one slit is open — interference disappears, showing a single-slit profile.',
    insightClassical: 'Classical particles travel in straight lines, leaving two geometric bands with no interference.',
    insightWaveFull: 'The wave passes through both slits at once, forming alternating bright and dark interference fringes.',
    insightQuantumFull: 'Quanta arrive one by one as single dots, yet together build a wave interference pattern.',
    insightQuantumWhichWay: 'Which-way detection reveals the path (D ≈ {D}) — interference fringes vanish!',
    insightQuantumPartial: 'Partial path knowledge (D = {D}) reduces interference contrast (|Γ| = {G}).',
    insightEraserPlus: 'The Quantum Eraser (φ = {phi}°) erases path tags — interference fringes return!',
    insightEraserMinus: 'The Quantum Eraser (φ = {phi}°) restores π-shifted anti-fringes with a dark center!',
    insightElectronLongProbe: 'Probe wavelength exceeds slit spacing (λ/d = {ratio}) — path stays hidden, fringes survive!',
    tourPrev: 'Back',
    tourNext: 'Next',
    tourDone: 'Free Explore',
    tourStepLabel: 'Step {n} of {total}',
    compareTitle: 'Compare Experiments',
    compareEmpty: 'Save at least one run snapshot to overlay and compare different experimental conditions.',
    compareSavePlaceholder: 'Snapshot name (e.g., "Eraser +45°")',
    compareSaveNow: 'Save Current',
    compareAxisPhys: 'Physical x-axis',
    compareAxisNorm: 'Normalized x / Xₘₐₓ',
    compareCurveTheory: 'Theory P(x)',
    compareCurveEmp: 'Empirical',
    compareCurveBoth: 'Both',
    compareIncludeLive: 'Include Current (Live)',
    colRun: 'Run',
    colSetup: 'Source / Model',
    colParams: 'Key Parameters',
    colDetector: 'Detector',
    colMetrics: '|Γ| / D / V_th',
    colStats: 'N / χ²/dof',
    colActions: 'Actions',
    exportTitle: 'Export Raw Experiment Data',
    exportDesc:
      'Download binned theoretical probability densities, empirical histograms, apparatus settings, derived decoherence metrics, and individual hit coordinates.',
    exportCurrentCsv: 'Current Run (CSV)',
    exportCurrentJson: 'Current Run + Raw Hits (JSON)',
    exportAllJson: 'All Saved Runs + Live (JSON)',
    physicsTitle: 'Physical Equations & Documented Approximations',
    savedToast: 'Run saved',
    tagLegendAll: 'Theory P(x)',
    tagLegendS1: 'Slit 1',
    tagLegendS2: 'Slit 2',
    tagLegendU: 'Unresolved',
  },
} as const;

export type I18nKey = keyof (typeof DICT)['en'];

export class I18n {
  private lang: Lang;
  private listeners: Array<(lang: Lang) => void> = [];

  constructor() {
    this.lang = this.detectInitialLang();
    document.documentElement.lang = this.lang;
  }

  private detectInitialLang(): Lang {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'ru' || saved === 'en') return saved;
    } catch {
      // Ignore storage restrictions
    }
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      if (!l) continue;
      const lower = l.toLowerCase();
      if (lower.startsWith('ru') || lower.startsWith('be') || lower.startsWith('uk')) return 'ru';
      if (lower.startsWith('en')) return 'en';
    }
    return 'ru';
  }

  getLang(): Lang {
    return this.lang;
  }

  setLang(lang: Lang): void {
    if (this.lang === lang) return;
    this.lang = lang;
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage restrictions
    }
    for (const fn of this.listeners) fn(lang);
  }

  onChange(fn: (lang: Lang) => void): void {
    this.listeners.push(fn);
  }

  t(key: I18nKey, vars?: Record<string, string>): string {
    let text: string = DICT[this.lang][key] ?? DICT.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replace(`{${k}}`, v);
      }
    }
    return text;
  }

  regimeLabel(regime: DiffractionRegime): string {
    switch (regime) {
      case 'fraunhofer':
        return this.t('regimeFraunhofer');
      case 'intermediate':
        return this.t('regimeIntermediate');
      case 'fresnel':
        return this.t('regimeFresnel');
      case 'geometric':
        return this.t('regimeGeometric');
    }
  }
}

export function formatLengthSI(meters: number, lang: Lang): string {
  const abs = Math.abs(meters);
  const u = (ru: string, en: string) => (lang === 'ru' ? ru : en);
  if (abs === 0) return `0 ${u('м', 'm')}`;
  if (abs >= 0.5) return `${meters.toFixed(2)} ${u('м', 'm')}`;
  if (abs >= 1e-2) return `${(meters * 1e2).toFixed(2)} ${u('см', 'cm')}`;
  if (abs >= 1e-3) return `${(meters * 1e3).toFixed(2)} ${u('мм', 'mm')}`;
  if (abs >= 1e-6) return `${(meters * 1e6).toFixed(1)} ${u('мкм', 'µm')}`;
  if (abs >= 1e-9) return `${(meters * 1e9).toFixed(1)} ${u('нм', 'nm')}`;
  if (abs >= 1e-12) return `${(meters * 1e12).toFixed(2)} ${u('пм', 'pm')}`;
  return `${meters.toExponential(2)} ${u('м', 'm')}`;
}

export function formatCompactSci(val: number): string {
  if (!Number.isFinite(val)) return '∞';
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs >= 0.01 && abs < 1000) return val.toPrecision(3);
  return val.toExponential(2);
}
