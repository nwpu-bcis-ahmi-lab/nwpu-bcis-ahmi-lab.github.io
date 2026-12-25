import { Program, type V3 } from '../hero/gl';
import type { HeroScene } from '../hero/scene';
import { zoom } from '../zoom';
import { DOT_FS, DOT_VS, LINE_FS, LINE_VS, MASK_FS, MASK_VS } from './shaders';
import { GRASP, RINGS, writeHand } from './hand';

type Mat4 = Float32Array;

/** 每个形态在画面中的摆放 */
export interface Pose {
  x: number;
  y: number;
  z?: number;
  scale: number;
  yaw: number;
  pitch: number;
  roll?: number;
  /** 左右镜像（手部用，让手臂从右侧伸入画面） */
  mirror?: boolean;
}

export interface FieldOptions {
  stage?: number;
  /** 由容器宽高比决定各形态的摆放 */
  layout: (aspect: number) => Pose[];
  /** 为文字让出空间：左侧压暗（side）与底部渐隐（cut），坐标均为 ndc */
  fade?: (stage: number, aspect: number) => { side: [from: number, to: number, min: number]; cut: [from: number, to: number] };
  intro?: boolean;
  dot?: boolean;
  /** 首屏场景（人物与设备），只在首页使用；第 0 形态的线由它牵引 */
  hero?: (gl: WebGL2RenderingContext) => Promise<HeroScene>;
}

/** 系统形态里念头往返的位置、幅度与周期，与 shaders.ts 一致 */
const VIA = { x: 0.62, z: 0.42, mid: 0.24, drop: 1.24, loop: 10 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function perspective(fov: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fov / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

function model(p: Pose, extraYaw = 0, extraPitch = 0, spin = 0): Mat4 {
  const cy = Math.cos(p.yaw + extraYaw), sy = Math.sin(p.yaw + extraYaw);
  const cx = Math.cos(p.pitch + extraPitch), sx = Math.sin(p.pitch + extraPitch);
  const cz = Math.cos((p.roll ?? 0) + spin), sz = Math.sin((p.roll ?? 0) + spin);
  const s = p.scale;
  const m = p.mirror ? -1 : 1;
  // R = Rx * Ry * Rz，镜像作用在屏幕 x 方向
  const r00 = cy * cz, r01 = -cy * sz, r02 = sy;
  const r10 = sx * sy * cz + cx * sz, r11 = -sx * sy * sz + cx * cz, r12 = -sx * cy;
  const r20 = -cx * sy * cz + sx * sz, r21 = cx * sy * sz + sx * cz, r22 = cx * cy;
  return new Float32Array([
    r00 * s * m, r10 * s, r20 * s, 0,
    r01 * s * m, r11 * s, r21 * s, 0,
    r02 * s * m, r12 * s, r22 * s, 0,
    p.x, p.y, p.z ?? 0, 1,
  ]);
}

const apply = (m: Mat4, v: V3): V3 => [
  m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
  m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
  m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
];

function readColor(name: string): V3 {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const [r = 255, g = 255, b = 255] = raw.split(/[\s,]+/).map(Number);
  return [r / 255, g / 255, b / 255];
}

export class RingField {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private opt: FieldOptions;
  private line!: Program;
  private mask!: Program;
  private dot!: Program;
  private hero: HeroScene | null = null;
  private handTex!: WebGLTexture;
  private handBuf = new Float32Array(RINGS * 16);
  private vao!: WebGLVertexArrayObject;

  private raf = 0;
  private running = false;
  private ready = false;
  private last = 0;
  private time = 12;
  private seg = 320;
  private dpr = 1;
  /** 线宽的单位：大窗口里版面等比放大，线也跟着加粗，疏密与笔记本上一致 */
  private pen = 1;
  private w = 1;
  private h = 1;
  private slow = 0;

  /** 目标值与平滑后的当前值 */
  stageTarget: number;
  stage: number;
  gripTarget = 0;
  private grip = 0;
  private intro = 0;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0, heat: 0, inside: false };
  private gaze = { x: 0, y: 0 };
  private ink: V3 = [1, 1, 1];
  private ground: V3 = [0, 0, 0];
  private raise: V3 = [0.1, 0.1, 0.1];
  private neg: V3 = [0.6, 0.7, 1];
  private pos: V3 = [1, 0.65, 0.6];
  private light = false;
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  static supported() {
    try {
      return Boolean(document.createElement('canvas').getContext('webgl2'));
    } catch {
      return false;
    }
  }

  constructor(canvas: HTMLCanvasElement, opt: FieldOptions) {
    this.canvas = canvas;
    this.opt = opt;
    this.stage = this.stageTarget = opt.stage ?? 0;
    const gl = canvas.getContext('webgl2', { antialias: true, stencil: Boolean(opt.hero), alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.intro = opt.intro === false || this.reduced ? 1 : 0;
    if (opt.hero) this.seg = 420;
    if (matchMedia('(max-width: 820px)').matches) this.seg = 220;
  }

  async init() {
    const gl = this.gl;
    this.line = new Program(gl, LINE_VS, LINE_FS);
    this.mask = new Program(gl, MASK_VS, MASK_FS);
    this.dot = new Program(gl, DOT_VS, DOT_FS);
    this.vao = gl.createVertexArray()!;
    this.handTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.handTex);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.syncTheme();
    if (this.opt.hero) this.hero = await this.opt.hero(gl);
    this.resize();
    this.ready = true;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.stop();
      this.ready = false;
    });
  }

  syncTheme() {
    this.ink = readColor('--c-ink');
    this.neg = readColor('--c-neg');
    this.pos = readColor('--c-pos');
    const g = (this.ground = readColor('--c-ground'));
    // 画面里实体部件的底色：在页面底色上略加一点墨
    this.raise = g.map((v, i) => v + (this.ink[i] - v) * 0.085) as V3;
    this.light = g[0] + g[1] + g[2] > 1.5;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const cap = this.seg < 300 ? 1.75 : 2;
    const ratio = window.devicePixelRatio || 1;
    this.dpr = Math.min(cap, this.hero ? Math.max(1.5, ratio) : ratio) * (this.slow > 1 ? 0.75 : 1);
    this.pen = this.dpr * zoom();
    this.w = Math.max(2, Math.round(r.width * this.dpr));
    this.h = Math.max(2, Math.round(r.height * this.dpr));
    if (this.canvas.width !== this.w || this.canvas.height !== this.h) {
      this.canvas.width = this.w;
      this.canvas.height = this.h;
    }
  }

  /** 指针位置，取画布内的 ndc 坐标 */
  point(x: number, y: number, inside: boolean) {
    const p = this.pointer;
    const moved = Math.hypot(x - p.tx, y - p.ty);
    p.tx = x;
    p.ty = y;
    p.inside = inside;
    if (inside) p.heat = Math.min(1, p.heat + moved * 2.2);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      // 静止时约 60 帧即可，滚动与指针活动时跟随屏幕刷新率
      const idle = this.stage === this.stageTarget && this.pointer.heat < 0.05;
      if (idle && now - this.last < 13) return;
      // 刚恢复播放的第一帧，时间戳可能略早于 last
      const dt = clamp((now - this.last) / 1000, 0, 0.05);
      this.last = now;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** 立即跳到目标并绘制一帧（用于减少动态效果与首帧） */
  snap() {
    this.stage = this.stageTarget;
    this.grip = this.gripTarget;
    this.intro = 1;
    this.frame(0);
  }

  private frame(dt: number) {
    if (!this.ready) return;
    const gl = this.gl;

    // 帧率自适应：持续掉帧时降低采样
    if (dt > 0.028) this.slow = Math.min(3, this.slow + dt);
    else this.slow = Math.max(0, this.slow - dt * 0.25);
    if (this.slow > 1.6 && this.seg > 160) {
      this.seg = 160;
      this.resize();
    }

    const k = (rate: number) => 1 - Math.exp(-rate * dt);
    this.time += dt;
    if (this.intro < 1) this.intro = Math.min(1, this.intro + dt / (this.hero ? 3.6 : 2.1));
    this.stage += (this.stageTarget - this.stage) * k(6.5);
    if (Math.abs(this.stageTarget - this.stage) < 0.0004) this.stage = this.stageTarget;
    this.grip += (this.gripTarget - this.grip) * k(2.6);
    const p = this.pointer;
    p.x += (p.tx - p.x) * k(5);
    p.y += (p.ty - p.y) * k(5);
    p.heat *= Math.exp(-dt * 1.6);

    const aspect = this.w / this.h;
    const poses = this.opt.layout(aspect);
    const st = this.stage;
    const t = this.time;

    const fov = (24 * Math.PI) / 180;
    const D = 11;
    const proj = perspective(fov, aspect, 2, 30);
    const vp = new Float32Array(proj);
    vp[12] = 0;
    vp[14] = proj[14] - D * proj[10];
    vp[15] = D;

    // 眼球朝向指针
    const eye = poses[3];
    const halfH = Math.tan(fov / 2) * D;
    const gx = p.inside ? clamp((p.x * halfH * aspect - eye.x) / 4, -1, 1) : 0.35 * Math.sin(t * 0.43);
    const gy = p.inside ? clamp((p.y * halfH - eye.y) / 3, -1, 1) : 0.22 * Math.sin(t * 0.31 + 1);
    this.gaze.x += (gx - this.gaze.x) * k(4);
    this.gaze.y += (gy - this.gaze.y) * k(4);

    const sway = this.reduced ? 0 : 1;
    const mats = [
      new Float32Array(16),
      model(poses[1], p.x * 0.03, -p.y * 0.03),
      model(poses[2], p.x * 0.1, -p.y * 0.1, t * 0.09 * sway),
      model(poses[3], this.gaze.x * 0.34, -this.gaze.y * 0.28),
      model(poses[4], 0.05 * Math.sin(t * 0.4) * sway + p.x * 0.08, 0.03 * Math.sin(t * 0.53) * sway - p.y * 0.05),
      model(poses[5], 0.05 * Math.sin(t * 0.33) * sway + p.x * 0.1, 0.025 * Math.sin(t * 0.47) * sway - p.y * 0.06),
    ];
    const all = new Float32Array(96);
    mats.forEach((m, i) => all.set(m, i * 16));

    const touch = smooth(0.72, 0.98, this.grip);
    writeHand(this.handBuf, this.grip, touch);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.handTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, RINGS, 0, gl.RGBA, gl.FLOAT, this.handBuf);
    const hero = st < 1 ? this.hero : null;
    if (hero) hero.update(dt, this.reduced, p.inside ? p : { x: 0, y: 0 }, this.intro);

    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    if (hero) hero.draw({ vp, res: [this.w, this.h], dpr: this.dpr, pen: this.pen, inks: { ink: this.ink, ground: this.ground, raise: this.raise, neg: this.neg, pos: this.pos, light: this.light }, show: 1, intro: this.intro, leave: smooth(0, 1, st) });
    gl.bindVertexArray(this.vao);

    const span = Math.max(9.6, halfH * 2 * aspect * 1.32) / poses[1].scale;
    const pupil = 0.4 + 0.07 * Math.sin(t * 0.8) + 0.04 * Math.sin(t * 2.1);
    // 虹膜环距低于约 2.6 个设备像素时抽稀
    const gap = (0.76 / 98) * eye.scale * (this.h / (2 * halfH));
    const thin = Math.max(1, Math.ceil(2.6 / gap));
    const shared = (q: Program) => {
      gl.useProgram(q.id);
      gl.uniformMatrix4fv(q.u('uVP'), false, vp);
      gl.uniformMatrix4fv(q.u('uM[0]'), false, all);
      gl.uniform1i(q.u('uHand'), 1);
      gl.uniform1f(q.u('uStage'), st);
      gl.uniform1f(q.u('uTime'), t);
      if (hero) hero.uniforms(gl, q, this.intro);
      gl.uniform1f(q.u('uSpan'), span);
      gl.uniform1f(q.u('uPupil'), pupil);
      gl.uniform1f(q.u('uSeg'), this.seg);
      gl.uniform1f(q.u('uThin'), thin);
      gl.uniform2f(q.u('uRes'), this.w, this.h);
      gl.uniform3f(q.u('uPoke'), p.x, p.y, p.heat);
    };
    const strip = (this.seg + 1) * 2;

    // 1. 隐藏面写深度
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.2, 6);
    if (st >= 1) {
      shared(this.mask);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, strip, RINGS - 1);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 2. 念头：画在环线之前，看起来就像在形体内部发光
    if (this.opt.dot !== false) {
      const anchors: { at: V3; size: number; a: number }[] = [
        { at: [0, 0, 0], size: 0.05, a: 0 },
        { at: [lerp(-0.4, 3.4, (t * 0.12) % 1) * Math.min(1, aspect / 1.6), poses[1].y, 0.2], size: 0.05, a: 0 },
        { at: apply(mats[2], [1.34 * Math.cos(t * 0.55), 1.34 * Math.sin(t * 0.55), 0]), size: 0.1 * poses[2].scale, a: 0.95 },
        { at: apply(mats[3], [0, 0, 0.34]), size: 0.087 * poses[3].scale, a: 1 },
        { at: apply(mats[4], GRASP), size: 0.265 * poses[4].scale, a: 1 },
        { at: apply(mats[5], [VIA.x, VIA.mid + VIA.drop * Math.cos((t * 2 * Math.PI) / VIA.loop), VIA.z]), size: 0.075 * poses[5].scale, a: 1 },
      ];
      const i = Math.min(4, Math.floor(st));
      const f = smooth(0.12, 0.88, st - i);
      const A = anchors[i], B = anchors[i + 1];
      const at: V3 = [lerp(A.at[0], B.at[0], f), lerp(A.at[1], B.at[1], f), lerp(A.at[2], B.at[2], f)];
      const size = lerp(A.size, B.size, f);
      const alpha = lerp(A.a, B.a, f) * smooth(0.55, 1, this.intro);
      gl.useProgram(this.dot.id);
      gl.uniformMatrix4fv(this.dot.u('uVP'), false, vp);
      gl.uniform2f(this.dot.u('uRes'), this.w, this.h);
      gl.uniform1f(this.dot.u('uCore'), 0);
      const disc = (p: V3, r: number, col: V3, a: number, halo: number) => {
        gl.uniform3fv(this.dot.u('uAt'), p);
        gl.uniform1f(this.dot.u('uSize'), (r / halfH) * D);
        gl.uniform3fv(this.dot.u('uCol'), col);
        gl.uniform1f(this.dot.u('uAlpha'), a);
        gl.uniform1f(this.dot.u('uHalo'), halo);
        gl.uniform1f(this.dot.u('uPx'), Math.min(0.4, (1.1 * halfH) / (r * this.h * 0.5)));
      };
      // 浅色主题下瞳孔需要自己的深色
      const open = smooth(2.75, 3, st) * (1 - smooth(3, 3.2, st));
      if (this.light && open > 0.01) {
        gl.disable(gl.DEPTH_TEST);
        disc(apply(mats[3], [0, 0, 0.3]), pupil * 0.985 * eye.scale, this.ink, open, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.enable(gl.DEPTH_TEST);
      }
      disc(at, size, this.pos, alpha, 1);
      const solid = st > 3.4 && st < 4.5;
      // 系统形态里，念头落到某一层之下时会被那一层挡住
      if (st <= 3.4) gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (solid) {
        // 手部阶段物体是实心的，需要挡住背后的手指
        gl.depthMask(true);
        gl.colorMask(false, false, false, false);
        gl.uniform1f(this.dot.u('uCore'), 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
      }
    }

    // 3. 环线
    shared(this.line);
    const fade = this.opt.fade?.(st, aspect) ?? { side: [-3, -2, 1], cut: [-3, -2] };
    gl.uniform3fv(this.line.u('uInk'), this.ink);
    gl.uniform3fv(this.line.u('uNeg'), this.neg);
    gl.uniform3fv(this.line.u('uPos'), this.pos);
    gl.uniform3fv(this.line.u('uSide'), fade.side);
    gl.uniform2fv(this.line.u('uCut'), fade.cut);
    gl.uniform1f(this.line.u('uHalf'), (aspect < 0.9 ? 0.5 : 0.56) * this.pen);
    // 透视残影：被遮住的环线保留极淡的一层
    gl.disable(gl.DEPTH_TEST);
    if (hero) {
      // 首屏里只有解码面是透光的：隔着它仍能看见穿过去的线
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      gl.uniform1f(this.line.u('uGhost'), 0.5 * (1 - smooth(0, 0.35, st)));
    } else gl.uniform1f(this.line.u('uGhost'), 0.1 * (1 - smooth(2.5, 2.9, st) * (1 - smooth(3.1, 3.5, st))));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, strip, RINGS);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform1f(this.line.u('uGhost'), 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, strip, RINGS);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }
}
