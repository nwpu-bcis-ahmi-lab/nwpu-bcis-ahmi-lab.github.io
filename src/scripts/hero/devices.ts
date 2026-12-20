/**
 * 首屏右侧的四台受控设备，全部由代码搭建：圆角盒、回转体、圆环，加上单独描出的结构线。
 * 各设备朝向 +z，地面 y = 0（航行器以艇体中心为原点），单位约 10 cm。
 * 车轮与螺旋桨是独立部件，可以真实转动。
 */
import type { V3 } from './gl';

/** 材质：1 机身（带切面线）2 深一档的实体 3 指示灯 4 玻璃 5 轮胎 */
export const BODY = 1,
  SOLID = 2,
  LAMP = 3,
  GLASS = 4,
  TYRE = 5;
export interface Spin {
  axis: 'x' | 'z';
  a: number;
  b: number;
  r: number;
}
export interface Built {
  pos: number[];
  nor: number[];
  tag: number[];
  idx: number[];
  seg: number[];
  spins: Spin[];
}

const { cos, sin, PI, hypot, abs, min, max } = Math;
const smooth = (a: number, b: number, v: number) => {
  const t = min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
type Warp = (p: V3) => V3;

class Builder implements Built {
  pos: number[] = [];
  nor: number[] = [];
  tag: number[] = [];
  idx: number[] = [];
  seg: number[] = [];
  spins: Spin[] = [];
  mat = BODY;
  part = 0;
  /** 之后加入的几何属于某个转动部件；传 null 结束 */
  spin(s: Spin | null) {
    if (!s) {
      this.part = 0;
      return;
    }
    this.spins.push(s);
    this.part = this.spins.length;
  }
  private v(p: V3, n: V3) {
    this.pos.push(...p);
    this.nor.push(...n);
    this.tag.push(this.mat + this.part * 16);
    return this.pos.length / 3 - 1;
  }

  /** 圆角盒；div 为各轴细分，warp 用来捏形 */
  box(c: V3, h: V3, r: number, o: { div?: V3; tilt?: number; warp?: Warp } = {}) {
    const k = h.map((x) => max(0, x - r)),
      d = o.div ?? [1, 1, 1],
      start = this.pos.length / 3,
      i0 = this.idx.length;
    const col = (a: number) => {
      const l: [number, number][] = [
        [-k[a], -1],
        [-k[a], -0.5],
        [-k[a], 0],
      ];
      for (let i = 1; i < d[a]; i++) l.push([-k[a] + (2 * k[a] * i) / d[a], 0]);
      return l.concat([
        [k[a], 0],
        [k[a], 0.5],
        [k[a], 1],
      ]);
    };
    const ct = cos(o.tilt ?? 0),
      st = sin(o.tilt ?? 0);
    const put = (q: V3): V3 => {
      const w = o.warp ? o.warp(q) : q;
      return [c[0] + w[0], c[1] + w[1] * ct - w[2] * st, c[2] + w[1] * st + w[2] * ct];
    };
    for (let f = 0; f < 3; f++)
      for (const s of [1, -1]) {
        const u = (f + 1) % 3,
          w = (f + 2) % 3,
          U = col(u),
          W = col(w),
          g: number[][] = [];
        for (const [pu, nu] of U) {
          const row: number[] = [];
          for (const [pw, nw] of W) {
            const l = hypot(1, nu, nw),
              n: V3 = [0, 0, 0],
              p: V3 = [0, 0, 0];
            n[f] = s / l;
            n[u] = nu / l;
            n[w] = nw / l;
            p[f] = s * k[f] + r * n[f];
            p[u] = pu + r * n[u];
            p[w] = pw + r * n[w];
            row.push(this.v(put(p), [n[0], n[1] * ct - n[2] * st, n[1] * st + n[2] * ct]));
          }
          g.push(row);
        }
        for (let i = 0; i < U.length - 1; i++)
          for (let j = 0; j < W.length - 1; j++) {
            const a = g[i][j],
              b = g[i + 1][j],
              e = g[i + 1][j + 1],
              q = g[i][j + 1];
            this.idx.push(...(s > 0 ? [a, b, e, a, e, q] : [a, e, b, a, q, e]));
          }
      }
    if (o.warp) this.smoothen(start, i0);
  }
  /** 按位置合并后重算法线 */
  private smoothen(start: number, i0: number) {
    const key = (i: number) =>
        `${Math.round(this.pos[i * 3] * 500)},${Math.round(this.pos[i * 3 + 1] * 500)},${Math.round(this.pos[i * 3 + 2] * 500)}`,
      sum = new Map<string, V3>();
    for (let t = i0; t < this.idx.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((q) => this.idx[t + q]),
        P = this.pos;
      const u = [0, 1, 2].map((q) => P[b * 3 + q] - P[a * 3 + q]),
        v = [0, 1, 2].map((q) => P[c * 3 + q] - P[a * 3 + q]);
      const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        l = hypot(...n);
      if (l < 1e-9) continue;
      for (const i of [a, b, c]) {
        const s = sum.get(key(i)) ?? [0, 0, 0];
        const w = 1 / Math.sqrt(l);
        sum.set(key(i), [s[0] + n[0] * w, s[1] + n[1] * w, s[2] + n[2] * w]);
      }
    }
    for (let i = start; i < this.pos.length / 3; i++) {
      const s = sum.get(key(i));
      if (!s) continue;
      const l = hypot(...s) || 1;
      this.nor[i * 3] = s[0] / l;
      this.nor[i * 3 + 1] = s[1] / l;
      this.nor[i * 3 + 2] = s[2] / l;
    }
  }
  private axis(a: 'x' | 'y' | 'z', r: number, h: number, t: number): V3 {
    const c = cos(t) * r,
      s = sin(t) * r;
    return a === 'x' ? [h, c, s] : a === 'y' ? [s, h, c] : [c, s, h];
  }
  /** 回转体：剖面沿轴向递增，外侧在半径增大方向 */
  lathe(c: V3, ax: 'x' | 'y' | 'z', prof: [number, number][], segs = 28, closed = false) {
    const m = prof.length,
      rows: number[][] = [];
    for (let i = 0; i < m; i++) {
      const a = prof[closed ? (i + m - 1) % m : max(0, i - 1)],
        b = prof[closed ? (i + 1) % m : min(m - 1, i + 1)];
      let nr = b[1] - a[1],
        nh = a[0] - b[0];
      const l = hypot(nr, nh) || 1;
      nr /= l;
      nh /= l;
      const row: number[] = [];
      for (let j = 0; j <= segs; j++) {
        const t = (j / segs) * 2 * PI,
          p = this.axis(ax, prof[i][0], prof[i][1], t);
        row.push(this.v([c[0] + p[0], c[1] + p[1], c[2] + p[2]], this.axis(ax, nr, nh, t)));
      }
      rows.push(row);
    }
    for (let i = 0; i < (closed ? m : m - 1); i++)
      for (let j = 0; j < segs; j++) {
        const a = rows[i][j],
          b = rows[i][j + 1],
          e = rows[(i + 1) % m][j + 1],
          q = rows[(i + 1) % m][j];
        this.idx.push(a, b, e, a, e, q);
      }
  }
  torus(c: V3, ax: 'x' | 'y' | 'z', R: number, r: number, segs = 48, flat = 1) {
    const p: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const a = -PI / 2 + (i / 10) * 2 * PI;
      p.push([R + r * cos(a), r * flat * sin(a)]);
    }
    this.lathe(c, ax, p, segs, true);
  }
  ball(c: V3, r: number, sq = 1) {
    const p: [number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const a = -PI / 2 + (i / 8) * PI;
      p.push([r * cos(a), r * sq * sin(a)]);
    }
    this.lathe(c, 'y', p, 16);
  }
  /** 带倒角的圆柱 */
  drum(c: V3, ax: 'x' | 'y' | 'z', r: number, h: number, b = 0.06, segs = 28) {
    this.lathe(
      c,
      ax,
      [
        [1e-3, -h],
        [r - b, -h],
        [r, -h + b],
        [r, h - b],
        [r - b, h],
        [1e-3, h],
      ],
      segs,
    );
  }
  /** 管状环（导管） */
  duct(c: V3, ax: 'x' | 'z', R: number, t: number, h: number, segs = 36) {
    const b = t * 0.5;
    this.lathe(
      c,
      ax,
      [
        [R - b, -h],
        [R, -h + b],
        [R, h - b],
        [R - b, h],
        [R - t, h - b],
        [R - t, -h + b],
      ],
      segs,
      true,
    );
  }
  // ---- 结构线 ----
  line(...p: V3[]) {
    for (let i = 1; i < p.length; i++) this.seg.push(...p[i - 1], ...p[i], this.mat + this.part * 16);
  }
  ring(c: V3, ax: 'x' | 'y' | 'z', r: number, segs = 40, from = 0, to = 2 * PI, warp?: Warp) {
    const l: V3[] = [];
    for (let i = 0; i <= segs; i++) {
      const p = this.axis(ax, r, 0, from + ((to - from) * i) / segs),
        q: V3 = [c[0] + p[0], c[1] + p[1], c[2] + p[2]];
      l.push(warp ? warp(q) : q);
    }
    this.line(...l);
  }
}

function wheel(
  b: Builder,
  x: number,
  y: number,
  z: number,
  R: number,
  w: number,
  o: { rim: number; spokes: number; lugs?: number; out: number },
) {
  b.spin({ axis: 'x', a: y, b: z, r: R });
  b.mat = TYRE;
  b.lathe(
    [x, y, z],
    'x',
    [
      [o.rim, -w],
      [R - w * 0.45, -w],
      [R, -w * 0.55],
      [R, w * 0.55],
      [R - w * 0.45, w],
      [o.rim, w],
    ],
    40,
    true,
  );
  b.mat = SOLID;
  b.drum([x, y, z], 'x', o.rim, w * 0.5, 0.03, 30);
  b.drum([x + o.out * w * 0.62, y, z], 'x', o.rim * 0.26, w * 0.2, 0.03, 16);
  const e = x + o.out * w * 1.01;
  b.ring([e, y, z], 'x', o.rim, 36);
  const s = x + o.out * w * 0.52;
  for (let i = 0; i < o.spokes; i++) {
    const a = (i / o.spokes) * 2 * PI,
      c = cos(a),
      n = sin(a);
    b.line([s, y + c * o.rim * 0.26, z + n * o.rim * 0.26], [s, y + c * o.rim * 0.98, z + n * o.rim * 0.98]);
  }
  for (let i = 0; i < (o.lugs ?? 0); i++) {
    const a = (i / o.lugs!) * 2 * PI,
      c = cos(a),
      n = sin(a),
      c2 = cos(a + 0.12),
      n2 = sin(a + 0.12);
    b.line(
      [x + o.out * w, y + c * (R - w * 0.45), z + n * (R - w * 0.45)],
      [x + o.out * w * 0.55, y + c2 * R * 1.005, z + n2 * R * 1.005],
      [x - o.out * w * 0.4, y + c2 * R * 1.005, z + n2 * R * 1.005],
    );
  }
  b.spin(null);
}

/** 电动轮椅 */
function chair() {
  const b = new Builder();
  for (const s of [1, -1]) {
    const x = 2.62 * s,
      y = 3,
      z = -0.5;
    b.spin({ axis: 'x', a: y, b: z, r: 3 });
    b.mat = TYRE;
    b.torus([x, y, z], 'x', 2.8, 0.2, 64, 0.9);
    b.ring([x + 0.1 * s, y, z], 'x', 2.5, 60);
    b.ring([x + 0.46 * s, y, z], 'x', 2.16, 56);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * PI,
        k = a + (i % 2 ? 0.16 : -0.16);
      b.line(
        [x + (i % 2 ? 0.16 : -0.1) * s, y + 0.3 * cos(k), z + 0.3 * sin(k)],
        [x + 0.06 * s, y + 2.55 * cos(a), z + 2.55 * sin(a)],
      );
    }
    b.mat = SOLID;
    b.drum([x + 0.06 * s, y, z], 'x', 0.34, 0.26, 0.07, 18);
    b.spin(null);
    // 前小轮与叉
    b.spin({ axis: 'x', a: 0.95, b: 4.35, r: 0.95 });
    b.mat = TYRE;
    b.lathe(
      [2.0 * s, 0.95, 4.35],
      'x',
      [
        [0.52, -0.2],
        [0.85, -0.2],
        [0.95, -0.1],
        [0.95, 0.1],
        [0.85, 0.2],
        [0.52, 0.2],
      ],
      30,
      true,
    );
    b.ring([2.22 * s, 0.95, 4.35], 'x', 0.52, 24);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * 2 * PI;
      b.line([2.1 * s, 0.95, 4.35], [2.1 * s, 0.95 + 0.52 * cos(a), 4.35 + 0.52 * sin(a)]);
    }
    b.spin(null);
    b.mat = SOLID;
    b.line([2.3 * s, 0.95, 4.35], [2.3 * s, 2.2, 4.15], [2.0 * s, 2.5, 4.05], [2.0 * s, 3.5, 3.95]);
    // 车架
    b.line([2.05 * s, 3.9, -1.5], [2.05 * s, 3.9, 3.7], [1.75 * s, 2.0, 5.0], [1.75 * s, 1.15, 5.35]);
    b.line([2.05 * s, 3.9, -1.4], [2.05 * s, 8.9, -2.1], [2.05 * s, 9.2, -2.9]);
    b.line([2.05 * s, 3.2, 3.2], [2.05 * s, 3.2, -0.5]);
    b.line([2.3 * s, 4.2, 2.5], [2.3 * s, 6.1, 2.5]);
    b.line([2.3 * s, 6.1, -1.5], [2.3 * s, 6.1, 2.9]);
    b.mat = BODY;
    b.box([2.34 * s, 6.3, 1.0], [0.34, 0.18, 1.85], 0.16);
    b.mat = SOLID;
    b.box([1.0 * s, 1.02, 5.5], [0.82, 0.1, 0.72], 0.08, { tilt: -0.14 });
    b.mat = SOLID;
    b.box([2.05 * s, 9.2, -2.95], [0.13, 0.13, 0.42], 0.12);
  }
  b.mat = SOLID;
  b.box([0, 2.5, 0.5], [1.7, 0.85, 1.7], 0.25);
  b.mat = BODY;
  b.box([0, 4.45, 1.2], [2.0, 0.48, 2.45], 0.38);
  b.box([0, 7.0, -1.35], [1.9, 2.2, 0.36], 0.34, { tilt: -0.14 });
  b.box([0, 10.2, -1.85], [0.95, 0.5, 0.28], 0.26, { tilt: -0.14 });
  b.mat = SOLID;
  b.line([0, 8.9, -1.75], [0, 9.9, -1.9]);
  b.box([-2.34, 6.7, 2.7], [0.32, 0.24, 0.42], 0.12);
  b.line([-2.34, 6.9, 2.75], [-2.34, 7.5, 2.85]);
  b.mat = LAMP;
  b.ball([-2.34, 7.62, 2.87], 0.19);
  return b;
}

/** 四轮移动机器人 */
function robot() {
  const b = new Builder();
  b.mat = BODY;
  b.box([0, 1.72, 0], [1.4, 0.62, 2.7], 0.24, {
    div: [1, 1, 6],
    warp: ([x, y, z]) => [x * (1 - 0.05 * smooth(1.5, 2.7, abs(z))), y + (y < 0 ? 0.42 * smooth(1.7, 2.7, abs(z)) : 0), z],
  });
  b.mat = SOLID;
  b.box([0, 2.42, -0.05], [1.6, 0.1, 2.4], 0.08);
  for (const s of [1, -1])
    for (const z of [1.55, -1.55]) wheel(b, 1.98 * s, 1.06, z, 1.06, 0.42, { rim: 0.56, spokes: 6, lugs: 16, out: s });
  b.mat = SOLID;
  b.line([-1, 1.35, 2.72], [-1, 1.35, 3.12], [1, 1.35, 3.12], [1, 1.35, 2.72]);
  b.line([-1, 1.85, 2.72], [-1, 1.85, 3.12], [1, 1.85, 3.12], [1, 1.85, 2.72]);
  b.mat = BODY;
  b.box([0, 2.95, 0.1], [0.95, 0.42, 0.8], 0.16);
  b.mat = SOLID;
  b.line([0, 2.5, 1.7], [0, 3.2, 1.8]);
  b.box([0, 3.42, 1.86], [0.78, 0.24, 0.22], 0.14);
  b.mat = LAMP;
  for (const s of [1, -1]) b.ball([0.42 * s, 3.42, 2.06], 0.13);
  b.mat = SOLID;
  for (const s of [1, -1]) b.line([0.75 * s, 2.5, -1.4], [0.62 * s, 4.5, -1.4]);
  b.line([-0.62, 4.5, -1.4], [0.62, 4.5, -1.4]);
  b.line([-0.7, 3.4, -1.4], [0.7, 3.4, -1.4]);
  b.box([0, 4.6, -1.4], [0.75, 0.08, 0.55], 0.06);
  b.drum([0, 5.02, -1.4], 'y', 0.46, 0.34, 0.08);
  b.mat = LAMP;
  b.ring([0, 5.04, -1.4], 'y', 0.47, 30);
  b.mat = SOLID;
  b.line([-1.2, 2.5, -1.9], [-1.28, 5.3, -2.05]);
  return b;
}

/** 智能汽车：两只捏形后的圆角盒（车身、座舱）加描线 */
function car() {
  const b = new Builder();
  const plan = (z: number) => 1 - 0.13 * smooth(2.4, 4.7, z) - 0.09 * smooth(-3.0, -4.6, z);
  const low: Warp = ([x, y, z]) => {
    const t = (y + 0.82) / 1.64;
    return [
      x * plan(z) * (1 - 0.05 * t),
      y - t * (0.42 * smooth(1.4, 4.6, z) + 0.06 * smooth(-3.4, -4.6, z)) + (1 - t) * 0.12 * smooth(3.6, 4.6, abs(z)),
      z - 0.22 * t * smooth(3.6, 4.6, z),
    ];
  };
  const L: V3 = [0, 1.5, 0],
    G: V3 = [0, 2.88, -0.75];
  b.mat = BODY;
  b.box(L, [1.92, 0.82, 4.62], 0.36, { div: [4, 3, 22], warp: low });
  const cab: Warp = ([x, y, z]) => {
    const t = (y + 0.74) / 1.48;
    return [
      x * (1 - 0.19 * t) * (1 - 0.05 * smooth(0.5, 2.9, abs(z))),
      y - 0.05 * ((z * z) / 8) * t - 0.03 * x * x * t,
      z - t * (z > 0 ? 1.28 * smooth(-0.4, 2.8, z) : -0.5 * smooth(0.4, -2.8, z)),
    ];
  };
  b.box(G, [1.7, 0.74, 2.9], 0.3, { div: [5, 4, 18], warp: cab });
  const on = (p: V3): V3 => {
    const w = cab(p);
    return [G[0] + w[0], G[1] + w[1], G[2] + w[2]];
  };
  const pane = (x: number, z0: number, z1: number, y0: number, y1: number) => {
    const r = 0.14,
      q: V3[] = [];
    const arc = (cy: number, cz: number, a: number) => {
      for (let i = 0; i <= 4; i++) {
        const t = a + (i / 4) * (PI / 2);
        q.push([x, cy + r * sin(t), cz + r * cos(t)]);
      }
    };
    arc(y1 - r, z1 - r, 0);
    arc(y1 - r, z0 + r, PI / 2);
    arc(y0 + r, z0 + r, PI);
    arc(y0 + r, z1 - r, 1.5 * PI);
    q.push(q[0]);
    return q;
  };
  b.mat = SOLID;
  for (const s of [1, -1]) {
    const x = 1.715 * s;
    b.line(...pane(x, -2.55, -0.82, -0.5, 0.5).map(on));
    b.line(...pane(x, -0.6, 2.3, -0.5, 0.5).map(on));
    for (const z of [2.9, -2.85]) {
      b.mat = SOLID;
      b.ring([1.945 * s, 0.9, z], 'x', 1.02, 26, -PI * 0.5, PI * 0.5);
      wheel(b, 1.72 * s, 0.86, z, 0.86, 0.27, { rim: 0.58, spokes: 5, out: s });
    }
    b.mat = SOLID;
    const e = 1.935 * s;
    b.line([e * 0.985, 0.95, 1.5], [e * 0.985, 0.95, -1.6]);
    b.line([e * 0.97, 2.1, -0.72], [e, 1.5, -0.78], [e * 0.985, 0.98, -0.7]);
    b.line([e * 0.97, 2.1, 1.75], [e, 1.45, 1.62], [e * 0.985, 0.98, 1.45]);
    b.mat = LAMP;
    b.box([1.28 * s, 1.5, 4.36], [0.34, 0.1, 0.12], 0.09);
    b.mat = SOLID;
    b.box([1.98 * s, 2.28, 1.5], [0.18, 0.14, 0.12], 0.1);
  }
  // 前挡
  b.line(
    ...(
      [
        [-1.36, -0.48, 2.915],
        [-1.36, 0.46, 2.915],
        [1.36, 0.46, 2.915],
        [1.36, -0.48, 2.915],
        [-1.36, -0.48, 2.915],
      ] as V3[]
    ).map(on),
  );
  b.line([-1.0, 1.02, 4.64], [1.0, 1.02, 4.64]);
  b.line([-0.85, 0.82, 4.62], [0.85, 0.82, 4.62]);
  b.box([0, 3.68, -0.5], [0.62, 0.06, 0.5], 0.05);
  b.drum([0, 3.94, -0.5], 'y', 0.34, 0.2, 0.06);
  b.mat = LAMP;
  b.ring([0, 3.95, -0.5], 'y', 0.35, 26);
  return b;
}

/** 水下航行器 */
function diver() {
  const b = new Builder(),
    hull: [number, number][] = [];
  for (let i = 0; i <= 14; i++) {
    const z = -3.25 + (i / 14) * 2.7,
      t = smooth(-0.55, -3.25, z);
    hull.push([1.2 * (1 - 0.62 * t * t), z]);
  }
  hull.push([1.2, 0.4], [1.2, 1.36]);
  b.mat = BODY;
  b.lathe([0, 0, 0], 'z', [[1e-3, -3.25], ...hull], 40);
  const dome: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * (PI / 2);
    dome.push([1.2 * cos(a), 1.36 + 1.45 * sin(a)]);
  }
  b.mat = GLASS;
  b.lathe([0, 0, 0], 'z', dome, 40);
  b.mat = SOLID;
  b.ring([0, 0, 2.52], 'z', 0.72, 30);
  b.ring([0, 0, 2.66], 'z', 0.5, 26);
  b.mat = LAMP;
  b.ball([0, 0, 2.74], 0.17);
  b.mat = SOLID;
  b.lathe(
    [0, 0, 1.36],
    'z',
    [
      [1.18, -0.1],
      [1.27, -0.07],
      [1.27, 0.07],
      [1.18, 0.1],
    ],
    40,
  );
  b.lathe(
    [0, 0, -1.2],
    'z',
    [
      [1.1, -0.07],
      [1.215, -0.05],
      [1.235, 0.05],
      [1.18, 0.07],
    ],
    40,
  );
  for (const s of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      const a = 0.3,
        R = 1.21,
        z = 0.72 - i * 0.66,
        q: V3[] = [];
      for (let j = 0; j <= 18; j++) {
        const t = (j / 18) * 2 * PI,
          y = R * sin(a) + 0.19 * cos(t);
        q.push([s * Math.sqrt(R * R - y * y), y, z + 0.19 * sin(t)]);
      }
      b.line(...q);
    }
    b.mat = SOLID;
    b.box([1.45 * s, -0.4, -0.35], [0.55, 0.07, 0.34], 0.06);
    const c: V3 = [2.12 * s, -0.48, -0.35];
    b.duct(c, 'z', 0.66, 0.1, 0.42);
    b.ball(c, 0.16);
    b.spin({ axis: 'z', a: c[0], b: c[1], r: 0.6 });
    for (let i = 0; i < 3; i++) {
      const t = (i / 3) * 2 * PI;
      b.line(
        [c[0], c[1], c[2] + 0.3],
        [c[0] + 0.5 * cos(t), c[1] + 0.5 * sin(t), c[2] + 0.34],
        [c[0] + 0.48 * cos(t + 0.5), c[1] + 0.48 * sin(t + 0.5), c[2] + 0.26],
        [c[0], c[1], c[2] + 0.3],
      );
    }
    b.spin(null);
    b.mat = SOLID;
  }
  b.mat = BODY;
  b.box([0, 1.36, -0.2], [0.2, 0.5, 0.86], 0.19, {
    div: [1, 3, 6],
    warp: ([x, y, z]) => [
      x * (1 - 0.35 * ((y + 0.5) / 1)),
      y - 0.2 * smooth(0.1, 0.9, abs(z)) * (y > 0 ? 1 : 0),
      z * (1 - 0.18 * ((y + 0.5) / 1)),
    ],
  });
  b.mat = SOLID;
  b.line([0, 1.8, -0.35], [0, 2.5, -0.55]);
  b.mat = LAMP;
  b.ball([0, 2.6, -0.58], 0.13);
  b.mat = SOLID;
  b.duct([0, 0, -3.35], 'z', 1.02, 0.1, 0.34);
  b.lathe(
    [0, 0, -3.3],
    'z',
    [
      [1e-3, -0.75],
      [0.2, -0.6],
      [0.36, -0.2],
      [0.46, 0.1],
    ],
    22,
  );
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2;
    b.line([0.44 * cos(a), 0.44 * sin(a), -3.05], [0.95 * cos(a), 0.95 * sin(a), -3.2]);
  }
  b.spin({ axis: 'z', a: 0, b: 0, r: 0.9 });
  for (let i = 0; i < 5; i++) {
    const t = (i / 5) * 2 * PI;
    b.line(
      [0.2 * cos(t), 0.2 * sin(t), -3.5],
      [0.84 * cos(t), 0.84 * sin(t), -3.44],
      [0.8 * cos(t + 0.42), 0.8 * sin(t + 0.42), -3.58],
      [0.2 * cos(t + 0.3), 0.2 * sin(t + 0.3), -3.56],
    );
  }
  b.spin(null);
  return b;
}

export const DEVICES = { diver, car, chair, robot };
export type DeviceName = keyof typeof DEVICES;
