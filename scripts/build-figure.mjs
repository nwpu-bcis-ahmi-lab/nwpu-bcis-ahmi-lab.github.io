#!/usr/bin/env node
/**
 * 生成首页首屏人物的网格数据：src/scripts/hero/figure.bin
 *
 * 人物（头、肩、抬起的手臂与手）和脑电头环、肌电臂环全部由下方的有向距离场（SDF）描述，
 * 没有引用任何第三方模型，可自由修改后重新生成：
 *   npm run build:figure
 *
 * 流程：SDF → 等值面网格（surface nets）→ 二次误差简化 → 量化、差分、gzip。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const { abs, max, min, exp, cos, sin, hypot, sqrt, round, floor } = Math;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

// ---------- 向量 ----------
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ---------- 距离场基础函数 ----------
const smin = (a, b, k) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - (h * h * h * k) / 6;
};
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, a, b, c) => {
  const k0 = hypot(x / a, y / b, z / c),
    k1 = hypot(x / (a * a), y / (b * b), z / (c * c));
  return (k0 * (k0 - 1)) / max(k1, 1e-5);
};
const cap = (x, y, z, ax, ay, az, bx, by, bz, ra, rb) => {
  const px = x - ax,
    py = y - ay,
    pz = z - az,
    qx = bx - ax,
    qy = by - ay,
    qz = bz - az;
  const h = clamp((px * qx + py * qy + pz * qz) / (qx * qx + qy * qy + qz * qz));
  return hypot(px - qx * h, py - qy * h, pz - qz * h) - (ra + (rb - ra) * h);
};
const capv = (x, y, z, A, B, ra, rb) => cap(x, y, z, A[0], A[1], A[2], B[0], B[1], B[2], ra, rb);

// ---------- 头部（单位 1 = 10 cm，原点约在耳道，+z 为面部朝向，+x 为人物左侧） ----------
function head(x0, y, z) {
  const x = abs(x0);
  let d = ell(x, y - 0.44, z + 0.13, 0.765, 0.86, 0.93);
  d = smin(d, ell(x, y - 0.5, z - 0.15, 0.64, 0.64, 0.73), 0.25);
  d = smin(d, ell(x, y - 0.14, z + 0.5, 0.57, 0.52, 0.49), 0.28);
  let f = ell(x, y + 0.1, z - 0.33, 0.565, 0.74, 0.575);
  f = smin(f, ell(x, y + 0.5, z - 0.37, 0.46, 0.45, 0.49), 0.28);
  f = smin(f, ell(x - 0.355, y + 0.35, z - 0.2, 0.175, 0.36, 0.3), 0.24);
  d = smin(d, f, 0.26);
  d = smin(d, cap(x, y, z, 0.395, -0.55, 0.16, 0.13, -0.83, 0.665, 0.085, 0.12), 0.26);
  d = smin(d, ell(x, y + 0.81, z - 0.735, 0.165, 0.145, 0.165), 0.18);
  d = smin(d, ell(x - 0.36, y + 0.02, z - 0.55, 0.22, 0.14, 0.21), 0.3);
  const by = y + 0.34 * (x - 0.27) * (x - 0.27),
    bz = z + 0.95 * x * x;
  d = smin(d, ell(x - 0.25, by - 0.405, bz - 0.865, 0.24, 0.055, 0.075), 0.17);
  d = smax(d, -ell(x - 0.295, y - 0.215, z - 1.0, 0.2, 0.105, 0.185), 0.17);
  const qz = z + 0.75 * (x - 0.26) * (x - 0.26);
  d = smin(d, ell(x - 0.295, y - 0.185, qz - 0.715, 0.165, 0.098, 0.125), 0.06);
  let n = cap(x, y, z, 0, 0.36, 0.825, 0, -0.055, 1.03, 0.058, 0.078);
  n = smin(n, hypot(x, y + 0.088, z - 1.058) - 0.083, 0.09);
  n = smin(n, ell(x - 0.078, y + 0.132, z - 0.972, 0.056, 0.052, 0.078), 0.085);
  n = smin(n, cap(x, y, z, 0, -0.145, 1.018, 0, -0.215, 0.925, 0.038, 0.05), 0.06);
  d = smin(d, n, 0.13);
  d = smin(d, ell(x, y + 0.43, z - 0.72, 0.28, 0.25, 0.235), 0.17);
  const mz = z + 1.15 * x * x,
    bow = 0.012 * exp(-(((x - 0.06) / 0.055) ** 2));
  d = smin(d, ell(x, y + 0.405 - bow, mz - 0.945, 0.205, 0.04, 0.055), 0.055);
  d = smin(d, ell(x, y + 0.505, mz - 0.932, 0.175, 0.047, 0.06), 0.06);
  d = smax(d, -ell(x, y + 0.453 + 0.1 * x * x, mz - 1.015, 0.2, 0.016, 0.055), 0.05);
  return d;
}
function neckEar(x0, y, z, hd) {
  const x = abs(x0);
  let k = cap(x, y, z, 0, -0.4, -0.2, 0, -1.75, -0.36, 0.415, 0.455);
  k = smin(k, cap(x, y, z, 0.37, -0.36, -0.2, 0.08, -1.8, 0.07, 0.09, 0.07), 0.24);
  let d = smin(hd, k, 0.2);
  let ex = x - 0.715,
    ey = y - 0.05,
    ez = z + 0.12;
  const turn = (a, u, v) => [cos(a) * u + sin(a) * v, -sin(a) * u + cos(a) * v];
  [ex, ez] = turn(-0.3, ex, ez);
  [ex, ey] = turn(-0.1, ex, ey);
  [ey, ez] = turn(0.18, ey, ez);
  return smin(d, ell(ex, ey, ez, 0.085, 0.25, 0.135), 0.11);
}

// ---------- 躯干：左臂自然垂下，右臂（靠近镜头一侧）抬起 ----------
function torso(x0, y, z) {
  const x = abs(x0);
  let s = cap(x, y, z, 0, -1.02, -0.52, 1.3, -1.96, -0.42, 0.25, 0.25);
  s = smin(s, cap(x, y, z, 0.9, -2.1, -0.36, 1.38, -2.2, -0.32, 0.28, 0.3), 0.3);
  s = smin(s, ell(x, y + 3.15, z + 0.26, 1.5, 1.35, 0.66), 0.45);
  if (x0 > 0) s = smin(s, ell(x - 1.72, y + 3.0, z + 0.32, 0.38, 0.95, 0.42), 0.28);
  return s;
}

// ---------- 手臂与手的骨架 ----------
/** 画面坐标：X 向右、Y 向上、D 朝向镜头；人物相对镜头的转角为 YAW */
export const YAW = 1.15;
const RX = [cos(YAW), 0, sin(YAW)],
  CX = [-sin(YAW), 0, cos(YAW)];
const scr = (X, Y, D) => [X * RX[0] + D * CX[0], Y, X * RX[2] + D * CX[2]];
const toScr = (p) => [dot(p, RX), p[1], dot(p, CX)];

const SHOULDER = [-1.43, -2.28, -0.28];
const ELBOW = scr(1.28, -3.78, 2.45);
const WRIST = scr(2.62, -1.8, 1.45);
/** 手：指向、手背朝向（TWIST 越大手背越朝上） */
const HAND_UP = Number(process.env.UP ?? 0.42),
  HAND_IN = Number(process.env.IN ?? -0.05),
  TWIST = Number(process.env.TW ?? -0.35);
const hx = norm(scr(cos(HAND_UP), sin(HAND_UP), HAND_IN));
let hy = norm(scr(0, sin(TWIST), cos(TWIST)));
hy = norm(add(hy, hx, -dot(hy, hx)));
const hz = cross(hy, hx); // 右手：拇指一侧
const hand = (x, y, z) => add(add(add(WRIST, hx, x), hy, y), hz, z);

// 指骨：根部、展角、放松与握拳时三个关节的屈曲角、长度、半径
const FINGERS = [
  {
    base: [0.93, 0.045, 0.265],
    splay: 0.07,
    flex: [0.24, 0.42, 0.2],
    fist: [1.46, 1.72, 0.95],
    len: [0.5, 0.31, 0.25],
    r: [0.104, 0.092, 0.084, 0.066],
  },
  {
    base: [0.97, 0.062, 0.08],
    splay: 0.0,
    flex: [0.36, 0.52, 0.26],
    fist: [1.5, 1.76, 0.95],
    len: [0.54, 0.34, 0.25],
    r: [0.106, 0.094, 0.085, 0.067],
  },
  {
    base: [0.93, 0.045, -0.105],
    splay: -0.06,
    flex: [0.46, 0.58, 0.28],
    fist: [1.5, 1.76, 0.95],
    len: [0.5, 0.32, 0.24],
    r: [0.1, 0.089, 0.081, 0.064],
  },
  {
    base: [0.85, 0.01, -0.275],
    splay: -0.14,
    flex: [0.54, 0.56, 0.28],
    fist: [1.46, 1.7, 0.9],
    len: [0.4, 0.24, 0.21],
    r: [0.088, 0.078, 0.071, 0.056],
  },
];
const THUMB = {
  pts: [
    [0.16, -0.07, 0.17],
    [0.47, -0.2, 0.43],
    [0.79, -0.27, 0.53],
    [1.05, -0.3, 0.52],
  ],
  // 握拳时拇指横压在食指与中指的中节上
  fist: [
    [0.33, -0.3, 0.2],
    [0.3, -0.22, -0.12],
    [0.1, -0.05, -0.27],
  ],
  r: [0.155, 0.118, 0.1, 0.074],
};
const chains = FINGERS.map((f) => {
  const pts = [f.base];
  let a = 0,
    p = f.base;
  f.len.forEach((l, i) => {
    a += f.flex[i];
    const d = [cos(a) * cos(f.splay), -sin(a), cos(a) * sin(f.splay)];
    p = add(p, d, l);
    pts.push(p);
  });
  return pts.map((q) => hand(...q));
});
const thumb = THUMB.pts.map((q) => hand(...q));
/**
 * 关节：[支点, 转轴, 握拳时的转角]，每指三个，自掌指关节到末节，拇指在最后。
 * 转角从放松姿态量起，顶点着色器按末节到根部的顺序依次旋转
 */
const dirv = (x, y, z) => add(add([hx[0] * x, hx[1] * x, hx[2] * x], hy, y), hz, z);
const JOINTS = FINGERS.flatMap((f, i) => {
  const axis = norm(cross(dirv(cos(f.splay), 0, sin(f.splay)), dirv(0, -1, 0)));
  return [0, 1, 2].map((j) => [chains[i][j], axis, f.fist[j] - f.flex[j]]);
});
{
  // 拇指逐节求最小旋转，使三节指骨依次对准目标方向
  const rot = (v, k, a) => {
    const c = cos(a),
      s = sin(a),
      d = dot(v, k) * (1 - c),
      x = cross(k, v);
    return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
  };
  const done = [];
  for (let j = 0; j < 3; j++) {
    const d = norm(sub(thumb[j + 1], thumb[j]));
    let t = norm(dirv(...THUMB.fist[j]));
    for (const [k, a] of done) t = rot(t, k, -a);
    const k = norm(cross(d, t)),
      a = Math.acos(clamp(dot(d, t), -1, 1));
    done.push([k, a]);
    JOINTS.push([thumb[j], k, a]);
  }
}

// 手掌：每根掌骨一条胶囊，外加大鱼际与小鱼际
const metac = FINGERS.map((f, i) => ({
  a: hand(0.12, 0.0, 0.13 - i * 0.085),
  b: hand(f.base[0] - 0.02, f.base[1] - 0.012, f.base[2]),
  ra: 0.165,
  rb: [0.122, 0.124, 0.117, 0.106][i],
}));
const THEN_A = hand(0.18, -0.1, 0.12),
  THEN_B = hand(0.56, -0.16, 0.3),
  HYPO_A = hand(0.2, -0.08, -0.16),
  HYPO_B = hand(0.66, -0.09, -0.24);
const WIDE = 0.075;
const wristA = add(WRIST, hz, WIDE),
  wristB = add(WRIST, hz, -WIDE);
const foreDir = norm(sub(WRIST, ELBOW));
const BELLY = lerp3(ELBOW, WRIST, 0.3);
const bellyA = add(BELLY, hz, 0.05),
  bellyB = add(BELLY, hz, -0.05);
const UPPER_M = lerp3(SHOULDER, ELBOW, 0.45);
const HAND_C = hand(0.8, -0.1, 0.05),
  ARM_C = lerp3(ELBOW, WRIST, 0.5),
  UP_C = lerp3(SHOULDER, ELBOW, 0.5);
const dist = (x, y, z, c) => hypot(x - c[0], y - c[1], z - c[2]);

function digit(x, y, z, pts, r, k) {
  let d = capv(x, y, z, pts[0], pts[1], r[0], r[1]);
  d = smin(d, capv(x, y, z, pts[1], pts[2], r[1] * 1.02, r[2]), k);
  return smin(d, capv(x, y, z, pts[2], pts[3], r[2] * 1.02, r[3]), k);
}
function handOnly(x, y, z) {
  const far = dist(x, y, z, HAND_C) - 1.25;
  if (far > 0.5) return far;
  let d = 1e3;
  for (const m of metac) d = smin(d, capv(x, y, z, m.a, m.b, m.ra, m.rb), 0.1);
  d = smin(d, capv(x, y, z, THEN_A, THEN_B, 0.17, 0.13), 0.14);
  d = smin(d, capv(x, y, z, HYPO_A, HYPO_B, 0.15, 0.1), 0.12);
  for (let i = 0; i < 4; i++) d = smin(d, digit(x, y, z, chains[i], FINGERS[i].r, 0.03), 0.06);
  return smin(d, digit(x, y, z, thumb, THUMB.r, 0.04), 0.1);
}
function foreOnly(x, y, z) {
  const far = dist(x, y, z, ARM_C) - 1.9;
  if (far > 0.6) return far;
  let a = smin(capv(x, y, z, ELBOW, bellyA, 0.3, 0.325), capv(x, y, z, bellyA, wristA, 0.325, 0.15), 0.16);
  const b = smin(capv(x, y, z, ELBOW, bellyB, 0.3, 0.32), capv(x, y, z, bellyB, wristB, 0.32, 0.148), 0.16);
  a = smin(a, b, 0.1);
  return a;
}
function upperOnly(x, y, z) {
  const far = dist(x, y, z, UP_C) - 2.1;
  if (far > 0.7) return far;
  let d = smin(capv(x, y, z, SHOULDER, UPPER_M, 0.42, 0.385), capv(x, y, z, UPPER_M, ELBOW, 0.39, 0.31), 0.25);
  return d;
}
export function figure(x, y, z) {
  let b = torso(x, y, z);
  if (y > -2.6 || b < 0.5) {
    if (hypot(x, y, z) < 2.4) b = smin(neckEar(x, y, z, head(x, y, z)), b, 0.3);
  }
  const up = upperOnly(x, y, z);
  let d = smin(b, up, 0.34);
  const fh = smin(foreOnly(x, y, z), handOnly(x, y, z), 0.12);
  // 前臂只与上臂相融，不与胸口粘连
  const el = dist(x, y, z, ELBOW);
  return el < 1.1 ? smin(d, fh, 0.12 * smooth(1.1, 0.5, el) + 1e-3) : min(d, fh);
}

// ---------- 等值面（surface nets，只计算表面附近的块） ----------
function mesh(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1);
  const B = 8,
    id = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const val = new Float32Array(n[0] * n[1] * n[2]).fill(NaN);
  const at = (i, j, k) => {
    const q = id(i, j, k);
    let v = val[q];
    if (v !== v) v = val[q] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
    return v;
  };
  const vid = new Map(),
    V = [],
    blocks = [];
  const R = (B * h * sqrt(3)) / 2;
  for (let k = 0; k < n[2] - 1; k += B)
    for (let j = 0; j < n[1] - 1; j += B)
      for (let i = 0; i < n[0] - 1; i += B) {
        const c = f(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h);
        if (abs(c) < R * 1.5 + 0.1) blocks.push([i, j, k]);
      }
  const grad = (p) => {
    const e = 0.002;
    return norm([
      f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]),
      f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]),
      f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e),
    ]);
  };
  const T = [];
  const cell = (i, j, k) => {
    const key = id(i, j, k);
    let v = vid.get(key);
    if (v !== undefined) return v;
    let s = [0, 0, 0],
      c = 0;
    const co = [];
    for (let q = 0; q < 8; q++) co.push(at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)));
    for (let a = 0; a < 8; a++)
      for (const bit of [1, 2, 4])
        if (!(a & bit)) {
          const b = a | bit;
          if (co[a] < 0 === co[b] < 0) continue;
          const t = co[a] / (co[a] - co[b]);
          s[0] += (a & 1) + (bit === 1 ? t : 0);
          s[1] += ((a >> 1) & 1) + (bit === 2 ? t : 0);
          s[2] += (a >> 2) + (bit === 4 ? t : 0);
          c++;
        }
    let p = [lo[0] + (i + s[0] / c) * h, lo[1] + (j + s[1] / c) * h, lo[2] + (k + s[2] / c) * h];
    for (let r = 0; r < 2; r++) {
      const d = f(...p),
        g = grad(p);
      p = add(p, g, -clamp(d, -h, h));
    }
    v = V.length;
    V.push(p);
    vid.set(key, v);
    return v;
  };
  for (const [bi, bj, bk] of blocks)
    for (let k = bk; k < min(bk + B, n[2] - 1); k++)
      for (let j = bj; j < min(bj + B, n[1] - 1); j++)
        for (let i = bi; i < min(bi + B, n[0] - 1); i++) {
          const s0 = at(i, j, k) < 0;
          // 每条棱对应一个四边形
          if (i && j && s0 !== at(i, j, k + 1) < 0)
            quad(T, [cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k)], s0);
          if (j && k && s0 !== at(i + 1, j, k) < 0)
            quad(T, [cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k)], s0);
          if (i && k && s0 !== at(i, j + 1, k) < 0)
            quad(T, [cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1)], s0);
        }
  return { V, T, grad };
}
const quad = (T, [a, b, c, d], flip) => (flip ? T.push([a, b, c], [a, c, d]) : T.push([a, c, b], [a, d, c]));

// ---------- 二次误差简化 ----------
function simplify(V, T, target, weight) {
  const n = V.length,
    Q = new Float64Array(n * 10),
    alive = new Uint8Array(n).fill(1),
    ver = new Uint32Array(n);
  const adj = Array.from({ length: n }, () => new Set());
  const addQ = (v, p, w) => {
    let o = v * 10;
    for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) Q[o++] += p[i] * p[j] * w;
  };
  const plane = (a, b, c) => {
    const m = cross(sub(b, a), sub(c, a)),
      l = hypot(...m);
    const u = l ? [m[0] / l, m[1] / l, m[2] / l] : [0, 0, 0];
    return [[...u, -dot(u, a)], l / 2];
  };
  const edgeN = new Map();
  T.forEach((t, i) => {
    const [p, A] = plane(V[t[0]], V[t[1]], V[t[2]]);
    for (const v of t) {
      addQ(v, p, A * weight(V[v]));
      adj[v].add(i);
    }
    for (let q = 0; q < 3; q++) {
      const a = t[q],
        b = t[(q + 1) % 3],
        k = a < b ? a * n + b : b * n + a;
      edgeN.set(k, (edgeN.get(k) || 0) + 1);
    }
  });
  // 开口边界加约束，避免收缩
  T.forEach((t) => {
    const u = plane(V[t[0]], V[t[1]], V[t[2]])[0];
    for (let q = 0; q < 3; q++) {
      const a = t[q],
        b = t[(q + 1) % 3],
        k = a < b ? a * n + b : b * n + a;
      if (edgeN.get(k) === 1) {
        const m = norm(cross(sub(V[b], V[a]), u));
        const p = [...m, -dot(m, V[a])];
        addQ(a, p, 0.02);
        addQ(b, p, 0.02);
      }
    }
  });
  const err = (q, p) =>
    q[0] * p[0] * p[0] +
    2 * q[1] * p[0] * p[1] +
    2 * q[2] * p[0] * p[2] +
    2 * q[3] * p[0] +
    q[4] * p[1] * p[1] +
    2 * q[5] * p[1] * p[2] +
    2 * q[6] * p[1] +
    q[7] * p[2] * p[2] +
    2 * q[8] * p[2] +
    q[9];
  const q = new Float64Array(10);
  const best = (a, b) => {
    for (let i = 0; i < 10; i++) q[i] = Q[a * 10 + i] + Q[b * 10 + i];
    const mid = lerp3(V[a], V[b], 0.5),
      L = hypot(...sub(V[a], V[b]));
    // 解 3x3，失败则取端点或中点
    const [A, B, C, D, E, F, G, H, I] = q;
    const det = A * (E * H - F * F) - B * (B * H - F * C) + C * (B * F - E * C);
    let p = null;
    if (abs(det) > 1e-14) {
      const r = [-D, -G, -I];
      p = [
        (r[0] * (E * H - F * F) - B * (r[1] * H - F * r[2]) + C * (r[1] * F - E * r[2])) / det,
        (A * (r[1] * H - F * r[2]) - r[0] * (B * H - F * C) + C * (B * r[2] - r[1] * C)) / det,
        (A * (E * r[2] - r[1] * F) - B * (B * r[2] - r[1] * C) + r[0] * (B * F - E * C)) / det,
      ];
      if (hypot(...sub(p, mid)) > L) p = null;
    }
    if (!p) p = [V[a], V[b], mid].map((c) => [err(q, c), c]).sort((x, y) => x[0] - y[0])[0][1];
    return [err(q, p) + 1e-7 * L * L, p];
  };
  // 堆
  const H = [];
  const up = (i) => {
    while (i) {
      const p = (i - 1) >> 1;
      if (H[p][0] <= H[i][0]) break;
      [H[p], H[i]] = [H[i], H[p]];
      i = p;
    }
  };
  const down = (i) => {
    for (;;) {
      let l = 2 * i + 1,
        m = i;
      if (l < H.length && H[l][0] < H[m][0]) m = l;
      if (++l < H.length && H[l][0] < H[m][0]) m = l;
      if (m === i) break;
      [H[m], H[i]] = [H[i], H[m]];
      i = m;
    }
  };
  const push = (a, b) => {
    const [e, p] = best(a, b);
    H.push([e, a, b, ver[a], ver[b], p]);
    up(H.length - 1);
  };
  const pop = () => {
    const r = H[0],
      l = H.pop();
    if (H.length) {
      H[0] = l;
      down(0);
    }
    return r;
  };
  for (const k of edgeN.keys()) push(floor(k / n), k % n);
  const ring = (v) => {
    const s = new Set();
    for (const t of adj[v]) for (const u of T[t]) if (u !== v) s.add(u);
    return s;
  };
  let count = n;
  while (count > target && H.length) {
    const [, a, b, va, vb, p] = pop();
    if (!alive[a] || !alive[b] || ver[a] !== va || ver[b] !== vb) continue;
    const ra = ring(a),
      rb = ring(b);
    let common = 0;
    for (const u of ra) if (rb.has(u)) common++;
    let shared = 0;
    for (const t of adj[a]) if (adj[b].has(t)) shared++;
    if (common !== shared || !shared) continue;
    // 防止翻面
    let bad = false;
    for (const v of [a, b]) {
      for (const t of adj[v]) {
        const tri = T[t];
        if (tri.includes(a) && tri.includes(b)) continue;
        const o = cross(sub(V[tri[1]], V[tri[0]]), sub(V[tri[2]], V[tri[0]]));
        const w = tri.map((u) => (u === v ? p : V[u]));
        const m = cross(sub(w[1], w[0]), sub(w[2], w[0]));
        if (dot(o, m) < 0.3 * hypot(...o) * hypot(...m)) {
          bad = true;
          break;
        }
      }
      if (bad) break;
    }
    if (bad) continue;
    V[a] = p;
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    for (const t of [...adj[b]]) {
      const tri = T[t];
      if (tri.includes(a)) {
        for (const u of tri) adj[u].delete(t);
        T[t] = null;
      } else {
        tri[tri.indexOf(b)] = a;
        adj[a].add(t);
      }
    }
    alive[b] = 0;
    adj[b].clear();
    ver[a]++;
    count--;
    for (const u of ring(a)) push(a, u);
  }
  const map = new Int32Array(n).fill(-1),
    V2 = [],
    T2 = [];
  for (const t of T)
    if (t) {
      const s = t.map((v) => {
        if (map[v] < 0) {
          map[v] = V2.length;
          V2.push(V[v]);
        }
        return map[v];
      });
      T2.push(s);
    }
  return { V: V2, T: T2 };
}

// ---------- 头环与臂环：沿曲面走一圈的带子 ----------
const parts = { V: [], T: [], A: [] }; // A: [部位, 参数, 材质]
/** 由若干条等长的折线放样成带子 */
function loft(lines, closed, attr) {
  const first = parts.T.length;
  const o = parts.V.length,
    m = lines.length,
    n = lines[0].length;
  lines.forEach((l) =>
    l.forEach((p) => {
      parts.V.push(p);
      parts.A.push(attr);
    }),
  );
  for (let i = 0; i < m; i++)
    for (let j = 0; j < (closed ? n : n - 1); j++) {
      const a = o + i * n + j,
        b = o + i * n + ((j + 1) % n),
        c = o + ((i + 1) % m) * n + ((j + 1) % n),
        d = o + ((i + 1) % m) * n + j;
      parts.T.push([a, b, c], [a, c, d]);
    }
  if (!closed)
    for (const [j, f] of [
      [0, 1],
      [n - 1, 0],
    ])
      for (let i = 1; i < m - 1; i++) {
        const a = o + j,
          b = o + i * n + j,
          c = o + (i + 1) * n + j;
        parts.T.push(f ? [a, b, c] : [a, c, b]);
      }
  let vol = 0;
  const c0 = parts.V[o];
  for (let i = first; i < parts.T.length; i++) {
    const [a, b, c] = parts.T[i].map((v) => sub(parts.V[v], c0));
    vol += dot(a, cross(b, c));
  }
  if (vol < 0) for (let i = first; i < parts.T.length; i++) parts.T[i].reverse();
}
/** 从 O 沿 dir 方向由外向内找曲面外 off 处的点 */
const hit = (sdf, O, dir, off, far) => {
  let r = far;
  for (let i = 0; i < 200; i++) {
    const d = sdf(...add(O, dir, r)) - off;
    if (d < 5e-4) break;
    r -= max(d * 0.8, 4e-4);
  }
  return add(O, dir, r);
};
function band(sdf, O, n, e1, from, to, steps, w, o0, o1, closed, attr, far) {
  const e2 = cross(n, e1),
    b = min(0.012, (o1 - o0) * 0.3, w * 0.3);
  const prof = [
    [-w + b, o0],
    [-w, o0 + b],
    [-w, o1 - b],
    [-w + b, o1],
    [w - b, o1],
    [w, o1 - b],
    [w, o0 + b],
    [w - b, o0],
  ];
  const lines = prof.map(([s, off]) => {
    const c = add(O, n, s),
      l = [];
    for (let i = 0; i < (closed ? steps : steps + 1); i++) {
      const a = mix(from, to, i / steps);
      l.push(hit(sdf, c, add(add([0, 0, 0], e1, cos(a)), e2, sin(a)), off, far));
    }
    return l;
  });
  loft(lines.reverse(), closed, attr);
}
/** 绕 n 轴的回转体：profile 为 [半径, 高度] */
function lathe(P, n, profile, segs, attr) {
  const e1 = norm(cross(abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)),
    e2 = cross(n, e1),
    o = parts.V.length;
  profile.forEach(([r, h]) => {
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * 2 * Math.PI;
      parts.V.push(add(add(add(P, n, h), e1, r * cos(a)), e2, r * sin(a)));
      parts.A.push(attr);
    }
  });
  for (let k = 0; k < profile.length - 1; k++)
    for (let i = 0; i < segs; i++) {
      const a = o + k * segs + i,
        b = o + k * segs + ((i + 1) % segs),
        c = b + segs,
        d = a + segs;
      parts.T.push([a, b, c], [a, c, d]);
    }
}
const stud = (P, n, r, h, attr, segs = 14) =>
  lathe(
    P,
    n,
    [
      [1e-4, -0.01],
      [r, -0.01],
      [r, h * 0.72],
      [r * 0.93, h * 0.9],
      [r * 0.76, h],
      [1e-4, h],
    ],
    segs,
    attr,
  );

// 部位：0 躯干与头 1 手臂与手掌 2 食指 3 其余手指与拇指；材质：0 皮肤 1 环带 2 电极
const HEAD = 0,
  ARM = 1;
const RING_N = norm([0, 1, -0.16]),
  RING_O = [0, 0.6, 0];
const skull = (x, y, z) => head(x, y, z);
const bandAttr = [HEAD, 0, 1],
  podAttr = [HEAD, 0, 2];
band(skull, RING_O, RING_N, norm(cross([1, 0, 0], RING_N)), 0, 2 * Math.PI, 72, 0.046, 0.035, 0.075, true, bandAttr, 1.6);
{
  // 左右耳之间
  const n = norm([0, 0.06, 1]),
    O = [0, 0.3, -0.06];
  band(skull, O, n, [1, 0, 0], -0.2, Math.PI + 0.2, 52, 0.05, 0.035, 0.075, false, bandAttr, 1.7);
}
band(skull, [0, 0.42, -0.1], [1, 0, 0], [0, 0, 1], -Math.PI + 0.2, -0.2, 46, 0.03, 0.035, 0.07, false, bandAttr, 1.7);
const CRANIUM = [0, 0.43, -0.12];
const PODS = [
  [0, 1, 0.02],
  [-0.55, 0.84, 0.03],
  [-0.92, 0.42, 0.03],
  [0, 0.55, 0.86],
  [0, 0.86, 0.5],
  [0, 0.8, -0.6],
  [-0.46, 0.2, 0.86],
  [-0.82, 0.18, 0.5],
  [-0.82, 0.16, -0.52],
  [0.46, 0.2, 0.86],
  [0.55, 0.84, 0.03],
  [0, 0.42, -0.9],
].map((d) => {
  const n = norm(d),
    P = hit(skull, CRANIUM, n, 0.06, 2.2);
  stud(P, n, 0.044, 0.056, podAttr);
  return { P: add(P, n, 0.06), n };
});
for (const s of [-1, 1]) {
  // 耳侧模块
  const n = [s, 0, 0];
  lathe(
    [s * 0.755, 0.06, -0.07],
    n,
    [
      [1e-4, 0],
      [0.17, 0],
      [0.185, 0.02],
      [0.185, 0.085],
      [0.165, 0.11],
      [1e-4, 0.11],
    ],
    32,
    bandAttr,
  );
  lathe(
    [s * 0.865, 0.06, -0.07],
    n,
    [
      [1e-4, 0],
      [0.075, 0],
      [0.075, 0.012],
      [0.06, 0.02],
      [1e-4, 0.02],
    ],
    22,
    podAttr,
  );
}
// 肌电臂环
const BAND_AT = 0.69,
  BAND_C = lerp3(ELBOW, WRIST, BAND_AT);
const BAND_PODS = [];
const armAttr = [ARM, 0, 1],
  armPod = [ARM, 0, 2];
{
  const e1 = norm(add(hy, foreDir, -dot(hy, foreDir))),
    e2 = cross(foreDir, e1);
  band(foreOnly, BAND_C, foreDir, e1, 0, 2 * Math.PI, 40, 0.085, 0.004, 0.034, true, armAttr, 1.0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * Math.PI + 0.35,
      d = add(add([0, 0, 0], e1, cos(a)), e2, sin(a));
    const P = hit(foreOnly, BAND_C, d, 0.03, 1.0);
    stud(P, d, 0.04, 0.042, armPod, 12);
    BAND_PODS.push([...add(P, d, 0.042), ...d]);
  }
}

// ---------- 生成 ----------
const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf('--' + k);
    return i < 0 ? d : args[i + 1];
  };
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(opt('out', path.join(here, '../src/scripts/hero/figure.bin')));
const H = Number(opt('cell', 0.032)),
  TARGET = Number(opt('verts', 15500));
const t0 = Date.now();
const raw = mesh(figure, [-2.45, -3.7, -1.5], [2.5, 1.5, 5.0], H);
// 面部与手需要更多面片
const face = (p) => {
  const s = toScr(p);
  return p[1] > -1.15 && p[2] > 0.35 && hypot(p[0], p[1]) < 1.2
    ? 5
    : s[0] > 2.35 && s[0] < 4.8 && p[1] > -2.4
      ? 5
      : p[1] > -1.3 && hypot(...p) < 1.6
        ? 1.6
        : 0.6;
};
const fig = simplify(raw.V, raw.T, TARGET, face);
fig.V = fig.V.map((p) => {
  for (let i = 0; i < 2; i++) p = add(p, raw.grad(p), -figure(...p));
  return p;
});

// 沿手臂的参数：0 躯干 → 0.3 肘 → 0.6 腕 → 0.8 掌指关节 → 1 指尖
const along = (p, A, B) => clamp(dot(sub(p, A), sub(B, A)) / dot(sub(B, A), sub(B, A)));
const attrs = fig.V.map((p) => {
  const dh = handOnly(...p),
    df = foreOnly(...p),
    du = upperOnly(...p),
    db = torso(...p),
    dn = hypot(...p) < 1.9 ? head(...p) : 9;
  if (min(db, dn) < min(dh, df, du) - 0.02) return [HEAD, 0, 0];
  if (dh < df + 0.02 && dist(...p, WRIST) < 2.4) {
    const ds = chains.map((c, i) => digit(...p, c, FINGERS[i].r, 0.03));
    ds.push(digit(...p, thumb, THUMB.r, 0.04));
    const i = ds.indexOf(min(...ds)),
      c = i < 4 ? chains[i] : thumb;
    // 沿骨架最近点的参数：−0.4（掌内）… 0 … 1 … 2 … 3（指尖）
    let best = 9,
      t = 0;
    for (let j = 0; j < 3; j++) {
      const e = sub(c[j + 1], c[j]),
        u = dot(sub(p, c[j]), e) / dot(e, e),
        v = clamp(u),
        q = dist(...p, add(c[j], e, v));
      if (q < best) {
        best = q;
        t = j + (j === 0 ? clamp(u, -0.4, 1) : v);
      }
    }
    const x = dot(sub(p, WRIST), hx);
    if (ds[i] < 0.02 + (i < 4 ? 0.05 : 0.03) && t > -0.39) return [2 + i, (t + 0.4) / 3.4, 0];
    return [ARM, mix(0.6, 0.78, clamp(x / 0.95)), 0];
  }
  if (df < du + 0.04) return [ARM, mix(0.3, 0.6, along(p, ELBOW, WRIST)), 0];
  return [ARM, mix(0.1, 0.3, along(p, SHOULDER, ELBOW)), 0];
});
// 臂环同样沿手臂编号
parts.A.forEach((a, i) => {
  if (a[0] === ARM) parts.A[i] = [ARM, mix(0.3, 0.6, along(parts.V[i], ELBOW, WRIST)), a[2]];
});
const o = fig.V.length;
const V = fig.V.concat(parts.V),
  A = attrs.concat(parts.A),
  T = fig.T.concat(parts.T.map((t) => t.map((v) => v + o)));

// 三角形按邻接顺序重排，顶点按首次出现重排，便于差分压缩
const vt = Array.from({ length: V.length }, () => []);
T.forEach((t, i) => t.forEach((v) => vt[v].push(i)));
const done = new Uint8Array(T.length),
  order = [],
  remap = new Int32Array(V.length).fill(-1),
  vs = [];
let scan = 0;
const queue = [];
while (order.length < T.length) {
  let t = -1;
  while (queue.length) {
    const q = queue.pop();
    if (!done[q]) {
      t = q;
      break;
    }
  }
  if (t < 0) {
    while (done[scan]) scan++;
    t = scan;
  }
  done[t] = 1;
  order.push(t);
  for (const v of T[t]) {
    if (remap[v] < 0) {
      remap[v] = vs.length;
      vs.push(v);
    }
  }
  for (const v of T[t]) for (const u of vt[v]) if (!done[u] && T[u].filter((w) => T[t].includes(w)).length === 2) queue.push(u);
}
const lo = [0, 1, 2].map((i) => Math.min(...V.map((p) => p[i]))),
  hi = [0, 1, 2].map((i) => Math.max(...V.map((p) => p[i])));
const span = Math.max(...hi.map((v, i) => v - lo[i])),
  QN = 8191;
const zig = (v) => (v << 1) ^ (v >> 31);
const nV = V.length,
  nT = T.length,
  pos = new Uint8Array(nV * 6),
  at = new Uint8Array(nV * 2),
  idx = new Uint8Array(nT * 6);
const last = [0, 0, 0];
vs.forEach((v, i) => {
  for (let k = 0; k < 3; k++) {
    const q = round(((V[v][k] - lo[k]) / span) * QN),
      d = zig(q - last[k]);
    last[k] = q;
    pos[i + k * 2 * nV] = d & 255;
    pos[i + (k * 2 + 1) * nV] = d >> 8;
  }
  at[i] = A[v][0] | (A[v][2] << 4);
  at[i + nV] = round(A[v][1] * 255);
});
let high = 0;
let w = 0;
for (const t of order) {
  // 让每个三角形从编号最大的顶点开始
  const r = T[t].map((v) => remap[v]);
  const s = r.indexOf(Math.max(...r));
  for (const v of [r[s], r[(s + 1) % 3], r[(s + 2) % 3]]) {
    const c = high - v + 0;
    const z = zig(c);
    idx[w] = z & 255;
    idx[w + nT * 3] = z >> 8;
    w++;
    if (v >= high) high = v + 1;
  }
}

// 大脑皮层的沟回：反复带通滤波并饱和，收敛成等间距的迷宫纹
function labyrinth(n, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
  let u = Float32Array.from({ length: n * n }, rnd);
  const kern = (g) => {
    const R = Math.ceil(g * 3),
      k = [];
    let t = 0;
    for (let i = -R; i <= R; i++) {
      const v = exp((-i * i) / (2 * g * g));
      k.push(v);
      t += v;
    }
    return { R, k: k.map((v) => v / t) };
  };
  const blur = (src, { R, k }) => {
    const a = new Float32Array(n * n),
      b = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let v = 0;
        for (let i = -R; i <= R; i++) v += k[i + R] * src[y * n + ((x + i + n) % n)];
        a[y * n + x] = v;
      }
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let v = 0;
        for (let i = -R; i <= R; i++) v += k[i + R] * a[((y + i + n) % n) * n + x];
        b[y * n + x] = v;
      }
    return b;
  };
  const k1 = kern(1.6),
    k2 = kern(2.56);
  for (let it = 0; it < 60; it++) {
    const p = blur(u, k1),
      q = blur(u, k2);
    for (let i = 0; i < u.length; i++) u[i] = Math.tanh(7 * (p[i] - q[i]));
  }
  const p = blur(u, kern(1.1));
  let m = 0;
  for (const v of p) m = max(m, abs(v));
  return Uint8Array.from(p, (v) => round((v / m) * 0.5 * 255 + 127.5));
}
const FOLD = 128,
  fold = labyrinth(FOLD, 11);

const meta = {
  v: nV,
  t: nT,
  lo,
  span,
  q: QN,
  fold: FOLD,
  yaw: YAW,
  pods: PODS.map((p) => [...p.P, ...p.n]),
  shoulder: SHOULDER,
  elbow: ELBOW,
  wrist: WRIST,
  axis: hz,
  palm: hand(0.62, -0.1, 0.02),
  joints: JOINTS.map(([p, k, a]) => [...p, ...k, a]),
  band: BAND_PODS,
  ring: { o: RING_O, n: RING_N },
};
const rnd4 = (x) =>
  typeof x === 'number'
    ? round(x * 1e4) / 1e4
    : Array.isArray(x)
      ? x.map(rnd4)
      : typeof x === 'object'
        ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, rnd4(v)]))
        : x;
const js = Buffer.from(JSON.stringify(rnd4(meta))),
  pad = Buffer.alloc((4 - (js.length % 4)) % 4, 32),
  hd = Buffer.alloc(4);
hd.writeUInt32LE(js.length + pad.length);
const body = Buffer.concat(
  [hd, js, pad, pos, at, idx, fold].map((b) => Buffer.from(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength ?? b.length)),
);
fs.mkdirSync(path.dirname(out), { recursive: true });
const gz = zlib.gzipSync(body, { level: 9 });
fs.writeFileSync(out, gz);
console.log(
  `网格 ${raw.V.length} → ${fig.V.length} 点，连同头环臂环共 ${nV} 点 ${nT} 面；${(body.length / 1024).toFixed(0)} KB → ${(gz.length / 1024).toFixed(0)} KB，用时 ${((Date.now() - t0) / 1000).toFixed(1)} s`,
);
