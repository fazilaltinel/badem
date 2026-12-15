import type { CityConfig } from "../cities/types";
import { TREE, plantSeed } from "../src/world/flora";
import { pointInRing, project, type Projection, type Pt } from "./geo";
import type { OsmElement } from "./fetch";
import { toPolys, type Poly } from "./osm";

function inside([x, z]: Pt, p: Poly) {
  return pointInRing(x, z, p.outer) && !p.holes.some(h => pointInRing(x, z, h));
}

function shore(x: number, z: number, ring: number[], radius: number) {
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[j] / 10, b = ring[j + 1] / 10;
    const dx = ring[i] / 10 - a, dz = ring[i + 1] / 10 - b;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    if ((x - a - dx * t) ** 2 + (z - b - dz * t) ** 2 < radius ** 2) return true;
  }
  return false;
}

// Work offline so the phone only needs the packed positions and form codes.
export function planting(city: CityConfig, proj: Projection, ground: OsmElement[], ponds: { p: number[] }[],
  clear: (x: number, z: number) => boolean) {
  const regions = (city.planting ?? []).flatMap(rule => {
    const park = ground.find(e => e.tags?.name === rule.name && e.tags.leisure === "park");
    if (!park) return [];
    return toPolys(proj, park).map(poly => {
      const patches = ground.filter(e => e.tags?.natural === "wood" || e.tags?.landuse === "grass" || e.tags?.leisure === "playground")
        .flatMap(e => toPolys(proj, e).filter(p => p.outer.some(pt => inside(pt, poly))).map(p => ({ p, wood: e.tags?.natural === "wood" })));
      const water = ponds.filter(pd => inside([pd.p[0] / 10, pd.p[1] / 10], poly));
      const fittings = city.parks?.find(p => p.name === rule.name);
      const keepClear: [number, number, number][] = (fittings?.kiosks ?? []).map(pos => [...project(proj, ...pos), 2.6]);
      if (fittings?.statue) keepClear.push([...project(proj, fittings.statue.lat, fittings.statue.lon), (fittings.plaza || 1) + 1]);
      const reserved = (x: number, z: number) => keepClear.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < r * r);
      return { rule, poly, patches, water, reserved };
    });
  });
  // An OSM park and its woodland patches overlap. Leave room for the
  // individually mapped trunks and never plant a second tree beside one.
  const trunks = new Map<number, Pt[]>(), shrubs: number[] = [];
  const key = (i: number, j: number) => i * 65536 + j;
  function remember(x: number, z: number) {
    const k = key(Math.floor(x / 4), Math.floor(z / 4));
    const prev = trunks.get(k);
    if (prev) prev.push([x, z]); else trunks.set(k, [[x, z]]);
  }
  function scatter(x: number, z: number, kind: number, woodland: boolean) {
    const ix = Math.floor(x / 4), iz = Math.floor(z / 4);
    for (let i = ix - 1; i <= ix + 1; i++) for (let j = iz - 1; j <= iz + 1; j++) {
      if (trunks.get(key(i, j))?.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 3.5 ** 2)) return;
    }
    const region = regions.find(r => inside([x, z], r.poly));
    if (region) {
      const { rule, poly, patches, water, reserved } = region;
      if (reserved(x, z)) return;
      if (patches.some(({ p, wood }) => (!wood || !woodland) && inside([x, z], p))) return;
      const seed = plantSeed(Math.round(x * 10), Math.round(z * 10)) >>> 0;
      if (rule.openLawns && !woodland && seed % 5 !== 0) return;
      if (water.some(pd => shore(x, z, pd.p, 1.45))) return;
      const waterside = rule.willows && water.some(pd => shore(x, z, pd.p, 8));
      kind = waterside && seed % 3 ? TREE.willow : TREE[rule.mix[(seed >>> 8) % rule.mix.length]];
      if ((seed >>> 16) % 3 === 0) {
        const a = seed * 0.001;
        const u = Math.round((x + Math.cos(a) * 2.2) * 10), v = Math.round((z + Math.sin(a) * 2.2) * 10);
        if (inside([u / 10, v / 10], poly) && clear(u / 10, v / 10) && !reserved(u / 10, v / 10) &&
          !patches.some(p => !p.wood && inside([u / 10, v / 10], p.p)) &&
          !water.some(pd => shore(u / 10, v / 10, pd.p, 1.7))) shrubs.push(u, v);
      }
    }
    remember(x, z);
    return kind;
  }
  return { remember, scatter, shrubs };
}
