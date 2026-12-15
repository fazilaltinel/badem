// Street-level occupancy. Keep one oriented footprint per vehicle, indexed
// by its centre. The largest half diagonal (a bus) is just over 6 metres.
import type { Signals } from "./signals";
import type { Lanes } from "../world/lanes";

const CELL = 14, REACH = 6.5;
const key = (x: number, z: number) => x * 65536 + z;
export type RoadUser = "parked" | "car" | "bus" | "tram" | "ride" | "walker";

export class Body {
  x = 0; y = 0; z = 0;
  dx = 0; dz = 1;
  speed = 0;
  cell = NaN;
  priority = 0;
  constructor(readonly kind: RoadUser, public width: number, public length: number, readonly id = 0) {}
}

// Separating axes of both rectangles. Width and length are half extents.
// Keep bridges independent from the road below.
export function overlaps(a: Body, b: Body, margin = 0) {
  const x = b.x - a.x, z = b.z - a.z;
  const r = a.length + b.length + margin + 0.9;
  if (Math.abs(x) > r || Math.abs(z) > r || Math.abs(a.y - b.y) > 2.6) return false;
  const dot = Math.abs(a.dx * b.dx + a.dz * b.dz);
  const cross = Math.abs(a.dx * b.dz - a.dz * b.dx);
  return Math.abs(x * a.dx + z * a.dz) < a.length + b.length * dot + b.width * cross + margin
    && Math.abs(x * a.dz - z * a.dx) < a.width + b.width * dot + b.length * cross + margin
    && Math.abs(x * b.dx + z * b.dz) < b.length + a.length * dot + a.width * cross + margin
    && Math.abs(x * b.dz - z * b.dx) < b.width + a.width * dot + a.length * cross + margin;
}

export class RoadSpace {
  signals?: Signals;
  constructor(readonly lanes?: Lanes) {}

  private grid = new Map<number, Body[]>();
  private probe = new Body("car", 0, 0);

  remove(b: Body) {
    const list = this.grid.get(b.cell);
    if (!list) return;
    const i = list.indexOf(b);
    if (i >= 0) list.splice(i, 1);
    if (!list.length) this.grid.delete(b.cell);
    b.cell = NaN;
  }

  place(b: Body, x: number, y: number, z: number, yaw: number, speed = 0) {
    b.x = x; b.y = y; b.z = z; b.dx = Math.sin(yaw); b.dz = Math.cos(yaw); b.speed = speed;
    const cell = key(Math.floor(x / CELL), Math.floor(z / CELL));
    if (b.cell === cell) return;
    this.remove(b);
    b.cell = cell;
    const list = this.grid.get(cell);
    if (list) list.push(b); else this.grid.set(cell, [b]);
  }

  // Committed poses stay in the grid while testing the next pose. Later
  // vehicles see earlier moves in the same frame, including at low frame rates.
  free(b: Body, x: number, y: number, z: number, yaw: number, margin = 0.08) {
    const p = this.probe;
    p.width = b.width; p.length = b.length;
    p.x = x; p.y = y; p.z = z; p.dx = Math.sin(yaw); p.dz = Math.cos(yaw);
    const r = REACH + p.length + p.width + margin;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const list = this.grid.get(key(i, j));
        if (!list) continue;
        for (const q of list) {
          if (q === b || (b.kind === "tram" && q.kind === "tram" && q.id === b.id)) continue;
          if (overlaps(p, q, margin)) return false;
        }
      }
    return true;
  }

  // Find the safe approach speed. A shared crossing can be in the middle
  // of a mapped road, so look for intersecting headings as well as queues.
  limit(a: Body, desired: number) {
    const range = a.length + REACH + 19;
    let target = desired;
    for (let i = Math.floor((a.x - range) / CELL); i <= Math.floor((a.x + range) / CELL); i++)
      for (let j = Math.floor((a.z - range) / CELL); j <= Math.floor((a.z + range) / CELL); j++) {
        const list = this.grid.get(key(i, j));
        if (!list) continue;
        for (const b of list) {
          if (b === a || Math.abs(b.y - a.y) > 2.6 || (a.kind === "tram" && b.kind === "tram" && a.id === b.id)) continue;
          const x = b.x - a.x, z = b.z - a.z;
          const f = x * a.dx + z * a.dz, side = z * a.dx - x * a.dz;
          if (f <= 0 || f > range) continue;
          const dot = a.dx * b.dx + a.dz * b.dz, cross = a.dx * b.dz - a.dz * b.dx;
          let gap = f - a.length - (b.length * Math.abs(dot) + b.width * Math.abs(cross));
          if (Math.abs(side) < a.width + b.width * Math.abs(dot) + b.length * Math.abs(cross) + 0.1) {
            // Match a moving queue, leaving a short standstill gap.
            const lead = Math.max(0, dot * b.speed);
            const room = Math.max(0, gap - 0.75);
            target = Math.min(target, lead + Math.max(-lead, (room - 0.8 * lead) * 0.95), Math.sqrt(lead * lead + 8 * room));
          } else if (Math.abs(cross) > 0.32 && b.kind !== "parked" && b.kind !== "walker") {
            const other = -side / cross, own = f + dot * other;
            if (other < 0 || other > 19 || own < 0 || own > 19) continue;
            // A vehicle already entering clears first. Otherwise prefer the
            // tram, walkers and through road, then use a stable tie-break.
            const theirs = other - b.length, ours = own - a.length;
            if (ours < b.width + 0.6 || theirs > ours + 7) continue;
            if (theirs > a.width + 0.6 && (a.priority > b.priority || (a.priority === b.priority && a.id < b.id))) continue;
            gap = ours - (a.width + b.width) / Math.abs(cross) - 0.8;
            target = Math.min(target, Math.sqrt(8 * Math.max(0, gap)));
          }
          if (target <= 0) return 0;
        }
      }
    return target;
  }
}
