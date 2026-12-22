import { Cell, DX, DY, reflect, type Dir, type Level } from './types';

/** Käy läpi ruudut, joiden kautta ruudusta `from` suuntaan `dir` lähtevä nuoli
 *  kulkee laudan reunan yli. `visit` palauttaa false, kun kulku pysähtyy.
 *  Peilit ovat käännettäviä, joten reitti voi kiertää kehää vain palaamalla
 *  lähtöruutuunsa; siihen kulku katkaistaan. Palauttaa true, jos päästiin ulos. */
export function walk(
  w: number,
  h: number,
  cells: ArrayLike<number>,
  from: number,
  dir: Dir,
  visit: (cell: number) => boolean,
): boolean {
  let x = from % w;
  let y = (from - x) / w;
  let d = dir;
  for (;;) {
    x += DX[d];
    y += DY[d];
    if (x < 0 || y < 0 || x >= w || y >= h) return true;
    const c = y * w + x;
    if (!visit(c) || c === from) return false;
    d = reflect(cells[c], d);
  }
}

export type Probe =
  | { kind: 'free'; path: number[] }
  /** `path` = vapaat ruudut ennen estettä, `cell` = esteen ruutu,
   *  `by` = estävän nuolen id tai -1, jos este on seinä. */
  | { kind: 'blocked'; path: number[]; cell: number; by: number }
  | { kind: 'locked'; color: number };

/** Pelin tila yhdellä laudalla. */
export class Board {
  readonly occ: Int16Array;
  readonly alive: boolean[];
  remaining: number;
  /** Jäljellä olevien avainten määrä väreittäin. */
  private keys: number[] = [];

  constructor(readonly level: Level) {
    this.occ = new Int16Array(level.w * level.h).fill(-1);
    this.alive = level.arrows.map(() => true);
    this.remaining = level.arrows.length;
    for (const a of level.arrows) {
      for (const c of a.cells) this.occ[c] = a.id;
      if (a.key !== undefined) this.keys[a.key] = (this.keys[a.key] ?? 0) + 1;
    }
  }

  isLocked(id: number): boolean {
    const { lock } = this.level.arrows[id];
    return lock !== undefined && (this.keys[lock] ?? 0) > 0;
  }

  probe(id: number): Probe {
    const { w, h, cells, arrows } = this.level;
    const a = arrows[id];
    if (this.isLocked(id)) return { kind: 'locked', color: a.lock! };
    const path: number[] = [];
    let hit = -1;
    const out = walk(w, h, cells, a.cells[a.cells.length - 1], a.dir, (c) => {
      if (this.occ[c] >= 0 || cells[c] === Cell.Wall) {
        hit = c;
        return false;
      }
      path.push(c);
      return true;
    });
    if (out) return { kind: 'free', path };
    return { kind: 'blocked', path, cell: hit, by: this.occ[hit] };
  }

  isFree(id: number): boolean {
    return this.alive[id] && this.probe(id).kind === 'free';
  }

  freeArrows(): number[] {
    return this.level.arrows.filter((a) => this.isFree(a.id)).map((a) => a.id);
  }

  remove(id: number): void {
    if (!this.alive[id]) return;
    const a = this.level.arrows[id];
    this.alive[id] = false;
    this.remaining--;
    for (const c of a.cells) this.occ[c] = -1;
    if (a.key !== undefined) this.keys[a.key]--;
  }
}

export interface Solution {
  solvable: boolean;
  /** Poistojärjestys (vajaa, jos taso ei ratkea). */
  order: number[];
  /** Poistokierrokset: jokaisella poistetaan kaikki silloin vapaat. */
  waves: number[][];
}

/** Ahne ratkaisija. Poisto vain vapauttaa ruutuja ja lukkoja, joten ahneus
 *  tyhjentää laudan täsmälleen silloin, kun taso on ratkaistavissa. */
export function solve(level: Level): Solution {
  const b = new Board(level);
  const order: number[] = [];
  const waves: number[][] = [];
  while (b.remaining > 0) {
    const free = b.freeArrows();
    if (free.length === 0) return { solvable: false, order, waves };
    for (const id of free) b.remove(id);
    order.push(...free);
    waves.push(free);
  }
  return { solvable: true, order, waves };
}

/** Rakenteen tarkistus: palauttaa löydetyt virheet. */
export function validate(level: Level): string[] {
  const { w, h, cells, arrows } = level;
  const errs: string[] = [];
  const seen = new Set<number>();
  arrows.forEach((a, i) => {
    if (a.id !== i) errs.push(`id ${a.id} != ${i}`);
    if (a.cells.length < 2) errs.push(`nuoli ${i} liian lyhyt`);
    a.cells.forEach((c, k) => {
      if (c < 0 || c >= w * h || cells[c] !== Cell.Open) errs.push(`nuoli ${i}: kelvoton ruutu ${c}`);
      if (seen.has(c)) errs.push(`ruutu ${c} kahdesti`);
      seen.add(c);
      if (k > 0) {
        const p = a.cells[k - 1];
        const dx = (c % w) - (p % w);
        const dy = Math.floor(c / w) - Math.floor(p / w);
        if (Math.abs(dx) + Math.abs(dy) !== 1) errs.push(`nuoli ${i} katkeaa`);
        if (k === a.cells.length - 1 && (dx !== DX[a.dir] || dy !== DY[a.dir]))
          errs.push(`nuolen ${i} kärki osoittaa väärin`);
      }
    });
    const own = new Set(a.cells);
    const visited = new Set<number>();
    walk(w, h, cells, a.cells[a.cells.length - 1], a.dir, (c) => {
      if (own.has(c)) errs.push(`nuoli ${i} estää itseään`);
      if (cells[c] === Cell.Wall) errs.push(`nuoli ${i} osoittaa seinään`);
      if (visited.has(c)) errs.push(`nuolen ${i} reitti risteää itsensä kanssa`);
      visited.add(c);
      return !own.has(c) && cells[c] !== Cell.Wall;
    });
    if (a.lock !== undefined && !arrows.some((k) => k.key === a.lock)) errs.push(`lukolta ${i} puuttuu avain`);
  });
  return errs;
}
