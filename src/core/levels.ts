import { ATTEMPTS, DAILY_ATTEMPTS } from './attempts';
import { generate, type GenParams } from './generator';
import { hashSeed, Rng } from './rng';
import { addWalls, shapedCells, SHAPE_NAMES } from './shapes';
import { Cell, isMirror, type Dir, type Level } from './types';

/** Kasvata, jos generaattorin muutos muuttaa tasoja, ja aja `npm run levels`:
 *  keskeneräinen lauta hylätään silloin tallennuksesta. */
export const GEN_VERSION = 3;

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

/** Vaikeuden sahalaita kymmenikön sisällä; kymmenes on iso lauta. */
const SAW = [0.1, 0.4, 0.65, 0.3, 0.55, 0.85, 0.35, 0.65, 1, 0.5];

export const isBig = (n: number) => n % 10 === 0;

/** Tasot, joilla uusi asia tulee vastaan ensi kerran. */
export const INTRO: Record<number, 'slide' | 'stuck' | 'peek' | 'shape' | 'wall' | 'lock' | 'mirror'> = {
  2: 'slide', 3: 'stuck', 5: 'peek', 31: 'shape', 33: 'wall', 61: 'lock', 101: 'mirror',
};

export interface Elements {
  shape: boolean;
  /** Seiniä prosentteina ruuduista. */
  walls: number;
  locks: number;
  mirrors: number;
}

/** Mitä elementtejä tasolla on. Esittelytasolla vain uusi asia. */
export function elementsOf(n: number): Elements {
  const e: Elements = { shape: false, walls: 0, locks: 0, mirrors: 0 };
  switch (INTRO[n]) {
    case 'shape': return { ...e, shape: true };
    case 'wall': return { ...e, walls: 3 };
    case 'lock': return { ...e, locks: 1 };
    case 'mirror': return { ...e, mirrors: 2 };
  }
  if (n < 31) return e;
  if (n === 32) return { ...e, shape: true };
  const k = n % 10;
  if (n <= 60) return { ...e, shape: k !== 3 && k !== 6 && k !== 9, walls: k === 4 || k === 7 || k === 2 ? 0 : 2.5 };
  e.shape = k === 2 || k === 5 || k === 8 || (k === 0 && n % 20 === 0);
  e.walls = k === 3 || k === 6 || k === 9 ? 2 : 0;
  if (n <= 100) {
    e.locks = k === 4 ? 0 : n < 75 ? 1 : 2;
    return e;
  }
  // 101+: kääntölaatat pääosassa, lukkoja joka toisella tasolla.
  e.mirrors = 2 + (k % 3) + (n > 160 ? 1 : 0) + (isBig(n) ? 2 : 0);
  e.locks = n > 104 && k % 2 === 0 ? (n > 160 ? 2 : 1) : 0;
  return e;
}

function baseParams(n: number): GenParams {
  // Opetus: 1 = ulos liukuminen, 2 = nuoli jää esteeseen ja se avaa solmun,
  // 3 = ensimmäinen lauta, jolla voi jäädä jumiin.
  if (n === 1) return { w: 5, h: 6, fill: 0.6, lenMin: 2, lenMax: 4, turn: 0.2, luck: [1, 1], slides: 0, open: 1 };
  if (n === 2) return { w: 5, h: 6, fill: 0.6, lenMin: 2, lenMax: 4, turn: 0.2, luck: [1, 1], slides: 1, open: 0.5 };
  if (n === 3) return { w: 5, h: 6, fill: 0.65, lenMin: 2, lenMax: 4, turn: 0.3, luck: [0.3, 0.75], slides: 1, open: 0.5 };
  if (n < 10)
    return {
      w: n < 6 ? 5 : 6, h: n < 6 ? 7 : 8, fill: 0.7, lenMin: 2, lenMax: 5, turn: 0.35,
      luck: n === 5 || n === 8 ? [0.5, 0.8] : [0.3, 0.6], slides: 1 + (n > 5 ? 1 : 0), open: 0.45,
    };
  if (INTRO[n]) return { w: 7, h: 8, fill: 0.68, lenMin: 2, lenMax: 5, turn: 0.3, luck: [0.5, 0.9], slides: 1, open: 0.5 };
  const g = n <= 30 ? lerp(0, 0.35, (n - 11) / 19) : n <= 100 ? lerp(0.35, 0.8, (n - 31) / 69) : lerp(0.8, 1, (n - 101) / 150);
  const saw = SAW[(n - 1) % 10];
  // Umpimähkäisen läpäisyosuuden yläraja laskee, kun vaikeus nousee.
  const top = lerp(0.6, 0.2, g * 0.45 + saw * 0.55);
  const luck: [number, number] = [Math.max(0.02, top - 0.3), top];
  if (isBig(n)) {
    const w = Math.round(lerp(8, 11, g));
    return { w, h: Math.round(w * 1.35), fill: 0.74, lenMin: 3, lenMax: 9, turn: 0.4, luck, slides: 3, open: 0.45 };
  }
  const w = Math.round(lerp(6, 9, g) + saw);
  return {
    w, h: Math.round(w * 1.3), fill: 0.74, lenMin: w < 8 ? 2 : 3, lenMax: Math.round(lerp(5, 8, g)),
    turn: lerp(0.3, 0.45, g), luck, slides: saw > 0.5 ? 3 : 2, open: 0.4,
  };
}

export function levelParams(n: number): GenParams {
  const p = baseParams(n);
  const e = elementsOf(n);
  // Peräkkäiset muototasot käyvät muodot läpi vuorotellen.
  const shape = n === 31 ? 'rengas' : e.shape ? SHAPE_NAMES[(n * 3 + Math.floor(n / 10)) % SHAPE_NAMES.length] : undefined;
  if (shape || e.walls)
    p.makeCells = (rng, w, h) => {
      const cells = shapedCells(w, h, shape);
      if (e.walls) addWalls(rng, w, h, cells, Math.max(2, Math.round((w * h * e.walls) / 100)));
      return cells;
    };
  if (shape) {
    p.w++;
    p.h++;
  }
  if (e.locks) p.locks = e.locks;
  if (e.mirrors) p.mirrors = e.mirrors;
  return p;
}

export const levelSeed = (n: number) => hashSeed(`nuolipako:${n}`);

/** Taulukoiduista tasoista kierrätettävä osa: viimeiset 900 (kaikki elementit). */
const POOL = 900;

export function makeLevel(n: number): Level {
  const last = ATTEMPTS.length;
  if (last < POOL || n <= last) return generate(levelSeed(n), levelParams(n), ATTEMPTS[n - 1]).level;
  // Taulukon jälkeen samat vaikeat laudat palaavat peilattuina. Kymmenluvut
  // osuvat kohdalleen, koska POOL on kymmenellä jaollinen.
  const k = n - last - 1;
  return flip(makeLevel(last - POOL + 1 + (k % POOL)), 1 + (Math.floor(k / POOL) % 3));
}

/** Peilaa laudan: bitti 1 = vaakasuunnassa, bitti 2 = pystysuunnassa.
 *  Peilaus säilyttää ratkaisun ja vaikeuden. */
export function flip(l: Level, how: number): Level {
  const fx = (how & 1) !== 0;
  const fy = (how & 2) !== 0;
  const at = (c: number) => {
    const x = c % l.w;
    const y = Math.floor(c / l.w);
    return (fy ? l.h - 1 - y : y) * l.w + (fx ? l.w - 1 - x : x);
  };
  const cells = new Array<number>(l.cells.length);
  l.cells.forEach((c, i) => {
    const turned = fx !== fy && isMirror(c);
    cells[at(i)] = turned ? (c === Cell.Slash ? Cell.Backslash : Cell.Slash) : c;
  });
  const arrows = l.arrows.map((a) => {
    const sideways = a.dir % 2 === 1;
    return { ...a, cells: a.cells.map(at), dir: ((sideways ? fx : fy) ? (a.dir + 2) % 4 : a.dir) as Dir };
  });
  return { w: l.w, h: l.h, cells, arrows };
}

/** Päivän pulmat on etsitty valmiiksi näin monelle päivälle alkaen 1.12.2026;
 *  sen jälkeen (ja sitä ennen) kierto jatkuu peilattuna. */
export const DAYS = 800;

export function dailyIndex(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 1)) / 86400000);
}

export const dailySeed = (day: number) => hashSeed(`nuolipako:paiva:${day}`);

/** Päivän pulma: keskikokoinen, ei vaadi elementtejä, joita aloittelija ei
 *  ole vielä nähnyt (muoto ja seinät selittävät itsensä). */
export function dailyParams(day: number): GenParams {
  const r = new Rng(dailySeed(day));
  const shape = r.next() < 0.6 ? r.pick(SHAPE_NAMES) : undefined;
  const walls = !shape && r.next() < 0.5;
  const w = r.int(7, 8) + (shape ? 1 : 0);
  return {
    w, h: Math.round(w * 1.3), fill: 0.74, lenMin: 2, lenMax: 7, turn: 0.4, luck: [0.1, 0.4], slides: 2, open: 0.4,
    makeCells: (rng, bw, bh) => {
      const cells = shapedCells(bw, bh, shape);
      if (walls) addWalls(rng, bw, bh, cells, 2);
      return cells;
    },
  };
}

export function makeDaily(date: string): Level {
  const i = dailyIndex(date);
  const day = ((i % DAYS) + DAYS) % DAYS;
  const level = generate(dailySeed(day), dailyParams(day), DAILY_ATTEMPTS[day]).level;
  return flip(level, ((Math.floor(i / DAYS) % 4) + 4) % 4);
}
