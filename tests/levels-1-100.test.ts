import { checkLevels } from './check-levels';

import { describe, expect, it } from 'vitest';
import { solve } from '../src/core/board';
import { isBig, makeLevel } from '../src/core/levels';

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
});

checkLevels(1, 100);
