// Spatial hash of street segments: which building walls face a street, and what kind of street.
import { neighbourhoods } from "./architecture";
import type { CityIndex } from "./data";
import { stepsAlong } from "./sections";

export const ROAD = { main: 0, street: 1, service: 2, ped: 3, steps: 4, tram: 5, rail: 6 } as const;
const CELL = 24;

interface Seg { ax: number; az: number; bx: number; bz: number; hw: number; c: number; section?: string; start: number; count: number }

// The mapped shop rows and tile footprints share directed edges in decimetres.
function shopWalls(idx: CityIndex) {
  const walls = new Map<string, "avenue" | "historic" | "row">();
  for (const h of idx.heroes ?? []) {
    for (let i = 0; i < h.fronts.length; i += 6) walls.set(h.fronts.slice(i, i + 4).join(), "avenue");
  }
  for (const pk of idx.parks ?? []) for (const { fronts, set } of pk.rows ?? []) {
    const style = set === "istiklal" || set === "galipdede" ? "historic" : "row";
    for (let i = 0; i < fronts.length; i += 7) walls.set(fronts.slice(i, i + 4).join(), style);
  }
  return walls;
}

export class Streets {
  private grid = new Map<number, Seg[]>();

  private terrain: CityIndex["terrain"];
  constructor(idx: CityIndex, readonly ground: (x: number, z: number) => number = () => -Infinity, readonly shops = shopWalls(idx), readonly areas = neighbourhoods(idx)) {
    this.terrain = idx.terrain;
    for (const r of idx.roads) {
      if (r.c === ROAD.rail || r.c === ROAD.tram) continue;
      const section = r.section && atob(r.section);
      let start = 0;
      for (let i = 2; i < r.p.length; i += 2) {
        const s: Seg = { ax: r.p[i - 2] / 10, az: r.p[i - 1] / 10, bx: r.p[i] / 10, bz: r.p[i + 1] / 10, hw: r.w / 20, c: r.c, section, start, count: 0 };
        s.count = stepsAlong(Math.hypot(s.bx - s.ax, s.bz - s.az));
        start += s.count;
        const x0 = Math.floor(Math.min(s.ax, s.bx) / CELL), x1 = Math.floor(Math.max(s.ax, s.bx) / CELL);
        const z0 = Math.floor(Math.min(s.az, s.bz) / CELL), z1 = Math.floor(Math.max(s.az, s.bz) / CELL);
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
          const k = this.key(x, z);
          const list = this.grid.get(k);
          if (list) list.push(s); else this.grid.set(k, [s]);
        }
      }
    }
  }

  private key(x: number, z: number) { return (x + 4096) * 8192 + (z + 4096); }

  /** Terrain is linear inside each triangle. Check the endpoints and every
   * grid edge and diagonal the wall crosses, then allow for the raised pavement. */
  floor(ax: number, az: number, bx: number, bz: number, base: number) {
    let high = Math.max(this.ground(ax, az), this.ground(bx, bz));
    const { x0, z0, cell } = this.terrain;
    const dx = bx - ax, dz = bz - az;
    const sample = (start: number, delta: number) => {
      const end = start + delta;
      for (let d = (Math.floor(Math.min(start, end) / cell) + 1) * cell; d < Math.max(start, end); d += cell) {
        const u = (d - start) / delta;
        high = Math.max(high, this.ground(ax + dx * u, az + dz * u));
      }
    };
    sample(ax - x0, dx);
    sample(az - z0, dz);
    sample(ax - x0 + az - z0, dx + dz);
    return Math.max(base, high + 0.27);
  }

  /** Keep projecting shop shades, balconies and bay windows inside the kerb.
   * Sample along the actual frontage, including the ends beside side streets. */
  projection(e: { ax: number; az: number; bx: number; bz: number }, depth: number) {
    const n = Math.ceil(Math.hypot(e.bx - e.ax, e.bz - e.az) / 2) || 1;
    for (let i = 0; i <= n && depth > 0; i++) {
      const px = e.ax + (e.bx - e.ax) * i / n, pz = e.az + (e.bz - e.az) * i / n;
      const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
      for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) {
        for (const s of this.grid.get(this.key(x, z)) ?? []) {
          if (!s.section) continue;
          const dx = s.bx - s.ax, dz = s.bz - s.az, ax = px - s.ax, az = pz - s.az;
          const u = Math.max(0, Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
          const d = Math.hypot(ax - dx * u, az - dz * u);
          const j = u * s.count, k = Math.min(s.count - 1, Math.floor(j)), f = j - k;
          const at = (s.start + k) * 4 + Number(dx * az > dz * ax);
          const edge = (s.section.charCodeAt(at) * (1 - f) + s.section.charCodeAt(at + 4) * f) / 10;
          depth = Math.min(depth, d - edge - 0.15);
        }
      }
    }
    return Math.max(0, depth);
  }

  /** Street class the wall a→b faces (outward normal side), or -1. */
  facing(ax: number, az: number, bx: number, bz: number, reach = 7): number {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 2) return -1;
    const nx = -(bz - az) / len, nz = (bx - ax) / len; // outward: outer rings run counter-clockwise on the map
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const px = mx + nx * 2, pz = mz + nz * 2;
    let best = -1, bestD = Infinity;
    const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
    for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) {
      for (const s of this.grid.get(this.key(x, z)) ?? []) {
        const sx = s.bx - s.ax, sz = s.bz - s.az, l2 = sx * sx + sz * sz || 1;
        const t = Math.max(0, Math.min(1, ((px - s.ax) * sx + (pz - s.az) * sz) / l2));
        const qx = s.ax + sx * t, qz = s.az + sz * t;
        if ((qx - mx) * nx + (qz - mz) * nz < 0) continue; // behind the wall
        const d = Math.hypot(qx - px, qz - pz) - s.hw;
        if (d < bestD) { bestD = d; best = s.c; }
      }
    }
    return bestD < reach ? best : -1;
  }
}
