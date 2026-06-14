import {
  BufferWriter,
  LEADERBOARD_MS,
  PLAYER_TIMEOUT_MS,
  SNAPSHOT_MS,
} from '@agario/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Body } from '../entities/Body';
import type { Food } from '../entities/Food';
import type { Player } from '../entities/Player';
import type { GameWorld } from '../GameWorld';
import { ClientConnection } from './ClientConnection';
import {
  encodeDeath,
  encodeLeaderboard,
  encodePlayerInfo,
  encodePong,
  encodeSnapshot,
} from './SnapshotEncoder';

/**
 * Pilote le serveur WebSocket et toutes les emissions vers les clients.
 * Les snapshots sont decouples de la simulation : timer dedie a SNAPSHOT_MS,
 * leaderboard a son propre rythme plus lent.
 */
export class NetworkManager {
  private readonly wss: WebSocketServer;
  private readonly connections = new Set<ClientConnection>();
  /** Un seul writer reutilise : zero allocation d'ArrayBuffer dans la boucle. */
  private readonly writer = new BufferWriter();
  private readonly scratchBodies: Body[] = [];
  private readonly scratchFood: Food[] = [];

  constructor(
    port: number,
    private readonly world: GameWorld,
  ) {
    this.wss = new WebSocketServer({ port });
    this.wss.on('connection', (ws: WebSocket) => this.onConnection(ws));
    this.wss.on('error', (err: Error) => {
      console.error(`[net] erreur serveur WebSocket : ${err.message}`);
      if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
        console.error(`[net] le port ${port} est deja utilise — arrete l'autre serveur ou change PORT.`);
        process.exit(1);
      }
    });

    // Un joueur mort : on previent son client puis on le repasse au menu.
    world.onDeath = (player: Player, finalMass: number) => {
      player.conn.send(encodeDeath(this.writer, finalMass));
      world.removePlayer(player);
      (player.conn as ClientConnection).resetToMenu();
    };

    setInterval(() => this.broadcastSnapshots(), SNAPSHOT_MS);
    setInterval(() => this.broadcastLeaderboard(), LEADERBOARD_MS);
    setInterval(() => this.checkTimeouts(), 1000);

    console.log(`[net] WebSocket en ecoute sur ws://localhost:${port}`);
  }

  private onConnection(ws: WebSocket): void {
    const conn = new ClientConnection(ws, this.world, (c, t) => c.send(encodePong(this.writer, t)));
    this.connections.add(conn);
    ws.on('close', () => {
      if (conn.player) this.world.removePlayer(conn.player);
      this.connections.delete(conn);
    });
    ws.on('error', () => {
      if (conn.player) this.world.removePlayer(conn.player);
      this.connections.delete(conn);
    });
  }

  private broadcastSnapshots(): void {
    for (const conn of this.connections) {
      const player = conn.player;
      if (!player) continue;

      // buffer() renvoie une copie isolee : reutiliser le writer ensuite (pour
      // les PLAYER_INFO) ne l'ecrase pas. On peut donc encoder une seule fois.
      const { buffer, ownerIds } = encodeSnapshot(
        this.writer,
        this.world,
        player,
        this.scratchBodies,
        this.scratchFood,
      );

      // Pousse les PLAYER_INFO manquants (pseudos) AVANT le snapshot.
      for (const id of ownerIds) {
        if (conn.knownPlayers.has(id)) continue;
        const p = this.world.players.get(id);
        if (p) {
          conn.send(encodePlayerInfo(this.writer, p));
          conn.knownPlayers.add(id);
        }
      }

      conn.send(buffer);
    }
  }

  private broadcastLeaderboard(): void {
    if (this.connections.size === 0) return;
    const buffer = encodeLeaderboard(this.writer, this.world);
    for (const conn of this.connections) {
      if (conn.player) conn.send(buffer);
    }
  }

  private checkTimeouts(): void {
    const now = Date.now();
    for (const conn of this.connections) {
      const player = conn.player;
      if (player && now - player.lastSeen > PLAYER_TIMEOUT_MS) {
        this.world.removePlayer(player);
        conn.close();
      }
    }
  }
}
