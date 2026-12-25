import type { CapturePointState, Team } from '../types';
import { getTerrainHeight, isOnRoad, PLAYABLE_BOUND } from '../engine/terrain';
import type { MinimapRect } from '../world/mapBuilder';
import type { PlayerController } from '../game/player';

export interface MinimapActor {
  team: Team;
  pos: { x: number; z: number };
  alive: boolean;
  spottedTimer: number;
  fireVisibleTimer: number;
}

/**
 * High-speed cached Canvas2D Tactical Minimap (Battlefield/CoD radar):
 * Pre-renders static terrain + roads + building footprints once to an offscreen buffer,
 * then overlays live flags, UAV sweep, allies, spotted/firing enemies, and player FOV cone!
 */
export class TacticalMinimap {
  private ctx: CanvasRenderingContext2D;
  private deployCtxCache = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
  private staticLayer: HTMLCanvasElement;
  private staticSize = 256;
  private size: number;
  private uavSweepAngle = 0;

  constructor(canvas: HTMLCanvasElement, rects: MinimapRect[]) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Minimap 2D context failed');
    this.ctx = ctx;
    this.size = canvas.width;

    this.staticLayer = document.createElement('canvas');
    this.staticLayer.width = this.staticSize;
    this.staticLayer.height = this.staticSize;
    this.bakeStaticMap(rects);
  }

  private worldToPx(v: number, targetSize = this.size): number {
    return ((v + PLAYABLE_BOUND) / (PLAYABLE_BOUND * 2)) * targetSize;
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
    pulsePhase: number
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
          // Iconic Battlefield 4 corner crosshair ticks on chosen spawn!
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

    // HQ Blue & HQ Red anchors
    drawMarker('hq_blue', 0, 96, 'HQ', '#22b8ff', availableSpawnIds.has('hq_blue'));
    drawMarker('hq_red', 0, -96, 'HQ', '#ff4757', availableSpawnIds.has('hq_red'));

    // Flags A-E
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
      { id: 'hq_blue', x: 0, z: 96 },
      { id: 'hq_red', x: 0, z: -96 },
    ];
    for (const f of flags) {
      candidates.push({ id: f.id, x: f.x, z: f.z });
    }
    let bestId: string | null = null;
    let bestDist = 26; // generous click radius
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
    // Render crisp shaded elevation + roads grid at 2px resolution
    const step = 2;
    for (let py = 0; py < s; py += step) {
      const wz = (py / s) * (PLAYABLE_BOUND * 2) - PLAYABLE_BOUND;
      for (let px = 0; px < s; px += step) {
        const wx = (px / s) * (PLAYABLE_BOUND * 2) - PLAYABLE_BOUND;
        const h = getTerrainHeight(wx, wz);
        if (isOnRoad(wx, wz)) {
          ctx.fillStyle = '#334155';
        } else if (h < -0.5) {
          ctx.fillStyle = '#1e3a52';
        } else {
          const shade = Math.max(0, Math.min(45, Math.round(h * 4.5)));
          ctx.fillStyle = `rgb(${22 + shade},${34 + shade},${48 + shade})`;
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    // Subtle tactical grid lines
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

    // Architectural footprints (Hangar, Command Bunker, Containers, Bridge)
    const scale = s / (PLAYABLE_BOUND * 2);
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
    showActors: boolean
  ): void {
    const ctx = this.ctx;
    const s = this.size;
    ctx.clearRect(0, 0, s, s);
    ctx.drawImage(this.staticLayer, 0, 0, s, s);

    // UAV rotating radar sweep visual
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

    // Capture Flags A-E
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

    // Allies & visible Enemies (team-aware for Blue OR Red human players!)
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

    // Player view cone & directional chevron
    if (player.alive) {
      const px = this.worldToPx(player.pos.x);
      const py = this.worldToPx(player.pos.z);
      // Forward dir in XZ is (-sin(yaw), -cos(yaw)) -> canvas angle atan2(dy, dx)
      const heading = Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw));

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(heading);

      // View FOV cone
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 26, -0.58, 0.58);
      ctx.closePath();
      ctx.fill();

      // Player triangle arrow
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
