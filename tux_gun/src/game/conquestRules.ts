import type { CapturePointState, Team, WeaponSpec } from '../types';

export const CONQUEST_STARTING_TICKETS = 500;
export const CONQUEST_TICKET_BLEED_PER_FLAG = 0.45;
export const CONQUEST_CAPTURE_BASE_SPEED = 0.1;
export const CONQUEST_CAPTURE_SQUAD_BONUS = 0.04;

export interface SoldierOccupancy {
  team: Team;
  x: number;
  z: number;
  alive: boolean;
}

export interface CaptureTickEvent {
  flag: CapturePointState;
  newOwner: Team;
  previousOwner: Team | null;
}

/**
 * Pure Battlefield-style Conquest flag capture step.
 * Progress ranges from -1 (full Red) to +1 (full Blue).
 */
export function stepCapturePoints(
  flags: CapturePointState[],
  soldiers: SoldierOccupancy[],
  dt: number
): CaptureTickEvent[] {
  const events: CaptureTickEvent[] = [];

  for (let i = 0; i < flags.length; i++) {
    const f = flags[i];
    let blueCount = 0;
    let redCount = 0;
    const rSq = f.radius * f.radius;

    for (let s = 0; s < soldiers.length; s++) {
      const sol = soldiers[s];
      if (!sol.alive) continue;
      const dx = sol.x - f.x;
      const dz = sol.z - f.z;
      if (dx * dx + dz * dz <= rSq) {
        if (sol.team === 'blue') blueCount++;
        else redCount++;
      }
    }

    f.blueCount = blueCount;
    f.redCount = redCount;
    f.contested = blueCount > 0 && redCount > 0;
    f.capturingTeam = null;

    if (f.contested) continue;

    const net = blueCount - redCount;
    if (net === 0) continue;

    // Rate scales smoothly with squad presence (capped so 1 soldier captures neutral in 10s / enemy in 20s, 3+ in ~5.6s / ~11.1s)
    const team: Team = net > 0 ? 'blue' : 'red';
    const mag = Math.min(3, Math.abs(net));
    const speed = (CONQUEST_CAPTURE_BASE_SPEED + (mag - 1) * CONQUEST_CAPTURE_SQUAD_BONUS) * dt;
    const prevOwner = f.owner;

    if (team === 'blue') {
      if (f.progress < 1) {
        f.capturingTeam = 'blue';
        f.progress = Math.min(1, f.progress + speed);
        if (f.progress >= 0 && f.owner === 'red') {
          f.owner = null;
        }
        if (f.progress >= 1 && f.owner !== 'blue') {
          f.owner = 'blue';
          events.push({ flag: f, newOwner: 'blue', previousOwner: prevOwner });
        }
      }
    } else {
      if (f.progress > -1) {
        f.capturingTeam = 'red';
        f.progress = Math.max(-1, f.progress - speed);
        if (f.progress <= 0 && f.owner === 'blue') {
          f.owner = null;
        }
        if (f.progress <= -1 && f.owner !== 'red') {
          f.owner = 'red';
          events.push({ flag: f, newOwner: 'red', previousOwner: prevOwner });
        }
      }
    }
  }

  return events;
}

/**
 * Computes Conquest ticket bleed rate (tickets/sec) for holding majority of flags.
 */
export function computeTicketBleed(flags: CapturePointState[]): { blueDrain: number; redDrain: number } {
  let blueOwned = 0;
  let redOwned = 0;
  for (let i = 0; i < flags.length; i++) {
    if (flags[i].owner === 'blue') blueOwned++;
    else if (flags[i].owner === 'red') redOwned++;
  }
  const diff = blueOwned - redOwned;
  if (diff > 0) {
    // Holding 3 vs 2 -> gentle bleed; 5 vs 0 -> steady victory push
    return { blueDrain: 0, redDrain: diff * CONQUEST_TICKET_BLEED_PER_FLAG };
  }
  if (diff < 0) {
    return { blueDrain: -diff * CONQUEST_TICKET_BLEED_PER_FLAG, redDrain: 0 };
  }
  return { blueDrain: 0, redDrain: 0 };
}

/**
 * Distance-based ballistic damage falloff with multi-zone hit multipliers (head / chest / belly / limb).
 */
export function computeBallisticDamage(
  spec: WeaponSpec,
  distance: number,
  headshot: boolean,
  zoneMult = 1.0
): number {
  let falloff = 1.0;
  if (!Number.isFinite(spec.range)) {
    // Unlimited-range heavy sniper caliber (.338 Lapua): full lethality through 250m, gentle aerodynamic energy decay beyond
    const optimalEnd = 250;
    if (distance > optimalEnd) {
      const t = Math.min(1, (distance - optimalEnd) / 600);
      falloff = 1 - t * 0.2;
    }
  } else {
    // Shotguns retain full lethal punch through CQB rooms (~14-16m) then drop sharply past 25m to keep mid/long range balanced
    const optimalEnd = spec.range * (spec.category === 'shotgun' ? 0.27 : 0.42);
    if (distance > optimalEnd) {
      const t = Math.min(1, (distance - optimalEnd) / Math.max(1, spec.range - optimalEnd));
      const minFactor = spec.category === 'shotgun' ? 0.2 : spec.category === 'smg' ? 0.48 : 0.65;
      falloff = 1 - t * (1 - minFactor);
    }
  }
  const mult = headshot ? spec.headshotMult : zoneMult;
  return Math.round(spec.damage * falloff * mult);
}

export type DamageKind = 'ballistic' | 'explosive' | 'melee' | 'ram';

/**
 * Determines whether Assault's SHIELD-OS ballistic shield blocks incoming damage.
 * Uses an explicit damage classification (language-independent) so explosives,
 * heavy ordnance, melee, and vehicle rams are never erroneously blocked.
 */
export function shouldShieldBlockDamage(
  isHoldingShield: boolean,
  damageKind: DamageKind,
  sourceDx: number,
  sourceDz: number,
  playerYaw: number
): boolean {
  if (!isHoldingShield || damageKind !== 'ballistic') return false;
  const len = Math.hypot(sourceDx, sourceDz);
  if (len <= 0.2) return false;
  const fwdX = -Math.sin(playerYaw);
  const fwdZ = -Math.cos(playerYaw);
  const dot = (sourceDx / len) * fwdX + (sourceDz / len) * fwdZ;
  return dot > 0.35;
}
