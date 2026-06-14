import {
  type BufferWriter,
  Opcode,
  SERVER_VIEW_FACTOR,
  viewHalfForMass,
} from '@agario/shared';
import type { Body } from '../entities/Body';
import type { Food } from '../entities/Food';
import type { Player } from '../entities/Player';
import type { GameWorld } from '../GameWorld';

/**
 * Encodage des messages serveur -> client. L'interest management vit ici : on
 * ne serialise QUE les entites contenues dans le viewport du joueur (centre sur
 * son centre de masse, dimensionne par sa masse) elargi d'une marge. C'est ce
 * qui rend le jeu tenable a l'echelle : la bande passante depend de ce qu'un
 * joueur voit, pas de la taille du monde.
 *
 * Retourne la liste des ownerId presents dans le snapshot pour que l'appelant
 * puisse pousser les PLAYER_INFO manquants (table de pseudos mise en cache).
 */
export function encodeSnapshot(
  w: BufferWriter,
  world: GameWorld,
  player: Player,
  scratchBodies: Body[],
  scratchFood: Food[],
): { buffer: ArrayBuffer; ownerIds: Set<number> } {
  const center = player.centroid();
  const half = viewHalfForMass(player.totalMass()) * SERVER_VIEW_FACTOR;
  const minX = center.x - half;
  const minY = center.y - half;
  const maxX = center.x + half;
  const maxY = center.y + half;
  // Marge = rayon max courant : on inclut les gros corps a cheval sur le bord.
  const m = world.maxBodyRadius;

  scratchBodies.length = 0;
  world.bodyHash.query(minX - m, minY - m, maxX + m, maxY + m, scratchBodies);
  scratchFood.length = 0;
  world.foodHash.query(minX, minY, maxX, maxY, scratchFood);

  w.reset();
  w.u8(Opcode.SNAPSHOT);
  w.u32(world.tick);

  w.u16(scratchBodies.length);
  const ownerIds = new Set<number>();
  for (const b of scratchBodies) {
    w.u32(b.id);
    w.u16(b.ownerId);
    w.i16(Math.round(b.x));
    w.i16(Math.round(b.y));
    w.u16(Math.min(0xffff, Math.round(b.radius)));
    w.u8(b.type);
    if (b.ownerId !== 0) ownerIds.add(b.ownerId);
  }

  w.u16(scratchFood.length);
  for (const f of scratchFood) {
    w.i16(f.x);
    w.i16(f.y);
    w.u8(f.color);
  }

  return { buffer: w.buffer(), ownerIds };
}

export function encodePlayerInfo(w: BufferWriter, player: Player): ArrayBuffer {
  w.reset();
  w.u8(Opcode.PLAYER_INFO);
  w.u16(player.id);
  w.string(player.name);
  w.u8(player.color);
  return w.buffer();
}

export function encodeLeaderboard(w: BufferWriter, world: GameWorld): ArrayBuffer {
  const top = [...world.players.values()]
    .map((p) => ({ id: p.id, name: p.name, mass: p.totalMass() }))
    .sort((a, b) => b.mass - a.mass)
    .slice(0, 10);
  w.reset();
  w.u8(Opcode.LEADERBOARD);
  w.u8(top.length);
  for (const e of top) {
    w.u16(e.id);
    w.u32(Math.round(e.mass));
    w.string(e.name);
  }
  return w.buffer();
}

export function encodeDeath(w: BufferWriter, finalMass: number): ArrayBuffer {
  w.reset();
  w.u8(Opcode.DEATH);
  w.u32(Math.round(finalMass));
  return w.buffer();
}

export function encodePong(w: BufferWriter, clientTime: number): ArrayBuffer {
  w.reset();
  w.u8(Opcode.PONG);
  w.u32(clientTime);
  return w.buffer();
}
