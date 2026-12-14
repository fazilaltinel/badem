// Fit the two kerbs separately. Use the same quantised coordinates, subdivision
// and tapers as the game so this work is done once, off the phone.
import type { CityIndex, Terrain } from "../src/world/data";
import { streetProfiles, type RoadProfile } from "../src/world/ground";
import { edge, fitLanes, sectionNormals } from "../src/world/sections";
import { STYLE, type Building } from "./buildings";
import { pointInRing, type Pt } from "./geo";
import type { Road } from "./roads";

class Grid<T> {
  private cells = new Map<number, T[]>();
  add(x0: number, z0: number, x1: number, z1: number, pad: number, value: T) {
    for (let i = Math.floor((x0 - pad) / 24); i <= Math.floor((x1 + pad) / 24); i++)
      for (let j = Math.floor((z0 - pad) / 24); j <= Math.floor((z1 + pad) / 24); j++) {
        const k = i * 65536 + j;
        const list = this.cells.get(k);
        if (list) list.push(value); else this.cells.set(k, [value]);
      }
  }
  near(x: number, z: number) { return this.cells.get(Math.floor(x / 24) * 65536 + Math.floor(z / 24)) ?? []; }
}

type Wall = Pick<Building, "style" | "raised" | "rings">;
function wallsOf(buildings: Wall[]) {
  const grid = new Grid<Wall>();
  for (const b of buildings) {
    if (b.raised || b.style === STYLE.canopy) continue;
    const xs = b.rings[0].map(p => p[0]), zs = b.rings[0].map(p => p[1]);
    grid.add(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), 22, b);
  }
  return grid;
}

// Intersect a cross section with walls on both sides. Leave courtyards open.
function measure(walls: Grid<Wall>, x: number, z: number, nx: number, nz: number) {
  let left = 22, right = 22;
  for (const b of walls.near(x, z)) {
    if (pointInRing(x, z, b.rings[0]) && !b.rings.slice(1).some(h => pointInRing(x, z, h))) return [0, 0];
    for (const ring of b.rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = ring[j][0] - x, az = ring[j][1] - z;
      const bx = ring[i][0] - x, bz = ring[i][1] - z;
      const a = ax * nz - az * nx, c = bx * nz - bz * nx;
      if ((a > 0) === (c > 0)) continue;
      const d = (ax * bz - az * bx) / (a - c);
      if (d < 0) left = Math.min(left, -d); else right = Math.min(right, d);
    }
  }
  return [left, right];
}

function fit(p: RoadProfile, walls: Grid<Wall>, pavement: boolean) {
  const n = p.pts.length, normals = sectionNormals(p);
  const limits = [new Float32Array(n).fill(22), new Float32Array(n).fill(22)];
  for (let i = 1; i < n; i++) {
    const [x, z] = p.pts[i - 1], [X, Z] = p.pts[i];
    const [a, b] = normals[i - 1], [c, d] = normals[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(X - x, Z - z) / 0.6));
    for (let j = 0; j <= steps; j++) {
      const u = j / steps;
      const hit = measure(walls, x + (X - x) * u, z + (Z - z) * u, a + (c - a) * u, b + (d - b) * u);
      for (let k = 0; k < 2; k++) {
        const l = limits[k];
        l[i - 1] = Math.min(l[i - 1], hit[k]);
        l[i] = Math.min(l[i], hit[k]);
      }
    }
  }
  const data = p.section = new Uint8Array(n * 4);
  for (let k = 0; k < 2; k++) {
    const room = limits[k];
    for (let i = 0; i < n; i++) {
      const hw = p.hw * p.wf[i];
      // Shared lanes in tight quarters need as much clear floor as possible.
      const reserve = pavement ? Math.min(1.1, Math.max(0.15, room[i] - Math.min(2.2, hw))) : 0.15;
      const width = Math.max(0, Math.min(hw, room[i] - reserve));
      data[4 * i + k] = Math.floor(width * 10 + 1e-5);
    }
    // Limit the rate of widening either side of a pinch point.
    for (const dir of [1, -1]) for (let j = 1; j < n; j++) {
      const i = dir > 0 ? j : n - 1 - j, at = 4 * i + k;
      const change = Math.ceil(Math.abs(p.along[i] - p.along[i - dir]) * 2.5);
      data[at] = Math.min(data[at], data[at - 4 * dir] + change);
    }
    if (!pavement) continue;
    for (let i = 0; i < n; i++) {
      const free = room[i] - data[4 * i + k] / 10;
      if (free >= 0.7) data[4 * i + 2 + k] = Math.round(Math.min(p.hero ? 3.6 : p.c === 0 ? 2.3 : 1.65, free + 0.08) * 10);
    }
  }
  fitLanes(p);
}

interface Cut { p?: RoadProfile; x: number; z: number; dx: number; dz: number; w: number; crossing: boolean }
function openings(profiles: RoadProfile[], crossings: number[][]) {
  const grid = new Grid<Cut>();
  const add = ([x, z]: Pt, [X, Z]: Pt, w: number, p?: RoadProfile) => {
    grid.add(Math.min(x, X), Math.min(z, Z), Math.max(x, X), Math.max(z, Z), w + 1,
      { x, z, dx: X - x, dz: Z - z, w, p, crossing: !p });
  };
  for (const p of profiles) {
    if (p.bridge || p.c === 3 || p.c === 4) continue;
    for (let i = 1; i < p.pts.length; i++) add(p.pts[i - 1], p.pts[i], p.hw * Math.max(p.wf[i - 1], p.wf[i]), p);
  }
  for (const line of crossings) for (let i = 2; i < line.length; i += 2)
    add([line[i - 2] / 10, line[i - 1] / 10], [line[i] / 10, line[i + 1] / 10], 1.65);
  return grid;
}

// A junction interrupts the strip. At a zebra retain its width and drop
// the kerb to the asphalt (high bit). Bridges carry their own footways.
function cutPavements(p: RoadProfile, grid: Grid<Cut>) {
  const data = p.section!, normals = sectionNormals(p);
  const original = data.slice();
  for (let i = 1; i < p.pts.length; i++) for (let k = 0; k < 2; k++) {
    const at = i * 4 + 2 + k;
    if (!original[at] && !original[at - 4]) continue;
    const side = k ? 1 : -1;
    let cut = false, drop = false;
    for (let j = 0; j <= 6 && !cut; j++) {
      const u = j / 6;
      for (const f of [0.06, 0.55, 1]) {
        const a = side * (edge(p, i - 1, side) + original[at - 4] / 10 * f);
        const b = side * (edge(p, i, side) + original[at] / 10 * f);
        const pos = (h: number) => (p.pts[i - 1][h] + normals[i - 1][h] * a) * (1 - u) + (p.pts[i][h] + normals[i][h] * b) * u;
        const x = pos(0), z = pos(1);
        for (const q of grid.near(x, z)) {
          if (q.p === p) continue;
          const dx = x - q.x, dz = z - q.z;
          const t = (dx * q.dx + dz * q.dz) / (q.dx ** 2 + q.dz ** 2 || 1);
          if (!q.crossing && (t < -0.001 || t > 1.001)) continue;
          const v = Math.min(1, Math.max(0, t));
          if ((dx - q.dx * v) ** 2 + (dz - q.dz * v) ** 2 > (q.w + 0.15) ** 2) continue;
          if (q.crossing) drop = true; else cut = true;
        }
      }
    }
    for (const h of [at - 4, at]) {
      if (cut) data[h] = 0;
      else if (drop && data[h]) data[h] |= 128;
    }
  }
}

export function fitStreets(index: Pick<CityIndex, "roads" | "crossings">, terrain: Terrain, buildings: Wall[], source: Pick<Road, "hw">[]) {
  const profiles = streetProfiles(index, terrain), walls = wallsOf(buildings);
  const cuts = openings(profiles, index.crossings ?? []);
  profiles.forEach((p, i) => {
    if (p.bridge || p.c > 2) return;
    const urban = p.c < 2 && !/^(motorway|trunk|living_street)|_link$/.test(source[i].hw ?? "");
    fit(p, walls, urban);
    if (urban) cutPavements(p, cuts);
    index.roads[i].section = Buffer.from(p.section!).toString("base64");
  });
  return profiles;
}
