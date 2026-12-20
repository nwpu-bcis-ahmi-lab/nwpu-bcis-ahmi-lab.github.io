/**
 * 由任意字符串生成一幅唯一且稳定的脑地形图（scalp topography）。
 * 没有上传照片的成员用它作头像：同一个 ID 永远得到同一幅图。
 */
const N = 46;
const SPAN = 1.16;
const LEVELS = [0.16, 0.34, 0.52, 0.7, 0.86];

/** 国际 10-20 系统的 19 个电极位置 */
const ELECTRODES: [number, number][] = [
  [-0.31, -0.9], [0.31, -0.9],
  [-0.77, -0.55], [-0.4, -0.47], [0, -0.44], [0.4, -0.47], [0.77, -0.55],
  [-0.95, 0], [-0.48, 0], [0, 0], [0.48, 0], [0.95, 0],
  [-0.77, 0.55], [-0.4, 0.47], [0, 0.44], [0.4, 0.47], [0.77, 0.55],
  [-0.31, 0.9], [0.31, 0.9],
];

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (const ch of seed) {
    h = Math.imul(h ^ ch.codePointAt(0)!, 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Field = Float64Array;

/** 行进方格：返回 f > level 区域的闭合边界（边缘外视为负无穷，保证闭合） */
export function contours(f: Field, n: number, level: number): [number, number][][] {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? -9 : f[y * n + x]);
  const segs = new Map<string, [number, number]>();
  const key = (p: [number, number]) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const lerp = (a: number, b: number) => (level - a) / (b - a);
  const add = (a: [number, number], b: [number, number]) => segs.set(key(a), b);
  const starts = new Map<string, [number, number]>();
  for (let y = -1; y < n; y++) {
    for (let x = -1; x < n; x++) {
      const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
      const code = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T: [number, number] = [x + lerp(a, b), y];
      const R: [number, number] = [x + 1, y + lerp(b, c)];
      const B: [number, number] = [x + lerp(d, c), y + 1];
      const L: [number, number] = [x, y + lerp(a, d)];
      const go = (p: [number, number], q: [number, number]) => {
        add(p, q);
        starts.set(key(p), p);
      };
      switch (code) {
        case 1: go(B, L); break;
        case 2: go(R, B); break;
        case 3: go(R, L); break;
        case 4: go(T, R); break;
        case 5: go(T, L); go(B, R); break;
        case 6: go(T, B); break;
        case 7: go(T, L); break;
        case 8: go(L, T); break;
        case 9: go(B, T); break;
        case 10: go(L, B); go(R, T); break;
        case 11: go(R, T); break;
        case 12: go(L, R); break;
        case 13: go(B, R); break;
        case 14: go(L, B); break;
      }
    }
  }
  const loops: [number, number][][] = [];
  while (starts.size) {
    const [k0, p0] = starts.entries().next().value as [string, [number, number]];
    const loop: [number, number][] = [];
    let k = k0;
    let p = p0;
    while (starts.has(k)) {
      starts.delete(k);
      loop.push(p);
      p = segs.get(k)!;
      k = key(p);
    }
    if (loop.length > 3) loops.push(loop);
  }
  return loops;
}

/** 以中点为锚、顶点为控制点的平滑闭合路径 */
export function smoothPath(loop: [number, number][], map: (p: [number, number]) => [number, number]): string {
  const p = loop.map(map);
  const f = (v: number) => v.toFixed(1);
  const mid = (a: [number, number], b: [number, number]) => `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
  let d = `M${mid(p[p.length - 1], p[0])}`;
  for (let i = 0; i < p.length; i++) {
    const n = p[(i + 1) % p.length];
    d += `Q${f(p[i][0])} ${f(p[i][1])} ${mid(p[i], n)}`;
  }
  return d + 'Z';
}

export function topoField(seed: string, n = N): Field {
  const r = rng(seed);
  // 三到四对偶极子：正负电位成对出现，与真实头皮分布一致
  const src: { x: number; y: number; a: number; s: number }[] = [];
  const pairs = 3 + (r() > 0.5 ? 1 : 0);
  for (let i = 0; i < pairs; i++) {
    const ang = (i / pairs) * Math.PI * 2 + r() * 1.7;
    const rad = 0.3 + r() * 0.52;
    const sign = i % 2 ? -1 : 1;
    const x = Math.cos(ang) * rad, y = Math.sin(ang) * rad;
    const off = ang + 1.5 + r() * 1.6;
    src.push({ x, y, a: sign * (0.75 + r() * 0.5), s: 0.3 + r() * 0.2 });
    src.push({ x: x + Math.cos(off) * 0.62, y: y + Math.sin(off) * 0.62, a: -sign * (0.45 + r() * 0.5), s: 0.34 + r() * 0.2 });
  }
  const f = new Float64Array(n * n);
  let hi = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = ((i / (n - 1)) * 2 - 1) * SPAN, y = ((j / (n - 1)) * 2 - 1) * SPAN;
      let v = 0;
      for (const s of src) v += s.a * Math.exp(-((x - s.x) ** 2 + (y - s.y) ** 2) / (2 * s.s * s.s));
      f[j * n + i] = v;
      if (Math.hypot(x, y) < 1) hi = Math.max(hi, Math.abs(v));
    }
  }
  for (let k = 0; k < f.length; k++) f[k] /= hi;
  return f;
}

/** <symbol> 内容，颜色跟随所在页面的主题变量 */
export function topomapSymbol(id: string, seed = id): string {
  const f = topoField(seed);
  const inv = f.map((v) => -v);
  const cx = 60, cy = 64, R = 50;
  const map = ([x, y]: [number, number]): [number, number] => [
    cx + ((x / (N - 1)) * 2 - 1) * SPAN * R,
    cy + ((y / (N - 1)) * 2 - 1) * SPAN * R,
  ];
  let bands = '';
  for (const [field, color] of [[f, 'pos'], [inv, 'neg']] as const) {
    for (const l of LEVELS) {
      const d = contours(field, N, l).map((c) => smoothPath(c, map)).join('');
      if (d) bands += `<path d="${d}" style="fill:rgb(var(--c-${color})/.2);stroke:rgb(var(--c-${color})/.75);stroke-width:.55"/>`;
    }
  }
  const zero = contours(f, N, 0).map((c) => smoothPath(c, map)).join('');
  const dots = ELECTRODES.map(([x, y]) => `<circle cx="${(cx + x * R * 0.94).toFixed(1)}" cy="${(cy + y * R * 0.94).toFixed(1)}" r=".85"/>`).join('');
  return (
    `<symbol id="${id}" viewBox="0 0 120 120">` +
    `<clipPath id="c-${id}"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>` +
    `<g clip-path="url(#c-${id})">${bands}<path d="${zero}" style="fill:none;stroke:rgb(var(--c-ink)/.4);stroke-width:.5;stroke-dasharray:1.6 1.8"/></g>` +
    `<g style="fill:none;stroke:rgb(var(--c-ink)/.85);stroke-width:1.1;stroke-linejoin:round"><circle cx="${cx}" cy="${cy}" r="${R}"/><path d="M52.5 14.9 60 5.6l7.5 9.3"/><path d="M10.6 55c-3.4-1.2-5 1.6-4.8 5 .2 3.2 .2 5.2 0 8-.3 3.6 1.4 6 4.8 5M109.4 55c3.4-1.2 5 1.6 4.8 5-.2 3.2-.2 5.2 0 8 .3 3.6-1.4 6-4.8 5"/></g>` +
    `<g style="fill:rgb(var(--c-ink)/.6)">${dots}</g></symbol>`
  );
}
