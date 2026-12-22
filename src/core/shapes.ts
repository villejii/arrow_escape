import type { Rng } from './rng';
import { Cell } from './types';

/** Laudan muodot. u ja v ovat ruudun keskipiste välillä (-1, 1). Vain
 *  peruslaskutoimituksia, jotta tulos on kaikkialla bitilleen sama. */
const abs = Math.abs;
export const SHAPES: Record<string, (u: number, v: number) => boolean> = {
  soikio: (u, v) => u * u + v * v <= 1.08,
  kulmaton: (u, v) => abs(u) + abs(v) <= 1.42,
  risti: (u, v) => abs(u) < 0.55 || abs(v) < 0.5,
  tiimalasi: (u, v) => abs(u) <= 0.5 + 0.62 * abs(v),
  rengas: (u, v) => abs(u) > 0.3 || abs(v) > 0.26,
  vinoneliö: (u, v) => abs(u) + abs(v) <= 1.2,
  nauha: (u, v) => abs(u + v) <= 0.9,
  portti: (u, v) => abs(u) > 0.36 || v < 0.25,
  hoo: (u, v) => abs(u) > 0.36 || abs(v) < 0.45,
  porras: (u, v) => !(u > 0.1 && v < -0.35) && !(u < -0.1 && v > 0.35),
};
export const SHAPE_NAMES = Object.keys(SHAPES);

export function shapedCells(w: number, h: number, shape?: string): number[] {
  const cells = new Array<number>(w * h).fill(Cell.Open);
  if (!shape) return cells;
  for (let i = 0; i < cells.length; i++) {
    const u = (2 * (i % w) + 1 - w) / w;
    const v = (2 * Math.floor(i / w) + 1 - h) / h;
    if (!SHAPES[shape](u, v)) cells[i] = Cell.Void;
  }
  return cells;
}

/** Seinäpalat pareittain peilikuvina, jotta lauta näyttää harkitulta. */
export function addWalls(rng: Rng, w: number, h: number, cells: number[], count: number): void {
  const around = (c: number, r: number) => {
    const out: number[] = [];
    const cx = c % w;
    const cy = Math.floor(c / w);
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r; x <= cx + r; x++) out.push(x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x);
    return out;
  };
  const fits = (c: number) => around(c, 1).every((m) => m >= 0 && cells[m] === Cell.Open);
  let placed = 0;
  for (let t = 0; t < 200 && placed < count; t++) {
    const x = rng.int(1, w - 2);
    const y = rng.int(1, h - 2);
    const a = y * w + x;
    const b = y * w + (w - 1 - x);
    if (!fits(a)) continue;
    cells[a] = Cell.Wall;
    placed++;
    if (b !== a && fits(b)) {
      cells[b] = Cell.Wall;
      placed++;
    }
  }
}
