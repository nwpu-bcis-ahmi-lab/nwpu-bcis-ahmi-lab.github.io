/**
 * 手部骨架 → 128 条环线的位置框架。
 * 局部坐标：+x 指向指尖，+y 手背，+z 拇指一侧。单位 1 = 10 cm。
 *
 * 每条环写入 4 个 RGBA32F texel：
 *   [0] 中心 xyz, 沿手臂的归一化位置（用于指令传播）
 *   [1] 轴 1 xyz（厚度方向）
 *   [2] 轴 2 xyz（宽度方向）
 *   [3] 截面指数, 部位编号, 触觉强度, 透明度
 */
export const RINGS = 128;

type V3 = [number, number, number];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** 绕单位轴 k 旋转 */
const turn = (v: V3, k: V3, a: number): V3 => {
  const c = Math.cos(a), s = Math.sin(a);
  const d = (v[0] * k[0] + v[1] * k[1] + v[2] * k[2]) * (1 - c);
  const x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};

interface Digit {
  base: V3;
  dir: V3;
  /** 屈曲轴：绕它正向旋转即向掌心弯曲 */
  axis: V3;
  bones: [number, number, number];
  radius: [number, number];
  open: [number, number, number];
  shut: [number, number, number];
  rings: number;
  /** 起始段埋在手掌里的长度 */
  sink: number;
}

const splay = (a: number): V3 => norm([Math.cos(a), 0, Math.sin(a)]);
const lateral = (a: number): V3 => norm([Math.sin(a), 0, -Math.cos(a)]);

const DIGITS: Digit[] = [
  { base: [0.93, 0.03, 0.285], dir: splay(0.12), axis: lateral(0.1), bones: [0.47, 0.28, 0.23], radius: [0.104, 0.071], open: [0.16, 0.26, 0.12], shut: [0.78, 0.86, 0.5], rings: 16, sink: 0.06 },
  { base: [0.98, 0.05, 0.095], dir: splay(0.02), axis: lateral(0.02), bones: [0.52, 0.32, 0.24], radius: [0.106, 0.073], open: [0.2, 0.3, 0.14], shut: [0.84, 0.9, 0.5], rings: 16, sink: 0.06 },
  { base: [0.94, 0.035, -0.1], dir: splay(-0.09), axis: lateral(-0.08), bones: [0.48, 0.3, 0.23], radius: [0.1, 0.069], open: [0.26, 0.34, 0.16], shut: [0.9, 0.94, 0.52], rings: 16, sink: 0.06 },
  { base: [0.85, 0.0, -0.28], dir: splay(-0.2), axis: lateral(-0.18), bones: [0.37, 0.22, 0.2], radius: [0.088, 0.06], open: [0.32, 0.38, 0.18], shut: [0.98, 0.96, 0.54], rings: 15, sink: 0.06 },
  { base: [0.17, -0.06, 0.2], dir: norm([0.3, -0.62, 0.72]), axis: norm([0.354, 0.729, 0.585]), bones: [0.46, 0.38, 0.3], radius: [0.15, 0.084], open: [0.1, 0.24, 0.22], shut: [0.36, 0.58, 0.58], rings: 17, sink: 0.02 },
];

const FOREARM = 28;
const PALM = 20;

/** @param grip 0 张开 → 1 握住 */
export function writeHand(out: Float32Array, grip: number, touch: number) {
  let r = 0;
  const put = (c: V3, along: number, e1: V3, e2: V3, n: number, part: number, hap: number, alpha: number) => {
    const o = r * 16;
    out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = along;
    out[o + 4] = e1[0]; out[o + 5] = e1[1]; out[o + 6] = e1[2]; out[o + 7] = 0;
    out[o + 8] = e2[0]; out[o + 9] = e2[1]; out[o + 10] = e2[2]; out[o + 11] = 0;
    out[o + 12] = n; out[o + 13] = part; out[o + 14] = hap; out[o + 15] = alpha;
    r++;
  };

  // 前臂与手掌连续缠绕：椭圆截面逐渐过渡到圆角矩形，末端收口在掌指关节
  const L0 = -2.75;
  const LP = 1.03;
  for (let k = 0; k < FOREARM + PALM; k++) {
    const arm = k < FOREARM;
    const x = arm ? mix(L0, -0.08, k / FOREARM) : mix(-0.08, LP, (k - FOREARM) / (PALM - 1));
    const belly = Math.exp(-(((x + 2.1) / 0.85) ** 2));
    const p = smooth(-0.1, 0.62, x);
    const end = smooth(0.78, LP, x);
    const a = mix(mix(0.3, 0.188, smooth(-2.3, -0.1, x)), 0.134, smooth(0, 0.9, x)) + belly * 0.09
      + 0.03 * Math.exp(-(((x - 0.34) / 0.2) ** 2));
    const b = mix(mix(0.34, 0.262, smooth(-2.3, -0.1, x)), 0.41, p) + belly * 0.1;
    const A = a * (1 - 0.42 * end * end);
    const B = b * (1 - 0.1 * end * end);
    put(
      [x - 0.02 * end, 0.02 * belly + mix(0, 0.034, smooth(0, 1, x)), 0],
      mix(0, 0.68, (x - L0) / (LP - L0)),
      [0, A, 0],
      [0.17 * B * smooth(0, 1, x), -0.04 * B * smooth(0, 1, x), B],
      mix(2, 3, smooth(-0.2, 0.7, x)),
      0,
      0,
      smooth(L0, L0 + 0.5, x),
    );
  }

  DIGITS.forEach((d, n) => {
    const thumb = n === 4;
    const [l1, l2, l3] = d.bones;
    const total = l1 + l2 + l3;
    const flex = d.open.map((o, i) => mix(o, d.shut[i], grip));
    const steps = 64;
    const soft = thumb ? 0.1 : 0.075;
    const path: { c: V3; t: V3 }[] = [];
    let c: V3 = [...d.base];
    for (let i = 0; i <= steps; i++) {
      const l = (i / steps) * total - d.sink;
      const ang =
        flex[0] * smooth(-0.02, soft * 2, l) +
        flex[1] * smooth(l1 - soft, l1 + soft, l) +
        flex[2] * smooth(l1 + l2 - soft, l1 + l2 + soft, l);
      const dir = turn(d.dir, d.axis, ang);
      path.push({ c: [...c], t: dir });
      const h = total / steps;
      c = [c[0] + dir[0] * h, c[1] + dir[1] * h, c[2] + dir[2] * h];
    }
    const at = (l: number) => {
      const f = clamp(l / total) * steps;
      const i = Math.min(steps - 1, Math.floor(f));
      const w = f - i;
      const A = path[i], B = path[i + 1];
      return {
        c: [mix(A.c[0], B.c[0], w), mix(A.c[1], B.c[1], w), mix(A.c[2], B.c[2], w)] as V3,
        t: norm([mix(A.t[0], B.t[0], w), mix(A.t[1], B.t[1], w), mix(A.t[2], B.t[2], w)]),
      };
    };
    const tipR = d.radius[1];
    for (let k = 0; k < d.rings; k++) {
      // 指尖处加密并收口成半球
      const t = k / (d.rings - 1);
      const body = total - tipR;
      const capRings = 3;
      const bodyRings = d.rings - capRings;
      const l = k < bodyRings ? (k / (bodyRings - 1)) * body : body + tipR * Math.sin(((k - bodyRings + 1) / capRings) * 1.5);
      const p = at(Math.min(l, total));
      const knuckle =
        0.008 * Math.exp(-(((l - l1) / 0.05) ** 2)) + 0.005 * Math.exp(-(((l - l1 - l2) / 0.045) ** 2));
      let rad = mix(d.radius[0], tipR, smooth(0, 1, l / total)) + knuckle;
      if (l > body) rad *= Math.sqrt(Math.max(0.02, 1 - ((l - body) / tipR) ** 2));
      const side = norm(cross(p.t, cross(d.axis, p.t)));
      const up = norm(cross(side, p.t));
      const flat = thumb ? 0.92 : 0.94;
      const hap = touch * smooth(0.62, 0.95, t);
      put(
        p.c,
        mix(0.66, 1, t),
        [up[0] * rad * flat, up[1] * rad * flat, up[2] * rad * flat],
        [-side[0] * rad, -side[1] * rad, -side[2] * rad],
        2.15,
        2 + n,
        hap,
        1,
      );
    }
  });
  return r;
}

/** 被握住的物体在手部局部坐标中的位置 */
export const GRASP: V3 = [1.19, -0.42, 0.16];
