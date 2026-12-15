import type { RoadProfile } from "./ground";
import { edge } from "./sections";

export type Fixture = "bench" | "bin" | "lamp" | "bollard" | "shelter" | "stop" | "kiosk" | "tea" | "planter";
export interface Fitting { kind: Fixture; x: number; y: number; z: number; yaw: number }
const radius = { bench: 0.86, bin: 0.25, lamp: 0.18, bollard: 0.11, shelter: 1.96, stop: 0.14, kiosk: 1.52, tea: 0.82, planter: 1.04 };
const cell = (x: number, z: number) => x * 65536 + z;

// Streets, parks and pedestrians share a single record of each fitting.
export class Furniture {
  private cells = new Map<number, Fitting[]>();

  add(kind: Fixture, x: number, y: number, z: number, yaw: number) {
    const k = cell(Math.floor(x / 12), Math.floor(z / 12));
    let list = this.cells.get(k);
    if (!list) this.cells.set(k, list = []);
    list.push({ kind, x, y, z, yaw });
  }

  nearby(x: number, z: number, r: number, visit: (item: Fitting) => void) {
    for (let i = Math.floor((x-r)/12); i <= Math.floor((x+r)/12); i++)
      for (let j = Math.floor((z-r)/12); j <= Math.floor((z+r)/12); j++) {
        const list = this.cells.get(cell(i, j));
        if (list) for (const item of list) if ((item.x-x)**2 + (item.z-z)**2 < r*r) visit(item);
      }
  }

  occupied = (x: number, z: number, r: number) => {
    let hit = false;
    this.nearby(x, z, r + 2, p => {
      if ((p.x-x)**2 + (p.z-z)**2 < (r + radius[p.kind])**2) hit = true;
    });
    return hit;
  };

  fits(kind: Fixture, x: number, z: number) {
    return !this.occupied(x, z, radius[kind] + 0.12);
  }
}

// Match the passenger side of the road. Never move a stop across the street
// or to a different block just to fit a roof.
export function platform(x: number, z: number, segments: [RoadProfile, number][]) {
  let best: { road: RoadProfile; i: number; u: number; side: number; distance: number } | undefined;
  for (const [road, i] of segments) {
    if (road.c > 2 || road.bridge || road.total < 8) continue;
    const [a, b] = road.pts[i-1];
    const dx = road.pts[i][0]-a, dz = road.pts[i][1]-b;
    const u = Math.max(0, Math.min(1, ((x-a)*dx + (z-b)*dz) / (dx*dx + dz*dz || 1)));
    const side = dx*(z-b) > dz*(x-a) ? 1 : -1;
    const offset = 1.4 + edge(road, i-1, side)*(1-u) + edge(road, i, side)*u;
    const k = side * offset / (Math.hypot(dx, dz) || 1);
    const distance = Math.hypot(x-a-u*dx+dz*k, z-b-u*dz-dx*k);
    if (distance < (best?.distance ?? 5)) best = { road, i, u, side, distance };
  }
  return best;
}
