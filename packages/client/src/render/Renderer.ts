import {
  COLORS,
  EntityType,
  MAP_SIZE,
  radiusToMass,
  VIRUS_COLOR,
} from '@agario/shared';
import type { NetEntity } from '../net/SnapshotDecoder';
import type { ClientWorld, RenderState } from '../state/ClientWorld';
import type { Camera } from './Camera';

const GRID_STEP = 50;

/** Assombrit une couleur hex pour le contour des cellules. */
function darken(hex: string, factor = 0.75): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.floor(((n >> 16) & 0xff) * factor);
  const g = Math.floor(((n >> 8) & 0xff) * factor);
  const b = Math.floor((n & 0xff) * factor);
  return `rgb(${r},${g},${b})`;
}

export class Renderer {
  private fps = 0;
  private frames = 0;
  private fpsTimer = 0;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly world: ClientWorld,
  ) {}

  draw(state: RenderState, camera: Camera, now: number): void {
    const ctx = this.ctx;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;

    ctx.fillStyle = '#12161b';
    ctx.fillRect(0, 0, w, h);

    this.drawGrid(camera, w, h);
    this.drawBorder(camera, w, h);
    this.drawFood(state, camera, w, h);
    this.drawEntities(state, camera, w, h);
    this.drawHud(camera, w, now);
  }

  private drawGrid(camera: Camera, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const startX = Math.floor(camera.screenToWorldX(0, w) / GRID_STEP) * GRID_STEP;
    const endX = camera.screenToWorldX(w, w);
    for (let gx = startX; gx < endX; gx += GRID_STEP) {
      const sx = camera.worldToScreenX(gx, w);
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
    }
    const startY = Math.floor(camera.screenToWorldY(0, h) / GRID_STEP) * GRID_STEP;
    const endY = camera.screenToWorldY(h, h);
    for (let gy = startY; gy < endY; gy += GRID_STEP) {
      const sy = camera.worldToScreenY(gy, h);
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();
  }

  private drawBorder(camera: Camera, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.strokeStyle = '#ff3b30';
    ctx.lineWidth = 4;
    ctx.strokeRect(
      camera.worldToScreenX(0, w),
      camera.worldToScreenY(0, h),
      MAP_SIZE * camera.scale,
      MAP_SIZE * camera.scale,
    );
  }

  private drawFood(state: RenderState, camera: Camera, w: number, h: number): void {
    const ctx = this.ctx;
    for (const f of state.foods) {
      const sx = camera.worldToScreenX(f.x, w);
      const sy = camera.worldToScreenY(f.y, h);
      ctx.fillStyle = COLORS[f.color % COLORS.length];
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(2, 4 * camera.scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawEntities(state: RenderState, camera: Camera, w: number, h: number): void {
    // Dessine du plus petit au plus gros : les grosses cellules passent devant.
    const sorted = state.entities.slice().sort((a, b) => a.radius - b.radius);
    for (const e of sorted) {
      if (e.type === EntityType.VIRUS) this.drawVirus(e, camera, w, h);
      else if (e.type === EntityType.EJECTED) this.drawEjected(e, camera, w, h);
      else this.drawCell(e, camera, w, h);
    }
  }

  private drawCell(e: NetEntity, camera: Camera, w: number, h: number): void {
    const ctx = this.ctx;
    const sx = camera.worldToScreenX(e.x, w);
    const sy = camera.worldToScreenY(e.y, h);
    const sr = e.radius * camera.scale;
    const meta = this.world.players.get(e.ownerId);
    const color = meta ? COLORS[meta.color % COLORS.length] : '#888';

    ctx.fillStyle = color;
    ctx.strokeStyle = darken(color);
    ctx.lineWidth = Math.max(2, sr * 0.06);
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // On affiche toujours le pseudo de SES propres cellules (meme petites) ;
    // pour les autres, seulement quand la cellule est assez grande a l'ecran.
    const isMine = e.ownerId === this.world.myId;
    if (isMine || sr > 16) {
      const name = meta?.name ?? '';
      const mass = Math.round(radiusToMass(e.radius));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = 3;
      const fontSize = Math.max(12, Math.min(sr * 0.45, 30));
      ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
      if (name) {
        ctx.strokeText(name, sx, sy - fontSize * 0.35);
        ctx.fillText(name, sx, sy - fontSize * 0.35);
      }
      if (isMine || sr > 24) {
        ctx.font = `600 ${fontSize * 0.8}px system-ui, sans-serif`;
        ctx.strokeText(String(mass), sx, sy + fontSize * 0.6);
        ctx.fillText(String(mass), sx, sy + fontSize * 0.6);
      }
    }
  }

  private drawVirus(e: NetEntity, camera: Camera, w: number, h: number): void {
    const ctx = this.ctx;
    const sx = camera.worldToScreenX(e.x, w);
    const sy = camera.worldToScreenY(e.y, h);
    const sr = e.radius * camera.scale;
    const spikes = 18;
    ctx.fillStyle = VIRUS_COLOR;
    ctx.strokeStyle = '#22aa22';
    ctx.lineWidth = Math.max(2, sr * 0.05);
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const angle = (i / (spikes * 2)) * Math.PI * 2;
      const rad = i % 2 === 0 ? sr : sr * 0.86;
      const px = sx + Math.cos(angle) * rad;
      const py = sy + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private drawEjected(e: NetEntity, camera: Camera, w: number, h: number): void {
    const ctx = this.ctx;
    const sx = camera.worldToScreenX(e.x, w);
    const sy = camera.worldToScreenY(e.y, h);
    const meta = this.world.players.get(e.ownerId);
    ctx.fillStyle = meta ? COLORS[meta.color % COLORS.length] : '#ccc';
    ctx.beginPath();
    ctx.arc(sx, sy, e.radius * camera.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawHud(camera: Camera, w: number, now: number): void {
    const ctx = this.ctx;
    // FPS (moyenne glissante sur 1 s).
    this.frames++;
    if (now - this.fpsTimer >= 1000) {
      this.fps = this.frames;
      this.frames = 0;
      this.fpsTimer = now;
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText(`FPS ${this.fps}   Ping ${Math.round(this.world.ping)} ms`, 12, 12);

    // Leaderboard en haut a droite.
    const lb = this.world.leaderboard;
    if (lb.length > 0) {
      const boxW = 180;
      const x = w - boxW - 12;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x, 12, boxW, 26 + lb.length * 20);
      ctx.fillStyle = '#fff';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.fillText('Classement', x + 12, 20);
      ctx.font = '600 13px system-ui, sans-serif';
      lb.forEach((e, i) => {
        ctx.fillStyle = e.id === this.world.myId ? '#34c759' : 'rgba(255,255,255,0.85)';
        const label = `${i + 1}. ${e.name}`;
        ctx.fillText(label.slice(0, 22), x + 12, 44 + i * 20);
      });
    }
  }
}
