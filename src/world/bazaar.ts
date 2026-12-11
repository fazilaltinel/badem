// The Grand Bazaar roofscape: a terracotta-washed roof over the whole market, long
// barrel vaults over its inner streets with little lantern domes along their crests, rows of small domes
// over the shop blocks between them, and the two bedestens (İç Bedesten, Sandal Bedesteni) standing a
// little higher under regular grids of lead domes.
import * as THREE from "three";
import type { BuildingRec, CityIndex } from "./data";
import { obb, pointIn, type P2 } from "./footprint";
import type { Builder } from "./geom";
import { cap, CYL, DOME, place, type Level } from "./shapes";
import { LEAD } from "./styles";

const ROOF = new THREE.Color("#9c6450");
const VAULT = new THREE.Color("#b97c62");
const SMALL = new THREE.Color("#ab6c55");
const LANTERN = new THREE.Color("#9aa0a2");

let streets: [number, number, number, number][] = []; // segments: ax, az, bx, bz

export function setBazaar(idx: CityIndex) {
  streets = [];
  for (const line of idx.bazaar?.streets ?? []) for (let i = 2; i < line.length; i += 2)
    streets.push([line[i - 2] / 10, line[i - 1] / 10, line[i] / 10, line[i + 1] / 10]);
}

function distToStreets(x: number, z: number): number {
  let m = Infinity;
  for (const [ax, az, bx, bz] of streets) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    m = Math.min(m, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return m;
}

/** A barrel vault from a to b: a squashed half-cylinder of radius r springing from height y. */
function vault(b: Builder, ax: number, az: number, bx: number, bz: number, y: number, r: number, seg: number) {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.5) return;
  const px = -(bz - az) / len, pz = (bx - ax) / len;
  const P = (x: number, z: number, a: number): [number, number, number] => [x + px * Math.cos(a) * r, y + Math.sin(a) * r * 0.62, z + pz * Math.cos(a) * r];
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI, a1 = ((k + 1) / seg) * Math.PI;
    b.quad(P(ax, az, a0), P(bx, bz, a0), P(bx, bz, a1), P(ax, az, a1), VAULT);
  }
  // end caps (half discs), so a vault seen end-on is closed
  for (const [x, z, s] of [[ax, az, 1], [bx, bz, -1]] as const) {
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI, a1 = ((k + 1) / seg) * Math.PI;
      const c: [number, number, number] = [x, y, z];
      if (s > 0) b.tri(c, P(x, z, a1), P(x, z, a0), VAULT); else b.tri(c, P(x, z, a0), P(x, z, a1), VAULT);
    }
  }
}

export function bazaarRoof(b: Builder, rec: BuildingRec, lv: Level) {
  const outer = rec.rings[0] as P2[];
  const y = rec.top;
  cap(b, rec.rings as P2[][], y, ROOF);
  // vaults along the inner streets, with a lantern dome every 11 m on the crest
  const seg = lv === 0 ? 3 : 6;
  for (const [ax, az, bx, bz] of streets) {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (!pointIn(mx, mz, outer)) continue;
    vault(b, ax, az, bx, bz, y - 0.05, 2.3, seg);
    if (lv === 0) continue;
    const len = Math.hypot(bx - ax, bz - az);
    for (let s = 5; s < len - 2; s += 11) {
      const x = ax + ((bx - ax) * s) / len, z = az + ((bz - az) * s) / len;
      b.add(DOME[0], place(x, y + 1.35, z, 1.15, 0.8, 1.15), LANTERN);
    }
  }
  if (lv === 0) return;
  // rows of small domes over the shop blocks, kept off the vaults
  const o = obb(outer), cell = lv === 2 ? 4.6 : 6.2;
  for (let v = -o.W + cell / 2; v < o.W; v += cell) {
    for (let u = -o.L + cell / 2; u < o.L; u += cell) {
      const x = o.cx + o.dx * u - o.dz * v, z = o.cz + o.dz * u + o.dx * v;
      if (!pointIn(x, z, outer) || distToStreets(x, z) < 3.6) continue;
      b.add(DOME[0], place(x, y, z, cell * 0.33, cell * 0.2, cell * 0.33), SMALL);
    }
  }
}

/** A bedesten: a regular grid of lead domes on low drums (İç Bedesten 3 × 5, Sandal 4 × 5). */
export function bedestenRoof(b: Builder, rec: BuildingRec, lv: Level) {
  const outer = rec.rings[0] as P2[];
  const y = rec.top;
  cap(b, rec.rings as P2[][], y, LEAD.clone().multiplyScalar(0.92));
  const o = obb(outer);
  const nu = Math.max(1, Math.round((2 * o.L) / 9.3)), nv = Math.max(1, Math.round((2 * o.W) / 9.3));
  const cu = (2 * o.L) / nu, cv = (2 * o.W) / nv, r = Math.min(cu, cv) * 0.42;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = -o.L + cu * (i + 0.5), v = -o.W + cv * (j + 0.5);
    const x = o.cx + o.dx * u - o.dz * v, z = o.cz + o.dz * u + o.dx * v;
    if (!pointIn(x, z, outer)) continue; // (an L-shaped hall, the Spice Bazaar: only over the building)
    if (lv > 0) b.add(CYL[lv], place(x, y + 0.4, z, r * 1.04, 0.8, r * 1.04), LEAD.clone().multiplyScalar(0.85));
    b.add(DOME[lv], place(x, y + (lv > 0 ? 0.8 : 0), z, r, r * 0.72, r), LEAD);
  }
}
