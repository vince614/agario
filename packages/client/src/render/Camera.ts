import { MAP_SIZE, radiusToMass, viewHalfForMass } from '@agario/shared';
import type { NetEntity } from '../net/SnapshotDecoder';

/**
 * Camera centree sur le joueur.
 *
 * La position suit le centre de masse avec un lissage LEGER et RAPIDE
 * (independant du framerate, constante de temps ~70 ms) : le joueur reste
 * pratiquement au centre de l'ecran tout en absorbant les micro-variations de
 * l'interpolation (evite le jitter d'un suivi rigide). Au spawn, on se cale
 * instantanement (snap) pour ne pas glisser depuis le centre de la map.
 *
 * Le zoom (echelle) est lisse plus doucement (~180 ms) et reste centre : un
 * changement de zoom ne deplace jamais le joueur a l'ecran.
 */
export class Camera {
  x = MAP_SIZE / 2;
  y = MAP_SIZE / 2;
  scale = 1;
  private targetScale = 1;
  private inited = false;

  /** A appeler au (re)spawn : force un recadrage instantane a la prochaine frame. */
  reset(): void {
    this.inited = false;
  }

  update(myCells: NetEntity[], viewportHeight: number, dtMs: number): void {
    if (myCells.length > 0) {
      let mx = 0;
      let my = 0;
      let totalMass = 0;
      for (const c of myCells) {
        const m = radiusToMass(c.radius);
        mx += c.x * m;
        my += c.y * m;
        totalMass += m;
      }
      const cx = mx / totalMass;
      const cy = my / totalMass;
      this.targetScale = viewportHeight / 2 / viewHalfForMass(totalMass);

      if (!this.inited) {
        // Spawn : recadrage instantane.
        this.x = cx;
        this.y = cy;
        this.scale = this.targetScale;
        this.inited = true;
      } else {
        const kPos = 1 - Math.exp(-dtMs / 70);
        this.x += (cx - this.x) * kPos;
        this.y += (cy - this.y) * kPos;
      }
    }
    const kScale = 1 - Math.exp(-dtMs / 180);
    this.scale += (this.targetScale - this.scale) * kScale;
  }

  worldToScreenX(wx: number, viewportWidth: number): number {
    return (wx - this.x) * this.scale + viewportWidth / 2;
  }

  worldToScreenY(wy: number, viewportHeight: number): number {
    return (wy - this.y) * this.scale + viewportHeight / 2;
  }

  screenToWorldX(sx: number, viewportWidth: number): number {
    return (sx - viewportWidth / 2) / this.scale + this.x;
  }

  screenToWorldY(sy: number, viewportHeight: number): number {
    return (sy - viewportHeight / 2) / this.scale + this.y;
  }
}
