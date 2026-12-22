import { describe, expect, it } from 'vitest';
import { GEN_VERSION } from '../src/core/levels';
import { clock, currentLevel, fresh, parseSave, starsFor } from '../src/storage';

describe('tallennus', () => {
  it('kestää puuttuvan ja rikkinäisen datan', () => {
    for (const raw of [null, '', '{', '7', '[]', '{"stars":null,"run":5,"dailyRun":{}}']) expect(parseSave(raw)).toEqual(fresh());
    expect(parseSave('{"v":2,"stars":{"1":3,"x":2,"2":9}}').stars).toEqual({ '1': 3 });
  });

  it('hylkää eri generaattoriversion keskeneräisen laudan mutta säilyttää tähdet', () => {
    const s = { ...fresh(), stars: { '1': 2 }, run: { id: '2', gen: GEN_VERSION, moves: [1], undos: 0, hints: 0 } };
    expect(parseSave(JSON.stringify(s))).toEqual(s);
    s.run.gen = -1;
    expect(parseSave(JSON.stringify(s))).toEqual({ ...s, run: null });
  });

  it('laskee nykyisen tason ja tähdet', () => {
    expect(currentLevel(fresh())).toBe(1);
    expect(currentLevel({ ...fresh(), stars: { '1': 1, '2': 3 } })).toBe(3);
    expect([starsFor(0, 0), starsFor(1, 0), starsFor(1, 2), starsFor(4, 0)]).toEqual([3, 2, 2, 1]);
  });

  it('vanhan säännön tallennus: polku alkaa alusta, asetukset ja putki säilyvät', () => {
    const s = parseSave('{"v":1,"stars":{"1":3,"2":2},"settings":{"sound":false},"daily":{"last":"2026-12-22","streak":1,"best":1,"total":1,"stars":3},"run":{"id":"3","gen":2,"removed":[1],"mistakes":0}}');
    expect(s).toMatchObject({ v: 2, stars: {}, oldStars: { '1': 3, '2': 2 }, run: null, settings: { sound: false }, daily: { streak: 1 } });
    expect(parseSave(JSON.stringify(s))).toEqual(s);
  });

  it('muotoilee ajan', () => {
    expect([0, 7, 754, 3723].map(clock)).toEqual(['0:00', '0:07', '12:34', '1:02:03']);
  });
});
