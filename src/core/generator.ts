import { Board, solveFrom, sweep, walk } from './board';
import { Rng } from './rng';
import { Cell, DX, DY, isMirror, type Arrow, type Dir, type Level } from './types';

export interface GenParams {
  w: number;
  h: number;
  /** Pohja (muoto ja seinät). Oletuksena kokonaan avoin suorakulmio. */
  makeCells?: (rng: Rng, w: number, h: number) => number[];
  /** Tavoiteltu täyttöaste. Tyhjä tila on liikkumavaraa. */
  fill: number;
  lenMin: number;
  lenMax: number;
  /** Mutkaisuus 0–1. */
  turn: number;
  /** Lukkovärien määrä (yksi avain ja yksi lukko väriä kohti). */
  locks?: number;
  mirrors?: number;
  /** Sallittu läpäisyosuus umpimähkään pelaavalle, ks. `luck`. */
  luck: [number, number];
  /** Montako jäävää liukua ratkaisussa on vähintään. */
  slides: number;
  /** Suurin osuus nuolista, jotka saa pois ennen ensimmäistä jäävää liukua. */
  open: number;
}

export interface Report {
  /** Siirtosarja, joka ratkaisee tason. */
  solution: number[];
  slides: number;
  open: number;
  luck: number;
}

/** Arpoo laudan. Kärjet saavat osoittaa toisiaan kohti, joten solmuja syntyy;
 *  ratkaistavuus selvitetään vasta haulla. */
export function scatter(rng: Rng, p: GenParams): Level | null {
  const { w, h } = p;
  const n = w * h;
  const cells = p.makeCells ? p.makeCells(rng, w, h) : new Array<number>(n).fill(Cell.Open);
  if (p.mirrors) addMirrors(rng, w, h, cells, p.mirrors);
  const taken = new Uint8Array(n);
  let open = 0;
  for (let i = 0; i < n; i++) {
    if (cells[i] === Cell.Open) open++;
    else taken[i] = 1;
  }
  const step = (c: number, d: number): number => {
    const x = (c % w) + DX[d];
    const y = Math.floor(c / w) + DY[d];
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const arrows: Arrow[] = [];
  let used = 0;
  for (let fail = 0; used < open * p.fill && fail < 90; ) {
    const head = rng.int(0, n - 1);
    const dir = rng.int(0, 3) as Dir;
    const neck = step(head, (dir + 2) & 3);
    if (taken[head] || neck < 0 || taken[neck]) {
      fail++;
      continue;
    }
    // Runko ei saa osua omalle radalle, eikä rata seinään tai itseensä.
    const ray = new Set<number>();
    const clear = walk(w, h, cells, head, dir, (c) => {
      if (cells[c] === Cell.Wall || ray.has(c) || c === neck || c === head) return false;
      ray.add(c);
      return true;
    });
    if (!clear) {
      fail++;
      continue;
    }
    const body = [head, neck];
    const target = rng.int(p.lenMin, p.lenMax);
    let d = (dir + 2) & 3;
    let cur = neck;
    while (body.length < target) {
      const opts: number[] = [];
      const ws: number[] = [];
      for (let k = 0; k < 4; k++) {
        const m = step(cur, k);
        if (m < 0 || taken[m] || ray.has(m) || body.includes(m)) continue;
        opts.push(k);
        ws.push(k === d ? 1.02 - p.turn : 0.02 + p.turn * 0.5);
      }
      if (opts.length === 0) break;
      d = opts[rng.weighted(ws)];
      cur = step(cur, d);
      body.push(cur);
    }
    // Tyngät kelpaavat vasta, kun pitemmille ei enää löydy tilaa.
    if (body.length < p.lenMin && fail < 55) {
      fail++;
      continue;
    }
    for (const c of body) taken[c] = 1;
    used += body.length;
    arrows.push({ id: arrows.length, cells: body.reverse(), dir });
  }
  if (arrows.length < 3 + 2 * (p.locks ?? 0)) return null;
  for (let color = 0; color < (p.locks ?? 0); color++)
    for (const role of ['key', 'lock'] as const) {
      let a: Arrow;
      do a = rng.pick(arrows);
      while (a.key !== undefined || a.lock !== undefined);
      a[role] = color;
    }
  const level = { w, h, cells, arrows };
  if (p.mirrors && !new Board(level).tracks.some((t) => t.some((c) => isMirror(cells[c])))) return null;
  return level;
}

function addMirrors(rng: Rng, w: number, h: number, cells: number[], count: number): void {
  const placed: number[] = [];
  for (let t = 0; t < count * 20 && placed.length < count; t++) {
    const c = rng.int(1, h - 2) * w + rng.int(1, w - 2);
    const near = placed.some((q) => Math.abs((q % w) - (c % w)) + Math.abs(Math.floor(q / w) - Math.floor(c / w)) < 3);
    if (near || cells[c] !== Cell.Open) continue;
    cells[c] = rng.next() < 0.5 ? Cell.Slash : Cell.Backslash;
    placed.push(c);
  }
}

/** Kuinka usein taso ratkeaa miettimättä: simuloitu pelaaja poistaa aina
 *  vapaat nuolet ja liu'uttaa muuten satunnaista. 1 = pelkkää naksuttelua. */
export function luck(level: Level, rng: Rng, games = 40): number {
  const b = new Board(level);
  let wins = 0;
  for (let g = 0; g < games; g++) {
    for (;;) {
      sweep(b);
      const m = b.moves();
      if (m.length === 0) break;
      b.move(rng.pick(m));
    }
    if (b.remaining === 0) wins++;
    for (let i = 0; i < b.off.length; i++) b.place(i, 0);
  }
  return wins / games;
}

/** Tutkii tason; null, jos ratkaisua ei löydy. */
export function analyse(level: Level, rng: Rng, budget = 400, games = 40): Report | null {
  const b = new Board(level);
  const first: number[] = [];
  sweep(b, first);
  const blocked = b.remaining > 0 && b.moves().length === 0;
  for (let i = 0; i < b.off.length; i++) b.place(i, 0);
  if (blocked) return null;
  const solution = solveFrom(b, budget);
  if (!solution) return null;
  return {
    solution,
    slides: solution.length - level.arrows.length,
    open: first.length / level.arrows.length,
    luck: luck(level, rng, games),
  };
}

/** Yritys numero `t` siemenestä: taso, jos se täyttää vaatimukset. */
export function attempt(seed: number, t: number, p: GenParams): Level | null {
  const rng = new Rng((seed + Math.imul(t, 0x9e3779b1)) >>> 0);
  const level = scatter(rng, p);
  if (!level) return null;
  const b = new Board(level);
  // Halvat hylkäykset ensin.
  const first: number[] = [];
  sweep(b, first);
  if (first.length > p.open * level.arrows.length) return null;
  const r = analyse(level, rng);
  if (!r || r.slides < p.slides || r.luck < p.luck[0] || r.luck > p.luck[1]) return null;
  return level;
}

/** Ensimmäinen kelpaava yritys. `from` = valmiiksi etsitty yritys (attempts.ts). */
export function generate(seed: number, p: GenParams, from = 0): { level: Level; t: number } {
  for (let t = from; t < from + 400000; t++) {
    const level = attempt(seed, t, p);
    if (level) return { level, t };
  }
  throw new Error(`Tason generointi epäonnistui (siemen ${seed})`);
}
