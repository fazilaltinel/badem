import { Color } from "three";
import type { BuildingRec } from "./data";
import { obb, pointIn, type P2 } from "./footprint";
import { Builder, pick, rand } from "./geom";
import { CYL, DISH, place, TANK } from "./shapes";
import { IRON, ROOF_FLAT, TANKS } from "./styles";

// A centre inside the outline can still put half the base over a parapet
// or the whole installation in an open light well.
export function onRoof(rings: P2[][], x: number, z: number, radius: number) {
  for (const ring of rings) {
    if (pointIn(x, z, ring) !== (ring === rings[0])) return false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[j], dx = ring[i][0] - a, dz = ring[i][1] - b;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < radius ** 2) return false;
    }
  }
  return true;
}

const enamel = new Color("#dedcd1"), zinc = new Color("#868784");
export function rooftop(b: Builder, { top, seed, rings }: BuildingRec, area: number) {
  if (area < 28 || rand(seed, 88) < 0.27) return;
  const o = obb(rings[0]);
  const used: P2[] = [];
  const n = area < 190 ? 1 : area < 500 ? 2 : 3;
  for (let k = 0; k < n; k++) {
    for (let t = 0; t < 8; t++) {
      const u = (rand(seed, 40 + k * 8 + t) * 2 - 1) * Math.max(0, o.L - 1.5);
      const v = (rand(seed, 90 + k * 8 + t) * 2 - 1) * Math.max(0, o.W - 1.5);
      const x = o.cx + o.dx * u - o.dz * v, z = o.cz + o.dz * u + o.dx * v;
      if (!onRoof(rings, x, z, 1) || used.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < 4)) continue;
      used.push([x, z]);
      const r = rand(seed, 60 + k);
      if (r < 0.37 && k === 0 && area >= 65) {
        b.box(x, top + 0.11, z, o.dx, o.dz, 0.66, 0.11, 0.66, zinc);
        b.add(TANK, place(x, top + 0.85, z, 0.56, 1.28, 0.56), pick(TANKS, seed, 61 + k));
        b.add(CYL[0], place(x, top + 1.52, z, 0.32, 0.09, 0.32), IRON);
      } else if (r < 0.68) {
        b.box(x, top + 0.065, z, o.dx, o.dz, 0.32, 0.065, 0.32, zinc);
        b.box(x, top + 0.54, z, o.dx, o.dz, 0.045, 0.49, 0.045, IRON);
        b.add(DISH, place(x, top + 1, z, 0.48, 1, 0.48, rand(seed, 62 + k) * 1.1 - 0.55, 0.98), enamel);
      } else {
        b.box(x, top + 0.39, z, o.dx, o.dz, 0.56, 0.39, 0.41, ROOF_FLAT[1], zinc);
        b.box(x, top + 0.8, z, o.dx, o.dz, 0.61, 0.055, 0.46, zinc, enamel);
      }
      break;
    }
  }
}
