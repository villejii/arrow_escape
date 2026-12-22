// Pelaa tasoja läpi oikeilla kosketuksilla puhelimen kokoisessa näkymässä.
// Käyttö: npm run build && npm run e2e [-- 1,11,31]   Kuvat: .shots/
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const levels = (process.argv[2] ?? '1,2,3,5,9,10,15,20,29,30,31,33,45,60,61,62,79,100,101,106,150,200,1005,daily').split(',');
mkdirSync('.shots', { recursive: true });
const server = await preview({ preview: { port: 4199 }, logLevel: 'error' });
const url = 'http://localhost:4199/arrow_escape/?debug';
const browser = await chromium.launch();
let failed = 0;

export const saveAt = (n, extra = {}) => ({
  v: 2,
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

/** Napauttaa nuolta oikealla kosketuksella kohdasta, joka osuu juuri siihen. */
async function tap(page, id) {
  const s = await spot(page, id);
  if (!s) throw new Error(`nuoleen ${id} ei osu`);
  await page.touchscreen.tap(s.x, s.y);
}
const spot = (page, id) =>
  page.evaluate((id) => {
    const v = app.view;
    for (const c of v.board.cellsOf(id).reverse()) {
      const s = v.toScreen((c % v.level.w) + 0.5, Math.floor(c / v.level.w) + 0.5);
      if (document.elementFromPoint(s.x, s.y)?.tagName === 'CANVAS' && v.pick(s.x, s.y) === id) return s;
    }
    return null;
  }, id);
const plan = (page) => page.evaluate(() => solveFrom(app.view.board));
const solveAll = async (page) => {
  const p = await plan(page);
  for (const id of p) await tap(page, id);
  return p.length;
};

async function play(name) {
  const daily = name === 'daily';
  const n = daily ? 40 : Number(name);
  const page = await open(n, n % 2 ? 'light' : 'dark');
  await page.locator(daily ? '.daily' : '.primary').tap();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `.shots/taso-${name}.png` });
  const taps = await solveAll(page);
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
  const st = () => page.evaluate(() => ({ left: app.view.board.remaining, off: app.view.board.off.join(), undos: app.undos, z: app.view.zoom, cx: app.view.cx }));
  const ok = (c, msg) => { if (c) console.log('✓', msg); else { failed++; console.log('✗', msg); } };
  const find = (kind) => page.evaluate((kind) => {
    const b = app.view.board;
    return b.off.findIndex((_, i) => { const p = b.probe(i); return kind === 'stay' ? p.kind === 'slide' && p.steps > 0 : p.kind === 'slide' && p.steps === 0; });
  }, kind);
  const start = await st();
  await tap(page, await find('blocked'));
  await page.waitForTimeout(500);
  let q = await st();
  ok(q.off === start.off, 'tukossa oleva nuoli ei liiku');
  const mover = await find('stay');
  await tap(page, mover);
  await page.waitForTimeout(700);
  await page.screenshot({ path: '.shots/jaanyt.png' });
  q = await st();
  ok(q.off !== start.off && q.left === start.left, 'estetty nuoli liukuu esteeseen ja jää');
  await page.locator('.undo').tap();
  await page.waitForTimeout(500);
  q = await st();
  ok(q.off === start.off && q.undos === 1, 'peruminen palauttaa nuolen');

  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const drag = async (a, b) => {
    await touch('touchStart', a);
    for (let i = 1; i <= 8; i++) await touch('touchMove', a.map(([x, y], k) => [x + ((b[k][0] - x) * i) / 8, y + ((b[k][1] - y) * i) / 8]));
    await touch('touchEnd', []);
  };
  const s = await spot(page, mover);
  await touch('touchStart', [[s.x, s.y]]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.shots/esikatselu.png' });
  await touch('touchMove', [[s.x + 40, s.y + 20]]);
  await touch('touchEnd', []);
  ok((await st()).off === start.off, 'pois raahaaminen peruu napautuksen');
  await drag([[180, 400], [210, 440]], [[90, 300], [300, 540]]);
  q = await st();
  ok(q.z > 1.2 && q.off === start.off, `nipistys zoomaa (${q.z.toFixed(2)}×)`);
  await page.screenshot({ path: '.shots/zoom.png' });
  const cx = q.cx;
  await drag([[200, 400]], [[120, 400]]);
  await page.waitForTimeout(700);
  q = await st();
  ok(q.cx > cx + 0.5 && q.off === start.off, 'raahaus panoroi zoomattuna');
  await page.locator('.tool').last().tap();
  await page.waitForTimeout(500);
  const next = (await plan(page))[0];
  await page.locator('.tool.wide').last().tap();
  ok((await page.evaluate(() => app.view.hintId)) === next, 'vihje näyttää ratkaisun seuraavan siirron');
  await page.waitForTimeout(400);
  await page.screenshot({ path: '.shots/vihje.png' });
  await tap(page, next);
  const before = await st();
  await page.reload();
  await page.locator('.primary').tap();
  q = await st();
  ok(q.off === before.off && q.undos === 1, 'keskeneräinen lauta jatkuu uudelleenlatauksen jälkeen');
  await page.context().close();
}

/** Kello: kulkee, seisoo valikossa ja taustalla, ennätys tallentuu. */
async function timer() {
  const page = await open(4);
  const ms = () => page.evaluate(() => app.elapsed());
  const hide = (h) => page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, h);
  const still = async (msg) => {
    const a = await ms();
    await page.waitForTimeout(400);
    if ((await ms()) !== a) throw new Error(`kello käy: ${msg}`);
    return a;
  };
  await page.locator('.primary').tap();
  await page.waitForTimeout(1300);
  if ((await page.locator('.clock').textContent()) !== '0:01') throw new Error('kello ei näytä 0:01');
  await page.locator('header button').last().tap();
  if ((await ms()) > 700) throw new Error('Alusta ei nollannut kelloa');
  await page.waitForTimeout(900);
  await tap(page, (await plan(page))[0]);
  await hide(true);
  await still('taustalla');
  await hide(false);
  await page.waitForTimeout(200);
  await page.locator('header button').first().tap();
  const a = await still('valikossa');
  await page.reload();
  await page.locator('.primary').tap();
  if (Math.abs((await ms()) - a) > 700) throw new Error('aika ei jatkunut latauksen jälkeen');
  await solveAll(page);
  await page.locator('.sheet .time').waitFor();
  await page.evaluate(() => (app.save.best[4] = 999));
  await page.locator('.sheet .plain').first().tap();
  if ((await ms()) > 700) throw new Error('uusi yritys ei nollannut kelloa');
  await solveAll(page);
  await page.locator('.sheet .time').waitFor();
  const text = await page.locator('.sheet .time').textContent();
  if (!text.includes('ennätys')) throw new Error('ennätys puuttuu: ' + text);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: '.shots/aika.png' });
  console.log('✓ kello kulkee, pysähtyy, jatkuu ja kirjaa ennätyksen');
  await page.context().close();
}

/** Naksuttelee umpimähkään, kunnes jää jumiin; vihje ja peruminen pelastavat. */
async function stuck() {
  const page = await open(16);
  await page.locator('.primary').tap();
  await page.waitForTimeout(700);
  for (let round = 0; round < 40; round++) {
    let id;
    while ((id = await page.evaluate((r) => { const m = app.view.board.moves(); return m.length ? m[(r * 7 + m.length) % m.length] : -1; }, round)) >= 0) await tap(page, id);
    if (await page.evaluate(() => app.view.board.stuck)) break;
    await page.evaluate((n) => app.play(n), 17 + round);
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: '.shots/jumissa.png' });
  if (!(await page.locator('.toast').textContent()).includes('Jumissa')) throw new Error('jumia ei kerrottu');
  await page.locator('.tool.wide').last().tap();
  const n = Number((await page.locator('.undo').textContent()).match(/\d+/)?.[0] ?? 1);
  await page.screenshot({ path: '.shots/ei-tieta.png' });
  await page.locator('.undo').tap({ force: true });
  await solveAll(page);
  await page.locator('.sheet').waitFor();
  if ((await page.locator('.result .star.on').count()) !== 2) throw new Error('apua käyttäneestä pelistä pitäisi tulla 2 tähteä');
  console.log(`✓ jumista pääsee: vihje neuvoi perumaan ${n} siirtoa, taso meni läpi`);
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
    await g.waitForTimeout(600);
    await tap(g, (await plan(g))[0]);
    await g.waitForTimeout(150);
    await g.screenshot({ path: `.shots/liuku-${scheme}.png` });
    await solveAll(g);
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
  await solveAll(page);
  await page.locator('.sheet').waitFor();
  console.log('✓ manifest, service worker ja peli ilman verkkoa');
  await ctx.close();
}

// Kolme työjonoa rinnakkain.
const jobs = levels[0] === 'offline' ? [offline] : [offline, timer, stuck, interactions, screens, ...levels.map((l) => () => play(l))];
await Promise.all([0, 1, 2].map(async () => {
  for (let j; (j = jobs.shift()); )
    await j().catch((e) => { failed++; console.log('✗', e.message.split('\n')[0]); });
}));
await browser.close();
await server.close();
console.log(failed ? `${failed} virhettä` : 'Kaikki kunnossa');
process.exit(failed ? 1 : 0);
