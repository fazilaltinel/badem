// The same driving envelope for paving and pedestrians.
// Segments are at most 6 m long. File each with its width so a lookup needs one cell.
import type { RoadProfile } from "./ground";

const CELL = 12;
const key = (x: number, z: number) => x * 65536 + z;
interface Lane { ax: number; az: number; dx: number; dz: number; inv: number; ra: number; rb: number; bridge: boolean }

export class Lanes {
  private grid = new Map<number, Lane[]>();

  constructor(profiles: RoadProfile[]) {
    for (const p of profiles) {
      if (p.c > 2) continue;
      for (let i = 1; i < p.pts.length; i++) {
        const [x, z] = p.pts[i - 1], [X, Z] = p.pts[i];
        const len = Math.hypot(X - x, Z - z) || 1;
        const a = (p.plo[i - 1] + p.phi[i - 1]) / 2, b = (p.plo[i] + p.phi[i]) / 2;
        const ax = x - (Z - z) * a / len, az = z + (X - x) * a / len;
        const bx = X - (Z - z) * b / len, bz = Z + (X - x) * b / len;
        const dx = bx - ax, dz = bz - az, inv = 1 / (dx * dx + dz * dz || 1);
        const ra = (p.phi[i - 1] - p.plo[i - 1]) / 2, rb = (p.phi[i] - p.plo[i]) / 2;
        const seg = { ax, az, dx, dz, inv, ra, rb, bridge: p.bridge };
        const pad = Math.max(ra, rb) + 2;
        for (let u = Math.floor((Math.min(ax, bx) - pad) / CELL); u <= Math.floor((Math.max(ax, bx) + pad) / CELL); u++) {
          for (let v = Math.floor((Math.min(az, bz) - pad) / CELL); v <= Math.floor((Math.max(az, bz) + pad) / CELL); v++) {
            const k = key(u, v), list = this.grid.get(k);
            if (list) list.push(seg); else this.grid.set(k, [seg]);
          }
        }
      }
    }
  }

  contains(x: number, z: number, bridge: boolean, margin = 0) {
    const list = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return false;
    for (const s of list) {
      if (bridge !== s.bridge) continue;
      const u = Math.max(0, Math.min(1, ((x - s.ax) * s.dx + (z - s.az) * s.dz) * s.inv));
      const r = s.ra + (s.rb - s.ra) * u + margin;
      if ((x - s.ax - s.dx * u) ** 2 + (z - s.az - s.dz * u) ** 2 < r * r) return true;
    }
    return false;
  }
}
