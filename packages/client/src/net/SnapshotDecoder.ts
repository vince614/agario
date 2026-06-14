import { BufferReader, type EntityType } from '@agario/shared';

export interface NetEntity {
  id: number;
  ownerId: number;
  x: number;
  y: number;
  radius: number;
  type: EntityType;
}

export interface NetFood {
  x: number;
  y: number;
  color: number;
}

export interface DecodedSnapshot {
  tick: number;
  entities: Map<number, NetEntity>;
  foods: NetFood[];
}

export interface DecodedPlayerInfo {
  id: number;
  name: string;
  color: number;
}

export interface LeaderboardEntry {
  id: number;
  mass: number;
  name: string;
}

/** Lit un SNAPSHOT (l'opcode a deja ete consomme par l'appelant). */
export function decodeSnapshot(r: BufferReader): DecodedSnapshot {
  const tick = r.u32();
  const entities = new Map<number, NetEntity>();
  const entCount = r.u16();
  for (let i = 0; i < entCount; i++) {
    const id = r.u32();
    const ownerId = r.u16();
    const x = r.i16();
    const y = r.i16();
    const radius = r.u16();
    const type = r.u8() as EntityType;
    entities.set(id, { id, ownerId, x, y, radius, type });
  }
  const foods: NetFood[] = [];
  const foodCount = r.u16();
  for (let i = 0; i < foodCount; i++) {
    foods.push({ x: r.i16(), y: r.i16(), color: r.u8() });
  }
  return { tick, entities, foods };
}

export function decodePlayerInfo(r: BufferReader): DecodedPlayerInfo {
  const id = r.u16();
  const name = r.string();
  const color = r.u8();
  return { id, name, color };
}

export function decodeLeaderboard(r: BufferReader): LeaderboardEntry[] {
  const count = r.u8();
  const out: LeaderboardEntry[] = [];
  for (let i = 0; i < count; i++) {
    out.push({ id: r.u16(), mass: r.u32(), name: r.string() });
  }
  return out;
}
