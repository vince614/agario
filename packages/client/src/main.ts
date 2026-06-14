import { MAP_SIZE } from '@agario/shared';
import { INPUT_SEND_MS, PING_INTERVAL_MS } from './config';
import { Input } from './Input';
import { NetworkManager } from './net/NetworkManager';
import { Camera } from './render/Camera';
import { Renderer } from './render/Renderer';
import { ClientWorld } from './state/ClientWorld';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const menu = document.getElementById('menu') as HTMLDivElement;
const nickInput = document.getElementById('nick') as HTMLInputElement;
const playBtn = document.getElementById('play') as HTMLButtonElement;
const pause = document.getElementById('pause') as HTMLDivElement;
const resumeBtn = document.getElementById('resume') as HTMLButtonElement;
const quitBtn = document.getElementById('quit') as HTMLButtonElement;

function resize(): void {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const world = new ClientWorld();
const camera = new Camera();
const renderer = new Renderer(ctx, world);

let inGame = false;
let paused = false;

const net = new NetworkManager(
  world,
  () => {
    // welcome -> on cache le menu et on entre en jeu
    menu.classList.add('hidden');
    inGame = true;
  },
  () => showMenu(), // death/close -> retour menu
);

const input = new Input(
  canvas,
  () => {
    if (!paused) net.sendSplit();
  },
  () => {
    if (!paused) net.sendEject();
  },
);

function showMenu(): void {
  inGame = false;
  paused = false;
  pause.classList.add('hidden');
  menu.classList.remove('hidden');
  world.reset();
  playBtn.disabled = false;
}

function play(): void {
  const nick = nickInput.value.trim() || 'Anon';
  playBtn.disabled = true;
  world.reset();
  camera.reset(); // recadrage instantane au spawn
  net.connect(nick);
}

function setPaused(p: boolean): void {
  paused = p;
  pause.classList.toggle('hidden', !p);
}

playBtn.addEventListener('click', play);
nickInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') play();
});
nickInput.focus();

resumeBtn.addEventListener('click', () => setPaused(false));
quitBtn.addEventListener('click', () => {
  net.disconnect();
  showMenu();
});

// Echap : ouvre/ferme le menu de pause (uniquement en jeu).
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && inGame) {
    e.preventDefault();
    setPaused(!paused);
  }
});

// --- Envoi periodique des inputs (decouple du rendu) ------------------------
setInterval(() => {
  if (!inGame) return;
  if (paused) {
    // En pause : on vise son propre centre pour rester immobile.
    net.sendInput(clamp(camera.x, 0, MAP_SIZE), clamp(camera.y, 0, MAP_SIZE));
    return;
  }
  const wx = camera.screenToWorldX(input.mouseX, canvas.width);
  const wy = camera.screenToWorldY(input.mouseY, canvas.height);
  net.sendInput(clamp(wx, 0, MAP_SIZE), clamp(wy, 0, MAP_SIZE));
}, INPUT_SEND_MS);

setInterval(() => net.sendPing(), PING_INTERVAL_MS);

// --- Boucle de rendu (requestAnimationFrame, ~60 fps) -----------------------
let lastNow = performance.now();
function frame(): void {
  const now = performance.now();
  const dtMs = now - lastNow;
  lastNow = now;

  world.advanceClock(dtMs);
  const state = world.getRenderState();
  camera.update(state.myCells, canvas.height, dtMs);
  renderer.draw(state, camera, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
