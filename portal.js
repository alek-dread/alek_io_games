(() => {
  const STORAGE_KEY = 'alek_io_games_lang';

  const COPY = {
    ru: {
      pageTitle: 'Alek IO Games — Коллекция браузерных игр',
      kicker: 'КОЛЛЕКЦИЯ БРАУЗЕРНЫХ ИГР',
      gamesCount: '2 игры',
      heroLead:
        'Запускайте игры мгновенно прямо в браузере — без скачивания, регистрации и лишних зависимостей.',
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
      playBtn: 'Играть',
      footerNote: 'Все игры работают локально в браузере (GitHub Pages).',
    },
    en: {
      pageTitle: 'Alek IO Games — Browser Games Collection',
      kicker: 'BROWSER GAMES COLLECTION',
      gamesCount: '2 games',
      heroLead:
        'Play instantly right in your browser — no downloads, no accounts, zero backend required.',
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
      playBtn: 'Play Now',
      footerNote: 'All games run client-side in your browser on GitHub Pages.',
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
