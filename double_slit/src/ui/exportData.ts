import type { SavedRunSnapshot } from '../types';

export const SCIENTIFIC_REFERENCES = [
  {
    id: 'young_1804',
    citation:
      'T. Young, "The Bakerian Lecture: Experiments and calculations relative to physical optics," Phil. Trans. R. Soc. Lond. 94, 1–16 (1804).',
  },
  {
    id: 'bach_2013',
    citation:
      'R. Bach, D. Pope, S.-H. Liou, and H. Batelaan, "Controlled double-slit electron diffraction," New J. Phys. 15, 033018 (2013).',
  },
  {
    id: 'walborn_2002',
    citation:
      'S. P. Walborn, M. O. Terra Cunha, S. Pádua, and C. H. Monken, "Double-slit quantum eraser," Phys. Rev. A 65, 033818 (2002).',
  },
  {
    id: 'englert_1996',
    citation:
      'B.-G. Englert, "Fringe visibility and which-way information: An inequality," Phys. Rev. Lett. 77, 2154–2157 (1996).',
  },
  {
    id: 'joos_zeh_1985',
    citation:
      'E. Joos and H. D. Zeh, "The emergence of classical properties through interaction with the environment," Z. Phys. B 59, 223–243 (1985).',
  },
  {
    id: 'hornberger_2003',
    citation:
      'K. Hornberger and J. E. Sipe, "Collisional decoherence reexamined," Phys. Rev. A 68, 012105 (2003); M. Schlosshauer, Decoherence and the Quantum-to-Classical Transition (Springer, 2007).',
  },
] as const;

export const DOCUMENTED_APPROXIMATIONS = [
  {
    id: 'scalar_rayleigh_sommerfeld_1d',
    titleEn: '1D Scalar Rayleigh–Sommerfeld Diffraction Reduction',
    titleRu: '1D скалярная редукция дифракции Рэлея–Зоммерфельда',
    detailEn:
      'Slits are modeled as tall along the vertical axis (h_slit >> a, d, lambda), permitting stationary-phase integration along y to yield K(x, x_s) ∝ (L / r^(3/2)) exp(i k (r - L)) with cancellation-free path difference r - L = (x - x_s)^2 / (r + L), integrated via adaptive composite Gauss–Legendre quadrature and Pivoted Cholesky coherent modes. Vector near-field boundary currents at a <= lambda are neglected; polarization is tracked via exact Jones calculus.',
    detailRu:
      'Щели считаются высокими по вертикали (h_щели ≫ a, d, λ), что позволяет свести 3D интеграл Рэлея–Зоммерфельда по методу стационарной фазы к 1D ядру K(x, x_s) ∝ (L / r^(3/2)) exp(i k (r - L)) с вычислением разности хода без потери точности r - L = (x - x_s)² / (r + L) с помощью адаптивной составной квадратуры Гаусса–Лежандра и когерентного разложения Холецкого. Векторными токами на краях при a ≲ λ пренебрегаем; поляризация учитывается точно в формализме Джонса.',
  },
  {
    id: 'electron_probe_cross_section',
    titleEn: 'Electron Probe Effective Cross-Section & Vertical Incidence Geometry',
    titleRu: 'Калибровка сечения рассеяния и вертикальная геометрия зонда электронов',
    detailEn:
      'Electron velocity v_e(U) and probe transit time tau(U) = w_p / v_e(U) use exact relativistic kinematics. The wide Heisenberg probe beam enters vertically along -Y (perpendicular to both beam axis Z and slit separation X) so k_{i,x} = 0 and isotropic scattering yields exact real overlap j_0(k_p |x_i - x_j|) with zero directional lateral fringe shift. The illustrative cross section (3e-13 m²) amplifies scattering by about 4.5×10¹⁵ relative to free-electron Thomson scattering. Probe settings do not predict laboratory intensities.',
    detailRu:
      'Скорость электрона v_e(U) и время пролёта через зонд τ(U) = w_p / v_e(U) вычисляются по точным релятивистским формулам. Широкий пучок зонда Гейзенберга направлен вертикально сверху (−Y, перпендикулярно оси пучка Z и разнесению щелей X), что обеспечивает k_{i,x} = 0 и вещественный фактор перекрытия j_0(k_p |x_i − x_j|) без направленного бокового сноса полос. Учебное сечение 3×10⁻¹³ м² усиливает рассеяние примерно в 4,5×10¹⁵ раз относительно томсоновского рассеяния на свободном электроне. По параметрам зонда нельзя предсказывать лабораторные интенсивности.',
  },
  {
    id: 'visual_3d_magnification',
    titleEn: '3D Viewport Visual Magnification vs Exact SI Computation',
    titleRu: 'Визуальное масштабирование 3D-сцены при точном расчёте в СИ',
    detailEn:
      'Micrometer/nanometer slit openings and animated 3D wavefront crests between the slits and screen are visually magnified in the 3D scene so users can inspect equipment geometry and wave propagation. All screen irradiance curves, Born probabilities, fringe spacings, and exported datasets are computed strictly in unscaled SI units.',
    detailRu:
      'Микрометровые/нанометровые щели и бегущие 3D-фронты волн между щелями и экраном визуально увеличены в 3D-сцене для наглядности. Все расчёты интенсивности на экране, вероятностей Борна, шага полос и экспортируемых данных выполняются строго в немасштабированных единицах СИ.',
  },
  {
    id: 'monochromatic_paraxial_coherence',
    titleEn: 'Monochromatic Source & Van Cittert–Zernike Spatial Coherence',
    titleRu: 'Монохроматичность источника и пространственная когерентность',
    detailEn:
      'The source is assumed monochromatic (single wavelength or monoenergetic electron beam). Finite transverse source extent w_s is modeled via the Van Cittert–Zernike mutual coherence factor sinc(k * w_s * (x_i - x_j) / (2 L_0)), including signed contrast reversal in negative sinc lobes. Vertical hit distribution on the screen uses a collimated Gaussian profile.',
    detailRu:
      'Источник считается монохроматическим (одна длина волны либо моноэнергетический пучок электронов). Конечная поперечная ширина источника w_s учитывается через теорему Ван Циттерта–Цернике множителем sinc(k·w_s·(x_i − x_j)/(2 L_0)), включая инверсию контраста в отрицательных лепестках sinc. Вертикальное распределение попаданий на экране моделируется гауссовым профилем пучка.',
  },
] as const;

export function serializeRunCsv(snapshot: SavedRunSnapshot): string {
  const c = snapshot.config;
  const k = snapshot.kinematics;
  const d = snapshot.detectorSummary;
  const s = snapshot.statistics;

  const lines: string[] = [
    '# Young Double-Slit 3D Lab Export (CSV)',
    `# label: ${snapshot.label}`,
    `# timestamp: ${snapshot.timestampIso}`,
    `# source: ${c.source}`,
    `# density_sampling: ${snapshot.densitySampling}`,
    `# resolution_limited: ${snapshot.resolutionLimited}`,
    `# model: ${c.model}`,
    `# wavelength_m: ${k.wavelengthM.toExponential(6)}`,
    `# velocity_m_per_s: ${k.velocityMps.toExponential(6)}`,
    `# momentum_kg_m_per_s: ${k.momentumKgMs.toExponential(6)}`,
    `# energy_eV: ${k.energyEv.toExponential(6)}`,
    `# slit_width_m: ${c.slitWidthM.toExponential(6)}`,
    `# slit_separation_m: ${c.slitSeparationM.toExponential(6)}`,
    `# screen_distance_m: ${c.screenDistanceM.toExponential(6)}`,
    `# screen_half_width_m: ${c.screenHalfWidthM.toExponential(6)}`,
    `# source_width_m: ${c.sourceWidthM.toExponential(6)}`,
    `# source_offset_m: ${c.sourceOffsetM.toExponential(6)}`,
    `# slit1_open: ${c.slit1Open}`,
    `# slit2_open: ${c.slit2Open}`,
    `# fresnel_number: ${k.fresnelNumber.toExponential(6)}`,
    `# regime: ${k.regime}`,
    `# detector_kind: ${d.kind}`,
    `# coherence_gamma: ${snapshot.effectiveCoherence.toFixed(6)}`,
    `# coherence_gamma_signed: ${snapshot.effectiveCoherenceSigned.toFixed(6)}`,
    `# distinguishability_D: ${d.distinguishability.toFixed(6)}`,
    `# englert_D2_plus_V2: ${s.englertSum.toFixed(6)}`,
    `# visibility_theory: ${snapshot.visibilityTheory.toFixed(6)}`,
    `# total_hits: ${s.totalHits}`,
    `# chi2_per_dof: ${s.chiSquaredPerDof !== null ? s.chiSquaredPerDof.toFixed(4) : 'N/A'}`,
    'bin_index,x_m,p_theory_per_m,p_slit1_per_m,p_slit2_per_m,p_unresolved_per_m,hits_total,hits_slit1,hits_slit2,hits_unresolved,empirical_density_per_m',
  ];

  const n = snapshot.xAxisM.length;
  const dx = n > 1 ? snapshot.xAxisM[1] - snapshot.xAxisM[0] : 1;

  for (let i = 0; i < n; i++) {
    const empDens = s.totalHits > 0 && dx > 0 ? snapshot.totalCounts[i] / (s.totalHits * dx) : 0;
    lines.push(
      [
        i,
        snapshot.xAxisM[i].toExponential(6),
        snapshot.totalDensity[i].toExponential(6),
        snapshot.slit1Density[i].toExponential(6),
        snapshot.slit2Density[i].toExponential(6),
        snapshot.unresolvedDensity[i].toExponential(6),
        snapshot.totalCounts[i],
        snapshot.slit1Counts[i],
        snapshot.slit2Counts[i],
        snapshot.unresolvedCounts[i],
        empDens.toExponential(6),
      ].join(','),
    );
  }

  return lines.join('\n') + '\n';
}

export function serializeRunsJson(runs: ReadonlyArray<SavedRunSnapshot>): string {
  return JSON.stringify(
    {
      schemaVersion: '1.1',
      exportedAt: new Date().toISOString(),
      generator: 'Young Double-Slit 3D Interactive Lab (alek_io_games)',
      approximations: DOCUMENTED_APPROXIMATIONS,
      scientificReferences: SCIENTIFIC_REFERENCES,
      runs,
    },
    null,
    2,
  );
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
