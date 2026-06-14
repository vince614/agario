/** URL du serveur de jeu. En dev, le serveur ws ecoute sur 8080. */
export const WS_URL = `ws://${location.hostname}:8085`;

/**
 * Retard de rendu (ms), exprime en temps-serveur. On rejoue l'etat ~RENDER_DELAY
 * ms dans le passe pour toujours disposer de deux snapshots encadrant l'instant
 * rendu -> interpolation fluide. Doit depasser l'ecart max entre deux snapshots
 * (jusqu'a ~100 ms = 2 ticks de simu) pour eviter tout figement.
 */
export const RENDER_DELAY = 120;

/** Frequence d'envoi des inputs au serveur (ms). */
export const INPUT_SEND_MS = 50;
export const PING_INTERVAL_MS = 1000;
