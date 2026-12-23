/** 首页滚动叙事：把原生滚动位置映射成线的形态，不接管滚动本身 */
import figureUrl from './hero/figure.bin?url';
import { HeroScene, type Frame } from './hero/scene';
import { RingField, type Pose } from './rings/field';

const root = document.querySelector<HTMLElement>('[data-story]')!;
const canvas = root.querySelector('canvas')!;
const scenes = [...root.querySelectorAll<HTMLElement>('[data-scene]')];
const units = [...root.querySelectorAll<HTMLAnchorElement>('[data-unit]')];
const line = root.querySelector<HTMLElement>('[data-progress]');
const intro = root.querySelector<HTMLElement>('[data-hero]')!;
const rail = root.querySelector<HTMLElement>('[data-rail]')!;
const marks = root.querySelector<HTMLElement>('[data-marks]')!;
const poster = root.querySelector<HTMLElement>('.poster')!;
const acts = JSON.parse(root.dataset.acts ?? '{}') as Record<string, { bci?: string; emg?: string }>;

const HALF_H = Math.tan((12 * Math.PI) / 180) * 11;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 左右分栏还是上图下文，与样式中的 wide 变体一致；横置的手机也按分栏处理 */
const columns = matchMedia('(min-width: 1024px) and (min-aspect-ratio: 11/10)');
const isWide = (aspect: number) => columns.matches || aspect > 1.3;

/** 上图下文时，每一幕文字块的起始高度（占画面高度的比例） */
let tops: number[] = scenes.map(() => 0.5);
function measure() {
  tops = scenes.map((s) => {
    const box = s.firstElementChild as HTMLElement;
    return clamp((box.firstElementChild as HTMLElement).offsetTop / box.clientHeight, 0.2, 0.8);
  });
}
/** 首屏画面可用的区域：左右与正文对齐，上至标题、下至刻度线；上图下文时位于标题之上 */
function picture(): Frame {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const box = scenes[0].firstElementChild as HTMLElement;
  const r = box.getBoundingClientRect(), pad = getComputedStyle(box);
  const left = r.left + parseFloat(pad.paddingLeft), right = r.right - parseFloat(pad.paddingRight);
  if (columns.matches) return { width, height, left, right, top: intro.offsetTop + intro.offsetHeight + 20, floor: height - rail.offsetHeight, wide: true };
  if (isWide(width / height)) return { width, height, left: width * 0.5, right, top: 74, floor: height, wide: false };
  return { width, height, left, right, top: 70, floor: intro.offsetTop, wide: false };
}

/** 缩放为 1 时各形态的大致宽、高与重心，用来塞进文字上方的空间；首屏由 HeroScene 自行摆放 */
const SIZE = [
  { w: 1, h: 1, c: 0 },
  { w: 1, h: 4.2, c: 0 },
  { w: 3.8, h: 3.1, c: 0 },
  { w: 4.2, h: 2.4, c: 0.05 },
  { w: 2.5, h: 1.55, c: -0.1 },
  { w: 3.2, h: 3.5, c: 0 },
];

const REST: Pose = { x: 0, y: 0, scale: 1, yaw: 0, pitch: 0 };
/** 各形态在画面中的位置。分栏时靠右，上图下文时按剩余空间缩放并居中 */
function layout(aspect: number): Pose[] {
  const w = HALF_H * aspect;
  if (isWide(aspect)) {
    const k = clamp((aspect - 0.6) / 1.0, 0.62, 1);
    const right = clamp(1.62 - aspect, 0, 0.5) * 0.3;
    return [
      REST,
      { x: 0, y: -0.1, scale: 1, yaw: 0, pitch: 0 },
      { x: w * (0.47 + right), y: 0.05, scale: k, yaw: 0.35, pitch: -0.95 },
      { x: w * (0.5 + right), y: 0.05, scale: 0.98 * k, yaw: 0, pitch: 0 },
      { x: w * (0.47 + right), y: 0.22, scale: 1.62 * k, yaw: 0.5, pitch: 0.2, roll: 0.5, mirror: true },
      { x: w * (0.465 + right * 0.4), y: 0.1, scale: 0.95 * k, yaw: -0.62, pitch: 0.56 },
    ];
  }
  const ceiling = HALF_H * (1 - (2 * 76) / canvas.clientHeight);
  const fit = SIZE.map((s, i) => {
    const floor = HALF_H * (1 - 2 * tops[i]);
    const scale = Math.max(0.42, Math.min(((ceiling - floor) * 0.97) / s.h, (w * 2 * 0.94) / s.w));
    return { scale, y: (ceiling + floor) / 2 - s.c * scale };
  });
  return [
    REST,
    { x: 0, ...fit[1], yaw: 0, pitch: 0 },
    { x: 0, ...fit[2], yaw: 0.35, pitch: -0.95 },
    { x: 0, ...fit[3], yaw: 0, pitch: 0 },
    { x: fit[4].scale * 0.24, ...fit[4], yaw: 0.5, pitch: 0.2, roll: 0.5, mirror: true },
    { x: 0, ...fit[5], yaw: -0.62, pitch: 0.56 },
  ];
}

/** 为文字让出空间；首屏只在地面线处收住，随滚动过渡到后面几幕的留白 */
function fade(stage: number, aspect: number) {
  const f = veil(stage, aspect);
  if (stage >= 1 || !scene) return f;
  const y = 1 - 2 * (ground / canvas.clientHeight), t = smooth(0.2, 0.75, stage);
  return { side: [f.side[0], f.side[1], lerp(1, f.side[2], t)] as [number, number, number], cut: [lerp(y, f.cut[0], t), lerp(y + 0.003, f.cut[1], t)] as [number, number] };
}
function veil(stage: number, aspect: number) {
  // 横置的手机：空间窄，始终压暗文字一侧
  if (!columns.matches && isWide(aspect)) return { side: [0, 0.5, 0.1] as [number, number, number], cut: [-3, -2] as [number, number] };
  if (columns.matches) {
    const waves = smooth(0.35, 0.8, stage) * (1 - smooth(1.5, 1.9, stage));
    return { side: [-0.25, 0.42, 1 - waves * 0.9] as [number, number, number], cut: [-0.82, -0.6] as [number, number] };
  }
  const i = Math.min(scenes.length - 2, Math.floor(stage));
  const edge = 1 - 2 * lerp(tops[i], tops[i + 1], stage - i);
  return { side: [-3, -2, 1] as [number, number, number], cut: [edge - 0.06, edge + 0.16] as [number, number] };
}

let field: RingField | null = null;
let scene: HeroScene | null = null;
let ground = 0;
let visible = true;

/** 把标注摆到画面对应的位置 */
function annotate(s: HeroScene) {
  const at = (el: Element, [x, y]: [number, number], anchor = '') => ((el as HTMLElement).style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${anchor}`);
  marks.toggleAttribute('data-tight', s.marks.tight);
  marks.style.visibility = s.marks.bci[1] < 100 ? 'hidden' : '';
  at(marks.querySelector('[data-mark=bci]')!, s.marks.bci, 'translateY(-100%)');
  at(marks.querySelector('[data-mark=emg]')!, s.marks.emg);
  marks.querySelectorAll('[data-step]').forEach((el, i) => at(el, s.marks.panes[i], 'translateX(-50%)'));
}
/** 哪一路在起作用，哪一路的名称就亮起，并给出一句说明 */
function caption(now: { device: string; bci: boolean; emg: boolean; entered: boolean }) {
  marks.toggleAttribute('data-on', now.entered);
  for (const k of ['bci', 'emg'] as const) {
    const p = marks.querySelector<HTMLElement>(`[data-mark=${k}]`)!, hint = p.querySelector<HTMLElement>('[data-hint]')!, text = acts[now.device]?.[k];
    p.toggleAttribute('data-lit', now[k]);
    if (now[k] && text) hint.textContent = text;
    hint.toggleAttribute('data-on', now[k] && Boolean(text));
  }
}

function place() {
  measure();
  const f = picture();
  ground = f.floor;
  scene?.layout(f);
  if (scene) annotate(scene);
  root.style.setProperty('--pic-top', `${f.top}px`);
  root.style.setProperty('--pic-floor', `${f.height - f.floor}px`);
}

function progress() {
  const vh = innerHeight;
  let stage = 0;
  for (let i = 0; i < scenes.length; i++) {
    const r = scenes[i].getBoundingClientRect();
    // 场景底部经过视口的过程就是向下一形态过渡的过程
    const t = clamp((vh * 1.06 - r.bottom) / (vh * 0.92));
    if (i === scenes.length - 1) break;
    if (t > 0) stage = i + t;
  }
  return stage;
}

function update() {
  const s = progress();
  if (field) {
    field.stageTarget = s;
    field.gripTarget = s > 3.82 && s < 4.4 ? 1 : 0;
  }
  marks.style.opacity = s > 0.02 ? String(1 - smooth(0.02, 0.22, s)) : '';
  // 静态替代图只属于首屏，往下滚动时淡出，不压在后面的文字下
  poster.style.opacity = s > 0.02 ? String(0.8 * (1 - smooth(0.2, 0.6, s))) : '';
  const active = Math.round(s);
  units.forEach((u, i) => (active === i + 1 ? u.setAttribute('aria-current', 'step') : u.removeAttribute('aria-current')));
  line?.style.setProperty('transform', `scaleX(${clamp(s / (scenes.length - 1))})`);
}

async function boot() {
  place();
  if (!RingField.supported()) {
    root.dataset.fallback = '';
    return;
  }
  field = new RingField(canvas, {
    layout,
    fade,
    hero: async (gl) => {
      const h = new HeroScene(gl);
      await h.load(figureUrl);
      h.onchange = caption;
      scene = h;
      place();
      return h;
    },
  });
  await field.init();
  update();
  field.stage = field.stageTarget;
  if (field.reduced) {
    // 减少动态效果：只在滚动停稳后绘制静止画面
    field.snap();
    let t = 0;
    addEventListener('scroll', () => {
      clearTimeout(t);
      t = window.setTimeout(() => {
        field!.stageTarget = Math.round(progress());
        field!.snap();
      }, 80);
    }, { passive: true });
  } else if (visible && !document.hidden) field.start();
  canvas.dataset.ready = '';
}

addEventListener('scroll', update, { passive: true });
new ResizeObserver(() => {
  place();
  field?.resize();
  update();
  if (field?.reduced) field.snap();
}).observe(canvas);
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  if (!field || field.reduced) return;
  if (visible && !document.hidden) field.start();
  else field.stop();
}).observe(root);
document.addEventListener('visibilitychange', () => {
  if (!field || field.reduced) return;
  if (document.hidden) field.stop();
  else if (visible) field.start();
});
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  field?.point((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, true);
  aim(e);
}, { passive: true });
addEventListener('pointerdown', (e) => e.pointerType === 'touch' && aim(e), { passive: true });

/** 指向某台设备时，立即朝它发出一道指令 */
let aimed: string | null = null;
function aim(e: PointerEvent) {
  if (!scene || !field || field.reduced) return;
  const r = canvas.getBoundingClientRect();
  const free = !(e.target as Element).closest?.('a, button');
  const n = field.stage < 0.12 && free ? scene.pick(e.clientX - r.left, e.clientY - r.top) : null;
  if (n === aimed) return;
  aimed = n;
  root.style.cursor = n ? 'pointer' : '';
  if (n) scene.send(n);
}
document.documentElement.addEventListener('pointerleave', () => field?.point(0, 0, false));
document.addEventListener('themechange', () => {
  field?.syncTheme();
  if (field?.reduced) field.snap();
});

update();
document.fonts?.ready.then(place);
boot().catch((err) => {
  console.warn('[story]', err);
  field = null;
  scene = null;
  root.dataset.fallback = '';
});
