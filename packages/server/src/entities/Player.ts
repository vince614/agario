import { MAP_SIZE } from '@agario/shared';
import type { Body } from './Body';
import type { ClientConnection } from '../net/ClientConnection';

/**
 * Un joueur = un ensemble de cellules (Body de type CELL) partageant une meme
 * cible (la position de la souris en coordonnees monde). Le serveur ne stocke
 * que le dernier input recu : pas de file d'attente, l'etat le plus recent gagne.
 */
export class Player {
  cells: Body[] = [];
  /** Derniere position visee (coordonnees monde). */
  targetX = MAP_SIZE / 2;
  targetY = MAP_SIZE / 2;
  /** Actions demandees depuis le dernier tick (consommees une fois). */
  pendingSplit = false;
  pendingEject = false;
  /** Timestamp du dernier message recu (pour le timeout d'inactivite). */
  lastSeen: number;

  constructor(
    public readonly id: number,
    public readonly name: string,
    public readonly color: number,
    public readonly conn: ClientConnection,
    now: number,
  ) {
    this.lastSeen = now;
  }

  totalMass(): number {
    let m = 0;
    for (const c of this.cells) m += c.mass;
    return m;
  }

  /** Centre de masse (pondere) : utilise pour centrer le viewport. */
  centroid(): { x: number; y: number } {
    if (this.cells.length === 0) return { x: this.targetX, y: this.targetY };
    let mx = 0;
    let my = 0;
    let tm = 0;
    for (const c of this.cells) {
      mx += c.x * c.mass;
      my += c.y * c.mass;
      tm += c.mass;
    }
    return { x: mx / tm, y: my / tm };
  }
}
