/** 交互示意共用的画布工具：尺寸、主题色、可见性与减少动态效果 */
import { zoom } from '../zoom';

export type RGB = [number, number, number];
export interface Palette { ink: RGB; neg: RGB; pos: RGB; ground: RGB }

const read = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().split(/\s+/).map(Number) as RGB;
export const palette = (): Palette => ({ ink: read('--c-ink'), neg: read('--c-neg'), pos: read('--c-pos'), ground: read('--c-ground') });
export const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
export const noise = (x: number, seed = 0) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return (hash(i + seed * 57.3) * (1 - u) + hash(i + 1 + seed * 57.3) * u) * 2 - 1;
};
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Draw = (g: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number, c: Palette) => void;

/** 只在可见时运行；减少动态效果时只在交互后重绘 */
export function run(canvas: HTMLCanvasElement, draw: Draw) {
  const g = canvas.getContext('2d')!;
  let colors = palette();
  let raf = 0, last = 0, t = 0, visible = false;
  const size = () => {
    const d = Math.min(2, devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    const z = zoom();
    g.setTransform(d * z, 0, 0, d * z, 0, 0);
    return [w / z, h / z] as const;
  };
  const frame = (dt: number) => {
    const [w, h] = size();
    if (!w || !h) return;
    g.clearRect(0, 0, w, h);
    draw(g, w, h, t, dt, colors);
  };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (now - last < 13) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    t += dt;
    frame(dt);
  };
  const sync = () => {
    const on = visible && !document.hidden;
    if (on && !raf && !reduced) {
      last = performance.now();
      raf = requestAnimationFrame(loop);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (on && reduced) frame(0);
  };
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('themechange', () => {
    colors = palette();
    frame(0);
  });
  new ResizeObserver(() => frame(0)).observe(canvas);
  return {
    /** 交互后调用；减少动态效果时直接推进到结果 */
    poke(advance = 0) {
      if (!reduced) return;
      t += advance;
      frame(advance);
    },
  };
}
