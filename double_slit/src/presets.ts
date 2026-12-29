import { defaultConfigForSource } from './physics/kinematics';
import type { PresetDefinition } from './types';

function makePresetConfig(
  source: 'photons' | 'electrons' | 'macro',
  mutate: (cfg: ReturnType<typeof defaultConfigForSource>) => void,
) {
  const cfg = defaultConfigForSource(source);
  mutate(cfg);
  return cfg;
}

/**
 * Curated scientifically authentic experiment configurations.
 * Presets ONLY set physical apparatus controls; all curves & hits emerge live from the equations.
 */
export const EXPERIMENT_PRESETS: PresetDefinition[] = [
  {
    id: 'optical_young_quantum',
    nameRu: 'Фотоны: классический опыт Юнга (532 нм)',
    nameEn: 'Photons: Single-Photon Young Interference (532 nm)',
    descRu: 'Зелёный лазер 532 нм, ослабленный до одиночных фотонов; без детекторов пути.',
    descEn: '532 nm green laser attenuated to single photons; no which-way path markers.',
    config: makePresetConfig('photons', (c) => {
      c.model = 'quantum';
      c.wavelengthNm = 532;
      c.slitWidthM = 15e-6;
      c.slitSeparationM = 75e-6;
      c.screenDistanceM = 1.0;
    }),
  },
  {
    id: 'optical_wave_continuous',
    nameRu: 'Фотоны: непрерывная электромагнитная волна',
    nameEn: 'Photons: Continuous Coherent Wave',
    descRu: 'Дифракция когерентного лазерного луча 470 нм (синий) в дальней зоне Фраунгофера.',
    descEn: 'Coherent 470 nm blue laser beam diffraction in the Fraunhofer far-field.',
    config: makePresetConfig('photons', (c) => {
      c.model = 'wave';
      c.wavelengthNm = 470;
      c.slitWidthM = 14e-6;
      c.slitSeparationM = 70e-6;
      c.screenDistanceM = 1.1;
    }),
  },
  {
    id: 'optical_hwp_orthogonal',
    nameRu: 'Фотоны: ортогональные маркеры пути (Δθ = 45°)',
    nameEn: 'Photons: Orthogonal Polarization Markers (Δθ = 45°)',
    descRu: 'Полуволновые пластинки поворачивают поляризацию в |H⟩ и |V⟩: ⟨χ₁|χ₂⟩ = 0, полосы исчезают без поглощения.',
    descEn: 'Half-wave plates rotate slit polarizations to |H⟩ and |V⟩: ⟨χ₁|χ₂⟩ = 0, fringes vanish without absorption.',
    config: makePresetConfig('photons', (c) => {
      c.model = 'quantum';
      c.wavelengthNm = 532;
      c.photonDetector.hwp1Active = true;
      c.photonDetector.hwp1AngleDeg = 0;
      c.photonDetector.hwp2Active = true;
      c.photonDetector.hwp2AngleDeg = 45;
      c.photonDetector.analyzerActive = false;
      c.photonDetector.polarizationReadout = true;
    }),
  },
  {
    id: 'optical_quantum_eraser_plus',
    nameRu: 'Фотоны: квантовый ластик (анализатор +45°)',
    nameEn: 'Photons: Quantum Eraser (Analyzer +45°)',
    descRu: 'При ортогональных маркерах HWP₁/HWP₂ анализатор на +45° стирает информацию о пути и восстанавливает полосы.',
    descEn: 'With orthogonal HWP₁/HWP₂ markers, a +45° analyzer erases path info and restores interference fringes.',
    config: makePresetConfig('photons', (c) => {
      c.model = 'quantum';
      c.wavelengthNm = 532;
      c.photonDetector.hwp1Active = true;
      c.photonDetector.hwp1AngleDeg = 0;
      c.photonDetector.hwp2Active = true;
      c.photonDetector.hwp2AngleDeg = 45;
      c.photonDetector.analyzerActive = true;
      c.photonDetector.analyzerAngleDeg = 45;
    }),
  },
  {
    id: 'optical_quantum_eraser_minus',
    nameRu: 'Фотоны: квантовый ластик — антиполосы (135°)',
    nameEn: 'Photons: Quantum Eraser Anti-Fringes (135°)',
    descRu: 'Поворот анализатора на 135° восстанавливает сдвинутые на π антиполосы (минимум в центре x = 0).',
    descEn: 'Rotating the analyzer to 135° restores π-shifted anti-fringes (destructive dark center at x = 0).',
    config: makePresetConfig('photons', (c) => {
      c.model = 'quantum';
      c.wavelengthNm = 532;
      c.photonDetector.hwp1Active = true;
      c.photonDetector.hwp1AngleDeg = 0;
      c.photonDetector.hwp2Active = true;
      c.photonDetector.hwp2AngleDeg = 45;
      c.photonDetector.analyzerActive = true;
      c.photonDetector.analyzerAngleDeg = 135;
    }),
  },
  {
    id: 'optical_fresnel_nearfield',
    nameRu: 'Фотоны: ближняя зона Френеля (F ≈ 6.1)',
    nameEn: 'Photons: Fresnel Near-Field Diffraction (F ≈ 6.1)',
    descRu: 'Широкие щели (180 мкм) и близкий экран (1 см): два геометрических профиля с френелевской рябью.',
    descEn: 'Wide slits (180 µm) and close screen (1 cm): two near-field slit profiles with Fresnel ripples.',
    config: makePresetConfig('photons', (c) => {
      c.model = 'wave';
      c.wavelengthNm = 532;
      c.slitWidthM = 180e-6;
      c.slitSeparationM = 500e-6;
      c.screenDistanceM = 0.01;
      c.screenHalfWidthM = 700e-6;
    }),
  },
  {
    id: 'electron_bach_single',
    nameRu: 'Электроны: опыт Баха / Тономуры (600 В)',
    nameEn: 'Electrons: Single-Electron Diffraction (600 V)',
    descRu: 'Вакуумная камера, U = 600 В (λ = 50 пм), нанощели 62 / 272 нм — одиночные электроны формируют интерференцию.',
    descEn: 'UHV chamber, U = 600 V (λ = 50 pm), 62 / 272 nm nanoslits — single electrons build interference.',
    config: makePresetConfig('electrons', (c) => {
      c.model = 'quantum';
      c.acceleratingVoltageV = 600;
      c.electronDetector.mode = 'off';
    }),
  },
  {
    id: 'electron_heisenberg_short',
    nameRu: 'Электроны: зонд Гейзенберга (λ_зонда ≪ d)',
    nameEn: 'Electrons: Heisenberg Probe (λ_probe ≪ d)',
    descRu: 'Коротковолновый зонд 80 нм разрешает щели (d = 272 нм): рассеяние фотонов разрушает интерференцию.',
    descEn: 'Short 80 nm probe resolves the 272 nm slits: scattered photons destroy interference.',
    config: makePresetConfig('electrons', (c) => {
      c.model = 'quantum';
      c.acceleratingVoltageV = 600;
      c.electronDetector.mode = 'wide_beam';
      c.electronDetector.probeWavelengthNm = 80;
      c.electronDetector.probeFlux1e25 = 1.6;
    }),
  },
  {
    id: 'electron_heisenberg_long',
    nameRu: 'Электроны: зонд Гейзенберга (λ_зонда ≫ d)',
    nameEn: 'Electrons: Heisenberg Probe (λ_probe ≫ d)',
    descRu: 'Тот же поток фотонов, но λ_зонда = 2600 нм ≫ d: дифракционный предел скрывает путь, полосы сохраняются!',
    descEn: 'Same photon flux, but λ_probe = 2600 nm ≫ d: diffraction limit hides the path, fringes survive!',
    config: makePresetConfig('electrons', (c) => {
      c.model = 'quantum';
      c.acceleratingVoltageV = 600;
      c.electronDetector.mode = 'wide_beam';
      c.electronDetector.probeWavelengthNm = 2600;
      c.electronDetector.probeFlux1e25 = 1.6;
    }),
  },
  {
    id: 'electron_negative_result',
    nameRu: 'Электроны: детектор только у 1-й щели (отрицат. измерение)',
    nameEn: 'Electrons: Single-Slit Probe (Negative-Result Collapse)',
    descRu: 'Зонд включён только за щелью 1 (щель 2 = 0): даже отсутствие щелчка выдаёт путь и гасит интерференцию.',
    descEn: 'Probe active behind Slit 1 ONLY (Slit 2 = 0): non-detection reveals the path and collapses coherence.',
    config: makePresetConfig('electrons', (c) => {
      c.model = 'quantum';
      c.acceleratingVoltageV = 600;
      c.electronDetector.mode = 'localized_slits';
      c.electronDetector.probeWavelengthNm = 180;
      c.electronDetector.slit1Flux1e25 = 3.0;
      c.electronDetector.slit2Flux1e25 = 0;
    }),
  },
  {
    id: 'macro_ballistic_pellets',
    nameRu: 'Классические частицы: баллистический стенд',
    nameEn: 'Macro Corpuscles: Classical Ballistic Bench',
    descRu: 'Микросферы 1 мг через стальные щели 6 мм с оптическими фотоворотами: две геометрические полосы без интерференции.',
    descEn: '1 mg spheres through 6 mm steel slits with break-beam photogates: two geometric shadow bands, zero interference.',
    config: makePresetConfig('macro', (c) => {
      c.model = 'classical';
    }),
  },
];
