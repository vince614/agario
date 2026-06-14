import {
  BOOST_FRICTION_DIV,
  cellSpeed,
  DECAY_MIN_MASS,
  DECAY_RATE_PER_SEC,
  EAT_OVERLAP_DIV,
  EAT_RADIUS_RATIO,
  EJECT_BOOST,
  EJECT_JITTER,
  EJECT_LOSS,
  EJECT_SELF_IMMUNITY_MS,
  EJECTED_MASS,
  EntityType,
  FOOD_MASS,
  FOOD_MAX,
  FOOD_SPAWN_PER_TICK,
  MAP_SIZE,
  MAX_CELLS,
  massToSize,
  mergeDelayMs,
  MIN_EJECT_MASS,
  MIN_SPLIT_MASS,
  PLAYER_START_MASS,
  POP_BOOST,
  POP_MIN_PIECE,
  randomColorIndex,
  SPEED_SLOWDOWN_DIST,
  SPLIT_BOOST,
  VIRUS_BASE_MASS,
  VIRUS_EAT_RATIO,
  VIRUS_FEED_BOOST,
  VIRUS_MIN_COUNT,
  VIRUS_SPLIT_MASS,
} from '@agario/shared';
import { Body } from './entities/Body';
import { Food } from './entities/Food';
import { Player } from './entities/Player';
import { SpatialHash } from './SpatialHash';

const HASH_CELL_SIZE = 200;
const HASH_COLS = Math.ceil(MAP_SIZE / HASH_CELL_SIZE) + 2;

const rand = (max: number): number => Math.random() * max;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * Monde de jeu autoritatif. Detient tout l'etat et fait avancer la simulation a
 * pas de temps fixe (update(dt) appele a TICK_RATE). La couche reseau lit l'etat
 * (players + hashes) pour produire les snapshots, mais n'y ecrit jamais.
 *
 * La physique reproduit MultiOgar : courbe de vitesse, ralentissement a
 * l'approche du curseur, modele de boost avec decroissance et rebond, conditions
 * de repas en espace rayon, explosion sur virus en distribution decroissante.
 */
export class GameWorld {
  tick = 0;
  readonly players = new Map<number, Player>();
  readonly viruses = new Map<number, Body>();
  readonly ejected = new Map<number, Body>();
  readonly foods = new Map<number, Food>();

  readonly foodHash = new SpatialHash<Food>(HASH_CELL_SIZE, HASH_COLS);
  readonly bodyHash = new SpatialHash<Body>(HASH_CELL_SIZE, HASH_COLS);
  maxBodyRadius = 0;

  private nextPlayerId = 1;
  private nextBodyId = 1;
  private nextFoodId = 1;

  private readonly dead = new Set<number>();
  private readonly scratch: Body[] = [];
  private readonly scratchFood: Food[] = [];
  onDeath: ((player: Player, finalMass: number) => void) | null = null;

  constructor() {
    for (let i = 0; i < FOOD_MAX; i++) this.spawnFood();
    for (let i = 0; i < VIRUS_MIN_COUNT; i++) this.spawnVirus();
  }

  // --- Cycle de vie joueur --------------------------------------------------

  addPlayer(conn: import('./net/ClientConnection').ClientConnection, nick: string, now: number): Player {
    const id = this.nextPlayerId++;
    const color = randomColorIndex();
    const player = new Player(id, nick, color, conn, now);
    const x = clamp(rand(MAP_SIZE), 100, MAP_SIZE - 100);
    const y = clamp(rand(MAP_SIZE), 100, MAP_SIZE - 100);
    const cell = new Body(this.nextBodyId++, x, y, PLAYER_START_MASS, EntityType.CELL, id, color);
    player.cells.push(cell);
    player.targetX = x;
    player.targetY = y;
    this.players.set(id, player);
    return player;
  }

  removePlayer(player: Player): void {
    this.players.delete(player.id);
  }

  // --- Boucle de simulation -------------------------------------------------

  update(dt: number): void {
    this.tick++;
    this.dead.clear();

    this.applyActions();
    this.moveBodies(dt);
    this.rebuildHashes();
    this.eatFood();
    this.resolveCollisions();
    this.feedViruses();
    this.applyDecay(dt);
    this.topUpFood();
    this.topUpViruses();
    this.reapDeadPlayers();
  }

  private applyActions(): void {
    const now = Date.now();
    for (const player of this.players.values()) {
      if (player.pendingSplit) {
        this.doSplit(player, now);
        player.pendingSplit = false;
      }
      if (player.pendingEject) {
        this.doEject(player, now);
        player.pendingEject = false;
      }
    }
  }

  private doSplit(player: Player, now: number): void {
    const created: Body[] = [];
    for (const cell of player.cells) {
      if (player.cells.length + created.length >= MAX_CELLS) break;
      if (cell.mass < MIN_SPLIT_MASS) continue;
      const half = cell.mass / 2;
      cell.mass = half;
      cell.mergeAt = now + mergeDelayMs(half);
      const dx = player.targetX - cell.x;
      const dy = player.targetY - cell.y;
      const piece = new Body(this.nextBodyId++, cell.x, cell.y, half, EntityType.CELL, player.id, player.color);
      // Boost legerement dependant de la taille (MultiOgar : 780 * size^0.0122).
      piece.setBoost(SPLIT_BOOST * Math.pow(massToSize(half), 0.0122), dx, dy);
      piece.mergeAt = now + mergeDelayMs(half);
      created.push(piece);
    }
    for (const c of created) player.cells.push(c);
  }

  private doEject(player: Player, now: number): void {
    for (const cell of player.cells) {
      if (cell.mass < MIN_EJECT_MASS) continue;
      cell.mass -= EJECT_LOSS;
      const baseAngle = Math.atan2(player.targetY - cell.y, player.targetX - cell.x);
      const angle = baseAngle + (Math.random() * 2 - 1) * EJECT_JITTER;
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      const r = cell.radius;
      const pellet = new Body(
        this.nextBodyId++,
        cell.x + nx * r,
        cell.y + ny * r,
        EJECTED_MASS,
        EntityType.EJECTED,
        player.id,
        player.color,
      );
      pellet.setBoost(EJECT_BOOST, nx, ny);
      pellet.mergeAt = now + EJECT_SELF_IMMUNITY_MS;
      this.ejected.set(pellet.id, pellet);
    }
  }

  /** Deplace cellules (steering + boost), ejectes et virus (boost seul). */
  private moveBodies(dt: number): void {
    for (const player of this.players.values()) {
      for (const cell of player.cells) {
        const dx = player.targetX - cell.x;
        const dy = player.targetY - cell.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.01) {
          // Ralentissement a l'approche du curseur (MultiOgar : min(dist,32)/32).
          const slow = Math.min(d, SPEED_SLOWDOWN_DIST) / SPEED_SLOWDOWN_DIST;
          const step = Math.min(cellSpeed(cell.mass) * dt * slow, d);
          cell.x += (dx / d) * step;
          cell.y += (dy / d) * step;
        }
        this.applyBoost(cell);
        this.clampToBorder(cell);
      }
    }
    for (const e of this.ejected.values()) {
      this.applyBoost(e);
      this.clampToBorder(e);
    }
    for (const v of this.viruses.values()) {
      this.applyBoost(v);
      this.clampToBorder(v);
    }
  }

  /**
   * Modele de boost MultiOgar : avance de boostDistance/10 par tick, la distance
   * decroit de 10%/tick, et la direction se reflete sur les bords (rebond).
   */
  private applyBoost(b: Body): void {
    if (b.boostDistance <= 1) {
      b.boostDistance = 0;
      return;
    }
    const speed = b.boostDistance / BOOST_FRICTION_DIV;
    b.boostDistance -= speed;
    b.x += b.boostDirX * speed;
    b.y += b.boostDirY * speed;
    const r = b.radius;
    if (b.x < r || b.x > MAP_SIZE - r) b.boostDirX = -b.boostDirX;
    if (b.y < r || b.y > MAP_SIZE - r) b.boostDirY = -b.boostDirY;
  }

  private clampToBorder(b: Body): void {
    const r = b.radius;
    b.x = clamp(b.x, r, MAP_SIZE - r);
    b.y = clamp(b.y, r, MAP_SIZE - r);
  }

  private rebuildHashes(): void {
    this.foodHash.clear();
    for (const f of this.foods.values()) this.foodHash.insert(f);

    this.bodyHash.clear();
    this.maxBodyRadius = 0;
    for (const player of this.players.values()) {
      for (const cell of player.cells) {
        this.bodyHash.insert(cell);
        if (cell.radius > this.maxBodyRadius) this.maxBodyRadius = cell.radius;
      }
    }
    for (const v of this.viruses.values()) {
      this.bodyHash.insert(v);
      if (v.radius > this.maxBodyRadius) this.maxBodyRadius = v.radius;
    }
    for (const e of this.ejected.values()) this.bodyHash.insert(e);
  }

  private eatFood(): void {
    for (const player of this.players.values()) {
      for (const cell of player.cells) {
        const r = cell.radius;
        this.scratchFood.length = 0;
        this.foodHash.query(cell.x - r, cell.y - r, cell.x + r, cell.y + r, this.scratchFood);
        for (const f of this.scratchFood) {
          if (!this.foods.has(f.id)) continue;
          if (Math.hypot(f.x - cell.x, f.y - cell.y) < r) {
            cell.mass += FOOD_MASS;
            this.foods.delete(f.id);
          }
        }
      }
    }
  }

  private resolveCollisions(): void {
    const cells: Body[] = [];
    for (const player of this.players.values()) {
      for (const cell of player.cells) cells.push(cell);
    }
    const margin = this.maxBodyRadius;
    for (const cell of cells) {
      if (this.dead.has(cell.id)) continue;
      const r = cell.radius;
      this.scratch.length = 0;
      this.bodyHash.query(
        cell.x - r - margin,
        cell.y - r - margin,
        cell.x + r + margin,
        cell.y + r + margin,
        this.scratch,
      );
      for (const other of this.scratch) {
        if (other === cell || this.dead.has(other.id) || this.dead.has(cell.id)) continue;
        if (other.type === EntityType.CELL) {
          if (cell.id < other.id) this.resolveCellPair(cell, other);
        } else if (other.type === EntityType.VIRUS) {
          this.resolveCellVirus(cell, other);
        } else {
          this.resolveCellEjected(cell, other);
        }
      }
    }
  }

  private resolveCellPair(a: Body, b: Body): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);

    if (a.ownerId === b.ownerId) {
      const now = Date.now();
      if (a.mergeAt <= now && b.mergeAt <= now) {
        // Fusion : centres suffisamment imbriques.
        if (dist < Math.max(a.radius, b.radius)) {
          const keep = a.mass >= b.mass ? a : b;
          const gone = keep === a ? b : a;
          keep.mass += gone.mass;
          this.removeCell(gone);
        }
      } else {
        // Pas encore fusionnables : on empeche le chevauchement (push-apart).
        const minDist = a.radius + b.radius;
        if (dist > 0 && dist < minDist) {
          const push = (minDist - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          this.clampToBorder(a);
          this.clampToBorder(b);
        }
      }
      return;
    }

    // Proprietaires differents : le plus gros tente d'avaler le plus petit.
    if (a.radius > b.radius) this.tryEat(a, b, dist);
    else this.tryEat(b, a, dist);
  }

  /** Conditions MultiOgar : rayon >= 1.15x cible ET dist < rGros - rPetit/3. */
  private tryEat(big: Body, small: Body, dist: number): void {
    if (big.radius < small.radius * EAT_RADIUS_RATIO) return;
    if (dist < big.radius - small.radius / EAT_OVERLAP_DIV) {
      big.mass += small.mass;
      this.removeCell(small);
    }
  }

  private resolveCellVirus(cell: Body, virus: Body): void {
    if (cell.radius < virus.radius * VIRUS_EAT_RATIO) return;
    const dist = Math.hypot(virus.x - cell.x, virus.y - cell.y);
    if (dist >= cell.radius - virus.radius / EAT_OVERLAP_DIV) return;
    this.dead.add(virus.id);
    this.viruses.delete(virus.id);
    this.popCell(cell);
  }

  /**
   * Explosion sur virus (MultiOgar) : la cellule eclate en une distribution
   * DECROISSANTE de morceaux (le parent garde le plus gros, puis des moities
   * successives), bornee par les places restantes et POP_MIN_PIECE. Chaque
   * morceau part dans une direction aleatoire.
   */
  private popCell(cell: Body): void {
    const player = this.players.get(cell.ownerId);
    if (!player) return;
    const cellsLeft = MAX_CELLS - player.cells.length;
    if (cellsLeft <= 0) return;

    const pieces: number[] = [];
    let remaining = cell.mass;
    let pieceMass = cell.mass / 2;
    while (
      pieces.length < cellsLeft &&
      pieceMass >= POP_MIN_PIECE &&
      remaining - pieceMass >= POP_MIN_PIECE
    ) {
      pieces.push(pieceMass);
      remaining -= pieceMass;
      pieceMass /= 2;
    }
    if (pieces.length === 0) return; // trop petit pour exploser

    const now = Date.now();
    cell.mass = remaining;
    cell.mergeAt = now + mergeDelayMs(remaining);
    for (const pm of pieces) {
      const angle = rand(Math.PI * 2);
      const piece = new Body(this.nextBodyId++, cell.x, cell.y, pm, EntityType.CELL, player.id, player.color);
      piece.setBoost(POP_BOOST, Math.cos(angle), Math.sin(angle));
      piece.mergeAt = now + mergeDelayMs(pm);
      player.cells.push(piece);
    }
  }

  private resolveCellEjected(cell: Body, pellet: Body): void {
    if (pellet.ownerId === cell.ownerId && Date.now() < pellet.mergeAt) return;
    if (Math.hypot(pellet.x - cell.x, pellet.y - cell.y) < cell.radius) {
      cell.mass += pellet.mass;
      this.dead.add(pellet.id);
      this.ejected.delete(pellet.id);
    }
  }

  /** Les virus absorbent la masse ejectee, grossissent puis se dupliquent. */
  private feedViruses(): void {
    const margin = this.maxBodyRadius;
    for (const e of this.ejected.values()) {
      if (this.dead.has(e.id)) continue;
      this.scratch.length = 0;
      this.bodyHash.query(e.x - margin, e.y - margin, e.x + margin, e.y + margin, this.scratch);
      for (const other of this.scratch) {
        if (other.type !== EntityType.VIRUS || this.dead.has(other.id)) continue;
        if (Math.hypot(e.x - other.x, e.y - other.y) >= other.radius) continue;
        other.mass += e.mass;
        // Direction = sens de l'impulsion du pellet (ou aleatoire s'il est a l'arret).
        let nx = e.boostDirX;
        let ny = e.boostDirY;
        if (nx === 0 && ny === 0) {
          const a = rand(Math.PI * 2);
          nx = Math.cos(a);
          ny = Math.sin(a);
        }
        this.dead.add(e.id);
        this.ejected.delete(e.id);
        if (other.mass >= VIRUS_SPLIT_MASS) {
          this.spawnVirusShot(other.x, other.y, nx, ny);
          other.mass = VIRUS_BASE_MASS;
        }
        break;
      }
    }
  }

  private applyDecay(dt: number): void {
    const factor = 1 - DECAY_RATE_PER_SEC * dt;
    for (const player of this.players.values()) {
      for (const cell of player.cells) {
        if (cell.mass > DECAY_MIN_MASS) cell.mass *= factor;
      }
    }
  }

  private topUpFood(): void {
    let added = 0;
    while (this.foods.size < FOOD_MAX && added < FOOD_SPAWN_PER_TICK) {
      this.spawnFood();
      added++;
    }
  }

  private topUpViruses(): void {
    if (this.viruses.size < VIRUS_MIN_COUNT) this.spawnVirus();
  }

  private reapDeadPlayers(): void {
    for (const player of this.players.values()) {
      if (player.cells.length === 0) this.onDeath?.(player, 0);
    }
  }

  // --- Helpers de spawn / suppression --------------------------------------

  private removeCell(cell: Body): void {
    this.dead.add(cell.id);
    const player = this.players.get(cell.ownerId);
    if (!player) return;
    const i = player.cells.indexOf(cell);
    if (i >= 0) player.cells.splice(i, 1);
  }

  private spawnFood(): void {
    const id = this.nextFoodId++;
    const food = new Food(
      id,
      Math.round(clamp(rand(MAP_SIZE), 5, MAP_SIZE - 5)),
      Math.round(clamp(rand(MAP_SIZE), 5, MAP_SIZE - 5)),
      randomColorIndex(),
    );
    this.foods.set(id, food);
  }

  private spawnVirus(): void {
    const v = new Body(
      this.nextBodyId++,
      clamp(rand(MAP_SIZE), 100, MAP_SIZE - 100),
      clamp(rand(MAP_SIZE), 100, MAP_SIZE - 100),
      VIRUS_BASE_MASS,
      EntityType.VIRUS,
    );
    this.viruses.set(v.id, v);
  }

  private spawnVirusShot(x: number, y: number, nx: number, ny: number): void {
    const v = new Body(this.nextBodyId++, x, y, VIRUS_BASE_MASS, EntityType.VIRUS);
    v.setBoost(VIRUS_FEED_BOOST, nx, ny);
    this.viruses.set(v.id, v);
  }
}
