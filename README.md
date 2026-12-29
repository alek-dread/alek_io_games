# Alek IO Games

Коллекция браузерных игр и интерактивных научных симуляций, опубликованная единым статическим сайтом на **GitHub Pages**:
👉 **https://alek-dread.github.io/alek_io_games/**

## Проекты в коллекции

| Проект | Путь | Категория | Технологии |
| --- | --- | --- | --- |
| **Tank Trouble Classic** | [`/tanks/`](./tanks/) | 2D аркада, 1–3 игрока и ИИ Laika | TypeScript, Canvas 2D, Web Audio, esbuild |
| **TUX GUN** | [`/tux_gun/`](./tux_gun/) | 3D тактический FPS, боты и P2P-мультиплеер | TypeScript, Three.js, PeerJS, Vite |
| **Опыт Юнга 3D (Double-Slit Lab)** | [`/double_slit/`](./double_slit/) | 3D интерактивная физическая симуляция (фотоны, электроны, классические частицы, детекторы пути) | TypeScript, Three.js, GLSL, Vite, Vitest |

## Структура репозитория

```text
alek_io_games/
├── index.html                   # Главная страница коллекции (RU / EN)
├── styles.css                   # Стили портала
├── portal.js                    # Переключатель языка портала
├── tanks/                       # Tank Trouble Classic
├── tux_gun/                     # TUX GUN
├── double_slit/                 # Опыт Юнга 3D — физическая лаборатория
└── .github/workflows/deploy.yml # Единая сборка, тесты и деплой на GitHub Pages
```

## Локальная разработка и сборка

### Tank Trouble Classic
```bash
cd tanks
npm install
npm test
npm run build:prod
```

### TUX GUN
```bash
cd tux_gun
npm install
npm run typecheck
npm test
npm run build
```

### Опыт Юнга 3D (Double-Slit Lab)
```bash
cd double_slit
npm install
npm run typecheck
npm test
npm run build
```

## Как добавить новый проект

1. Создайте подпапку `<project_name>/` с относительными путями к ассетам (`./...`).
2. Добавьте шаг сборки и копирования в `_site/<project_name>/` в [.github/workflows/deploy.yml](.github/workflows/deploy.yml).
3. Добавьте карточку нового проекта в [index.html](index.html) (и переводы в [portal.js](portal.js)).
