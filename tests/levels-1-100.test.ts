import { checkLevels } from './check-levels';

import { describe, expect, it } from 'vitest';
import { Board, solve } from '../src/core/board';
import { gapCrossers, mirrorUsers } from '../src/core/generator';
import { elementsOf, isBig, makeLevel } from '../src/core/levels';

describe('tasopolku', () => {
  it('opetustasoilla lähes kaikki on vapaana, joka kymmenes on iso', () => {
    for (let n = 1; n <= 5; n++) {
      const l = makeLevel(n);
      expect(solve(l).waves[0].length / l.arrows.length).toBeGreaterThan(0.75);
    }
    for (let n = 10; n <= 100; n += 10) {
      const l = makeLevel(n);
      expect(isBig(n) && l.w * l.h >= 280).toBe(true);
    }
  });

  it('uudet elementit tulevat luvatuilla tasoilla ja esittelytaso näyttää ne heti', () => {
    const has = (n: number, c: number[]) => makeLevel(n).cells.some((x) => c.includes(x));
    for (let n = 1; n <= 30; n++) expect(has(n, [1, 2, 3, 4])).toBe(false);
    const gap = new Board(makeLevel(31));
    expect(gapCrossers(gap.level).some((id) => gap.isFree(id))).toBe(true);
    expect(has(33, [2])).toBe(true);
    const lock = new Board(makeLevel(61));
    expect(lock.level.arrows.some((a) => a.key !== undefined && lock.isFree(a.id))).toBe(true);
    expect(lock.level.arrows.some((a) => a.lock !== undefined)).toBe(true);
    const mir = new Board(makeLevel(101));
    expect(mirrorUsers(mir.level).some((id) => mir.isFree(id))).toBe(true);
    // Luvatut elementit ovat myös oikeasti laudalla.
    for (let n = 61; n <= 180; n++) {
      const l = makeLevel(n);
      const e = elementsOf(n);
      expect(new Set(l.arrows.flatMap((a) => a.lock ?? [])).size, `taso ${n}`).toBe(e.locks);
      if (e.mirrors) expect(mirrorUsers(l).length, `taso ${n}`).toBeGreaterThan(0);
    }
  }, 60000);
});

checkLevels(1, 100);
