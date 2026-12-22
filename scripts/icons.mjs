// Piirtää sovelluskuvakkeet: npm run icons
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const svg = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="100%" height="100%">
<rect width="120" height="120" fill="#23465a"/>
<g transform="translate(60 60) scale(${scale}) translate(-66 -54)" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="12">
<path stroke="#f3f8fa" d="M22 94V52a10 10 0 0 1 10-10h16a10 10 0 0 0 10-10V26"/><path fill="#f3f8fa" stroke="#f3f8fa" stroke-width="5" d="M58 9l12 17H46z"/>
<path stroke="#6fd3c0" d="M48 94V78a10 10 0 0 1 10-10h34"/><path fill="#6fd3c0" stroke="#6fd3c0" stroke-width="5" d="M111 68L94 56v24z"/>
</g></svg>`;
const b = await chromium.launch();
for (const [name, size, scale] of [['icon-192', 192, 0.82], ['icon-512', 512, 0.82], ['icon-maskable-512', 512, 0.66], ['apple-touch-icon', 180, 0.76]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<body style="margin:0;height:100vh">${svg(scale)}`);
  await p.screenshot({ path: `public/${name}.png` });
}
await b.close();
