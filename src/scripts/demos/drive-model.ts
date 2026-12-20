/**
 * 脑控驾驶的简化模型，供交互示意使用。
 *   道路    直道 — 弯道 — 直道 — 弯道 — 直道，弯道半径 100 m
 *   脑控    每隔一段时间给出“左转、直行、右转”之一，有延迟，也会识别错误
 *   共享控制 在若干候选转向中，选“既贴近人的意图、又不会越过道路边界”的一个（采样式模型预测控制）
 */
export interface Car {
  x: number;
  y: number;
  /** 车头朝向，以 x 轴为零、逆时针为正 */
  head: number;
  yaw: number;
  /** 已行驶的道路里程与当前侧向偏差（左正右负），单位米 */
  s: number;
  e: number;
  /** 脑机接口当前给出的转向，以及尚未生效的指令 */
  want: number;
  queue: { at: number; b: number }[];
  next: number;
  worst: number;
  out: boolean;
  done: boolean;
}

export const R = 100;
export const HALF_LANE = 5;
const ARC = (Math.PI / 2) * R;
const CUT = [0, 150, 150 + ARC, 300 + ARC, 300 + 2 * ARC, 450 + 2 * ARC];
export const LENGTH = CUT[5];
const V = 12;
const YAW_STEP = 0.08;
const YAW_MAX = 0.24;
const EVERY = 0.7;
const DELAY = 0.2;

/** 道路中心线上里程 s 处、向左偏移 off 的点与朝向 */
export function road(s: number, off = 0): [x: number, y: number, head: number] {
  if (s < CUT[1]) return [-off, s, Math.PI / 2];
  if (s < CUT[2]) {
    const a = Math.PI - (s - CUT[1]) / R;
    return [100 + Math.cos(a) * (R + off), 150 + Math.sin(a) * (R + off), a - Math.PI / 2];
  }
  if (s < CUT[3]) return [100 + s - CUT[2], 250 + off, 0];
  if (s < CUT[4]) {
    const a = Math.PI / 2 - (s - CUT[3]) / R;
    return [250 + Math.cos(a) * (R + off), 150 + Math.sin(a) * (R + off), a - Math.PI / 2];
  }
  return [350 + off, 150 - (s - CUT[4]), -Math.PI / 2];
}

/** 把一点投影到道路上，只在上一次里程附近寻找 */
function project(x: number, y: number, near: number): [s: number, e: number] {
  const options: [number, number][] = [
    [y, -x],
    [CUT[1] + (Math.PI - Math.atan2(y - 150, x - 100)) * R, Math.hypot(x - 100, y - 150) - R],
    [CUT[2] + x - 100, y - 250],
    [CUT[3] + (Math.PI / 2 - Math.atan2(y - 150, x - 250)) * R, Math.hypot(x - 250, y - 150) - R],
    [CUT[4] + 150 - y, x - 350],
  ];
  let best: [number, number] = [near, 99];
  let far = 1e9;
  options.forEach(([s, e], i) => {
    const t = Math.min(CUT[i + 1], Math.max(CUT[i], s));
    const d = Math.hypot(e, s - t);
    if (Math.abs(t - near) < 60 && d < far) {
      far = d;
      best = [t, e];
    }
  });
  return best;
}

export const car = (): Car => ({ x: 0, y: 0, head: Math.PI / 2, yaw: 0, s: 0, e: 0, want: 0, queue: [], next: 0.4, worst: 0, out: false, done: false });

/** 操作者看着前方一段路，想出此刻应有的转向，再从三个指令里挑最接近的一个 */
function intend(c: Car): number {
  const ahead = V * 2.6;
  const [tx, ty] = road(Math.min(LENGTH, c.s + ahead));
  let turn = Math.atan2(ty - c.y, tx - c.x) - c.head;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const yaw = (2 * V * Math.sin(turn)) / ahead;
  let best = 0;
  let gap = 1e9;
  for (const b of [0, 1, -1]) {
    const d = Math.abs(apply(c.want, b) - yaw);
    if (d < gap - 1e-6) {
      gap = d;
      best = b;
    }
  }
  return best;
}
/** 接口模型：转向指令逐级累加，直行指令让转向归零 */
const apply = (want: number, b: number) => (b ? Math.max(-YAW_MAX, Math.min(YAW_MAX, want + b * YAW_STEP)) : 0);

export interface Candidate {
  yaw: number;
  path: [number, number][];
  cost: number;
}
/** 候选转向各自向前推演一段，记录最远会偏出多少 */
export function plan(c: Car): Candidate[] {
  const list: Candidate[] = [];
  for (let i = -8; i <= 8; i++) {
    const yaw = (i / 8) * 0.3;
    let { x, y, head, s } = c;
    let r = c.yaw;
    let over = 0;
    const path: [number, number][] = [[x, y]];
    for (let k = 1; k <= 14; k++) {
      r += (yaw - r) * 0.5;
      head += r * 0.2;
      x += Math.cos(head) * V * 0.2;
      y += Math.sin(head) * V * 0.2;
      const [t, e] = project(x, y, s);
      s = t;
      if (s < LENGTH - 1) over += Math.max(0, Math.abs(e) - HALF_LANE * 0.42) ** 2 * (k / 14);
      path.push([x, y]);
    }
    list.push({ yaw, path, cost: 26 * (yaw - c.want) ** 2 + 0.05 * over });
  }
  return list;
}

/** 推进一步。accuracy 为识别正确的概率，shared 为是否启用共享控制 */
export function step(c: Car, t: number, dt: number, accuracy: number, shared: boolean, rand: () => number): Candidate[] | null {
  if (c.done) return null;
  if (t >= c.next) {
    const b = intend(c);
    const heard = rand() < accuracy ? b : [-1, 0, 1].filter((v) => v !== b)[rand() < 0.5 ? 0 : 1];
    c.queue.push({ at: t + DELAY, b: heard });
    c.next += EVERY;
  }
  while (c.queue.length && c.queue[0].at <= t) c.want = apply(c.want, c.queue.shift()!.b);
  const options = shared ? plan(c) : null;
  const yaw = options ? options.reduce((a, b) => (b.cost < a.cost ? b : a)).yaw : c.want;
  c.yaw += (yaw - c.yaw) * Math.min(1, dt / 0.35);
  c.head += c.yaw * dt;
  c.x += Math.cos(c.head) * V * dt;
  c.y += Math.sin(c.head) * V * dt;
  [c.s, c.e] = project(c.x, c.y, c.s);
  c.worst = Math.max(c.worst, Math.abs(c.e));
  if (Math.abs(c.e) > 32) c.out = c.done = true;
  if (c.s >= LENGTH - 0.6) c.done = true;
  return options;
}
