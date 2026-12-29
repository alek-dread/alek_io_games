(() => {
  const STORAGE_KEY = 'alek_io_games_lang';

  const COPY = {
    ru: {
      pageTitle: 'Alek IO Games — Игры и интерактивные симуляции',
      kicker: 'ИГРЫ И ИНТЕРАКТИВНЫЕ СИМУЛЯЦИИ',
      gamesCount: '3 проекта',
      heroLead:
        'Запускайте браузерные игры и интерактивные физические симуляции мгновенно — без скачивания, регистрации и лишних зависимостей.',
      tanksDesc:
        'Классические танковые дуэли в процедурных лабиринтах с рикошетами снарядов. Играйте против ИИ Laika или на одном экране до 3 игроков.',
      tanksTag1: '1–3 игрока',
      tanksTag2: '8 видов оружия',
      tanksTag3: 'Геймпады и ИИ',
      tuxDesc:
        'Тактический 3D шутер от первого лица с отрядами пингвинов Tux Linux на открытой альпийской базе. Захват точек, командный бой и P2P-мультиплеер.',
      tuxTag1: '3 режима игры',
      tuxTag2: 'P2P мультиплеер',
      tuxTag3: '6 видов оружия',
      slitTitle: 'Опыт Юнга 3D',
      slitDesc:
        'Интерактивная 3D-лаборатория двухщелевого эксперимента: фотоны, электроны и классические частицы, физические детекторы пути, квантовый ластик, статистика попаданий и экспорт данных.',
      slitTag1: '3 физ. установки',
      slitTag2: 'Детекторы пути',
      slitTag3: 'Сравнение и CSV/JSON',
      playBtn: 'Играть',
      launchBtn: 'Запустить',
      footerNote: 'Все игры и симуляции работают локально в браузере (GitHub Pages).',
    },
    en: {
      pageTitle: 'Alek IO Games — Games & Interactive Simulations',
      kicker: 'BROWSER GAMES & INTERACTIVE SIMULATIONS',
      gamesCount: '3 projects',
      heroLead:
        'Launch browser games and interactive physics simulations instantly — no downloads, no accounts, zero backend required.',
      tanksDesc:
        'Classic top-down ricochet tank duels in procedural mazes. Play solo against Laika AI or locally with up to 3 players on one screen.',
      tanksTag1: '1–3 Players',
      tanksTag2: '8 Power-Ups',
      tanksTag3: 'Gamepads & AI',
      tuxDesc:
        'Tactical 3D first-person shooter starring Linux Tux penguin squads on an open alpine outpost. Conquest, Team Deathmatch, and WebRTC P2P multiplayer.',
      tuxTag1: '3 Game Modes',
      tuxTag2: 'P2P Multiplayer',
      tuxTag3: '6 Weapons',
      slitTitle: "Young's Double-Slit 3D",
      slitDesc:
        'Interactive 3D double-slit physics laboratory: photons, electrons, and classical corpuscles, physically modeled which-way detectors, quantum eraser, live hit statistics, and CSV/JSON export.',
      slitTag1: '3 Lab Apparatuses',
      slitTag2: 'Which-Way Physics',
      slitTag3: 'Compare & CSV/JSON',
      playBtn: 'Play Now',
      launchBtn: 'Launch Lab',
      footerNote: 'All games and simulations run client-side in your browser on GitHub Pages.',
    },
  };

  function detectLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'ru' || saved === 'en') return saved;
    } catch {
      // Ignore storage restrictions
    }
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      if (!l) continue;
      const lower = l.toLowerCase();
      if (lower.startsWith('ru') || lower.startsWith('be') || lower.startsWith('uk')) return 'ru';
      if (lower.startsWith('en')) return 'en';
    }
    return 'ru';
  }

  function applyLang(lang) {
    const dict = COPY[lang] || COPY.ru;
    document.documentElement.lang = lang;
    document.title = dict.pageTitle;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key && Object.prototype.hasOwnProperty.call(dict, key)) {
        el.textContent = dict[key];
      }
    });

    document.querySelectorAll('.lang-btn[data-lang]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-lang') === lang);
    });

    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Ignore storage restrictions
    }
  }

  document.querySelectorAll('.lang-btn[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lang = btn.getAttribute('data-lang');
      if (lang === 'ru' || lang === 'en') applyLang(lang);
    });
  });

  applyLang(detectLang());
})();
