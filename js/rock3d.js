// The rock as a solid volume, shared by the renderer and the physics so that the stone you see is the stone animals
// touch (2026-12-19, notebook 69). The section model keeps the rock as a silhouette map h(x, y) (terrain.rockH); the
// renderer has always drawn it as two shells bulging out of the ROCK_Z plane, with a smoothed outline and fine relief.
// Until now the physics used a simpler front-face formula on the raw map, so settled animals sat up to ~6 cm inside
// the drawn stone and swimmers could clip into its bulge. Here both use one surface:
//   front(x, y) = ROCK_Z - [rockFront(hs) (1 + 0.25 det) + 0.06 hb rockRoll(hs)],  back(x, y) = ROCK_Z + rockBack(hs)
// with hs, hb the silhouette map blurred at radius 3 and 8 cells and det the relief noise; inside the rock where
// hs >= ROCK_RIM and front < z < back. Pure geometry from the terrain: deterministic, nothing saved.
import { LX, LY, ROCK_W, ROCK_H, ROCK_Z, ROCK_RIM, rockFront, rockBack, rockRoll } from './terrain.js';

function blur(src, W, H, rad) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H), k = [];
  for (let d = -rad; d <= rad; d++) k.push(Math.exp(-(d * d) / (2 * (rad / 2) ** 2)));
  const ks = k.reduce((a, b) => a + b, 0);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let d = -rad; d <= rad; d++) s += src[j * W + Math.min(W - 1, Math.max(0, i + d))] * k[d + rad]; tmp[j * W + i] = s / ks; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let d = -rad; d <= rad; d++) s += tmp[Math.min(H - 1, Math.max(0, j + d)) * W + i] * k[d + rad]; out[j * W + i] = s / ks; }
  return out;
}

/** The rock volume of a terrain (cached on it, non-enumerable). */
export function rock3d(ter) {
  if (ter._rock3d) return ter._rock3d;
  const W = ROCK_W, H = ROCK_H, hs = blur(ter.rockH, W, H, 3), hb = blur(ter.rockH, W, H, 8);
  const bf = new Float32Array(W * H), bb = new Float32Array(W * H);
  for (let n = 0; n < W * H; n++) {
    const h = hs[n], det = ter.rock[n * 4 + 3] / 255 - 0.5;
    bf[n] = rockFront(h) * (1 + 0.25 * det) + 0.06 * hb[n] * rockRoll(h);
    bb[n] = rockBack(h);
  }
  // bilinear sample of a cell-centred map at (x, y) in metres
  const samp = (a, x, y) => {
    const fx = Math.min(W - 1.001, Math.max(0, x / LX * W - 0.5)), fy = Math.min(H - 1.001, Math.max(0, y / LY * H - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, o = j * W + i;
    return (a[o] * (1 - u) + a[o + 1] * u) * (1 - v) + (a[o + W] * (1 - u) + a[o + W + 1] * u) * v;
  };
  // cells whose 2x2 bilinear support can reach hs >= ROCK_RIM: columns/rows outside this box are rock-free (exact: a
  // convex combination of values all below ROCK_RIM - 1e-4 stays below ROCK_RIM)
  let i0 = W, i1 = -1, j0 = H, j1 = -1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (hs[j * W + i] >= ROCK_RIM - 1e-4) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  const R = {
    hs, hb, bf, bb, f: 0, b: 0,
    /** depth() that also leaves the inflated faces in R.f (front - r) and R.b (back + r) when inside the rock's
     *  footprint: one set of bilinear weights for all three maps, same arithmetic as depth/front/back */
    probe(x, y, z, r) {
      const fx = Math.min(W - 1.001, Math.max(0, x / LX * W - 0.5)), fy = Math.min(H - 1.001, Math.max(0, y / LY * H - 0.5));
      const i = Math.floor(fx), j = Math.floor(fy);
      if (i > i1 || i + 1 < i0 || j > j1 || j + 1 < j0) return -1;
      const u = fx - i, v = fy - j, o = j * W + i, u1 = 1 - u, v1 = 1 - v;
      if (!((hs[o] * u1 + hs[o + 1] * u) * v1 + (hs[o + W] * u1 + hs[o + W + 1] * u) * v >= ROCK_RIM)) return -1;
      const f = ROCK_Z - ((bf[o] * u1 + bf[o + 1] * u) * v1 + (bf[o + W] * u1 + bf[o + W + 1] * u) * v) - r;
      const b = ROCK_Z + ((bb[o] * u1 + bb[o + 1] * u) * v1 + (bb[o + W] * u1 + bb[o + W + 1] * u) * v) + r;
      this.f = f; this.b = b;
      return z > f && z < b ? Math.min(z - f, b - z) : -1;
    },
    /** silhouette height (smoothed) at (x, y) */
    h: (x, y) => samp(hs, x, y),
    /** z of the front face at (x, y); ROCK_Z where there is no rock */
    front: (x, y) => samp(hs, x, y) >= ROCK_RIM ? ROCK_Z - samp(bf, x, y) : ROCK_Z,
    back: (x, y) => samp(hs, x, y) >= ROCK_RIM ? ROCK_Z + samp(bb, x, y) : ROCK_Z,
    /** signed depth of (x, y, z) inside the rock inflated by r (> 0: inside, by that much in z); -1 outside */
    depth(x, y, z, r = 0) {
      if (samp(hs, x, y) < ROCK_RIM) return -1;
      const f = ROCK_Z - samp(bf, x, y) - r, b = ROCK_Z + samp(bb, x, y) + r;
      return z > f && z < b ? Math.min(z - f, b - z) : -1;
    },
    /** outward unit normal of the front face at (x, y) */
    normal(x, y) {
      const e = 0.01, fz = (xx, yy) => ROCK_Z - samp(bf, xx, yy);
      const gx = (fz(x + e, y) - fz(x - e, y)) / (2 * e), gy = (fz(x, y + e) - fz(x, y - e)) / (2 * e), m = Math.hypot(gx, gy, 1);
      return [gx / m, gy / m, -1 / m];
    },
  };
  Object.defineProperty(ter, '_rock3d', { value: R, enumerable: false, configurable: true });
  return R;
}
