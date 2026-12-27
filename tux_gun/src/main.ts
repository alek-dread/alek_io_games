import './styles.css';
import type { GameSettings, QualityPreset } from './types';
import { CLASSES, QUALITY_PRESETS, WEAPONS } from './config/weapons';
import { detectDefaultLanguage, setLanguage, t } from './i18n';
import { TuxGunEngine } from './game/gameEngine';
import { TacticalMinimap } from './ui/minimap';
import { HudController } from './ui/hud';
import { parseRoomCodeFromUrl } from './net/protocol';

const SETTINGS_STORAGE_KEY = 'tux_gun_settings_v2';

function detectDefaultQuality(): QualityPreset {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  if (cores <= 2 || (mem !== undefined && mem <= 2)) return 'potato';
  if (cores <= 4 || (mem !== undefined && mem <= 4)) return 'low';
  return 'medium';
}

function loadSettings(): GameSettings {
  const defaults: GameSettings = {
    language: detectDefaultLanguage(),
    mapId: 'outpost_kernel',
    mode: 'conquest',
    quality: detectDefaultQuality(),
    renderScale: 100,
    difficulty: 'normal',
    teamSize: 8,
    sensitivity: 1.0,
    fov: 78,
    volume: 0.7,
    showTelemetry: false,
    classId: 'assault',
    primaryWeapon: 'ak_tux',
    playerName: `Tux-${Math.floor(100 + Math.random() * 900)}`,
    playerTeam: 'blue',
    mpBotsEnabled: true,
  };

  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const merged = { ...defaults, ...parsed };
    if (merged.language !== 'ru' && merged.language !== 'en') {
      merged.language = defaults.language;
    }
    if (merged.mapId !== 'outpost_kernel' && merged.mapId !== 'iron_basin') {
      merged.mapId = defaults.mapId;
    }
    if (merged.mode !== 'conquest' && merged.mode !== 'tdm' && merged.mode !== 'freeroam') {
      merged.mode = defaults.mode;
    }
    merged.renderScale = typeof merged.renderScale === 'number' && Number.isFinite(merged.renderScale)
      ? Math.max(60, Math.min(100, Math.round(merged.renderScale))) : 100;
    if (!Object.prototype.hasOwnProperty.call(QUALITY_PRESETS, merged.quality)) {
      merged.quality = defaults.quality;
    }
    if (merged.difficulty !== 'easy' && merged.difficulty !== 'normal' && merged.difficulty !== 'veteran') {
      merged.difficulty = defaults.difficulty;
    }
    if (!Object.prototype.hasOwnProperty.call(CLASSES, merged.classId)) {
      merged.classId = defaults.classId;
    }
    if (!(merged.primaryWeapon in WEAPONS) || WEAPONS[merged.primaryWeapon].slot !== 'primary') {
      merged.primaryWeapon = CLASSES[merged.classId].defaultPrimary;
    }
    if (merged.playerTeam !== 'blue' && merged.playerTeam !== 'red') {
      merged.playerTeam = defaults.playerTeam;
    }
    merged.teamSize =
      typeof merged.teamSize === 'number' && Number.isFinite(merged.teamSize)
        ? Math.max(0, Math.min(14, Math.round(merged.teamSize)))
        : defaults.teamSize;
    merged.sensitivity =
      typeof merged.sensitivity === 'number' && Number.isFinite(merged.sensitivity)
        ? Math.max(0.3, Math.min(2.5, merged.sensitivity))
        : defaults.sensitivity;
    merged.fov =
      typeof merged.fov === 'number' && Number.isFinite(merged.fov)
        ? Math.max(65, Math.min(100, Math.round(merged.fov)))
        : defaults.fov;
    if (typeof merged.volume !== 'number' || !Number.isFinite(merged.volume)) {
      merged.volume = defaults.volume;
    } else {
      merged.volume = Math.max(0, Math.min(1, merged.volume));
    }
    merged.showTelemetry = Boolean(merged.showTelemetry);
    merged.mpBotsEnabled = Boolean(merged.mpBotsEnabled);
    if (typeof merged.playerName !== 'string' || merged.playerName.trim().length === 0) {
      merged.playerName = defaults.playerName;
    } else {
      merged.playerName = merged.playerName.trim().slice(0, 18);
    }
    return merged;
  } catch {
    return defaults;
  }
}

function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode issues
  }
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
  const deployMapCanvas = document.getElementById('deploy-map-canvas') as HTMLCanvasElement | null;
  if (!canvas || !minimapCanvas || !deployMapCanvas) {
    throw new Error('Required canvas elements are missing');
  }

  const initialSettings = loadSettings();
  setLanguage(initialSettings.language);
  let minimap: TacticalMinimap | null = null;
  let hud!: HudController;

  const engine = new TuxGunEngine(canvas, initialSettings, {
    onHudUpdate: (snapshot, markers) => {
      hud.updateHud(snapshot, markers);
      if (minimap) {
        const showActors =
          engine.net.isOnline || engine.settings.mode !== 'freeroam' || engine.freeRoamBotsEnabled;
        const actors = engine.getMinimapActors();
        const vehicles = engine.getMinimapVehicles();
        if (snapshot.playerAlive) {
          minimap.render(engine.player, actors, engine.flags, engine.uavActiveTime > 0, showActors, vehicles);
        } else {
          const availIds = new Set(engine.getAvailablePlayerSpawns().map((s) => s.id));
          minimap.renderDeployMap(
            deployMapCanvas,
            actors,
            engine.flags,
            engine.player.team,
            availIds,
            engine.selectedSpawnId,
            engine.uavActiveTime > 0,
            showActors,
            performance.now() * 0.001,
            vehicles
          );
        }
      }
    },
    onHitmarker: (headshot, kill) => hud.triggerHitmarker(headshot, kill),
    onScorePopup: (text, highlight) => hud.pushScorePopup(text, highlight),
    onBannerToast: (text, tone) => hud.showBannerToast(text, tone),
    onDamageDirection: (angle) => hud.triggerDamageDirection(angle),
    onMatchEnd: (winner, playerWon, blueScore, redScore, stats) =>
      hud.showMatchEnd(winner, playerWon, blueScore, redScore, stats),
    onPauseRequest: () => hud.showPauseMenu(),
    onOpenLoadoutInMatch: () => {
      engine.pauseMatch();
      hud.showPauseMenu();
    },
    onMultiplayerLobbyUpdate: (lobby) => {
      if (hud) hud.updateMultiplayerLobby(lobby);
    },
    onRoomExited: () => hud.exitRoomUI(),
    onClientMatchEntered: () => {
      if (hud) hud.enterActiveMatchUI();
    },
    onMapChanged: (map) => {
      if (minimap) minimap.setMapData(map);
    },
  });

  minimap = new TacticalMinimap(minimapCanvas, engine.getMapData());

  hud = new HudController(initialSettings, {
    onStartMatch: (settings) => {
      saveSettings(settings);
      engine.startNewMatch(settings);
    },
    onResumeMatch: () => engine.resumeMatch(),
    onPauseFromUi: () => engine.pauseMatch(),
    onBackToMenu: () => engine.returnToMainMenu(),
    onSettingsChanged: (settings) => {
      const prevVol = engine.sound.getVolume();
      saveSettings(settings);
      engine.applyLiveSettings(settings);
      if (Math.abs(settings.volume - prevVol) >= 0.04 && settings.volume > 0.01) {
        engine.sound.unlock();
        engine.sound.playSpotPing();
      }
    },
    onDeployNow: () => engine.deployPlayerNow(),
    onSelectSpawn: (id) => engine.selectSpawnAnchor(id),
    getAvailableSpawns: () => engine.getAvailablePlayerSpawns(),
    getSelectedSpawn: () => engine.selectedSpawnId,
    getScoreboard: () => engine.getScoreboardRows(),
    onToggleFreeRoamBots: () => engine.toggleFreeRoamBots(),
    onFreeRoamResupply: () => {
      if (engine.player.alive) {
        engine.player.resupplyAll();
        engine.sound.playStimHeal();
        hud.pushScorePopup(t('popupResupply'), false);
      }
    },
    onDeployMapClick: (px, py, size) => {
      if (!minimap) return;
      const availIds = new Set(engine.getAvailablePlayerSpawns().map((s) => s.id));
      const picked = minimap.pickDeploySpawnAt(px, py, size, engine.flags, availIds);
      if (picked) {
        engine.selectSpawnAnchor(picked);
        engine.sound.playSpotPing();
      }
    },
    onHostRoom: (settings) => {
      saveSettings(settings);
      engine.hostMultiplayerRoom(settings);
    },
    onJoinRoom: (code, settings) => {
      saveSettings(settings);
      engine.joinMultiplayerRoom(code, settings);
    },
    onLeaveRoom: () => engine.leaveMultiplayerRoom(),
  });

  // Auto-open Multiplayer tab with pre-filled code when arriving via a friend's invite link (?room=XXXX)!
  const inviteCode = parseRoomCodeFromUrl();
  if (inviteCode) {
    hud.prefillInviteCode(inviteCode);
  }

  (window as unknown as { __TUX_GUN__?: TuxGunEngine }).__TUX_GUN__ = engine;
}

bootstrap();
