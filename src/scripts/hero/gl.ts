export type V3 = [number, number, number];

/** 着色器程序，缓存 uniform 位置 */
export class Program {
  readonly id: WebGLProgram;
  private cache = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private gl: WebGL2RenderingContext,
    vs: string,
    fs: string,
  ) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    this.id = gl.createProgram()!;
    gl.attachShader(this.id, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(this.id, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(this.id);
    if (!gl.getProgramParameter(this.id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.id) ?? 'link');
  }
  u(name: string) {
    if (!this.cache.has(name)) this.cache.set(name, this.gl.getUniformLocation(this.id, name));
    return this.cache.get(name)!;
  }
}
