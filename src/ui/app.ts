import { completeDaily, dayKey, liveStreak } from '../daily';
import { Board, solveFrom } from '../core/board';
import { GEN_VERSION, INTRO, isBig, makeDaily, makeLevel } from '../core/levels';
import { hashSeed } from '../core/rng';
import type { Level } from '../core/types';
import { Sound } from '../audio';
import { GameView } from '../game/view';
import { t } from '../i18n';
import { clock, currentLevel, fresh, load, starsFor, store, type ThemeMode } from '../storage';
import { palette, type Palette } from '../theme';
import { el, icon, star } from './dom';

type Screen = 'home' | 'levels' | 'settings' | 'game';

const PAGE = 30;

export class App {
  private save = load();
  private screen: Screen = 'home';
  private level = 1;
  /** Päivän pulman päivä, tai null, kun pelataan tasopolkua. */
  private day: string | null = null;
  private data!: Level;
  /** Tehdyt siirrot: nuoli ja kohta, josta se lähti. */
  private history: { id: number; from: number }[] = [];
  private undos = 0;
  private hints = 0;
  /** Peräkkäiset perumiset lasketaan yhdeksi. */
  private undoing = false;
  /** Montako siirtoa Peru-nappi peruu kerralla (vihje voi ehdottaa useampaa). */
  private undoCount = 1;
  /** Peräkkäiset poistumiset; peruminen ja tukkoon napautus nollaavat, aika ei. */
  private chain = 0;
  readonly sound = new Sound();
  private cache = new Map<string, Level>();
  private idle = 0;
  private page = 0;
  private dark = matchMedia('(prefers-color-scheme: dark)');

  private canvas = el('canvas', { 'aria-label': t.title });
  private ui = el('div', { class: 'ui' });
  private titleEl = el('b');
  private leftEl = el('span');
  private clockEl = el('span', { class: 'clock' });
  /** Kertynyt aika (ms) ja käynnissä olevan jakson alku; null = pysäytetty. */
  private time = 0;
  private since: number | null = null;
  /** False, jos lauta on aloitettu ennen kellon tuloa: ei ennätyksiä. */
  private timed = true;
  private undoBtn!: HTMLButtonElement;
  private zoomBtn!: HTMLButtonElement;
  readonly view: GameView;

  constructor(root: HTMLElement) {
    root.append(this.canvas, this.ui);
    const probe = el('div', { class: 'safe-probe' });
    root.append(probe);
    this.view = new GameView(
      this.canvas,
      {
        onMove: (id, from, out) => this.onMove(id, from, out),
        onBlocked: () => this.onBlocked(),
        onImpact: (moved) => {
          if (moved) this.sound.settle();
          else this.sound.thud();
          this.buzz(moved ? 14 : [22, 30, 10]);
        },
        onLocked: () => {
          this.sound.locked();
          this.buzz(12);
          this.touchIdle();
        },
        onCleared: () => this.onCleared(),
        onZoom: (z) => this.setZoomIcon(z),
      },
      () => {
        const c = getComputedStyle(probe);
        return { top: parseFloat(c.paddingTop) + 72, bottom: parseFloat(c.paddingBottom) + 96 };
      },
    );
    this.sound.enabled = this.save.settings.sound;
    // Kaappausvaiheessa, jotta ääni on hereillä ennen pelin omaa käsittelijää.
    for (const ev of ['pointerdown', 'pointerup', 'touchend']) document.addEventListener(ev, () => this.sound.unlock(), true);
    this.ui.addEventListener('click', (e) => (e.target as Element).closest('button') && this.sound.tick());
    this.dark.addEventListener('change', () => this.applyTheme());
    setInterval(() => this.since !== null && this.showClock(), 250);
    // Kello seisoo, kun peli on taustalla, ja aika jää talteen.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pauseClock();
      else if (this.screen === 'game' && this.view.board.remaining > 0) this.startClock();
    });
    this.show('home');
  }

  // --- Kello ---

  private elapsed(): number {
    return this.time + (this.since === null ? 0 : performance.now() - this.since);
  }

  private startClock(): void {
    this.since ??= performance.now();
    this.showClock();
  }

  private pauseClock(): void {
    if (this.since === null) return;
    this.time = this.elapsed();
    this.since = null;
    if (this.history.length && this.view.board.remaining > 0) this.setRun(true);
  }

  private showClock(): void {
    this.clockEl.hidden = !this.save.settings.timer;
    const s = clock(Math.floor(this.elapsed() / 1000));
    if (this.clockEl.textContent !== s) this.clockEl.textContent = s;
  }

  // --- Teema ---

  private world(): number {
    if (this.screen === 'game' && this.day) return hashSeed(this.day) % 6;
    const n = this.screen === 'game' ? this.level : currentLevel(this.save);
    return Math.floor((n - 1) / 10);
  }

  private applyTheme(): void {
    const mode = this.save.settings.theme;
    const p: Palette = palette(this.world(), mode === 'dark' || (mode === 'auto' && this.dark.matches));
    const st = document.documentElement.style;
    st.colorScheme = p.dark ? 'dark' : 'light';
    const vars: Record<string, string> = {
      bg: p.bg, panel: p.panel, text: p.text, soft: p.soft, accent: p.accent,
      'on-accent': p.onAccent, line: p.dot, star: p.locks[0],
    };
    for (const [k, v] of Object.entries(vars)) st.setProperty(`--${k}`, v);
    this.view.setPalette(p);
    // iOS lukee theme-colorin vain rgb-muodossa luotettavasti.
    const rgb = getComputedStyle(document.body).backgroundColor;
    document.querySelector('meta[name=theme-color]')!.setAttribute('content', rgb);
  }

  private buzz(p: number | number[]): void {
    if (this.save.settings.haptics && 'vibrate' in navigator) navigator.vibrate(p);
  }

  // --- Näkymät ---

  private show(s: Screen): void {
    if (this.screen === 'game') this.pauseClock();
    this.screen = s;
    clearTimeout(this.idle);
    this.canvas.style.visibility = s === 'game' ? 'visible' : 'hidden';
    this.applyTheme();
    const build = { home: () => this.home(), levels: () => this.levels(), settings: () => this.settings(), game: () => this.game() };
    this.ui.replaceChildren(...build[s]());
    this.ui.dataset.screen = s;
  }

  private iconButton(name: Parameters<typeof icon>[0], label: string, onclick: () => void, cls = 'round') {
    return el('button', { class: cls, 'aria-label': label, onclick }, icon(name));
  }

  private home(): Node[] {
    const n = currentLevel(this.save);
    const total = Object.values(this.save.stars).reduce((a, b) => a + b, 0);
    const logo = el('div', { class: 'logo', 'aria-hidden': 'true' });
    logo.innerHTML = LOGO;
    return [
      el('main', { class: 'home' },
        el('div', { class: 'hero' }, logo, el('h1', {}, t.title), el('p', {}, total ? '' : t.tagline, total ? star(true) : null, total ? t.starsTotal(total) : null)),
        el('nav', {},
          this.dailyCard(),
          el('button', { class: 'primary', onclick: () => this.play(n) }, t.play(n)),
          el('div', { class: 'row' },
            el('button', { class: 'card', onclick: () => this.openLevels() }, icon('grid'), t.levels),
            el('button', { class: 'card', onclick: () => this.show('settings') }, icon('gear'), t.settings),
          ),
        ),
      ),
    ];
  }

  private dailyCard(): Node {
    const d = this.save.daily;
    const today = dayKey();
    const done = d.last === today;
    const streak = liveStreak(d, today);
    const sub = [done ? t.dailyDone : t.dailyNew, streak > 1 && t.streak(streak)].filter(Boolean).join(' · ');
    return el('button', { class: 'daily', onclick: () => this.playDaily() },
      icon('sun'),
      el('span', { class: 'grow' }, el('b', {}, t.daily), el('small', {}, sub)),
      done && el('span', { class: 'stars' }, ...[1, 2, 3].map((k) => star(k <= d.stars))));
  }

  private topbar(title: string, back: () => void, ...right: Node[]): HTMLElement {
    return el('header', { class: 'bar' }, this.iconButton('back', t.back, back), el('h2', {}, title), ...(right.length ? right : [el('span', { class: 'round ghost' })]));
  }

  private openLevels(n = currentLevel(this.save)): void {
    this.page = Math.floor((n - 1) / PAGE);
    this.show('levels');
  }

  private levels(): Node[] {
    const cur = currentLevel(this.save);
    const first = this.page * PAGE + 1;
    const grid = el('div', { class: 'grid' });
    for (let n = first; n < first + PAGE; n++) {
      const s = this.save.stars[n] ?? 0;
      const cls = ['tile', n === cur && 'current', n > cur && 'shut', isBig(n) && 'big'].filter(Boolean).join(' ');
      grid.append(
        el('button', { class: cls, disabled: n > cur, 'aria-label': `${t.level(n)}, ${t.starsLabel(s)}`, onclick: () => this.play(n) },
          el('b', {}, String(n)),
          n < cur && el('span', { class: 'stars' }, ...[1, 2, 3].map((k) => star(k <= s))),
        ),
      );
    }
    const flip = (d: number) => {
      this.page += d;
      this.show('levels');
    };
    const prev = this.iconButton('back', t.prevPage, () => flip(-1));
    const next = this.iconButton('next', t.nextPage, () => flip(1));
    prev.disabled = this.page === 0;
    next.disabled = first + PAGE > cur + PAGE;
    return [
      this.topbar(t.levels, () => this.show('home')),
      el('main', { class: 'scroll' }, grid),
      el('footer', { class: 'bar pager' }, prev, el('span', {}, t.range(first, first + PAGE - 1)), next),
    ];
  }

  private settings(): Node[] {
    const s = this.save.settings;
    const toggle = (label: string, key: 'sound' | 'haptics' | 'timer') => {
      const b = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(s[key]) }, label, el('i'));
      b.addEventListener('click', () => {
        s[key] = !s[key];
        this.sound.enabled = s.sound;
        this.sound.unlock();
        if (key === 'haptics') this.buzz(15);
        b.setAttribute('aria-checked', String(s[key]));
        store(this.save);
      });
      return b;
    };
    const modes: [ThemeMode, string][] = [['auto', t.themeAuto], ['light', t.themeLight], ['dark', t.themeDark]];
    const seg = el('div', { class: 'segment', role: 'group', 'aria-label': t.theme });
    for (const [m, label] of modes)
      seg.append(el('button', { 'aria-pressed': String(s.theme === m), onclick: () => {
        s.theme = m;
        store(this.save);
        this.show('settings');
      } }, label));
    const zone = el('div', { class: 'danger' });
    const ask = () => zone.replaceChildren(
      el('p', {}, t.resetAsk),
      el('div', { class: 'row' },
        el('button', { class: 'card', onclick: idle }, t.resetNo),
        el('button', { class: 'card', onclick: () => {
          this.save = { ...fresh(), settings: s };
          store(this.save);
          this.show('home');
        } }, t.resetYes)),
    );
    const idle = () => zone.replaceChildren(el('button', { class: 'plain', onclick: ask }, t.reset));
    idle();
    return [
      this.topbar(t.settings, () => this.show('home')),
      el('main', { class: 'settings' },
        toggle(t.sound, 'sound'),
        toggle(t.timer, 'timer'),
        'vibrate' in navigator ? toggle(t.haptics, 'haptics') : null,
        el('div', { class: 'field' }, el('span', {}, t.theme), seg),
        zone),
    ];
  }

  // --- Peli ---

  private get(what: number | string): Level {
    const id = String(what);
    let l = this.cache.get(id);
    if (!l) {
      l = typeof what === 'number' ? makeLevel(what) : makeDaily(what);
      if (this.cache.size > 6) this.cache.clear();
      this.cache.set(id, l);
    }
    return l;
  }

  play(n: number): void {
    this.level = n;
    this.day = null;
    this.begin(n);
    // Seuraava taso valmiiksi, jotta vaihto on välitön.
    setTimeout(() => this.get(n + 1), 600);
  }

  private playDaily(day = dayKey()): void {
    this.day = day;
    this.begin(day);
  }

  private begin(what: number | string): void {
    this.data = this.get(what);
    const run = this.day ? this.save.dailyRun : this.save.run;
    this.history = [];
    this.undos = this.hints = this.chain = 0;
    this.undoing = false;
    this.time = 0;
    this.since = null;
    this.timed = true;
    let moves: number[] = [];
    if (run?.id === String(what)) {
      // Toistetaan tallennetut siirrot, jotta myös peruminen toimii jatkettaessa.
      const b = new Board(this.data);
      const history = run.moves.map((id) => ({ id, from: b.off[id], ok: b.move(id) }));
      if (history.every((m) => m.ok) && b.remaining > 0) {
        this.history = history;
        moves = run.moves;
        this.undos = run.undos;
        this.hints = run.hints;
        this.time = run.time ?? 0;
        this.timed = run.time !== undefined;
      }
    }
    this.show('game');
    this.view.load(this.data, moves);
    this.startClock();
    this.refresh();
    this.introduce();
  }

  private setRun(on: boolean): void {
    const run = on ? { id: this.day ?? String(this.level), gen: GEN_VERSION, moves: this.history.map((m) => m.id), undos: this.undos, hints: this.hints, ...(this.timed && { time: Math.round(this.elapsed()) }) } : null;
    if (this.day) this.save.dailyRun = run;
    else this.save.run = run;
    store(this.save);
  }

  /** Uuden asian esittely yhdellä lauseella ja alussa sormella. */
  private introduce(): void {
    const what = this.day || this.history.length ? undefined : INTRO[this.level];
    if (what) this.toast(t.intro[what]);
    this.touchIdle();
  }

  private toast(text: string, alarm = false, count = 1): void {
    this.ui.querySelector('.toast')?.remove();
    this.undoBtn.classList.toggle('pulse', alarm);
    this.undoCount = count;
    this.undoBtn.lastChild!.textContent = count > 1 ? t.undoMany(count) : t.undo;
    if (text) this.ui.append(el('p', { class: 'toast', role: 'status' }, text));
  }

  private game(): Node[] {
    this.titleEl.textContent = this.day ? t.daily : t.level(this.level);
    this.undoBtn = el('button', { class: 'tool wide undo', onclick: () => this.undo() }, icon('undo'), t.undo);
    this.zoomBtn = this.iconButton('zoomIn', t.zoomIn, () => this.view.toggleZoom(), 'tool');
    return [
      el('header', { class: 'bar over' }, this.iconButton('back', t.back, () => this.show('home')), el('div', { class: 'status' }, this.titleEl, el('div', { class: 'line' }, this.clockEl, this.leftEl)), this.iconButton('restart', t.restart, () => this.restart())),
      el('footer', { class: 'bar over tools' },
        this.undoBtn,
        el('button', { class: 'tool wide', onclick: () => this.hint() }, icon('hint'), t.hint),
        this.zoomBtn),
    ];
  }

  private setZoomIcon(zoomed: boolean): void {
    this.ui.classList.toggle('zoomed', zoomed);
    if (!this.zoomBtn) return;
    this.zoomBtn.replaceChildren(icon(zoomed ? 'zoomOut' : 'zoomIn'));
    this.zoomBtn.setAttribute('aria-label', zoomed ? t.zoomOut : t.zoomIn);
    this.zoomBtn.hidden = !zoomed && this.view.fitCell > 32;
  }

  private restart(): void {
    this.setRun(false);
    if (this.day) this.playDaily(this.day);
    else this.play(this.level);
  }

  private refresh(): void {
    const b = this.view.board;
    this.leftEl.textContent = b.remaining ? t.left(b.remaining) : '\u00a0';
    this.undoBtn.disabled = this.history.length === 0 || b.remaining === 0;
    if (b.stuck) {
      this.toast(t.stuck, true);
      this.sound.stuck();
    }
  }

  private onMove(id: number, from: number, out: boolean): void {
    this.history.push({ id, from });
    this.undoing = false;
    const left = this.view.board.remaining;
    if (out) {
      this.sound.slide(this.chain++);
      const key = this.data.arrows[id].key;
      if (key !== undefined && this.data.arrows.some((a) => a.lock === key)) this.sound.unlockChime();
    } else this.sound.glide();
    this.buzz(8);
    // Esittelyteksti saa näkyä hetken, muut väistyvät heti.
    if (this.history.length >= 3 || !INTRO[this.level] || this.undoBtn.classList.contains('pulse')) this.toast('');
    this.refresh();
    this.touchIdle();
    if (left === 0) {
      this.pauseClock();
      this.recordTime();
      // Tulos talteen heti, ei vasta animaation jälkeen.
      const s = starsFor(this.undos, this.hints);
      if (this.day) this.save.daily = completeDaily(this.save.daily, this.day, s);
      else this.save.stars[this.level] = Math.max(this.save.stars[this.level] ?? 0, s);
    }
    this.setRun(left > 0);
  }

  private timeText = '';

  /** Kirjaa ajan ja muotoilee sen lopputaulua varten. */
  private recordTime(): void {
    const id = this.day ?? String(this.level);
    const s = Math.floor(this.time / 1000);
    const old = this.save.best[id];
    const parts = [t.time(clock(s))];
    if (this.timed && old !== undefined) parts.push(s < old ? t.record : t.bestTime(clock(old)));
    if (this.timed && (old === undefined || s < old)) this.save.best[id] = s;
    this.timeText = this.timed ? parts.join(' · ') : '';
  }

  private undo(): void {
    if (this.view.board.remaining === 0) return;
    const back = this.history.splice(-this.undoCount);
    if (back.length === 0) return;
    if (!this.undoing) this.undos++;
    this.undoing = true;
    this.chain = 0;
    this.sound.undo();
    // Viimeisin ensin; monta kertaa liikkunut nuoli palaa ensimmäiseen kohtaansa.
    for (const m of back.reverse()) this.view.undo(m.id, m.from);
    this.toast('');
    this.refresh();
    this.setRun(true);
    this.touchIdle();
  }

  /** Näyttää seuraavan siirron. Jos nykytilasta ei pääse läpi, kertoo
   *  montako siirtoa pitää perua, että pääsee. */
  private hint(): void {
    const b = this.view.board;
    if (b.remaining === 0 || this.view.hinting) return;
    const plan = solveFrom(b);
    if (plan) {
      this.view.hint(plan[0]);
      this.toast('');
    } else {
      const old = new Board(this.data);
      const at = this.history.map((m) => {
        const before = [...old.off];
        old.move(m.id);
        return before;
      });
      let n = 1;
      for (; n < at.length; n++) {
        at[at.length - n].forEach((o, id) => old.place(id, o));
        if (solveFrom(old)) break;
      }
      this.toast(t.lost, true, n);
    }
    this.hints++;
    this.setRun(true);
  }

  private onBlocked(): void {
    this.chain = 0;
    this.touchIdle();
  }

  /** Kahdella ensimmäisellä tasolla sormi näyttää mallia: ensin heti, sitten
   *  vasta, jos pelaaja epäröi. Myöhemmin miettimistä ei häiritä. */
  private touchIdle(): void {
    clearTimeout(this.idle);
    if (this.day || this.level > 2 || this.screen !== 'game') return;
    this.idle = window.setTimeout(() => {
      const plan = this.view.board.remaining ? solveFrom(this.view.board) : null;
      if (plan) this.view.hint(plan[0], true);
    }, this.history.length < 2 ? 100 : 5000);
  }

  private onCleared(): void {
    if (this.screen !== 'game') return;
    clearTimeout(this.idle);
    const s = starsFor(this.undos, this.hints);
    this.sound.win(s);
    this.buzz([10, 60, 10, 60, 25]);
    const pool = s === 3 ? t.winPerfect : t.winGood;
    const stars = el('div', { class: 'result', role: 'img', 'aria-label': t.starsLabel(s) }, ...[1, 2, 3].map((k) => star(k <= s)));
    const day = this.day;
    const cur = currentLevel(this.save);
    const streak = this.save.daily.streak;
    const sheet = el('section', { class: 'sheet' },
      stars,
      el('h2', {}, pool[(day ? hashSeed(day) : this.level) % pool.length]),
      el('p', {}, day ? `${streak > 1 ? t.streak(streak) : t.dailyTotal(this.save.daily.total)} · ${t.dailyTomorrow}` : t.help(this.undos, this.hints)),
      this.save.settings.timer && this.timeText && el('p', { class: 'time' }, this.timeText),
      el('button', { class: 'primary', onclick: () => this.play(day ? cur : this.level + 1) }, day ? t.play(cur) : t.next),
      el('div', { class: 'row' },
        el('button', { class: 'plain', onclick: () => this.restart() }, t.again),
        el('button', { class: 'plain', onclick: () => (day ? this.show('home') : this.openLevels(this.level)) }, day ? t.done : t.levels)));
    this.ui.append(sheet);
  }
}


const LOGO = `<svg viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="11">
<path stroke="var(--text)" d="M20 92V52a10 10 0 0 1 10-10h18a10 10 0 0 0 10-10V24"/><path fill="var(--text)" stroke="var(--text)" stroke-width="5" d="M58 8l11 16H47z"/>
<path stroke="var(--accent)" d="M46 98V76a10 10 0 0 1 10-10h38"/><path fill="var(--accent)" stroke="var(--accent)" stroke-width="5" d="M112 66L96 55v22z"/></svg>`;
