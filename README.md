# agar.io — recode (serveur autoritatif)

Recode d'agar.io : jeu multijoueur temps reel dans le navigateur. **Le serveur
fait foi sur tout** ; le client n'est qu'un afficheur + capteur d'input (aucune
logique de jeu cote client → anti-triche).

## Stack

- **Serveur** : Node.js + TypeScript, WebSocket natif (`ws`), boucle de jeu a
  tick fixe.
- **Client** : TypeScript + Canvas 2D (zero framework), Vite.
- **Protocole** : messages binaires (`ArrayBuffer` / `DataView`). JSON uniquement
  pour le handshake initial.
- **Monorepo** npm workspaces : `packages/shared`, `packages/server`,
  `packages/client`.

## Lancement

Prerequis : Node 18+ (teste sur Node 22).

```bash
npm install            # installe les 3 workspaces
npm run dev            # serveur (ws:8080) + client (http://localhost:5173)
```

Ou separement :

```bash
npm run dev:server     # boucle de jeu + WebSocket sur :8080
npm run dev:client     # client Vite sur :5173
```

Ouvre http://localhost:5173, choisis un pseudo, **Jouer**. Ouvre plusieurs
onglets pour tester le multijoueur.

**Commandes** : souris = se deplacer · `Espace` = split · `W` = ejecter de la masse.

## Architecture

```
packages/
  shared/   # vérité partagée : constantes, opcodes, layout binaire, helpers DataView
  server/   # GameWorld (simu autoritative), entités, SpatialHash, couche réseau
  client/   # NetworkManager, interpolation, caméra, rendu Canvas, input
```

`shared` est consomme en **source TS directe** (pas d'etape de build) : Vite le
bundle cote client, `tsx` l'execute cote serveur.

### Modules cles

| Module | Role |
|--------|------|
| `shared/protocol.ts` | enum des opcodes + layout des messages |
| `shared/constants.ts` | toutes les constantes de simu (masse, vitesse, caps…) |
| `server/GameWorld.ts` | etat + boucle de simulation (mouvement, collisions, eating, split, virus, decay) |
| `server/SpatialHash.ts` | grille uniforme pour la detection de collision en O(1) par insertion |
| `server/net/SnapshotEncoder.ts` | interest management + serialisation binaire |
| `client/Interpolator.ts` | lerp entre snapshots pour un rendu fluide |
| `client/render/Renderer.ts` | rendu Canvas (cellules, food, virus, HUD, leaderboard) |

## Protocole reseau

### Handshake (JSON, une seule fois)

1. Le client ouvre la WebSocket et envoie une frame **texte** : `{"nick":"..."}`.
2. Le serveur repond une frame **texte** : `{"playerId":N,"mapSize":6000}`.

Ensuite, **tout est binaire** (frames `ArrayBuffer`), little-endian, 1er octet =
opcode.

### Messages binaires

**Client → Serveur**

| Opcode | Layout | Taille |
|--------|--------|--------|
| `INPUT` (1) | `[u8 op][i16 targetX][i16 targetY]` | 5 o |
| `SPLIT` (2) | `[u8 op]` | 1 o |
| `EJECT` (3) | `[u8 op]` | 1 o |
| `PING` (4) | `[u8 op][u32 clientTime]` | 5 o |

**Serveur → Client**

| Opcode | Layout |
|--------|--------|
| `SNAPSHOT` (10) | `[u8 op][u32 tick][u16 entCount]` puis `entCount × { [u32 id][u16 ownerId][i16 x][i16 y][u16 radius][u8 type] }` puis `[u16 foodCount]` puis `foodCount × { [i16 x][i16 y][u8 color] }` |
| `PLAYER_INFO` (11) | `[u8 op][u16 id][u8 nameLen][utf8 name][u8 color]` |
| `LEADERBOARD` (12) | `[u8 op][u8 count]` puis `count × { [u16 id][u32 mass][u8 nameLen][utf8 name] }` |
| `DEATH` (13) | `[u8 op][u32 finalMass]` |
| `PONG` (14) | `[u8 op][u32 clientTime]` |

### Choix de perf commentes

- **Interest management** : un joueur ne recoit QUE les entites de son viewport
  (centre sur son centre de masse, dimensionne par sa masse) + une marge. La
  bande passante depend de ce qu'on voit, pas de la taille du monde.
- **Positions en `i16`** : la map (6000 u) tient dans un int16 → 2 o/coordonnee
  au lieu de 4.
- **Pseudos jamais repetes** : envoyes une seule fois via `PLAYER_INFO` puis mis
  en cache cote client (table id → nom/couleur).
- **Food sans ID** : statique, rendue directement, pas d'interpolation.
- **Snapshots a etat absolu** (pas de delta en v1) : le client deduit les
  disparitions en comparant les IDs ; l'interest management garde la taille
  faible.
- **Spatial hashing** (grille) reconstruit chaque tick : insertion O(1), requete
  de zone bornee aux buckets concernes — adapte aux milliers de pellets
  uniformes.
- **Buffers reutilises** : un seul `BufferWriter` cote serveur, scratch arrays
  pour les requetes spatiales → quasi zero allocation dans la boucle chaude.

### Boucle serveur

- **Simulation** : pas de temps fixe a 20 ticks/s via accumulateur (robuste au
  jitter du timer).
- **Reseau** : snapshots a 15 Hz, leaderboard a 1 Hz — **decouples** de la simu.
- Gestion des connexions/deconnexions et timeout des joueurs inactifs (30 s).

### Mecaniques

Mouvement (vitesse ∝ 1/masse), food + croissance, manger un joueur (masse >
cible × 1.25 + recouvrement), split (max 16 cellules) + merge apres cooldown,
eject mass (W), virus (explosion des grosses cellules, nutrition + duplication),
mass decay, bordures, leaderboard top 10.
