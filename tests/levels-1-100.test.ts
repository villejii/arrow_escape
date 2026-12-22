import { describe, expect, it } from 'vitest';
import { ATTEMPTS } from '../src/core/attempts';
import { Board, mirrorUsers, replays, solveFrom, validate } from '../src/core/board';
import { elementsOf, makeLevel } from '../src/core/levels';
import { checkLevels } from './check-levels';

describe('tasopolku', () => {
  it('uudet elementit tulevat vasta luvatuilla tasoilla ja ovat oikeasti laudalla', () => {
    const has = (n: number, c: number[]) => makeLevel(n).cells.some((x) => c.includes(x));
    for (let n = 1; n <= 30; n++) expect(has(n, [1, 2, 3, 4])).toBe(false);
    expect(has(31, [1])).toBe(true);
    expect(has(33, [2])).toBe(true);
    for (let n = 34; n <= 200; n++) {
      const l = makeLevel(n);
      const e = elementsOf(n);
      for (const role of ['key', 'lock'] as const)
        expect(new Set(l.arrows.flatMap((a) => a[role] ?? [])).size, `taso ${n}`).toBe(e.locks);
      expect(mirrorUsers(l).length > 0, `taso ${n}`).toBe(e.mirrors > 0);
    }
  });

  it('jatkuu taulukon jälkeen peilattuna ja ratkeavana', () => {
    expect(ATTEMPTS.length).toBe(1000);
    for (const n of [1001, 1234, 1900, 1901, 2801, 3700, 3701, 99999]) {
      const l = makeLevel(n);
      expect(validate(l)).toEqual([]);
      expect(replays(l, solveFrom(new Board(l))!)).toBe(true);
    }
    expect(makeLevel(1001)).not.toEqual(makeLevel(101));
  });
});

checkLevels(1, 100);
