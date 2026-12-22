import './style.css';
import { makeLevel } from './core/levels';
import { GameView } from './game/view';
import { palette } from './theme';

// Vaiheen 1 kuori: pelkkä lauta ja seuraava taso.
const app = document.getElementById('app')!;
app.innerHTML = `<canvas></canvas><header><b></b><span></span></header><footer><button hidden>Seuraava</button></footer>`;
const q = <T extends HTMLElement>(s: string) => app.querySelector<T>(s)!;
const next = q<HTMLButtonElement>('button');
let n = Number(localStorage.getItem('nuolipako-dev') ?? 1);
const view = new GameView(
  q<HTMLCanvasElement>('canvas'),
  {
    onRemove: (_, left) => (q('span').textContent = String(left)),
    onBlocked: () => {},
    onLocked: () => {},
    onCleared: () => (next.hidden = false),
  },
  () => ({ top: 70, bottom: 110 }),
);
const start = () => {
  localStorage.setItem('nuolipako-dev', String(n));
  next.hidden = true;
  q('b').textContent = `Taso ${n}`;
  view.setPalette(palette(Math.floor((n - 1) / 10), matchMedia('(prefers-color-scheme: dark)').matches));
  const level = makeLevel(n);
  q('span').textContent = String(level.arrows.length);
  view.load(level);
};
next.onclick = () => {
  n++;
  start();
};
start();
