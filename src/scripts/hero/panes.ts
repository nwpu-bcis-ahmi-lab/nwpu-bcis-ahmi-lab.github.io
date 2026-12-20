/**
 * 三道解码面：预处理、特征提取、分类。脑电从左后方穿入、右前方穿出。
 * 每道面写入深度与模板，线的前后两段因此自然落在玻璃的两侧。
 */
import { Program, type V3 } from './gl';
import type { Inks } from './figure';

const VS = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uVP; uniform vec3 uC, uR, uU; uniform vec2 uHalfSize;
out vec2 vQ;
void main(){
  vec2 k = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0; vQ = k * (uHalfSize + 2.0);
  gl_Position = uVP * vec4(uC + uR * vQ.x + uU * vQ.y, 1.0);
}`;
const FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec2 uHalfSize; uniform vec3 uInk, uGround, uRaise, uNeg; uniform float uHalf, uShow, uGlow, uTime, uKind, uFeat; uniform vec3 uPick;
in vec2 vQ; out vec4 o;
float rr(vec2 p, vec2 h, float r){ vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float edge(float d, float w){ return 1.0 - smoothstep(w - 0.5, w + 0.5, abs(d) / max(fwidth(d), 1e-4)); }
float area(float d){ return 1.0 - smoothstep(-0.5, 0.5, d / max(fwidth(d), 1e-4)); }
float h1(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  float s = uHalfSize.y / 73.0;   // 圆角、留白、圆点都随面的大小缩放
  float d = rr(vQ, uHalfSize, 12.0 * s);
  if (uKind < -0.5) { float a = edge(d, uHalf) * 0.55 * uShow; o = vec4(uInk * a, a); return; }   // 背面的棱
  if (d > 1.5) discard;
  vec3 c = mix(uGround, uRaise, 0.5);
  c = mix(c, uNeg, 0.07 * uGlow);
  vec2 q = vQ;
  // 预处理是一块素净的玻璃，变化都在穿过它的波形上
  if (uKind > 0.5 && uKind < 1.5) {
    // 特征提取：一片点阵，念头到来时由散乱变得有图样
    vec2 n = s < 0.6 ? vec2(4.0, 7.0) : vec2(5.0, 9.0), m = uHalfSize - vec2(12.0, 10.0) * s;
    vec2 g = (q / m * 0.5 + 0.5) * n, id = floor(g), f = (fract(g) - 0.5) * 2.0 * m / n;
    float on = step(0.0, min(min(id.x, id.y), min(n.x - 1.0 - id.x, n.y - 1.0 - id.y)));
    float w = id.x * 7.13 + id.y * 13.7, idle = 0.5 + 0.5 * sin(uTime * (0.7 + h1(w)) + h1(w + 3.0) * 6.3);
    float wave = exp(-pow(((id.y - (n.y - 1.0) * 0.5) * 9.0 / n.y - uPick.x * 2.6 + sin(id.x * 1.3 + uTime * 1.1) * 0.8) / 1.5, 2.0));
    float v = mix(0.16 + 0.2 * idle, 0.12 + 0.95 * wave, uFeat);
    float r = min(4.6, 1.5 + 3.6 * v) * max(s, 0.55);
    c = mix(c, mix(uInk, uNeg, uFeat * smoothstep(0.2, 0.6, v)), on * area(length(f) - r) * mix(0.42, 1.0, uFeat * smoothstep(0.15, 0.6, v)));
  } else if (uKind > 1.5) {
    // 分类：三个出口各通一条路线，选中的那个点亮
    for (int k = 0; k < 3; k++) {
      float b = rr(q - vec2(0.0, (1.0 - float(k)) * 0.62 * uHalfSize.y), vec2(uHalfSize.x - 17.0 * s, uHalfSize.y * 0.2), uHalfSize.y * 0.12), w = uPick[k];
      c = mix(c, uNeg, area(b) * w * 0.9);
      c = mix(c, mix(uInk, uNeg, w), edge(b, uHalf * 0.9) * mix(0.5, 1.0, w));
    }
  }
  c = mix(c, mix(uInk, uNeg, uGlow), edge(d, uHalf * 1.15) * mix(0.8, 1.0, uGlow));
  if (d > 0.0 && edge(d, uHalf * 1.15) < 0.5) discard;
  o = vec4(mix(uGround, c, uShow), 1.0);
}`;

export interface PaneFrame {
  vp: Float32Array;
  inks: Inks;
  dpr: number;
  time: number;
  show: number;
  /** 各面中心、半宽半高（设计像素）、一设计像素的世界长度 */
  at: V3[];
  half: [number, number];
  px: number;
  /** 面内的横向与竖向单位向量、厚度方向 */
  right: V3;
  up: V3;
  thick: V3;
  glow: number[];
  feat: number;
  /** 三个分类口的亮度 */
  pick: number[];
  lane: number;
}

export class Panes {
  private p: Program;
  constructor(private gl: WebGL2RenderingContext) {
    this.p = new Program(gl, VS, FS);
  }
  draw(f: PaneFrame) {
    const gl = this.gl,
      p = this.p,
      k = f.px;
    gl.useProgram(p.id);
    gl.uniformMatrix4fv(p.u('uVP'), false, f.vp);
    gl.uniform3f(p.u('uR'), f.right[0] * k, f.right[1] * k, f.right[2] * k);
    gl.uniform3f(p.u('uU'), f.up[0] * k, f.up[1] * k, f.up[2] * k);
    gl.uniform2f(p.u('uHalfSize'), ...f.half);
    for (const [n, c] of [
      ['uInk', f.inks.ink],
      ['uGround', f.inks.ground],
      ['uRaise', f.inks.raise],
      ['uNeg', f.inks.neg],
    ] as const)
      gl.uniform3fv(p.u(n), c);
    gl.uniform1f(p.u('uHalf'), 0.56 * f.dpr);
    gl.uniform1f(p.u('uShow'), f.show);
    gl.uniform1f(p.u('uTime'), f.time);
    gl.uniform1f(p.u('uFeat'), f.feat);
    gl.enable(gl.DEPTH_TEST);
    for (let i = 0; i < 3; i++) {
      const c = f.at[i];
      // 背面的棱：沿厚度方向退后一点
      gl.uniform3f(p.u('uC'), c[0] - f.thick[0] * k, c[1] - f.thick[1] * k, c[2] - f.thick[2] * k);
      gl.uniform1f(p.u('uKind'), -1);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.ALWAYS, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
      gl.uniform3f(p.u('uC'), ...c);
      gl.uniform1f(p.u('uKind'), i);
      gl.uniform1f(p.u('uGlow'), f.glow[i]);
      if (i === 1) gl.uniform3f(p.u('uPick'), 1 - f.lane, 0, 0);
      else gl.uniform3f(p.u('uPick'), f.pick[0], f.pick[1], f.pick[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.STENCIL_TEST);
    }
  }
}
