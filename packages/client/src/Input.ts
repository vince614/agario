/**
 * Capteur d'input pur : memorise la position souris (en pixels ecran) et relaie
 * les touches Espace (split) / W (eject). La conversion en coordonnees monde se
 * fait dans main.ts via la camera, juste avant l'envoi reseau.
 */
export class Input {
  mouseX = 0;
  mouseY = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onSplit: () => void,
    onEject: () => void,
  ) {
    this.mouseX = canvas.width / 2;
    this.mouseY = canvas.height / 2;

    canvas.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Space') {
        e.preventDefault();
        onSplit();
      } else if (e.code === 'KeyW') {
        onEject();
      }
    });
  }
}
