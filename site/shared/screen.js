// Draws the machine's picture, either as plain pixels or as a halftone: one square of ink per
// pixel, whose size carries the brightness. Uses WebGL, or a 2D canvas where that is missing.
const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv=vec2(p.x+1.,1.-p.y)*.5; gl_Position=vec4(p,0.,1.); }`;
const FRAG = `precision highp float;
varying vec2 uv; uniform sampler2D now, before; uniform vec2 size, grid; uniform float dots, ghost;
void main(){
  vec2 p=uv*grid, c=(floor(p)+.5)/grid;
  vec3 col=mix(texture2D(now,c).rgb, texture2D(before,c).rgb, ghost);
  if(dots<.5){ gl_FragColor=vec4(col,1.); return; }
  float light=max(col.r,max(col.g,col.b));
  vec2 px=grid/size, d=abs(fract(p)-.5);
  vec2 r=(.5+.5*px)*pow(min(light*1.02,1.),.85); // full light meets its neighbours
  vec2 k=clamp((r-d)/px+.5,0.,1.);
  gl_FragColor=vec4(mix(vec3(.031,.031,.035), col/max(light,.001), k.x*k.y*step(.02,light)),1.);
}`;

export class Screen {
  constructor(canvas, width, height) {
    this.canvas = canvas; this.w = width; this.h = height;
    this.dots = false; this.ghost = false;
    this.last = new Uint8Array(width * height * 4);
    this.gl = canvas.getContext("webgl", { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (this.gl) {
      this.setup();
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.dead = true; });
      canvas.addEventListener("webglcontextrestored", () => { this.setup(); this.dead = false; this.draw(); });
    } else {
      this.c = canvas.getContext("2d");
      this.small = Object.assign(document.createElement("canvas"), { width, height });
    }
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }
  setup() {
    const gl = this.gl, prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s);
    }
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    this.tex = [0, 1].map(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      return t;
    });
    this.u = Object.fromEntries(["now", "before", "size", "grid", "dots", "ghost"].map((n) => [n, gl.getUniformLocation(prog, n)]));
  }
  resize() {
    const r = this.canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    const w = Math.max(this.w, Math.round(r.width * d)), h = Math.max(this.h, Math.round(r.height * d));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.draw();
  }
  /** Show a new frame. */
  show(rgba) {
    if (this.gl && !this.dead) {
      const gl = this.gl;
      this.tex.reverse();
      gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    }
    this.last.set(rgba);
    this.draw();
  }
  draw() {
    const { width: w, height: h } = this.canvas;
    if (this.gl) {
      if (this.dead) return;
      const gl = this.gl, u = this.u;
      gl.viewport(0, 0, w, h);
      for (const i of [1, 0]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]); }
      gl.uniform1i(u.now, 0); gl.uniform1i(u.before, 1); gl.uniform2f(u.size, w, h); gl.uniform2f(u.grid, this.w, this.h);
      gl.uniform1f(u.dots, this.dots ? 1 : 0); gl.uniform1f(u.ghost, this.ghost ? .5 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const c = this.c, sx = w / this.w, sy = h / this.h, p = this.last;
    if (!this.dots) {
      this.small.getContext("2d").putImageData(this.image(), 0, 0);
      c.imageSmoothingEnabled = false; c.drawImage(this.small, 0, 0, w, h);
      return;
    }
    c.fillStyle = "#080809"; c.fillRect(0, 0, w, h);
    for (let i = 0; i < this.w * this.h; i++) {
      const r = p[i * 4], g = p[i * 4 + 1], b = p[i * 4 + 2], l = Math.max(r, g, b);
      if (l < 6) continue;
      const s = Math.min(1, 1.06 * (l / 255) ** .85), k = 255 / l;
      c.fillStyle = `rgb(${r * k},${g * k},${b * k})`;
      c.fillRect(((i % this.w) + .5 - s / 2) * sx, (((i / this.w) | 0) + .5 - s / 2) * sy, s * sx, s * sy);
    }
  }
  image() { return new ImageData(new Uint8ClampedArray(this.last), this.w, this.h); }
}
