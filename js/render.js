// WebGL2 renderer. Physically motivated, artistically graded:
//  • opaque pass (HDR): back wall, sand heightfield, sediment cross-section, rock relief,
//    seagrass / macroalgae ribbons, equipment, genome-built instanced fish;
//  • volume pass: spectral Beer–Lambert attenuation and single scattering along every view
//    ray, with absorption and scattering taken from the simulated fields (Chl-a, CDOM, POC);
//  • forward pass: particles (marine snow, copepods, bubbles, pellets, eggs), water surface,
//    data lens; • post: bloom, exposure, ACES, vignette, grain.
import { LX, LY, LZ, NX, NY, DX, SAND_W, SAND_D, ROCK_W, ROCK_H, ROCK_Z, ROCK_RIM, rockFront, rockBack, rockRoll, EQUIP } from './terrain.js';
import { P } from './params.js';
import { VS_PART, FS_PART, partTemplate, packParts, packColony, packPlant, colonyKind, PART_W, PART_ROW, MAX_PARTS_INST } from './render-parts.js';
import { plantColour } from './flora.js';

const FISH_TEX_W = 18, MAX_INST = 4096, LOD_PX = 14;   // texels 10-17: segment trunk profile (P1 S2), 16 half-depths + 16 half-widths
const SNOW = 2600, ZOOP = 1400, BUB = 260, TRACERS = 1800;

// ---------------------------------------------------------------- math
const m4 = {
  persp(fov, a, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([-t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); },
  look(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  },
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  inv(m) {
    const o = new Float32Array(16), [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d; o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d; o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d; o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d; o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
    return o;
  },
};

// ---------------------------------------------------------------- shared GLSL
const COMMON = `#version 300 es
precision highp float;
uniform float uVivid;
precision highp int;
uniform mat4 uVP;
uniform vec3 uCam;
uniform float uTime;
uniform vec3 uLamp;        // downwelling irradiance colour × level (linear HDR)
uniform vec3 uAmb;         // diffuse ambient (sky of the tank)
uniform vec3 uKd;          // diffuse attenuation per channel (m⁻¹)
uniform float uSurfY;
uniform sampler2D uShadow; // top-down occlusion map (fish, canopy)
const float LX = ${LX.toFixed(5)}, LY = ${LY.toFixed(5)}, LZ = ${LZ.toFixed(5)};
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
// value noise with its analytic gradient (Quilez): (value, d/dx, d/dy)
vec3 vnoised(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f), du = 6.*f*(1.-f);
  float a = hash12(i), b = hash12(i+vec2(1,0)), c = hash12(i+vec2(0,1)), d = hash12(i+vec2(1,1));
  float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  return vec3(a + k1*u.x + k2*u.y + k4*u.x*u.y, du * vec2(k1 + k4*u.y, k2 + k4*u.x)); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s; }
float fbm3(vec2 p){ float s = 0., a = .5; for(int i=0;i<3;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= .5; } return s * 1.143; }
// caustic network: iterated domain warp, sharp bright filaments
float caustic(vec2 uv, float t){
  vec2 p = uv * 9.0; float c = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    p += vec2(sin(p.y * 1.27 + t * (0.55 + fi * .13)), cos(p.x * 1.13 - t * (0.47 + fi * .11))) * 0.62;
    c += 0.09 / (0.06 + abs(sin(p.x) + sin(p.y)));
  }
  return c;
}
float causticAt(vec3 p){
  float depth = max(0., uSurfY - p.y);
  vec2 q = vec2(p.x + depth * 0.14, p.z * 1.35);
  float c = caustic(q * 1.15, uTime * 0.9);
  float sharp = exp(-depth * 0.9);
  return mix(1.0, c * 0.75, 0.35 + 0.55 * sharp);
}
float shadowAt(vec3 p){ return texture(uShadow, vec2(p.x / LX, p.z / LZ)).r; }
vec3 downwell(vec3 p){
  float depth = max(0., uSurfY - p.y);
  // two LED fixtures: slight intensity falloff toward the tank ends
  float prof = 0.78 + 0.22 * (0.5 + 0.5 * cos((p.x / LX) * 6.2831853 * 2.0 - 3.14159)) ;
  return uLamp * prof * exp(-uKd * depth);
}
vec3 shade(vec3 p, vec3 n, vec3 alb, float rough, float ao){
  vec3 E = downwell(p);
  float up = max(n.y, 0.0);
  float occl = 1.0 - 0.75 * shadowAt(p) * smoothstep(0.0, 0.35, up);
  float c = causticAt(p);
  vec3 dif = alb * (E * (0.12 + 0.88 * up) * mix(1.0, c, up) * occl + uAmb * (0.55 + 0.45 * n.y) * ao);
  vec3 v = normalize(uCam - p), h = normalize(v + vec3(0., 1., 0.));
  float spec = pow(max(dot(n, h), 0.0), mix(90.0, 8.0, rough)) * (1.0 - rough) * 0.6;
  return dif + E * spec * occl * c;
}
`;

const VS_MESH = COMMON + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec4 aCol; layout(location=3) in vec4 aExt;
out vec3 vP; out vec3 vN; out vec4 vC; out vec4 vE;
void main(){ vP = aPos; vN = aNor; vC = aCol; vE = aExt; gl_Position = uVP * vec4(aPos, 1.0); }`;

// sand: grain, ripples, shell hash, organic darkening, Beggiatoa mats
const FS_SAND = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
uniform sampler2D uSed;   // per column: OPD, RPD, MAT, SOC
out vec4 o;
void main(){
  vec2 q = vP.xz;
  float g = fbm3(q * 220.0), g2 = hash12(floor(q * 900.0));
  float rip = sin((q.x * 34.0 + fbm3(q * 6.0) * 6.0 + q.y * 9.0)) * 0.5 + 0.5;
  vec4 sed = texture(uSed, vec2(vP.x / LX, 0.5));
  float org = clamp((sed.a - 120.0) / 600.0, 0.0, 1.0);
  vec3 base = mix(vec3(0.78, 0.71, 0.58), vec3(0.88, 0.84, 0.74), g);
  base = mix(base, vec3(0.62, 0.55, 0.42), 0.35 * smoothstep(0.55, 0.95, g2));      // darker grains
  base = mix(base, vec3(0.95, 0.93, 0.88), 0.5 * step(0.985, g2));                   // shell fragments
  base = mix(base, vec3(0.42, 0.40, 0.30), org * 0.55 * (0.6 + 0.4 * fbm3(q * 18.0)));  // organic film
  base = mix(base, vec3(0.36, 0.42, 0.26), 0.25 * vE.x);                             // microphytobenthos
  float mat = sed.b * smoothstep(0.45, 0.75, fbm3(q * 30.0 + 3.0));
  base = mix(base, vec3(0.97, 0.97, 0.95), mat * 0.85);                              // sulfur-bacteria mats
  vec3 n = normalize(vN + vec3((rip - 0.5) * 0.25, 0.0, (g - 0.5) * 0.3));
  o = vec4(shade(vP, n, base * 0.95, 0.85, 0.9), 1.0);
}`;

// sediment profile seen through the front glass
const FS_SECTION = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
uniform sampler2D uSed; uniform sampler2D uSandFront;
out vec4 o;
void main(){
  float top = texture(uSandFront, vec2(vP.x / LX, 0.5)).r;
  if (vP.y > top) discard;
  vec4 sed = texture(uSed, vec2(vP.x / LX, 0.5));
  float d = top - vP.y;                       // depth into sediment (m)
  float opd = max(sed.r, 0.0008) * 3.0;       // drawn ×3 so the oxic skin is visible
  float rpd = max(sed.g, opd + 0.002);
  vec2 q = vec2(vP.x * 160.0, vP.y * 160.0);
  float grain = fbm(q) * 0.5 + 0.5 * hash12(floor(q * 3.0));
  vec3 oxic = vec3(0.80, 0.70, 0.52), sub = vec3(0.52, 0.47, 0.38), anox = vec3(0.17, 0.17, 0.16);
  float wob = (fbm(vec2(vP.x * 22.0, 1.0)) - 0.5) * 0.008;
  vec3 c = d < opd ? oxic : mix(sub, anox, smoothstep(rpd - 0.004 + wob, rpd + 0.006 + wob, d));
  c *= 0.75 + 0.5 * grain;
  // burrows and shell layer
  float burrow = smoothstep(0.92, 0.97, fbm(vec2(vP.x * 9.0, vP.y * 30.0)));
  c = mix(c, oxic * 0.9, burrow * step(d, rpd * 1.6));
  c = mix(c, vec3(0.9, 0.88, 0.82), 0.6 * step(0.993, hash12(floor(q * 1.5))));
  float light = 0.32 + 0.25 * smoothstep(0.0, 0.02, 0.02 - d);
  o = vec4(c * (uLamp * 0.25 * light + uAmb * 0.9 + 0.012), 1.0);
}`;

const FS_ROCK = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
uniform sampler2D uBen;   // living surface (benthos.js): r turf fill, g coralline cover, b cyanobacterial mat, a turf defence
out vec4 o;
// fine relief fades to its mean once a cycle shrinks below ~2 pixels (fw = q change per pixel), so grazing
// silhouettes and distant faces do not sparkle
float aa(float cyc){ return 1.0 - smoothstep(0.3, 0.8, cyc); }
// relief height and its gradient in the projection plane, analytic (smooth at any distance, unlike screen-space
// derivatives, which are constant over 2x2 pixel blocks and showed as square blotches in close-ups)
vec3 hgt(vec2 q, float fw){
  vec3 r = vec3(0.0); float a = 0.5, fr = 34.0; vec2 p = q * 34.0;
  for (int i = 0; i < 3; i++) { vec3 n = vnoised(p); r += vec3(a * n.x, a * fr * n.yz); p = p * 2.03 + 17.1; fr *= 2.03; a *= 0.5; }
  r *= 1.143 * 0.6;
  float a2 = aa(fw * 160.0), a3 = aa(fw * 95.0);
  vec3 n2 = vnoised(q * 160.0); r += vec3(mix(0.5, n2.x, a2), a2 * 160.0 * n2.yz) * 0.25;
  vec3 n3 = vnoised(q * 95.0); float t = clamp((n3.x - 0.55) / 0.2, 0.0, 1.0);
  r += vec3(mix(0.4, 1.0 - t * t * (3.0 - 2.0 * t), a3), -a3 * 6.0 * t * (1.0 - t) / 0.2 * 95.0 * n3.yz) * 0.15;
  return r;
}
vec3 axisGrad(vec2 g, int a){ return a == 2 ? vec3(g, 0.0) : a == 1 ? vec3(g.x, 0.0, g.y) : vec3(0.0, g.y, g.x); }
// all surface noise of one planar projection: A = (relief, n1, n2, palette pick), B = (coral patch, polyp spot, polyp field, polyp hue)
void fields(vec2 q, float fw, out vec4 A, out vec4 B, out vec2 G){
  vec3 h = hgt(q, fw); G = h.yz;
  A = vec4(h.x, fbm3(q * 12.0), fbm3(q * 48.0 + 7.0), fbm3(q * 4.0 + 5.3));
  B = vec4(fbm3(q * 5.0 + 1.7), mix(0.5, vnoise(q * 210.0), aa(fw * 210.0)), fbm3(q * 9.0 + 11.0), vnoise(q * 31.0));
}
vec2 proj(vec3 p, int a){ return a == 2 ? p.xy : a == 1 ? p.xz + vec2(3.1, 5.7) : p.zy + vec2(7.3, 1.9); }
void main(){
  // biplanar mapping (Quilez 2020): texture each surface from its two most face-on axis planes, so tops and
  // flanks are not smeared the way a single front projection smears them in close-ups
  vec3 n = normalize(vN), an = abs(n);
  int ma = an.z > an.y ? (an.z > an.x ? 2 : 0) : (an.y > an.x ? 1 : 0);
  int mi = an.z < an.y ? (an.z < an.x ? 2 : 0) : (an.y < an.x ? 1 : 0);
  int me = 3 - ma - mi;
  vec2 w = vec2(an[ma], an[me]);
  w = clamp((w - 0.5773) / (1.0 - 0.5773), 0.0, 1.0); w = w * w; w = w * w;
  w /= max(1e-4, w.x + w.y);
  vec2 q = proj(vP, ma);
  float fw = length(fwidth(vP));
  vec4 A, B; vec2 G; fields(q, fw, A, B, G);
  vec3 grad = axisGrad(G, ma) * w.x;
  if (w.y > 0.02) { vec4 A2, B2; vec2 G2; fields(proj(vP, me), fw, A2, B2, G2); A = A * w.x + A2 * w.y; B = B * w.x + B2 * w.y; grad += axisGrad(G2, me) * w.y; }
  else grad /= max(w.x, 1e-4);
  // bump mapping: tilt the normal against the relief's surface gradient (height scale 1.2 cm)
  float h0 = A.x;
  vec3 sg = grad - n * dot(n, grad);
  n = normalize(n - 0.012 * sg);
  float n1 = A.y, n2 = A.z;
  vec3 lime = mix(vec3(0.40, 0.35, 0.28), vec3(0.66, 0.60, 0.49), n1);
  float coral = smoothstep(0.5 - 0.32 * uVivid, 0.85 - 0.2 * uVivid, vC.g + (n2 - 0.5) * 0.9 + uVivid * (0.2 + 0.55 * (B.x - 0.35))) * mix(0.8, 1.0, uVivid);
  vec3 corC = mix(vec3(0.52, 0.24, 0.30), vec3(0.74, 0.44, 0.50), n2);
  // display grade: a denser, more varied reef palette (magenta and violet corallines, gold and teal encrusters)
  float pick = A.w;
  vec3 reef = mix(vec3(0.80, 0.36, 0.52), vec3(0.56, 0.36, 0.70), smoothstep(0.30, 0.45, pick));   // magenta -> violet
  reef = mix(reef, vec3(0.86, 0.50, 0.30), smoothstep(0.52, 0.62, pick));                          // coral orange
  reef = mix(reef, vec3(0.30, 0.60, 0.55), smoothstep(0.66, 0.74, pick));                          // teal
  reef = mix(reef, vec3(0.78, 0.34, 0.36), (1.0 - smoothstep(0.24, 0.30, pick)));                          // red
  corC = mix(corC, clamp(reef * mix(0.78, 0.95, n2), 0.0, 0.9), uVivid);           // crustose coralline algae
  vec4 ben = texture(uBen, vec2(vP.x / LX, vP.y / LY));
  coral *= clamp(0.25 + 2.2 * ben.g, 0.0, 1.0);                                      // coralline cover from the simulation
  vec3 c = mix(lime, corC, coral * 0.85);
  // filamentous turf where the simulation grows it: olive to rusty brown, chemically defended turf darker and redder
  float turf = smoothstep(0.15, 0.6, ben.r + 0.35 * (n1 - 0.5) + 0.15 * (n2 - 0.5)) * (1.0 - 0.7 * coral) * smoothstep(-0.4, 0.5, n.y);
  vec3 turfC = mix(mix(vec3(0.28, 0.34, 0.14), vec3(0.42, 0.40, 0.18), n2), vec3(0.36, 0.22, 0.14), ben.a);
  c = mix(c, turfC, turf * 0.85);
  float mat = smoothstep(0.1, 0.5, ben.b + 0.3 * (n2 - 0.5)) * smoothstep(-0.3, 0.6, n.y);
  c = mix(c, mix(vec3(0.42, 0.10, 0.14), vec3(0.20, 0.12, 0.18), n1), mat * 0.8);     // cyanobacterial mat
  float sponge = smoothstep(0.35, 0.6, vC.b + (n2 - 0.5) * 0.4);
  c = mix(c, mix(vec3(0.72, 0.36, 0.10), vec3(0.80, 0.60, 0.16), n2), sponge * 0.85); // encrusting sponge
  float zoa = smoothstep(0.78, 0.86, B.y) * smoothstep(0.45, 0.7, B.z) * uVivid;
  c = mix(c, mix(vec3(0.36, 0.72, 0.58), vec3(0.82, 0.72, 0.36), step(0.5, B.w)), zoa * 0.7);   // polyp clusters
  float pore = 1.0 - smoothstep(0.08, 0.2, h0 - 0.3);
  c *= 1.0 - 0.5 * pore;
  float ao = clamp(vC.r, 0.0, 1.0);
  vec3 col = shade(vP, n, c * 0.85, 0.85, ao) * mix(0.35, 1.0, ao);
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.05);
  o = vec4(col, 1.0);
}`;

const FS_WALL = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
out vec4 o;
void main(){
  vec2 q = vP.xy;
  float n = fbm(q * 4.0);
  vec3 c = vC.rgb * (0.85 + 0.3 * n);
  // biofilm on the back glass: faint coralline and diatom patches near the bed
  float bio = smoothstep(0.55, 0.8, fbm(q * 9.0)) * (1.0 - smoothstep(0.0, 0.7, vP.y)) * vC.a;
  c = mix(c, vec3(0.24, 0.20, 0.12), bio * 0.6);
  vec3 E = downwell(vP) * 0.6 + uAmb;
  o = vec4(c * E, 1.0);
}`;

const FS_EQUIP = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
uniform float uHeat; uniform float uLampGlow;
out vec4 o;
void main(){
  vec3 n = normalize(vN);
  vec3 c = vC.rgb;
  float kind = vE.x;
  vec3 emit = vec3(0.0);
  if (kind > 0.5 && kind < 1.5) { // heater coil
    emit = vec3(0.30, 0.075, 0.015) * uHeat * (0.8 + 0.2 * sin(vP.y * 40.0));
    c = mix(c * 0.5, vec3(0.3, 0.32, 0.33), 0.6);
  } else if (kind > 1.5 && kind < 2.5) { // overflow comb
    float slot = step(0.5, fract(vP.y * 55.0));
    c *= mix(1.0, 0.25, slot * step(vP.y, ${(EQUIP.intake.y1).toFixed(3)} + 0.04));
  } else if (kind > 2.5 && kind < 3.5) { // LED strip
    emit = vec3(0.55, 0.75, 1.6) * uLampGlow * 6.0 * (0.6 + 0.4 * step(0.5, fract(vP.x * 60.0)));
  } else if (kind > 3.5) { // room/cabinet: unlit by tank light
    o = vec4(c * 0.05 + uLamp * 0.004, 1.0); return;
  }
  vec3 inside = vP.y < uSurfY && vP.z > -0.001 ? shade(vP, n, c, vE.y, 1.0) : c * (uLamp * 0.03 + 0.01);
  o = vec4(inside + emit, 1.0);
}`;

// --- plants: two-sided ribbons with translucency and epiphyte fouling
const FS_PLANT = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
out vec4 o;
void main(){
  vec3 n = normalize(vN); if (dot(n, uCam - vP) < 0.0) n = -n;
  float type = vE.x, epi = vE.y, along = vC.a, across = vC.b;
  float edge = abs(across * 2.0 - 1.0);
  // living tissue colour from the shoot's pigment genes: chlorophyll green -> fucoxanthin brown -> phycoerythrin red
  float pig = vE.z, lum = vE.w;
  vec3 green = vec3(0.13, 0.36, 0.10), brown = vec3(0.38, 0.27, 0.09), red = vec3(0.42, 0.10, 0.13);
  vec3 young = (pig < 0.5 ? mix(green, brown, pig * 2.0) : mix(brown, red, pig * 2.0 - 1.0)) * (1.25 - 0.5 * lum);
  vec3 old = young * vec3(1.15, 0.92, 0.8);
  float age = clamp(vC.r, 0.0, 1.0);
  vec3 c = mix(young, old, smoothstep(0.6, 1.0, along) * age);
  c = mix(c, vec3(0.45, 0.36, 0.20), smoothstep(0.9, 1.0, along) * age * 0.7); // necrotic tips
  c *= 0.92 + 0.08 * sin(across * 6.2831 * 4.0);                                  // parallel veins
  float spot = smoothstep(0.55, 0.75, vnoise(vec2(across * 6.0, along * 60.0) + vP.xz * 30.0));
  c = mix(c, vec3(0.42, 0.36, 0.24), epi * (0.35 + 0.65 * spot) * smoothstep(0.1, 0.6, along));
  if (type > 0.5) c += vec3(0.05, 0.12, 0.25) * pow(1.0 - abs(dot(n, normalize(uCam - vP))), 3.0); // Dictyota iridescence
  vec3 E = downwell(vP);
  float back = max(-dot(n, vec3(0., 1., 0.)), 0.0) + 0.35;
  vec3 col = shade(vP, n, c, 0.7, 0.85) + c * E * back * 0.35 * (1.0 - epi * 0.5);  // transmitted light
  col *= 1.0 - 0.25 * edge;
  o = vec4(col, 1.0);
}`;

// --- fish: genome-built procedural body, fins, eye; one instanced draw
const VS_FISH = COMMON + `
layout(location=0) in vec4 aT;      // s, t, part, side
uniform sampler2D uInst;
out vec3 vP; out vec3 vN; out vec3 vL; flat out int vI; out float vPart;
vec4 F(int k){ return texelFetch(uInst, ivec2(k, gl_InstanceID), 0); }
// segment trunk profile (P1 S2): 16 stations over the body (s 0..0.84), texels 10-13 half-depth, 14-17 half-width (BL)
float profAt(int base, float s){
  float x = clamp(s / 0.84, 0.0, 1.0) * 15.0; int i = int(min(floor(x), 14.0)); float t = x - float(i);
  vec4 a = F(base + i / 4), b = F(base + (i + 1) / 4);
  float va = a[i % 4], vb = b[(i + 1) % 4];
  return mix(va, vb, t);
}
float profile(float s, float dp, float head, float ped){
  if (s < dp) return pow(sin(1.5708 * clamp(s / dp, 0.0, 1.0)), 0.45 + 1.1 * head);
  float q = clamp((s - dp) / (0.8 - dp), 0.0, 1.0);
  return mix(1.0, ped, smoothstep(0.0, 1.0, q));
}
void main(){
  vec4 t0 = F(0), t1 = F(1), t2 = F(2), t3 = F(3), t4 = F(4), t5 = F(5);
  float L = t0.w, yaw = t1.x, pitch = t1.y, roll = t1.z, ph = t1.w;
  float amp = t2.x, turn = t2.y, flags = t2.z;
  float dR = t3.x, wR = t3.y, head = t3.z, dp = t3.w;
  float ped = t4.x, fork = t4.y, caud = t4.z, dorH = t4.w;
  float dorL = t5.x, anS = t5.y, peS = t5.z;
  float s = aT.x, t = aT.y; int part = int(aT.z + 0.5); float side = aT.w;
  vec3 lp; vec3 ln; float sw;           // local position, normal, spine coordinate for bending
  float Hs, Ws;
  bool segProf = F(9).w > 0.5;
  if (part == 0) {                       // body: elliptic rings
    float pr = profile(s, dp, head, ped);
    Hs = 0.5 * dR * L * pr; Ws = 0.5 * wR * L * mix(pr, pr * pr, 0.45);
    if (segProf) { Hs = L * profAt(10, s); Ws = L * profAt(14, s); }
    float bellyFlat = 0.85 + 0.15 * step(0.0, sin(t));
    lp = vec3((0.42 - s) * L, Hs * sin(t) * bellyFlat, Ws * cos(t));
    ln = normalize(vec3(0.0, sin(t) / max(Hs, 1e-4), cos(t) / max(Ws, 1e-4)));
    sw = s;
  } else if (part == 1) {                // caudal fin
    float pr = profile(0.8, dp, head, ped) * 0.5 * dR * L;
    // caudal-fin proportions of real reef fishes: length ~caud·L, total height (span) ~1.2·length (FishBase morphometrics)
    float cl = caud * L;
    float b = t;                         // -1..1 across
    float len = cl * (1.0 - fork * 0.62 * pow(1.0 - abs(b), 1.4)) * (0.75 + 0.25 * abs(b));
    float hgt = mix(pr * 0.9, cl * 0.6, s);
    lp = vec3((0.42 - 0.8) * L - s * len, b * hgt, 0.0);
    ln = vec3(0.0, 0.0, 1.0);
    sw = 0.8 + s * 0.3;
  } else if (part == 2 || part == 3) {   // dorsal / anal fin
    float s0 = part == 2 ? 0.26 : 0.52, len = part == 2 ? dorL * 0.75 : anS * 0.55 + 0.08;
    float hh = part == 2 ? dorH * 0.55 : anS * 0.5;           // fin heights 0.05-0.15 L in typical reef fishes
    float bs = s0 + s * len;
    float pr = profile(bs, dp, head, ped);
    float base = 0.5 * dR * L * pr * 0.96;
    float env = sin(3.14159 * pow(s, 0.65)) * (1.0 - 0.3 * s);
    float hgt = hh * L * env * (0.35 + 0.65 * t);
    float sgn = part == 2 ? 1.0 : -1.0;
    lp = vec3((0.42 - bs) * L - t * hh * L * 0.35 * env, sgn * (base + hgt * t / max(t, 1e-3) * t), 0.0);
    lp.y = sgn * (base + hh * L * env * t);
    ln = vec3(0.0, 0.0, 1.0);
    sw = bs;
  } else {                               // pectoral fins (side = ±1), flapping
    float bs = 0.22;
    float pr = profile(bs, dp, head, ped);
    float Hb = 0.5 * dR * L * pr, Wb = 0.5 * wR * L * pr;
    float flap = sin(uTime * 7.0 + ph * 0.2) * (0.25 + 0.5 * (1.0 - clamp(amp * 8.0, 0.0, 1.0)));
    float a = s, b = t;               // a along, b across (0..1)
    float span = peS * L * 1.1;
    float ang = 0.55 + flap;
    vec3 root = vec3((0.42 - bs) * L, -Hb * 0.25, side * Wb * 0.9);
    vec3 dirA = normalize(vec3(-0.85, -0.25, side * sin(ang)));
    vec3 dirB = vec3(-0.35, 1.0, 0.0);
    lp = root + dirA * a * span + dirB * b * span * 0.45 * (1.0 - a * 0.6);
    ln = normalize(cross(dirA, dirB)) * side;
    sw = bs;
  }
  // undulation (carangiform envelope) + turning curvature
  float dead = step(0.5, mod(flags, 2.0));
  float env = 0.02 + 0.98 * smoothstep(0.15, 1.0, sw) * sw;
  float wave = sin(6.2831853 * (sw / 0.95) - ph);
  float lat = (amp * L * env * wave + turn * 0.12 * L * sw * sw) * (1.0 - dead);
  float slope = amp * L * (env * 6.6 * cos(6.2831853 * sw / 0.95 - ph)) / max(L, 1e-4) * (1.0 - dead);
  lp.z += lat;
  ln = normalize(ln + vec3(slope * ln.z, 0.0, 0.0));
  // orientation
  float cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch);
  vec3 fw = vec3(cy * cp, sp, sy * cp);
  vec3 up = vec3(-cy * sp, cp, -sy * sp);
  vec3 sd = cross(fw, up);
  float cr = cos(roll), sr = sin(roll);
  vec3 up2 = up * cr + sd * sr, sd2 = sd * cr - up * sr;
  vec3 wp = t0.xyz + fw * lp.x + up2 * lp.y + sd2 * lp.z;
  vP = wp; vN = fw * ln.x + up2 * ln.y + sd2 * ln.z;
  vL = vec3(part == 0 ? s : (part == 1 ? 0.8 + s * 0.25 : s), part == 0 ? sin(t) : t, part == 0 ? cos(t) : side);
  vPart = float(part); vI = gl_InstanceID;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const FS_FISH = COMMON + `
in vec3 vP; in vec3 vN; in vec3 vL; flat in int vI; in float vPart;
uniform sampler2D uInst;
out vec4 o;
vec4 F(int k){ return texelFetch(uInst, ivec2(k, vI), 0); }
vec3 hsl(float h, float s, float l){ vec3 k = clamp(abs(mod(h * 6.0 + vec3(0., 4., 2.), 6.0) - 3.0) - 1.0, 0.0, 1.0); return l + s * (k - 0.5) * (1.0 - abs(2.0 * l - 1.0)); }
float hueA(float h){ return mod(h * 0.92, 1.0); }
void main(){
  vec4 t2 = F(2), t5 = F(5), t6 = F(6), t7 = F(7), t8 = F(8), t9 = F(9);
  float flags = t2.z, health = t2.w;
  float eye = t5.w;
  float hue = hueA(t6.x), sat = t6.y, lum = t6.z, hue2 = hueA(t6.w);
  float bars = t7.x, stripes = t7.y, spots = t7.z, freq = t7.w;
  float contrast = t8.x, counter = t8.y, irid = t8.z, finHue = hueA(t8.w);
  float orn = t9.x, inf = t9.y, sel = t9.z;
  bool dead = mod(flags, 2.0) > 0.5;
  vec3 n = normalize(vN); if (dot(n, uCam - vP) < 0.0) n = -n;
  vec3 v = normalize(uCam - vP);
  int part = int(vPart + 0.5);
  float s = vL.x, vy = vL.y, side = vL.z;
  vec3 base = hsl(hue, mix(0.18 + 0.72 * sat, 0.62 + 0.38 * sat, uVivid), mix(0.18 + 0.6 * lum, 0.34 + 0.36 * lum, uVivid));
  vec3 pat = hsl(mix(hue2, fract(hue + 0.45), 0.35 * uVivid), mix(0.25 + 0.6 * sat, 0.75 + 0.25 * sat, uVivid), mix(0.1 + 0.3 * lum, 0.22 + 0.3 * lum, uVivid));
  vec3 c;
  if (part == 0) {
    float bodyM = smoothstep(0.06, 0.16, s) * (1.0 - smoothstep(0.78, 0.84, s));
    float b = smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(6.2831853 * s * freq * 0.5 + 1.2)) * bars;
    float st = smoothstep(0.55, 0.8, 0.5 + 0.5 * sin(3.14159 * (vy * 0.5 + 0.5) * freq * 0.35 + 0.6)) * stripes;
    vec2 cell = vec2(s * freq * 1.6, (vy * 0.5 + 0.5) * freq * 0.6 + side * 3.0);
    vec2 ci = floor(cell), cf = fract(cell) - 0.5;
    vec2 jitter = vec2(hash12(ci), hash12(ci + 7.7)) - 0.5;
    float sp = (1.0 - smoothstep(0.18, 0.3, length(cf - jitter * 0.4))) * spots * step(0.35, hash12(ci + 3.1));
    float m = clamp(max(b, max(st, sp)), 0.0, 1.0) * bodyM * contrast;
    c = mix(base, pat, m);
    // countershading: dark dorsum, pale belly
    c = mix(c, c * 0.45, counter * smoothstep(0.1, 0.9, vy) * 0.8);
    c = mix(c, vec3(0.92, 0.92, 0.88), counter * smoothstep(-0.05, -0.85, vy) * 0.75);
    // scales: overlapping rows
    vec2 sc = vec2(s * 70.0, vy * 9.0 + floor(s * 70.0) * 0.5);
    float scale = smoothstep(0.35, 0.5, length(fract(sc) - vec2(0.5, 0.2)));
    c *= 0.9 + 0.12 * scale * bodyM;
    // lateral line and operculum
    c *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 0.05, abs(vy - 0.18 + s * 0.12))) * bodyM;
    float op = abs(s - (0.2 + 0.03 * vy * vy));
    c *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.008, op)) * step(abs(vy), 0.8);
    // eye
    vec2 ep = vec2((s - 0.09) * 1.0, (vy - 0.25) * 0.5 * 0.45);
    float er = eye * 0.55;
    float ed = length(vec2(s - (0.06 + eye * 0.6), (vy - 0.28) * 0.22));
    if (ed < er && abs(side) > 0.1) {
      float r = ed / er;
      vec3 iris = mix(vec3(0.75, 0.62, 0.25), vec3(0.82, 0.82, 0.78), lum);
      c = r < 0.55 ? vec3(0.01) : mix(iris, vec3(0.05), smoothstep(0.85, 1.0, r));
      float hl = 1.0 - smoothstep(0.0, 0.18, length(vec2(s - (0.06 + eye * 0.6) - er * 0.25, (vy - 0.28) * 0.22 - er * 0.25)) / er);
      c += hl * 1.5;
    }
    // mouth
    c *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.012, s)) * (1.0 - smoothstep(0.0, 0.25, abs(vy + 0.05)));
  } else {
    // fins: rays, translucent membrane, hue shift, male ornament
    float sat2 = mix(0.2 + 0.4 * sat, 0.95, orn);
    vec3 fc = hsl(finHue, sat2, mix(0.25 + 0.4 * lum, 0.55, orn * 0.5));
    float rays = 0.75 + 0.25 * smoothstep(0.3, 0.5, abs(fract((part == 1 ? vy * 9.0 : s * 26.0)) - 0.5));
    c = mix(base * 0.7, fc, 0.45 + 0.55 * orn) * rays;
    if (part == 2 && orn > 0.1) { // ocellus on the dorsal fin of ornamented males
      float d = length(vec2((s - 0.62) * 2.0, vy - 0.55));
      c = mix(c, vec3(0.02), orn * (1.0 - smoothstep(0.12, 0.16, d)));
      c = mix(c, hsl(fract(finHue + 0.5), 0.9, 0.55), orn * (1.0 - smoothstep(0.16, 0.22, d)) * smoothstep(0.12, 0.16, d));
    }
  }
  if (dead) c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), vec3(0.85, 0.85, 0.8), 0.35);
  // disease: pale necrotic patches; poor condition: desaturation
  if (inf > 0.01) c = mix(c, vec3(0.92, 0.9, 0.85), inf * smoothstep(0.6, 0.8, vnoise(vP.xy * 260.0 + vP.z * 50.0)));
  c = mix(vec3(dot(c, vec3(0.3, 0.5, 0.2))), c, 0.45 + 0.55 * health);
  vec3 col = shade(vP, n, c, part == 0 ? 0.45 : 0.75, 1.0);
  // guanine iridophores: thin-film colour shift with view angle
  float cosv = abs(dot(n, v));
  vec3 film = 0.5 + 0.5 * cos(6.2831853 * (vec3(0.0, 0.33, 0.67) + cosv * 1.6 + 0.1));
  float fres = pow(1.0 - cosv, 3.0);
  if (part == 0) col += downwell(vP) * film * irid * (0.15 + 0.55 * fres) * 0.45;
  if (part != 0) col += c * downwell(vP) * 0.18;   // light through the membrane
  if (sel > 0.5) col += vec3(1.0, 0.45, 0.3) * fres * 1.2;
  o = vec4(col, 1.0);
}`;

const VS_FULL = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vUV;
void main(){ vUV = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }`;

// --- volume: attenuation + single scattering through the simulated water column
const FS_VOLUME = COMMON + `
in vec2 vUV;
uniform sampler2D uScene, uDepth, uFA, uFB;
uniform mat4 uInvVP;
uniform float uFrame, uBubble;
uniform vec3 uRoom;
out vec4 o;
vec2 box(vec3 ro, vec3 rd){
  vec3 inv = 1.0 / rd;
  vec3 t0 = (vec3(0.0) - ro) * inv, t1 = (vec3(LX, LY, LZ) - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  return vec2(max(max(tmin.x, tmin.y), tmin.z), min(min(tmax.x, tmax.y), tmax.z));
}
void main(){
  vec3 scene = texture(uScene, vUV).rgb;
  float d = texture(uDepth, vUV).r;
  vec4 w = uInvVP * vec4(vUV * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); w /= w.w;
  vec4 wf = uInvVP * vec4(vUV * 2.0 - 1.0, 1.0, 1.0); wf /= wf.w;
  vec3 rd = normalize(wf.xyz - uCam);
  float tScene = d >= 1.0 ? 1e4 : length(w.xyz - uCam);
  if (d >= 1.0) scene = uRoom * (0.6 + 0.4 * vUV.y);
  vec2 tb = box(uCam, rd);
  float t0 = max(tb.x, 0.0), t1 = min(tb.y, tScene);
  if (t1 <= t0) { o = vec4(scene, 1.0); return; }
  const int NS = 22;
  float dt = (t1 - t0) / float(NS);
  float jit = hash12(gl_FragCoord.xy + uFrame * 0.618);
  vec3 T = vec3(1.0), S = vec3(0.0);
  vec3 aw = vec3(0.30, 0.055, 0.017);               // pure-water absorption at ~600/530/460 nm
  vec3 aphS = vec3(0.009, 0.011, 0.032);            // Chl-specific absorption (m² mg⁻¹)
  vec3 agS = vec3(0.09, 0.26, 0.74) * 0.0016;       // CDOM per µM DOC (exp. slope 0.015 nm⁻¹)
  float cosT = dot(rd, vec3(0.0, -1.0, 0.0));
  float g = 0.72;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosT, 1.5) * 0.0796;
  float phase = 0.35 * 0.0796 + 0.65 * hg;
  for (int i = 0; i < NS; i++) {
    float t = t0 + (float(i) + jit) * dt;
    vec3 p = uCam + rd * t;
    vec2 uv = vec2(p.x / LX, p.y / LY);
    vec4 A = texture(uFA, uv);   // chl, DOC, POC, nutrients
    vec4 B = texture(uFB, uv);   // zoo, O2, pathogen, PAR
    // soft caps: a single hot cell (a decaying carcass, a pellet cloud) must not become an opaque white block
    float chl = clamp(A.r, 0.0, 40.0), doc = clamp(A.g, 0.0, 2000.0), poc = clamp(A.b, 0.0, 400.0);
    poc = poc / (1.0 + poc / 25.0); chl = chl / (1.0 + chl / 8.0);
    float bub = uBubble * exp(-pow((p.x - ${EQUIP.air.x.toFixed(3)}) / 0.05, 2.0)) * 0.8;
    vec3 b = vec3(0.0025, 0.0032, 0.0045) + vec3(0.012) * poc + vec3(0.06) * chl + vec3(0.003) * B.r + bub;
    vec3 a = aw + aphS * chl + agS * doc;
    vec3 c = a + b;
    float depth = max(0.0, LY - p.y);
    vec2 sh = vec2(p.x + depth * 0.14, p.z * 1.35);
    float shaft = caustic(sh * 0.45, uTime * 0.55);
    shaft = mix(1.0, shaft * shaft * 0.55, 0.75 * exp(-depth * 0.6));
    vec3 E = downwell(p) * shaft + uAmb * 0.6;
    vec3 Tstep = exp(-c * dt);
    S += T * b * E * phase * (1.0 - Tstep) / max(c, 1e-4) * 9.0;
    T *= Tstep;
  }
  o = vec4(scene * T + S, 1.0);
}`;
const FS_VOLUME_HALF = COMMON + `
in vec2 vUV;
uniform sampler2D uScene, uDepth, uFA, uFB;
uniform mat4 uInvVP;
uniform float uFrame, uBubble;
uniform vec3 uRoom;
layout(location=0) out vec4 oS; layout(location=1) out vec4 oT;
vec2 box(vec3 ro, vec3 rd){
  vec3 inv = 1.0 / rd;
  vec3 t0 = (vec3(0.0) - ro) * inv, t1 = (vec3(LX, LY, LZ) - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  return vec2(max(max(tmin.x, tmin.y), tmin.z), min(min(tmax.x, tmax.y), tmax.z));
}
void main(){
  float d = texture(uDepth, vUV).r;
  vec4 w = uInvVP * vec4(vUV * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); w /= w.w;
  vec4 wf = uInvVP * vec4(vUV * 2.0 - 1.0, 1.0, 1.0); wf /= wf.w;
  vec3 rd = normalize(wf.xyz - uCam);
  float tScene = d >= 1.0 ? 1e4 : length(w.xyz - uCam);
  vec2 tb = box(uCam, rd);
  float t0 = max(tb.x, 0.0), t1 = min(tb.y, tScene);
  if (t1 <= t0) { oS = vec4(0.0); oT = vec4(1.0); return; }
  const int NS = 12;
  float dt = (t1 - t0) / float(NS);
  float jit = hash12(gl_FragCoord.xy + uFrame * 0.618);
  vec3 T = vec3(1.0), S = vec3(0.0);
  vec3 aw = vec3(0.30, 0.055, 0.017);               // pure-water absorption at ~600/530/460 nm
  vec3 aphS = vec3(0.009, 0.011, 0.032);            // Chl-specific absorption (m² mg⁻¹)
  vec3 agS = vec3(0.09, 0.26, 0.74) * 0.0016;       // CDOM per µM DOC (exp. slope 0.015 nm⁻¹)
  float cosT = dot(rd, vec3(0.0, -1.0, 0.0));
  float g = 0.72;
  float hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosT, 1.5) * 0.0796;
  float phase = 0.35 * 0.0796 + 0.65 * hg;
  for (int i = 0; i < NS; i++) {
    float t = t0 + (float(i) + jit) * dt;
    vec3 p = uCam + rd * t;
    vec2 uv = vec2(p.x / LX, p.y / LY);
    vec4 A = texture(uFA, uv);   // chl, DOC, POC, nutrients
    vec4 B = texture(uFB, uv);   // zoo, O2, pathogen, PAR
    // soft caps: a single hot cell (a decaying carcass, a pellet cloud) must not become an opaque white block
    float chl = clamp(A.r, 0.0, 40.0), doc = clamp(A.g, 0.0, 2000.0), poc = clamp(A.b, 0.0, 400.0);
    poc = poc / (1.0 + poc / 25.0); chl = chl / (1.0 + chl / 8.0);
    float bub = uBubble * exp(-pow((p.x - ${EQUIP.air.x.toFixed(3)}) / 0.05, 2.0)) * 0.8;
    vec3 b = vec3(0.0025, 0.0032, 0.0045) + vec3(0.012) * poc + vec3(0.06) * chl + vec3(0.003) * B.r + bub;
    vec3 a = aw + aphS * chl + agS * doc;
    vec3 c = a + b;
    float depth = max(0.0, LY - p.y);
    vec2 sh = vec2(p.x + depth * 0.14, p.z * 1.35);
    float shaft = caustic(sh * 0.45, uTime * 0.55);
    shaft = mix(1.0, shaft * shaft * 0.55, 0.75 * exp(-depth * 0.6));
    vec3 E = downwell(p) * shaft + uAmb * 0.6;
    vec3 Tstep = exp(-c * dt);
    S += T * b * E * phase * (1.0 - Tstep) / max(c, 1e-4) * 9.0;
    T *= Tstep;
  }
  oS = vec4(S, 1.0); oT = vec4(T, 1.0);
}`;

// full-resolution composite of the half-resolution scattering: depth-aware pick among the 4 nearest half-res texels
const FS_VOLCOMP = COMMON + `
in vec2 vUV;
uniform sampler2D uScene, uDepth, uS, uT, uDH;
uniform vec3 uRoom;
out vec4 o;
void main(){
  vec3 scene = texture(uScene, vUV).rgb;
  float d = texture(uDepth, vUV).r;
  if (d >= 1.0) scene = uRoom * (0.6 + 0.4 * vUV.y);
  vec2 hs = vec2(textureSize(uS, 0)), base = (floor(vUV * hs - 0.5) + 0.5) / hs;
  vec3 S = vec3(0.0), T = vec3(0.0); float wsum = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 q = base + vec2(float(k & 1), float(k >> 1)) / hs;
    vec2 f = 1.0 - abs(vUV * hs - (q * hs));
    float dq = texture(uDH, q).r;
    float w = max(f.x, 0.0) * max(f.y, 0.0) / (1e-4 + abs(dq - d) * 400.0) + 1e-6;
    S += texture(uS, q).rgb * w; T += texture(uT, q).rgb * w; wsum += w;
  }
  o = vec4(scene * T / wsum + S / wsum, 1.0);
}`;


// --- forward: points (snow, copepods, bubbles, pellets, eggs, tracers)
const VS_PTS = COMMON + `
layout(location=0) in vec4 aP;  // xyz, size (m)
layout(location=1) in vec4 aC;  // rgb, alpha
layout(location=2) in float aK; // kind
uniform float uPx;               // pixels per metre at unit distance
out vec4 vC; out float vK; out vec3 vW;
void main(){
  vec4 cp = uVP * vec4(aP.xyz, 1.0);
  gl_Position = cp;
  gl_PointSize = clamp(aP.w * uPx / max(cp.w, 0.05), 1.0, 24.0);
  if (cp.w < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // specks right at the lens are culled instead of smearing into puffs
  vC = aC; vK = aK; vW = aP.xyz;
}`;
const FS_PTS = COMMON + `
in vec4 vC; in float vK; in vec3 vW;
uniform vec3 uKc;   // beam attenuation for in-water view distance
out vec4 o;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q);
  if (r > 1.0) discard;
  float a; vec3 c = vC.rgb;
  int k = int(vK + 0.5);
  vec3 E = downwell(vW) * causticAt(vW) + uAmb;
  if (k == 2) {          // bubble: bright rim, specular dot
    a = (1.0 - smoothstep(0.8, 1.0, r)) * (0.25 + 0.75 * smoothstep(0.55, 0.95, r)) + (1.0 - smoothstep(0.0, 0.25, length(q - vec2(-0.35, 0.35))));
    c = vec3(0.9, 0.95, 1.0) * (E * 0.8 + 0.05);
  } else if (k == 4) {   // egg: translucent sphere with an oil droplet and embryo
    a = (1.0 - smoothstep(0.85, 1.0, r)) * 0.85;
    c = c * E * (0.6 + 0.6 * (1.0 - r)) + (1.0 - smoothstep(0.0, 0.3, length(q - vec2(0.25, -0.2)))) * E * 0.6;
  } else if (k == 1) {   // copepod: dense body, red eye spot
    a = 1.0 - smoothstep(0.3, 1.0, r);
    c = mix(vec3(0.85, 0.8, 0.65), vec3(0.9, 0.3, 0.2), step(r, 0.25)) * E;
  } else if (k == 5) {   // tracer
    a = 1.0 - smoothstep(0.2, 1.0, r); o = vec4(c * a * vC.a, a * vC.a); return;
  } else {               // snow, pellets: soft aggregate
    a = (1.0 - smoothstep(0.1, 1.0, r)) * (0.7 + 0.3 * vnoise(q * 3.0 + vW.xy * 50.0));
    c = c * E;
  }
  float dist = max(0.0, length(vW - uCam) - max(0.0, -uCam.z) * length(vW - uCam) / max(1e-3, vW.z - uCam.z));
  vec3 T = exp(-uKc * dist);
  a *= vC.a;
  o = vec4(c * T * a, a);
}`;

// --- water surface seen from below (total internal reflection band) and data lens plane
const FS_SURF = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
out vec4 o;
void main(){
  vec2 q = vP.xz;
  float rip = caustic(q * 0.8 + vec2(uTime * 0.03, 0.0), uTime * 1.6);
  vec3 v = normalize(uCam - vP);
  float graze = 1.0 - abs(v.y);
  vec3 c = uLamp * (0.05 + 0.14 * rip) + uAmb * 2.0;
  float a = 0.55 + 0.4 * graze;
  o = vec4(c * a, a);
}`;
const FS_LENS = COMMON + `
in vec3 vP; in vec3 vN; in vec4 vC; in vec4 vE;
uniform sampler2D uLens; uniform sampler2D uCmap; uniform float uLensA;
uniform vec4 uLensRange; // contour interval
out vec4 o;
void main(){
  vec2 uv = vec2(vP.x / LX, vP.y / LY);
  vec2 lv = texture(uLens, uv).rg;  // normalised value, mask
  if (lv.g < 0.5) discard;
  float v = clamp(lv.r, 0.0, 1.0);
  vec3 c = texture(uCmap, vec2(v, 0.5)).rgb;
  float k = v * uLensRange.x;
  float iso = abs(fract(k + 0.5) - 0.5) / max(fwidth(k), 1e-4);
  float line = 1.0 - min(iso, 1.0);
  c = mix(c, vec3(1.0), line * 0.55);
  o = vec4(c * uLensA * 0.8, uLensA);
}`;

// --- shadow (occlusion) map from above
const VS_SHD = `#version 300 es
layout(location=0) in vec4 aP; // x, z, radius (m), opacity
out float vA;
void main(){ gl_Position = vec4(aP.x / ${LX.toFixed(5)} * 2.0 - 1.0, aP.y / ${LZ.toFixed(5)} * 2.0 - 1.0, 0.0, 1.0); gl_PointSize = max(1.0, aP.z * 256.0 / ${LX.toFixed(5)} * 2.0); vA = aP.w; }`;
const FS_SHD = `#version 300 es
precision mediump float; in float vA; out vec4 o;
void main(){ float r = length(gl_PointCoord * 2.0 - 1.0); o = vec4(vA * (1.0 - smoothstep(0.2, 1.0, r))); }`;

// --- post
const FS_BRIGHT = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uT; uniform float uExp; out vec4 o;
void main(){ vec3 c = texture(uT, vUV).rgb * uExp; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0); c = clamp(c, 0.0, 64.0); float l = max(c.r, max(c.g, c.b)); o = vec4(c * smoothstep(0.75, 2.2, l), 1.0); }`;
const FS_BLUR = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uT; uniform vec2 uD; out vec4 o;
void main(){ vec3 c = texture(uT, vUV).rgb * 0.2270;
  c += (texture(uT, vUV + uD * 1.3846).rgb + texture(uT, vUV - uD * 1.3846).rgb) * 0.3162;
  c += (texture(uT, vUV + uD * 3.2308).rgb + texture(uT, vUV - uD * 3.2308).rgb) * 0.0703; o = vec4(c, 1.0); }`;
const FS_FINAL = `#version 300 es
precision highp float; in vec2 vUV;
uniform sampler2D uT, uB1, uB2; uniform float uExp, uTime, uSat; uniform vec2 uRes;
out vec4 o;
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 d = (vUV - 0.5);
  float ca = dot(d, d) * 0.006;
  vec3 c = vec3(texture(uT, vUV - d * ca).r, texture(uT, vUV).g, texture(uT, vUV + d * ca).b);
  vec3 bl = texture(uB1, vUV).rgb * 0.16 + texture(uB2, vUV).rgb * 0.22;
  if (any(isnan(bl)) || any(isinf(bl))) bl = vec3(0.0);
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  c += bl;
  c *= uExp;
  c = aces(c * 0.9);
  c = pow(c, vec3(1.0 / 2.2));
  // display grade: saturation with vibrance (dull colours gain most), so the water stays clear and the life pops
  float L = dot(c, vec3(0.2126, 0.7152, 0.0722)), S = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = clamp(mix(vec3(L), c, uSat * (1.0 + 0.6 * (1.0 - S) * (uSat - 1.0))), 0.0, 1.0);
  c *= 1.0 - 0.38 * smoothstep(0.35, 0.95, length(d * vec2(uRes.x / uRes.y, 1.0)) * 1.05);
  c += (h(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5) * 0.022;
  o = vec4(c, 1.0);
}`;

// ---------------------------------------------------------------- colormaps (perceptual, cmocean-like anchor points)
export const CMAPS = {
  thermal: ['#04232e', '#1f3f8a', '#6a3d9a', '#b5446e', '#e8673c', '#f6a93a', '#f2e85c'],
  oxy: ['#3f0d0d', '#8a1c1c', '#4a4a4a', '#8c8c8c', '#c8c8c8', '#e6e07a', '#f2d21b'],
  phase: ['#2b1452', '#3e4fa3', '#2e8ca8', '#3cc3a0', '#a6e36b', '#f6e65c'],
  algae: ['#d7f9d0', '#a6dd8e', '#6ab55a', '#348a3c', '#17642c', '#0b3d1f', '#04230f'],
  matter: ['#fdedb0', '#f6b97c', '#e78058', '#c84f50', '#9b2d56', '#6a1b53', '#2f0f3d'],
  deep: ['#fdfecc', '#a9e6a6', '#5dc0a6', '#3a90a3', '#3e649b', '#3c3a75', '#281a2c'],
  speed: ['#fffdcd', '#e3d68c', '#b9b050', '#7f9230', '#47751d', '#1d5418', '#11300f'],
  haline: ['#2a186c', '#14439c', '#206e8b', '#3c9387', '#5ab978', '#aad85c', '#fdef9a'],
  amp: ['#f1ecec', '#e2b2a5', '#d4806a', '#c24b3b', '#9c1f2b', '#5e0f22', '#3c0911'],
};
function cmapPixels(stops) {
  const out = new Uint8Array(256 * 4), cs = stops.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  for (let i = 0; i < 256; i++) {
    const t = i / 255 * (cs.length - 1), k = Math.min(cs.length - 2, Math.floor(t)), f = t - k;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(cs[k][c] * (1 - f) + cs[k + 1][c] * f);
    out[i * 4 + 3] = 255;
  }
  return out;
}

// ---------------------------------------------------------------- renderer
export class Renderer {
  constructor(canvas, sim) {
    this.canvas = canvas; this.sim = sim;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.cam = { tx: LX / 2, ty: LY * 0.5, tz: LZ * 0.45, yaw: 0, pitch: 0.04, zoom: 1.1, follow: null };
    this.lens = 'none'; this.lensA = 0; this.time = 0; this.frame = 0;
    this.scale = 1;
    this.progs = {};
    this.build();
  }

  prog(name, vs, fs) {
    const gl = this.gl;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(o) + '\n' + s.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n').slice(0, 200)); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ' link: ' + gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name); }
    this.progs[name] = { p, u };
    return this.progs[name];
  }

  tex(w, h, ifmt, fmt, type, filter, data = null, wrap) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap || gl.CLAMP_TO_EDGE);
    return t;
  }

  // static mesh with interleaved pos(3) nor(3) col(4) ext(4)
  mesh(verts, idx) {
    const gl = this.gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    const st = 14 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, st, 40);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, vb, ib, n: idx.length, type: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  }

  build() {
    const gl = this.gl, sim = this.sim, ter = sim.ter;
    this.prog('sand', VS_MESH, FS_SAND); this.prog('section', VS_MESH, FS_SECTION); this.prog('rock', VS_MESH, FS_ROCK);
    this.prog('wall', VS_MESH, FS_WALL); this.prog('equip', VS_MESH, FS_EQUIP); this.prog('plant', VS_MESH, FS_PLANT);
    this.prog('fish', VS_FISH, FS_FISH); this.prog('part', VS_PART(COMMON), FS_PART(COMMON)); this.prog('volume', VS_FULL, FS_VOLUME); this.prog('pts', VS_PTS, FS_PTS);
    this.prog('surf', VS_MESH, FS_SURF); this.prog('lens', VS_MESH, FS_LENS); this.prog('shd', VS_SHD, FS_SHD);
    this.prog('bright', VS_FULL, FS_BRIGHT); this.prog('blur', VS_FULL, FS_BLUR); this.prog('final', VS_FULL, FS_FINAL); this.prog('volHalf', VS_FULL, FS_VOLUME_HALF); this.prog('volComp', VS_FULL, FS_VOLCOMP);

    // fullscreen triangle pair
    this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad);
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

    // ---- sand heightfield mesh (front-to-back grid), with microphytobenthos ext
    {
      const W = SAND_W, D = SAND_D, v = new Float32Array(W * D * 14), id = [];
      const h = (i, k) => ter.sand[Math.min(D - 1, Math.max(0, k)) * W + Math.min(W - 1, Math.max(0, i))];
      for (let k = 0; k < D; k++) for (let i = 0; i < W; i++) {
        const o = (k * W + i) * 14, x = i / (W - 1) * LX, z = k / (D - 1) * LZ;
        const nx = -(h(i + 1, k) - h(i - 1, k)) / (2 * LX / W), nz = -(h(i, k + 1) - h(i, k - 1)) / (2 * LZ / D);
        const l = Math.hypot(nx, 1, nz);
        v.set([x, h(i, k), z, nx / l, 1 / l, nz / l, 1, 1, 1, 1, 0, 0, 0, 0], o);
        if (i < W - 1 && k < D - 1) { const a = k * W + i; id.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
      }
      this.sandV = v;
      this.sandMesh = this.mesh(v, new Uint32Array(id));
      // sand height along the front glass for the sediment section
      const fr = new Float32Array(W); for (let i = 0; i < W; i++) fr[i] = ter.sandAt(i / (W - 1) * LX, 0.002);
      this.sandFront = this.tex(W, 1, gl.R32F, gl.RED, gl.FLOAT, gl.NEAREST, fr);
    }
    // ---- sediment section quad at the front glass
    const quadMesh = (pts, ext = [0, 0, 0, 0], col = [1, 1, 1, 1], nrm = [0, 0, -1]) => {
      const v = new Float32Array(4 * 14);
      pts.forEach((p, k) => v.set([...p, ...nrm, ...col, ...ext], k * 14));
      return this.mesh(v, new Uint16Array([0, 1, 2, 2, 1, 3]));
    };
    this.sectionMesh = quadMesh([[0, 0, 0.0015], [LX, 0, 0.0015], [0, 0.24, 0.0015], [LX, 0.24, 0.0015]]);
    // ---- back wall, sides, surface, lens plane
    this.wallMesh = (() => {
      const parts = [
        [[0, 0, LZ], [LX, 0, LZ], [0, LY + 0.25, LZ], [LX, LY + 0.25, LZ], [0, 0, -1], [0.05, 0.075, 0.09, 1]],
        [[0, 0, 0], [0, 0, LZ], [0, LY + 0.25, 0], [0, LY + 0.25, LZ], [1, 0, 0], [0.035, 0.05, 0.06, 0.4]],
        [[LX, 0, LZ], [LX, 0, 0], [LX, LY + 0.25, LZ], [LX, LY + 0.25, 0], [-1, 0, 0], [0.035, 0.05, 0.06, 0.4]],
      ];
      const v = new Float32Array(parts.length * 4 * 14), id = [];
      parts.forEach((pp, q) => { for (let k = 0; k < 4; k++) v.set([...pp[k], ...pp[4], ...pp[5], 0, 0, 0, 0], (q * 4 + k) * 14); id.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3); });
      return this.mesh(v, new Uint16Array(id));
    })();
    this.surfMesh = quadMesh([[0, LY, 0], [LX, LY, 0], [0, LY, LZ], [LX, LY, LZ]], [0, 0, 0, 0], [1, 1, 1, 1], [0, -1, 0]);
    this.lensMesh = quadMesh([[0, 0, 0.28], [LX, 0, 0.28], [0, LY, 0.28], [LX, LY, 0.28]]);

    // ---- rock relief: front and back shells over a smoothed silhouette map
    {
      const W = ROCK_W, H = ROCK_H, raw = ter.rockH;
      const blur = (src, rad) => {
        const tmp = new Float32Array(W * H), out = new Float32Array(W * H), k = [];
        for (let d = -rad; d <= rad; d++) k.push(Math.exp(-(d * d) / (2 * (rad / 2) ** 2)));
        const ks = k.reduce((a, b) => a + b, 0);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let d = -rad; d <= rad; d++) s += src[j * W + Math.min(W - 1, Math.max(0, i + d))] * k[d + rad]; tmp[j * W + i] = s / ks; }
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let d = -rad; d <= rad; d++) s += tmp[Math.min(H - 1, Math.max(0, j + d)) * W + i] * k[d + rad]; out[j * W + i] = s / ks; }
        return out;
      };
      const hs = blur(raw, 3), hb = blur(raw, 8), RIM = ROCK_RIM;
      const hAt = (a, i, j) => a[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
      const rk = (i, j, c) => ter.rock[(Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))) * 4 + c] / 255;
      const verts = [], idx = [];
      for (const face of [-1, 1]) {
        const base = verts.length / 14;
        const pos = (i, j) => {
          const h = hAt(hs, i, j), x = (i + 0.5) / W * LX, y = (j + 0.5) / H * LY;
          const det = rk(i, j, 3) - 0.5;
          const bulge = face < 0 ? rockFront(h) * (1 + 0.25 * det) + 0.06 * hAt(hb, i, j) * rockRoll(h) : rockBack(h);
          return [x, y, ROCK_Z + face * bulge];
        };
        const P_ = [];
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const h = hAt(hs, i, j);
          if (h >= RIM) { P_.push(pos(i, j)); continue; }
          // outside the rock: pull the vertex up the slope onto the RIM contour, so the outline follows the smooth
          // silhouette instead of the grid's staircase, and close the two shells there (bulge 0)
          const gx = (hAt(hs, i + 1, j) - hAt(hs, i - 1, j)) / 2, gy = (hAt(hs, i, j + 1) - hAt(hs, i, j - 1)) / 2, g = Math.hypot(gx, gy);
          const d = g > 1e-7 ? Math.min(0.7, (RIM - h) / g) / g : 0;
          P_.push([(i + 0.5 + d * gx) / W * LX, (j + 0.5 + d * gy) / H * LY, ROCK_Z]);
        }
        const at = (i, j) => P_[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
          const p = at(i, j), pl = at(i - 1, j), pr = at(i + 1, j), pd = at(i, j - 1), pu = at(i, j + 1);
          const ax = [pr[0] - pl[0], pr[1] - pl[1], pr[2] - pl[2]], ay = [pu[0] - pd[0], pu[1] - pd[1], pu[2] - pd[2]];
          let n = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
          const l = Math.hypot(...n) || 1; n = n.map(q => q / l);
          if ((face < 0 && n[2] > 0) || (face > 0 && n[2] < 0)) n = n.map(q => -q);
          const h = hAt(hs, i, j);
          const cav = Math.max(0, hAt(hb, i, j) - h);                        // concavity -> occlusion
          const ao = Math.max(0, Math.min(1, 0.35 + 1.6 * h - 5 * cav));
          verts.push(...p, ...n, ao, rk(i, j, 1), rk(i, j, 2), h, 0, 0, 0, 0);
        }
        for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
          if (Math.max(hAt(hs, i, j), hAt(hs, i + 1, j), hAt(hs, i, j + 1), hAt(hs, i + 1, j + 1)) < RIM) continue;
          const a = base + j * W + i;
          idx.push(a, a + 1, a + W, a + W, a + 1, a + W + 1);
        }
      }
      this.rockMesh = this.mesh(new Float32Array(verts), new Uint32Array(idx));
    }
    // ---- equipment
    this.buildEquip();

    // ---- fish template: body rings + fins
    {
      const T = [], idx = [];
      const NS = 40, NT = 18;
      for (let i = 0; i <= NS; i++) for (let k = 0; k <= NT; k++) {
        const s = Math.pow(i / NS, 1.0) * 0.84;
        T.push(s, k / NT * Math.PI * 2, 0, 0);
      }
      for (let i = 0; i < NS; i++) for (let k = 0; k < NT; k++) { const a = i * (NT + 1) + k; idx.push(a, a + NT + 1, a + 1, a + 1, a + NT + 1, a + NT + 2); }
      const sheet = (part, na, nb, b0, b1, side = 0) => {
        const base = T.length / 4;
        for (let i = 0; i <= na; i++) for (let k = 0; k <= nb; k++) T.push(i / na, b0 + (b1 - b0) * k / nb, part, side);
        for (let i = 0; i < na; i++) for (let k = 0; k < nb; k++) { const a = base + i * (nb + 1) + k; idx.push(a, a + nb + 1, a + 1, a + 1, a + nb + 1, a + nb + 2); }
      };
      sheet(1, 8, 12, -1, 1); sheet(2, 14, 4, 0, 1); sheet(3, 10, 4, 0, 1); sheet(4, 5, 4, 0, 1, -1); sheet(4, 5, 4, 0, 1, 1);
      this.fishVao = gl.createVertexArray(); gl.bindVertexArray(this.fishVao);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(T), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.fishN = idx.length;
      this.inst = new Float32Array(FISH_TEX_W * 4 * MAX_INST);
      this.instTex = this.tex(FISH_TEX_W, MAX_INST, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    }
    // ---- evolved appendages (render-parts.js): one generic swept-tube template, instanced
    {
      const { T, idx } = partTemplate();
      this.partVao = gl.createVertexArray(); gl.bindVertexArray(this.partVao);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, T, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.partN = idx.length; this.nParts = 0;
      this.partInst = new Float32Array(PART_W * 4 * MAX_PARTS_INST);
      this.partTex = this.tex(PART_W * PART_ROW, MAX_PARTS_INST / PART_ROW, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
    }
    // ---- plants (dynamic)
    this.plantVao = gl.createVertexArray(); gl.bindVertexArray(this.plantVao);
    this.plantVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.plantVB);
    const st = 14 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, st, 40);
    this.plantIB = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.plantIB);
    gl.bindVertexArray(null);
    this.plantV = new Float32Array(150000 * 14);
    // ---- points (dynamic)
    this.ptsVao = gl.createVertexArray(); gl.bindVertexArray(this.ptsVao);
    this.ptsVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptsVB);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 36, 16);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 36, 32);
    gl.bindVertexArray(null);
    this.ptsMax = SNOW + ZOOP + BUB + TRACERS + 3000;
    this.pts = new Float32Array(this.ptsMax * 9);
    this.initParticles();
    // ---- shadow points
    this.shdVao = gl.createVertexArray(); gl.bindVertexArray(this.shdVao);
    this.shdVB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.shdVB);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);
    this.shd = new Float32Array(4 * (MAX_INST + 2000));
    this.shadowTex = this.tex(256, 80, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    this.shadowFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // ---- field textures
    this.fA = new Float32Array(NX * NY * 4); this.fB = new Float32Array(NX * NY * 4);
    this.texA = this.tex(NX, NY, gl.RGBA16F, gl.RGBA, gl.FLOAT, gl.LINEAR);
    this.texB = this.tex(NX, NY, gl.RGBA16F, gl.RGBA, gl.FLOAT, gl.LINEAR);
    this.sed = new Float32Array(NX * 4);
    this.sedTex = this.tex(NX, 1, gl.RGBA16F, gl.RGBA, gl.FLOAT, gl.LINEAR);
    this.benTex = this.tex(NX, NY, gl.RGBA16F, gl.RGBA, gl.FLOAT, gl.LINEAR); this.ben = new Float32Array(NX * NY * 4);
    this.lensData = new Float32Array(NX * NY * 2);
    this.lensTex = this.tex(NX, NY, gl.RG16F, gl.RG, gl.FLOAT, gl.LINEAR);
    this.cmapTex = {};
    for (const k in CMAPS) this.cmapTex[k] = this.tex(256, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, cmapPixels(CMAPS[k]));
    this.resize();
  }

  buildEquip() {
    const verts = [], idx = [];
    const add = (pos, n, col, ext) => { verts.push(...pos, ...n, ...col, ...ext); return verts.length / 14 - 1; };
    const cyl = (p0, p1, r, col, kind = 0, rough = 0.5, seg = 18) => {
      const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], l = Math.hypot(...d), a = d.map(q => q / l);
      const t = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let u = [a[1] * t[2] - a[2] * t[1], a[2] * t[0] - a[0] * t[2], a[0] * t[1] - a[1] * t[0]]; const ul = Math.hypot(...u); u = u.map(q => q / ul);
      const w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
      const base = verts.length / 14;
      for (let k = 0; k <= seg; k++) {
        const th = k / seg * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const n = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s];
        add([p0[0] + n[0] * r, p0[1] + n[1] * r, p0[2] + n[2] * r], n, col, [kind, rough, 0, 0]);
        add([p1[0] + n[0] * r, p1[1] + n[1] * r, p1[2] + n[2] * r], n, col, [kind, rough, 0, 0]);
      }
      for (let k = 0; k < seg; k++) { const a0 = base + k * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 2, a0 + 1, a0 + 3); }
    };
    const box = (x0, y0, z0, x1, y1, z1, col, kind = 0, rough = 0.6) => {
      const F = [[[x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]], [[x1, y0, z1], [x0, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
        [[x0, y0, z1], [x0, y0, z0], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
        [[x0, y1, z0], [x1, y1, z0], [x0, y1, z1], [x1, y1, z1], [0, 1, 0]], [[x0, y0, z1], [x1, y0, z1], [x0, y0, z0], [x1, y0, z0], [0, -1, 0]]];
      for (const f of F) { const b = verts.length / 14; for (let k = 0; k < 4; k++) add(f[k], f[4], col, [kind, rough, 0, 0]); idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
    };
    const black = [0.03, 0.035, 0.04, 1], grey = [0.25, 0.27, 0.28, 1];
    const hz = 0.07;
    // heater: glass sleeve + glowing element + cap and cable
    cyl([EQUIP.heater.x, EQUIP.heater.y0, hz], [EQUIP.heater.x, EQUIP.heater.y1, hz], 0.016, [0.35, 0.4, 0.42, 1], 0, 0.1);
    cyl([EQUIP.heater.x, EQUIP.heater.y0 + 0.03, hz - 0.0], [EQUIP.heater.x, EQUIP.heater.y1 - 0.05, hz], 0.0175, [0.3, 0.25, 0.2, 1], 1, 0.3, 14);
    cyl([EQUIP.heater.x, EQUIP.heater.y1, hz], [EQUIP.heater.x, LY + 0.06, hz], 0.012, black);
    // return nozzle (elbow)
    cyl([EQUIP.nozzle.x, LY + 0.08, 0.12], [EQUIP.nozzle.x, EQUIP.nozzle.y, 0.12], 0.016, black);
    cyl([EQUIP.nozzle.x - 0.012, EQUIP.nozzle.y, 0.12], [EQUIP.nozzle.x + 0.08, EQUIP.nozzle.y - 0.015, 0.12], 0.018, black);
    // overflow weir box with comb
    box(EQUIP.intake.x, EQUIP.intake.y0 - 0.32, 0.38, LX, LY + 0.02, LZ, black, 2, 0.4);
    // airline + airstone
    cyl([EQUIP.air.x, LY + 0.08, 0.62], [EQUIP.air.x, this.sim.ter.sandAt(EQUIP.air.x, 0.62) + 0.035, 0.62], 0.0035, [0.08, 0.12, 0.1, 1]);
    cyl([EQUIP.air.x, this.sim.ter.sandAt(EQUIP.air.x, 0.62) + 0.005, 0.62], [EQUIP.air.x, this.sim.ter.sandAt(EQUIP.air.x, 0.62) + 0.04, 0.62], 0.014, [0.55, 0.52, 0.5, 1], 0, 0.95);
    // multiparameter sonde (T, S, O₂, pH) on its cable
    const sx = EQUIP.sensor.x, sy = EQUIP.sensor.y, sz = 0.74;
    cyl([sx, LY + 0.08, sz], [sx, sy + 0.12, sz], 0.004, black);
    cyl([sx, sy + 0.12, sz], [sx, sy - 0.04, sz], 0.022, [0.12, 0.13, 0.14, 1], 0, 0.3);
    cyl([sx, sy - 0.04, sz], [sx, sy - 0.07, sz], 0.023, [0.75, 0.6, 0.1, 1], 0, 0.4);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; cyl([sx + Math.cos(a) * 0.018, sy - 0.07, sz + Math.sin(a) * 0.018], [sx + Math.cos(a) * 0.018, sy - 0.13, sz + Math.sin(a) * 0.018], 0.003, grey); }
    // tank: black silicone trim, top rim, lamp housing with LED strip, cabinet
    box(-0.03, -0.06, -0.012, LX + 0.03, 0.0, LZ + 0.02, black, 0, 0.5);
    box(-0.03, LY + 0.05, -0.012, LX + 0.03, LY + 0.08, LZ + 0.02, black, 0, 0.4);
    box(-0.03, -0.06, -0.012, 0.0, LY + 0.08, 0.0, black); box(LX, -0.06, -0.012, LX + 0.03, LY + 0.08, 0.0, black);
    box(0.08, LY + 0.24, 0.05, LX - 0.08, LY + 0.29, LZ - 0.05, [0.05, 0.055, 0.06, 1], 0, 0.4);
    box(0.12, LY + 0.235, 0.12, LX - 0.12, LY + 0.242, LZ - 0.12, [0.2, 0.25, 0.3, 1], 3, 0.2);
    box(-0.1, -0.9, -0.05, LX + 0.1, -0.06, LZ + 0.05, [0.06, 0.05, 0.045, 1], 4, 0.8);
    this.equipMesh = this.mesh(new Float32Array(verts), new Uint32Array(idx));
  }

  initParticles() {
    const r = Math.random;
    this.snow = []; for (let i = 0; i < SNOW; i++) this.snow.push({ x: r() * LX, y: r() * LY, z: r() * LZ, s: 0.0015 + r() * r() * 0.004, b: r() });
    this.zoop = []; for (let i = 0; i < ZOOP; i++) this.zoop.push({ x: r() * LX, y: r() * LY, z: r() * LZ, hop: r() * 3, vx: 0, vy: 0, vz: 0 });
    this.bub = []; for (let i = 0; i < BUB; i++) this.bub.push({ x: EQUIP.air.x, y: -1, z: 0.62, s: 0.002 + r() * 0.004, w: r() * 6 });
    this.trc = []; for (let i = 0; i < TRACERS; i++) this.trc.push({ x: r() * LX, y: r() * LY, z: 0.27, age: r() * 4 });
  }

  resize() {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * this.scale;
    const w = Math.max(2, Math.round(c.clientWidth * dpr)), h = Math.max(2, Math.round(c.clientHeight * dpr));
    if (w === this.W && h === this.H) return;
    c.width = w; c.height = h; this.W = w; this.H = h;
    const ifmt = this.hdr ? gl.RGBA16F : gl.RGBA8, type = this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const mk = (W, H) => this.tex(W, H, ifmt, gl.RGBA, type, gl.LINEAR);
    for (const k of ['sceneT', 'compT', 'b1', 'b1b', 'b2', 'b2b']) if (this[k]) gl.deleteTexture(this[k]);
    if (this.depthT) gl.deleteTexture(this.depthT);
    this.sceneT = mk(w, h); this.compT = mk(w, h);
    this.depthT = this.tex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    const w2 = Math.max(1, w >> 1), h2 = Math.max(1, h >> 1), w4 = Math.max(1, w >> 2), h4 = Math.max(1, h >> 2);
    this.b1 = mk(w2, h2); this.b1b = mk(w2, h2); this.b2 = mk(w4, h4); this.b2b = mk(w4, h4);
    this.bs = [w2, h2, w4, h4];
    for (const k of ['volS', 'volT', 'depthH']) if (this[k]) gl.deleteTexture(this[k]);
    this.volS = mk(w2, h2); this.volT = mk(w2, h2);
    this.depthH = this.tex(w2, h2, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    const fb = (col, dep) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, col, 0); if (dep) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dep, 0); return f; };
    for (const k of ['fbScene', 'fbComp', 'fbCompD', 'fb1', 'fb1b', 'fb2', 'fb2b']) if (this[k]) gl.deleteFramebuffer(this[k]);
    this.fbScene = fb(this.sceneT, this.depthT); this.fbComp = fb(this.compT); this.fbCompD = fb(this.compT, this.depthT);
    this.fb1 = fb(this.b1); this.fb1b = fb(this.b1b); this.fb2 = fb(this.b2); this.fb2b = fb(this.b2b);
    if (this.fbVol) gl.deleteFramebuffer(this.fbVol);
    this.fbVol = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbVol);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.volS, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.volT, 0);
    this.fbDH = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbDH); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthH, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // camera: orbit about a target in front of the tank; follow keeps the target on a fish
  camera() {
    const c = this.cam, a = this.W / this.H, fov = 0.62;
    if (c.follow && !c.follow.dead) {
      const f = c.follow;
      c.tx += (f.x - c.tx) * 0.06; c.ty += (f.y - c.ty) * 0.06; c.tz += (f.z - c.tz) * 0.06;
    }
    const fitW = (LX * 0.5 + 0.06) / (Math.tan(fov / 2) * a), fitH = (LY * 0.5 + 0.2) / Math.tan(fov / 2);
    const dist = c.dist != null ? c.dist : Math.max(fitW, fitH) / c.zoom + (c.tz);   // c.dist: camera inside the water (diver view)
    const e = [c.tx + Math.sin(c.yaw) * Math.cos(c.pitch) * dist, c.ty + Math.sin(c.pitch) * dist, c.tz - Math.cos(c.yaw) * Math.cos(c.pitch) * dist];
    this.eye = e;
    const V = m4.look(e, [c.tx, c.ty, c.tz], [0, 1, 0]), Pm = m4.persp(fov, a, 0.03, 30);
    this.VP = m4.mul(Pm, V); this.invVP = m4.inv(this.VP);
    this.pxScale = this.H / (2 * Math.tan(fov / 2));
  }

  project(x, y, z) {
    const m = this.VP, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w <= 0) return null;
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.canvas.clientWidth, (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5)) * this.canvas.clientHeight, w];
  }
  pick(px, py) {
    let best = null, bd = 1e9;
    for (const f of this.sim.biota.fish) {
      const p = this.project(f.x, f.y, f.z); if (!p) continue;
      const r = Math.max(10, f.L * this.pxScale / p[2] * 0.6) + 6;
      const d = Math.hypot(p[0] - px, p[1] - py);
      if (d < r && d / r - 1 / p[2] * 0.01 < bd) { bd = d / r; best = f; }
    }
    return best;
  }

  // ---------------------------------------------------------------- per-frame uploads
  uploadFields() {
    const gl = this.gl, env = this.sim.viewEnv;              // M9: field overlays show the crest section
    env.packRender(this.fA, this.fB);
    gl.bindTexture(gl.TEXTURE_2D, this.texA); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NY, gl.RGBA, gl.FLOAT, this.fA);
    gl.bindTexture(gl.TEXTURE_2D, this.texB); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NY, gl.RGBA, gl.FLOAT, this.fB);
    for (let i = 0; i < NX; i++) { this.sed[i * 4] = env.OPD[i]; this.sed[i * 4 + 1] = env.RPD[i]; this.sed[i * 4 + 2] = Math.min(1, env.MAT[i]); this.sed[i * 4 + 3] = env.SOC[i]; }
    gl.bindTexture(gl.TEXTURE_2D, this.sedTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, 1, gl.RGBA, gl.FLOAT, this.sed);
    // living surface: every cell takes the state of the benthic patch nearest to it (rock interiors included, so the
    // linear filter has the right value at the rock face)
    const bn = this.sim.benthos, envB = this.sim.viewEnv, vs = envB.sec || 0;
    if (bn && envB.nearWater) {
      if (!this.patchOf || this.patchOf.length !== NX * NY) {
        this.patchOf = new Int32Array(NX * NY).fill(-1);
        const own = new Int32Array(NX * NY).fill(-1); for (let k = 0; k < bn.n; k++) if (!bn.psec || bn.psec[k] === vs) own[bn.cell[k]] = k;
        for (let c = 0; c < NX * NY; c++) { const w = envB.nearWater[c]; this.patchOf[c] = w >= 0 ? own[w] : -1; }
        // water cells away from any surface: nearest patch by search along the column below
        for (let c = 0; c < NX * NY; c++) if (this.patchOf[c] < 0) { for (let d = c; d >= 0; d -= NX) if (own[d] >= 0) { this.patchOf[c] = own[d]; break; } }
      }
      const B = this.ben, tm = P.turfMax;
      for (let c = 0; c < NX * NY; c++) {
        const k = this.patchOf[c], o = c * 4;
        if (k < 0) { B[o] = B[o + 1] = B[o + 2] = B[o + 3] = 0; continue; }
        B[o] = Math.min(1, bn.turf[k] / tm * 2.2); B[o + 1] = bn.cca[k]; B[o + 2] = Math.min(1, bn.mat[k] / tm * 4); B[o + 3] = bn.def[k];
      }
      gl.bindTexture(gl.TEXTURE_2D, this.benTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NY, gl.RGBA, gl.FLOAT, B);
    }
  }

  setLens(name, data) {
    this.lens = name;
    if (data) {
      const gl = this.gl;
      this.lensData.set(data);
      gl.bindTexture(gl.TEXTURE_2D, this.lensTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NX, NY, gl.RG, gl.FLOAT, this.lensData);
    }
  }

  /** True if f is on screen (used by the monitor's display copy for behaviour level of detail). */
  onScreen(f) {
    const M = this.VP; if (!M) return true;
    const x = f.x, y = f.y, z = f.z, w = M[3] * x + M[7] * y + M[11] * z + M[15]; if (w <= 0.02) return false;
    const cx = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w, cy = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
    return cx > -1.15 && cx < 1.15 && cy > -1.15 && cy < 1.15;
  }
  fishInstances() {
    const sim = this.sim, I = this.inst, W = FISH_TEX_W * 4;
    let n = 0;
    const put = (f, dead, ph, pos, yaw, pitch, roll, amp, turn, sel) => {
      if (n >= MAX_INST) return;
      const o = n * W, p = f.ph;
      I[o] = pos[0]; I[o + 1] = pos[1]; I[o + 2] = pos[2]; I[o + 3] = Math.max(0.006, f.L);
      I[o + 4] = yaw; I[o + 5] = pitch; I[o + 6] = roll; I[o + 7] = ph;
      I[o + 8] = amp; I[o + 9] = turn; I[o + 10] = (dead ? 1 : 0) + (f.male ? 4 : 0); I[o + 11] = dead ? 0.3 : (f.health ?? 1);
      const juv = f.mature === false ? 1 : 0;
      I[o + 12] = p.depthR; I[o + 13] = p.widthR; I[o + 14] = p.head; I[o + 15] = p.depthPos;
      const fins = f.finN ?? 1;
      I[o + 16] = p.peduncle; I[o + 17] = p.fork; I[o + 18] = fins ? p.caudal : 0; I[o + 19] = fins > 1 ? p.dorsalH : 0;
      I[o + 20] = p.dorsalL; I[o + 21] = fins > 2 ? p.analS : 0; I[o + 22] = p.pectS; I[o + 23] = p.eye * (1 + 0.5 * juv);
      I[o + 24] = p.hue; I[o + 25] = p.sat * (1 - 0.5 * juv); I[o + 26] = juv ? Math.min(0.85, p.lum + 0.15) : p.lum; I[o + 27] = p.hue2;
      I[o + 28] = p.bars; I[o + 29] = p.stripes; I[o + 30] = p.spots; I[o + 31] = p.patFreq;
      const swimmer = !f.body || (f.cap && f.cap.swimBL >= 1);   // fish-like skin only on swimmers
      I[o + 32] = p.contrast * (juv ? 0.5 : 1) * (swimmer ? 1 : 0.35); I[o + 33] = p.counter; I[o + 34] = swimmer ? p.irid : 0; I[o + 35] = p.finHue;
      I[o + 36] = f.male && f.mature ? p.ornament : 0; I[o + 37] = Math.min(1, f.infected || 0); I[o + 38] = sel ? 1 : 0;
      // organ bodies: trunk outline from the segment genes, and every fin is drawn from its own organ gene (render-parts)
      const prof = !dead && f.body && f.body.prof;
      I[o + 39] = prof ? 1 : 0;
      if (prof) { for (let k = 0; k < 32; k++) I[o + 40 + k] = prof[k]; I[o + 18] = 0; I[o + 19] = 0; I[o + 21] = 0; I[o + 22] = 0; }
      n++;
    };
    let np = 0;
    // level of detail: animals off screen are skipped; organ parts (fins, limbs, tentacles) are packed only for animals
    // at least LOD_PX pixels long on screen (smaller ones draw their gene-shaped trunk alone). Packing every organ of
    // ~3000 animals on the CPU each frame was what made the monitor slow (2026-12-06).
    const M = this.VP, ps = this.pxScale || 500, sel0 = sim.selected, follow = this.cam && this.cam.follow;
    const pxLen = (x, y, z, L) => {
      if (!M) return 1e9;
      const w = M[3] * x + M[7] * y + M[11] * z + M[15]; if (w <= 0.02) return -1;
      const cx = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w, cy = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
      const r = L * ps / w, m = 1 + 2 * r / Math.max(1, this.H * 0.5);
      return cx < -m || cx > m || cy < -m || cy > m ? -1 : r;
    };
    for (const f of sim.biota.fish) {
      const px = f === sel0 || f === follow ? 1e9 : pxLen(f.x, f.y, f.z, Math.max(0.006, f.L));
      if (px < 0) continue;
      let amp = 0.06 + Math.min(0.12, f.U / Math.max(0.01, f.L) * 0.03);
      let roll = Math.max(-0.5, Math.min(0.5, -f.turn * 0.12)), pitch = f.pitch;
      if (f.body) {
        // grown bodies: no undulation without a tail fin; radial/sessile bodies stand upright; walkers stay level
        if (!f.cap || f.cap.swimBL < 1) amp *= 0.15;
        if (f.body.radial) { pitch = Math.PI / 2; roll = 0; }
        else if (f.benthic) { pitch = 0; roll = 0; }
      }
      const ck = f.body ? (f.colony ?? (f.colony = colonyKind(f))) : 0;
      if (ck) { if (px >= 3) np = packColony(this.partInst, np, f, ck, this.time || 0); continue; }   // coral / sponge colony
      put(f, false, f.phase, [f.x, f.y, f.z], f.yaw, pitch, roll, amp, Math.max(-3, Math.min(3, f.turn)), f === sim.selected);
      if (f.body && px >= LOD_PX) np = packParts(this.partInst, np, f, [f.x, f.y, f.z], f.yaw, pitch, roll, this.time || 0, amp, Math.max(-3, Math.min(3, f.turn)));
    }
    for (const pl of sim.biota.plants) if (pl.type >= 2) np = packPlant(this.partInst, np, pl, this.time || 0);
    this.nParts = np;
    for (const co of sim.biota.corpses) {
      const sand = sim.ter.sandAt(co.x, co.z);
      const settled = Math.min(1, Math.max(0, 1 - (co.y - sand) / 0.3));
      put(co, true, 0, [co.x, co.y, co.z], co.yaw, 0, Math.PI * 0.5 * (0.4 + 0.6 * settled), 0, 0, false);
    }
    this.nInst = n;
    const gl = this.gl;
    if (this.nParts) { gl.bindTexture(gl.TEXTURE_2D, this.partTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PART_W * PART_ROW, Math.ceil(this.nParts / PART_ROW), gl.RGBA, gl.FLOAT, this.partInst, 0); }
    gl.bindTexture(gl.TEXTURE_2D, this.instTex);
    if (n) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FISH_TEX_W, n, gl.RGBA, gl.FLOAT, I, 0);
  }

  plantGeometry(t) {
    // ribbon-bladed forms (0 seagrass, 1 Dictyota): each blade is a centreline bent by the local flow, swept with a
    // three-vertex cupped cross-section (so blades have a midline and catch light like real leaves), twisted by the
    // curl gene; Dictyota forks dichotomously (branch gene). Colour comes from the shoot's pigment genes.
    const sim = this.sim, env = sim.viewEnv, V = this.plantV, idx = [], cap = V.length / 14;
    let nv = 0;
    const ribbon = (pl, b, x, y, z, ang, angZ, len, w, s0, s1, segs, depth, age, tipFlag) => {
      const sg = pl.type === 0, g = pl.g || {};
      const segL = len / segs, base0 = nv, curl = g.curl ?? 0.2;
      const cupK = 0.12 + 0.3 * curl;
      for (let k = 0; k <= segs; k++) {
        if (nv + 3 >= cap) break;
        const u = k / segs, s = s0 + (s1 - s0) * u;
        const fu = env.sample(env.u, x, Math.min(LY - 0.02, y)), fw = env.sample(env.v, x, Math.min(LY - 0.02, y));
        // width profile: seagrass straps keep their width to a rounded tip; Dictyota straps narrow slightly and fork
        let width = w * (sg ? (s > 0.93 ? Math.sqrt(Math.max(0.05, 1 - ((s - 0.93) / 0.07) ** 2)) : 1 - 0.12 * s) : (u === 1 && depth >= 0 ? 0.55 : 1 - 0.15 * u));
        if (s1 >= 1 && u === 1) width *= sg ? 0.15 : 0.5;
        width *= 1 + 0.12 * curl * Math.sin(s * 40 + b.phase);   // undulate margins
        const tw = b.twist + s * (0.4 + 4 * curl);
        const dirx = Math.sin(ang), diry = Math.cos(ang) * Math.cos(angZ), dirz = Math.sin(angZ);
        const wx = Math.cos(tw) * width * 0.5, wz = Math.sin(tw) * width * 0.5;
        let nx = diry * wz, ny = dirz * wx - dirx * wz, nz = -diry * wx;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        const cup = width * cupK, wl = Math.hypot(wx, wz) || 1, ux = wx / wl, uz = wz / wl;
        const meta = [age, tipFlag, 0, s, pl.type, pl.epi, g.pig ?? (sg ? 0 : 0.5), g.lum ?? 0.5];
        const o = nv * 14;
        V.set([x - wx, y, z - wz, nx - ux * 0.55, ny, nz - uz * 0.55, age, tipFlag, 0, s, pl.type, pl.epi, meta[6], meta[7]], o);
        V.set([x + nx * cup, y + ny * cup, z + nz * cup, nx, ny, nz, age, tipFlag, 0.5, s, pl.type, pl.epi, meta[6], meta[7]], o + 14);
        V.set([x + wx, y, z + wz, nx + ux * 0.55, ny, nz + uz * 0.55, age, tipFlag, 1, s, pl.type, pl.epi, meta[6], meta[7]], o + 28);
        nv += 3;
        if (k === segs) break;
        // flexural bending under drag + buoyant restoring moment + wave sway (tough blades bend less)
        const stiff = 0.25 + 0.35 * (g.tough ?? 0.4);
        const sway = Math.sin(t * (sg ? 1.3 : 0.9) + b.phase + x * 3) * 0.05 * (sg ? 1 : 1.6);
        ang += ((fu * 9 + sway) * (0.25 + s) * (1.2 - stiff) - (ang - b.ang * 0.6) * stiff) * 0.5;
        angZ += Math.sin(t * 0.7 + b.phase * 2) * 0.02;
        ang = Math.max(-1.3, Math.min(1.3, ang));
        x += Math.sin(ang) * segL; y += Math.cos(ang) * Math.cos(angZ) * segL + fw * segL * 2; z += Math.sin(angZ) * segL;
        y = Math.min(y, LY - 0.01);
      }
      const rows = (nv - base0) / 3;
      for (let k = 0; k < rows - 1; k++) { const a = base0 + k * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
      return [x, y, z, ang, angZ];
    };
    for (const pl of sim.biota.plants) {
      if (pl.type >= 2) continue;
      const sg = pl.type === 0, g = pl.g || {};
      for (let bi = 0; bi < pl.blades.length; bi++) {
        const b = pl.blades[bi];
        if (nv + 60 >= cap) break;
        const bx = pl.x + Math.cos(b.twist) * 0.012, bz = pl.z + Math.sin(b.twist) * 0.01;
        const age = Math.min(1, b.age / 40), tip = b.tip < 0.05 ? 1 : 0;
        const ang0 = b.ang * 0.6, angZ0 = Math.sin(b.twist * 1.3) * 0.15;
        if (sg) { ribbon(pl, b, bx, pl.yb - 0.005, bz, ang0, angZ0, b.len, b.w, 0, 1, 8, 0, age, tip); continue; }
        // Dictyota: dichotomous forks (each fork narrower), number of fork levels from the branch gene
        const levels = Math.round(2 * (g.branch ?? 0.6));
        const fork = (x, y, z, ang, angZ, s0, w, lvl) => {
          const last = lvl >= levels, s1 = last ? 1 : s0 + (1 - s0) * 0.45;
          const e = ribbon(pl, b, x, y, z, ang, angZ, b.len * (s1 - s0), w, s0, s1, last ? 5 : 3, lvl, age, tip);
          if (last) return;
          const spread = 0.22 + 0.25 * (g.branch ?? 0.6);
          fork(e[0], e[1], e[2], e[3] - spread, e[4] - 0.1, s1, w * 0.78, lvl + 1);
          fork(e[0], e[1], e[2], e[3] + spread, e[4] + 0.1, s1, w * 0.78, lvl + 1);
        };
        fork(bx, pl.yb - 0.005, bz, ang0, angZ0, 0, b.w, 0);
      }
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.plantVB); gl.bufferData(gl.ARRAY_BUFFER, V.subarray(0, nv * 14), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.plantIB); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.DYNAMIC_DRAW);
    this.plantN = idx.length;
  }

  particles(dt) {
    const sim = this.sim, env = sim.viewEnv, F = env.f, B = this.pts, envAt = o => sim.biota.envOf(o);
    let n = 0;
    const push = (x, y, z, s, r, g, b, a, k) => { if (n >= this.ptsMax) return; const o = n * 9; B[o] = x; B[o + 1] = y; B[o + 2] = z; B[o + 3] = s; B[o + 4] = r; B[o + 5] = g; B[o + 6] = b; B[o + 7] = a; B[o + 8] = k; n++; };
    const rnd = Math.random;
    const vis = (x, y) => { const c = env.cellAt(x, y); return !env.solid[c]; };
    // marine snow: advected by the resolved flow, sinking at ~5 m d⁻¹ (scaled to view)
    for (const p of this.snow) {
      const e = envAt(p), u = e.sample(e.u, p.x, p.y), v = e.sample(e.v, p.x, p.y);
      p.x += (u + (rnd() - 0.5) * 0.004) * dt; p.y += (v - 0.0016) * dt; p.z += (rnd() - 0.5) * 0.004 * dt;
      if (p.y < 0 || p.y > LY || p.x < 0 || p.x > LX || p.z < 0 || p.z > LZ || e.solid[e.cellAt(p.x, p.y)] || p.y < sim.ter.sandAt(p.x, p.z)) {
        p.x = rnd() * LX; p.y = 0.15 + rnd() * (LY - 0.17); p.z = rnd() * LZ; continue;
      }
      const det = e.f.DET[e.cellAt(p.x, p.y)] + e.f.BAC[e.cellAt(p.x, p.y)];
      const a = Math.min(0.9, 0.12 + det * 0.04) * (p.b < 0.5 ? 0.6 : 1);
      push(p.x, p.y, p.z, p.s, 0.75, 0.72, 0.62, a, 0);
    }
    // copepods: shown where the zooplankton field is dense; erratic hop–sink swimming
    for (let i = 0; i < this.zoop.length; i++) {
      const p = this.zoop[i];
      const c = env.cellAt(p.x, p.y);
      const z = F.ZOO[c];
      p.hop -= dt;
      if (p.hop < 0) { p.hop = 0.3 + rnd() * 1.5; const a = rnd() * 6.28, b = rnd() * 6.28; p.vx = Math.cos(a) * 0.05; p.vy = Math.sin(a) * 0.04 + 0.01; p.vz = Math.cos(b) * 0.03; }
      p.vx *= 0.9; p.vy = p.vy * 0.9 - 0.0003; p.vz *= 0.9;
      p.x += (p.vx + env.sample(env.u, p.x, p.y)) * dt; p.y += (p.vy + env.sample(env.v, p.x, p.y)) * dt; p.z += p.vz * dt;
      if (p.x < 0 || p.x > LX || p.y < 0.05 || p.y > LY || p.z < 0 || p.z > LZ || env.solid[c]) { p.x = rnd() * LX; p.y = 0.2 + rnd() * (LY - 0.3); p.z = rnd() * LZ; continue; }
      const show = Math.min(1, z / 0.9) * (i / this.zoop.length < Math.min(1, z / 0.6) ? 1 : 0);
      if (show > 0.02) push(p.x, p.y, p.z, 0.0022, 1, 1, 1, show, 1);
    }
    // bubbles from the airstone (rise velocity ~0.25 m s⁻¹ with helical wobble)
    if (P.airRate > 0) {
      const ay = sim.ter.sandAt(EQUIP.air.x, 0.62) + 0.04;
      for (const b of this.bub) {
        if (b.y < 0) { if (rnd() < 0.08 * P.airRate) { b.y = ay; b.x = EQUIP.air.x + (rnd() - 0.5) * 0.02; b.z = 0.62 + (rnd() - 0.5) * 0.02; } continue; }
        b.y += (0.22 + b.s * 20) * dt; b.w += dt * 9;
        b.x += Math.cos(b.w) * 0.02 * dt + env.sample(env.u, b.x, Math.min(LY - 0.02, b.y)) * dt; b.z += Math.sin(b.w) * 0.02 * dt;
        if (b.y > LY) { b.y = -1; continue; }
        push(b.x, b.y, b.z, b.s, 1, 1, 1, 0.8, 2);
      }
    }
    // pellets and eggs
    for (const p of sim.biota.pellets) if (p.E > 0) push(p.x, p.y, p.z, 0.0045, 0.55, 0.33, 0.16, 1, 3);
    for (const e of sim.biota.eggs) if (!e.dead) push(e.x, e.y, e.z, 0.0035, 0.95, 0.75, 0.35, 0.9, 4);
    // flow tracers for the flow lens
    if (this.lens === 'flow') {
      for (const p of this.trc) {
        const u = env.sample(env.u, p.x, p.y), v = env.sample(env.v, p.x, p.y);
        p.x += u * dt * 1.5; p.y += v * dt * 1.5; p.age -= dt;
        if (p.age < 0 || p.x < 0 || p.x > LX || p.y < 0 || p.y > LY || !vis(p.x, p.y)) { p.x = rnd() * LX; p.y = rnd() * LY; p.age = 2 + rnd() * 4; continue; }
        const sp = Math.hypot(u, v);
        push(p.x, p.y, 0.27, 0.003, 1, 1, 1, Math.min(1, 0.3 + sp * 12) * Math.min(1, p.age), 5);
      }
    }
    this.nPts = n;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ptsVB); gl.bufferData(gl.ARRAY_BUFFER, B.subarray(0, n * 9), gl.DYNAMIC_DRAW);
  }

  shadows() {
    const sim = this.sim, S = this.shd;
    let n = 0;
    for (const f of sim.biota.fish) { if (n >= S.length / 4) break; S[n * 4] = f.x; S[n * 4 + 1] = f.z; S[n * 4 + 2] = f.L * 0.6 + 0.01 * (f.y - sim.ter.sandAt(f.x, f.z)); S[n * 4 + 3] = 0.55; n++; }
    for (const pl of sim.biota.plants) { if (n >= S.length / 4) break; S[n * 4] = pl.x; S[n * 4 + 1] = pl.z; S[n * 4 + 2] = 0.02 + pl.top * 0.15; S[n * 4 + 3] = 0.35; n++; }
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB); gl.viewport(0, 0, 256, 80);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.progs.shd.p);
    gl.bindVertexArray(this.shdVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shdVB); gl.bufferData(gl.ARRAY_BUFFER, S.subarray(0, n * 4), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.disable(gl.BLEND);
  }

  // ---------------------------------------------------------------- draw
  // GPU stage timing (EXT_disjoint_timer_query_webgl2), sampled every 20th frame; results in this.gpuMs
  gpuBegin(label) {
    const gl = this.gl;
    if (this.tq === undefined) this.tq = gl.getExtension('EXT_disjoint_timer_query_webgl2') || null;
    if (!this.tq || this.frame % 20 !== 0) return;
    if (this.qOpen) gl.endQuery(this.tq.TIME_ELAPSED_EXT);
    const q = gl.createQuery(); gl.beginQuery(this.tq.TIME_ELAPSED_EXT, q); this.qOpen = q;
    (this.qPend = this.qPend || []).push([label, q]);
  }
  gpuEnd() {
    const gl = this.gl;
    if (this.qOpen) { gl.endQuery(this.tq.TIME_ELAPSED_EXT); this.qOpen = null; }
    if (!this.qPend) return;
    this.gpuMs = this.gpuMs || {};
    this.qPend = this.qPend.filter(([l, q]) => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
      if (!gl.getParameter(this.tq.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.gpuMs[l] = +(((this.gpuMs[l] || ms) * 0.7 + ms * 0.3)).toFixed(2); }
      gl.deleteQuery(q); return false;
    });
  }
  render(dtReal) {
    const gl = this.gl, sim = this.sim, env = sim.env, d = env.diag;
    this.time += dtReal; this.frame++;
    this.resize(); this.camera();
    if (this.frame % 2 === 0 || !this.fieldsOnce) { this.uploadFields(); this.fieldsOnce = true; }
    this.fishInstances(); this.plantGeometry(this.time); this.particles(Math.min(0.05, dtReal)); this.shadows();

    // optical state from the simulation: lamp spectrum (reef LEDs ~14 000 K + royal blue) and moonlight
    const lvl = env.lightLevel, moon = (1 - lvl) * Math.min(1, P.moonPAR / 0.5);
    const lampK = [0.70, 0.86, 1.25], moonK = [0.10, 0.16, 0.32];
    const par = P.lampPAR / 400;
    // display-only grading (showcase): a visible blue night floor and an exposure gain; the simulation is untouched
    const vw = this.view || { floor: 0, gain: 1, amb: 1 };
    const lvlV = Math.max(lvl, vw.floor), nightK = [0.66, 0.74, 1.0];
    const lamp = lampK.map((c, i) => c * lvl * 3.2 * par + nightK[i] * (lvlV - lvl) * 3.2 * par + moonK[i] * moon * 0.35);
    const kdm = d.kd || 0.12;
    const Kd = [0.36 + kdm * 0.6, 0.07 + kdm * 0.8, 0.03 + kdm];
    const amb = lamp.map((c, i) => (c * 0.05 + [0.004, 0.007, 0.012][i]) * vw.amb);
    const exposure = 1.0 / (0.12 + 0.88 * Math.pow(lvlV * par + moon * 0.06, 0.7)) * 0.55 * vw.gain;
    this.exposure = this.exposure ? this.exposure + (exposure - this.exposure) * 0.04 : exposure;

    const setCommon = (pr) => {
      const u = pr.u;
      gl.useProgram(pr.p);
      if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, this.VP);
      if (u.uCam) gl.uniform3fv(u.uCam, this.eye);
      if (u.uTime) gl.uniform1f(u.uTime, this.time);
      if (u.uLamp) gl.uniform3fv(u.uLamp, lamp);
      if (u.uAmb) gl.uniform3fv(u.uAmb, amb);
      if (u.uKd) gl.uniform3fv(u.uKd, Kd);
      if (u.uSurfY) gl.uniform1f(u.uSurfY, LY);
      if (u.uVivid) gl.uniform1f(u.uVivid, vw.vivid || 0);
      if (u.uShadow) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.uShadow, 7); }
    };
    const bindTex = (pr, name, tex, unit) => { if (pr.u[name] == null) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(pr.u[name], unit); };
    const drawMesh = (m) => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0); };

    // ---- opaque scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbScene); gl.viewport(0, 0, this.W, this.H);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    // near-to-far so the depth test rejects hidden pixels before their (expensive) shading runs
    this.gpuBegin('fish');
    let pr;
    if (this.nInst) {
      pr = this.progs.fish; setCommon(pr); bindTex(pr, 'uInst', this.instTex, 2);
      gl.bindVertexArray(this.fishVao); gl.drawElementsInstanced(gl.TRIANGLES, this.fishN, gl.UNSIGNED_SHORT, 0, this.nInst);
    }
    if (this.nParts) {
      pr = this.progs.part; setCommon(pr); bindTex(pr, 'uPart', this.partTex, 2);
      gl.bindVertexArray(this.partVao); gl.drawElementsInstanced(gl.TRIANGLES, this.partN, gl.UNSIGNED_SHORT, 0, this.nParts);
    }
    this.gpuBegin('rock');
    pr = this.progs.rock; setCommon(pr); bindTex(pr, 'uBen', this.benTex, 3); drawMesh(this.rockMesh);
    pr = this.progs.equip; setCommon(pr); gl.uniform1f(pr.u.uHeat, env.heaterState ? 1 : 0.0); gl.uniform1f(pr.u.uLampGlow, lvl); drawMesh(this.equipMesh);
    this.gpuBegin('opaque');
    pr = this.progs.sand; setCommon(pr); bindTex(pr, 'uSed', this.sedTex, 0); drawMesh(this.sandMesh);
    pr = this.progs.section; setCommon(pr); bindTex(pr, 'uSed', this.sedTex, 0); bindTex(pr, 'uSandFront', this.sandFront, 1); drawMesh(this.sectionMesh);
    pr = this.progs.wall; setCommon(pr); drawMesh(this.wallMesh);
    this.gpuBegin('plants');
    if (this.plantN) { pr = this.progs.plant; setCommon(pr); gl.bindVertexArray(this.plantVao); gl.drawElements(gl.TRIANGLES, this.plantN, gl.UNSIGNED_INT, 0); }
    // ---- volume
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbComp); gl.disable(gl.DEPTH_TEST);
    this.gpuBegin('volume');
    // in-water scattering is soft, so it is marched at half resolution and composited with a depth-aware upsample
    const room = [0.004 + lamp[0] * 0.004, 0.005 + lamp[1] * 0.005, 0.007 + lamp[2] * 0.006];
    const [vw2, vh2] = this.bs;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbScene); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbDH);
    gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, vw2, vh2, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbVol); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); gl.viewport(0, 0, vw2, vh2);
    pr = this.progs.volHalf; setCommon(pr);
    bindTex(pr, 'uDepth', this.depthH, 1); bindTex(pr, 'uFA', this.texA, 2); bindTex(pr, 'uFB', this.texB, 3);
    gl.uniformMatrix4fv(pr.u.uInvVP, false, this.invVP); gl.uniform1f(pr.u.uFrame, this.frame % 64);
    gl.uniform1f(pr.u.uBubble, P.airRate > 0 ? 0.05 : 0);
    gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbComp); gl.viewport(0, 0, this.W, this.H);
    pr = this.progs.volComp; setCommon(pr);
    bindTex(pr, 'uScene', this.sceneT, 0); bindTex(pr, 'uDepth', this.depthT, 1); bindTex(pr, 'uS', this.volS, 2); bindTex(pr, 'uT', this.volT, 3); bindTex(pr, 'uDH', this.depthH, 4);
    gl.uniform3fv(pr.u.uRoom, room);
    gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // ---- forward: surface, lens, particles (depth-tested, no depth write)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbCompD);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.gpuBegin('surface');
    pr = this.progs.surf; setCommon(pr); drawMesh(this.surfMesh);
    const lensTarget = this.lens !== 'none' ? 1 : 0;
    this.lensA += (lensTarget - this.lensA) * 0.12;
    if (this.lensA > 0.01 && this.lensCmap) {
      pr = this.progs.lens; setCommon(pr); bindTex(pr, 'uLens', this.lensTex, 0); bindTex(pr, 'uCmap', this.cmapTex[this.lensCmap], 1);
      gl.uniform1f(pr.u.uLensA, this.lensA * 0.82); gl.uniform4fv(pr.u.uLensRange, [this.lensContours || 10, 0, 0, 0]);
      drawMesh(this.lensMesh);
    }
    if (this.nPts) {
    this.gpuBegin('points');
      pr = this.progs.pts; setCommon(pr);
      gl.uniform1f(pr.u.uPx, this.pxScale);
      gl.uniform3fv(pr.u.uKc, [0.32, 0.075, 0.035]);
      gl.bindVertexArray(this.ptsVao); gl.drawArrays(gl.POINTS, 0, this.nPts);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    // ---- bloom
    const full = (prog, fb, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    const [w2, h2, w4, h4] = this.bs;
    this.gpuBegin('bloom');
    pr = this.progs.bright; gl.useProgram(pr.p); bindTex(pr, 'uT', this.compT, 0); gl.uniform1f(pr.u.uExp, this.exposure); full(pr, this.fb1, w2, h2);
    pr = this.progs.blur; gl.useProgram(pr.p);
    bindTex(pr, 'uT', this.b1, 0); gl.uniform2f(pr.u.uD, 1 / w2, 0); full(pr, this.fb1b, w2, h2);
    bindTex(pr, 'uT', this.b1b, 0); gl.uniform2f(pr.u.uD, 0, 1 / h2); full(pr, this.fb1, w2, h2);
    bindTex(pr, 'uT', this.b1, 0); gl.uniform2f(pr.u.uD, 2 / w2, 0); full(pr, this.fb2, w4, h4);
    bindTex(pr, 'uT', this.b2, 0); gl.uniform2f(pr.u.uD, 0, 2 / h4); full(pr, this.fb2b, w4, h4);
    bindTex(pr, 'uT', this.b2b, 0); gl.uniform2f(pr.u.uD, 2 / w4, 0); full(pr, this.fb2, w4, h4);
    bindTex(pr, 'uT', this.b2, 0); gl.uniform2f(pr.u.uD, 0, 2 / h4); full(pr, this.fb2b, w4, h4);
    // ---- final
    this.gpuBegin('final');
    pr = this.progs.final; gl.useProgram(pr.p);
    bindTex(pr, 'uT', this.compT, 0); bindTex(pr, 'uB1', this.b1, 1); bindTex(pr, 'uB2', this.b2b, 2);
    gl.uniform1f(pr.u.uExp, this.exposure); gl.uniform1f(pr.u.uTime, this.time); gl.uniform2f(pr.u.uRes, this.W, this.H); gl.uniform1f(pr.u.uSat, (this.view && this.view.sat) || 1);
    full(pr, null, this.W, this.H);
    this.gpuEnd();
    gl.bindVertexArray(null);
  }
}
export { COMMON, VS_FISH, FS_FISH };
