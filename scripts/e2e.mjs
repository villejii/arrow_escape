// Pelaa tasoja läpi oikeilla kosketuksilla puhelimen kokoisessa näkymässä.
// Käyttö: npm run build && npm run e2e [-- 1,11,31]   Kuvat: .shots/
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const levels = (process.argv[2] ?? '1,2,5,9,10,11,15,20,29,30,31,33,45,60,61,62,75,90,101,102,125,150,daily').split(',');
mkdirSync('.shots', { recursive: true });
const server = await preview({ preview: { port: 4199 }, logLevel: 'error' });
const url = 'http://localhost:4199/arrow_escape/?debug';
const browser = await chromium.launch();
let failed = 0;

export const saveAt = (n, extra = {}) => ({
  v: 1,
  stars: Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [i + 1, 1 + ((i * 7) % 3)])),
  settings: { sound: true, haptics: true, theme: 'auto' },
  ...extra,
});

async function open(n, scheme = 'light') {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: scheme, serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => { failed++; console.log('  VIRHE', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { failed++; console.log('  VIRHE', m.text()); } });
  await page.addInitScript((s) => { if (!localStorage.nuolipako) localStorage.nuolipako = s; }, JSON.stringify(saveAt(n)));
  await page.goto(url);
  return page;
}

/** Piste, josta napautus osuu annettuun (tai ensimmäiseen vapaaseen) nuoleen. */
const target = (page, want) =>
  page.evaluate((want) => {
    const v = app.view;
    const ids = want === 'blocked' ? v.level.arrows.map((a) => a.id).filter((i) => v.board.alive[i] && v.board.probe(i).kind === 'blocked') : v.board.freeArrows();
    for (const id of ids)
      for (const c of [...v.level.arrows[id].cells].reverse()) {
        const s = v.toScreen((c % v.level.w) + 0.5, Math.floor(c / v.level.w) + 0.5);
        const el = document.elementFromPoint(s.x, s.y);
        if (el?.tagName === 'CANVAS' && v.pick(s.x, s.y) === id) return s;
      }
    return null;
  }, want);

async function play(name) {
  const daily = name === 'daily';
  const n = daily ? 40 : Number(name);
  const page = await open(n, n % 2 ? 'light' : 'dark');
  await page.locator(daily ? '.daily' : '.primary').tap();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `.shots/taso-${name}.png` });
  let taps = 0;
  for (;;) {
    const left = await page.evaluate(() => app.view.board.remaining);
    if (!left) break;
    const s = await target(page);
    if (!s) throw new Error(`taso ${name}: ei vapaata nuolta, jäljellä ${left}`);
    await page.touchscreen.tap(s.x, s.y);
    if (++taps > 400) throw new Error(`taso ${name}: ei etene`);
  }
  await page.locator('.sheet').waitFor({ timeout: 5000 });
  const on = await page.locator('.result .star.on').count();
  if (on !== 3) throw new Error(`taso ${name}: ${on} tähteä virheettömästä pelistä`);
  console.log(`✓ taso ${name}: ${taps} napautusta`);
  await page.context().close();
}

async function interactions() {
  const page = await open(30);
  await page.locator('.primary').tap();
  await page.waitForTimeout(800);
  const st = () => page.evaluate(() => ({ left: app.view.board.remaining, m: app.mistakes, z: app.view.zoom, cx: app.view.cx }));
  const ok = (c, msg) => { if (c) console.log('✓', msg); else { failed++; console.log('✗', msg); } };
  const start = await st();
  // Virhe: tömähdys, ei poistoa
  let s = await target(page, 'blocked');
  await page.touchscreen.tap(s.x, s.y);
  await page.waitForTimeout(160);
  await page.screenshot({ path: '.shots/tomahdys.png' });
  await page.waitForTimeout(900);
  let q = await st();
  ok(q.left === start.left && q.m === 1, 'estetty nuoli tömähtää ja palaa');
  // Raahaus ei ole napautus; nipistys zoomaa; zoomattuna raahaus panoroi
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const drag = async (a, b) => {
    await touch('touchStart', a);
    for (let i = 1; i <= 8; i++) await touch('touchMove', a.map(([x, y], k) => [x + ((b[k][0] - x) * i) / 8, y + ((b[k][1] - y) * i) / 8]));
    await touch('touchEnd', []);
  };
  s = await target(page);
  await drag([[s.x, s.y]], [[s.x + 40, s.y + 20]]);
  q = await st();
  ok(q.left === start.left && q.m === 1, 'raahaus ei laukaise napautusta');
  await drag([[180, 400], [210, 440]], [[90, 300], [300, 540]]);
  q = await st();
  ok(q.z > 1.5 && q.left === start.left && q.m === 1, `nipistys zoomaa (${q.z.toFixed(2)}×)`);
  await page.screenshot({ path: '.shots/zoom.png' });
  const cx = q.cx;
  await drag([[200, 400]], [[120, 400]]);
  await page.waitForTimeout(700);
  q = await st();
  ok(q.cx > cx + 1 && q.left === start.left && q.m === 1, 'raahaus panoroi zoomattuna');
  s = await target(page);
  await page.touchscreen.tap(s.x, s.y);
  q = await st();
  ok(q.left === start.left - 1, 'napautus toimii zoomattuna');
  await page.locator('.tool.wide').tap();
  ok(await page.evaluate(() => app.view.board.isFree(app.view.hintId)), 'vihje korostaa vapaan nuolen');
  await page.waitForTimeout(500);
  await page.screenshot({ path: '.shots/vihje.png' });
  await page.reload();
  await page.locator('.primary').tap();
  q = await st();
  ok(q.left === start.left - 1 && q.m === 1, 'keskeneräinen lauta jatkuu uudelleenlatauksen jälkeen');
  await page.context().close();
}

async function screens() {
  for (const scheme of ['light', 'dark']) {
    const page = await open(37, scheme);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `.shots/alku-${scheme}.png` });
    await page.locator('.card').first().tap();
    await page.screenshot({ path: `.shots/tasot-${scheme}.png` });
    await page.locator('header button').tap();
    await page.locator('.card').last().tap();
    await page.screenshot({ path: `.shots/asetukset-${scheme}.png` });
    await page.context().close();
    const g = await open(3, scheme);
    await g.locator('.primary').tap();
    const s = await target(g, 'free');
    await g.waitForTimeout(500);
    if (s) await g.touchscreen.tap(s.x, s.y);
    await g.waitForTimeout(150);
    await g.screenshot({ path: `.shots/liuku-${scheme}.png` });
    for (let p; (p = await target(g)); ) await g.touchscreen.tap(p.x, p.y);
    await g.waitForTimeout(650);
    await g.screenshot({ path: `.shots/aalto-${scheme}.png` });
    await g.locator('.sheet').waitFor();
    await g.waitForTimeout(1300);
    await g.screenshot({ path: `.shots/voitto-${scheme}.png` });
    await g.locator('.sheet .primary').tap();
    if ((await g.locator('.status b').textContent()) !== 'Taso 4') throw new Error('Seuraava ei vie tasolle 4');
    await g.context().close();
  }
}

/** Asennettavuus ja offline: lataa kerran, katkaisee verkon, pelaa tason. */
async function offline() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(url);
  const m = await page.evaluate(async () => {
    const r = await fetch(document.querySelector('link[rel=manifest]').href);
    const j = await r.json();
    const icons = await Promise.all(j.icons.map(async (i) => (await fetch(new URL(i.src, r.url))).headers.get('content-type')));
    await navigator.serviceWorker.ready;
    return { start: new URL(j.start_url, r.url).pathname, icons, scope: (await navigator.serviceWorker.getRegistration()).scope };
  });
  if (m.start !== '/arrow_escape/' || !m.scope.endsWith('/arrow_escape/') || m.icons.some((t) => t !== 'image/png')) throw new Error('manifest: ' + JSON.stringify(m));
  page.on('requestfailed', (r) => console.log('  epäonnistui', r.url(), r.failure()?.errorText));
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.goto(url);
  await page.locator('.primary').tap();
  for (let p; (p = await target(page)); ) await page.touchscreen.tap(p.x, p.y);
  await page.locator('.sheet').waitFor();
  console.log('✓ manifest, service worker ja peli ilman verkkoa');
  await ctx.close();
}

// Kolme työjonoa rinnakkain.
const jobs = levels[0] === 'offline' ? [offline] : [offline, interactions, screens, ...levels.map((l) => () => play(l))];
await Promise.all([0, 1, 2].map(async () => {
  for (let j; (j = jobs.shift()); )
    await j().catch((e) => { failed++; console.log('✗', e.message.split('\n')[0]); });
}));
await browser.close();
await server.close();
console.log(failed ? `${failed} virhettä` : 'Kaikki kunnossa');
process.exit(failed ? 1 : 0);
