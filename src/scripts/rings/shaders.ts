/**
 * 128 条环线的六种形态，全部在顶点着色器里完成：
 *   0 首屏   panorama 一个念头分两路：脑电穿过三道解码面，肌电自臂环引出；两股并流后再分向设备
 *   1 信号   signal  线被拉平、散开成多通道脑电波形
 *   2 流形   torus   波形重新卷成神经流形（环面）
 *   3 瞳孔   eye     环线成为同心虹膜与眼睑
 *   4 手     hand    环线套在前臂、手掌与五指上，完成抓取
 *   5 系统   deck    环线拆开、拉直，拼成四层软件：信号界面、代码、控制面、比特；念头逐层穿过，再带着反馈回来
 *
 * 颜色只编码“电位”：v < 0 取 --c-neg，v > 0 取 --c-pos，静息时回到 --c-ink。
 */

const COMMON = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

#define RINGS 128.0
#define PI 3.14159265359
#define TAU 6.28318530718

uniform mat4 uVP;
uniform mat4 uM[6];
uniform sampler2D uHand;    // 每条环 4 个 texel：中心 / 轴 1 / 轴 2 / (指数, 部位, 触觉, 透明度)
uniform float uStage;
uniform float uTime;
uniform float uSpan;        // 信号态横向跨度
uniform float uPupil;
uniform float uSeg;
uniform float uThin;        // 虹膜抽稀：屏幕上过密时只画每 n 条中的 1 条
uniform vec2  uRes;
uniform vec3  uPoke;        // 指针（ndc xy, 强度）
// 首屏：数值由 hero/scene.ts 逐帧给出，坐标均为 z = 0 平面上的世界坐标
uniform vec4  uPod[8];      // 引出脑电的电极 xyz
uniform vec3  uPodN[8];     // 电极朝向
uniform vec4  uPane[3];     // 解码面中心 xy, 半高, 深度
uniform vec4  uBand[3];     // 引出肌电的臂环电极 xyz
uniform vec3  uBandN[3];
uniform vec4  uMerge[4];    // 各条路线的并流处：位置 xy, 在此处的走向 xy；第四条给通向机器人的肌电
uniform vec2  uWeave;       // 并流处的行距、两股之间的缝
uniform vec4  uLaneA[4];    // 路线：落点 xy, 走向 xy
uniform vec4  uLaneB[4];    // 行距, 收束长度, 脑机接口一股的亮度, 肌电一股的亮度
uniform vec4  uLaneC[4];    // 车速, 里程, 波幅, 走线末端 x
uniform vec4  uPulse[4];    // 两股光脉冲的位置 xy（−1 为无）
uniform vec4  uStream;      // 脑电波包位置, 强度, 每设计像素的世界长度, 入场进度
uniform vec2  uMuscle;      // 肌电强度 x

struct S { vec3 p; float v; float a; };

float h1(float n){ return fract(sin(n) * 43758.5453123); }
float vn(float x, float seed){
  float i = floor(x), f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  float k = seed * 57.31;
  return mix(h1(i + k), h1(i + 1.0 + k), f) * 2.0 - 1.0;
}
// 类脑电信号：1/f 背景 + 成簇出现的 alpha 节律
float eeg(float ch, float x){
  float g = floor(ch / 6.0);
  float v = vn(x * 1.1, g + 3.0) * 0.42
          + vn(x * 3.7, ch * 0.71) * 0.30
          + vn(x * 9.0, ch + 21.0) * 0.26
          + vn(x * 21.0, ch + 33.0) * 0.15;
  float burst = smoothstep(0.10, 0.62, vn(x * 0.55, g * 0.37 + 5.0));
  return v + sin(x * 33.0 + g * 1.3 + ch * 0.12) * burst * 0.55;
}
float ease(float t){ t = clamp(t, 0.0, 1.0); return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
// 逐环错峰推进，order 取 0..1
float lag(float g, float order, float spread){ return ease(g * (1.0 + spread) - order * spread); }

// ---------- 0：首屏 ----------
vec2 bez(vec2 a, vec2 b, vec2 c, vec2 d, float t){ float u = 1.0 - t; return u * u * u * a + 3.0 * u * u * t * b + 3.0 * u * t * t * c + t * t * t * d; }
vec2 bezD(vec2 a, vec2 b, vec2 c, vec2 d, float t){ float u = 1.0 - t; return u * u * (b - a) + 2.0 * u * t * (c - b) + t * t * (d - c); }

/** 放到指定深度上，同时保持在画面中的位置 */
vec3 lift(vec2 q, float z){ return vec3(q * (1.0 - z / 11.0), z); }
const float SLOPE = 0.565;   // 走向每向右一单位，朝镜头靠近的量
const float SLOT = 0.62;     // 三个分类口之间的距离，以解码面半高计

/** 脑电：自电极出发，逐道穿过预处理、特征提取、分类 */
S brainwave(float i, float u){
  float P = uStream.z, t = uTime, pod = floor(i / 16.0), m = mod(i, 16.0), e = (m - 4.0) / 4.0;
  int k = int(pod);
  float rank = (pod * 5.0 + m * 0.5 + 0.5) / 40.0;               // 自上而下的次序 0…1
  vec3 a = uPod[k].xyz; vec2 n = uPodN[k].xy;
  vec2 p1 = uPane[0].xy + vec2(0.0, (0.5 - rank) * uPane[0].z * 1.62);
  // 每个分类口收进十来根脑电，并成三根指令线
  float slot = min(2.0, floor(rank * 3.0)), y3 = (1.0 - slot) * SLOT * uPane[2].z + (1.0 - floor(fract(rank * 3.0) * 3.0)) * 3.0 * P;
  vec2 p2 = uPane[1].xy + vec2(0.0, mix((0.5 - rank) * uPane[1].z * 1.62, y3, 0.5)), p3 = uPane[2].xy + vec2(0.0, y3);
  vec2 q, g; float z;
  const float A = 0.66, B = 0.83;
  if (u < A) {
    float w = u / A; vec2 d = vec2(0.995, -0.097), b = a.xy + (n * 40.0 + vec2(62.0, -e * 11.0)) * P, c = p1 - d * 92.0 * P;
    q = bez(a.xy, b, c, p1, w); g = normalize(bezD(a.xy, b, c, p1, w) + 1e-5); z = mix(a.z, uPane[0].w, smoothstep(0.0, 1.0, w));
  } else if (u < B) { float w = (u - A) / (B - A); q = mix(p1, p2, vec2(w, smoothstep(0.0, 1.0, w))); g = vec2(1.0, 0.0); z = mix(uPane[0].w, uPane[1].w, w); }
  else { float w = (u - B) / (1.0 - B); q = mix(p2, p3, vec2(w, smoothstep(0.0, 1.0, w))); g = vec2(1.0, 0.0); z = mix(uPane[1].w, uPane[2].w, w); }
  // 每过一道，杂乱就少一分：预处理去掉毛刺，特征提取只留节律，分类之后只剩方向
  float s1 = smoothstep(A - 0.012, A + 0.02, u), s2 = smoothstep(B - 0.012, B + 0.02, u);
  float grow = smoothstep(0.03, 0.3, u);
  float sway = sin(TAU * (u * 1.7 - t * 0.16) + pod * 2.1) * 0.8 + sin(TAU * (u * 3.7 - t * 0.27) + pod * 4.3) * 0.35;
  float spin = smoothstep(0.0, 0.6, vn(u * 2.8 - t * 0.4 + pod * 7.3, pod + 11.0));
  float alpha = sin(TAU * (u * 15.0 - t * 1.6) + pod * 1.7 + m * 0.16) * (0.35 + 0.65 * spin);
  float fine = vn(u * 70.0 - t * 5.0, i + 40.0);
  float pk = exp(-pow((u - uStream.x) / 0.13, 2.0)) * uStream.y;
  float beta = sin(TAU * (u * 17.0 - t * 2.1) + pod * 0.7 + m * 0.09) * pk;
  float y = sway * 5.5 * (1.0 - s1) + (alpha * 5.0 + beta * 5.5) * mix(1.0, 0.42, s1) * (1.0 - s2) + fine * 1.3 * (1.0 - s1);
  q += vec2(-g.y, g.x) * y * grow * P;
  S o;
  o.p = lift(q, z);
  if (u < A) o.p = mix(vec3(q, z), o.p, smoothstep(0.0, 1.0, u / A));
  o.v = -clamp(max(0.0, alpha) * spin * 0.42 * grow * (1.0 - s1) + pk * (0.75 + 0.25 * beta) * smoothstep(0.02, 0.1, u), 0.0, 1.0);
  o.a = mix(0.5, 0.92, h1(i * 3.1)) * mix(1.0, 0.72, s1) * mix(1.0, 0.6, s2) * mix(1.0, 0.3, smoothstep(0.88, 1.0, u)) * smoothstep(0.0, 0.05, u) * smoothstep(0.0, 0.16, uStream.w * 2.6 - 0.35 - u * 0.95);
  return o;
}

/** 指令：kind 0 来自分类口，1 来自臂环；去同一台设备的两股先并成一条双色的带子，再一起上路 */
S command(float kind, int L, float j, float w){
  int R = kind > 0.5 && L == 2 ? 3 : L;
  float P = uStream.z, t = uTime; vec4 A = uLaneA[R], B = uLaneB[R], C = uLaneC[R];
  float of = kind < 0.5 ? j - 2.5 : j + 0.5, fl = float(L);
  vec2 S0, d0; float z0;
  if (kind < 0.5) { S0 = uPane[2].xy + vec2(0.0, (1.0 - fl) * SLOT * uPane[2].z + (1.0 - j) * 3.0 * P); d0 = vec2(0.995, -0.097); z0 = uPane[2].w; }
  else { int b = int(j); S0 = uBand[b].xy; d0 = normalize(uBandN[b].xy + vec2(0.55, 0.0)); z0 = uBand[b].z; }
  // 并流处：脑机接口三根在上，肌电三根在下，中间留一道缝
  float side = kind < 0.5 ? -1.0 : 1.0;
  vec2 M = uMerge[R].xy - vec2(0.0, of * uWeave.x + side * 0.5 * uWeave.y), T = uMerge[R].zw, E = A.xy - vec2(0.0, of * B.x + side * 0.5 * uWeave.y * step(0.001, C.z)), q;
  // 肌电一段多分些采样点，放电的细波才画得出来
  float K1 = kind < 0.5 ? 0.2 : 0.42, K2 = kind < 0.5 ? 0.56 : 0.68;
  // 两股在并流处都转到同一个方向，前后曲线因此没有折角
  float rise = abs(M.y - S0.y), run0 = M.x - S0.x;
  if (w < K1) q = kind < 0.5 ? bez(S0, S0 + d0 * (run0 * 0.34 + rise * 0.16), M - T * (run0 * 0.3 + rise * 0.2), M, w / K1)
                             : bez(S0, S0 + vec2(run0 * 0.36, -(6.0 + 7.0 * j) * P), M - T * (run0 * 0.3 + rise * 0.12), M, w / K1);
  else if (w < K2) q = bez(M, M + T * ((E.x - M.x) * 0.4 + abs(E.y - M.y) * 0.25), E - A.zw * min(B.y, (E.x - M.x) * 0.5), E, (w - K1) / (K2 - K1));
  else { float x = mix(E.x, C.w, (w - K2) / (1.0 - K2)); q = E + A.zw * ((x - E.x) / A.z); }
  float land = smoothstep(K1, K2 + 0.05, w);
  q.y += C.z * land * (sin(q.x * 3.3 + of * 0.5 - t * 0.9 - C.y * 3.3) + 0.5 * sin(q.x * 6.1 - of * 0.8 - t * 1.3 - C.y * 6.1));
  // 肌电：出臂环处是一簇簇的放电，沿途整流成平稳的指令
  if (kind > 0.5) {
    float x = w / K1, burst = smoothstep(-0.25, 0.45, vn(x * 5.5 - t * 1.5, fl + 60.0));
    float spike = sin(TAU * (x * 23.0 - t * 4.6) + j * 1.9 + 2.4 * vn(x * 12.0 - t * 2.0, j + 80.0)) * (0.65 + 0.35 * vn(x * 19.0 - t * 4.0, j + 90.0));
    q.y += spike * burst * (0.5 + 6.0 * uMuscle.x) * P * smoothstep(0.02, 0.14, x) * (1.0 - smoothstep(0.42, 0.92, x));
  }
  float z = mix(z0, kind < 0.5 ? -0.4 : -0.5, kind < 0.5 ? smoothstep(0.02, K1 + 0.2, w) : smoothstep(0.0, 0.05, w));
  if (kind < 0.5) z = mix(z0 + (q.x - S0.x) * SLOPE, z, smoothstep(0.03, K1, w));
  S o;
  o.p = kind > 0.5 ? mix(vec3(q, z), lift(q, z), smoothstep(0.0, 0.05, w)) : lift(q, z);
  float on = kind < 0.5 ? B.z : B.w, at = kind < 0.5 ? uPulse[R].x : uPulse[R].y;
  float run = at < -0.5 ? 0.0 : exp(-pow((w - at) / (w > at ? 0.022 : 0.06), 2.0));
  float warm = on * (1.0 - 0.55 * smoothstep(0.62, 0.95, w));
  float v = clamp(warm * 0.72 + run + (kind > 0.5 ? uMuscle.x * 0.8 * (1.0 - smoothstep(0.1, K1, w)) : 0.0), 0.0, 1.0);
  o.v = kind < 0.5 ? -v : v;
  float dash = smoothstep(0.1, 0.3, abs(fract((q.x + C.y) / (74.0 * P) + of * 0.37) - 0.5));
  o.a = mix(0.4, 0.98, clamp(warm + run, 0.0, 1.0)) * mix(1.0, 0.2 + 0.8 * dash, C.x * smoothstep(K1 + 0.14, K2 + 0.04, w)) * smoothstep(0.0, 0.14, uStream.w * 2.6 - 1.28 - w * 1.05);
  return o;
}

// 128 根线里，40 根是脑电，9 根是脑机接口的指令，9 根是肌电的指令，其余滚动到下一幕时才出场
bool onstage(float i){
  float m = mod(i, 16.0), n = floor(i / 16.0) * 3.0 + (m - 11.0) * 0.5;
  return mod(m, 2.0) < 0.5 ? m < 8.5 : m > 10.5 && (n < 8.5 || (n > 11.5 && n < 20.5));
}
S panorama(float i, float s){
  float u = s + 0.5, m = mod(i, 16.0), n = floor(i / 16.0) * 3.0 + (m - 11.0) * 0.5;
  if (mod(m, 2.0) < 0.5) return brainwave(i, u);
  float kind = step(10.0, n);
  return command(kind, int((n - 12.0 * kind) / 3.0 + 0.01), mod(n, 3.0), u);
}

// ---------- 1：信号 ----------
S signal(float i, float s){
  float u = i / (RINGS - 1.0);
  float sig = eeg(i, s * 5.2 + uTime * 0.34 + 40.0);
  S o;
  o.p = (uM[1] * vec4(s * uSpan, mix(1.92, -1.92, u) + sig * (0.085 + 0.05 * vn(i * 0.23, 2.0)), 0.74, 1.0)).xyz;
  o.v = smoothstep(0.22, 0.85, abs(sig)) * sign(sig);
  o.a = mix(0.46, 1.0, step(0.5, h1(i * 3.1)));
  return o;
}
S panoramaToSignal(float i, float s, float g){
  bool used = onstage(i);
  if (g <= 0.0) {
    if (used) return panorama(i, s);
    S o; o.p = vec3(s, 0.0, 0.0); o.v = 0.0; o.a = 0.0; return o;
  }
  // 自人物一侧向右依次舒展；首屏里没有出场的线不参与形变，就地淡入
  S b = signal(i, s);
  float t = lag(g, (s + 0.5) * 0.5 + 0.2 * h1(i * 1.7), 0.6);
  if (!used) { b.a *= smoothstep(0.35, 1.0, t); return b; }
  S a = panorama(i, s), o;
  o.p = mix(a.p, b.p, t);
  o.v = mix(a.v, b.v, t);
  o.a = mix(a.a, b.a, smoothstep(0.15, 0.9, t));
  return o;
}

// ---------- 2：神经流形 ----------
S torusLocal(float i, float s, float curl){
  float phi = TAU * (i + s) / RINGS;
  float th = TAU * s;
  float wob = 0.055 * sin(phi * 3.0 + uTime * 0.5) + 0.035 * sin(phi * 5.0 - th * 2.0 + uTime * 0.8);
  float r = 0.60 + wob;
  float R = 1.34 + 0.05 * sin(phi * 2.0 - uTime * 0.35);
  vec3 rad = vec3(cos(phi), sin(phi), 0.0);
  vec3 c = rad * R;
  S o;
  o.p = c + rad * cos(th) * r + vec3(0.0, 0.0, 1.0) * sin(th) * r;
  // 在流形上行进的活动峰
  float d = cos(phi - uTime * 0.55) * 0.5 + 0.5;
  float e = cos(phi - uTime * 0.55 - PI) * 0.5 + 0.5;
  float tw = 0.55 + 0.45 * cos(th - uTime * 0.7);
  o.v = pow(d, 7.0) * tw * 1.25 - pow(e, 9.0) * (1.0 - tw * 0.6) * 1.1;
  o.a = 0.92;
  return o;
}
S signalToTorus(float i, float s, float g){
  float u = i / (RINGS - 1.0);
  S a = signal(i, s);
  S b = torusLocal(i, s, 1.0);
  b.p = (uM[2] * vec4(b.p, 1.0)).xyz;
  float t = lag(g, abs(u - 0.5) * 2.0, 0.55);
  // 两端先卷起，再收拢成环
  float lift = sin(t * PI);
  float edge = abs(s) * 2.0;
  S o;
  o.p = mix(a.p, b.p, mix(t, ease(t * 1.25), edge));
  o.p.z += lift * edge * edge * 0.9;
  o.v = mix(a.v, b.v, t);
  o.a = mix(a.a, b.a, t);
  return o;
}

// ---------- 3：瞳孔 ----------
#define IRIS 98.0
S eyeLocal(float i, float s){
  S o;
  float th = TAU * s + PI * 0.5;
  vec2 cs = vec2(cos(th), sin(th));
  if (i < IRIS) {
    float k = i / (IRIS - 1.0);
    float lim = 1.16;
    float b1 = i / 11.0, b2 = i / 17.0;
    float fib = mix(vn(s * 90.0 + 500.0, floor(b1)), vn(s * 90.0 + 500.0, floor(b1) + 1.0), smoothstep(0.0, 1.0, fract(b1))) * 0.55
              + mix(vn(s * 30.0 + 90.0, floor(b2) + 7.0), vn(s * 30.0 + 90.0, floor(b2) + 8.0), smoothstep(0.0, 1.0, fract(b2))) * 0.45;
    float collar = exp(-pow((k - 0.30) / 0.10, 2.0));
    float r = mix(uPupil, lim, pow(k, 0.94));
    r += fib * (0.020 + 0.030 * collar) * smoothstep(0.0, 0.10, k) * smoothstep(1.0, 0.86, k);
    float dome = sqrt(max(0.0, 2.05 * 2.05 - r * r)) - 1.69;
    o.p = vec3(cs * r, dome - 0.10 * smoothstep(0.55, 0.0, k));
    float wave = sin(k * 9.0 - uTime * 1.2);
    o.v = exp(-k * 9.0) * 1.2 - smoothstep(0.35, 1.0, wave) * 0.62 * smoothstep(0.1, 0.4, k) * smoothstep(1.0, 0.55, k) * (0.6 + 0.4 * fib);
    o.a = mix(0.95, 0.72, k) * (0.82 + 0.28 * fib) + 0.25 * smoothstep(0.93, 1.0, k);
    if (mod(i, uThin) > 0.5 && i < IRIS - 1.5) o.a = 0.0;
    float open = 0.80 + 0.02 * sin(uTime * 0.6);
    float cx = clamp(o.p.x / 2.02, -1.0, 1.0);
    float lid = pow(1.0 - cx * cx, 0.71);
    float dy = o.p.y - 0.10 * cx;
    o.a *= smoothstep(0.0, 0.03, open * lid - dy) * smoothstep(0.0, 0.03, dy + open * 0.86 * lid);
  } else {
    float k = (i - IRIS) / (RINGS - 1.0 - IRIS);
    float open = 0.80 + 0.02 * sin(uTime * 0.6);
    float w = 2.02 + k * 0.62;
    float up = open + pow(k, 1.25) * 0.86;
    float dn = open * 0.86 + pow(k, 1.1) * 0.46;
    float h = cs.y > 0.0 ? up : dn;
    float y = h * sign(cs.y) * pow(abs(cs.y), 1.42);
    y += 0.10 * cs.x * (1.0 - k * 0.4);
    float x = w * cs.x;
    o.p = vec3(x, y, 0.46 - 0.17 * x * x * 0.55 + 0.02 * k);
    o.v = 0.0;
    o.a = mix(0.95, 0.10, pow(k, 0.75));
  }
  return o;
}
S torusToEye(float i, float s, float g){
  S a = torusLocal(i, s, 1.0);
  a.p = (uM[2] * vec4(a.p, 1.0)).xyz;
  S b = eyeLocal(i, s);
  b.p = (uM[3] * vec4(b.p, 1.0)).xyz;
  float t = lag(g, i / (RINGS - 1.0), 0.8);
  S o;
  o.p = mix(a.p, b.p, t);
  o.p.z += sin(t * PI) * 0.35;
  o.v = mix(a.v, b.v, t);
  o.a = mix(a.a, b.a, t);
  return o;
}

// ---------- 4：手 ----------
S handLocal(float i, float s){
  int y = int(i);
  vec4 m = texelFetch(uHand, ivec2(3, y), 0);
  // 同一部位内首尾相接，每条线绕两圈，像把信号一圈圈缠在手上
  int y2 = min(y + 1, int(RINGS) - 1);
  vec4 m2 = texelFetch(uHand, ivec2(3, y2), 0);
  if (abs(m.y - m2.y) > 0.5) { y2 = y; m2 = m; }
  float f = clamp(s + 0.5, 0.0, 1.0);
  vec4 c = mix(texelFetch(uHand, ivec2(0, y), 0), texelFetch(uHand, ivec2(0, y2), 0), f);
  vec3 e1 = mix(texelFetch(uHand, ivec2(1, y), 0).xyz, texelFetch(uHand, ivec2(1, y2), 0).xyz, f);
  vec3 e2 = mix(texelFetch(uHand, ivec2(2, y), 0).xyz, texelFetch(uHand, ivec2(2, y2), 0).xyz, f);
  float th = TAU * 2.0 * s + PI * 0.5;
  vec2 cs = vec2(cos(th), sin(th));
  vec2 q = sign(cs) * pow(abs(cs), vec2(2.0 / mix(m.x, m2.x, f)));
  S o;
  o.p = c.xyz + e1 * q.x + e2 * q.y;
  // 指令沿前臂传向指尖；接触处回传触觉
  float flow = fract(c.w * 0.9 - uTime * 0.28);
  float cmd = exp(-pow((flow - 0.5) / 0.085, 2.0));
  float hap = mix(m.z, m2.z, f);
  o.v = -cmd * 0.95 * (1.0 - hap) + hap * 1.1;
  o.a = mix(m.w, m2.w, f);
  return o;
}
S eyeToHand(float i, float s, float g){
  S a = eyeLocal(i, s);
  a.p = (uM[3] * vec4(a.p, 1.0)).xyz;
  S b = handLocal(i, s);
  b.p = (uM[4] * vec4(b.p, 1.0)).xyz;
  float t = lag(g, 1.0 - i / (RINGS - 1.0), 0.8);
  S o;
  o.p = mix(a.p, b.p, t);
  o.p.z += sin(t * PI) * 0.5;
  o.v = mix(a.v, b.v, t);
  o.a = mix(a.a, b.a, t);
  return o;
}

// ---------- 5：系统 ----------
#define ROWS 32.0
const vec2 PLATE = vec2(1.34, 0.92);   // 每层的半宽、半深
const vec2 VIA = vec2(0.62, 0.42);     // 念头穿过各层的位置，与 field.ts 的 VIA 一致
const vec2 DROP = vec2(0.24, 1.24);    // 念头往返的中点与幅度：自最上层之上落到最下层；一个来回的秒数。与 field.ts 一致
const float LOOP = 10.0;
float deckY(float k){ return (1.5 - k) * 0.7; }
/** 圆角矩形的周线，按弧长均匀取点 */
vec2 frame(float t, vec2 h, float r){
  vec2 e = h - r; float c = r * PI * 0.5, L = 2.0 * (e.x + e.y + c), d = fract(t) * 2.0 * L, sgn = 1.0;
  if (d > L) { d -= L; sgn = -1.0; }
  vec2 p;
  if (d < 2.0 * e.x) p = vec2(d - e.x, h.y);
  else if (d < 2.0 * e.x + c) { float a = (d - 2.0 * e.x) / r; p = e + r * vec2(sin(a), cos(a)); }
  else if (d < 2.0 * e.x + c + 2.0 * e.y) p = vec2(h.x, e.y - (d - 2.0 * e.x - c));
  else { float a = (d - 2.0 * e.x - c - 2.0 * e.y) / r; p = vec2(e.x, -e.y) + r * vec2(cos(a), -sin(a)); }
  return p * sgn;
}
S deckLocal(float i, float s){
  float k = floor(i / ROWS), m = mod(i, ROWS), y = deckY(k), t = uTime;
  S o; o.v = 0.0;
  if (m < 0.5) { vec2 q = frame(s + 0.5, PLATE, 0.1); o.p = vec3(q.x, y, q.y); o.a = 0.9; }
  else if (m > ROWS - 1.5) {
    // 装配图里常见的四根对位线，自最上层的四角垂到最下层
    vec2 q = (PLATE - 0.03) * vec2(k < 0.5 || k > 2.5 ? -1.0 : 1.0, k < 1.5 ? 1.0 : -1.0);
    o.p = vec3(q.x, mix(deckY(0.0), deckY(3.0), s + 0.5), q.y);
    o.a = 0.42 * step(0.5, fract((s + 0.5) * 30.0));
    return o;
  } else {
    float n = m - 1.0, z = mix(-1.0, 1.0, n / (ROWS - 3.0)) * (PLATE.y - 0.09), x = s * 2.0 * (PLATE.x - 0.11);
    float u = s + 0.5;
    o.p = vec3(x, y, z); o.a = 0.66;
    if (k < 0.5) {            // 信号界面：一屏脑电
      float e = eeg(n + 60.0, s * 2.6 + t * 0.3);
      o.p.y += e * 0.075 * smoothstep(0.0, 0.08, u) * smoothstep(1.0, 0.92, u);
      o.v = smoothstep(0.42, 1.0, abs(e)) * sign(e) * 0.85;
    } else if (k < 1.5) {     // 代码：缩进、词与空格，一行行写下去
      float line = n + floor(t * 0.9), step0 = floor(h1(floor(line / 3.0) * 7.3) * 3.0) * 0.07 + 0.05 * step(0.5, mod(line, 3.0));
      float len = mix(0.34, 0.96, h1(line * 3.7)), col = u / 0.021, w = 0.0;
      float cell = floor(col / 5.0), gap = step(0.62 + 0.34 * h1(cell * 1.9 + line * 5.1), fract(col / 5.0));
      o.a = 0.95 * step(step0, u) * step(u, len) * (1.0 - gap) * step(0.08, h1(line * 9.1));
      float hot = exp(-pow((PLATE.y - 0.09 - z) / 0.12, 2.0));
      o.v = hot * 0.9;
    } else if (k < 2.5) {     // 控制面：两个此消彼长的势
      vec2 c1 = vec2(0.62 * sin(t * 0.31), 0.34 * cos(t * 0.43)), c2 = vec2(-0.7 * cos(t * 0.27 + 0.6), -0.3 * sin(t * 0.37));
      float a1 = exp(-dot(vec2(x, z) - c1, vec2(x, z) - c1) / 0.1), a2 = exp(-dot(vec2(x, z) - c2, vec2(x, z) - c2) / 0.13);
      o.p.y += a1 * 0.3 - a2 * 0.16;
      o.v = a1 * 1.1 - a2 * 1.1;
    } else {                  // 比特：0 与 1 不停翻动
      float col = u * 34.0, cell = floor(col), f = fract(col), on = step(0.46, h1(cell * 1.37 + n * 11.3 + floor(t * 0.7 + h1(cell * 3.1 + n * 7.7) * 9.0) * 5.3));
      o.a = step(0.16, f) * step(f, mix(0.4, 0.84, on)) * mix(0.42, 1.0, on);
    }
    // 过孔：念头从这里穿过
    o.a *= smoothstep(0.1, 0.125, length(vec2(x, z) - VIA));
  }
  // 念头每穿过一层，就在这一层荡开一圈：下行是指令（蓝），上行是反馈（红）
  float w = TAU / LOOP, ph = acos(clamp((y + 0.05 - DROP.x) / DROP.y, -1.0, 1.0)), at = mod(t * w, TAU), d = length(o.p.xz - VIA);
  float down = mod(at - ph, TAU) / w, up = mod(at - (TAU - ph) - 0.25, TAU) / w;
  float r1 = exp(-pow((d - down * 1.15) / 0.13, 2.0)) * exp(-down * 0.75), r2 = exp(-pow((d - up * 1.15) / 0.13, 2.0)) * exp(-up * 0.75);
  o.v = clamp(o.v * (1.0 - max(r1, r2)) - r1 * 1.3 + r2 * 1.3, -1.0, 1.0);
  o.a = min(1.0, o.a * (1.0 + 0.6 * max(r1, r2)));
  return o;
}
// 自下而上一层层拼好
float deckLag(float i, float g){ return lag(g, 0.7 * (1.0 - floor(i / ROWS) / 3.0) + 0.3 * mod(i, ROWS) / ROWS, 0.8); }
S handToDeck(float i, float s, float g){
  S a = handLocal(i, s);
  a.p = (uM[4] * vec4(a.p, 1.0)).xyz;
  S b = deckLocal(i, s);
  b.p = (uM[5] * vec4(b.p, 1.0)).xyz;
  float t = deckLag(i, g);
  S o;
  o.p = mix(a.p, b.p, t);
  o.p.z += sin(t * PI) * 0.5;
  o.v = mix(a.v, b.v, t);
  o.a = mix(a.a, b.a, smoothstep(0.3, 1.0, t));
  return o;
}

S shape(float i, float s){
  float g = uStage;
  if (g < 1.0) return panoramaToSignal(i, s, g);
  if (g <= 2.0) return signalToTorus(i, s, g - 1.0);
  if (g <= 3.0) return torusToEye(i, s, g - 2.0);
  if (g <= 4.0) return eyeToHand(i, s, g - 3.0);
  return handToDeck(i, s, g - 4.0);
}
`;

export const LINE_VS = COMMON + /* glsl */ `
uniform float uHalf;       // 半线宽（设备像素）
uniform vec3  uSide;       // 左侧文字区的压暗：起止 xy, 最低亮度 z
uniform vec2  uCut;        // 底部渐隐的起止高度（ndc）
uniform float uGhost;
out float vEdge;
out float vHalf;
out float vV;
out float vA;

void main(){
  float i = float(gl_InstanceID);
  float j = float(gl_VertexID >> 1);
  float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
  float s = j / uSeg - 0.5;
  float ds = 1.0 / uSeg;

  S c = shape(i, s);
  vec3 pa = shape(i, s - ds).p;
  vec3 pb = shape(i, s + ds).p;
  vec4 C = uVP * vec4(c.p, 1.0);
  vec4 A = uVP * vec4(pa, 1.0);
  vec4 B = uVP * vec4(pb, 1.0);
  vec2 nc = C.xy / C.w;
  vec2 dir = (B.xy / B.w - A.xy / A.w) * uRes;
  float len = length(dir);
  dir = len > 1e-4 ? dir / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);

  // 指针附近被“诱发”的电位
  vec2 dp = (nc - uPoke.xy) * vec2(uRes.x / uRes.y, 1.0);
  float poke = exp(-dot(dp, dp) * 26.0) * uPoke.z;
  float v = clamp(c.v, -1.0, 1.0);
  v = clamp(v + poke * sin(uTime * 7.0 + i * 0.5) * 0.9, -1.0, 1.0);

  float hw = uHalf * (1.0 + 0.55 * abs(v));
  float pad = hw + 1.0;
  C.xy += nrm * side * pad / uRes * 2.0 * C.w;
  C.xy += vec2(0.0, 1.0) * poke * eeg(i, s * 26.0 + uTime * 2.2) * 0.022 * C.w;

  // 远处与文字一侧压暗
  float depth = clamp((C.w - 8.6) / 4.6, 0.0, 1.0);
  float veil = mix(uSide.z, 1.0, smoothstep(uSide.x, uSide.y, nc.x)) * smoothstep(uCut.x, uCut.y, nc.y);

  C.z -= 0.0012 * C.w;
  gl_Position = C;
  vEdge = side * pad;
  vHalf = hw;
  vV = v;
  vA = c.a * mix(1.0, 0.42, depth) * veil * uGhost;
}
`;

export const LINE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uInk;
uniform vec3 uNeg;
uniform vec3 uPos;
in float vEdge;
in float vHalf;
in float vV;
in float vA;
out vec4 o;
void main(){
  float a = 1.0 - smoothstep(vHalf - 0.5, vHalf + 0.6, abs(vEdge));
  float m = smoothstep(0.06, 0.62, abs(vV));
  vec3 c = mix(uInk, vV < 0.0 ? uNeg : uPos, m);
  float al = a * vA * mix(0.74, 1.0, m);
  o = vec4(c * al, al);
}
`;

/** 只写深度的隐藏面：让前景遮住背后的环线，形体才有体积 */
export const MASK_VS = COMMON + /* glsl */ `
void main(){
  float i = float(gl_InstanceID) + float(gl_VertexID & 1);
  float j = float(gl_VertexID >> 1);
  float s = j / uSeg - 0.5;
  bool deck = false;
  if (uStage > 4.0) {
    // 从手到系统：线一动身就撤掉它撑起的面，到位后再铺上，途中不留碎片；每层只在相邻两行之间铺面
    float n = float(gl_InstanceID), m = mod(n, ROWS), t0 = deckLag(n, uStage - 4.0), t1 = deckLag(n + 1.0, uStage - 4.0);
    deck = min(t0, t1) > 0.97;
    if ((!deck && max(t0, t1) > 0.02) || (deck && (m < 0.5 || m > ROWS - 2.5))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  }
  if (uStage > 3.35 && !deck) {
    float p0 = texelFetch(uHand, ivec2(3, gl_InstanceID), 0).y;
    float p1 = texelFetch(uHand, ivec2(3, gl_InstanceID + 1), 0).y;
    if (abs(p0 - p1) > 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  }
  gl_Position = uVP * vec4(shape(i, s).p, 1.0);
}
`;
export const MASK_FS = /* glsl */ `#version 300 es
precision mediump float;
out vec4 o;
void main(){ o = vec4(0.0); }
`;

/** 贯穿全程的“念头”：一枚发光的点，被手握住，最后在系统各层之间往返 */
export const DOT_VS = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uVP;
uniform vec3 uAt;
uniform float uSize;
uniform vec2 uRes;
out vec2 vQ;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec4 c = uVP * vec4(uAt, 1.0);
  c.xy += q * uSize * vec2(uRes.y / uRes.x, 1.0) * 3.2;
  gl_Position = c;
  vQ = q * 3.2;
}
`;
export const DOT_FS = /* glsl */ `#version 300 es
precision highp float;
uniform vec3 uCol;
uniform float uAlpha;
uniform float uPx;
uniform float uCore;
uniform float uHalo;
in vec2 vQ;
out vec4 o;
void main(){
  float d = length(vQ);
  if (uCore > 0.5 && d > 1.0) discard;
  float core = 1.0 - smoothstep(1.0 - uPx, 1.0 + uPx, d);
  float halo = exp(-max(d - 1.0, 0.0) * 2.6) * 0.34 * uHalo * (1.0 - smoothstep(2.6, 3.2, d));
  float a = (core + (1.0 - core) * halo) * uAlpha;
  o = vec4(uCol * a, a);
}
`;
