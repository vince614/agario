import {
  BufferReader,
  BufferWriter,
  MAP_SIZE,
  Opcode,
  type WelcomeMessage,
} from '@agario/shared';
import { WS_URL } from '../config';
import type { ClientWorld } from '../state/ClientWorld';
import {
  decodeLeaderboard,
  decodePlayerInfo,
  decodeSnapshot,
} from './SnapshotDecoder';

/**
 * Cote client : ouvre la WebSocket, fait le handshake JSON, decode les messages
 * binaires entrants et expose des emetteurs d'input compacts. Aucune logique de
 * jeu — uniquement de la (de)serialisation.
 */
export class NetworkManager {
  private ws: WebSocket | null = null;
  private readonly writer = new BufferWriter(16);

  constructor(
    private readonly world: ClientWorld,
    private readonly onWelcome: () => void,
    private readonly onDeath: () => void,
  ) {}

  connect(nick: string): void {
    const ws = new WebSocket(WS_URL);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => ws.send(JSON.stringify({ nick }));
    ws.onmessage = (ev) => this.onMessage(ev.data);
    ws.onclose = () => this.onDeath();
  }

  private onMessage(data: string | ArrayBuffer): void {
    if (typeof data === 'string') {
      // Handshake : message de bienvenue.
      const welcome = JSON.parse(data) as WelcomeMessage;
      this.world.myId = welcome.playerId;
      this.world.mapSize = welcome.mapSize ?? MAP_SIZE;
      this.onWelcome();
      return;
    }
    const r = new BufferReader(data);
    const op = r.u8();
    switch (op) {
      case Opcode.SNAPSHOT:
        this.world.addSnapshot(decodeSnapshot(r));
        break;
      case Opcode.PLAYER_INFO: {
        const info = decodePlayerInfo(r);
        this.world.setPlayer(info.id, { name: info.name, color: info.color });
        break;
      }
      case Opcode.LEADERBOARD:
        this.world.leaderboard = decodeLeaderboard(r);
        break;
      case Opcode.PONG: {
        const sent = r.u32();
        this.world.ping = (performance.now() & 0xffffffff) - sent;
        break;
      }
      case Opcode.DEATH:
        this.onDeath();
        break;
    }
  }

  sendInput(targetX: number, targetY: number): void {
    if (!this.isOpen()) return;
    this.writer.reset();
    this.writer.u8(Opcode.INPUT);
    this.writer.i16(Math.round(targetX));
    this.writer.i16(Math.round(targetY));
    this.ws!.send(this.writer.buffer());
  }

  sendSplit(): void {
    this.sendOpcodeOnly(Opcode.SPLIT);
  }

  sendEject(): void {
    this.sendOpcodeOnly(Opcode.EJECT);
  }

  sendPing(): void {
    if (!this.isOpen()) return;
    this.writer.reset();
    this.writer.u8(Opcode.PING);
    this.writer.u32(performance.now() & 0xffffffff);
    this.ws!.send(this.writer.buffer());
  }

  private sendOpcodeOnly(op: Opcode): void {
    if (!this.isOpen()) return;
    this.writer.reset();
    this.writer.u8(op);
    this.ws!.send(this.writer.buffer());
  }

  private isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
  }
}
