// Local projection and small 2D geometry helpers. Local space: x = east, z = south, metres.
import type { CityConfig } from "../cities/types";

export type Pt = [number, number];
export type Ring = Pt[];

export interface Projection {
  lat: number;
  lon: number;
  kx: number;
  kz: number;
}

export function makeProjection(city: CityConfig): Projection {
  const lat = city.origin.lat, lon = city.origin.lon;
  const r = (lat * Math.PI) / 180;
  // metres per degree (WGS84 series), good to well under a metre over a few km
  const kz = 111132.92 - 559.82 * Math.cos(2 * r) + 1.175 * Math.cos(4 * r);
  const kx = 111412.84 * Math.cos(r) - 93.5 * Math.cos(3 * r);
  return { lat, lon, kx, kz };
}

export const project = (p: Projection, lat: number, lon: number): Pt => [(lon - p.lon) * p.kx, -(lat - p.lat) * p.kz];
export const unproject = (p: Projection, x: number, z: number): [number, number] => [p.lat - z / p.kz, p.lon + x / p.kx];

export function signedArea(r: Ring): number {
  // shoelace in (x, -z) i.e. north-up space: positive = counter-clockwise on a map
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * -r[i][1] - r[i][0] * -r[j][1];
  return a / 2;
}

export function centroid(r: Ring): Pt {
  let x = 0, z = 0;
  for (const p of r) { x += p[0]; z += p[1]; }
  return [x / r.length, z / r.length];
}

export function closeRing(r: Ring): Ring {
  if (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) return r.slice(0, -1);
  return r;
}

/** Douglas–Peucker simplification of an open polyline. */
export function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, az] = pts[a], [bx, bz] = pts[b];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1e-9;
    let best = -1, bestD = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / len;
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export function simplifyRing(r: Ring, tol: number): Ring {
  if (r.length <= 4) return r;
  const s = simplify([...r, r[0]], tol);
  s.pop();
  return s.length >= 3 ? s : r;
}

export function pointInRing(x: number, z: number, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Joins open polylines whose endpoints coincide (OSM multipolygon members, coastline ways). */
export function joinWays(ways: Pt[][]): Pt[][] {
  const key = (p: Pt) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const pool = ways.filter((w) => w.length >= 2).map((w) => w.slice());
  const out: Pt[][] = [];
  while (pool.length) {
    let cur = pool.pop()!;
    let grew = true;
    while (grew && key(cur[0]) !== key(cur[cur.length - 1])) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i];
        const end = key(cur[cur.length - 1]), start = key(cur[0]);
        if (key(w[0]) === end) cur = cur.concat(w.slice(1));
        else if (key(w[w.length - 1]) === end) cur = cur.concat(w.slice(0, -1).reverse());
        else if (key(w[w.length - 1]) === start) cur = w.slice(0, -1).concat(cur);
        else if (key(w[0]) === start) cur = w.slice(1).reverse().concat(cur);
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    out.push(cur);
  }
  return out;
}
