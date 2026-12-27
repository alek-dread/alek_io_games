import { CLASSES, WEAPONS } from '../config/weapons';
import type { LobbyPeerInfo, NetEntityState, NetFlagState, NetPacket, NetVehicleState } from './protocol';

type Check = (value: unknown) => boolean;
type Fields<T> = { [K in keyof T]-?: Check };

// Compile field lists once. A new wire field must have a check, including optional fields.
function record<T>(fields: Fields<T>): Check {
  const keys = Object.keys(fields) as (keyof T)[];
  return (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    for (const key of keys) {
      if (!fields[key]((value as T)[key])) return false;
    }
    return true;
  };
}

function list(limit: number, item: Check): Check {
  return (value) => {
    if (!Array.isArray(value) || value.length > limit) return false;
    for (const entry of value) if (!item(entry)) return false;
    return true;
  };
}

const oneOf = (...choices: string[]): Check => (v) => typeof v === 'string' && choices.includes(v);
// PeerJS BinaryPack serializes explicitly undefined optional properties as null.
const optional = (check: Check): Check => (v) => v == null || check(v);
const text: Check = (v) => typeof v === 'string' && v.length <= 256;
const bool: Check = (v) => typeof v === 'boolean';
const number: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const positive: Check = (v) => typeof v === 'number' && v >= 0 && v <= 1e6;
const coordinate: Check = (v) => typeof v === 'number' && Math.abs(v) <= 1e5;
const team = oneOf('blue', 'red');
const owner: Check = (v) => v === null || team(v);
const classId: Check = (v) => typeof v === 'string' && Object.hasOwn(CLASSES, v);
const weaponId: Check = (v) => typeof v === 'string' && Object.hasOwn(WEAPONS, v);
const profile = { name: text, team, classId, weaponId };
const xyz = { x: coordinate, y: coordinate, z: coordinate };
const pose = {
  ...xyz, yaw: coordinate, pitch: coordinate, speed: coordinate, crouching: bool,
  reloading: bool, alive: bool, hp: number, classId, weaponId,
};
const vehiclePose = {
  ...xyz, yaw: coordinate, hullPitch: coordinate, hullRoll: coordinate,
  turretYaw: coordinate, turretPitch: coordinate,
};
const entity = record<NetEntityState>({
  ...profile, ...pose, id: text, isBot: bool, kills: number, deaths: number,
  score: number, spotted: bool, firing: bool,
});
const vehicle = record<NetVehicleState>({
  ...vehiclePose, id: text, type: oneOf('tank', 'ifv', 'buggy'), hp: number,
  alive: bool, team: owner, driverId: (v) => v === null || text(v), spotted: optional(bool),
});
const flag = record<NetFlagState>({
  id: text, owner, progress: number, contested: bool, blueCount: number, redCount: number,
});
const lobby = {
  mapId: oneOf('outpost_kernel', 'iron_basin'), mode: oneOf('conquest', 'tdm', 'freeroam'),
  teamSize: (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 14,
  botsEnabled: bool,
};
const roster = list(12, record<LobbyPeerInfo>({ ...profile, id: text, isHost: bool, pingMs: number }));
const difficulty = oneOf('easy', 'normal', 'veteran');
const scores = { blueScore: number, redScore: number };
const source = { ownerId: text, ownerName: text, team };
const attacker = { attackerId: text, attackerName: text, attackerTeam: team, weaponName: text };

type WireChecks = {
  [K in NetPacket['type']]: Fields<Omit<Extract<NetPacket, { type: K }>, 'type'>>;
};

const fields = {
  hello: profile,
  profile_update: profile,
  welcome: { ...lobby, difficulty, roster, yourId: text, roomCode: text, matchRunning: bool },
  roster: { ...lobby, roster },
  match_start: { ...lobby, difficulty },
  match_end: { ...scores, winner: team },
  client_pose: pose,
  world_state: {
    ...scores, final: optional(bool), maxScore: number, barrelMask: Number.isInteger, flags: list(32, flag),
    entities: list(64, entity), vehicles: optional(list(64, vehicle)),
  },
  shot: {
    shooterId: text, shooterName: text, team, weaponId, mx: coordinate, my: coordinate,
    mz: coordinate, ex: coordinate, ey: coordinate, ez: coordinate, hitTargetId: optional(text),
    headshot: optional(bool), damage: optional(positive), barrelTag: optional(text), silent: optional(bool),
  },
  damage: {
    ...attacker, targetId: text, amount: positive, armorPen: optional(number),
    fromX: coordinate, fromZ: coordinate, headshot: bool,
  },
  player_died: { ...attacker, victimId: text, headshot: bool },
  grenade: {
    ...source, ox: coordinate, oy: coordinate, oz: coordinate,
    vx: coordinate, vy: coordinate, vz: coordinate, isAirstrike: bool, impactDetonate: optional(bool),
    kind: optional(oneOf('frag', 'ubgl', 'airstrike', 'rpg', 'c4_flight', 'knife', 'tank_shell', 'ifv_shell', 'atgm')),
  },
  vehicle_enter: { vehicleId: text, driverId: text, driverName: text, team },
  vehicle_exit: { vehicleId: text, driverId: text },
  vehicle_pose: { ...vehiclePose, vehicleId: text, speed: optional(coordinate) },
  vehicle_hit: {
    ...attacker, vehicleId: text, amount: positive, isSmallArms: bool,
    isHeavyAp: bool, isExplosive: bool, rearHit: bool,
  },
  c4_detonate: source,
  deploy: { ...source, ...xyz, kind: oneOf('medbag', 'ammobox', 'mine', 'sensor', 'c4') },
  killfeed: { killerName: text, killerTeam: team, victimName: text, victimTeam: team, weaponName: text, headshot: bool },
  barrel_boom: { ...source, tag: text },
  uav: { team, duration: positive },
  ping: { t: number },
  pong: { t: number },
  error: { message: text },
} satisfies WireChecks;

const validators = new Map(Object.entries(fields).map(([key, shape]) => [key, record<Record<string, unknown>>(shape)]));

export function isNetPacket(data: unknown): data is NetPacket {
  if (!data || typeof data !== 'object' || !('type' in data) || typeof data.type !== 'string') return false;
  return validators.get(data.type)?.(data) ?? false;
}
