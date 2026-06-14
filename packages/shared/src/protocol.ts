/**
 * Definition du protocole reseau.
 *
 * Handshake = JSON (frame texte), une seule fois a l'ouverture.
 * Tout le reste = binaire, 1er octet = opcode (cf. enum ci-dessous).
 *
 * Layout des messages binaires (little-endian partout) :
 *
 *  Client -> Serveur
 *   INPUT : [u8 op][i16 targetX][i16 targetY]            (5 o)  position visee monde
 *   SPLIT : [u8 op]                                       (1 o)
 *   EJECT : [u8 op]                                       (1 o)
 *   PING  : [u8 op][u32 clientTime]                       (5 o)
 *
 *  Serveur -> Client
 *   SNAPSHOT :
 *     [u8 op][u32 serverTick]
 *     [u16 entCount]
 *       par entite (13 o) : [u32 id][u16 ownerId][i16 x][i16 y][u16 radius][u8 type]
 *     [u16 foodCount]
 *       par food (5 o)   : [i16 x][i16 y][u8 color]
 *   PLAYER_INFO : [u8 op][u16 id][u8 nameLen][utf8 name][u8 color]
 *   LEADERBOARD : [u8 op][u8 count] puis count x { [u16 id][u32 mass][u8 nameLen][utf8 name] }
 *   DEATH       : [u8 op][u32 finalMass]
 *   PONG        : [u8 op][u32 clientTime]
 */
export enum Opcode {
  // Client -> Serveur
  INPUT = 1,
  SPLIT = 2,
  EJECT = 3,
  PING = 4,

  // Serveur -> Client
  SNAPSHOT = 10,
  PLAYER_INFO = 11,
  LEADERBOARD = 12,
  DEATH = 13,
  PONG = 14,
}

/** Type d'entite mobile transmise dans un snapshot. */
export enum EntityType {
  CELL = 0, // cellule de joueur
  VIRUS = 1,
  EJECTED = 2, // masse ejectee
}

/** Message de handshake envoye par le client (frame texte JSON). */
export interface HandshakeRequest {
  nick: string;
}

/** Reponse de handshake du serveur (frame texte JSON). */
export interface WelcomeMessage {
  playerId: number;
  mapSize: number;
}
