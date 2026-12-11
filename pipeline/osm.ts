// OSM element → projected rings / lines.
import type { OsmElement } from "./fetch";
import { closeRing, joinWays, project, signedArea, type Projection, type Pt, type Ring } from "./geo";

export interface Poly { outer: Ring; holes: Ring[] }

export function toLine(p: Projection, el: OsmElement): Pt[] {
  return (el.geometry ?? []).filter(Boolean).map((g) => project(p, g.lat, g.lon));
}

/** Area polygons of a way or multipolygon relation; outers counter-clockwise, holes clockwise (map view). */
export function toPolys(p: Projection, el: OsmElement): Poly[] {
  if (el.type === "way") {
    const l = toLine(p, el);
    if (l.length < 4 || l[0][0] !== l[l.length - 1][0] || l[0][1] !== l[l.length - 1][1]) return [];
    return [{ outer: orient(closeRing(l), true), holes: [] }];
  }
  if (el.type === "relation" && el.members) {
    const lines = (role: string) =>
      joinWays(el.members!.filter((m) => m.type === "way" && (m.role || "outer") === role && m.geometry).map((m) => m.geometry!.filter(Boolean).map((g) => project(p, g.lat, g.lon))))
        .filter((r) => r.length >= 4)
        .map((r) => orient(closeRing(r), role === "outer"));
    const outers = lines("outer"), inners = lines("inner");
    return outers.map((o) => ({ outer: o, holes: inners.filter((h) => inRing(h[0], o)) }));
  }
  return [];
}

function orient(r: Ring, ccw: boolean): Ring {
  return signedArea(r) > 0 === ccw ? r : r.slice().reverse();
}

function inRing([x, z]: Pt, r: Ring): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
