import { TICK_MS } from '@agario/shared';
import { RENDER_DELAY } from '../config';
import type {
  DecodedSnapshot,
  LeaderboardEntry,
  NetEntity,
  NetFood,
} from '../net/SnapshotDecoder';
import { interpolate } from '../Interpolator';

/**
 * Snapshot tamponne, date en TEMPS SERVEUR (et non a l'arrivee).
 * serverTime = tick * TICK_MS : cadence parfaitement uniforme, immunisee au
 * jitter reseau. C'est la cle d'une interpolation lisse.
 */
export interface BufferedSnapshot {
  serverTime: number;
  entities: Map<number, NetEntity>;
  foods: NetFood[];
}

export interface PlayerMeta {
  name: string;
  color: number;
}

export interface RenderState {
  entities: NetEntity[];
  /** Mes cellules uniquement (pour camera + HUD). */
  myCells: NetEntity[];
  foods: NetFood[];
}

/**
 * Etat cote client : purement un cache d'affichage. Aucune simulation.
 *
 * Lissage : on ne rejoue pas les snapshots a leur instant d'arrivee (jittery)
 * mais via une HORLOGE DE RENDU en temps-serveur (`renderClock`) qui avance au
 * rythme du temps reel, maintenue ~RENDER_DELAY ms derriere le dernier snapshot
 * recu. On dispose ainsi toujours de deux snapshots encadrant l'instant rendu
 * -> lerp a vitesse constante = mouvement fluide malgre 15 Hz reseau.
 */
export class ClientWorld {
  myId = 0;
  mapSize = 6000;
  ping = 0;

  private readonly snapshots: BufferedSnapshot[] = [];
  private static readonly MAX_SNAPSHOTS = 16;

  private renderClock = 0;
  private clockInit = false;

  readonly players = new Map<number, PlayerMeta>();
  leaderboard: LeaderboardEntry[] = [];

  addSnapshot(snap: DecodedSnapshot): void {
    const serverTime = snap.tick * TICK_MS;
    const last = this.snapshots[this.snapshots.length - 1];
    if (last && serverTime <= last.serverTime) {
      // Meme tick (coalescence de timers) ou plus ancien : on garde le contenu
      // le plus frais sans casser la monotonie de la timeline.
      last.entities = snap.entities;
      last.foods = snap.foods;
      return;
    }
    this.snapshots.push({ serverTime, entities: snap.entities, foods: snap.foods });
    if (this.snapshots.length > ClientWorld.MAX_SNAPSHOTS) this.snapshots.shift();
  }

  /** Avance l'horloge de rendu de `dtMs` (temps reel ecoule depuis la frame). */
  advanceClock(dtMs: number): void {
    const latest = this.snapshots[this.snapshots.length - 1];
    if (!latest) return;
    const target = latest.serverTime - RENDER_DELAY;
    if (!this.clockInit) {
      this.renderClock = target;
      this.clockInit = true;
      return;
    }
    this.renderClock += dtMs;
    const diff = target - this.renderClock;
    if (diff > 250 || diff < -250) {
      // Gros desync (lag, onglet en arriere-plan) : resync sec.
      this.renderClock = target;
    } else {
      // Drift normal : correction douce pour rester ancre sans a-coup.
      this.renderClock += diff * 0.08;
    }
  }

  setPlayer(id: number, meta: PlayerMeta): void {
    this.players.set(id, meta);
  }

  /** Etat interpole a l'instant de l'horloge de rendu. */
  getRenderState(): RenderState {
    const entities = interpolate(this.snapshots, this.renderClock);
    const myCells: NetEntity[] = [];
    for (const e of entities) {
      if (e.ownerId === this.myId && e.type === 0) myCells.push(e);
    }
    const latest = this.snapshots[this.snapshots.length - 1];
    return { entities, myCells, foods: latest ? latest.foods : [] };
  }

  reset(): void {
    this.snapshots.length = 0;
    this.players.clear();
    this.leaderboard = [];
    this.clockInit = false;
  }
}
