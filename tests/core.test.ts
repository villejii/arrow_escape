import { describe, expect, it } from 'vitest';
import { Board, GONE, replays, solveFrom, validate } from '../src/core/board';
import { analyse, luck, scatter } from '../src/core/generator';
import { flip } from '../src/core/levels';
import { hashSeed, Rng } from '../src/core/rng';
import { Cell, type Arrow, type Level } from '../src/core/types';

/** Rakentaa pienen laudan käsin. Ruudut annetaan [x, y] hännästä kärkeen. */
function level(w: number, h: number, arrows: { at: [number, number][]; dir: Arrow['dir']; key?: number; lock?: number }[], tiles: [number, number, number][] = []): Level {
  const cells = new Array<number>(w * h).fill(Cell.Open);
  for (const [x, y, c] of tiles) cells[y * w + x] = c;
  return { w, h, cells, arrows: arrows.map(({ at, ...a }, id) => ({ id, cells: at.map(([x, y]) => y * w + x), ...a })) };
}

describe('lauta', () => {
  it('estetty nuoli liukuu esteeseen ja jää siihen; peruminen palauttaa', () => {
    const b = new Board(level(5, 2, [
      { at: [[0, 0], [1, 0]], dir: 1 },
      { at: [[4, 1], [4, 0]], dir: 0 },
    ]));
    expect(b.probe(0)).toEqual({ kind: 'slide', steps: 2, cell: 4, by: 1 });
    expect(b.move(0)).toBe(true);
    expect(b.cellsOf(0)).toEqual([2, 3]);
    expect(b.move(0)).toBe(false);
    expect(b.canExit(1)).toBe(true);
    b.move(1);
    expect(b.off[1]).toBe(GONE);
    expect(b.canExit(0)).toBe(true);
    b.place(1, 0);
    b.place(0, 0);
    expect(b.cellsOf(0)).toEqual([0, 1]);
    expect([...b.occ]).toEqual([0, 0, -1, -1, 1, -1, -1, -1, -1, 1]);
    expect(b.remaining).toBe(2);
  });

  // 0 osoittaa oikealle kohti nuolta 1, jonka tie ylös kulkee nuolen 0 hännän
  // yli: kumpikaan ei pääse ulos, ennen kuin 0 on liukunut eteenpäin.
  const knot = level(5, 3, [
    { at: [[1, 0], [1, 1], [2, 1]], dir: 1 },
    { at: [[4, 0], [4, 1], [4, 2], [3, 2], [2, 2], [1, 2]], dir: 3 },
    { at: [[0, 2], [0, 1]], dir: 0 },
  ]);
  it('ratkaisija avaa solmun ja ratkaisu toimii pelattuna', () => {
    const plan = solveFrom(new Board(knot))!;
    expect(replays(knot, plan)).toBe(true);
  });

  it('kaksi vastakkaista nuolta on ratkeamaton ja jumissa', () => {
    const b = new Board(level(4, 1, [
      { at: [[0, 0], [1, 0]], dir: 1 },
      { at: [[3, 0], [2, 0]], dir: 3 },
    ]));
    expect(b.stuck).toBe(true);
    expect(solveFrom(b)).toBe(null);
  });

  it('kääntölaatta kääntää radan 90°, ja nuoli voi jäädä laatan päälle', () => {
    const mk = (c: number) => new Board(level(3, 3, [{ at: [[0, 1], [1, 1]], dir: 1 }], [[2, 1, c]])).tracks[0];
    expect(mk(Cell.Slash)).toEqual([3, 4, 5, 2]);
    expect(mk(Cell.Backslash)).toEqual([3, 4, 5, 8]);
    const b = new Board(level(3, 3, [{ at: [[0, 1], [1, 1]], dir: 1 }, { at: [[1, 0], [2, 0]], dir: 1 }], [[2, 1, Cell.Slash]]));
    b.move(0);
    expect(b.cellsOf(0)).toEqual([4, 5]);
  });

  it('lukko aukeaa vasta avaimen poistuttua ja sulkeutuu peruttaessa', () => {
    const b = new Board(level(2, 2, [
      { at: [[0, 0], [1, 0]], dir: 1, key: 0 },
      { at: [[0, 1], [1, 1]], dir: 1, lock: 0 },
    ]));
    expect(b.probe(1)).toEqual({ kind: 'locked', color: 0 });
    b.move(0);
    expect(b.canExit(1)).toBe(true);
    b.place(0, 0);
    expect(b.canMove(1)).toBe(false);
  });

  it('validate huomaa itseään estävän ja seinään osoittavan nuolen', () => {
    const l = level(3, 2, [{ at: [[2, 0], [2, 1], [1, 1], [0, 1], [0, 0], [1, 0]], dir: 1 }]);
    expect(validate(l).join()).toContain('estää itseään');
    expect(validate(level(3, 1, [{ at: [[0, 0], [1, 0]], dir: 1 }], [[2, 0, Cell.Wall]])).join()).toContain('seinään');
  });
});

describe('generaattori', () => {
  it('kaikki elementit yhdessä: laudat ehjiä, ratkaisut toimivat, haku ei sotke tilaa, peilaus säilyttää', () => {
    let solved = 0;
    for (let i = 0; i < 1500; i++) {
      const rng = new Rng(hashSeed(`t${i}`));
      const l = scatter(rng, {
        w: 7, h: 9, fill: 0.7, lenMin: 2, lenMax: 6, turn: 0.4, mirrors: 2, locks: 1, luck: [0, 1], slides: 0, open: 1,
        makeCells: (r, w, h) => {
          const c = new Array<number>(w * h).fill(Cell.Open);
          for (let k = 0; k < 3; k++) c[r.int(0, w * h - 1)] = k ? Cell.Void : Cell.Wall;
          return c;
        },
      });
      if (!l) continue;
      expect(validate(l)).toEqual([]);
      const b = new Board(l);
      const plan = solveFrom(b, 300);
      expect([...b.occ]).toEqual([...new Board(l).occ]);
      if (!plan) continue;
      solved++;
      expect(replays(l, plan)).toBe(true);
      for (const how of [1, 2, 3]) {
        const f = flip(l, how);
        expect(validate(f)).toEqual([]);
        expect(replays(f, plan)).toBe(true);
      }
    }
    expect(solved).toBeGreaterThan(50);
  });

  it('naksuttelumittari: vapaat laudat 1, analyysi hylkää ratkeamattoman', () => {
    const free = level(3, 2, [{ at: [[0, 0], [1, 0]], dir: 1 }, { at: [[0, 1], [1, 1]], dir: 1 }]);
    expect(luck(free, new Rng(1))).toBe(1);
    const dead = level(4, 1, [{ at: [[0, 0], [1, 0]], dir: 1 }, { at: [[3, 0], [2, 0]], dir: 3 }]);
    expect(analyse(dead, new Rng(1))).toBe(null);
  });
});
