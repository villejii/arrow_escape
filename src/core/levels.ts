import { generate, type GenParams } from './generator';
import { hashSeed } from './rng';
import type { Level } from './types';

/** Kasvata, jos generaattorin muutos muuttaa tasoja: keskeneräinen lauta
 *  hylätään silloin tallennuksesta (tähdet säilyvät). */
export const GEN_VERSION = 1;

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

/** Vaikeuden sahalaita kymmenikön sisällä; kymmenes on iso lauta. */
const SAW = [0.1, 0.4, 0.65, 0.3, 0.55, 0.85, 0.35, 0.65, 1, 0.6];

export const isBig = (n: number) => n % 10 === 0;

const TUTORIAL = [
  [5, 6], [5, 6], [5, 7], [6, 7], [6, 7], [6, 8], [6, 8], [7, 8], [7, 9],
] as const;

export function levelParams(n: number): GenParams {
  const saw = SAW[(n - 1) % 10];
  if (n < 10) {
    const [w, h] = TUTORIAL[n - 1];
    return {
      w, h, lenMin: 2, lenMax: n < 4 ? 3 : 4, turn: n < 3 ? 0.1 : 0.3,
      depth: 0, free: lerp(1, 0.65, (n - 1) / 8), minFill: lerp(0.5, 0.8, (n - 1) / 8), tries: 12,
    };
  }
  if (isBig(n)) {
    const k = n / 10;
    const w = k === 1 ? 14 : k === 2 ? 17 : Math.min(24, 20 + Math.floor((k - 3) / 4));
    const h = k === 1 ? 20 : k === 2 ? 25 : Math.min(36, 30 + Math.floor((k - 3) / 3));
    return {
      w, h, lenMin: 3, lenMax: Math.min(22, 7 + k * 2), turn: 0.35,
      depth: lerp(0.05, 0.7, (k - 1) / 9), free: lerp(0.45, 0.14, (k - 1) / 9), minFill: 1, tries: 3,
    };
  }
  // Yhteinen kasvukäyrä: tasot 11–30 nopeasti, sen jälkeen loivemmin.
  const g = n <= 30 ? lerp(0, 0.4, (n - 11) / 19) : n <= 100 ? lerp(0.4, 0.8, (n - 31) / 69) : lerp(0.8, 1, (n - 101) / 200);
  const w = Math.round(lerp(7, 15, g) + (saw - 0.5) * 3);
  return {
    w, h: Math.round(w * 1.35), lenMin: 3, lenMax: Math.round(lerp(6, 16, g) + saw * 4),
    turn: lerp(0.25, 0.5, g * 0.6 + saw * 0.4), depth: lerp(0.05, 1, g * 0.5 + saw * 0.5),
    free: lerp(0.5, 0.1, g * 0.4 + saw * 0.6), minFill: 1, tries: 8,
  };
}

export function makeLevel(n: number): Level {
  return generate(hashSeed(`nuolipako:${n}`), levelParams(n));
}
