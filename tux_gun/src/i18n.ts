import type { ClassId, GameMode, Language, MapId, StanceId, VehicleType, WeaponId } from './types';

let currentLanguage: Language = 'ru';

export function getLanguage(): Language {
  return currentLanguage;
}

export function setLanguage(lang: Language): void {
  currentLanguage = lang === 'en' ? 'en' : 'ru';
}

export function detectDefaultLanguage(): Language {
  if (typeof navigator !== 'undefined') {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      if (!l) continue;
      const lower = l.toLowerCase();
      if (lower.startsWith('ru') || lower.startsWith('be') || lower.startsWith('uk')) return 'ru';
      if (lower.startsWith('en')) return 'en';
    }
  }
  return 'ru';
}

export const UI_STRINGS = {
  ru: {
    pageTitle: 'TUX GUN — Тактический 3D Шутер',
    teamBlue: 'ЯДРО',
    teamRed: 'РУТ',
    teamBlueFull: 'КОМАНДА «ЯДРО» (СИНИЕ)',
    teamRedFull: 'КОМАНДА «РУТ» (КРАСНЫЕ)',
    teamBlueShortBtn: 'ЯДРО (СИНИЕ)',
    teamRedShortBtn: 'РУТ (КРАСНЫЕ)',
    outpostName: 'АВАНПОСТ «ЯДРО»',
    backdropSub: 'ОТРЯДЫ TUX LINUX • ОТКРЫТЫЙ СЕКТОР 260×260м',
    backdropMap: 'КАРТА: АВАНПОСТ «ЯДРО»',
    unitMeter: 'м',
    unitSec: 'с',
    unitMs: 'мс',
    unitAmmo: 'патр.',
    unitArmor: 'БР',

    // Scope
    scopeHoldBreath: 'SHIFT: ЗАДЕРЖАТЬ ДЫХАНИЕ',
    scopeBreathSteady: 'ДЫХАНИЕ ЗАДЕРЖАНО',

    // HUD
    modeConquest: 'ЗАХВАТ ТОЧЕК',
    modeTdm: 'КОМАНДНЫЙ БОЙ',
    modeFreeroam: 'СВОБОДНАЯ КАРТА',
    uavActive: 'БПЛА АКТИВЕН',
    uavTimer: 'БПЛА {sec}с',
    captureContested: 'ОСПАРИВАЕТСЯ ({blue} vs {red})',
    captureSecured: 'СЕКТОР ЗАЩИЩЁН',
    captureCapturing: 'ЗАХВАТ СЕКТОРА...',
    captureNeutralizing: 'НЕЙТРАЛИЗАЦИЯ...',
    captureDefaultStatus: 'ЗАХВАТ ТОЧКИ...',
    spotHint: 'Q: МЕТКА',
    gadgetReady: 'E: {name} ГОТОВ',
    gadgetCooldown: 'E: {name} ({sec}с)',
    revivePrompt: '[3] РЕАНИМИРОВАТЬ {name} (ДЕФИБР.)',
    streakUav: 'БПЛА',
    streakAirstrike: 'АВИАУДАР',
    streakArmor: 'ЭКЗОБРОНЯ',
    streakLabel: 'СЕРИЯ:',
    grenadeHintPrefix: 'G: ГРАНАТА (',
    weaponControlsHint: 'ЛКМ Огонь • ПКМ Прицел • 1/2/3 Слоты • R Перезарядка • F Осмотр',
    slot3MenuTag: '[3]',
    gadgetMenuTag: '[E]',
    slot3HintShield: 'ЛКМ Удар щитом • ПКМ Усиленный блок (90% защиты спереди)',
    slot3HintDefib: 'ЛКМ Реанимация / Разряд • ПКМ Лечебный дротик ({cur}/{max})',
    slot3HintRpg: 'ЛКМ Пуск ракеты • ПКМ Прицел • Ракет: {cur}/{max}',
    slot3HintC4: 'ЛКМ Бросить C4 ({cur}/{max}) • ПКМ Подорвать ({planted} уст.)',
    slot3HintBlade: '+18% Бег • ЛКМ Удар клинком • ПКМ Метательный нож ({cur}/{max})',
    wepShield: 'Щит SHIELD-OS',
    wepDefib: 'Дефибриллятор',
    wepRpg: 'РПГ-7X',
    wepC4: 'Взрывчатка C4',
    wepBlade: 'Клинок TUX-BLADE',
    wepKnife: 'Метательный нож',
    popupShieldBash: 'УДАР ЩИТОМ!',
    popupShieldBlock: 'ЩИТ ЗАБЛОКИРОВАЛ ОГОНЬ',
    popupDefibKill: '+150 РАЗРЯД ДЕФИБРИЛЛЯТОРА! ({name})',
    popupStimDartAlly: '+45 ЛЕЧЕБНЫЙ ДРОТИК: {name}',
    popupStimDartSelf: 'АДРЕНАЛИН-СТИМ (+30 HP)',
    popupRpgFired: 'РПГ-7X • ПУСК РАКЕТЫ!',
    popupRpgDirectHit: '+50 ПРЯМОЕ ПОПАДАНИЕ РПГ!',
    popupC4Planted: 'C4 УСТАНОВЛЕНО ({planted}/3) • ПКМ: ПОДРЫВ',
    popupC4StuckVehicle: 'C4 ЗАКРЕПЛЕНО НА {name}! • ПКМ: ПОДРЫВ',
    popupC4Detonated: 'C4 ПОДОРВАНО! ({count})',
    popupBackstab: '+150 УДАР В СПИНУ! ({name})',
    popupKnifeThrow: 'МЕТАТЕЛЬНЫЙ НОЖ',
    popupKnifeHeadshot: '+150 НОЖ В ГОЛОВУ! ({name})',
    markerRevive: '✚ РЕАНИМ.',
    markerC4: 'C4',

    // Free Roam bar
    freeroamLabel: 'СВОБОДНАЯ КАРТА:',
    freeroamBotsOn: 'Боты: ВКЛ',
    freeroamBotsOff: 'Боты: ВЫКЛ',
    freeroamMenu: 'Меню (B)',
    freeroamResupply: 'Боезапас (H)',

    // Deploy screen
    deployTag: 'ВЫСАДКА',
    deployKiller: 'Ликвидатор: {killer}',
    deployLegendAlly: 'Высадка / Союзники',
    deployLegendEnemy: 'Противник',
    deployLegendContested: 'Спорная точка',
    deploySpawnTitle: 'ТОЧКА ВЫСАДКИ',
    deploySpawnHint: 'Выберите точку на карте или в списке:',
    deployReadyLabel: 'Готовность к высадке:',
    deployReadyState: 'ГОТОВ',
    deployClassLabel: 'КЛАСС',
    deployWeaponLabel: 'ОРУЖИЕ',
    deployMenuBtn: 'МЕНЮ',
    deployBtnDefault: 'ВЫСАДИТЬСЯ',
    deployBtnReady: 'ВЫСАДИТЬСЯ [SPACE]',
    deployBtnWait: 'ОЖИДАНИЕ ({sec}с)',

    // Scoreboard
    scoreboardTitle: 'АВАНПОСТ «ЯДРО» — ТАБЛИЦА БОЯ',
    sbColSoldier: 'Боец',
    sbColClass: 'Класс',
    sbColKills: 'У',
    sbColDeaths: 'С',
    sbColScore: 'Очки',
    youTag: 'ВЫ',

    // Menu Tabs
    tabPlay: 'ИГРА',
    tabMultiplayer: 'СЕТЕВАЯ',
    tabSettings: 'НАСТРОЙКИ',
    tabControls: 'УПРАВЛЕНИЕ',

    // Play Tab
    secGameMode: 'РЕЖИМ ИГРЫ',
    modeConquestDesc: '5 флагов A–E • Классический Battlefield',
    modeTdmDesc: 'Отряд на отряд до 75 ликвидаций',
    modeFreeroamDesc: 'Открытая карта, тест оружия и ботов',
    secClassLoadout: 'КЛАСС И СНАРЯЖЕНИЕ (BF2)',
    secGraphicsQuick: 'ГРАФИКА (ОПТИМИЗАЦИЯ)',
    perkLabel: 'Перк',

    // Quality options
    qualPotato: 'Ультра-низкая (слабый ПК / встройка)',
    qualLow: 'Низкая (максимум FPS)',
    qualMedium: 'Средняя (баланс качества и FPS)',
    qualHigh: 'Высокая (тени + детализация)',

    // Multiplayer Tab
    mpOffline: 'Локальный режим (офлайн)',
    mpCallsignTeam: 'ПОЗЫВНОЙ И КОМАНДА',
    mpNamePlaceholder: 'Ваш позывной (напр. Tux-Alex)',
    mpAddBots: 'Добавить ботов Tux до полных команд',
    mpHostBtn: 'СОЗДАТЬ КОМНАТУ (P2P)',
    mpOrJoin: 'ИЛИ ВОЙТИ ПО КОДУ ДРУГА',
    mpJoinPlaceholder: 'КОД (напр. K7M4)',
    mpJoinBtn: 'ВОЙТИ',
    mpHint: 'Работает прямо на GitHub Pages через WebRTC P2P — без доп. серверов.',
    mpRoomCodeLabel: 'КОД КОМНАТЫ',
    mpCopyBtn: 'ССЫЛКА',
    mpCopiedBtn: 'СКОПИРОВАНО!',
    mpLeaveBtn: 'ВЫЙТИ',
    mpRosterTitle: 'ИГРОКИ В КОМНАТЕ',
    mpClientWait: 'Ожидание запуска матча от хоста... (если матч уже идёт, вы войдёте автоматически)',
    mpRoleHost: 'ХОСТ',
    mpRolePlayer: 'ИГРОК',
    mpInviteReady: 'Приглашение в комнату {code} — нажмите «ВОЙТИ»',
    mpHudHost: 'ХОСТ {code} ({count})',
    mpHudClient: 'P2P {code} • {ping}мс',

    // P2P status messages
    p2pCreating: 'Создание комнаты {code}...',
    p2pHostActive: 'Комната {code} активна (Хост)',
    p2pRoomFull: 'Комната переполнена (макс. 12 игроков)',
    p2pErrorWebrtc: 'Ошибка WebRTC: {msg}',
    p2pEnterCode: 'Введите 4-значный код комнаты',
    p2pConnecting: 'Подключение к комнате {code}...',
    p2pTimeout: 'Не удалось подключиться к {code}. Проверьте код или сеть (NAT).',
    p2pConnected: 'Подключено к комнате {code}',
    p2pHostLost: 'Соединение с хостом разорвано',
    p2pNotFound: 'Комната {code} не найдена',
    p2pConnError: 'Ошибка подключения: {msg}',

    // Settings Tab
    setLanguage: 'Язык интерфейса / Language',
    setScale: 'Масштаб 3D-сцены',
    setQuality: 'Качество графики',
    setDifficulty: 'Сложность ботов',
    diffEasy: 'Лёгкая (Рекрут)',
    diffNormal: 'Нормальная (Боец)',
    diffVeteran: 'Ветеран (Ядро)',
    setTeamSize: 'Бойцов в команде',
    setTeamSizeZero: '0 (без ботов)',
    setSensitivity: 'Чувствительность мыши',
    setFov: 'Угол обзора (FOV)',
    setVolume: 'Громкость звука',
    setTelemetry: 'Показывать Draw Calls / Треугольники',

    // Controls Tab
    ctrlMove: 'Движение',
    ctrlSprint: 'Бег / Задержать дыхание',
    ctrlCrouch: 'Присед / Подкат (на бегу)',
    ctrlJump: 'Прыжок',
    ctrlFireAim: 'Огонь / Прицел (ADS)',
    ctrlFireAimKey: 'ЛКМ / ПКМ',
    ctrlSlots: 'Основное / Пистолет / 3-й слот класса',
    ctrlSlotsKey: '1 / 2 / 3 (Колесо)',
    ctrlReloadInspect: 'Перезарядка / Осмотр',
    ctrlGrenade: 'Осколочная граната',
    ctrlGadget: 'Гаджет класса (ГП-25 / Аптечка / Мина / Ящик / Датчик)',
    ctrlSpot: 'Пометить врага',
    ctrlStreaks: 'БПЛА / Авиаудар / Броня',
    ctrlScorePause: 'Таблица боя / Пауза',

    // Menu Footer
    btnResume: 'ПРОДОЛЖИТЬ БОЙ',
    btnStart: 'В БОЙ',
    btnStartNew: 'НАЧАТЬ НОВЫЙ МАТЧ',
    btnStartHost: 'НАЧАТЬ СЕТЕВОЙ МАТЧ',
    btnRestartHost: 'ПЕРЕЗАПУСТИТЬ МАТЧ (ХОСТ)',
    btnWaitHost: 'ОЖИДАНИЕ ХОСТА...',
    backToHub: '← К КОЛЛЕКЦИИ ИГР',
    menuStatusNote: 'Esc — пауза • Клик по экрану захватывает мышь',

    // Game Over Modal
    goVictory: 'ПОБЕДА',
    goDefeat: 'ПОРАЖЕНИЕ',
    goWinBlue: 'АВАНПОСТ «ЯДРО» ЗАХВАЧЕН КОМАНДОЙ «ЯДРО»!',
    goWinRed: 'АВАНПОСТ «ЯДРО» ЗАХВАЧЕН КОМАНДОЙ «РУТ»!',
    goSubtitle: 'Итоговый счёт — Ядро: {blue} • Рут: {red}',
    goStatKills: 'Ликвидации',
    goStatDeaths: 'Смерти',
    goStatScore: 'Очки боя',
    btnRematch: 'ИГРАТЬ СНОВА',
    btnBackMenu: 'В ГЛАВНОЕ МЕНЮ',

    // Spawn & Weapon special labels
    hqBlueLabel: 'База «Ядро» (HQ)',
    hqRedLabel: 'Плацдарм «Рут» (HQ)',
    wepBarrel: 'Бочка',
    wepAirstrike: 'Авиаудар',
    wepUbgl: 'ГП-25 40мм',
    wepFrag: 'Граната F-1',
    wepMine: 'Мина МОН-50',
    playerFallback: 'Игрок',

    // Gameplay Toasts & Popups
    toastConquestStart: 'ЗАХВАТ ТОЧЕК • Захватите и удерживайте секторы A–E!',
    toastTdmStart: 'КОМАНДНЫЙ БОЙ • Первые 75 ликвидаций принесут победу!',
    toastFreeroamStart: 'СВОБОДНАЯ КАРТА • Исследуйте аванпост и тестируйте оружие',
    toastPeerLeft: '{name} покинул комнату',
    toastHostClosed: 'Хост закрыл комнату',
    toastPeerJoined: '{name} подключился к комнате!',
    toastConnectedMatch: 'ПОДКЛЮЧЕНО К МАТЧУ ({team})',
    toastBotsOn: 'Боты на карте: ВКЛЮЧЕНЫ',
    toastBotsOff: 'Боты на карте: ОТКЛЮЧЕНЫ (режим осмотра)',
    toastAllyUav: 'СОЮЗНИК ЗАПУСТИЛ БПЛА РАДАР!',
    toastStreakUav: 'СЕРИЯ x3: БПЛА РАДАР ГОТОВ! [Клавиша 4]',
    toastStreakAir: 'СЕРИЯ x5: АВИАУДАР ГОТОВ! Наведите и нажмите [5]',
    toastStreakArmor: 'СЕРИЯ x7: ЭКЗОБРОНЯ ТЮКСА ГОТОВА! [Клавиша 6]',
    toastRevive: 'МЕДИК • {name} возвращён в строй!',
    toastUavLaunched: 'БПЛА ЗАПУЩЕН! Все противники видны на радаре 22с',
    toastAirstrikeAim: 'Наведите прицел на землю или строение для Авиаудара!',
    toastAirstrikeCalled: 'АВИАУДАР ВЫЗВАН! Берегись залпа!',
    toastArmorActivated: 'ЭКЗОБРОНЯ ТЮКСА АКТИВИРОВАНА (+100 БРОНИ)!',
    toastFlagCapturedBlue: 'СЕКТОР {code} («{name}») ЗАХВАЧЕН КОМАНДОЙ «ЯДРО»!',
    toastFlagCapturedRed: 'СЕКТОР {code} («{name}») ЗАХВАЧЕН КОМАНДОЙ «РУТ»!',
    popupHeadshot: '+{pts} В ГОЛОВУ! ({name})',
    popupKill: '+{pts} ЛИКВИДАЦИЯ ({name})',
    popupUbgl: 'ГП-25 • ВЫСТРЕЛ 40ММ',
    popupRevive: '+100 РЕАНИМАЦИЯ: {name}',
    popupMedbag: 'АПТЕЧКА ОТРЯДА (+25 HP)',
    popupMine: 'МИНА УСТАНОВЛЕНА • +20 БР',
    popupAmmobox: 'ЯЩИК БОЕПРИПАСОВ СБРОШЕН',
    popupSensor: 'РАДАР-МАЯК АКТИВИРОВАН (26м)',
    popupHealTeam: '+15 ЛЕЧЕНИЕ ОТРЯДА',
    popupSupplyTeam: '+15 СНАБЖЕНИЕ ОТРЯДА',
    popupSensorSpot: '+20 РАДАР: {count} ЦЕЛЬ',
    popupSpotEnemy: '+25 ПРОТИВНИК ПОМЕЧЕН ({name})',
    popupFlagCap: '+250 ЗАХВАТ СЕКТОРА {code}!',
    popupResupply: 'БОЕЗАПАС И HP ПОПОЛНЕНЫ',

    // Maps & Military Vehicles
    secMapSelect: 'КАРТА БОЯ',
    mapOutpostName: 'АВАНПОСТ «ЯДРО»',
    mapOutpostDesc: '260×260м • Альпийская база • Пехота',
    mapIronName: 'ЖЕЛЕЗНАЯ ДУГА',
    mapIronDesc: '400×400м • Танки, БМП и багги',
    backdropMapIron: 'КАРТА: КАНЬОН «ЖЕЛЕЗНАЯ ДУГА»',
    backdropSubIron: 'БРОНЕТАНКОВЫЕ БАТАЛИИ • СЕКТОР 400×400м • ТАНКИ / БМП / БАГГИ',
    enterVehiclePrompt: '[F] СЕСТЬ В {name}',
    enterEnemyVehiclePrompt: '[F] УГНАТЬ {name} (ВРАЖ.)',
    vehControlsHint: 'WASD Езда • Shift Форсаж • Space Доп./Ручник • ЛКМ Огонь • ПКМ Оптика • C Камера • F Выйти',
    vehCamThird: 'C: 3-Е ЛИЦО',
    vehCamFirst: 'C: ПРИЦЕЛ',
    vehRepairing: 'РЕМОНТ БРОНИ...',
    vehDrift: 'ЗАНОС',
    vehHandbrake: 'РУЧНИК',
    vehReloading: 'ЗАРЯЖАНИЕ...',
    vehReady: 'ГОТОВ',
    vehOpticsLabel: 'ОПТИКА БРОНЕТЕХНИКИ 2.5x',
    vehOpticsHint: 'ПКМ: ВЫХОД ИЗ ПРИЦЕЛА • ЛКМ: ОГОНЬ',
    wepTankCannon: '125мм Пушка',
    wepCoaxMg: 'Спаренный 7.62',
    wepIfvAutocannon: '30мм Автопушка',
    wepAtgm: 'ПТУР SUDO-TOW',
    wepBuggyHmg: 'Пулемёт .50',
    wepVehicleRam: 'Таран',
    wepVehicleBlast: 'Подрыв техники',
    popupVehicleDestroyed: '+300 ТЕХНИКА УНИЧТОЖЕНА! ({name})',
    popupVehicleHitRear: 'КРИТ В КОРМУ! (-{dmg})',
    popupVehicleRicochet: 'РИКОШЕТ! НУЖНЫ РПГ / C4 / МИНЫ',
    popupVehicleRepair: '+15 РЕМОНТ ТЕХНИКИ',
    popupVehicleHijacked: '+100 ТЕХНИКА УГНАНА! ({name})',
    popupRoadkill: '+125 ТАРАН! ({name})',
    toastVehicleMapStart: 'ЖЕЛЕЗНАЯ ДУГА • Техника готова на базе [F — сесть/выйти]!',
    ctrlVehicleEnter: 'Сесть / выйти из техники',
    ctrlVehicleCam: 'Камера техники (3-е / 1-е лицо)',
    goWinBlueIron: 'КАНЬОН «ЖЕЛЕЗНАЯ ДУГА» ПОД КОНТРОЛЕМ «ЯДРА»!',
    goWinRedIron: 'КАНЬОН «ЖЕЛЕЗНАЯ ДУГА» ПОД КОНТРОЛЕМ «РУТ»!',
    scoreboardTitleIron: 'ЖЕЛЕЗНАЯ ДУГА — ТАБЛИЦА БОЯ',
  },
  en: {
    pageTitle: 'TUX GUN — Tactical 3D FPS',
    teamBlue: 'KERNEL',
    teamRed: 'ROOT',
    teamBlueFull: 'TEAM KERNEL (BLUE)',
    teamRedFull: 'TEAM ROOT (RED)',
    teamBlueShortBtn: 'KERNEL (BLUE)',
    teamRedShortBtn: 'ROOT (RED)',
    outpostName: 'OUTPOST KERNEL',
    backdropSub: 'TUX LINUX SQUADS • OPEN SECTOR 260×260m',
    backdropMap: 'MAP: OUTPOST KERNEL',
    unitMeter: 'm',
    unitSec: 's',
    unitMs: 'ms',
    unitAmmo: 'rds',
    unitArmor: 'ARM',

    // Scope
    scopeHoldBreath: 'SHIFT: HOLD BREATH',
    scopeBreathSteady: 'BREATH HELD',

    // HUD
    modeConquest: 'CONQUEST',
    modeTdm: 'TEAM DEATHMATCH',
    modeFreeroam: 'FREE ROAM',
    uavActive: 'UAV ACTIVE',
    uavTimer: 'UAV {sec}s',
    captureContested: 'CONTESTED ({blue} vs {red})',
    captureSecured: 'SECTOR SECURED',
    captureCapturing: 'CAPTURING SECTOR...',
    captureNeutralizing: 'NEUTRALIZING...',
    captureDefaultStatus: 'CAPTURING...',
    spotHint: 'Q: SPOT',
    gadgetReady: 'E: {name} READY',
    gadgetCooldown: 'E: {name} ({sec}s)',
    revivePrompt: '[3] REVIVE {name} (DEFIB)',
    streakUav: 'UAV',
    streakAirstrike: 'AIRSTRIKE',
    streakArmor: 'EXO-ARMOR',
    streakLabel: 'STREAK:',
    grenadeHintPrefix: 'G: FRAG (',
    weaponControlsHint: 'LMB Fire • RMB Aim • 1/2/3 Slots • R Reload • F Inspect',
    slot3MenuTag: '[3]',
    gadgetMenuTag: '[E]',
    slot3HintShield: 'LMB Shield Bash • RMB Brace Shield (90% frontal block)',
    slot3HintDefib: 'LMB Revive / Shock • RMB Healing Stim-Dart ({cur}/{max})',
    slot3HintRpg: 'LMB Launch Rocket • RMB Aim • Rockets: {cur}/{max}',
    slot3HintC4: 'LMB Toss C4 ({cur}/{max}) • RMB Detonate ({planted} armed)',
    slot3HintBlade: '+18% Sprint • LMB Slash (Backstab OHK) • RMB Throw Knife ({cur}/{max})',
    wepShield: 'SHIELD-OS',
    wepDefib: 'Defibrillator',
    wepRpg: 'RPG-7X',
    wepC4: 'C4 Charge',
    wepBlade: 'TUX-BLADE',
    wepKnife: 'Throwing Knife',
    popupShieldBash: 'SHIELD BASH!',
    popupShieldBlock: 'SHIELD BLOCKED FIRE',
    popupDefibKill: '+150 DEFIBRILLATOR ZAP! ({name})',
    popupStimDartAlly: '+45 STIM-DART HEAL: {name}',
    popupStimDartSelf: 'ADRENALINE STIM (+30 HP)',
    popupRpgFired: 'RPG-7X • ROCKET LAUNCHED!',
    popupRpgDirectHit: '+50 RPG DIRECT HIT!',
    popupC4Planted: 'C4 PLANTED ({planted}/3) • RMB: DETONATE',
    popupC4StuckVehicle: 'C4 ATTACHED TO {name}! • RMB: DETONATE',
    popupC4Detonated: 'C4 DETONATED! ({count})',
    popupBackstab: '+150 BACKSTAB! ({name})',
    popupKnifeThrow: 'THROWING KNIFE',
    popupKnifeHeadshot: '+150 THROWING KNIFE HEADSHOT! ({name})',
    markerRevive: '✚ REVIVE',
    markerC4: 'C4',

    // Free Roam bar
    freeroamLabel: 'FREE ROAM:',
    freeroamBotsOn: 'Bots: ON',
    freeroamBotsOff: 'Bots: OFF',
    freeroamMenu: 'Menu (B)',
    freeroamResupply: 'Resupply (H)',

    // Deploy screen
    deployTag: 'DEPLOY',
    deployKiller: 'Eliminated by: {killer}',
    deployLegendAlly: 'Spawn / Allies',
    deployLegendEnemy: 'Enemies',
    deployLegendContested: 'Contested flag',
    deploySpawnTitle: 'DEPLOY POINT',
    deploySpawnHint: 'Select a spawn point on the map or list:',
    deployReadyLabel: 'Deployment ready in:',
    deployReadyState: 'READY',
    deployClassLabel: 'CLASS',
    deployWeaponLabel: 'WEAPON',
    deployMenuBtn: 'MENU',
    deployBtnDefault: 'DEPLOY',
    deployBtnReady: 'DEPLOY [SPACE]',
    deployBtnWait: 'WAIT ({sec}s)',

    // Scoreboard
    scoreboardTitle: 'OUTPOST KERNEL — SCOREBOARD',
    sbColSoldier: 'Soldier',
    sbColClass: 'Class',
    sbColKills: 'K',
    sbColDeaths: 'D',
    sbColScore: 'Score',
    youTag: 'YOU',

    // Menu Tabs
    tabPlay: 'PLAY',
    tabMultiplayer: 'ONLINE',
    tabSettings: 'SETTINGS',
    tabControls: 'CONTROLS',

    // Play Tab
    secGameMode: 'GAME MODE',
    modeConquestDesc: '5 flags A–E • Classic Battlefield',
    modeTdmDesc: 'Squad vs squad to 75 eliminations',
    modeFreeroamDesc: 'Open sandbox, test weapons & bots',
    secClassLoadout: 'CLASS & LOADOUT (BF2)',
    secGraphicsQuick: 'GRAPHICS (OPTIMIZATION)',
    perkLabel: 'Perk',

    // Quality options
    qualPotato: 'Ultra Low (weak PC / iGPU)',
    qualLow: 'Low (maximum FPS)',
    qualMedium: 'Medium (balanced quality & FPS)',
    qualHigh: 'High (shadows + detail)',

    // Multiplayer Tab
    mpOffline: 'Local mode (offline)',
    mpCallsignTeam: 'CALLSIGN & TEAM',
    mpNamePlaceholder: 'Your callsign (e.g. Tux-Alex)',
    mpAddBots: 'Fill remaining squad slots with Tux bots',
    mpHostBtn: 'CREATE ROOM (P2P)',
    mpOrJoin: 'OR JOIN WITH FRIEND CODE',
    mpJoinPlaceholder: 'CODE (e.g. K7M4)',
    mpJoinBtn: 'JOIN',
    mpHint: 'Works directly on GitHub Pages via WebRTC P2P — no backend server needed.',
    mpRoomCodeLabel: 'ROOM CODE',
    mpCopyBtn: 'INVITE LINK',
    mpCopiedBtn: 'COPIED!',
    mpLeaveBtn: 'LEAVE',
    mpRosterTitle: 'PLAYERS IN ROOM',
    mpClientWait: 'Waiting for host to start the match... (if already running, you join automatically)',
    mpRoleHost: 'HOST',
    mpRolePlayer: 'PLAYER',
    mpInviteReady: 'Invite for room {code} — click "JOIN"',
    mpHudHost: 'HOST {code} ({count})',
    mpHudClient: 'P2P {code} • {ping}ms',

    // P2P status messages
    p2pCreating: 'Creating room {code}...',
    p2pHostActive: 'Room {code} active (Host)',
    p2pRoomFull: 'Room is full (max 12 players)',
    p2pErrorWebrtc: 'WebRTC error: {msg}',
    p2pEnterCode: 'Enter a 4-character room code',
    p2pConnecting: 'Connecting to room {code}...',
    p2pTimeout: 'Failed to connect to {code}. Check the code or NAT/network.',
    p2pConnected: 'Connected to room {code}',
    p2pHostLost: 'Connection to host lost',
    p2pNotFound: 'Room {code} not found',
    p2pConnError: 'Connection error: {msg}',

    // Settings Tab
    setLanguage: 'Language / Язык интерфейса',
    setScale: '3D render scale',
    setQuality: 'Graphics Quality',
    setDifficulty: 'Bot Difficulty',
    diffEasy: 'Easy (Recruit)',
    diffNormal: 'Normal (Trooper)',
    diffVeteran: 'Veteran (Kernel)',
    setTeamSize: 'Soldiers per Team',
    setTeamSizeZero: '0 (no bots)',
    setSensitivity: 'Mouse Sensitivity',
    setFov: 'Field of View (FOV)',
    setVolume: 'Master Volume',
    setTelemetry: 'Show Draw Calls / Triangles',

    // Controls Tab
    ctrlMove: 'Movement',
    ctrlSprint: 'Sprint / Hold Breath',
    ctrlCrouch: 'Crouch / Slide (while sprinting)',
    ctrlJump: 'Jump',
    ctrlFireAim: 'Fire / Aim (ADS)',
    ctrlFireAimKey: 'LMB / RMB',
    ctrlSlots: 'Primary / Sidearm / Class Slot 3',
    ctrlSlotsKey: '1 / 2 / 3 (Wheel)',
    ctrlReloadInspect: 'Reload / Inspect',
    ctrlGrenade: 'Frag Grenade',
    ctrlGadget: 'Class Gadget (UBGL / Medbag / Mine / Ammo / Sensor)',
    ctrlSpot: 'Spot Enemy',
    ctrlStreaks: 'UAV / Airstrike / Exo-Armor',
    ctrlScorePause: 'Scoreboard / Pause',

    // Menu Footer
    btnResume: 'RESUME MATCH',
    btnStart: 'DEPLOY',
    btnStartNew: 'START NEW MATCH',
    btnStartHost: 'START ONLINE MATCH',
    btnRestartHost: 'RESTART MATCH (HOST)',
    btnWaitHost: 'WAITING FOR HOST...',
    backToHub: '← ALL GAMES',
    menuStatusNote: 'Esc — pause • Click screen to lock mouse',

    // Game Over Modal
    goVictory: 'VICTORY',
    goDefeat: 'DEFEAT',
    goWinBlue: 'OUTPOST KERNEL CAPTURED BY TEAM KERNEL!',
    goWinRed: 'OUTPOST KERNEL CAPTURED BY TEAM ROOT!',
    goSubtitle: 'Final Score — Kernel: {blue} • Root: {red}',
    goStatKills: 'Eliminations',
    goStatDeaths: 'Deaths',
    goStatScore: 'Battle Score',
    btnRematch: 'PLAY AGAIN',
    btnBackMenu: 'MAIN MENU',

    // Spawn & Weapon special labels
    hqBlueLabel: 'Kernel Base (HQ)',
    hqRedLabel: 'Root Beachhead (HQ)',
    wepBarrel: 'Barrel',
    wepAirstrike: 'Airstrike',
    wepUbgl: 'GP-25 40mm',
    wepFrag: 'F-1 Frag',
    wepMine: 'MON-50 Mine',
    playerFallback: 'Player',

    // Gameplay Toasts & Popups
    toastConquestStart: 'CONQUEST • Capture and hold sectors A–E!',
    toastTdmStart: 'TEAM DEATHMATCH • First team to 75 kills wins!',
    toastFreeroamStart: 'FREE ROAM • Explore the outpost and test weapons',
    toastPeerLeft: '{name} left the room',
    toastHostClosed: 'Host closed the room',
    toastPeerJoined: '{name} joined the room!',
    toastConnectedMatch: 'JOINED MATCH ({team})',
    toastBotsOn: 'Map bots: ENABLED',
    toastBotsOff: 'Map bots: DISABLED (exploration mode)',
    toastAllyUav: 'ALLY DEPLOYED UAV RADAR!',
    toastStreakUav: 'STREAK x3: UAV RADAR READY! [Key 4]',
    toastStreakAir: 'STREAK x5: AIRSTRIKE READY! Aim and press [5]',
    toastStreakArmor: 'STREAK x7: TUX EXO-ARMOR READY! [Key 6]',
    toastRevive: 'MEDIC • {name} revived!',
    toastUavLaunched: 'UAV ONLINE! All enemies revealed on radar for 22s',
    toastAirstrikeAim: 'Aim at terrain or a structure to call an Airstrike!',
    toastAirstrikeCalled: 'AIRSTRIKE INBOUND! Take cover!',
    toastArmorActivated: 'TUX EXO-ARMOR ACTIVATED (+100 ARMOR)!',
    toastFlagCapturedBlue: 'SECTOR {code} ({name}) CAPTURED BY TEAM KERNEL!',
    toastFlagCapturedRed: 'SECTOR {code} ({name}) CAPTURED BY TEAM ROOT!',
    popupHeadshot: '+{pts} HEADSHOT! ({name})',
    popupKill: '+{pts} ELIMINATION ({name})',
    popupUbgl: 'GP-25 • 40MM FIRED',
    popupRevive: '+100 REVIVE: {name}',
    popupMedbag: 'SQUAD MEDBAG (+25 HP)',
    popupMine: 'MINE PLANTED • +20 ARM',
    popupAmmobox: 'AMMO CRATE DEPLOYED',
    popupSensor: 'MOTION SENSOR ACTIVE (26m)',
    popupHealTeam: '+15 SQUAD HEAL',
    popupSupplyTeam: '+15 SQUAD RESUPPLY',
    popupSensorSpot: '+20 SENSOR: {count} SPOTTED',
    popupSpotEnemy: '+25 ENEMY SPOTTED ({name})',
    popupFlagCap: '+250 SECTOR {code} CAPTURED!',
    popupResupply: 'AMMO & HP RESUPPLIED',

    // Maps & Military Vehicles
    secMapSelect: 'BATTLEFIELD MAP',
    mapOutpostName: 'OUTPOST KERNEL',
    mapOutpostDesc: '260×260m • Alpine Outpost • Infantry',
    mapIronName: 'IRON ARC BASIN',
    mapIronDesc: '400×400m • Tanks, IFVs & Buggies',
    backdropMapIron: 'MAP: IRON ARC BASIN',
    backdropSubIron: 'ARMORED VEHICLE WARFARE • 400×400m • TANKS / IFV / BUGGIES',
    enterVehiclePrompt: '[F] ENTER {name}',
    enterEnemyVehiclePrompt: '[F] HIJACK {name} (ENEMY)',
    vehControlsHint: 'WASD Drive • Shift Boost • Space Sec./Handbrake • LMB Fire • RMB Optics • C Camera • F Exit',
    vehCamThird: 'C: 3RD PERSON',
    vehCamFirst: 'C: GUNNER VIEW',
    vehRepairing: 'REPAIRING ARMOR...',
    vehDrift: 'DRIFT',
    vehHandbrake: 'HANDBRAKE',
    vehReloading: 'RELOADING...',
    vehReady: 'READY',
    vehOpticsLabel: 'ARMOR OPTICS 2.5x FCS',
    vehOpticsHint: 'RMB: EXIT OPTICS • LMB: FIRE',
    wepTankCannon: '125mm Cannon',
    wepCoaxMg: '7.62mm Coax',
    wepIfvAutocannon: '30mm Autocannon',
    wepAtgm: 'SUDO-TOW ATGM',
    wepBuggyHmg: '.50cal HMG',
    wepVehicleRam: 'Roadkill',
    wepVehicleBlast: 'Vehicle Blast',
    popupVehicleDestroyed: '+300 VEHICLE DESTROYED! ({name})',
    popupVehicleHitRear: 'REAR ARMOR CRIT! (-{dmg})',
    popupVehicleRicochet: 'RICOCHET! USE RPG / C4 / MINES',
    popupVehicleRepair: '+15 VEHICLE REPAIR',
    popupVehicleHijacked: '+100 VEHICLE HIJACKED! ({name})',
    popupRoadkill: '+125 ROADKILL! ({name})',
    toastVehicleMapStart: 'IRON ARC BASIN • Armored vehicles ready at HQ [F — enter/exit]!',
    ctrlVehicleEnter: 'Enter / exit vehicle',
    ctrlVehicleCam: 'Vehicle camera (3rd / 1st person)',
    goWinBlueIron: 'IRON ARC BASIN CAPTURED BY TEAM KERNEL!',
    goWinRedIron: 'IRON ARC BASIN CAPTURED BY TEAM ROOT!',
    scoreboardTitleIron: 'IRON ARC BASIN — SCOREBOARD',
  },
} as const;

export type UiKey = keyof typeof UI_STRINGS.ru;

export function t(key: UiKey, params?: Record<string, string | number>, lang: Language = currentLanguage): string {
  let str: string = UI_STRINGS[lang][key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function getStanceLabel(stance: StanceId, lang: Language = currentLanguage): string {
  const map: Record<Language, Record<StanceId, string>> = {
    ru: { stand: 'СТОЯ', sprint: 'БЕГ', crouch: 'ПРИСЕД', slide: 'ПОДКАТ' },
    en: { stand: 'STAND', sprint: 'SPRINT', crouch: 'CROUCH', slide: 'SLIDE' },
  };
  return map[lang][stance];
}

export function getModeLabel(mode: GameMode, lang: Language = currentLanguage): string {
  return mode === 'conquest'
    ? t('modeConquest', undefined, lang)
    : mode === 'tdm'
      ? t('modeTdm', undefined, lang)
      : t('modeFreeroam', undefined, lang);
}

const FLAG_NAMES: Record<Language, Record<string, string>> = {
  ru: {
    flag_a: 'Ангар',
    flag_b: 'Радар',
    flag_c: 'Командный пункт',
    flag_d: 'Склад контейнеров',
    flag_e: 'Мост и блокпост',
    iron_a: 'Танковый завод',
    iron_b: 'Нефтебаза',
    iron_c: 'Железный мост',
    iron_d: 'Передовой редут',
    iron_e: 'Высота «Артиллерия»',
  },
  en: {
    flag_a: 'Hangar',
    flag_b: 'Radar',
    flag_c: 'Command Hub',
    flag_d: 'Cargo Yard',
    flag_e: 'Bridge Checkpoint',
    iron_a: 'Tank Foundry',
    iron_b: 'Fuel Refinery',
    iron_c: 'Iron Viaduct',
    iron_d: 'Southern Redoubt',
    iron_e: 'Artillery Ridge',
  },
};

export function getFlagName(flagId: string, fallback: string, lang: Language = currentLanguage): string {
  return FLAG_NAMES[lang][flagId] ?? fallback;
}

const ZONE_NAMES: Record<Language, Record<string, string>> = {
  ru: {
    hq_blue: 'БАЗА «ЯДРО» (ЮГ)',
    hq_red: 'ПЛАЦДАРМ «РУТ» (СЕВЕР)',
    flag_a: 'СЕКТОР A • АНГАР',
    flag_b: 'СЕКТОР B • РАДАР',
    flag_c: 'СЕКТОР C • КОМАНДНЫЙ ПУНКТ',
    flag_d: 'СЕКТОР D • СКЛАД КОНТЕЙНЕРОВ',
    flag_e: 'СЕКТОР E • МОСТ И БЛОКПОСТ',
    nw_ridge: 'СЕВЕРО-ЗАПАДНЫЙ ХРЕБЕТ',
    se_slope: 'ЮГО-ВОСТОЧНЫЙ СКЛОН',
    outpost: 'АВАНПОСТ «ЯДРО»',
    iron_hq_blue: 'БРОНЕБАЗА «ЯДРО» (ЮГ)',
    iron_hq_red: 'ТАНКОВЫЙ ПЛАЦДАРМ «РУТ» (СЕВЕР)',
    iron_flag_a: 'СЕКТОР A • ТАНКОВЫЙ ЗАВОД',
    iron_flag_b: 'СЕКТОР B • НЕФТЕБАЗА',
    iron_flag_c: 'СЕКТОР C • ЖЕЛЕЗНЫЙ МОСТ',
    iron_flag_d: 'СЕКТОР D • ПЕРЕДОВОЙ РЕДУТ',
    iron_flag_e: 'СЕКТОР E • ВЫСОТА «АРТИЛЛЕРИЯ»',
    iron_wadi: 'СУХОЙ КАНЬОН (ВАДИ)',
    iron_nw_mesa: 'СЕВЕРО-ЗАПАДНОЕ ПЛАТО',
    iron_se_dunes: 'ЮГО-ВОСТОЧНЫЕ ДЮНЫ',
    iron_basin: 'КАНЬОН «ЖЕЛЕЗНАЯ ДУГА»',
  },
  en: {
    hq_blue: 'KERNEL BASE (SOUTH)',
    hq_red: 'ROOT BEACHHEAD (NORTH)',
    flag_a: 'SECTOR A • HANGAR',
    flag_b: 'SECTOR B • RADAR',
    flag_c: 'SECTOR C • COMMAND HUB',
    flag_d: 'SECTOR D • CARGO YARD',
    flag_e: 'SECTOR E • BRIDGE CHECKPOINT',
    nw_ridge: 'NORTHWEST RIDGE',
    se_slope: 'SOUTHEAST SLOPE',
    outpost: 'OUTPOST KERNEL',
    iron_hq_blue: 'KERNEL ARMOR BASE (SOUTH)',
    iron_hq_red: 'ROOT ARMOR STAGING (NORTH)',
    iron_flag_a: 'SECTOR A • TANK FOUNDRY',
    iron_flag_b: 'SECTOR B • FUEL REFINERY',
    iron_flag_c: 'SECTOR C • IRON VIADUCT',
    iron_flag_d: 'SECTOR D • SOUTHERN REDOUBT',
    iron_flag_e: 'SECTOR E • ARTILLERY RIDGE',
    iron_wadi: 'CENTRAL DRY CANYON',
    iron_nw_mesa: 'NORTHWEST MESA',
    iron_se_dunes: 'SOUTHEAST DUNES',
    iron_basin: 'IRON ARC BASIN',
  },
};

export interface LocalizedVehicleText {
  name: string;
  shortName: string;
  primaryWeapon: string;
  secondaryWeapon: string | null;
}

const VEHICLE_TEXT: Record<Language, Record<VehicleType, LocalizedVehicleText>> = {
  ru: {
    tank: {
      name: 'Танк T-90M «TUX-90»',
      shortName: 'TUX-90M',
      primaryWeapon: '125мм 2А46М-5',
      secondaryWeapon: '7.62 ПКТМ',
    },
    ifv: {
      name: 'БТР-82А «BASH-80»',
      shortName: 'BASH-80',
      primaryWeapon: '30мм 2А72',
      secondaryWeapon: 'ПТУР «КОРНЕТ»',
    },
    buggy: {
      name: 'HMMWV «SUDO-4x4»',
      shortName: 'SUDO-4x4',
      primaryWeapon: '.50 M2HB HMG',
      secondaryWeapon: null,
    },
  },
  en: {
    tank: {
      name: 'MBT T-90M «TUX-90»',
      shortName: 'TUX-90M',
      primaryWeapon: '125mm 2A46M-5',
      secondaryWeapon: '7.62mm PKTM',
    },
    ifv: {
      name: 'IFV BTR-82A «BASH-80»',
      shortName: 'BASH-80',
      primaryWeapon: '30mm 2A72',
      secondaryWeapon: 'KORNET ATGM',
    },
    buggy: {
      name: 'HMMWV M1151 «SUDO-4x4»',
      shortName: 'SUDO-4x4',
      primaryWeapon: '.50cal M2HB',
      secondaryWeapon: null,
    },
  },
};

export function getVehicleText(type: VehicleType, lang: Language = currentLanguage): LocalizedVehicleText {
  return VEHICLE_TEXT[lang][type];
}

export function getMapTitle(mapId: MapId, lang: Language = currentLanguage): string {
  return mapId === 'iron_basin' ? t('mapIronName', undefined, lang) : t('mapOutpostName', undefined, lang);
}

export function getZoneLabel(zoneId: string, lang: Language = currentLanguage): string {
  return ZONE_NAMES[lang][zoneId] ?? ZONE_NAMES[lang].outpost;
}

export interface LocalizedWeaponText {
  roleLabel: string;
  traitSummary: string;
}

const WEAPON_TEXT_EN: Record<WeaponId, LocalizedWeaponText> = {
  ak_tux: {
    roleLabel: 'Assault Rifle',
    traitSummary: 'Heavy 5.45 punch • Iconic up-right recoil climb',
  },
  m4_root: {
    roleLabel: 'Tactical Carbine',
    traitSummary: 'High fire rate • Smooth laser-like recoil',
  },
  mpx_bash: {
    roleLabel: 'Submachine Gun',
    traitSummary: 'Integral suppressor • Stealthy close-quarters CQB',
  },
  p90_gnu: {
    roleLabel: 'Bullpup PDW',
    traitSummary: '950 RPM • 50 rds • Armor-piercing 5.7 • Accurate on the move',
  },
  spas_tux: {
    roleLabel: 'Combat Shotgun',
    traitSummary: 'Tight 9-pellet buckshot • Choked ADS pattern • CQB pump',
  },
  saiga_dev: {
    roleLabel: 'Semi-Auto Shotgun',
    traitSummary: 'Fast semi-auto 12ga • 8 pellets • Room breacher • 10-rd mag',
  },
  m249_krnl: {
    roleLabel: 'Light Machine Gun',
    traitSummary: 'Stabilizes in long bursts • Barrel heat glow • 75 rds',
  },
  pkm_sys: {
    roleLabel: 'Heavy Machine Gun',
    traitSummary: 'Heavy 7.62×54R • 50% armor pen • Sustained burst stability',
  },
  vss_ssh: {
    roleLabel: 'Suppressed DMR',
    traitSummary: 'Silent 9×39 • 65% armor pen • 2.4x optic • Auto/Semi',
  },
  awp_ice: {
    roleLabel: 'Sniper Rifle',
    traitSummary: '.338 Lapua Magnum • 85% armor pen • 60° bolt action',
  },
  p99_tux: {
    roleLabel: 'Tactical Pistol',
    traitSummary: 'Lightning-fast draw • Crisp double-taps',
  },
  deagle_rm: {
    roleLabel: 'Heavy .50 Pistol',
    traitSummary: '.50 AE hand cannon • 55% armor pen • Massive muzzle kick',
  },
};

export function getWeaponText(
  id: WeaponId,
  fallbackRole: string,
  fallbackTrait: string,
  lang: Language = currentLanguage
): LocalizedWeaponText {
  if (lang === 'en') return WEAPON_TEXT_EN[id];
  return { roleLabel: fallbackRole, traitSummary: fallbackTrait };
}

export interface LocalizedClassText {
  name: string;
  shortName: string;
  roleTag: string;
  description: string;
  gadgetName: string;
  gadgetShort: string;
  gadgetDescription: string;
  slot3Name: string;
  slot3Short: string;
  slot3Description: string;
  passiveName: string;
  passiveDescription: string;
}

const CLASS_TEXT_EN: Record<ClassId, LocalizedClassText> = {
  assault: {
    name: 'Assault',
    shortName: 'ASL',
    roleTag: 'Breacher • Shield',
    description: 'Frontline breacher with body armor (+25 ARM) and underbarrel grenade launcher.',
    gadgetName: '40mm Launcher',
    gadgetShort: 'GP-25',
    gadgetDescription: 'Fires an impact-detonating 40mm high-explosive grenade.',
    slot3Name: 'SHIELD-OS Riot Shield',
    slot3Short: 'SHIELD',
    slot3Description: 'Ballistic shield blocking 80–90% of frontal fire with a melee shield bash (LMB).',
    passiveName: 'Assault Armor',
    passiveDescription: '+25 starting armor and boosted max health (110 HP).',
  },
  medic: {
    name: 'Medic',
    shortName: 'MED',
    roleTag: 'Heal • Defib',
    description: 'Squad field medic: drops medical bags and revives fallen teammates.',
    gadgetName: 'Field Medbag',
    gadgetShort: 'MEDBAG',
    gadgetDescription: 'Drops a field medbag on the ground (heals the entire squad within 5.5m).',
    slot3Name: 'DEFIB-9 Defibrillator',
    slot3Short: 'DEFIB',
    slot3Description: 'LMB: revive ally or shock nearby enemy • RMB: ranged healing stim-dart (up to 24m).',
    passiveName: 'Field Medicine',
    passiveDescription: 'Health auto-regen starts 2x faster and heals 55% stronger.',
  },
  engineer: {
    name: 'Engineer',
    shortName: 'ENG',
    roleTag: 'CQB • RPG-7X',
    description: 'Close-quarters sapper: deploys proximity mines and fires the RPG-7X.',
    gadgetName: 'Mine + Armor Patch',
    gadgetShort: 'MINE',
    gadgetDescription: 'Plants an anti-personnel proximity mine and restores +20 armor.',
    slot3Name: 'RPG-7X Launcher',
    slot3Short: 'RPG-7X',
    slot3Description: 'Shoulder-fired rocket launcher delivering high-velocity explosive warheads (2 rockets).',
    passiveName: 'Sapper Mobility',
    passiveDescription: 'Top movement speed (+8%), fast reload (+20%), and 3 frag grenades.',
  },
  support: {
    name: 'Support',
    shortName: 'SUP',
    roleTag: 'LMG • C4',
    description: 'Heavy machine gunner with reinforced armor, ammo crates, and remote C4.',
    gadgetName: 'Ammo Crate',
    gadgetShort: 'AMMO',
    gadgetDescription: 'Drops a military ammo crate restoring ammo, grenades, slot 3 charges, and +15 armor nearby.',
    slot3Name: 'C4-SUDO Charges',
    slot3Short: 'C4',
    slot3Description: 'Sticky remote C4: LMB throws charges onto surfaces (up to 3), RMB detonates all!',
    passiveName: 'Heavy Stance',
    passiveDescription: '22% less weapon recoil, 125 HP, and +35 starting armor.',
  },
  recon: {
    name: 'Recon',
    shortName: 'RCN',
    roleTag: 'Sniper • Blade',
    description: 'Sniper and stealth flanker: motion sensor beacon + tactical blade & throwing knives.',
    gadgetName: 'Motion Sensor',
    gadgetShort: 'SENSOR',
    gadgetDescription: 'Deploys a motion beacon that automatically spots enemies within 26m for 24s!',
    slot3Name: 'TUX-BLADE & Knives',
    slot3Short: 'BLADE',
    slot3Description: '+18% sprint speed • LMB: fast melee slash (backstab OHK) • RMB: silent throwing knife (3x).',
    passiveName: 'Sniper Composure',
    passiveDescription: 'Hold breath in scope 2x longer and +5% maneuver speed.',
  },
};

export function getClassText(
  id: ClassId,
  ruSpec: LocalizedClassText,
  lang: Language = currentLanguage
): LocalizedClassText {
  return lang === 'en' ? CLASS_TEXT_EN[id] : ruSpec;
}

/**
 * Applies translations to all static DOM elements marked with `data-i18n` / `data-i18n-placeholder`.
 */
export function applyStaticTranslations(lang: Language = currentLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.title = t('pageTitle', undefined, lang);

  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n as UiKey | undefined;
    if (key && key in UI_STRINGS[lang]) {
      el.textContent = UI_STRINGS[lang][key];
    }
  });

  document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder as UiKey | undefined;
    if (key && key in UI_STRINGS[lang]) {
      el.placeholder = UI_STRINGS[lang][key];
    }
  });
}
