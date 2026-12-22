import { DX, DY, reflect, type Dir, type Level } from '../core/types';

const R = 0.36; // mutkan pyöristyssäde ruutuina
const STEPS = 7;

/** Nuolen koko rata pyöristettynä viivana. Nuolen paikka annetaan ruutuina
 *  radan alusta; `at`-kaarenpituudet hoitavat mutkien lyhenemän. */
export class TrackPath {
  private xs: number[] = [];
  private ys: number[] = [];
  private cum: number[] = [];
  /** Kaarenpituus kunkin radan ruudun kohdalla. */
  private mark: number[] = [];

  constructor(level: Level, track: number[], len: number, dir: Dir) {
    const { w, cells } = level;
    const px = track.map((c) => (c % w) + 0.5);
    const py = track.map((c) => Math.floor(c / w) + 0.5);
    // Suunta radan lopussa: rata jatkuu suorana ulos ruudulta.
    let d = dir;
    for (let i = len; i < track.length; i++) d = reflect(cells[track[i]], d);
    const n = px.length;
    px.push(px[n - 1] + DX[d] * 60);
    py.push(py[n - 1] + DY[d] * 60);

    this.add(px[0], py[0]);
    this.mark.push(0);
    for (let i = 1; i < n; i++) {
      const ax = Math.sign(px[i] - px[i - 1]);
      const ay = Math.sign(py[i] - py[i - 1]);
      const bx = Math.sign(px[i + 1] - px[i]);
      const by = Math.sign(py[i + 1] - py[i]);
      if (ax === bx && ay === by) this.add(px[i], py[i]);
      else {
        const cx = px[i] - ax * R + bx * R;
        const cy = py[i] - ay * R + by * R;
        for (let k = 0; k <= STEPS; k++) {
          const t = (k / STEPS) * (Math.PI / 2);
          this.add(cx - bx * R * Math.cos(t) + ax * R * Math.sin(t), cy - by * R * Math.cos(t) + ay * R * Math.sin(t));
        }
      }
      this.mark.push(this.cum[this.cum.length - 1]);
    }
    this.add(px[n], py[n]);
  }

  private add(x: number, y: number) {
    const k = this.xs.length;
    this.cum.push(k ? this.cum[k - 1] + Math.hypot(x - this.xs[k - 1], y - this.ys[k - 1]) : 0);
    this.xs.push(x);
    this.ys.push(y);
  }

  /** Ruutukohta (voi olla murtoluku tai radan ulkopuolella) kaarenpituudeksi. */
  s(cell: number): number {
    const last = this.mark.length - 1;
    if (cell <= 0) return 0;
    if (cell >= last) return Math.min(this.cum[this.cum.length - 1] - 0.01, this.mark[last] + cell - last);
    const i = Math.floor(cell);
    return this.mark[i] + (this.mark[i + 1] - this.mark[i]) * (cell - i);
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

  /** Lisää radan osan [a, b] (kaarenpituuksina) piirtokohteeseen. */
  trace(p: Path2D, a: number, b: number): void {
    const s = this.at(a);
    p.moveTo(s.x, s.y);
    for (let i = this.seg(a) + 1; i < this.cum.length && this.cum[i] < b; i++) p.lineTo(this.xs[i], this.ys[i]);
    const e = this.at(b);
    p.lineTo(e.x, e.y);
  }
}
