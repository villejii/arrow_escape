import { Board } from '../core/board';
import { Cell, DX, DY, isMirror, type Level } from '../core/types';
import type { Palette } from '../theme';
import { TrackPath } from './path';

export interface ViewEvents {
  /** Nuoli lähti kohdasta `from` radallaan; `out` = liukuu ulos laudalta. */
  onMove(id: number, from: number, out: boolean): void;
  /** Napautettu nuoli ei liiku mihinkään. */
  onBlocked(id: number): void;
  onImpact?(moved: boolean): void;
  onLocked(id: number, keyId: number): void;
  /** Lauta on tyhjä ja viimeinen nuoli poistunut näkyvistä. */
  onCleared(): void;
  onZoom?(zoomed: boolean): void;
}

/** Kaikki liike on kohtia nuolen radalla: `from` → `to`, ruutuina. */
interface Anim {
  kind: 'exit' | 'slide' | 'back' | 'shake';
  t0: number;
  dur: number;
  from: number;
  to: number;
  by: number;
  cell: number;
  hit: boolean;
}

const NUDGE = 0.34; // kuinka syvälle kärki painuu esteeseen törmätessä
const BODY = 0.3; // viivan paksuus ruutuina
const HEAD_TIP = 0.34;
const HEAD_BASE = -0.12;
const HEAD_HALF = 0.27;
const TAP_SLOP = 12; // px, jonka jälkeen kosketus on panorointi eikä napautus
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function headPath(): Path2D {
  const p = new Path2D();
  p.moveTo(HEAD_TIP, 0);
  p.lineTo(HEAD_BASE, HEAD_HALF);
  p.lineTo(HEAD_BASE, -HEAD_HALF);
  p.closePath();
  return p;
}

export class GameView {
  private ctx: CanvasRenderingContext2D;
  private level!: Level;
  board!: Board;
  private pal!: Palette;
  private head = headPath();
  private paths: TrackPath[] = [];
  private bodies: (Path2D | null)[] = [];
  private tones: number[] = [];
  private panel!: Path2D;
  private anims = new Map<number, Anim>();
  private flashes = new Map<number, { t0: number; dx: number; dy: number }>();
  private wallFlash: { cell: number; t0: number } | null = null;
  private unlockT = new Map<number, number>();
  private pressed = -1;
  private hintId = -1;
  private finger = false;
  private introT = 0;
  private clearedT = 0;
  private clearedFrom = { x: 0, y: 0 };
  private clearedSent = false;
  private raf = 0;
  // Näkymä
  private vw = 0;
  private vh = 0;
  private dpr = 1;
  private fit = 1;
  private zoom = 1;
  private cx = 0; // laudan piste näkymän keskellä, ruutuina
  private cy = 0;
  private zoomAnim: { t0: number; z0: number; z1: number; x0: number; y0: number; x1: number; y1: number } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private tapStart: { x: number; y: number } | null = null;
  private pinch: { d: number; z: number; bx: number; by: number } | null = null;
  private vel = { x: 0, y: 0, t: 0 };
  private gliding = false;
  private enabled = true;

  constructor(
    private canvas: HTMLCanvasElement,
    private ev: ViewEvents,
    /** Yläpalkin ja alapalkin varaama tila pikseleinä. */
    private insets: () => { top: number; bottom: number },
  ) {
    this.ctx = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  load(level: Level, moves: number[] = []): void {
    this.level = level;
    this.board = new Board(level);
    for (const id of moves) this.board.move(id);
    this.anims.clear();
    this.flashes.clear();
    this.unlockT.clear();
    this.wallFlash = null;
    this.pressed = this.hintId = -1;
    this.finger = false;
    this.clearedT = 0;
    this.clearedSent = false;
    this.enabled = true;
    this.pointers.clear();
    this.tapStart = this.pinch = null;
    this.paths = level.arrows.map((a) => new TrackPath(level, this.board.tracks[a.id], a.cells.length, a.dir));
    this.bodies = level.arrows.map(() => null);
    this.tones = colourArrows(level);
    this.panel = new Path2D();
    const { w, h, cells } = level;
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && cells[y * w + x] !== Cell.Void;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (!solid(x, y)) continue;
        this.panel.rect(x, y, 1, 1);
      }
    this.introT = performance.now();
    this.zoom = 1;
    this.zoomAnim = null;
    this.gliding = false;
    this.resize();
    this.ev.onZoom?.(false);
  }

  setPalette(p: Palette): void {
    this.pal = p;
    this.draw();
  }

  /** Korostaa nuolen. */
  hint(id: number, finger = false): void {
    this.hintId = id;
    this.finger = finger;
    // Tuodaan vihje näkyviin, jos lauta on zoomattu.
    const p = this.point(id, 0.5);
    const s = this.toScreen(p.x, p.y);
    const r = this.area();
    if (this.zoom > 1 && (s.x < 24 || s.x > this.vw - 24 || s.y < r.top + 24 || s.y > r.bottom - 24))
      this.animateTo(this.zoom, p.x, p.y);
    this.draw();
  }

  clearHint(): void {
    this.hintId = -1;
    this.finger = false;
    this.draw();
  }

  get hinting(): boolean {
    return this.hintId >= 0;
  }

  private len(id: number): number {
    return this.level.arrows[id].cells.length;
  }

  /** Piste paikallaan olevan nuolen rungolla, f = 0 häntä … 1 kärki. */
  private point(id: number, f: number) {
    const o = Math.max(0, this.board.off[id]);
    return this.paths[id].at(this.paths[id].s(o + f * (this.len(id) - 1)));
  }

  // --- Näkymän geometria ---

  private area() {
    const i = this.insets();
    return { top: i.top, bottom: this.vh - i.bottom };
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !this.level) return;
    this.vw = r.width;
    this.vh = r.height;
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.vw * this.dpr);
    this.canvas.height = Math.round(this.vh * this.dpr);
    const a = this.area();
    const pad = 0.7; // ruutua joka reunalla
    this.fit = Math.min(this.vw / (this.level.w + pad), (a.bottom - a.top) / (this.level.h + pad), 58);
    if (this.zoom === 1) this.center();
    this.clampView();
    this.paint();
  }

  private center() {
    this.cx = this.level.w / 2;
    this.cy = this.level.h / 2;
  }

  get cellSize(): number {
    return this.fit * this.zoom;
  }
  get fitCell(): number {
    return this.fit;
  }
  get zoomed(): boolean {
    return (this.zoomAnim?.z1 ?? this.zoom) > 1.02;
  }

  toScreen(x: number, y: number) {
    const a = this.area();
    const s = this.cellSize;
    return { x: this.vw / 2 + (x - this.cx) * s, y: (a.top + a.bottom) / 2 + (y - this.cy) * s };
  }
  private toBoard(sx: number, sy: number) {
    const a = this.area();
    const s = this.cellSize;
    return { x: (sx - this.vw / 2) / s + this.cx, y: (sy - (a.top + a.bottom) / 2) / s + this.cy };
  }

  private maxZoom() {
    return Math.max(1.6, 60 / this.fit);
  }

  private clampView(): void {
    const a = this.area();
    this.zoom = clamp(this.zoom, 1, this.maxZoom());
    const s = this.cellSize;
    const lim = (c: number, size: number, view: number) => {
      const half = view / s / 2 - 0.4;
      return size <= half * 2 ? size / 2 : clamp(c, half, size - half);
    };
    this.cx = lim(this.cx, this.level.w, this.vw);
    this.cy = lim(this.cy, this.level.h, a.bottom - a.top);
  }

  toggleZoom(): void {
    if (this.zoomed) this.animateTo(1, this.level.w / 2, this.level.h / 2);
    else {
      // Zoomataan sinne, missä on eniten jäljellä.
      let n = 0;
      let x = 0;
      let y = 0;
      this.level.arrows.forEach((a) => {
        for (const c of this.board.cellsOf(a.id)) {
          x += (c % this.level.w) + 0.5;
          y += Math.floor(c / this.level.w) + 0.5;
          n++;
        }
      });
      this.animateTo(clamp(40 / this.fit, 1.5, this.maxZoom()), n ? x / n : this.cx, n ? y / n : this.cy);
    }
  }

  private animateTo(z: number, x: number, y: number): void {
    const now = { z: this.zoom, x: this.cx, y: this.cy };
    this.zoom = z;
    this.cx = x;
    this.cy = y;
    this.clampView();
    this.zoomAnim = { t0: performance.now(), z0: now.z, z1: this.zoom, x0: now.x, y0: now.y, x1: this.cx, y1: this.cy };
    this.zoom = now.z;
    this.cx = now.x;
    this.cy = now.y;
    this.gliding = false;
    this.ev.onZoom?.(this.zoomed);
    this.draw();
  }

  // --- Kosketus ---

  private local(e: PointerEvent | WheelEvent) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = this.local(e);
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* osoitin ehti jo poistua */
    }
    this.pointers.set(e.pointerId, p);
    if (this.zoomAnim) {
      this.zoomAnim = null;
    }
    this.gliding = false;
    if (this.pointers.size === 1) {
      this.tapStart = p;
      this.pressed = this.enabled ? this.pick(p.x, p.y) : -1;
      this.vel = { x: 0, y: 0, t: performance.now() };
    } else {
      // Toinen sormi: ele ei ole enää napautus, vaikka sormi nousisi.
      this.tapStart = null;
      this.pressed = -1;
      this.startPinch();
    }
    this.draw();
  };

  private startPinch() {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) {
      this.pinch = null;
      return;
    }
    const m = this.toBoard((a.x + b.x) / 2, (a.y + b.y) / 2);
    this.pinch = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), z: this.zoom, bx: m.x, by: m.y };
  }

  private move = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      this.zoom = clamp((this.pinch.z * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.d, 1, this.maxZoom());
      this.anchor(this.pinch.bx, this.pinch.by, (a.x + b.x) / 2, (a.y + b.y) / 2);
      this.ev.onZoom?.(this.zoomed);
      this.draw();
      return;
    }
    if (this.tapStart) {
      if (Math.hypot(p.x - this.tapStart.x, p.y - this.tapStart.y) < TAP_SLOP) return;
      this.tapStart = null;
      this.pressed = -1;
    }
    if (this.zoom > 1) {
      const s = this.cellSize;
      this.cx -= (p.x - prev.x) / s;
      this.cy -= (p.y - prev.y) / s;
      const now = performance.now();
      const dt = Math.max(1, now - this.vel.t);
      this.vel = {
        x: this.vel.x * 0.6 + ((p.x - prev.x) / dt) * 0.4,
        y: this.vel.y * 0.6 + ((p.y - prev.y) / dt) * 0.4,
        t: now,
      };
      this.clampView();
    }
    this.draw();
  };

  private anchor(bx: number, by: number, sx: number, sy: number) {
    const a = this.area();
    const s = this.cellSize;
    this.cx = bx - (sx - this.vw / 2) / s;
    this.cy = by - (sy - (a.top + a.bottom) / 2) / s;
    this.clampView();
  }

  private up = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.pinch) {
      this.pinch = null;
      if (this.pointers.size >= 2) this.startPinch();
      else this.vel = { x: 0, y: 0, t: performance.now() };
    } else if (this.tapStart) {
      const id = this.pressed;
      this.tapStart = null;
      this.pressed = -1;
      if (id >= 0) this.tap(id);
    } else if (this.zoom > 1 && performance.now() - this.vel.t < 60 && Math.hypot(this.vel.x, this.vel.y) > 0.15) {
      this.gliding = true;
      this.vel.t = performance.now();
    }
    this.draw();
  };

  private cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    this.tapStart = this.pinch = null;
    this.pressed = -1;
    this.draw();
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = this.local(e);
    const b = this.toBoard(p.x, p.y);
    this.zoom = clamp(this.zoom * Math.exp(-e.deltaY * 0.002), 1, this.maxZoom());
    this.anchor(b.x, b.y, p.x, p.y);
    this.ev.onZoom?.(this.zoomed);
    this.draw();
  };

  /** Lähin nuoli toleranssin sisältä. Lähes tasatilanteessa liikkuva
   *  nuoli voittaa, jotta pienellä ruudulla ei tule virheitä sormen paksuudesta. */
  pick(sx: number, sy: number): number {
    const p = this.toBoard(sx, sy);
    const tol = Math.max(0.95, 30 / this.cellSize);
    let best = -1;
    let bestD = tol;
    for (const a of this.level.arrows) {
      const cells = this.board.cellsOf(a.id);
      if (cells.length === 0) continue;
      let d = Infinity;
      const { w } = this.level;
      for (let i = 1; i < cells.length; i++) {
        const x0 = (cells[i - 1] % w) + 0.5;
        const y0 = Math.floor(cells[i - 1] / w) + 0.5;
        const x1 = (cells[i] % w) + 0.5;
        const y1 = Math.floor(cells[i] / w) + 0.5;
        const t = clamp((p.x - x0) * (x1 - x0) + (p.y - y0) * (y1 - y0), 0, 1);
        d = Math.min(d, Math.hypot(p.x - x0 - (x1 - x0) * t, p.y - y0 - (y1 - y0) * t));
      }
      if (d < bestD + 0.15 && this.board.canMove(a.id)) d -= 0.15;
      if (d < bestD) {
        bestD = d;
        best = a.id;
      }
    }
    return best;
  }

  // --- Siirrot ---

  tap(id: number): void {
    if (!this.enabled || !this.board.alive(id)) return;
    const now = performance.now();
    const probe = this.board.probe(id);
    const from = this.board.off[id];
    // Jos edellinen liuku on kesken, jatketaan siitä mihin se ehti.
    const at = this.where(id, now);
    if (probe.kind === 'locked') {
      const keyId = this.level.arrows.findIndex((a) => a.key === probe.color && this.board.alive(a.id));
      this.anims.set(id, { kind: 'shake', t0: now, dur: 380, from, to: from, by: keyId, cell: -1, hit: false });
      if (keyId >= 0) this.flashes.set(keyId, { t0: now + 120, dx: 0, dy: 0 });
      this.ev.onLocked(id, keyId);
    } else if (probe.kind === 'exit') {
      // Matka jatkuu, kunnes häntäkin on ruudun reunan ulkopuolella.
      const to = this.board.tracks[id].length + Math.max(this.vw, this.vh) / this.cellSize / 6 + 2;
      this.anims.set(id, { kind: 'exit', t0: now, dur: clamp(260 + (to - at) * 17, 380, 900), from: at, to, by: -1, cell: -1, hit: false });
      this.board.move(id);
      const key = this.level.arrows[id].key;
      if (key !== undefined)
        for (const a of this.level.arrows)
          if (a.lock === key && this.board.alive(a.id) && !this.board.isLocked(a.id)) this.unlockT.set(a.id, now + 180);
      if (this.board.remaining === 0) {
        this.enabled = false;
        const c = this.board.tracks[id];
        const h = c[from + this.len(id) - 1];
        this.clearedFrom = { x: (h % this.level.w) + 0.5, y: Math.floor(h / this.level.w) + 0.5 };
        this.clearedT = now + 320;
      }
      this.moved(id);
      this.ev.onMove(id, from, true);
    } else {
      const to = from + probe.steps;
      this.anims.set(id, {
        kind: 'slide', t0: now, dur: clamp(70 + (to - at) * 30, 90, 420), from: at, to, by: probe.by, cell: probe.cell, hit: false,
      });
      if (probe.steps > 0) {
        this.board.move(id);
        this.moved(id);
        this.ev.onMove(id, from, false);
      } else this.ev.onBlocked(id);
    }
    this.draw();
  }

  /** Palauttaa nuolen aiempaan kohtaan radallaan. */
  undo(id: number, off: number): void {
    const now = performance.now();
    const at = Math.min(this.where(id, now), this.board.tracks[id].length);
    this.board.place(id, off);
    this.moved(id);
    this.anims.set(id, { kind: 'back', t0: now, dur: clamp(160 + (at - off) * 14, 200, 420), from: at, to: off, by: -1, cell: -1, hit: false });
    this.draw();
  }

  private moved(id: number) {
    this.bodies[id] = null;
    this.hintId = -1;
    this.finger = false;
  }

  /** Nuolen näkyvä kohta radalla juuri nyt, animaatiot mukaan lukien. */
  private where(id: number, now: number): number {
    const a = this.anims.get(id);
    const o = this.board.off[id];
    if (!a) return o < 0 ? this.board.tracks[id].length : o;
    const u = clamp((now - a.t0) / a.dur, 0, 1);
    if (a.kind === 'exit') return a.from + (a.to - a.from) * (0.3 * u + 0.7 * u * u);
    if (a.kind === 'back') return a.from + (a.to - a.from) * easeOut(u);
    if (a.kind === 'shake') return a.from;
    if (u < 1) return a.from + (a.to + NUDGE - a.from) * (u * u * 0.5 + u * 0.5);
    return a.to + NUDGE * (1 - easeOut(clamp((now - a.t0 - a.dur) / 190, 0, 1)));
  }

  // --- Piirto ---

  draw(): void {
    if (!this.raf) this.raf = requestAnimationFrame(() => this.paint());
  }

  private paint(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!this.level || !this.pal || !this.vw) return;
    const now = performance.now();
    let busy = false;

    if (this.zoomAnim) {
      const z = this.zoomAnim;
      const t = clamp((now - z.t0) / 320, 0, 1);
      const e = easeOut(t);
      this.zoom = z.z0 + (z.z1 - z.z0) * e;
      this.cx = z.x0 + (z.x1 - z.x0) * e;
      this.cy = z.y0 + (z.y1 - z.y0) * e;
      if (t >= 1) this.zoomAnim = null;
      else busy = true;
    }
    if (this.gliding) {
      const dt = Math.min(40, now - this.vel.t);
      this.cx -= (this.vel.x * dt) / this.cellSize;
      this.cy -= (this.vel.y * dt) / this.cellSize;
      const f = Math.exp(-dt / 220);
      this.vel = { x: this.vel.x * f, y: this.vel.y * f, t: now };
      this.clampView();
      if (Math.hypot(this.vel.x, this.vel.y) < 0.02) this.gliding = false;
      else busy = true;
    }

    const { ctx, pal, level } = this;
    const s = this.cellSize;
    const o = this.toScreen(0, 0);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.vw, this.vh);
    ctx.setTransform(this.dpr * s, 0, 0, this.dpr * s, this.dpr * o.x, this.dpr * o.y);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.fillStyle = pal.panel;
    ctx.fill(this.panel);
    // Leveä pyöristetty ääriviiva pehmentää muodon kulmat.
    ctx.strokeStyle = pal.panel;
    ctx.lineWidth = 0.5;
    ctx.stroke(this.panel);
    ctx.fillStyle = pal.dot;
    ctx.beginPath();
    level.cells.forEach((c, i) => {
      if (c !== Cell.Open || this.board.occ[i] >= 0) return;
      const x = (i % level.w) + 0.5;
      const y = Math.floor(i / level.w) + 0.5;
      ctx.moveTo(x + 0.07, y);
      ctx.arc(x, y, 0.07, 0, 7);
    });
    ctx.fill();
    this.paintTiles(now);
    if (this.wallFlash && now - this.wallFlash.t0 < 500) busy = true;

    // Paikallaan olevat nuolet
    const intro = now - this.introT;
    const n = level.arrows.length;
    for (const a of level.arrows) {
      if (!this.board.alive(a.id) || this.anims.has(a.id)) continue;
      const g = easeOut(clamp((intro - (a.id / n) * 260) / 340, 0, 1));
      if (g < 1) {
        busy = true;
        if (g > 0) this.paintArrow(a.id, this.board.off[a.id], now, g, 0, g);
        continue;
      }
      const f = this.flashes.get(a.id);
      let glow = 0;
      let dx = 0;
      let dy = 0;
      if (f) {
        const t = (now - f.t0) / 620;
        if (t >= 1) this.flashes.delete(a.id);
        else {
          busy = true;
          if (t > 0) {
            glow = (1 - t) * (0.55 + 0.45 * Math.cos(t * 12));
            const k = Math.sin(Math.min(1, t * 2.2) * Math.PI) * 0.09;
            dx = f.dx * k;
            dy = f.dy * k;
          }
        }
      }
      if (this.hintId === a.id) {
        busy = true;
        ctx.save();
        ctx.globalAlpha = 0.3 + 0.2 * Math.sin(now / 260);
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 0.78;
        ctx.stroke(this.body(a.id));
        ctx.restore();
      }
      ctx.save();
      ctx.translate(dx, dy);
      this.paintArrow(a.id, null, now, 1, glow);
      ctx.restore();
    }

    // Liikkuvat nuolet päällimmäisinä
    for (const [id, a] of this.anims) {
      busy = true;
      const u = (now - a.t0) / a.dur;
      if (a.kind === 'slide' && u >= 1 && !a.hit) this.impact(id, a);
      if (a.kind === 'slide' ? now > a.t0 + a.dur + 190 : u >= 1) {
        this.anims.delete(id);
        if (a.kind !== 'exit') this.paintArrow(id, null, now);
        continue;
      }
      ctx.save();
      if (a.kind === 'shake') {
        const h = this.point(id, 1).a;
        const k = Math.sin(u * 22) * 0.1 * (1 - u);
        ctx.translate(-Math.sin(h) * k, Math.cos(h) * k);
      }
      this.paintArrow(id, this.where(id, now), now);
      ctx.restore();
    }
    if (this.pressed >= 0 && !this.anims.has(this.pressed)) this.paintPreview(this.pressed);

    if (this.clearedT) {
      busy = this.paintWave(now) || busy;
      if (!this.clearedSent && now - this.clearedT > 420) {
        this.clearedSent = true;
        this.ev.onCleared();
      }
    }
    if (this.finger && this.hintId >= 0 && intro > 700) this.paintFinger(now);
    if (busy || this.unlockT.size) this.draw();
  }

  private impact(id: number, a: Anim) {
    a.hit = true;
    const now = performance.now();
    const h = this.point(id, 1).a;
    if (a.by >= 0) this.flashes.set(a.by, { t0: now, dx: Math.cos(h), dy: Math.sin(h) });
    else this.wallFlash = { cell: a.cell, t0: now };
    this.ev.onImpact?.(a.to > a.from);
  }

  private body(id: number): Path2D {
    let b = this.bodies[id];
    if (!b) {
      b = new Path2D();
      const p = this.paths[id];
      const o = this.board.off[id];
      p.trace(b, p.s(o), p.s(o + this.len(id) - 1) - 0.05);
      this.bodies[id] = b;
    }
    return b;
  }

  /** Painettuna nuoli näyttää, minne se liukuisi ja mihin kärki jäisi. */
  private paintPreview(id: number) {
    const probe = this.board.probe(id);
    if (probe.kind === 'locked' || probe.steps === 0 && probe.kind === 'slide') return;
    const { ctx, pal } = this;
    const p = this.paths[id];
    const head = this.board.off[id] + this.len(id) - 1;
    const end = p.s(head + probe.steps + (probe.kind === 'exit' ? 0.6 : 0));
    const line = new Path2D();
    p.trace(line, Math.min(end, p.s(head) + 0.5), end);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = ctx.fillStyle = pal.accent;
    ctx.lineWidth = 0.12;
    ctx.setLineDash([0.02, 0.3]);
    ctx.stroke(line);
    ctx.setLineDash([]);
    const tip = p.at(end);
    ctx.translate(tip.x, tip.y);
    ctx.rotate(tip.a);
    ctx.lineWidth = 0.14;
    ctx.fill(this.head);
    ctx.stroke(this.head);
    ctx.restore();
  }

  private paintTiles(now: number) {
    const { ctx, pal, level } = this;
    level.cells.forEach((c, i) => {
      if (c !== Cell.Wall && !isMirror(c)) return;
      const x = (i % level.w) + 0.5;
      const y = Math.floor(i / level.w) + 0.5;
      if (c === Cell.Wall) {
        ctx.fillStyle = pal.wallEdge;
        ctx.beginPath();
        ctx.roundRect(x - 0.44, y - 0.4, 0.88, 0.88, 0.2);
        ctx.fill();
        ctx.fillStyle = pal.wall;
        ctx.beginPath();
        ctx.roundRect(x - 0.44, y - 0.46, 0.88, 0.84, 0.2);
        ctx.fill();
        if (this.wallFlash?.cell === i) {
          const t = (now - this.wallFlash.t0) / 500;
          if (t < 1) {
            ctx.globalAlpha = (1 - t) * 0.8;
            ctx.fillStyle = pal.warn;
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
      } else {
        const k = c === Cell.Slash ? -1 : 1;
        ctx.fillStyle = pal.mirror;
        ctx.beginPath();
        ctx.arc(x, y, 0.47, 0, 7);
        ctx.fill();
        ctx.strokeStyle = pal.mirrorBar;
        ctx.lineWidth = 0.19;
        ctx.beginPath();
        ctx.moveTo(x - 0.25, y - 0.25 * k);
        ctx.lineTo(x + 0.25, y + 0.25 * k);
        ctx.stroke();
      }
    });
  }

  /** Piirtää nuolen kohtaan `o` radallaan; null = levossa (välimuistista).
   *  `glow` = varoitusvärin osuus, `grow` = näkyvä osuus hännästä alkaen. */
  private paintArrow(id: number, o: number | null, now: number, alpha = 1, glow = 0, grow = 1) {
    const { ctx, pal } = this;
    const a = this.level.arrows[id];
    const path = this.paths[id];
    const from = o ?? this.board.off[id];
    const span = this.len(id) - 1;
    const end = Math.max(path.s(from) + 0.06, path.s(from + span * grow));
    let body: Path2D;
    if (o === null) body = this.body(id);
    else {
      body = new Path2D();
      path.trace(body, path.s(from), end - 0.05);
    }
    const tip = path.at(end);
    if (o !== null) {
      // Pehmennetään kärjen kääntymistä mutkissa.
      const lead = path.at(Math.max(0, end - 0.2));
      if (end > 0.2) tip.a = Math.atan2(tip.y - lead.y, tip.x - lead.x);
    }

    const special = a.key ?? a.lock;
    const unlock = this.unlockT.get(id);
    let lockAlpha = 0;
    if (a.lock !== undefined) {
      if (this.board.isLocked(id)) lockAlpha = 1;
      else if (unlock !== undefined) {
        lockAlpha = clamp(1 - (now - unlock) / 420, 0, 1);
        if (lockAlpha === 0) this.unlockT.delete(id);
      }
    }
    const colored = a.key !== undefined || lockAlpha > 0;
    const tone = pal.tones[this.tones[id]];
    const paint = (color: string, extra: number) => {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = BODY + extra;
      ctx.stroke(body);
      ctx.save();
      ctx.translate(tip.x, tip.y);
      ctx.rotate(tip.a);
      ctx.lineWidth = 0.14 + extra;
      ctx.fill(this.head);
      ctx.stroke(this.head);
      ctx.restore();
    };
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (this.pressed === id) {
      const base = ctx.globalAlpha;
      ctx.globalAlpha = 0.28 * base;
      paint(pal.accent, 0.34);
      ctx.globalAlpha = base;
    }
    paint(tone, 0);
    if (colored) {
      const base = ctx.globalAlpha;
      ctx.globalAlpha = base * (a.key !== undefined ? 1 : lockAlpha);
      paint(pal.locks[special! % pal.locks.length], 0);
      if (a.lock !== undefined) {
        // Lukittu nuoli on ontto: erottuu muutenkin kuin värillä.
        ctx.strokeStyle = pal.panel;
        ctx.lineWidth = 0.12;
        ctx.stroke(body);
      }
      const mid = path.at(path.s(from + span * 0.5) - 0.15);
      this.paintBadge(mid.x, mid.y, special!, a.key !== undefined);
      ctx.globalAlpha = base;
    }
    if (glow > 0) {
      ctx.globalAlpha *= glow;
      paint(pal.warn, 0.04);
    }
    ctx.restore();
  }

  private paintBadge(x: number, y: number, color: number, key: boolean) {
    const { ctx, pal } = this;
    const col = pal.locks[color % pal.locks.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = key ? col : pal.panel;
    ctx.strokeStyle = key ? pal.panel : col;
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, 0.4, 0, 7);
    ctx.fill();
    ctx.stroke();
    const ink = key ? pal.panel : col;
    ctx.fillStyle = ctx.strokeStyle = ink;
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    if (key) {
      ctx.arc(-0.11, 0, 0.1, 0, 7);
      ctx.moveTo(0, 0);
      ctx.lineTo(0.23, 0);
      ctx.lineTo(0.23, 0.11);
      ctx.moveTo(0.11, 0);
      ctx.lineTo(0.11, 0.09);
      ctx.stroke();
    } else {
      ctx.roundRect(-0.17, -0.04, 0.34, 0.25, 0.05);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -0.06, 0.1, Math.PI, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Läpäisyaalto: pisteet syttyvät renkaana viimeisen nuolen paikasta. */
  private paintWave(now: number): boolean {
    const t = (now - this.clearedT) / 1000;
    if (t < 0) return true;
    if (t > 1.5) return false;
    const { ctx, pal, level } = this;
    const R = Math.hypot(level.w, level.h);
    const front = (t / 0.95) * R;
    ctx.save();
    level.cells.forEach((c, i) => {
      if (c === Cell.Void) return;
      const x = (i % level.w) + 0.5;
      const y = Math.floor(i / level.w) + 0.5;
      const d = front - Math.hypot(x - this.clearedFrom.x, y - this.clearedFrom.y);
      const width = R * 0.42;
      if (d < 0 || d > width) return;
      const k = Math.sin((d / width) * Math.PI);
      ctx.globalAlpha = k;
      ctx.fillStyle = (x + y) % 3 < 1 ? pal.locks[0] : pal.accent;
      ctx.beginPath();
      ctx.arc(x, y - k * 0.18, 0.07 + k * 0.2, 0, 7);
      ctx.fill();
    });
    ctx.restore();
    return true;
  }

  private paintFinger(now: number) {
    const { ctx, pal } = this;
    // Kohta nuolelta, jossa käsi mahtuu ruudulle.
    let s = { x: 0, y: 0 };
    for (const f of [0.6, 0.4, 0.8, 0.2, 0]) {
      const p = this.point(this.hintId, f);
      s = this.toScreen(p.x, p.y);
      if (s.x < this.vw - 62) break;
    }
    const flip = s.x > this.vw - 62 ? -1 : 1;
    const cyc = (now % 1300) / 1300;
    const press = cyc < 0.35 ? easeOut(cyc / 0.35) : cyc < 0.5 ? 1 : 1 - easeOut((cyc - 0.5) / 0.5);
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, this.dpr * s.x, this.dpr * s.y);
    if (cyc > 0.33) {
      const r = (cyc - 0.33) / 0.67;
      ctx.globalAlpha = (1 - r) * 0.7;
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + r * 30, 0, 7);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const off = (1 - press) * 14;
    ctx.scale(flip, 1);
    ctx.translate(off * 0.6, off);
    ctx.rotate(-0.32);
    const hand = new Path2D();
    hand.roundRect(-8, -2, 16, 46, 8);
    const palm = new Path2D();
    palm.roundRect(-8, 24, 42, 34, 14);
    ctx.shadowColor = 'rgba(0,0,0,.25)';
    ctx.shadowBlur = 10 * this.dpr;
    ctx.fillStyle = '#fff';
    ctx.fill(hand);
    ctx.fill(palm);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#33414d';
    ctx.lineWidth = 5;
    ctx.stroke(hand);
    ctx.stroke(palm);
    ctx.fill(hand);
    ctx.fill(palm);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const x of [9, 18, 27]) {
      ctx.moveTo(x, 27);
      ctx.lineTo(x, 36);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/** Valitsee vierekkäisille nuolille eri sävyt, jotta ne erottuvat. */
function colourArrows(level: Level): number[] {
  const { w, h, arrows, cells } = level;
  const occ = new Int16Array(cells.length).fill(-1);
  for (const a of arrows) for (const c of a.cells) occ[c] = a.id;
  const tone = arrows.map(() => -1);
  for (const a of arrows) {
    const cost = [0, 0, 0, 0];
    for (const c of a.cells) {
      const x = c % w;
      const y = Math.floor(c / w);
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const o = occ[ny * w + nx];
        if (o >= 0 && o !== a.id && tone[o] >= 0) cost[tone[o]]++;
      }
    }
    let best = a.id % 4;
    for (let k = 0; k < 4; k++) if (cost[k] < cost[best]) best = k;
    tone[a.id] = best;
  }
  return tone;
}
