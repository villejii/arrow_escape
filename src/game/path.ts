import { DX, DY, reflect, type Dir, type Level } from '../core/types';

/** Pyöristetty murtoviiva, josta voi piirtää osan kaarenpituuden mukaan.
 *  Liukuva nuoli on ikkuna [s, s + pituus] tällä polulla. */
export class SmoothPath {
  readonly xs: number[] = [];
  readonly ys: number[] = [];
  readonly cum: number[] = [];
  readonly length: number;

  constructor(px: number[], py: number[], r = 0.36, steps = 7) {
    const n = px.length;
    const add = (x: number, y: number) => {
      const k = this.xs.length;
      if (k > 0) {
        const d = Math.hypot(x - this.xs[k - 1], y - this.ys[k - 1]);
        if (d < 1e-6) return;
        this.cum.push(this.cum[k - 1] + d);
      } else this.cum.push(0);
      this.xs.push(x);
      this.ys.push(y);
    };
    add(px[0], py[0]);
    for (let i = 1; i < n - 1; i++) {
      const ax = Math.sign(px[i] - px[i - 1]);
      const ay = Math.sign(py[i] - py[i - 1]);
      const bx = Math.sign(px[i + 1] - px[i]);
      const by = Math.sign(py[i + 1] - py[i]);
      if (ax === bx && ay === by) continue;
      const cx = px[i] - ax * r + bx * r;
      const cy = py[i] - ay * r + by * r;
      for (let k = 0; k <= steps; k++) {
        const t = (k / steps) * (Math.PI / 2);
        add(cx - bx * r * Math.cos(t) + ax * r * Math.sin(t), cy - by * r * Math.cos(t) + ay * r * Math.sin(t));
      }
    }
    add(px[n - 1], py[n - 1]);
    this.length = this.cum[this.cum.length - 1];
  }

  private seg(s: number): number {
    let lo = 0;
    let hi = this.cum.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  at(s: number): { x: number; y: number; a: number } {
    const i = this.seg(s);
    const t = (s - this.cum[i]) / (this.cum[i + 1] - this.cum[i]);
    const dx = this.xs[i + 1] - this.xs[i];
    const dy = this.ys[i + 1] - this.ys[i];
    return { x: this.xs[i] + dx * t, y: this.ys[i] + dy * t, a: Math.atan2(dy, dx) };
  }

  /** Lisää polun osan [a, b] annettuun piirtokohteeseen. */
  trace(p: Path2D, a: number, b: number): void {
    const s = this.at(Math.max(0, a));
    p.moveTo(s.x, s.y);
    for (let i = this.seg(Math.max(0, a)) + 1; i < this.cum.length && this.cum[i] < b; i++) p.lineTo(this.xs[i], this.ys[i]);
    const e = this.at(Math.min(this.length, b));
    p.lineTo(e.x, e.y);
  }
}

/** Nuolen runko ja sen jatke: poistumisreitti sekä `extra` ruutua sen yli. */
export function arrowPath(level: Level, id: number, exit: number[] = [], extra = 0): SmoothPath {
  const { w, cells, arrows } = level;
  const a = arrows[id];
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (c: number) => {
    xs.push((c % w) + 0.5);
    ys.push(Math.floor(c / w) + 0.5);
  };
  a.cells.forEach(add);
  let d: Dir = a.dir;
  for (const c of exit) {
    add(c);
    d = reflect(cells[c], d);
  }
  if (extra > 0) {
    xs.push(xs[xs.length - 1] + DX[d] * extra);
    ys.push(ys[ys.length - 1] + DY[d] * extra);
  }
  return new SmoothPath(xs, ys);
}
