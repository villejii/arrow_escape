import { describe, expect, it } from 'vitest';
import { Board, solve, validate } from '../src/core/board';
import { generate } from '../src/core/generator';
import { hashSeed } from '../src/core/rng';
import { Cell, type Arrow, type Level } from '../src/core/types';

/** Rakentaa pienen laudan käsin. Ruudut annetaan [x, y] hännästä kärkeen. */
function level(w: number, h: number, arrows: { at: [number, number][]; dir: Arrow['dir']; key?: number; lock?: number }[], tiles: [number, number, number][] = []): Level {
  const cells = new Array<number>(w * h).fill(Cell.Open);
  for (const [x, y, c] of tiles) cells[y * w + x] = c;
  return { w, h, cells, arrows: arrows.map(({ at, ...a }, id) => ({ id, cells: at.map(([x, y]) => y * w + x), ...a })) };
}

describe('lauta', () => {
  const two = level(4, 1, [
    { at: [[0, 0], [1, 0]], dir: 1 },
    { at: [[2, 0], [3, 0]], dir: 1 },
  ]);

  it('esteen takana oleva nuoli on estetty ja vapautuu esteen poistuessa', () => {
    const b = new Board(two);
    expect(b.probe(0)).toEqual({ kind: 'blocked', path: [], cell: 2, by: 1 });
    expect(b.freeArrows()).toEqual([1]);
    b.remove(1);
    expect(b.probe(0)).toEqual({ kind: 'free', path: [2, 3] });
    b.remove(0);
    expect(b.remaining).toBe(0);
  });

  it('ratkaisija löytää järjestyksen ja tunnistaa syklin', () => {
    expect(solve(two).order).toEqual([1, 0]);
    const cycle = level(4, 1, [
      { at: [[0, 0], [1, 0]], dir: 1 },
      { at: [[3, 0], [2, 0]], dir: 3 },
    ]);
    expect(solve(cycle).solvable).toBe(false);
  });

  it('seinä pysäyttää, tyhjä ruutu ei', () => {
    const mk = (c: number) => new Board(level(4, 1, [{ at: [[0, 0], [1, 0]], dir: 1 }], [[3, 0, c]]));
    expect(mk(Cell.Wall).probe(0)).toEqual({ kind: 'blocked', path: [2], cell: 3, by: -1 });
    expect(mk(Cell.Void).probe(0).kind).toBe('free');
  });

  it('kääntölaatta kääntää 90°', () => {
    const mk = (c: number) => new Board(level(3, 3, [{ at: [[0, 1], [1, 1]], dir: 1 }], [[2, 1, c]])).probe(0);
    expect(mk(Cell.Slash)).toEqual({ kind: 'free', path: [5, 2] });
    expect(mk(Cell.Backslash)).toEqual({ kind: 'free', path: [5, 8] });
  });

  it('lukko aukeaa vasta avaimen poistuttua', () => {
    const b = new Board(level(2, 2, [
      { at: [[0, 0], [1, 0]], dir: 1, key: 0 },
      { at: [[0, 1], [1, 1]], dir: 1, lock: 0 },
    ]));
    expect(b.probe(1)).toEqual({ kind: 'locked', color: 0 });
    b.remove(0);
    expect(b.probe(1).kind).toBe('free');
  });

  it('avain oman lukkonsa takana on ratkeamaton', () => {
    const l = level(4, 1, [
      { at: [[0, 0], [1, 0]], dir: 1, key: 0 },
      { at: [[2, 0], [3, 0]], dir: 1, lock: 0 },
    ]);
    expect(solve(l).solvable).toBe(false);
  });

  it('validate huomaa itseään estävän nuolen', () => {
    const l = level(3, 2, [{ at: [[2, 0], [2, 1], [1, 1], [0, 1], [0, 0], [1, 0]], dir: 1 }]);
    expect(validate(l).join()).toContain('estää itseään');
  });
});

describe('generaattori', () => {
  it('kaikki elementit yhdessä: 60 siementä ratkeaa ja on ehjiä', () => {
    for (let i = 0; i < 60; i++) {
      const l = generate(hashSeed(`t${i}`), {
        w: 10, h: 13, lenMin: 3, lenMax: 10, turn: 0.4, depth: 0.6, free: 0.2, minFill: 1,
        mirrors: 5, locks: 2, lockedPerKey: 2, tries: 3,
        makeCells: (rng, w, h) => {
          const c = new Array<number>(w * h).fill(Cell.Open);
          for (let k = 0; k < 6; k++) c[rng.int(0, w * h - 1)] = Cell.Wall;
          for (let k = 0; k < 6; k++) c[rng.int(0, w * h - 1)] = Cell.Void;
          return c;
        },
      });
      expect(validate(l)).toEqual([]);
      expect(solve(l).solvable).toBe(true);
    }
  });
});
