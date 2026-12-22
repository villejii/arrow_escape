export interface Palette {
  dark: boolean;
  bg: string;
  panel: string;
  dot: string;
  text: string;
  soft: string;
  accent: string;
  onAccent: string;
  warn: string;
  wall: string;
  wallEdge: string;
  mirror: string;
  mirrorBar: string;
  tones: string[];
  locks: string[];
}

/** Värimaailman sävyt: [perussävy, korostus]. Vaihtuu kymmenen tason välein. */
const WORLDS: [number, number][] = [
  [205, 172], // järvi
  [262, 330], // kanerva
  [150, 95], // sammal
  [22, 12], // savi
  [228, 265], // hämärä
  [184, 30], // laguuni
];

const hsl = (h: number, s: number, l: number) => `hsl(${(h + 360) % 360} ${s}% ${l}%)`;

export function palette(world: number, dark: boolean): Palette {
  const [h, a] = WORLDS[world % WORLDS.length];
  return dark
    ? {
        dark,
        bg: hsl(h, 24, 10), panel: hsl(h, 22, 14.5), dot: hsl(h, 18, 25),
        text: hsl(h, 25, 92), soft: hsl(h, 14, 66),
        accent: hsl(a, 58, 66), onAccent: hsl(a, 45, 10), warn: hsl(8, 85, 68),
        wall: hsl(h, 12, 45), wallEdge: hsl(h, 14, 30),
        mirror: hsl(h + 180, 42, 34), mirrorBar: hsl(h + 180, 80, 86),
        tones: [hsl(h, 38, 84), hsl(h + 22, 36, 72), hsl(h - 24, 34, 64), hsl(h + 6, 22, 58)],
        locks: ['hsl(40 90% 60%)', 'hsl(325 75% 70%)', 'hsl(165 60% 52%)'],
      }
    : {
        dark,
        bg: hsl(h, 32, 94), panel: hsl(h, 45, 98.5), dot: hsl(h, 22, 84),
        text: hsl(h, 32, 20), soft: hsl(h, 16, 42),
        accent: hsl(a, 52, 38), onAccent: '#fff', warn: hsl(8, 78, 56),
        wall: hsl(h, 14, 70), wallEdge: hsl(h, 14, 60),
        mirror: hsl(h + 180, 62, 82), mirrorBar: hsl(h + 180, 60, 36),
        tones: [hsl(h, 38, 23), hsl(h + 22, 34, 36), hsl(h - 24, 36, 40), hsl(h + 6, 22, 47)],
        locks: ['hsl(35 92% 45%)', 'hsl(325 65% 50%)', 'hsl(168 75% 32%)'],
      };
}
