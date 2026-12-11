// A non-indexed geometry accumulator for flat-shaded low poly, with facade attributes:
//   aWall = (u along the wall, v above the building base, wall length, wall height)  metres
//   aPat  = (facade pattern, floor height, shop-floor height, seed)                  pattern 0 = plain
import * as THREE from "three";

export type V3 = THREE.Vector3Tuple;
const NO_WALL = [0, 0, 0, 0];
const NO_PAT = [0, 0, 0, 0];

export class Builder {
  pos: number[] = [];
  col: number[] = [];
  wall: number[] = [];
  pat: number[] = [];

  private push(p: V3, c: THREE.Color, w: number[], pt: number[]) {
    this.pos.push(p[0], p[1], p[2]);
    this.col.push(c.r, c.g, c.b);
    this.wall.push(w[0], w[1], w[2], w[3]);
    this.pat.push(pt[0], pt[1], pt[2], pt[3]);
  }

  tri(a: V3, b: V3, c: V3, color: THREE.Color) {
    this.push(a, color, NO_WALL, NO_PAT);
    this.push(b, color, NO_WALL, NO_PAT);
    this.push(c, color, NO_WALL, NO_PAT);
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: THREE.Color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /** Triangle whose winding is fixed so its normal points away from `inside`. */
  triOut(a: V3, b: V3, c: V3, inside: V3, color: THREE.Color) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0]) / 3 - inside[0], my = (a[1] + b[1] + c[1]) / 3 - inside[1], mz = (a[2] + b[2] + c[2]) / 3 - inside[2];
    if (nx * mx + ny * my + nz * mz >= 0) this.tri(a, b, c, color);
    else this.tri(a, c, b, color);
  }

  /** Vertical wall quad a→b (seen from the side the edge normal points to), with facade coordinates.
   *  u0: wall coordinate at a; vBase: the building base height; pat: [pattern, floorH, shopH, seed]. */
  wallQuad(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, color: THREE.Color, vBase: number, wallH: number, pat: number[], u0 = 0) {
    const len = Math.hypot(bx - ax, bz - az);
    const w = (u: number, y: number) => [u, y - vBase, len, wallH];
    const A: V3 = [ax, y0, az], B: V3 = [bx, y0, bz], C: V3 = [bx, y1, bz], D: V3 = [ax, y1, az];
    this.push(A, color, w(u0, y0), pat); this.push(B, color, w(u0 + len, y0), pat); this.push(C, color, w(u0 + len, y1), pat);
    this.push(A, color, w(u0, y0), pat); this.push(C, color, w(u0 + len, y1), pat); this.push(D, color, w(u0, y1), pat);
  }

  /** Appends a three.js geometry (any), transformed, in one colour. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, color: THREE.Color) {
    const ng = g.index ? g.toNonIndexed() : g;
    const p = ng.getAttribute("position");
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.push([v.x, v.y, v.z], color, NO_WALL, NO_PAT);
    }
    if (ng !== g) ng.dispose();
  }

  /** Axis-aligned-in-local-frame box: centre, x axis (unit, horizontal), half extents (along x, y, along z). */
  box(cx: number, cy: number, cz: number, dx: number, dz: number, hx: number, hy: number, hz: number, color: THREE.Color, top?: THREE.Color) {
    const px = -dz, pz = dx;
    const P = (sx: number, sy: number, sz: number): V3 => [cx + dx * hx * sx + px * hz * sz, cy + hy * sy, cz + dz * hx * sx + pz * hz * sz];
    const ctr: V3 = [cx, cy, cz];
    const faces: [V3, V3, V3, V3, THREE.Color][] = [
      [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), color],
      [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), color],
      [P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), color],
      [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), color],
      [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), top ?? color],
      [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), color],
    ];
    for (const [a, b, c, d, col] of faces) { this.triOut(a, b, c, ctr, col); this.triOut(a, c, d, ctr, col); }
  }

  get empty() { return this.pos.length === 0; }
  get triangles() { return this.pos.length / 9; }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aWall", new THREE.Float32BufferAttribute(this.wall, 4));
    g.setAttribute("aPat", new THREE.Float32BufferAttribute(this.pat, 4));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

export function rand(seed: number, k = 0): number {
  let t = (Math.imul(seed | 0, 2654435761) ^ Math.imul(k + 1, 40503)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

export const pick = <T,>(arr: T[], seed: number, k = 0): T => arr[Math.floor(rand(seed, k) * arr.length) % arr.length];
