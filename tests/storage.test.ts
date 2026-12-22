import { describe, expect, it } from 'vitest';
import { GEN_VERSION } from '../src/core/levels';
import { currentLevel, fresh, parseSave, starsFor } from '../src/storage';

describe('tallennus', () => {
  it('kestää puuttuvan ja rikkinäisen datan', () => {
    for (const raw of [null, '', '{', '7', '[]', '{"stars":null,"run":5,"dailyRun":{}}']) expect(parseSave(raw)).toEqual(fresh());
    expect(parseSave('{"stars":{"1":3,"x":2,"2":9}}').stars).toEqual({ '1': 3 });
  });

  it('hylkää eri generaattoriversion keskeneräisen laudan mutta säilyttää tähdet', () => {
    const s = { ...fresh(), stars: { '1': 2 }, run: { id: '2', gen: GEN_VERSION, removed: [1], mistakes: 0 } };
    expect(parseSave(JSON.stringify(s))).toEqual(s);
    s.run.gen = -1;
    expect(parseSave(JSON.stringify(s))).toEqual({ ...s, run: null });
  });

  it('laskee nykyisen tason ja tähdet', () => {
    expect(currentLevel(fresh())).toBe(1);
    expect(currentLevel({ ...fresh(), stars: { '1': 1, '2': 3 } })).toBe(3);
    expect([0, 1, 2, 3].map((m) => starsFor(m, 10))).toEqual([3, 2, 2, 1]);
    expect(starsFor(5, 100)).toBe(2);
  });
});
