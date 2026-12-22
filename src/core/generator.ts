import { solve, walk } from './board';
import { Rng } from './rng';
import { Cell, DX, DY, isMirror, type Arrow, type Dir, type Level } from './types';

export interface GenParams {
  w: number;
  h: number;
  /** Pohja (muoto ja seinät). Oletuksena kokonaan avoin suorakulmio. */
  makeCells?: (rng: Rng, w: number, h: number) => number[];
  lenMin: number;
  lenMax: number;
  /** Mutkaisuus 0–1. */
  turn: number;
  /** Riippuvuuksien suosiminen 0 (matala) – 1 (syvät ketjut). */
  depth: number;
  /** Tavoiteosuus nuolista, jotka ovat alussa vapaina. */
  free: number;
  /** Harvennus: nuolia poistetaan, kunnes `free` täyttyy tai täyttöaste
   *  laskee tähän. 1 = ei harvennusta. */
  minFill: number;
  mirrors?: number;
  /** Lukkovärien määrä ja lukittuja nuolia väriä kohti. */
  locks?: number;
  lockedPerKey?: number;
  /** Kuinka syvältä avaimet valitaan: 0 = heti vapaista, 1 = viimeisistä. */
  keyDepth?: number;
  /** Esittelytasot: näistä nuolista yhden reitti raivataan alussa vapaaksi. */
  showcase?: (level: Level) => number[];
  /** Montako vaihtoehtoa generoidaan; paras valitaan. */
  tries: number;
}

const UNASSIGNED = -1;
const EMPTY = -2;

/**
 * Veistää laudan täyteen nuolia POISTOJÄRJESTYKSESSÄ. Uusi nuoli saa kärjekseen
 * vain ruudun, jonka poistumisreitti kulkee pelkästään jo varattujen (eli ennen
 * sitä poistuvien nuolten) tai tyhjien ruutujen kautta. Runko kasvatetaan
 * varaamattomiin ruutuihin, joten nuoli ei voi estää itseään, ja nuolten
 * luontijärjestys on valmis ratkaisu.
 */
function carve(rng: Rng, w: number, h: number, cells: number[], p: GenParams): Arrow[] {
  const n = w * h;
  const own = new Int16Array(n);
  for (let i = 0; i < n; i++) own[i] = cells[i] === Cell.Open ? UNASSIGNED : EMPTY;
  const arrows: Arrow[] = [];
  const depth: number[] = [];
  const stamp = new Int32Array(n);
  let stampId = 0;

  const step = (c: number, d: number): number => {
    const x = (c % w) + DX[d];
    const y = Math.floor(c / w) + DY[d];
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const freeNeighbours = (c: number): number => {
    let k = 0;
    for (let d = 0; d < 4; d++) {
      const m = step(c, d);
      if (m >= 0 && own[m] === UNASSIGNED) k++;
    }
    return k;
  };
  /** Yksinäinen ruutu ei riitä nuoleksi: jatketaan sillä viereisen nuolen
   *  häntää. Ruutu oli varaamaton, joten se ei ole kenenkään reitillä. */
  const absorb = (c: number, force: boolean): boolean => {
    let best = -1;
    for (let d = 0; d < 4; d++) {
      const m = step(c, d);
      if (m < 0 || own[m] < 0) continue;
      const a = arrows[own[m]];
      if (a.cells[0] === m && (best < 0 || a.cells.length < arrows[best].cells.length)) best = a.id;
    }
    if (best >= 0 && (force || arrows[best].cells.length < p.lenMax + 4)) {
      arrows[best].cells.unshift(c);
      own[c] = best;
      return true;
    }
    return false;
  };

  for (;;) {
    const heads: number[] = [];
    const dirs: Dir[] = [];
    const deps: number[] = [];
    const ws: number[] = [];
    for (let c = 0; c < n; c++) {
      if (own[c] !== UNASSIGNED) continue;
      for (let d = 0; d < 4; d++) {
        const back = step(c, (d + 2) & 3);
        if (back < 0 || own[back] !== UNASSIGNED) continue;
        let dep = 0;
        let mirrors = 0;
        stampId++;
        const clear = walk(w, h, cells, c, d as Dir, (m) => {
          if (own[m] === UNASSIGNED || cells[m] === Cell.Wall || stamp[m] === stampId) return false;
          stamp[m] = stampId;
          if (own[m] >= 0 && depth[own[m]] > dep) dep = depth[own[m]];
          if (isMirror(cells[m])) mirrors++;
          return true;
        });
        if (!clear) continue;
        // Matala: suositaan heti vapaita. Syvä: suositaan pitkän ketjun jatkoa.
        const shallow = 1 / (1 + 3 * dep);
        const deep = dep === 0 ? 0.01 : dep * dep;
        let weight = shallow * (1 - p.depth) + deep * p.depth;
        // Ahtaasta paikasta aloittaminen jättää vähemmän yksinäisiä ruutuja.
        if (freeNeighbours(c) === 1) weight *= 2.5;
        if (mirrors > 0) weight *= 12;
        heads.push(c);
        dirs.push(d as Dir);
        deps.push(dep);
        ws.push(weight);
      }
    }
    if (heads.length === 0) break;

    const pick = rng.weighted(ws);
    const id = arrows.length;
    const dir = dirs[pick];
    const body = [heads[pick]]; // kärjestä häntään
    own[heads[pick]] = id;
    const target = rng.int(p.lenMin, p.lenMax);
    let d = (dir + 2) & 3;
    let cur = step(heads[pick], d);
    own[cur] = id;
    body.push(cur);
    while (body.length < target) {
      const opts: number[] = [];
      const ow: number[] = [];
      for (let k = 0; k < 4; k++) {
        const m = step(cur, k);
        if (m < 0 || own[m] !== UNASSIGNED) continue;
        const fn = freeNeighbours(m);
        const tight = fn === 0 ? 6 : fn === 1 ? 3 : fn === 2 ? 1.4 : 1;
        opts.push(k);
        ow.push((k === d ? 1.02 - p.turn : 0.02 + p.turn * 0.5) * tight);
      }
      if (opts.length === 0) break;
      d = opts[rng.weighted(ow)];
      cur = step(cur, d);
      own[cur] = id;
      body.push(cur);
    }
    arrows.push({ id, cells: body.reverse(), dir });
    depth.push(deps[pick] + 1);

    for (const b of [...arrows[id].cells]) {
      for (let k = 0; k < 4; k++) {
        const m = step(b, k);
        if (m >= 0 && own[m] === UNASSIGNED && freeNeighbours(m) === 0 && !absorb(m, false)) own[m] = EMPTY;
      }
    }
  }
  // Seinien taakse jääneet ruudut, joista ei löytynyt kärkeä.
  for (let again = true; again; ) {
    again = false;
    for (let c = 0; c < n; c++) if (own[c] === UNASSIGNED && absorb(c, true)) again = true;
  }
  return arrows;
}

const renumber = (arrows: Arrow[]): Arrow[] => arrows.map((a, i) => ({ ...a, id: i }));

/** Montako muuta nuolta kukin nuoli estää suoraan. */
function blockingCounts(level: Level): number[] {
  const occ = new Map<number, number>();
  for (const a of level.arrows) for (const c of a.cells) occ.set(c, a.id);
  const counts = level.arrows.map(() => 0);
  for (const a of level.arrows) {
    const hit = new Set<number>();
    walk(level.w, level.h, level.cells, a.cells[a.cells.length - 1], a.dir, (c) => {
      const o = occ.get(c);
      if (o !== undefined) hit.add(o);
      return true;
    });
    for (const o of hit) counts[o]++;
  }
  return counts;
}

/** Harvennus opetustasoille. Nuolen poistaminen ei voi rikkoa ratkaistavuutta. */
function thin(level: Level, open: number, p: GenParams): Level {
  let cur = level;
  for (;;) {
    const s = solve(cur);
    const filled = cur.arrows.reduce((k, a) => k + a.cells.length, 0);
    if (s.waves[0].length >= p.free * cur.arrows.length) return cur;
    const counts = blockingCounts(cur);
    let worst = 0;
    counts.forEach((c, i) => {
      if (c > counts[worst]) worst = i;
    });
    if ((filled - cur.arrows[worst].cells.length) / open < p.minFill) return cur;
    cur = { ...cur, arrows: renumber(cur.arrows.filter((_, i) => i !== worst)) };
  }
}

/** Lisää lukot ja avaimet. Jokainen pari tarkistetaan ratkaisijalla, joten
 *  lukko ei koskaan synnytä sykliä (avain ei voi olla oman lukkonsa takana). */
function addLocks(rng: Rng, level: Level, colors: number, perKey: number, keyDepth: number): void {
  const used = new Set<number>();
  for (let color = 0; color < colors; color++) {
    const waves = solve(level).waves;
    const waveOf: number[] = [];
    waves.forEach((ids, k) => ids.forEach((id) => (waveOf[id] = k)));
    const candidates = level.arrows.filter((a) => !used.has(a.id));
    if (candidates.length < 2) return;
    const mid = waves.length * keyDepth;
    const keyW = candidates.map((a) => {
      const off = 1 + Math.abs(waveOf[a.id] - mid);
      return 1 / (off * off * off);
    });
    const key = candidates[rng.weighted(keyW)];
    key.key = color;
    used.add(key.id);
    let locked = 0;
    for (let t = 0; t < 40 && locked < perKey; t++) {
      const pool = candidates.filter((a) => !used.has(a.id));
      if (pool.length === 0) break;
      // Lukitaan mieluiten nuoli, joka olisi muuten avainta aiemmin vapaa.
      const a = pool[rng.weighted(pool.map((q) => (waveOf[q.id] <= waveOf[key.id] ? 5 : 1)))];
      a.lock = color;
      if (solve(level).solvable) {
        used.add(a.id);
        locked++;
      } else delete a.lock;
    }
    if (locked === 0) {
      delete key.key;
      used.delete(key.id);
    }
  }
}

function addMirrors(rng: Rng, w: number, h: number, cells: number[], count: number): void {
  const spots: number[] = [];
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) if (cells[y * w + x] === Cell.Open) spots.push(y * w + x);
  const placed: number[] = [];
  for (let t = 0; t < count * 20 && placed.length < count && spots.length; t++) {
    const c = rng.pick(spots);
    const near = placed.some((q) => Math.abs((q % w) - (c % w)) + Math.abs(Math.floor(q / w) - Math.floor(c / w)) < 3);
    if (near) continue;
    cells[c] = rng.next() < 0.5 ? Cell.Slash : Cell.Backslash;
    placed.push(c);
  }
}

/** Nuolet, joiden poistumisreitti kulkee kääntölaatan kautta. */
export function mirrorUsers(level: Level): number[] {
  return level.arrows
    .filter((a) => {
      let hit = false;
      walk(level.w, level.h, level.cells, a.cells[a.cells.length - 1], a.dir, (c) => {
        if (isMirror(level.cells[c])) hit = true;
        return level.cells[c] !== Cell.Wall;
      });
      return hit;
    })
    .map((a) => a.id);
}

function score(level: Level, open: number, p: GenParams): number {
  const s = solve(level);
  if (!s.solvable) return -Infinity;
  const count = level.arrows.length;
  const fill = level.arrows.reduce((k, a) => k + a.cells.length, 0) / open;
  const short = level.arrows.filter((a) => a.cells.length < p.lenMin).length / count;
  const freeErr = Math.abs(s.waves[0].length / count - p.free);
  let v = -freeErr * 3 - short * 0.8 + p.depth * (s.waves.length / count) * 2;
  if (p.minFill >= 1) v += fill * 4;
  if (p.mirrors) {
    const users = mirrorUsers(level).length;
    v += users === 0 ? -5 : Math.min(users / p.mirrors, 1.5);
  }
  if (p.showcase && p.showcase(level).length === 0) v -= 10;
  if (p.locks) v += level.arrows.filter((a) => a.lock !== undefined).length === 0 ? -5 : 0;
  return v;
}

/** Nuolet, jotka liukuvat laudan aukon yli takaisin laudalle. */
export function gapCrossers(level: Level): number[] {
  return level.arrows
    .filter((a) => {
      let gap = false;
      let back = false;
      walk(level.w, level.h, level.cells, a.cells[a.cells.length - 1], a.dir, (c) => {
        if (level.cells[c] === Cell.Void) gap = true;
        else if (gap) back = true;
        return true;
      });
      return back;
    })
    .map((a) => a.id);
}

/** Täydellä laudalla mikään nuoli ei voi alussa kulkea laatan tai aukon läpi.
 *  Poistetaan yhden sellaisen nuolen esteet, jotta uutuuden näkee heti. */
function clearShowcase(level: Level, ids: number[]): Level {
  let best: Set<number> | null = null;
  for (const id of ids) {
    const a = level.arrows[id];
    const inWay = new Set<number>();
    walk(level.w, level.h, level.cells, a.cells[a.cells.length - 1], a.dir, (c) => {
      const o = level.arrows.find((q) => q.cells.includes(c));
      if (o) inWay.add(o.id);
      return true;
    });
    if (!best || inWay.size < best.size) best = inWay;
  }
  return best ? { ...level, arrows: renumber(level.arrows.filter((a) => !best.has(a.id))) } : level;
}

/** Generoi tason. Jokainen ehdokas ajetaan ratkaisijan läpi ennen hyväksymistä. */
export function generate(seed: number, p: GenParams): Level {
  let best: Level | null = null;
  let bestScore = -Infinity;
  for (let t = 0; t < p.tries || (best === null && t < p.tries + 50); t++) {
    const rng = new Rng((seed + Math.imul(t, 0x9e3779b1)) >>> 0);
    const cells = p.makeCells ? p.makeCells(rng, p.w, p.h) : new Array<number>(p.w * p.h).fill(Cell.Open);
    if (p.mirrors) addMirrors(rng, p.w, p.h, cells, p.mirrors);
    const open = cells.filter((c) => c === Cell.Open).length;
    let level: Level = { w: p.w, h: p.h, cells, arrows: carve(rng, p.w, p.h, cells, p) };
    if (level.arrows.length === 0) continue;
    if (p.minFill < 1) level = thin(level, open, p);
    if (p.showcase) level = clearShowcase(level, p.showcase(level));
    if (p.locks) addLocks(rng, level, p.locks, p.lockedPerKey ?? 1, p.keyDepth ?? 0.45);
    const v = score(level, open, p);
    if (v > bestScore) {
      best = level;
      bestScore = v;
    }
  }
  if (!best) throw new Error(`Tason generointi epäonnistui (siemen ${seed})`);
  return best;
}
