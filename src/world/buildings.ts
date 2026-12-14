// Turns one tile of building records into a merged, flat-shaded mesh at one of three levels:
//   0 far   extruded footprints, flat roofs in roof colour, shader windows, simple domes/minarets
//   1 lite  + hipped / pyramid tiled roofs with eaves, parapets, cumba bay windows, shop floors on streets
//   2 full  + balconies, shop awnings, rooftop water tanks / dishes / AC boxes, finer domes
// OSM building parts (Sultanahmet, Ayasofya, …) render with their own heights and roof shapes; mosques
// go through the parametric generator in mosque.ts.
import * as THREE from "three";
import { PATTERN } from "../engine/facade";
import type { BuildingRec } from "./data";
import { area, centre, isConvex, obb, pointIn, type P2 } from "./footprint";
import { Builder, pick, rand, type V3 } from "./geom";
import { mosque } from "./mosque";
import { guvenAniti, seraskerGate } from "./monuments";
import { bazaarRoof, bedestenRoof } from "./bazaar";
import { cap, CONE, CYL, DISH, DOME, hipRoof, minaret, ONION, place, prism, pyramid, TANK, type Level } from "./shapes";
import { ROAD, type Streets } from "./streets";
import { AWNINGS, IRON, KIND, KIND_WALL, LEAD, ROOF, ROOF_FLAT, ROOF_TILE, STYLE, TANKS, WALLS } from "./styles";

export type { Level };

const PATTERN_OF: Record<number, number> = {
  [STYLE.apartman]: PATTERN.apartman, [STYLE.wooden]: PATTERN.wooden, [STYLE.commercial]: PATTERN.commercial,
  [STYLE.stone]: PATTERN.stone, [STYLE.church]: PATTERN.stone, [STYLE.tower]: PATTERN.stone, [STYLE.mosque]: PATTERN.mosque, [STYLE.part]: PATTERN.mosque,
};

type RoofKind = "flat" | "hip" | "pyramid" | "dome" | "onion" | "domes" | "bazaar" | "bedesten" | "none";

interface Plan {
  rec: BuildingRec;
  outer: P2[];
  a: number;
  c: P2;
  wall: THREE.Color;
  pattern: number;
  floorH: number;
  roof: RoofKind;
  tiled: boolean;
  wallTop: number; // where the walls stop (explicit roof shapes sit above)
}

function plan(rec: BuildingRec): Plan {
  const outer = rec.rings[0] as P2[];
  const a = area(outer);
  const { style, seed } = rec;
  const wall = KIND_WALL[rec.kind] ?? pick(WALLS[style] ?? WALLS[STYLE.apartman], seed);
  const pattern = PATTERN_OF[style] ?? 0;
  const h = rec.top - rec.base;
  const floorH = rec.floors > 0 ? Math.max(2.8, Math.min(4.6, (h - 0.6) / Math.max(1, rec.floors))) : 3.1;
  const rect = () => { const o = obb(outer); return o.W > 1.5 && a / (4 * o.L * o.W) > 0.8; };
  let tiled = false;
  let roof: RoofKind = "flat";
  let wallTop = rec.top;
  if (rec.roof !== ROOF.auto && rec.roof !== ROOF.flat && rec.roof !== ROOF.skillion) {
    // mapped roof shape: walls stop below it
    if (rec.roof === ROOF.domes) roof = "domes";
    else if (rec.roof === ROOF.bazaar) roof = "bazaar";
    else if (rec.roof === ROOF.bedesten) roof = "bedesten";
    else {
      roof = rec.roof === ROOF.dome ? "dome" : rec.roof === ROOF.onion ? "onion" : rec.roof === ROOF.pyramidal ? "pyramid" : rect() ? "hip" : "pyramid";
      wallTop = rec.top - Math.min(rec.roofH, h * 0.9);
      tiled = roof === "hip" || (roof === "pyramid" && a > 60 && rec.kind !== KIND.galata && style !== STYLE.part);
    }
  } else if (rec.roof === ROOF.auto && style !== STYLE.part) {
    tiled = style === STYLE.wooden || style === STYLE.church || (style === STYLE.stone && a < 1500) || (style === STYLE.apartman && rand(seed, 5) < 0.42) || (style === STYLE.commercial && rand(seed, 5) < 0.2);
    if (style === STYLE.mosque || style === STYLE.minaret || style === STYLE.canopy) roof = "none";
    else if (tiled && rec.rings.length === 1) {
      if (rect()) roof = "hip";
      else if (isConvex(outer) && outer.length <= 9) roof = "pyramid";
    }
    if (roof === "flat") tiled = false;
  }
  return { rec, outer, a, c: centre(outer), wall, pattern, floorH, roof, tiled, wallTop };
}

function insideOffset(p: Plan, k: number): P2 | null {
  const o = obb(p.outer);
  for (let t = 0; t < 8; t++) {
    const u = (rand(p.rec.seed, 40 + k * 8 + t) * 2 - 1) * Math.max(0, o.L - 1.5);
    const v = (rand(p.rec.seed, 90 + k * 8 + t) * 2 - 1) * Math.max(0, o.W - 1.5);
    const x = o.cx + o.dx * u - o.dz * v, z = o.cz + o.dz * u + o.dx * v;
    if (pointIn(x, z, p.outer)) return [x, z];
  }
  return null;
}

/** Roof shapes mapped in OSM (and the bedesten dome grids). */
function mappedRoof(b: Builder, p: Plan, lv: Level, color: THREE.Color) {
  const { rec } = p;
  const rise = rec.top - p.wallTop;
  const span = Math.sqrt(p.a / Math.PI);
  if (p.roof === "dome") {
    const r = Math.min(span * 1.02, obb(p.outer).W * 1.08);
    b.add(DOME[lv], place(p.c[0], p.wallTop, p.c[1], r, Math.max(rise, 0.3), r), LEAD);
  } else if (p.roof === "onion") {
    b.add(ONION[lv], place(p.c[0], p.wallTop + rise * 0.15, p.c[1], span * 1.1, rise * 0.6, span * 1.1), LEAD);
    b.add(CONE[lv], place(p.c[0], p.wallTop + rise * 0.78, p.c[1], span * 0.45, rise * 0.45, span * 0.45), LEAD);
  } else if (p.roof === "pyramid") {
    pyramid(b, p.outer, p.c, p.wallTop, Math.max(rise, 0.5), p.tiled ? color : LEAD, p.tiled ? 1.05 : 1);
  } else if (p.roof === "hip") {
    hipRoof(b, obb(p.outer), p.wallTop - 0.1, Math.max(rise, 0.5), color, p.wall.clone().multiplyScalar(0.8));
  } else if (p.roof === "domes") {
    cap(b, rec.rings as P2[][], rec.top, LEAD.clone().multiplyScalar(0.85));
    // irregular grid: staggered rows, varied dome sizes, some gaps (vaulted streets, courtyards)
    const o = obb(p.outer), cell = 8.6;
    let row = 0;
    for (let v = -o.W + cell / 2; v <= o.W - cell / 2 + 0.01; v += cell, row++) {
      for (let u = -o.L + cell / 2 + (row % 2) * cell * 0.5; u <= o.L - cell / 2 + 0.01; u += cell) {
        const k = Math.floor(u * 7 + v * 13);
        if (rand(rec.seed, k) < 0.16) continue;
        const x = o.cx + o.dx * u - o.dz * v, z = o.cz + o.dz * u + o.dx * v;
        if (!pointIn(x, z, p.outer)) continue;
        const r = 2.3 + rand(rec.seed, k + 1) * 1.3;
        const big = rand(rec.seed, k + 2) < 0.06;
        b.add(DOME[lv], place(x, rec.top, z, big ? r * 1.6 : r, big ? 3.4 : 1.6 + r * 0.25, big ? r * 1.6 : r), rand(rec.seed, k + 3) < 0.5 ? LEAD : LEAD.clone().multiplyScalar(0.92));
      }
    }
  }
}

const ANIT_STONE = new THREE.Color("#e6dcc6");

/**
 * Anıtkabir's Hall of Honour: a travertine temple on a stepped podium, a peristyle of square pillars all
 * round a solid hall, a deep entablature and a low stepped attic. OSM maps every pillar as a building part:
 * when present they stand as themselves (see buildTile) and this draws the rest at their height; otherwise it draws its own.
 */
function anitkabir(b: Builder, rec: BuildingRec, lv: Level, parts: BuildingRec[]) {
  const stone = new THREE.Color("#e6dcc6"), shade = new THREE.Color("#c9bea6"), dark = new THREE.Color("#8e8574");
  const o = obb(rec.rings[0] as P2[]);
  const y0 = rec.base;
  const podiumTop = parts.length ? Math.min(...parts.map((p) => p.base)) : y0 + Math.min(5, (rec.top - y0) * 0.3);
  const topOf = parts.length ? Math.max(...parts.map((p) => p.top)) : Math.max(rec.top, y0 + 18);
  const podium = Math.max(1, podiumTop - y0), ent = Math.min(3.2, (topOf - podiumTop) * 0.16);
  const at = (u: number, v: number): [number, number] => [o.cx + o.dx * u - o.dz * v, o.cz + o.dz * u + o.dx * v];
  // the podium, in three steps
  for (let k = 0; k < 3; k++) {
    const g = 1.4 * (2 - k);
    b.box(o.cx, y0 + (podium * (k + 1)) / 3 - podium / 6 - 0.3, o.cz, o.dx, o.dz, o.L + g, podium / 6 + 0.3, o.W + g, stone, shade);
  }
  const ht = topOf - ent - podiumTop;
  // the hall inside the colonnade
  b.box(o.cx, podiumTop + ht / 2, o.cz, o.dx, o.dz, Math.max(1, o.L - 5), ht / 2, Math.max(1, o.W - 5), shade);
  if (!parts.length) {
    if (lv > 0) {
      const step = 3.6, ins = 1.2;
      const along = (len: number) => Math.max(2, Math.round((2 * (len - ins)) / step));
      const nu = along(o.L), nv = along(o.W);
      for (let i = 0; i <= nu; i++) for (const sv of [-1, 1]) { const [x, z] = at(-o.L + ins + (i * 2 * (o.L - ins)) / nu, sv * (o.W - ins)); b.box(x, podiumTop + ht / 2, z, o.dx, o.dz, 0.7, ht / 2, 0.7, stone); }
      for (let j = 1; j < nv; j++) for (const su of [-1, 1]) { const [x, z] = at(su * (o.L - ins), -o.W + ins + (j * 2 * (o.W - ins)) / nv); b.box(x, podiumTop + ht / 2, z, o.dx, o.dz, 0.7, ht / 2, 0.7, stone); }
    } else b.box(o.cx, podiumTop + ht / 2, o.cz, o.dx, o.dz, o.L - 1, ht / 2, o.W - 1, stone);
  }
  // the entablature over the pillars, and the attic
  b.box(o.cx, topOf - ent / 2, o.cz, o.dx, o.dz, o.L - 0.6, ent / 2, o.W - 0.6, stone, shade);
  b.box(o.cx, topOf + 0.9, o.cz, o.dx, o.dz, (o.L - 0.6) * 0.72, 0.9, (o.W - 0.6) * 0.62, stone, shade);
  if (lv === 2) b.box(o.cx, topOf - ent * 0.45, o.cz, o.dx, o.dz, o.L - 0.55, 0.12, o.W - 0.55, dark); // a shadow line in the frieze
}

/**
 * The Grand National Assembly (Holzmeister, 1961): long wings of pale Ankara stone with tall narrow windows,
 * around a high square assembly hall that rises above them under a stepped, dark copper-lead pyramid.
 */
function tbmm(b: Builder, rec: BuildingRec, lv: Level) {
  const stone = new THREE.Color("#d9ccb0"), roof = new THREE.Color("#b9ac92"), lead = new THREE.Color("#5f6a68");
  const ring = rec.rings[0] as P2[];
  const y0 = rec.base - 0.3, wing = Math.max(16, rec.top - rec.base);
  prism(b, ring, y0, rec.base + wing, stone, [PATTERN.stone, 4.6, 0, rec.seed % 997], roof);
  for (const h of rec.rings.slice(1) as P2[][]) prism(b, h, y0, rec.base + wing, stone, [PATTERN.stone, 4.6, 0, rec.seed % 997], null);
  // the assembly hall, at the heart of the plan
  const o = obb(ring), c = centre(ring);
  const s = Math.max(14, Math.min(o.L, o.W) * 0.42);
  const hallTop = rec.base + wing + 12;
  b.box(c[0], (rec.base + wing + hallTop) / 2, c[1], o.dx, o.dz, s, (hallTop - rec.base - wing) / 2, s, stone, roof);
  if (lv > 0) for (let k = 0; k < 7; k++) { // tall windows round the hall
    const u = -s + ((k + 0.5) * 2 * s) / 7;
    for (const sv of [-1, 1]) {
      b.box(c[0] + o.dx * u - o.dz * sv * (s + 0.05), hallTop - 6, c[1] + o.dz * u + o.dx * sv * (s + 0.05), o.dx, o.dz, 0.7, 4.2, 0.05, new THREE.Color("#3a4652"));
      b.box(c[0] + o.dx * sv * (s + 0.05) - o.dz * u, hallTop - 6, c[1] + o.dz * sv * (s + 0.05) + o.dx * u, o.dz, -o.dx, 0.7, 4.2, 0.05, new THREE.Color("#3a4652"));
    }
  }
  // the stepped pyramid roof
  let y = hallTop, w = s + 0.8;
  for (let k = 0; k < 3; k++) { b.box(c[0], y + 0.8, c[1], o.dx, o.dz, w, 0.8, w, lead); y += 1.6; w *= 0.78; }
  pyramid(b, [[c[0] + (o.dx - o.dz) * w, c[1] + (o.dz + o.dx) * w], [c[0] + (-o.dx - o.dz) * w, c[1] + (-o.dz + o.dx) * w], [c[0] + (-o.dx + o.dz) * w, c[1] + (-o.dz - o.dx) * w], [c[0] + (o.dx + o.dz) * w, c[1] + (o.dz - o.dx) * w]], c, y, w * 0.55, lead);
}

/**
 * The blocks of a stepped plan along its long axis: where the cross-section stays about as wide, one block.
 * Each comes back as an oriented rectangle on the plan's own axes (for a hipped roof over it).
 */
function planBlocks(ring: P2[], o: { cx: number; cz: number; dx: number; dz: number; L: number; W: number }): { cx: number; cz: number; dx: number; dz: number; L: number; W: number }[] {
  const nx = -o.dz, nz = o.dx;
  const cut = (u: number): [number, number] | null => {
    const vs: number[] = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ua = (ring[i][0] - o.cx) * o.dx + (ring[i][1] - o.cz) * o.dz, ub = (ring[j][0] - o.cx) * o.dx + (ring[j][1] - o.cz) * o.dz;
      if ((ua > u) === (ub > u)) continue;
      const t = (u - ua) / (ub - ua);
      const x = ring[i][0] + (ring[j][0] - ring[i][0]) * t, z = ring[i][1] + (ring[j][1] - ring[i][1]) * t;
      vs.push((x - o.cx) * nx + (z - o.cz) * nz);
    }
    return vs.length >= 2 ? [Math.min(...vs), Math.max(...vs)] : null;
  };
  const runs: { u0: number; u1: number; v0: number; v1: number }[] = [];
  for (let u = -o.L + 0.5; u <= o.L - 0.5; u += 1) {
    const c = cut(u);
    if (!c) continue;
    const last = runs[runs.length - 1];
    if (last && Math.abs(last.v0 - c[0]) < 2 && Math.abs(last.v1 - c[1]) < 2) { last.u1 = u + 0.5; last.v0 = Math.min(last.v0, c[0]); last.v1 = Math.max(last.v1, c[1]); }
    else runs.push({ u0: u - 0.5, u1: u + 0.5, v0: c[0], v1: c[1] });
  }
  return runs.filter((r) => r.u1 - r.u0 >= 2).map((r) => {
    const um = (r.u0 + r.u1) / 2, vm = (r.v0 + r.v1) / 2, L = (r.u1 - r.u0) / 2, W = (r.v1 - r.v0) / 2;
    const cx = o.cx + o.dx * um + nx * vm, cz = o.cz + o.dz * um + nz * vm;
    // (the ridge runs along the block's longer side)
    return L >= W ? { cx, cz, dx: o.dx, dz: o.dz, L, W } : { cx, cz, dx: nx, dz: nz, L: W, W: L };
  });
}

/**
 * Hacı Bayram Veli Camii (1428, rebuilt 1714): walls of red brick on a
 * plinth of cut stone with a stone cornice, under hipped roofs of red tile on wide eaves, one over each block
 * of its stepped plan; at its south end the founder's tomb under a lead dome and the minaret, a shaft of brick
 * banded with stone on a square stone base. Beside it to the east, the Temple of Augustus: the two long cella
 * walls and the pronaos wall with its great door, on their stepped base, under the steel and glass canopy that
 * shelters them.
 */
function hacibayram(b: Builder, rec: BuildingRec, lv: Level) {
  const brick = new THREE.Color("#9a5639"), stone = new THREE.Color("#d6c9ae"), stoneD = new THREE.Color("#bfb093"), tile = new THREE.Color("#b5583a"), eave = new THREE.Color("#6e4a34");
  const ring = rec.rings[0] as P2[];
  const o = obb(ring), c = centre(ring);
  // (it stands level at the uphill ground; its plinth reaches down to the lowest, rec.roofH below)
  const y0 = rec.base - rec.roofH - 0.3, H = 9.5;
  // the blocks: the tomb is the small one at the south end (largest z)
  const blocks = planBlocks(ring, o);
  const tomb = blocks.length > 1 ? blocks.reduce((m, k) => (k.cz > m.cz ? k : m)) : null;
  const tombSmall = tomb && tomb.L * tomb.W < 70 ? tomb : null;
  // walls: stone plinth, brick, stone cornice; windows in two rows
  prism(b, ring, y0, rec.base + 1.4, stone, null, null);
  prism(b, ring, rec.base + 1.4, rec.base + H - 0.5, brick, [PATTERN.stone, 3.9, 0, rec.seed % 997], null);
  prism(b, ring, rec.base + H - 0.5, rec.base + H, stone, null, eave);
  for (const k of blocks) {
    if (k === tombSmall) continue;
    hipRoof(b, k, rec.base + H, Math.min(k.W * 0.62, 5.5), tile, eave, 1.1);
  }
  // the tomb: a drum and a lead dome over its block
  if (tombSmall) {
    const r = Math.min(tombSmall.L, tombSmall.W) * 0.85;
    b.add(CYL[lv], place(tombSmall.cx, rec.base + H + 0.6, tombSmall.cz, r, 1.2, r), stone);
    b.add(DOME[lv], place(tombSmall.cx, rec.base + H + 1.2, tombSmall.cz, r, r * 0.75, r), LEAD);
  }
  // the minaret by the tomb, to the east of it: square stone base, banded shaft, one balcony, lead cone
  const sx = tombSmall ? tombSmall.cx + 6 : c[0] + 4, sz = tombSmall ? tombSmall.cz + 3 : c[1] + 22;
  const MH = 31, R = 1.35;
  b.box(sx, (y0 + rec.base + 5.3) / 2, sz, 1, 0, 1.9, (rec.base + 5.3 - y0) / 2, 1.9, stone, stoneD);
  b.box(sx, rec.base + 5.6, sz, 1, 0, 1.6, 0.35, 1.6, stoneD);
  const shaft0 = rec.base + 6, shaft1 = rec.base + MH * 0.8;
  // (brick, a thin course of stone every metre and a half)
  b.add(CYL[lv], place(sx, (shaft0 + shaft1) / 2, sz, R, shaft1 - shaft0, R), brick);
  for (let y = shaft0 + 1.2; y < shaft1 - 0.3; y += 1.5) b.add(CYL[lv], place(sx, y, sz, R + 0.03, 0.22, R + 0.03), stone);
  const by = rec.base + MH * 0.68;
  b.add(CYL[lv], place(sx, by, sz, R * 1.7, 0.55, R * 1.7), stone);
  if (lv > 0) b.add(CYL[lv], place(sx, by + 0.7, sz, R * 1.6, 0.85, R * 1.6), IRON);
  b.add(CONE[lv], place(sx, shaft1 + (rec.base + MH - shaft1) / 2, sz, R * 1.1, rec.base + MH - shaft1, R * 1.1), LEAD);

  // the Temple of Augustus, east of the mosque: long axis to the south-east (bearing ~125°), the pronaos at its
  // north-west end against the mosque
  const tcx = c[0] + 27, tcz = c[1] + 11, ta = THREE.MathUtils.degToRad(125), ux = Math.sin(ta), uz = -Math.cos(ta), vx = -uz, vz = ux;
  const T = (u: number, v: number): [number, number] => [tcx + ux * u + vx * v, tcz + uz * u + vz * v];
  const marble = new THREE.Color("#cdbfa3"), shade = new THREE.Color("#a99a7e"), LEN = 15, HALF = 6.5, TH = 0.8, WH = 12;
  const g = rec.base;
  // the stepped base, its courses of rubble and brick (the "mound" under the walls), reaching down the slope
  { const [x, z] = T(0, 0); b.box(x, (y0 + g) / 2, z, ux, uz, LEN + 3.5, (g - y0) / 2 + 0.1, HALF + 3, shade, marble); }
  for (let k = 0; k < 3; k++) { const [x, z] = T(0, 0); b.box(x, g + 0.4 + k * 0.6, z, ux, uz, LEN + 3.5 - k * 0.9, 0.3, HALF + 3 - k * 0.9, k % 2 ? new THREE.Color("#a0603f") : shade, marble); }
  const wy = g + 1.8;
  for (const sv of [-1, 1]) {
    const [x, z] = T(0, sv * HALF);
    b.box(x, wy + WH / 2, z, ux, uz, LEN, WH / 2, TH / 2, marble, shade);
    // the antae at the pronaos end, a little proud
    const [ax, az] = T(-LEN + 0.6, sv * HALF);
    b.box(ax, wy + WH / 2, az, ux, uz, 0.8, WH / 2, TH * 0.8, shade, marble);
  }
  // the pronaos wall with its tall doorway (and the far end, broken lower)
  for (const sv of [-1, 1]) { const [x, z] = T(-LEN + 4, sv * (HALF + 1.9) / 2); b.box(x, wy + WH / 2, z, vx, vz, (HALF - 1.9) / 2, WH / 2, TH / 2, marble, shade); }
  { const [x, z] = T(-LEN + 4, 0); b.box(x, wy + WH - 1.6, z, vx, vz, 1.95, 1.6, TH / 2, marble, shade); }
  { const [x, z] = T(LEN, 0); b.box(x, wy + 2.5, z, vx, vz, HALF, 2.5, TH / 2, marble, shade); }
  // the canopy over it: slender steel posts, a frame of trusses and a pale glass roof
  const steel = new THREE.Color("#7d8388"), glass = new THREE.Color("#c9d6dc");
  const CH = wy + WH + 2.5;
  for (const su of [-1, -0.33, 0.33, 1]) for (const sv of [-1, 1]) {
    const [x, z] = T(su * (LEN + 1.5), sv * (HALF + 2.2));
    b.box(x, (y0 + CH) / 2, z, ux, uz, 0.18, (CH - y0) / 2, 0.18, steel);
  }
  for (const sv of [-1, 1]) { const [x, z] = T(0, sv * (HALF + 2.2)); b.box(x, CH - 0.5, z, ux, uz, LEN + 1.7, 0.5, 0.12, steel); }
  for (let k = -4; k <= 4; k++) { const [x, z] = T(k * (LEN + 1.5) / 4, 0); b.box(x, CH - 0.4, z, vx, vz, HALF + 2.3, 0.35, 0.1, steel); }
  // the glass roof is clear: only the frame and a few glazing bars show
  for (let k = -12; k <= 12; k++) { const [x, z] = T(k * (LEN + 1.5) / 12, 0); b.box(x, CH + 0.02, z, vx, vz, HALF + 2.3, 0.04, 0.04, glass); }
}

/** Anıtkabir's porticos round the Ceremonial Plaza: travertine halls behind rows of square pillars. */
function portico(b: Builder, rec: BuildingRec, lv: Level) {
  const ring = rec.rings[0] as P2[];
  const y0 = rec.base - 0.3, H = Math.max(7.5, Math.min(11, rec.top - rec.base));
  const top = rec.base + H;
  prism(b, ring, y0, top - 1.1, ANIT_STONE.clone().multiplyScalar(0.93), null, null);
  // the entablature, a little proud of the walls
  prism(b, ring, top - 1.1, top, ANIT_STONE, null, ANIT_STONE.clone().multiplyScalar(0.9));
  if (lv === 0) return;
  // pillars standing out from every long wall
  let sa = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sa += ring[j][0] * -ring[i][1] - ring[i][0] * -ring[j][1];
  const r = sa > 0 ? ring : ring.slice().reverse();
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 12) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len, nx = dz, nz = -dx; // outward
    const n = Math.floor(len / 3.4);
    for (let k = 1; k < n; k++) {
      const u = (k * len) / n;
      b.box(ax + dx * u + nx * 1.1, rec.base + (H - 1.1) / 2, az + dz * u + nz * 1.1, dx, dz, 0.38, (H - 1.1) / 2, 0.38, ANIT_STONE);
    }
    // the roof reaches out over them
    b.box((ax + bx) / 2 + nx * 0.8, top - 0.55, (az + bz) / 2 + nz * 0.8, dx, dz, len / 2, 0.55, 0.85, ANIT_STONE, ANIT_STONE.clone().multiplyScalar(0.9));
  }
}

/** An arched window on a round wall: a dark opening facing out at angle `a`, radius r, centred at height y. */
function archWindow(b: Builder, cx: number, cz: number, a: number, r: number, y: number, w: number, h: number, dark: THREE.Color) {
  const dx = -Math.sin(a), dz = Math.cos(a), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
  b.box(x, y, z, dx, dz, w / 2, h / 2, 0.12, dark);
  b.add(new THREE.CylinderGeometry(w / 2, w / 2, 0.24, 8, 1, false, 0, Math.PI), new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, -a + Math.PI / 2, "YXZ")), new THREE.Vector3(1, 1, 1)), dark);
}

/**
 * The Beyazıt fire tower (Senekerim Balyan, 1828): a slender sixteen-sided shaft of white stone on a
 * plinth, and at its top four stages stepping in, each ringed with arched windows and a balcony, under a
 * small cap and a mast (85 m in all).
 */
function beyazitTower(b: Builder, rec: BuildingRec, lv: Level) {
  const white = new THREE.Color("#e4dfd3"), whiteD = new THREE.Color("#cfc8b8"), dark = new THREE.Color("#3a3833");
  const [cx, cz] = centre(rec.rings[0] as P2[]);
  const k = Math.max(65, rec.top - rec.base) / 85, y0 = rec.base;
  const Y = (h: number) => y0 + h * k;
  const R = Math.max(3.2, Math.min(5, Math.sqrt(area(rec.rings[0] as P2[]) / Math.PI)));
  const n = lv === 0 ? 8 : 16;
  const cyl = (ya: number, yb: number, r0: number, r1: number, col: THREE.Color) =>
    b.add(new THREE.CylinderGeometry(r1, r0, yb - ya, n, 1), place(cx, (ya + yb) / 2, cz, 1, 1, 1), col);
  cyl(y0 - 2, Y(5), R * 1.3, R * 1.25, whiteD);                       // plinth
  cyl(Y(5), Y(5.6), R * 1.25, R * 1.05, white);
  cyl(Y(5.6), Y(52), R, R * 0.9, white);                              // the shaft
  // the stages: [foot, top, radius]: each with a balcony at its foot and windows round it
  const stages: [number, number, number][] = [[52, 61, 1.05], [61, 68, 0.86], [68, 73.5, 0.7], [73.5, 77.5, 0.55]];
  for (const [a, c, rr] of stages) {
    cyl(Y(a), Y(a) + 0.5 * k, R * rr * 1.04, R * rr * 1.28, whiteD);  // corbelled balcony
    cyl(Y(a) + 0.5 * k, Y(c) - 0.4 * k, R * rr, R * rr * 0.98, white);
    cyl(Y(c) - 0.4 * k, Y(c), R * rr * 1.0, R * rr * 1.1, whiteD);    // cornice
    if (lv > 0) {
      const wy = (Y(a) + 0.5 * k + Y(c) - 0.4 * k) / 2, wh = (Y(c) - Y(a)) * 0.45;
      for (let i = 0; i < 8; i++) archWindow(b, cx, cz, ((i + 0.5) / 8) * Math.PI * 2, R * rr * 0.99, wy - wh * 0.1, Math.min(1.2, R * rr * 0.45), wh, dark);
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * Math.PI * 2, rb = R * rr * 1.26;
        b.add(CYL[0], place(cx + Math.cos(t) * rb, Y(a) + 0.5 * k + 0.5, cz + Math.sin(t) * rb, 0.04, 1, 0.04), IRON);
      }
      b.add(new THREE.TorusGeometry(R * rr * 1.26, 0.04, 3, n * 2).rotateX(Math.PI / 2), place(cx, Y(a) + 0.5 * k + 1, cz, 1, 1, 1), IRON);
    }
  }
  b.add(new THREE.ConeGeometry(R * 0.6, Y(80) - Y(77.5), n, 1), place(cx, (Y(77.5) + Y(80)) / 2, cz, 1, 1, 1), LEAD);
  b.add(CYL[0], place(cx, (Y(80) + Y(85)) / 2, cz, 0.12, Y(85) - Y(80), 0.12), IRON);
  if (lv > 0) for (let i = 0; i < 4; i++) archWindow(b, cx, cz, (i / 4) * Math.PI * 2 + 0.4, R * 0.995, Y(8 + i * 11), 0.6, 1.4, dark);
}

/**
 * The Galata Tower (1348): a round shaft of rough grey stone with slits of windows, a corbelled cornice,
 * then the top: a ring of tall arched windows, the balcony running round on its corbels, a second ring of
 * arched windows and the tall lead cone with its finial (66 m in all, 16.5 m
 * across, the cone about as tall as the tower is wide).
 */
function galata(b: Builder, rec: BuildingRec, lv: Level) {
  const stone = new THREE.Color("#a3977f"), stoneL = new THREE.Color("#b8ac95"), dark = new THREE.Color("#2e2a26"), corbel = new THREE.Color("#8f846f");
  const [cx, cz] = centre(rec.rings[0] as P2[]);
  const k = Math.max(55, rec.top - rec.base) / 66, y0 = rec.base;
  const Y = (h: number) => y0 + h * k;
  const R = Math.max(6.5, Math.min(9, Math.sqrt(area(rec.rings[0] as P2[]) / Math.PI)));
  const seg = lv === 2 ? 20 : lv === 1 ? 16 : 10;
  const cyl = (y: number, h: number, r0: number, r1: number, col: THREE.Color, n = seg) =>
    b.add(new THREE.CylinderGeometry(r1, r0, h, n, 1), place(cx, y + h / 2, cz, 1, 1, 1), col);
  cyl(y0 - 2, Y(37) - y0 + 2, R * 1.03, R, stone);                                   // the shaft
  cyl(Y(37), 0.7 * k, R * 1.02, R * 1.08, corbel);                                   // corbel band
  cyl(Y(37) + 0.7 * k, Y(42) - Y(37) - 0.7 * k, R * 0.99, R * 0.98, stoneL);          // lower ring of windows
  cyl(Y(42), 0.45 * k, R * 1.0, R * 1.16, corbel);                                   // the balcony on its corbels
  cyl(Y(42) + 0.45 * k, 0.3, R * 1.16, R * 1.16, stoneL);
  cyl(Y(42.75), Y(47) - Y(42.75), R * 0.93, R * 0.92, stoneL);                        // upper ring of windows
  cyl(Y(47), 0.5 * k, R * 0.95, R * 1.0, corbel);                                    // eave
  b.add(new THREE.ConeGeometry(R * 0.98, Y(64) - Y(47.5), seg, 1), place(cx, (Y(47.5) + Y(64)) / 2, cz, 1, 1, 1), LEAD);
  b.add(CYL[0], place(cx, Y(65.2), cz, 0.12, Y(66) - Y(64), 0.12), IRON);              // finial
  b.add(new THREE.SphereGeometry(0.35, 6, 4), place(cx, Y(64.6), cz, 1, 1, 1), IRON);
  if (lv === 0) return;
  // the balcony railing
  for (let i = 0; i < seg * 2; i++) {
    const a = (i / (seg * 2)) * Math.PI * 2, x = cx + Math.cos(a) * R * 1.14, z = cz + Math.sin(a) * R * 1.14;
    b.box(x, Y(42) + 0.45 * k + 0.3 + 0.55, z, -Math.sin(a), Math.cos(a), (Math.PI * R * 1.14) / (seg * 2), 0.04, 0.03, IRON);
    b.box(x, Y(42) + 0.45 * k + 0.3 + 0.27, z, -Math.sin(a), Math.cos(a), 0.03, 0.27, 0.03, IRON);
  }
  // windows: arched openings, 16 round each ring; the shaft's small windows climbing in a few lines
  const win = (a: number, r: number, y: number, w: number, h: number) => archWindow(b, cx, cz, a, r, y, w, h, dark);
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    win(a, R * 0.98, Y(39.3), 1.35, 2.6 * k);
    win(a, R * 0.92, Y(44.6), 1.2, 2.3 * k);
  }
  for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) {
    const a = ((i + (j % 2) * 0.5) / 6) * Math.PI * 2 + 0.3;
    win(a, R * (1.03 - (0.03 * (Y(6 + j * 6.5) - y0)) / (Y(37) - y0)), Y(6 + j * 6.5), 0.6, 1.4);
  }
}

/** Atakule: a slim concrete shaft carrying a disc of glass and a mast. */
function atakule(b: Builder, rec: BuildingRec, lv: Level) {
  const concrete = new THREE.Color("#ddd8cc"), glass = new THREE.Color("#46606c"), band = new THREE.Color("#b9b2a2");
  const c = centre(rec.rings[0] as P2[]);
  const H = Math.max(60, rec.top - rec.base);
  const y0 = rec.base, head = y0 + H * 0.74;
  const r = 5.2;
  b.add(CYL[lv], place(c[0], (y0 + head) / 2, c[1], r, head - y0, r), concrete);
  // the disc: a squat glass drum between two concrete rims, the restaurant floors
  b.add(CYL[lv], place(c[0], head + 1, c[1], r * 2.9, 2, r * 2.9), concrete);
  b.add(CYL[lv], place(c[0], head + 6, c[1], r * 3.2, 8, r * 3.2), glass);
  b.add(CYL[lv], place(c[0], head + 10.6, c[1], r * 3.3, 1.2, r * 3.3), band);
  b.add(DOME[lv], place(c[0], head + 11.2, c[1], r * 3.1, 6, r * 3.1), concrete);
  // the mast to the top
  b.add(CYL[0], place(c[0], (head + 17 + y0 + H) / 2, c[1], 0.7, Math.max(2, y0 + H - head - 17), 0.7), band);
}

export function buildTile(recs: BuildingRec[], lv: Level, streets: Streets): THREE.BufferGeometry | null {
  const b = new Builder();
  const minarets = recs.filter((r) => r.style === STYLE.minaret).map((r) => centre(r.rings[0] as P2[]));

  for (const rec of recs) {
    const { style, seed, base, top, rings } = rec;
    const H = top - base;

    if (rec.kind === KIND.hacibayram) { hacibayram(b, rec, lv); continue; }
    if (rec.kind === KIND.portico) { portico(b, rec, lv); continue; }
    if (rec.kind === KIND.tbmm) { tbmm(b, rec, lv); continue; }
    if (rec.kind === KIND.galata && style !== STYLE.part) { galata(b, rec, lv); continue; }
    if (rec.kind === KIND.beyazitTower && style !== STYLE.part) { beyazitTower(b, rec, lv); continue; }
    if (rec.kind === KIND.uniGate) {
      // the long axis along the gate; it faces south, onto Beyazıt Square
      let o = obb(rec.rings[0] as P2[]);
      if (o.W > o.L) o = { ...o, dx: -o.dz, dz: o.dx, L: o.W, W: o.L };
      seraskerGate(b, rec.base, o, o.dx > 0 ? 1 : -1);
      continue;
    }
    if (rec.kind === KIND.guven) {
      // its plan is a U open to the front: the front is the side the area's centre lies away from
      const ring = rec.rings[0] as P2[], c = centre(ring);
      let o = obb(ring);
      if (o.W > o.L) o = { ...o, dx: -o.dz, dz: o.dx, L: o.W, W: o.L };
      const front = Math.sign((o.cx - c[0]) * -o.dz + (o.cz - c[1]) * o.dx) || 1;
      guvenAniti(b, ring, rec.base, o, front);
      continue;
    }
    if (style === STYLE.mosque) {
      const c = centre(rec.rings[0] as P2[]);
      const reach = Math.sqrt(area(rec.rings[0] as P2[])) + 25;
      mosque(b, rec, lv, minarets.some(([mx, mz]) => Math.hypot(mx - c[0], mz - c[1]) < reach));
      continue;
    }

    if (rec.kind === KIND.anitkabir) {
      if (style === STYLE.part) prism(b, rings[0] as P2[], base, top, ANIT_STONE, null, ANIT_STONE); // a pillar
      else anitkabir(b, rec, lv, recs.filter((r) => r.kind === KIND.anitkabir && r.style === STYLE.part));
      continue;
    }
    if (rec.kind === KIND.atakule) {
      // (mapped as more than one piece: the widest draws the tower, the others are inside it)
      const others = recs.filter((r) => r.kind === KIND.atakule && r !== rec);
      if (others.every((r) => area(r.rings[0] as P2[]) <= area(rec.rings[0] as P2[]))) atakule(b, rec, lv);
      continue;
    }
    const p = plan(rec);
    if (style === STYLE.minaret) {
      const r = Math.max(1.1, Math.min(3, Math.sqrt(p.a / Math.PI)));
      minaret(b, p.c[0], p.c[1], base - 0.5, H + 0.5, r, KIND_WALL[rec.kind] && rec.kind !== KIND.sultanahmet ? KIND_WALL[rec.kind] : WALLS[STYLE.minaret][0], lv, H > 50 ? 3 : H > 35 ? 2 : 1);
      continue;
    }
    if (style === STYLE.canopy) {
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
        b.quad([ax, top - 0.6, az], [bx, top - 0.6, bz], [bx, top, bz], [ax, top, az], p.wall);
      }
      cap(b, rings as P2[][], top, p.wall);
      continue;
    }

    // (Galatasaray Lisesi round its courtyard: red tiles, though its plan takes a flat roof here)
    const roofCol = p.tiled || rec.kind === KIND.galatasaray ? pick(ROOF_TILE, seed, 6) : pick(ROOF_FLAT, seed, 6);
    const parapet = lv > 0 && p.roof === "flat" && style !== STYLE.part ? 0.7 : 0;
    const y0 = base - 0.3;

    // walls, with shop floors on street-facing walls
    const shopy = style === STYLE.commercial || rec.kind === KIND.shops || (style === STYLE.apartman && rand(seed, 11) < 0.6);
    const streetEdges: { ax: number; az: number; bx: number; bz: number; len: number; shopH: number; pattern: number }[] = [];
    const floorH = style === STYLE.part ? Math.max(4.5, Math.min(9, (p.wallTop - base) / 2)) : p.floorH;
    for (let ri = 0; ri < rings.length; ri++) {
      const r = rings[ri];
      for (let i = 0; i < r.length; i++) {
        const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
        const len = Math.hypot(bx - ax, bz - az);
        const sc = ri === 0 && lv > 0 && style !== STYLE.part ? streets.facing(ax, az, bx, bz) : -1;
        const row = rec.kind === KIND.shops && ri === 0 ? streets.shops.get([ax, az, bx, bz].map(v => Math.round(v * 10)).join()) : undefined;
        let pattern = style === STYLE.part && p.wallTop - base < 6 ? 0 : p.pattern;
        if (style === STYLE.apartman && row === "historic") pattern = PATTERN.historic;
        if (style === STYLE.apartman && row === "avenue") pattern = PATTERN.commercial;
        let shopH = shopy && (sc === ROAD.main || sc === ROAD.street || sc === ROAD.ped) && H > 7 ? 3.8 : style === STYLE.commercial && lv === 0 ? 3.8 : 0;
        // (a hero street's shops stand on its pavement: on a slope the shop floor reaches up to 3.8 m above
        // the higher end of the front, not above the building's lowest corner)
        if (row) shopH = 3.8 + Math.max(0, Math.max(streets.ground(ax, az), streets.ground(bx, bz)) - base);
        if (sc >= 0) streetEdges.push({ ax, az, bx, bz, len, shopH, pattern });
        // A negative shop height reserves this floor for the separate display mesh.
        b.wallQuad(ax, az, bx, bz, y0, p.wallTop + parapet, p.wall, base, p.wallTop - base, [pattern, floorH, row ? -shopH : shopH, seed % 997]);
        if (parapet && lv === 2) b.quad([bx, p.wallTop, bz], [ax, p.wallTop, az], [ax, p.wallTop + parapet, az], [bx, p.wallTop + parapet, bz], p.wall.clone().multiplyScalar(0.85));
      }
    }

    // roof
    if (p.roof === "bazaar") bazaarRoof(b, rec, lv);
    else if (p.roof === "bedesten") bedestenRoof(b, rec, lv);
    else if (p.roof === "dome" || p.roof === "onion" || p.roof === "domes" || (rec.roof !== ROOF.auto && (p.roof === "pyramid" || p.roof === "hip"))) {
      if (p.roof !== "domes") cap(b, rings as P2[][], p.wallTop, style === STYLE.part ? LEAD.clone().multiplyScalar(0.8) : roofCol);
      mappedRoof(b, p, lv, roofCol);
    } else if (lv === 0 || p.roof === "flat" || p.roof === "none") {
      cap(b, rings as P2[][], top, style === STYLE.part ? LEAD.clone().multiplyScalar(0.8) : roofCol);
    } else {
      cap(b, rings as P2[][], top - 0.16, p.wall.clone().multiplyScalar(0.7));
      if (p.roof === "hip") hipRoof(b, obb(p.outer), top - 0.15, Math.min(obb(p.outer).W * 0.5 + 0.2, 5.5), roofCol, p.wall.clone().multiplyScalar(0.8));
      else {
        let md = Infinity;
        for (let i = 0; i < p.outer.length; i++) {
          const [ax, az] = p.outer[i], [bx, bz] = p.outer[(i + 1) % p.outer.length];
          const l = Math.hypot(bx - ax, bz - az) || 1;
          md = Math.min(md, Math.abs((p.c[0] - ax) * (bz - az) - (p.c[1] - az) * (bx - ax)) / l);
        }
        pyramid(b, p.outer, p.c, top - 0.15, Math.min(md * 0.5, 5), roofCol, 1 + 0.4 / Math.max(md, 0.5));
      }
    }
    if (style === STYLE.church && rec.roof === ROOF.auto) {
      const r = Math.max(2, Math.min(7, Math.sqrt(p.a) * 0.22));
      b.add(DOME[lv], place(p.c[0], top, p.c[1], r, r, r), LEAD);
    }
    // landmark towers
    if (lv === 0 || style === STYLE.part) continue;

    // cumba: the Ottoman bay window over the street
    const wantsCumba = style === STYLE.wooden || (style === STYLE.apartman && rand(seed, 12) < 0.3);
    let cumbas = 0;
    for (const e of streetEdges) {
      if (!wantsCumba || cumbas >= 2 || e.len < 4.5 || H < 6.5) continue;
      const cy0 = base + Math.max(3.2, p.floorH, e.shopH + 0.45), cy1 = top - 0.5;
      if (cy1 - cy0 < 1.8) continue;
      cumbas++;
      const w = Math.min(e.len * 0.55, 5.2) / 2, d = 0.85;
      const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len, nx = -dz, nz = dx;
      const mx = (e.ax + e.bx) / 2 + dx * (rand(seed, 13 + cumbas) - 0.5) * (e.len / 2 - w), mz = (e.az + e.bz) / 2 + dz * (rand(seed, 13 + cumbas) - 0.5) * (e.len / 2 - w);
      const col = p.wall.clone().multiplyScalar(0.96);
      const cpat = [e.pattern, p.floorH, e.shopH, (seed + 5) % 997];
      const A: P2 = [mx - dx * w, mz - dz * w], B: P2 = [mx + dx * w, mz + dz * w];
      const A2: P2 = [A[0] + nx * d, A[1] + nz * d], B2: P2 = [B[0] + nx * d, B[1] + nz * d];
      b.wallQuad(A2[0], A2[1], B2[0], B2[1], cy0, cy1, col, base, H, cpat);
      b.wallQuad(A[0], A[1], A2[0], A2[1], cy0, cy1, col, base, H, [0, 0, 0, 0]);
      b.wallQuad(B2[0], B2[1], B[0], B[1], cy0, cy1, col, base, H, [0, 0, 0, 0]);
      const under = p.wall.clone().multiplyScalar(0.75);
      b.triOut([A[0], cy0 - 0.6, A[1]], [B[0], cy0 - 0.6, B[1]], [B2[0], cy0, B2[1]], [mx, cy0 + 5, mz], under);
      b.triOut([A[0], cy0 - 0.6, A[1]], [B2[0], cy0, B2[1]], [A2[0], cy0, A2[1]], [mx, cy0 + 5, mz], under);
      b.triOut([A[0], cy1, A[1]], [B[0], cy1, B[1]], [B2[0], cy1, B2[1]], [mx, cy1 - 5, mz], roofCol);
      b.triOut([A[0], cy1, A[1]], [B2[0], cy1, B2[1]], [A2[0], cy1, A2[1]], [mx, cy1 - 5, mz], roofCol);
    }
    if (lv < 2) continue;

    // balconies on apartments without a cumba
    if (style === STYLE.apartman && !cumbas && rand(seed, 14) < 0.55) {
      for (const e of streetEdges.slice(0, 2)) {
        if (e.len < 4) continue;
        const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len, nx = -dz, nz = dx;
        const w = Math.min(e.len * 0.6, 7) / 2, d = 1.0;
        const mx = (e.ax + e.bx) / 2 + (nx * d) / 2, mz = (e.az + e.bz) / 2 + (nz * d) / 2;
        const rail = rand(seed, 15) < 0.5 ? IRON : p.wall;
        const panel = [PATTERN.balcony, 1, 0, rail === IRON ? 1 : 0];
        for (let f = 1; f < rec.floors; f++) {
          const y = base + (e.shopH || p.floorH) + (f - 1) * p.floorH;
          if (y > top - 2) break;
          b.box(mx, y, mz, dx, dz, w, 0.09, d / 2, p.wall.clone().multiplyScalar(0.92));
          b.box(mx + (nx * d) / 2, y + 0.55, mz + (nz * d) / 2, dx, dz, w, 0.5, 0.04, rail, IRON, panel);
        }
      }
    }
    // awnings over shop floors
    for (const e of streetEdges) {
      if (!e.shopH || e.len < 3 || rec.kind === KIND.shops) continue;
      const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len, nx = -dz, nz = dx;
      const col = pick(AWNINGS, seed, 30 + Math.floor(e.ax));
      const y = base + 3.3, w = e.len * 0.42;
      const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
      const A: V3 = [mx - dx * w, y, mz - dz * w], B: V3 = [mx + dx * w, y, mz + dz * w];
      const A2: V3 = [A[0] + nx * 1.3, y - 0.55, A[2] + nz * 1.3], B2: V3 = [B[0] + nx * 1.3, y - 0.55, B[2] + nz * 1.3];
      b.quad(A, B, B2, A2, col);
      b.quad(A, A2, B2, B, col);
    }
    // rooftop life on flat roofs
    if (p.roof === "flat" && style !== STYLE.stone) {
      const n = p.a < 80 ? 1 : p.a < 300 ? 2 : 3;
      for (let k = 0; k < n; k++) {
        const pt = insideOffset(p, k);
        if (!pt) continue;
        const r = rand(seed, 60 + k);
        if (r < 0.55) {
          b.add(TANK, place(pt[0], top + 0.9, pt[1], 0.55, 1.3, 0.55), pick(TANKS, seed, 61 + k));
          b.add(TANK, place(pt[0], top + 0.15, pt[1], 0.7, 0.3, 0.7), IRON);
        } else if (r < 0.8) {
          b.add(DISH, place(pt[0], top + 1.0, pt[1], 0.45, 1, 0.45, rand(seed, 62 + k) * 6, 0.9), WALLS[STYLE.minaret][0]);
        } else {
          b.box(pt[0], top + 0.4, pt[1], 1, 0, 0.5, 0.4, 0.35, ROOF_FLAT[1]);
        }
      }
    }
  }
  return b.empty ? null : b.build();
}
