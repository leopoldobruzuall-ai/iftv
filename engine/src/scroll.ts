// Scrolling with the iPhone's feel: content follows the finger, coasts, and rubber-bands at the ends.
// It runs on the page's own thread, in the same frame as the glass, so the two never drift apart.

/** Real pixels in one CSS pixel. The display fits a 1280-wide page to its panel by zooming, which devicePixelRatio leaves out. */
export const pixelRatio = () => (window.devicePixelRatio || 1) * (window.visualViewport?.scale ?? 1);

const DECAY = 0.998; // per ms, the "normal" deceleration rate
const LOG_DECAY = Math.log(DECAY);
const COAST = -1 / LOG_DECAY; // ms of travel left in a flick, per px/ms
const FIRM = 0.013; // spring strength, 1/ms

/** How far past an end the content gives for `over` px of pulling. */
export const rubber = (over: number, size: number) => (1 - 1 / ((over * 0.55) / size + 1)) * size;

export type ScrollOptions = {
  axis: 'x' | 'y';
  onMove?: (pos: number) => void;
  /** Where a flick should come to rest, or null to coast there freely. */
  settle?: (landing: number, from: number) => number | null;
  /** False leaves a press alone, e.g. while tiles are being dragged into order. */
  accepts?: (target: Element) => boolean;
};

export class Scroller {
  pos = 0;
  private v = 0; // px per ms
  private goal: number | null = null;
  private pull = FIRM;
  private raf = 0;
  private last = 0;
  private released = 0;
  private drag: { id: number; at: number; cross: number; from: number; live: boolean; trail: [number, number][] } | null = null;
  private stops: (() => void)[] = [];
  private root: HTMLElement;
  private track: HTMLElement;
  private o: ScrollOptions;

  constructor(root: HTMLElement, track: HTMLElement, options: ScrollOptions) {
    this.root = root;
    this.track = track;
    this.o = options;
    const on = <K extends keyof HTMLElementEventMap>(name: K, run: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      root.addEventListener(name, run, opts);
      this.stops.push(() => root.removeEventListener(name, run, opts));
    };
    on('pointerdown', this.down);
    on('pointermove', this.move);
    on('pointerup', this.up);
    on('pointercancel', this.up);
    on('wheel', this.wheel, { passive: false });
    // A mouse drag that ends over the tile it started on would otherwise open it.
    on('click', (e) => { if (performance.now() - this.released < 60) { e.stopPropagation(); e.preventDefault(); } }, { capture: true });
    on('scroll', () => { root.scrollTop = 0; root.scrollLeft = 0; }); // the browser moves it when Tab focuses something out of view
    const resize = () => { if (!this.drag) this.to(this.pos, false); };
    window.addEventListener('resize', resize);
    this.stops.push(() => window.removeEventListener('resize', resize));
  }

  destroy() {
    window.cancelAnimationFrame(this.raf);
    window.clearTimeout(this.wheelRest);
    this.stops.forEach((stop) => stop());
  }

  private get size() { return this.o.axis === 'y' ? this.root.clientHeight : this.root.clientWidth; }
  get max() { return Math.max(0, (this.o.axis === 'y' ? this.track.scrollHeight : this.track.scrollWidth) - this.size); }

  to(pos: number, animate = true) {
    const goal = Math.min(this.max, Math.max(0, pos));
    if (!animate) {
      this.goal = null;
      this.v = 0;
      this.place(goal, true);
      return;
    }
    this.goal = goal;
    this.pull = FIRM;
    this.run();
  }

  private place(pos: number, atRest = false) {
    const dpr = pixelRatio();
    this.pos = atRest ? Math.round(pos * dpr) / dpr : pos; // text stays crisp where it stops
    this.track.style.transform = this.o.axis === 'y' ? `translate3d(0,${-this.pos}px,0)` : `translate3d(${-this.pos}px,0,0)`;
    this.o.onMove?.(this.pos);
  }

  private run() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = window.requestAnimationFrame(this.frame);
  }

  private frame = (time: number) => {
    this.raf = 0;
    if (this.drag?.live) return;
    const dt = Math.min(48, Math.max(1, time - this.last));
    this.last = time;
    const max = this.max;
    if (this.goal === null) {
      const next = this.pos + (this.v * (Math.pow(DECAY, dt) - 1)) / LOG_DECAY;
      this.v *= Math.pow(DECAY, dt);
      if (next < 0 || next > max) { this.goal = next < 0 ? 0 : max; this.pull = 0.015; } // hits the end: springs back
      else if (Math.abs(this.v) < 0.012) { this.v = 0; this.place(next, true); return; }
      this.place(next);
    } else {
      // A critically damped spring, solved exactly so uneven frames can't make it wobble.
      const a = this.pos - this.goal;
      const b = this.v + this.pull * a;
      const fade = Math.exp(-this.pull * dt);
      const next = this.goal + (a + b * dt) * fade;
      this.v = (b - this.pull * (a + b * dt)) * fade;
      if (Math.abs(next - this.goal) < 0.3 && Math.abs(this.v) < 0.02) { const goal = this.goal; this.goal = null; this.v = 0; this.place(goal, true); return; }
      this.place(next);
    }
    this.raf = window.requestAnimationFrame(this.frame);
  };

  private at(e: PointerEvent) { return this.o.axis === 'y' ? e.clientY : e.clientX; }

  private down = (e: PointerEvent) => {
    if (this.drag || e.button > 0 || (this.o.accepts && !this.o.accepts(e.target as Element))) return;
    const moving = Math.abs(this.v) > 0.05;
    this.drag = { id: e.pointerId, at: this.at(e), cross: this.o.axis === 'y' ? e.clientX : e.clientY, from: this.pos, live: false, trail: [[e.timeStamp, this.at(e)]] };
    if (moving) this.grab(e); // a touch stops the coast
  };

  private grab(e: PointerEvent) {
    const d = this.drag!;
    d.live = true;
    this.root.classList.add('is-scrolling');
    d.at = this.at(e);
    d.from = this.pos;
    this.goal = null;
    this.v = 0;
    window.cancelAnimationFrame(this.raf);
    this.raf = 0;
    try { this.root.setPointerCapture(e.pointerId); } catch { /* the pointer already left */ }
  }

  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.live) {
      const along = Math.abs(this.at(e) - d.at);
      const across = Math.abs((this.o.axis === 'y' ? e.clientX : e.clientY) - d.cross);
      if (along < 9 && across < 9) return;
      if (across > along) { this.drag = null; return; } // the row under the finger scrolls instead
      this.grab(e);
    }
    d.trail.push([e.timeStamp, this.at(e)]);
    while (d.trail.length > 2 && e.timeStamp - d.trail[1][0] > 90) d.trail.shift(); // the last 90 ms, however few samples that is
    const raw = d.from - (this.at(e) - d.at);
    const max = this.max;
    this.place(raw < 0 ? -rubber(-raw, this.size) : raw > max ? max + rubber(raw - max, this.size) : raw);
  };

  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (e.type === 'pointerup') this.move(e); // a busy display hands over the end of a quick swipe only now
    if (!this.drag) return;
    this.drag = null;
    if (!d.live) return;
    this.root.classList.remove('is-scrolling');
    this.released = performance.now();
    const [t0, p0] = d.trail[0];
    this.v = e.timeStamp <= t0 ? 0 : -(this.at(e) - p0) / (e.timeStamp - t0); // a pause before letting go reads as 0
    const max = this.max;
    const landing = this.pos + this.v * COAST;
    this.pull = FIRM;
    if (this.pos < 0 || this.pos > max) this.goal = this.pos < 0 ? 0 : max;
    else {
      const rest = this.o.settle ? this.o.settle(landing, d.from) : null;
      this.goal = rest === null ? null : Math.min(max, Math.max(0, rest));
    }
    this.run();
  };

  private wheelGoal = 0;
  private wheelRest = 0;
  private wheel = (e: WheelEvent) => {
    const delta = this.o.axis === 'y' ? e.deltaY : Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : 0;
    if (!delta || (this.o.axis === 'y' && Math.abs(e.deltaX) > Math.abs(e.deltaY))) return;
    e.preventDefault();
    if (this.goal === null) this.wheelGoal = this.pos;
    this.wheelGoal = Math.min(this.max, Math.max(0, this.wheelGoal + delta * (e.deltaMode === 1 ? 32 : 1)));
    this.goal = this.wheelGoal;
    this.pull = 0.02;
    this.run();
    window.clearTimeout(this.wheelRest);
    this.wheelRest = window.setTimeout(() => { // a wheel comes to rest where a flick would
      const rest = this.drag ? null : this.o.settle?.(this.wheelGoal, this.pos) ?? null;
      if (rest !== null) this.to(rest);
    }, 140);
  };
}
