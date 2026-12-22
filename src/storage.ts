import { GEN_VERSION } from './core/levels';
import type { DailyStats } from './daily';

export type ThemeMode = 'auto' | 'light' | 'dark';

export interface Run {
  id: string;
  gen: number;
  removed: number[];
  mistakes: number;
}

export interface Save {
  v: 1;
  /** Tähdet tasoittain (1–3). */
  stars: Record<string, number>;
  settings: { sound: boolean; haptics: boolean; theme: ThemeMode };
  daily: DailyStats;
  /** Keskeneräinen lauta, jotta peli jatkuu siitä mihin jäi. */
  run: Run | null;
  dailyRun: Run | null;
}

const KEY = 'nuolipako';

export const fresh = (): Save => ({
  v: 1,
  stars: {},
  settings: { sound: true, haptics: true, theme: 'auto' },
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
    const run = (r: Run | null | undefined): Run | null => (r && r.gen === GEN_VERSION && Array.isArray(r.removed) ? r : null);
    const stars: Record<string, number> = {};
    for (const [k, v] of Object.entries(s.stars ?? {}))
      if (/^\d+$/.test(k) && typeof v === 'number' && v >= 1 && v <= 3) stars[k] = v;
    return {
      v: 1,
      stars,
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

export function starsFor(mistakes: number, arrows: number): number {
  if (mistakes === 0) return 3;
  return mistakes <= Math.max(2, Math.floor(arrows / 12)) ? 2 : 1;
}
