# Alek IO Games

Коллекция браузерных игр, опубликованная единым сайтом на **GitHub Pages**:
👉 **https://alek-dread.github.io/alek_io_games/**

## Игры в коллекции

| Игра | Путь | Жанр | Технологии |
| --- | --- | --- | --- |
| **Tank Trouble Classic** | [`/tanks/`](./tanks/) | 2D аркада, 1–3 игрока и ИИ Laika | TypeScript, Canvas 2D, Web Audio, esbuild |
| **TUX GUN** | [`/tux_gun/`](./tux_gun/) | 3D тактический FPS, боты и P2P-мультиплеер | TypeScript, Three.js, PeerJS, Vite |

## Структура репозитория

```text
alek_io_games/
├── index.html                  # Главная страница коллекции (RU / EN)
├── styles.css                  # Стили портала
├── portal.js                   # Переключатель языка портала
├── tanks/                      # Tank Trouble Classic
├── tux_gun/                    # TUX GUN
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

## Как добавить новую игру

1. Создайте подпапку `<game_name>/` с относительными путями к ассетам (`./...`).
2. Добавьте шаг сборки и копирования в `_site/<game_name>/` в [.github/workflows/deploy.yml](.github/workflows/deploy.yml).
3. Добавьте карточку новой игры в [index.html](index.html) (и переводы в [portal.js](portal.js)).
