import { describe, expect, it } from 'vitest';
import { Board, replays, solveFrom, validate } from '../src/core/board';
import { makeDaily } from '../src/core/levels';
import { completeDaily, dayBefore, dayKey, liveStreak } from '../src/daily';

const none = { last: '', streak: 0, best: 0, total: 0, stars: 0 };

describe('Päivän pulma', () => {
  it('ratkeaa, on ehjä, deterministinen ja vaihtuu päivittäin (120 päivää)', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const key = dayKey(new Date(2027, 0, 1 + i, 12));
      const l = makeDaily(key);
      expect(replays(l, solveFrom(new Board(l))!), key).toBe(true);
      expect(validate(l), key).toEqual([]);
      if (i % 10 === 0) expect(makeDaily(key)).toEqual(l);
      seen.add(JSON.stringify(l));
    }
    expect(seen.size).toBe(120);
    // Väärä kello tai kaukainen tulevaisuus ei kaada peliä.
    for (const key of ['2020-01-01', '2035-06-01']) expect(validate(makeDaily(key))).toEqual([]);
  }, 60000);

  it('laskee putken kuukauden vaihteen yli eikä rankaise tauosta', () => {
    expect(dayBefore('2027-03-01')).toBe('2027-02-28');
    let s = completeDaily(none, '2027-02-27', 2);
    s = completeDaily(s, '2027-02-28', 3);
    s = completeDaily(s, '2027-03-01', 1);
    expect(s).toEqual({ last: '2027-03-01', streak: 3, best: 3, total: 3, stars: 1 });
    expect(completeDaily(s, '2027-03-01', 3)).toEqual({ ...s, stars: 3 });
    expect(liveStreak(s, '2027-03-02')).toBe(3);
    expect(liveStreak(s, '2027-03-03')).toBe(0);
    expect(completeDaily(s, '2027-03-09', 3)).toMatchObject({ streak: 1, best: 3, total: 4 });
  });
});
