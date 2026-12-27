import type {
  ClassId,
  Difficulty,
  GameMode,
  GameSettings,
  HudSnapshot,
  Language,
  MapId,
  QualityPreset,
  ScoreboardRow,
  Team,
  WeaponId,
} from '../types';
import { CLASS_IDS, CLASSES, PRIMARY_WEAPON_IDS, WEAPONS } from '../config/weapons';
import {
  applyStaticTranslations,
  getClassText,
  getFlagName,
  getMapTitle,
  getModeLabel,
  getStanceLabel,
  getWeaponText,
  setLanguage,
  t,
} from '../i18n';
import type { MultiplayerLobbyState, WorldMarkerData } from '../game/gameEngine';
import { buildInviteUrl, normalizeRoomCode } from '../net/protocol';

/**
 * Smoothly fades non-hostile HUD world markers (flags, ally nameplates) when they overlap
 * the center aim reticle or while aiming down sights, keeping enemy spotted tags crisp.
 */
export function computeMarkerCenterOpacity(
  kind: WorldMarkerData['kind'],
  screenX: number,
  screenY: number,
  viewportW: number,
  viewportH: number,
  adsAlpha: number
): number {
  if (kind === 'spotted' || kind === 'c4' || kind === 'revive') {
    return kind === 'spotted' ? 0.96 : 0.92;
  }
  const dx = screenX - viewportW * 0.5;
  const dy = screenY - viewportH * 0.5;
  const distPx = Math.hypot(dx, dy);
  const fadeRadius = kind === 'flag' ? 140 : 110;
  const tDist = Math.max(0, Math.min(1, distPx / fadeRadius));
  const minCenter = adsAlpha > 0.35 ? 0.16 : 0.32;
  const baseOpacity = minCenter + (1 - minCenter) * (tDist * tDist);
  return adsAlpha > 0.35 && kind === 'flag' ? Math.min(baseOpacity, 0.72) : baseOpacity;
}

// Suppress only redundant friendly labels. Keep objectives, revives and
// spotted players, then prefer human teammates and nearer squad members.
export function declutterAllies(markers: WorldMarkerData[]): void {
  const priority = (m: WorldMarkerData) =>
    m.kind !== 'ally' ? 0 : m.label.startsWith('★') ? 1 : 2;
  markers.sort((a, b) => priority(a) - priority(b) || a.distance - b.distance);
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i];
    if (m.kind !== 'ally' || !m.visible) continue;
    for (let j = 0; j < i; j++) {
      const other = markers[j];
      if (!other.visible || Math.abs(m.screenY - other.screenY) > (other.kind === 'flag' ? 36 : 28)) continue;
      const separation = 16 + (m.label.length + other.label.length) * 3.4;
      if (Math.abs(m.screenX - other.screenX) < separation) {
        m.visible = false;
        break;
      }
    }
  }
}

export interface HudActions {
  onStartMatch: (settings: GameSettings) => void;
  onResumeMatch: () => void;
  onPauseFromUi: () => void;
  onBackToMenu: () => void;
  onSettingsChanged: (settings: GameSettings) => void;
  onDeployNow: () => void;
  onSelectSpawn: (spawnId: string) => void;
  getAvailableSpawns: () => Array<{ id: string; label: string }>;
  getSelectedSpawn: () => string;
  getScoreboard: () => ScoreboardRow[];
  onToggleFreeRoamBots: () => boolean;
  onFreeRoamResupply: () => void;
  onDeployMapClick: (px: number, py: number, canvasSize: number) => void;
  onHostRoom: (settings: GameSettings) => void;
  onJoinRoom: (code: string, settings: GameSettings) => void;
  onLeaveRoom: () => void;
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing DOM element #${id}`);
  return node as T;
}

export class HudController {
  private settings: GameSettings;
  private actions: HudActions;
  private matchStarted = false;
  private playerAlive = true;
  private respawnRemaining = 0;

  // DOM refs
  private hud = el<HTMLDivElement>('hud');
  private menuOverlay = el<HTMLDivElement>('menu-overlay');
  private gameoverOverlay = el<HTMLDivElement>('gameover-overlay');
  private scoreboard = el<HTMLDivElement>('scoreboard');
  private deathOverlay = el<HTMLDivElement>('death-overlay');
  private scopeOverlay = el<HTMLDivElement>('scope-overlay');
  private scopeRing = el<HTMLDivElement>('scope-ring');
  private scopeModelLabel = el<HTMLSpanElement>('scope-model-label');
  private scopeRangeEl = el<HTMLSpanElement>('scope-range');
  private scopeBreathEl = el<HTMLSpanElement>('scope-breath');
  private damageVignette = el<HTMLDivElement>('damage-vignette');
  private armorVignette = el<HTMLDivElement>('armor-vignette');
  private damageIndicator = el<HTMLDivElement>('damage-indicator');
  private worldMarkersRoot = el<HTMLDivElement>('world-markers');

  private scoreBlue = el<HTMLSpanElement>('score-blue');
  private scoreRed = el<HTMLSpanElement>('score-red');
  private barBlue = el<HTMLDivElement>('bar-blue');
  private barRed = el<HTMLDivElement>('bar-red');
  private flagsStrip = el<HTMLDivElement>('flags-strip');
  private hudModeLabel = el<HTMLSpanElement>('hud-mode-label');
  private hudNetBadge = el<HTMLSpanElement>('hud-net-badge');
  private perfFps = el<HTMLSpanElement>('perf-fps');
  private perfExtra = el<HTMLSpanElement>('perf-extra');
  private minimapZone = el<HTMLSpanElement>('minimap-zone');
  private uavBadge = el<HTMLSpanElement>('uav-badge');
  private killFeed = el<HTMLDivElement>('kill-feed');
  private crosshair = el<HTMLDivElement>('crosshair');
  private vehGunReticle = el<HTMLDivElement>('vehicle-gun-reticle');
  private hitmarker = el<HTMLDivElement>('hitmarker');

  private captureBanner = el<HTMLDivElement>('capture-banner');
  private captureFlagCode = el<HTMLSpanElement>('capture-flag-code');
  private captureFlagName = el<HTMLSpanElement>('capture-flag-name');
  private captureBarFill = el<HTMLDivElement>('capture-bar-fill');
  private captureStatusText = el<HTMLDivElement>('capture-status-text');

  private scorePopups = el<HTMLDivElement>('score-popups');
  private bannerToast = el<HTMLDivElement>('banner-toast');

  private hpValue = el<HTMLSpanElement>('hp-value');
  private hpFill = el<HTMLDivElement>('hp-fill');
  private armorPill = el<HTMLSpanElement>('armor-pill');
  private armorValue = el<HTMLSpanElement>('armor-value');
  private armorFill = el<HTMLDivElement>('armor-fill');
  private stanceLabel = el<HTMLSpanElement>('stance-label');
  private stimStatus = el<HTMLSpanElement>('stim-status');
  private revivePromptEl = el<HTMLDivElement>('revive-prompt');
  private vehiclePromptEl = el<HTMLDivElement>('vehicle-prompt');
  private weaponPanel = el<HTMLDivElement>('weapon-panel');
  private vehicleHud = el<HTMLDivElement>('vehicle-hud');
  private vehName = el<HTMLElement>('veh-name');
  private vehGear = el<HTMLSpanElement>('veh-gear');
  private vehSpeed = el<HTMLSpanElement>('veh-speed');
  private vehRpmFill = el<HTMLDivElement>('veh-rpm-fill');
  private vehHullIcon = el<HTMLDivElement>('veh-hull-icon');
  private vehDriftBadge = el<HTMLSpanElement>('veh-drift-badge');
  private vehHpFill = el<HTMLDivElement>('veh-hp-fill');
  private vehHpVal = el<HTMLElement>('veh-hp-val');
  private vehSlot1 = el<HTMLDivElement>('veh-slot-1');
  private vehSlot2 = el<HTMLDivElement>('veh-slot-2');
  private vehPrimaryName = el<HTMLElement>('veh-primary-name');
  private vehPrimaryAmmo = el<HTMLSpanElement>('veh-primary-ammo');
  private vehSecondaryName = el<HTMLElement>('veh-secondary-name');
  private vehSecondaryStatus = el<HTMLSpanElement>('veh-secondary-status');
  private vehReloadBar = el<HTMLDivElement>('veh-reload-bar');
  private vehReloadFill = el<HTMLDivElement>('veh-reload-fill');
  private vehCamMode = el<HTMLSpanElement>('veh-cam-mode');
  private vehRepairBadge = el<HTMLSpanElement>('veh-repair-badge');
  private vehOpticsOverlay = el<HTMLDivElement>('vehicle-optics-overlay');
  private vehOpticsRange = el<HTMLSpanElement>('veh-optics-range');
  private vehOpticsStatus = el<HTMLSpanElement>('veh-optics-status');
  private brandMapKicker = el<HTMLDivElement>('brand-map-kicker');
  private backdropMapTitle = el<HTMLSpanElement>('backdrop-map-title');
  private backdropMapSub = el<HTMLElement>('backdrop-map-sub');
  private deployMapTitle = el<HTMLHeadingElement>('deploy-map-title');
  private scoreboardTitle = el<HTMLHeadingElement>('scoreboard-title');
  private classBrief = el<HTMLDivElement>('class-brief');
  private streakValue = el<HTMLElement>('streak-value');

  private weaponName = el<HTMLSpanElement>('weapon-name');
  private slot1Name = el<HTMLElement>('slot1-name');
  private slot2Name = el<HTMLElement>('slot2-name');
  private slot3Name = el<HTMLElement>('slot3-name');
  private weaponControlsHint = el<HTMLDivElement>('weapon-controls-hint');
  private grenadeCount = el<HTMLSpanElement>('grenade-count');
  private ammoMag = el<HTMLSpanElement>('ammo-mag');
  private ammoReserve = el<HTMLSpanElement>('ammo-reserve');
  private reloadBar = el<HTMLDivElement>('reload-bar');
  private reloadFill = el<HTMLDivElement>('reload-fill');

  private freeroamBar = el<HTMLDivElement>('freeroam-bar');
  private btnFreeRoamBots = el<HTMLButtonElement>('btn-freeroam-bots');

  // Deploy Screen refs
  private deployMapCanvas = el<HTMLCanvasElement>('deploy-map-canvas');
  private deployScoreBlue = el<HTMLElement>('deploy-score-blue');
  private deployScoreRed = el<HTMLElement>('deploy-score-red');
  private deathKiller = el<HTMLDivElement>('death-killer');
  private respawnTimer = el<HTMLElement>('respawn-timer');
  private spawnPointsList = el<HTMLDivElement>('spawn-points-list');
  private deployClassBar = el<HTMLDivElement>('deploy-class-bar');
  private deployWeaponSelect = el<HTMLSelectElement>('deploy-weapon-select');
  private btnDeployNow = el<HTMLButtonElement>('btn-deploy-now');

  // Start / Pause Menu refs
  private menuWeaponSelect = el<HTMLSelectElement>('menu-weapon-select');
  private weaponBrief = el<HTMLDivElement>('weapon-brief');
  private optQualityQuick = el<HTMLSelectElement>('opt-quality-quick');
  private btnResume = el<HTMLButtonElement>('btn-resume');
  private btnStart = el<HTMLButtonElement>('btn-start');

  // Multiplayer Lobby refs
  private mpStatusPill = el<HTMLDivElement>('mp-status-pill');
  private mpPlayerName = el<HTMLInputElement>('mp-player-name');
  private mpBotsToggle = el<HTMLInputElement>('mp-bots-toggle');
  private mpOfflineBox = el<HTMLDivElement>('mp-offline-box');
  private mpRoomBox = el<HTMLDivElement>('mp-room-box');
  private mpJoinCode = el<HTMLInputElement>('mp-join-code');
  private mpRoomCode = el<HTMLElement>('mp-room-code');
  private mpRosterList = el<HTMLDivElement>('mp-roster-list');
  private mpClientWait = el<HTMLDivElement>('mp-client-wait');
  private btnMpCopy = el<HTMLButtonElement>('btn-mp-copy');
  private activeRoomCode: string | null = null;
  private activeNetRole: 'offline' | 'host' | 'client' = 'offline';
  private lastLobbyState: MultiplayerLobbyState | null = null;
  private lastMatchEndData: {
    winner: Team;
    playerWon: boolean;
    blueScore: number;
    redScore: number;
    playerStats: { kills: number; deaths: number; score: number };
  } | null = null;
  private switchTabFn: ((tab: string) => void) | null = null;

  private markerPool: Array<{
    root: HTMLDivElement;
    badge: HTMLDivElement;
    sub: HTMLDivElement;
    mode: 'none' | 'flag' | 'text';
  }> = [];
  private hitmarkerTimer = 0;
  private damageDirTimer = 0;
  private toastTimer = 0;
  private lastKillFeedSig = '';
  private lastSpawnListSig = '';
  private scoreboardVisible = false;
  private scoreboardRefreshAccum = 0;
  private activeMatchMode: GameMode;
  private activeMatchMapId: MapId;

  constructor(initialSettings: GameSettings, actions: HudActions) {
    this.settings = { ...initialSettings };
    this.activeMatchMode = initialSettings.mode;
    this.activeMatchMapId = initialSettings.mapId;
    this.actions = actions;
    setLanguage(this.settings.language);
    applyStaticTranslations(this.settings.language);
    this.buildSelectors();
    this.bindControls();
    this.syncMenuValues();
  }

  private getClassSymbol(sym: string): string {
    switch (sym) {
      case 'cross':
        return '✚';
      case 'gear':
        return '⚙';
      case 'shield':
        return '⛨';
      case 'crosshair':
        return '⌖';
      default:
        return '★';
    }
  }

  private populateWeaponOptions(select: HTMLSelectElement, classId: ClassId, allowAll: boolean): void {
    const allowed = allowAll ? PRIMARY_WEAPON_IDS : CLASSES[classId].allowedWeapons;
    select.innerHTML = '';
    for (const wid of allowed) {
      const w = WEAPONS[wid];
      const wText = getWeaponText(wid, w.roleLabel, w.traitSummary, this.settings.language);
      const opt = document.createElement('option');
      opt.value = wid;
      opt.textContent = `${w.name} (${wText.roleLabel})`;
      select.appendChild(opt);
    }
  }

  private buildSelectors(): void {
    const lang = this.settings.language;
    // Start Menu Classes (BF2 5-class roster with roles, HP/Armor & unique gadgets!)
    const clsRoot = el<HTMLDivElement>('class-selector');
    clsRoot.innerHTML = '';
    for (const id of CLASS_IDS) {
      const c = CLASSES[id];
      const ct = getClassText(id, c, lang);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'class-btn';
      btn.dataset.classId = id;
      btn.style.setProperty('--cls-accent', c.accentColor);
      const armorTag = c.startArmor > 0 ? `+${c.startArmor}` : '';
      btn.innerHTML = `<div class="cls-head"><span>${this.getClassSymbol(c.badgeSymbol)} ${ct.name}</span><span class="cls-hp">${c.maxHp}${armorTag} HP</span></div><div class="cls-role" style="color:${c.accentColor}">${ct.roleTag}</div>`;
      btn.addEventListener('click', () => this.selectClass(id));
      clsRoot.appendChild(btn);
    }

    // Deploy Screen Inline Class Pills
    this.deployClassBar.innerHTML = '';
    for (const id of CLASS_IDS) {
      const c = CLASSES[id];
      const ct = getClassText(id, c, lang);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bf-pill-btn';
      btn.dataset.classId = id;
      btn.textContent = `${this.getClassSymbol(c.badgeSymbol)} ${ct.shortName}`;
      btn.title = `${ct.name} • ${ct.roleTag}`;
      btn.addEventListener('click', () => this.selectClass(id));
      this.deployClassBar.appendChild(btn);
    }

    const allowAll = this.settings.mode === 'freeroam';
    this.populateWeaponOptions(this.menuWeaponSelect, this.settings.classId, allowAll);
    this.populateWeaponOptions(this.deployWeaponSelect, this.settings.classId, allowAll);
  }

  private selectLanguage(lang: Language): void {
    if (this.settings.language === lang) return;
    this.settings.language = lang;
    setLanguage(lang);
    applyStaticTranslations(lang);
    this.buildSelectors();
    this.syncMenuValues();
    this.lastSpawnListSig = '';
    this.actions.onSettingsChanged({ ...this.settings });
    if (this.lastLobbyState) {
      this.updateMultiplayerLobby(this.lastLobbyState);
    } else if (this.activeNetRole === 'offline') {
      this.btnStart.textContent = this.matchStarted ? t('btnStartNew') : t('btnStart');
    }
    if (this.lastMatchEndData && !this.gameoverOverlay.classList.contains('hidden')) {
      const d = this.lastMatchEndData;
      this.showMatchEnd(d.winner, d.playerWon, d.blueScore, d.redScore, d.playerStats);
    }
    if (this.scoreboardVisible) {
      this.renderScoreboard();
    }
  }

  private selectClass(id: ClassId): void {
    this.settings.classId = id;
    this.settings.primaryWeapon = CLASSES[id].defaultPrimary;
    this.syncMenuValues();
    this.actions.onSettingsChanged({ ...this.settings });
  }

  private selectWeapon(wid: WeaponId): void {
    this.settings.primaryWeapon = wid;
    this.syncMenuValues();
    this.actions.onSettingsChanged({ ...this.settings });
  }

  private bindControls(): void {
    // Instant RU / EN language switcher (Header toggle + Settings dropdown)
    document.querySelectorAll<HTMLButtonElement>('#lang-switcher .lang-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.lang as Language | undefined;
        if (lang === 'ru' || lang === 'en') this.selectLanguage(lang);
      });
    });
    const optLanguage = el<HTMLSelectElement>('opt-language');
    optLanguage.addEventListener('change', () => {
      const lang = optLanguage.value === 'en' ? 'en' : 'ru';
      this.selectLanguage(lang);
    });

    // Classic 4-tab switching (ИГРА / СЕТЕВАЯ / НАСТРОЙКИ / УПРАВЛЕНИЕ)
    const tabBtns = document.querySelectorAll<HTMLButtonElement>('#menu-tabs .bf-tab');
    const panes: Record<string, HTMLDivElement> = {
      play: el<HTMLDivElement>('tab-play'),
      multiplayer: el<HTMLDivElement>('tab-multiplayer'),
      settings: el<HTMLDivElement>('tab-settings'),
      controls: el<HTMLDivElement>('tab-controls'),
    };
    const activateTab = (target: string) => {
      tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === target));
      Object.entries(panes).forEach(([k, pane]) => pane.classList.toggle('hidden', k !== target));
    };
    this.switchTabFn = activateTab;
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => activateTab(btn.dataset.tab ?? 'play'));
    });

    // Multiplayer Lobby controls
    this.mpPlayerName.addEventListener('input', () => {
      this.settings.playerName = this.mpPlayerName.value;
      this.actions.onSettingsChanged({ ...this.settings });
    });

    document.querySelectorAll<HTMLButtonElement>('#mp-team-selector .mp-team-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.team as Team;
        if (!t) return;
        this.settings.playerTeam = t;
        this.syncMenuValues();
        this.actions.onSettingsChanged({ ...this.settings });
      });
    });

    this.mpBotsToggle.addEventListener('change', () => {
      this.settings.mpBotsEnabled = this.mpBotsToggle.checked;
      this.actions.onSettingsChanged({ ...this.settings });
    });

    el<HTMLButtonElement>('btn-mp-host').addEventListener('click', () => {
      this.actions.onHostRoom({ ...this.settings });
    });

    el<HTMLButtonElement>('btn-mp-join').addEventListener('click', () => {
      const code = normalizeRoomCode(this.mpJoinCode.value);
      this.mpJoinCode.value = code;
      this.actions.onJoinRoom(code, { ...this.settings });
    });

    el<HTMLButtonElement>('btn-mp-leave').addEventListener('click', () => {
      this.actions.onLeaveRoom();
    });

    this.btnMpCopy.addEventListener('click', () => {
      if (!this.activeRoomCode) return;
      const url = buildInviteUrl(this.activeRoomCode);
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(url);
      }
      this.btnMpCopy.textContent = t('mpCopiedBtn');
      setTimeout(() => {
        this.btnMpCopy.textContent = t('mpCopyBtn');
      }, 1800);
    });

    // Map selection
    document.querySelectorAll<HTMLButtonElement>('#map-selector .bf-map-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mapId = btn.dataset.map as MapId;
        if (mapId !== 'outpost_kernel' && mapId !== 'iron_basin') return;
        this.settings.mapId = mapId;
        this.syncMenuValues();
        this.actions.onSettingsChanged({ ...this.settings });
      });
    });

    // Mode selection
    document.querySelectorAll<HTMLButtonElement>('#mode-selector .bf-mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode as GameMode;
        if (!mode) return;
        this.settings.mode = mode;
        this.syncMenuValues();
        this.actions.onSettingsChanged({ ...this.settings });
      });
    });

    this.menuWeaponSelect.addEventListener('change', () => {
      this.selectWeapon(this.menuWeaponSelect.value as WeaponId);
    });
    this.deployWeaponSelect.addEventListener('change', () => {
      this.selectWeapon(this.deployWeaponSelect.value as WeaponId);
    });

    // Synced Graphics preset dropdown (Quick Play tab + Settings tab)
    const onQualityChange = (val: string) => {
      this.settings.quality = val as QualityPreset;
      this.syncMenuValues();
      this.actions.onSettingsChanged({ ...this.settings });
    };
    this.optQualityQuick.addEventListener('change', () => onQualityChange(this.optQualityQuick.value));
    const optQuality = el<HTMLSelectElement>('opt-quality');
    optQuality.addEventListener('change', () => onQualityChange(optQuality.value));

    // Preview the value while dragging and resize GPU targets only on commit.
    const scale = el<HTMLInputElement>('opt-scale');
    scale.addEventListener('input', () => {
      el<HTMLElement>('val-scale').textContent = scale.value + '%';
    });
    scale.addEventListener('change', () => {
      this.settings.renderScale = Number(scale.value);
      this.actions.onSettingsChanged({ ...this.settings });
    });

    const optDiff = el<HTMLSelectElement>('opt-difficulty');
    optDiff.addEventListener('change', () => {
      this.settings.difficulty = optDiff.value as Difficulty;
      this.actions.onSettingsChanged({ ...this.settings });
    });

    const optTeam = el<HTMLInputElement>('opt-teamsize');
    optTeam.addEventListener('input', () => {
      this.settings.teamSize = Number(optTeam.value);
      this.syncMenuValues();
      this.actions.onSettingsChanged({ ...this.settings });
    });

    const optSens = el<HTMLInputElement>('opt-sens');
    optSens.addEventListener('input', () => {
      this.settings.sensitivity = Number(optSens.value);
      this.syncMenuValues();
      this.actions.onSettingsChanged({ ...this.settings });
    });

    const optFov = el<HTMLInputElement>('opt-fov');
    optFov.addEventListener('input', () => {
      this.settings.fov = Number(optFov.value);
      this.syncMenuValues();
      this.actions.onSettingsChanged({ ...this.settings });
    });

    const optVol = el<HTMLInputElement>('opt-vol');
    optVol.addEventListener('input', () => {
      this.settings.volume = Number(optVol.value) / 100;
      this.syncMenuValues();
      this.actions.onSettingsChanged({ ...this.settings });
    });

    const optTel = el<HTMLInputElement>('opt-telemetry');
    optTel.addEventListener('change', () => {
      this.settings.showTelemetry = optTel.checked;
      this.actions.onSettingsChanged({ ...this.settings });
    });

    // Main Start / Resume / Deploy actions
    this.btnStart.addEventListener('click', () => {
      this.matchStarted = true;
      this.hideAllModals();
      this.hud.classList.remove('hidden');
      this.actions.onStartMatch({ ...this.settings });
    });

    this.btnResume.addEventListener('click', () => {
      this.hideAllModals();
      this.hud.classList.remove('hidden');
      this.actions.onResumeMatch();
    });

    this.btnDeployNow.addEventListener('click', () => {
      this.actions.onDeployNow();
    });

    // Click directly on the Battlefield Deploy Map to choose spawn flag!
    this.deployMapCanvas.addEventListener('click', (e) => {
      const rect = this.deployMapCanvas.getBoundingClientRect();
      const scaleX = this.deployMapCanvas.width / Math.max(1, rect.width);
      const scaleY = this.deployMapCanvas.height / Math.max(1, rect.height);
      const px = (e.clientX - rect.left) * scaleX;
      const py = (e.clientY - rect.top) * scaleY;
      this.actions.onDeployMapClick(px, py, this.deployMapCanvas.width);
      this.lastSpawnListSig = '';
    });

    el<HTMLButtonElement>('btn-change-class-dead').addEventListener('click', () => {
      this.actions.onPauseFromUi();
      this.showPauseMenu();
    });

    el<HTMLButtonElement>('btn-rematch').addEventListener('click', () => {
      if (this.activeNetRole === 'client') return;
      this.hideAllModals();
      this.hud.classList.remove('hidden');
      this.actions.onStartMatch({ ...this.settings });
    });

    el<HTMLButtonElement>('btn-back-menu').addEventListener('click', () => {
      this.gameoverOverlay.classList.add('hidden');
      this.hud.classList.add('hidden');
      this.matchStarted = false;
      this.actions.onBackToMenu();
      this.showMainMenu();
    });

    // Free Roam toolbar buttons (blur after click so Space jump never re-clicks them)
    this.btnFreeRoamBots.addEventListener('click', () => {
      const enabled = this.actions.onToggleFreeRoamBots();
      this.btnFreeRoamBots.textContent = enabled ? t('freeroamBotsOn') : t('freeroamBotsOff');
      this.btnFreeRoamBots.blur();
    });

    const btnFreeroamLoadout = el<HTMLButtonElement>('btn-freeroam-loadout');
    btnFreeroamLoadout.addEventListener('click', () => {
      btnFreeroamLoadout.blur();
      this.actions.onPauseFromUi();
      this.showPauseMenu();
    });

    const btnFreeroamHeal = el<HTMLButtonElement>('btn-freeroam-heal');
    btnFreeroamHeal.addEventListener('click', () => {
      btnFreeroamHeal.blur();
      this.actions.onFreeRoamResupply();
    });

    // Keyboard shortcuts: Tab (Scoreboard) + Space (Instant Deploy on respawn screen!)
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' && this.matchStarted && this.menuOverlay.classList.contains('hidden')) {
        e.preventDefault();
        this.scoreboardVisible = true;
        this.renderScoreboard();
        this.scoreboard.classList.remove('hidden');
      } else if (
        e.code === 'Space' &&
        this.matchStarted &&
        !this.playerAlive &&
        this.respawnRemaining <= 0 &&
        this.menuOverlay.classList.contains('hidden')
      ) {
        const tag = document.activeElement?.tagName;
        if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        e.preventDefault();
        this.actions.onDeployNow();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Tab') {
        this.scoreboardVisible = false;
        this.scoreboard.classList.add('hidden');
      }
    });
    window.addEventListener('blur', () => {
      this.scoreboardVisible = false;
      this.scoreboard.classList.add('hidden');
    });
  }

  private syncMenuValues(): void {
    const lang = this.settings.language;
    document.querySelectorAll<HTMLButtonElement>('#lang-switcher .lang-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.lang === lang);
    });
    el<HTMLSelectElement>('opt-language').value = lang;

    document.querySelectorAll<HTMLButtonElement>('#map-selector .bf-map-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.map === this.settings.mapId);
    });
    this.syncMapLabels(this.settings.mapId);

    document.querySelectorAll<HTMLButtonElement>('#mode-selector .bf-mode-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === this.settings.mode);
    });
    document.querySelectorAll<HTMLButtonElement>('#class-selector .class-btn').forEach((b) => {
      b.classList.toggle('active', (b.dataset.classId as ClassId) === this.settings.classId);
    });
    document.querySelectorAll<HTMLButtonElement>('#deploy-class-bar .bf-pill-btn').forEach((b) => {
      b.classList.toggle('active', (b.dataset.classId as ClassId) === this.settings.classId);
    });

    const cls = CLASSES[this.settings.classId];
    const clsText = getClassText(this.settings.classId, cls, lang);
    const allowAllMenu = this.settings.mode === 'freeroam';
    const allowAllDeploy = this.matchStarted ? this.activeMatchMode === 'freeroam' : allowAllMenu;
    if (!allowAllMenu && !cls.allowedWeapons.includes(this.settings.primaryWeapon)) {
      this.settings.primaryWeapon = cls.defaultPrimary;
    }
    this.populateWeaponOptions(this.menuWeaponSelect, this.settings.classId, allowAllMenu);
    this.populateWeaponOptions(this.deployWeaponSelect, this.settings.classId, allowAllDeploy);

    this.menuWeaponSelect.value = this.settings.primaryWeapon;
    const validDeployWeapon =
      allowAllDeploy || cls.allowedWeapons.includes(this.settings.primaryWeapon)
        ? this.settings.primaryWeapon
        : cls.defaultPrimary;
    this.deployWeaponSelect.value = validDeployWeapon;
    const w = WEAPONS[this.settings.primaryWeapon];
    const wText = getWeaponText(w.id, w.roleLabel, w.traitSummary, lang);
    this.weaponBrief.textContent = `${w.name} • ${w.magSize}/${w.reserveAmmo} ${t('unitAmmo', undefined, lang)} • ${wText.traitSummary}`;
    this.classBrief.style.borderLeftColor = cls.accentColor;
    this.classBrief.innerHTML = `<strong>${t('slot3MenuTag', undefined, lang)} ${clsText.slot3Name}:</strong> ${clsText.slot3Description}<br/><strong>${t('gadgetMenuTag', undefined, lang)} ${clsText.gadgetName}:</strong> ${clsText.gadgetDescription}<br/><strong>${t('perkLabel', undefined, lang)} «${clsText.passiveName}»:</strong> ${clsText.passiveDescription}`;

    this.optQualityQuick.value = this.settings.quality;
    el<HTMLInputElement>('opt-scale').value = String(this.settings.renderScale ?? 100);
    el<HTMLElement>('val-scale').textContent = (this.settings.renderScale ?? 100) + '%';
    this.mpPlayerName.value = this.settings.playerName;
    this.mpBotsToggle.checked = this.settings.mpBotsEnabled;
    document.querySelectorAll<HTMLButtonElement>('#mp-team-selector .mp-team-btn').forEach((b) => {
      b.classList.toggle('active', (b.dataset.team as Team) === this.settings.playerTeam);
    });
    el<HTMLSelectElement>('opt-quality').value = this.settings.quality;
    el<HTMLSelectElement>('opt-difficulty').value = this.settings.difficulty;
    el<HTMLInputElement>('opt-teamsize').value = String(this.settings.teamSize);
    const tsWrap = el<HTMLElement>('val-teamsize-wrap');
    if (this.settings.teamSize === 0) {
      tsWrap.textContent = t('setTeamSizeZero', undefined, lang);
    } else {
      tsWrap.textContent = `${this.settings.teamSize}v${this.settings.teamSize}`;
    }
    el<HTMLInputElement>('opt-sens').value = String(this.settings.sensitivity);
    el<HTMLElement>('val-sens').textContent = this.settings.sensitivity.toFixed(1);
    el<HTMLInputElement>('opt-fov').value = String(this.settings.fov);
    el<HTMLElement>('val-fov').textContent = `${this.settings.fov}°`;
    el<HTMLInputElement>('opt-vol').value = String(Math.round(this.settings.volume * 100));
    el<HTMLElement>('val-vol').textContent = `${Math.round(this.settings.volume * 100)}%`;
    el<HTMLInputElement>('opt-telemetry').checked = this.settings.showTelemetry;
  }

  private syncMapLabels(mapId: MapId): void {
    const lang = this.settings.language;
    const isIron = mapId === 'iron_basin';
    const title = getMapTitle(mapId, lang);
    this.brandMapKicker.textContent = title;
    this.deployMapTitle.textContent = title;
    this.scoreboardTitle.textContent = isIron ? t('scoreboardTitleIron', undefined, lang) : t('scoreboardTitle', undefined, lang);
    this.backdropMapTitle.textContent = isIron ? t('backdropMapIron', undefined, lang) : t('backdropMap', undefined, lang);
    this.backdropMapSub.textContent = isIron ? t('backdropSubIron', undefined, lang) : t('backdropSub', undefined, lang);
  }

  private hideAllModals(): void {
    this.menuOverlay.classList.add('hidden');
    this.gameoverOverlay.classList.add('hidden');
    this.scoreboard.classList.add('hidden');
  }

  prefillInviteCode(code: string): void {
    this.mpJoinCode.value = normalizeRoomCode(code);
    if (this.switchTabFn) this.switchTabFn('multiplayer');
    this.mpStatusPill.textContent = t('mpInviteReady', { code });
    this.mpStatusPill.classList.remove('error');
  }

  exitRoomUI(): void {
    this.matchStarted = false;
    this.hideAllModals();
    this.hud.classList.add('hidden');
    this.deathOverlay.classList.add('hidden');
    this.scopeOverlay.classList.add('hidden');
    this.vehOpticsOverlay.classList.add('hidden');
    this.showMainMenu();
  }

  enterActiveMatchUI(): void {
    this.matchStarted = true;
    this.hideAllModals();
    this.hud.classList.remove('hidden');
  }

  updateMultiplayerLobby(lobby: MultiplayerLobbyState): void {
    this.lastLobbyState = lobby;
    this.activeRoomCode = lobby.roomCode;
    this.activeNetRole = lobby.role;
    this.mpStatusPill.textContent =
      lobby.role === 'client' && lobby.pingMs > 0
        ? `${lobby.status} • ${lobby.pingMs} ${t('unitMs')}`
        : lobby.status;
    this.mpStatusPill.classList.toggle('error', lobby.isError);

    const online = lobby.role !== 'offline';
    this.mpOfflineBox.classList.toggle('hidden', online);
    this.mpRoomBox.classList.toggle('hidden', !online);
    this.mpRoomCode.textContent = lobby.roomCode ?? '----';
    this.mpClientWait.classList.toggle('hidden', lobby.role !== 'client');

    // Update main Start button & lock map/mode buttons for P2P clients
    const isClient = lobby.role === 'client';
    document.querySelectorAll<HTMLButtonElement>('#map-selector .bf-map-btn, #mode-selector .bf-mode-btn').forEach((b) => {
      b.disabled = isClient;
    });
    if (isClient) {
      this.btnStart.disabled = true;
      this.btnStart.textContent = t('btnWaitHost');
    } else if (lobby.role === 'host') {
      this.btnStart.disabled = false;
      this.btnStart.textContent = lobby.matchRunning ? t('btnRestartHost') : t('btnStartHost');
    } else {
      this.btnStart.disabled = false;
      this.btnStart.textContent = this.matchStarted ? t('btnStartNew') : t('btnStart');
    }

    // Render live lobby roster (safe textContent construction against XSS!)
    this.mpRosterList.innerHTML = '';
    for (const p of lobby.roster) {
      const row = document.createElement('div');
      row.className = p.team === 'red' ? 'mp-roster-row red' : 'mp-roster-row';
      const roleTag = p.isHost ? t('mpRoleHost') : t('mpRolePlayer');
      const teamLabel = p.team === 'blue' ? t('teamBlue') : t('teamRed');
      const clsShort = CLASSES[p.classId] ? getClassText(p.classId, CLASSES[p.classId]).shortName : 'ASL';
      const nameEl = document.createElement('strong');
      nameEl.textContent = p.name;
      const metaEl = document.createElement('span');
      metaEl.className = 'mp-roster-meta';
      metaEl.textContent = `${teamLabel} • ${clsShort} • ${roleTag}`;
      row.append(nameEl, metaEl);
      this.mpRosterList.appendChild(row);
    }
  }

  showMainMenu(): void {
    this.btnResume.classList.add('hidden');
    this.btnStart.className = 'bf-btn primary full';
    if (this.activeNetRole === 'offline') {
      this.btnStart.disabled = false;
      this.btnStart.textContent = t('btnStart');
    }
    this.menuOverlay.classList.remove('hidden');
    this.syncMenuValues();
  }

  showPauseMenu(): void {
    this.btnResume.classList.remove('hidden');
    this.btnStart.className = 'bf-btn ghost full';
    if (this.activeNetRole === 'offline') {
      this.btnStart.disabled = false;
      this.btnStart.textContent = t('btnStartNew');
    }
    this.menuOverlay.classList.remove('hidden');
    this.syncMenuValues();
  }

  showMatchEnd(
    winner: Team,
    playerWon: boolean,
    blueScore: number,
    redScore: number,
    playerStats: { kills: number; deaths: number; score: number }
  ): void {
    this.lastMatchEndData = { winner, playerWon, blueScore, redScore, playerStats };
    this.hud.classList.add('hidden');
    this.scopeOverlay.classList.add('hidden');
    const badge = el<HTMLDivElement>('gameover-badge');
    badge.textContent = playerWon ? t('goVictory') : t('goDefeat');
    badge.classList.toggle('defeat', !playerWon);
    const isIron = this.activeMatchMapId === 'iron_basin';
    el<HTMLHeadingElement>('gameover-title').textContent =
      winner === 'blue'
        ? isIron
          ? t('goWinBlueIron')
          : t('goWinBlue')
        : isIron
          ? t('goWinRedIron')
          : t('goWinRed');
    el<HTMLParagraphElement>('gameover-subtitle').textContent = t('goSubtitle', {
      blue: blueScore,
      red: redScore,
    });
    el<HTMLDivElement>('gameover-stats').innerHTML = `
      <div class="go-stat"><span>${t('goStatKills')}</span><strong>${playerStats.kills}</strong></div>
      <div class="go-stat"><span>${t('goStatDeaths')}</span><strong>${playerStats.deaths}</strong></div>
      <div class="go-stat"><span>${t('goStatScore')}</span><strong>${playerStats.score}</strong></div>
    `;
    const btnRematch = el<HTMLButtonElement>('btn-rematch');
    if (this.activeNetRole === 'client') {
      btnRematch.disabled = true;
      btnRematch.textContent = t('btnWaitHost');
    } else {
      btnRematch.disabled = false;
      btnRematch.textContent = t('btnRematch');
    }
    this.gameoverOverlay.classList.remove('hidden');
  }

  triggerHitmarker(headshot: boolean, kill: boolean): void {
    this.hitmarker.classList.remove('hidden', 'headshot', 'kill');
    if (headshot) this.hitmarker.classList.add('headshot');
    if (kill) this.hitmarker.classList.add('kill');
    clearTimeout(this.hitmarkerTimer);
    this.hitmarkerTimer = window.setTimeout(() => {
      this.hitmarker.classList.add('hidden');
    }, kill ? 190 : 120);
  }

  triggerDamageDirection(angleRad: number): void {
    this.damageIndicator.classList.remove('hidden');
    this.damageIndicator.style.transform = `rotate(${angleRad}rad)`;
    clearTimeout(this.damageDirTimer);
    this.damageDirTimer = window.setTimeout(() => {
      this.damageIndicator.classList.add('hidden');
    }, 450);
  }

  pushScorePopup(text: string, highlight = false): void {
    const div = document.createElement('div');
    div.className = highlight ? 'score-pop highlight' : 'score-pop';
    div.textContent = text;
    this.scorePopups.appendChild(div);
    setTimeout(() => div.remove(), 1650);
  }

  showBannerToast(text: string, tone: 'info' | 'blue' | 'red' | 'gold' = 'blue'): void {
    this.bannerToast.textContent = text;
    this.bannerToast.className = tone;
    this.bannerToast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.bannerToast.classList.add('hidden');
    }, 3400);
  }

  updateHud(snap: HudSnapshot, markers: WorldMarkerData[]): void {
    this.playerAlive = snap.playerAlive;
    this.respawnRemaining = snap.respawnRemaining;
    this.activeMatchMode = snap.mode;
    if (snap.mapId && snap.mapId !== this.activeMatchMapId) {
      this.activeMatchMapId = snap.mapId;
      this.syncMapLabels(snap.mapId);
    }

    // Score & mode
    this.scoreBlue.textContent = String(snap.blueScore);
    this.scoreRed.textContent = String(snap.redScore);
    const bluePct = Math.max(0, Math.min(100, (snap.blueScore / Math.max(1, snap.maxScore)) * 100));
    const redPct = Math.max(0, Math.min(100, (snap.redScore / Math.max(1, snap.maxScore)) * 100));
    this.barBlue.style.width = `${bluePct}%`;
    this.barRed.style.width = `${redPct}%`;

    this.hudModeLabel.textContent = getModeLabel(snap.mode);
    if (snap.netRole !== 'offline' && snap.roomCode) {
      this.hudNetBadge.classList.remove('hidden');
      this.hudNetBadge.textContent =
        snap.netRole === 'host'
          ? t('mpHudHost', { code: snap.roomCode, count: snap.onlineCount })
          : t('mpHudClient', { code: snap.roomCode, ping: snap.pingMs });
    } else {
      this.hudNetBadge.classList.add('hidden');
    }
    this.perfFps.textContent = `${snap.fps} FPS`;
    if (snap.showTelemetry) {
      this.perfExtra.classList.remove('hidden');
      this.perfExtra.textContent = `P95 ${snap.frameP95Ms?.toFixed(1)} ms • DC: ${snap.drawCalls} • TRIS: ${(snap.triangles / 1000).toFixed(1)}k`;
    } else {
      this.perfExtra.classList.add('hidden');
    }

    // Flags strip (A-E)
    if (snap.mode === 'conquest' || snap.mode === 'freeroam') {
      if (this.flagsStrip.children.length !== snap.flags.length) {
        this.flagsStrip.innerHTML = '';
        for (const f of snap.flags) {
          const pill = document.createElement('div');
          pill.className = 'flag-pill';
          pill.textContent = f.code;
          this.flagsStrip.appendChild(pill);
        }
      }
      snap.flags.forEach((f, i) => {
        const pill = this.flagsStrip.children[i] as HTMLDivElement;
        pill.className = `flag-pill ${f.contested ? 'contested' : f.owner ?? ''}`;
      });
    } else {
      this.flagsStrip.innerHTML = '';
    }

    // Minimap zone & UAV badge
    this.minimapZone.textContent = snap.zoneName;
    if (snap.uavActiveTime > 0) {
      this.uavBadge.classList.remove('hidden');
      this.uavBadge.textContent = t('uavTimer', { sec: snap.uavActiveTime });
    } else {
      this.uavBadge.classList.add('hidden');
    }

    // Active capture point progress banner
    if (snap.activeCapture) {
      const f = snap.activeCapture;
      this.captureBanner.classList.remove('hidden');
      this.captureFlagCode.textContent = f.code;
      this.captureFlagName.textContent = getFlagName(f.id, f.name).toUpperCase();
      const pct = Math.abs(f.progress) * 100;
      this.captureBarFill.style.width = `${pct}%`;
      this.captureBarFill.style.background = f.contested
        ? '#facc15'
        : f.progress >= 0
          ? '#22b8ff'
          : '#ff4757';
      this.captureStatusText.textContent = f.contested
        ? t('captureContested', { blue: f.blueCount, red: f.redCount })
        : f.owner === snap.playerTeam && Math.abs(f.progress) >= 0.99
          ? t('captureSecured')
          : f.capturingTeam === snap.playerTeam
            ? t('captureCapturing')
            : t('captureNeutralizing');
    } else {
      this.captureBanner.classList.add('hidden');
    }

    // Vitals & vignettes
    this.hpValue.textContent = String(snap.hp);
    const hpPct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
    this.hpFill.style.width = `${hpPct}%`;
    this.hpFill.style.background =
      hpPct < 30 ? '#ff4757' : hpPct < 60 ? '#f59e0b' : 'linear-gradient(90deg, #10b981, #34d399)';

    const lowHpOpacity = snap.playerAlive && snap.hp < 45 ? ((45 - snap.hp) / 45) * 0.85 : 0;
    this.damageVignette.style.opacity = lowHpOpacity.toFixed(2);
    this.armorVignette.style.opacity = snap.armor > 0 && snap.playerAlive ? '0.65' : '0';

    if (snap.armor > 0) {
      this.armorPill.classList.remove('hidden');
      this.armorValue.textContent = String(snap.armor);
      this.armorFill.style.width = `${Math.min(100, snap.armor)}%`;
    } else {
      this.armorPill.classList.add('hidden');
      this.armorFill.style.width = '0%';
    }

    this.stanceLabel.textContent = getStanceLabel(snap.stance);
    this.stimStatus.textContent = snap.gadgetReady
      ? t('gadgetReady', { name: snap.gadgetName })
      : t('gadgetCooldown', { name: snap.gadgetName, sec: snap.gadgetCooldown });
    this.stimStatus.style.color = snap.gadgetReady ? snap.gadgetAccent : '#94a3b8';

    if (snap.revivePrompt && snap.playerAlive) {
      this.revivePromptEl.textContent = snap.revivePrompt;
      this.revivePromptEl.classList.remove('hidden');
    } else {
      this.revivePromptEl.classList.add('hidden');
    }

    if (snap.enterVehiclePrompt && snap.playerAlive && !snap.vehicle) {
      this.vehiclePromptEl.textContent = snap.enterVehiclePrompt;
      this.vehiclePromptEl.classList.remove('hidden');
    } else {
      this.vehiclePromptEl.classList.add('hidden');
    }

    // Military Vehicle HUD vs Infantry Weapon Panel
    if (snap.vehicle && snap.playerAlive) {
      const v = snap.vehicle;
      this.weaponPanel.classList.add('hidden');
      this.vehicleHud.classList.remove('hidden');
      this.vehName.textContent = v.name;
      this.vehGear.textContent = v.gearLabel;
      this.vehSpeed.textContent = `${v.speedKmh} KM/H`;
      this.vehRpmFill.style.width = `${Math.round(Math.max(0.08, Math.min(1, v.rpmRatio)) * 100)}%`;
      // Rotate hull silhouette relative to turret pointing straight up!
      this.vehHullIcon.style.transform = `rotate(${(-v.turretRelYaw).toFixed(3)}rad)`;
      if (v.handbrake) {
        this.vehDriftBadge.textContent = t('vehHandbrake');
        this.vehDriftBadge.classList.remove('hidden');
      } else if (v.drifting) {
        this.vehDriftBadge.textContent = t('vehDrift');
        this.vehDriftBadge.classList.remove('hidden');
      } else {
        this.vehDriftBadge.classList.add('hidden');
      }
      const vPct = Math.max(0, Math.min(100, (v.hp / Math.max(1, v.maxHp)) * 100));
      this.vehHpFill.style.width = `${vPct}%`;
      this.vehHpFill.style.background =
        vPct < 25 ? '#ff4757' : vPct < 55 ? '#f59e0b' : 'linear-gradient(90deg, #10b981, #34d399)';
      this.vehHpVal.textContent = `${v.hp}/${v.maxHp}`;

      this.vehPrimaryName.textContent = v.primaryName;
      this.vehPrimaryAmmo.textContent = v.primaryReloading
        ? t('vehReloading')
        : `${v.primaryAmmo}/${v.primaryMaxAmmo}`;
      this.vehSlot1.classList.toggle('active', v.weaponSlot === 'primary');

      if (v.secondaryName) {
        this.vehSlot2.classList.remove('hidden');
        this.vehSecondaryName.textContent = v.secondaryName;
        this.vehSecondaryStatus.textContent =
          v.secondaryCooldown > 0.15 ? `${v.secondaryCooldown.toFixed(1)}${t('unitSec')}` : t('vehReady');
        this.vehSlot2.classList.toggle('active', v.weaponSlot === 'secondary');
      } else {
        this.vehSlot2.classList.add('hidden');
      }

      if (v.primaryReloading) {
        this.vehReloadBar.classList.remove('hidden');
        this.vehReloadFill.style.width = `${Math.round(v.primaryReloadProgress * 100)}%`;
      } else {
        this.vehReloadBar.classList.add('hidden');
      }

      this.vehCamMode.textContent = v.cameraMode === 'third' ? t('vehCamThird') : t('vehCamFirst');
      this.vehRepairBadge.classList.toggle('hidden', !v.repairing);

      // 3rd-Person Projected Gun-Barrel Aim Circle (shows live turret convergence vs camera crosshair!)
      if (v.gunReticleVisible && !v.opticsActive && v.cameraMode === 'third') {
        this.vehGunReticle.classList.remove('hidden');
        this.vehGunReticle.classList.toggle('aligned', v.gunAligned);
        this.vehGunReticle.style.transform = `translate3d(${v.gunReticleX.toFixed(1)}px, ${v.gunReticleY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      } else {
        this.vehGunReticle.classList.add('hidden');
      }

      // Armored Gunner Optics Overlay (2.5x FCS)
      this.vehOpticsOverlay.classList.toggle('hidden', !v.opticsActive);
      if (v.opticsActive) {
        this.vehOpticsRange.textContent =
          v.opticsRange !== null ? `RNG ${v.opticsRange}${t('unitMeter')}` : 'RNG ---';
        this.vehOpticsStatus.textContent = v.primaryReloading
          ? `${t('vehReloading')} ${Math.round(v.primaryReloadProgress * 100)}%`
          : `${v.primaryName} • ${t('vehReady')}`;
      }
    } else {
      this.weaponPanel.classList.remove('hidden');
      this.vehicleHud.classList.add('hidden');
      this.vehOpticsOverlay.classList.add('hidden');
      this.vehGunReticle.classList.add('hidden');
    }

    // Killstreak slots
    this.streakValue.textContent = String(snap.streak);
    document.querySelectorAll<HTMLDivElement>('#streak-panel .streak-slot').forEach((slot) => {
      const k = slot.dataset.streak;
      const ready =
        (k === 'uav' && snap.uavReady) ||
        (k === 'airstrike' && snap.airstrikeReady) ||
        (k === 'armor' && snap.armorReady);
      slot.classList.toggle('ready', ready);
    });

    // 3-Slot Weapon & Unique Class Slot-3 Panel
    this.slot1Name.textContent = snap.primaryShortName;
    this.slot2Name.textContent = snap.secondaryShortName;
    this.slot3Name.textContent = snap.slot3Short;
    document.querySelectorAll<HTMLDivElement>('#weapon-slots-bar .w-slot').forEach((slotEl) => {
      const isAct = slotEl.dataset.slot === snap.activeSlot;
      slotEl.classList.toggle('active', isAct);
      if (slotEl.dataset.slot === 'gadget') {
        slotEl.style.setProperty('--slot-accent', snap.gadgetAccent);
      }
    });

    this.grenadeCount.textContent = String(snap.grenades);
    if (snap.activeSlot === 'gadget') {
      this.weaponName.textContent = snap.slot3Name;
      if (snap.slot3MaxAmmo === 0) {
        this.ammoMag.textContent = '∞';
        this.ammoMag.classList.remove('low');
        this.ammoReserve.textContent = '∞';
      } else {
        this.ammoMag.textContent = String(snap.slot3Ammo);
        this.ammoMag.classList.toggle('low', snap.slot3Ammo === 0);
        this.ammoReserve.textContent = String(snap.slot3MaxAmmo);
      }
      const hintKey =
        snap.slot3Id === 'shield'
          ? 'slot3HintShield'
          : snap.slot3Id === 'defib'
            ? 'slot3HintDefib'
            : snap.slot3Id === 'rpg'
              ? 'slot3HintRpg'
              : snap.slot3Id === 'c4'
                ? 'slot3HintC4'
                : 'slot3HintBlade';
      this.weaponControlsHint.textContent = t(hintKey, {
        cur: snap.slot3Ammo,
        max: snap.slot3MaxAmmo,
        planted: snap.slot3PlantedCount,
      });
    } else {
      this.weaponName.textContent = snap.weapon.name;
      this.ammoMag.textContent = String(snap.ammoInMag);
      this.ammoMag.classList.toggle('low', snap.ammoInMag <= Math.ceil(snap.weapon.magSize * 0.25));
      this.ammoReserve.textContent = String(snap.ammoReserve);
      this.weaponControlsHint.textContent = t('weaponControlsHint');
    }

    if (snap.reloading) {
      this.reloadBar.classList.remove('hidden');
      this.reloadFill.style.width = `${Math.round(snap.reloadProgress * 100)}%`;
      this.reloadFill.style.background = '';
    } else if (snap.activeSlot === 'gadget' && snap.slot3RechargeProgress > 0) {
      this.reloadBar.classList.remove('hidden');
      this.reloadFill.style.width = `${Math.round(snap.slot3RechargeProgress * 100)}%`;
      this.reloadFill.style.background = snap.gadgetAccent;
    } else {
      this.reloadBar.classList.add('hidden');
      this.reloadFill.style.background = '';
    }

    // Crosshair & Scope (bespoke Slot-3 tactical reticle themes!)
    this.scopeOverlay.classList.toggle('hidden', !snap.isScoped || !snap.playerAlive || Boolean(snap.vehicle));
    const keepShieldCrosshair = snap.activeSlot === 'gadget' && snap.slot3Id === 'shield';
    const hideCrosshair =
      snap.isScoped ||
      !snap.playerAlive ||
      Boolean(snap.vehicle?.opticsActive) ||
      (!snap.vehicle && !keepShieldCrosshair && snap.adsAlpha > 0.65);
    this.crosshair.classList.toggle('hidden', hideCrosshair);
    if (snap.vehicle) {
      this.crosshair.dataset.vehicle = '1';
      delete this.crosshair.dataset.slot3;
      this.crosshair.classList.remove('bracing');
    } else if (snap.activeSlot === 'gadget') {
      delete this.crosshair.dataset.vehicle;
      this.crosshair.dataset.slot3 = snap.slot3Id;
      this.crosshair.classList.toggle('bracing', snap.slot3Bracing);
    } else {
      delete this.crosshair.dataset.vehicle;
      delete this.crosshair.dataset.slot3;
      this.crosshair.classList.remove('bracing');
    }
    if (!hideCrosshair) {
      this.crosshair.style.opacity = snap.vehicle
        ? '0.94'
        : keepShieldCrosshair
          ? '0.92'
          : String(Math.max(0, Math.min(1, 1 - snap.adsAlpha * 1.55)));
      const gap = snap.vehicle
        ? 8
        : snap.activeSlot === 'gadget'
          ? snap.slot3Id === 'shield'
            ? snap.slot3Bracing
              ? 12
              : 18
            : snap.slot3Id === 'blade'
              ? 6
              : snap.slot3Id === 'rpg'
                ? 14
                : 10
          : snap.spreadPx;
      this.crosshair.style.setProperty('--gap', `${gap}px`);
    }
    if (snap.isScoped) {
      this.scopeRing.style.transform = `translate3d(${(snap.scopeSwayX * 22).toFixed(1)}px, ${(snap.scopeSwayY * 22).toFixed(1)}px, 0)`;
      this.scopeModelLabel.textContent = 'AWP-ICE 4.5x MIL-DOT';
      if (snap.scopeRange !== null) {
        this.scopeRangeEl.textContent = `RNG ${snap.scopeRange}${t('unitMeter')}`;
      } else {
        this.scopeRangeEl.textContent = `RNG ---${t('unitMeter')}`;
      }
      this.scopeBreathEl.textContent = snap.holdingBreath ? t('scopeBreathSteady') : t('scopeHoldBreath');
      this.scopeBreathEl.classList.toggle('steady', snap.holdingBreath);
    }

    // Free Roam quick bar
    this.freeroamBar.classList.toggle('hidden', snap.mode !== 'freeroam');
    this.btnFreeRoamBots.textContent = snap.freeRoamBotsEnabled ? t('freeroamBotsOn') : t('freeroamBotsOff');

    // Kill Feed (safe DOM construction against XSS!)
    const kfSig = snap.killFeed.map((k) => k.id).join(',');
    if (kfSig !== this.lastKillFeedSig) {
      this.lastKillFeedSig = kfSig;
      this.killFeed.innerHTML = '';
      for (const k of snap.killFeed) {
        const row = document.createElement('div');
        row.className = `kf-row ${k.killerTeam === 'blue' ? 'blue-kill' : 'red-kill'}`;
        const killerSpan = document.createElement('span');
        killerSpan.className = `kf-name ${k.killerTeam}`;
        killerSpan.textContent = k.killerName;
        const wepSpan = document.createElement('span');
        wepSpan.className = 'kf-wep';
        wepSpan.textContent = `[${k.weaponName}]`;
        row.append(killerSpan, wepSpan);
        if (k.headshot) {
          const hsSpan = document.createElement('span');
          hsSpan.className = 'kf-hs';
          hsSpan.textContent = 'HS';
          row.appendChild(hsSpan);
        }
        const victimSpan = document.createElement('span');
        victimSpan.className = `kf-name ${k.victimTeam}`;
        victimSpan.textContent = k.victimName;
        row.appendChild(victimSpan);
        this.killFeed.appendChild(row);
      }
    }

    // Live-refresh scoreboard while Tab is held
    if (this.scoreboardVisible) {
      this.scoreboardRefreshAccum++;
      if (this.scoreboardRefreshAccum >= 6) {
        this.scoreboardRefreshAccum = 0;
        this.renderScoreboard();
      }
    }

    // Classic Battlefield Deploy / Respawn Screen
    if (!snap.playerAlive) {
      this.deathOverlay.classList.remove('hidden');
      this.deployScoreBlue.textContent = String(snap.blueScore);
      this.deployScoreRed.textContent = String(snap.redScore);
      this.deathKiller.textContent = t('deployKiller', { killer: snap.lastKillerText });
      const ready = snap.respawnRemaining <= 0;
      const remStr = snap.respawnRemaining.toFixed(1);
      this.respawnTimer.textContent = ready ? t('deployReadyState') : `${remStr}${t('unitSec')}`;
      this.respawnTimer.style.color = ready ? '#34d399' : '#fbbf24';
      this.btnDeployNow.disabled = !ready;
      this.btnDeployNow.textContent = ready ? t('deployBtnReady') : t('deployBtnWait', { sec: remStr });

      const spawns = this.actions.getAvailableSpawns();
      const selected = this.actions.getSelectedSpawn();
      const spawnSig = spawns.map((s) => `${s.id}:${s.id === selected}`).join('|');
      if (spawnSig !== this.lastSpawnListSig) {
        this.lastSpawnListSig = spawnSig;
        this.spawnPointsList.innerHTML = '';
        for (const sp of spawns) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = sp.id === selected ? 'spawn-btn active' : 'spawn-btn';
          b.textContent = sp.label;
          b.addEventListener('click', () => {
            this.actions.onSelectSpawn(sp.id);
            this.lastSpawnListSig = '';
            b.blur();
          });
          this.spawnPointsList.appendChild(b);
        }
      }
    } else {
      this.deathOverlay.classList.add('hidden');
      this.lastSpawnListSig = '';
    }

    this.updateWorldMarkers(markers, snap.adsAlpha);
  }

  private updateWorldMarkers(markers: WorldMarkerData[], adsAlpha = 0): void {
    declutterAllies(markers);
    while (this.markerPool.length < markers.length) {
      const root = document.createElement('div');
      root.className = 'w-marker';
      root.style.left = '0';
      root.style.top = '0';
      const badge = document.createElement('div');
      badge.className = 'w-badge';
      const sub = document.createElement('div');
      sub.className = 'w-sub';
      this.worldMarkersRoot.appendChild(root);
      this.markerPool.push({ root, badge, sub, mode: 'none' });
    }

    for (let i = 0; i < this.markerPool.length; i++) {
      const entry = this.markerPool[i];
      const node = entry.root;
      if (i >= markers.length || !markers[i].visible) {
        if (node.style.display !== 'none') node.style.display = 'none';
        continue;
      }
      const m = markers[i];
      if (node.style.display !== 'flex') node.style.display = 'flex';
      // GPU-composited transform avoids triggering layout reflow on every HUD tick!
      node.style.transform = `translate3d(${m.screenX.toFixed(1)}px, ${m.screenY.toFixed(1)}px, 0) translate(-50%, -50%)`;
      const opacity = computeMarkerCenterOpacity(m.kind, m.screenX, m.screenY, window.innerWidth, window.innerHeight, adsAlpha);
      node.style.opacity = opacity.toFixed(2);
      if (m.kind === 'flag') {
        const cls = `w-marker flag ${m.contested ? 'contested' : m.team ?? ''}`;
        if (node.className !== cls) node.className = cls;
        if (entry.mode !== 'flag') {
          node.textContent = '';
          node.append(entry.badge, entry.sub);
          entry.mode = 'flag';
        }
        if (entry.badge.textContent !== m.label) entry.badge.textContent = m.label;
        const subText = m.sublabel ?? '';
        if (entry.sub.textContent !== subText) entry.sub.textContent = subText;
      } else {
        const cls = `w-marker ${m.kind}`;
        if (node.className !== cls) node.className = cls;
        if (entry.mode !== 'text') {
          entry.mode = 'text';
        }
        if (node.textContent !== m.label) node.textContent = m.label;
      }
    }
  }

  private renderScoreboard(): void {
    const rows = this.actions.getScoreboard();
    const blueBody = el<HTMLTableSectionElement>('sb-blue-body');
    const redBody = el<HTMLTableSectionElement>('sb-red-body');
    blueBody.innerHTML = '';
    redBody.innerHTML = '';

    el<HTMLSpanElement>('scoreboard-mode').textContent = getModeLabel(this.activeMatchMode);

    for (const r of rows) {
      const tr = document.createElement('tr');
      if (r.isPlayer) tr.className = 'me';
      const cells = [r.name, r.classShort, String(r.kills), String(r.deaths), String(r.score)];
      for (const val of cells) {
        const td = document.createElement('td');
        td.textContent = val;
        tr.appendChild(td);
      }
      if (r.team === 'blue') blueBody.appendChild(tr);
      else redBody.appendChild(tr);
    }
  }
}
