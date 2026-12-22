import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Kirjoittaa sw.js:n, joka tallentaa koko pelin offline-käyttöön. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const pub = readdirSync('public');
      const hash = createHash('sha256');
      for (const [name, f] of Object.entries(bundle)) hash.update(name).update(f.type === 'chunk' ? f.code : f.source);
      for (const f of pub) hash.update(readFileSync(`public/${f}`));
      const tpl = readFileSync('src/sw.js', 'utf8');
      hash.update(tpl);
      const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...pub];
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: tpl.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files)),
      });
    },
  };
}

export default defineConfig({
  // GitHub Pages: https://<käyttäjä>.github.io/arrow_escape/
  base: '/arrow_escape/',
  build: { target: 'es2020' },
  plugins: [serviceWorker()],
});
