import { EntityType, massToRadius } from '@agario/shared';

/**
 * Representation unifiee d'une entite mobile (cellule joueur, virus, masse
 * ejectee).
 *
 * Choix de perf : une seule classe avec un discriminant `type` plutot que trois
 * hierarchies polymorphes. Les boucles chaudes (mouvement, collisions) iterent
 * sur des milliers d'objets ; un layout homogene reste monomorphe pour le JIT.
 *
 * Modele d'impulsion facon MultiOgar : `boostDistance` (distance de glisse
 * restante) + une direction unitaire. Chaque tick la cellule avance d'une
 * fraction de cette distance, qui decroit geometriquement (cf. GameWorld).
 */
export class Body {
  boostDistance = 0;
  boostDirX = 0;
  boostDirY = 0;
  /**
   * Cellule : timestamp (ms) avant lequel elle ne peut pas refusionner.
   * Masse ejectee : timestamp avant lequel l'auteur ne peut pas la re-manger.
   */
  mergeAt = 0;

  constructor(
    public readonly id: number,
    public x: number,
    public y: number,
    public mass: number,
    public type: EntityType,
    public ownerId = 0,
    public color = 0,
  ) {}

  get radius(): number {
    return massToRadius(this.mass);
  }

  /** Lance une impulsion : `distance` de glisse dans la direction (dx, dy). */
  setBoost(distance: number, dx: number, dy: number): void {
    const len = Math.hypot(dx, dy) || 1;
    this.boostDirX = dx / len;
    this.boostDirY = dy / len;
    this.boostDistance = distance;
  }
}
