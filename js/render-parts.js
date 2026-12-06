// Appendages grown by the developmental genome (js/evo): legs, claws, antennae, tentacles, spines, stalked eyes,
// shells, filter fans, holdfasts, exposed gills. Each part is one instance of a generic swept tube whose centreline
// is a circular arc (bend), whose radius follows a per-shape profile and which can wave or step. The animal's trunk
// is still drawn by the fish shader (its proportions now come from biomechanics), so any evolved body renders.
//
// Instance layout (PART_W texels × RGBA32F per instance):
//   t0 base.xyz, len      t1 dir.xyz, r0        t2 bendN.xyz, bend (rad)
//   t3 r1, shape, phase, waveAmp                 t4 colour.rgb, flat (cross-section aspect)
// shapes: 0 tapered tube (rounded tip), 1 ellipsoid, 2 coiled cone (shell), 3 fan, 4 jointed leg, 5 claw (tube + bulb)
import { K } from './evo/genome.js';
import { plantColour } from './flora.js';

export const PART_W = 5, PART_ROW = 64, MAX_PARTS_INST = 16000;   // texture: PART_ROW instances per row

export const VS_PART = (COMMON) => COMMON + `
layout(location=0) in vec2 aT;          // s along (0..1), theta around
uniform sampler2D uPart;
out vec3 vP; out vec3 vN; out vec3 vC; out float vS; flat out int vShape;
vec4 F(int k){ return texelFetch(uPart, ivec2(k + 5 * (gl_InstanceID % 64), gl_InstanceID / 64), 0); }
void main(){
  vec4 t0 = F(0), t1 = F(1), t2 = F(2), t3 = F(3), t4 = F(4);
  vec3 base = t0.xyz; float len = t0.w;
  vec3 dir = normalize(t1.xyz); float r0 = t1.w;
  vec3 bn = t2.xyz; float bend = t2.w;
  float r1 = t3.x; int shape = int(t3.y + 0.5); float ph = t3.z, wa = t3.w;
  float s = aT.x, th = aT.y;
  bn = normalize(bn - dir * dot(bn, dir) + vec3(1e-4, 0.0, 0.0));
  float a = bend * s;
  vec3 cl = abs(bend) < 1e-3 ? dir * s * len : len * (dir * sin(a) / bend + bn * (1.0 - cos(a)) / bend);
  vec3 T = normalize(dir * cos(a) + bn * sin(a));
  vec3 N1 = normalize(-dir * sin(a) + bn * cos(a));
  vec3 B = normalize(cross(T, N1));
  // radius profile
  float r;
  if (shape == 1) r = r0 * sqrt(max(0.0, sin(3.14159 * s)));
  else if (shape == 2) r = mix(r0, r1, pow(s, 0.8)) * (0.92 + 0.08 * sin(s * 40.0));
  else if (shape == 3) r = mix(r0, r1, sqrt(s)) * (1.0 - pow(s, 6.0));
  else if (shape == 4) r = mix(r0, r1, s) * (1.0 + 0.35 * pow(abs(sin(s * 9.42)), 8.0));
  else if (shape == 6) r = r0 * sqrt(max(0.0, sin(3.14159 * s)));
  else if (shape == 7) r = mix(r0, r1, s) * (s > 0.9 ? sqrt(max(0.0, 1.0 - pow((s - 0.9) / 0.1, 2.0))) : 1.0);
  else if (shape == 5) r = mix(r0, r1, s) + r0 * 1.6 * sqrt(max(0.0, 1.0 - pow((s - 0.78) / 0.22, 2.0))) * step(0.56, s);
  else r = mix(r0, r1, s) * (s > 0.85 ? sqrt(max(0.0, 1.0 - pow((s - 0.85) / 0.15, 2.0))) : 1.0);
  float fl = t4.w;
  // motion: travelling wave (tentacles, antennae, fans) or stepping (legs)
  float w = wa * len * s * sin(uTime * 2.2 + ph - 5.0 * s);
  cl += B * w + N1 * (0.5 * w);
  vec3 off = N1 * cos(th) * r * fl + B * sin(th) * r;
  vec3 wp = base + cl + off;
  vP = wp; vN = normalize(N1 * cos(th) / max(fl, 0.05) + B * sin(th));
  if (shape == 1 || shape == 6 || r < 1e-5) vN = normalize(off + T * 1e-4);
  vC = t4.rgb; vS = s; vShape = shape;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const FS_PART = (COMMON) => COMMON + `
in vec3 vP; in vec3 vN; in vec3 vC; in float vS; flat in int vShape;
out vec4 o;
void main(){
  vec3 n = normalize(vN); if (dot(n, uCam - vP) < 0.0) n = -n;
  vec3 c = vC;
  if (vShape == 2) c *= 0.82 + 0.18 * smoothstep(0.3, 0.7, fract(vS * 14.0));                 // growth lines
  if (vShape == 4) c *= 0.85 + 0.15 * smoothstep(0.4, 0.6, abs(fract(vS * 3.0) - 0.5) * 2.0); // joints
  if (vShape == 3) c *= 0.8 + 0.25 * smoothstep(0.2, 0.5, abs(fract(atan(vP.y, vP.x) * 30.0) - 0.5));
  if (vShape == 6) { float m = abs(sin(fbm3(vP.xz * 110.0 + vP.y * 60.0) * 16.0)); c *= 0.62 + 0.45 * smoothstep(0.15, 0.55, m); }          // brain-coral meanders
  if (vShape == 7) { float pp = smoothstep(0.55, 0.75, vnoise(vP.xy * 900.0 + vP.z * 313.0)); c = mix(c, c * 1.2 + 0.02, pp * 0.5); c = mix(c, vec3(0.92, 0.9, 0.85) * c / max(max(c.r, c.g), 0.2), smoothstep(0.85, 1.0, vS) * 0.5); }   // polyps, pale growing tips
  vec3 col = shade(vP, n, c, vShape == 1 ? 0.25 : 0.55, 1.0);
  if (vShape == 3 || vShape == 0) col += c * downwell(vP) * 0.12;                             // translucent soft tissue
  if (vShape == 6 || vShape == 7) col += c * downwell(vP).b * 0.08;                            // faint fluorescence (host GFP-like proteins)
  o = vec4(col, 1.0);
}`;

export function partTemplate() {
  const T = [], idx = [], NS = 12, NT = 7;
  for (let i = 0; i <= NS; i++) for (let k = 0; k <= NT; k++) T.push(i / NS, k / NT * Math.PI * 2);
  for (let i = 0; i < NS; i++) for (let k = 0; k < NT; k++) { const a = i * (NT + 1) + k; idx.push(a, a + NT + 1, a + 1, a + 1, a + NT + 1, a + NT + 2); }
  return { T: new Float32Array(T), idx: new Uint16Array(idx) };
}

const hsl = (h, s, l) => { const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
const norm = v => { const m = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / m, v[1] / m, v[2] / m]; };

/** Body-frame trunk outline the fish shader uses (approximate), for attaching parts to the surface. */
function trunk(ph, L, s) {
  const dp = ph.depthPos ?? 0.3, ped = ph.peduncle ?? 0.3;
  const pr = s < dp ? Math.pow(Math.sin(1.5708 * Math.min(1, s / dp)), 0.6) : 1 + (ped - 1) * Math.min(1, (s - dp) / Math.max(0.05, 0.8 - dp));
  return { x: (0.42 - s) * L, H: 0.5 * ph.depthR * L * pr, W: 0.5 * ph.widthR * L * pr };
}

/**
 * Fill instance array I (offset n instances) with the parts of animal f, posed at pos/yaw/pitch/roll.
 * Returns new n. Pure CPU geometry; called once per frame per animal that has a grown body (f.body).
 */
export function packParts(I, n, f, pos, yaw, pitch, roll, time) {
  const body = f.body; if (!body || !body.parts.length) return n;
  const ph = f.ph, L = Math.max(0.006, f.L), W = PART_W * 4;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fw = [cy * cp, sp, sy * cp], up0 = [-cy * sp, cp, -sy * sp];
  const sd0 = [fw[1] * up0[2] - fw[2] * up0[1], fw[2] * up0[0] - fw[0] * up0[2], fw[0] * up0[1] - fw[1] * up0[0]];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const up = [up0[0] * cr + sd0[0] * sr, up0[1] * cr + sd0[1] * sr, up0[2] * cr + sd0[2] * sr];
  const sd = [sd0[0] * cr - up0[0] * sr, sd0[1] * cr - up0[1] * sr, sd0[2] * cr - up0[2] * sr];
  const W3 = l => [pos[0] + fw[0] * l[0] + up[0] * l[1] + sd[0] * l[2], pos[1] + fw[1] * l[0] + up[1] * l[1] + sd[1] * l[2], pos[2] + fw[2] * l[0] + up[2] * l[1] + sd[2] * l[2]];
  const D3 = l => norm([fw[0] * l[0] + up[0] * l[1] + sd[0] * l[2], fw[1] * l[0] + up[1] * l[1] + sd[1] * l[2], fw[2] * l[0] + up[2] * l[1] + sd[2] * l[2]]);
  const tips = new Array(body.parts.length);
  const radial = body.radial, coiled = radial || body.nSeg <= 2;
  const baseHue = ph.hue ?? 0.1;
  const walking = f.benthic && f.U > 0.002, gait = (f.phase || 0) + time * (walking ? 9 : 0);
  for (let i = 0; i < body.parts.length; i++) {
    if (n >= MAX_PARTS_INST) break;
    const p = body.parts[i], q = p.p, k = p.k, side = p.side || 0;
    // which parts to draw: the fish shader already draws fins, depth-1 eyes, jaws and covered gills
    if (k === K.FIN || k === K.JAW) { tips[i] = null; continue; }
    if (k === K.EYE && p.parent < 0) { tips[i] = null; continue; }
    if (k === K.GILL && q[2] < 0.5) { tips[i] = null; continue; }
    // radial bodies stand on their aboral end: feeding parts crown the oral (top) end, anchors sit at the base
    const crown = radial && (k === K.TENT || k === K.FILT || k === K.ANT || k === K.EYE);
    const s = radial ? (crown ? 0.1 : k === K.HOLD ? 0.8 : 0.45) : 0.06 + p.x * 0.74, tr = trunk(ph, L, s);
    const par = p.parent >= 0 ? tips[p.parent] : null;
    let baseL, dirL, bendL = [0, -1, 0], bend = 0, len, r0, r1, shape = 0, wave = 0, flat = 1;
    const ringC = Math.cos(p.ring || 0), ringS = Math.sin(p.ring || 0);
    let extra = null;
    // spread repeated copies along the attachment segment
    const spread = ((p.copy || 0) % 6) / 6 - 0.4;
    if (par) { baseL = par.tip; dirL = par.dir; }
    else if (radial) { baseL = [tr.x + 0.05 * L, ringC * tr.H, ringS * tr.W]; dirL = [0.6, ringC, ringS]; }
    else baseL = null;
    switch (k) {
      case K.LIMB: {
        len = L * (0.12 + 0.6 * q[0]); r0 = L * (0.012 + 0.03 * q[1]); r1 = r0 * 0.55; shape = q[5] > 0.5 ? 5 : 4;
        if (!baseL) baseL = [tr.x + spread * 0.12 * L, -0.55 * tr.H, side * 0.9 * tr.W];
        if (!par && !radial) dirL = q[5] > 0.5 ? [0.9, -0.15, side * 0.55] : [spread * 0.6, -0.55, side * 1.0];
        if (!par && radial) dirL = [-0.3, ringC, ringS];                      // tube feet point down the column
        if (side === 0 && !radial && !par) { dirL = [0, -1, 0]; shape = 1; r0 = Math.max(tr.W, L * 0.05); len = Math.max(tr.H * 0.6, L * 0.05); }   // muscular foot
        bendL = [0, -1, 0]; bend = shape === 4 ? 1.1 : 0.5;
        const step = walking ? Math.sin(gait + i * 1.7 + side * 1.57) : 0;
        dirL = [dirL[0] + 0.35 * step, dirL[1] + 0.12 * Math.max(0, step), dirL[2]];
        break;
      }
      case K.ANT: {
        len = L * (0.15 + 0.9 * q[0]); r0 = L * 0.007; r1 = L * 0.002; wave = 0.08; bend = -0.6;
        if (!baseL) baseL = [tr.x + 0.02 * L, 0.45 * tr.H, side * 0.4 * tr.W];
        if (!par) dirL = radial ? dirL : [1, 0.55, side * 0.6];
        bendL = [0, 1, 0];
        break;
      }
      case K.TENT: {
        len = L * (0.15 + 0.75 * q[0]); r0 = L * (0.01 + 0.02 * q[3]); r1 = r0 * 0.3; wave = 0.12; bend = 0.4;
        if (!baseL) baseL = [tr.x + spread * 0.1 * L, 0.6 * tr.H, side * 0.5 * tr.W];
        if (!par && !radial) dirL = [0.4, 0.9, side * 0.5];
        bendL = radial ? [0, ringC, ringS] : [0, 0, side || 1];
        break;
      }
      case K.SPINE: {
        // one spine gene stands for a field of spines: draw 5 per part, spread over the body surface
        len = L * (0.08 + 0.5 * q[0]); r0 = L * (0.006 + 0.01 * q[1]); r1 = r0 * 0.05;
        const Rt = radial ? Math.max(trunk(ph, L, 0.3).H, trunk(ph, L, 0.3).W, L * 0.25) : 0;
        const pts = [];
        for (let j = 0; j < 5; j++) {
          const h = (p.copy || 0) * 5 + j + i * 0.618, a = h * 2.39996;
          if (radial) {
            const u = 0.08 + 0.84 * ((h * 0.618034) % 1), rr = Rt * Math.sqrt(Math.sin(Math.PI * u)) * 0.97;
            const ca = Math.cos(a), sa = Math.sin(a), ax = 0.43 * L - u * 0.86 * L;
            const nx = (0.5 - u) * 1.2;
            pts.push([[ax, ca * rr, sa * rr], [nx, ca, sa]]);
          } else {
            const t2 = trunk(ph, L, 0.08 + ((h * 0.37) % 0.7)), ca = Math.abs(Math.cos(a)), sa = Math.sin(a);
            pts.push([[t2.x, ca * t2.H * 0.95, sa * t2.W * 0.95], [-0.3, ca, sa]]);
          }
        }
        baseL = pts[0][0]; dirL = pts[0][1]; extra = pts.slice(1);
        break;
      }
      case K.EYE: {
        len = L * (0.03 + 0.06 * q[0]); r0 = len * 0.5; r1 = r0; shape = 1;
        if (!baseL) baseL = [tr.x, tr.H, 0];
        if (!dirL) dirL = [0.3, 1, side * 0.3];
        break;
      }
      case K.SHELL: {
        if (radial) {                                                          // test (urchin) / theca: encloses the body
          len = L * 0.86; r0 = Math.max(trunk(ph, L, 0.3).H, trunk(ph, L, 0.3).W, L * 0.25); r1 = r0; shape = 1; flat = 1;
          baseL = [0.43 * L, 0, 0]; dirL = [-1, 0, 0]; bendL = [0, 1, 0];
        } else if (coiled) {                                                   // gastropod-like coiled shell
          len = L * (0.7 + 0.6 * q[0]); r0 = Math.max(tr.H, tr.W) * (1.1 + 0.6 * q[1]); r1 = r0 * 0.04; shape = 2; bend = 5.5 + 3 * q[2];
          baseL = [tr.x - 0.1 * L, tr.H * 0.6, 0]; dirL = [-0.6, 0.8, 0.15]; bendL = [0, 0, 1];
        } else {                                                               // carapace / plate over this segment
          len = L * (0.25 + 0.6 * q[0]); r0 = Math.max(tr.W, tr.H) * (1.05 + 0.25 * q[1]); r1 = r0; shape = 1; flat = 0.45 + 0.3 * q[1];
          baseL = [tr.x + len * 0.5, tr.H * 0.15, 0]; dirL = [-1, 0, 0]; bendL = [0, 1, 0];
        }
        break;
      }
      case K.HOLD: {
        len = L * (0.04 + 0.12 * q[1]); r0 = L * (0.05 + 0.15 * q[1]); r1 = r0 * 0.9; shape = 1; flat = 0.35;
        if (!baseL) baseL = radial ? [-0.42 * L, 0, 0] : [tr.x, -tr.H, 0];
        dirL = radial ? [-1, 0, 0] : [0, -1, 0];
        break;
      }
      case K.FILT: {
        len = L * (0.15 + 0.6 * q[0]); r0 = L * 0.01; r1 = L * (0.06 + 0.2 * q[0]); shape = 3; flat = 0.15; wave = 0.05;
        if (!baseL) baseL = [tr.x, 0.8 * tr.H, side * 0.3 * tr.W];
        if (!par && !radial) dirL = [0.2, 1, side * 0.35];
        break;
      }
      case K.GILL: {
        len = L * (0.06 + 0.2 * q[0]); r0 = L * 0.012; r1 = L * 0.004; wave = 0.1;
        if (!baseL) baseL = [tr.x, 0.5 * tr.H, side * 0.7 * tr.W];
        if (!par) dirL = [-0.3, 0.8, side * 0.6];
        break;
      }
      default: tips[i] = null; continue;
    }
    if (!dirL) dirL = [1, 0, 0];
    const dW = D3(dirL), bW = D3(bendL), bW0 = W3(baseL);
    // approximate tip (straight-chord) for children
    const dl = norm(dirL);
    tips[i] = { tip: [baseL[0] + dl[0] * len, baseL[1] + dl[1] * len, baseL[2] + dl[2] * len], dir: dirL };
    const hue = ((baseHue + (q[6] - 0.5) * 0.15 + 1) % 1) * 0.92 % 1;
    const col = k === K.EYE ? [0.03, 0.03, 0.04] : k === K.SHELL ? hsl((hue + 0.05) % 1, 0.35, 0.55) : hsl(hue, 0.3 + 0.35 * (ph.sat ?? 0.5), 0.28 + 0.27 * (ph.lum ?? 0.5));
    const o = n * W;
    I[o] = bW0[0]; I[o + 1] = bW0[1]; I[o + 2] = bW0[2]; I[o + 3] = len;
    I[o + 4] = dW[0]; I[o + 5] = dW[1]; I[o + 6] = dW[2]; I[o + 7] = r0;
    I[o + 8] = bW[0]; I[o + 9] = bW[1]; I[o + 10] = bW[2]; I[o + 11] = bend;
    I[o + 12] = r1; I[o + 13] = shape; I[o + 14] = (f.phase || 0) + i * 0.9; I[o + 15] = f.dead ? 0 : wave;
    I[o + 16] = col[0]; I[o + 17] = col[1]; I[o + 18] = col[2]; I[o + 19] = flat;
    n++;
    if (extra) for (const [bl, dl2] of extra) {
      if (n >= MAX_PARTS_INST) break;
      const o2 = n * W; I.copyWithin(o2, o, o + W);
      const b2 = W3(bl), d2 = D3(dl2);
      I[o2] = b2[0]; I[o2 + 1] = b2[1]; I[o2 + 2] = b2[2]; I[o2 + 4] = d2[0]; I[o2 + 5] = d2[1]; I[o2 + 6] = d2[2];
      n++;
    }
  }
  return n;
}

/** Is this animal drawn as a sessile colony (coral skeleton or sponge) instead of a trunk plus appendages? */
export function colonyKind(f) {
  const c = f.cap, b = f.body; if (!c || !b || !b.radial || !f.sessile) return 0;
  const shell = b.parts.find(p => p.k === K.SHELL);
  if (c.symb > 0.5 && shell && c.mineralFrac > 0.08 && shell.p[2] > 0.5) return shell.p[5] > 0.5 ? 1 : 2;   // 1 branching coral, 2 massive coral
  if (c.filter > 1.2 && b.parts.some(p => p.k === K.SPINE) && !shell) return 3;            // sponge: filter chambers + spicules, no tube
  return 0;
}

/** Procedural colony: geometry is a deterministic function of the genome (shell/filter parameters), size and id. */
export function packColony(I, n, f, kind, time) {
  const W = PART_W * 4, L = Math.max(0.01, f.L), ph = f.ph;
  let seed = (f.id * 2654435761) >>> 0; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const bl = f.bleach || 0;
  const tint = (rgb) => [rgb[0] + (0.93 - rgb[0]) * bl, rgb[1] + (0.92 - rgb[1]) * bl, rgb[2] + (0.88 - rgb[2]) * bl];
  // coral tissue colour: symbiont browns/greens mixed with host fluorescent pigments (hue gene)
  const hA = h => (h * 0.92) % 1;                    // same hue mapping as the fish shader (genetic hue spans red -> violet)
  // living coral tissue = golden-brown symbiont pigment (dominant) overlaid by host pigments (the morph colour);
  // host colour shows most at the growing tips where symbionts are sparse (Salih et al. 2000)
  const hue = hA(ph.hue ?? 0.3), sat = ph.sat ?? 0.5, lum = ph.lum ?? 0.5;
  const symb = [0.40, 0.31, 0.2], host = hsl(hue, 0.25 + 0.25 * sat, 0.3 + 0.2 * lum);
  const mixc = (a, b2, t) => [a[0] + (b2[0] - a[0]) * t, a[1] + (b2[1] - a[1]) * t, a[2] + (b2[2] - a[2]) * t];
  const col = tint(mixc(symb, host, 0.42));
  const tipC = tint(mixc(mixc(symb, host, 0.6), hsl(hA(ph.hue2 ?? hue), 0.35 + 0.25 * sat, 0.55 + 0.15 * lum), 0.45));
  const emit = (base, dir, len, r0, r1, shape, flat, c, bend = 0, bn = [1, 0, 0], wave = 0) => {
    if (n >= MAX_PARTS_INST) return;
    const o = n * W, d = norm(dir);
    I[o] = base[0]; I[o + 1] = base[1]; I[o + 2] = base[2]; I[o + 3] = len;
    I[o + 4] = d[0]; I[o + 5] = d[1]; I[o + 6] = d[2]; I[o + 7] = r0;
    I[o + 8] = bn[0]; I[o + 9] = bn[1]; I[o + 10] = bn[2]; I[o + 11] = bend;
    I[o + 12] = r1; I[o + 13] = shape; I[o + 14] = f.phase || 0; I[o + 15] = wave;
    I[o + 16] = c[0]; I[o + 17] = c[1]; I[o + 18] = c[2]; I[o + 19] = flat;
    n++;
  };
  const x = f.x, y = f.y - 0.004, z = f.z, H = L * 1.6;
  if (kind === 1) {                                   // branching (staghorn / table): recursive tree
    const shell = f.body.parts.find(p => p.k === K.SHELL).p, spread = 0.35 + 0.6 * (1 - shell[3]), thick = 0.035 + 0.04 * shell[1];
    const grow = (b, d, len, r, depth) => {
      d = norm(d);
      emit(b, d, len, r, r * 0.72, 7, 1, depth === 0 ? [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8] : depth === 3 ? tipC : col);
      if (depth >= 3 || n >= MAX_PARTS_INST - 4) return;
      const tip = [b[0] + d[0] * len * 0.97, b[1] + d[1] * len * 0.97, b[2] + d[2] * len * 0.97], k = 2 + (rnd() < 0.45 ? 1 : 0);
      for (let i = 0; i < k; i++) {
        const a = rnd() * 6.283, s2 = spread * (0.6 + 0.6 * rnd());
        const nd = norm([d[0] + Math.cos(a) * s2, d[1] + 0.15, d[2] + Math.sin(a) * s2]);
        grow(tip, nd, len * (0.62 + 0.2 * rnd()), r * 0.72, depth + 1);
      }
    };
    const trunks = 2 + Math.floor(rnd() * 3);
    for (let t = 0; t < trunks; t++) { const a = rnd() * 6.283; grow([x + Math.cos(a) * L * 0.1, y, z + Math.sin(a) * L * 0.1], [Math.cos(a) * spread * 0.6, 1, Math.sin(a) * spread * 0.6], H * 0.42, L * thick, 0); }
  } else if (kind === 2) {                            // massive (brain / boulder): a dome, half its height buried
    emit([x, y - H * 0.2, z], [0, 1, 0], H * 0.62, L * 0.5, L * 0.5, 6, 1, col);
  } else {                                            // sponge: a cluster of vases / tubes
    const sc = tint(hsl(hue, 0.28 + 0.25 * sat, 0.3 + 0.18 * lum));
    const k = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < k; i++) { const a = rnd() * 6.283, l = H * (0.5 + 0.5 * rnd()); emit([x + Math.cos(a) * L * 0.2, y, z + Math.sin(a) * L * 0.2], [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], l, L * 0.16, L * 0.3, 0, 1, sc); }
  }
  return n;
}

/**
 * Seaweeds drawn as solid parts (forms 2-4): every living blade of the shoot is one frond / branch system whose size
 * comes from the blade's grown length and the shoot's genes (width, branching, pigment, calcification, epiphytes).
 *   2 Caulerpa: runner (stolon) on the sand, upright feather fronds: rachis with paired pinnules
 *   3 Halimeda: short stalk, chains of flat calcified segments that fork
 *   4 Gracilaria: cylindrical, repeatedly branched axes with rounded tips, flexible
 */
export function packPlant(I, n, pl, time) {
  const g = pl.g; if (!g || pl.type < 2) return n;
  const W = PART_W * 4, ep = Math.min(1, pl.epi || 0);
  const base0 = plantColour(pl.type, g), foul = [0.4, 0.34, 0.22];
  const col = base0.map((v, i) => v + (foul[i] - v) * 0.5 * ep);
  let seed = (pl.id * 2654435761 + 7) >>> 0; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const emit = (b, d, len, r0, r1, shape, flat, c, wave = 0, bn = [1, 0, 0], bend = 0) => {
    if (n >= MAX_PARTS_INST) return;
    const o = n * W; d = norm(d);
    I[o] = b[0]; I[o + 1] = b[1]; I[o + 2] = b[2]; I[o + 3] = len;
    I[o + 4] = d[0]; I[o + 5] = d[1]; I[o + 6] = d[2]; I[o + 7] = r0;
    I[o + 8] = bn[0]; I[o + 9] = bn[1]; I[o + 10] = bn[2]; I[o + 11] = bend;
    I[o + 12] = r1; I[o + 13] = shape; I[o + 14] = pl.id * 0.77; I[o + 15] = wave;
    I[o + 16] = c[0]; I[o + 17] = c[1]; I[o + 18] = c[2]; I[o + 19] = flat;
    n++;
  };
  const add = (a, d, l) => [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l];
  const sway = Math.sin(time * 0.8 + pl.id) * 0.06;
  const y0 = pl.yb - 0.002;
  if (pl.type === 2) emit([pl.x - 0.05, y0 + 0.002, pl.z - 0.01], [1, 0, 0.25], 0.1, pl.width * 0.45, pl.width * 0.4, 0, 1, col.map(v => v * 0.85));   // runner
  for (let bi = 0; bi < pl.blades.length && n < MAX_PARTS_INST - 40; bi++) {
    const bl = pl.blades[bi], L = bl.len; if (L < 0.006) continue;
    const az = bl.twist, lean = bl.ang * 0.5 + sway;
    const b = [pl.x + Math.cos(az) * (pl.type === 2 ? 0.035 : 0.01), y0, pl.z + Math.sin(az) * 0.012];
    const d = norm([Math.sin(lean) + Math.cos(az) * 0.15, 1, Math.sin(az) * 0.2]);
    if (pl.type === 2) {                                  // Caulerpa frond
      const w = pl.width;                                 // pinnule length ~ 3 x width gene scale
      emit(b, d, L, w * 0.28, w * 0.18, 0, 1, col);
      const side = norm([d[2], 0, -d[0]].map((v, i) => v + [0.001, 0, 0][i]));
      const pairs = Math.max(3, Math.min(11, Math.round(L / (w * 2.2))));
      for (let k = 0; k < pairs; k++) {
        const t = 0.12 + 0.85 * (k + 0.5) / pairs, p = add(b, d, L * t), pl2 = w * (2.6 + 1.2 * g.branch) * (1 - 0.45 * t);
        for (const sgn of [-1, 1]) emit(p, add(d, side, sgn * 1.4), pl2, w * 0.16, w * 0.1, 0, 1, col);
      }
    } else if (pl.type === 3) {                           // Halimeda segment chains
      const seg = pl.width, cTip = col.map(v => Math.min(1, v * 1.15 + 0.03));
      emit(b, d, seg * 0.7, seg * 0.12, seg * 0.1, 0, 1, col.map(v => v * 0.8));          // stalk
      let budget = Math.max(1, Math.min(18, Math.round(L / seg * 1.2)));
      const chain = (p, dir, left, depth) => {
        let h = dir;
        for (let k = 0; k < left && budget > 0 && n < MAX_PARTS_INST; k++) {
          budget--;
          const face = norm([Math.cos(az + k), 0.15, Math.sin(az + k)]);
          emit(p, h, seg * 0.78, seg * 0.55, seg * 0.55, 1, 0.28, k === left - 1 ? cTip : col, 0, face);
          p = add(p, h, seg * 0.72);
          if (k % 3 === 2 && depth < 3 && rnd() < g.branch) {
            const sp = 0.35 + 0.3 * rnd(), q = norm([h[0] + Math.cos(az) * sp, h[1], h[2] + Math.sin(az) * sp]);
            chain(p, q, Math.ceil((left - k - 1) * 0.7), depth + 1);
            h = norm([h[0] - Math.cos(az) * sp, h[1], h[2] - Math.sin(az) * sp]);
          }
          h = norm([h[0] + (rnd() - 0.5) * 0.25, h[1] + 0.05, h[2] + (rnd() - 0.5) * 0.25]);
        }
      };
      chain(add(b, d, seg * 0.6), d, budget, 0);
    } else {                                              // Gracilaria branched axes
      const r = pl.width * 0.45, maxD = 1 + Math.round(2 * g.branch);
      const grow = (p, dir, len, rr, depth) => {
        emit(p, dir, len, rr, rr * 0.8, 7, 1, depth === 0 ? col.map(v => v * 0.9) : col, 0.05 + 0.05 * g.curl);
        if (depth >= maxD || n >= MAX_PARTS_INST - 4) return;
        const k = 2 + (rnd() < g.branch * 0.5 ? 1 : 0);
        for (let i = 0; i < k; i++) {
          const t = 0.45 + 0.5 * rnd(), a = rnd() * 6.283, sp = 0.5 + 0.4 * rnd();
          grow(add(p, dir, len * t), norm([dir[0] + Math.cos(a) * sp, dir[1] + 0.2, dir[2] + Math.sin(a) * sp]), len * (0.45 + 0.2 * rnd()), rr * 0.8, depth + 1);
        }
      };
      grow(b, d, L * 0.6, r, 0);
    }
  }
  return n;
}
