export type Team = 'blue' | 'red';

export type MapId = 'outpost_kernel' | 'iron_basin';

export type VehicleType = 'tank' | 'ifv' | 'buggy';

export type Language = 'ru' | 'en';

export type StanceId = 'stand' | 'sprint' | 'crouch' | 'slide';

export type GameMode = 'conquest' | 'tdm' | 'freeroam';

export type QualityPreset = 'potato' | 'low' | 'medium' | 'high';

export type Difficulty = 'easy' | 'normal' | 'veteran';

export type ClassId = 'assault' | 'medic' | 'engineer' | 'support' | 'recon';

export type GadgetId = 'ubgl' | 'medbag' | 'mine' | 'ammobox' | 'sensor';

export type Slot3Id = 'shield' | 'defib' | 'rpg' | 'c4' | 'blade';

export type WeaponSlot = 'primary' | 'secondary' | 'gadget';

export type WeaponId =
  | 'ak_tux'
  | 'm4_root'
  | 'mpx_bash'
  | 'p90_gnu'
  | 'spas_tux'
  | 'saiga_dev'
  | 'm249_krnl'
  | 'pkm_sys'
  | 'vss_ssh'
  | 'awp_ice'
  | 'p99_tux'
  | 'deagle_rm';

export type KillstreakType = 'uav' | 'airstrike' | 'armor';

export interface BallisticSpec {
  gravity: number; // m/s^2 downward acceleration
  drag: number; // 1/m quadratic air drag coefficient
  zeroRange: number; // meters at which scope optical axis intersects bullet arc
  maxFlightSec: number; // safety despawn timer for shots into open sky
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  category: 'ar' | 'smg' | 'shotgun' | 'lmg' | 'dmr' | 'sniper' | 'pistol' | 'magnum';
  roleLabel: string;
  slot: 'primary' | 'secondary';
  automatic: boolean;
  damage: number;
  headshotMult: number;
  rpm: number;
  magSize: number;
  reserveAmmo: number;
  reloadTime: number;
  pellets: number;
  hipSpread: number; // radians
  adsSpread: number; // radians
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  adsSpeed: number;
  moveSpeedMult: number;
  range: number;
  bulletSpeed: number;
  ballistic?: BallisticSpec;
  hasScope: boolean;
  colorAccent: number;
  // Unique Weapon Feel & Gameplay Signature
  traitSummary: string;
  suppressed: boolean;
  armorPen: number; // 0..1 fraction of damage bypassing armor plates
  recoilBiasX: number; // systematic horizontal climb pull (- left, + right)
  recoilRecovery: number; // spring recovery speed
  sustainedBonus: boolean; // LMGs tighten & stabilize after 3+ consecutive shots
  moveSpreadMult: number; // movement spread penalty multiplier (low on P90/MPX)
  screenPunch: number; // camera impact kick on fire
  drawSpeed: number; // weapon equip speed multiplier
  flashScale: number; // muzzle flash size scale (tiny on suppressed guns)
  // UI stat bars 0..100
  statDamage: number;
  statFireRate: number;
  statAccuracy: number;
  statMobility: number;
}

export interface ClassSpec {
  id: ClassId;
  name: string;
  shortName: string;
  roleTag: string;
  description: string;
  defaultPrimary: WeaponId;
  defaultSecondary: WeaponId;
  allowedWeapons: WeaponId[];
  maxHp: number;
  startArmor: number;
  speedMult: number;
  reloadSpeedMult: number;
  recoilMult: number;
  regenDelaySec: number;
  regenRateMult: number;
  breathMult: number;
  grenades: number;
  gadgetId: GadgetId;
  gadgetName: string;
  gadgetShort: string;
  gadgetDescription: string;
  gadgetCooldownSec: number;
  slot3Id: Slot3Id;
  slot3Name: string;
  slot3Short: string;
  slot3Description: string;
  slot3MaxAmmo: number;
  slot3RechargeSec: number;
  passiveName: string;
  passiveDescription: string;
  accentColor: string;
  helmetStyle: 'tactical' | 'medic' | 'cap' | 'heavy' | 'recon';
  badgeSymbol: 'kernel' | 'cross' | 'gear' | 'shield' | 'crosshair';
}

export interface GameSettings {
  language: Language;
  mapId: MapId;
  mode: GameMode;
  quality: QualityPreset;
  renderScale?: number;
  difficulty: Difficulty;
  teamSize: number;
  sensitivity: number;
  fov: number;
  volume: number;
  showTelemetry: boolean;
  classId: ClassId;
  primaryWeapon: WeaponId;
  playerName: string;
  playerTeam: Team;
  mpBotsEnabled: boolean;
}

export interface QualityConfig {
  label: string;
  dprCap: number;
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  snowCount: number;
  maxDecals: number;
  maxParticles: number;
  fogDensity: number;
  drawDistance: number;
  textureSize: number;
}

export interface CapturePointDef {
  id: string;
  code: 'A' | 'B' | 'C' | 'D' | 'E';
  name: string;
  x: number;
  z: number;
  radius: number;
  initialOwner: Team | null;
}

export interface CapturePointState extends CapturePointDef {
  y: number;
  owner: Team | null;
  /** -1 = fully red, 0 = neutral, +1 = fully blue */
  progress: number;
  contested: boolean;
  capturingTeam: Team | null;
  blueCount: number;
  redCount: number;
}

export interface KillFeedEntry {
  id: number;
  killerName: string;
  killerTeam: Team;
  victimName: string;
  victimTeam: Team;
  weaponName: string;
  headshot: boolean;
  timestamp: number;
}

export interface ScoreboardRow {
  id: string;
  name: string;
  team: Team;
  classShort: string;
  kills: number;
  deaths: number;
  score: number;
  isPlayer: boolean;
  alive: boolean;
}

export interface VehicleHudState {
  id: string;
  type: VehicleType;
  name: string;
  hp: number;
  maxHp: number;
  speedKmh: number;
  gearLabel: string;
  rpmRatio: number;
  handbrake: boolean;
  drifting: boolean;
  weaponSlot: 'primary' | 'secondary';
  primaryName: string;
  primaryAmmo: number;
  primaryMaxAmmo: number;
  primaryReloading: boolean;
  primaryReloadProgress: number;
  secondaryName: string | null;
  secondaryCooldown: number;
  secondaryCooldownMax: number;
  cameraMode: 'third' | 'first';
  opticsActive: boolean;
  opticsRange: number | null;
  turretRelYaw: number;
  repairing: boolean;
  gunReticleX: number;
  gunReticleY: number;
  gunReticleVisible: boolean;
  gunAligned: boolean;
}

export interface HudSnapshot {
  mapId: MapId;
  hp: number;
  maxHp: number;
  armor: number;
  weapon: WeaponSpec;
  activeSlot: WeaponSlot;
  primaryShortName: string;
  secondaryShortName: string;
  ammoInMag: number;
  ammoReserve: number;
  reloading: boolean;
  reloadProgress: number;
  grenades: number;
  stance: StanceId;
  classId: ClassId;
  gadgetId: GadgetId;
  gadgetName: string;
  gadgetReady: boolean;
  gadgetCooldown: number;
  gadgetAccent: string;
  slot3Id: Slot3Id;
  slot3Name: string;
  slot3Short: string;
  slot3Ammo: number;
  slot3MaxAmmo: number;
  slot3PlantedCount: number;
  slot3RechargeProgress: number;
  slot3Bracing: boolean;
  revivePrompt: string | null;
  blueScore: number;
  redScore: number;
  maxScore: number;
  mode: GameMode;
  fps: number;
  frameP95Ms?: number;
  drawCalls: number;
  triangles: number;
  showTelemetry: boolean;
  spreadPx: number;
  adsAlpha: number;
  isScoped: boolean;
  scopeRange: number | null;
  scopeSwayX: number;
  scopeSwayY: number;
  holdingBreath: boolean;
  streak: number;
  uavReady: boolean;
  airstrikeReady: boolean;
  armorReady: boolean;
  uavActiveTime: number;
  zoneName: string;
  activeCapture: CapturePointState | null;
  flags: CapturePointState[];
  killFeed: KillFeedEntry[];
  playerAlive: boolean;
  playerTeam: Team;
  respawnRemaining: number;
  lastKillerText: string;
  freeRoamBotsEnabled: boolean;
  netRole: 'offline' | 'host' | 'client';
  roomCode: string | null;
  pingMs: number;
  onlineCount: number;
  vehicle: VehicleHudState | null;
  enterVehiclePrompt: string | null;
}
