/**
 * Spatial hashing (grille uniforme).
 *
 * Pourquoi une grille plutot qu'un quadtree ? La map heberge des milliers de
 * pellets uniformement repartis + quelques dizaines de cellules, et on
 * reconstruit la structure A CHAQUE tick. Une grille offre insertion O(1), pas
 * de reequilibrage, et une requete de zone qui ne lit que les buckets couvrant
 * l'AABB. C'est le profil de donnees canonique d'agar.io.
 *
 * Chaque item est indexe par son CENTRE dans un seul bucket. Les requetes de
 * collision elargissent donc leur AABB du rayon max courant pour ne pas rater
 * un gros corps dont le centre serait juste hors zone.
 */
export interface HasPosition {
  x: number;
  y: number;
}

export class SpatialHash<T extends HasPosition> {
  private readonly buckets = new Map<number, T[]>();

  constructor(
    private readonly cellSize: number,
    private readonly cols: number,
  ) {}

  /** Cle entiere a partir des coordonnees de grille (cols borne la largeur). */
  private key(cx: number, cy: number): number {
    return cy * this.cols + cx;
  }

  clear(): void {
    this.buckets.clear();
  }

  insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cy = Math.floor(item.y / this.cellSize);
    const k = this.key(cx, cy);
    let arr = this.buckets.get(k);
    if (arr === undefined) {
      arr = [];
      this.buckets.set(k, arr);
    }
    arr.push(item);
  }

  /**
   * Empile dans `out` tous les items dont le centre tombe dans un bucket
   * recouvrant l'AABB. `out` est fourni par l'appelant pour eviter d'allouer un
   * tableau par requete (boucle chaude).
   */
  query(minX: number, minY: number, maxX: number, maxY: number, out: T[]): T[] {
    const cx0 = Math.floor(minX / this.cellSize);
    const cx1 = Math.floor(maxX / this.cellSize);
    const cy0 = Math.floor(minY / this.cellSize);
    const cy1 = Math.floor(maxY / this.cellSize);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const arr = this.buckets.get(this.key(cx, cy));
        if (arr !== undefined) {
          for (let i = 0; i < arr.length; i++) out.push(arr[i]);
        }
      }
    }
    return out;
  }
}
