// Pavements are visible at cat height. Build a single batch per nearby terrain
// patch and use the same sections when Rapier streams that patch.
import * as THREE from "three";
import type { Terrain } from "./data";
import { Builder, releaseAfterUpload, type V3 } from "./geom";
import type { RoadProfile } from "./ground";
import { layCorner, type Corner } from "./junctions";
import { edge, kerb, walkWidth } from "./sections";

export const STREET_PATCH = 250;
const stone = new THREE.Color("#c6b9a5");
const kerbstone = new THREE.Color("#ada292");
const gutter = new THREE.Color("#605e5a");
const id = (x: number, z: number) => x * 65536 + z;
const apron = 0.95;

/** Offset from the road's height for a point on the pavement or its outer slope. */
export function pavementLift(p: RoadProfile, i: number, side: number, u: number, out: number, lift: number) {
  const width = walkWidth(p, i - 1, side) * (1 - u) + walkWidth(p, i, side) * u;
  if (!width || out > width + apron) return 0;
  const h = lift + kerb(p, i - 1, side) * (1 - u) + kerb(p, i, side) * u;
  return out <= width ? h : h - (h + 0.025) * (out - width) / apron;
}

export class Pavements {
  private patches = new Map<number, number[]>();
  private corners = new Map<number, Corner[]>();
  private visible = new Map<number, THREE.Mesh>();
  private queue: number[] = [];
  private last = new THREE.Vector3(Infinity, 0, 0);
  private radius = -1;

  constructor(private profiles: RoadProfile[], private terrain: Terrain, private group: THREE.Group,
    private material: THREE.Material, private sides: (ri: number) => number[][], private lifts: number[], corners: Corner[] = []) {
    for (const c of corners) {
      const k = id(Math.floor(c.x/STREET_PATCH),Math.floor(c.z/STREET_PATCH));
      if (!this.patches.has(k)) this.patches.set(k,[]);
      const list = this.corners.get(k) ?? [];
      list.push(c);
      this.corners.set(k,list);
    }
    profiles.forEach((p, r) => {
      if (!p.section) return;
      for (let i = 1; i < p.pts.length; i++) {
        if (!walkWidth(p, i - 1, -1) && !walkWidth(p, i, -1) && !walkWidth(p, i - 1, 1) && !walkWidth(p, i, 1)) continue;
        const [x, z] = p.pts[i - 1], [X, Z] = p.pts[i];
        const k = id(Math.floor((x + X) / (2 * STREET_PATCH)), Math.floor((z + Z) / (2 * STREET_PATCH)));
        const list = this.patches.get(k);
        if (list) list.push(r, i); else this.patches.set(k, [r, i]);
      }
    });
  }

  private build(k: number, draw: boolean) {
    const b = new Builder({ col: draw, wall: false, pat: draw });
    for (const c of this.corners.get(k) ?? []) layCorner(c, this.terrain, b, draw);
    const items = this.patches.get(k) ?? [];
    for (let j = 0; j < items.length; j += 2) {
      const r = items[j], i = items[j + 1], p = this.profiles[r], normals = this.sides(r);
      const lift = this.lifts[p.c], from = p.along[i - 1], to = p.along[i];
      for (const side of [-1, 1]) {
        const wa = walkWidth(p, i - 1, side), wb = walkWidth(p, i, side);
        if (!wa && !wb) continue;
        const point = (n: number, out: number, h: number): V3 => {
          const o = (edge(p, n, side) + out) * side;
          const x = p.pts[n][0] + normals[n][0] * o, z = p.pts[n][1] + normals[n][1] * o;
          return [x, this.terrain.height(x, z) + h, z];
        };
        const ha = lift + kerb(p, i - 1, side), hb = lift + kerb(p, i, side);
        const a = point(i - 1, 0, ha), c = point(i, 0, hb);
        const d = point(i - 1, wa, ha), e = point(i, wb, hb);
        const footA = point(i - 1, wa + apron, -0.025), footB = point(i, wb + apron, -0.025);
        if (draw) {
          b.paving(a, d, e, c, stone, 3, from, 0, to, wa, wb);
          b.paving(d, footA, footB, e, stone, 2, from, wa, to, wa + apron, wb + apron, wb);
          b.paving(point(i - 1, 0, lift - 0.06), a, c, point(i, 0, lift - 0.06), kerbstone, 4, from, 0, to, 0.19);
          b.paving(point(i - 1, -0.16, lift + 0.009), point(i - 1, 0, lift + 0.009),
            point(i, 0, lift + 0.009), point(i, -0.16, lift + 0.009), gutter, 5, from, 0, to, 0.16);
        } else {
          // A short bevel lets Badem climb the kerb without catching on a vertical triangle.
          const lo = point(i - 1, -0.36, lift), hi = point(i, -0.36, lift);
          if (side > 0) {
            b.quad(lo, a, c, hi, stone); b.quad(a, d, e, c, stone); b.quad(d, footA, footB, e, stone);
          } else {
            b.quad(lo, hi, c, a, stone); b.quad(a, c, e, d, stone); b.quad(d, e, footB, footA, stone);
          }
        }
      }
    }
    return b;
  }

  collision = (x: number, z: number) => this.build(id(x, z), false).pos.take();

  update(focus: THREE.Vector3, radius: number, budget: number) {
    if (this.radius !== radius || this.last.distanceToSquared(focus) > 225) {
      this.last.copy(focus);
      this.radius = radius;
      const wanted = new Map<number, number>();
      const cx = Math.floor(focus.x / STREET_PATCH), cz = Math.floor(focus.z / STREET_PATCH);
      const n = Math.ceil(radius / STREET_PATCH);
      if (radius > 0) for (let x = cx - n; x <= cx + n; x++) for (let z = cz - n; z <= cz + n; z++) {
        const k = id(x, z);
        if (!this.patches.has(k)) continue;
        const dist = Math.hypot((x + 0.5) * STREET_PATCH - focus.x, (z + 0.5) * STREET_PATCH - focus.z);
        if (dist < radius + STREET_PATCH * 0.71) wanted.set(k, dist);
      }
      for (const [k, m] of this.visible) if (!wanted.has(k)) {
        this.group.remove(m); m.geometry.dispose(); this.visible.delete(k);
      }
      this.queue = [...wanted.keys()].filter(k => !this.visible.has(k)).sort((a, b) => wanted.get(b)! - wanted.get(a)!);
    }
    const end = performance.now() + budget;
    while (this.queue.length && performance.now() < end) {
      const k = this.queue.pop()!;
      const mesh = new THREE.Mesh(this.build(k, true).build({ wall: false, pat3: true, normals: false }), this.material);
      mesh.receiveShadow = true;
      releaseAfterUpload(mesh);
      this.visible.set(k, mesh);
      this.group.add(mesh);
    }
  }
}
