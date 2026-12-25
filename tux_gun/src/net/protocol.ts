import type { ClassId, Difficulty, GameMode, MapId, Team, VehicleType, WeaponId } from '../types';

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'tuxgun-room-';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function roomCodeToPeerId(code: string): string {
  return `${PEER_PREFIX}${normalizeRoomCode(code)}`;
}

export function buildInviteUrl(code: string, currentHref = window.location.href): string {
  const url = new URL(currentHref);
  url.searchParams.set('room', normalizeRoomCode(code));
  return url.toString();
}

export function parseRoomCodeFromUrl(search = window.location.search): string | null {
  const params = new URLSearchParams(search);
  const raw = params.get('room');
  if (!raw) return null;
  const clean = normalizeRoomCode(raw);
  return clean.length >= 3 ? clean : null;
}

export type NetRole = 'offline' | 'host' | 'client';

export interface LobbyPeerInfo {
  id: string;
  name: string;
  team: Team;
  classId: ClassId;
  weaponId: WeaponId;
  isHost: boolean;
  pingMs: number;
}

/**
 * Compact replicated soldier state (covers both remote human friends & host-simulated bots).
 */
export interface NetEntityState {
  id: string;
  name: string;
  isBot: boolean;
  team: Team;
  classId: ClassId;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  crouching: boolean;
  reloading: boolean;
  alive: boolean;
  hp: number;
  kills: number;
  deaths: number;
  score: number;
  spotted: boolean;
  firing: boolean;
}

export interface NetFlagState {
  id: string;
  owner: Team | null;
  progress: number;
  contested: boolean;
  blueCount: number;
  redCount: number;
}

export interface NetVehicleState {
  id: string;
  type: VehicleType;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hullPitch: number;
  hullRoll: number;
  turretYaw: number;
  turretPitch: number;
  hp: number;
  alive: boolean;
  team: Team | null;
  driverId: string | null;
}

export type NetPacket =
  | {
      type: 'hello';
      name: string;
      team: Team;
      classId: ClassId;
      weaponId: WeaponId;
    }
  | {
      type: 'welcome';
      yourId: string;
      roomCode: string;
      mapId: MapId;
      mode: GameMode;
      difficulty: Difficulty;
      teamSize: number;
      botsEnabled: boolean;
      matchRunning: boolean;
      roster: LobbyPeerInfo[];
    }
  | {
      type: 'roster';
      mapId: MapId;
      mode: GameMode;
      botsEnabled: boolean;
      teamSize: number;
      roster: LobbyPeerInfo[];
    }
  | {
      type: 'profile_update';
      name: string;
      team: Team;
      classId: ClassId;
      weaponId: WeaponId;
    }
  | {
      type: 'match_start';
      mapId: MapId;
      mode: GameMode;
      difficulty: Difficulty;
      teamSize: number;
      botsEnabled: boolean;
    }
  | {
      type: 'client_pose';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      speed: number;
      crouching: boolean;
      reloading: boolean;
      alive: boolean;
      hp: number;
      classId: ClassId;
      weaponId: WeaponId;
    }
  | {
      type: 'world_state';
      blueScore: number;
      redScore: number;
      maxScore: number;
      barrelMask: number;
      flags: NetFlagState[];
      entities: NetEntityState[];
      vehicles?: NetVehicleState[];
    }
  | {
      type: 'shot';
      shooterId: string;
      shooterName: string;
      team: Team;
      weaponId: WeaponId;
      mx: number;
      my: number;
      mz: number;
      ex: number;
      ey: number;
      ez: number;
      hitTargetId?: string;
      headshot?: boolean;
      damage?: number;
      barrelTag?: string;
    }
  | {
      type: 'damage';
      targetId: string;
      amount: number;
      armorPen?: number;
      fromX: number;
      fromZ: number;
      attackerId: string;
      attackerName: string;
      attackerTeam: Team;
      weaponName: string;
      headshot: boolean;
    }
  | {
      type: 'player_died';
      victimId: string;
      attackerId: string;
      attackerName: string;
      attackerTeam: Team;
      weaponName: string;
      headshot: boolean;
    }
  | {
      type: 'grenade';
      ownerId: string;
      ownerName: string;
      team: Team;
      ox: number;
      oy: number;
      oz: number;
      vx: number;
      vy: number;
      vz: number;
      isAirstrike: boolean;
      impactDetonate?: boolean;
      kind?: 'frag' | 'ubgl' | 'airstrike' | 'rpg' | 'c4_flight' | 'knife' | 'tank_shell' | 'ifv_shell' | 'atgm';
    }
  | {
      type: 'vehicle_enter';
      vehicleId: string;
      driverId: string;
      driverName: string;
      team: Team;
    }
  | {
      type: 'vehicle_exit';
      vehicleId: string;
      driverId: string;
    }
  | {
      type: 'vehicle_pose';
      vehicleId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      hullPitch: number;
      hullRoll: number;
      turretYaw: number;
      turretPitch: number;
    }
  | {
      type: 'vehicle_hit';
      vehicleId: string;
      amount: number;
      isSmallArms: boolean;
      isHeavyAp: boolean;
      isExplosive: boolean;
      rearHit: boolean;
      attackerId: string;
      attackerName: string;
      attackerTeam: Team;
      weaponName: string;
    }
  | {
      type: 'c4_detonate';
      ownerId: string;
      ownerName: string;
      team: Team;
    }
  | {
      type: 'deploy';
      kind: 'medbag' | 'ammobox' | 'mine' | 'sensor' | 'c4';
      ownerId: string;
      ownerName: string;
      team: Team;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: 'killfeed';
      killerName: string;
      killerTeam: Team;
      victimName: string;
      victimTeam: Team;
      weaponName: string;
      headshot: boolean;
    }
  | {
      type: 'barrel_boom';
      tag: string;
      ownerId: string;
      ownerName: string;
      team: Team;
    }
  | {
      type: 'uav';
      team: Team;
      duration: number;
    }
  | {
      type: 'match_end';
      winner: Team;
      blueScore: number;
      redScore: number;
    }
  | {
      type: 'ping';
      t: number;
    }
  | {
      type: 'pong';
      t: number;
    }
  | {
      type: 'error';
      message: string;
    };

export function isNetPacket(data: unknown): data is NetPacket {
  return typeof data === 'object' && data !== null && typeof (data as { type?: unknown }).type === 'string';
}

export interface InterpolatedTransform {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

/**
 * Smooth lag-tolerant interpolation for remote Tux soldiers across 20Hz WebRTC snapshots.
 * Snaps cleanly on respawns/teleports (>12m) so players never fly across the map on respawn.
 */
export function stepInterpolatedTransform(
  current: InterpolatedTransform,
  target: InterpolatedTransform,
  dt: number
): void {
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const dz = target.z - current.z;
  const distSq = dx * dx + dy * dy + dz * dz;

  if (distSq > 144) {
    current.x = target.x;
    current.y = target.y;
    current.z = target.z;
    current.yaw = target.yaw;
    current.pitch = target.pitch;
    return;
  }

  const alpha = 1 - Math.exp(-dt * 15);
  current.x += dx * alpha;
  current.y += dy * alpha;
  current.z += dz * alpha;

  let dYaw = target.yaw - current.yaw;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;
  current.yaw += dYaw * alpha;
  current.pitch += (target.pitch - current.pitch) * alpha;
}
