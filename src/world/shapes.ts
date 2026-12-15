// Shared low-poly shape helpers used by buildings, mosques and landmark features.
import * as THREE from "three";
import type { OBB, P2 } from "./footprint";
import { Builder, type V3 } from "./geom";
import { IRON, LEAD } from "./styles";

export type Level = 0 | 1 | 2;

const seg = (n: number[]) => (lv: Level) => n[lv];
const domeSeg = seg([10, 16, 22]);
export const DOME = ([0, 1, 2] as Level[]).map((lv) => new THREE.SphereGeometry(1, domeSeg(lv), Math.max(4, domeSeg(lv) / 2 - 2), 0, Math.PI * 2, 0, Math.PI / 2));
export const HALF_DOME = ([0, 1, 2] as Level[]).map((lv) => new THREE.SphereGeometry(1, Math.max(6, domeSeg(lv) / 2), Math.max(3, domeSeg(lv) / 2 - 3), 0, Math.PI, 0, Math.PI / 2));
export const ONION = ([0, 1, 2] as Level[]).map((lv) => new THREE.SphereGeometry(1, domeSeg(lv), 6, 0, Math.PI * 2, 0, Math.PI * 0.62));
export const CYL = ([0, 1, 2] as Level[]).map((lv) => new THREE.CylinderGeometry(1, 1, 1, [6, 8, 12][lv], 1));
export const OCT = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
export const CONE = ([0, 1, 2] as Level[]).map((lv) => new THREE.ConeGeometry(1, 1, [6, 8, 12][lv], 1));
export const CONE4 = new THREE.ConeGeometry(1, 1, 4, 1);
export const TANK = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
export const DISH = new THREE.CylinderGeometry(1, 0.2, 0.25, 8, 1);

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
export function place(x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY = 0, rotX = 0): THREE.Matrix4 {
  Q.setFromEuler(E.set(rotX, rotY, 0, "YXZ"));
  return M.compose(V.set(x, y, z), Q, S.set(sx, sy, sz));
}

/** Flat polygon (with holes) facing up. */
export function cap(b: Builder, rings: P2[][], y: number, color: THREE.Color) {
  const contour = rings[0].map(([x, z]) => new THREE.Vector2(x, z));
  const holes = rings.slice(1).map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
  let tris: number[][];
  try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch { return; }
  const all = [...contour, ...holes.flat()];
  for (const [i, j, k] of tris) {
    const a = all[i], c = all[j], d = all[k];
    const up = (c.x - a.x) * (d.y - a.y) - (c.y - a.y) * (d.x - a.x) < 0;
    if (up) b.tri([a.x, y, a.y], [c.x, y, c.y], [d.x, y, d.y], color);
    else b.tri([a.x, y, a.y], [d.x, y, d.y], [c.x, y, c.y], color);
  }
}

/** Hipped roof over an oriented rectangle; ridge along the long axis. */
export function hipRoof(b: Builder, o: OBB, y: number, rise: number, color: THREE.Color, eave: THREE.Color | null, overhang = 0.45) {
  const L = o.L + overhang, W = o.W + overhang;
  const px = -o.dz, pz = o.dx;
  const P = (u: number, v: number, yy: number): V3 => [o.cx + o.dx * u + px * v, yy, o.cz + o.dz * u + pz * v];
  const r = Math.max(0, L - W);
  const c1 = P(L, W, y), c2 = P(-L, W, y), c3 = P(-L, -W, y), c4 = P(L, -W, y);
  const r1 = P(r, 0, y + rise), r2 = P(-r, 0, y + rise);
  const inside: V3 = [o.cx, y - 50, o.cz];
  b.triOut(c1, c2, r2, inside, color); b.triOut(c1, r2, r1, inside, color);
  b.triOut(c3, c4, r1, inside, color); b.triOut(c3, r1, r2, inside, color);
  b.triOut(c2, c3, r2, inside, color);
  b.triOut(c4, c1, r1, inside, color);
  if (!eave) return;
  const d = 0.22;
  // A single soffit closes all four overhangs when looking up from the street.
  const below = (p: V3): V3 => [p[0], p[1] - d, p[2]];
  b.quad(below(c1), below(c2), below(c3), below(c4), eave);
  for (const [a, c] of [[c1, c2], [c2, c3], [c3, c4], [c4, c1]] as [V3, V3][]) {
    b.quad(a, c, below(c), below(a), eave);
  }
}

/** Pyramid from a ring to an apex above its centre. grow > 1 pushes the eaves out. */
export function pyramid(b: Builder, ring: P2[], c: P2, y: number, rise: number, color: THREE.Color, grow = 1) {
  const [cx, cz] = c;
  const apex: V3 = [cx, y + rise, cz];
  const inside: V3 = [cx, y - 50, cz];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    b.triOut([cx + (ax - cx) * grow, y, cz + (az - cz) * grow], [cx + (bx - cx) * grow, y, cz + (bz - cz) * grow], apex, inside, color);
  }
}

/** Ottoman pencil minaret: shaft, şerefe balconies, conical lead cap. */
export function minaret(b: Builder, x: number, z: number, y0: number, h: number, r: number, color: THREE.Color, lv: Level, balconies = h > 40 ? 2 : 1) {
  const shaftH = h * 0.84;
  b.add(CYL[lv], place(x, y0 + 1.5, z, r * 1.25, 3, r * 1.25), color); // base
  b.add(CYL[lv], place(x, y0 + shaftH / 2, z, r, shaftH, r), color);
  for (let i = 0; i < balconies; i++) {
    const y = y0 + shaftH * (0.74 - i * 0.2);
    b.add(CYL[lv], place(x, y, z, r * 1.7, 0.6, r * 1.7), color);
    if (lv > 0) b.add(CYL[lv], place(x, y + 0.75, z, r * 1.6, 0.9, r * 1.6), IRON);
  }
  b.add(CONE[lv], place(x, y0 + shaftH + (h - shaftH) / 2, z, r * 1.08, h - shaftH, r * 1.08), LEAD);
  b.add(CONE4, place(x, y0 + h + 0.8, z, 0.15, 1.6, 0.15), LEAD);
}

/** Dome on an optional windowed drum, with an alem finial. Returns the top height. */
export function dome(b: Builder, x: number, z: number, y: number, r: number, lv: Level, drumH: number, drumCol: THREE.Color, rise = 0.88, windows = true): number {
  if (drumH > 0) {
    const n = lv === 0 ? 10 : 16;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      // counter-clockwise on the map (x east, z south): angle increases toward north
      const ax = x + Math.cos(a0) * r, az = z - Math.sin(a0) * r, bx = x + Math.cos(a1) * r, bz = z - Math.sin(a1) * r;
      b.wallQuad(ax, az, bx, bz, y, y + drumH, drumCol, y - 1.6, drumH + 1.6, windows && drumH > 2.4 ? [5, drumH + 1.0, 0, 7] : [0, 0, 0, 0]);
    }
    cap(b, [Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, z - Math.sin((i / n) * Math.PI * 2) * r] as P2)], y + drumH, drumCol);
  }
  const y1 = y + drumH;
  b.add(DOME[lv], place(x, y1, z, r * 1.01, r * rise, r * 1.01), LEAD);
  b.add(CONE4, place(x, y1 + r * rise + Math.max(0.8, r * 0.08), z, Math.max(0.15, r * 0.02), Math.max(1.6, r * 0.16), Math.max(0.15, r * 0.02)), LEAD);
  return y1 + r * rise;
}

/** A vertical prism over a ring (any winding): walls with optional shader windows and a flat top. */
export function prism(b: Builder, ring: P2[], y0: number, y1: number, color: THREE.Color, pattern: number[] | null, top: THREE.Color | null) {
  let sa = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sa += ring[j][0] * -ring[i][1] - ring[i][0] * -ring[j][1];
  const r = sa > 0 ? ring : ring.slice().reverse(); // counter-clockwise on the map = walls face out
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
    b.wallQuad(ax, az, bx, bz, y0, y1, color, y0, y1 - y0, pattern ?? [0, 0, 0, 0]);
  }
  if (top) cap(b, [r], y1, top);
}
