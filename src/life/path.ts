// A 3D polyline with arc-length lookup, for anything that travels along a line.
import * as THREE from "three";
import type { RoadProfile } from "../world/ground";

export class Path {
  readonly pts: THREE.Vector3[];
  readonly along: number[];
  readonly length: number;

  constructor(pts: THREE.Vector3[]) {
    this.pts = pts;
    let t = 0;
    this.along = pts.map((p, i) => (i ? (t += p.distanceTo(pts[i - 1])) : 0));
    this.length = t;
  }

  static fromProfile(p: RoadProfile, lift = 0): Path {
    return new Path(p.pts.map(([x, z], i) => new THREE.Vector3(x, p.ys[i] + lift, z)));
  }

  seg(s: number): number {
    const a = this.along;
    let lo = 0, hi = a.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= s) lo = m; else hi = m; }
    return lo;
  }

  /** Signed distances from the centreline to the two painted edges at s. */
  laneEdges(road: RoadProfile, s: number, out: THREE.Vector2, start = 0) {
    const i = this.seg(s), f = (s - this.along[i]) / (this.along[i + 1] - this.along[i] || 1);
    const j = start + i;
    return out.set(THREE.MathUtils.lerp(road.plo[j], road.plo[j + 1], f),
      THREE.MathUtils.lerp(road.phi[j], road.phi[j + 1], f));
  }

  /** Position at distance s (clamped) and the unit direction of travel toward increasing s. */
  sample(s: number, pos: THREE.Vector3, dir?: THREE.Vector3): THREE.Vector3 {
    s = Math.min(Math.max(s, 0), this.length);
    const i = Math.min(this.seg(s), this.pts.length - 2);
    const a = this.pts[i], b = this.pts[i + 1];
    const l = this.along[i + 1] - this.along[i] || 1;
    pos.lerpVectors(a, b, (s - this.along[i]) / l);
    if (dir) dir.subVectors(b, a).normalize();
    return pos;
  }
}

/** Joins paths whose ends meet (within `tol` m) into longer chains. */
export function chain(paths: THREE.Vector3[][], tol = 1.5): THREE.Vector3[][] {
  const pool = paths.filter((p) => p.length >= 2).map((p) => p.slice());
  const out: THREE.Vector3[][] = [];
  const near = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z) < tol;
  while (pool.length) {
    let cur = pool.pop()!;
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i];
        const s = cur[0], e = cur[cur.length - 1];
        if (near(w[0], e)) cur = cur.concat(w.slice(1));
        else if (near(w[w.length - 1], e)) cur = cur.concat(w.slice(0, -1).reverse());
        else if (near(w[w.length - 1], s)) cur = w.slice(0, -1).concat(cur);
        else if (near(w[0], s)) cur = w.slice(1).reverse().concat(cur);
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

export const rnd = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
