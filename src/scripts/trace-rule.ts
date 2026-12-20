/**
 * <trace-rule>：全站的分隔线都是一条静息的信号通道。
 * 指针掠过时被“诱发”出一段波形，随后衰减回直线。data-scroll 的分隔线响应滚动速度。
 */
const PAD = 22;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const live = new Set<TraceRule>();
const visible = new Set<TraceRule>();
let raf = 0;
let last = 0;

const rgb = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/).map(Number);
let ink = [255, 255, 255];
let pos = [255, 160, 140];
export function syncTraceColors() {
  ink = rgb('--c-ink');
  pos = rgb('--c-pos');
}

function tick(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  for (const r of live) r.draw(dt);
  raf = live.size ? requestAnimationFrame(tick) : 0;
}
function wake() {
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
}

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const el = e.target as TraceRule;
    if (e.isIntersecting) visible.add(el);
    else visible.delete(el);
  }
});

class TraceRule extends HTMLElement {
  private canvas?: HTMLCanvasElement;
  private ctx?: CanvasRenderingContext2D;
  private amp = 0;
  private at = 0.5;
  private wide = 0.09;
  private t = Math.random() * 100;

  connectedCallback() {
    this.setAttribute('role', 'presentation');
    seen.observe(this);
  }
  disconnectedCallback() {
    seen.unobserve(this);
    visible.delete(this);
    live.delete(this);
  }

  /** @param x 0..1 横向位置 @param power 0..1 */
  excite(x: number, power: number, wide = 0.09) {
    if (reduced.matches) return;
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.style.height = `${PAD * 2}px`;
      this.canvas.style.top = `${-PAD}px`;
      this.append(this.canvas);
      this.ctx = this.canvas.getContext('2d')!;
    }
    this.at = this.amp < 0.05 ? x : this.at + (x - this.at) * 0.35;
    this.wide = wide;
    this.amp = Math.min(1, this.amp + power);
    if (!live.has(this)) {
      live.add(this);
      this.dataset.live = '';
      wake();
    }
  }

  draw(dt: number) {
    const c = this.canvas!;
    const g = this.ctx!;
    const w = this.clientWidth;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = PAD * 2 * dpr;
    }
    this.t += dt;
    this.amp *= Math.exp(-dt * 2.1);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, PAD * 2);
    if (this.amp < 0.012) {
      this.amp = 0;
      delete this.dataset.live;
      live.delete(this);
      return;
    }
    const t = this.t;
    const cx = this.at * w;
    const sig = Math.max(60, this.wide * w);
    const step = w > 900 ? 3 : 2;
    g.beginPath();
    for (let x = 0; x <= w; x += step) {
      const d = (x - cx) / sig;
      const env = Math.exp(-d * d) * this.amp;
      const y =
        Math.sin(x * 0.085 - t * 16) * 0.5 +
        Math.sin(x * 0.031 + t * 9 + 1.3) * 0.34 +
        Math.sin(x * 0.19 - t * 23 + 0.6) * 0.22;
      const py = PAD + 0.5 - y * env * (PAD - 4);
      if (x === 0) g.moveTo(x, py);
      else g.lineTo(x, py);
    }
    const a = Math.min(1, this.amp * 1.6);
    const grad = g.createLinearGradient(0, 0, w, 0);
    const base = `rgba(${ink.join(',')},0.2)`;
    const hot = `rgba(${pos.join(',')},${0.2 + 0.8 * a})`;
    const k = (sig * 1.5) / w;
    const stop = (p: number, col: string) => grad.addColorStop(Math.min(1, Math.max(0, p)), col);
    stop(this.at - k, base);
    stop(this.at, hot);
    stop(this.at + k, base);
    g.strokeStyle = grad;
    g.lineWidth = 1 + 0.4 * a;
    g.lineJoin = 'round';
    g.stroke();
  }
}

if (!customElements.get('trace-rule')) {
  customElements.define('trace-rule', TraceRule);
  syncTraceColors();
  document.addEventListener('themechange', syncTraceColors);

  let px = 0;
  let py = 0;
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      const speed = Math.min(1, Math.hypot(e.clientX - px, e.clientY - py) / 60);
      px = e.clientX;
      py = e.clientY;
      for (const r of visible) {
        if (r.hasAttribute('data-scroll')) continue;
        const b = r.getBoundingClientRect();
        const dy = Math.abs(py - b.top);
        if (dy > 34 || px < b.left - 20 || px > b.right + 20) continue;
        r.excite((px - b.left) / b.width, (0.1 + speed * 0.34) * (1 - dy / 40));
      }
    },
    { passive: true },
  );

  let sy = scrollY;
  addEventListener(
    'scroll',
    () => {
      const v = Math.min(1, Math.abs(scrollY - sy) / 160);
      sy = scrollY;
      if (v < 0.03) return;
      for (const r of visible) if (r.hasAttribute('data-scroll')) r.excite(0.5, v * 0.2, 0.42);
    },
    { passive: true },
  );
}
