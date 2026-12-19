// Tank geometry: sand heightfield, live-rock formations, equipment, derived masks.
import { RNG, makeNoise } from './rng.js';
import { P } from './params.js';

export const NX = 96, NY = 45;
export const LX = 3.0, LZ = 0.9;
export const DX = LX / NX;            // 0.03125 m, square cells
export const LY = DX * NY;            // 1.40625 m water column
export const N = NX * NY;
export const VC = DX * DX * LZ;       // cell volume, m³

export const SAND_W = 256, SAND_D = 64;   // sand heightfield over x∈[0,LX], z∈[0,LZ]
export const ROCK_W = 384, ROCK_H = 180;  // rock silhouette map over x∈[0,LX], y∈[0,LY]
export const ROCK_Z = 0.62;               // render plane of the rockwork
// Rock relief: the front and back faces bulge out of the ROCK_Z plane as sqrt / power profiles of the silhouette
// height h, rolled smoothly to zero at the outline (h = ROCK_RIM) so the two faces meet in a rounded edge rather
// than a 2 cm step. Shared by the render mesh, larval settlement and the camera, so all three agree.
export const ROCK_RIM = 0.006;
export const rockRoll = h => { const t = Math.min(1, Math.max(0, (h - ROCK_RIM) / (0.06 - ROCK_RIM))); return t * t * (3 - 2 * t); };
export const rockFront = h => 0.30 * Math.sqrt(h) * rockRoll(h);
export const rockBack = h => 0.12 * Math.pow(h, 0.6) * rockRoll(h);

export const EQUIP = {
  nozzle: { x: 0.12, y: LY - 0.2 },
  intake: { x: 2.9, y0: 0.32, y1: 1.12 },
  heater: { x: 0.17, y0: 0.3, y1: 0.86 },
  sensor: { x: 1.5, y: 0.75 },
  air: { x: 1.58 },
};

export function buildTerrain(seed) {
  const rng = new RNG(seed * 7 + 3);
  const nz = makeNoise(seed * 13 + 1);

  // ---- sand heightfield (m)
  const sand = new Float32Array(SAND_W * SAND_D);
  for (let k = 0; k < SAND_D; k++) {
    for (let i = 0; i < SAND_W; i++) {
      const x = (i + 0.5) / SAND_W * LX, z = (k + 0.5) / SAND_D * LZ;
      const slope = 0.065 + 0.055 * (z / LZ);
      const dunes = 0.04 * (nz.fbm(x * 0.9 + 3.1, z * 1.3 + 7.7, 4) - 0.5);
      const mound = 0.03 * Math.exp(-(((x - 1.55) / 0.45) ** 2)) * (z / LZ);
      sand[k * SAND_W + i] = slope + dunes + mound;
    }
  }
  const sandAt = (x, z) => {
    const fx = Math.min(SAND_W - 1.001, Math.max(0, x / LX * SAND_W - 0.5));
    const fz = Math.min(SAND_D - 1.001, Math.max(0, z / LZ * SAND_D - 0.5));
    const i = Math.floor(fx), k = Math.floor(fz), tx = fx - i, tz = fz - k;
    const a = sand[k * SAND_W + i], b = sand[k * SAND_W + i + 1];
    const c = sand[(k + 1) * SAND_W + i], d = sand[(k + 1) * SAND_W + i + 1];
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  };

  // ---- rock formations: unions of perturbed ellipses minus caves
  const blobs = [], holes = [];
  const formation = (cx, w, h, n) => {
    const base = sandAt(cx, ROCK_Z);
    for (let k = 0; k < n; k++) {
      const t = k / Math.max(1, n - 1);
      const bx = cx + (rng.f() - 0.5) * w * 0.8;
      const height = base + h * (0.25 + 0.75 * Math.pow(1 - Math.abs(bx - cx) / w, 1.2) * (0.55 + 0.45 * rng.f()));
      const ry = 0.08 + rng.f() * 0.12 + t * 0.03;
      blobs.push({ cx: bx, cy: Math.max(base + 0.02, height - ry * 0.6), rx: 0.09 + rng.f() * 0.12, ry });
    }
    blobs.push({ cx, cy: base + 0.03, rx: w * 0.55, ry: 0.1 });
  };
  formation(0.82, 0.62, 0.5, 6);
  formation(2.28, 0.5, 0.78, 7);
  // arch / cave openings (shelter)
  holes.push({ cx: 0.9, cy: sandAt(0.9, ROCK_Z) + 0.1, rx: 0.1, ry: 0.065 });
  holes.push({ cx: 2.2, cy: sandAt(2.2, ROCK_Z) + 0.3, rx: 0.075, ry: 0.11 });
  // rubble
  for (const rx of [0.25, 1.25, 1.95, 2.68]) {
    const b = sandAt(rx, ROCK_Z);
    blobs.push({ cx: rx + (rng.f() - 0.5) * 0.1, cy: b + 0.02, rx: 0.05 + rng.f() * 0.04, ry: 0.035 + rng.f() * 0.03 });
  }

  const rock = new Uint8Array(ROCK_W * ROCK_H * 4);
  const rockH = new Float32Array(ROCK_W * ROCK_H);
  for (let j = 0; j < ROCK_H; j++) {
    for (let i = 0; i < ROCK_W; i++) {
      const x = (i + 0.5) / ROCK_W * LX, y = (j + 0.5) / ROCK_H * LY;
      const pert = 1 + 0.32 * (nz.fbm(x * 5.5, y * 5.5, 5) - 0.5) + 0.08 * (nz.n2(x * 22, y * 22) - 0.5);
      let h = 0;
      for (const b of blobs) {
        const r = Math.hypot((x - b.cx) / b.rx, (y - b.cy) / b.ry) * pert;
        if (r < 1) h = Math.max(h, Math.sqrt(1 - r * r));
      }
      for (const c of holes) {
        const r = Math.hypot((x - c.cx) / c.rx, (y - c.cy) / c.ry) * (1 + 0.25 * (nz.fbm(x * 9 + 5, y * 9, 3) - 0.5));
        if (r < 1) h = 0;
      }
      rockH[j * ROCK_W + i] = h;
      const coral = h > 0 ? Math.max(0, Math.min(1, (nz.fbm(x * 3.2 + 11, y * 3.2, 4) - 0.48) * 6)) : 0;
      const sponge = h > 0 ? Math.max(0, Math.min(1, (nz.n2(x * 14 + 2, y * 14 + 9) - 0.82) * 8)) : 0;
      const o = (j * ROCK_W + i) * 4;
      rock[o] = Math.round(h * 255);
      rock[o + 1] = Math.round(coral * 255);
      rock[o + 2] = Math.round(sponge * 255);
      rock[o + 3] = Math.round(nz.fbm(x * 30, y * 30, 2) * 255);
    }
  }
  // rockSupport (notebook 77): no stone floats. The silhouette is extruded into 3D by its depth h, so a blob with open
  // water beneath it (or one joined only through a thin neck, which the renderer's blur dissolves) hung in mid-water,
  // and the cave cut at x 2.2 split the right formation's boulder from its base. Every piece not joined to the sand
  // through substantial stone (h >= 0.15) gets a pedestal down to rock or sand, as deep as the piece above it and
  // tapered at its sides; the cave openings are then cut again, so they become arches with stone on both sides.
  if (P.rockSupport) {
    const W = ROCK_W, H = ROCK_H, HS = 0.15, idx = (i, j) => j * W + i;
    const ground = new Int32Array(W); for (let i = 0; i < W; i++) ground[i] = Math.floor(sandAt((i + 0.5) / W * LX, ROCK_Z) / LY * H);
    const hole = (i, j) => { const x = (i + 0.5) / W * LX, y = (j + 0.5) / H * LY;
      return holes.some(c => Math.hypot((x - c.cx) / c.rx, (y - c.cy) / c.ry) * (1 + 0.25 * (nz.fbm(x * 9 + 5, y * 9, 3) - 0.5)) < 1); };
    // per column, top down: a run of stone with water beneath it, above rock or sand, is an overhang; the water under
    // it is filled as deep as the stone above it (its deepest h), except where a cave opening is cut
    const pass = () => {
      let filled = 0; const fills = [];
      for (let i = 0; i < W; i++) {
        let j = H - 1;
        while (j > ground[i]) {
          while (j > ground[i] && rockH[idx(i, j)] < HS) j--;            // water above the stone
          let hmax = 0; while (j > ground[i] && rockH[idx(i, j)] >= HS) { hmax = Math.max(hmax, rockH[idx(i, j)]); j--; }
          if (j <= ground[i] || !hmax) break;                              // the stone reaches the sand
          let k = j; while (k > ground[i] && rockH[idx(i, k)] < HS) k--;   // the water beneath it, down to rock or sand
          for (let m = j; m > k - (k <= ground[i] ? 2 : 0) && m >= 0; m--) {
            const dd = j - m, v = Math.min(1, 0.85 * hmax * (1 + 0.3 * Math.min(1, dd / 20)));   // deeper toward the base
            const n = idx(i, m); if (!hole(i, m) && rockH[n] < v) { rockH[n] = v; filled++; fills.push(i, m, v, dd); }
          }
          j = k;
        }
      }
      // a support is a pile, not a column: it widens toward the bottom (about 1 cell sideways per 2 cells down, the
      // ~25 deg slope of a scree of blocks) and thins toward its flanks
      for (let q = 0; q < fills.length; q += 4) {
        const i = fills[q], m = fills[q + 1], v = fills[q + 2], R = Math.floor(fills[q + 3] * 0.45);
        for (let kk = 1; kk <= R; kk++) for (const a of [i - kk, i + kk]) {
          if (a < 0 || a >= W || m <= ground[a] - 2 || hole(a, m)) continue;
          const n = idx(a, m), w = v * Math.sqrt(1 - kk / (R + 1)); if (rockH[n] < w) { rockH[n] = w; filled++; }
        }
      }
      return filled;
    };
    const filled = pass();
    if (filled) for (let j = 0; j < ROCK_H; j++) for (let i = 0; i < ROCK_W; i++) {   // the texture follows the new depth
      const h = rockH[idx(i, j)], o = idx(i, j) * 4; if (Math.round(h * 255) === rock[o]) continue;
      const x = (i + 0.5) / ROCK_W * LX, y = (j + 0.5) / ROCK_H * LY;
      rock[o] = Math.round(h * 255);
      rock[o + 1] = Math.round((h > 0 ? Math.max(0, Math.min(1, (nz.fbm(x * 3.2 + 11, y * 3.2, 4) - 0.48) * 6)) : 0) * 255);
      rock[o + 2] = Math.round((h > 0 ? Math.max(0, Math.min(1, (nz.n2(x * 14 + 2, y * 14 + 9) - 0.82) * 8)) : 0) * 255);
    }
  }
  const rockAt = (x, y) => {
    const i = Math.min(ROCK_W - 1, Math.max(0, Math.floor(x / LX * ROCK_W)));
    const j = Math.min(ROCK_H - 1, Math.max(0, Math.floor(y / LY * ROCK_H)));
    return rockH[j * ROCK_W + i];
  };

  // ---- simulation masks on the fluid grid, for the depth range [z0, z1] (M9: one water section; the whole tank = today)
  const masks = (z0, z1, withRock, rng) => {
  const solid = new Uint8Array(N);   // 1 sand, 2 rock
  const sandMid = new Float32Array(NX);
  for (let i = 0; i < NX; i++) {
    const x = (i + 0.5) * DX;
    let s = 0; for (let k = 0; k < 8; k++) s += sandAt(x, z0 + (k + 0.5) / 8 * (z1 - z0));
    sandMid[i] = s / 8;
    for (let j = 0; j < NY; j++) {
      const y = (j + 0.5) * DX;
      // rock cell if a majority of a 3x3 sub-sample is rock
      let rc = 0;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const h = rockAt(x + (a - 1) * DX / 3, y + (b - 1) * DX / 3); if (h > 0.02 && (withRock === true || withRock(h))) rc++; }
      if (y < sandMid[i]) solid[i + j * NX] = 1;
      else if (withRock && rc >= 5) solid[i + j * NX] = 2;
    }
  }
  // seal water pockets with no connection to the open water column (flood fill from the surface)
  {
    const seen = new Uint8Array(N), stack = [];
    for (let i = 0; i < NX; i++) { const c = i + (NY - 1) * NX; if (!solid[c]) { seen[c] = 1; stack.push(c); } }
    while (stack.length) {
      const c = stack.pop(), i = c % NX, j = (c / NX) | 0;
      for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
        if (a < 0 || a >= NX || b < 0 || b >= NY) continue;
        const n = a + b * NX;
        if (!seen[n] && !solid[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    for (let c = 0; c < N; c++) if (!solid[c] && !seen[c]) solid[c] = 2;
  }
  // lowest water cell of each column (sediment–water interface)
  const bedCell = new Int32Array(NX).fill(-1);
  for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) if (!solid[i + j * NX]) { bedCell[i] = i + j * NX; break; }

  // signed distance to rock and side walls (metres), on the grid
  const sdf = new Float32Array(N);
  const boundary = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    if (solid[i + j * NX] !== 2) continue;
    let edge = false;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a >= 0 && a < NX && b >= 0 && b < NY && solid[a + b * NX] !== 2) edge = true;
    }
    if (edge) boundary.push([(i + 0.5) * DX, (j + 0.5) * DX]);
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = (i + 0.5) * DX, y = (j + 0.5) * DX;
    let d = Math.min(x, LX - x);
    for (const [bx, by] of boundary) { const q = Math.hypot(x - bx, y - by) - DX * 0.5; if (q < d) d = q; }
    sdf[i + j * NX] = solid[i + j * NX] === 2 ? -Math.max(DX * 0.5, d) : d;
  }

  // shelter sites: water cells with rock overhead or beside (caves, ledges)
  const shelters = [];
  for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
    const c = i + j * NX;
    if (solid[c]) continue;
    let over = 0;
    for (let k = 1; k <= 4 && j + k < NY; k++) if (solid[i + (j + k) * NX] === 2) { over = 1; break; }
    const side = (solid[c - 1] === 2) + (solid[c + 1] === 2);
    if (over && side) shelters.push({ x: (i + 0.5) * DX, y: (j + 0.5) * DX, q: 2 });
    else if (over || (side && rng.f() < 0.3)) shelters.push({ x: (i + 0.5) * DX, y: (j + 0.5) * DX, q: 1 });
  }

  return { solid, sandMid, bedCell, sdf, shelters, z0, z1 };
  };
  const M0 = masks(0, LZ, true, rng), { solid, sandMid, bedCell, sdf, shelters } = M0;
  // M9 sections: water slices along z. The rock body spans z = ROCK_Z - rockFront(h) .. ROCK_Z + rockBack(h) (the same
  // relief the renderer draws); a section carries rock where that span covers at least 40 % of its depth. S = 3: open-sand
  // lagoon (front), the crest (the rockwork), the back reef (behind the rock, thick rock tops). Own RNG per section.
  const secCache = new Map();
  const section = (s, S) => {
    if (S <= 1) return M0;
    const key = s + '/' + S; if (secCache.has(key)) return secCache.get(key);
    const z0 = s / S * LZ, z1 = (s + 1) / S * LZ;
    const covers = h => Math.max(0, Math.min(z1, ROCK_Z + rockBack(h)) - Math.max(z0, ROCK_Z - rockFront(h))) >= 0.4 * (z1 - z0);
    const m = masks(z0, z1, covers, new RNG(seed * 31 + 7 + s)); secCache.set(key, m); return m;
  };
  const T = { sand, sandAt, rock, rockH, rockAt, solid, sandMid, bedCell, sdf, shelters, blobs, holes, section };
  // a terrain view for one section: the 3D terrain with that section's water masks (S = 1: the terrain itself)
  const views = new Map();
  T.sectionTer = (s, S) => {
    if (S <= 1) return T;
    const key = s + '/' + S;
    if (!views.has(key)) views.set(key, Object.assign(Object.create(T), section(s, S), { secIndex: s, secCount: S }));
    return views.get(key);
  };
  return T;
}
