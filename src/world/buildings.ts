// Turns one tile of building records into a merged, flat-shaded mesh at one of three levels:
//   0 far   extruded footprints, flat roofs in roof colour, shader windows, simple domes/minarets
//   1 lite  + hipped / pyramid tiled roofs with eaves, parapets, cumba bay windows, shop floors on streets
//   2 full  + balconies, shop awnings, rooftop water tanks / dishes / AC boxes, finer domes
// OSM building parts (Sultanahmet, Ayasofya, …) render with their own heights and roof shapes; mosques
// go through the parametric generator in mosque.ts.
import * as THREE from "three";
import { architecture, block } from "./architecture";
import { balcony, ledge, shadeFront, type Front } from "./frontage";
import { rooftop } from "./rooftops";
import { PATTERN, windowColumns } from "../engine/facade";
import type { BuildingRec } from "./data";
import { area, centre, isConvex, obb, pointIn, type P2 } from "./footprint";
import { Builder, pick, rand, type V3 } from "./geom";
import { galata } from "./galata";
import { mosque } from "./mosque";
import { guvenAniti, seraskerGate } from "./monuments";
import { bazaarRoof, bedestenRoof } from "./bazaar";
import { cap, CONE, CYL, DOME, hipRoof, minaret, ONION, place, prism, pyramid, type Level } from "./shapes";
import { ROAD, type Streets } from "./streets";
import { AWNINGS, IRON, KIND, KIND_WALL, LEAD, LEAD_DARK, ROOF, ROOF_FLAT, ROOF_TILE, STYLE, WALLS } from "./styles";

export type { Level };

const PATTERN_OF: Record<number, number> = {
  [STYLE.apartman]: PATTERN.apartman, [STYLE.wooden]: PATTERN.wooden, [STYLE.commercial]: PATTERN.commercial,
  [STYLE.stone]: PATTERN.stone, [STYLE.church]: PATTERN.stone, [STYLE.tower]: PATTERN.stone, [STYLE.mosque]: PATTERN.mosque, [STYLE.part]: PATTERN.mosque,
};

type RoofKind = "flat" | "hip" | "pyramid" | "dome" | "onion" | "domes" | "bazaar" | "bedesten" | "none";

interface Plan {
  local: ReturnType<typeof architecture>;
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

function plan(rec: BuildingRec, streets: Streets): Plan {
  const outer = rec.rings[0] as P2[];
  const a = area(outer);
  const { style, seed } = rec;
  const c = centre(outer);
  const local = architecture(rec, streets.areas.get(block(...c)));
  const wall = local?.wall ?? KIND_WALL[rec.kind] ?? pick(WALLS[style] ?? WALLS[STYLE.apartman], seed);
  const pattern = local?.pattern ?? PATTERN_OF[style] ?? 0;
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
    tiled = local?.tiled ?? (style === STYLE.wooden || style === STYLE.church || (style === STYLE.stone && a < 1500) || (style === STYLE.apartman && rand(seed, 5) < 0.42) || (style === STYLE.commercial && rand(seed, 5) < 0.2));
    if (style === STYLE.mosque || style === STYLE.minaret || style === STYLE.canopy) roof = "none";
    else if (tiled && rec.rings.length === 1) {
      if (rect()) roof = "hip";
      else if (isConvex(outer) && outer.length <= 9) roof = "pyramid";
    }
    if (roof === "flat") tiled = false;
  }
  return { rec, outer, a, c, local, wall, pattern, floorH, roof, tiled, wallTop };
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

export function hallPlan(rec: BuildingRec, streets: Streets) {
  const { cx, cz, dx, dz, L, W } = obb(rec.rings[0]);
  // Face the mapped porticoes of the ceremonial square, to the south-west.
  const front = dx > 0 ? -1 : 1;
  const at = (u: number, v: number): P2 => [cx + dx * u * front - dz * v, cz + dz * u * front + dx * v];
  const run = 14.7, toe = L + 1.9 + run;
  const low = Math.max(rec.base, streets.ground(...at(toe, 0)) + 0.1);
  const floor = low + 42 * 0.15;
  const roof = floor + 14.4, base = rec.base - 1.5;
  return { cx, cz, dx, dz, L, W, at, run, toe, low, floor, roof, base };
}

// The mapped pillars are individually draped on a hillside. Seat all of them on
// one terrace, using the uphill end and the documented 14.4 m colonnade.
function anitkabir(b: Builder, rec: BuildingRec, lv: Level, parts: BuildingRec[], streets: Streets) {
  const { cx, cz, dx, dz, L, W, at, run, toe, low, floor, roof, base } = hallPlan(rec, streets);
  const stone = ANIT_STONE, shade = new THREE.Color("#bcae94"), trim = new THREE.Color("#d0b992");
  const bronze = new THREE.Color("#403932"), shadow = new THREE.Color("#766851");
  const box = (u: number, v: number, y: number, l: number, w: number, h: number, col: THREE.Color, top = col) => {
    const [x, z] = at(u, v);
    b.box(x, y + h / 2, z, dx, dz, l, h / 2, w, col, top);
  };
  box(0, 0, base, L + 1.6, W + 1.6, floor - base - 0.55, shade);
  box(0, 0, floor - 0.55, L + 1.9, W + 1.9, 0.55, stone);
  box(0, 0, floor, L - 7, W - 7, 14.4, shadow);
  for (const part of parts) {
    const [x, z] = centre(part.rings[0]);
    if (Math.abs((x - cx) * dx + (z - cz) * dz) < L - 4 && Math.abs((z - cz) * dx - (x - cx) * dz) < W - 4) continue;
    prism(b, part.rings[0], floor, roof, stone, null, null);
  }
  box(0, 0, roof, L + 0.15, W + 0.15, 0.38, trim);
  box(0, 0, roof + 0.38, L, W, 3.15, stone);
  box(0, 0, roof + 3.53, L + 0.28, W + 0.28, 0.32, trim);
  box(0, 0, roof + 3.85, L - 3, W - 3, 1.2, shade, LEAD_DARK);
  const steps = lv ? 42 : 7;
  for (let k = 0; k < steps; k++) {
    const y = low + (floor - low) * (k + 1) / steps;
    box(toe - (k + 0.5) * run / steps, 0, low - 1.5, run / steps / 2, W * 0.63, y - low + 1.5, shade, stone);
  }
  if (!lv) return;
  for (const sign of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      box(L + 1.9 + (k + 0.5) * run / 3, sign * W * 0.8, low - 1.5, run / 6, W * 0.17, floor - low + 2 - k * 1.65, trim, stone);
    }
    for (let k = -5; k <= 5; k++) box(k * 4.4, sign * (W + 1.61), floor - 2.3, 0.68, 0.035, 0.92, shadow);
  }
  // Recessed bronze doors, divided into panels, behind the central columns.
  for (const v of [-6.1, 0, 6.1]) {
    box(L - 6.92, v, floor, 0.12, 2.16, 9.25, shade);
    box(L - 6.76, v, floor, 0.08, 1.89, 8.92, bronze);
    if (lv === 2) {
      for (const j of [-1, 0, 1]) box(L - 6.66, v + j * 1.82, floor, 0.04, 0.04, 8.9, trim);
      for (let j = 1; j <= 5; j++) box(L - 6.66, v, floor + j * 1.75, 0.04, 1.84, 0.065, trim);
    }
  }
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
    if (rec.kind === KIND.galata && style !== STYLE.part) {
      const [x, z] = centre(rings[0]);
      galata(b, x, z, base, Math.max(55, H), Math.max(6.5, Math.min(9, Math.sqrt(area(rings[0]) / Math.PI))), lv);
      continue;
    }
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
      mosque(b, rec, lv, streets, minarets.some(([mx, mz]) => Math.hypot(mx - c[0], mz - c[1]) < reach));
      continue;
    }

    if (rec.kind === KIND.anitkabir) {
      if (style !== STYLE.part) anitkabir(b, rec, lv, recs.filter(r => r.kind === KIND.anitkabir && r.style === STYLE.part), streets);
      continue;
    }
    if (rec.kind === KIND.atakule) {
      // (mapped as more than one piece: the widest draws the tower, the others are inside it)
      const others = recs.filter((r) => r.kind === KIND.atakule && r !== rec);
      if (others.every((r) => area(r.rings[0] as P2[]) <= area(rec.rings[0] as P2[]))) atakule(b, rec, lv);
      continue;
    }
    const p = plan(rec, streets);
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
    const parapet = lv > 0 && p.roof === "flat" && style !== STYLE.part ? (p.local?.modern ? 0.46 : p.local?.historic ? 0.86 : 0.7) : 0;
    const y0 = base - 0.3;

    // walls, with shop floors on street-facing walls
    const shopy = style === STYLE.commercial || rec.kind === KIND.shops || (style === STYLE.apartman && rand(seed, 11) < (p.local?.area === "cankaya" ? 0.22 : 0.6));
    const streetEdges: Front[] = [];
    let entry: Front | undefined;
    const floorH = style === STYLE.part ? Math.max(4.5, Math.min(9, (p.wallTop - base) / 2)) : p.floorH;
    for (let ri = 0; ri < rings.length; ri++) {
      const r = rings[ri];
      for (let i = 0; i < r.length; i++) {
        const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
        const len = Math.hypot(bx - ax, bz - az);
        const sc = ri === 0 && lv > 0 && style !== STYLE.part ? streets.facing(ax, az, bx, bz) : -1;
        const row = rec.kind === KIND.shops && ri === 0 ? streets.shops.get([ax, az, bx, bz].map(v => Math.round(v * 10)).join()) : undefined;
        let pattern = style === STYLE.part && p.wallTop - base < 6 ? 0 : p.pattern;
        if (row === "historic" && !p.local) pattern = PATTERN.historic;
        if (row === "avenue") pattern = style === STYLE.apartman ? PATTERN.modern : PATTERN.ribbon;
        // The record starts at the lowest corner, often a floor below the uphill street.
        // Keep the foundation, but set openings and projections from the local pavement.
        const rise = !row && lv && len >= 9 && pattern && style !== STYLE.part
          ? Math.abs(streets.ground(bx, bz) - streets.ground(ax, az)) : 0;
        const shop = (shopy && (sc === ROAD.main || sc === ROAD.street || sc === ROAD.ped) && H > 7)
          || (style === STYLE.commercial && lv === 0);
        // Step long, steep runs in level bays. Mapped displays already step independently.
        const n = rise > 1.1 ? Math.min(Math.floor(len / 4.5), Math.ceil(rise / 1.1)) : 1;
        for (let k = 0; k < n; k++) {
          const u = k / n, v = (k + 1) / n;
          const x = ax + (bx - ax) * u, z = az + (bz - az) * u;
          const X = ax + (bx - ax) * v, Z = az + (bz - az) * v;
          const floor = pattern ? streets.floor(x, z, X, Z, base) : base;
          const shopH = row || (shop && p.wallTop - floor >= 3.8) ? 3.8 : 0;
          const entrance = !entry && !shopH && sc >= 0 && len / n >= 4 && p.wallTop - floor > 3.2 &&
            (style === STYLE.apartman || style === STYLE.wooden) && (rec.kind === KIND.none || rec.kind === KIND.restored) &&
            floor - streets.ground((x + X) / 2, (z + Z) / 2) < 0.58 &&
            streets.facing(x, z, X, Z, 3) >= 0;
          const tag = Math.abs(seed % 997) + (entrance ? 1000 : 0);
          if (sc >= 0) {
            const edge = { ax: x, az: z, bx: X, bz: Z, len: len / n, floor, shopH, pattern, pat: b.pat.length, seed: tag };
            streetEdges.push(edge);
            if (entrance) entry = edge;
          }
          // A negative shop height reserves this floor for the separate display mesh.
          b.wallQuad(x, z, X, Z, y0, p.wallTop + parapet, p.wall, floor, p.wallTop - floor, [pattern, floorH, row ? -shopH : shopH, tag]);
        }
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
    const wantsCumba = style === STYLE.wooden || (p.local?.bay ?? (style === STYLE.apartman && rand(seed, 12) < 0.3));
    if (wantsCumba) streetEdges.sort((a, b) => b.len - a.len);
    let cumbas = 0;
    for (const e of streetEdges) {
      if (!wantsCumba || cumbas >= lv || e.len < 4.5 || H < 6.5) break;
      const cy0 = e.floor + Math.max(3.2, p.floorH, e.shopH + 0.45), cy1 = p.wallTop - 0.16;
      if (cy1 - cy0 < 1.8) continue;
      const columns = windowColumns(e.pattern, Math.abs(seed % 997), e.len);
      if (columns < 2 || e.pattern === PATTERN.ribbon) continue;
      const pitch = e.len / columns;
      const span = Math.max(1, Math.floor(Math.min(e.len * 0.65, 5.6) / pitch));
      const w = span * pitch / 2 - 0.08, d = streets.projection(e, 0.85);
      if (d < 0.35) continue;
      cumbas++;
      const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len, nx = -dz, nz = dx;
      // If the opening count is asymmetric, choose either side of centre.
      const offset = (columns - span) % 2 ? (rand(seed, 13 + cumbas) < 0.5 ? -0.5 : 0.5) * pitch : 0;
      const mx = (e.ax + e.bx) / 2 + dx * offset, mz = (e.az + e.bz) / 2 + dz * offset;
      const col = p.wall.clone().multiplyScalar(0.96);
      const cpat = [e.pattern, p.floorH, e.shopH, Math.abs(seed % 997)];
      const A: P2 = [mx - dx * w, mz - dz * w], B: P2 = [mx + dx * w, mz + dz * w];
      const A2: P2 = [A[0] + nx * d, A[1] + nz * d], B2: P2 = [B[0] + nx * d, B[1] + nz * d];
      b.wallQuad(A2[0], A2[1], B2[0], B2[1], cy0, cy1, col, e.floor, p.wallTop - e.floor, cpat);
      b.wallQuad(A[0], A[1], A2[0], A2[1], cy0, cy1, col, base, H, [0, 0, 0, 0]);
      b.wallQuad(B2[0], B2[1], B[0], B[1], cy0, cy1, col, base, H, [0, 0, 0, 0]);
      const under = p.wall.clone().multiplyScalar(0.75);
      const drop = lv === 2 ? 0.4 : 0;
      const a: V3 = [A[0], cy0 - drop, A[1]], c: V3 = [B[0], cy0 - drop, B[1]];
      const f: V3 = [A2[0], cy0, A2[1]], g: V3 = [B2[0], cy0, B2[1]];
      b.quad(a, c, g, f, under);
      if (drop) {
        b.triOut(a, f, [A[0], cy0, A[1]], [mx, cy0, mz], col);
        b.triOut(c, g, [B[0], cy0, B[1]], [mx, cy0, mz], col);
      }
      b.triOut([A[0], cy1, A[1]], [B[0], cy1, B[1]], [B2[0], cy1, B2[1]], [mx, cy1 - 5, mz], roofCol);
      b.triOut([A[0], cy1, A[1]], [B2[0], cy1, B2[1]], [A2[0], cy1, A2[1]], [mx, cy1 - 5, mz], roofCol);
    }
    if (lv < 2) continue;

    if (entry) {
      const depth = streets.projection(entry, 0.48);
      if (depth > 0.1) {
        ledge(b, entry, entry.floor + 2.62, 2.28, 0.16, depth, p.wall);
        const ground = Math.max(base, streets.ground((entry.ax + entry.bx) / 2, (entry.az + entry.bz) / 2));
        ledge(b, entry, ground - 0.17, 2.02, entry.floor-ground+0.235, Math.min(depth, 0.28), p.wall.clone().multiplyScalar(0.8));
      }
    }
    const classic = (p.local?.historic || p.local?.area === "ulus") && p.pattern !== PATTERN.ribbon;
    const long = p.pattern === PATTERN.modern;
    const hasBalcony = !cumbas && style === STYLE.apartman && p.pattern !== PATTERN.ribbon && rand(seed, 14) < (long ? 0.81 : classic ? 0.42 : 0.55);
    // Spend depth on the main frontage first, not the shortest corner chamfer.
    if (!wantsCumba && (classic || hasBalcony)) streetEdges.sort((a, b) => b.len - a.len);
    for (let i = 0; (classic || hasBalcony) && i < Math.min(2, streetEdges.length); i++) {
      const e = streetEdges[i];
      if (e.len < 4 || p.wallTop - e.floor < 5) continue;
      const depth = streets.projection(e, long ? 1.24 : classic ? 0.75 : 1);
      if (classic && depth > 0.24 && e.pattern !== PATTERN.ribbon)
        ledge(b, e, p.wallTop - 0.24, e.len, 0.23, 0.23, p.wall);
      if (!hasBalcony || depth < 0.4) continue;
      const width = long ? Math.min(e.len - 0.8, 12) : classic ? Math.min(e.len * 0.48, 4.2) : Math.min(e.len * 0.6, 7);
      const glazed = classic || rand(seed, 15) < 0.56;
      for (let f = 1; f < rec.floors; f++) {
        const y = e.floor + (e.shopH || p.floorH) + (f - 1) * p.floorH;
        if (y > p.wallTop - 2 || (classic && f > 2)) break;
        balcony(b, e, y, width, depth, p.wall, glazed);
        e.balconies = Math.min(31, f) * 32 + Math.round(width * 2);
      }
    }
    // awnings over shop floors
    for (const e of streetEdges) {
      if (!e.shopH || e.len < 3 || rec.kind === KIND.shops) continue;
      const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len, nx = -dz, nz = dx;
      const depth = streets.projection(e, 1.3);
      if (depth < 0.4) continue;
      e.awning = true;
      const col = pick(AWNINGS, seed, 30 + Math.floor(e.ax));
      const y = e.floor + 3.3, w = e.len * 0.42;
      const mx = (e.ax + e.bx) / 2, mz = (e.az + e.bz) / 2;
      const A: V3 = [mx - dx * w, y, mz - dz * w], B: V3 = [mx + dx * w, y, mz + dz * w];
      const A2: V3 = [A[0] + nx * depth, y - 0.42 * depth, A[2] + nz * depth], B2: V3 = [B[0] + nx * depth, y - 0.42 * depth, B[2] + nz * depth];
      b.quad(A, A2, B2, B, col);
      b.quad(A, B, B2, A2, col.clone().multiplyScalar(0.76));
      b.quad([A2[0], A2[1] - 0.14, A2[2]], [B2[0], B2[1] - 0.14, B2[2]], B2, A2, col);
    }
    for (const e of streetEdges) shadeFront(b, e);
    if (p.roof === "flat" && (style === STYLE.apartman || style === STYLE.commercial))
      rooftop(b, rec, p.a);
  }
  return b.empty ? null : b.build();
}
