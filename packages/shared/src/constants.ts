/**
 * Constantes partagees client <-> serveur.
 *
 * La physique s'inspire FIDELEMENT de MultiOgar (MultiOgar-Edited) : memes
 * courbes de vitesse, meme modele de "boost" (split/eject), memes conditions de
 * collision. MultiOgar travaille en "size" (= rayon, size = 10*sqrt(masse), map
 * de 14142) a 25 ticks/s ; ici on garde notre map de 6000 et on RE-ECHELLE les
 * distances par WORLD_SCALE pour conserver le meme ressenti relatif.
 *
 * Le serveur fait foi ; le client n'utilise ces valeurs que pour le rendu.
 */

// --- Monde ------------------------------------------------------------------
/** Cote de la map en unites monde. Tient dans un int16 -> positions compactes. */
export const MAP_SIZE = 6000;
/** Map de reference MultiOgar : sert a re-echelonner vitesses et impulsions. */
const MULTIOGAR_MAP = 14142;
export const WORLD_SCALE = MAP_SIZE / MULTIOGAR_MAP; // ~0.424

// --- Cadences ---------------------------------------------------------------
export const TICK_RATE = 20;
export const TICK_MS = 1000 / TICK_RATE; // 50 ms
export const SNAPSHOT_RATE = 15;
export const SNAPSHOT_MS = 1000 / SNAPSHOT_RATE;
export const LEADERBOARD_MS = 1000;
export const PLAYER_TIMEOUT_MS = 30000;
/** Cadence de reference MultiOgar (ses vitesses sont par tick @25fps). */
const MULTIOGAR_TPS = 25;

// --- Masse / rayon ----------------------------------------------------------
/** rayon (geometrique) = sqrt(masse) * FACTEUR. Surface ~ proportionnelle a la masse. */
export const RADIUS_FACTOR = 4;
export const massToRadius = (mass: number): number => Math.sqrt(mass) * RADIUS_FACTOR;
export const radiusToMass = (r: number): number => (r / RADIUS_FACTOR) ** 2;
/** "size" facon MultiOgar (size = 10*sqrt(masse)) : utilise par les formules de feel. */
export const massToSize = (mass: number): number => Math.sqrt(100 * mass);

// --- Vitesse (formule MultiOgar) --------------------------------------------
/**
 * Vitesse de deplacement en unites/seconde (hors ralentissement curseur).
 * MultiOgar : speed_par_tick = 2.2 * size^-0.439 * 40 (px/tick @25fps).
 * On convertit en /s (*25) puis on re-echelonne a notre map (*WORLD_SCALE).
 */
export const cellSpeed = (mass: number): number =>
  2.2 * Math.pow(massToSize(mass), -0.439) * 40 * MULTIOGAR_TPS * WORLD_SCALE;
/**
 * Distance (unites monde) en-deca de laquelle la cellule ralentit a l'approche
 * du curseur : facteur min(dist, D)/D. Lisse le controle, supprime le jitter.
 * MultiOgar utilise 32 px ; on l'echelonne.
 */
export const SPEED_SLOWDOWN_DIST = 32 * WORLD_SCALE;

// --- Boost (impulsion de split/eject, modele MultiOgar) ---------------------
/**
 * Modele "boostDistance" : a chaque tick la cellule avance de
 * boostDistance/BOOST_FRICTION_DIV, puis boostDistance est reduit d'autant
 * (decroissance geometrique de 10%/tick). La distance totale parcourue vaut
 * ~= boostDistance initial -> les constantes ci-dessous sont des DISTANCES.
 */
export const BOOST_FRICTION_DIV = 10;
export const SPLIT_BOOST = 780 * WORLD_SCALE; // ~331 unites de glisse
export const EJECT_BOOST = 780 * WORLD_SCALE;
export const POP_BOOST = 780 * WORLD_SCALE;
export const VIRUS_FEED_BOOST = 780 * WORLD_SCALE;

// --- Joueur -----------------------------------------------------------------
export const PLAYER_START_MASS = 30; // demarrage plus "costaud"
export const MAX_CELLS = 16;
export const MAX_NICK_LENGTH = 16;

// --- Food -------------------------------------------------------------------
export const FOOD_MAX = 1500;
export const FOOD_MASS = 1;
export const FOOD_SPAWN_PER_TICK = 8;
export const FOOD_RADIUS = massToRadius(FOOD_MASS);

// --- Manger (conditions MultiOgar, en espace RAYON) -------------------------
/** Il faut un rayon >= 1.15x celui de la cible (≈ 1.32x en masse). */
export const EAT_RADIUS_RATIO = 1.15;
/** Recouvrement requis : dist(centres) < rGros - rPetit / EAT_OVERLAP_DIV. */
export const EAT_OVERLAP_DIV = 3;

// --- Split ------------------------------------------------------------------
export const MIN_SPLIT_MASS = 35; // size 59.161

// --- Merge ------------------------------------------------------------------
/** Delai avant fusion : max(BASE, 0.2*size) secondes (MultiOgar). */
export const MERGE_BASE_SEC = 15;
export const mergeDelayMs = (mass: number): number =>
  Math.max(MERGE_BASE_SEC, 0.2 * massToSize(mass)) * 1000;

// --- Eject mass (W) ---------------------------------------------------------
export const MIN_EJECT_MASS = 35;
/** Masse retiree de la cellule (MultiOgar : sizeLoss 41.231 -> ~17 de masse). */
export const EJECT_LOSS = 17;
/** Masse du pellet (MultiOgar : ejectSize 36.056 -> ~13). Le delta est "perdu". */
export const EJECTED_MASS = 13;
export const EJECT_SELF_IMMUNITY_MS = 350;
/** Jitter aleatoire de direction a l'ejection (±0.3 rad). */
export const EJECT_JITTER = 0.3;

// --- Virus ------------------------------------------------------------------
export const VIRUS_BASE_MASS = 100; // size 100
export const VIRUS_SPLIT_MASS = 200; // size 141.4 -> se duplique
export const VIRUS_MIN_COUNT = 20;
/** Une cellule doit avoir un rayon >= 1.1576x celui du virus pour l'avaler. */
export const VIRUS_EAT_RATIO = 1.1576;
/** Seuil de masse par morceau pilotant la distribution d'explosion. */
export const VIRUS_SPLIT_DIV = 36;
/** Masse minimale d'un morceau d'explosion. */
export const POP_MIN_PIECE = 20;

// --- Mass decay (MultiOgar) -------------------------------------------------
/** ~0.2 %/s de la masse. Applique chaque tick au prorata de dt. */
export const DECAY_RATE_PER_SEC = 0.002;
/** Plancher : pas de decay sous cette masse (decouple de la masse de depart). */
export const DECAY_MIN_MASS = 10;

// --- Camera / interest management -------------------------------------------
export function viewHalfForMass(totalMass: number): number {
  const base = 540;
  const m = Math.max(totalMass, PLAYER_START_MASS);
  const half = base * Math.pow(m / PLAYER_START_MASS, 0.4);
  return Math.min(Math.max(half, 540), 3200);
}
export const SERVER_VIEW_FACTOR = 2.2;

// --- Palette de couleurs ----------------------------------------------------
export const COLORS = [
  '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be',
  '#30b0c7', '#007aff', '#5856d6', '#af52de', '#ff2d55',
  '#a2845e', '#8e8e93', '#ff6482', '#64d2ff', '#bf5af2',
  '#5ac8fa',
] as const;
export const FOOD_COLORS = COLORS;
export const VIRUS_COLOR = '#33ff33';

export const randomColorIndex = (): number => Math.floor(Math.random() * COLORS.length);
