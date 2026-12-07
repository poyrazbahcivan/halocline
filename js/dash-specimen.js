// Observatory specimen viewer: one animal from data/specimens.json, drawn with the monitor's own shaders (the fish
// trunk of render.js and the organ tubes of render-parts.js), so what you rotate here is exactly the body the tank
// draws. Orbit with the mouse, zoom with the wheel; organs are picked by an id pass and can be highlighted.
import { COMMON, VS_FISH, FS_FISH } from './render.js';
import { VS_PART, FS_PART, partTemplate, PART_W, PART_ROW } from './render-parts.js';

const TONE = `
uniform float uExpo; uniform float uSel; uniform float uSat;
vec3 tone(vec3 c){
  c = clamp((c * uExpo * 0.9 * (2.51 * c * uExpo * 0.9 + 0.03)) / (c * uExpo * 0.9 * (2.43 * c * uExpo * 0.9 + 0.59) + 0.14), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return clamp(mix(vec3(L), c, uSat), 0.0, 1.0);
}
`;
// final colour of the monitor shaders goes through the monitor's tone curve (ACES, gamma, saturation)
const patchFS = (src, dim) => src.replace(/void main\(\)\{/, TONE + 'void main(){').replace(/o = vec4\(col, 1\.0\);\s*\}\s*$/, `o = vec4(tone(col) * ${dim}, 1.0); }`);
const PICK_FS = `#version 300 es
precision highp float; flat in int vId; uniform int uBase; out vec4 o;
void main(){ int k = vId + uBase; o = vec4(float(k & 255) / 255.0, float((k >> 8) & 255) / 255.0, 0.0, 1.0); }`;
const addId = vs => vs.replace(/void main\(\)\{/, 'flat out int vId;\nvoid main(){ vId = gl_InstanceID;');

function mat4persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; }
function lookAt(e, c, u) {
  const z = norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = norm(cross(u, z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
}
function mul(a, b) { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = v => { const m = Math.hypot(...v) || 1; return v.map(x => x / m); };

export class SpecimenView {
  constructor(canvas, { onHover, onPick } = {}) {
    this.cv = canvas; this.onHover = onHover; this.onPick = onPick;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: false });
    if (!gl) { this.failed = 'WebGL2 is not available in this browser'; return; }
    this.prog = {};
    try {
      this.prog.fish = this.mk(VS_FISH, patchFS(FS_FISH, 'uSel'));
      this.prog.part = this.mk(VS_PART(COMMON), patchFS(FS_PART(COMMON), 'uSel'));
      this.prog.fishPick = this.mk(addId(VS_FISH), PICK_FS);
      this.prog.partPick = this.mk(addId(VS_PART(COMMON)), PICK_FS);
    } catch (e) { this.failed = e.message; console.error(e); return; }
    // fish template (render.js): body rings + caudal, dorsal, anal and paired pectoral sheets
    const T = [], idx = [], NS = 48, NT = 24;
    for (let i = 0; i <= NS; i++) for (let k = 0; k <= NT; k++) T.push(i / NS * 0.84, k / NT * Math.PI * 2, 0, 0);
    for (let i = 0; i < NS; i++) for (let k = 0; k < NT; k++) { const a = i * (NT + 1) + k; idx.push(a, a + NT + 1, a + 1, a + 1, a + NT + 1, a + NT + 2); }
    const sheet = (part, na, nb, b0, b1, side = 0) => { const base = T.length / 4; for (let i = 0; i <= na; i++) for (let k = 0; k <= nb; k++) T.push(i / na, b0 + (b1 - b0) * k / nb, part, side); for (let i = 0; i < na; i++) for (let k = 0; k < nb; k++) { const a = base + i * (nb + 1) + k; idx.push(a, a + nb + 1, a + 1, a + 1, a + nb + 1, a + nb + 2); } };
    sheet(1, 8, 12, -1, 1); sheet(2, 14, 4, 0, 1); sheet(3, 10, 4, 0, 1); sheet(4, 5, 4, 0, 1, -1); sheet(4, 5, 4, 0, 1, 1);
    this.fishVao = this.vao(new Float32Array(T), 4, new Uint16Array(idx)); this.fishN = idx.length;
    const pt = partTemplate(); this.partVao = this.vao(pt.T, 2, pt.idx); this.partN = pt.idx.length;
    this.fishTex = this.tex(18, 1); this.partTex = this.tex(PART_W * PART_ROW, 32);
    this.shadow = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shadow); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.pickFbo = null;
    this.yaw = -0.6; this.pitch = 0.32; this.zoom = 1; this.spin = true; this.xray = false; this.light = 'studio'; this.sel = -1; this.hover = -1; this.t0 = performance.now();
    this.input();
    const loop = () => { this.raf = requestAnimationFrame(loop); if (this.cv.offsetParent) this.draw(); };
    loop();
  }
  mk(vs, fs) {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  vao(T, k, idx) {
    const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, T, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, k, gl.FLOAT, false, k * 4, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null); return v;
  }
  tex(w, h) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  /** Show specimen s (an entry of specimens.json). Keeps the camera angle, refits the distance. */
  show(s) {
    if (this.failed) return;
    const gl = this.gl; this.s = s; this.sel = -1; this.hover = -1;
    this.nParts = s.parts.length / (PART_W * 4);
    this.base = Float32Array.from(s.parts); this.cur = new Float32Array(this.base);
    this.uploadParts();
    if (s.trunk) { gl.bindTexture(gl.TEXTURE_2D, this.fishTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 18, 1, gl.RGBA, gl.FLOAT, Float32Array.from(s.trunk)); }
    // bounds: trunk extent plus every organ's base and tip
    const L = s.L / 1000, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], add = p => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } };
    if (s.trunk) { const up = s.radial; const hl = 0.42 * L, hh = 0.5 * (s.ph.depthR || 0.3) * L, hw = 0.5 * (s.ph.widthR || 0.2) * L; if (up) { add([-hh, -hl, -hw]); add([hh, hl, hw]); } else { add([-hl - 0.25 * L, -hh, -hw]); add([hl, hh, hw]); } }
    const W = PART_W * 4, P = this.base;
    for (let i = 0; i < this.nParts; i++) {
      const o = i * W, R = Math.max(Math.abs(P[o + 7]), Math.abs(P[o + 12])), e = [P[o] + P[o + 4] * P[o + 3], P[o + 1] + P[o + 5] * P[o + 3], P[o + 2] + P[o + 6] * P[o + 3]];
      for (const q of [[P[o], P[o + 1], P[o + 2]], e]) { add(q.map(v => v - R)); add(q.map(v => v + R)); }
    }
    if (!Number.isFinite(lo[0])) { add([-L / 2, -L / 2, -L / 2]); add([L / 2, L / 2, L / 2]); }
    this.center = lo.map((v, k) => (v + hi[k]) / 2); this.radius = Math.max(1e-3, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
    this.zoom = 1;
  }
  uploadParts() {
    const gl = this.gl, rows = Math.ceil(this.nParts / PART_ROW); if (!rows) return;
    const buf = new Float32Array(PART_W * 4 * PART_ROW * rows); buf.set(this.cur);
    gl.bindTexture(gl.TEXTURE_2D, this.partTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PART_W * PART_ROW, rows, gl.RGBA, gl.FLOAT, buf);
  }
  /** Highlight body part index p (organ list index; -1 none, -2 the trunk). Others dim. */
  highlight(p) {
    if (!this.s || this.failed) return;
    if (p == null) p = -1;
    this.sel = p; const W = PART_W * 4, of = this.s.partOf, any = p !== -1, has = i => p instanceof Set ? p.has(i) : i === p;
    for (let i = 0; i < this.nParts; i++) {
      const o = i * W + 16, on = !any || has(of[i]);
      for (let k = 0; k < 3; k++) this.cur[o + k] = on ? (any ? Math.min(1, this.base[o + k] * 1.25 + 0.06) : this.base[o + k]) : this.base[o + k] * 0.28;
    }
    this.uploadParts();
  }
  input() {
    const cv = this.cv; let drag = null, moved = 0;
    cv.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; moved = 0; cv.setPointerCapture(e.pointerId); this.spin = false; });
    cv.addEventListener('pointermove', e => {
      if (drag) { const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; moved += Math.abs(dx) + Math.abs(dy); this.yaw += dx * 0.008; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.006)); drag = [e.clientX, e.clientY]; return; }
      const b = cv.getBoundingClientRect(); this.mouse = [e.clientX - b.left, e.clientY - b.top, e.clientX, e.clientY]; this.wantPick = true;
    });
    cv.addEventListener('pointerup', e => { if (drag && moved < 5) { const id = this.pickAt(e); this.onPick && this.onPick(id); } drag = null; });
    cv.addEventListener('pointerleave', () => { this.mouse = null; if (this.hover !== -1) { this.hover = -1; this.onHover && this.onHover(-1); } });
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom = Math.max(0.35, Math.min(3, this.zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
    cv.addEventListener('dblclick', () => { this.zoom = 1; this.spin = true; });
  }
  camera(w, h) {
    const d = this.radius * 2.6 * this.zoom, c = this.center, cp = Math.cos(this.pitch);
    const eye = [c[0] + d * cp * Math.sin(this.yaw), c[1] + d * Math.sin(this.pitch), c[2] + d * cp * Math.cos(this.yaw)];
    return { eye, VP: mul(mat4persp(0.6, w / h, d * 0.05, d * 6), lookAt(eye, c, [0, 1, 0])) };
  }
  setCommon(pr, cam, t) {
    const gl = this.gl, u = pr.u; gl.useProgram(pr.p);
    const studio = this.light === 'studio', lamp = studio ? [2.3, 2.25, 2.15] : [0.7 * 3.2, 0.86 * 3.2, 1.25 * 3.2];
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, cam.VP); if (u.uCam) gl.uniform3fv(u.uCam, cam.eye); if (u.uTime) gl.uniform1f(u.uTime, t);
    if (u.uLamp) gl.uniform3fv(u.uLamp, lamp); if (u.uAmb) gl.uniform3fv(u.uAmb, studio ? [0.32, 0.34, 0.37] : [0.06, 0.1, 0.16]);
    if (u.uKd) gl.uniform3fv(u.uKd, [0.3, 0.06, 0.03]); if (u.uSurfY) gl.uniform1f(u.uSurfY, this.center[1] + (studio ? 0.002 : 0.25));
    if (u.uVivid) gl.uniform1f(u.uVivid, 0.7); if (u.uExpo) gl.uniform1f(u.uExpo, studio ? 0.78 : 1.1); if (u.uSat) gl.uniform1f(u.uSat, 1.12);
    if (u.uShadow) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.shadow); gl.uniform1i(u.uShadow, 7); }
  }
  render(cam, t, pick) {
    const gl = this.gl, s = this.s;
    if (s.trunk && !this.xray) {
      const pr = pick ? this.prog.fishPick : this.prog.fish; this.setCommon(pr, cam, t);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.fishTex); gl.uniform1i(pr.u.uInst, 2);
      if (pr.u.uSel) gl.uniform1f(pr.u.uSel, this.sel !== -1 ? 0.35 : 1); if (pr.u.uBase) gl.uniform1i(pr.u.uBase, 1);
      gl.bindVertexArray(this.fishVao); gl.drawElementsInstanced(gl.TRIANGLES, this.fishN, gl.UNSIGNED_SHORT, 0, 1);
    }
    if (this.nParts) {
      const pr = pick ? this.prog.partPick : this.prog.part; this.setCommon(pr, cam, t);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.partTex); gl.uniform1i(pr.u.uPart, 2);
      if (pr.u.uSel) gl.uniform1f(pr.u.uSel, 1); if (pr.u.uBase) gl.uniform1i(pr.u.uBase, 2);
      gl.bindVertexArray(this.partVao); gl.drawElementsInstanced(gl.TRIANGLES, this.partN, gl.UNSIGNED_SHORT, 0, this.nParts);
    }
    gl.bindVertexArray(null);
  }
  size() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = this.cv.clientWidth, h = this.cv.clientHeight;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) { this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); }
    return [this.cv.width, this.cv.height];
  }
  draw() {
    if (this.failed || !this.s) return;
    const gl = this.gl, [w, h] = this.size(), now = performance.now(), t = (now - this.t0) / 1000;
    if (this.spin) this.yaw += Math.min(0.05, (now - (this.last || now)) / 1000) * 0.32; this.last = now;
    const cam = this.cam = this.camera(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    this.render(cam, t, false);
    if (this.wantPick && this.mouse && !(this.pickT > now - 60)) {
      this.wantPick = false; this.pickT = now;
      const id = this.pickAt(null);
      if (id !== this.hover) { this.hover = id; this.onHover && this.onHover(id, this.mouse); }
      else if (id !== -1 && this.onHover) this.onHover(id, this.mouse, true);
    }
  }
  /** Body part under the pointer: organ list index, -2 the trunk, -1 nothing. */
  pickAt(e) {
    if (this.failed || !this.s || !this.cam) return -1;
    const gl = this.gl, w = this.cv.width, h = this.cv.height;
    let mx, my; if (e) { const b = this.cv.getBoundingClientRect(); mx = e.clientX - b.left; my = e.clientY - b.top; } else if (this.mouse) [mx, my] = this.mouse; else return -1;
    if (!this.pickFbo || this.pickW !== w || this.pickH !== h) {
      this.pickW = w; this.pickH = h; this.pickFbo = gl.createFramebuffer();
      const c = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, c); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pickFbo); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    this.render(this.cam, (performance.now() - this.t0) / 1000, true);
    const px = new Uint8Array(4), dpr = w / this.cv.clientWidth;
    gl.readPixels(Math.round(mx * dpr), Math.round(h - my * dpr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const k = px[0] + 256 * px[1];
    if (!px[3] || k === 0) return -1;
    if (k === 1) return -2;
    const inst = k - 2; return this.s.partOf[inst] ?? -1;
  }
  /** Screen position (CSS px) of the body's 3D point p, for annotation leaders. */
  project(p) {
    if (!this.cam) return null; const M = this.cam.VP, x = p[0], y = p[1], z = p[2];
    const w = M[3] * x + M[7] * y + M[11] * z + M[15]; if (w <= 0) return null;
    return [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w * 0.5 + 0.5) * this.cv.clientWidth, (0.5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w * 0.5) * this.cv.clientHeight];
  }
}
