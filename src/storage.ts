import { GEN_VERSION } from './core/levels';
import type { DailyStats } from './daily';

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface Run {
  id: string;
  gen: number;
  /** Siirrot järjestyksessä: nuolten tunnukset. */
  moves: number[];
  undos: number;
  hints: number;
  /** Käytetty aika millisekunteina. */
  time?: number;
}

export interface Save {
  v: 2;
  /** Tähdet tasoittain (1–3). */
  stars: Record<string, number>;
  /** Ennen sääntömuutosta kerätyt tähdet; tasot ovat nyt eri tasoja. */
  oldStars?: Record<string, number>;
  /** Paras aika sekunteina; avain on taso tai Päivän pulman päivä. */
  best: Record<string, number>;
  settings: { sound: boolean; timer: boolean; haptics: boolean; theme: ThemeMode };
  daily: DailyStats;
  /** Keskeneräinen lauta, jotta peli jatkuu siitä mihin jäi. */
  run: Run | null;
  dailyRun: Run | null;
}

const KEY = 'nuolipako';

export const fresh = (): Save => ({
  v: 2,
  stars: {},
  best: {},
  settings: { sound: true, timer: true, haptics: true, theme: 'auto' },
  daily: { last: '', streak: 0, best: 0, total: 0, stars: 0 },
  run: null,
  dailyRun: null,
});

/** Lukee tallennuksen; puuttuvat tai rikkinäiset osat korvataan oletuksilla. */
export function parseSave(raw: string | null): Save {
  const d = fresh();
  try {
    const s = JSON.parse(raw ?? 'null');
    if (!s || typeof s !== 'object') return d;
    const run = (r: Run | null | undefined): Run | null => (r && r.gen === GEN_VERSION && Array.isArray(r.moves) ? r : null);
    const stars: Record<string, number> = {};
    for (const [k, v] of Object.entries(s.stars ?? {}))
      if (/^\d+$/.test(k) && typeof v === 'number' && v >= 1 && v <= 3) stars[k] = v;
    const old = s.v !== 2;
    const oldStars = old ? (Object.keys(stars).length ? stars : undefined) : s.oldStars;
    return {
      v: 2,
      stars: old ? {} : stars,
      ...(oldStars && { oldStars }),
      best: old ? {} : { ...s.best },
      settings: { ...d.settings, ...s.settings },
      daily: { ...d.daily, ...s.daily },
      run: run(s.run),
      dailyRun: run(s.dailyRun),
    };
  } catch {
    return d;
  }
}

export function load(): Save {
  try {
    return parseSave(localStorage.getItem(KEY));
  } catch {
    return fresh();
  }
}

export function store(s: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* yksityinen selaus tai täysi tila: peli toimii ilman tallennusta */
  }
}

/** Ensimmäinen läpäisemätön taso; kaikki sitä edeltävät ovat auki. */
export function currentLevel(s: Save): number {
  let n = 1;
  while (s.stars[n]) n++;
  return n;
}

/** Aika muodossa 0:07, 12:34 tai 1:02:03. */
export function clock(seconds: number): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const m = Math.floor(seconds / 60);
  return m < 60 ? `${m}:${p(seconds % 60)}` : `${Math.floor(m / 60)}:${p(m % 60)}:${p(seconds % 60)}`;
}

export function starsFor(undos: number, hints: number): number {
  const help = undos + hints;
  return help === 0 ? 3 : help <= 3 ? 2 : 1;
}
