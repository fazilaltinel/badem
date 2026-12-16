// Street, tram and rail centrelines with widths.
import type { Underpass } from "../src/world/data";
import type { OsmElement } from "./fetch";
import { simplify, type Projection } from "./geo";
import { toLine } from "./osm";
import { TREE } from "../src/world/flora";

// Keep in sync with src/world/roads.ts
export const ROAD_CLASS = { main: 0, street: 1, service: 2, ped: 3, steps: 4, tram: 5, rail: 6 } as const;

export interface Road { osmId?: number; c: number; w: number; bridge: boolean; layer: number; oneway: boolean; lanes: number; pts: [number, number][]; name?: string; hw?: string }

function classOf(t: Record<string, string>): [number, number] | null {
  const h = t.highway, r = t.railway;
  // (not a depot's yard and sidings: the nostalgic tram's run into its shed by the Taksim mosque)
  if (r === "tram") return (t.service === "yard" || t.service === "siding") && !t.name ? null : [ROAD_CLASS.tram, 2.6];
  if (r === "rail" || r === "light_rail" || r === "narrow_gauge") return [ROAD_CLASS.rail, 3.2];
  if (!h) return null;
  if (/^(motorway|trunk|primary)(_link)?$/.test(h)) return [ROAD_CLASS.main, 15];
  if (/^(secondary|tertiary)(_link)?$/.test(h)) return [ROAD_CLASS.main, 10];
  if (h === "residential" || h === "unclassified" || h === "living_street" || h === "road") return [ROAD_CLASS.street, 6.5];
  if (h === "service") return [ROAD_CLASS.service, t.service === "parking_aisle" ? 4.5 : 4];
  if (h === "pedestrian") return [ROAD_CLASS.ped, 6];
  if (h === "steps") return [ROAD_CLASS.steps, 2.5];
  if (h === "footway" || h === "path" || h === "cycleway" || h === "track") {
    if (t.footway === "sidewalk" || t.footway === "crossing") return null;
    return [ROAD_CLASS.ped, h === "cycleway" ? 2.2 : 2.4];
  }
  return null;
}

export interface Box { x0: number; z0: number; x1: number; z1: number }

/** Splits a polyline into the pieces inside a box (OSM returns whole ways, which run on far past it). */
export function clipLine(pts: [number, number][], b: Box): [number, number][][] {
  const inside = ([x, z]: [number, number]) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
  const cross = (a: [number, number], c: [number, number]): [number, number] => {
    let lo = 0, hi = 1;
    const ain = inside(a);
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (inside([a[0] + (c[0] - a[0]) * m, a[1] + (c[1] - a[1]) * m]) === ain) lo = m; else hi = m; }
    const t = ain ? lo : hi;
    return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
  };
  const out: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], pin = inside(p);
    if (i > 0) {
      const q = pts[i - 1], qin = inside(q);
      if (pin && !qin) cur = [cross(q, p)];
      if (!pin && qin) { cur.push(cross(q, p)); if (cur.length > 1) out.push(cur); cur = []; }
    }
    if (pin) cur.push(p);
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

export function buildRoads(proj: Projection, els: OsmElement[], box?: Box): Road[] {
  const out: Road[] = [];
  for (const el of els) {
    const t = el.tags ?? {};
    if (el.type !== "way" || t.area === "yes" || t.tunnel === "yes" || t.tunnel === "building_passage" || t.covered === "yes" || t.indoor === "yes") continue;
    if (t.highway === "construction" || t.highway === "proposed" || t.railway === "abandoned" || t.railway === "disused") continue;
    const layer = parseInt(t.layer ?? "0") || 0;
    if (layer < 0) continue;
    const cw = classOf(t);
    if (!cw) continue;
    // width: a tagged width, else from the lane count (3.2 m a lane), else a default by class that is
    // narrower for one-way ways (OSM maps dual carriageways as two one-way ways, each half as wide)
    const ow = t.oneway === "yes" || t.oneway === "1" || t.junction === "roundabout" || /_link$/.test(t.highway ?? "");
    const nl = parseInt(t.lanes ?? "") || 0;
    const motor = cw[0] === ROAD_CLASS.main || cw[0] === ROAD_CLASS.street;
    const width = parseFloat(t.width ?? "") || (motor && nl ? nl * 3.2 + (ow ? 0.5 : 1) : motor && ow ? Math.max(4.5, cw[1] * 0.55) : cw[1]);
    const whole = simplify(toLine(proj, el), 0.4);
    for (const pts of box ? clipLine(whole, box) : [whole]) {
    if (pts.length < 2) continue;
    const oneway = t.oneway === "yes" || t.oneway === "1" || t.junction === "roundabout" || /_link$/.test(t.highway ?? "");
    const lanes = parseInt(t.lanes ?? "") || 0;
    out.push({ osmId: el.id, c: cw[0], w: Math.min(width, 30), bridge: t.bridge === "yes" || t.bridge === "viaduct", layer, oneway, lanes, pts, name: t.name, hw: t.highway });
    }
  }
  return out;
}

export function buildTrees(proj: Projection, els: OsmElement[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const el of els) {
    const t = el.tags ?? {};
    if (t.natural !== "tree" && t.natural !== "tree_row") continue;
    const genus = t.genus || t.species?.split(" ")[0];
    const kind = genus === "Platanus" ? TREE.plane : genus === "Populus" ? TREE.poplar :
      genus === "Cupressus" ? TREE.cypress : t.leaf_type === "palm" ? TREE.palm :
      t.leaf_type === "needleleaved" || genus === "Pinus" ? TREE.pine : TREE.broad;
    if (el.type === "node" && t.natural === "tree" && el.lat != null && el.lon != null) out.push([(el.lon - proj.lon) * proj.kx, -(el.lat - proj.lat) * proj.kz, kind]);
    if (el.type === "way" && t.natural === "tree_row") {
      const l = toLine(proj, el);
      for (let i = 1; i < l.length; i++) {
        const [ax, az] = l[i - 1], [bx, bz] = l[i];
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 7));
        for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, kind]);
      }
    }
  }
  return out;
}

/** Pedestrian crossings (footway=crossing ways), drawn as zebras where they cross a road. */
export function buildCrossings(proj: Projection, els: OsmElement[], box?: Box) {
  return els
    .filter((el) => el.type === "way" && el.tags?.footway === "crossing" && el.tags?.crossing !== "unmarked")
    .flatMap(el => {
      const tags = el.tags!, line = toLine(proj, el);
      return (box ? clipLine(line, box) : [line]).filter(l => l.length >= 2).map(points => ({
        points, signal: tags.crossing === "traffic_signals" || tags["crossing:signals"] === "yes",
        island: tags["crossing:island"] === "yes", unpainted: tags["crossing:markings"] === "no",
      }));
    });
}

/**
 * Tunnel and underpass mouths: where a surface street dives under (Kennedy Caddesi, Haşim İşcan Alt Geçidi).
 * The underground part is not drawn, so the street would just stop; the client puts a portal there.
 * Returns [x, z, dirX, dirZ, width] with dir pointing into the tunnel.
 */
export function buildPortals(proj: Projection, els: OsmElement[], box?: Box): [number, number, number, number, number][] {
  const motor = (t: Record<string, string>) => { const c = classOf(t); return c && (c[0] === ROAD_CLASS.main || c[0] === ROAD_CLASS.street || c[0] === ROAD_CLASS.service) ? c : null; };
  const under = (t: Record<string, string>) => t.tunnel === "yes" || ((parseInt(t.layer ?? "0") || 0) < 0 && t.bridge !== "yes");
  const surfaceEnds: [number, number][] = [];
  const tunnels: { pts: [number, number][]; w: number }[] = [];
  for (const el of els) {
    const t = el.tags ?? {};
    if (el.type !== "way" || !motor(t)) continue;
    const pts = toLine(proj, el);
    if (pts.length < 2) continue;
    if (under(t)) tunnels.push({ pts, w: parseFloat(t.width ?? "") || (parseInt(t.lanes ?? "") || 2) * 3.2 + 0.5 });
    else surfaceEnds.push(pts[0], pts[pts.length - 1]);
  }
  const out: [number, number, number, number, number][] = [];
  for (const tn of tunnels) {
    for (const [a, b] of [[tn.pts[0], tn.pts[1]], [tn.pts[tn.pts.length - 1], tn.pts[tn.pts.length - 2]]] as const) {
      if (box && (a[0] < box.x0 || a[0] > box.x1 || a[1] < box.z0 || a[1] > box.z1)) continue;
      if (!surfaceEnds.some(([x, z]) => Math.hypot(x - a[0], z - a[1]) < 1)) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      out.push([a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l, Math.min(tn.w, 16)]);
    }
  }
  return out;
}

/** Moves listed nodes by [metres north, metres east] in every way through them, so their junctions hold. */
export function moveNodes(proj: Projection, els: OsmElement[], shift: Record<number, [number, number]>) {
  const found = new Set<number>();
  for (const el of els) el.nodes?.forEach((id, i) => {
    const d = shift[id], g = el.geometry?.[i];
    if (!d || !g) return;
    found.add(id);
    el.geometry![i] = { lat: g.lat + d[0]/proj.kz, lon: g.lon + d[1]/proj.kx };
  });
  for (const id of Object.keys(shift)) if (!found.has(Number(id))) throw new Error(`Review node shift ${id}`);
}

// A surface way between consecutive tunnels carries two ramps. Divide it
// once before fitting streets so each ramp owns its half and the two lanes
// rejoin at a normal network node. Preserve other road indices.
export function splitApproaches(roads: Road[], chains: number[][]) {
  const exits = new Set(chains.map(ids => ids.at(-1)));
  for (const [id] of chains) {
    if (!exits.has(id)) continue;
    const road = roads.find(r => r.osmId === id);
    if (!road || road.pts.length !== 2) throw new Error(`Review shared approach ${id}`);
    const [[x,z], [u,v]] = road.pts;
    if (Math.hypot(u-x,v-z) < 160) throw new Error(`Short shared approach ${id}`);
    const mid: [number,number] = [(x+u)/2,(z+v)/2];
    roads.push({ ...road, pts: [mid, road.pts[1]] });
    road.pts[1] = mid;
  }
}

/** Keep the actual shared OSM nodes. Nearby carriageways often go different ways. */
export function buildUnderpasses(proj: Projection, els: OsmElement[], roads: Road[], chains: number[][], openCuts: number[] = []): Underpass[] {
  const ways = new Map(els.filter(e => e.type === "way").map(e => [e.id, e]));
  const used = new Set<number>(), approaches = new Set<number>();
  return chains.map(ids => {
    const chain = ids.map((id, i) => {
      const e = ways.get(id);
      if (!e?.nodes?.length || !e.geometry || e.tags?.oneway !== "yes" || used.has(id))
        throw new Error(`Review missing, shared or reversed underpass way ${id}`);
      if (i > 0 && i < ids.length-1) used.add(id);
      return e;
    });
    for (let i = 1; i < chain.length; i++) {
      if (chain[i-1].nodes!.at(-1) !== chain[i].nodes![0])
        throw new Error(`Disconnected underpass before way ${ids[i]}`);
    }
    // Covered ways first, then any verified open cuts: below ground, without a roof, up to the next street.
    const inner = chain.slice(1, -1);
    let roof = inner.length;
    while (roof > 0 && openCuts.includes(inner[roof-1].id)) roof--;
    const covered = inner.slice(0, roof), open = inner.slice(roof);
    if (!covered.length || covered.some(e => e.tags?.tunnel !== "yes") ||
        open.some(e => e.tags?.tunnel === "yes" || !((parseInt(e.tags?.layer ?? "0") || 0) < 0)))
      throw new Error(`Review cover on underpass ${ids.join()}`);
    // (simplified apart, so the roof's end stays a point of the centreline)
    const line = (ways: OsmElement[]) => ways.flatMap((e, i) => toLine(proj, e).slice(i ? 1 : 0));
    const roofed = simplify(line(covered), 0.2), cut = open.length ? simplify(line(open), 0.2) : [];
    const pts = [...roofed, ...cut.slice(1)];
    const approach = (id: number, at: number, point: [number, number]) => {
      const n = roads.findIndex(r => r.osmId === id && r.oneway && !r.bridge &&
        r.pts.at(at)!.every((x, i) => Math.abs(x-point[i]) < 0.01));
      if (n < 0 || approaches.has(n)) throw new Error(`Review underpass approach ${id}`);
      approaches.add(n);
      return n;
    };
    const from = approach(ids[0], -1, pts[0]), to = approach(ids.at(-1)!, 0, pts.at(-1)!);
    const lanes = Math.min(roads[from].lanes || 2, roads[to].lanes || 2,
      ...inner.map(e => Number(e.tags?.lanes) || 2));
    const p = pts.flatMap(p => p.map(x => Math.round(x*10)));
    return cut.length ? { from, to, lanes, p, open: cut.length-1 } : { from, to, lanes, p };
  });
}
