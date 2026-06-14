import type { NetEntity } from './net/SnapshotDecoder';
import type { BufferedSnapshot } from './state/ClientWorld';

/**
 * Interpolation lineaire entre deux snapshots, en TEMPS SERVEUR.
 *
 * On cherche les deux snapshots dont les `serverTime` encadrent `t` (l'horloge
 * de rendu) puis on lerp chaque entite par son ID. Comme la timeline est en
 * temps-serveur (uniforme), le facteur d'interpolation progresse a vitesse
 * constante -> mouvement fluide a 60 fps malgre des snapshots a 15 Hz.
 */
export function interpolate(snapshots: BufferedSnapshot[], t: number): NetEntity[] {
  const n = snapshots.length;
  if (n === 0) return [];
  if (n === 1) return [...snapshots[0].entities.values()];

  // En dehors du tampon : on tient l'extremite (rare avec un buffer suffisant).
  if (t <= snapshots[0].serverTime) return [...snapshots[0].entities.values()];
  const last = snapshots[n - 1];
  if (t >= last.serverTime) return [...last.entities.values()];

  // Recherche de l'intervalle encadrant t.
  let prev = snapshots[0];
  let next = snapshots[1];
  for (let i = 0; i < n - 1; i++) {
    if (snapshots[i].serverTime <= t && t <= snapshots[i + 1].serverTime) {
      prev = snapshots[i];
      next = snapshots[i + 1];
      break;
    }
  }

  const span = next.serverTime - prev.serverTime;
  const f = span > 0 ? (t - prev.serverTime) / span : 0;

  const out: NetEntity[] = [];
  for (const e of next.entities.values()) {
    const p = prev.entities.get(e.id);
    if (p) {
      out.push({
        id: e.id,
        ownerId: e.ownerId,
        type: e.type,
        x: p.x + (e.x - p.x) * f,
        y: p.y + (e.y - p.y) * f,
        radius: p.radius + (e.radius - p.radius) * f,
      });
    } else {
      out.push(e); // entite nouvelle : pas d'antecedent a interpoler
    }
  }
  return out;
}
