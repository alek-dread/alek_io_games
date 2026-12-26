import type { CapturePointState, Team, VehicleType } from '../types';
import { OUTPOST_TERRAIN, type TerrainProvider } from '../engine/terrain';
import type { BuiltMap, MinimapRect } from '../world/mapBuilder';
import type { PlayerController } from '../game/player';

export interface MinimapActor {
  team: Team;
  pos: { x: number; z: number };
  alive: boolean;
  spottedTimer: number;
  fireVisibleTimer: number;
}

export interface MinimapVehicle {
  x: number;
  z: number;
  yaw: number;
  type: VehicleType;
  team: Team | null;
  alive: boolean;
  occupied: boolean;
  spottedTimer?: number;
  fireVisibleTimer?: number;
}

/**
 * Minimap fairness rule: friendly and unoccupied vehicles are visible, while enemy-occupied
 * vehicles remain hidden until spotted, firing, or swept by UAV/motion sensor.
 */
export function shouldShowVehicleOnMinimap(v: MinimapVehicle, playerTeam: Team, uavActive: boolean): boolean {
  if (!v.alive) return false;
  if (!v.occupied || !v.team || v.team === playerTeam) return true;
  return uavActive || (v.spottedTimer ?? 0) > 0 || (v.fireVisibleTimer ?? 0) > 0;
}

/**
 * High-speed cached Canvas2D Tactical Minimap (Battlefield/CoD radar):
 * Pre-renders static terrain + roads + building footprints once per map to an offscreen buffer,
 * then overlays live flags, UAV sweep, military vehicles, allies, spotted enemies, and player FOV cone!
 */
export class TacticalMinimap {
  private ctx: CanvasRenderingContext2D;
  private deployCtxCache = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
  private staticLayer: HTMLCanvasElement;
  private staticSize = 256;
  private size: number;
  private uavSweepAngle = 0;

  private terrain: TerrainProvider = OUTPOST_TERRAIN;
  private hqBluePos: [number, number] = [0, 96];
  private hqRedPos: [number, number] = [0, -96];

  constructor(canvas: HTMLCanvasElement, mapOrRects: BuiltMap | MinimapRect[]) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Minimap 2D context failed');
    this.ctx = ctx;
    this.size = canvas.width;

    this.staticLayer = document.createElement('canvas');
    this.staticLayer.width = this.staticSize;
    this.staticLayer.height = this.staticSize;

    if (Array.isArray(mapOrRects)) {
      this.bakeStaticMap(mapOrRects);
    } else {
      this.setMapData(mapOrRects);
    }
  }

  setMapData(map: BuiltMap): void {
    this.terrain = map.terrain;
    this.hqBluePos = map.hqBluePos;
    this.hqRedPos = map.hqRedPos;
    this.bakeStaticMap(map.minimapRects);
  }

  private worldToPx(v: number, targetSize = this.size): number {
    const bound = this.terrain.playableBound;
    return ((v + bound) / (bound * 2)) * targetSize;
  }

  private drawVehicles(
    ctx: CanvasRenderingContext2D,
    vehicles: MinimapVehicle[],
    playerTeam: Team,
    targetSize: number,
    uavActive: boolean,
    scale = 1
  ): void {
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (!shouldShowVehicleOnMinimap(v, playerTeam, uavActive)) continue;
      const vx = this.worldToPx(v.x, targetSize);
      const vy = this.worldToPx(v.z, targetSize);
      const col =
        !v.occupied
          ? '#e2e8f0'
          : v.team === playerTeam
            ? playerTeam === 'blue'
              ? '#38bdf8'
              : '#fb7185'
            : v.team === 'blue'
              ? '#22b8ff'
              : '#ff4757';

      const heading = Math.atan2(-Math.cos(v.yaw), -Math.sin(v.yaw));
      const w = (v.type === 'tank' ? 7.6 : v.type === 'ifv' ? 6.6 : 5.2) * scale;
      const h = (v.type === 'tank' ? 4.8 : v.type === 'ifv' ? 4.2 : 3.4) * scale;

      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(heading);
      ctx.fillStyle = v.occupied ? col : 'rgba(226, 232, 240, 0.72)';
      ctx.strokeStyle = 'rgba(7, 14, 24, 0.9)';
      ctx.lineWidth = 1.1;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
      // Forward barrel tick for tanks & IFVs
      if (v.type !== 'buggy') {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(w * 0.25, -0.7 * scale, w * 0.55, 1.4 * scale);
      }
      ctx.restore();
    }
  }

  /**
   * Renders the larger interactive Classic Battlefield Deploy Map with clickable HQ & Flag spawn markers!
   */
  renderDeployMap(
    deployCanvas: HTMLCanvasElement,
    actors: MinimapActor[],
    flags: CapturePointState[],
    playerTeam: Team,
    availableSpawnIds: Set<string>,
    selectedSpawnId: string,
    uavActive: boolean,
    showActors: boolean,
    pulsePhase: number,
    vehicles: MinimapVehicle[] = []
  ): void {
    let ctx = this.deployCtxCache.get(deployCanvas);
    if (!ctx) {
      const created = deployCanvas.getContext('2d');
      if (!created) return;
      this.deployCtxCache.set(deployCanvas, created);
      ctx = created;
    }
    const s = deployCanvas.width;
    ctx.clearRect(0, 0, s, s);
    ctx.drawImage(this.staticLayer, 0, 0, s, s);

    ctx.fillStyle = 'rgba(8, 22, 38, 0.22)';
    ctx.fillRect(0, 0, s, s);

    if (vehicles.length > 0) {
      this.drawVehicles(ctx, vehicles, playerTeam, s, uavActive, 1.3);
    }

    if (showActors) {
      for (const b of actors) {
        if (!b.alive) continue;
        const bx = this.worldToPx(b.pos.x, s);
        const by = this.worldToPx(b.pos.z, s);
        if (b.team === playerTeam) {
          ctx.fillStyle = playerTeam === 'blue' ? '#38bdf8' : '#fb7185';
          ctx.beginPath();
          ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
          ctx.fill();
        } else if (uavActive || b.spottedTimer > 0 || b.fireVisibleTimer > 0) {
          ctx.fillStyle = playerTeam === 'blue' ? '#ff4757' : '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(bx, by - 4.8);
          ctx.lineTo(bx + 4.4, by);
          ctx.lineTo(bx, by + 4.8);
          ctx.lineTo(bx - 4.4, by);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    const drawMarker = (
      id: string,
      wx: number,
      wz: number,
      code: string,
      color: string,
      selectable: boolean
    ) => {
      const mx = this.worldToPx(wx, s);
      const my = this.worldToPx(wz, s);
      const isSelected = id === selectedSpawnId;

      if (selectable) {
        ctx.strokeStyle = isSelected ? '#38f2ff' : 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = isSelected ? 2.4 : 1.4;
        const ringR = isSelected ? 19 + Math.sin(pulsePhase * 6) * 2.5 : 15;
        ctx.beginPath();
        ctx.arc(mx, my, ringR, 0, Math.PI * 2);
        ctx.stroke();

        if (isSelected) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            ctx.beginPath();
            ctx.moveTo(mx + dx * (ringR - 4), my + dy * (ringR - 4));
            ctx.lineTo(mx + dx * (ringR + 5), my + dy * (ringR + 5));
            ctx.stroke();
          }
        }
      }

      ctx.fillStyle = 'rgba(7, 14, 24, 0.9)';
      ctx.beginPath();
      ctx.arc(mx, my, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code, mx, my + 0.5);
    };

    drawMarker('hq_blue', this.hqBluePos[0], this.hqBluePos[1], 'HQ', '#22b8ff', availableSpawnIds.has('hq_blue'));
    drawMarker('hq_red', this.hqRedPos[0], this.hqRedPos[1], 'HQ', '#ff4757', availableSpawnIds.has('hq_red'));

    for (const f of flags) {
      const col = f.contested
        ? '#facc15'
        : f.owner === 'blue'
          ? '#22b8ff'
          : f.owner === 'red'
            ? '#ff4757'
            : '#cbd5e1';
      drawMarker(f.id, f.x, f.z, f.code, col, availableSpawnIds.has(f.id));
    }
  }

  /**
   * Returns the nearest clickable available spawn point ID at canvas coordinates (px, py).
   */
  pickDeploySpawnAt(
    px: number,
    py: number,
    canvasSize: number,
    flags: CapturePointState[],
    availableSpawnIds: Set<string>
  ): string | null {
    const candidates: Array<{ id: string; x: number; z: number }> = [
      { id: 'hq_blue', x: this.hqBluePos[0], z: this.hqBluePos[1] },
      { id: 'hq_red', x: this.hqRedPos[0], z: this.hqRedPos[1] },
    ];
    for (const f of flags) {
      candidates.push({ id: f.id, x: f.x, z: f.z });
    }
    let bestId: string | null = null;
    let bestDist = 26;
    for (const c of candidates) {
      if (!availableSpawnIds.has(c.id)) continue;
      const mx = this.worldToPx(c.x, canvasSize);
      const my = this.worldToPx(c.z, canvasSize);
      const d = Math.hypot(px - mx, py - my);
      if (d < bestDist) {
        bestDist = d;
        bestId = c.id;
      }
    }
    return bestId;
  }

  private bakeStaticMap(rects: MinimapRect[]): void {
    const ctx = this.staticLayer.getContext('2d');
    if (!ctx) return;

    const s = this.staticSize;
    const bound = this.terrain.playableBound;
    const isDesert = this.terrain.mapId === 'iron_basin';
    const step = 2;
    for (let py = 0; py < s; py += step) {
      const wz = (py / s) * (bound * 2) - bound;
      for (let px = 0; px < s; px += step) {
        const wx = (px / s) * (bound * 2) - bound;
        const h = this.terrain.getHeight(wx, wz);
        if (this.terrain.isOnRoad(wx, wz)) {
          ctx.fillStyle = isDesert ? '#474c54' : '#334155';
        } else if (isDesert) {
          if (h < -1.2) {
            ctx.fillStyle = '#3d2c1e';
          } else {
            const shade = Math.max(0, Math.min(48, Math.round((h + 2) * 4.2)));
            ctx.fillStyle = `rgb(${56 + shade},${44 + Math.round(shade * 0.85)},${30 + Math.round(shade * 0.6)})`;
          }
        } else if (h < -0.5) {
          ctx.fillStyle = '#1e3a52';
        } else {
          const shade = Math.max(0, Math.min(45, Math.round(h * 4.5)));
          ctx.fillStyle = `rgb(${22 + shade},${34 + shade},${48 + shade})`;
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    const gridStep = s / 6;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(i * gridStep, 0);
      ctx.lineTo(i * gridStep, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * gridStep);
      ctx.lineTo(s, i * gridStep);
      ctx.stroke();
    }

    const scale = s / (bound * 2);
    for (const r of rects) {
      const cx = this.worldToPx(r.x, s);
      const cz = this.worldToPx(r.z, s);
      const pw = Math.max(2, r.w * scale);
      const pd = Math.max(2, r.d * scale);
      ctx.fillStyle = r.color;
      ctx.fillRect(cx - pw * 0.5, cz - pd * 0.5, pw, pd);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(cx - pw * 0.5, cz - pd * 0.5, pw, pd);
    }
  }

  render(
    player: PlayerController,
    actors: MinimapActor[],
    flags: CapturePointState[],
    uavActive: boolean,
    showActors: boolean,
    vehicles: MinimapVehicle[] = []
  ): void {
    const ctx = this.ctx;
    const s = this.size;
    ctx.clearRect(0, 0, s, s);
    ctx.drawImage(this.staticLayer, 0, 0, s, s);

    if (uavActive) {
      this.uavSweepAngle = (this.uavSweepAngle + 0.08) % (Math.PI * 2);
      ctx.save();
      ctx.translate(s / 2, s / 2);
      ctx.rotate(this.uavSweepAngle);
      const grad = ctx.createLinearGradient(0, 0, s * 0.5, 0);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, s * 0.7, 0, 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (vehicles.length > 0) {
      this.drawVehicles(ctx, vehicles, player.team, s, uavActive, 0.95);
    }

    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of flags) {
      const fx = this.worldToPx(f.x);
      const fy = this.worldToPx(f.z);
      const col = f.contested
        ? '#facc15'
        : f.owner === 'blue'
          ? '#0ea5e9'
          : f.owner === 'red'
            ? '#ef4444'
            : '#cbd5e1';

      ctx.fillStyle = 'rgba(10, 16, 28, 0.85)';
      ctx.beginPath();
      ctx.arc(fx, fy, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.fillText(f.code, fx, fy + 0.5);
    }

    if (showActors) {
      for (const b of actors) {
        if (!b.alive) continue;
        const bx = this.worldToPx(b.pos.x);
        const by = this.worldToPx(b.pos.z);

        if (b.team === player.team) {
          ctx.fillStyle = player.team === 'blue' ? '#38bdf8' : '#fb7185';
          ctx.beginPath();
          ctx.arc(bx, by, 2.7, 0, Math.PI * 2);
          ctx.fill();
        } else if (uavActive || b.spottedTimer > 0 || b.fireVisibleTimer > 0) {
          ctx.fillStyle = player.team === 'blue' ? '#ff4757' : '#38bdf8';
          ctx.beginPath();
          ctx.moveTo(bx, by - 3.6);
          ctx.lineTo(bx + 3.2, by);
          ctx.lineTo(bx, by + 3.6);
          ctx.lineTo(bx - 3.2, by);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    if (player.alive) {
      const px = this.worldToPx(player.pos.x);
      const py = this.worldToPx(player.pos.z);
      const heading = Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(heading);

      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 26, -0.58, 0.58);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(6.5, 0);
      ctx.lineTo(-4.5, -4.2);
      ctx.lineTo(-2.5, 0);
      ctx.lineTo(-4.5, 4.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
