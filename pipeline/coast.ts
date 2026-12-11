// Builds land polygons from OSM coastline ways clipped to a rectangle.
// OSM convention: land is on the LEFT of the coastline direction. In our north-up view
// (x east, y = -z north) that means: from an exit point walk the box boundary counter-clockwise
// to the next entry point, and continue along that coastline piece.
import { joinWays, signedArea, type Pt, type Ring } from "./geo";

interface Box { x0: number; z0: number; x1: number; z1: number }

const inside = (b: Box, p: Pt) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.z0 && p[1] <= b.z1;

function crossing(b: Box, a: Pt, c: Pt): Pt {
  // point where segment a→c crosses the box boundary (a and c on different sides)
  let lo = 0, hi = 1;
  const ain = inside(b, a);
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    const p: Pt = [a[0] + (c[0] - a[0]) * m, a[1] + (c[1] - a[1]) * m];
    if (inside(b, p) === ain) lo = m; else hi = m;
  }
  const t = (lo + hi) / 2;
  const p: Pt = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
  // snap to the nearest edge
  const d = [Math.abs(p[0] - b.x0), Math.abs(p[0] - b.x1), Math.abs(p[1] - b.z0), Math.abs(p[1] - b.z1)];
  const k = d.indexOf(Math.min(...d));
  if (k === 0) p[0] = b.x0; else if (k === 1) p[0] = b.x1; else if (k === 2) p[1] = b.z0; else p[1] = b.z1;
  return p;
}

/** Position of a boundary point along the box perimeter, counter-clockwise on the map (north-up). */
function perim(b: Box, p: Pt): number {
  const w = b.x1 - b.x0, h = b.z1 - b.z0, e = 1e-6;
  // start at south-west corner (x0, z1), go east along south edge (z = z1), north up east edge, west along north edge, south down west edge
  if (Math.abs(p[1] - b.z1) < e) return p[0] - b.x0;
  if (Math.abs(p[0] - b.x1) < e) return w + (b.z1 - p[1]);
  if (Math.abs(p[1] - b.z0) < e) return w + h + (b.x1 - p[0]);
  return 2 * w + h + (p[1] - b.z0);
}

function cornerAt(b: Box, s: number): Pt {
  const w = b.x1 - b.x0, h = b.z1 - b.z0;
  if (s <= w) return [b.x0 + s, b.z1];
  if (s <= w + h) return [b.x1, b.z1 - (s - w)];
  if (s <= 2 * w + h) return [b.x1 - (s - w - h), b.z0];
  return [b.x0, b.z0 + (s - 2 * w - h)];
}

export function landPolygons(coastWays: Pt[][], b: Box): { land: Ring[]; coast: Pt[][] } {
  const chains = joinWays(coastWays);
  const islands: Ring[] = [];
  const pieces: Pt[][] = []; // clipped coastline pieces, each entering and leaving through the boundary
  for (const ch of chains) {
    const closed = ch.length > 3 && ch[0][0] === ch[ch.length - 1][0] && ch[0][1] === ch[ch.length - 1][1];
    if (closed && ch.every((p) => inside(b, p))) { islands.push(ch.slice(0, -1)); continue; }
    let cur: Pt[] | null = inside(b, ch[0]) ? null : null;
    for (let i = 0; i < ch.length; i++) {
      const p = ch[i], pin = inside(b, p);
      if (i === 0) { if (pin) cur = [p]; continue; } // a chain starting inside (data gap) – keep, closed by boundary later
      const q = ch[i - 1], qin = inside(b, q);
      if (pin && !qin) cur = [crossing(b, q, p), p];
      else if (pin && qin) cur!.push(p);
      else if (!pin && qin) { cur!.push(crossing(b, q, p)); pieces.push(cur!); cur = null; }
    }
    if (cur && cur.length > 1) pieces.push(cur);
  }
  const coast = [...pieces, ...islands.map((r) => [...r, r[0]])];

  const land: Ring[] = [...islands.filter((r) => signedArea(r) > 0)];
  if (pieces.length === 0) {
    // no coastline crosses the box: all land or all water. Decide by islands' orientation; default land.
    if (islands.length === 0) land.push([[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]);
    return { land, coast };
  }
  const total = 2 * (b.x1 - b.x0 + b.z1 - b.z0);
  const entries = pieces.map((pc, i) => ({ i, s: perim(b, pc[0]) }));
  const used = new Set<number>();
  for (let start = 0; start < pieces.length; start++) {
    if (used.has(start)) continue;
    const ring: Pt[] = [];
    let k = start;
    for (let guard = 0; guard < pieces.length + 1; guard++) {
      used.add(k);
      const pc = pieces[k];
      ring.push(...pc);
      const exitS = perim(b, pc[pc.length - 1]);
      // next entry counter-clockwise from exit
      let best = -1, bestD = Infinity;
      for (const e of entries) {
        const d = (e.s - exitS + total) % total;
        if (d < bestD) { bestD = d; best = e.i; }
      }
      // add box corners passed on the way
      const corners = [b.x1 - b.x0, b.x1 - b.x0 + (b.z1 - b.z0), 2 * (b.x1 - b.x0) + (b.z1 - b.z0), total];
      const stops = corners.map((c) => c % total).map((c) => ({ c, d: (c - exitS + total) % total })).filter((o) => o.d > 1e-6 && o.d < bestD).sort((a, b2) => a.d - b2.d);
      for (const o of stops) ring.push(cornerAt(b, o.c === 0 ? 0 : o.c));
      if (best === start) break;
      k = best;
      if (used.has(k)) break;
    }
    if (ring.length >= 3) land.push(ring);
  }
  return { land, coast };
}
