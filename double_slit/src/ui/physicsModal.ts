import type { I18n } from '../i18n';
import type { SimulationEngine } from '../physics/engine';
import {
  DOCUMENTED_APPROXIMATIONS,
  SCIENTIFIC_REFERENCES,
  serializeRunCsv,
  serializeRunsJson,
  triggerFileDownload,
} from './exportData';

export function renderExportModal(
  container: HTMLElement,
  engine: SimulationEngine,
  i18n: I18n,
): void {
  const t = (k: Parameters<I18n['t']>[0]) => i18n.t(k);
  const live = engine.createLiveSnapshot(`live_${engine.getConfig().source}_${engine.getConfig().model}`);
  const csvPreview = serializeRunCsv(live).split('\n').slice(0, 28).join('\n');

  container.innerHTML = '';

  const p = document.createElement('p');
  p.style.margin = '0';
  p.style.fontSize = '13px';
  p.style.color = '#cbd5e1';
  p.textContent = t('exportDesc');
  container.appendChild(p);

  const actions = document.createElement('div');
  actions.className = 'export-actions';

  const btnCsv = document.createElement('button');
  btnCsv.type = 'button';
  btnCsv.className = 'primary-btn';
  btnCsv.textContent = t('exportCurrentCsv');
  btnCsv.addEventListener('click', () => {
    const snap = engine.createLiveSnapshot(
      `double_slit_${engine.getConfig().source}_${engine.getConfig().model}`,
    );
    triggerFileDownload(`${snap.label}.csv`, serializeRunCsv(snap), 'text/csv;charset=utf-8');
  });

  const btnJson = document.createElement('button');
  btnJson.type = 'button';
  btnJson.className = 'primary-btn';
  btnJson.textContent = t('exportCurrentJson');
  btnJson.addEventListener('click', () => {
    const snap = engine.createLiveSnapshot(
      `double_slit_${engine.getConfig().source}_${engine.getConfig().model}`,
    );
    triggerFileDownload(
      `${snap.label}.json`,
      serializeRunsJson([snap]),
      'application/json;charset=utf-8',
    );
  });

  const btnAll = document.createElement('button');
  btnAll.type = 'button';
  btnAll.className = 'primary-btn';
  btnAll.textContent = `${t('exportAllJson')} (${engine.getSavedRuns().length + 1})`;
  btnAll.addEventListener('click', () => {
    const liveNow = engine.createLiveSnapshot('live');
    triggerFileDownload(
      'double_slit_all_runs.json',
      serializeRunsJson([liveNow, ...engine.getSavedRuns()]),
      'application/json;charset=utf-8',
    );
  });

  actions.append(btnCsv, btnJson, btnAll);
  container.appendChild(actions);

  const pre = document.createElement('pre');
  pre.className = 'code-preview';
  pre.textContent = csvPreview + '\n...';
  container.appendChild(pre);
}

export function renderPhysicsModal(container: HTMLElement, i18n: I18n): void {
  const isRu = i18n.getLang() === 'ru';

  const sections = isRu
    ? [
        {
          title: '1. Релятивистская кинематика источников (CODATA 2018)',
          body: 'Для фотонов длина волны λ задаёт цвет спектра, импульс p = h/λ и энергию E = hc/λ. Для электронов в вакуумной камере (масштаб опыта Баха и др., 2013: 600 эВ, λ = 50.05 пм, 62 / 272 нм) длина волны де Бройля вычисляется строго релятивистски от ускоряющего напряжения U. Для макрочастиц (мг, м/с) λ = h/(mv) ~ 10⁻²⁹ м, что даёт число Френеля F = a²/(λL) ~ 10²⁴ ≫ 1 и строго сводит дифракцию к классической геометрической тени.',
          formula:
            'p_e = √[2 m_e e U · (1 + eU / (2 m_e c²))],   λ_e = h / p_e,   v_e = p_e / (γ m_e),   F = a² / (λ L)',
        },
        {
          title: '2. Дифракционный интеграл Рэлея–Зоммерфельда и когерентные моды',
          body: 'Распределение интенсивности и плотность вероятности Борна вычисляются напрямую адаптивной составной квадратурой Гаусса–Лежандра (с учётом линейной, квадратичной френелевской и корреляционной фаз по ширине щели) и когерентным разложением Холецкого матрицы C(xᵢ, xⱼ), что математически гарантирует I(x) ≥ 0. Модель описывает дальнюю зону Фраунгофера (F ≪ 1), ближнюю зону Френеля (F > 1), асимметрию от смещения источника и инверсию контраста Ван Циттерта–Цернике.',
          formula:
            'I(x) = Σ_r |Σ_i w_i v_{r,i} K(x, x_i)|² ≥ 0,   K(x, x_s) ∝ (L / r^(3/2)) exp(i k (r − L)),   r − L = (x − x_s)² / (r + L)',
        },
        {
          title: '3. Фотоны: поляризационные маркеры пути (Джонс) и квантовый ластик (Уолборн и др., 2002)',
          body: 'Падающий пучок линейно поляризован |H⟩. Поворотные полуволновые пластинки (HWP₁, HWP₂) переводят поляризацию в чистые состояния |χⱼ⟩ = cos(2θⱼ)|H⟩ + sin(2θⱼ)|V⟩. Потеря интерференции следует строго из ⟨χ₁|χ₂⟩ = cos(2(θ₁ − θ₂)) без поглощения фотонов, при равных когерентных пучках действует равенство Энглерта D² + V² = 1. Для меток H и V введение анализатора под углом φ проецирует обе ветви на |φ⟩ и восстанавливает полосы (φ = +45°) либо π-сдвинутые антиполосы (φ = 135°). При закрытии одной щели априорная предсказуемость пути P = D = 1.',
          formula:
            '|Ψ(x)⟩ = ψ₁(x)|χ₁⟩ + ψ₂(x)|χ₂⟩  ⇒  P(x) = |ψ₁|² + |ψ₂|² + 2 cos(2(θ₁−θ₂)) Re(ψ₁*ψ₂),   D² + V² = 1',
        },
        {
          title: '4. Электроны: зонд Гейзенберга и смешанная двойственность Энглерта (1996)',
          body: 'Вертикальный пучок зонда (k_{i,x} = 0) с длиной волны λ_зонда и потоком Φ рассеивает в среднем n̄ = Φ·σ_eff·τ(U) фотонов за время пролёта τ(U) = w_p / v_e(U). Усреднение по пуассоновским фоковским секторам m ≥ 0 даёт ядро Йоса–Цеха / Хорнбергера и точную различимость Энглерта по норме следа D = ½‖ρ_D1 − ρ_D2‖₁. В модели D² + V² ≤ 1. Учебное сечение σ_eff = 3×10⁻¹³ м² искусственно усиливает рассеяние. Локальный зонд у одной щели даёт D = 1 − exp(−max(n̄₁, n̄₂)) и эффект отрицательного (бесконтактного) коллапса.',
          formula:
            'C(Δx) = exp(−n̄[1 − j₀(k_p Δx)]),   D_wide = Σ_{m≥1} e^{−n̄}(n̄^m/m!)√(1 − j₀(k_p d)^{2m}),   D_loc = 1 − e^{−max(n̄₁, n̄₂)}',
        },
        {
          title: '5. Классическая корпускулярная модель и стохастическое накопление',
          body: 'Кнопки +1k и +10k добавляют попадания. В непрерывном классическом режиме задаётся поток до барьера. В классической модели частицы вылетают из источника конечной ширины w_s с угловой расходимостью σ_θ по прямым баллистическим траекториям с проверкой зазора (a − 2r_p) по обеим граням барьера толщиной t_b; оптические фотоворота фиксируют прохождение без возмущения траектории. В квантовом режиме единичные кванты разыгрываются точным методом обратной функции распределения (inverse-CDF) с условными POVM-исходами и расчётом критерия согласия χ²/dof с объединением хвостовых групп.',
          formula: 'P_total(x) ≡ p_slit1(x) + p_slit2(x) + p_unresolved(x),   χ²/dof = (1/dof) Σ (O_k − E_k)² / E_k',
        },
      ]
    : [
        {
          title: '1. Relativistic Source Kinematics (CODATA 2018)',
          body: 'Photons use exact E = hc/λ and p = h/λ with approximate spectral color. Electrons inside the UHV chamber (modeled on Bach et al., 2013: 600 eV, λ = 50.05 pm, 62 / 272 nm slits) compute the exact relativistic de Broglie wavelength from accelerating voltage U. Macroscopic spheres (mg, m/s) yield λ = h/(mv) ~ 10⁻²⁹ m and Fresnel number F = a²/(λL) ~ 10²⁴ ≫ 1, rigorously reducing wave diffraction to the classical geometric shadow.',
          formula:
            'p_e = √[2 m_e e U · (1 + eU / (2 m_e c²))],   λ_e = h / p_e,   v_e = p_e / (γ m_e),   F = a² / (λ L)',
        },
        {
          title: '2. Rayleigh–Sommerfeld Integral & Coherent-Mode Decomposition',
          body: 'Screen irradiance and Born probability density are integrated via adaptive composite Gauss–Legendre quadrature (tracking linear angular, Fresnel quadratic, and coherence phase across each slit) combined with matrix-free Pivoted Cholesky coherent-mode (Mercer) decomposition, mathematically guaranteeing I(x) ≥ 0. This spans far-field Fraunhofer (F ≪ 1), near-field Fresnel (F > 1), off-axis source tilt, and signed Van Cittert–Zernike contrast reversal.',
          formula:
            'I(x) = Σ_r |Σ_i w_i v_{r,i} K(x, x_i)|² ≥ 0,   K(x, x_s) ∝ (L / r^(3/2)) exp(i k (r − L)),   r − L = (x − x_s)² / (r + L)',
        },
        {
          title: '3. Photons: Polarization Path Markers (Jones) & Quantum Eraser (Walborn et al., 2002)',
          body: 'The incident beam is linearly polarized |H⟩. Rotatable Half-Wave Plates (HWP₁, HWP₂) map slit polarizations to pure states |χⱼ⟩ = cos(2θⱼ)|H⟩ + sin(2θⱼ)|V⟩. Fringe loss arises strictly from ⟨χ₁|χ₂⟩ = cos(2(θ₁ − θ₂)) without absorbing photons, saturating (for equal coherent beams) Englert duality D² + V² = 1. For H and V markers, inserting the linear analyzer at φ projects both paths onto |φ⟩, restoring in-phase fringes (φ = +45°) or π-shifted anti-fringes (φ = 135°). Closing one slit yields exact a priori predictability P = D = 1.',
          formula:
            '|Ψ(x)⟩ = ψ₁(x)|χ₁⟩ + ψ₂(x)|χ₂⟩  ⇒  P(x) = |ψ₁|² + |ψ₂|² + 2 cos(2(θ₁−θ₂)) Re(ψ₁*ψ₂),   D² + V² = 1',
        },
        {
          title: '4. Electrons: Heisenberg Probe & Mixed-State Englert Duality (1996)',
          body: 'A vertical overhead probe beam (k_{i,x} = 0) of wavelength λ_probe and flux Φ scatters n̄ = Φ·σ_eff·τ(U) photons on average during transit time τ(U) = w_p / v_e(U). Summing over Poissonian Fock sectors m ≥ 0 produces the Joos–Zeh / Hornberger coherence kernel and exact Englert trace-norm distinguishability D = ½‖ρ_D1 − ρ_D2‖₁. Here D² + V² ≤ 1. The illustrative cross section σ_eff = 3×10⁻¹³ m² artificially enhances scattering. Localized single-slit probing yields D = 1 − exp(−max(n̄₁, n̄₂)) and negative-result (interaction-free) collapse.',
          formula:
            'C(Δx) = exp(−n̄[1 − j₀(k_p Δx)]),   D_wide = Σ_{m≥1} e^{−n̄}(n̄^m/m!)√(1 − j₀(k_p d)^{2m}),   D_loc = 1 − e^{−max(n̄₁, n̄₂)}',
        },
        {
          title: '5. Classical Ballistic Transport & Stochastic Born Sampling',
          body: 'The +1k and +10k buttons add detections. Continuous classical emission counts incident particles, including those blocked. Classical corpuscles propagate along straight trajectories from a finite source aperture w_s with angular divergence σ_θ, checking geometric clearance (a − 2r_p) across both front and rear faces of barrier thickness t_b; break-beam photogates record slit passage without perturbing trajectories. Quantum hits are drawn via exact piecewise-linear inverse-CDF sampling with conditional POVM tagging and tail-merged Pearson χ²/dof verification.',
          formula: 'P_total(x) ≡ p_slit1(x) + p_slit2(x) + p_unresolved(x),   χ²/dof = (1/dof) Σ (O_k − E_k)² / E_k',
        },
      ];

  container.innerHTML = '';

  for (const s of sections) {
    const card = document.createElement('div');
    card.className = 'physics-card';
    card.innerHTML = `
      <h3>${s.title}</h3>
      <div class="formula-box">${s.formula}</div>
      <p>${s.body}</p>
    `;
    container.appendChild(card);
  }

  // Documented Approximations Card
  const approxCard = document.createElement('div');
  approxCard.className = 'physics-card';
  const heading = isRu ? '6. Документированные физические и визуальные приближения' : '6. Documented Physical & Visual Approximations';
  approxCard.innerHTML = `<h3>${heading}</h3>`;

  for (const a of DOCUMENTED_APPROXIMATIONS) {
    const p = document.createElement('p');
    p.innerHTML = `<strong>${isRu ? a.titleRu : a.titleEn}:</strong> ${isRu ? a.detailRu : a.detailEn}`;
    approxCard.appendChild(p);
  }
  container.appendChild(approxCard);

  // Authoritative Scientific Literature Card
  const refCard = document.createElement('div');
  refCard.className = 'physics-card';
  const refHeading = isRu ? '7. Опорные научные публикации' : '7. Primary Scientific References';
  refCard.innerHTML = `<h3>${refHeading}</h3>`;
  for (const r of SCIENTIFIC_REFERENCES) {
    const p = document.createElement('p');
    p.textContent = `• ${r.citation}`;
    refCard.appendChild(p);
  }
  container.appendChild(refCard);
}
