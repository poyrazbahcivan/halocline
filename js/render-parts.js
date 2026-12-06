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
import { ROLE, O } from './evo/morph.js';
import { plantColour } from './flora.js';

export const PART_W = 5, PART_ROW = 64, MAX_PARTS_INST = 16000;   // texture: PART_ROW instances per row

export const VS_PART = (COMMON) => COMMON + `
layout(location=0) in vec2 aT;          // s along (0..1), theta around
uniform sampler2D uPart;
out vec3 vP; out vec3 vN; out vec3 vC; out float vS; out float vTh; out float vPh; flat out int vShape;
vec4 F(int k){ return texelFetch(uPart, ivec2(k + 5 * (gl_InstanceID % 64), gl_InstanceID / 64), 0); }
// continuous mushroom cap / mat patch: a lens whose rim is folded into smooth low-frequency waves (radius and height)
vec3 capP(float s, float th, vec3 base, vec3 dir, vec3 N1, vec3 B, float len, float r0, float fl, float ph, float fa){
  float q = sqrt(max(0.0, sin(3.14159 * s)));
  float fold = 0.42 * sin(2.0 * th + ph) + 0.33 * sin(3.0 * th + ph * 1.7) + 0.12 * sin(5.0 * th + ph * 2.9);
  float r = r0 * q * (1.0 + fa * 0.9 * fold * q * q);
  float lift = fa * r0 * 0.8 * (0.5 * sin(3.0 * th + ph * 2.3) + 0.3 * sin(2.0 * th + ph * 0.7) + 0.15 * sin(5.0 * th + ph * 1.3)) * q * q * q;
  return base + dir * (s * len + lift) + N1 * cos(th) * r * fl + B * sin(th) * r;
}
void main(){
  vec4 t0 = F(0), t1 = F(1), t2 = F(2), t3 = F(3), t4 = F(4);
  vec3 base = t0.xyz; float len = t0.w;
  vec3 dir = normalize(t1.xyz); float r0 = t1.w;
  vec3 bn = t2.xyz; float bend = t2.w;
  float r1 = t3.x; int shape = int(t3.y + 0.5); float ph = t3.z, wa = t3.w;
  float s = aT.x, th = aT.y;
  // fin membrane (shape 16, fork encoded as 16 + 0.4 fork): the trailing edge is notched toward the middle
  bn = normalize(bn - dir * dot(bn, dir) + vec3(1e-4, 0.0, 0.0));
  float a = bend * s;
  vec3 cl = abs(bend) < 1e-3 ? dir * s * len : len * (dir * sin(a) / bend + bn * (1.0 - cos(a)) / bend);
  vec3 T = normalize(dir * cos(a) + bn * sin(a));
  vec3 N1 = normalize(-dir * sin(a) + bn * cos(a));
  vec3 B = normalize(cross(T, N1));
  // radius profile
  float r;
  if (shape == 1 || shape == 12 || shape == 13 || shape == 14 || shape == 15) r = r0 * sqrt(max(0.0, sin(3.14159 * s)));
  else if (shape == 10) r = r0 * sqrt(max(0.0, sin(3.14159 * (0.12 + 0.88 * s)))) * 1.02;   // valve: broad straight hinge edge, rounded margin
  else if (shape == 2) r = mix(r0, r1, pow(s, 0.8)) * (0.92 + 0.08 * sin(s * 40.0));
  else if (shape == 3) r = mix(r0, r1, sqrt(s)) * (1.0 - pow(s, 6.0));
  else if (shape == 4) r = mix(r0, r1, s) * (1.0 + 0.35 * pow(abs(sin(s * 9.42)), 8.0));
  else if (shape == 6) r = r0 * sqrt(max(0.0, sin(3.14159 * s)));
  else if (shape == 7) r = mix(r0, r1, s) * (s > 0.9 ? sqrt(max(0.0, 1.0 - pow((s - 0.9) / 0.1, 2.0))) : 1.0);
  else if (shape == 16) r = mix(r0, r1, s) * (s > 0.7 ? sqrt(max(0.0, 1.0 - pow((s - 0.7) / 0.3, 2.0))) : 1.0);   // fin: rounded distal edge
  else if (shape == 17) {                // tail blade, s tip to tip: root chord r0 at the axis, r1 at the lobe tips, forked trailing edge
    float q = abs(2.0 * s - 1.0), fk = clamp((t3.y - 17.0) / 0.4, 0.0, 1.0);
    r = mix(r0, r1, q) * sqrt(max(0.0, 1.0 - pow(q, 6.0)));
    if (sin(th) > 0.0) r *= 1.0 - fk * 0.8 * pow(1.0 - q, 1.4);
  }
  else if (shape == 5) r = mix(r0, r1, s) + r0 * 1.6 * sqrt(max(0.0, 1.0 - pow((s - 0.78) / 0.22, 2.0))) * step(0.56, s);
  else r = mix(r0, r1, s) * (s > 0.85 ? sqrt(max(0.0, 1.0 - pow((s - 0.85) / 0.15, 2.0))) : 1.0);
  float fl = t4.w;
  // motion: travelling wave (tentacles, antennae, fans) or stepping (legs)
  float w = shape == 14 ? 0.0 : wa * len * s * sin(uTime * 2.2 + ph - 5.0 * s);
  if (shape == 16) cl += N1 * (wa * len * s * s * sin(uTime * 6.0 + ph - 2.5 * s));   // fin beats out of its plane
  else if (shape == 17) cl += N1 * (wa * len * (sin(th) > 0.0 ? 1.0 : 0.3) * sin(uTime * 6.0 + ph));
  else cl += B * w + N1 * (0.5 * w);
  float tk = shape == 10 ? smoothstep(0.0, 0.1, s) : 1.0;   // valve closes to a line at the hinge
  vec3 off = N1 * cos(th) * r * fl * tk + B * sin(th) * r;
  vec3 wp = base + cl + off;
  vP = wp; vN = normalize(N1 * cos(th) / max(fl, 0.05) + B * sin(th));
  if (shape == 1 || shape == 6 || shape == 10 || shape == 12 || shape == 13 || shape == 15 || r < 1e-5) vN = normalize(off + T * 1e-4);
  if (shape == 14) {
    float s0 = clamp(s, 0.03, 0.97);
    vec3 P0 = capP(s0, th, base, dir, N1, B, len, r0, fl, ph, wa);
    wp = capP(s, th, base, dir, N1, B, len, r0, fl, ph, wa);
    vec3 a1 = capP(s0 + 0.02, th, base, dir, N1, B, len, r0, fl, ph, wa) - P0, a2 = capP(s0, th + 0.06, base, dir, N1, B, len, r0, fl, ph, wa) - P0;
    vN = normalize(cross(a1, a2) + T * 1e-6);
  }
  vC = t4.rgb; vS = s; vTh = th; vPh = ph; vShape = shape;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const FS_PART = (COMMON) => COMMON + `
in vec3 vP; in vec3 vN; in vec3 vC; in float vS; in float vTh; in float vPh; flat in int vShape;
out vec4 o;
void main(){
  vec3 n = normalize(vN); if (dot(n, uCam - vP) < 0.0) n = -n;
  vec3 c = vC;
  if (vShape == 16) c *= 0.78 + 0.22 * smoothstep(0.3, 0.5, abs(fract(sin(vTh) * 7.0) - 0.5)) * (0.6 + 0.4 * vS);   // fin rays from base to edge
  if (vShape == 17) c *= 0.78 + 0.22 * smoothstep(0.3, 0.5, abs(fract(vS * 16.0) - 0.5));                              // tail rays fan across the span
  if (vShape == 2) c *= 0.82 + 0.18 * smoothstep(0.3, 0.7, fract(vS * 14.0));                 // growth lines
  if (vShape == 4) c *= 0.85 + 0.15 * smoothstep(0.4, 0.6, abs(fract(vS * 3.0) - 0.5) * 2.0); // joints
  if (vShape == 3) c *= 0.8 + 0.25 * smoothstep(0.2, 0.5, abs(fract(atan(vP.y, vP.x) * 30.0) - 0.5));
  if (vShape == 6) { float m = abs(sin(fbm3(vP.xz * 110.0 + vP.y * 60.0) * 16.0)); c *= 0.62 + 0.45 * smoothstep(0.15, 0.55, m); }          // brain-coral meanders
  if (vShape == 7) { float pp = smoothstep(0.55, 0.75, vnoise(vP.xy * 900.0 + vP.z * 313.0)); c = mix(c, c * 1.2 + 0.02, pp * 0.5); c = mix(c, vec3(0.92, 0.9, 0.85) * c / max(max(c.r, c.g), 0.2), smoothstep(0.85, 1.0, vS) * 0.5); }   // polyps, pale growing tips
  if (vShape == 8 || vShape == 13 || vShape == 14) { float d1 = vnoise(vP.xy * 1100.0 + vP.z * 521.0); c *= 0.8 + 0.3 * smoothstep(0.35, 0.7, d1); c = mix(c, c * 0.55, smoothstep(0.7, 0.85, vnoise(vP.zy * 1500.0 + vP.x * 777.0)) * 0.7); }   // soft tissue studded with tiny retractile polyps (pale rim, dark pore)
  if (vShape == 10) { float rg = vS * 9.0 + 2.2 * sin(vTh) * sin(vTh) + 0.5 * vnoise(vP.xz * 220.0 + vP.y * 150.0); float band = smoothstep(0.62, 0.92, abs(fract(rg) - 0.5) * 2.0); c = mix(c, c * 1.6 + vec3(0.04, 0.03, 0.02), band * 0.55); c *= 0.85 + 0.3 * vnoise(vP.xy * 300.0 + vP.z * 170.0); }   // dark purple-brown periostracum with paler concentric growth bands
  if (vShape == 15) { float rho = sqrt(max(0.0, sin(3.14159 * vS))); float tn = smoothstep(0.2, 0.8, abs(cos(vTh * vPh * 0.5))); c = mix(c, c * 1.35 + 0.03, smoothstep(0.45, 0.9, rho) * tn * 0.6); c = mix(c, vec3(0.05, 0.04, 0.03), 1.0 - smoothstep(0.1, 0.28, rho)); }   // oral disc: dark mouth, ring of short tentacles
  if (vShape == 12) { c *= 0.96 + 0.04 * smoothstep(0.3, 0.7, abs(fract(vS * 9.0 + vP.x * 90.0) - 0.5) * 2.0); c *= 0.92 + 0.16 * vnoise(vP.xz * 420.0 + vP.y * 90.0); }   // tunic: faint longitudinal ridges and warts
  vec3 col = shade(vP, n, c, (vShape == 1 || vShape == 12 || vShape == 15) ? 0.25 : vShape == 10 ? 0.4 : 0.55, 1.0);
  if (vShape == 3 || vShape == 0 || vShape == 12) col += c * downwell(vP) * (vShape == 12 ? 0.2 : 0.12);                             // translucent soft tissue
  if (vShape == 6 || vShape == 7) col += c * downwell(vP).b * 0.08;                            // faint fluorescence (host GFP-like proteins)
  if (vShape == 16 || vShape == 17) col += c * downwell(vP) * 0.18;                                                  // light through the fin membrane
  o = vec4(col, 1.0);
}`;

export function partTemplate() {
  const T = [], idx = [], NS = 12, NT = 18;
  for (let i = 0; i <= NS; i++) for (let k = 0; k <= NT; k++) T.push(i / NS, k / NT * Math.PI * 2);
  for (let i = 0; i < NS; i++) for (let k = 0; k < NT; k++) { const a = i * (NT + 1) + k; idx.push(a, a + NT + 1, a + 1, a + 1, a + NT + 1, a + NT + 2); }
  return { T: new Float32Array(T), idx: new Uint16Array(idx) };
}

const hsl = (h, s, l) => { const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
const norm = v => { const m = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / m, v[1] / m, v[2] / m]; };

/** Body-frame trunk outline the fish shader uses, for attaching parts to the surface. s is the shader's body
 *  coordinate (0 snout .. 0.84 tail end). Organ bodies use their segment profile (P1 S2, organism.trunkProfile). */
let curProf = null;
const PROF_N = 16;
function trunk(ph, L, s) {
  if (curProf) {
    const x = Math.min(1, Math.max(0, s / 0.84)) * (PROF_N - 1), i = Math.min(PROF_N - 2, Math.floor(x)), t = x - i;
    return { x: (0.42 - s) * L, H: L * (curProf[i] * (1 - t) + curProf[i + 1] * t), W: L * (curProf[PROF_N + i] * (1 - t) + curProf[PROF_N + i + 1] * t) };
  }
  const dp = ph.depthPos ?? 0.3, ped = ph.peduncle ?? 0.3;
  const pr = s < dp ? Math.pow(Math.sin(1.5708 * Math.min(1, s / dp)), 0.6) : 1 + (ped - 1) * Math.min(1, (s - dp) / Math.max(0.05, 0.8 - dp));
  return { x: (0.42 - s) * L, H: 0.5 * ph.depthR * L * pr, W: 0.5 * ph.widthR * L * pr };
}

/**
 * Fill instance array I (offset n instances) with the parts of animal f, posed at pos/yaw/pitch/roll.
 * Returns new n. Pure CPU geometry; called once per frame per animal that has a grown body (f.body).
 */
export function packParts(I, n, f, pos, yaw, pitch, roll, time, amp = 0, turn = 0) {
  const body = f.body; if (!body || !body.parts.length) return n;
  curProf = body.prof || null;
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
  // body wave of the fish shader (same carangiform envelope and phase), so organs ride the bending trunk
  const ph0 = f.phase || 0, live = f.dead ? 0 : 1;
  const lat = u => live * (amp * L * (0.02 + 0.98 * smooth01((u - 0.15) / 0.85) * u) * Math.sin(2 * Math.PI * (u / 0.95) - ph0) + turn * 0.12 * L * u * u);
  const ctx = { ph, L, W, W3, D3, radial, coiled, walking, gait, lat, nSeg: body.nSeg || 1 };
  for (let i = 0; i < body.parts.length; i++) {
    if (n >= MAX_PARTS_INST) break;
    const p = body.parts[i], q = p.p, k = p.k, side = p.side || 0;
    if (k === -1) { n = packOrgan(I, n, f, p, i, tips, ctx); continue; }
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
  curProf = null;
  return n;
}
const smooth01 = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/**
 * Generic organ (master plan P1): drawn from its compiled recipe (js/evo/morph.js) only. Organs the trunk shader
 * already draws on bilateral bodies (propulsive blades as fins, the mouth lever as the gape, head eyes, covered gills)
 * are skipped, exactly as the old per-kind rules did, but identified by function.
 */
function packOrgan(I, n, f, p, i, tips, cx) {
  const o = p.o, roles = o[O.ROLES], side = p.side || 0, { ph, L, W, W3, D3, radial, coiled } = cx;
  const prof = !!curProf, fin = prof && !radial && (roles & ROLE.BLADE) && !(roles & (ROLE.PLATE | ROLE.FILTER));
  // organ bodies with a segment trunk: root organs sit where their genes put them (segment + position along it);
  // fins are drawn from their own genes (shape 16) instead of the shader's fixed fins
  const uOf = () => prof ? 0.84 * Math.min(1, Math.max(0, p.x + (o[O.POS] - 0.5) / cx.nSeg)) : 0.06 + p.x * 0.74;
  if (!radial && ((!fin && (roles & ROLE.BLADE)) || (roles & ROLE.MOUTH) || ((roles & ROLE.EYE) && p.parent < 0) || ((roles & ROLE.GILL) && o[O.ELEV] < 0.5))) { tips[i] = null; return n; }
  const par = p.parent >= 0 ? tips[p.parent] : null;
  const ringC = Math.cos(p.ring || 0), ringS = Math.sin(p.ring || 0), spread = ((p.copy || 0) % 6) / 6 - 0.4;
  let len = L * o[O.LEN], r0 = L * Math.max(0.004, o[O.R0]), r1 = L * Math.max(0.0015, o[O.RT]), flat = 1 - 0.85 * o[O.FLAT];
  let shape = 0, wave = o[O.SOFT] > 0.6 && o[O.LEN] > 0.08 ? 0.1 : 0, bend = o[O.CURV], bendL = [0, 1, 0], extra = null;
  const elev = o[O.ELEV], az = o[O.AZ], fwdC = 2 * o[O.FWD] - 1;
  let baseL, dirL, foot = false;
  if (par) {
    baseL = par.tip; const ph2 = az * Math.PI;
    dirL = norm([par.dir[0] + 0.6 * fwdC, par.dir[1] + 0.6 * Math.cos(ph2), par.dir[2] + 0.6 * side * Math.sin(ph2)]);
  } else if (radial) {
    const crown = elev > 0.5, basal = az > 0.8 && elev < 0.2, tr = trunk(ph, L, crown ? 0.1 : basal ? 0.8 : 0.45);
    if (basal) { baseL = [-0.42 * L, 0, 0]; dirL = [-1, 0, 0]; }
    else { baseL = [tr.x + 0.05 * L, ringC * tr.H, ringS * tr.W]; dirL = [0.2 + elev, ringC, ringS]; bendL = [0, ringC, ringS]; }
  } else {
    const u = uOf(), tr = trunk(ph, L, u), phi = az * Math.PI, nrm = [0, Math.cos(phi), side * Math.sin(phi)];
    baseL = [tr.x + (prof ? 0 : spread * 0.1 * L), Math.cos(phi) * tr.H * 0.95, side * Math.sin(phi) * tr.W * 0.95];
    const k = 1 - Math.abs(fwdC) * 0.8;
    dirL = fin ? [fwdC, nrm[1] * (k + 0.5 * elev), nrm[2] * (k + 0.5 * elev)] : [fwdC, nrm[1] * k + 0.5 * elev, nrm[2] * k];
    if (prof) {                                   // ride the body wave: offset and rotate with the local backbone
      const z0 = cx.lat(u), dz = (cx.lat(u + 0.01) - cx.lat(u - 0.01)) / (0.02 * L);
      baseL[2] += z0; dirL = [dirL[0], dirL[1], dirL[2] - dirL[0] * dz];
    }
    if (side === 0 && az > 0.8 && o[O.SOFT] > 0.3 && !(roles & ROLE.ANCHOR) && o[O.FLAT] < 0.5) foot = true;   // unpaired ventral muscular organ: crawling foot
  }
  // form from geometry and tissue
  if (fin) {
    // fin membrane (master plan A2): chord half-width a = r(1 + 2 flat), thickness b = r(1 - 0.9 flat); its plane holds
    // the fin's direction and the body axis (dorsal, anal, pectoral fins), or, for a fin pointing along the body (a
    // tail fin), the body-surface tangent at its base: a laterally attached tail blade stands vertical (fish), a
    // dorsally or ventrally attached one lies flat (fluke). Posterior fins of high aspect ratio get a forked trailing
    // edge (same reading as biomech2: fork = (AR - 0.3) / 3).
    const F = o[O.FLAT], dl0 = norm(dirL), phi = az * Math.PI;
    let ch = [1 - dl0[0] * dl0[0], -dl0[0] * dl0[1], -dl0[0] * dl0[2]];
    if (Math.hypot(ch[0], ch[1], ch[2]) < 0.3) { ch = [0, -Math.sin(phi), side * Math.cos(phi)]; if (Math.hypot(ch[1], ch[2]) < 0.3) ch = [0, 0, 1]; }
    ch = norm(ch);
    bendL = [ch[1] * dl0[2] - ch[2] * dl0[1], ch[2] * dl0[0] - ch[0] * dl0[2], ch[0] * dl0[1] - ch[1] * dl0[0]];
    r0 = L * Math.max(0.002, o[O.R0]) * (1 + 2 * F); r1 = L * Math.max(0.002, o[O.RT]) * (1 + 2 * F);
    flat = Math.max(0.04, (1 - 0.9 * F) / (1 + 2 * F));
    shape = 16; wave = 0.12; bend = o[O.CURV];
    if (fwdC < -0.8 && !par && side === 0) {
      // tail blade: biomech2 reads a blade's length as its span across the flow (AR = len^2 / Ap; Webb 1984), so a
      // blade carried straight back at the tail stands ACROSS the flow, centred on the axis: span = len along the
      // surface tangent, chord = 2a along the body; high aspect ratio -> tall lunate tail with a forked trailing edge
      // (fork = (AR - 0.3) / 3, as in biomech2), low -> short rounded tail. Shape 17 + 0.4 fork; s runs tip to tip.
      const AR = o[O.LEN] / Math.max(1e-4, (o[O.R0] + o[O.RT]) * (1 + 2 * F)), fork = Math.min(1, Math.max(0, (AR - 0.3) / 3));
      const sp = ch, back = norm([dl0[0], dl0[1], dl0[2]]);
      baseL = [baseL[0] + back[0] * r0 * 0.9 - sp[0] * len / 2, baseL[1] + back[1] * r0 * 0.9 - sp[1] * len / 2, baseL[2] + back[2] * r0 * 0.9 - sp[2] * len / 2];
      dirL = sp; bendL = [back[1] * sp[2] - back[2] * sp[1], back[2] * sp[0] - back[0] * sp[2], back[0] * sp[1] - back[1] * sp[0]];
      shape = 17 + 0.4 * fork; bend = 0; wave = 0.05;
    }
  }
  else if (foot) { const tr = trunk(ph, L, 0.06 + p.x * 0.74); dirL = [0, -1, 0]; shape = 1; r0 = Math.max(tr.W, L * 0.05); r1 = r0; len = Math.max(tr.H * 0.6, L * 0.05); wave = 0; }
  else if (roles & ROLE.EYE) { shape = 1; r0 = Math.max(r1, L * 0.012); r1 = r0; len = Math.max(len, r0 * 1.6); wave = 0; }
  else if (roles & ROLE.PLATE) {
    if (radial && o[O.LEN] > 0.3) { len = L * 0.86; r0 = Math.max(trunk(ph, L, 0.3).H, trunk(ph, L, 0.3).W, L * 0.25); r1 = r0; shape = 1; flat = 1; baseL = [0.43 * L, 0, 0]; dirL = [-1, 0, 0]; bendL = [0, 1, 0]; bend = 0; }
    else if (coiled) { const tr = trunk(ph, L, 0.5); len = L * (0.7 + o[O.LEN]); r0 = Math.max(tr.H, tr.W) * (1.1 + 20 * Math.max(0, o[O.R0] - 0.009)); r1 = r0 * 0.04; shape = 2; bend = 5.5 + 3 * o[O.MIN]; baseL = [tr.x - 0.1 * L, tr.H * 0.6, 0]; dirL = [-0.6, 0.8, 0.15]; bendL = [0, 0, 1]; }
    else { const tr = trunk(ph, L, 0.06 + p.x * 0.74); r0 = Math.max(tr.W, tr.H) * (1.05 + 3 * o[O.R0]); r1 = r0; shape = 1; flat = 0.45 + 6 * o[O.R0]; baseL = [tr.x + len * 0.5, tr.H * 0.15, 0]; dirL = [-1, 0, 0]; bendL = [0, 1, 0]; bend = 0; }
    wave = 0;
  }
  else if (roles & ROLE.FLOAT) { shape = 1; r0 = r1 = Math.max(r0, L * o[O.LEN] * 0.35 * o[O.HOLLOW]); flat = 1; wave = 0.02; }
  else if (roles & ROLE.CHAMBER) { shape = 3; r1 = Math.max(r1, len * 0.45); flat = 1; wave = 0; }
  else if (roles & ROLE.ANCHOR) { shape = 1; flat = 0.35; r0 = Math.max(r0, len * 0.8); r1 = r0 * 0.9; wave = 0; }
  else if (roles & ROLE.SPINE) spineField();
  else if (o[O.JOINTS] >= 1) { shape = o[O.SWELL] > 0.3 && o[O.MINT] > 0.4 ? 5 : 4; wave = 0; bendL = [0, -1, 0]; bend = bend || (shape === 4 ? 1.1 : 0.5);
    if (shape === 5 && !par && !radial) dirL = [0.9, -0.15, side * 0.55];     // grasping levers are carried forward
    if (roles & ROLE.LEG && cx.walking) { const step = Math.sin(cx.gait + i * 1.7 + side * 1.57); dirL = [dirL[0] + 0.35 * step, dirL[1] + 0.12 * Math.max(0, step), dirL[2]]; } }
  else if ((roles & ROLE.FILTER) && o[O.FLAT] > 0.6) { shape = 3; r1 = Math.max(r1, len * 0.35); flat = 0.15; wave = 0.05; }
  function spineField() {                  // one spine gene stands for a field of spines: 5 per part over the surface
    const Rt = radial ? Math.max(trunk(ph, L, 0.3).H, trunk(ph, L, 0.3).W, L * 0.25) : 0, pts = [];
    for (let j = 0; j < 5; j++) {
      const h = (p.copy || 0) * 5 + j + i * 0.618, a = h * 2.39996;
      if (radial) { const u = 0.08 + 0.84 * ((h * 0.618034) % 1), rr = Rt * Math.sqrt(Math.sin(Math.PI * u)) * 0.97, ca = Math.cos(a), sa = Math.sin(a); pts.push([[0.43 * L - u * 0.86 * L, ca * rr, sa * rr], [(0.5 - u) * 1.2, ca, sa]]); }
      else { const t2 = trunk(ph, L, 0.08 + ((h * 0.37) % 0.7)), ca = Math.abs(Math.cos(a)), sa = Math.sin(a); pts.push([[t2.x, ca * t2.H * 0.95, sa * t2.W * 0.95], [-0.3, ca, sa]]); }
    }
    baseL = pts[0][0]; dirL = pts[0][1]; extra = pts.slice(1); wave = 0;
  }
  const dl = norm(dirL);
  tips[i] = { tip: [baseL[0] + dl[0] * len, baseL[1] + dl[1] * len, baseL[2] + dl[2] * len], dir: dl };
  const col = (roles & ROLE.EYE) ? [o[O.C1], o[O.C1 + 1], o[O.C1 + 2]] : [0.45 * o[O.C0] + 0.55 * o[O.C1], 0.45 * o[O.C0 + 1] + 0.55 * o[O.C1 + 1], 0.45 * o[O.C0 + 2] + 0.55 * o[O.C1 + 2]];
  const put = (b, d, ln, ra, rb) => {
    if (n >= MAX_PARTS_INST) return;
    const dW = D3(d), bW = D3(bendL), bW0 = W3(b), q = n * W;
    I[q] = bW0[0]; I[q + 1] = bW0[1]; I[q + 2] = bW0[2]; I[q + 3] = ln;
    I[q + 4] = dW[0]; I[q + 5] = dW[1]; I[q + 6] = dW[2]; I[q + 7] = ra;
    I[q + 8] = bW[0]; I[q + 9] = bW[1]; I[q + 10] = bW[2]; I[q + 11] = bend;
    I[q + 12] = rb; I[q + 13] = shape; I[q + 14] = (f.phase || 0) + i * 0.9; I[q + 15] = f.dead ? 0 : wave;
    I[q + 16] = col[0]; I[q + 17] = col[1]; I[q + 18] = col[2]; I[q + 19] = flat;
    n++;
  };
  put(baseL, dirL, len, r0, r1);
  if (extra) for (const [b2, d2] of extra) put(b2, d2, len, r0, r1);
  // tip branches (one rendered level): copies at 0.6x splayed by the branch angle around the organ axis
  const nb = o[O.BRANCH] | 0;
  if (nb > 0 && !extra) {
    const t = tips[i].tip, ax = dl, perp = norm(Math.abs(ax[1]) < 0.9 ? [ax[2], 0, -ax[0]] : [0, ax[2], -ax[1]]), perp2 = [ax[1] * perp[2] - ax[2] * perp[1], ax[2] * perp[0] - ax[0] * perp[2], ax[0] * perp[1] - ax[1] * perp[0]];
    const sa = Math.sin(o[O.BANG]), ca = Math.cos(o[O.BANG]);
    for (let j = 0; j < nb; j++) {
      const th = (j / nb) * Math.PI * 2 + i * 0.7, c1 = Math.cos(th), s1 = Math.sin(th);
      put(t, [ax[0] * ca + sa * (perp[0] * c1 + perp2[0] * s1), ax[1] * ca + sa * (perp[1] * c1 + perp2[1] * s1), ax[2] * ca + sa * (perp[2] * c1 + perp2[2] * s1)], len * 0.6, r1 * 0.8 + r0 * 0.1, r1 * 0.5);
    }
  }
  return n;
}

/**
 * Parts grouped by function, for colony classification and the rail's animal groups. Module bodies group by kind;
 * organ bodies by functional role (js/evo/morph.js). TRANSITIONAL (master plan P1 S3): for organ parts the few
 * numbers the colony templates read are derived from the recipe (fan area/mesh, shell coverage/thickness/mineral/
 * ornament); colony growth genes replace this and the templates.
 */
export function partsByRole(b) {
  const g = { fin: [], limb: [], shell: [], filt: [], tent: [], spine: [], ant: [], gill: [], hold: [] };
  const c01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  for (const p of b.parts) {
    if (p.k !== -1) { const key = { [K.FIN]: 'fin', [K.LIMB]: 'limb', [K.SHELL]: 'shell', [K.FILT]: 'filt', [K.TENT]: 'tent', [K.SPINE]: 'spine', [K.ANT]: 'ant', [K.GILL]: 'gill', [K.HOLD]: 'hold' }[p.k]; if (key) g[key].push(p); continue; }
    const o = p.o, r = o[O.ROLES];
    if (r & ROLE.BLADE) g.fin.push(p);
    if (r & ROLE.LEG) g.limb.push(p);
    if (r & ROLE.PLATE) g.shell.push({ ...p, p: [c01((o[O.LEN] - 0.01) / 0.6), c01(o[O.R0] / 0.03 - 0.3), c01(o[O.MIN] * 1.4 / 0.6 - 0.4), 0.5, 0, c01(o[O.SWELL] / 0.4)] });
    if ((r & ROLE.FILTER) && !(r & ROLE.TENTACLE) && !(r & ROLE.GILL)) g.filt.push({ ...p, p: [c01(o[O.LEN] / 0.3 - 0.2), c01(o[O.BANG] / (Math.PI / 2))] });
    if (r & ROLE.TENTACLE) g.tent.push(p);
    if (r & ROLE.SPINE) g.spine.push(p);
    if (r & ROLE.FEELER) g.ant.push(p);
    if (r & ROLE.GILL) g.gill.push(p);
    if (r & ROLE.ANCHOR) g.hold.push(p);
  }
  return g;
}

/**
 * Is this animal drawn as a sessile colony / sessile form instead of a trunk plus appendages? Everything is read from
 * the grown body and its capabilities, never from a species name, so evolved variants land in the right class:
 *   1 branching coral, 2 massive coral   mineral skeleton (calcified SHELL, symbionts)
 *   4 soft coral                          symbiotic colony of many weakly stinging polyps, no mineral, not flattened
 *   5 zoanthid                            the same but flattened into a broad low mat
 *   3 sponge                              strong filtering, spicules, no gill basket, no polyp crown
 *   6 ascidian                            soft sac with a gill basket (GILL) and a few siphon tubes (FILT), no shell
 *   7 bivalve                             enveloping calcified SHELL (two valves) with a few filtering gills, no tentacle crown
 */
export function colonyKind(f) {
  const c = f.cap, b = f.body; if (!c || !b || !b.radial || !f.sessile) return 0;
  const R = partsByRole(b), tent = R.tent.length, filt = R.filt.length, gill = R.gill.length, spine = R.spine.length, shell = R.shell[0] || null;
  if (c.symb > 0.5 && shell && c.mineralFrac > 0.08 && shell.p[2] > 0.5) return shell.p[5] > 0.5 ? 1 : 2;   // stony coral
  if (c.symb > 0.5 && !shell && tent >= 6 && c.mineralFrac < 0.08 && c.sting < 0.4) {                      // many small polyps, soft
    const ph = f.ph || {};
    return (ph.widthR || 0.8) / Math.max(0.1, ph.depthR || 0.5) > 1.9 ? 5 : 4;
  }
  if (!shell && gill && filt >= 1 && filt <= 4 && tent < 6) return 6;
  if (shell && shell.p[0] > 0.8 && filt >= 1 && filt <= 4 && tent < 6) return 7;
  if (c.filter > 1.2 && spine && !shell && !gill && tent < 6) return 3;
  return 0;
}

const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lin = (...t) => { const r = [0, 0, 0]; for (const [k, v] of t) { r[0] += k * v[0]; r[1] += k * v[1]; r[2] += k * v[2]; } return r; };

/**
 * Soft sessile forms. Every dimension is read from the body's parts (counts and parameter vectors of TENT, FILT, GILL,
 * SHELL, HOLD, SPINE) and the colour from the pigment genes, desaturated to natural reef tones.
 *   4 soft coral (leather coral): fleshy stalk, wide folded capitulum covered in tiny retractile polyps, no skeleton
 *   5 zoanthid: a mat with a carpet of short column polyps, each an oral disc with a ring of short tentacles
 *   6 ascidian: translucent tunic sac, oral and atrial siphons (the FILT parts), attached by a short stalk
 *   7 bivalve: two flattened valves on a hinge, slightly gaping (gape from the filtering gills), mantle edge between
 */
function packSoft(emit, f, kind, c) {
  const { x, y, z, L, rnd, hA, hue, sat, lum, tint, mixc } = c;
  const R = partsByRole(f.body), tents = R.tent, filts = R.filt, holds = R.hold, shells = R.shell, gills = R.gill;
  const tq = tents[0]?.p || [0.3, 0.5, 0.2, 0.2, 1, 0.5, 0.5, 0.8], hq = holds[0]?.p || [0.8, 0.6, 0.8, 0, 0, 0, 0.5, 0];
  const UP = [0, 1, 0];
  if (kind === 4) {                                   // soft coral: one continuous mushroom
    const host = hsl(hue, 0.15 + 0.15 * sat, 0.3 + 0.12 * lum);
    const capC = tint(mixc([0.58, 0.45, 0.22], host, 0.2)), stalkC = tint(mixc([0.66, 0.58, 0.42], host, 0.15)), polypC = tint(mixc([0.62, 0.56, 0.32], host, 0.15));
    const stalkH = L * (0.17 + 0.08 * hq[0]), sr = L * (0.09 + 0.03 * hq[1]), R = L * (0.5 + 0.12 * tq[0]), capH = L * (0.17 + 0.05 * tq[3]);
    const fa = 0.3 + 0.12 * rnd(), ph = rnd() * 6.2832;
    emit([x, y, z], UP, stalkH * 1.15, sr * 0.7, sr * 1.25, 0, 1, stalkC);                 // smooth stalk, widening under the cap
    const top = [x, y + stalkH * 0.95, z];
    emit(top, UP, capH, R, R, 14, 1, capC, 0, [1, 0, 0], fa, ph);
    // tiny soft polyps on the upper surface, placed on the same folded surface the shader draws
    const np = 90 + 6 * tents.length;
    for (let i = 0; i < np; i++) {
      const sS = 0.52 + 0.43 * Math.sqrt(rnd()), th = rnd() * 6.2832, q = Math.sqrt(Math.sin(Math.PI * sS)), fold = 0.42 * Math.sin(2 * th + ph) + 0.33 * Math.sin(3 * th + ph * 1.7) + 0.12 * Math.sin(5 * th + ph * 2.9);
      const rr = R * q * (1 + fa * 0.9 * fold * q * q), lift = fa * R * 0.8 * (0.5 * Math.sin(3 * th + ph * 2.3) + 0.3 * Math.sin(2 * th + ph * 0.7) + 0.15 * Math.sin(5 * th + ph * 1.3)) * q * q * q;
      emit([top[0] + Math.cos(th) * rr, top[1] + sS * capH + lift - L * 0.004, top[2] - Math.sin(th) * rr], [Math.cos(th) * 0.1, 1, -Math.sin(th) * 0.1], L * 0.028, L * 0.0075, L * 0.0055, 0, 1, polypC, 0, [1, 0, 0], 0.25);
    }
  } else if (kind === 5) {                            // zoanthid: a patch of closely packed short polyps on a thin mat
    const host = hsl(hue, 0.2 + 0.15 * sat, 0.28 + 0.14 * lum);
    const matC = tint(mixc([0.27, 0.22, 0.14], host, 0.12)), colC = tint(mixc([0.4, 0.3, 0.17], host, 0.2)), disc0 = tint(mixc([0.28, 0.4, 0.14], host, 0.35));
    const R = L * 0.75, n = Math.max(14, Math.min(44, 14 + tents.length * 2)), nt = Math.max(6, Math.min(14, tents.length));
    emit([x, y - L * 0.012, z], UP, L * 0.045, R, R, 14, 1, matC, 0, [1, 0, 0], 0.14, rnd() * 6.2832);
    for (let i = 0; i < n; i++) {
      const rho = R * 0.8 * Math.sqrt((i + 0.5) / n), a = i * 2.39996 + rnd() * 0.4, px = x + Math.cos(a) * rho, pz = z + Math.sin(a) * rho;
      const hP = L * (0.045 + 0.035 * rnd() + 0.02 * hq[1]), rP = L * (0.038 + 0.01 * rnd()), dv = mixc(disc0, [0.6, 0.55, 0.38], 0.4 * rnd());
      emit([px, y, pz], [(rnd() - 0.5) * 0.15, 1, (rnd() - 0.5) * 0.15], hP, rP, rP * 0.92, 0, 1, mixc(colC, matC, 0.3 * rnd()));
      emit([px, y + hP * 0.92, pz], UP, L * 0.03, rP * 1.95, rP * 1.95, 15, 1, dv, 0, [1, 0, 0], 0, nt);
    }
  } else if (kind === 6) {                            // ascidian
    const pale = hsl(hue, Math.min(0.25, 0.08 + 0.2 * sat), 0.55 + 0.2 * lum);
    const tun = mixc([0.76, 0.74, 0.69], pale, 0.16), rim = mixc([0.6, 0.42, 0.34], tun, 0.3), mouth = [0.14, 0.09, 0.08], base = [0.32, 0.28, 0.21];
    const gq = gills[0]?.p || [0.6, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
    const r = L * (0.22 + 0.1 * gq[0]), foot = L * (0.05 + 0.06 * hq[0]), Hs = L * (0.95 + 0.35 * gq[1]);
    emit([x, y, z], UP, L * 0.03, L * 0.17, L * 0.17, 1, 1, base);
    emit([x, y, z], UP, foot, L * (0.07 + 0.04 * hq[1]), L * (0.08 + 0.04 * hq[1]), 0, 1, base);
    const az = rnd() * 6.2832, side = [Math.cos(az), 0, Math.sin(az)], tilt = lin([0.08, side], [1, UP]);
    emit([x, y + foot * 0.8, z], tilt, Hs, r, r, 12, 0.85, tun, 0, [-side[2], 0, side[0]]);
    const topP = [x + tilt[0] * (Hs + foot * 0.8) * 0.93, y + foot * 0.8 + Hs * 0.93, z + tilt[2] * (Hs + foot * 0.8) * 0.93];
    const siphon = (b0, d, ql, rs) => {
      const len = L * (0.08 + 0.16 * ql), r0 = rs;
      emit(b0, d, len, r0 * 1.05, r0 * 0.88, 0, 1, tun);
      const dn = norm(d), tipP = [b0[0] + dn[0] * len * 0.96, b0[1] + dn[1] * len * 0.96, b0[2] + dn[2] * len * 0.96];
      emit(tipP, d, L * 0.02, r0 * 0.92, r0 * 0.92, 1, 1, rim);
      emit([tipP[0] + dn[0] * L * 0.012, tipP[1] + dn[1] * L * 0.012, tipP[2] + dn[2] * L * 0.012], d, L * 0.014, r0 * 0.6, r0 * 0.6, 1, 1, mouth);
    };
    const rs = L * (0.07 + 0.03 * (filts[0] ? filts[0].p[1] : 0.3));
    if (filts[0]) siphon(topP, lin([0.35, side], [1, UP]), filts[0].p[0], rs);
    if (filts[1]) siphon([x + tilt[0] * Hs * 0.62 + side[0] * r * 0.78, y + foot * 0.8 + Hs * 0.62, z + tilt[2] * Hs * 0.62 + side[2] * r * 0.78], lin([0.9, side], [0.7, UP]), filts[1].p[0] * 0.8, rs * 0.85);
  } else if (kind === 7) {                            // bivalve: two flattened valves on a straight hinge, lying at an angle
    const sq = shells[0] ? shells[0].p : [1, 0.8, 0.4, 0.9, 0.5, 0.2, 0.5, 0];
    const outer = mixc([0.27, 0.16, 0.13], hsl(hue, 0.12 + 0.15 * sat, 0.22 + 0.12 * lum), 0.18), mant = [0.14, 0.14, 0.08];
    const az = rnd() * 6.2832, e = 0.18, rho = 0.25 + 0.6 * rnd();
    const dir = [Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)], h0 = [-Math.sin(az), 0, Math.cos(az)];
    const n0 = norm(cross3(h0, dir)), np2 = lin([Math.cos(rho), n0], [Math.sin(rho), h0]);   // valve plane normal: leaning from flat towards upright
    const len = L * (0.8 + 0.1 * sq[1]), r0 = len / 2.8 * 1.0 + 0, th = 0.2 + 0.07 * sq[1];
    const g = 0.09 + 0.045 * (filts[0] ? filts[0].p[0] : 0.5), H0 = [x, y + len * 0.3, z];                      // gape 10-15 degrees in all
    emit(lin([1, H0], [len * 0.02, dir]), dir, len * 0.94, r0 * 0.98, r0 * 0.98, 10, 0.15, mant, 0, np2);     // mantle fringe in the gape
    for (const sg of [-1, 1]) {
      const dv = lin([Math.cos(g), dir], [sg * Math.sin(g), np2]), bn = lin([Math.cos(g), np2], [-sg * Math.sin(g), dir]);
      emit(H0, dv, len, r0, r0, 10, th, sg > 0 ? outer : outer.map(v => v * 0.9), 0, bn);
    }
    for (let i = 0; i < 5; i++) { const a = rnd() * 6.2832; emit(H0, [Math.cos(a), -0.35, Math.sin(a)], L * (0.2 + 0.25 * rnd()), L * 0.004, L * 0.0025, 0, 1, [0.14, 0.11, 0.08]); }   // byssus threads
  }
}

/** Procedural colony: geometry is a deterministic function of the genome (shell/filter parameters), size and id. */
export function packColony(I, n, f, kind, time) {
  curProf = null;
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
  const emit = (base, dir, len, r0, r1, shape, flat, c, bend = 0, bn = [1, 0, 0], wave = 0, ph = f.phase || 0) => {
    if (n >= MAX_PARTS_INST) return;
    const o = n * W, d = norm(dir);
    I[o] = base[0]; I[o + 1] = base[1]; I[o + 2] = base[2]; I[o + 3] = len;
    I[o + 4] = d[0]; I[o + 5] = d[1]; I[o + 6] = d[2]; I[o + 7] = r0;
    I[o + 8] = bn[0]; I[o + 9] = bn[1]; I[o + 10] = bn[2]; I[o + 11] = bend;
    I[o + 12] = r1; I[o + 13] = shape; I[o + 14] = ph; I[o + 15] = wave;
    I[o + 16] = c[0]; I[o + 17] = c[1]; I[o + 18] = c[2]; I[o + 19] = flat;
    n++;
  };
  const x = f.x, y = f.y - 0.004, z = f.z, H = L * 1.6;
  if (kind === 1) {                                   // branching (staghorn / table): recursive tree
    const shell = partsByRole(f.body).shell[0].p, spread = 0.35 + 0.6 * (1 - shell[3]), thick = 0.035 + 0.04 * shell[1];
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
  } else if (kind >= 4) {                             // soft sessile forms: all geometry follows the body's parts and genes
    packSoft(emit, f, kind, { x, y, z, L, H, rnd, hA, hue, sat, lum, tint, mixc });
  } else {                                            // sponge: a cluster of vases / tubes
    const sc = tint(mixc(hsl(hue, 0.2 + 0.2 * sat, 0.3 + 0.18 * lum), [0.42, 0.38, 0.3], 0.3));   // muted: sponge pigments are dull ochres, browns, greys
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
