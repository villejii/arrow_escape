// Etsii valmiiksi jokaisen tason ja Päivän pulman ensimmäisen kelpaavan
// yrityksen, ettei puhelimen tarvitse hakea. Käyttö: npm run levels
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const LEVELS = 1000;
if (isMainThread) {
  const { module: m } = await runnerImport('/src/core/levels.ts');
  const jobs = [...Array.from({ length: LEVELS }, (_, i) => ['level', i]), ...Array.from({ length: m.DAYS }, (_, i) => ['daily', i])];
  const out = { level: [], daily: [] };
  const total = jobs.length;
  let done = 0;
  // Isoimmat ensin, jotta säikeet valmistuvat yhtä aikaa.
  jobs.reverse();
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    const next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { resolve(); void w.terminate(); } };
    w.on('message', (r) => {
      if (r) { out[r[0]][r[1]] = r[2]; if (++done % 200 === 0) console.log(`${done}/${total}`); }
      next();
    });
    w.on('error', reject);
  })));
  const rows = (a) => a.join(',').replace(/((?:\d+,){20})/g, '$1\n  ');
  writeFileSync('src/core/attempts.ts', `// Tuotettu komennolla npm run levels. Älä muokkaa käsin.
export const ATTEMPTS: readonly number[] = [
  ${rows(out.level)},
];
export const DAILY_ATTEMPTS: readonly number[] = [
  ${rows(out.daily)},
];
`);
} else {
  const { module: l } = await runnerImport('/src/core/levels.ts');
  const { module: g } = await runnerImport('/src/core/generator.ts');
  parentPort.on('message', ([kind, i]) => {
    const r = kind === 'level' ? g.generate(l.levelSeed(i + 1), l.levelParams(i + 1)) : g.generate(l.dailySeed(i), l.dailyParams(i));
    parentPort.postMessage([kind, i, r.t]);
  });
  parentPort.postMessage(null);
}
