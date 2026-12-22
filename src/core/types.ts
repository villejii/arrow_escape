/** 0 = ylös, 1 = oikea, 2 = alas, 3 = vasen */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export const Cell = {
  Open: 0,
  /** Laudan muodon ulkopuolinen ruutu: nuoli liukuu siitä vapaasti yli. */
  Void: 1,
  /** Kiinteä seinä: pysäyttää aina. */
  Wall: 2,
  /** Kääntölaatta "/" */
  Slash: 3,
  /** Kääntölaatta "\" */
  Backslash: 4,
} as const;

export interface Arrow {
  id: number;
  /** Ruutuindeksit (y * w + x) hännästä kärkeen. Pituus vähintään 2. */
  cells: number[];
  dir: Dir;
  /** Tämän nuolen poistuminen avaa väri-indeksin lukot. */
  key?: number;
  /** Nuoli on lukossa, kunnes samanvärinen avainnuoli on poistunut. */
  lock?: number;
}

export interface Level {
  w: number;
  h: number;
  cells: number[];
  arrows: Arrow[];
}

export const isMirror = (c: number) => c === Cell.Slash || c === Cell.Backslash;

/** Kulkusuunta kääntölaatan jälkeen. */
export function reflect(cell: number, d: Dir): Dir {
  if (cell === Cell.Slash) return (d ^ 1) as Dir;
  if (cell === Cell.Backslash) return (3 - d) as Dir;
  return d;
}
