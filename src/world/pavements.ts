// Pavements are visible at cat height. Build a single batch per nearby terrain
// patch and use the same sections when Rapier streams that patch.
import * as THREE from "three";
import type { Terrain } from "./data";
import type { Excavation } from "./excavation";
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
    private material: THREE.Material, private sides: (ri: number) => number[][], private lifts: number[], corners: Corner[] = [],
    private cuts?: Excavation) {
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
    for (const c of this.corners.get(k) ?? []) if (!this.cuts?.inside(c.x, c.z)) layCorner(c, this.terrain, b, draw);
    const items = this.patches.get(k) ?? [];
    for (let j = 0; j < items.length; j += 2) {
      const r = items[j], i = items[j + 1], p = this.profiles[r], normals = this.sides(r);
      const lift = this.lifts[p.c], from = p.along[i - 1], to = p.along[i];
      const [x0, z0] = p.pts[i - 1], [x1, z1] = p.pts[i];
      // where the street has become an open ramp, its pavements run along the top of the walls: no gutter or
      // kerb bevel hanging over the ramp
      const wall = !!p.cut && i > p.cut[0] && i <= p.cut[1];
      for (const side of [-1, 1]) {
        const wa = walkWidth(p, i - 1, side), wb = walkWidth(p, i, side);
        if (!wa && !wb) continue;
        // a point `out` metres beyond the kerb, at fraction f of the way from point i - 1 to point i
        const point = (f: number, out: number, h: number): V3 => {
          const o = (edge(p, i - 1, side) * (1 - f) + edge(p, i, side) * f + out) * side;
          const x = x0 * (1 - f) + x1 * f + (normals[i - 1][0] * (1 - f) + normals[i][0] * f) * o;
          const z = z0 * (1 - f) + z1 * f + (normals[i - 1][1] * (1 - f) + normals[i][1] * f) * o;
          return [x, this.terrain.height(x, z) + h, z];
        };
        // beside an open ramp, in short pieces that stop at its wall (none where the kerb itself is in it)
        const reach = Math.max(wa, wb) + apron + Math.max(edge(p, i - 1, side), edge(p, i, side)) + 1;
        const pieces = this.cuts?.near(Math.min(x0, x1) - reach, Math.min(z0, z1) - reach, Math.max(x0, x1) + reach, Math.max(z0, z1) + reach)
          ? Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0))) : 1;
        const room = (f: number, w: number) => {
          if (pieces === 1) return w;
          const open = (out: number) => { const [x, , z] = point(f, out, 0); return this.cuts!.inside(x, z); };
          if (open(wall ? 0.05 : 0)) return -1;
          if (!open(w)) return w;
          let lo = 0, hi = w;
          for (let n = 0; n < 10; n++) { const m = (lo + hi) / 2; if (open(m)) hi = m; else lo = m; }
          return lo;
        };
        const ha = lift + kerb(p, i - 1, side), hb = lift + kerb(p, i, side);
        for (let q = 0; q < pieces; q++) {
          const f0 = q / pieces, f1 = (q + 1) / pieces;
          const r0 = room(f0, wa * (1 - f0) + wb * f0 + apron), r1 = room(f1, wa * (1 - f1) + wb * f1 + apron);
          if (r0 < 0 || r1 < 0) continue;
          const w0 = Math.min(wa * (1 - f0) + wb * f0, r0), w1 = Math.min(wa * (1 - f1) + wb * f1, r1);
          const ap0 = Math.min(apron, r0 - w0), ap1 = Math.min(apron, r1 - w1);
          const h0 = ha * (1 - f0) + hb * f0, h1 = ha * (1 - f1) + hb * f1;
          const u0 = q ? from + (to - from) * f0 : from, u1 = q < pieces - 1 ? from + (to - from) * f1 : to;
          const a = point(f0, 0, h0), c = point(f1, 0, h1);
          const d = point(f0, w0, h0), e = point(f1, w1, h1);
          const footA = point(f0, w0 + ap0, -0.025), footB = point(f1, w1 + ap1, -0.025);
          if (draw) {
            b.paving(a, d, e, c, stone, 3, u0, 0, u1, w0, w1);
            b.paving(d, footA, footB, e, stone, 2, u0, w0, u1, w0 + ap0, w1 + ap1, w1);
            if (!wall) {
              b.paving(point(f0, 0, lift - 0.06), a, c, point(f1, 0, lift - 0.06), kerbstone, 4, u0, 0, u1, 0.19);
              b.paving(point(f0, -0.16, lift + 0.009), point(f0, 0, lift + 0.009),
                point(f1, 0, lift + 0.009), point(f1, -0.16, lift + 0.009), gutter, 5, u0, 0, u1, 0.16);
            }
          } else {
            // A short bevel lets Badem climb the kerb without catching on a vertical triangle.
            const lo = wall ? a : point(f0, -0.36, lift), hi = wall ? c : point(f1, -0.36, lift);
            if (side > 0) {
              b.quad(lo, a, c, hi, stone); b.quad(a, d, e, c, stone); b.quad(d, footA, footB, e, stone);
            } else {
              b.quad(lo, hi, c, a, stone); b.quad(a, c, e, d, stone); b.quad(d, e, footB, footA, stone);
            }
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
