import { Cell, DX, DY, isMirror, reflect, type Arrow, type Dir, type Level } from './types';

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

/** Nuolen kiinteä rata: runko hännästä kärkeen ja reitti ulos laudalta.
 *  Nuoli on aina radan yhtenäinen pätkä, joten sen koko tila on yksi luku. */
export function track(level: Level, a: Arrow): number[] {
  const t = [...a.cells];
  walk(level.w, level.h, level.cells, a.cells[a.cells.length - 1], a.dir, (c) => {
    if (level.cells[c] === Cell.Wall) return false;
    t.push(c);
    return true;
  });
  return t;
}

export type Probe =
  /** Reitti on auki ulos asti. */
  | { kind: 'exit'; steps: number }
  /** Liukuu `steps` ruutua ja jää esteeseen (0 = ei liiku). `by` = estävä nuoli. */
  | { kind: 'slide'; steps: number; by: number; cell: number }
  | { kind: 'locked'; color: number };

export const GONE = -1;

/** Pelin tila yhdellä laudalla. */
export class Board {
  readonly occ: Int16Array;
  readonly tracks: number[][];
  /** Montako ruutua nuoli on edennyt radallaan; GONE = poistunut. */
  readonly off: number[];
  remaining: number;
  /** Jäljellä olevien avainten määrä väreittäin. */
  private keys: number[] = [];

  constructor(readonly level: Level) {
    this.occ = new Int16Array(level.w * level.h).fill(-1);
    this.tracks = level.arrows.map((a) => track(level, a));
    this.off = level.arrows.map(() => 0);
    this.remaining = level.arrows.length;
    for (const a of level.arrows) {
      for (const c of a.cells) this.occ[c] = a.id;
      if (a.key !== undefined) this.keys[a.key] = (this.keys[a.key] ?? 0) + 1;
    }
  }

  alive(id: number): boolean {
    return this.off[id] !== GONE;
  }

  /** Nuolen ruudut nyt, hännästä kärkeen. */
  cellsOf(id: number): number[] {
    const o = this.off[id];
    return o === GONE ? [] : this.tracks[id].slice(o, o + this.level.arrows[id].cells.length);
  }

  isLocked(id: number): boolean {
    const { lock } = this.level.arrows[id];
    return lock !== undefined && (this.keys[lock] ?? 0) > 0;
  }

  /** Vapaat ruudut kärjen edessä, tai -1, jos reitti on auki ulos asti. */
  private gap(id: number): number {
    const t = this.tracks[id];
    const head = this.off[id] + this.level.arrows[id].cells.length;
    let k = head;
    while (k < t.length && this.occ[t[k]] < 0) k++;
    return k === t.length ? -1 : k - head;
  }

  canExit(id: number): boolean {
    return this.alive(id) && !this.isLocked(id) && this.gap(id) < 0;
  }

  /** Muuttaako napautus mitään? */
  canMove(id: number): boolean {
    return this.alive(id) && !this.isLocked(id) && this.gap(id) !== 0;
  }

  probe(id: number): Probe {
    if (this.isLocked(id)) return { kind: 'locked', color: this.level.arrows[id].lock! };
    const t = this.tracks[id];
    const head = this.off[id] + this.level.arrows[id].cells.length;
    const g = this.gap(id);
    if (g < 0) return { kind: 'exit', steps: t.length - head };
    const cell = t[head + g];
    return { kind: 'slide', steps: g, cell, by: this.occ[cell] };
  }

  /** Asettaa nuolen kohtaan `o` radallaan (tai GONE). Toimii myös perumiseen. */
  place(id: number, o: number): void {
    const a = this.level.arrows[id];
    const t = this.tracks[id];
    const old = this.off[id];
    if (old === o) return;
    const len = a.cells.length;
    if (old !== GONE) for (let k = 0; k < len; k++) this.occ[t[old + k]] = -1;
    if (o !== GONE) for (let k = 0; k < len; k++) this.occ[t[o + k]] = id;
    this.off[id] = o;
    const change = (o === GONE ? -1 : 0) + (old === GONE ? 1 : 0);
    this.remaining += change;
    if (a.key !== undefined) this.keys[a.key] += change;
  }

  /** Tekee siirron. Palauttaa false, jos nuoli ei liiku. */
  move(id: number): boolean {
    if (!this.canMove(id)) return false;
    const g = this.gap(id);
    this.place(id, g < 0 ? GONE : this.off[id] + g);
    return true;
  }

  moves(): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.off.length; i++) if (this.canMove(i)) out.push(i);
    return out;
  }

  exits(): number[] {
    return this.moves().filter((i) => this.canExit(i));
  }

  /** Nuolia on jäljellä, mutta mikään ei liiku. */
  get stuck(): boolean {
    return this.remaining > 0 && this.moves().length === 0;
  }
}

/** Poistaa kaikki vapaat nuolet, kunnes vapaita ei ole. */
export function sweep(b: Board, log?: number[]): void {
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < b.off.length; i++)
      if (b.canExit(i)) {
        b.place(i, GONE);
        log?.push(i);
        again = true;
      }
  }
}

/**
 * Etsii siirtosarjan, joka tyhjentää laudan nykytilasta, tai palauttaa null.
 * Syvyyshaku: vapaat pois ensin, sitten kokeillaan liu'utuksia. Jos se ei
 * riitä, toinen kierros kokeilee myös vapaan nuolen säästämistä pysäyttimeksi.
 * Haku on rajattu tiloina, joten tulos on deterministinen.
 */
export function solveFrom(b: Board, budget = 3000): number[] | null {
  for (const eager of [true, false]) {
    const seen = new Set<string>();
    const path: number[] = [];
    let nodes = 0;
    const visit = (): boolean => {
      const mark = path.length;
      const before = eager ? [...b.off] : null;
      if (eager) sweep(b, path);
      if (b.remaining === 0) return true;
      const key = b.off.join();
      if (nodes < budget && !seen.has(key)) {
        seen.add(key);
        nodes++;
        for (const id of b.moves()) {
          const old = b.off[id];
          b.move(id);
          path.push(id);
          if (visit()) return true;
          path.pop();
          b.place(id, old);
        }
      }
      if (before) while (path.length > mark) {
        const id = path.pop()!;
        b.place(id, before[id]);
      }
      return false;
    };
    const start = [...b.off];
    const ok = visit();
    start.forEach((o, i) => b.place(i, o));
    if (ok) return path;
    if (nodes >= budget) continue;
  }
  return null;
}

/** Tarkistaa siirtosarjan pelaamalla sen alusta loppuun. */
export function replays(level: Level, moves: number[]): boolean {
  const b = new Board(level);
  return moves.every((id) => b.move(id)) && b.remaining === 0;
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
    const t = track(level, a);
    if (new Set(t).size !== t.length) errs.push(`nuoli ${i} estää itseään`);
    if (!walk(w, h, cells, a.cells[a.cells.length - 1], a.dir, (c) => cells[c] !== Cell.Wall))
      errs.push(`nuoli ${i} osoittaa seinään`);
    if (a.lock !== undefined && !arrows.some((k) => k.key === a.lock)) errs.push(`lukolta ${i} puuttuu avain`);
  });
  return errs;
}

/** Nuolet, joiden rata kulkee kääntölaatan kautta. */
export const mirrorUsers = (level: Level): number[] =>
  level.arrows.filter((a) => track(level, a).some((c) => isMirror(level.cells[c]))).map((a) => a.id);
