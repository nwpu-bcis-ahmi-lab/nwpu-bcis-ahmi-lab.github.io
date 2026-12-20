/** 脑控驾驶：同一位驾驶员、同样的识别错误，一辆车直接执行脑电指令，另一辆由共享控制把关 */
import { HALF_LANE, LENGTH, car, road, step, type Candidate, type Car } from './drive-model';
import { clamp, reduced, rgba, run, type RGB } from './kit';

type P = [number, number];
/** 演示比真实时间快 */
const SPEED = 3.2;
const TICK = 0.05;

export function mount(root: HTMLElement) {
  const canvas = root.querySelector('canvas')!;
  const slider = root.querySelector<HTMLInputElement>('[name=accuracy]')!;
  const value = root.querySelector<HTMLElement>('[data-accuracy]')!;
  const note = root.querySelector<HTMLElement>('[data-note]')!;
  const random = (seed: number) => () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  interface Run {
    c: Car;
    shared: boolean;
    rand: () => number;
    trail: P[];
    error: P[];
  }
  let cars: Run[] = [];
  let fan: Candidate[] | null = null;
  let t = 0;
  let hold = 0;
  let seed = 20260;
  const accuracy = () => Number(slider.value) / 100;

  const begin = () => {
    seed = (seed * 7 + 131) % 99991;
    cars = [false, true].map((shared) => ({ c: car(), shared, rand: random(seed), trail: [[0, 0]], error: [[0, 0]] }));
    fan = null;
    t = hold = 0;
    note.textContent = '两辆车同时出发';
  };
  const summary = () => {
    const [a, b] = cars.map((r) => r.c);
    const far = (c: Car) => (c.out ? '驶离道路' : `最大偏差 ${c.worst.toFixed(1)} m`);
    note.textContent = `直接脑控${far(a)}，共享控制${far(b)}`;
  };
  const tick = () => {
    for (const r of cars) {
      if (r.c.done) continue;
      const options = step(r.c, t, TICK, accuracy(), r.shared, r.rand);
      if (r.shared) fan = options;
      const p = r.trail[r.trail.length - 1];
      if (Math.hypot(r.c.x - p[0], r.c.y - p[1]) > 1.2) {
        r.trail.push([r.c.x, r.c.y]);
        r.error.push([r.c.s, Math.abs(r.c.e)]);
      }
      if (r.c.done && cars.every((q) => q.c.done)) summary();
    }
    t += TICK;
  };
  let rest = 0;
  const advance = (dt: number) => {
    if (cars.every((r) => r.c.done)) {
      hold += dt;
      if (hold > 3.4) begin();
      return;
    }
    rest += dt * SPEED;
    while (rest >= TICK) {
      rest -= TICK;
      tick();
    }
  };

  const api = run(canvas, (g, w, h, _t, dt, c) => {
    if (!reduced) advance(dt);
    const tall = w < 720;
    // 左图右表；窄屏时上图下表
    const map = tall ? { x: 18, y: 22, w: w - 36, h: h * 0.62 } : { x: 40, y: 40, w: w * 0.56, h: h - 80 };
    const plot = tall ? { x: 40, y: h * 0.74, w: w - 62, h: h * 0.17 } : { x: w * 0.69, y: h * 0.27, w: w * 0.265, h: h * 0.44 };
    const k = Math.min(map.w / 396, map.h / 300);
    const ox = map.x + (map.w - 350 * k) / 2;
    const oy = map.y + (map.h + 250 * k) / 2 - 4;
    const X = (p: readonly number[]): P => [ox + p[0] * k, oy - p[1] * k];
    const stroke = (pts: P[], color: string, width: number) => {
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    };
    g.lineJoin = g.lineCap = 'round';

    // 道路：边界两条实线，路面用等距细线铺出
    const lane = (off: number) => Array.from({ length: 121 }, (_, i) => X(road((i / 120) * LENGTH, off)));
    for (let i = -4; i <= 4; i++) stroke(lane((i / 4) * HALF_LANE), rgba(c.ink, Math.abs(i) === 4 ? 0.6 : 0.13), Math.abs(i) === 4 ? 1.3 : 1);
    g.fillStyle = rgba(c.ink, 0.6);
    g.font = '13px B612, sans-serif';
    g.textAlign = 'center';
    g.fillText('起点', ...shift(X([0, 0]), 0, 20));
    g.fillText('终点', ...shift(X([350, 0]), 0, 20));

    // 共享控制正在比较的候选轨迹
    const ego = cars[1];
    if (fan && !ego.c.done) {
      const min = Math.min(...fan.map((f) => f.cost));
      for (const f of fan) stroke(f.path.map(X), rgba(f.cost === min ? c.pos : c.ink, f.cost === min ? 0.9 : 0.16), f.cost === min ? 1.6 : 1);
    }
    const tone = (r: Run): RGB => (r.shared ? c.pos : c.neg);
    for (const r of cars) stroke([...r.trail.map(X), X([r.c.x, r.c.y])], rgba(tone(r), r.shared ? 1 : 0.85), r.shared ? 2.2 : 1.6);
    for (const r of cars) {
      const [x, y] = X([r.c.x, r.c.y]);
      if (r.c.out) {
        stroke([[x - 6, y - 6], [x + 6, y + 6]], rgba(tone(r), 1), 2);
        stroke([[x + 6, y - 6], [x - 6, y + 6]], rgba(tone(r), 1), 2);
        continue;
      }
      g.save();
      g.translate(x, y);
      g.rotate(-r.c.head);
      const L = clamp(k * 13, 11, 20), B = L * 0.48;
      g.beginPath();
      g.roundRect(-L * 0.6, -B / 2, L * 1.2, B, B * 0.36);
      g.fillStyle = rgba(c.ground, 1);
      g.fill();
      g.strokeStyle = rgba(tone(r), 1);
      g.lineWidth = 1.6;
      g.stroke();
      g.beginPath();
      g.moveTo(L * 0.2, -B / 2);
      g.lineTo(L * 0.2, B / 2);
      g.stroke();
      g.restore();
    }

    // 侧向偏差
    const top = 30;
    const px = (s: number) => plot.x + (s / LENGTH) * plot.w;
    const py = (e: number) => plot.y + plot.h - (Math.min(e, top) / top) * plot.h;
    for (const e of [0, 10, 20, 30]) {
      stroke([[plot.x, py(e)], [plot.x + plot.w, py(e)]], rgba(c.ink, e ? 0.13 : 0.5), 1);
      g.textAlign = 'right';
      g.fillStyle = rgba(c.ink, 0.6);
      g.fillText(String(e), plot.x - 9, py(e) + 4);
    }
    g.textAlign = 'left';
    g.fillText('侧向偏差（m）', plot.x, plot.y - (tall ? 12 : 18));
    for (const r of cars) stroke(r.error.map(([s, e]) => [px(s), py(e)] as P), rgba(tone(r), 1), r.shared ? 2 : 1.4);
  });

  const settle = () => {
    if (!reduced) return;
    begin();
    for (let i = 0; i < 4000 && !cars.every((r) => r.c.done); i++) tick();
    fan = null;
    api.poke();
  };
  slider.addEventListener('input', () => {
    value.textContent = `${slider.value}%`;
    settle();
  });
  slider.addEventListener('change', () => {
    if (!reduced) begin();
  });
  begin();
  settle();
}

const shift = (p: P, x: number, y: number): P => [p[0] + x, p[1] + y];
