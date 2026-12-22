import { describe, expect, it } from 'vitest';
import { solve, validate } from '../src/core/board';
import { INTRO, makeLevel } from '../src/core/levels';
import { hashSeed } from '../src/core/rng';
import { Cell } from '../src/core/types';

/** Yhden sadan tason tarkistus. Sadat ovat omissa tiedostoissaan, jotta
 *  Vitest ajaa ne rinnakkain. */
export function checkLevels(from: number, to: number) {
  const levels = Array.from({ length: to - from + 1 }, (_, i) => makeLevel(from + i));

describe(`tasot ${from}–${to}`, () => {
  it('ovat ratkaistavissa', () => {
    levels.forEach((l, i) => expect(solve(l).solvable, `taso ${from + i}`).toBe(true));
  });

  it('ovat rakenteeltaan ehjiä, eikä yksikään nuoli estä itseään', () => {
    levels.forEach((l, i) => expect(validate(l), `taso ${from + i}`).toEqual([]));
  });

  it('ovat deterministisiä', () => {
    for (let n = to; n >= from; n--) expect(makeLevel(n), `taso ${n}`).toEqual(levels[n - from]);
  }, 60000);

  it('eivät muutu huomaamatta versiosta toiseen', () => {
    // Jos tämä muuttuu tarkoituksella, kasvata GEN_VERSION ja päivitä snapshot.
    expect(hashSeed(JSON.stringify(levels))).toMatchSnapshot();
  });

  it('täyttävät laudan tiiviisti opetustasojen jälkeen', () => {
    levels.forEach((l, i) => {
      if (from + i <= 10) return;
      const filled = l.arrows.reduce((k, a) => k + a.cells.length, 0);
      expect(filled / l.cells.filter((c) => c === Cell.Open).length, `taso ${from + i}`).toBeGreaterThan(INTRO[from + i] ? 0.8 : 0.93);
    });
  });
});
}
