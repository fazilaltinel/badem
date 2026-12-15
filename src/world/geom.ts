// A non-indexed geometry accumulator for flat-shaded low poly, with facade attributes:
//   aWall = (u along the wall, v above the building base, wall length, wall height)  metres
//   aPat  = (pattern + 16 * window columns, floor height, shop height, seed + 1000 for an entrance + 2048 × projection code)
import * as THREE from "three";
import { windowColumns } from "../engine/facade";

export type V3 = THREE.Vector3Tuple;
const NO_WALL = [0, 0, 0, 0];
const NO_PAT = [0, 0, 0, 0];

/**
 * A growing list of 32-bit floats (a quarter of the memory of a JS number list), kept in chunks so growing
 * never copies: the chunks start small and double up to a cap, and are joined once at the end. Chunk sizes
 * are multiples of 12, so runs of 3 or 4 never straddle two chunks.
 */
export class Floats {
  private chunks: Float32Array[] = [];
  private starts: number[] = [];
  private cur = new Float32Array(0);
  private at = 0;
  length = 0;
  private grow() {
    const size = Math.min(12 * 8192, Math.max(12 * 128, this.cur.length * 2));
    this.cur = new Float32Array(size);
    this.chunks.push(this.cur);
    this.starts.push(this.length);
    this.at = 0;
  }
  push3(a: number, b: number, c: number) {
    if (this.at + 3 > this.cur.length) this.grow();
    const d = this.cur, i = this.at; d[i] = a; d[i + 1] = b; d[i + 2] = c;
    this.at = i + 3; this.length += 3;
  }
  push4(a: number, b: number, c: number, e: number) {
    if (this.at + 4 > this.cur.length) this.grow();
    const d = this.cur, i = this.at; d[i] = a; d[i + 1] = b; d[i + 2] = c; d[i + 3] = e;
    this.at = i + 4; this.length += 4;
  }
  /** overwrite a value already pushed (most often one of the last few: searched from the end) */
  set(i: number, v: number) {
    let c = this.chunks.length - 1;
    while (this.starts[c] > i) c--;
    this.chunks[c][i - this.starts[c]] = v;
  }
  /** the values in one array; the list is empty afterwards */
  take(): Float32Array {
    const out = new Float32Array(this.length);
    for (let c = 0; c < this.chunks.length; c++) {
      const n = Math.min(this.chunks[c].length, this.length - this.starts[c]);
      out.set(n === this.chunks[c].length ? this.chunks[c] : this.chunks[c].subarray(0, n), this.starts[c]);
    }
    this.chunks = []; this.starts = []; this.cur = new Float32Array(0); this.at = 0; this.length = 0;
    return out;
  }
}

/** What a builder collects besides positions (leave out what the finished mesh would throw away). */
export interface Keep { col?: boolean; wall?: boolean; pat?: boolean }

export class Builder {
  pos = new Floats();
  col = new Floats();
  wall = new Floats();
  pat = new Floats();
  private kc: boolean; private kw: boolean; private kp: boolean;
  constructor(keep: Keep = {}) { this.kc = keep.col !== false; this.kw = keep.wall !== false; this.kp = keep.pat !== false; }

  private push(p: V3, c: THREE.Color, w: number[], pt: number[]) {
    this.pos.push3(p[0], p[1], p[2]);
    if (this.kc) this.col.push3(c.r, c.g, c.b);
    if (this.kw) this.wall.push4(w[0], w[1], w[2], w[3]);
    if (this.kp) this.pat.push4(pt[0], pt[1], pt[2], pt[3]);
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

  /** The same two triangles with a surface kind and metre coordinates in aPat.xyz. */
  paving(a: V3, b: V3, c: V3, d: V3, color: THREE.Color, kind: number, u: number, v: number, end: number, across: number, farAcross = across, farV = v) {
    const A = [kind, u, v, 0], C = [kind, end, farAcross, 0];
    this.push(a, color, NO_WALL, A);
    this.push(b, color, NO_WALL, [kind, u, across, 0]);
    this.push(c, color, NO_WALL, C);
    this.push(a, color, NO_WALL, A);
    this.push(c, color, NO_WALL, C);
    this.push(d, color, NO_WALL, [kind, end, farV, 0]);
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
    const columns = windowColumns(pat[0], pat[3], len);
    if (columns) pat = [pat[0] + 16 * columns, pat[1], pat[2], pat[3]];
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
  box(cx: number, cy: number, cz: number, dx: number, dz: number, hx: number, hy: number, hz: number, color: THREE.Color, top?: THREE.Color, frontPattern?: number[]) {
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
    if (frontPattern) {
      const [a, b] = faces.shift()!;
      this.wallQuad(a[0], a[2], b[0], b[2], cy - hy, cy + hy, color, cy - hy, 2 * hy, frontPattern);
    }
    for (const [a, b, c, d, col] of faces) { this.triOut(a, b, c, ctr, col); this.triOut(a, c, d, ctr, col); }
  }

  get empty() { return this.pos.length === 0; }
  get triangles() { return this.pos.length / 9; }

  /**
   * The geometry; the builder is empty afterwards. Leave out what a material never reads: `wall` (aWall) and
   * `pat` (aPat) only matter to the facade and paving shaders; `pat3` keeps aPat's first three values only.
   * `normals: false` for a flat-shaded material, which works them out per pixel (every corner here is a
   * triangle's own, so they are the triangle's facing either way). Colours are kept as 16-bit fractions.
   */
  build(keep: { wall?: boolean; pat?: boolean; pat3?: boolean; normals?: boolean } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos.take(), 3));
    if (this.kc) {
      const c = this.col.take(), c16 = new Uint16Array(c.length);
      for (let i = 0; i < c.length; i++) c16[i] = Math.round(Math.min(1, Math.max(0, c[i])) * 65535);
      g.setAttribute("color", new THREE.BufferAttribute(c16, 3, true));
    }
    const wall = this.wall.take(), pat = this.pat.take();
    if (keep.wall !== false && this.kw) g.setAttribute("aWall", new THREE.BufferAttribute(wall, 4));
    if (!this.kp) { /* (none collected) */ } else if (keep.pat3) {
      const p3 = new Float32Array((pat.length / 4) * 3);
      for (let i = 0, j = 0; i < pat.length; i += 4, j += 3) { p3[j] = pat[i]; p3[j + 1] = pat[i + 1]; p3[j + 2] = pat[i + 2]; }
      g.setAttribute("aPat", new THREE.BufferAttribute(p3, 3));
    } else if (keep.pat !== false) g.setAttribute("aPat", new THREE.BufferAttribute(pat, 4));
    if (keep.normals !== false) g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** Positions only, for what Badem collides with (no colours, facade data or normals: nothing draws it). */
export function solidGeometry(b: Builder): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(b.pos.take(), 3));
  b.col.take(); b.wall.take(); b.pat.take();
  g.computeBoundingSphere();
  return g;
}

function dropArray(this: THREE.BufferAttribute) { (this as unknown as { array: null }).array = null; }

/**
 * Drawn-only meshes under `root` let go of their vertex data once it is on the GPU, and their canvas textures
 * of their canvases: on a phone the browser counts both copies against one tab. Only for what nothing reads
 * or changes again (not what Badem collides with or taps land on, nor instanced or animated meshes).
 */
export function releaseAfterUpload(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh) return;
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere(); // (culling needs it, and could not work it out later)
    for (const a of Object.values(g.attributes)) (a as THREE.BufferAttribute).onUpload(dropArray);
    g.index?.onUpload(dropArray);
    for (const mat of ([] as THREE.Material[]).concat(m.material)) {
      for (const v of Object.values(mat)) {
        const t = v as THREE.Texture;
        if (!t?.isTexture || !(t.image instanceof HTMLCanvasElement)) continue;
        t.onUpdate = () => { const cv = t.image as HTMLCanvasElement; cv.width = cv.height = 0; t.onUpdate = null; };
      }
    }
  });
}

export function rand(seed: number, k = 0): number {
  let t = (Math.imul(seed | 0, 2654435761) ^ Math.imul(k + 1, 40503)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

export const pick = <T,>(arr: T[], seed: number, k = 0): T => arr[Math.floor(rand(seed, k) * arr.length) % arr.length];
