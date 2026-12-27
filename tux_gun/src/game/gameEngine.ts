import { NearbySteps } from '../audio/nearbySteps';
import { FrameTiming, renderPixelRatio } from '../engine/frameTiming';
import * as THREE from 'three';
import type {
  CapturePointState,
  ClassId,
  GameSettings,
  HudSnapshot,
  KillFeedEntry,
  KillstreakType,
  MapId,
  ScoreboardRow,
  StanceId,
  Team,
  WeaponSlot,
} from '../types';
import { CLASS_IDS, CLASSES, QUALITY_PRESETS, WEAPONS } from '../config/weapons';
import { getClassText, getFlagName, getVehicleText, setLanguage, t } from '../i18n';
import { createTextureLibrary, type TextureLibrary } from '../engine/textures';
import { AssetBank } from '../engine/assetLoader';
import { PostProcessPipeline } from '../engine/postProcessing';
import { buildMapById, type BuiltMap } from '../world/mapBuilder';
import { createTuxAssetCache, raycastTuxHitbox, type TuxAssetCache } from '../entities/tuxModel';
import {
  createVehicleAssetCache,
  findNearestEnterableVehicle as findNearestEnterableVehicleInList,
  MilitaryVehicle,
  VehicleWreck,
  type VehicleAssetCache,
  type VehicleCameraPose,
} from '../entities/vehicles';
import { WeaponViewModel } from '../entities/weaponViewModel';
import { computeStereoPan, SoundEngine } from '../audio/soundEngine';
import { EffectsManager, type ActiveGrenade, type C4BlastInfo } from './effects';
import { CROUCH_HEIGHT, PLAYER_RADIUS, PlayerController, STAND_HEIGHT } from './player';
import {
  BOT_VEHICLE_TUNING,
  findNavPath,
  findNearestNavNode,
  getBotPlayerDamageMult,
  TuxBot,
  type BotCombatTarget,
  type BotGrenadeEvent,
  type BotShotEvent,
} from './botAI';
import {
  CONQUEST_STARTING_TICKETS,
  computeBallisticDamage,
  computeTicketBleed,
  shouldShieldBlockDamage,
  stepCapturePoints,
  type DamageKind,
  type SoldierOccupancy,
} from './conquestRules';
import { computeZeroedVelocity, stepBallisticBullet } from './ballistics';
import { P2PNetworkManager } from '../net/p2pManager';
import { RemoteSoldier } from '../net/remoteSoldier';
import type { LobbyPeerInfo, NetEntityState, NetPacket, NetRole, NetVehicleState } from '../net/protocol';
import type { MinimapActor } from '../ui/minimap';

export interface WorldMarkerData {
  id: string;
  screenX: number;
  screenY: number;
  visible: boolean;
  kind: 'flag' | 'ally' | 'spotted' | 'c4' | 'revive';
  label: string;
  sublabel?: string;
  team: Team | null;
  contested?: boolean;
  distance: number;
}

export interface MultiplayerLobbyState {
  role: NetRole;
  roomCode: string | null;
  status: string;
  isError: boolean;
  pingMs: number;
  roster: LobbyPeerInfo[];
  matchRunning: boolean;
}

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot, markers: WorldMarkerData[]) => void;
  onHitmarker: (headshot: boolean, kill: boolean) => void;
  onScorePopup: (text: string, highlight?: boolean) => void;
  onBannerToast: (text: string, tone?: 'info' | 'blue' | 'red' | 'gold') => void;
  onDamageDirection: (angleRad: number) => void;
  onMatchEnd: (
    winner: Team,
    playerWon: boolean,
    blueScore: number,
    redScore: number,
    playerStats: { kills: number; deaths: number; score: number }
  ) => void;
  onPauseRequest: () => void;
  onOpenLoadoutInMatch: () => void;
  onMultiplayerLobbyUpdate: (lobby: MultiplayerLobbyState) => void;
  onClientMatchEntered: () => void;
  onRoomExited: () => void;
  onMapChanged?: (map: BuiltMap) => void;
}

interface HostClientTrack {
  id: string;
  name: string;
  team: Team;
  classId: ClassId;
  weaponId: GameSettings['primaryWeapon'];
  kills: number;
  deaths: number;
  score: number;
  hp: number;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  crouching: boolean;
  reloading: boolean;
  firingTimer: number;
  spottedTimer: number;
  pingMs: number;
}

export class TuxGunEngine {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly sound = new SoundEngine();
  readonly player = new PlayerController();
  readonly net: P2PNetworkManager;
  readonly assets = new AssetBank();

  private textures: TextureLibrary;
  private postProcess: PostProcessPipeline;
  private map: BuiltMap;
  private tuxCache: TuxAssetCache;
  private vehicleCache: VehicleAssetCache;
  private viewModel: WeaponViewModel;
  private effects: EffectsManager;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private assetsReadyPromise: Promise<void>;
  private disposed = false;
  private sunDir = new THREE.Vector3(78, 92, -68).normalize();
  private shadowRight = new THREE.Vector3();
  private shadowUp = new THREE.Vector3();
  private shadowFocus = new THREE.Vector3();
  private shadowCamFwd = new THREE.Vector3();
  private lastShadowSpan = 0;

  // Non-vsync-capped CPU frame timing & real scene render telemetry
  lastUpdateMs = 0;
  lastRenderMs = 0;
  avgUpdateMs = 0;
  avgRenderMs = 0;
  lastSceneCalls = 0;
  lastSceneTriangles = 0;

  settings: GameSettings;
  private callbacks: GameEngineCallbacks;

  bots: TuxBot[] = [];
  private readonly noBots: readonly TuxBot[] = [];
  private get activeBots(): readonly TuxBot[] {
    return this.settings.mode === 'freeroam' && !this.freeRoamBotsEnabled ? this.noBots : this.bots;
  }

  vehicles: MilitaryVehicle[] = [];
  vehicleWrecks: VehicleWreck[] = [];
  playerVehicle: MilitaryVehicle | null = null;
  vehicleCameraMode: 'third' | 'first' = 'third';
  private vehicleCameraFellBackToFirst = false;
  private vehCamPose: VehicleCameraPose = {
    position: new THREE.Vector3(),
    lookTarget: new THREE.Vector3(),
    direction: new THREE.Vector3(),
    fellBackToFirstPerson: false,
  };
  private botVehiclePaths = new Map<string, number[]>();
  private botVehicleStuck = new Map<string, { timer: number; lastX: number; lastZ: number; reverseTimer: number }>();
  private botVehicleAi = new Map<
    string,
    {
      targetId: string | null;
      reactionTimer: number;
      firePauseTimer: number;
      burstRemaining: number;
      atgmExtraCooldown: number;
      aimOffsetYaw: number;
      aimOffsetPitch: number;
      aimShiftTimer: number;
      scanTimer: number;
      cachedTargetPos: THREE.Vector3 | null;
      cachedTargetIsVehicle: boolean;
      cachedDist: number;
    }
  >();
  private vehicleSpawnGrace = new Map<string, number>();
  private ramHitCooldowns = new Map<string, number>();
  private repairScoreAccum = 0;
  private lastRicochetPopupAt = -10;
  remoteSoldiers = new Map<string, RemoteSoldier>();
  private hostClients = new Map<string, HostClientTrack>();
  private lobbyRoster: LobbyPeerInfo[] = [];
  private lobbyStatus = t('mpOffline');
  private lobbyError = false;

  flags: CapturePointState[] = [];
  killFeed: KillFeedEntry[] = [];
  private nextKillFeedId = 1;

  // Match state
  state: 'menu' | 'playing' | 'paused' | 'gameover' = 'menu';
  private lastShieldBlockPopupAt = -10;
  private bladeComboAlt = false;
  blueScore = CONQUEST_STARTING_TICKETS;
  redScore = CONQUEST_STARTING_TICKETS;
  maxScore = CONQUEST_STARTING_TICKETS;
  private blueScoreFloat = CONQUEST_STARTING_TICKETS;
  private redScoreFloat = CONQUEST_STARTING_TICKETS;
  private respawnCountdown = 0;
  selectedSpawnId = 'hq_blue';
  private lastKillerText = '';
  freeRoamBotsEnabled = true;

  // Killstreaks active timers
  uavActiveTime = 0;
  private uavPingAccum = 0;
  private pendingAssetUpgrade = false;

  // Loop & perf telemetry
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private nearbySteps = new NearbySteps();
  private timing = new FrameTiming();
  private hudEmitAccum = 0;
  private netSyncAccum = 0;
  private botAbilityAccum = 0;
  private localFireVisualTimer = 0;
  private menuOrbitAngle = 0;
  private hitstopShake = 0;
  private camStrafeRoll = 0;
  private breathStamina = 4.5;
  private breathExhausted = false;
  private holdingBreath = false;
  private scopeSwayX = 0;
  private scopeSwayY = 0;

  // Reusable scratch objects
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();
  private tmpVecC = new THREE.Vector3();
  private tmpVecD = new THREE.Vector3();
  private tmpBaseDir = new THREE.Vector3();
  private tmpPelletDir = new THREE.Vector3();
  private tmpCamDir = new THREE.Vector3();
  private tmpProj = new THREE.Vector3();
  private tmpCamRight = new THREE.Vector3();
  private tmpCamUp = new THREE.Vector3();
  private combatTargets: BotCombatTarget[] = [];
  private combatTargetPool: BotCombatTarget[] = [];
  private occupancies: SoldierOccupancy[] = [];
  private ballisticBullets: Array<{
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    origin: THREE.Vector3;
    muzzleOffset: THREE.Vector3;
    spec: (typeof WEAPONS)[keyof typeof WEAPONS];
    gravity: number;
    drag: number;
    age: number;
    maxAge: number;
    traveledDist: number;
    wakeAccum: number;
    mesh: THREE.Mesh;
  }> = [];
  private ballisticBulletGeo: THREE.CylinderGeometry;
  private ballisticBulletMat: THREE.MeshBasicMaterial;

  constructor(canvas: HTMLCanvasElement, initialSettings: GameSettings, callbacks: GameEngineCallbacks) {
    this.canvas = canvas;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;

    this.player.name = this.settings.playerName || 'Tux-Player';
    this.player.team = this.settings.playerTeam || 'blue';

    const q = QUALITY_PRESETS[this.settings.quality];

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      // The HDR pipeline owns AA. Keep the default framebuffer single-sampled.
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(renderPixelRatio(window.devicePixelRatio, q.dprCap, this.settings.renderScale));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.97;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcde2f2);
    this.fog = new THREE.FogExp2(0xd2e5f4, q.fogDensity);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      window.innerWidth / window.innerHeight,
      0.08,
      q.drawDistance
    );
    this.scene.add(this.camera);

    this.postProcess = new PostProcessPipeline(this.renderer, this.scene, this.camera);

    this.hemiLight = new THREE.HemisphereLight(0xbbe0ff, 0x627385, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4e0, 1.42);
    this.sunLight.position.set(78, 92, -68);
    this.sunLight.castShadow = q.shadows;
    this.sunLight.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 290;
    const d = 128;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.032;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTextureLibrary(q.textureSize, maxAniso);
    this.vehicleCache = createVehicleAssetCache(this.textures, this.assets);
    this.map = buildMapById(this.settings.mapId ?? 'outpost_kernel', this.textures, q.shadows, this.assets);
    this.scene.add(this.map.root);

    this.tuxCache = createTuxAssetCache(this.textures, this.assets);
    this.viewModel = new WeaponViewModel(this.textures, this.assets);
    this.viewModel.setTeam(this.player.team);
    const dynamicLights = this.settings.quality === 'medium' || this.settings.quality === 'high';
    this.viewModel.setLightsEnabled(dynamicLights);
    this.camera.add(this.viewModel.root);

    this.effects = new EffectsManager(this.textures, q, this.assets);
    this.effects.setDynamicLightsEnabled(dynamicLights);
    this.scene.add(this.effects.root);
    this.ballisticBulletGeo = new THREE.CylinderGeometry(0.016, 0.04, 1.0, 6);
    this.ballisticBulletGeo.rotateX(Math.PI / 2);
    this.ballisticBulletMat = new THREE.MeshBasicMaterial({
      color: 0xf5e8ff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.postProcess.configure(this.settings.quality, this.map.mapId, window.innerWidth, window.innerHeight);
    this.applyMapAtmosphere();
    this.spawnMapVehicles();

    // Preload CC0 polygonal GLBs, Poly Haven PBR maps & HDRI sky reflections asynchronously
    this.assetsReadyPromise = this.initVisualAssets(maxAniso);

    this.net = new P2PNetworkManager({
      onStatusChange: (status, _role, _code, error) => {
        this.lobbyStatus = status;
        this.lobbyError = Boolean(error);
        if (this.net.isHost) {
          this.rebuildHostRoster();
        } else if (!this.net.isOnline) {
          this.clearRemoteSoldiers();
          this.hostClients.clear();
          this.lobbyRoster = [];
        }
        this.emitLobbyUpdate();
      },
      onPeerConnected: () => {
        // Wait for client's `hello` packet to register their profile & send welcome
      },
      onPeerDisconnected: (peerId) => {
        if (this.net.isHost) {
          const left = this.hostClients.get(peerId);
          this.hostClients.delete(peerId);
          for (let vi = 0; vi < this.vehicles.length; vi++) {
            if (this.vehicles[vi].driverId === peerId) {
              this.vehicles[vi].disembark();
            }
          }
          const remote = this.remoteSoldiers.get(peerId);
          if (remote) {
            remote.dispose();
            this.remoteSoldiers.delete(peerId);
          }
          if (left) {
            this.callbacks.onBannerToast(t('toastPeerLeft', { name: left.name }), 'info');
          }
          this.rebuildHostRoster();
          this.broadcastRoster();
          this.emitLobbyUpdate();
        } else {
          // Host disconnected! Return cleanly to menu
          this.clearRemoteSoldiers();
          this.lobbyRoster = [];
          if (this.state === 'playing' || this.state === 'paused') {
            this.returnToLobby();
            this.callbacks.onBannerToast(t('toastHostClosed'), 'red');
          }
          this.emitLobbyUpdate();
        }
      },
      onPacket: (fromId, packet) => this.handleNetPacket(fromId, packet),
      onPingUpdate: () => this.emitLobbyUpdate(),
    });

    this.sound.setVolume(this.settings.volume);
    this.sound.bindAutoUnlock();
    this.resetFlags();
    this.bindEvents();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  getMapData(): BuiltMap {
    return this.map;
  }

  whenAssetsReady(): Promise<void> {
    return this.assetsReadyPromise;
  }

  private async initVisualAssets(maxAniso: number): Promise<void> {
    try {
      await Promise.all([
        this.assets.preloadAll(maxAniso),
        this.assets.loadEnvironment(this.renderer, this.map.mapId),
      ]);
      if (this.disposed) return;

      this.textures.pbr = this.assets.pbr;
      await this.applyMapEnvironment(this.map.mapId);
      if (this.disposed) return;

      this.upgradeSceneWithLoadedAssets();
    } catch (err) {
      console.warn('[TuxGunEngine] Visual asset preload warning:', err);
    }
  }

  private async applyMapEnvironment(mapId: MapId): Promise<void> {
    const env = await this.assets.loadEnvironment(this.renderer, mapId);
    if (this.disposed || this.map.mapId !== mapId) return;
    if (env) {
      this.scene.environment = env.envMap;
      this.scene.environmentIntensity = mapId === 'iron_basin' ? 0.88 : 0.88;
      this.applyMapAtmosphere();
    }
  }

  private upgradeSceneWithLoadedAssets(): void {
    // Never wipe an active match mid-gameplay if async preload completes after player deploys;
    // apply seamlessly on the next menu/restart/map-load transition instead.
    if (this.state !== 'menu') {
      this.pendingAssetUpgrade = true;
      return;
    }
    this.pendingAssetUpgrade = false;
    const q = QUALITY_PRESETS[this.settings.quality];
    const currentMapId = this.map.mapId;
    const dynamicLights = this.settings.quality === 'medium' || this.settings.quality === 'high';

    // 1. Rebuild map geometry & instanced props with loaded CC0 GLBs + Poly Haven PBR maps
    this.scene.remove(this.map.root);
    this.map.dispose();
    this.map = buildMapById(currentMapId, this.textures, q.shadows, this.assets);
    this.scene.add(this.map.root);
    for (const f of this.flags) {
      this.map.updateFlagVisual(f.id, f.owner, f.progress, f.contested);
    }
    this.applyMapAtmosphere();

    // 2. Rebuild vehicle cache with Poly Haven PBR armor maps + GLB stowage (only when no active driver mid-drive)
    const oldVehicleCache = this.vehicleCache;
    this.vehicleCache = createVehicleAssetCache(this.textures, this.assets);
    if (!this.playerVehicle && this.state === 'menu') {
      this.spawnMapVehicles();
    } else {
      // Preserve live match vehicle transforms/HP while upgrading meshes seamlessly!
      const saved = this.vehicles.map((v) => ({
        pos: v.pos.clone(),
        yaw: v.yaw,
        turretYaw: v.turretYaw,
        turretPitch: v.turretPitch,
        hp: v.hp,
        alive: v.alive,
        team: v.team,
        driverId: v.driverId,
        driverName: v.driverName,
        driverIsBot: v.driverIsBot,
        isPlayerVeh: this.playerVehicle === v,
      }));
      this.clearVehicles();
      this.spawnMapVehicles();
      for (let i = 0; i < Math.min(saved.length, this.vehicles.length); i++) {
        const s = saved[i];
        const v = this.vehicles[i];
        v.pos.copy(s.pos);
        v.yaw = s.yaw;
        v.turretYaw = s.turretYaw;
        v.turretPitch = s.turretPitch;
        v.hp = s.hp;
        v.alive = s.alive;
        v.root.visible = s.alive;
        v.setVisualTeam(s.team);
        if (s.driverId) v.board(s.driverId, s.driverName, s.team ?? 'blue', s.driverIsBot);
        if (s.isPlayerVeh) this.playerVehicle = v;
        v.syncTransforms();
      }
    }
    oldVehicleCache.dispose();

    // 3. Rebuild Tux soldier cache with PBR materials + CC0 tactical headgear/backpacks
    const oldTuxCache = this.tuxCache;
    this.tuxCache = createTuxAssetCache(this.textures, this.assets);
    if (this.bots.length > 0 && !this.net.isClient) {
      const savedBots = this.bots.map((b) => ({
        pos: b.pos.clone(),
        yaw: b.yaw,
        hp: b.hp,
        alive: b.alive,
        kills: b.kills,
        deaths: b.deaths,
        score: b.score,
        vehicleId: b.vehicleId,
      }));
      this.rebuildBots();
      for (let i = 0; i < Math.min(savedBots.length, this.bots.length); i++) {
        const s = savedBots[i];
        const b = this.bots[i];
        b.pos.copy(s.pos);
        b.yaw = s.yaw;
        b.hp = s.hp;
        b.alive = s.alive;
        b.kills = s.kills;
        b.deaths = s.deaths;
        b.score = s.score;
        b.vehicleId = s.vehicleId;
        if (s.alive && s.vehicleId) {
          const v = this.vehicles.find((veh) => veh.id === s.vehicleId && veh.alive);
          if (v && !v.driverId) {
            v.board(b.id, b.name, b.team, true);
          } else if (!v) {
            b.vehicleId = null;
          }
        }
        b.rig.root.position.copy(s.pos);
        b.rig.root.rotation.y = s.yaw;
        b.rig.root.visible = s.alive && b.vehicleId === null && (this.settings.mode !== 'freeroam' || this.freeRoamBotsEnabled);
      }
    }
    // Rebind all active RemoteSoldiers to the new TuxAssetCache before disposing oldTuxCache!
    for (const remote of this.remoteSoldiers.values()) {
      remote.rebindAssetCache(this.tuxCache);
    }
    oldTuxCache.dispose();

    // 4. Rebuild first-person WeaponViewModel with Poly Haven normal maps + CC0 combat_knife
    const wasVisible = this.viewModel.root.visible;
    const prevSlot3 = this.viewModel.getActiveSlot3Id();
    this.camera.remove(this.viewModel.root);
    this.viewModel.dispose();
    this.viewModel = new WeaponViewModel(this.textures, this.assets);
    this.viewModel.setTeam(this.player.team);
    this.viewModel.setLightsEnabled(dynamicLights);
    if (prevSlot3) {
      this.viewModel.setSlot3(prevSlot3, true);
    } else {
      this.viewModel.setWeapon(this.player.currentAmmo.id, true);
    }
    this.viewModel.root.visible = wasVisible;
    this.camera.add(this.viewModel.root);

    // 5. Rebuild EffectsManager with CC0 med_kit & ammo_box deployables
    this.clearBallisticBullets();
    this.scene.remove(this.effects.root);
    this.effects.dispose();
    this.effects = new EffectsManager(this.textures, q, this.assets);
    this.effects.setDynamicLightsEnabled(dynamicLights);
    this.effects.setWeatherKind(this.map.atmosphere.weatherKind);
    this.scene.add(this.effects.root);

    this.callbacks.onMapChanged?.(this.map);
  }

  private applyMapAtmosphere(): void {
    const q = QUALITY_PRESETS[this.settings.quality];
    const atm = this.map.atmosphere;
    const hasEnv = Boolean(this.scene.environment);
    this.scene.background = new THREE.Color(atm.bgColor);
    this.fog.color.setHex(atm.fogColor);
    this.fog.density = q.fogDensity * atm.fogDensityMult;
    this.hemiLight.color.setHex(atm.hemiSky);
    this.hemiLight.groundColor.setHex(atm.hemiGround);
    // Natural outdoor daylight balance: clear sun volume + soft sky/ground diffuse bounce + HDRI IBL
    this.hemiLight.intensity = hasEnv ? atm.hemiIntensity * 0.72 : atm.hemiIntensity * 1.12;
    this.sunLight.color.setHex(atm.sunColor);
    this.sunLight.intensity = hasEnv ? atm.sunIntensity * 0.94 : atm.sunIntensity;
    if (this.map.mapId === 'iron_basin') {
      this.sunDir.set(82, 98, -62).normalize();
    } else {
      this.sunDir.set(78, 92, -68).normalize();
    }
    this.lastShadowSpan = 0; // force shadow frustum refresh
    this.updateSunShadowFrustum();
    this.camera.far = Math.max(q.drawDistance, this.map.mapId === 'iron_basin' ? 920 : 720);
    this.camera.updateProjectionMatrix();
    this.effects.setWeatherKind(atm.weatherKind);
    this.postProcess.applyMapGrade(this.map.mapId);
  }

  /**
   * Dynamic Camera-Following Texel-Snapped Sun Shadow Frustum:
   * - Wide map coverage during aerial menu orbit
   * - Tight high-density frustum (56m on High -> ~5.5cm/texel!) around the player during gameplay,
   *   snapped to light-space texel increments to completely eliminate shadow edge shimmering!
   */
  private updateSunShadowFrustum(): void {
    if (!this.sunLight.castShadow) return;
    const q = QUALITY_PRESETS[this.settings.quality];
    const isMenu = this.state === 'menu';
    const span = isMenu
      ? this.map.atmosphere.shadowSpan
      : this.settings.quality === 'high'
        ? 58
        : 78;

    if (span !== this.lastShadowSpan) {
      this.lastShadowSpan = span;
      this.sunLight.shadow.camera.left = -span;
      this.sunLight.shadow.camera.right = span;
      this.sunLight.shadow.camera.top = span;
      this.sunLight.shadow.camera.bottom = -span;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = isMenu ? Math.max(290, span * 2.5) : 230;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }

    if (isMenu) {
      this.shadowFocus.set(0, 0, 0);
    } else {
      this.camera.getWorldDirection(this.shadowCamFwd);
      this.shadowCamFwd.y = 0;
      if (this.shadowCamFwd.lengthSq() > 0.001) this.shadowCamFwd.normalize();
      else this.shadowCamFwd.set(0, 0, -1);

      const lead = this.playerVehicle ? 26 : 18;
      this.shadowFocus.copy(this.camera.position).addScaledVector(this.shadowCamFwd, lead);
      this.shadowFocus.y = Math.max(0, this.camera.position.y - 2);

      // Snap focus to shadow-map texel grid in all 3 sun-light axes (incl. depth!) to eliminate shadow shimmer & slope crawl!
      this.shadowRight.crossVectors(this.sunDir, THREE.Object3D.DEFAULT_UP).normalize();
      this.shadowUp.crossVectors(this.shadowRight, this.sunDir).normalize();
      const texelSize = (span * 2) / Math.max(256, q.shadowMapSize);
      this.sunLight.shadow.normalBias = Math.max(0.028, Math.min(0.09, texelSize * 0.55));
      const projX = Math.round(this.shadowFocus.dot(this.shadowRight) / texelSize) * texelSize;
      const projY = Math.round(this.shadowFocus.dot(this.shadowUp) / texelSize) * texelSize;
      const projZ = Math.round(this.shadowFocus.dot(this.sunDir) / texelSize) * texelSize;
      this.shadowFocus
        .set(0, 0, 0)
        .addScaledVector(this.shadowRight, projX)
        .addScaledVector(this.shadowUp, projY)
        .addScaledVector(this.sunDir, projZ);
    }

    const sunDist = isMenu ? Math.max(120, span * 0.95) : 110;
    this.sunLight.target.position.copy(this.shadowFocus);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position.copy(this.shadowFocus).addScaledVector(this.sunDir, sunDist);
  }

  private clearVehicles(): void {
    this.playerVehicle = null;
    this.botVehiclePaths.clear();
    this.botVehicleStuck.clear();
    this.botVehicleAi.clear();
    this.vehicleSpawnGrace.clear();
    this.ramHitCooldowns.clear();
    for (const v of this.vehicles) {
      this.scene.remove(v.root);
      v.dispose();
    }
    this.vehicles = [];
    for (const w of this.vehicleWrecks) {
      this.scene.remove(w.root);
      w.dispose();
    }
    this.vehicleWrecks = [];
  }

  private spawnVehicleWreck(source: MilitaryVehicle): void {
    // Cap simultaneous wrecks cleanly so battlefield stays fast on weak PCs
    while (this.vehicleWrecks.length >= 8) {
      const oldest = this.vehicleWrecks.shift()!;
      this.scene.remove(oldest.root);
      oldest.dispose();
    }
    const shadows = QUALITY_PRESETS[this.settings.quality].shadows;
    const wreck = new VehicleWreck(source, this.vehicleCache, shadows);
    this.scene.add(wreck.root);
    this.vehicleWrecks.push(wreck);
  }

  private spawnMapVehicles(): void {
    this.clearVehicles();
    const shadows = QUALITY_PRESETS[this.settings.quality].shadows;
    for (const def of this.map.vehicleSpawns) {
      const v = new MilitaryVehicle(def, this.vehicleCache, shadows);
      const flagOwner = def.flagId ? this.flags.find((f) => f.id === def.flagId)?.owner ?? null : null;
      v.resetToSpawn(this.map.collision, flagOwner);
      this.scene.add(v.root);
      this.vehicles.push(v);
      this.vehicleSpawnGrace.set(v.id, 5.5);
    }
  }

  loadMap(mapId: MapId): void {
    if (this.map.mapId === mapId) {
      if (this.pendingAssetUpgrade && this.state === 'menu') {
        this.upgradeSceneWithLoadedAssets();
      }
      return;
    }
    const q = QUALITY_PRESETS[this.settings.quality];
    this.clearBallisticBullets();
    this.effects.clearAll();
    this.clearVehicles();
    this.scene.remove(this.map.root);
    this.map.dispose();

    this.map = buildMapById(mapId, this.textures, q.shadows, this.assets);
    this.scene.add(this.map.root);
    this.resetFlags();
    this.applyMapAtmosphere();
    this.postProcess.configure(this.settings.quality, mapId, window.innerWidth, window.innerHeight);
    this.spawnMapVehicles();
    void this.applyMapEnvironment(mapId);
    if (this.pendingAssetUpgrade && this.state === 'menu') {
      this.upgradeSceneWithLoadedAssets();
    }
    this.callbacks.onMapChanged?.(this.map);
  }

  returnToMainMenu(): void {
    this.state = 'menu';
    this.clearHeldInputs();
    this.releasePointerLock();
    this.clearBallisticBullets();
    this.effects.clearAll();
    for (const b of this.bots) this.scene.remove(b.rig.root);
    this.bots = [];
    this.playerVehicle = null;
    this.spawnMapVehicles();
    this.resetFlags();
    this.viewModel.root.visible = false;
    if (this.pendingAssetUpgrade) {
      this.upgradeSceneWithLoadedAssets();
    }
  }

  private resetMatchTransientState(): void {
    this.clearHeldInputs();
    this.clearBallisticBullets();
    this.effects.clearAll();
    this.respawnCountdown = 0;
    this.lastKillerText = '';
    this.vehicleCameraMode = 'third';
    this.vehicleCameraFellBackToFirst = false;
    this.hitstopShake = 0;
    this.ramHitCooldowns.clear();
    this.camStrafeRoll = 0;
    this.breathStamina = 4.5;
    this.breathExhausted = false;
    this.holdingBreath = false;
    this.scopeSwayX = 0;
    this.scopeSwayY = 0;
    this.cachedAdsAlpha = 0;
    this.cachedIsScoped = false;
    this.uavPingAccum = 0;
    this.uavActiveTime = 0;
    this.killFeed = [];
    for (const b of this.map.barrels) {
      b.alive = true;
      b.respawnTimer = 0;
      b.mesh.visible = true;
      b.collider.enabled = true;
    }
  }

  getMinimapActors(): MinimapActor[] {
    const out: MinimapActor[] = [];
    for (const b of this.activeBots) {
      out.push(b);
    }
    for (const r of this.remoteSoldiers.values()) {
      out.push(r);
    }
    return out;
  }

  // =========================================================================
  // MULTIPLAYER ROOM MANAGEMENT (WebRTC P2P — Zero Custom Server!)
  // =========================================================================
  hostMultiplayerRoom(settings: GameSettings): void {
    if (this.state !== 'menu') this.returnToMainMenu();
    this.settings = { ...settings };
    this.player.name = this.sanitizeName(settings.playerName);
    this.player.team = settings.playerTeam;
    this.clearRemoteSoldiers();
    this.hostClients.clear();
    this.net.hostRoom();
    this.rebuildHostRoster();
    this.emitLobbyUpdate();
  }

  joinMultiplayerRoom(code: string, settings: GameSettings): void {
    if (this.state !== 'menu') this.returnToMainMenu();
    this.settings = { ...settings };
    this.player.name = this.sanitizeName(settings.playerName);
    this.player.team = settings.playerTeam;
    this.clearRemoteSoldiers();
    this.hostClients.clear();
    this.net.joinRoom(code, {
      type: 'hello',
      name: this.player.name,
      team: this.player.team,
      classId: settings.classId,
      weaponId: settings.primaryWeapon,
    });
  }

  leaveMultiplayerRoom(): void {
    this.net.disconnect(true);
    this.clearRemoteSoldiers();
    this.hostClients.clear();
    this.lobbyRoster = [];
    if (this.state !== 'menu') this.returnToLobby();
    this.emitLobbyUpdate();
  }

  private returnToLobby(): void {
    this.returnToMainMenu();
    this.callbacks.onRoomExited();
  }

  private sanitizeName(raw: string): string {
    const clean = (raw || '').trim().slice(0, 18);
    return clean.length > 0 ? clean : 'Tux-Player';
  }

  private rebuildHostRoster(): void {
    const list: LobbyPeerInfo[] = [
      {
        id: this.net.localPeerId,
        name: this.player.name,
        team: this.player.team,
        classId: this.settings.classId,
        weaponId: this.settings.primaryWeapon,
        isHost: true,
        pingMs: 0,
      },
    ];
    for (const c of this.hostClients.values()) {
      list.push({
        id: c.id,
        name: c.name,
        team: c.team,
        classId: c.classId,
        weaponId: c.weaponId,
        isHost: false,
        pingMs: c.pingMs,
      });
    }
    this.lobbyRoster = list;
  }

  private broadcastRoster(): void {
    if (!this.net.isHost) return;
    this.net.broadcast({
      type: 'roster',
      mapId: this.settings.mapId,
      mode: this.settings.mode,
      botsEnabled: this.settings.mpBotsEnabled,
      teamSize: this.settings.teamSize,
      roster: this.lobbyRoster,
    });
  }

  private emitLobbyUpdate(): void {
    this.callbacks.onMultiplayerLobbyUpdate({
      role: this.net.role,
      roomCode: this.net.roomCode,
      status: this.lobbyStatus,
      isError: this.lobbyError,
      pingMs: this.net.pingMs,
      roster: this.lobbyRoster,
      matchRunning: this.state === 'playing' || this.state === 'paused',
    });
  }

  private clearRemoteSoldiers(): void {
    for (const r of this.remoteSoldiers.values()) {
      r.dispose();
    }
    this.remoteSoldiers.clear();
  }

  private resetFlags(): void {
    this.flags = this.map.capturePoints.map((def) => ({
      ...def,
      y: this.map.collision.sampleFloorHeight(def.x, this.map.terrain.getHeight(def.x, def.z) + 5, def.z, 0.5).y,
      owner: def.initialOwner,
      progress: def.initialOwner === 'blue' ? 1 : def.initialOwner === 'red' ? -1 : 0,
      contested: false,
      capturingTeam: null,
      blueCount: 0,
      redCount: 0,
    }));
    for (const f of this.flags) {
      this.map.updateFlagVisual(f.id, f.owner, f.progress, false);
    }
  }

  /**
   * Starts a match (either Solo Offline OR as P2P Host broadcasting to all connected friends!).
   */
  startNewMatch(settings: GameSettings): void {
    // Clients cannot override host match start — if client clicks start while offline, runs solo
    if (this.net.isClient) return;

    this.settings = { ...settings };
    this.player.name = this.sanitizeName(settings.playerName);
    this.player.team = this.net.isHost ? settings.playerTeam : 'blue';

    if (this.pendingAssetUpgrade) {
      this.state = 'menu';
      this.upgradeSceneWithLoadedAssets();
    }
    if (this.map.mapId !== settings.mapId) {
      this.loadMap(settings.mapId);
    }
    this.applyQualityPreset(settings.quality);
    this.sound.unlock();
    this.sound.setVolume(settings.volume);

    this.resetMatchTransientState();
    this.resetFlags();
    this.spawnMapVehicles();
    this.freeRoamBotsEnabled = this.net.isHost ? settings.mpBotsEnabled : true;

    this.initMatchScores(settings.mode);

    this.player.kills = 0;
    this.player.deaths = 0;
    this.player.score = 0;
    this.player.streak = 0;
    this.player.uavReady = false;
    this.player.airstrikeReady = false;
    this.player.armorReady = false;
    this.player.applyLoadout(settings.classId, settings.primaryWeapon);
    this.viewModel.setTeam(this.player.team);
    this.viewModel.setWeapon(settings.primaryWeapon, true);

    for (const c of this.hostClients.values()) {
      c.kills = 0;
      c.deaths = 0;
      c.score = 0;
      c.hp = CLASSES[c.classId].maxHp;
      c.alive = true;
    }

    this.selectedSpawnId = this.player.team === 'blue' ? 'hq_blue' : 'hq_red';
    this.spawnPlayerAtSelected();
    this.rebuildBots();

    this.state = 'playing';
    this.viewModel.root.visible = true;
    this.requestPointerLock();

    if (this.net.isHost) {
      this.rebuildHostRoster();
      this.net.broadcast({
        type: 'match_start',
        mapId: settings.mapId,
        mode: settings.mode,
        difficulty: settings.difficulty,
        teamSize: settings.teamSize,
        botsEnabled: settings.mpBotsEnabled,
      });
      this.emitLobbyUpdate();
    }

    const modeMsg =
      settings.mapId === 'iron_basin'
        ? t('toastVehicleMapStart')
        : settings.mode === 'conquest'
          ? t('toastConquestStart')
          : settings.mode === 'tdm'
            ? t('toastTdmStart')
            : t('toastFreeroamStart');
    this.callbacks.onBannerToast(modeMsg, this.player.team);
  }

  /**
   * Called on P2P Client when Host starts (or already runs) a match!
   */
  private enterClientMatch(
    mapId: MapId,
    mode: GameSettings['mode'],
    difficulty: GameSettings['difficulty'],
    teamSize: number,
    botsEnabled: boolean
  ): void {
    this.settings.mapId = mapId;
    this.settings.mode = mode;
    this.settings.difficulty = difficulty;
    this.settings.teamSize = teamSize;
    this.settings.mpBotsEnabled = botsEnabled;
    this.player.name = this.sanitizeName(this.settings.playerName);
    this.player.team = this.settings.playerTeam;

    if (this.pendingAssetUpgrade) {
      this.state = 'menu';
      this.upgradeSceneWithLoadedAssets();
    }
    if (this.map.mapId !== mapId) {
      this.loadMap(mapId);
    }
    this.applyQualityPreset(this.settings.quality);
    this.sound.unlock();
    this.sound.setVolume(this.settings.volume);

    // Clients don't run local bots; Host streams all bots & players cleanly
    for (const b of this.bots) this.scene.remove(b.rig.root);
    this.bots = [];

    this.resetMatchTransientState();
    this.resetFlags();
    this.spawnMapVehicles();
    this.initMatchScores(mode);

    this.player.kills = 0;
    this.player.deaths = 0;
    this.player.score = 0;
    this.player.streak = 0;
    this.player.uavReady = false;
    this.player.airstrikeReady = false;
    this.player.armorReady = false;
    this.player.applyLoadout(this.settings.classId, this.settings.primaryWeapon);
    this.viewModel.setTeam(this.player.team);
    this.viewModel.setWeapon(this.settings.primaryWeapon, true);

    this.selectedSpawnId = this.player.team === 'blue' ? 'hq_blue' : 'hq_red';
    this.spawnPlayerAtSelected();

    this.state = 'playing';
    this.viewModel.root.visible = true;
    this.callbacks.onClientMatchEntered();
    this.requestPointerLock();
    this.emitLobbyUpdate();
    this.callbacks.onBannerToast(
      t('toastConnectedMatch', {
        team: this.player.team === 'blue' ? t('teamBlueFull') : t('teamRedFull'),
      }),
      this.player.team
    );
  }

  private initMatchScores(mode: GameSettings['mode']): void {
    if (mode === 'conquest') {
      this.maxScore = CONQUEST_STARTING_TICKETS;
      this.blueScore = CONQUEST_STARTING_TICKETS;
      this.redScore = CONQUEST_STARTING_TICKETS;
      this.blueScoreFloat = CONQUEST_STARTING_TICKETS;
      this.redScoreFloat = CONQUEST_STARTING_TICKETS;
    } else if (mode === 'tdm') {
      this.maxScore = 75;
      this.blueScore = 0;
      this.redScore = 0;
      this.blueScoreFloat = 0;
      this.redScoreFloat = 0;
    } else {
      this.maxScore = 999;
      this.blueScore = 0;
      this.redScore = 0;
      this.blueScoreFloat = 0;
      this.redScoreFloat = 0;
    }
  }

  pauseMatch(): void {
    if (this.state === 'playing') {
      this.clearHeldInputs();
      this.state = 'paused';
      this.releasePointerLock();
    }
  }

  resumeMatch(): void {
    if (this.state === 'paused') {
      this.sound.unlock();
      this.state = 'playing';
      if (this.player.alive) {
        this.requestPointerLock();
      }
    }
  }

  applyLiveSettings(partial: Partial<GameSettings>): void {
    const prevMode = this.settings.mode;
    const prevMapId = this.settings.mapId;
    const prevLanguage = this.settings.language;
    const prevScale = this.settings.renderScale;
    const prevQuality = this.settings.quality;
    const prevTeamSize = this.settings.teamSize;
    const prevClass = this.settings.classId;
    const prevWeapon = this.settings.primaryWeapon;
    const prevTeam = this.settings.playerTeam;
    const prevName = this.settings.playerName;
    const prevMpBots = this.settings.mpBotsEnabled;
    const prevFov = this.settings.fov;

    this.settings = { ...this.settings, ...partial };
    // Never mutate the active match's ruleset/map mid-match when merely browsing the pause menu
    if (this.state === 'playing' || this.state === 'paused') {
      this.settings.mode = prevMode;
      this.settings.mapId = prevMapId;
    } else if (this.settings.mapId !== prevMapId && !this.net.isClient) {
      this.loadMap(this.settings.mapId);
    }
    if (this.settings.language !== prevLanguage) {
      setLanguage(this.settings.language);
      if (!this.net.isOnline && !this.lobbyError) {
        this.lobbyStatus = t('mpOffline');
      } else if (this.net.isHost && this.net.roomCode) {
        this.lobbyStatus = t('p2pHostActive', { code: this.net.roomCode });
      } else if (this.net.isClient && this.net.roomCode) {
        this.lobbyStatus = t('p2pConnected', { code: this.net.roomCode });
      }
      this.emitLobbyUpdate();
    }
    this.sound.setVolume(this.settings.volume);
    this.player.name = this.sanitizeName(this.settings.playerName);

    if (this.net.isOnline) {
      this.player.team = this.settings.playerTeam;
    }

    if (this.settings.quality !== prevQuality) {
      this.applyQualityPreset(this.settings.quality);
    } else if (this.settings.renderScale !== prevScale) {
      this.onResize();
    }

    if (this.settings.fov !== prevFov && this.state === 'paused') {
      this.camera.fov = this.settings.fov;
      this.camera.updateProjectionMatrix();
    }

    if (
      !this.net.isClient &&
      this.state !== 'menu' &&
      (this.settings.teamSize !== prevTeamSize || this.settings.mpBotsEnabled !== prevMpBots)
    ) {
      this.rebuildBots();
    }

    if (
      this.state !== 'menu' &&
      this.player.alive &&
      this.settings.mode === 'freeroam' &&
      (this.settings.classId !== prevClass || this.settings.primaryWeapon !== prevWeapon)
    ) {
      this.player.applyLoadout(this.settings.classId, this.settings.primaryWeapon);
      this.viewModel.setWeapon(this.settings.primaryWeapon, false);
    }

    // Team switch mid-match in multiplayer repositions cleanly to the new team's HQ
    if (this.net.isOnline && this.settings.playerTeam !== prevTeam && this.state !== 'menu') {
      this.viewModel.setTeam(this.player.team);
      this.selectedSpawnId = this.player.team === 'blue' ? 'hq_blue' : 'hq_red';
      if (this.player.alive) {
        this.spawnPlayerAtSelected();
      }
    }

    // Propagate profile / lobby updates over WebRTC
    if (
      this.net.isClient &&
      (this.settings.playerName !== prevName ||
        this.settings.playerTeam !== prevTeam ||
        this.settings.classId !== prevClass ||
        this.settings.primaryWeapon !== prevWeapon)
    ) {
      this.net.sendToHost({
        type: 'profile_update',
        name: this.player.name,
        team: this.player.team,
        classId: this.settings.classId,
        weaponId: this.settings.primaryWeapon,
      });
    } else if (this.net.isHost) {
      this.rebuildHostRoster();
      this.broadcastRoster();
      this.emitLobbyUpdate();
    }
  }

  applyQualityPreset(preset: GameSettings['quality']): void {
    const q = QUALITY_PRESETS[preset];
    this.renderer.setPixelRatio(renderPixelRatio(window.devicePixelRatio, q.dprCap, this.settings.renderScale));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.needsUpdate = true;
    this.sunLight.castShadow = q.shadows;
    if (!q.shadows || this.sunLight.shadow.mapSize.x !== q.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.map.setShadowsEnabled(q.shadows);
    for (let i = 0; i < this.vehicles.length; i++) {
      this.vehicles[i].setCastShadow(q.shadows);
    }
    for (let i = 0; i < this.vehicleWrecks.length; i++) {
      this.vehicleWrecks[i].setCastShadow(q.shadows);
    }
    for (let i = 0; i < this.bots.length; i++) {
      this.bots[i].rig.setCastShadow(q.shadows);
    }
    for (const r of this.remoteSoldiers.values()) {
      r.setCastShadow(q.shadows);
    }
    this.fog.density = q.fogDensity * this.map.atmosphere.fogDensityMult;
    this.camera.far = Math.max(q.drawDistance, this.map.mapId === 'iron_basin' ? 920 : 720);
    this.camera.updateProjectionMatrix();
    const dynamicLights = preset === 'medium' || preset === 'high';
    this.viewModel.setLightsEnabled(dynamicLights);
    this.effects.setDynamicLightsEnabled(dynamicLights);
    this.effects.applyQuality(q);
    this.postProcess.configure(preset, this.map.mapId, window.innerWidth, window.innerHeight);
    this.lastShadowSpan = 0;
    this.updateSunShadowFrustum();
  }

  toggleFreeRoamBots(): boolean {
    if (this.net.isClient || this.settings.mode !== 'freeroam') return this.freeRoamBotsEnabled;
    this.freeRoamBotsEnabled = !this.freeRoamBotsEnabled;
    if (this.freeRoamBotsEnabled && this.bots.length === 0) {
      if (this.net.isHost) this.settings.mpBotsEnabled = true;
      this.rebuildBots();
    }
    for (const b of this.bots) {
      if (!this.freeRoamBotsEnabled && b.vehicleId !== null) {
        const v = this.vehicles.find(vehicle => vehicle.driverId === b.id);
        if (v) {
          b.pos.copy(v.getSafeExitPosition(this.map.collision));
          b.rig.root.position.copy(b.pos);
          v.disembark();
          v.ghostCoastTimer = 0;
          this.botVehiclePaths.delete(v.id);
          this.botVehicleAi.delete(v.id);
          this.botVehicleStuck.delete(v.id);
        }
        b.vehicleId = null;
        b.vehicleExitCooldown = 5;
      }
      b.rig.root.visible = this.freeRoamBotsEnabled && b.alive;
    }
    this.callbacks.onBannerToast(
      this.freeRoamBotsEnabled ? t('toastBotsOn') : t('toastBotsOff'),
      'info'
    );
    return this.freeRoamBotsEnabled;
  }

  private rebuildBots(): void {
    for (const v of this.vehicles) {
      if (v.driverIsBot) {
        v.disembark();
        this.botVehiclePaths.delete(v.id);
        this.botVehicleAi.delete(v.id);
      }
    }
    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
    }
    this.bots = [];

    if (this.net.isClient) return;
    if (this.net.isHost && !this.settings.mpBotsEnabled) return;

    const teamSize = Math.max(0, Math.min(14, Math.round(this.settings.teamSize)));
    if (teamSize === 0) return;
    const shadows = QUALITY_PRESETS[this.settings.quality].shadows;

    // Account for human players on each team so teams stay balanced!
    let blueHumans = this.player.team === 'blue' ? 1 : 0;
    let redHumans = this.player.team === 'red' ? 1 : 0;
    for (const c of this.hostClients.values()) {
      if (c.team === 'blue') blueHumans++;
      else redHumans++;
    }

    const blueBotCount = Math.max(0, teamSize - blueHumans);
    const redBotCount = Math.max(0, teamSize - redHumans);

    for (let i = 0; i < blueBotCount; i++) {
      const cls: ClassId = CLASS_IDS[i % CLASS_IDS.length];
      const bot = new TuxBot(`bot_blue_${i}`, i, 'blue', cls, this.tuxCache, shadows);
      this.scene.add(bot.rig.root);
      this.spawnBot(bot);
      if (this.settings.mode === 'freeroam' && !this.freeRoamBotsEnabled) bot.rig.root.visible = false;
      this.bots.push(bot);
    }

    for (let i = 0; i < redBotCount; i++) {
      const cls: ClassId = CLASS_IDS[i % CLASS_IDS.length];
      const bot = new TuxBot(`bot_red_${i}`, i, 'red', cls, this.tuxCache, shadows);
      this.scene.add(bot.rig.root);
      this.spawnBot(bot);
      if (this.settings.mode === 'freeroam' && !this.freeRoamBotsEnabled) bot.rig.root.visible = false;
      this.bots.push(bot);
    }
  }

  getAvailablePlayerSpawns(): Array<{ id: string; label: string }> {
    const myTeam = this.player.team;
    const hqId = myTeam === 'blue' ? 'hq_blue' : 'hq_red';
    const hqLabel = myTeam === 'blue' ? t('hqBlueLabel') : t('hqRedLabel');
    const out: Array<{ id: string; label: string }> = [{ id: hqId, label: hqLabel }];

    if (this.settings.mode === 'conquest' || this.settings.mode === 'freeroam') {
      for (const f of this.flags) {
        if (this.settings.mode === 'freeroam' || (f.owner === myTeam && !f.contested)) {
          out.push({ id: f.id, label: `${f.code} • ${getFlagName(f.id, f.name)}` });
        }
      }
    }
    return out;
  }

  selectSpawnAnchor(id: string): void {
    this.selectedSpawnId = id;
  }

  deployPlayerNow(): void {
    if (this.player.alive || this.respawnCountdown > 0) return;
    this.sound.unlock();
    this.player.applyLoadout(this.settings.classId, this.settings.primaryWeapon);
    this.viewModel.setTeam(this.player.team);
    this.viewModel.setWeapon(this.settings.primaryWeapon, true);
    this.spawnPlayerAtSelected();
    this.requestPointerLock();
  }

  private spawnPlayerAtSelected(): void {
    const available = this.getAvailablePlayerSpawns();
    const fallback = this.player.team === 'blue' ? 'hq_blue' : 'hq_red';
    const valid = available.some((a) => a.id === this.selectedSpawnId) ? this.selectedSpawnId : fallback;
    this.selectedSpawnId = valid;
    const anchor = this.map.spawnAnchors.find((a) => a.id === valid) ?? this.map.spawnAnchors[0];
    const pt = anchor.points[Math.floor(Math.random() * anchor.points.length)].clone();
    pt.x += (Math.random() - 0.5) * 2.2;
    pt.z += (Math.random() - 0.5) * 2.2;
    pt.y = this.map.collision.sampleFloorHeight(pt.x, pt.y + 1.5, pt.z, 0.45).y + 0.05;
    // Face toward map center (0, 0)
    const lookYaw = Math.atan2(-pt.x, -pt.z) + Math.PI;
    this.playerVehicle = null;
    this.player.spawnAt(pt, lookYaw);
  }

  private spawnBot(bot: TuxBot): void {
    const candidates = this.map.spawnAnchors.filter((a) => {
      if (a.owner === bot.team) return true;
      if (a.owner === 'flag' && a.flagId && this.settings.mode === 'conquest') {
        const f = this.flags.find((fl) => fl.id === a.flagId);
        return f && f.owner === bot.team && !f.contested;
      }
      return false;
    });
    const anchor = candidates[Math.floor(Math.random() * candidates.length)] ?? this.map.spawnAnchors[0];
    const pt = anchor.points[Math.floor(Math.random() * anchor.points.length)].clone();
    pt.x += (Math.random() - 0.5) * 3.0;
    pt.z += (Math.random() - 0.5) * 3.0;
    pt.y = this.map.collision.sampleFloorHeight(pt.x, pt.y + 1.5, pt.z, 0.45).y + 0.05;
    const yaw = Math.atan2(-pt.x, -pt.z);
    bot.spawnAt(pt, yaw);
  }

  requestPointerLock(): void {
    if (document.pointerLockElement !== this.canvas && this.canvas.requestPointerLock) {
      try {
        this.canvas.requestPointerLock();
      } catch {
        // ignore non-gesture errors
      }
    }
  }

  private releasePointerLock(): void {
    if (document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  getScoreboardRows(): ScoreboardRow[] {
    const clsShort = (cid: ClassId) => getClassText(cid, CLASSES[cid]).shortName;
    const rows: ScoreboardRow[] = [
      {
        id: this.net.localPeerId,
        name: `${this.player.name} (${t('youTag')})`,
        team: this.player.team,
        classShort: clsShort(this.player.classId),
        kills: this.player.kills,
        deaths: this.player.deaths,
        score: this.player.score,
        isPlayer: true,
        alive: this.player.alive,
      },
    ];
    for (const b of this.activeBots) {
      rows.push({
        id: b.id,
        name: b.name,
        team: b.team,
        classShort: clsShort(b.classId),
        kills: b.kills,
        deaths: b.deaths,
        score: b.score,
        isPlayer: false,
        alive: b.alive,
      });
    }
    for (const r of this.remoteSoldiers.values()) {
      rows.push({
        id: r.id,
        name: r.isBot ? r.name : `${r.name} ★`,
        team: r.team,
        classShort: clsShort(r.classId),
        kills: r.kills,
        deaths: r.deaths,
        score: r.score,
        isPlayer: false,
        alive: r.alive,
      });
    }
    rows.sort((a, b) => b.score - a.score || b.kills - a.kills);
    return rows;
  }

  // =========================================================================
  // NETWORK PACKET HANDLING (HOST & CLIENT)
  // =========================================================================
  private handleNetPacket(fromId: string, pkt: NetPacket): void {
    if (this.net.isHost) {
      this.handleHostPacket(fromId, pkt);
    } else if (this.net.isClient) {
      this.handleClientPacket(pkt);
    }
  }

  private handleHostPacket(fromId: string, pkt: NetPacket): void {
    switch (pkt.type) {
      case 'hello': {
        const cleanName = this.sanitizeName(pkt.name);
        const startPt = pkt.team === 'blue' ? new THREE.Vector3(0, 1.1, 94) : new THREE.Vector3(0, 1.1, -94);
        const track: HostClientTrack = {
          id: fromId,
          name: cleanName,
          team: pkt.team,
          classId: pkt.classId,
          weaponId: pkt.weaponId,
          kills: 0,
          deaths: 0,
          score: 0,
          hp: CLASSES[pkt.classId].maxHp,
          alive: true,
          x: startPt.x,
          y: startPt.y,
          z: startPt.z,
          yaw: pkt.team === 'blue' ? Math.PI : 0,
          pitch: 0,
          speed: 0,
          crouching: false,
          reloading: false,
          firingTimer: 0,
          spottedTimer: 0,
          pingMs: 0,
        };
        this.hostClients.set(fromId, track);
        this.ensureRemoteSoldier(this.clientTrackToEntity(track));
        this.rebuildHostRoster();

        const running = this.state === 'playing' || this.state === 'paused';
        // Keep team sizes balanced if a human friend joins mid-match without resetting existing bots!
        if (running && this.settings.mpBotsEnabled) {
          let humansOnTeam = this.player.team === pkt.team ? 1 : 0;
          for (const c of this.hostClients.values()) {
            if (c.team === pkt.team) humansOnTeam++;
          }
          const desiredBots = Math.max(0, this.settings.teamSize - humansOnTeam);
          let currentBots = 0;
          for (let i = 0; i < this.bots.length; i++) {
            if (this.bots[i].team === pkt.team) currentBots++;
          }
          for (let i = this.bots.length - 1; i >= 0 && currentBots > desiredBots; i--) {
            if (this.bots[i].team === pkt.team) {
              this.scene.remove(this.bots[i].rig.root);
              this.bots.splice(i, 1);
              currentBots--;
            }
          }
        }
        this.net.sendToPeer(fromId, {
          type: 'welcome',
          yourId: fromId,
          roomCode: this.net.roomCode ?? '',
          mapId: this.settings.mapId,
          mode: this.settings.mode,
          difficulty: this.settings.difficulty,
          teamSize: this.settings.teamSize,
          botsEnabled: this.settings.mpBotsEnabled,
          matchRunning: running,
          roster: this.lobbyRoster,
        });
        this.broadcastRoster();
        this.emitLobbyUpdate();
        this.callbacks.onBannerToast(t('toastPeerJoined', { name: cleanName }), pkt.team);
        break;
      }

      case 'profile_update': {
        const c = this.hostClients.get(fromId);
        if (!c) break;
        c.name = this.sanitizeName(pkt.name);
        c.team = pkt.team;
        c.classId = pkt.classId;
        c.weaponId = pkt.weaponId;
        const r = this.remoteSoldiers.get(fromId);
        if (r) r.applyNetState(this.clientTrackToEntity(c));
        this.rebuildHostRoster();
        this.broadcastRoster();
        this.emitLobbyUpdate();
        break;
      }

      case 'client_pose': {
        const c = this.hostClients.get(fromId);
        if (!c) break;
        c.x = pkt.x;
        c.y = pkt.y;
        c.z = pkt.z;
        c.yaw = pkt.yaw;
        c.pitch = pkt.pitch;
        c.speed = pkt.speed;
        c.crouching = pkt.crouching;
        c.reloading = pkt.reloading;
        c.alive = pkt.alive;
        c.hp = pkt.hp;
        c.classId = pkt.classId;
        c.weaponId = pkt.weaponId;
        const r = this.remoteSoldiers.get(fromId);
        if (r) r.applyNetState(this.clientTrackToEntity(c));
        break;
      }

      case 'shot': {
        const shooter = this.hostClients.get(fromId);
        if (!shooter) break;
        shooter.firingTimer = 2.4;
        const rShooter = this.remoteSoldiers.get(fromId);
        if (rShooter && !pkt.silent) rShooter.triggerFireVisual();

        const spec = WEAPONS[pkt.weaponId];
        const mPos = new THREE.Vector3(pkt.mx, pkt.my, pkt.mz);
        const ePos = new THREE.Vector3(pkt.ex, pkt.ey, pkt.ez);
        this.effects.spawnTracer(mPos, ePos, spec.bulletSpeed, shooter.team === 'blue' ? 0x7dd3fc : 0xff8a7a);
        if (!pkt.silent) {
          this.sound.playWeaponFire(
            spec.id,
            mPos.distanceTo(this.player.pos),
            computeStereoPan(mPos, this.player.pos, this.player.yaw)
          );
        }

        // Relay visual tracer to all other clients with authoritative team/identity
        this.net.broadcast({ ...pkt, shooterId: fromId, shooterName: shooter.name, team: shooter.team }, fromId);

        if (pkt.barrelTag) {
          this.detonateBarrelByTag(pkt.barrelTag, fromId, shooter.name, shooter.team);
        }

        if (pkt.hitTargetId && pkt.damage) {
          const clampedDmg = Math.min(pkt.damage, 280);
          this.applyHostAuthoritativeHit(
            fromId,
            shooter.name,
            shooter.team,
            spec.shortName,
            pkt.hitTargetId,
            clampedDmg,
            Boolean(pkt.headshot),
            mPos,
            ePos,
            spec.armorPen
          );
        }
        break;
      }

      case 'player_died': {
        const victim = this.hostClients.get(fromId);
        if (!victim || !victim.alive) break;
        victim.alive = false;
        victim.hp = 0;
        victim.deaths++;
        // Disembark dead client from any driven vehicle so it never ghost-locks!
        for (let vi = 0; vi < this.vehicles.length; vi++) {
          if (this.vehicles[vi].driverId === fromId) {
            this.vehicles[vi].disembark();
            this.net.broadcast({ type: 'vehicle_exit', vehicleId: this.vehicles[vi].id, driverId: fromId });
          }
        }
        this.awardAuthoritativeKill(
          pkt.attackerId,
          pkt.attackerName,
          pkt.attackerTeam,
          victim.name,
          victim.team,
          pkt.weaponName,
          pkt.headshot
        );
        break;
      }

      case 'grenade': {
        const owner = this.hostClients.get(fromId);
        if (!owner) break;
        this.effects.throwGrenade(
          new THREE.Vector3(pkt.ox, pkt.oy, pkt.oz),
          new THREE.Vector3(pkt.vx, pkt.vy, pkt.vz),
          fromId,
          owner.name,
          owner.team,
          pkt.isAirstrike ? 4.5 : pkt.kind === 'rpg' ? 4.2 : pkt.impactDetonate ? 3.2 : 2.15,
          pkt.isAirstrike,
          Boolean(pkt.impactDetonate),
          pkt.kind
        );
        this.net.broadcast({ ...pkt, ownerId: fromId, ownerName: owner.name, team: owner.team }, fromId);
        break;
      }

      case 'c4_detonate': {
        const owner = this.hostClients.get(fromId);
        if (!owner) break;
        this.effects.syncAttachedDeployables(this.vehicles);
        const blasts = this.effects.detonateOwnerC4Detailed(fromId);
        this.applyC4Blasts(blasts, fromId, owner.name, owner.team);
        this.net.broadcast({ type: 'c4_detonate', ownerId: fromId, ownerName: owner.name, team: owner.team }, fromId);
        break;
      }

      case 'deploy': {
        const dPos = new THREE.Vector3(pkt.x, pkt.y, pkt.z);
        this.effects.deployGadget(pkt.kind, dPos, fromId, pkt.ownerName, pkt.team);
        if (pkt.kind === 'medbag' || pkt.kind === 'ammobox' || pkt.kind === 'sensor') {
          this.effects.spawnHealBurst(
            dPos,
            pkt.kind === 'medbag' ? 0x34f5a8 : pkt.kind === 'ammobox' ? 0xfbbf24 : 0x38bdf8
          );
        }
        this.net.broadcast(pkt, fromId);
        break;
      }

      case 'uav': {
        if (pkt.team === this.player.team) {
          this.uavActiveTime = Math.max(this.uavActiveTime, pkt.duration);
          this.sound.playUavSonar();
          this.callbacks.onBannerToast(t('toastAllyUav'), this.player.team);
        }
        this.net.broadcast(pkt, fromId);
        break;
      }

      case 'vehicle_enter': {
        const driver = this.hostClients.get(fromId);
        const v = this.vehicles.find((veh) => veh.id === pkt.vehicleId);
        if (driver && v && v.alive && !v.driverId) {
          v.board(fromId, driver.name, driver.team, false);
        }
        break;
      }

      case 'vehicle_exit': {
        const v = this.vehicles.find((veh) => veh.id === pkt.vehicleId);
        if (v && v.driverId === fromId) {
          v.disembark();
        }
        break;
      }

      case 'vehicle_pose': {
        const v = this.vehicles.find((veh) => veh.id === pkt.vehicleId);
        if (v && v.alive && v.driverId === fromId) {
          const dx = pkt.x - v.pos.x;
          const dz = pkt.z - v.pos.z;
          v.pos.set(pkt.x, pkt.y, pkt.z);
          v.yaw = pkt.yaw;
          v.hullPitch = pkt.hullPitch;
          v.hullRoll = pkt.hullRoll;
          v.turretYaw = pkt.turretYaw;
          v.turretPitch = pkt.turretPitch;
          v.speed = pkt.speed !== undefined ? Math.max(-25, Math.min(40, pkt.speed)) : Math.hypot(dx, dz) * 20;
          v.vel.set(-Math.sin(v.yaw) * v.speed, 0, -Math.cos(v.yaw) * v.speed);
          v.syncTransforms();
        }
        break;
      }

      case 'vehicle_hit': {
        const shooter = this.hostClients.get(fromId);
        const v = this.vehicles.find((veh) => veh.id === pkt.vehicleId);
        if (shooter && v && v.alive) {
          const clampedAmt = Math.min(pkt.amount, 600);
          this.applyDamageToVehicle(
            v,
            clampedAmt,
            pkt.isSmallArms,
            pkt.isHeavyAp,
            pkt.isExplosive,
            pkt.rearHit,
            v.pos,
            fromId,
            shooter.name,
            shooter.team,
            pkt.weaponName
          );
        }
        break;
      }
    }
  }

  private handleClientPacket(pkt: NetPacket): void {
    switch (pkt.type) {
      case 'welcome': {
        this.lobbyRoster = pkt.roster;
        this.settings.mapId = pkt.mapId ?? 'outpost_kernel';
        this.settings.mode = pkt.mode;
        this.settings.difficulty = pkt.difficulty;
        this.settings.teamSize = pkt.teamSize;
        this.settings.mpBotsEnabled = pkt.botsEnabled;
        if (this.map.mapId !== this.settings.mapId) {
          this.loadMap(this.settings.mapId);
        }
        this.emitLobbyUpdate();
        if (pkt.matchRunning) {
          this.enterClientMatch(this.settings.mapId, pkt.mode, pkt.difficulty, pkt.teamSize, pkt.botsEnabled);
        }
        break;
      }

      case 'roster': {
        this.lobbyRoster = pkt.roster;
        this.settings.mapId = pkt.mapId ?? this.settings.mapId;
        this.settings.mode = pkt.mode;
        this.settings.mpBotsEnabled = pkt.botsEnabled;
        this.settings.teamSize = pkt.teamSize;
        if (this.state === 'menu' && this.map.mapId !== this.settings.mapId) {
          this.loadMap(this.settings.mapId);
        }
        this.emitLobbyUpdate();
        break;
      }

      case 'match_start': {
        this.enterClientMatch(pkt.mapId ?? 'outpost_kernel', pkt.mode, pkt.difficulty, pkt.teamSize, pkt.botsEnabled);
        break;
      }

      case 'world_state': {
        this.blueScore = pkt.blueScore;
        this.redScore = pkt.redScore;
        this.maxScore = pkt.maxScore;

        // Sync capture flags
        for (const nf of pkt.flags) {
          const f = this.flags.find((fl) => fl.id === nf.id);
          if (f) {
            f.owner = nf.owner;
            f.progress = nf.progress;
            f.contested = nf.contested;
            f.blueCount = nf.blueCount;
            f.redCount = nf.redCount;
            this.map.updateFlagVisual(f.id, f.owner, f.progress, f.contested);
          }
        }

        // Sync barrel alive visibility & colliders
        for (let i = 0; i < this.map.barrels.length; i++) {
          const alive = Boolean((pkt.barrelMask >>> i) & 1);
          const b = this.map.barrels[i];
          if (b.alive !== alive) {
            b.alive = alive;
            b.mesh.visible = alive;
            b.collider.enabled = alive;
          }
        }

        // Sync all remote players + host bots
        const seenIds = new Set<string>();
        for (const ent of pkt.entities) {
          if (ent.id === this.net.localPeerId) {
            // Trigger client killstreak progression on authoritative Host kill deltas!
            const killDelta = Math.max(0, ent.kills - this.player.kills);
            for (let k = 0; k < killDelta; k++) {
              const { unlockedStreak } = this.player.registerKill();
              if (unlockedStreak === 'uav') {
                this.callbacks.onBannerToast(t('toastStreakUav'), 'gold');
              } else if (unlockedStreak === 'airstrike') {
                this.callbacks.onBannerToast(t('toastStreakAir'), 'gold');
              } else if (unlockedStreak === 'armor') {
                this.callbacks.onBannerToast(t('toastStreakArmor'), 'gold');
              }
            }
            this.player.kills = ent.kills;
            this.player.score = ent.score;
            continue;
          }
          seenIds.add(ent.id);
          this.ensureRemoteSoldier(ent);
        }
        for (const [id, soldier] of this.remoteSoldiers.entries()) {
          if (!seenIds.has(id)) {
            soldier.dispose();
            this.remoteSoldiers.delete(id);
          }
        }

        // Sync military vehicles from Host (with smooth interpolation & enter-race rejection!)
        if (pkt.vehicles) {
          const lerpAng = (cur: number, tgt: number, a: number) => {
            let d = (tgt - cur) % (Math.PI * 2);
            if (d > Math.PI) d -= Math.PI * 2;
            if (d < -Math.PI) d += Math.PI * 2;
            return cur + d * a;
          };
          for (const nv of pkt.vehicles) {
            const v = this.vehicles.find((veh) => veh.id === nv.id);
            if (!v) continue;
            const wasAlive = v.alive;
            v.alive = nv.alive;
            v.hp = nv.hp;
            v.root.visible = nv.alive;
            v.setVisualTeam(nv.team);
            v.driverId = nv.driverId;
            if (nv.spotted) v.spottedTimer = Math.max(v.spottedTimer, 1.2);
            if (wasAlive && !nv.alive) {
              this.spawnVehicleWreck(v);
              this.effects.spawnExplosion(v.pos, 2.0);
              this.sound.playExplosion(
                v.pos.distanceTo(this.player.pos),
                computeStereoPan(v.pos, this.player.pos, this.player.yaw)
              );
              if (this.playerVehicle === v) {
                this.playerVehicle = null;
              }
            }
            // Reject optimistic local boarding if Host already assigned another driver!
            if (this.playerVehicle === v && nv.driverId !== null && nv.driverId !== this.net.localPeerId) {
              this.playerVehicle = null;
              this.player.pos.copy(v.getSafeExitPosition(this.map.collision, this.tmpVecA, this.vehicles, this.vehicleWrecks));
            }
            // Smoothly interpolate remote vehicle transforms to eliminate 20Hz visual jitter
            if (this.playerVehicle !== v && nv.alive) {
              const snapDistSq = (nv.x - v.pos.x) ** 2 + (nv.y - v.pos.y) ** 2 + (nv.z - v.pos.z) ** 2;
              const a = snapDistSq > 144 ? 1.0 : 0.42;
              v.pos.x += (nv.x - v.pos.x) * a;
              v.pos.y += (nv.y - v.pos.y) * a;
              v.pos.z += (nv.z - v.pos.z) * a;
              v.yaw = lerpAng(v.yaw, nv.yaw, a);
              v.hullPitch += (nv.hullPitch - v.hullPitch) * a;
              v.hullRoll += (nv.hullRoll - v.hullRoll) * a;
              v.turretYaw = lerpAng(v.turretYaw, nv.turretYaw, a);
              v.turretPitch += (nv.turretPitch - v.turretPitch) * a;
              v.syncTransforms();
            }
          }
        }
        break;
      }

      case 'shot': {
        const spec = WEAPONS[pkt.weaponId];
        const mPos = new THREE.Vector3(pkt.mx, pkt.my, pkt.mz);
        const ePos = new THREE.Vector3(pkt.ex, pkt.ey, pkt.ez);
        this.effects.spawnTracer(mPos, ePos, spec.bulletSpeed, pkt.team === 'blue' ? 0x7dd3fc : 0xff8a7a);
        if (!pkt.silent) {
          this.sound.playWeaponFire(
            spec.id,
            mPos.distanceTo(this.player.pos),
            computeStereoPan(mPos, this.player.pos, this.player.yaw)
          );
          const shooter = this.remoteSoldiers.get(pkt.shooterId);
          if (shooter) shooter.triggerFireVisual();
        }
        break;
      }

      case 'damage': {
        if (pkt.targetId !== this.net.localPeerId) break;
        this.applyDamageToPlayer(
          pkt.amount,
          new THREE.Vector3(pkt.fromX, this.player.pos.y, pkt.fromZ),
          pkt.attackerName,
          pkt.weaponName,
          undefined,
          pkt.attackerId,
          pkt.attackerTeam,
          pkt.headshot,
          pkt.armorPen ?? 0
        );
        break;
      }

      case 'grenade': {
        this.effects.throwGrenade(
          new THREE.Vector3(pkt.ox, pkt.oy, pkt.oz),
          new THREE.Vector3(pkt.vx, pkt.vy, pkt.vz),
          pkt.ownerId,
          pkt.ownerName,
          pkt.team,
          pkt.isAirstrike ? 4.5 : pkt.kind === 'rpg' ? 4.2 : pkt.impactDetonate ? 3.2 : 2.15,
          pkt.isAirstrike,
          Boolean(pkt.impactDetonate),
          pkt.kind
        );
        break;
      }

      case 'c4_detonate': {
        const blasts = this.effects.detonateOwnerC4(pkt.ownerId);
        for (const pos of blasts) {
          this.sound.playExplosion(
            pos.distanceTo(this.player.pos),
            computeStereoPan(pos, this.player.pos, this.player.yaw)
          );
        }
        break;
      }

      case 'deploy': {
        const dPos = new THREE.Vector3(pkt.x, pkt.y, pkt.z);
        this.effects.deployGadget(pkt.kind, dPos, pkt.ownerId, pkt.ownerName, pkt.team);
        if (pkt.kind === 'medbag' || pkt.kind === 'ammobox' || pkt.kind === 'sensor') {
          this.effects.spawnHealBurst(
            dPos,
            pkt.kind === 'medbag' ? 0x34f5a8 : pkt.kind === 'ammobox' ? 0xfbbf24 : 0x38bdf8
          );
        }
        break;
      }

      case 'barrel_boom': {
        const barrel = this.map.barrels.find((b) => b.colliderTag === pkt.tag);
        if (barrel && barrel.alive) {
          barrel.alive = false;
          barrel.mesh.visible = false;
          barrel.collider.enabled = false;
          this.effects.spawnExplosion(barrel.position, 1.35);
          this.sound.playExplosion(
            barrel.position.distanceTo(this.player.pos),
            computeStereoPan(barrel.position, this.player.pos, this.player.yaw)
          );
        }
        break;
      }

      case 'killfeed': {
        this.pushKillFeed(
          pkt.killerName,
          pkt.killerTeam,
          pkt.victimName,
          pkt.victimTeam,
          pkt.weaponName,
          pkt.headshot
        );
        break;
      }

      case 'uav': {
        if (pkt.team === this.player.team) {
          this.uavActiveTime = Math.max(this.uavActiveTime, pkt.duration);
          this.sound.playUavSonar();
          this.callbacks.onBannerToast(t('toastAllyUav'), this.player.team);
        }
        break;
      }

      case 'match_end': {
        this.blueScore = pkt.blueScore;
        this.redScore = pkt.redScore;
        this.finishMatch(pkt.winner);
        break;
      }

      case 'error': {
        this.lobbyStatus = pkt.message;
        this.lobbyError = true;
        this.emitLobbyUpdate();
        break;
      }
    }
  }

  private ensureRemoteSoldier(ent: NetEntityState): RemoteSoldier {
    const existing = this.remoteSoldiers.get(ent.id);
    if (existing) {
      existing.applyNetState(ent);
      return existing;
    }
    const shadows = QUALITY_PRESETS[this.settings.quality].shadows;
    const created = new RemoteSoldier(ent, this.tuxCache, this.scene, shadows);
    this.remoteSoldiers.set(ent.id, created);
    return created;
  }

  private clientTrackToEntity(c: HostClientTrack): NetEntityState {
    return {
      id: c.id,
      name: c.name,
      isBot: false,
      team: c.team,
      classId: c.classId,
      weaponId: c.weaponId,
      x: c.x,
      y: c.y,
      z: c.z,
      yaw: c.yaw,
      pitch: c.pitch,
      speed: c.speed,
      crouching: c.crouching,
      reloading: c.reloading,
      alive: c.alive,
      hp: c.hp,
      kills: c.kills,
      deaths: c.deaths,
      score: c.score,
      spotted: c.spottedTimer > 0,
      firing: c.firingTimer > 0,
    };
  }

  private applyHostAuthoritativeHit(
    attackerId: string,
    attackerName: string,
    attackerTeam: Team,
    weaponShort: string,
    targetId: string,
    damage: number,
    headshot: boolean,
    fromPos: THREE.Vector3,
    hitPoint: THREE.Vector3,
    armorPen = 0
  ): void {
    // 1. Target is the Host player
    if (targetId === this.net.localPeerId) {
      if (this.player.team === attackerTeam || !this.player.alive) return;
      this.applyDamageToPlayer(
        damage,
        fromPos,
        attackerName,
        weaponShort,
        undefined,
        attackerId,
        attackerTeam,
        headshot,
        armorPen
      );
      return;
    }

    // 2. Target is a Host AI bot
    const bot = this.activeBots.find((b) => b.id === targetId);
    if (bot) {
      if (!bot.alive || bot.team === attackerTeam) return;
      this.effects.spawnTuxHitFeathers(hitPoint, headshot);
      const died = bot.takeDamage(damage, armorPen);
      if (died) {
        this.awardAuthoritativeKill(attackerId, attackerName, attackerTeam, bot.name, bot.team, weaponShort, headshot);
      }
      return;
    }

    // 3. Target is another remote human Client
    const targetClient = this.hostClients.get(targetId);
    if (targetClient && targetClient.alive && targetClient.team !== attackerTeam) {
      this.effects.spawnTuxHitFeathers(hitPoint, headshot);
      this.net.sendToPeer(targetId, {
        type: 'damage',
        targetId,
        amount: damage,
        armorPen,
        fromX: fromPos.x,
        fromZ: fromPos.z,
        attackerId,
        attackerName,
        attackerTeam,
        weaponName: weaponShort,
        headshot,
      });
    }
  }

  private awardAuthoritativeKill(
    attackerId: string,
    attackerName: string,
    attackerTeam: Team,
    victimName: string,
    victimTeam: Team,
    weaponName: string,
    headshot: boolean
  ): void {
    const isTeamKillOrSuicide = attackerTeam === victimTeam;
    if (isTeamKillOrSuicide) {
      this.pushKillFeed(attackerName, attackerTeam, victimName, victimTeam, weaponName, headshot);
      if (this.net.isHost) {
        this.net.broadcast({
          type: 'killfeed',
          killerName: attackerName,
          killerTeam: attackerTeam,
          victimName,
          victimTeam,
          weaponName,
          headshot,
        });
      }
      if (this.settings.mode === 'conquest') {
        this.applyKillScore(victimTeam === 'blue' ? 'red' : 'blue');
      }
      return;
    }
    const pts = headshot ? 150 : 100;
    if (attackerId === this.net.localPeerId) {
      this.onLocalPlayerKillReward(victimName, victimTeam, weaponName, headshot);
    } else {
      const clientKiller = this.hostClients.get(attackerId);
      if (clientKiller) {
        clientKiller.kills++;
        clientKiller.score += pts;
      } else {
        const botKiller = this.bots.find((b) => b.id === attackerId);
        if (botKiller) {
          botKiller.kills++;
          botKiller.score += pts;
        }
      }
      this.pushKillFeed(attackerName, attackerTeam, victimName, victimTeam, weaponName, headshot);
      if (this.net.isHost) {
        this.net.broadcast({
          type: 'killfeed',
          killerName: attackerName,
          killerTeam: attackerTeam,
          victimName,
          victimTeam,
          weaponName,
          headshot,
        });
      }
      this.applyKillScore(attackerTeam);
    }
  }

  private broadcastWorldState(): void {
    if (!this.net.isHost || this.hostClients.size === 0) return;
    const entities: NetEntityState[] = [];

    // Local Host player (Tux rig faces +Z, camera faces -Z -> yaw + Math.PI!)
    entities.push({
      id: this.net.localPeerId,
      name: this.player.name,
      isBot: false,
      team: this.player.team,
      classId: this.player.classId,
      weaponId: this.player.currentAmmo.id,
      x: this.player.pos.x,
      y: this.player.pos.y,
      z: this.player.pos.z,
      yaw: this.player.yaw + Math.PI,
      pitch: this.player.pitch,
      speed: Math.hypot(this.player.vel.x, this.player.vel.z),
      crouching: this.player.crouching,
      reloading: this.player.reloading,
      alive: this.player.alive,
      hp: Math.ceil(this.player.hp),
      kills: this.player.kills,
      deaths: this.player.deaths,
      score: this.player.score,
      spotted: false,
      firing: this.localFireVisualTimer > 0,
    });

    // Connected remote clients
    for (const c of this.hostClients.values()) {
      entities.push(this.clientTrackToEntity(c));
    }

    // Host AI bots
    if (this.settings.mode !== 'freeroam' || this.freeRoamBotsEnabled) {
      for (const b of this.bots) {
        entities.push({
          id: b.id,
          name: b.name,
          isBot: true,
          team: b.team,
          classId: b.classId,
          weaponId: b.weaponId,
          x: b.pos.x,
          y: b.pos.y,
          z: b.pos.z,
          yaw: b.yaw,
          pitch: b.aimPitch,
          speed: Math.hypot(b.vel.x, b.vel.z),
          crouching: b.crouching,
          reloading: b.isReloading,
          alive: b.alive,
          hp: Math.ceil(b.hp),
          kills: b.kills,
          deaths: b.deaths,
          score: b.score,
          spotted: b.spottedTimer > 0,
          firing: b.fireVisibleTimer > 0,
        });
      }
    }

    let barrelMask = 0;
    for (let i = 0; i < Math.min(30, this.map.barrels.length); i++) {
      if (this.map.barrels[i].alive) barrelMask |= 1 << i;
    }

    const vehiclesNet: NetVehicleState[] = this.vehicles.map((v) => ({
      id: v.id,
      type: v.type,
      x: v.pos.x,
      y: v.pos.y,
      z: v.pos.z,
      yaw: v.yaw,
      hullPitch: v.hullPitch,
      hullRoll: v.hullRoll,
      turretYaw: v.turretYaw,
      turretPitch: v.turretPitch,
      hp: Math.ceil(v.hp),
      alive: v.alive,
      team: v.team,
      driverId: v.driverId,
      spotted: v.spottedTimer > 0,
    }));

    this.net.broadcast({
      type: 'world_state',
      final: this.state === 'gameover',
      blueScore: this.blueScore,
      redScore: this.redScore,
      maxScore: this.maxScore,
      barrelMask,
      flags: this.flags.map((f) => ({
        id: f.id,
        owner: f.owner,
        progress: f.progress,
        contested: f.contested,
        blueCount: f.blueCount,
        redCount: f.redCount,
      })),
      entities,
      vehicles: vehiclesNet,
    });
  }

  // =========================================================================
  // COMBAT: PLAYER SHOOTING, GRENADES, SPOT, KILLSTREAKS, EXPLOSIONS
  // =========================================================================
  private firePlayerWeapon(adsAlpha: number, isScoped = this.cachedIsScoped): void {
    const ammo = this.player.currentAmmo;
    const spec = this.player.currentWeapon;
    if (ammo.mag <= 0) {
      if (this.player.startReload()) {
        this.sound.playReloadClick('start');
      }
      return;
    }

    const eye = this.player.getEyePosition(this.tmpVecB);
    const muzzle = this.viewModel.getWorldMuzzlePos(this.tmpVecC);
    // Compute true pre-kick ballistic aim vector & spread BEFORE consumeShot() adds this shot's recoil!
    const aimYaw = this.player.yaw + this.player.recoilYawOffset + (isScoped ? this.scopeSwayX * 0.0022 : 0);
    const aimPitch = Math.max(
      -1.5,
      Math.min(1.5, this.player.pitch + this.player.recoilPitchOffset + (isScoped ? this.scopeSwayY * 0.0022 : 0))
    );
    const cp = Math.cos(aimPitch);
    const baseDir = this.tmpBaseDir.set(-Math.sin(aimYaw) * cp, Math.sin(aimPitch), -Math.cos(aimYaw) * cp).normalize();
    const spread = this.player.getCurrentSpread(adsAlpha);

    this.player.consumeShot();
    // Suppressed weapons (MPX / VSS) keep your minimap signature brief & stealthy!
    this.localFireVisualTimer = spec.suppressed ? 0.45 : 2.1;
    this.viewModel.triggerFire();
    this.sound.playWeaponFire(spec.id, 0);
    // Visceral per-weapon camera punch kick (heavy on SPAS-12, Saiga, AWP, PKM, Deagle!)
    this.hitstopShake = Math.min(0.28, Math.max(this.hitstopShake, spec.screenPunch * (1 - adsAlpha * 0.45)));

    const ejectPos = this.viewModel.getWorldEjectPos(this.tmpVecA);
    this.tmpCamRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.tmpCamUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    if (spec.id === 'pkm_sys') {
      this.tmpCamRight.negate(); // PKM authentic left-side brass ejection!
    } else if (spec.id === 'p90_gnu') {
      this.tmpCamUp.negate(); // FN P90 authentic downward shell drop!
      this.tmpCamRight.multiplyScalar(0.15);
    }
    this.effects.spawnShell(ejectPos, this.tmpCamRight, this.tmpCamUp);

    // Derive exact right/up basis orthogonal to pre-kick baseDir for isotropic cone spread
    this.tmpCamRight.set(Math.cos(aimYaw), 0, -Math.sin(aimYaw)).normalize();
    this.tmpCamUp.crossVectors(this.tmpCamRight, baseDir).normalize();

    // Alert nearby enemy AI bots to unsuppressed gunfire (making suppressed guns genuinely stealthy!)
    if (!spec.suppressed && !this.net.isClient) {
      for (let bi = 0; bi < this.activeBots.length; bi++) {
        const bot = this.activeBots[bi];
        if (bot.team !== this.player.team) bot.alertFromGunfire(eye);
      }
    }

    let anyHit = false;
    let anyHeadshot = false;
    let anyKill = false;
    const clientPelletDmg = this.net.isClient && spec.pellets > 1 ? new Map<string, number>() : null;

    for (let p = 0; p < spec.pellets; p++) {
      const dir = this.tmpPelletDir.copy(baseDir);
      if (spread > 0.0001) {
        let angle: number;
        let rad: number;
        if (spec.pellets > 1) {
          // Structured tactical buckshot choke: center core + inner ring + outer ring (no RNG center dead-zones!)
          if (p === 0) {
            angle = Math.random() * Math.PI * 2;
            rad = Math.random() * 0.22 * spread;
          } else if (p <= 3) {
            const sector = ((p - 1) / 3) * Math.PI * 2;
            angle = sector + (Math.random() - 0.5) * 0.62;
            rad = (0.34 + Math.random() * 0.22) * spread;
          } else {
            const outerCount = Math.max(1, spec.pellets - 4);
            const sector = ((p - 4) / outerCount) * Math.PI * 2 + 0.35;
            angle = sector + (Math.random() - 0.5) * 0.55;
            rad = (0.64 + Math.random() * 0.36) * spread;
          }
        } else {
          angle = Math.random() * Math.PI * 2;
          rad = Math.sqrt(Math.random()) * spread;
        }
        dir
          .addScaledVector(this.tmpCamRight, Math.cos(angle) * rad)
          .addScaledVector(this.tmpCamUp, Math.sin(angle) * rad)
          .normalize();
      }

      if (spec.ballistic) {
        this.spawnBallisticBullet(eye, muzzle, dir, spec, isScoped);
        continue;
      }

      const rayRange = Number.isFinite(spec.range) ? spec.range : 1500;
      const worldHit = this.map.collision.raycast(eye, dir, rayRange);
      const maxHitDist = worldHit ? worldHit.distance : rayRange;

      let hitBot: TuxBot | null = null;
      let hitRemote: RemoteSoldier | null = null;
      let hitVehicle: MilitaryVehicle | null = null;
      let hitVehicleRear = false;
      let hitVehicleNormal: THREE.Vector3 | null = null;
      let bestDist = maxHitDist;
      let hitHead = false;
      let hitZoneMult = 1.0;
      let hitPoint = worldHit ? worldHit.point : this.tmpVecD.copy(eye).addScaledVector(dir, rayRange);

      // 0. Check enemy military vehicles & scorched wreck tactical cover
      let hitWreckNormal: THREE.Vector3 | null = null;
      for (let wi = 0; wi < this.vehicleWrecks.length; wi++) {
        const wHit = this.vehicleWrecks[wi].raycastHitbox(eye, dir, bestDist);
        if (wHit && wHit.distance < bestDist) {
          bestDist = wHit.distance;
          hitPoint = wHit.point;
          hitWreckNormal = wHit.normal;
        }
      }
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const veh = this.vehicles[vi];
        if (!veh.alive || veh === this.playerVehicle) continue;
        const vHit = veh.raycastHitbox(eye, dir, bestDist);
        if (vHit && vHit.distance < bestDist) {
          bestDist = vHit.distance;
          hitVehicle = veh;
          hitVehicleRear = vHit.rearHit;
          hitVehicleNormal = vHit.normal;
          hitWreckNormal = null;
          hitPoint = vHit.point;
        }
      }

      // 1. Check local AI bots (Host / Solo)
      if (!this.net.isClient && (this.freeRoamBotsEnabled || this.settings.mode !== 'freeroam')) {
        for (let i = 0; i < this.bots.length; i++) {
          const bot = this.bots[i];
          if (!bot.alive || bot.team === this.player.team || bot.vehicleId !== null) continue;
          const res = raycastTuxHitbox(eye, dir, bot.pos, bot.crouching, bestDist, bot.yaw, bot.rig.bodyPivot.rotation.x);
          if (res && res.distance < bestDist) {
            bestDist = res.distance;
            hitBot = bot;
            hitRemote = null;
            hitVehicle = null;
            hitHead = res.headshot;
            hitZoneMult = res.damageMult;
            hitPoint = res.point;
          }
        }
      }

      // 2. Check remote friends / host-synced enemies
      for (const remote of this.remoteSoldiers.values()) {
        if (!remote.alive || remote.vehicleId || remote.team === this.player.team) continue;
        const res = raycastTuxHitbox(eye, dir, remote.pos, remote.crouching, bestDist, remote.rig.root.rotation.y, remote.rig.bodyPivot.rotation.x);
        if (res && res.distance < bestDist) {
          bestDist = res.distance;
          hitRemote = remote;
          hitBot = null;
          hitVehicle = null;
          hitHead = res.headshot;
          hitZoneMult = res.damageMult;
          hitPoint = res.point;
        }
      }

      this.effects.spawnTracer(muzzle, hitPoint, spec.bulletSpeed, spec.colorAccent);

      let sentDamage: number | undefined;
      let sentTargetId: string | undefined;
      let sentBarrelTag: string | undefined;

      if (hitVehicle) {
        this.effects.spawnImpact(hitPoint, hitVehicleNormal ?? this.tmpVecA.set(0, 1, 0), 'metal');
        if (hitVehicle.team !== this.player.team) {
          const dmg = computeBallisticDamage(spec, bestDist, false, 1.0);
          // Only true anti-materiel sniper caliber (.338 Lapua) counts as Heavy AP among infantry guns
          const isHeavyAp = spec.armorPen >= 0.8;
          if (this.net.isClient) {
            this.net.sendToHost({
              type: 'vehicle_hit',
              vehicleId: hitVehicle.id,
              amount: dmg,
              isSmallArms: !isHeavyAp,
              isHeavyAp,
              isExplosive: false,
              rearHit: hitVehicleRear,
              attackerId: this.net.localPeerId,
              attackerName: this.player.name,
              attackerTeam: this.player.team,
              weaponName: spec.shortName,
            });
            anyHit = true;
          } else {
            const res = this.applyDamageToVehicle(
              hitVehicle,
              dmg,
              !isHeavyAp,
              isHeavyAp,
              false,
              hitVehicleRear,
              hitPoint,
              this.net.localPeerId,
              this.player.name,
              this.player.team,
              spec.shortName
            );
            if (!res.ricochet) {
              anyHit = true;
              if (res.destroyed) anyKill = true;
            }
          }
        }
      } else if (hitBot) {
        anyHit = true;
        if (hitHead) anyHeadshot = true;
        const dmg = computeBallisticDamage(spec, bestDist, hitHead, hitZoneMult);
        this.effects.spawnTuxHitFeathers(hitPoint, hitHead);
        const died = hitBot.takeDamage(dmg, spec.armorPen);
        if (died) {
          anyKill = true;
          this.onLocalPlayerKillReward(hitBot.name, hitBot.team, spec.shortName, hitHead);
        }
      } else if (hitRemote) {
        anyHit = true;
        if (hitHead) anyHeadshot = true;
        const dmg = computeBallisticDamage(spec, bestDist, hitHead, hitZoneMult);
        this.effects.spawnTuxHitFeathers(hitPoint, hitHead);
        sentDamage = dmg;
        sentTargetId = hitRemote.id;

        if (this.net.isHost) {
          this.applyHostAuthoritativeHit(
            this.net.localPeerId,
            this.player.name,
            this.player.team,
            spec.shortName,
            hitRemote.id,
            dmg,
            hitHead,
            this.player.pos,
            hitPoint,
            spec.armorPen
          );
        } else {
          const totalDmg = clientPelletDmg ? (clientPelletDmg.get(hitRemote.id) ?? 0) + dmg : dmg;
          if (clientPelletDmg) clientPelletDmg.set(hitRemote.id, totalDmg);
          if (hitRemote.hp - totalDmg <= 0) {
            anyKill = true;
          }
        }
      } else if (hitWreckNormal) {
        this.effects.spawnImpact(hitPoint, hitWreckNormal, 'metal');
      } else if (worldHit) {
        this.effects.spawnImpact(worldHit.point, worldHit.normal, worldHit.surface);
        if (worldHit.tag && worldHit.tag.startsWith('barrel:')) {
          sentBarrelTag = worldHit.tag;
          if (!this.net.isClient) {
            this.detonateBarrelByTag(worldHit.tag, this.net.localPeerId, this.player.name, this.player.team);
          }
        }
      }

      // Broadcast or transmit shot over WebRTC
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'shot',
          shooterId: this.net.localPeerId,
          shooterName: this.player.name,
          team: this.player.team,
          weaponId: spec.id,
          mx: muzzle.x,
          my: muzzle.y,
          mz: muzzle.z,
          ex: hitPoint.x,
          ey: hitPoint.y,
          ez: hitPoint.z,
          hitTargetId: sentTargetId,
          headshot: hitHead,
          damage: sentDamage,
          barrelTag: sentBarrelTag,
          silent: p > 0 ? true : undefined,
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
    }

    if (anyHit) {
      this.sound.playHitmarker(anyHeadshot, anyKill);
      this.callbacks.onHitmarker(anyHeadshot, anyKill);
    }

    if (ammo.mag <= 0 && ammo.reserve > 0) {
      if (this.player.startReload()) {
        this.sound.playReloadClick('start');
      }
    }
  }

  private spawnBallisticBullet(
    eye: THREE.Vector3,
    muzzle: THREE.Vector3,
    aimDir: THREE.Vector3,
    spec: (typeof WEAPONS)[keyof typeof WEAPONS],
    isScoped: boolean
  ): void {
    const bSpec = spec.ballistic!;
    const vel = computeZeroedVelocity(aimDir, spec.bulletSpeed, bSpec, new THREE.Vector3());
    const mesh = new THREE.Mesh(this.ballisticBulletGeo, this.ballisticBulletMat);
    mesh.frustumCulled = false;

    // Smooth visual offset so tracer exits cleanly from barrel (hipfire) or slightly below lens (scoped)
    const muzzleOffset = isScoped
      ? new THREE.Vector3().copy(this.tmpCamUp).multiplyScalar(-0.06)
      : muzzle.clone().sub(eye);
    mesh.position.copy(eye).add(muzzleOffset);
    this.tmpVecD.copy(mesh.position).add(vel);
    mesh.lookAt(this.tmpVecD);
    this.scene.add(mesh);

    this.ballisticBullets.push({
      pos: eye.clone(),
      vel,
      origin: eye.clone(),
      muzzleOffset,
      spec,
      gravity: bSpec.gravity,
      drag: bSpec.drag,
      age: 0,
      maxAge: bSpec.maxFlightSec,
      traveledDist: 0,
      wakeAccum: 0,
      mesh,
    });
  }

  private clearBallisticBullets(): void {
    for (let i = 0; i < this.ballisticBullets.length; i++) {
      this.scene.remove(this.ballisticBullets[i].mesh);
    }
    this.ballisticBullets.length = 0;
  }

  private updateBallisticBullets(dt: number): void {
    if (this.ballisticBullets.length === 0) return;

    const nextPos = this.tmpVecA;
    const segDir = this.tmpVecB;
    const lookTarget = this.tmpVecC;

    for (let bi = this.ballisticBullets.length - 1; bi >= 0; bi--) {
      const b = this.ballisticBullets[bi];
      const segLen = stepBallisticBullet(b.pos, b.vel, dt, b.gravity, b.drag, nextPos);
      b.age += dt;

      if (segLen < 1e-5) {
        this.scene.remove(b.mesh);
        this.ballisticBullets.splice(bi, 1);
        continue;
      }

      segDir.subVectors(nextPos, b.pos).divideScalar(segLen);
      const worldHit = this.map.collision.raycast(b.pos, segDir, segLen);
      let bestDist = worldHit ? worldHit.distance : segLen;
      let hitBot: TuxBot | null = null;
      let hitRemote: RemoteSoldier | null = null;
      let hitVehicle: MilitaryVehicle | null = null;
      let hitVehicleRear = false;
      let hitVehicleNormal: THREE.Vector3 | null = null;
      let hitWreckNormal: THREE.Vector3 | null = null;
      let hitHead = false;
      let hitZoneMult = 1.0;
      let hitPoint = worldHit ? worldHit.point : nextPos;

      for (let wi = 0; wi < this.vehicleWrecks.length; wi++) {
        const wHit = this.vehicleWrecks[wi].raycastHitbox(b.pos, segDir, bestDist);
        if (wHit && wHit.distance < bestDist) {
          bestDist = wHit.distance;
          hitPoint = wHit.point;
          hitWreckNormal = wHit.normal;
        }
      }
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const veh = this.vehicles[vi];
        if (!veh.alive || veh === this.playerVehicle) continue;
        const vHit = veh.raycastHitbox(b.pos, segDir, bestDist);
        if (vHit && vHit.distance < bestDist) {
          bestDist = vHit.distance;
          hitVehicle = veh;
          hitVehicleRear = vHit.rearHit;
          hitVehicleNormal = vHit.normal;
          hitWreckNormal = null;
          hitPoint = vHit.point;
        }
      }

      if (!this.net.isClient && (this.freeRoamBotsEnabled || this.settings.mode !== 'freeroam')) {
        for (let i = 0; i < this.bots.length; i++) {
          const bot = this.bots[i];
          if (!bot.alive || bot.team === this.player.team || bot.vehicleId !== null) continue;
          const res = raycastTuxHitbox(
            b.pos,
            segDir,
            bot.pos,
            bot.crouching,
            bestDist,
            bot.yaw,
            bot.rig.bodyPivot.rotation.x
          );
          if (res && res.distance < bestDist) {
            bestDist = res.distance;
            hitBot = bot;
            hitRemote = null;
            hitVehicle = null;
            hitWreckNormal = null;
            hitHead = res.headshot;
            hitZoneMult = res.damageMult;
            hitPoint = res.point;
          }
        }
      }

      for (const remote of this.remoteSoldiers.values()) {
        if (!remote.alive || remote.vehicleId || remote.team === this.player.team) continue;
        const res = raycastTuxHitbox(
          b.pos,
          segDir,
          remote.pos,
          remote.crouching,
          bestDist,
          remote.rig.root.rotation.y,
          remote.rig.bodyPivot.rotation.x
        );
        if (res && res.distance < bestDist) {
          bestDist = res.distance;
          hitRemote = remote;
          hitBot = null;
          hitVehicle = null;
          hitWreckNormal = null;
          hitHead = res.headshot;
          hitZoneMult = res.damageMult;
          hitPoint = res.point;
        }
      }

      const impacted = Boolean(hitVehicle || hitBot || hitRemote || hitWreckNormal || worldHit);
      if (impacted) {
        const totalDist = b.traveledDist + bestDist;
        const spec = b.spec;
        let anyHit = false;
        let anyHeadshot = false;
        let anyKill = false;
        let sentDamage: number | undefined;
        let sentTargetId: string | undefined;
        let sentBarrelTag: string | undefined;

        if (hitVehicle) {
          this.effects.spawnImpact(hitPoint, hitVehicleNormal ?? this.tmpVecD.set(0, 1, 0), 'metal');
          if (hitVehicle.team !== this.player.team) {
            const dmg = computeBallisticDamage(spec, totalDist, false, 1.0);
            const isHeavyAp = spec.armorPen >= 0.8;
            if (this.net.isClient) {
              this.net.sendToHost({
                type: 'vehicle_hit',
                vehicleId: hitVehicle.id,
                amount: dmg,
                isSmallArms: !isHeavyAp,
                isHeavyAp,
                isExplosive: false,
                rearHit: hitVehicleRear,
                attackerId: this.net.localPeerId,
                attackerName: this.player.name,
                attackerTeam: this.player.team,
                weaponName: spec.shortName,
              });
              anyHit = true;
            } else {
              const res = this.applyDamageToVehicle(
                hitVehicle,
                dmg,
                !isHeavyAp,
                isHeavyAp,
                false,
                hitVehicleRear,
                hitPoint,
                this.net.localPeerId,
                this.player.name,
                this.player.team,
                spec.shortName
              );
              if (!res.ricochet) {
                anyHit = true;
                if (res.destroyed) anyKill = true;
              }
            }
          }
        } else if (hitBot) {
          anyHit = true;
          if (hitHead) anyHeadshot = true;
          const dmg = computeBallisticDamage(spec, totalDist, hitHead, hitZoneMult);
          this.effects.spawnTuxHitFeathers(hitPoint, hitHead);
          const died = hitBot.takeDamage(dmg, spec.armorPen);
          if (died) {
            anyKill = true;
            this.onLocalPlayerKillReward(hitBot.name, hitBot.team, spec.shortName, hitHead);
          }
        } else if (hitRemote) {
          anyHit = true;
          if (hitHead) anyHeadshot = true;
          const dmg = computeBallisticDamage(spec, totalDist, hitHead, hitZoneMult);
          this.effects.spawnTuxHitFeathers(hitPoint, hitHead);
          sentDamage = dmg;
          sentTargetId = hitRemote.id;

          if (this.net.isHost) {
            this.applyHostAuthoritativeHit(
              this.net.localPeerId,
              this.player.name,
              this.player.team,
              spec.shortName,
              hitRemote.id,
              dmg,
              hitHead,
              b.origin,
              hitPoint,
              spec.armorPen
            );
          } else if (hitRemote.hp - dmg <= 0) {
            anyKill = true;
          }
        } else if (hitWreckNormal) {
          this.effects.spawnImpact(hitPoint, hitWreckNormal, 'metal');
        } else if (worldHit) {
          this.effects.spawnImpact(worldHit.point, worldHit.normal, worldHit.surface);
          if (worldHit.tag && worldHit.tag.startsWith('barrel:')) {
            sentBarrelTag = worldHit.tag;
            if (!this.net.isClient) {
              this.detonateBarrelByTag(worldHit.tag, this.net.localPeerId, this.player.name, this.player.team);
            }
          }
        }

        if (this.net.isOnline) {
          const pkt: NetPacket = {
            type: 'shot',
            shooterId: this.net.localPeerId,
            shooterName: this.player.name,
            team: this.player.team,
            weaponId: spec.id,
            mx: b.origin.x,
            my: b.origin.y,
            mz: b.origin.z,
            ex: hitPoint.x,
            ey: hitPoint.y,
            ez: hitPoint.z,
            hitTargetId: sentTargetId,
            headshot: hitHead,
            damage: sentDamage,
            barrelTag: sentBarrelTag,
          };
          if (this.net.isClient) this.net.sendToHost(pkt);
          else this.net.broadcast(pkt);
        }

        if (anyHit) {
          this.sound.playHitmarker(anyHeadshot, anyKill);
          this.callbacks.onHitmarker(anyHeadshot, anyKill);
        }

        this.scene.remove(b.mesh);
        this.ballisticBullets.splice(bi, 1);
        continue;
      }

      // Advance bullet along parabolic trajectory
      b.pos.copy(nextPos);
      b.traveledDist += segLen;

      if (b.age >= b.maxAge || b.pos.y < -120) {
        this.scene.remove(b.mesh);
        this.ballisticBullets.splice(bi, 1);
        continue;
      }

      // Blend out initial visual muzzle offset smoothly over the first 40ms
      const offsetBlend = Math.max(0, 1 - b.age / 0.04);
      b.mesh.position.copy(b.pos).addScaledVector(b.muzzleOffset, offsetBlend);
      lookTarget.copy(b.mesh.position).add(b.vel);
      b.mesh.lookAt(lookTarget);

      // Scale luminous streak so it stays clearly readable even at 300-500m through the 4.5x scope
      const distFromCam = b.mesh.position.distanceTo(this.camera.position);
      const widthScale = 1 + Math.min(2.8, distFromCam * 0.0085);
      const lengthScale = Math.min(5.2, Math.max(1.4, b.vel.length() * 0.011));
      b.mesh.scale.set(widthScale, widthScale, lengthScale);

      // Subtle supersonic air-wake vapor trail to trace parabolic drop visually
      b.wakeAccum += dt;
      if (b.wakeAccum >= 0.024 && b.traveledDist > 8) {
        b.wakeAccum = 0;
        this.effects.spawnBulletWake(b.mesh.position, b.spec.colorAccent);
      }
    }
  }

  private onLocalPlayerKillReward(victimName: string, victimTeam: Team, weaponName: string, headshot: boolean): void {
    const pts = headshot ? 150 : 100;
    this.player.score += pts;
    const { unlockedStreak } = this.player.registerKill();
    this.pushKillFeed(this.player.name, this.player.team, victimName, victimTeam, weaponName, headshot);
    if (this.net.isHost) {
      this.net.broadcast({
        type: 'killfeed',
        killerName: this.player.name,
        killerTeam: this.player.team,
        victimName,
        victimTeam,
        weaponName,
        headshot,
      });
    }
    this.callbacks.onScorePopup(
      headshot ? t('popupHeadshot', { pts, name: victimName }) : t('popupKill', { pts, name: victimName }),
      headshot
    );

    if (unlockedStreak === 'uav') {
      this.callbacks.onBannerToast(t('toastStreakUav'), 'gold');
    } else if (unlockedStreak === 'airstrike') {
      this.callbacks.onBannerToast(t('toastStreakAir'), 'gold');
    } else if (unlockedStreak === 'armor') {
      this.callbacks.onBannerToast(t('toastStreakArmor'), 'gold');
    }

    this.applyKillScore(this.player.team);
  }

  private handleBotShot(ev: BotShotEvent): void {
    const spec = WEAPONS[ev.weaponId];
    const distToPlayer = ev.origin.distanceTo(this.player.pos);
    const pan = computeStereoPan(ev.origin, this.player.pos, this.player.yaw);
    this.sound.playWeaponFire(spec.id, distToPlayer, pan);

    const pelletCount = Math.max(1, spec.pellets);
    const muzzle = ev.bot.rig.getWorldMuzzlePos(this.tmpVecA).clone();
    const baseDir = ev.dir.clone();
    const playerDmgMult = getBotPlayerDamageMult(this.settings.difficulty);

    // Aggregate multi-pellet hits per victim so shotguns don't stack N× sounds/shake/min-clamps!
    let totalPlayerRaw = 0;
    let playerAnyHead = false;
    const clientHits = pelletCount > 1 ? new Map<HostClientTrack, { raw: number; head: boolean }>() : null;
    const botHits = pelletCount > 1 ? new Map<TuxBot, { raw: number; head: boolean }>() : null;

    for (let pelletIdx = 0; pelletIdx < pelletCount; pelletIdx++) {
      const shotDir = this.tmpPelletDir.copy(baseDir);
      if (pelletCount > 1) {
        const cone = spec.hipSpread * 0.92;
        shotDir.x += (Math.random() - 0.5) * cone * 2;
        shotDir.y += (Math.random() - 0.5) * cone * 2;
        shotDir.z += (Math.random() - 0.5) * cone * 2;
        shotDir.normalize();
      }

      const botRayRange = Number.isFinite(spec.range) ? spec.range : 1200;
      const worldHit = this.map.collision.raycast(ev.origin, shotDir, botRayRange);
      let maxDist = worldHit ? worldHit.distance : botRayRange;
      let endPt = worldHit ? worldHit.point : ev.origin.clone().addScaledVector(shotDir, botRayRange);

      let hitPlayer = false;
      let hitBot: TuxBot | null = null;
      let hitClient: HostClientTrack | null = null;
      let hitVehicle: MilitaryVehicle | null = null;
      let hitVehicleRear = false;
      let hitHead = false;
      let hitZoneMult = 1.0;

      // 0. Check ALL alive vehicles (including friendly/neutral for occlusion!) & scorched wrecks
      for (let wi = 0; wi < this.vehicleWrecks.length; wi++) {
        const wHit = this.vehicleWrecks[wi].raycastHitbox(ev.origin, shotDir, maxDist);
        if (wHit && wHit.distance < maxDist) {
          maxDist = wHit.distance;
          endPt = wHit.point;
        }
      }
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const veh = this.vehicles[vi];
        if (!veh.alive) continue;
        const vh = veh.raycastHitbox(ev.origin, shotDir, maxDist);
        if (vh && vh.distance < maxDist) {
          maxDist = vh.distance;
          endPt = vh.point;
          hitVehicle = veh;
          hitVehicleRear = vh.rearHit;
        }
      }

      // 1. Check Host human player (only when on foot; vehicle armor protects occupant!)
      if (ev.bot.team !== this.player.team && this.player.alive && !this.playerVehicle) {
        const pRes = raycastTuxHitbox(
          ev.origin,
          shotDir,
          this.player.pos,
          this.player.crouching || this.player.sliding,
          maxDist,
          this.player.yaw + Math.PI
        );
        if (pRes && pRes.distance < maxDist) {
          maxDist = pRes.distance;
          endPt = pRes.point;
          hitPlayer = true;
          hitVehicle = null;
          hitHead = pRes.headshot;
          hitZoneMult = pRes.damageMult;
        } else if (pelletIdx === 0) {
          const pEye = this.player.getEyePosition(this.tmpVecA);
          const toEyeX = pEye.x - ev.origin.x;
          const toEyeY = pEye.y - ev.origin.y;
          const toEyeZ = pEye.z - ev.origin.z;
          const proj = toEyeX * shotDir.x + toEyeY * shotDir.y + toEyeZ * shotDir.z;
          if (proj > 2.0 && proj < maxDist) {
            const dx = toEyeX - shotDir.x * proj;
            const dy = toEyeY - shotDir.y * proj;
            const dz = toEyeZ - shotDir.z * proj;
            const missDist = Math.hypot(dx, dy, dz);
            if (missDist < 3.4) {
              this.sound.playBulletWhiz(1 - missDist / 3.6);
            }
          }
        }
      }

      // 2. Check remote human clients on Host
      for (const c of this.hostClients.values()) {
        if (!c.alive || this.remoteSoldiers.get(c.id)?.vehicleId || c.team === ev.bot.team) continue;
        const rPos = this.tmpVecC.set(c.x, c.y, c.z);
        const cRes = raycastTuxHitbox(ev.origin, shotDir, rPos, c.crouching, maxDist, c.yaw);
        if (cRes && cRes.distance < maxDist) {
          maxDist = cRes.distance;
          endPt = cRes.point;
          hitClient = c;
          hitPlayer = false;
          hitVehicle = null;
          hitHead = cRes.headshot;
          hitZoneMult = cRes.damageMult;
        }
      }

      // 3. Check enemy bots on foot
      for (let i = 0; i < this.bots.length; i++) {
        const other = this.bots[i];
        if (!other.alive || other.team === ev.bot.team || other.vehicleId !== null) continue;
        const bRes = raycastTuxHitbox(
          ev.origin,
          shotDir,
          other.pos,
          other.crouching,
          maxDist,
          other.yaw,
          other.rig.bodyPivot.rotation.x
        );
        if (bRes && bRes.distance < maxDist) {
          maxDist = bRes.distance;
          endPt = bRes.point;
          hitBot = other;
          hitPlayer = false;
          hitClient = null;
          hitVehicle = null;
          hitHead = bRes.headshot;
          hitZoneMult = bRes.damageMult;
        }
      }

      if (distToPlayer < 120 && (pelletCount === 1 || pelletIdx < 4)) {
        this.effects.spawnTracer(muzzle, endPt, spec.bulletSpeed * 0.9, ev.bot.team === 'blue' ? 0x7dd3fc : 0xff8a7a);
      }

      if (this.net.isHost && pelletIdx === 0) {
        this.net.broadcast({
          type: 'shot',
          shooterId: ev.bot.id,
          shooterName: ev.bot.name,
          team: ev.bot.team,
          weaponId: ev.weaponId,
          mx: muzzle.x,
          my: muzzle.y,
          mz: muzzle.z,
          ex: endPt.x,
          ey: endPt.y,
          ez: endPt.z,
        });
      }

      if (hitVehicle) {
        if (hitVehicle.team && hitVehicle.team !== ev.bot.team) {
          const raw = computeBallisticDamage(spec, maxDist, false, 1.0);
          const isHeavyAp = spec.armorPen >= 0.8;
          this.applyDamageToVehicle(
            hitVehicle,
            raw,
            !isHeavyAp,
            isHeavyAp,
            false,
            hitVehicleRear,
            endPt,
            ev.bot.id,
            ev.bot.name,
            ev.bot.team,
            spec.shortName
          );
        }
      } else if (hitPlayer) {
        const raw = computeBallisticDamage(spec, maxDist, hitHead, hitZoneMult);
        totalPlayerRaw += raw;
        if (hitHead) playerAnyHead = true;
      } else if (hitClient) {
        const raw = computeBallisticDamage(spec, maxDist, hitHead, hitZoneMult);
        if (clientHits) {
          const prev = clientHits.get(hitClient);
          if (prev) {
            prev.raw += raw;
            if (hitHead) prev.head = true;
          } else {
            clientHits.set(hitClient, { raw, head: hitHead });
          }
        } else {
          const fairDmg = Math.max(4, Math.round(raw * playerDmgMult));
          this.net.sendToPeer(hitClient.id, {
            type: 'damage',
            targetId: hitClient.id,
            amount: fairDmg,
            armorPen: spec.armorPen,
            fromX: ev.bot.pos.x,
            fromZ: ev.bot.pos.z,
            attackerId: ev.bot.id,
            attackerName: ev.bot.name,
            attackerTeam: ev.bot.team,
            weaponName: spec.shortName,
            headshot: hitHead,
          });
        }
      } else if (hitBot) {
        const dmg = computeBallisticDamage(spec, maxDist, hitHead, hitZoneMult);
        if (distToPlayer < 75 && pelletIdx < 2) this.effects.spawnTuxHitFeathers(endPt, hitHead);
        if (botHits) {
          const prev = botHits.get(hitBot);
          if (prev) {
            prev.raw += dmg;
            if (hitHead) prev.head = true;
          } else {
            botHits.set(hitBot, { raw: dmg, head: hitHead });
          }
        } else {
          const died = hitBot.takeDamage(dmg, spec.armorPen);
          if (died) {
            this.awardAuthoritativeKill(ev.bot.id, ev.bot.name, ev.bot.team, hitBot.name, hitBot.team, spec.shortName, hitHead);
          }
        }
      } else if (worldHit) {
        if (distToPlayer < 65 && pelletIdx < 2) {
          this.effects.spawnImpact(worldHit.point, worldHit.normal, worldHit.surface);
        }
        if (worldHit.tag && worldHit.tag.startsWith('barrel:')) {
          this.detonateBarrelByTag(worldHit.tag, ev.bot.id, ev.bot.name, ev.bot.team);
        }
      }
    }

    if (totalPlayerRaw > 0) {
      const fairDmg = Math.max(4, Math.round(totalPlayerRaw * playerDmgMult));
      this.applyDamageToPlayer(
        fairDmg,
        ev.bot.pos,
        ev.bot.name,
        spec.shortName,
        ev.bot,
        ev.bot.id,
        ev.bot.team,
        playerAnyHead,
        spec.armorPen,
        'ballistic'
      );
    }
    if (clientHits) {
      for (const [c, agg] of clientHits.entries()) {
        const fairDmg = Math.max(4, Math.round(agg.raw * playerDmgMult));
        this.net.sendToPeer(c.id, {
          type: 'damage',
          targetId: c.id,
          amount: fairDmg,
          armorPen: spec.armorPen,
          fromX: ev.bot.pos.x,
          fromZ: ev.bot.pos.z,
          attackerId: ev.bot.id,
          attackerName: ev.bot.name,
          attackerTeam: ev.bot.team,
          weaponName: spec.shortName,
          headshot: agg.head,
        });
      }
    }
    if (botHits) {
      for (const [b, agg] of botHits.entries()) {
        const died = b.takeDamage(agg.raw, spec.armorPen);
        if (died) {
          this.awardAuthoritativeKill(ev.bot.id, ev.bot.name, ev.bot.team, b.name, b.team, spec.shortName, agg.head);
        }
      }
    }
  }

  private applyDamageToPlayer(
    dmg: number,
    sourcePos: THREE.Vector3,
    attackerName: string,
    weaponName: string,
    attackerBot?: TuxBot,
    attackerId = 'enemy',
    attackerTeam?: Team,
    headshot = false,
    armorPen = 0,
    damageKind: DamageKind = 'ballistic'
  ): void {
    if (!this.player.alive) return;

    // Assault Slot 3 SHIELD-OS: blocks 80% (90% braced) of frontal incoming ballistic fire (never explosives/rams/melee)!
    const dx = sourcePos.x - this.player.pos.x;
    const dz = sourcePos.z - this.player.pos.z;
    let finalDmg = dmg;
    if (shouldShieldBlockDamage(this.player.isHoldingShield, damageKind, dx, dz, this.player.yaw)) {
      const blockRatio = this.player.isBracingShield ? 0.9 : 0.8;
      finalDmg = Math.max(1, Math.round(dmg * (1 - blockRatio)));
      this.sound.playShieldClang();
      this.viewModel.triggerShieldBlockHit();
      const eye = this.player.getEyePosition(this.tmpVecA);
      const camFwd = this.camera.getWorldDirection(this.tmpVecB);
      const sparkPos = this.tmpVecC.copy(eye).addScaledVector(camFwd, 0.85);
      const sparkNorm = this.tmpVecD.copy(camFwd).negate();
      this.effects.spawnShieldSparks(sparkPos, sparkNorm);
      this.hitstopShake = Math.min(0.14, this.hitstopShake + 0.045);
      if (this.elapsed - this.lastShieldBlockPopupAt > 1.4) {
        this.lastShieldBlockPopupAt = this.elapsed;
        this.player.score += 10;
        this.callbacks.onScorePopup(t('popupShieldBlock'), false);
      }
    }

    if (finalDmg === dmg) {
      this.sound.playDamageTaken();
      this.hitstopShake = Math.min(0.18, this.hitstopShake + 0.08);
    }

    const worldAngle = Math.atan2(dx, -dz);
    const relAngle = worldAngle + this.player.yaw;
    this.callbacks.onDamageDirection(relAngle);

    const died = this.player.takeDamage(finalDmg, this.elapsed, armorPen);
    if (died) {
      if (this.playerVehicle) {
        const diedVehId = this.playerVehicle.id;
        this.playerVehicle.disembark();
        this.playerVehicle = null;
        if (this.net.isClient) {
          this.net.sendToHost({ type: 'vehicle_exit', vehicleId: diedVehId, driverId: this.net.localPeerId });
        } else if (this.net.isHost) {
          this.net.broadcast({ type: 'vehicle_exit', vehicleId: diedVehId, driverId: this.net.localPeerId });
        }
      }
      this.clearHeldInputs();
      this.respawnCountdown = this.settings.mode === 'freeroam' ? 1.5 : 3.5;
      this.lastKillerText = `${attackerName} • ${weaponName}`;
      const killerTeam: Team = attackerTeam ?? (this.player.team === 'blue' ? 'red' : 'blue');
      const isSelfOrTeamKill = killerTeam === this.player.team || attackerId === this.net.localPeerId;

      if (this.net.isClient) {
        this.net.sendToHost({
          type: 'player_died',
          victimId: this.net.localPeerId,
          attackerId,
          attackerName,
          attackerTeam: killerTeam,
          weaponName,
          headshot,
        });
      } else {
        if (!isSelfOrTeamKill) {
          const botKiller = attackerBot ?? this.bots.find((b) => b.id === attackerId);
          if (botKiller) {
            botKiller.kills++;
            botKiller.score += 100;
          } else {
            const clientKiller = this.hostClients.get(attackerId);
            if (clientKiller) {
              clientKiller.kills++;
              clientKiller.score += headshot ? 150 : 100;
            }
          }
        }
        this.pushKillFeed(attackerName, killerTeam, this.player.name, this.player.team, weaponName, headshot);
        if (this.net.isHost) {
          this.net.broadcast({
            type: 'killfeed',
            killerName: attackerName,
            killerTeam,
            victimName: this.player.name,
            victimTeam: this.player.team,
            weaponName,
            headshot,
          });
        }
        if (!isSelfOrTeamKill) {
          this.applyKillScore(killerTeam);
        } else if (this.settings.mode === 'conquest') {
          this.applyKillScore(this.player.team === 'blue' ? 'red' : 'blue');
        }
      }
      this.releasePointerLock();
    }
  }

  private detonateBarrelByTag(tag: string, ownerId: string, ownerName: string, team: Team): void {
    const barrel = this.map.barrels.find((b) => b.colliderTag === tag && b.alive);
    if (!barrel) return;
    barrel.alive = false;
    barrel.respawnTimer = 42;
    barrel.mesh.visible = false;
    barrel.collider.enabled = false;
    this.effects.spawnExplosion(barrel.position, 1.35);
    if (this.net.isHost) {
      this.net.broadcast({ type: 'barrel_boom', tag, ownerId, ownerName, team });
    }
    this.applyExplosionDamage(barrel.position, 9.5, 140, ownerId, ownerName, team, t('wepBarrel'), true);
  }

  private handleGrenadeDetonate(g: ActiveGrenade): void {
    // On clients, Host is authoritative for explosion damage; clients only render VFX & audio!
    if (this.net.isClient) {
      const distPlayer = g.pos.distanceTo(this.player.pos);
      const pan = computeStereoPan(g.pos, this.player.pos, this.player.yaw);
      this.sound.playExplosion(distPlayer, pan);
      if (distPlayer < 26) {
        this.hitstopShake = Math.min(0.28, this.hitstopShake + (1 - distPlayer / 26) * 0.24);
      }
      return;
    }
    this.applyExplosionDamage(
      g.pos,
      g.radius,
      g.maxDamage,
      g.ownerId,
      g.ownerName,
      g.team,
      g.isAirstrike
        ? t('wepAirstrike')
        : g.kind === 'tank_shell'
          ? t('wepTankCannon')
          : g.kind === 'ifv_shell'
            ? t('wepIfvAutocannon')
            : g.kind === 'atgm'
              ? t('wepAtgm')
              : g.kind === 'rpg'
                ? t('wepRpg')
                : g.impactDetonate
                  ? t('wepUbgl')
                  : t('wepFrag'),
      false,
      g.directHitVehicleId
    );
  }

  private handleDirectProjectileStep(g: ActiveGrenade, nextPos: THREE.Vector3): boolean {
    const seg = this.tmpVecD.subVectors(nextPos, g.pos);
    const segLen = seg.length();
    if (segLen < 0.005) return false;
    const dir = seg.divideScalar(segLen);

    let hitPlayer = false;
    let hitBot: TuxBot | null = null;
    let hitRemote: RemoteSoldier | null = null;
    let hitVehicle: MilitaryVehicle | null = null;
    let hitVehicleRear = false;
    let hitVehiclePart: 'hull' | 'turret' = 'hull';
    let hitVehicleNormal: THREE.Vector3 | null = null;
    let hitWreckNormal: THREE.Vector3 | null = null;
    let bestDist = segLen + 0.35;
    let hitPoint = nextPos;
    let hitHeadshot = false;

    const allowAnyTeamVehicle = g.kind === 'c4_flight' || g.kind === 'frag' || g.kind === 'knife';

    // 0a. Solid burned-out vehicle wrecks block rockets, shells, grenades, C4 & knives!
    for (let wi = 0; wi < this.vehicleWrecks.length; wi++) {
      const wHit = this.vehicleWrecks[wi].raycastHitbox(g.pos, dir, bestDist);
      if (wHit && wHit.distance < bestDist) {
        bestDist = wHit.distance;
        hitPoint = wHit.point;
        hitWreckNormal = wHit.normal;
      }
    }

    // 0b. Direct hit check against live vehicles (Sticky C4, Frag bounce, Knife sparks, UBGL, RPG, ATGM, Tank/IFV shells!)
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const veh = this.vehicles[vi];
      if (!veh.alive) continue;
      if (veh.driverId === g.ownerId) continue;
      if (!allowAnyTeamVehicle && veh.team === g.team) continue;
      const vHit = veh.raycastHitbox(g.pos, dir, bestDist);
      if (vHit && vHit.distance < bestDist) {
        bestDist = vHit.distance;
        hitVehicle = veh;
        hitVehicleRear = vHit.rearHit;
        hitVehiclePart = vHit.part;
        hitVehicleNormal = vHit.normal;
        hitWreckNormal = null;
        hitPoint = vHit.point;
      }
    }

    // Frag grenades & flying C4 only interact directly with vehicles (not soldier hitboxes)
    if (g.kind !== 'c4_flight' && g.kind !== 'frag') {
      // Check local human player when on foot (vehicle armor protects occupant!)
      if (this.player.alive && !this.playerVehicle && g.team !== this.player.team && g.ownerId !== this.net.localPeerId) {
        const pRes = raycastTuxHitbox(
          g.pos,
          dir,
          this.player.pos,
          this.player.crouching,
          bestDist,
          this.player.yaw + Math.PI
        );
        if (pRes && pRes.distance < bestDist) {
          bestDist = pRes.distance;
          hitPlayer = true;
          hitBot = null;
          hitRemote = null;
          hitVehicle = null;
          hitPoint = pRes.point;
          hitHeadshot = pRes.headshot;
        }
      }
      if (!this.net.isClient && (this.freeRoamBotsEnabled || this.settings.mode !== 'freeroam')) {
        for (let i = 0; i < this.bots.length; i++) {
          const bot = this.bots[i];
          if (!bot.alive || bot.team === g.team || bot.vehicleId !== null) continue;
          const res = raycastTuxHitbox(g.pos, dir, bot.pos, bot.crouching, bestDist, bot.yaw);
          if (res && res.distance < bestDist) {
            bestDist = res.distance;
            hitBot = bot;
            hitPlayer = false;
            hitRemote = null;
            hitVehicle = null;
            hitPoint = res.point;
            hitHeadshot = res.headshot;
          }
        }
      }
      for (const remote of this.remoteSoldiers.values()) {
        if (!remote.alive || remote.vehicleId || remote.team === g.team) continue;
        const res = raycastTuxHitbox(g.pos, dir, remote.pos, remote.crouching, bestDist, remote.rig.root.rotation.y);
        if (res && res.distance < bestDist) {
          bestDist = res.distance;
          hitRemote = remote;
          hitPlayer = false;
          hitBot = null;
          hitVehicle = null;
          hitPoint = res.point;
          hitHeadshot = res.headshot;
        }
      }
    }

    if (!hitPlayer && !hitBot && !hitRemote && !hitVehicle && !hitWreckNormal) return false;

    // Burned-out vehicle wreck collision (C4 stick, knife stick, frag bounce, ordnance detonate)
    if (hitWreckNormal && !hitVehicle && !hitPlayer && !hitBot && !hitRemote) {
      if (g.kind === 'c4_flight') {
        const stickPos = hitPoint.clone().addScaledVector(hitWreckNormal, 0.025);
        this.effects.deployGadget('c4', stickPos, g.ownerId, g.ownerName, g.team, hitWreckNormal);
        this.sound.playC4Stick(stickPos.distanceTo(this.player.pos), computeStereoPan(stickPos, this.player.pos, this.player.yaw));
        return true;
      }
      if (g.kind === 'knife') {
        this.effects.spawnImpact(hitPoint, hitWreckNormal, 'metal');
        this.effects.spawnStuckKnife(hitPoint, dir);
        this.sound.playKnifeImpact('metal', hitPoint.distanceTo(this.player.pos), computeStereoPan(hitPoint, this.player.pos, this.player.yaw));
        return true;
      }
      if (g.kind === 'frag') {
        g.pos.copy(hitPoint).addScaledVector(hitWreckNormal, 0.16);
        const vn = g.vel.dot(hitWreckNormal);
        if (vn < 0) {
          g.vel.addScaledVector(hitWreckNormal, -1.55 * vn);
          g.vel.multiplyScalar(0.58);
        }
        this.effects.spawnImpact(hitPoint, hitWreckNormal, 'metal');
        return false;
      }
      g.pos.copy(hitPoint);
      this.effects.spawnImpact(hitPoint, hitWreckNormal, 'metal');
      const blastScale = g.kind === 'tank_shell' ? 1.6 : g.kind === 'ifv_shell' ? 0.65 : g.kind === 'rpg' || g.kind === 'atgm' ? 1.35 : 1.0;
      this.effects.spawnExplosion(hitPoint, blastScale);
      this.handleGrenadeDetonate(g);
      return true;
    }

    // Sticky C4 attaches directly to the vehicle's hull or rotating turret and rides along with it!
    if (hitVehicle && g.kind === 'c4_flight') {
      const normal = hitVehicleNormal ?? this.tmpVecA.set(0, 1, 0);
      const stickPos = hitPoint.clone().addScaledVector(normal, 0.025);
      this.effects.deployGadgetOnVehicle(
        'c4',
        hitVehicle,
        hitVehiclePart,
        stickPos,
        normal,
        g.ownerId,
        g.ownerName,
        g.team,
        hitVehicleRear
      );
      if (stickPos.distanceTo(this.player.pos) < 42) {
        this.sound.playC4Stick();
      }
      if (g.ownerId === this.net.localPeerId) {
        this.callbacks.onScorePopup(
          t('popupC4StuckVehicle', { name: getVehicleText(hitVehicle.type).shortName }),
          true
        );
      }
      return true;
    }

    // Frag grenades bounce realistically off armored vehicle plates!
    if (hitVehicle && g.kind === 'frag') {
      const normal = hitVehicleNormal ?? this.tmpVecA.set(0, 1, 0);
      g.pos.copy(hitPoint).addScaledVector(normal, 0.16);
      const vn = g.vel.dot(normal);
      if (vn < 0) {
        g.vel.addScaledVector(normal, -1.55 * vn);
        g.vel.multiplyScalar(0.58);
      }
      this.effects.spawnImpact(hitPoint, normal, 'metal');
      return false;
    }

    // Throwing knives glance off vehicle armor with metallic sparks
    if (hitVehicle && g.kind === 'knife') {
      const normal = hitVehicleNormal ?? this.tmpVecA.set(0, 1, 0);
      this.effects.spawnImpact(hitPoint, normal, 'metal');
      this.sound.playArmorRicochet(hitPoint.distanceTo(this.player.pos));
      return true;
    }

    g.pos.copy(hitPoint);

    if (hitVehicle) {
      g.directHitVehicleId = hitVehicle.id;
      const directArmorDmg =
        g.kind === 'tank_shell'
          ? 230
          : g.kind === 'atgm'
            ? 195
            : g.kind === 'rpg'
              ? 190
              : g.kind === 'ubgl'
                ? 135
                : g.kind === 'ifv_shell'
                  ? 54
                  : 95;
      const wepLabel =
        g.kind === 'tank_shell'
          ? t('wepTankCannon')
          : g.kind === 'ifv_shell'
            ? t('wepIfvAutocannon')
            : g.kind === 'atgm'
              ? t('wepAtgm')
              : g.kind === 'ubgl'
                ? t('wepUbgl')
                : t('wepRpg');
      if (this.net.isClient && g.ownerId === this.net.localPeerId) {
        this.net.sendToHost({
          type: 'vehicle_hit',
          vehicleId: hitVehicle.id,
          amount: directArmorDmg,
          isSmallArms: false,
          isHeavyAp: false,
          isExplosive: true,
          rearHit: hitVehicleRear,
          attackerId: g.ownerId,
          attackerName: g.ownerName,
          attackerTeam: g.team,
          weaponName: wepLabel,
        });
        this.sound.playHitmarker(hitVehicleRear, false);
        this.callbacks.onHitmarker(hitVehicleRear, false);
      } else if (!this.net.isClient) {
        const res = this.applyDamageToVehicle(
          hitVehicle,
          directArmorDmg,
          false,
          false,
          true,
          hitVehicleRear,
          hitPoint,
          g.ownerId,
          g.ownerName,
          g.team,
          wepLabel
        );
        if (g.ownerId === this.net.localPeerId && !res.ricochet) {
          this.sound.playHitmarker(res.rearCrit, res.destroyed);
          this.callbacks.onHitmarker(res.rearCrit, res.destroyed);
        }
      }
      if (g.kind === 'rpg' && g.ownerId === this.net.localPeerId) {
        this.player.score += 50;
        this.callbacks.onScorePopup(t('popupRpgDirectHit'), true);
      }
      return true;
    }

    if (hitPlayer && g.kind === 'knife') {
      const dmg = hitHeadshot ? 160 : 115;
      this.effects.spawnTuxHitFeathers(hitPoint, hitHeadshot);
      this.applyDamageToPlayer(dmg, g.pos, g.ownerName, t('wepKnife'), undefined, g.ownerId, g.team, hitHeadshot, 0.75, 'melee');
      return true;
    }

    if (g.kind === 'rpg' && g.ownerId === this.net.localPeerId) {
      this.player.score += 50;
      this.callbacks.onScorePopup(t('popupRpgDirectHit'), true);
    }

    if (g.kind === 'knife') {
      const dmg = hitHeadshot ? 160 : 115;
      const wepLabel = t('wepKnife');
      this.effects.spawnTuxHitFeathers(hitPoint, hitHeadshot);
      let killed = false;
      const victimName = hitBot ? hitBot.name : hitRemote!.name;
      if (hitBot) {
        killed = hitBot.takeDamage(dmg, 0.75);
        if (killed) {
          if (g.ownerId === this.net.localPeerId) {
            this.onLocalPlayerKillReward(hitBot.name, hitBot.team, wepLabel, hitHeadshot);
          } else {
            this.awardAuthoritativeKill(g.ownerId, g.ownerName, g.team, hitBot.name, hitBot.team, wepLabel, hitHeadshot);
          }
        }
      } else if (hitRemote) {
        if (this.net.isHost) {
          this.applyHostAuthoritativeHit(
            g.ownerId,
            g.ownerName,
            g.team,
            wepLabel,
            hitRemote.id,
            dmg,
            hitHeadshot,
            g.pos,
            hitPoint,
            0.75
          );
          killed = hitRemote.hp - dmg <= 0;
        } else if (g.ownerId === this.net.localPeerId) {
          this.net.sendToHost({
            type: 'shot',
            shooterId: this.net.localPeerId,
            shooterName: this.player.name,
            team: this.player.team,
            weaponId: this.player.primary.id,
            mx: g.pos.x,
            my: g.pos.y,
            mz: g.pos.z,
            ex: hitPoint.x,
            ey: hitPoint.y,
            ez: hitPoint.z,
            hitTargetId: hitRemote.id,
            headshot: hitHeadshot,
            damage: dmg,
          });
          killed = hitRemote.hp - dmg <= 0;
        }
      }
      if (g.ownerId === this.net.localPeerId) {
        if (hitHeadshot) {
          this.callbacks.onScorePopup(t('popupKnifeHeadshot', { name: victimName }), true);
        }
        this.sound.playHitmarker(hitHeadshot, killed);
        this.callbacks.onHitmarker(hitHeadshot, killed);
      }
    }
    return true;
  }

  private applyC4Blasts(blasts: C4BlastInfo[], ownerId: string, ownerName: string, team: Team): void {
    for (const blast of blasts) {
      let skipVehId: string | undefined;
      if (blast.attachedVehicleId && !this.net.isClient) {
        const attachedVeh = this.vehicles.find((v) => v.id === blast.attachedVehicleId);
        if (attachedVeh && attachedVeh.alive) {
          // Damage enemy vehicles OR unoccupied friendly/neutral vehicles (classic C4 Jeep!),
          // while preventing friendly-fire griefing on occupied allied vehicles.
          const isOccupiedAlly = attachedVeh.team === team && attachedVeh.driverId !== null;
          if (!isOccupiedAlly) {
            skipVehId = attachedVeh.id;
            const res = this.applyDamageToVehicle(
              attachedVeh,
              310,
              false,
              false,
              true,
              blast.attachedRearHit,
              blast.pos,
              ownerId,
              ownerName,
              team,
              t('wepC4')
            );
            if (ownerId === this.net.localPeerId && !res.ricochet) {
              this.sound.playHitmarker(res.rearCrit, res.destroyed);
              this.callbacks.onHitmarker(res.rearCrit, res.destroyed);
            }
          }
        }
      }
      this.applyExplosionDamage(blast.pos, 12.5, 260, ownerId, ownerName, team, t('wepC4'), false, skipVehId, true);
    }
  }

  private applyExplosionDamage(
    center: THREE.Vector3,
    radius: number,
    maxDamage: number,
    ownerId: string,
    ownerName: string,
    team: Team,
    weaponLabel: string,
    hitsAllTeams = false,
    skipVehicleId?: string,
    isC4Blast = false
  ): void {
    const distPlayer = center.distanceTo(this.player.pos);
    const pan = computeStereoPan(center, this.player.pos, this.player.yaw);
    this.sound.playExplosion(distPlayer, pan);
    const shakeRange = isC4Blast ? 36 : 26;
    if (distPlayer < shakeRange) {
      const shakeMax = isC4Blast ? 0.36 : 0.28;
      const shakeGain = isC4Blast ? 0.34 : 0.24;
      this.hitstopShake = Math.min(shakeMax, this.hitstopShake + (1 - distPlayer / shakeRange) * shakeGain);
    }

    const blastOrigin = new THREE.Vector3(center.x, center.y + 0.45, center.z);
    const hasBlastCover = (tx: number, ty: number, tz: number, dist: number): boolean => {
      if (dist < 1.6) return false;
      this.tmpVecB.set(tx, ty + 0.95, tz);
      if (!this.map.collision.hasLineOfSight(blastOrigin, this.tmpVecB)) return true;
      if (this.vehicleWrecks.length > 0) {
        const segDir = this.tmpVecC.subVectors(this.tmpVecB, blastOrigin);
        const segLen = segDir.length();
        if (segLen > 0.5) {
          segDir.divideScalar(segLen);
          for (let wi = 0; wi < this.vehicleWrecks.length; wi++) {
            const wh = this.vehicleWrecks[wi].raycastHitbox(blastOrigin, segDir, segLen - 0.3);
            if (wh) return true;
          }
        }
      }
      return false;
    };

    if (this.player.alive && !this.playerVehicle && distPlayer < radius) {
      if (team !== this.player.team || ownerId === this.net.localPeerId) {
        if (!hasBlastCover(this.player.pos.x, this.player.pos.y, this.player.pos.z, distPlayer)) {
          const falloff = 1 - distPlayer / radius;
          const selfScale = isC4Blast ? 0.42 : 0.55;
          const dmg = Math.round(maxDamage * falloff * (ownerId === this.net.localPeerId ? selfScale : 0.85));
          if (dmg > 4) {
            this.applyDamageToPlayer(dmg, center, ownerName, weaponLabel, undefined, ownerId, team, false, 0, 'explosive');
          }
        }
      }
    }

    // Damage remote clients on Host
    if (this.net.isHost) {
      for (const c of this.hostClients.values()) {
        if (!c.alive || this.remoteSoldiers.get(c.id)?.vehicleId) continue;
        if (c.team === team && !hitsAllTeams && c.id !== ownerId) continue;
        const d = Math.hypot(center.x - c.x, center.y - c.y, center.z - c.z);
        if (d < radius && !hasBlastCover(c.x, c.y, c.z, d)) {
          const dmg = Math.round(maxDamage * (1 - d / radius) * (c.id === ownerId ? 0.55 : 0.85));
          if (dmg > 4) {
            this.net.sendToPeer(c.id, {
              type: 'damage',
              targetId: c.id,
              amount: dmg,
              fromX: center.x,
              fromZ: center.z,
              attackerId: ownerId,
              attackerName: ownerName,
              attackerTeam: team,
              weaponName: weaponLabel,
              headshot: false,
            });
          }
        }
      }
    }

    // Damage AI bots
    let localHitAny = false;
    let localKilledAny = false;
    for (let i = 0; i < this.activeBots.length; i++) {
      const bot = this.activeBots[i];
      if (!bot.alive || bot.vehicleId !== null) continue;
      if (bot.team === team && !hitsAllTeams) continue;
      const d = center.distanceTo(bot.pos);
      if (d < radius && !hasBlastCover(bot.pos.x, bot.pos.y, bot.pos.z, d)) {
        const dmg = Math.round(maxDamage * (1 - d / radius));
        const died = bot.takeDamage(dmg);
        if (ownerId === this.net.localPeerId && bot.team !== this.player.team) {
          localHitAny = true;
          if (died) {
            localKilledAny = true;
            this.onLocalPlayerKillReward(bot.name, bot.team, weaponLabel, false);
          }
        } else if (died) {
          this.awardAuthoritativeKill(ownerId, ownerName, team, bot.name, bot.team, weaponLabel, false);
        }
      }
    }

    if (localHitAny) {
      this.sound.playHitmarker(false, localKilledAny);
      this.callbacks.onHitmarker(false, localKilledAny);
    }

    for (const b of this.map.barrels) {
      if (b.alive && b.position.distanceTo(center) < radius * 0.78) {
        this.detonateBarrelByTag(b.colliderTag, ownerId, ownerName, team);
      }
    }

    // Explosive splash damage to military vehicles (C4, RPG, Tank Shells, Airstrikes, Barrels!)
    if (!this.net.isClient) {
      const isC4 = weaponLabel === t('wepC4');
      const isAir = weaponLabel === t('wepAirstrike');
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const veh = this.vehicles[vi];
        if (!veh.alive) continue;
        if (skipVehicleId && veh.id === skipVehicleId) continue;
        if (veh.team === team && !hitsAllTeams) continue;
        const d = Math.max(0, center.distanceTo(veh.pos) - veh.spec.radius * 0.55);
        if (d < radius + 1.5) {
          const falloff = Math.max(0.24, 1 - d / (radius + 1.5));
          const armorMult = isC4 ? 1.55 : isAir ? 1.45 : 0.85;
          const vehDmg = Math.round(maxDamage * falloff * armorMult);
          if (vehDmg > 10) {
            this.applyDamageToVehicle(
              veh,
              vehDmg,
              false,
              false,
              true,
              false,
              center,
              ownerId,
              ownerName,
              team,
              weaponLabel
            );
          }
        }
      }
    }
  }

  private findNearestRevivableAlly(): TuxBot | null {
    if (!this.player.alive || this.player.classId !== 'medic') return null;
    let best: TuxBot | null = null;
    let bestDist = 6.2;
    for (let i = 0; i < this.activeBots.length; i++) {
      const b = this.activeBots[i];
      if (b.alive || b.corpseTimer <= 0 || b.team !== this.player.team) continue;
      const d = b.pos.distanceTo(this.player.pos);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  private computeSafeGadgetDropPos(dir: THREE.Vector3): THREE.Vector3 {
    // Clamp horizontal placement against nearby walls and snap to roofs/catwalks/bridges/terrain!
    const horizLen = Math.hypot(dir.x, dir.z);
    const fx = horizLen > 0.05 ? dir.x / horizLen : -Math.sin(this.player.yaw);
    const fz = horizLen > 0.05 ? dir.z / horizLen : -Math.cos(this.player.yaw);
    const waist = this.tmpVecC.set(this.player.pos.x, this.player.pos.y + 0.85, this.player.pos.z);
    const fwd = this.tmpVecD.set(fx, 0, fz);
    const wallHit = this.map.collision.raycast(waist, fwd, 1.85);
    const dist = wallHit ? Math.max(0.45, wallHit.distance - 0.35) : 1.55;
    const dropX = this.player.pos.x + fx * dist;
    const dropZ = this.player.pos.z + fz * dist;
    const floor = this.map.collision.sampleFloorHeight(dropX, this.player.pos.y + 0.45, dropZ, 0.25);
    return new THREE.Vector3(dropX, floor.y + 0.02, dropZ);
  }

  private syncDeployedGadget(kind: 'medbag' | 'ammobox' | 'mine' | 'sensor', pos: THREE.Vector3): void {
    if (!this.net.isOnline) return;
    const pkt: NetPacket = {
      type: 'deploy',
      kind,
      ownerId: this.net.localPeerId,
      ownerName: this.player.name,
      team: this.player.team,
      x: pos.x,
      y: pos.y,
      z: pos.z,
    };
    if (this.net.isClient) this.net.sendToHost(pkt);
    else this.net.broadcast(pkt);
  }

  private syncViewModelToActiveSlot(instant = false): void {
    if (this.player.activeSlot === 'gadget') {
      this.viewModel.setSlot3(this.player.currentSlot3Id, instant);
    } else {
      this.viewModel.setWeapon(this.player.currentAmmo.id, instant);
    }
  }

  private equipSlot(slot: WeaponSlot): void {
    if (!this.player.alive) return;
    if (this.player.switchSlot(slot)) {
      this.syncViewModelToActiveSlot(false);
      this.sound.playWeaponSwitch();
    }
  }

  private performMeleeHit(
    range: number,
    damage: number,
    weaponLabel: string,
    allowBackstab: boolean,
    sparkColor: number,
    onKillPopup?: (victimName: string, backstab: boolean) => void
  ): boolean {
    const eye = this.player.getEyePosition(this.tmpVecA);
    const dir = this.camera.getWorldDirection(this.tmpVecB);
    let hitBot: TuxBot | null = null;
    let hitRemote: RemoteSoldier | null = null;
    let bestDist = range;
    let hitPoint = this.tmpVecC.copy(eye).addScaledVector(dir, range * 0.7);
    let targetYaw = 0;

    if (!this.net.isClient && (this.freeRoamBotsEnabled || this.settings.mode !== 'freeroam')) {
      for (let i = 0; i < this.bots.length; i++) {
        const bot = this.bots[i];
        if (!bot.alive || bot.team === this.player.team || bot.vehicleId !== null) continue;
        const res = raycastTuxHitbox(eye, dir, bot.pos, bot.crouching, bestDist, bot.yaw);
        if (res && res.distance < bestDist) {
          bestDist = res.distance;
          hitBot = bot;
          hitRemote = null;
          hitPoint = res.point;
          targetYaw = bot.yaw;
        }
      }
    }
    for (const remote of this.remoteSoldiers.values()) {
      if (!remote.alive || remote.vehicleId || remote.team === this.player.team) continue;
      const res = raycastTuxHitbox(eye, dir, remote.pos, remote.crouching, bestDist, remote.rig.root.rotation.y);
      if (res && res.distance < bestDist) {
        bestDist = res.distance;
        hitRemote = remote;
        hitBot = null;
        hitPoint = res.point;
        targetYaw = remote.rig.root.rotation.y;
      }
    }

    if (!hitBot && !hitRemote) return false;

    // Backstab detection: enemy Tux faces (+sin(yaw), +cos(yaw))
    let backstab = false;
    let finalDmg = damage;
    if (allowBackstab) {
      const eFwdX = Math.sin(targetYaw);
      const eFwdZ = Math.cos(targetYaw);
      const dot = dir.x * eFwdX + dir.z * eFwdZ;
      if (dot > 0.25) {
        backstab = true;
        finalDmg = 155;
      }
    }

    this.effects.spawnHealBurst(hitPoint, sparkColor);
    this.effects.spawnTuxHitFeathers(hitPoint, backstab);
    let killed = false;
    const victimName = hitBot ? hitBot.name : hitRemote!.name;

    if (hitBot) {
      // Tactical knockback shove on heavy melee impacts
      hitBot.vel.x += dir.x * (allowBackstab ? 4.0 : 8.5);
      hitBot.vel.z += dir.z * (allowBackstab ? 4.0 : 8.5);
      killed = hitBot.takeDamage(finalDmg, 0.9);
      if (killed) {
        this.onLocalPlayerKillReward(hitBot.name, hitBot.team, weaponLabel, backstab);
        if (onKillPopup) onKillPopup(hitBot.name, backstab);
      }
    } else if (hitRemote) {
      if (this.net.isHost) {
        this.applyHostAuthoritativeHit(
          this.net.localPeerId,
          this.player.name,
          this.player.team,
          weaponLabel,
          hitRemote.id,
          finalDmg,
          backstab,
          this.player.pos,
          hitPoint,
          0.9
        );
        killed = hitRemote.hp - finalDmg <= 0;
      } else {
        this.net.sendToHost({
          type: 'shot',
          shooterId: this.net.localPeerId,
          shooterName: this.player.name,
          team: this.player.team,
          weaponId: this.player.primary.id,
          mx: eye.x,
          my: eye.y,
          mz: eye.z,
          ex: hitPoint.x,
          ey: hitPoint.y,
          ez: hitPoint.z,
          hitTargetId: hitRemote.id,
          headshot: backstab,
          damage: finalDmg,
        });
        killed = hitRemote.hp - finalDmg <= 0;
      }
      if (killed && onKillPopup) onKillPopup(victimName, backstab);
    }

    this.sound.playHitmarker(backstab, killed);
    this.callbacks.onHitmarker(backstab, killed);
    return true;
  }

  private handleSlot3Primary(): void {
    const id = this.player.currentSlot3Id;
    if (id === 'shield') {
      if (!this.player.consumeSlot3Action(0.62, false)) return;
      this.viewModel.triggerSlot3Action('primary');
      const hit = this.performMeleeHit(2.75, 75, t('wepShield'), false, 0x38bdf8);
      this.sound.playShieldBash(hit);
      if (hit) {
        this.hitstopShake = Math.min(0.16, this.hitstopShake + 0.075);
        this.callbacks.onScorePopup(t('popupShieldBash'), false);
      }
      return;
    }

    if (id === 'defib') {
      // 1. Revive fallen ally within 6.2m
      const fallen = this.findNearestRevivableAlly();
      if (fallen) {
        if (!this.player.consumeSlot3Action(0.95, false)) return;
        fallen.reviveInPlace();
        this.effects.spawnElectricBurst(fallen.pos);
        this.viewModel.triggerSlot3Action('primary');
        this.sound.playDefibZap();
        this.player.score += 100;
        this.callbacks.onScorePopup(t('popupRevive', { name: fallen.name }), true);
        this.callbacks.onBannerToast(t('toastRevive', { name: fallen.name }), 'blue');
        return;
      }
      // 2. Lethal close-quarters electric zap on enemy (< 2.95m) or dry spark
      if (!this.player.consumeSlot3Action(0.95, false)) return;
      this.viewModel.triggerSlot3Action('primary');
      this.sound.playDefibZap();
      const eye = this.player.getEyePosition(this.tmpVecA);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      const hit = this.performMeleeHit(2.95, 135, t('wepDefib'), false, 0x38f2ff, (name) => {
        this.callbacks.onScorePopup(t('popupDefibKill', { name }), true);
      });
      if (hit) {
        this.effects.spawnElectricBurst(this.tmpVecC.copy(eye).addScaledVector(dir, 1.4));
      }
      return;
    }

    if (id === 'rpg') {
      if (!this.player.consumeSlot3Action(1.75, true)) return;
      const eye = this.player.getEyePosition(this.tmpVecA);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      const spawnPos = eye.clone().addScaledVector(dir, 0.7);
      const vel = dir.clone().multiplyScalar(56);
      this.effects.throwGrenade(
        spawnPos,
        vel,
        this.net.localPeerId,
        this.player.name,
        this.player.team,
        4.2,
        false,
        true,
        'rpg'
      );
      this.viewModel.triggerSlot3Action('primary');
      this.hitstopShake = Math.min(0.28, this.hitstopShake + 0.16);
      this.sound.playRocketLaunch();
      this.callbacks.onScorePopup(t('popupRpgFired'), false);
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'grenade',
          ownerId: this.net.localPeerId,
          ownerName: this.player.name,
          team: this.player.team,
          ox: spawnPos.x,
          oy: spawnPos.y,
          oz: spawnPos.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          isAirstrike: false,
          impactDetonate: true,
          kind: 'rpg',
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
      return;
    }

    if (id === 'c4') {
      if (!this.player.consumeSlot3Action(0.55, true)) return;
      const eye = this.player.getEyePosition(this.tmpVecA);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      const vel = dir.clone().multiplyScalar(12.5);
      vel.y += 2.2;
      this.effects.throwGrenade(
        eye,
        vel,
        this.net.localPeerId,
        this.player.name,
        this.player.team,
        4.0,
        false,
        true,
        'c4_flight'
      );
      this.viewModel.triggerSlot3Action('primary');
      this.sound.playGadgetDeploy();
      const plantedNext = Math.min(3, this.effects.countOwnerC4(this.net.localPeerId) + 1);
      this.callbacks.onScorePopup(t('popupC4Planted', { planted: plantedNext }), false);
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'grenade',
          ownerId: this.net.localPeerId,
          ownerName: this.player.name,
          team: this.player.team,
          ox: eye.x,
          oy: eye.y,
          oz: eye.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          isAirstrike: false,
          impactDetonate: true,
          kind: 'c4_flight',
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
      return;
    }

    if (id === 'blade') {
      if (!this.player.consumeSlot3Action(0.4, false)) return;
      this.bladeComboAlt = !this.bladeComboAlt;
      this.viewModel.triggerSlot3Action('primary');
      this.sound.playBladeSlash(this.bladeComboAlt);
      // Responsive tactical micro-lunge when an enemy is directly ahead within 3.5m
      const eye = this.player.getEyePosition(this.tmpVecA);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      let lungeTarget = false;
      for (let i = 0; i < this.activeBots.length; i++) {
        const b = this.activeBots[i];
        if (!b.alive || b.team === this.player.team) continue;
        const d = b.pos.distanceTo(this.player.pos);
        if (d < 3.6 && d > 1.2) {
          const toB = this.tmpVecC.subVectors(b.pos, eye).normalize();
          if (toB.dot(dir) > 0.72) {
            lungeTarget = true;
            break;
          }
        }
      }
      if (lungeTarget) this.player.applyForwardLunge(dir.x, dir.z, 3.8);
      this.performMeleeHit(2.85, 80, t('wepBlade'), true, 0xc084fc, (name, backstab) => {
        if (backstab) this.callbacks.onScorePopup(t('popupBackstab', { name }), true);
      });
    }
  }

  private handleSlot3Secondary(): void {
    const id = this.player.currentSlot3Id;
    if (id === 'defib') {
      // Medic Slot 3 RMB: Ranged Healing Stim-Dart (heals ally up to 24m OR boosts self +30 HP!)
      if (!this.player.consumeSlot3Action(0.75, true)) return;
      const eye = this.player.getEyePosition(this.tmpVecA);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      let bestAlly: TuxBot | null = null;
      let bestAngle = 0.14;
      for (const b of this.activeBots) {
        if (!b.alive || b.team !== this.player.team || b.hp >= b.maxHp) continue;
        const toB = this.tmpVecC.set(b.pos.x, b.pos.y + 1.0, b.pos.z).sub(eye);
        const dist = toB.length();
        if (dist > 24) continue;
        toB.divideScalar(dist);
        const ang = Math.acos(Math.max(-1, Math.min(1, dir.dot(toB))));
        if (ang < bestAngle && this.map.collision.hasLineOfSight(eye, b.getEyePosition())) {
          bestAngle = ang;
          bestAlly = b;
        }
      }
      this.viewModel.triggerSlot3Action('secondary');
      this.sound.playStimHeal();
      if (bestAlly) {
        bestAlly.hp = Math.min(bestAlly.maxHp, bestAlly.hp + 45);
        this.effects.spawnTracer(eye, bestAlly.getEyePosition(), 120, 0x34f5a8);
        this.effects.spawnHealBurst(bestAlly.pos, 0x34f5a8);
        this.player.score += 25;
        this.callbacks.onScorePopup(t('popupStimDartAlly', { name: bestAlly.name }), true);
      } else {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 30);
        this.effects.spawnHealBurst(this.player.pos, 0x34f5a8);
        this.callbacks.onScorePopup(t('popupStimDartSelf'), false);
      }
      return;
    }

    if (id === 'c4') {
      // Support Slot 3 RMB: Clack & detonate all planted C4 charges (including C4 stuck to vehicles!)
      const planted = this.effects.countOwnerC4(this.net.localPeerId);
      if (planted <= 0) return;
      if (!this.player.consumeSlot3Action(0.45, false)) return;
      this.viewModel.triggerSlot3Action('secondary');
      this.sound.playC4Clacker();
      this.effects.syncAttachedDeployables(this.vehicles);
      const blasts = this.effects.detonateOwnerC4Detailed(this.net.localPeerId);
      if (!this.net.isClient) {
        this.applyC4Blasts(blasts, this.net.localPeerId, this.player.name, this.player.team);
      } else {
        // Play immediate local explosion feedback on client (Host relays damage authoritatively)
        for (const blast of blasts) {
          const distP = blast.pos.distanceTo(this.player.pos);
          this.sound.playExplosion(distP, computeStereoPan(blast.pos, this.player.pos, this.player.yaw));
          if (distP < 36) {
            this.hitstopShake = Math.min(0.36, this.hitstopShake + (1 - distP / 36) * 0.34);
          }
        }
      }
      this.callbacks.onScorePopup(t('popupC4Detonated', { count: blasts.length }), true);
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'c4_detonate',
          ownerId: this.net.localPeerId,
          ownerName: this.player.name,
          team: this.player.team,
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
      return;
    }

    if (id === 'blade') {
      // Recon Slot 3 RMB: Silent High-Velocity Throwing Knife!
      if (!this.player.consumeSlot3Action(0.5, true)) return;
      const eye = this.player.getEyePosition(this.tmpVecA);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      const spawnPos = eye.clone().addScaledVector(dir, 0.5);
      const vel = dir.clone().multiplyScalar(44);
      vel.y += 1.4;
      this.effects.throwGrenade(
        spawnPos,
        vel,
        this.net.localPeerId,
        this.player.name,
        this.player.team,
        2.5,
        false,
        true,
        'knife'
      );
      this.viewModel.triggerSlot3Action('secondary');
      this.sound.playBladeSlash();
      this.callbacks.onScorePopup(t('popupKnifeThrow'), false);
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'grenade',
          ownerId: this.net.localPeerId,
          ownerName: this.player.name,
          team: this.player.team,
          ox: spawnPos.x,
          oy: spawnPos.y,
          oz: spawnPos.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          isAirstrike: false,
          impactDetonate: true,
          kind: 'knife',
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
    }
  }

  private triggerPlayerClassGadget(): void {
    const gadget = this.player.useClassGadget();
    if (!gadget) return;

    const eye = this.player.getEyePosition(this.tmpVecA);
    const dir = this.camera.getWorldDirection(this.tmpVecB);
    const dropPos = this.computeSafeGadgetDropPos(dir);

    if (gadget === 'ubgl') {
      // BF2 Assault [E]: Underbarrel 40mm HE Grenade Launcher (impact detonation!)
      const vel = dir.clone().multiplyScalar(34);
      vel.y += 3.2;
      this.effects.throwGrenade(
        eye,
        vel,
        this.net.localPeerId,
        this.player.name,
        this.player.team,
        3.2,
        false,
        true,
        'ubgl'
      );
      this.viewModel.triggerFire();
      this.hitstopShake = Math.min(0.24, Math.max(this.hitstopShake, 0.11));
      this.sound.playLauncherThump();
      this.callbacks.onScorePopup(t('popupUbgl'), false);
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'grenade',
          ownerId: this.net.localPeerId,
          ownerName: this.player.name,
          team: this.player.team,
          ox: eye.x,
          oy: eye.y,
          oz: eye.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          isAirstrike: false,
          impactDetonate: true,
          kind: 'ubgl',
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
    } else if (gadget === 'medbag') {
      // BF2 Medic [E]: Drop 3D Field Medical Bag (+25 HP + squad healing aura!)
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 25);
      this.effects.deployGadget('medbag', dropPos, this.net.localPeerId, this.player.name, this.player.team);
      this.syncDeployedGadget('medbag', dropPos);
      this.effects.spawnHealBurst(dropPos, 0x34f5a8);
      this.viewModel.triggerStimUse();
      this.sound.playStimHeal();
      this.callbacks.onScorePopup(t('popupMedbag'), false);
    } else if (gadget === 'mine') {
      // BF2 Engineer [E]: Plant Proximity Anti-Personnel Mine + +20 quick armor repair!
      this.effects.deployGadget('mine', dropPos, this.net.localPeerId, this.player.name, this.player.team);
      this.syncDeployedGadget('mine', dropPos);
      this.player.armor = Math.min(60, this.player.armor + 20);
      this.viewModel.triggerActionDip(0.85);
      this.sound.playGadgetDeploy();
      this.callbacks.onScorePopup(t('popupMine'), false);
    } else if (gadget === 'ammobox') {
      // BF2 Support [E]: Drop Military Ammo Crate + instant self-resupply!
      this.effects.deployGadget('ammobox', dropPos, this.net.localPeerId, this.player.name, this.player.team);
      this.syncDeployedGadget('ammobox', dropPos);
      this.player.refillFromAmmoBox(true);
      this.effects.spawnHealBurst(dropPos, 0xfbbf24);
      this.viewModel.triggerActionDip(0.85);
      this.sound.playGadgetDeploy();
      this.callbacks.onScorePopup(t('popupAmmobox'), false);
    } else if (gadget === 'sensor') {
      // BF2 Recon [E]: Deploy Spinning Motion Sensor Beacon!
      this.effects.deployGadget('sensor', dropPos, this.net.localPeerId, this.player.name, this.player.team);
      this.syncDeployedGadget('sensor', dropPos);
      this.effects.spawnHealBurst(dropPos, 0x38bdf8);
      this.viewModel.triggerActionDip(0.85);
      this.sound.playUavSonar();
      this.callbacks.onScorePopup(t('popupSensor'), false);
    }
  }

  private updateDeployables(dt: number): void {
    const deps = this.effects.deployables;
    for (let i = deps.length - 1; i >= 0; i--) {
      const d = deps[i];
      d.tickAccum += dt;

      if (d.kind === 'mine') {
        // Proximity mine arms after 1.1s and detonates on enemy infantry (3.6m) OR enemy vehicles (5.2m)!
        if (d.age < 1.1) continue;
        let triggered = false;
        let triggeredByVehicle: MilitaryVehicle | null = null;
        if (this.player.alive && this.player.team !== d.team && this.player.pos.distanceTo(d.pos) < 3.6) {
          triggered = true;
        }
        if (!triggered) {
          for (let vi = 0; vi < this.vehicles.length; vi++) {
            const veh = this.vehicles[vi];
            if (veh.alive && veh.team !== null && veh.team !== d.team && veh.pos.distanceTo(d.pos) < 5.2) {
              triggered = true;
              triggeredByVehicle = veh;
              break;
            }
          }
        }
        if (!triggered) {
          for (let b = 0; b < this.activeBots.length; b++) {
            const bot = this.activeBots[b];
            if (bot.alive && bot.team !== d.team && bot.pos.distanceTo(d.pos) < 3.6) {
              triggered = true;
              break;
            }
          }
        }
        if (!triggered && this.net.isHost) {
          for (const c of this.hostClients.values()) {
            if (c.alive && c.team !== d.team && Math.hypot(c.x - d.pos.x, c.z - d.pos.z) < 3.6) {
              triggered = true;
              break;
            }
          }
        }
        if (triggered) {
          const blastPos = d.pos.clone();
          const { ownerId, ownerName, team } = d;
          this.effects.removeDeployableAt(i);
          this.effects.spawnExplosion(blastPos, triggeredByVehicle ? 1.45 : 0.95);
          if (!this.net.isClient) {
            if (triggeredByVehicle && triggeredByVehicle.alive) {
              this.applyDamageToVehicle(
                triggeredByVehicle,
                245,
                false,
                false,
                true,
                false,
                blastPos,
                ownerId,
                ownerName,
                team,
                t('wepMine')
              );
            }
            this.applyExplosionDamage(
              blastPos,
              6.2,
              135,
              ownerId,
              ownerName,
              team,
              t('wepMine'),
              false,
              triggeredByVehicle?.id
            );
          }
        }
        continue;
      }

      if (d.kind === 'medbag' && d.tickAccum >= 0.5) {
        d.tickAccum = 0;
        // Heal friendly player within 5.5m
        if (this.player.alive && this.player.team === d.team && this.player.hp < this.player.maxHp) {
          if (this.player.pos.distanceTo(d.pos) < 5.5) {
            this.player.hp = Math.min(this.player.maxHp, this.player.hp + 7);
          }
        }
        // Heal friendly bots within 5.5m
        let healedAlly = false;
        for (let b = 0; b < this.activeBots.length; b++) {
          const bot = this.activeBots[b];
          if (bot.alive && bot.team === d.team && bot.hp < bot.maxHp && bot.pos.distanceTo(d.pos) < 5.5) {
            bot.hp = Math.min(bot.maxHp, bot.hp + 8);
            healedAlly = true;
          }
        }
        if (healedAlly && d.ownerId === this.net.localPeerId) {
          this.player.score += 15;
          this.callbacks.onScorePopup(t('popupHealTeam'), false);
        }
      } else if (d.kind === 'ammobox' && d.tickAccum >= 1.5) {
        d.tickAccum = 0;
        const grantNade = Math.floor(d.age / 6) !== Math.floor((d.age - 1.5) / 6);
        if (this.player.alive && this.player.team === d.team && this.player.pos.distanceTo(d.pos) < 5.5) {
          if (this.player.refillFromAmmoBox(grantNade)) {
            this.sound.playReloadClick('start');
          }
        }
        let suppliedAlly = false;
        for (let b = 0; b < this.activeBots.length; b++) {
          const bot = this.activeBots[b];
          if (bot.alive && bot.team === d.team && bot.pos.distanceTo(d.pos) < 5.5) {
            suppliedAlly = true;
            break;
          }
        }
        if (suppliedAlly && d.ownerId === this.net.localPeerId && Math.random() < 0.35) {
          this.player.score += 15;
          this.callbacks.onScorePopup(t('popupSupplyTeam'), false);
        }
      } else if (d.kind === 'sensor' && d.tickAccum >= 0.8) {
        d.tickAccum = 0;
        let newlySpotted = 0;
        for (let b = 0; b < this.activeBots.length; b++) {
          const bot = this.activeBots[b];
          if (bot.alive && bot.team !== d.team && bot.pos.distanceTo(d.pos) < 26) {
            if (bot.spottedTimer <= 0.2) newlySpotted++;
            bot.spottedTimer = Math.max(bot.spottedTimer, 4.0);
          }
        }
        for (const r of this.remoteSoldiers.values()) {
          if (r.alive && r.team !== d.team && r.pos.distanceTo(d.pos) < 26) {
            if (r.spottedTimer <= 0.2) newlySpotted++;
            r.spottedTimer = Math.max(r.spottedTimer, 4.0);
          }
        }
        for (let vi = 0; vi < this.vehicles.length; vi++) {
          const v = this.vehicles[vi];
          if (v.alive && v.team && v.team !== d.team && v.pos.distanceTo(d.pos) < 30) {
            if (v.spottedTimer <= 0.2) newlySpotted++;
            v.spottedTimer = Math.max(v.spottedTimer, 5.0);
          }
        }
        if (newlySpotted > 0 && d.ownerId === this.net.localPeerId) {
          this.player.score += 20;
          this.callbacks.onScorePopup(t('popupSensorSpot', { count: newlySpotted }), false);
        }
      }
    }
  }

  private stepBotClassAbilities(): void {
    // AI Medic & Recon/Support bots occasionally deploy their signature BF2 class gadgets!
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive || bot.vehicleId !== null) continue;
      if (bot.classId === 'medic') {
        // Medic bot revives a nearby fallen teammate OR drops a Medbag for wounded squadmates!
        for (let j = 0; j < this.bots.length; j++) {
          const ally = this.bots[j];
          if (ally !== bot && !ally.alive && ally.corpseTimer > 0 && ally.team === bot.team) {
            if (ally.pos.distanceTo(bot.pos) < 5.5 && bot.canTriggerBotClassSupport()) {
              ally.reviveInPlace();
              this.effects.spawnHealBurst(ally.pos, 0x38bdf8);
              break;
            }
          }
        }
        if (bot.hp < bot.maxHp * 0.65 && bot.canTriggerBotClassSupport()) {
          const floor = this.map.collision.sampleFloorHeight(bot.pos.x, bot.pos.y + 0.4, bot.pos.z, 0.25);
          const p = new THREE.Vector3(bot.pos.x, floor.y + 0.02, bot.pos.z);
          this.effects.deployGadget('medbag', p, bot.id, bot.name, bot.team);
        }
      } else if (bot.classId === 'support' && bot.canTriggerBotClassSupport()) {
        if (Math.random() < 0.25) {
          const floor = this.map.collision.sampleFloorHeight(bot.pos.x, bot.pos.y + 0.4, bot.pos.z, 0.25);
          const p = new THREE.Vector3(bot.pos.x, floor.y + 0.02, bot.pos.z);
          this.effects.deployGadget('ammobox', p, bot.id, bot.name, bot.team);
        }
      }
    }
  }

  private throwPlayerGrenade(): void {
    if (!this.player.alive || this.player.grenades <= 0) return;
    this.player.grenades--;
    const eye = this.player.getEyePosition(this.tmpVecA);
    const dir = this.camera.getWorldDirection(this.tmpVecB);
    const vel = dir.multiplyScalar(19.5);
    vel.y += 4.2;
    this.effects.throwGrenade(eye, vel, this.net.localPeerId, this.player.name, this.player.team, 2.15, false);
    this.viewModel.triggerGrenadeThrow();
    this.sound.playGrenadeThrow();

    if (this.net.isOnline) {
      const pkt: NetPacket = {
        type: 'grenade',
        ownerId: this.net.localPeerId,
        ownerName: this.player.name,
        team: this.player.team,
        ox: eye.x,
        oy: eye.y,
        oz: eye.z,
        vx: vel.x,
        vy: vel.y,
        vz: vel.z,
        isAirstrike: false,
      };
      if (this.net.isClient) this.net.sendToHost(pkt);
      else this.net.broadcast(pkt);
    }
  }

  private spotEnemyUnderCrosshair(): void {
    if (!this.player.alive) return;
    // Use active camera position when inside a vehicle (otherwise player eye position)
    const eye = this.playerVehicle
      ? this.tmpVecA.copy(this.camera.position)
      : this.player.getEyePosition(this.tmpVecA);
    const dir = this.camera.getWorldDirection(this.tmpVecB);
    let bestName: string | null = null;
    let bestAngle = 0.085;
    let bestBot: TuxBot | null = null;
    let bestRemote: RemoteSoldier | null = null;
    let bestVehicle: MilitaryVehicle | null = null;

    for (const b of this.activeBots) {
      if (!b.alive || b.vehicleId !== null || b.team === this.player.team) continue;
      const toBot = this.tmpVecC.set(b.pos.x, b.pos.y + 1.1, b.pos.z).sub(eye);
      const dist = toBot.length();
      if (dist > 140) continue;
      toBot.divideScalar(dist);
      const angle = Math.acos(Math.max(-1, Math.min(1, dir.dot(toBot))));
      if (angle < bestAngle && this.map.collision.hasLineOfSight(eye, b.getEyePosition())) {
        bestAngle = angle;
        bestBot = b;
        bestRemote = null;
        bestVehicle = null;
        bestName = b.name;
      }
    }

    for (const r of this.remoteSoldiers.values()) {
      if (!r.alive || r.vehicleId || r.team === this.player.team) continue;
      const toR = this.tmpVecC.set(r.pos.x, r.pos.y + 1.1, r.pos.z).sub(eye);
      const dist = toR.length();
      if (dist > 140) continue;
      toR.divideScalar(dist);
      const angle = Math.acos(Math.max(-1, Math.min(1, dir.dot(toR))));
      if (angle < bestAngle && this.map.collision.hasLineOfSight(eye, r.getEyePosition())) {
        bestAngle = angle;
        bestRemote = r;
        bestBot = null;
        bestVehicle = null;
        bestName = r.name;
      }
    }

    const vehicles = this.vehicles ?? [];
    for (let vi = 0; vi < vehicles.length; vi++) {
      const v = vehicles[vi];
      if (!v.alive || !v.team || v.team === this.player.team || v === this.playerVehicle) continue;
      const vTarget = new THREE.Vector3(v.pos.x, v.pos.y + v.spec.height * 0.55, v.pos.z);
      const toV = this.tmpVecC.subVectors(vTarget, eye);
      const dist = toV.length();
      if (dist > 220) continue;
      toV.divideScalar(dist);
      const angle = Math.acos(Math.max(-1, Math.min(1, dir.dot(toV))));
      if (angle < bestAngle * 1.35 && this.map.collision.hasLineOfSight(eye, vTarget)) {
        bestAngle = angle;
        bestVehicle = v;
        bestBot = null;
        bestRemote = null;
        bestName = getVehicleText(v.type).shortName;
      }
    }

    const spotted = bestVehicle ?? bestBot ?? bestRemote;
    if (bestName && spotted && spotted.spottedTimer <= 0) {
      spotted.spottedTimer = 9;
      this.player.score += 25;
      this.sound.playSpotPing();
      this.callbacks.onScorePopup(t('popupSpotEnemy', { name: bestName }), false);
    }
  }

  activateKillstreak(type: KillstreakType): void {
    if (!this.player.alive || this.state !== 'playing') return;
    if (type === 'uav' && this.player.uavReady) {
      this.player.uavReady = false;
      this.uavActiveTime = 22;
      this.sound.playUavSonar();
      this.callbacks.onBannerToast(t('toastUavLaunched'), this.player.team);
      if (this.net.isOnline) {
        const pkt: NetPacket = { type: 'uav', team: this.player.team, duration: 22 };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
    } else if (type === 'airstrike' && this.player.airstrikeReady) {
      const eye = this.tmpVecA.copy(this.camera.position);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      let targetPoint: THREE.Vector3 | null = null;
      let bestDist = 195;
      const hit = this.map.collision.raycast(eye, dir, bestDist);
      if (hit) {
        bestDist = hit.distance;
        targetPoint = hit.point;
      }
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const v = this.vehicles[vi];
        if (!v.alive || v === this.playerVehicle) continue;
        const vh = v.raycastHitbox(eye, dir, bestDist);
        if (vh && vh.distance < bestDist) {
          bestDist = vh.distance;
          targetPoint = vh.point;
        }
      }
      if (!targetPoint) {
        this.callbacks.onBannerToast(t('toastAirstrikeAim'), 'red');
        return;
      }
      this.player.airstrikeReady = false;
      this.sound.playUavSonar();
      this.callbacks.onBannerToast(t('toastAirstrikeCalled'), 'gold');
      for (let i = 0; i < 5; i++) {
        const offsetX = (Math.random() - 0.5) * 14;
        const offsetZ = (Math.random() - 0.5) * 14;
        const spawn = new THREE.Vector3(targetPoint.x + offsetX, targetPoint.y + 52 + i * 11, targetPoint.z + offsetZ);
        const vel = new THREE.Vector3(0, -34, 0);
        this.effects.throwGrenade(spawn, vel, this.net.localPeerId, this.player.name, this.player.team, 4.5, true);
        if (this.net.isOnline) {
          const pkt: NetPacket = {
            type: 'grenade',
            ownerId: this.net.localPeerId,
            ownerName: this.player.name,
            team: this.player.team,
            ox: spawn.x,
            oy: spawn.y,
            oz: spawn.z,
            vx: vel.x,
            vy: vel.y,
            vz: vel.z,
            isAirstrike: true,
          };
          if (this.net.isClient) this.net.sendToHost(pkt);
          else this.net.broadcast(pkt);
        }
      }
    } else if (type === 'armor' && this.player.armorReady) {
      this.player.armorReady = false;
      this.player.armor = 100;
      this.player.hp = this.player.maxHp;
      this.sound.playStimHeal();
      this.callbacks.onBannerToast(t('toastArmorActivated'), 'gold');
    }
  }

  private applyKillScore(scoringTeam: Team): void {
    if (this.net.isClient) return;
    if (this.settings.mode === 'conquest') {
      if (scoringTeam === 'blue') this.redScoreFloat = Math.max(0, this.redScoreFloat - 1);
      else this.blueScoreFloat = Math.max(0, this.blueScoreFloat - 1);
    } else {
      if (scoringTeam === 'blue') this.blueScoreFloat++;
      else this.redScoreFloat++;
    }
  }

  private pushKillFeed(
    killerName: string,
    killerTeam: Team,
    victimName: string,
    victimTeam: Team,
    weaponName: string,
    headshot: boolean
  ): void {
    this.killFeed.unshift({
      id: this.nextKillFeedId++,
      killerName,
      killerTeam,
      victimName,
      victimTeam,
      weaponName,
      headshot,
      timestamp: this.elapsed,
    });
    if (this.killFeed.length > 5) this.killFeed.length = 5;
  }

  // =========================================================================
  // MAIN LOOP
  // =========================================================================
  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const seconds = (now - this.lastTime) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, seconds));
    this.lastTime = now;
    this.elapsed += dt;
    this.timing.record(seconds);

    const tFrameStart = performance.now();
    this.assets.windUniforms.uWindTime.value = this.elapsed;
    this.map.update(dt, this.elapsed);

    if (this.state === 'menu') {
      this.sound.updateVehicleEngine(false, false, 0);
      this.viewModel.root.visible = false;
      this.menuOrbitAngle += dt * 0.12;
      const r = this.map.atmosphere.menuOrbitRadius;
      const baseH = this.map.atmosphere.menuOrbitHeight;
      this.camera.position.set(
        Math.cos(this.menuOrbitAngle) * r,
        baseH + Math.sin(this.menuOrbitAngle * 2) * 3.5,
        Math.sin(this.menuOrbitAngle) * r
      );
      this.camera.lookAt(0, 4, 0);
    } else if (this.state === 'playing' || (this.state === 'paused' && this.net.isOnline)) {
      // Online hosts keep the simulation running in the pause menu.
      this.stepGameplay(dt);
    } else {
      this.sound.updateVehicleEngine(false, false, 0);
    }

    this.updateSunShadowFrustum();
    this.map.prepareView(this.camera, this.settings.quality);
    const tRenderStart = performance.now();
    this.postProcess.render();
    const tRenderEnd = performance.now();
    this.lastSceneCalls = this.postProcess.lastSceneCalls;
    this.lastSceneTriangles = this.postProcess.lastSceneTriangles;
    this.lastUpdateMs = tRenderStart - tFrameStart;
    this.lastRenderMs = tRenderEnd - tRenderStart;
    this.avgUpdateMs = this.avgUpdateMs * 0.9 + this.lastUpdateMs * 0.1;
    this.avgRenderMs = this.avgRenderMs * 0.9 + this.lastRenderMs * 0.1;

    if (this.state === 'menu') return;
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.042 && (this.state === 'playing' || this.state === 'paused')) {
      this.hudEmitAccum %= 0.042;
      this.emitHudSnapshot();
    }
  };

  private stepGameplay(dt: number): void {
    this.localFireVisualTimer = Math.max(0, this.localFireVisualTimer - dt);

    // 1. Barrel respawn timers (Host / Solo — defer while any actor or vehicle occupies the spot!)
    if (!this.net.isClient) {
      for (const b of this.map.barrels) {
        if (!b.alive) {
          b.respawnTimer -= dt;
          if (b.respawnTimer <= 0) {
            let blocked =
              this.player.alive &&
              Math.hypot(this.player.pos.x - b.position.x, this.player.pos.z - b.position.z) < 1.65;
            if (!blocked) {
              for (let bi = 0; bi < this.activeBots.length; bi++) {
                const bot = this.activeBots[bi];
                if (bot.alive && Math.hypot(bot.pos.x - b.position.x, bot.pos.z - b.position.z) < 1.65) {
                  blocked = true;
                  break;
                }
              }
            }
            if (!blocked) {
              for (let vi = 0; vi < this.vehicles.length; vi++) {
                const v = this.vehicles[vi];
                if (v.alive && Math.hypot(v.pos.x - b.position.x, v.pos.z - b.position.z) < v.spec.radius + 1.1) {
                  blocked = true;
                  break;
                }
              }
            }
            if (blocked) {
              b.respawnTimer = 1.5;
            } else {
              b.alive = true;
              b.mesh.visible = true;
              b.collider.enabled = true;
            }
          }
        }
      }
    }

    // 2. UAV timer
    if (this.uavActiveTime > 0) {
      this.uavActiveTime = Math.max(0, this.uavActiveTime - dt);
      this.uavPingAccum += dt;
      if (this.uavPingAccum >= 4.0) {
        this.uavPingAccum = 0;
        this.sound.playUavSonar();
      }
    }

    // 3. Player update (either driving a military vehicle OR on foot)
    let stance: StanceId = 'stand';
    let horizSpeed = 0;
    let reloadProgress = 0;
    let wantsFire = false;
    let wantsGadgetPrimary = false;
    let wantsGadgetSecondary = false;

    if (this.player.alive && this.playerVehicle && this.playerVehicle.alive) {
      const v = this.playerVehicle;
      const throttle = (this.player.input.forward ? 1 : 0) - (this.player.input.backward ? 1 : 0);
      const steer = (this.player.input.right ? 1 : 0) - (this.player.input.left ? 1 : 0);
      const boost = this.player.input.sprint && throttle > 0;
      const handbrake = this.state === 'playing' && this.player.input.jump && !v.spec.hasSecondary;
      const opticsActive = this.player.input.aim;

      // Clamp player pitch cleanly within the active vehicle camera envelope (zero dead-zone lag!)
      if (this.vehicleCameraMode === 'first' || opticsActive) {
        this.player.pitch = Math.max(v.spec.minGunPitch, Math.min(v.spec.maxGunPitch, this.player.pitch));
      } else {
        this.player.pitch = Math.max(-0.36, Math.min(0.42, this.player.pitch));
      }

      // 3rd-person aim convergence: solve exact turret yaw/pitch onto the 3D world point under the crosshair!
      let desiredTurretYaw = this.player.yaw;
      let desiredTurretPitch = this.player.pitch;
      if (this.vehicleCameraMode === 'third' && !opticsActive) {
        v.computeThirdPersonCameraPose(this.player.yaw, this.player.pitch, this.map.collision, this.vehCamPose);
        if (!this.vehCamPose.fellBackToFirstPerson) {
          const aimPt = this.raycastVehicleAimPoint(
            this.vehCamPose.position,
            this.vehCamPose.direction,
            v,
            260,
            14,
            this.tmpVecD
          );
          const pivotPos = v.getTurretPivotWorldPos(this.tmpVecC);
          const dx = aimPt.x - pivotPos.x;
          const dy = aimPt.y - pivotPos.y;
          const dz = aimPt.z - pivotPos.z;
          const horiz = Math.max(0.5, Math.hypot(dx, dz));
          desiredTurretYaw = Math.atan2(-dx, -dz);
          desiredTurretPitch = Math.atan2(dy, horiz);
        }
      }

      v.updatePhysics(
        dt,
        this.state === 'playing' ? throttle : 0,
        this.state === 'playing' ? steer : 0,
        boost,
        desiredTurretYaw,
        desiredTurretPitch,
        this.map.collision,
        this.vehicles,
        handbrake
      );
      this.player.pos.copy(v.pos);
      this.player.vel.copy(v.vel);
      horizSpeed = Math.hypot(v.speed, v.latSpeed);

      // Smooth continuous diesel/turbine engine loop driven by live multi-gear RPM ratio!
      this.sound.updateVehicleEngine(this.state === 'playing', v.type !== 'buggy', v.rpmRatio);

      // Vehicle weapons: LMB fires active slot (primary/secondary); Space quick-fires secondary on Tank/IFV (or Handbrake on Buggy)!
      if (this.state === 'playing') {
        if (this.player.input.fire) {
          const useSec = v.weaponSlot === 'secondary' && v.spec.hasSecondary;
          this.fireVehicleWeapon(v, useSec, this.net.localPeerId, this.player.name, this.player.team);
        }
        if (this.player.input.jump && v.spec.hasSecondary) {
          this.fireVehicleWeapon(v, true, this.net.localPeerId, this.player.name, this.player.team);
        }
      }
    } else if (this.player.alive) {
      if (this.playerVehicle && !this.playerVehicle.alive) {
        this.playerVehicle = null;
      }
      this.sound.updateVehicleEngine(false, false, 0);
      const pStep = this.player.update(
        dt,
        this.elapsed,
        this.map.collision,
        (onSnow) => this.sound.playFootstep(onSnow),
        () => this.sound.playReloadClick('finish')
      );
      // Solid OBB collision against live military vehicles & walkable hull roof decks (zero camera clip!)
      const charH = this.player.crouching || this.player.sliding ? CROUCH_HEIGHT : STAND_HEIGHT;
      const vehCol = this.resolveActorAgainstVehicles(this.player.pos, this.player.vel, PLAYER_RADIUS, charH, dt);
      if (vehCol.groundedOnRoof) {
        this.player.grounded = true;
      }
      stance = pStep.stance;
      horizSpeed = pStep.horizSpeed;
      reloadProgress = pStep.reloadProgress;
      wantsFire = pStep.wantsFire && this.state === 'playing';
      wantsGadgetPrimary = pStep.wantsGadgetPrimary && this.state === 'playing';
      wantsGadgetSecondary = pStep.wantsGadgetSecondary && this.state === 'playing';
    } else {
      this.playerVehicle = null;
      this.sound.updateVehicleEngine(false, false, 0);
      this.respawnCountdown = Math.max(0, this.respawnCountdown - dt);
    }

    // 4. First-person / Vehicle Chase & Armored Gunner Camera + ViewModel
    const inVehicle = Boolean(this.player.alive && this.playerVehicle && this.playerVehicle.alive);
    this.viewModel.root.visible = this.player.alive && !inVehicle;
    const strafeInput = (this.player.input.right ? 1 : 0) - (this.player.input.left ? 1 : 0);
    const vmRes = inVehicle
      ? { adsAlpha: this.player.input.aim ? 1 : 0, hideForScope: false }
      : this.viewModel.update(
          dt,
          this.player.alive && this.player.input.aim,
          this.player.sprinting,
          this.player.crouching,
          horizSpeed,
          strafeInput,
          this.player.reloading,
          reloadProgress,
          this.player.sliding
        );

    const maxBreath = 4.5 * CLASSES[this.player.classId].breathMult;
    if (vmRes.hideForScope && this.player.alive) {
      if (this.breathExhausted && this.breathStamina >= maxBreath * 0.25) {
        this.breathExhausted = false;
      }
      if (this.player.input.sprint && !this.breathExhausted && this.breathStamina > 0.01) {
        this.holdingBreath = true;
        this.breathStamina = Math.max(0, this.breathStamina - dt);
        if (this.breathStamina <= 0.01) {
          this.breathExhausted = true;
          this.holdingBreath = false;
        }
      } else {
        this.holdingBreath = false;
        this.breathStamina = Math.min(maxBreath, this.breathStamina + dt * 0.85);
      }
      const swayAmp = this.holdingBreath ? 0.05 : this.player.crouching ? 0.55 : 1.0;
      const targetSwayX = Math.sin(this.elapsed * 1.35) * swayAmp;
      const targetSwayY = Math.cos(this.elapsed * 2.05) * 0.72 * swayAmp;
      this.scopeSwayX += (targetSwayX - this.scopeSwayX) * Math.min(1, dt * 8);
      this.scopeSwayY += (targetSwayY - this.scopeSwayY) * Math.min(1, dt * 8);
    } else {
      this.holdingBreath = false;
      this.breathStamina = Math.min(maxBreath, this.breathStamina + dt * 1.3);
      if (this.breathStamina >= maxBreath * 0.25) this.breathExhausted = false;
      this.scopeSwayX *= 0.8;
      this.scopeSwayY *= 0.8;
    }

    const spec = this.player.currentWeapon;
    const slot3AdsFov =
      this.player.currentSlot3Id === 'rpg'
        ? 54
        : this.player.currentSlot3Id === 'shield'
          ? Math.max(64, this.settings.fov - 6)
          : this.settings.fov;
    const activeAdsFov = inVehicle ? 30 : this.player.activeSlot === 'gadget' ? slot3AdsFov : spec.adsFov;
    const baseFov = inVehicle
      ? this.settings.fov + (this.player.input.sprint ? 6 : 0)
      : this.settings.fov + (this.player.sprinting ? 5 : 0) + (this.player.sliding ? 7 : 0);
    const targetFov = baseFov * (1 - vmRes.adsAlpha) + activeAdsFov * vmRes.adsAlpha;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 16);
      this.camera.updateProjectionMatrix();
    }

    if (inVehicle && this.playerVehicle) {
      const v = this.playerVehicle;
      this.hitstopShake = Math.max(0, this.hitstopShake - dt * 0.9);
      const shakeX = (Math.random() - 0.5) * this.hitstopShake * 0.12;
      const shakeY = (Math.random() - 0.5) * this.hitstopShake * 0.12;
      const opticsActive = this.player.input.aim;

      if (this.vehicleCameraMode === 'first' || opticsActive) {
        v.computeFirstPersonCameraPose(this.vehCamPose);
        this.camera.position.copy(this.vehCamPose.position);
        this.camera.rotation.order = 'YXZ';
        this.camera.rotation.y = v.turretYaw + shakeX;
        this.camera.rotation.x = Math.max(
          v.spec.minGunPitch - 0.04,
          Math.min(v.spec.maxGunPitch + 0.04, v.turretPitch + shakeY)
        );
        this.camera.rotation.z = 0;
        this.vehicleCameraFellBackToFirst = false;
      } else {
        // Slope-aware, zero-occlusion 3rd-person Armored Chase Camera with clean wall/roof fallback!
        v.computeThirdPersonCameraPose(this.player.yaw, this.player.pitch, this.map.collision, this.vehCamPose);
        this.vehicleCameraFellBackToFirst = this.vehCamPose.fellBackToFirstPerson;
        if (this.vehCamPose.fellBackToFirstPerson) {
          this.camera.position.copy(this.vehCamPose.position);
          this.camera.rotation.order = 'YXZ';
          this.camera.rotation.y = v.turretYaw + shakeX;
          this.camera.rotation.x = v.turretPitch + shakeY;
          this.camera.rotation.z = 0;
        } else {
          this.camera.position.copy(this.vehCamPose.position);
          this.camera.lookAt(this.vehCamPose.lookTarget);
          this.camera.rotation.z += shakeX * 0.18;
        }
      }
    } else if (this.player.alive) {
      const eye = this.player.getEyePosition(this.tmpVecA);
      this.camera.position.copy(eye);
      this.hitstopShake = Math.max(0, this.hitstopShake - dt * 0.9);
      const shakeScale = vmRes.hideForScope ? 0.015 : 0.16;
      const shakeX = (Math.random() - 0.5) * this.hitstopShake * shakeScale;
      const shakeY = (Math.random() - 0.5) * this.hitstopShake * shakeScale;

      const targetRoll = this.player.sliding ? -0.095 : -strafeInput * 0.022 * (1 - vmRes.adsAlpha * 0.92);
      this.camStrafeRoll += (targetRoll - this.camStrafeRoll) * Math.min(1, dt * 12);

      const scopeYawBias = vmRes.hideForScope ? this.scopeSwayX * 0.0022 : 0;
      const scopePitchBias = vmRes.hideForScope ? this.scopeSwayY * 0.0022 : 0;

      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.player.yaw + this.player.recoilYawOffset + shakeX + scopeYawBias;
      this.camera.rotation.x = Math.max(
        -1.5,
        Math.min(1.5, this.player.pitch + this.player.recoilPitchOffset + shakeY + scopePitchBias)
      );
      this.camera.rotation.z = this.camStrafeRoll;
    } else {
      this.camera.position.set(this.player.pos.x, this.player.pos.y + 4.8, this.player.pos.z + 5.2);
      this.camera.lookAt(this.player.pos.x, this.player.pos.y + 0.6, this.player.pos.z);
    }

    if (!inVehicle && this.player.alive) {
      // Smoothly retract long barrels when pressed close against walls/containers
      const eyeW = this.player.getEyePosition(this.tmpVecA);
      const fwdW = this.player.getLookDirection(this.tmpVecB);
      const nearWall = this.map.collision.raycast(eyeW, fwdW, 1.05);
      this.viewModel.setWallProximity(nearWall ? Math.max(0, (1.05 - nearWall.distance) / 0.65) : 0);
    } else {
      this.viewModel.setWallProximity(0);
    }

    if (!inVehicle && wantsFire && this.player.alive) {
      this.camera.updateMatrixWorld();
      this.firePlayerWeapon(vmRes.adsAlpha, vmRes.hideForScope);
    } else if (!inVehicle && this.player.alive && this.player.activeSlot === 'gadget') {
      this.viewModel.setSlot3AmmoVisual(this.player.slot3Ammo, this.effects.countOwnerC4(this.net.localPeerId));
      if (wantsGadgetPrimary) {
        this.camera.updateMatrixWorld();
        this.handleSlot3Primary();
      } else if (wantsGadgetSecondary) {
        this.camera.updateMatrixWorld();
        this.handleSlot3Secondary();
      }
    }

    // 4b. Step all military vehicles (AI crews, respawns, repairs, ramming, damage smoke)
    this.updateVehicles(dt);

    // Zoom keeps distant silhouettes detailed through the scope.
    const detailDistance = 68 * Math.max(1, this.camera.projectionMatrix.elements[5] * 0.8);
    // 5. Update interpolated Remote Soldiers (friends + host-synced bots on Client)
    for (const c of this.hostClients.values()) {
      c.firingTimer = Math.max(0, c.firingTimer - dt);
      c.spottedTimer = Math.max(0, c.spottedTimer - dt);
    }
    for (const remote of this.remoteSoldiers.values()) {
      remote.vehicleId = this.vehicles.find(v => v.alive && v.driverId === remote.id)?.id ?? null;
      remote.update(dt, this.camera.position, detailDistance);
    }

    // 6. Host / Solo AI Bots & Authoritative Conquest Simulation
    if (!this.net.isClient) {
      let targetIdx = 0;
      const pushCombatTarget = (
        id: string,
        team: Team,
        px: number,
        py: number,
        pz: number,
        ex: number,
        ey: number,
        ez: number,
        alive: boolean,
        crouching: boolean
      ) => {
        let slot = this.combatTargetPool[targetIdx];
        if (!slot) {
          slot = {
            id,
            team,
            pos: new THREE.Vector3(),
            eyePos: new THREE.Vector3(),
            alive,
            crouching,
          };
          this.combatTargetPool[targetIdx] = slot;
        }
        slot.id = id;
        slot.team = team;
        slot.pos.set(px, py, pz);
        slot.eyePos.set(ex, ey, ez);
        slot.alive = alive;
        slot.crouching = crouching;
        this.combatTargets[targetIdx] = slot;
        targetIdx++;
      };

      if (!this.playerVehicle) {
        const pEye = this.player.getEyePosition(this.tmpVecA);
        pushCombatTarget(
          this.net.localPeerId,
          this.player.team,
          this.player.pos.x,
          this.player.pos.y,
          this.player.pos.z,
          pEye.x,
          pEye.y,
          pEye.z,
          this.player.alive,
          this.player.crouching || this.player.sliding
        );
      }
      for (const c of this.hostClients.values()) {
        if (this.remoteSoldiers.get(c.id)?.vehicleId) continue;
        pushCombatTarget(
          c.id,
          c.team,
          c.x,
          c.y,
          c.z,
          c.x,
          c.y + (c.crouching ? 1.12 : 1.42),
          c.z,
          c.alive,
          c.crouching
        );
      }
      for (let i = 0; i < this.activeBots.length; i++) {
        const b = this.activeBots[i];
        if (b.vehicleId !== null) continue;
        const bEye = b.getEyePosition(this.tmpVecA);
        pushCombatTarget(
          b.id,
          b.team,
          b.pos.x,
          b.pos.y,
          b.pos.z,
          bEye.x,
          bEye.y,
          bEye.z,
          b.alive,
          b.crouching
        );
      }
      this.combatTargets.length = targetIdx;

      if (this.settings.mode !== 'freeroam' || this.freeRoamBotsEnabled) {
        for (let i = 0; i < this.bots.length; i++) {
          this.bots[i].update(
            dt,
            this.settings.mode,
            this.settings.difficulty,
            this.map.collision,
            this.map.navNodes,
            this.flags,
            this.combatTargets,
            this.camera.position,
            (ev) => this.handleBotShot(ev),
            (ev: BotGrenadeEvent) => {
              this.effects.throwGrenade(ev.origin, ev.vel, ev.bot.id, ev.bot.name, ev.bot.team, 2.3, false);
              if (this.net.isHost) {
                this.net.broadcast({
                  type: 'grenade',
                  ownerId: ev.bot.id,
                  ownerName: ev.bot.name,
                  team: ev.bot.team,
                  ox: ev.origin.x,
                  oy: ev.origin.y,
                  oz: ev.origin.z,
                  vx: ev.vel.x,
                  vy: ev.vel.y,
                  vz: ev.vel.z,
                  isAirstrike: false,
                });
              }
            },
            (bot) => this.spawnBot(bot),
            detailDistance
          );
        }
      }

      if (this.settings.mode === 'conquest' || this.settings.mode === 'freeroam') {
        this.occupancies.length = 0;
        this.occupancies.push({
          team: this.player.team,
          x: this.player.pos.x,
          z: this.player.pos.z,
          alive: this.player.alive,
        });
        for (const c of this.hostClients.values()) {
          this.occupancies.push({ team: c.team, x: c.x, z: c.z, alive: c.alive });
        }
        if (this.settings.mode !== 'freeroam' || this.freeRoamBotsEnabled) {
          for (const b of this.bots) {
            this.occupancies.push({ team: b.team, x: b.pos.x, z: b.pos.z, alive: b.alive });
          }
        }

        const capEvents = stepCapturePoints(this.flags, this.occupancies, dt);
        for (const f of this.flags) {
          this.map.updateFlagVisual(f.id, f.owner, f.progress, f.contested);
        }

        for (const ev of capEvents) {
          const isFriendly = ev.newOwner === this.player.team;
          const localizedFlagName = getFlagName(ev.flag.id, ev.flag.name);
          this.sound.playCaptureChime(isFriendly);
          this.callbacks.onBannerToast(
            ev.newOwner === 'blue'
              ? t('toastFlagCapturedBlue', { code: ev.flag.code, name: localizedFlagName })
              : t('toastFlagCapturedRed', { code: ev.flag.code, name: localizedFlagName }),
            ev.newOwner
          );
          if (
            isFriendly &&
            this.player.alive &&
            Math.hypot(this.player.pos.x - ev.flag.x, this.player.pos.z - ev.flag.z) <= ev.flag.radius + 3
          ) {
            this.player.score += 250;
            this.callbacks.onScorePopup(t('popupFlagCap', { code: ev.flag.code }), true);
          }
          for (const c of this.hostClients.values()) {
            if (c.alive && c.team === ev.newOwner && Math.hypot(c.x - ev.flag.x, c.z - ev.flag.z) <= ev.flag.radius + 3) {
              c.score += 250;
            }
          }
        }

        if (this.settings.mode === 'conquest') {
          const bleed = computeTicketBleed(this.flags);
          this.blueScoreFloat = Math.max(0, this.blueScoreFloat - bleed.blueDrain * dt);
          this.redScoreFloat = Math.max(0, this.redScoreFloat - bleed.redDrain * dt);
        }
      }

      this.blueScore = Math.ceil(this.blueScoreFloat);
      this.redScore = Math.ceil(this.redScoreFloat);

      if (this.settings.mode === 'conquest') {
        if (this.redScore <= 0 || this.blueScore <= 0) {
          this.finishMatch(this.redScore <= 0 ? 'blue' : 'red');
        }
      } else if (this.settings.mode === 'tdm') {
        if (this.blueScore >= this.maxScore || this.redScore >= this.maxScore) {
          this.finishMatch(this.blueScore >= this.maxScore ? 'blue' : 'red');
        }
      }
    }

    if (this.player.alive && !this.playerVehicle && this.settings.volume > 0) {
      for (const bot of this.activeBots) {
        this.nearbySteps.update(bot, this.player, this.map.collision, this.sound, this.elapsed);
      }
      for (const remote of this.remoteSoldiers.values()) {
        this.nearbySteps.update(remote, this.player, this.map.collision, this.sound, this.elapsed);
      }
    }

    // 7. Pooled VFX, Tracers, Grenades, RPG Rockets, C4, Throwing Knives, Deployed Gadgets & Snow
    this.effects.update(
      dt,
      this.player.pos,
      this.map.collision,
      (g) => this.handleGrenadeDetonate(g),
      (g, nextPos) => this.handleDirectProjectileStep(g, nextPos),
      (kind, pos, surface) => {
        const dist = pos.distanceTo(this.player.pos);
        if (dist < 38) {
          const pan = computeStereoPan(pos, this.player.pos, this.player.yaw);
          if (kind === 'c4') this.sound.playC4Stick(dist, pan);
          else this.sound.playKnifeImpact(surface === 'metal', dist, pan);
        }
      },
      this.camera.quaternion
    );
    this.updateBallisticBullets(dt);
    this.updateDeployables(dt);
    if (!this.net.isClient && (this.settings.mode !== 'freeroam' || this.freeRoamBotsEnabled)) {
      this.botAbilityAccum += dt;
      if (this.botAbilityAccum >= 0.5) {
        this.botAbilityAccum = 0;
        this.stepBotClassAbilities();
      }
    }

    // 8. 20Hz WebRTC P2P State Synchronization!
    if (this.net.isOnline && this.state !== 'gameover') {
      this.netSyncAccum += dt;
      if (this.netSyncAccum + 1e-9 >= 0.05) {
        // Keep fractional time at 75/144 Hz and share the 20 Hz clock with vehicle poses.
        this.netSyncAccum = Math.max(0, this.netSyncAccum - 0.05);
        if (this.net.isHost) {
          this.broadcastWorldState();
        } else {
          this.net.sendToHost({
            type: 'client_pose',
            x: this.player.pos.x,
            y: this.player.pos.y,
            z: this.player.pos.z,
            yaw: this.player.yaw + Math.PI,
            pitch: this.player.pitch,
            speed: horizSpeed,
            crouching: this.player.crouching,
            reloading: this.player.reloading,
            alive: this.player.alive,
            hp: Math.ceil(this.player.hp),
            classId: this.player.classId,
            weaponId: this.player.currentAmmo.id,
          });
          const v = this.playerVehicle;
          if (v?.alive) {
            this.net.sendToHost({
              type: 'vehicle_pose',
              vehicleId: v.id,
              x: v.pos.x,
              y: v.pos.y,
              z: v.pos.z,
              yaw: v.yaw,
              hullPitch: v.hullPitch,
              hullRoll: v.hullRoll,
              turretYaw: v.turretYaw,
              turretPitch: v.turretPitch,
              speed: v.speed,
            });
          }
        }
      }
    }

    while (this.killFeed.length > 0 && this.elapsed - this.killFeed[this.killFeed.length - 1].timestamp > 6.5) {
      this.killFeed.pop();
    }

    this.cachedStance = stance;
    this.cachedReloadProgress = reloadProgress;
    this.cachedAdsAlpha = vmRes.adsAlpha;
    this.cachedIsScoped = vmRes.hideForScope;
  }

  private cachedStance: StanceId = 'stand';
  private cachedReloadProgress = 0;
  private cachedAdsAlpha = 0;
  private cachedIsScoped = false;

  private finishMatch(winner: Team): void {
    if (this.state === 'gameover') return;
    this.state = 'gameover';
    this.clearHeldInputs();
    this.viewModel.root.visible = false;
    this.releasePointerLock();
    if (this.net.isHost) {
      // Deliver personal stats from the deciding tick before the end screen is drawn.
      this.broadcastWorldState();
      this.net.broadcast({
        type: 'match_end',
        winner,
        blueScore: this.blueScore,
        redScore: this.redScore,
      });
    }
    this.callbacks.onMatchEnd(winner, winner === this.player.team, this.blueScore, this.redScore, {
      kills: this.player.kills,
      deaths: this.player.deaths,
      score: this.player.score,
    });
  }

  private emitHudSnapshot(): void {
    const spec = this.player.currentWeapon;
    const spreadRad = this.player.getCurrentSpread(this.cachedAdsAlpha);
    const spreadPx = Math.round(Math.min(72, Math.max(5, spreadRad * 540)));

    let activeCapture: CapturePointState | null = null;
    if (this.player.alive && (this.settings.mode === 'conquest' || this.settings.mode === 'freeroam')) {
      for (const f of this.flags) {
        if (Math.hypot(this.player.pos.x - f.x, this.player.pos.z - f.z) <= f.radius) {
          activeCapture = f;
          break;
        }
      }
    }

    let scopeRange: number | null = null;
    if (this.cachedIsScoped && this.player.alive) {
      const eye = this.player.getEyePosition(this.tmpVecA);
      const dir = this.camera.getWorldDirection(this.tmpVecB);
      const maxRange = Number.isFinite(this.player.currentWeapon.range) ? this.player.currentWeapon.range : 1500;
      const hit = this.map.collision.raycast(eye, dir, maxRange);
      let bestDist = hit ? hit.distance : maxRange;
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const veh = this.vehicles[vi];
        if (!veh.alive || veh === this.playerVehicle) continue;
        const vh = veh.raycastHitbox(eye, dir, bestDist);
        if (vh && vh.distance < bestDist) bestDist = vh.distance;
      }
      if (!this.net.isClient && (this.freeRoamBotsEnabled || this.settings.mode !== 'freeroam')) {
        for (let i = 0; i < this.bots.length; i++) {
          const bot = this.bots[i];
          if (!bot.alive || bot.team === this.player.team || bot.vehicleId !== null) continue;
          const res = raycastTuxHitbox(eye, dir, bot.pos, bot.crouching, bestDist, bot.yaw, bot.rig.bodyPivot.rotation.x);
          if (res && res.distance < bestDist) bestDist = res.distance;
        }
      }
      for (const remote of this.remoteSoldiers.values()) {
        if (!remote.alive || remote.vehicleId || remote.team === this.player.team) continue;
        const res = raycastTuxHitbox(
          eye,
          dir,
          remote.pos,
          remote.crouching,
          bestDist,
          remote.rig.root.rotation.y,
          remote.rig.bodyPivot.rotation.x
        );
        if (res && res.distance < bestDist) bestDist = res.distance;
      }
      scopeRange = bestDist < maxRange ? Math.round(bestDist) : null;
    }

    const markers: WorldMarkerData[] = [];
    const w = window.innerWidth;
    const h = window.innerHeight;
    const camDir = this.camera.getWorldDirection(this.tmpCamDir);

    const projectWorld = (wx: number, wy: number, wz: number) => {
      this.tmpProj.set(wx, wy, wz);
      const toPt = this.tmpVecA.copy(this.tmpProj).sub(this.camera.position);
      const dist = toPt.length();
      const inFront = toPt.dot(camDir) > 0.1;
      this.tmpProj.project(this.camera);
      return {
        x: (this.tmpProj.x * 0.5 + 0.5) * w,
        y: (-this.tmpProj.y * 0.5 + 0.5) * h,
        visible:
          inFront &&
          this.tmpProj.x >= -1.05 &&
          this.tmpProj.x <= 1.05 &&
          this.tmpProj.y >= -1.05 &&
          this.tmpProj.y <= 1.05,
        dist,
      };
    };

    const unitM = t('unitMeter');
    if (this.settings.mode === 'conquest' || this.settings.mode === 'freeroam') {
      for (const f of this.flags) {
        const p = projectWorld(f.x, f.y + 11.4, f.z);
        markers.push({
          id: f.id,
          screenX: p.x,
          screenY: p.y,
          visible: p.visible,
          kind: 'flag',
          label: f.code,
          sublabel: `${Math.round(p.dist)}${unitM}`,
          team: f.owner,
          contested: f.contested,
          distance: p.dist,
        });
      }
    }

    const pushActorMarker = (
      id: string,
      name: string,
      team: Team,
      pos: THREE.Vector3,
      spotted: boolean,
      isHumanFriend: boolean
    ) => {
      if (team === this.player.team) {
        const p = projectWorld(pos.x, pos.y + 2.02, pos.z);
        if (p.visible && p.dist < (isHumanFriend ? 130 : 58)) {
          markers.push({
            id,
            screenX: p.x,
            screenY: p.y,
            visible: true,
            kind: 'ally',
            label: isHumanFriend ? `★ ${name}` : name,
            team,
            distance: p.dist,
          });
        }
      } else if (spotted) {
        const p = projectWorld(pos.x, pos.y + 2.08, pos.z);
        if (p.visible && p.dist < 130) {
          markers.push({
            id,
            screenX: p.x,
            screenY: p.y,
            visible: true,
            kind: 'spotted',
            label: `${name} (${Math.round(p.dist)}${unitM})`,
            team,
            distance: p.dist,
          });
        }
      }
    };

    if (this.settings.mode !== 'freeroam' || this.freeRoamBotsEnabled) {
      for (const b of this.bots) {
        if (b.alive) {
          if (b.vehicleId === null) {
            pushActorMarker(b.id, b.name, b.team, b.pos, b.spottedTimer > 0, false);
          }
        } else if (
          this.player.alive &&
          this.player.classId === 'medic' &&
          b.team === this.player.team &&
          b.corpseTimer > 0
        ) {
          const p = projectWorld(b.pos.x, b.pos.y + 1.35, b.pos.z);
          if (p.visible && p.dist < 38) {
            markers.push({
              id: `rev:${b.id}`,
              screenX: p.x,
              screenY: p.y,
              visible: true,
              kind: 'revive',
              label: `${t('markerRevive')} (${Math.round(p.dist)}${unitM})`,
              team: b.team,
              distance: p.dist,
            });
          }
        }
      }
    }
    for (const r of this.remoteSoldiers.values()) {
      if (!r.alive || r.vehicleId) continue;
      pushActorMarker(r.id, r.name, r.team, r.pos, r.spotted || r.spottedTimer > 0, !r.isBot);
    }
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      if (!v.alive || !v.team || v.team === this.player.team || v.spottedTimer <= 0) continue;
      const p = projectWorld(v.pos.x, v.pos.y + v.spec.height + 1.0, v.pos.z);
      if (p.visible && p.dist < 220) {
        markers.push({
          id: `veh:${v.id}`,
          screenX: p.x,
          screenY: p.y,
          visible: true,
          kind: 'spotted',
          label: `${getVehicleText(v.type).shortName} (${Math.round(p.dist)}${unitM})`,
          team: v.team,
          distance: p.dist,
        });
      }
    }
    // Show live 3D markers on your own planted C4 charges so you can time ambushes cleanly!
    for (const dep of this.effects.deployables) {
      if (dep.kind === 'c4' && dep.ownerId === this.net.localPeerId) {
        const p = projectWorld(dep.pos.x, dep.pos.y + 0.35, dep.pos.z);
        if (p.visible && p.dist < 85) {
          markers.push({
            id: `c4:${dep.id}`,
            screenX: p.x,
            screenY: p.y,
            visible: true,
            kind: 'c4',
            label: `${t('markerC4')} • ${Math.round(p.dist)}${unitM}`,
            team: dep.team,
            distance: p.dist,
          });
        }
      }
    }

    const onlineCount = this.net.isOnline ? Math.max(1, this.lobbyRoster.length) : 1;
    const playerCls = CLASSES[this.player.classId];
    const playerClsText = getClassText(this.player.classId, playerCls);
    const revivable = this.playerVehicle ? null : this.findNearestRevivableAlly();

    let vehicleHud = null;
    let enterVehiclePrompt: string | null = null;
    if (this.player.alive && this.playerVehicle && this.playerVehicle.alive) {
      const v = this.playerVehicle;
      const opticsActive = this.player.input.aim;
      let opticsRange: number | null = null;
      if (opticsActive) {
        const gEye = v.getGunnerEyePos(this.tmpVecA);
        const gDir = v.getGunForwardDir(this.tmpVecB);
        const hitPt = this.raycastVehicleAimPoint(gEye, gDir, v, 340, 1, this.tmpVecC);
        opticsRange = Math.round(gEye.distanceTo(hitPt));
      }
      // Project actual physical gun barrel aim point onto screen for crisp 3rd-person dual-reticle feedback!
      let gunReticle = { x: w * 0.5, y: h * 0.5, visible: false, aligned: true };
      if (!opticsActive && this.vehicleCameraMode === 'third' && !this.vehicleCameraFellBackToFirst) {
        const muzzle = v.getMuzzleWorldPos(this.tmpVecA);
        const gDir = v.getGunForwardDir(this.tmpVecB);
        const hitPt = this.raycastVehicleAimPoint(muzzle, gDir, v, 240, 2, this.tmpVecC);
        const proj = projectWorld(hitPt.x, hitPt.y, hitPt.z);
        const errPx = Math.hypot(proj.x - w * 0.5, proj.y - h * 0.5);
        gunReticle = {
          x: proj.x,
          y: proj.y,
          visible: proj.visible,
          aligned: proj.visible && errPx < 22,
        };
      }
      vehicleHud = v.getHudState(this.vehicleCameraMode, opticsActive, opticsRange, undefined, gunReticle);
    } else if (this.player.alive) {
      const nearVeh = this.findNearestEnterableVehicle();
      if (nearVeh) {
        const isEnemyVeh = nearVeh.team !== null && nearVeh.team !== this.player.team;
        enterVehiclePrompt = t(isEnemyVeh ? 'enterEnemyVehiclePrompt' : 'enterVehiclePrompt', {
          name: getVehicleText(nearVeh.type).name,
        });
      }
    }

    const snapshot: HudSnapshot = {
      mapId: this.map.mapId,
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      armor: Math.ceil(this.player.armor),
      weapon: spec,
      activeSlot: this.player.activeSlot,
      primaryShortName: WEAPONS[this.player.primary.id].shortName,
      secondaryShortName: WEAPONS[this.player.secondary.id].shortName,
      ammoInMag: this.player.currentAmmo.mag,
      ammoReserve: this.player.currentAmmo.reserve,
      reloading: this.player.reloading,
      reloadProgress: this.cachedReloadProgress,
      grenades: this.player.grenades,
      stance: this.cachedStance,
      classId: this.player.classId,
      gadgetId: playerCls.gadgetId,
      gadgetName: playerClsText.gadgetShort,
      gadgetReady: this.player.gadgetCooldown <= 0,
      gadgetCooldown: Math.ceil(this.player.gadgetCooldown),
      gadgetAccent: playerCls.accentColor,
      slot3Id: playerCls.slot3Id,
      slot3Name: playerClsText.slot3Name,
      slot3Short: playerClsText.slot3Short,
      slot3Ammo: this.player.slot3Ammo,
      slot3MaxAmmo: this.player.slot3MaxAmmo,
      slot3PlantedCount: this.effects.countOwnerC4(this.net.localPeerId),
      slot3RechargeProgress: this.player.getSlot3RechargeProgress(),
      slot3Bracing: this.player.isBracingShield,
      revivePrompt: revivable ? t('revivePrompt', { name: revivable.name }) : null,
      blueScore: this.blueScore,
      redScore: this.redScore,
      maxScore: this.maxScore,
      mode: this.settings.mode,
      fps: this.timing.fps,
      frameP95Ms: this.timing.p95,
      drawCalls: this.lastSceneCalls || this.renderer.info.render.calls,
      triangles: this.lastSceneTriangles || this.renderer.info.render.triangles,
      showTelemetry: this.settings.showTelemetry,
      spreadPx,
      adsAlpha: this.cachedAdsAlpha,
      isScoped: this.cachedIsScoped,
      scopeRange,
      scopeSwayX: this.scopeSwayX,
      scopeSwayY: this.scopeSwayY,
      holdingBreath: this.holdingBreath,
      streak: this.player.streak,
      uavReady: this.player.uavReady,
      airstrikeReady: this.player.airstrikeReady,
      armorReady: this.player.armorReady,
      uavActiveTime: Math.ceil(this.uavActiveTime),
      zoneName: this.map.terrain.getZoneName(this.player.pos.x, this.player.pos.z),
      activeCapture,
      flags: this.flags,
      killFeed: this.killFeed,
      playerAlive: this.player.alive,
      playerTeam: this.player.team,
      respawnRemaining: this.respawnCountdown,
      lastKillerText: this.lastKillerText,
      freeRoamBotsEnabled: this.freeRoamBotsEnabled,
      netRole: this.net.role,
      roomCode: this.net.roomCode,
      pingMs: this.net.pingMs,
      onlineCount,
      vehicle: vehicleHud,
      enterVehiclePrompt,
    };

    this.callbacks.onHudUpdate(snapshot, markers);
  }

  // =========================================================================
  // INPUT & WINDOW EVENTS
  // =========================================================================
  private onResize = () => {
    const q = QUALITY_PRESETS[this.settings.quality];
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(renderPixelRatio(window.devicePixelRatio, q.dprCap, this.settings.renderScale));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.postProcess.resize(window.innerWidth, window.innerHeight);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

    if (e.code === 'Escape') {
      if (this.state === 'playing' && (!this.player.alive || document.pointerLockElement !== this.canvas)) {
        this.pauseMatch();
        this.callbacks.onPauseRequest();
      }
      return;
    }

    if (this.state !== 'playing' || !this.player.alive) return;
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    switch (e.code) {
      case 'KeyW':
        this.player.input.forward = true;
        break;
      case 'KeyS':
        this.player.input.backward = true;
        break;
      case 'KeyA':
        this.player.input.left = true;
        break;
      case 'KeyD':
        this.player.input.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.player.input.sprint = true;
        break;
      case 'KeyC':
        if (this.playerVehicle) {
          this.vehicleCameraMode = this.vehicleCameraMode === 'third' ? 'first' : 'third';
          this.sound.playWeaponSwitch();
        } else {
          this.player.input.crouch = true;
        }
        break;
      case 'ControlLeft':
        this.player.input.crouch = true;
        break;
      case 'Space':
        if (!this.playerVehicle) this.player.setJumpHeld(true);
        else this.player.input.jump = true;
        break;
      case 'KeyR':
        if (this.playerVehicle) {
          if (this.playerVehicle.startPrimaryReload()) this.sound.playReloadClick('start');
        } else if (this.player.startReload()) {
          this.sound.playReloadClick('start');
        }
        break;
      case 'Digit1':
        if (this.playerVehicle) {
          this.playerVehicle.weaponSlot = 'primary';
          this.sound.playWeaponSwitch();
        } else {
          this.equipSlot('primary');
        }
        break;
      case 'Digit2':
        if (this.playerVehicle && this.playerVehicle.spec.hasSecondary) {
          this.playerVehicle.weaponSlot = 'secondary';
          this.sound.playWeaponSwitch();
        } else if (!this.playerVehicle) {
          this.equipSlot('secondary');
        }
        break;
      case 'Digit3':
        if (!this.playerVehicle) this.equipSlot('gadget');
        break;
      case 'KeyG':
        if (!this.playerVehicle) this.throwPlayerGrenade();
        break;
      case 'KeyE':
        if (!this.playerVehicle) this.triggerPlayerClassGadget();
        break;
      case 'KeyF':
        if (!this.tryEnterOrExitVehicle()) {
          if (!this.playerVehicle) this.viewModel.triggerInspect();
        }
        break;
      case 'KeyQ':
        this.spotEnemyUnderCrosshair();
        break;
      case 'Digit4':
        this.activateKillstreak('uav');
        break;
      case 'Digit5':
        this.activateKillstreak('airstrike');
        break;
      case 'Digit6':
        this.activateKillstreak('armor');
        break;
      case 'KeyB':
        if (this.settings.mode === 'freeroam') {
          this.releasePointerLock();
          this.callbacks.onOpenLoadoutInMatch();
        }
        break;
      case 'KeyH':
        if (this.settings.mode === 'freeroam' && this.player.alive) {
          this.player.resupplyAll();
          this.sound.playStimHeal();
          this.callbacks.onScorePopup(t('popupResupply'), false);
        }
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'KeyW':
        this.player.input.forward = false;
        break;
      case 'KeyS':
        this.player.input.backward = false;
        break;
      case 'KeyA':
        this.player.input.left = false;
        break;
      case 'KeyD':
        this.player.input.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.player.input.sprint = false;
        break;
      case 'KeyC':
      case 'ControlLeft':
        this.player.input.crouch = false;
        break;
      case 'Space':
        this.player.setJumpHeld(false);
        break;
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.state !== 'playing' || !this.player.alive) return;
    if (document.pointerLockElement !== this.canvas) return;
    const dx = Math.max(-120, Math.min(120, e.movementX));
    const dy = Math.max(-120, Math.min(120, e.movementY));
    const inVehOptics = Boolean(this.playerVehicle && this.player.input.aim);
    this.player.addLookDelta(
      dx,
      dy,
      this.settings.sensitivity,
      this.cachedAdsAlpha,
      this.cachedIsScoped || inVehOptics
    );
    this.viewModel.addMouseSway(dx, dy);
  };

  private onMouseDown = (e: MouseEvent) => {
    this.sound.unlock();
    if (this.state !== 'playing' || !this.player.alive) return;
    if (document.pointerLockElement !== this.canvas) {
      this.requestPointerLock();
      return;
    }
    if (e.button === 0) this.player.input.fire = true;
    else if (e.button === 2) this.player.input.aim = true;
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.player.input.fire = false;
    else if (e.button === 2) this.player.input.aim = false;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.state === 'playing') e.preventDefault();
  };

  private onPointerLockChange = () => {
    if (document.pointerLockElement !== this.canvas && this.state === 'playing' && this.player.alive) {
      this.clearHeldInputs();
      this.state = 'paused';
      this.callbacks.onPauseRequest();
    }
  };

  private clearHeldInputs(): void {
    this.player.input.forward = false;
    this.player.input.backward = false;
    this.player.input.left = false;
    this.player.input.right = false;
    this.player.input.sprint = false;
    this.player.input.crouch = false;
    this.player.cancelJumpInput();
    this.player.input.fire = false;
    this.player.input.aim = false;
  }

  private onWheel = (e: WheelEvent) => {
    if (this.state !== 'playing' || !this.player.alive) return;
    if (document.pointerLockElement !== this.canvas) return;
    if (Math.abs(e.deltaY) < 4) return;
    if (this.playerVehicle) {
      if (this.playerVehicle.spec.hasSecondary) {
        this.playerVehicle.weaponSlot = this.playerVehicle.weaponSlot === 'primary' ? 'secondary' : 'primary';
        this.sound.playWeaponSwitch();
      }
      return;
    }
    this.player.cycleSlot(e.deltaY > 0 ? 1 : -1);
    this.syncViewModelToActiveSlot(false);
    this.sound.playWeaponSwitch();
  };

  // =========================================================================
  // MILITARY VEHICLES SYSTEM (ENTRY/EXIT, WEAPONS, DAMAGE, REPAIR, AI CREWS)
  // =========================================================================
  private raycastVehicleAimPoint(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    ignoreVeh: MilitaryVehicle,
    maxDist: number,
    minDist: number,
    out: THREE.Vector3
  ): THREE.Vector3 {
    const worldHit = this.map.collision.raycast(origin, dir, maxDist);
    let bestDist = worldHit ? worldHit.distance : maxDist;

    for (let wi = 0; wi < this.vehicleWrecks.length; wi++) {
      const wh = this.vehicleWrecks[wi].raycastHitbox(origin, dir, bestDist);
      if (wh && wh.distance < bestDist) bestDist = wh.distance;
    }
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const veh = this.vehicles[vi];
      if (!veh.alive || veh === ignoreVeh) continue;
      const vh = veh.raycastHitbox(origin, dir, bestDist);
      if (vh && vh.distance < bestDist) bestDist = vh.distance;
    }
    // Include enemy infantry hitboxes so 3rd-person vehicle crosshairs converge cleanly on foot soldiers!
    const shooterTeam = ignoreVeh.team ?? this.player.team;
    for (let bi = 0; bi < this.activeBots.length; bi++) {
      const b = this.activeBots[bi];
      if (!b.alive || b.vehicleId !== null || b.team === shooterTeam) continue;
      const bh = raycastTuxHitbox(origin, dir, b.pos, b.crouching, bestDist, b.yaw, b.rig.bodyPivot.rotation.x);
      if (bh && bh.distance < bestDist) bestDist = bh.distance;
    }
    for (const r of this.remoteSoldiers.values()) {
      if (!r.alive || r.vehicleId || r.team === shooterTeam) continue;
      const rh = raycastTuxHitbox(origin, dir, r.pos, r.crouching, bestDist, r.rig.root.rotation.y, r.rig.bodyPivot.rotation.x);
      if (rh && rh.distance < bestDist) bestDist = rh.distance;
    }

    const clampedDist = Math.max(minDist, bestDist);
    return out.copy(origin).addScaledVector(dir, clampedDist);
  }

  findNearestEnterableVehicle(): MilitaryVehicle | null {
    if (!this.player.alive || this.playerVehicle) return null;
    return findNearestEnterableVehicleInList(this.vehicles, this.player.pos);
  }

  private tryEnterOrExitVehicle(): boolean {
    if (!this.player.alive) return false;
    if (this.playerVehicle) {
      const v = this.playerVehicle;
      const exitPos = v.getSafeExitPosition(this.map.collision, this.tmpVecA, this.vehicles, this.vehicleWrecks);
      // Inherit gentle fraction of vehicle momentum when bailing out on the move!
      const exitVelX = v.vel.x * 0.25;
      const exitVelZ = v.vel.z * 0.25;
      v.disembark();
      this.playerVehicle = null;
      this.player.pos.copy(exitPos);
      this.player.vel.set(exitVelX, 0, exitVelZ);
      this.sound.playWeaponSwitch();
      if (this.net.isClient) {
        this.net.sendToHost({ type: 'vehicle_exit', vehicleId: v.id, driverId: this.net.localPeerId });
      }
      return true;
    }

    const near = this.findNearestEnterableVehicle();
    if (!near) return false;
    const wasEnemy = near.team !== null && near.team !== this.player.team;
    near.board(this.net.localPeerId, this.player.name, this.player.team, false);
    this.playerVehicle = near;
    this.player.yaw = near.turretYaw;
    this.player.pitch = near.turretPitch;
    this.player.reloading = false;
    this.player.sliding = false;
    this.player.crouching = false;
    this.sound.playGadgetDeploy();
    if (wasEnemy) {
      this.player.score += 100;
      this.callbacks.onScorePopup(t('popupVehicleHijacked', { name: getVehicleText(near.type).shortName }), true);
    }
    if (this.net.isClient) {
      this.net.sendToHost({
        type: 'vehicle_enter',
        vehicleId: near.id,
        driverId: this.net.localPeerId,
        driverName: this.player.name,
        team: this.player.team,
      });
    }
    return true;
  }

  private fireVehicleWeapon(
    v: MilitaryVehicle,
    useSecondary: boolean,
    attackerId: string,
    attackerName: string,
    attackerTeam: Team
  ): void {
    const isLocalPlayer = attackerId === this.net.localPeerId;
    const muzzle = v.getMuzzleWorldPos(this.tmpVecA);
    const dir = v.getGunForwardDir(this.tmpVecB);
    const distToPlayer = muzzle.distanceTo(this.player.pos);
    const panToPlayer = computeStereoPan(muzzle, this.player.pos, this.player.yaw);

    if (useSecondary) {
      if (!v.canFireSecondary()) return;
      v.consumeSecondaryShot();

      if (v.type === 'ifv') {
        // IFV Secondary: High-velocity ATGM SUDO-TOW Anti-Armor Missile!
        const vel = dir.clone().multiplyScalar(84);
        this.effects.throwGrenade(muzzle, vel, attackerId, attackerName, attackerTeam, 4.5, false, true, 'atgm');
        this.sound.playRocketLaunch(distToPlayer, panToPlayer);
        if (isLocalPlayer) this.hitstopShake = Math.min(0.24, this.hitstopShake + 0.14);
        if (this.net.isOnline) {
          const pkt: NetPacket = {
            type: 'grenade',
            ownerId: attackerId,
            ownerName: attackerName,
            team: attackerTeam,
            ox: muzzle.x,
            oy: muzzle.y,
            oz: muzzle.z,
            vx: vel.x,
            vy: vel.y,
            vz: vel.z,
            isAirstrike: false,
            impactDetonate: true,
            kind: 'atgm',
          };
          if (this.net.isClient) this.net.sendToHost(pkt);
          else this.net.broadcast(pkt);
        }
      } else {
        // Tank Secondary: Coaxial 7.62mm Machine Gun (fast hitscan tracer!)
        this.fireVehicleBallisticBurst(v, muzzle, dir, 24, 0.012, 220, false, t('wepCoaxMg'), attackerId, attackerName, attackerTeam);
        this.sound.playWeaponFire('m249_krnl', distToPlayer, panToPlayer);
      }
      return;
    }

    if (!v.canFirePrimary()) return;
    v.consumePrimaryShot();

    if (v.type === 'tank') {
      const vel = dir.clone().multiplyScalar(v.spec.primaryShellSpeed);
      this.effects.throwGrenade(muzzle, vel, attackerId, attackerName, attackerTeam, 4.8, false, true, 'tank_shell');
      this.effects.spawnCannonBlast(muzzle, dir, 1.15);
      this.sound.playTankCannon(distToPlayer, panToPlayer);
      if (isLocalPlayer) this.hitstopShake = Math.min(0.32, this.hitstopShake + 0.24);
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'grenade',
          ownerId: attackerId,
          ownerName: attackerName,
          team: attackerTeam,
          ox: muzzle.x,
          oy: muzzle.y,
          oz: muzzle.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          isAirstrike: false,
          impactDetonate: true,
          kind: 'tank_shell',
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
    } else if (v.type === 'ifv') {
      const vel = dir.clone().multiplyScalar(v.spec.primaryShellSpeed);
      this.effects.throwGrenade(muzzle, vel, attackerId, attackerName, attackerTeam, 3.6, false, true, 'ifv_shell');
      this.effects.spawnCannonBlast(muzzle, dir, 0.5);
      this.sound.playAutocannon(distToPlayer, panToPlayer);
      if (isLocalPlayer) this.hitstopShake = Math.min(0.18, this.hitstopShake + 0.085);
      if (this.net.isOnline) {
        const pkt: NetPacket = {
          type: 'grenade',
          ownerId: attackerId,
          ownerName: attackerName,
          team: attackerTeam,
          ox: muzzle.x,
          oy: muzzle.y,
          oz: muzzle.z,
          vx: vel.x,
          vy: vel.y,
          vz: vel.z,
          isAirstrike: false,
          impactDetonate: true,
          kind: 'ifv_shell',
        };
        if (this.net.isClient) this.net.sendToHost(pkt);
        else this.net.broadcast(pkt);
      }
    } else {
      // Buggy .50cal Heavy Machine Gun (heavy AP rapid fire!)
      this.fireVehicleBallisticBurst(v, muzzle, dir, 30, 0.015, 240, true, t('wepBuggyHmg'), attackerId, attackerName, attackerTeam);
      this.sound.playHeavyMg(distToPlayer, panToPlayer);
      if (isLocalPlayer) this.hitstopShake = Math.min(0.14, this.hitstopShake + 0.04);
    }
  }

  private fireVehicleBallisticBurst(
    shooterVeh: MilitaryVehicle,
    origin: THREE.Vector3,
    baseDir: THREE.Vector3,
    dmg: number,
    spread: number,
    range: number,
    heavyAp: boolean,
    weaponLabel: string,
    attackerId: string,
    attackerName: string,
    attackerTeam: Team
  ): void {
    const dir = baseDir.clone();
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 1.6;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    const worldHit = this.map.collision.raycast(origin, dir, range);
    let bestDist = worldHit ? worldHit.distance : range;
    let hitPoint = worldHit ? worldHit.point : origin.clone().addScaledVector(dir, range);

    let hitVeh: MilitaryVehicle | null = null;
    let hitVehRear = false;
    let hitWreckNormal: THREE.Vector3 | null = null;
    let hitBot: TuxBot | null = null;
    let hitRemote: RemoteSoldier | null = null;
    let hitPlayer = false;
    let hitHead = false;

    for (let wi = 0; wi < this.vehicleWrecks.length; wi++) {
      const wh = this.vehicleWrecks[wi].raycastHitbox(origin, dir, bestDist);
      if (wh && wh.distance < bestDist) {
        bestDist = wh.distance;
        hitPoint = wh.point;
        hitWreckNormal = wh.normal;
      }
    }

    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const veh = this.vehicles[vi];
      if (!veh.alive || veh === shooterVeh) continue;
      const vh = veh.raycastHitbox(origin, dir, bestDist);
      if (vh && vh.distance < bestDist) {
        bestDist = vh.distance;
        hitVeh = veh;
        hitVehRear = vh.rearHit;
        hitWreckNormal = null;
        hitPoint = vh.point;
      }
    }

    if (attackerTeam !== this.player.team && this.player.alive && !this.playerVehicle) {
      const pr = raycastTuxHitbox(origin, dir, this.player.pos, this.player.crouching || this.player.sliding, bestDist, this.player.yaw + Math.PI);
      if (pr && pr.distance < bestDist) {
        bestDist = pr.distance;
        hitPlayer = true;
        hitHead = pr.headshot;
        hitVeh = null;
        hitWreckNormal = null;
        hitPoint = pr.point;
      }
    }

    if (!this.net.isClient) {
      for (let i = 0; i < this.activeBots.length; i++) {
        const b = this.activeBots[i];
        if (!b.alive || b.team === attackerTeam || b.vehicleId !== null) continue;
        const br = raycastTuxHitbox(origin, dir, b.pos, b.crouching, bestDist, b.yaw, b.rig.bodyPivot.rotation.x);
        if (br && br.distance < bestDist) {
          bestDist = br.distance;
          hitBot = b;
          hitHead = br.headshot;
          hitVeh = null;
          hitWreckNormal = null;
          hitPlayer = false;
          hitPoint = br.point;
        }
      }
    }

    for (const r of this.remoteSoldiers.values()) {
      if (!r.alive || r.vehicleId || r.team === attackerTeam) continue;
      const rr = raycastTuxHitbox(origin, dir, r.pos, r.crouching, bestDist, r.rig.root.rotation.y, r.rig.bodyPivot.rotation.x);
      if (rr && rr.distance < bestDist) {
        bestDist = rr.distance;
        hitRemote = r;
        hitHead = rr.headshot;
        hitBot = null;
        hitVeh = null;
        hitWreckNormal = null;
        hitPlayer = false;
        hitPoint = rr.point;
      }
    }

    this.effects.spawnTracer(origin, hitPoint, 260, attackerTeam === 'blue' ? 0x7dd3fc : 0xff9f43);
    const isLocal = attackerId === this.net.localPeerId;
    const armorPen = heavyAp ? 0.45 : 0.2;
    let sentTargetId: string | undefined;
    let sentDamage: number | undefined;
    let sentBarrelTag: string | undefined;

    if (hitVeh) {
      if (hitVeh.team !== attackerTeam) {
        if (this.net.isClient && isLocal) {
          this.net.sendToHost({
            type: 'vehicle_hit',
            vehicleId: hitVeh.id,
            amount: dmg,
            isSmallArms: !heavyAp,
            isHeavyAp: heavyAp,
            isExplosive: false,
            rearHit: hitVehRear,
            attackerId,
            attackerName,
            attackerTeam,
            weaponName: weaponLabel,
          });
        } else if (!this.net.isClient) {
          const res = this.applyDamageToVehicle(
            hitVeh,
            dmg,
            !heavyAp,
            heavyAp,
            false,
            hitVehRear,
            hitPoint,
            attackerId,
            attackerName,
            attackerTeam,
            weaponLabel
          );
          if (isLocal && !res.ricochet) {
            this.sound.playHitmarker(res.rearCrit, res.destroyed);
            this.callbacks.onHitmarker(res.rearCrit, res.destroyed);
          }
        }
      }
    } else if (hitPlayer) {
      this.applyDamageToPlayer(Math.round(dmg * 0.65), origin, attackerName, weaponLabel, undefined, attackerId, attackerTeam, hitHead, armorPen);
    } else if (hitBot) {
      this.effects.spawnTuxHitFeathers(hitPoint, hitHead);
      const died = hitBot.takeDamage(dmg, armorPen);
      if (isLocal) {
        this.sound.playHitmarker(hitHead, died);
        this.callbacks.onHitmarker(hitHead, died);
      }
      if (died) {
        this.awardAuthoritativeKill(attackerId, attackerName, attackerTeam, hitBot.name, hitBot.team, weaponLabel, hitHead);
      }
    } else if (hitRemote) {
      this.effects.spawnTuxHitFeathers(hitPoint, hitHead);
      sentTargetId = hitRemote.id;
      sentDamage = dmg;
      if (this.net.isHost) {
        this.applyHostAuthoritativeHit(
          attackerId,
          attackerName,
          attackerTeam,
          weaponLabel,
          hitRemote.id,
          dmg,
          hitHead,
          origin,
          hitPoint,
          armorPen
        );
      }
      if (isLocal) {
        const likelyKill = hitRemote.hp - dmg <= 0;
        this.sound.playHitmarker(hitHead, likelyKill);
        this.callbacks.onHitmarker(hitHead, likelyKill);
      }
    } else if (hitWreckNormal) {
      this.effects.spawnImpact(hitPoint, hitWreckNormal, 'metal');
    } else if (worldHit) {
      this.effects.spawnImpact(worldHit.point, worldHit.normal, worldHit.surface);
      if (worldHit.tag && worldHit.tag.startsWith('barrel:')) {
        sentBarrelTag = worldHit.tag;
        if (!this.net.isClient) {
          this.detonateBarrelByTag(worldHit.tag, attackerId, attackerName, attackerTeam);
        }
      }
    }

    if (this.net.isOnline && (isLocal || this.net.isHost)) {
      const pkt: NetPacket = {
        type: 'shot',
        shooterId: attackerId,
        shooterName: attackerName,
        team: attackerTeam,
        weaponId: heavyAp ? 'pkm_sys' : 'm249_krnl',
        mx: origin.x,
        my: origin.y,
        mz: origin.z,
        ex: hitPoint.x,
        ey: hitPoint.y,
        ez: hitPoint.z,
        hitTargetId: sentTargetId,
        headshot: hitHead,
        damage: sentDamage,
        barrelTag: sentBarrelTag,
      };
      if (this.net.isClient) this.net.sendToHost(pkt);
      else this.net.broadcast(pkt);
    }
  }

  private applyDamageToVehicle(
    v: MilitaryVehicle,
    rawAmount: number,
    isSmallArms: boolean,
    isHeavyAp: boolean,
    isExplosive: boolean,
    rearHit: boolean,
    hitPoint: THREE.Vector3,
    attackerId: string,
    attackerName: string,
    attackerTeam: Team,
    weaponLabel: string
  ) {
    const res = v.takeDamage(rawAmount, isSmallArms, isHeavyAp, isExplosive, rearHit);
    const isLocalAttacker = attackerId === this.net.localPeerId;
    const isLocalVictim = this.playerVehicle === v;

    if (res.ricochet) {
      this.sound.playArmorRicochet(hitPoint.distanceTo(this.player.pos));
      if (isLocalAttacker && this.elapsed - this.lastRicochetPopupAt > 2.2) {
        this.lastRicochetPopupAt = this.elapsed;
        this.callbacks.onScorePopup(t('popupVehicleRicochet'), false);
      }
      return res;
    }

    if (isLocalVictim) {
      this.sound.playDamageTaken();
      this.hitstopShake = Math.min(0.28, this.hitstopShake + (isExplosive ? 0.18 : 0.06));
      const dx = hitPoint.x - v.pos.x;
      const dz = hitPoint.z - v.pos.z;
      this.callbacks.onDamageDirection(Math.atan2(dx, -dz) + this.player.yaw);
    }

    if (isLocalAttacker && res.rearCrit && !res.destroyed) {
      this.callbacks.onScorePopup(t('popupVehicleHitRear', { dmg: res.appliedDamage }), true);
    }

    if (res.destroyed) {
      const blastPos = v.pos.clone();
      const vName = getVehicleText(v.type).shortName;
      const occupantId = v.driverId;
      const occupantIsBot = v.driverIsBot;
      v.disembark();
      this.botVehiclePaths.delete(v.id);
      this.botVehicleAi.delete(v.id);
      this.spawnVehicleWreck(v);
      this.effects.spawnExplosion(blastPos, 2.05);
      this.sound.playExplosion(blastPos.distanceTo(this.player.pos));

      // Chain-detonate any C4 bricks stuck onto this vehicle when it blows up!
      const chainedC4 = this.effects.detonateVehicleAttachedC4(v.id);
      if (!this.net.isClient && chainedC4.length > 0) {
        for (const cb of chainedC4) {
          this.applyExplosionDamage(cb.pos, 12.5, 260, cb.ownerId, cb.ownerName, cb.team, t('wepC4'), false, v.id);
        }
      }

      if (isLocalAttacker) {
        this.player.score += 300;
        this.callbacks.onScorePopup(t('popupVehicleDestroyed', { name: vName }), true);
      }

      // Destroy occupant inside!
      if (occupantId === this.net.localPeerId && this.player.alive) {
        this.playerVehicle = null;
        this.applyDamageToPlayer(999, blastPos, attackerName, weaponLabel, undefined, attackerId, attackerTeam, false, 1.0, 'explosive');
      } else if (occupantId && occupantIsBot) {
        const botDriver = this.bots.find((b) => b.id === occupantId);
        if (botDriver && botDriver.alive) {
          botDriver.vehicleId = null;
          botDriver.takeDamage(999);
          this.awardAuthoritativeKill(attackerId, attackerName, attackerTeam, botDriver.name, botDriver.team, weaponLabel, false);
        }
      } else if (occupantId && this.net.isHost) {
        this.net.sendToPeer(occupantId, {
          type: 'damage',
          targetId: occupantId,
          amount: 999,
          armorPen: 1.0,
          fromX: blastPos.x,
          fromZ: blastPos.z,
          attackerId,
          attackerName,
          attackerTeam,
          weaponName: weaponLabel,
          headshot: false,
        });
      }
    }

    return res;
  }

  private resolveActorAgainstVehicles(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    radius: number,
    height: number,
    dt: number
  ): { collided: boolean; groundedOnRoof: boolean } {
    let collided = false;
    let groundedOnRoof = false;
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      if (!v.alive) continue;
      const res = v.resolveActorCollision(pos, vel, radius, height, dt);
      if (res.collided) {
        collided = true;
        if (res.groundedOnRoof) groundedOnRoof = true;
      }
    }
    return { collided, groundedOnRoof };
  }

  private updateVehicles(dt: number): void {
    if (this.vehicles.length === 0) return;

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];

      // 1. Respawn destroyed vehicles on Host / Solo
      if (!v.alive) {
        if (!this.net.isClient) {
          v.respawnTimer -= dt;
          if (v.respawnTimer <= 0) {
            const flagOwner = v.spawnDef.flagId
              ? this.flags.find((f) => f.id === v.spawnDef.flagId)?.owner ?? null
              : null;
            v.resetToSpawn(this.map.collision, flagOwner);
            this.vehicleSpawnGrace.set(v.id, 5.5);
            this.botVehicleAi.delete(v.id);
          }
        }
        continue;
      }

      // 2. Smoke & Fire visuals for damaged vehicles + wheel/track dust plumes when driving fast!
      const hpRatio = v.hp / v.maxHp;
      if (hpRatio < 0.48) {
        v.smokeAccum += dt;
        const smokeStep = hpRatio < 0.22 ? 0.08 : 0.18;
        if (v.smokeAccum >= smokeStep) {
          v.smokeAccum = 0;
          const smokePos = this.tmpVecA.set(v.pos.x, v.pos.y + v.spec.height * 0.72, v.pos.z);
          this.effects.spawnVehicleSmoke(smokePos, hpRatio < 0.22);
        }
      }
      const absSpd = Math.hypot(v.speed, v.latSpeed);
      if ((absSpd > 4.8 || v.drifting) && v.pos.distanceTo(this.player.pos) < 120) {
        v.dustAccum += dt;
        const driftBoost = v.drifting || v.handbrakeActive ? 0.55 : 1.0;
        const dustStep = Math.max(0.038, (0.15 - (absSpd / Math.max(1, v.spec.maxSpeed)) * 0.09) * driftBoost);
        if (v.dustAccum >= dustStep) {
          v.dustAccum = 0;
          const [dL, dR] = v.getDustEmitterPositions();
          const ratio = Math.min(1.25, absSpd / v.spec.maxSpeed + (v.drifting ? 0.35 : 0));
          this.effects.spawnVehicleDust(dL, ratio);
          this.effects.spawnVehicleDust(dR, ratio);
        }
      }

      // 3. Unoccupied vehicle settle & abandoned return-to-base timer
      if (v.driverId === null && !this.net.isClient) {
        v.updatePhysics(dt, 0, 0, false, null, null, this.map.collision, this.vehicles);
        const distFromSpawn = Math.hypot(v.pos.x - v.spawnDef.x, v.pos.z - v.spawnDef.z);
        const spawnTeam: Team | null =
          v.spawnDef.owner === 'flag'
            ? (this.flags.find((f) => f.id === v.spawnDef.flagId)?.owner ?? null)
            : v.spawnDef.owner;
        const isStolenAtSpawn = spawnTeam !== null && v.team !== null && v.team !== spawnTeam;
        if (distFromSpawn > 22 || isStolenAtSpawn) {
          v.abandonedTimer += dt;
          if (v.abandonedTimer > 45) {
            v.resetToSpawn(this.map.collision, spawnTeam);
            this.vehicleSpawnGrace.set(v.id, 5.5);
            this.botVehicleAi.delete(v.id);
          }
        } else {
          v.abandonedTimer = 0;
        }
      }

      // 4. Repair Pads + Engineer Field Repair!
      v.repairing = false;
      if (v.hp < v.maxHp && !this.net.isClient) {
        for (let r = 0; r < this.map.repairPads.length; r++) {
          const pad = this.map.repairPads[r];
          const padTeam =
            pad.owner === 'flag' && pad.flagId
              ? this.flags.find((f) => f.id === pad.flagId)?.owner ?? null
              : pad.owner;
          if (padTeam && (v.team === padTeam || v.team === null)) {
            if (Math.hypot(v.pos.x - pad.x, v.pos.z - pad.z) <= pad.radius) {
              v.hp = Math.min(v.maxHp, v.hp + 38 * dt);
              v.repairing = true;
              break;
            }
          }
        }

        // Engineer on foot passively field-repairs nearby damaged friendly vehicle!
        if (
          !v.repairing &&
          this.player.alive &&
          !this.playerVehicle &&
          this.player.classId === 'engineer' &&
          v.team === this.player.team &&
          this.player.pos.distanceTo(v.pos) < 5.8
        ) {
          v.hp = Math.min(v.maxHp, v.hp + 20 * dt);
          v.repairing = true;
          this.repairScoreAccum += dt;
          if (this.repairScoreAccum >= 1.5) {
            this.repairScoreAccum = 0;
            this.player.score += 15;
            this.effects.spawnHealBurst(v.pos, 0x34f5a8);
            this.callbacks.onScorePopup(t('popupVehicleRepair'), false);
          }
        }
      }

      // 5. Roadkill / Ramming enemy infantry via exact OBB hull & closing speed (excl. roof-riders, incl. drift & remote clients!)
      const ramOwnerId = v.driverId ?? (v.ghostCoastTimer > 0 ? v.lastDriverId : null);
      const ramOwnerName = v.driverId ? v.driverName : v.lastDriverName;
      const ramTeam = v.driverId ? v.team : v.lastDriverTeam ?? v.team;
      const ramSpeed = Math.hypot(v.speed, v.latSpeed);
      if (!this.net.isClient && ramOwnerId && ramSpeed >= v.spec.ramMinSpeed * 0.75 && ramTeam) {
        const isLocalDriver = ramOwnerId === this.net.localPeerId;
        const isHeavyVeh = v.type !== 'buggy';
        for (let bi = 0; bi < this.activeBots.length; bi++) {
          const b = this.activeBots[bi];
          if (!b.alive || b.team === ramTeam || b.vehicleId !== null) continue;
          const bH = b.crouching ? 1.24 : 1.78;
          const hit = v.evaluateInfantryRam(b.pos, b.vel, 0.44, bH);
          if (!hit) continue;
          const cdKey = `${v.id}:${b.id}`;
          if ((this.ramHitCooldowns.get(cdKey) ?? -1) > this.elapsed) continue;
          this.ramHitCooldowns.set(cdKey, this.elapsed + 0.42);

          b.applyKnockback(hit.knockbackX, hit.knockbackY, hit.knockbackZ, hit.lethal ? 0.65 : 0.34);
          const died = b.takeDamage(hit.damage, 0.9);
          v.applyInfantryRamReaction(hit.normalX, hit.normalZ, hit.closingSpeed);

          this.tmpVecA.set(hit.contactX, hit.contactY, hit.contactZ);
          this.effects.spawnTuxHitFeathers(this.tmpVecA, hit.lethal || died);
          this.effects.spawnVehicleDust(this.tmpVecA, hit.lethal || died ? 1.2 : 0.75);
          this.sound.playVehicleRamImpact(
            isHeavyVeh,
            hit.lethal || died,
            this.tmpVecA.distanceTo(this.player.pos),
            computeStereoPan(this.tmpVecA, this.player.pos, this.player.yaw)
          );
          if (isLocalDriver) {
            this.sound.playHitmarker(false, died);
            this.callbacks.onHitmarker(false, died);
            this.hitstopShake = Math.min(0.24, this.hitstopShake + (died ? 0.12 : 0.06));
          }
          if (died) {
            this.awardAuthoritativeKill(ramOwnerId, ramOwnerName, ramTeam, b.name, b.team, t('wepVehicleRam'), false);
            if (isLocalDriver) {
              this.callbacks.onScorePopup(t('popupRoadkill', { name: b.name }), true);
            }
          }
        }
        if (this.player.alive && !this.playerVehicle && this.player.team !== ramTeam) {
          const pH = this.player.crouching || this.player.sliding ? CROUCH_HEIGHT : STAND_HEIGHT;
          const hit = v.evaluateInfantryRam(this.player.pos, this.player.vel, PLAYER_RADIUS, pH);
          const cdKey = `${v.id}:${this.net.localPeerId}`;
          if (hit && (this.ramHitCooldowns.get(cdKey) ?? -1) <= this.elapsed) {
            this.ramHitCooldowns.set(cdKey, this.elapsed + 0.42);
            this.player.vel.set(hit.knockbackX, hit.knockbackY, hit.knockbackZ);
            this.player.grounded = false;
            v.applyInfantryRamReaction(hit.normalX, hit.normalZ, hit.closingSpeed);
            this.tmpVecA.set(hit.contactX, hit.contactY, hit.contactZ);
            this.effects.spawnTuxHitFeathers(this.tmpVecA, hit.lethal);
            this.effects.spawnVehicleDust(this.tmpVecA, hit.lethal ? 1.2 : 0.75);
            this.sound.playVehicleRamImpact(isHeavyVeh, hit.lethal, 0, 0);
            this.hitstopShake = Math.min(0.32, this.hitstopShake + (hit.lethal ? 0.22 : 0.12));
            this.applyDamageToPlayer(hit.damage, v.pos, ramOwnerName, t('wepVehicleRam'), undefined, ramOwnerId, ramTeam, false, 0.9, 'ram');
          }
        }
        if (this.net.isHost) {
          for (const c of this.hostClients.values()) {
            if (!c.alive || c.team === ramTeam || this.remoteSoldiers.get(c.id)?.vehicleId) continue;
            this.tmpVecB.set(c.x, c.y, c.z);
            this.tmpVecC.set(0, 0, 0);
            const hit = v.evaluateInfantryRam(this.tmpVecB, this.tmpVecC, 0.44, c.crouching ? 1.24 : 1.78);
            const cdKey = `${v.id}:${c.id}`;
            if (!hit || (this.ramHitCooldowns.get(cdKey) ?? -1) > this.elapsed) continue;
            this.ramHitCooldowns.set(cdKey, this.elapsed + 0.42);

            v.applyInfantryRamReaction(hit.normalX, hit.normalZ, hit.closingSpeed);
            this.tmpVecA.set(hit.contactX, hit.contactY, hit.contactZ);
            this.effects.spawnTuxHitFeathers(this.tmpVecA, hit.lethal);
            this.effects.spawnVehicleDust(this.tmpVecA, hit.lethal ? 1.2 : 0.75);
            this.sound.playVehicleRamImpact(
              isHeavyVeh,
              hit.lethal,
              this.tmpVecA.distanceTo(this.player.pos),
              computeStereoPan(this.tmpVecA, this.player.pos, this.player.yaw)
            );
            if (isLocalDriver) {
              this.sound.playHitmarker(false, hit.lethal);
              this.callbacks.onHitmarker(false, hit.lethal);
              this.hitstopShake = Math.min(0.24, this.hitstopShake + (hit.lethal ? 0.12 : 0.06));
            }
            this.net.sendToPeer(c.id, {
              type: 'damage',
              targetId: c.id,
              amount: hit.damage,
              armorPen: 0.9,
              fromX: v.pos.x,
              fromZ: v.pos.z,
              attackerId: ramOwnerId,
              attackerName: ramOwnerName,
              attackerTeam: ramTeam,
              weaponName: t('wepVehicleRam'),
              headshot: false,
            });
          }
        }
      }

      // 6. Bot AI Vehicle Crew (Host / Solo — capped per team, never board critically burning <35% HP vehicles!)
      if (!this.net.isClient && (this.settings.mode !== 'freeroam' || this.freeRoamBotsEnabled)) {
        const grace = Math.max(0, (this.vehicleSpawnGrace.get(v.id) ?? 0) - dt);
        this.vehicleSpawnGrace.set(v.id, grace);

        if (v.driverId && v.driverIsBot) {
          this.updateBotVehicleAi(v, dt);
        } else if (v.driverId === null && grace <= 0 && Math.abs(v.speed) < 3.0 && v.hp >= v.maxHp * 0.35) {
          const tune = BOT_VEHICLE_TUNING[this.settings.difficulty];
          // Don't let friendly bots hijack an open vehicle right next to the player on foot!
          const playerWantsIt =
            this.player.alive &&
            !this.playerVehicle &&
            (v.team === null || v.team === this.player.team) &&
            this.player.pos.distanceTo(v.pos) < 13.5;

          if (!playerWantsIt) {
            for (let bi = 0; bi < this.activeBots.length; bi++) {
              const b = this.activeBots[bi];
              if (!b.alive || b.vehicleId !== null || b.vehicleExitCooldown > 0) continue;
              if (v.team !== null && v.team !== b.team) continue;
              if (Math.hypot(b.pos.x - v.pos.x, b.pos.z - v.pos.z) >= 12.5) continue;

              // Enforce calm per-team cap on simultaneous bot-crewed armored vehicles
              let teamBotVehCount = 0;
              for (let vi2 = 0; vi2 < this.vehicles.length; vi2++) {
                const ov = this.vehicles[vi2];
                if (ov.alive && ov.driverIsBot && ov.team === b.team) teamBotVehCount++;
              }
              if (teamBotVehCount >= tune.maxBotVehiclesPerTeam) break;

              v.board(b.id, b.name, b.team, true);
              b.vehicleId = v.id;
              b.rig.root.visible = false;
              this.botVehiclePaths.delete(v.id);
              this.botVehicleAi.delete(v.id);
              break;
            }
          }
        }
      }
      // 6b. Solid OBB collision between live vehicle hulls and on-foot soldiers/bots (+ world wall re-resolve!)
      if (this.player.alive && !this.playerVehicle) {
        const pH = this.player.crouching || this.player.sliding ? CROUCH_HEIGHT : STAND_HEIGHT;
        const pCol = v.resolveActorCollision(this.player.pos, this.player.vel, PLAYER_RADIUS, pH, 0);
        if (pCol.groundedOnRoof) {
          this.player.grounded = true;
        }
        if (pCol.collided) {
          this.tmpVecB.set(0, 0, 0);
          this.map.collision.resolveCharacterMove(this.player.pos, this.tmpVecB, PLAYER_RADIUS, pH, 0.001, this.player.grounded);
          this.camera.position.copy(this.player.getEyePosition(this.tmpVecA));
        }
      }
      for (let bi = 0; bi < this.activeBots.length; bi++) {
        const b = this.activeBots[bi];
        if (!b.alive || b.vehicleId !== null) continue;
        const bH = b.crouching ? 1.24 : 1.78;
        const bCol = v.resolveActorCollision(b.pos, b.vel, 0.44, bH, dt);
        if (bCol.collided) {
          this.tmpVecB.set(0, 0, 0);
          this.map.collision.resolveCharacterMove(b.pos, this.tmpVecB, 0.44, bH, 0.001);
          b.rig.root.position.copy(b.pos);
        }
      }
    }

    // Keep all C4 charges glued to moving vehicle hulls & rotating turrets!
    this.effects.syncAttachedDeployables(this.vehicles);

    // 7. Step persistent scorched vehicle wrecks (turret blow-off, fire/smoke column, tactical cover pushout!)
    for (let wi = this.vehicleWrecks.length - 1; wi >= 0; wi--) {
      const w = this.vehicleWrecks[wi];
      const keep = w.update(
        dt,
        this.map.collision,
        (pos, burning, heavy) => {
          if (pos.distanceTo(this.player.pos) < 175) {
            this.effects.spawnVehicleSmoke(pos, burning, heavy);
          }
        },
        (cookPos) => {
          this.effects.spawnExplosion(cookPos, 1.15);
          this.sound.playExplosion(cookPos.distanceTo(this.player.pos), computeStereoPan(cookPos, this.player.pos, this.player.yaw));
        }
      );
      if (!keep) {
        this.scene.remove(w.root);
        w.dispose();
        this.vehicleWrecks.splice(wi, 1);
        continue;
      }

      // Gently prevent players, bots, and live vehicles from walking straight through a burning hull wreck!
      if (this.player.alive && !this.playerVehicle && w.pushOutCircle(this.player.pos, 0.44)) {
        this.tmpVecB.set(0, 0, 0);
        const pH = this.player.crouching || this.player.sliding ? CROUCH_HEIGHT : STAND_HEIGHT;
        this.map.collision.resolveCharacterMove(this.player.pos, this.tmpVecB, PLAYER_RADIUS, pH, 0.001, this.player.grounded);
      }
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const v = this.vehicles[vi];
        if (v.alive && w.pushOutCircle(v.pos, v.spec.radius)) {
          v.speed *= 0.85;
          this.tmpVecB.set(0, 0, 0);
          this.map.collision.resolveCharacterMove(v.pos, this.tmpVecB, v.spec.radius, v.spec.height, 0.001, true);
          v.syncTransforms();
        }
      }
      for (let bi = 0; bi < this.activeBots.length; bi++) {
        const b = this.activeBots[bi];
        if (b.alive && b.vehicleId === null) {
          w.pushOutCircle(b.pos, 0.44);
        }
      }
    }
  }

  private updateBotVehicleAi(v: MilitaryVehicle, dt: number): void {
    const bot = this.bots.find((b) => b.id === v.driverId);
    if (!bot || !bot.alive) {
      v.disembark();
      this.botVehicleAi.delete(v.id);
      return;
    }

    // Bail out if critically burning (< 22% HP)!
    if (v.hp < v.maxHp * 0.22) {
      const exitPos = v.getSafeExitPosition(this.map.collision, this.tmpVecA, this.vehicles, this.vehicleWrecks);
      v.disembark();
      this.botVehicleAi.delete(v.id);
      bot.vehicleId = null;
      bot.vehicleExitCooldown = 16.0;
      bot.pos.copy(exitPos);
      bot.rig.root.position.copy(exitPos);
      bot.rig.root.visible = true;
      return;
    }

    const tune = BOT_VEHICLE_TUNING[this.settings.difficulty];
    let ai = this.botVehicleAi.get(v.id);
    if (!ai) {
      ai = {
        targetId: null,
        reactionTimer: tune.reactionSec,
        firePauseTimer: 0.8,
        burstRemaining: tune.rapidBurstRounds,
        atgmExtraCooldown: 4.0,
        aimOffsetYaw: 0,
        aimOffsetPitch: 0,
        aimShiftTimer: 0,
        scanTimer: 0,
        cachedTargetPos: null,
        cachedTargetIsVehicle: false,
        cachedDist: Infinity,
      };
      this.botVehicleAi.set(v.id, ai);
    }

    ai.firePauseTimer = Math.max(0, ai.firePauseTimer - dt);
    ai.atgmExtraCooldown = Math.max(0, ai.atgmExtraCooldown - dt);
    ai.aimShiftTimer -= dt;
    ai.scanTimer -= dt;

    // 1. Periodic target scan (with realistic sight limits & front-turret awareness cone!)
    const eye = v.getGunnerEyePos(this.tmpVecA);
    if (ai.scanTimer <= 0) {
      ai.scanTimer = 0.28 + (bot.seed % 5) * 0.03;
      let nextTargetId: string | null = null;
      let nextTargetPos: THREE.Vector3 | null = null;
      let nextIsVehicle = false;
      let bestScore = Infinity;
      let nextDist = Infinity;

      for (let i = 0; i < this.vehicles.length; i++) {
        const ev = this.vehicles[i];
        if (!ev.alive || !ev.team || ev.team === bot.team) continue;
        const d = eye.distanceTo(ev.pos);
        if (d > tune.vehicleSightRange) continue;
        const aimPt = this.tmpVecB.set(ev.pos.x, ev.pos.y + ev.spec.height * 0.52, ev.pos.z);
        if (d * 0.68 < bestScore && this.map.collision.hasLineOfSight(eye, aimPt)) {
          bestScore = d * 0.68;
          nextTargetId = ev.id;
          nextTargetPos = aimPt.clone();
          nextIsVehicle = true;
          nextDist = d;
        }
      }

      if (!nextTargetPos) {
        for (let i = 0; i < this.combatTargets.length; i++) {
          const ct = this.combatTargets[i];
          if (!ct.alive || ct.team === bot.team) continue;
          const d = eye.distanceTo(ct.eyePos);
          if (d > tune.infantrySightRange) continue;
          // Infantry sneaking up close behind/flanking a tank are harder for buttoned-up crew to spot!
          const toTargetYaw = Math.atan2(-(ct.eyePos.x - eye.x), -(ct.eyePos.z - eye.z));
          let relAng = toTargetYaw - v.turretYaw;
          while (relAng > Math.PI) relAng -= Math.PI * 2;
          while (relAng < -Math.PI) relAng += Math.PI * 2;
          const inRearBlindSpot = Math.abs(relAng) > 1.85;
          if (inRearBlindSpot && d > tune.infantrySightRange * 0.45) continue;

          const score = d * (inRearBlindSpot ? 1.55 : 1.0);
          if (score < bestScore && this.map.collision.hasLineOfSight(eye, ct.eyePos)) {
            bestScore = score;
            nextTargetId = ct.id;
            nextTargetPos = ct.eyePos.clone();
            nextIsVehicle = false;
            nextDist = d;
          }
        }
      }

      if (nextTargetId !== ai.targetId) {
        ai.targetId = nextTargetId;
        if (nextTargetPos) {
          const toYaw = Math.atan2(-(nextTargetPos.x - eye.x), -(nextTargetPos.z - eye.z));
          let rel = toYaw - v.turretYaw;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          const flankMult = Math.abs(rel) > 1.45 ? tune.flankReactionMult : 1.0;
          ai.reactionTimer = tune.reactionSec * flankMult;
          ai.burstRemaining = tune.rapidBurstRounds;
        }
      }
      ai.cachedTargetPos = nextTargetPos;
      ai.cachedTargetIsVehicle = nextIsVehicle;
      ai.cachedDist = nextDist;
    }

    const targetPos = ai.cachedTargetPos;
    const targetIsVehicle = ai.cachedTargetIsVehicle;

    // 2. Navigate along armored NavGraph at a calm tactical cruise pace!
    let path = this.botVehiclePaths.get(v.id);
    if (!path || path.length === 0) {
      const startNode = findNearestNavNode(this.map.navNodes, v.pos.x, v.pos.z, v.pos.y);
      let goalFlag = this.flags[0];
      let bestFScore = -Infinity;
      for (let fi = 0; fi < this.flags.length; fi++) {
        const f = this.flags[fi];
        const dist = Math.hypot(f.x - v.pos.x, f.z - v.pos.z);
        const score = (f.owner !== bot.team ? 75 : 15) + (f.contested ? 30 : 0) + ((bot.seed * 19 + fi * 23) % 31) - dist * 0.25;
        if (score > bestFScore) {
          bestFScore = score;
          goalFlag = f;
        }
      }
      const goalNodeIdx = goalFlag
        ? this.map.navNodes.findIndex((n) => n.tag === goalFlag.id)
        : Math.floor(Math.random() * this.map.navNodes.length);
      path = findNavPath(this.map.navNodes, startNode, goalNodeIdx >= 0 ? goalNodeIdx : 0, bot.seed);
      this.botVehiclePaths.set(v.id, path);
    }

    let throttle = 0;
    let steer = 0;
    if (path.length > 0) {
      const wp = this.map.navNodes[path[0]];
      const dx = wp.x - v.pos.x;
      const dz = wp.z - v.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 10.5) {
        path.shift();
      } else {
        // Vehicle forward is (-sin(yaw), -cos(yaw)) -> desiredYaw = atan2(-dx, -dz)
        const desiredYaw = Math.atan2(-dx, -dz);
        let diff = desiredYaw - v.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (!v.spec.pivotInPlace && Math.abs(diff) > 2.15 && dist < 24) {
          throttle = -0.58;
          steer = diff > 0 ? 1 : -1;
        } else {
          steer = Math.max(-1, Math.min(1, -diff * 1.65));
          const engagingClose = targetPos && ai.cachedDist < 38;
          throttle =
            Math.abs(diff) > 1.35 && v.spec.pivotInPlace
              ? 0.1
              : engagingClose
                ? 0.22
                : tune.cruiseThrottle;
        }
      }
    }

    // Unstuck reverse helper if tank catches a corner
    let stuck = this.botVehicleStuck.get(v.id);
    if (!stuck) {
      stuck = { timer: 0, lastX: v.pos.x, lastZ: v.pos.z, reverseTimer: 0 };
      this.botVehicleStuck.set(v.id, stuck);
    }
    if (stuck.reverseTimer > 0) {
      stuck.reverseTimer -= dt;
      throttle = -0.68;
      steer = bot.seed % 2 === 0 ? 1 : -1;
    } else if (path && path.length > 0) {
      // Advance stuck timer regardless of throttle sign (catches pivot & reverse wedges!)
      stuck.timer += dt;
      if (stuck.timer >= 2.2) {
        const moved = Math.hypot(v.pos.x - stuck.lastX, v.pos.z - stuck.lastZ);
        stuck.lastX = v.pos.x;
        stuck.lastZ = v.pos.z;
        stuck.timer = 0;
        if (moved < 1.5) {
          stuck.reverseTimer = 1.15;
          this.botVehiclePaths.delete(v.id);
        }
      }
    }

    // 3. Measured Turret Tracking, Ballistic Velocity Lead & Exact Gravity Drop Compensation!
    let desiredTurretYaw = v.yaw;
    let desiredTurretPitch = 0;
    if (targetPos) {
      if (ai.aimShiftTimer <= 0) {
        ai.aimShiftTimer = 0.85 + Math.random() * 0.7;
        const infScale = targetIsVehicle ? 0.75 : 1.3;
        ai.aimOffsetYaw = (Math.random() - 0.5) * 2 * tune.aimJitterRad * infScale;
        ai.aimOffsetPitch = (Math.random() - 0.5) * 1.3 * tune.aimJitterRad * infScale;
      }

      // Compute velocity lead for moving vehicles / infantry
      let leadX = targetPos.x;
      let leadY = targetPos.y;
      let leadZ = targetPos.z;
      const projSpeed = v.type === 'tank' ? 112 : v.type === 'ifv' ? 145 : 220;
      const flightTime = Math.min(2.0, eye.distanceTo(targetPos) / projSpeed);
      if (targetIsVehicle && ai.targetId) {
        const tv = this.vehicles.find((ov) => ov.id === ai.targetId && ov.alive);
        if (tv) {
          leadX = tv.pos.x + tv.vel.x * flightTime * 0.75;
          leadY = tv.pos.y + tv.spec.height * 0.52;
          leadZ = tv.pos.z + tv.vel.z * flightTime * 0.75;
        }
      }
      const tdx = leadX - eye.x;
      const tdy = leadY - eye.y;
      const tdz = leadZ - eye.z;
      const horiz = Math.max(0.5, Math.hypot(tdx, tdz));
      desiredTurretYaw = Math.atan2(-tdx, -tdz) + ai.aimOffsetYaw;
      // Exact ballistic drop: 0.5 * g * t^2 (tank g=8.8 @ 112 m/s, ifv g=4.2 @ 145 m/s)
      const grav = v.type === 'tank' ? 8.8 : v.type === 'ifv' ? 4.2 : 0;
      const dropY = grav > 0 ? 0.5 * grav * flightTime * flightTime : 0;
      desiredTurretPitch = Math.atan2(tdy + dropY, horiz) + ai.aimOffsetPitch;

      ai.reactionTimer = Math.max(0, ai.reactionTimer - dt);

      let yawErr = desiredTurretYaw - v.turretYaw;
      while (yawErr > Math.PI) yawErr -= Math.PI * 2;
      while (yawErr < -Math.PI) yawErr += Math.PI * 2;

      if (ai.reactionTimer <= 0 && ai.firePauseTimer <= 0 && Math.abs(yawErr) < 0.16) {
        const allowAtgm =
          v.type === 'ifv' && targetIsVehicle && ai.cachedDist > 22 && ai.atgmExtraCooldown <= 0 && v.canFireSecondary();
        // Against infantry, Tanks prefer short coax MG bursts more often than spamming 125mm HE shells!
        const preferCoaxOnInfantry =
          v.type === 'tank' && !targetIsVehicle && v.canFireSecondary() && (ai.burstRemaining > 1 || !v.canFirePrimary());
        const useSecondary = allowAtgm || preferCoaxOnInfantry;

        const couldFire = useSecondary ? v.canFireSecondary() : v.canFirePrimary();
        if (couldFire) {
          this.fireVehicleWeapon(v, useSecondary, bot.id, bot.name, bot.team);
          if (allowAtgm) {
            ai.atgmExtraCooldown = tune.atgmMinCooldownSec;
            ai.firePauseTimer = 1.4;
          } else if (v.type === 'tank' && !useSecondary) {
            // Generous reload-and-reacquire breather between bot 125mm tank cannon shots!
            ai.firePauseTimer = tune.tankShotPauseSec + Math.random() * 0.9;
            ai.burstRemaining = tune.rapidBurstRounds;
            ai.aimShiftTimer = 0; // re-roll aim jitter for next shot
          } else {
            // Short controlled bursts on 30mm autocannon / .50cal HMG / 7.62mm coax MG!
            ai.burstRemaining--;
            if (ai.burstRemaining <= 0) {
              ai.burstRemaining = tune.rapidBurstRounds;
              ai.firePauseTimer = tune.rapidBurstPauseSec + Math.random() * 0.65;
              ai.aimShiftTimer = 0;
            }
          }
        }
      }
    }

    v.updatePhysics(dt, throttle, steer, false, desiredTurretYaw, desiredTurretPitch, this.map.collision, this.vehicles);
    bot.pos.copy(v.pos);
    bot.yaw = v.turretYaw + Math.PI;
  }

  getMinimapVehicles(): Array<{
    x: number;
    z: number;
    yaw: number;
    type: MilitaryVehicle['type'];
    team: Team | null;
    alive: boolean;
    occupied: boolean;
    spottedTimer: number;
    fireVisibleTimer: number;
  }> {
    return this.vehicles.map((v) => ({
      x: v.pos.x,
      z: v.pos.z,
      yaw: v.yaw,
      type: v.type,
      team: v.team,
      alive: v.alive,
      occupied: v.driverId !== null,
      spottedTimer: v.spottedTimer,
      fireVisibleTimer: v.fireVisibleTimer,
    }));
  }

  private onWindowBlur = () => {
    this.clearHeldInputs();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.net.disconnect(false);
    this.clearRemoteSoldiers();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.clearBallisticBullets();
    this.ballisticBulletGeo.dispose();
    this.ballisticBulletMat.dispose();
    this.clearVehicles();
    this.vehicleCache.dispose();
    this.map.dispose();
    this.tuxCache.dispose();
    this.viewModel.dispose();
    this.sound.dispose();
    this.effects.dispose();
    this.textures.dispose();
    this.postProcess.dispose();
    this.assets.dispose();
    this.renderer.dispose();
  }
}
