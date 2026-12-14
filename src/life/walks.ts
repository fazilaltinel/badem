// Split walks at junctions before populating the city. A footpath may contain
// several crossings, and the two sides of a street can have different obstructions.
import { hallPlan } from "../world/buildings";
import type { BuildingRec, CityIndex } from "../world/data";
import { pointIn } from "../world/footprint";
import type { RoadProfile } from "../world/ground";
import { Lanes } from "../world/lanes";
import { edge, sectionNormals } from "../world/sections";
import { KIND, STYLE } from "../world/styles";
import { ROAD, type Streets } from "../world/streets";
import { Path } from "./path";

const key = (x: number, z: number) => Math.floor(x / 16) * 65536 + Math.floor(z / 16);

type Footprint = Pick<BuildingRec, "base" | "top" | "style" | "rings">;
interface Block { x0: number; z0: number; x1: number; z1: number; r: Footprint }
export interface Walk { prof: RoadProfile; path: Path; side: number; start: number; length: number }

export class WalkSpace {
  private buildings = new Map<number, Block[]>();
  private runs: Walk[] = [];
  private tracks?: Lanes;

  constructor(private lanes: Lanes) {}

  // The terrace and steps extend beyond the mapped walls. The standalone
  // tower has no footprint in the building tiles at all.
  reserveLandmarks(idx: CityIndex, recs: BuildingRec[], streets: Streets) {
    const reserve = (ring: [number, number][], base: number, top: number) =>
      this.index([{ base, top, style: STYLE.stone, rings: [ring] }]);
    for (const rec of recs) if (rec.kind === KIND.anitkabir && rec.style !== STYLE.part) {
      const { at, L, W, toe, base, floor } = hallPlan(rec, streets);
      const l = L + 1.9, w = W + 1.9;
      reserve([at(-l, -w), at(l, -w), at(l, w), at(-l, w)], base, floor);
      reserve([at(l, -W), at(toe, -W), at(toe, W), at(l, W)], base, floor + 2);
    }
    for (const { file, x, y, z } of idx.landmarks ?? []) if (file === "galata-tower.glb") {
      reserve(Array.from({ length: 24 }, (_, i) =>
        [x + 7.6 * Math.cos(i * Math.PI / 12), z + 7.6 * Math.sin(i * Math.PI / 12)]), y - 2, y + 47);
      reserve([[x - 5.6, z + 7], [x + 5.6, z + 7], [x + 5.6, z + 9.5], [x - 5.6, z + 9.5]], y - 2, y + 2);
    }
  }

  // Spread the citywide scan over the opening glide on phones.
  async prepare(recs: BuildingRec[], profiles: RoadProfile[], budget = () => 3) {
    let deadline = performance.now() + budget();
    const next = () => new Promise<void>(resolve => requestAnimationFrame(() => {
      deadline = performance.now() + budget();
      resolve();
    }));
    for (let i = 0; i < recs.length; i += 512) {
      this.index(recs.slice(i, i + 512));
      if (performance.now() >= deadline) await next();
    }
    // A tram can share a pedestrian street. Reserve the swept width
    // along its rails and keep walking routes on either side of it.
    const rails = profiles.filter(p => p.c === ROAD.tram);
    if (rails.length) this.tracks = new Lanes(rails.map(p => ({
      ...p, c: ROAD.street, plo: p.pts.map(() => -1.5), phi: p.pts.map(() => 1.5),
    })));
    for (let i = 0; i < profiles.length; i += 32) {
      this.addRoutes(profiles.slice(i, i + 32));
      if (performance.now() >= deadline) await next();
    }
  }

  takeRoutes() {
    const routes = this.runs;
    this.runs = [];
    return routes;
  }

  private index(recs: Footprint[]) {
    for (const r of recs) {
      if (r.style === STYLE.canopy || r.top - r.base < 2) continue;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of r.rings[0]) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      x0 -= 0.4; z0 -= 0.4; x1 += 0.4; z1 += 0.4;
      const block = { x0, z0, x1, z1, r };
      for (let x = Math.floor(x0 / 16); x <= Math.floor(x1 / 16); x++) {
        for (let z = Math.floor(z0 / 16); z <= Math.floor(z1 / 16); z++) {
          const k = key(x * 16, z * 16), list = this.buildings.get(k);
          if (list) list.push(block); else this.buildings.set(k, [block]);
        }
      }
    }
  }

  clear(x: number, y: number, z: number, bridge = false, buffer = false) {
    if (this.lanes.contains(x, z, bridge, buffer ? 0.5 : 0.4)) return false;
    if (this.tracks?.contains(x, z, bridge, buffer ? 0.5 : 0.4)) return false;
    return this.clearOfWalls(x, y, z, buffer);
  }

  clearOfWalls(x: number, y: number, z: number, buffer = false) {
    const list = this.buildings.get(key(x, z));
    if (list) for (const block of list) {
      if (x < block.x0 || x > block.x1 || z < block.z0 || z > block.z1) continue;
      const r = block.r;
      if (y + 1.7 < r.base || y > r.top) continue;
      if (pointIn(x, z, r.rings[0]) && !r.rings.some((ring, i) => i > 0 && pointIn(x, z, ring))) return false;
      // A 40 cm margin covers the gap between successive route samples at corners.
      if (buffer) for (const ring of r.rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const ax = ring[j][0], az = ring[j][1], dx = ring[i][0] - ax, dz = ring[i][1] - az;
        const u = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        if ((x - ax - dx * u) ** 2 + (z - az - dz * u) ** 2 < 0.16) return false;
      }
    }
    return true;
  }

  private addRoutes(profiles: RoadProfile[]) {
    for (const prof of profiles) {
      const street = prof.hero || prof.c === ROAD.street;
      if (prof.total <= 12 || !(street || prof.c === ROAD.ped || prof.c === ROAD.steps)) continue;
      // Bridge pavements are mapped separately. Never put a walker outside a deck.
      if (street && prof.bridge) continue;
      const normals = street && prof.section && !prof.hero ? sectionNormals(prof) : null;
      const offset = normals ? 0.85 : prof.hw + (prof.hero ? 1.4 : 0.85);
      const shared = !street && prof.c === ROAD.ped && prof.hw >= 2.6 &&
        prof.pts.some(([x, z]) => this.tracks?.contains(x, z, prof.bridge));
      const flank = Math.max(2.35, prof.hw * 0.57);
      for (const side of street ? [-offset, offset] : shared ? [-flank, flank] : [0]) {
        let path = Path.fromProfile(prof);
        if (normals) {
          // On a tapered street measure the walk from the kerb, so a narrow
          // section can still have a path between the parked cars and the wall.
          path = new Path(path.pts.map((pt, i) => {
            const d = Math.sign(side) * edge(prof, i, side);
            return pt.set(pt.x + normals[i][0] * d, pt.y, pt.z + normals[i][1] * d);
          }));
        }
        let start = -1;
        const finish = (end: number) => {
          if (start >= 0 && end - start >= 8) this.runs.push({ prof, path, side, start, length: end - start });
          start = -1;
        };
        for (let i = 1; i < path.pts.length; i++) {
          const a = path.pts[i - 1], b = path.pts[i], l = path.along[i] - path.along[i - 1];
          if (!l) continue;
          const ox = -(b.z - a.z) * side / l, oz = (b.x - a.x) * side / l;
          const n = Math.ceil(l / 0.8);
          for (let j = !side && i > 1 ? 1 : 0; j <= n; j++) {
            const u = j / n, s = path.along[i - 1] + u * l;
            if (!this.clear(a.x + (b.x - a.x) * u + ox, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u + oz, prof.bridge, true)) {
              finish(s - 0.8);
            } else if (start < 0) start = s;
          }
        }
        finish(path.length);
      }
    }
  }
}
