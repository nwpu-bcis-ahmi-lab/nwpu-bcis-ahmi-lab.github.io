/** 绘制四台设备：实体（遮挡与切面线）、外扩轮廓、单独描出的结构线 */
import { DEVICES, type DeviceName, type Spin } from './devices';
import { INKING, ink, type Inks } from './figure';
import { Program, type V3 } from './gl';

const MOVE = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uVP, uM;
uniform vec4 uSpin[8];   // 轴（0 = x，1 = z）, 轴心两坐标, 转角
uniform vec2 uRes;
void roll(inout vec3 p, inout vec3 n, float tag){
  int k = int(floor(tag / 16.0)); if (k < 1) return;
  vec4 s = uSpin[k - 1]; float c = cos(s.w), d = sin(s.w); mat2 r = mat2(c, d, -d, c);
  if (s.x < 0.5) { p.yz = s.yz + r * (p.yz - s.yz); n.yz = r * n.yz; } else { p.xy = s.yz + r * (p.xy - s.yz); n.xy = r * n.xy; }
}
`;
const HULL_VS =
  MOVE +
  /* glsl */ `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aTag;
uniform float uPush;
void main(){
  vec3 p = aPos, n = aNor; roll(p, n, aTag);
  vec4 c = uVP * (uM * vec4(p, 1.0)); vec2 e = (uVP * (uM * vec4(n, 0.0))).xy * uRes; float l = length(e);
  c.xy += (l > 1e-5 ? e / l : vec2(0.0)) * uPush * 2.0 / uRes * c.w; c.z += 0.0004 * c.w; gl_Position = c;
}`;
const HULL_FS = /* glsl */ `#version 300 es
precision highp float; uniform vec3 uCol; out vec4 o; void main(){ o = vec4(uCol, 1.0); }`;
const FILL_VS =
  MOVE +
  /* glsl */ `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in float aTag;
out vec3 vRest; out vec3 vWorld; out vec3 vN; flat out float vMat;
void main(){
  vec3 p = aPos, n = aNor; roll(p, n, aTag); vec4 w = uM * vec4(p, 1.0);
  gl_Position = uVP * w; vRest = aPos * length(uM[0].xyz); vWorld = w.xyz; vN = mat3(uM) * n; vMat = mod(aTag, 16.0);
}`;
const FILL_FS = /* glsl */ `#version 300 es
precision highp float;
${INKING}
uniform float uLamp;
uniform vec3 uHue, uLampHue;   // 正在驱动它的那一路的颜色
in vec3 vRest; in vec3 vWorld; in vec3 vN; flat in float vMat; out vec4 o;
void main(){
  vec3 n = normalize(vN);
  float key = clamp(dot(n, normalize(vec3(-0.35, 0.72, 0.6))) * 0.5 + 0.5, 0.0, 1.0), tone = uLight > 0.5 ? 1.0 - key : key;
  vec3 hue = mix(uInk, uHue, uLamp * 0.4), c;
  if (vMat < 1.5) c = mix(uGround, hue, lines(dot(vRest, uSlice) / uGap, uHalf * mix(0.6, 1.1, tone)) * (uLight > 0.5 ? mix(0.42, 0.8, tone) : mix(0.28, 0.62, tone)));
  else if (vMat < 2.5) c = mix(uRaise, hue, 0.10 * (1.0 - key));
  else if (vMat < 3.5) c = mix(uInk, uLampHue, uLamp);
  else if (vMat < 4.5) c = mix(mix(uGround, uRaise, 0.9), hue, 0.14 * lines(dot(vRest, uSlice) / uGap * 0.6, uHalf));
  else c = mix(uGround, uRaise, 0.55);
  o = vec4(mix(uGround, c, uShow), 1.0);
}`;
const LINE_VS =
  MOVE +
  /* glsl */ `
layout(location=0) in vec3 aA; layout(location=1) in vec3 aB; layout(location=2) in float aTag;
uniform float uHalf; out float vE; flat out float vMat;
void main(){
  vec3 a = aA, b = aB, n = vec3(0.0), m = vec3(0.0); roll(a, n, aTag); roll(b, m, aTag);
  vec4 A = uVP * (uM * vec4(a, 1.0)), B = uVP * (uM * vec4(b, 1.0));
  vec2 d = (B.xy / B.w - A.xy / A.w) * uRes; float l = length(d); d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
  float end = float(gl_VertexID >> 1), side = float(gl_VertexID & 1) * 2.0 - 1.0, pad = uHalf + 1.0;
  vec4 c = end > 0.5 ? B : A; c.xy += (vec2(-d.y, d.x) * side * pad + d * (end * 2.0 - 1.0) * uHalf * 0.6) * 2.0 / uRes * c.w; c.z -= 0.0011 * c.w;
  gl_Position = c; vE = side * pad; vMat = mod(aTag, 16.0);
}`;
const LINE_FS = /* glsl */ `#version 300 es
precision highp float; uniform vec3 uInk, uHue, uLampHue; uniform float uHalf, uShow, uLamp, uAlpha; in float vE; flat in float vMat; out vec4 o;
void main(){ float a = (1.0 - smoothstep(uHalf - 0.5, uHalf + 0.5, abs(vE))) * uShow * uAlpha; vec3 c = vMat > 2.5 && vMat < 3.5 ? mix(uInk, uLampHue, uLamp) : mix(uInk, uHue, uLamp * 0.4); o = vec4(c * a, a); }`;

interface Range {
  i0: number;
  ni: number;
  s0: number;
  ns: number;
  spins: Spin[];
}
export interface DeviceFrame {
  name: DeviceName;
  model: Float32Array;
  /** 累计行驶距离，驱动车轮 */ roll: number;
  /** 指示灯亮度与颜色 */
  lamp: number;
  hue: V3;
  lampHue: V3;
  scale: number;
}
export interface FleetFrame {
  vp: Float32Array;
  res: [number, number];
  dpr: number;
  inks: Inks;
  show: number;
  floor: number;
  px: number;
}

export class Fleet {
  private hull: Program;
  private fill: Program;
  private line: Program;
  private vao: WebGLVertexArrayObject;
  private lao: WebGLVertexArrayObject;
  private ranges = {} as Record<DeviceName, Range>;
  private segBuf: WebGLBuffer;
  constructor(private gl: WebGL2RenderingContext) {
    this.hull = new Program(gl, HULL_VS, HULL_FS);
    this.fill = new Program(gl, FILL_VS, FILL_FS);
    this.line = new Program(gl, LINE_VS, LINE_FS);
    const P: number[] = [],
      N: number[] = [],
      G: number[] = [],
      I: number[] = [],
      S: number[] = [];
    for (const k of Object.keys(DEVICES) as DeviceName[]) {
      const b = DEVICES[k](),
        o = P.length / 3;
      this.ranges[k] = { i0: I.length, ni: b.idx.length, s0: S.length / 7, ns: b.seg.length / 7, spins: b.spins };
      for (const v of b.pos) P.push(v);
      for (const v of b.nor) N.push(v);
      for (const v of b.tag) G.push(v);
      for (const v of b.idx) I.push(v + o);
      for (const v of b.seg) S.push(v);
    }
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    (
      [
        [P, 3],
        [N, 3],
        [G, 1],
      ] as [number[], number][]
    ).forEach(([d, s], i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, s, gl.FLOAT, false, 0, 0);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.STATIC_DRAW);
    this.lao = gl.createVertexArray()!;
    this.segBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.lao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }
  get stats() {
    return Object.entries(this.ranges)
      .map(([k, r]) => `${k} ${r.ni / 3}t ${r.ns}s`)
      .join(', ');
  }

  draw(f: FleetFrame, list: DeviceFrame[]) {
    const gl = this.gl;
    const base = (p: Program, d: DeviceFrame) => {
      gl.useProgram(p.id);
      gl.uniformMatrix4fv(p.u('uVP'), false, f.vp);
      gl.uniformMatrix4fv(p.u('uM'), false, d.model);
      gl.uniform2f(p.u('uRes'), ...f.res);
      const s = new Float32Array(32);
      this.ranges[d.name].spins.forEach((q, i) => s.set([q.axis === 'x' ? 0 : 1, q.a, q.b, d.roll / q.r], i * 4));
      gl.uniform4fv(p.u('uSpin[0]'), s);
    };
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    for (const d of list) {
      const r = this.ranges[d.name];
      gl.bindVertexArray(this.vao);
      const m = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      gl.cullFace(gl.FRONT);
      base(this.hull, d);
      gl.uniform1f(this.hull.u('uPush'), 1.0 * f.dpr);
      gl.uniform3fv(this.hull.u('uCol'), m(f.inks.ground, f.inks.ink, (f.inks.light ? 0.9 : 0.82) * f.show));
      gl.drawElements(gl.TRIANGLES, r.ni, gl.UNSIGNED_INT, r.i0 * 4);
      gl.cullFace(gl.BACK);
      base(this.fill, d);
      ink(gl, this.fill, f);
      gl.uniform3f(this.fill.u('uSlice'), 0, 0.891, 0.4539);
      gl.uniform1f(this.fill.u('uGap'), f.px * 7);
      gl.uniform1f(this.fill.u('uLamp'), d.lamp);
      gl.uniform3fv(this.fill.u('uHue'), d.hue);
      gl.uniform3fv(this.fill.u('uLampHue'), d.lampHue);
      gl.drawElements(gl.TRIANGLES, r.ni, gl.UNSIGNED_INT, r.i0 * 4);
    }
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindVertexArray(this.lao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segBuf);
    for (const d of list) {
      const r = this.ranges[d.name];
      base(this.line, d);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, r.s0 * 28);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, r.s0 * 28 + 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, r.s0 * 28 + 24);
      gl.uniform3fv(this.line.u('uInk'), f.inks.ink);
      gl.uniform3fv(this.line.u('uHue'), d.hue);
      gl.uniform3fv(this.line.u('uLampHue'), d.lampHue);
      gl.uniform1f(this.line.u('uHalf'), 0.5 * f.dpr);
      gl.uniform1f(this.line.u('uShow'), f.show);
      gl.uniform1f(this.line.u('uLamp'), d.lamp);
      gl.uniform1f(this.line.u('uAlpha'), 0.78);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.ns);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
