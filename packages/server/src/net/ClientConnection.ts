import {
  BufferReader,
  type HandshakeRequest,
  MAP_SIZE,
  MAX_NICK_LENGTH,
  Opcode,
  type WelcomeMessage,
} from '@agario/shared';
import type { WebSocket } from 'ws';
import type { Player } from '../entities/Player';
import type { GameWorld } from '../GameWorld';

/** Convertit un Buffer node (vue sur un pool) en ArrayBuffer exact et isole. */
function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

/**
 * Une socket = une connexion. Gere le handshake JSON puis les inputs binaires.
 * `knownPlayers` memorise les pseudos deja envoyes a CE client pour ne pas
 * repeter les PLAYER_INFO (les noms ne transitent jamais dans la boucle).
 */
export class ClientConnection {
  player: Player | null = null;
  readonly knownPlayers = new Set<number>();

  constructor(
    private readonly ws: WebSocket,
    private readonly world: GameWorld,
    private readonly onPong: (conn: ClientConnection, clientTime: number) => void,
  ) {
    ws.on('message', (data: Buffer, isBinary: boolean) => this.onMessage(data, isBinary));
  }

  private onMessage(data: Buffer, isBinary: boolean): void {
    if (!isBinary) {
      this.handleHandshake(data.toString('utf8'));
      return;
    }
    const reader = new BufferReader(toArrayBuffer(data));
    const op = reader.u8();
    if (this.player) this.player.lastSeen = Date.now();

    switch (op) {
      case Opcode.INPUT: {
        const x = reader.i16();
        const y = reader.i16();
        if (this.player) {
          this.player.targetX = x;
          this.player.targetY = y;
        }
        break;
      }
      case Opcode.SPLIT:
        if (this.player) this.player.pendingSplit = true;
        break;
      case Opcode.EJECT:
        if (this.player) this.player.pendingEject = true;
        break;
      case Opcode.PING:
        this.onPong(this, reader.u32());
        break;
    }
  }

  private handleHandshake(raw: string): void {
    if (this.player) return; // deja en jeu
    let nick = 'Anon';
    try {
      const msg = JSON.parse(raw) as HandshakeRequest;
      if (msg && typeof msg.nick === 'string' && msg.nick.trim()) {
        nick = msg.nick.trim().slice(0, MAX_NICK_LENGTH);
      }
    } catch {
      return;
    }
    const player = this.world.addPlayer(this, nick, Date.now());
    this.player = player;
    this.knownPlayers.clear();
    const welcome: WelcomeMessage = { playerId: player.id, mapSize: MAP_SIZE };
    this.ws.send(JSON.stringify(welcome));
  }

  /** Appele a la mort : repasse le client en attente (il peut rejouer). */
  resetToMenu(): void {
    this.player = null;
    this.knownPlayers.clear();
  }

  send(buffer: ArrayBuffer): void {
    if (this.ws.readyState === this.ws.OPEN) this.ws.send(buffer);
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* deja fermee */
    }
  }
}
