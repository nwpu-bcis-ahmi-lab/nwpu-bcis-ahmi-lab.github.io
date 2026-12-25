/**
 * 首屏场景：同一个念头分两路去驱动设备。
 *   上路  脑电自头环引出，依次穿过预处理、特征提取、分类三道解码面（蓝）
 *   下路  神经冲动沿颈、肩、手臂下行，手握拢，臂环读出肌电（红）
 * 两股指令并流后再分向四台设备，轮流演示只用脑、只用肌肉、两路协同。
 * 这里负责按版面摆放（layout）、安排时间线（update）、把结果交给绘制模块（draw、uniforms）。
 */
import { Figure, type Inks, type Rig } from './figure';
import { Fleet, type DeviceFrame } from './fleet';
import { Panes } from './panes';
import type { DeviceName } from './devices';
import type { Program, V3 } from './gl';

/** 版面给画面留出的区域，单位为画布的 CSS 像素 */
export interface Frame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  floor: number;
  wide: boolean;
}
interface Spot {
  x: number;
  y: number;
  k: number;
  roll?: number;
}
interface Lane {
  to: [number, number];
  dir: [number, number];
  /** 收束处的控制长度 */
  lead: number;
  gap: number;
  wave: number;
}
interface Plan {
  unit: number;
  /** 一个设计像素对应的 CSS 像素 */
  amp: number;
  figure: Spot;
  rest: { fore: number; bend: number; nod: number };
  /** 中间那道解码面的中心、相邻两面的距离、半宽与半高 */
  panes: { x: number; y: number; step: number; half: [number, number] };
  /** 两股指令并流处：各条路线的位置与走向（每向右一单位下降多少）、行距、两股之间的缝 */
  merge: { at: [number, number, number][]; gap: number; seam: number };
  spots: Record<DeviceName, Spot>;
  /** 三个分类口各一条路线；第四条给通向机器人的肌电，宽屏时与第三条重合 */
  lanes: Lane[];
}
export type Route = 'bci' | 'emg' | 'both';
interface Act {
  by: Route;
  lane: number;
  device: DeviceName;
}
/** 版面上文字标注的位置（画布 CSS 像素） */
export interface Marks {
  bci: [number, number];
  emg: [number, number];
  panes: [number, number][];
  /** 画面很小，肌电一侧只放得下名称 */
  tight: boolean;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (n: number) => {
  const s = Math.sin(n) * 43758.5453;
  return s - Math.floor(s);
};
/** 平滑噪声，−1…1 */
const drift = (x: number, seed: number) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f),
    k = seed * 57.31;
  return (hash(i + k) * (1 - u) + hash(i + 1 + k) * u) * 2 - 1;
};
/** 临界阻尼弹簧 */
class Spring {
  v = 0;
  constructor(
    public x = 0,
    private w = 6,
  ) {}
  /** 朝目标走一步；w 可临时换快慢，速度保持连续 */
  to(t: number, dt: number, w = this.w) {
    const e = Math.exp(-w * dt),
      d = this.x - t,
      c = this.v + w * d;
    this.x = t + (d + c * dt) * e;
    this.v = (c - w * (d + c * dt)) * e;
    return this.x;
  }
}
const springs = (n: number, w: number) => Array.from({ length: n }, () => new Spring(0, w));

/** 设备、解码面统一的朝向与俯角；路线沿车头方向在画面中略微下倾 */
const YAW = 1.05,
  PITCH = 0.17;
const AHEAD: V3 = [Math.sin(YAW), -Math.cos(YAW) * Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH)];
const ASIDE: V3 = [Math.cos(YAW), Math.sin(YAW) * Math.sin(PITCH), -Math.sin(YAW) * Math.cos(PITCH)];
const ABOVE: V3 = [0, Math.cos(PITCH), Math.sin(PITCH)];
const HEADING: [number, number] = [AHEAD[0] / Math.hypot(AHEAD[0], AHEAD[1]), AHEAD[1] / Math.hypot(AHEAD[0], AHEAD[1])];

const FOV = (24 * Math.PI) / 180,
  DIST = 11,
  HALF = Math.tan(FOV / 2) * DIST;
const DEVICES: DeviceName[] = ['diver', 'car', 'chair', 'robot'];
/** 轮流上演：只用脑、只用肌肉、两路协同、再来一次只用脑 */
const ACTS: Act[] = [
  { by: 'bci', lane: 1, device: 'car' },
  { by: 'emg', lane: 2, device: 'robot' },
  { by: 'both', lane: 0, device: 'diver' },
  { by: 'bci', lane: 2, device: 'chair' },
];
const LENGTH = 7.2;
/** 参与引出脑电的八个电极，自上而下 */
const PICK = [5, 0, 4, 4, 3, 3, 6, 6];

/** 光脉冲自起点出发 t 秒后在指令线上的位置：先到并流处 k，再到落点之后 */
const travel = (t: number, k: number, end: number, first: number) =>
  t < 0 || t > first + 1.15
    ? -1
    : t < first
      ? k * Math.pow(t / first, 1.35)
      : lerp(k, end, 1 - Math.pow(1 - clamp((t - first) / 1.15), 1.5));
const MERGE_BCI = 0.42,
  MERGE_EMG = 0.85;

export class HeroScene {
  readonly figure: Figure;
  readonly fleet: Fleet;
  readonly panes: Panes;
  /** 当前上演的一幕；哪一路亮起、标注是否该出现，变化时通知页面 */
  act = ACTS[0];
  onchange: ((s: { device: DeviceName; bci: boolean; emg: boolean; entered: boolean }) => void) | null = null;
  private told = '';
  marks: Marks = {
    bci: [0, 0],
    emg: [0, 0],
    panes: [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    tight: false,
  };
  private frame: Frame = { width: 1440, height: 900, left: 63, right: 1377, top: 250, floor: 822, wide: true };
  private plan!: Plan;
  private time = 0;
  private clock = 0;
  private turn = 0;
  private rig!: Rig;
  private tilt: [number, number] = [0, 0];
  private pods = new Float32Array(32);
  private podN = new Float32Array(24);
  private band = new Float32Array(12);
  private bandN = new Float32Array(9);
  private paneAt: V3[] = [];
  private s = {
    head: new Spring(0, 2.6),
    nod: new Spring(0, 2.6),
    hand: new Spring(0, 5),
    think: new Spring(0, 6),
    motor: new Spring(0, 7),
    power: new Spring(0, 10),
    glow: springs(3, 7),
    feat: new Spring(0, 5),
    pick: springs(3, 9),
    warmB: springs(3, 3.4),
    warmE: springs(3, 3.4),
    bci: new Spring(0, 5),
    emg: new Spring(0, 5),
    grip: springs(5, 9),
    tense: new Spring(0, 7),
    bandA: new Spring(0, 8),
    muscle: new Spring(0, 7),
    flowA: new Spring(0, 12),
    go: springs(4, 2.1),
    shift: springs(4, 1.7),
    dive: new Spring(0, 1.8),
    lampB: springs(4, 5),
    lampE: springs(4, 5),
  };
  private miles = [0, 0, 0, 0];
  /** 距各路线上一次发出指令的秒数 */
  private sinceB = [9, 9, 9];
  private sinceE = [9, 9, 9];
  /** 脑电波包与神经冲动：沿各自路径行进的位置与速度 */
  private packet = { x: -1, v: 0 };
  private flow = { x: -1, v: 0 };

  constructor(gl: WebGL2RenderingContext) {
    this.figure = new Figure(gl);
    this.fleet = new Fleet(gl);
    this.panes = new Panes(gl);
  }
  async load(url: string) {
    await this.figure.load(url);
    this.layout(this.frame);
  }

  // ---------- 版面 ----------
  private px(x: number, y: number): [number, number] {
    const f = this.frame,
      u = f.height / 2 / HALF;
    return [(x - f.width / 2) / u, (f.height / 2 - y) / u];
  }
  layout(f: Frame) {
    this.frame = f;
    const unit = f.height / 2 / HALF;
    if (f.wide) {
      // 画幅接近 1314 × 566 时设备自上而下排成三行；又宽又矮时人物放大、设备改为前后错开的两列，按比例平滑过渡
      const w = f.right - f.left,
        h = f.floor - f.top,
        flat = smooth(2.3, 3.7, w / h);
      const a = clamp(Math.min(w / 1314, h / 566), 0.45, 4),
        b = clamp(h / 330, 0.6, 4);
      const num = (u: number, v: number) => lerp(u * a, v * b, flat);
      const L = (u: number, v: number) => f.left + num(u, v),
        R = (u: number, v: number) => f.right - num(u, v),
        Y = (u: number, v: number) => f.floor - num(u, v);
      const panes: Plan['panes'] = { x: L(542, 424), y: Y(436, 250), step: num(67, 53), half: [num(46, 36), num(73, 53)] };
      const lanes: Lane[] = [
        { to: [R(322, 552), Y(454, 264)], dir: [0.9998, 0.02], lead: num(110, 80), gap: num(8.6, 6.4), wave: num(5, 3.5) },
        { to: [R(330, 290), Y(249, 169)], dir: HEADING, lead: num(120, 120), gap: num(4.8, 3.6), wave: 0 },
        { to: [R(392, 462), Y(68, 54)], dir: HEADING, lead: num(84, 70), gap: num(4.6, 3.5), wave: 0 },
      ];
      // 并流处取在分类口与设备之间的固定比例上，窗口再宽或再窄都不会越过设备
      const out = panes.x + panes.step * HEADING[0] + panes.half[0] * ASIDE[0],
        join = (i: number, u: number, v: number) => lerp(out, lanes[i].to[0], lerp(u, v, flat));
      const at: Plan['merge']['at'] = [
        [join(0, 0.57, 0.66), Y(430, 258), -0.16],
        [join(1, 0.58, 0.4), Y(276, 182), 0.06],
        [join(2, 0.655, 0.59), Y(94, 70), 0.26],
      ];
      this.plan = {
        unit,
        amp: num(1, 0.68),
        rest: { fore: 0.05, bend: -0.2, nod: 0 },
        figure: { x: L(188, 140), y: Y(386, 226), k: num(118, 74) },
        panes,
        merge: { at: [...at, at[2]], gap: num(4.4, 3.2), seam: num(5, 3.5) },
        spots: {
          diver: { x: R(198, 452), y: Y(456, 266), k: num(34, 25), roll: 0.13 },
          car: { x: R(160, 140), y: Y(232, 152), k: num(27.5, 21.5) },
          chair: { x: R(366, 424), y: Y(65, 50), k: num(15.6, 10.8) },
          robot: { x: R(100, 112), y: Y(39, 28), k: num(22, 16.5) },
        },
        lanes: [...lanes, lanes[2]],
      };
    } else {
      // 上图下文：390 宽的近方形画幅，四台设备在右侧各占一行；屏幕有富余高度时，越靠上的行抬得越多
      const w = f.right - f.left,
        h = f.floor - f.top,
        k = clamp(Math.min(w / 350, h / 372), 0.36, 2);
      const spare = clamp(h - 372 * k, 0, 52 * k);
      const X = (x: number) => (f.left + f.right) / 2 + (x - 195) * k,
        Y = (y: number, up = 0) => f.floor - y * k - spare * up;
      this.plan = {
        unit,
        amp: k * 0.55,
        rest: { fore: 0.36, bend: -0.5, nod: 0.02 },
        figure: { x: X(58), y: Y(180), k: 55 * k },
        panes: { x: X(193), y: Y(268), step: 31 * k, half: [23 * k, 36 * k] },
        merge: {
          at: [
            [X(273), Y(318, 0.6), -3],
            [X(280), Y(240, 0.2), 0.1],
            [X(257), Y(176, 0.1), 3],
            [X(236), Y(53), 0.16],
          ],
          gap: 2.4 * k,
          seam: 3 * k,
        },
        spots: {
          diver: { x: X(330), y: Y(338, 0.9), k: 13.5 * k, roll: 0.13 },
          car: { x: X(334), y: Y(230, 0.25), k: 10.6 * k },
          chair: { x: X(318), y: Y(106, 0.12), k: 6.4 * k },
          robot: { x: X(338), y: Y(14), k: 9.4 * k },
        },
        lanes: [
          { to: [X(297), Y(337, 0.9)], dir: [0.9998, 0.02], lead: 24 * k, gap: 3.4 * k, wave: 2 * k },
          { to: [X(301), Y(235, 0.25)], dir: HEADING, lead: 18 * k, gap: 2.4 * k, wave: 0 },
          { to: [X(294), Y(106, 0.12)], dir: HEADING, lead: 20 * k, gap: 2.4 * k, wave: 0 },
          { to: [X(302), Y(22)], dir: HEADING, lead: 30 * k, gap: 2.4 * k, wave: 0 },
        ],
      };
    }
    const p = this.plan.panes,
      [hx, hy] = p.half,
      cx = (i: number) => p.x + (i - 1) * p.step * HEADING[0],
      cy = (i: number) => p.y - (i - 1) * p.step * HEADING[1];
    this.paneAt = [0, 1, 2].map((i) => {
      const z = ((i - 1) * p.step * (AHEAD[2] / AHEAD[0])) / unit,
        [x, y] = this.px(cx(i), cy(i));
      return [x * (1 - z / DIST), y * (1 - z / DIST), z];
    });
    const low = hy * ABOVE[1] + hx * ASIDE[1];
    const { x: fx, y: fy, k: fk } = this.plan.figure,
      tight = !f.wide && fk < 44;
    this.marks = {
      // 宽屏时在解码面上方；窄屏时在头顶上方，与正文左缘对齐
      bci: f.wide ? [cx(0) - hx * ASIDE[0], cy(0) - low - 8 * this.plan.amp] : [f.left, cy(0) - low - 3 * this.plan.amp],
      panes: [0, 1, 2].map((i) => [cx(i), cy(i) + low + 6 * this.plan.amp]),
      // 臂环右侧、肌电线的下方
      emg: f.wide ? [fx + fk * 2.66, Math.min(fy + fk * 2.9, f.floor - 26 * Math.max(1, this.plan.amp))] : [fx + fk * 2, f.floor - (tight ? 20 : 37)],
      tight,
    };
  }

  /** 画布坐标（CSS 像素）落在哪台设备上 */
  pick(x: number, y: number): DeviceName | null {
    let best: DeviceName | null = null,
      d = 1;
    for (const n of DEVICES) {
      const s = this.plan.spots[n],
        cy = n === 'diver' ? s.y : s.y - s.k * (n === 'chair' ? 5.5 : 2.4),
        q = Math.hypot(x - s.x, y - cy) / (s.k * (n === 'chair' ? 6 : 5.2));
      if (q < d) {
        d = q;
        best = n;
      }
    }
    return best;
  }
  /** 立即朝某台设备发出指令，走它自己的那一路 */
  send(n: DeviceName) {
    if (n === this.act.device && this.clock < 5) return;
    this.turn = ACTS.findIndex((a) => a.device === n);
    this.act = ACTS[this.turn];
    // 上一个念头还亮着时，先留一口气让它淡出，再开始新的
    this.clock = Math.max(this.s.power.x, this.s.flowA.x, this.s.muscle.x) > 0.08 ? -0.35 : 0;
  }

  // ---------- 时间线 ----------
  /** intro：入场进度 0…1，第一个念头与入场同步，由它把线依次画出来 */
  update(dt: number, still: boolean, pointer: { x: number; y: number }, intro: number) {
    this.time += dt;
    this.clock = intro < 0.1 ? 0 : this.clock + dt;
    if (this.clock > LENGTH && !still) {
      this.clock = 0;
      this.turn = (this.turn + 1) % ACTS.length;
      this.act = ACTS[this.turn];
    }
    const c = this.clock,
      t = this.time,
      s = this.s,
      { by, lane, device } = this.act,
      brain = by !== 'emg',
      body = by !== 'bci';
    const hit = (at: number) => c >= at && c - dt < at,
      during = (a: number, b: number) => c > a && c < b;
    // 按时间表行进；中途改换念头时保持原来的速度滑出去，同时淡出
    const run = (q: { x: number; v: number }, on: boolean, at: (c: number) => number) => {
      if (on) {
        q.x = at(c);
        q.v = dt ? (q.x - at(c - dt)) / dt : 0;
      } else q.x += q.v * dt;
    };

    // 上路：念头 → 脑电流过三道面 → 分类口点亮 → 指令发出
    s.think.to(brain && during(0, 1.5) ? 1 : 0, dt);
    s.power.to(brain && during(0.12, 1.7) ? 1 : 0, dt);
    run(this.packet, brain && c > 0.1, (v) => lerp(-0.14, 1.08, (1 - Math.cos(Math.PI * clamp((v - 0.15) / 1.75))) / 2));
    const passed = brain && c > 0.1 ? this.packet.x : -1;
    [0.66, 0.83, 1].forEach((u, i) => s.glow[i].to(passed > u - 0.05 && c < 2.3 + i * 0.5 ? 1 : 0, dt));
    s.feat.to(passed > 0.7 && c < 4.6 ? 1 : 0, dt);
    s.pick.forEach((q, i) => q.to(i === lane && passed > 0.96 && c < 5.2 ? 1 : 0, dt));
    s.bci.to(brain && during(0.1, 5.4) ? 1 : 0, dt);
    // 下路：运动区 → 神经冲动下行 → 前臂收紧、手握拢 → 臂环读出肌电 → 指令发出
    s.motor.to(body && during(0, 1.2) ? 1 : 0, dt);
    run(this.flow, body && c > 0.06, (v) => lerp(-0.1, 1.14, smooth(0.08, 1.25, v)));
    s.flowA.to(body && during(0.08, 1.12) ? 1 : 0, dt);
    const shut = body && during(0.9, 3.5);
    s.grip.forEach((q, i) => q.to(shut && c > 0.9 + [0.1, 0.06, 0.03, 0, 0.16][i] ? 1 : 0, dt, shut ? 9 : 3.8));
    s.tense.to(body && during(0.8, 3.4) ? 1 : 0, dt, shut ? 7 : 3.5);
    s.bandA.to(body && during(1.05, 3.6) ? 1 : 0, dt);
    s.muscle.to(body && during(1.0, 3.5) ? 1 : 0, dt);
    s.emg.to(body && during(0.1, 5.4) ? 1 : 0, dt);
    // 两路协同时，两个光脉冲同时到达并流处
    for (let i = 0; i < 3; i++) {
      this.sinceB[i] += dt;
      this.sinceE[i] += dt;
    }
    const fire = 1.74;
    if (brain && hit(fire)) this.sinceB[lane] = 0;
    if (body && hit(by === 'both' ? fire + MERGE_BCI - MERGE_EMG : 1.3)) this.sinceE[lane] = 0;
    const from = by === 'emg' ? 1.5 : 1.9,
      start = by === 'emg' ? 2.95 : 3.05;
    for (let i = 0; i < 3; i++) {
      s.warmB[i].to(brain && i === lane && during(from, 5.6) ? 1 : 0, dt);
      s.warmE[i].to(body && i === lane && during(from, 5.6) ? 1 : 0, dt);
    }
    DEVICES.forEach((n, i) => {
      const on = n === device && during(start, 5.7),
        go = s.go[i].to(on ? 1 : 0, dt);
      s.shift[i].to(go, dt);
      this.miles[i] += go * dt;
      s.lampB[i].to(on && brain ? 1 : 0, dt);
      s.lampE[i].to(on && body ? 1 : 0, dt);
    });
    s.dive.to(device === 'diver' && during(start + 0.1, 5.9) ? 1 : 0, dt);
    if (still) this.freeze();
    const now = { device: this.act.device, bci: s.bci.x > 0.4, emg: s.emg.x > 0.4, entered: intro > 0.52 },
      key = JSON.stringify(now);
    if (key !== this.told) {
      this.told = key;
      this.onchange?.(now);
    }

    // 身体：呼吸、细微晃动、看向正在控制的设备
    const live = still ? 0 : 1,
      rest = this.plan.rest,
      look = [0.05, -0.01, -0.05][lane] * smooth(0.1, 0.6, c) * (1 - smooth(5.4, 6.6, c));
    const g = s.grip.map((q, i) => clamp(q.x, 0, 1.02) + (0.1 + 0.03 * drift(t * 0.35 + i * 0.7, 20 + i)) * (1 - clamp(q.x)) * live);
    this.rig = {
      breath: (Math.sin(t * 1.42) + 0.22 * Math.sin(t * 2.84 + 0.6)) * 0.016 * live,
      headRoll: 0.008 * drift(t * 0.21, 3) * live,
      headYaw: s.head.to((0.028 * drift(t * 0.23, 1) + pointer.x * 0.05) * live, dt),
      headPitch: 0.1 + rest.nod - s.nod.to(look + (0.014 * drift(t * 0.29, 2) + pointer.y * 0.035) * live, dt),
      // 握拳时前臂略抬、手腕略收，松开时慢慢落回
      fore: rest.fore + 0.01 * drift(t * 0.37, 4) * live + 0.035 * s.tense.x,
      foreSide: 0.007 * drift(t * 0.31, 5) * live,
      hand: s.hand.to(0.03 * drift(t * 0.43, 6) * live + 0.1 * s.tense.x, dt),
      bend: rest.bend + 0.014 * drift(t * 0.39, 9) * live,
      grip: g,
      tense: s.tense.x,
    };
    this.figure.pose(this.rig);
    this.tilt = [pointer.x * 0.012, -pointer.y * 0.008];
  }
  /** 减少动态效果时的静止画面：两路同时亮着，航行器正要下潜 */
  private freeze() {
    const s = this.s,
      set = (q: Spring, x: number) => {
        q.x = x;
        q.v = 0;
      };
    this.act = ACTS[2];
    set(s.think, 0.8);
    set(s.motor, 0.8);
    set(s.power, 0.7);
    this.packet.x = 0.42;
    set(s.glow[0], 0.3);
    set(s.glow[1], 0.7);
    set(s.glow[2], 1);
    set(s.feat, 1);
    s.pick.forEach((q, i) => set(q, i ? 0 : 1));
    s.warmB.forEach((q, i) => set(q, i ? 0 : 0.85));
    s.warmE.forEach((q, i) => set(q, i ? 0 : 0.85));
    s.grip.forEach((q) => set(q, 1));
    set(s.tense, 1);
    set(s.bandA, 1);
    set(s.muscle, 0.8);
    set(s.bci, 1);
    set(s.emg, 1);
    set(s.lampB[0], 1);
    set(s.lampE[0], 1);
    set(s.flowA, 0.9);
    this.flow.x = 0.43;
  }

  /** z：沿视线方向的前后位置，画面中的大小与位置不变 */
  private matrix(s: Spot, yaw: number, pitch: number, dx = 0, dy = 0, z = 0): Float32Array {
    const far = 1 - z / DIST,
      k = (s.k / this.plan.unit) * far,
      [x, y] = this.px(s.x + dx, s.y + dy);
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cx = Math.cos(pitch),
      sx = Math.sin(pitch),
      cz = Math.cos(s.roll ?? 0),
      sz = Math.sin(s.roll ?? 0);
    // 视图 = Rz · Rx · Ry
    const a = [cy, 0, sy],
      b = [sx * sy, cx, -sx * cy],
      c = [-cx * sy, sx, cx * cy],
      r0 = a.map((v, i) => cz * v - sz * b[i]),
      r1 = a.map((v, i) => sz * v + cz * b[i]);
    return new Float32Array([...[0, 1, 2].flatMap((i) => [r0[i] * k, r1[i] * k, c[i] * k, 0]), x * far, y * far, z, 1]);
  }

  /** show：整体可见度；intro：入场进度 0…1；leave：向下一幕过渡 0…1 */
  draw(o: { vp: Float32Array; res: [number, number]; dpr: number; pen: number; inks: Inks; show: number; intro: number; leave: number }) {
    const p = this.plan,
      f = this.frame,
      k = p.amp,
      s = this.s,
      px = 1 / p.unit;
    // 多画 1px，藏在地面线下面，避免人物底边露缝
    const floor = (f.height - f.floor - 1) * o.dpr;
    // 向下一幕过渡时实体向后退开，铺展开来的线从它们面前经过
    const back = -2.6 * smooth(0, 0.4, o.leave),
      far = 1 - back / DIST;
    const M = this.matrix(
      { ...p.figure, x: p.figure.x - 90 * k * o.leave, y: p.figure.y + 40 * k * o.leave },
      this.figure.meta.yaw + this.tilt[0],
      0.05 + this.tilt[1],
      0,
      0,
      back,
    );
    const at = (v: V3): V3 => [0, 1, 2].map((i) => M[i] * v[0] + M[4 + i] * v[1] + M[8 + i] * v[2] + M[12 + i]) as V3;
    const aim = (d: { p: V3; n: V3 }, i: number, P: Float32Array, N: Float32Array) => {
      const a = at(d.p),
        e = at([d.p[0] + d.n[0], d.p[1] + d.n[1], d.p[2] + d.n[2]]),
        l = Math.hypot(e[0] - a[0], e[1] - a[1]) || 1;
      P.set([...a, 0], i * 4);
      N.set([(e[0] - a[0]) / l, (e[1] - a[1]) / l, 0], i * 3);
    };
    PICK.forEach((n, i) => aim(this.figure.pod(n, this.rig), i, this.pods, this.podN));
    this.pickBand(at).forEach((q, i) => aim(this.figure.onArm([q[0], q[1], q[2]], [q[3], q[4], q[5]]), i, this.band, this.bandN));
    const show = o.show * (1 - smooth(0, 0.5, o.leave));
    if (show < 0.01) return;
    // 大窗口里线加粗，表面的线距也按同一倍数放宽，疏密不变
    const z = o.pen / o.dpr;
    const common = { vp: o.vp, res: o.res, dpr: o.dpr, pen: o.pen, inks: o.inks, floor, px: px * z };
    this.figure.draw({
      ...common,
      model: M,
      rig: this.rig,
      time: this.time,
      think: s.think.x,
      motor: s.motor.x,
      flow: this.flow.x,
      flowA: s.flowA.x,
      band: s.bandA.x,
      show: show * smooth(0, 0.28, o.intro),
      px: z / p.figure.k,
    });
    const rise = smooth(0.3, 0.6, o.intro) * show;
    if (rise > 0.01)
      this.panes.draw({
        vp: o.vp,
        inks: o.inks,
        pen: o.pen,
        time: this.time,
        show: rise,
        at: this.paneAt.map(([x, y, z]) => [x * far, y * far, z + back] as V3),
        half: p.panes.half,
        px: px * far,
        right: ASIDE,
        up: ABOVE,
        thick: [AHEAD[0] * 5 * k, AHEAD[1] * 5 * k, AHEAD[2] * 5 * k],
        glow: s.glow.map((q) => q.x),
        feat: s.feat.x,
        pick: s.pick.map((q) => q.x),
        lane: this.act.lane,
      });
    if (o.intro <= 0.64) return;
    const list = DEVICES.map((n, i): DeviceFrame => {
      const q = p.spots[n],
        go = s.go[i],
        water = n === 'diver',
        t = this.time,
        dive = water ? s.dive.x : 0;
      // 起步时车头微抬，收住时微沉；航行器在水中起伏，收到指令后低头下潜
      const dx = s.shift[i].x * 20 * k + 120 * k * o.leave,
        dy = water ? Math.sin(t * 0.9) * 3.2 * k + dive * 17 * k : -dx * HEADING[1] * (o.leave ? 0 : 1);
      const roll = (q.roll ?? 0) + (water ? Math.sin(t * 0.9 + 1) * 0.02 - s.dive.v * 0.11 - dive * 0.05 : go.v * 0.012),
        dist = this.miles[i] * 96 * k + s.shift[i].x * 20 * k;
      const b = s.lampB[i].x,
        e = s.lampE[i].x;
      return {
        name: n,
        model: this.matrix({ ...q, roll }, YAW + this.tilt[0] * 0.6, PITCH + this.tilt[1] * 0.6, dx, dy, back),
        roll: water ? t * 0.5 + this.miles[i] * 7 : dist / q.k,
        lamp: clamp(Math.max(b, e)),
        // 两路协同时，线条染蓝、灯点红，两种颜色同时出现在设备上
        hue: b > 0.02 || e < 0.02 ? o.inks.neg : o.inks.pos,
        lampHue: e > 0.02 ? o.inks.pos : o.inks.neg,
        scale: q.k,
      };
    });
    this.fleet.draw({ ...common, show: show * smooth(0.64, 0.96, o.intro) }, list);
  }
  /** 臂环上朝向右下方、看得见的三个电极 */
  private chosen: number[][] | null = null;
  private pickBand(at: (v: V3) => V3) {
    if (this.chosen) return this.chosen;
    const o = at([0, 0, 0]);
    const score = (q: number[]) => {
      const d = at([q[3], q[4], q[5]]);
      return (d[0] - o[0]) * 0.6 - (d[1] - o[1]) * 0.9 + (d[2] - o[2]) * 0.35;
    };
    const best = [...this.figure.meta.band].sort((a, b) => score(b) - score(a)).slice(0, 3);
    return (this.chosen = best.sort((a, b) => at([b[0], b[1], b[2]])[1] - at([a[0], a[1], a[2]])[1]));
  }

  /** 供线条着色器第 0 形态使用的参数 */
  uniforms(gl: WebGL2RenderingContext, p: Program, intro: number) {
    const q = this.plan,
      u = q.unit,
      s = this.s,
      A = new Float32Array(16),
      B = new Float32Array(16),
      C = new Float32Array(16),
      U = new Float32Array(16);
    // 宽屏时轮椅与机器人同在一条路线上：车速取大者、里程相加，换设备时路面不跳
    const one = q.lanes[2] === q.lanes[3],
      speed = one ? Math.max(s.go[2].x, s.go[3].x) : 0,
      miles = one ? this.miles[2] + this.miles[3] : 0;
    q.lanes.forEach((l, i) => {
      const [x, y] = this.px(...l.to),
        n = Math.min(i, 2),
        both = one && i > 1;
      A.set([x, y, l.dir[0], l.dir[1]], i * 4);
      B.set([l.gap / u, l.lead / u, s.warmB[n].x, s.warmE[n].x], i * 4);
      C.set(
        [both ? speed : s.go[i].x, ((both ? miles : this.miles[i]) * 96 * q.amp) / u, l.wave / u, (this.frame.width * 0.5 + 20) / u],
        i * 4,
      );
      U.set([travel(this.sinceB[n], 0.2, 0.7, MERGE_BCI), travel(this.sinceE[n], 0.42, 0.79, MERGE_EMG), 0, 0], i * 4);
    });
    const P = new Float32Array(12),
      h = (q.panes.half[1] * ABOVE[1]) / u;
    this.paneAt.forEach((c, i) => P.set([c[0] / (1 - c[2] / DIST), c[1] / (1 - c[2] / DIST), h, c[2]], i * 4));
    const m = new Float32Array(q.merge.at.flatMap(([x, y, d]) => [...this.px(x, y), 1 / Math.hypot(1, d), -d / Math.hypot(1, d)]));
    gl.uniform4fv(p.u('uPod[0]'), this.pods);
    gl.uniform3fv(p.u('uPodN[0]'), this.podN);
    gl.uniform4fv(p.u('uPane[0]'), P);
    gl.uniform4fv(p.u('uBand[0]'), this.band);
    gl.uniform3fv(p.u('uBandN[0]'), this.bandN);
    gl.uniform4fv(p.u('uMerge[0]'), m);
    gl.uniform2f(p.u('uWeave'), q.merge.gap / u, q.merge.seam / u);
    gl.uniform4fv(p.u('uLaneA[0]'), A);
    gl.uniform4fv(p.u('uLaneB[0]'), B);
    gl.uniform4fv(p.u('uLaneC[0]'), C);
    gl.uniform4fv(p.u('uPulse[0]'), U);
    gl.uniform4f(p.u('uStream'), this.packet.x, s.power.x, q.amp / u, intro);
    gl.uniform2f(p.u('uMuscle'), s.muscle.x, 0);
  }
}
