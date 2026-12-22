import { describe, expect, it } from 'vitest';
import { ATTEMPTS } from '../src/core/attempts';
import { Board, replays, solveFrom, sweep, validate } from '../src/core/board';
import { attempt } from '../src/core/generator';
import { levelParams, levelSeed, makeLevel } from '../src/core/levels';
import { hashSeed } from '../src/core/rng';

/** Yhden sadan tason tarkistus. Sadat ovat omissa tiedostoissaan, jotta
 *  Vitest ajaa ne rinnakkain. */
export function checkLevels(from: number, to: number) {
  const levels = Array.from({ length: to - from + 1 }, (_, i) => makeLevel(from + i));

  describe(`tasot ${from}–${to}`, () => {
    it('ovat ratkaistavissa: löydetty siirtosarja tyhjentää laudan pelattuna', () => {
      levels.forEach((l, i) => {
        const plan = solveFrom(new Board(l));
        expect(plan !== null && replays(l, plan), `taso ${from + i}`).toBe(true);
      });
    });

    it('ovat rakenteeltaan ehjiä, eikä yksikään nuoli estä itseään', () => {
      levels.forEach((l, i) => expect(validate(l), `taso ${from + i}`).toEqual([]));
    });

    it('ovat deterministisiä, ja valmiiksi etsitty taulukko on ajan tasalla', () => {
      for (let n = to; n >= from; n--) {
        // attempt tarkistaa samalla vaikeusrajat (naksuttelijan läpäisyosuus).
        expect(attempt(levelSeed(n), ATTEMPTS[n - 1], levelParams(n)), `taso ${n}`).toEqual(levels[n - from]);
      }
    });

    it('eivät ratkea pelkästään vapaita nuolia poistamalla (tasosta 2 alkaen)', () => {
      levels.forEach((l, i) => {
        const b = new Board(l);
        sweep(b);
        if (from + i > 1) expect(b.remaining, `taso ${from + i}`).toBeGreaterThan(0);
      });
    });

    it('eivät muutu huomaamatta versiosta toiseen', () => {
      // Jos tämä muuttuu tarkoituksella, kasvata GEN_VERSION ja päivitä snapshot.
      expect(hashSeed(JSON.stringify(levels))).toMatchSnapshot();
    });
  });
}
