/** Kaikki äänet syntetisoidaan. Konteksti luodaan vasta kosketuksesta, koska
 *  iOS ei muuten päästä ääntä läpi. */

const SCALE = [0, 2, 4, 7, 9]; // duuripentatoninen: mikä tahansa jono soi sointuisasti
const BASE = 261.63;

/** Ketjun n:s sävel (0 = ensimmäinen). Kolmen oktaavin jälkeen melodia jää
 *  keinumaan ylimpään oktaaviin, ettei pitkällä laudalla ala vihloa. */
export function chainStep(n: number): number {
  const top = 13;
  if (n <= top) return n;
  const k = (n - top) % 8;
  return top - (k <= 4 ? k : 8 - k);
}

export const stepHz = (s: number) => BASE * 2 ** ((SCALE[s % 5] + 12 * Math.floor(s / 5)) / 12);

export class Sound {
  enabled = true;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;

  /** Kutsutaan jokaisesta kosketuksesta; herättää myös taustalta palatessa. */
  unlock(): void {
    if (!this.enabled) return;
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      const comp = this.ctx.createDynamicsCompressor();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(comp).connect(this.ctx.destination);
      // Lyhyt kaiku pehmentää sävelet.
      const delay = this.ctx.createDelay(0.5);
      delay.delayTime.value = 0.19;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.22;
      const lp = this.ctx.createBiquadFilter();
      lp.frequency.value = 1800;
      this.out.connect(delay).connect(lp).connect(fb).connect(delay);
      fb.connect(comp);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, len);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  private tone(hz: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine', to = hz) {
    const c = this.ctx!;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(at: number, dur: number, vol: number, from: number, to: number) {
    const c = this.ctx!;
    const t = c.currentTime + at;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.5, dur + 0.02);
  }

  private get ready() {
    return this.enabled && this.ctx !== null;
  }

  /** Nuoli lähtee: marimbamainen sävel ja kevyt suhahdus. */
  slide(chain: number): void {
    if (!this.ready) return;
    const hz = stepHz(chainStep(chain));
    this.tone(hz, 0, 0.5, 0.4);
    this.tone(hz * 4, 0, 0.09, 0.07);
    this.tone(hz * 2, 0, 0.22, 0.07, 'triangle');
    this.hiss(0.02, 0.34, 0.07, 700, 2600);
  }
  /** Nuoli liukuu ja jää: pehmeä suhahdus, sointi tulee pysähtymisestä. */
  glide(): void {
    if (this.ready) this.hiss(0, 0.2, 0.06, 500, 1400);
  }
  settle(): void {
    if (!this.ready) return;
    this.tone(196, 0, 0.16, 0.4, 'sine', 130);
    this.tone(392, 0, 0.1, 0.08, 'triangle');
  }
  undo(): void {
    if (!this.ready) return;
    this.tone(392, 0, 0.1, 0.14, 'triangle', 294);
    this.hiss(0, 0.18, 0.05, 1600, 600);
  }
  stuck(): void {
    if (!this.ready) return;
    this.tone(294, 0.25, 0.3, 0.16, 'triangle');
    this.tone(220, 0.42, 0.45, 0.16, 'triangle');
  }
  thud(): void {
    if (!this.ready) return;
    this.tone(150, 0, 0.2, 0.6, 'sine', 62);
    this.hiss(0, 0.07, 0.16, 420, 200);
  }
  locked(): void {
    if (!this.ready) return;
    this.tone(330, 0, 0.09, 0.14, 'triangle');
    this.tone(294, 0.09, 0.13, 0.14, 'triangle');
  }
  unlockChime(): void {
    if (!this.ready) return;
    [7, 9, 12].forEach((s, i) => this.tone(stepHz(s), 0.16 + i * 0.07, 0.4, 0.16, 'triangle'));
  }
  win(stars: number): void {
    if (!this.ready) return;
    [0, 2, 3, 5, 7].forEach((s, i) => this.tone(stepHz(s), i * 0.08, 0.7, 0.24));
    for (let i = 0; i < stars; i++) this.tone(stepHz(8 + i * 2), 0.64 + i * 0.16, 0.8, 0.26, 'triangle');
  }
  tick(): void {
    if (this.ready) this.tone(520, 0, 0.05, 0.1, 'triangle');
  }
}
