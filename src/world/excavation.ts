import type { V3 } from "./geom";

// A ramp cuts the same opening in the 10 m visual grid and 2 m physics grid.
// The covered part keeps its surface, including any traffic crossing overhead.
type Cut = { ring: V3[]; x0: number; x1: number; z0: number; z1: number };

function outside(poly: V3[], ring: V3[], out: V3[][]) {
  // A slice can touch several neighbouring strips' bounding boxes. Avoid
  // splitting it along the extended edges of strips that miss it entirely.
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i+1)%ring.length];
    if (poly.every(p => (p[0]-a[0])*(b[2]-a[2]) <= (p[2]-a[2])*(b[0]-a[0]))) {
      out.push(poly);
      return;
    }
  }
  // Walk clockwise around a convex road strip, keeping each outside slice.
  for (let i = 0; i < ring.length && poly.length; i++) {
    const a = ring[i], b = ring[(i+1)%ring.length];
    const side = (p: V3) => (p[0]-a[0])*(b[2]-a[2]) - (p[2]-a[2])*(b[0]-a[0]);
    const inside: V3[] = [], slice: V3[] = [];
    let prev = poly[poly.length-1], d = side(prev);
    for (const v of poly) {
      const e = side(v);
      if (d*e < 0) {
        const u = d/(d-e);
        const hit: V3 = [prev[0]+u*(v[0]-prev[0]), prev[1]+u*(v[1]-prev[1]), prev[2]+u*(v[2]-prev[2])];
        inside.push(hit);
        slice.push(hit);
      }
      if (e >= 0) inside.push(v);
      if (e <= 0) slice.push(v);
      prev = v;
      d = e;
    }
    if (slice.length >= 3) out.push(slice);
    poly = inside;
  }
}

export class Excavation {
  private cuts: Cut[] = [];

  add(ring: V3[]) {
    const x = ring.map(v => v[0]), z = ring.map(v => v[2]);
    this.cuts.push({ ring, x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) });
  }

  // Replace just the intersected grid cells, keeping the rest indexed.
  clip(pos: Float32Array, index: Uint16Array | Uint32Array, width: number, cell: number) {
    const height = pos.length / (3*width), x = pos[0], z = pos[2];
    const cells = new Map<number, Cut[]>();
    for (const cut of this.cuts) {
      const i1 = Math.min(width-2, Math.floor((cut.x1-x)/cell));
      const j1 = Math.min(height-2, Math.floor((cut.z1-z)/cell));
      for (let j = Math.max(0, Math.floor((cut.z0-z)/cell)); j <= j1; j++)
        for (let i = Math.max(0, Math.floor((cut.x0-x)/cell)); i <= i1; i++) {
          const k = 6*(j*(width-1)+i);
          const list = cells.get(k);
          if (list) list.push(cut); else cells.set(k, [cut]);
        }
    }
    if (!cells.size) return;
    const extra: number[] = [];
    const point = (i: number): V3 => [pos[3*i], pos[3*i+1], pos[3*i+2]];
    for (const [k, cuts] of cells) {
      let polys = [[point(index[k]), point(index[k+1]), point(index[k+2])],
        [point(index[k+3]), point(index[k+4]), point(index[k+5])]];
      for (const cut of cuts) {
        const parts: V3[][] = [];
        for (const poly of polys) outside(poly, cut.ring, parts);
        polys = parts;
      }
      for (const poly of polys) for (let i = 2; i < poly.length; i++) {
        const [a, b, c] = [poly[0], poly[i-1], poly[i]];
        if ((b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]) > 1e-7) extra.push(...a, ...b, ...c);
      }
    }
    let n = 0;
    for (let k = 0; k < index.length; k += 6) if (!cells.has(k)) {
      if (n !== k) index.copyWithin(n, k, k+6);
      n += 6;
    }
    return { kept: index.subarray(0,n), extra: new Float32Array(extra) };
  }
}
