export interface DailyStats {
  /** Viimeksi ratkaistun pulman päivä, YYYY-MM-DD. */
  last: string;
  streak: number;
  best: number;
  total: number;
  stars: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Paikallinen päivä muodossa YYYY-MM-DD. */
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function dayBefore(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1, 12)); // keskipäivä: kesäaika ei haittaa
}

/** Kirjaa pulman ratkaistuksi. Uusintapeli voi vain parantaa tähtiä. */
export function completeDaily(s: DailyStats, day: string, stars: number): DailyStats {
  if (day === s.last) return { ...s, stars: Math.max(s.stars, stars) };
  if (day < s.last) return s;
  const streak = s.last === dayBefore(day) ? s.streak + 1 : 1;
  return { last: day, streak, best: Math.max(s.best, streak), total: s.total + 1, stars };
}

/** Näytettävä putki; 0 = ei putkea. Katkennutta ei mainita missään. */
export const liveStreak = (s: DailyStats, today: string) =>
  s.last === today || s.last === dayBefore(today) ? s.streak : 0;
