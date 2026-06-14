import { TICK_MS } from '@agario/shared';
import { GameWorld } from './GameWorld';
import { NetworkManager } from './net/NetworkManager';

const PORT = Number(process.env.PORT ?? 8085);

const world = new GameWorld();
new NetworkManager(PORT, world);

/**
 * Boucle de simulation a pas de temps FIXE via accumulateur.
 *
 * Le timer JS n'est jamais exact (jitter, GC) : on mesure le temps reel ecoule
 * et on rejoue autant de pas de TICK_MS que necessaire. La simulation reste donc
 * deterministe et independante du jitter du timer, et rattrape un eventuel
 * retard sans accelerer le jeu.
 */
const dt = TICK_MS / 1000;
let last = Date.now();
let acc = 0;

setInterval(() => {
  const now = Date.now();
  acc += now - last;
  last = now;
  // Garde-fou : si on a pris trop de retard (onglet gele cote OS), on borne
  // le rattrapage pour ne pas spiraler.
  if (acc > TICK_MS * 5) acc = TICK_MS * 5;
  while (acc >= TICK_MS) {
    world.update(dt);
    acc -= TICK_MS;
  }
}, TICK_MS);

console.log(`[sim] Boucle de jeu a ${1000 / TICK_MS} ticks/s demarree`);
