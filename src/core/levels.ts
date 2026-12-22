import { gapCrossers, generate, mirrorUsers, type GenParams } from './generator';
import { hashSeed, Rng } from './rng';
import { addWalls, shapedCells, SHAPE_NAMES } from './shapes';
import type { Level } from './types';

/** Kasvata, jos generaattorin muutos muuttaa tasoja: keskeneräinen lauta
 *  hylätään silloin tallennuksesta (tähdet säilyvät). */
export const GEN_VERSION = 2;

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

/** Vaikeuden sahalaita kymmenikön sisällä; kymmenes on iso lauta. */
const SAW = [0.1, 0.4, 0.65, 0.3, 0.55, 0.85, 0.35, 0.65, 1, 0.6];

export const isBig = (n: number) => n % 10 === 0;

/** Tasot, joilla uusi asia tulee vastaan ensi kerran. */
export const INTRO: Record<number, 'zoom' | 'shape' | 'wall' | 'lock' | 'mirror'> = {
  10: 'zoom', 31: 'shape', 33: 'wall', 61: 'lock', 101: 'mirror',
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
    case 'mirror': return { ...e, mirrors: 3 };
  }
  if (n < 31) return e;
  if (n === 32) return { ...e, shape: true };
  const k = n % 10;
  const extra = isBig(n) ? 2 : 0;
  if (n <= 60) return { ...e, shape: k !== 3 && k !== 6 && k !== 9, walls: k === 4 || k === 7 || k === 2 ? 0 : 2.5 };
  e.shape = k === 2 || k === 5 || k === 8 || (k === 0 && n % 20 === 0);
  e.walls = k === 3 || k === 6 || k === 9 ? 2 : 0;
  if (n <= 100) {
    e.locks = n < 65 ? 1 : k === 4 ? 0 : (n < 80 ? 2 : 3);
    return e;
  }
  // 101+: kääntölaatat pääosassa, lukkoja joka toisella tasolla.
  e.mirrors = Math.min(9, 3 + Math.floor((n - 101) / 40) + (k % 3)) + extra;
  e.locks = n > 104 && k % 2 === 0 ? 2 + (n > 160 ? 1 : 0) : 0;
  return e;
}

const TUTORIAL = [
  [5, 6], [5, 6], [5, 7], [6, 7], [6, 7], [6, 8], [6, 8], [7, 8], [7, 9],
] as const;

function shapeParams(n: number): GenParams {
  if (n < 10) {
    const [w, h] = TUTORIAL[n - 1];
    return {
      w, h, lenMin: 2, lenMax: n < 4 ? 3 : 4, turn: n < 3 ? 0.1 : 0.3,
      depth: 0, free: lerp(1, 0.65, (n - 1) / 8), minFill: lerp(0.5, 0.8, (n - 1) / 8), tries: 12,
    };
  }
  if (isBig(n)) {
    const k = n / 10;
    const w = k === 1 ? 14 : k === 2 ? 17 : Math.min(24, 20 + Math.floor((k - 3) / 4));
    const h = k === 1 ? 20 : k === 2 ? 25 : Math.min(36, 30 + Math.floor((k - 3) / 3));
    return {
      w, h, lenMin: 3, lenMax: Math.min(22, 7 + k * 2), turn: 0.35,
      depth: lerp(0.05, 0.7, (k - 1) / 9), free: lerp(0.45, 0.14, (k - 1) / 9), minFill: 1, tries: 3,
    };
  }
  if (INTRO[n]) return { w: 8, h: 10, lenMin: 3, lenMax: 6, turn: 0.3, depth: 0.05, free: 0.5, minFill: 1, tries: 40 };
  // Yhteinen kasvukäyrä: tasot 11–30 nopeasti, sen jälkeen loivemmin. Ruudun
  // koko rajaa laudan 17 sarakkeeseen; kasvu jatkuu isoissa laudoissa ja elementeissä.
  const g = n <= 30 ? lerp(0, 0.4, (n - 11) / 19) : n <= 100 ? lerp(0.4, 0.8, (n - 31) / 69) : lerp(0.8, 1, (n - 101) / 200);
  const saw = SAW[(n - 1) % 10];
  const w = Math.round(lerp(7, 15, g) + (saw - 0.5) * 3);
  return {
    w, h: Math.round(w * 1.35), lenMin: 3, lenMax: Math.round(lerp(6, 16, g) + saw * 4),
    turn: lerp(0.25, 0.5, g * 0.6 + saw * 0.4), depth: lerp(0.05, 1, g * 0.5 + saw * 0.5),
    free: lerp(0.5, 0.1, g * 0.4 + saw * 0.6), minFill: 1, tries: 8,
  };
}

export function levelParams(n: number): GenParams {
  const p = shapeParams(n);
  const e = elementsOf(n);
  // Peräkkäiset muototasot käyvät muodot läpi vuorotellen.
  const shape = n === 31 ? 'rengas' : e.shape ? SHAPE_NAMES[(n * 3 + Math.floor(n / 10)) % SHAPE_NAMES.length] : undefined;
  if (shape || e.walls)
    p.makeCells = (rng, w, h) => {
      const cells = shapedCells(w, h, shape);
      if (e.walls) addWalls(rng, w, h, cells, Math.max(2, Math.round((w * h * e.walls) / 100)));
      return cells;
    };
  if (e.locks) {
    p.locks = e.locks;
    p.lockedPerKey = INTRO[n] || n < 70 ? 1 : isBig(n) ? 3 : 2;
    p.keyDepth = INTRO[n] ? 0 : 0.45;
  }
  if (e.mirrors) p.mirrors = e.mirrors;
  if (INTRO[n] === 'shape') p.showcase = gapCrossers;
  if (INTRO[n] === 'mirror') p.showcase = mirrorUsers;
  return p;
}

export function makeLevel(n: number): Level {
  return generate(hashSeed(`nuolipako:${n}`), levelParams(n));
}

/** Päivän pulma: keskikokoinen, ei vaadi elementtejä, joita aloittelija ei
 *  ole vielä nähnyt (muoto ja seinät selittävät itsensä). */
export function makeDaily(date: string): Level {
  const seed = hashSeed(`nuolipako:paiva:${date}`);
  const r = new Rng(seed);
  const shape = r.next() < 0.7 ? r.pick(SHAPE_NAMES) : undefined;
  const walls = !shape || r.next() < 0.35;
  const w = r.int(11, 13);
  return generate(seed, {
    w, h: Math.round(w * 1.35), lenMin: 3, lenMax: 11, turn: 0.4, depth: 0.5, free: 0.25, minFill: 1, tries: 8,
    makeCells: (rng, bw, bh) => {
      const cells = shapedCells(bw, bh, shape);
      if (walls) addWalls(rng, bw, bh, cells, 4);
      return cells;
    },
  });
}
