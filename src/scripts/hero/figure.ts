/**
 * 首屏人物：读取 figure.bin，用少量关节参数驱动，以线描方式绘制。
 * 轮廓线来自沿法线外扩的背面（inverted hull），肌理线来自一组平行切面，两者都由 MSAA 与导数抗锯齿。
 */
import { Program, type V3 } from './gl';

export interface FigureMeta {
  v: number;
  t: number;
  lo: V3;
  span: number;
  q: number;
  fold: number;
  yaw: number;
  pods: number[][];
  shoulder: V3;
  elbow: V3;
  wrist: V3;
  axis: V3;
  palm: V3;
  /** 十五个指节：支点 xyz, 转轴 xyz, 握拳转角 */
  joints: number[][];
  /** 臂环上八个电极的位置与朝向 */
  band: number[][];
  ring: { o: V3; n: V3 };
}
/** 关节角（弧度）与收紧程度 */
export interface Rig {
  headYaw: number;
  headPitch: number;
  headRoll: number;
  breath: number;
  /** 肘：正值为屈肘，手抬高 */
  fore: number;
  foreSide: number;
  /** 腕：屈伸，以及在画面平面内的俯仰 */
  hand: number;
  bend: number;
  /** 食指到小指、拇指各自的握拢程度，0 放松，1 握拳 */
  grip: number[];
  /** 肌肉收紧 */
  tense: number;
}

const NECK: V3 = [0, -1.0, -0.32];
const zag = (v: number) => (v >>> 1) ^ -(v & 1);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
/** 绕单位轴旋转，列主序 3x3 */
export function turn(k: V3, a: number): Float32Array {
  const c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c,
    [x, y, z] = k;
  return new Float32Array([
    t * x * x + c,
    t * x * y + s * z,
    t * x * z - s * y,
    t * x * y - s * z,
    t * y * y + c,
    t * y * z + s * x,
    t * x * z + s * y,
    t * y * z - s * x,
    t * z * z + c,
  ]);
}
export const mul3 = (a: Float32Array, b: Float32Array) => {
  const r = new Float32Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) r[i * 3 + j] = a[j] * b[i * 3] + a[3 + j] * b[i * 3 + 1] + a[6 + j] * b[i * 3 + 2];
  return r;
};
export const app3 = (m: Float32Array, v: V3): V3 => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

const SKIN = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aTag;
uniform mat4 uVP, uM;
uniform mat3 uHead, uFore, uHand;
uniform vec3 uNeck, uElbow, uWrist;
uniform vec4 uJoint[15];   // 支点, 当前转角
uniform vec3 uAxis[15];
uniform float uBreath, uTense;
uniform vec2 uRes;
void hinge(inout vec3 p, inout vec3 n, vec3 o, mat3 r, float w){ p = mix(p, o + r * (p - o), w); n = mix(n, r * n, w); }
void curl(inout vec3 p, inout vec3 n, vec4 j, vec3 k, float w){
  float a = j.w * w, c = cos(a), s = sin(a); vec3 q = p - j.xyz;
  p = j.xyz + q * c + cross(k, q) * s + k * dot(k, q) * (1.0 - c);
  n = n * c + cross(k, n) * s + k * dot(k, n) * (1.0 - c);
}
void skin(out vec3 p, out vec3 n){
  p = aPos; n = aNor;
  float part = mod(aTag.x, 16.0), a = aTag.y;
  float lift = uBreath * smoothstep(-3.9, -2.2, p.y);
  if (part < 0.5) {
    hinge(p, n, uNeck, uHead, smoothstep(-1.5, -0.72, p.y));
    p.y += lift;
    p.z += uBreath * 0.5 * smoothstep(-2.0, -2.7, p.y);
  } else {
    if (part > 1.5) {
      int f = (int(part) - 2) * 3; float t = a * 3.4 - 0.4;
      curl(p, n, uJoint[f + 2], uAxis[f + 2], smoothstep(1.76, 2.24, t));
      curl(p, n, uJoint[f + 1], uAxis[f + 1], smoothstep(0.74, 1.26, t));
      curl(p, n, uJoint[f], uAxis[f], smoothstep(-0.36, 0.3, t));
      a = 0.8;
    }
    // 肌肉收紧：前臂肌腹与上臂略微鼓起
    p += n * uTense * (0.05 * exp(-pow((a - 0.395) / 0.06, 2.0)) + 0.04 * exp(-pow((a - 0.2) / 0.06, 2.0)));
    hinge(p, n, uWrist, uHand, smoothstep(0.565, 0.63, a));
    hinge(p, n, uElbow, uFore, smoothstep(0.3, 0.34, a));
    p.y += lift * (1.0 - smoothstep(0.12, 0.3, a));
  }
  n = normalize(n);
}
`;
const HULL_VS =
  SKIN +
  /* glsl */ `
uniform float uPush;
out vec3 vRest; flat out float vMat;
void main(){
  vec3 p, n; skin(p, n);
  vec4 c = uVP * (uM * vec4(p, 1.0));
  vec2 e = (uVP * (uM * vec4(n, 0.0))).xy * uRes;
  float l = length(e);
  float m = floor(aTag.x / 16.0);
  c.xy += (l > 1e-5 ? e / l : vec2(0.0)) * uPush * (m > 0.5 ? 0.8 : 1.0) * 2.0 / uRes * c.w;
  c.z += 0.0006 * c.w;
  gl_Position = c; vRest = aPos; vMat = aTag.x;
}`;
const HULL_FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uCol; uniform float uFloor;
in vec3 vRest; flat in float vMat;
out vec4 o;
void main(){ if (gl_FragCoord.y < uFloor) discard; o = vec4(uCol, 1.0); }`;

const FILL_VS =
  SKIN +
  /* glsl */ `
out vec3 vRest; out vec3 vWorld; out vec3 vN; flat out float vTag; out float vA;
void main(){
  vec3 p, n; skin(p, n);
  vec4 w = uM * vec4(p, 1.0);
  gl_Position = uVP * w;
  vRest = aPos; vWorld = w.xyz; vN = mat3(uM) * n; vTag = aTag.x; vA = aTag.y;
}`;
/** 与设备共用的着色：切面线与明暗 */
export const INKING = /* glsl */ `
uniform vec3 uInk, uGround, uRaise, uNeg, uPos, uSlice;
uniform float uHalf, uGap, uGlow, uShow, uLight, uFloor;
float lines(float c, float hw){
  float g = fwidth(c);
  float d = abs(fract(c) - 0.5) / max(g, 1e-5);
  float a = 1.0 - smoothstep(hw - 0.5, hw + 0.5, d);
  return mix(a, min(1.0, 2.0 * hw * g), smoothstep(0.28, 0.5, g));
}
`;
const FILL_FS = /* glsl */ `#version 300 es
precision highp float;
${INKING}
uniform vec3 uRingO, uRingN;
uniform float uGlass, uFlow, uFlowA, uBand, uDpr;
uniform vec4 uPath[7];     // 神经通路的折点，w 为归一化里程
/** 神经冲动沿通路行进到此处的亮度 */
float nerve(vec3 p){
  float best = 9.0, s = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 a = uPath[i].xyz, e = uPath[i + 1].xyz - a; float u = clamp(dot(p - a, e) / dot(e, e), 0.0, 1.0), d = length(p - a - e * u);
    if (d < best) { best = d; s = mix(uPath[i].w, uPath[i + 1].w, u); }
  }
  float x = s - uFlow;
  return (x > 0.0 ? exp(-pow(x / 0.035, 2.0)) : exp(-pow(x / 0.11, 2.0))) * (1.0 - smoothstep(0.4, 0.85, best)) * uFlowA;
}
in vec3 vRest; in vec3 vWorld; in vec3 vN; flat in float vTag; in float vA;
out vec4 o;
void main(){
  if (gl_FragCoord.y < uFloor) discard;
  float part = mod(vTag, 16.0), mat = floor(vTag / 16.0);
  vec3 n = normalize(vN);
  float crown = part < 0.5 && mat < 0.5 ? smoothstep(0.03, 0.15, dot(vRest - uRingO, uRingN)) : 0.0;
  if (uGlass > 0.5 ? crown <= 0.0 : crown > 0.0) discard;
  // 主光来自画面右上方：浅色主题背光处线更粗，深色主题受光处线更亮
  float key = clamp(dot(n, normalize(vec3(0.72, 0.5, 0.55))) * 0.5 + 0.5, 0.0, 1.0);
  float tone = uLight > 0.5 ? 1.0 - key : key;
  vec3 fill = uGround, col;
  if (mat < 0.5) {
    float a = lines(dot(vRest, uSlice) / uGap, uHalf * mix(0.6, 1.2, tone)) * (uLight > 0.5 ? mix(0.46, 0.9, tone) : mix(0.3, 0.74, tone));
    // 神经冲动经过的一段亮起
    float run = nerve(vRest);
    vec3 line = mix(uInk, uPos, clamp(run * 1.15, 0.0, 1.0));
    a = clamp(a * (1.0 + 0.5 * run), 0.0, 1.0);
    if (uGlass > 0.5) { a *= mix(1.0, 0.16, crown); o = vec4(mix(fill, line, a) * (a + (1.0 - a) * (1.0 - crown)), a + (1.0 - a) * (1.0 - crown)) * uShow; return; }
    col = mix(fill, line, a);
  } else {
    float edge = smoothstep(0.16, 0.5, length(fwidth(n)) / uDpr * 2.0);
    fill = mix(uGround, uRaise, mat > 1.5 ? 1.0 : 0.85);
    col = mix(fill, uInk, mat > 1.5 ? 0.0 : edge * 0.28);
    // 电极：头环上的随脑电亮，臂环上的随肌电亮
    if (mat > 1.5) col = part > 0.5 ? mix(uInk, uPos, uBand) : mix(uInk, uNeg, uGlow);
  }
  o = vec4(mix(uGround, col, uShow), 1.0);
}`;

const BRAIN_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP, uM; uniform mat3 uHead; uniform vec3 uNeck; uniform float uBreath;
out vec3 vP; out vec3 vN;
const vec3 C = vec3(0.0, 0.5, -0.1), A = vec3(0.66, 0.7, 0.88);
void main(){
  vec3 p = C + aPos * A; vec3 n = normalize(aPos / A);
  vP = aPos; vN = mat3(uM) * (uHead * n);
  p = uNeck + uHead * (p - uNeck); p.y += uBreath;
  gl_Position = uVP * (uM * vec4(p, 1.0));
}`;
const BRAIN_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uFold; uniform vec3 uInk, uGround, uNeg, uPos; uniform float uHalf, uTime, uThink, uMotor, uShow;
in vec3 vP; in vec3 vN; out vec4 o;
void main(){
  vec3 q = normalize(vP); vec3 m = vec3(abs(q.x), q.yz);
  float th = acos(clamp(m.x, 0.0, 1.0)); vec2 k = m.zy / max(length(m.zy), 1e-4) * th;
  float f = texture(uFold, 0.5 + k / 3.3).r - 0.5;
  float d = abs(f) / max(fwidth(f), 1e-5);
  float a = 1.0 - smoothstep(uHalf * 1.1 - 0.5, uHalf * 1.1 + 0.5, d);
  a *= smoothstep(0.02, 0.3, normalize(vN).z);
  // 皮层活动：蓝色是脑机接口读到的意图，红色是支配肌肉的运动区；静息时只有很淡的起伏
  float v = exp(-(1.0 - dot(q, normalize(vec3(-0.62, 0.74, 0.02)))) * 17.0) * (0.12 + 0.08 * sin(uTime * 0.9) + 1.05 * uMotor);
  v -= exp(-(1.0 - dot(q, normalize(vec3(-0.5, 0.6 + 0.08 * sin(uTime * 0.31), -0.64)))) * 12.0) * (0.2 + 0.1 * sin(uTime * 0.7 + 1.0) + 0.85 * uThink);
  v -= exp(-(1.0 - dot(q, normalize(vec3(-0.44, 0.52, 0.74 + 0.08 * sin(uTime * 0.23))))) * 11.0) * (0.2 + 0.1 * sin(uTime * 0.8 + 2.6) + 1.0 * uThink);
  vec3 hue = v < 0.0 ? uNeg : uPos; float w = smoothstep(0.06, 0.5, abs(v));
  vec3 c = mix(uGround, hue, 0.16 * w);
  c = mix(c, mix(uInk, hue, w), a * mix(0.62, 1.0, w));
  o = vec4(mix(uGround, c, uShow), 1.0);
}`;

export interface Inks {
  ink: V3;
  ground: V3;
  raise: V3;
  neg: V3;
  pos: V3;
  light: boolean;
}
export interface FigureFrame {
  vp: Float32Array;
  model: Float32Array;
  rig: Rig;
  inks: Inks;
  res: [number, number];
  dpr: number;
  /** 线宽的单位：设备像素比 × 大窗口的放大倍数 */
  pen: number;
  time: number;
  /** 脑机接口一路、肌肉一路各自的皮层活动 */
  think: number;
  motor: number;
  /** 神经冲动的位置与亮度、臂环亮度 */
  flow: number;
  flowA: number;
  band: number;
  show: number;
  floor: number;
  px: number;
}

export class Figure {
  meta!: FigureMeta;
  private hull: Program;
  private fill: Program;
  private brain: Program;
  private vao!: WebGLVertexArrayObject;
  private bvao!: WebGLVertexArrayObject;
  private fold!: WebGLTexture;
  private count = 0;
  private bcount = 0;
  private mats: Record<'head' | 'fore' | 'hand', Float32Array> = {} as never;
  private joint = new Float32Array(60);
  private axes = new Float32Array(45);
  private path = new Float32Array(28);
  /** 肘关节的转轴：垂直于上臂与前臂所在的平面 */
  private hinge: V3 = [1, 0, 0];

  constructor(private gl: WebGL2RenderingContext) {
    this.hull = new Program(gl, HULL_VS, HULL_FS);
    this.fill = new Program(gl, FILL_VS, FILL_FS);
    this.brain = new Program(gl, BRAIN_VS, BRAIN_FS);
  }

  async load(url: string) {
    const res = await fetch(url);
    const buf = await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const n = new DataView(buf).getUint32(0, true),
      m: FigureMeta = (this.meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))));
    const u = sub(m.elbow, m.shoulder),
      w = sub(m.wrist, m.elbow);
    this.hinge = norm([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]);
    m.joints.forEach((j, i) => this.axes.set(j.slice(3, 6), i * 3));
    const way: V3[] = [[-0.1, 0.25, -0.25], [-0.2, -0.95, -0.35], [-0.85, -1.75, -0.42], m.shoulder, m.elbow, m.wrist, m.palm];
    let run = 0;
    const miles = way.map((q, i) => (run += i ? Math.hypot(...sub(q, way[i - 1])) : 0));
    way.forEach((q, i) => this.path.set([...q, miles[i] / run], i * 4));
    const b = new Uint8Array(buf, 4 + n),
      P = new Float32Array(m.v * 3),
      V = m.v,
      T3 = m.t * 3;
    for (let k = 0; k < 3; k++) {
      let l = 0;
      for (let i = 0; i < V; i++) {
        l += zag(b[k * 2 * V + i] | (b[(k * 2 + 1) * V + i] << 8));
        P[i * 3 + k] = m.lo[k] + (l / m.q) * m.span;
      }
    }
    let o = V * 6;
    const tag = new Float32Array(V * 2);
    for (let i = 0; i < V; i++) {
      tag[i * 2] = b[o + i];
      tag[i * 2 + 1] = b[o + V + i] / 255;
    }
    o += V * 2;
    const I = new Uint16Array(T3);
    let high = 0;
    for (let i = 0; i < T3; i++) {
      const v = high - zag(b[o + i] | (b[o + T3 + i] << 8));
      I[i] = v;
      if (v >= high) high = v + 1;
    }
    o += T3 * 2;
    const N = new Float32Array(V * 3);
    for (let i = 0; i < T3; i += 3) {
      const a = I[i] * 3,
        c = I[i + 1] * 3,
        d = I[i + 2] * 3;
      const ux = P[c] - P[a],
        uy = P[c + 1] - P[a + 1],
        uz = P[c + 2] - P[a + 2],
        vx = P[d] - P[a],
        vy = P[d + 1] - P[a + 1],
        vz = P[d + 2] - P[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (const q of [a, c, d]) {
        N[q] += x;
        N[q + 1] += y;
        N[q + 2] += z;
      }
    }
    for (let i = 0; i < V * 3; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
    const gl = this.gl;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    [
      [P, 3],
      [N, 3],
      [tag, 2],
    ].forEach(([d, s], i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, d as Float32Array, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, s as number, gl.FLOAT, false, 0, 0);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
    this.count = T3;
    // 大脑：单位球上半部即可
    const U = 56,
      W = 26,
      bp: number[] = [],
      bi: number[] = [];
    for (let j = 0; j <= W; j++)
      for (let i = 0; i <= U; i++) {
        const t = (j / W) * 2.0,
          a = (i / U) * Math.PI * 2;
        bp.push(Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a));
      }
    for (let j = 0; j < W; j++)
      for (let i = 0; i < U; i++) {
        const a = j * (U + 1) + i,
          c = a + U + 1;
        bi.push(a, a + 1, c, a + 1, c + 1, c);
      }
    this.bvao = gl.createVertexArray()!;
    gl.bindVertexArray(this.bvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bp), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(bi), gl.STATIC_DRAW);
    this.bcount = bi.length;
    gl.bindVertexArray(null);
    this.fold = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.fold);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, m.fold, m.fold, 0, gl.RED, gl.UNSIGNED_BYTE, b.subarray(o, o + m.fold * m.fold));
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.REPEAT],
      [gl.TEXTURE_WRAP_T, gl.REPEAT],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  }

  /** 计算关节矩阵；之后可用 pod() 与 onArm() 取得随动的位置 */
  pose(r: Rig) {
    const m = this.meta;
    this.mats = {
      head: mul3(turn([0, 1, 0], r.headYaw), mul3(turn([1, 0, 0], r.headPitch), turn([0, 0, 1], r.headRoll))),
      fore: mul3(turn([0, 1, 0], r.foreSide), turn(this.hinge, r.fore)),
      hand: mul3(turn([-Math.sin(m.yaw), 0, Math.cos(m.yaw)], r.bend), turn(m.axis, r.hand)),
    };
    m.joints.forEach((j, i) => this.joint.set([j[0], j[1], j[2], j[6] * r.grip[Math.floor(i / 3)]], i * 4));
  }
  private around(p: V3, o: V3, r: Float32Array): V3 {
    return add(o, app3(r, sub(p, o)));
  }
  /** 前臂上一点随肘部转动后的位置与朝向 */
  onArm(p: V3, n: V3): { p: V3; n: V3 } {
    return { p: this.around(p, this.meta.elbow, this.mats.fore), n: app3(this.mats.fore, n) };
  }
  pod(i: number, rig: Rig): { p: V3; n: V3 } {
    const q = this.meta.pods[i],
      p = this.around([q[0], q[1], q[2]], NECK, this.mats.head);
    return { p: [p[0], p[1] + rig.breath, p[2]], n: app3(this.mats.head, [q[3], q[4], q[5]]) };
  }

  draw(f: FigureFrame) {
    const gl = this.gl,
      m = this.meta,
      x = this.mats;
    const rig = (p: Program) => {
      gl.useProgram(p.id);
      gl.uniformMatrix4fv(p.u('uVP'), false, f.vp);
      gl.uniformMatrix4fv(p.u('uM'), false, f.model);
      gl.uniformMatrix3fv(p.u('uHead'), false, x.head);
      gl.uniformMatrix3fv(p.u('uFore'), false, x.fore);
      gl.uniformMatrix3fv(p.u('uHand'), false, x.hand);
      gl.uniform4fv(p.u('uJoint[0]'), this.joint);
      gl.uniform3fv(p.u('uAxis[0]'), this.axes);
      gl.uniform1f(p.u('uTense'), f.rig.tense);
      gl.uniform3fv(p.u('uNeck'), NECK);
      gl.uniform3fv(p.u('uElbow'), m.elbow);
      gl.uniform3fv(p.u('uWrist'), m.wrist);
      gl.uniform1f(p.u('uBreath'), f.rig.breath);
      gl.uniform2f(p.u('uRes'), ...f.res);
      gl.uniform1f(p.u('uFloor'), f.floor);
    };
    const mixc = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    // 轮廓
    gl.bindVertexArray(this.vao);
    gl.cullFace(gl.FRONT);
    rig(this.hull);
    gl.uniform1f(this.hull.u('uPush'), 1.15 * f.pen);
    gl.uniform3fv(this.hull.u('uCol'), mixc(f.inks.ground, f.inks.ink, (f.inks.light ? 0.92 : 0.86) * f.show));
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    // 颅内先垫一层底色，再画大脑
    gl.uniform1f(this.hull.u('uPush'), 0);
    gl.uniform3fv(this.hull.u('uCol'), f.inks.ground);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -2);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.cullFace(gl.BACK);
    const b = this.brain;
    gl.useProgram(b.id);
    gl.bindVertexArray(this.bvao);
    gl.uniformMatrix4fv(b.u('uVP'), false, f.vp);
    gl.uniformMatrix4fv(b.u('uM'), false, f.model);
    gl.uniformMatrix3fv(b.u('uHead'), false, x.head);
    gl.uniform3fv(b.u('uNeck'), NECK);
    gl.uniform1f(b.u('uBreath'), f.rig.breath);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fold);
    gl.uniform1i(b.u('uFold'), 0);
    gl.uniform3fv(b.u('uInk'), f.inks.ink);
    gl.uniform3fv(b.u('uGround'), f.inks.ground);
    gl.uniform3fv(b.u('uNeg'), f.inks.neg);
    gl.uniform3fv(b.u('uPos'), f.inks.pos);
    gl.uniform1f(b.u('uHalf'), 0.56 * f.pen);
    gl.uniform1f(b.u('uTime'), f.time);
    gl.uniform1f(b.u('uThink'), f.think);
    gl.uniform1f(b.u('uMotor'), f.motor);
    gl.uniform1f(b.u('uShow'), f.show);
    gl.drawElements(gl.TRIANGLES, this.bcount, gl.UNSIGNED_SHORT, 0);
    // 表面
    const p = this.fill;
    rig(p);
    gl.bindVertexArray(this.vao);
    ink(gl, p, f);
    const k = norm([0, 1, 0.5095]);
    gl.uniform3f(p.u('uSlice'), ...k);
    gl.uniform1f(p.u('uGap'), f.px * 5.3);
    gl.uniform1f(p.u('uFlow'), f.flow);
    gl.uniform1f(p.u('uFlowA'), f.flowA);
    gl.uniform1f(p.u('uBand'), f.band);
    gl.uniform1f(p.u('uGlow'), f.think);
    gl.uniform4fv(p.u('uPath[0]'), this.path);
    gl.uniform1f(p.u('uDpr'), f.dpr);
    gl.uniform3fv(p.u('uRingO'), m.ring.o);
    gl.uniform3fv(p.u('uRingN'), m.ring.n);
    gl.uniform1f(p.u('uGlass'), 0);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(p.u('uGlass'), 1);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(null);
  }
}

/** 设置 INKING 片段的公共参数 */
export function ink(gl: WebGL2RenderingContext, p: Program, f: Pick<FigureFrame, 'inks' | 'pen' | 'show' | 'floor'>) {
  gl.uniform3fv(p.u('uInk'), f.inks.ink);
  gl.uniform3fv(p.u('uGround'), f.inks.ground);
  gl.uniform3fv(p.u('uRaise'), f.inks.raise);
  gl.uniform3fv(p.u('uNeg'), f.inks.neg);
  gl.uniform3fv(p.u('uPos'), f.inks.pos);
  gl.uniform1f(p.u('uShow'), f.show);
  gl.uniform1f(p.u('uLight'), f.inks.light ? 1 : 0);
  gl.uniform1f(p.u('uHalf'), 0.56 * f.pen);
  gl.uniform1f(p.u('uFloor'), f.floor);
}
