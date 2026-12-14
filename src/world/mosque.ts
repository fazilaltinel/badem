// Parametric Ottoman mosque, oriented to the qibla:
//   small (mahalle) mosques: hipped roof and one minaret
//   domed mosques: square base, windowed drum, lead dome, corner weight turrets, alem
//   larger ones: semi-domes on the qibla axis (2) or on both axes (4), side and corner domes,
//   a domed portico or a courtyard ringed with domed arcades and a şadırvan, and minarets at the entrance corners.
// Landmark mosques pass hand-set proportions through `kind` (100 + 10 × semi-domes + minarets).
import * as THREE from "three";
import type { Streets } from "./streets";
import type { BuildingRec } from "./data";
import { area, centre, obb, pointIn, type P2 } from "./footprint";
import { Builder, rand } from "./geom";
import { cap, dome, HALF_DOME, hipRoof, minaret, OCT, place, DOME, type Level } from "./shapes";
import { LEAD, LEAD_DARK, ROOF_TILE, STONE_DARK, WALLS, STYLE } from "./styles";

const QIBLA_BEARING = 151.6; // degrees from north, from Istanbul
const QX = Math.sin((QIBLA_BEARING * Math.PI) / 180), QZ = -Math.cos((QIBLA_BEARING * Math.PI) / 180);
const WHITE = WALLS[STYLE.minaret][0];

export function mosque(b: Builder, rec: BuildingRec, lv: Level, streets: Streets, hasMinarets: boolean) {
  const { seed, base, top, rings, kind } = rec;
  const outer = rings[0] as P2[];
  const a = area(outer);
  const c = centre(outer);
  const wall = WALLS[STYLE.mosque][seed % WALLS[STYLE.mosque].length];
  const H = top - base;
  const o = obb(outer);

  // qibla-aligned frame: qa points to the qibla, qb to its right
  const longAligned = Math.abs(o.dx * QX + o.dz * QZ) >= Math.abs(-o.dz * QX + o.dx * QZ);
  let [qax, qaz] = longAligned ? [o.dx, o.dz] : [-o.dz, o.dx];
  if (qax * QX + qaz * QZ < 0) { qax = -qax; qaz = -qaz; }
  const qbx = -qaz, qbz = qax;
  const La = longAligned ? o.L : o.W, Lb = longAligned ? o.W : o.L;
  const at = (u: number, v: number): P2 => [o.cx + qax * u + qbx * v, o.cz + qaz * u + qbz * v];

  const hero = kind >= 100;
  const semis = hero ? Math.floor((kind - 100) / 10) : a > 1800 ? 2 : 0;
  const wantMinarets = hero ? (kind - 100) % 10 : a > 3000 ? 2 : 1;

  // ---- small neighbourhood mosque
  if (!hero && a < 170) {
    walls(b, streets, rings as P2[][], base - 0.3, top, wall, base, H);
    cap(b, rings as P2[][], top - 0.1, STONE_DARK);
    hipRoof(b, o, top, Math.min(o.W * 0.55, 4), ROOF_TILE[seed % ROOF_TILE.length], wall.clone().multiplyScalar(0.8), 0.5);
    if (!hasMinarets) {
      const [mx, mz] = at(-La + 1.2, Lb + 1.3);
      minaret(b, mx, mz, base - 0.3, Math.max(18, Math.min(30, H * 2.8)), 0.95, WHITE, lv, 1);
    }
    return;
  }

  // ---- hall vs courtyard (a courtyard not mapped as a hole gets one: the open court inside the arcades)
  const ringsP = (rings as P2[][]).slice();
  let courtyard = ringsP.length > 1 || (La > Lb * 1.45 && a > 1200);
  const ha = courtyard ? Math.min(La, Lb * 1.05) : La;
  const hu = courtyard ? La - ha : 0; // hall centre along qa
  const hb = Lb;
  if (courtyard && ringsP.length === 1) {
    const u0 = -La + 5.6, u1 = hu - ha - 5.6, v = hb - 5.6;
    if (u1 - u0 > 4 && v > 2) ringsP.push(orient([at(u0, v), at(u1, v), at(u1, -v), at(u0, -v)], false));
    else courtyard = false;
  }
  const courtTop = courtyard ? Math.min(top, base + 9) : top;
  const hallTop = top;

  walls(b, streets, ringsP, base - 0.3, courtTop, wall, base, H);
  cap(b, ringsP, courtTop - 0.05, LEAD_DARK);
  if (courtyard) {
    const ring = orient([at(hu + ha, hb), at(hu + ha, -hb), at(hu - ha, -hb), at(hu - ha, hb)], true);
    walls(b, streets, [ring], courtTop - 0.2, hallTop, wall, base, H);
    cap(b, [ring], hallTop, LEAD_DARK);
  }

  // ---- portico inside the footprint, on the entrance side (domed mosques without a courtyard)
  let pu = hu, pa = ha;
  if (!courtyard && a > 250 && ha > hb * 0.8) {
    const depth = Math.min(7, Math.max(3.5, ha * 0.22));
    const n = Math.max(3, Math.round((2 * hb) / 6.5));
    const r = Math.min((hb / n) * 0.88, 3.2);
    for (let i = 0; i < n; i++) {
      const [x, z] = at(-ha + depth / 2, -hb + ((i + 0.5) * 2 * hb) / n);
      b.add(DOME[lv], place(x, hallTop, z, r, r * 0.8, r), LEAD);
    }
    pu = depth / 2;
    pa = ha - depth / 2;
  }

  // ---- dome system over the prayer hall
  let R = semis === 4 ? Math.min(pa, hb) * 0.5 : semis === 2 ? Math.min(hb * 0.82, pa * 0.5) : Math.min(pa, hb) * 0.84;
  R = Math.max(2.6, Math.min(17, R));
  const [hx, hz] = at(pu, 0);
  const blockH = R > 4 ? Math.min(R * 0.14, 2.2) : 0;
  if (blockH) b.box(hx, hallTop + blockH / 2, hz, qax, qaz, R * 1.02, blockH / 2, R * 1.02, wall, LEAD_DARK);
  const drumY = hallTop + blockH;
  dome(b, hx, hz, drumY, R * 0.97, lv, R > 4 ? Math.min(R * 0.2, 3.2) : R * 0.15, wall, 0.82);
  if (lv > 0 && R > 4) {
    for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [x, z] = at(pu + su * R * 0.98, sv * R * 0.98);
      const tr = Math.max(0.6, R * 0.11);
      b.add(OCT, place(x, drumY + R * 0.15, z, tr, R * 0.3, tr), wall);
      b.add(DOME[lv], place(x, drumY + R * 0.3, z, tr * 1.05, tr * 1.1, tr * 1.05), LEAD);
    }
  }
  const dirs: P2[] = semis >= 2 ? [[qax, qaz], [-qax, -qaz]] : [];
  if (semis === 4) dirs.push([qbx, qbz], [-qbx, -qbz]);
  for (const [dx, dz] of dirs) {
    const x = hx + dx * R * 0.98, z = hz + dz * R * 0.98;
    b.add(HALF_DOME[lv], place(x, hallTop + blockH * 0.4, z, R * 0.97, R * 0.8, R * 0.97, Math.atan2(dx, dz)), LEAD);
  }
  if (semis >= 2) {
    const r = Math.min(R * 0.42, hb * 0.3);
    for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [x, z] = at(pu + su * Math.min(pa - r, R * 1.45), sv * Math.min(hb - r, R * 1.45));
      b.add(DOME[lv], place(x, hallTop, z, r, r * 0.85, r), LEAD);
    }
    if (semis === 2 && lv > 0) {
      // side galleries
      const sr = Math.min((hb - R) * 0.8, R * 0.35);
      if (sr > 1.5) for (const sv of [1, -1]) for (const su of [-0.6, 0, 0.6]) {
        const [x, z] = at(pu + su * R, sv * (hb - sr));
        b.add(DOME[lv], place(x, hallTop, z, sr, sr * 0.8, sr), LEAD);
      }
    }
  }

  // ---- courtyard arcades and şadırvan
  if (courtyard && lv > 0) {
    const inset = 2.8, step = 5.4, r = 2.1;
    for (const h of ringsP.slice(1)) {
      for (let k = 0; k < h.length; k++) {
        const p0 = h[k], p1 = h[(k + 1) % h.length];
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const n = Math.floor(len / step);
        if (!n) continue;
        const nx = (p1[1] - p0[1]) / len, nz = -(p1[0] - p0[0]) / len; // holes run clockwise: this points into the arcade
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          const x = p0[0] + (p1[0] - p0[0]) * t + nx * inset, z = p0[1] + (p1[1] - p0[1]) * t + nz * inset;
          if (pointIn(x, z, outer)) b.add(DOME[lv], place(x, courtTop, z, r, r * 0.8, r), LEAD);
        }
      }
      const [sx, sz] = centre(h);
      b.add(OCT, place(sx, base + 2, sz, 2.4, 4.4, 2.4), WHITE);
      b.add(DOME[lv], place(sx, base + 4.2, sz, 2.8, 1.6, 2.8), LEAD);
    }
  }

  // ---- minarets at the entrance corners of the hall (and the far courtyard corners for four)
  if (!hasMinarets && wantMinarets > 0) {
    const big = hero || a > 2500;
    const mh = big ? Math.max(48, Math.min(70, H * 3.2)) : Math.max(22, Math.min(46, H * 2.6));
    const mr = big ? 1.7 : 1.15;
    // (5: four equal minarets at the corners of the hall itself, as at Kocatepe)
    const corners = wantMinarets === 5;
    const spots: P2[] = corners
      ? [at(hu - ha - 0.4, hb + 0.6), at(hu - ha - 0.4, -hb - 0.6), at(hu + ha + 0.4, hb + 0.6), at(hu + ha + 0.4, -hb - 0.6)]
      : [at(hu - ha - 0.4, hb + 0.6), at(hu - ha - 0.4, -hb - 0.6), at(-La + 1, hb - 1), at(-La + 1, -hb + 1)];
    const order = wantMinarets === 1 ? [rand(seed, 3) < 0.5 ? 0 : 1] : wantMinarets === 2 ? [0, 1] : [0, 1, 2, 3];
    const tall = corners ? Math.max(mh, 80) : mh;
    for (const i of order) {
      const [x, z] = spots[i];
      const h = corners ? tall : i >= 2 ? mh * 0.85 : mh;
      minaret(b, x, z, base - 0.3, h, corners ? 2.0 : mr, WHITE, lv, big ? (i >= 2 && !corners ? 2 : 3) : 1);
    }
  }
}

/** Ring with counter-clockwise (outer) or clockwise (hole) winding on the map (north up). */
function orient(r: P2[], ccw: boolean): P2[] {
  let sa = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) sa += r[j][0] * -r[i][1] - r[i][0] * -r[j][1];
  return sa > 0 === ccw ? r : r.slice().reverse();
}

function walls(b: Builder, streets: Streets, rings: P2[][], y0: number, y1: number, col: THREE.Color, base: number, H: number) {
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
    const floor = streets.floor(ax, az, bx, bz, base);
    b.wallQuad(ax, az, bx, bz, y0, y1, col, floor, H + base - floor, [5, Math.max(4.5, Math.min(9, (y1 - base) / 2)), 0, 11]);
  }
}
