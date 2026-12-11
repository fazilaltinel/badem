// The city beyond the detailed area, kept simple: real coastline, real hills and real building heights.
// Copernicus GLO-30 is a surface model (it includes roofs), so surface minus bare ground ≈ how tall
// the buildings are. Written as a coarse grid: ground height, building height, land flag.
import { createCanvas } from "@napi-rs/canvas";
import type { CityConfig } from "../cities/types";
import { landPolygons } from "./coast";
import { fetchOuterBridges, fetchOuterCoast, fetchOuterGreen } from "./fetch";
import { project, unproject, type Projection } from "./geo";
import { toLine, toPolys } from "./osm";
import { demAt, filter, readDem, type Grid } from "./terrain";

export interface BigBridge { name: string; kind: "suspension" | "hybrid" | "girder"; p: number[]; hw: number; towers: [number, number] | null; towerH: number }
export interface Outer { x0: number; z0: number; cell: number; w: number; h: number; data: Buffer; bridges: BigBridge[] }

// real dimensions (m above the sea)
const BIG: { re: RegExp; kind: "suspension" | "hybrid" | "girder"; deck: number; tower: number; span?: number; width?: number }[] = [
  { re: /^Yavuz Sultan Selim Köprüsü/, kind: "hybrid", deck: 63, tower: 322, span: 1408, width: 58.4 },
  { re: /^15 Temmuz Şehitler Köprüsü/, kind: "suspension", deck: 64, tower: 165, span: 1074 },
  { re: /^Fatih Sultan Mehmet Köprüsü/, kind: "suspension", deck: 64, tower: 110, span: 1090 },
  { re: /^Haliç Köprüsü/, kind: "girder", deck: 22, tower: 0 },
];

export async function buildOuter(city: CityConfig, proj: Projection, refresh = false): Promise<Outer | null> {
  const o = city.outer;
  if (!o) return null;
  const [s, w, n, e] = o.bbox;
  const [x0, z1] = project(proj, s, w), [x1, z0] = project(proj, n, e);
  const box = { x0: Math.floor(x0), z0: Math.floor(z0), x1: Math.ceil(x1), z1: Math.ceil(z1) };
  const cell = o.cell;
  const W = Math.ceil((box.x1 - box.x0) / cell), H = Math.ceil((box.z1 - box.z0) / cell);

  // land mask from the coastline
  const coast = await fetchOuterCoast(city, refresh);
  const { land } = landPolygons(coast.map((el) => toLine(proj, el)), box);
  const cv = createCanvas(W, H), ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  for (const r of land) { r.forEach(([x, z], i) => (i ? ctx.lineTo((x - box.x0) / cell, (z - box.z0) / cell) : ctx.moveTo((x - box.x0) / cell, (z - box.z0) / cell))); ctx.closePath(); }
  ctx.fill("nonzero");
  const mask = ctx.getImageData(0, 0, W, H).data;
  // parks, woods, cemeteries stay open (and inland water is cut out)
  const green = await fetchOuterGreen(city, refresh);
  const gv = createCanvas(W, H), gtx = gv.getContext("2d");
  for (const el of green) {
    const water = el.tags?.natural === "water";
    gtx.fillStyle = water ? "#00f" : "#0f0";
    for (const p of toPolys(proj, el)) {
      gtx.beginPath();
      for (const r of [p.outer, ...p.holes]) { r.forEach(([x, z], i) => (i ? gtx.lineTo((x - box.x0) / cell, (z - box.z0) / cell) : gtx.moveTo((x - box.x0) / cell, (z - box.z0) / cell))); gtx.closePath(); }
      gtx.fill("evenodd");
    }
  }
  const gm = gtx.getImageData(0, 0, W, H).data;

  // surface (with roofs) and bare ground
  const dem = await readDem(city, o.bbox, o.demTiles, "dem-outer");
  const surf = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    // the tallest of a few samples in the cell keeps towers and domes
    let m = -Infinity;
    for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75], [0.5, 0.5]]) {
      const [lat, lon] = unproject(proj, box.x0 + (i + u) * cell, box.z0 + (j + v) * cell);
      m = Math.max(m, demAt(dem, lat, lon));
    }
    surf[j * W + i] = m;
  }
  const g: Grid = { x0: box.x0, z0: box.z0, cell, w: W, h: H, data: surf.slice() };
  // bare ground: an opening (min then max over ±80 m) removes building-sized bumps but follows hillsides
  g.data = filter(g, 2, "min");
  g.data = filter(g, 2, "max");
  g.data = filter(g, 1, "mean");

  // pack: Int16 ground (dm), Uint8 extra height of tall buildings (m), Uint8 land: 0 water, 1 built-up, 2 green
  const buf = Buffer.alloc(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    const isLand = mask[k * 4 + 3] > 127 && !(gm[k * 4 + 2] > 127 && gm[k * 4 + 3] > 127);
    const isGreen = gm[k * 4 + 1] > 127 && gm[k * 4 + 3] > 127;
    const ground = isLand ? Math.max(g.data[k], 1.6) : 1.6;
    const bh = isLand ? Math.max(0, Math.min(200, surf[k] - ground - 2)) : 0; // 2 m: surface model noise
    buf.writeInt16LE(Math.round(ground * 10), k * 2);
    buf.writeUInt8(Math.round(bh), W * H * 2 + k);
    buf.writeUInt8(isLand ? (isGreen ? 2 : 1) : 0, W * H * 3 + k);
  }
  console.log(`outer city: ${W}×${H} cells of ${cell} m, land ${land.length} polygons`);

  // big bridges: merge each pair of carriageways into one deck, towers where it leaves the land
  const isLandAt = (x: number, z: number) => {
    const i = Math.floor((x - box.x0) / cell), j = Math.floor((z - box.z0) / cell);
    return i >= 0 && j >= 0 && i < W && j < H && mask[(j * W + i) * 4 + 3] > 127;
  };
  const groundAt = (x: number, z: number) => {
    const i = Math.min(W - 1, Math.max(0, Math.floor((x - box.x0) / cell))), j = Math.min(H - 1, Math.max(0, Math.floor((z - box.z0) / cell)));
    return isLandAt(x, z) ? Math.max(g.data[j * W + i], 1.6) : 0;
  };
  const resample = (pts: [number, number][], n: number): [number, number][] => {
    const al = [0];
    for (let i = 1; i < pts.length; i++) al.push(al[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = al[al.length - 1];
    return Array.from({ length: n }, (_, k) => {
      const t = (k / (n - 1)) * L;
      let i = 1;
      while (i < al.length - 1 && al[i] < t) i++;
      const f = (t - al[i - 1]) / (al[i] - al[i - 1] || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f] as [number, number];
    });
  };
  const bridges: BigBridge[] = [];
  const ways = await fetchOuterBridges(city, refresh);
  for (const spec of BIG) {
    const lines = ways.filter((el) => spec.re.test(el.tags?.name ?? "")).map((el) => toLine(proj, el)).filter((l) => l.length >= 2);
    if (!lines.length) continue;
    const N = 120;
    const a = resample(lines[0], N);
    let b = lines[1] ? resample(lines[1], N) : a;
    if (Math.hypot(b[0][0] - a[0][0], b[0][1] - a[0][1]) > Math.hypot(b[N - 1][0] - a[0][0], b[N - 1][1] - a[0][1])) b = b.slice().reverse();
    const mid = a.map(([x, z], k) => [(x + b[k][0]) / 2, (z + b[k][1]) / 2] as [number, number]);
    const hw = spec.width ? spec.width / 2 : Math.hypot(a[N >> 1][0] - b[N >> 1][0], a[N >> 1][1] - b[N >> 1][1]) / 2 + 9;
    const wet = mid.map(([x, z]) => !isLandAt(x, z));
    const first = wet.indexOf(true), last = wet.lastIndexOf(true);
    if (first < 0) continue;
    let t0 = Math.max(1, first - 1), t1 = Math.min(N - 2, last + 1); // towers stand at the shores…
    if (spec.span) {
      // …or, where the real main span is known, centred on the crossing with that span
      const seg = Math.hypot(mid[1][0] - mid[0][0], mid[1][1] - mid[0][1]);
      const c = (first + last) / 2, half = spec.span / 2 / seg;
      t0 = Math.max(1, Math.round(c - half)); t1 = Math.min(N - 2, Math.round(c + half));
    }
    // deck: up from the ground at both ends to full height at the towers, a slight camber between
    const ys = mid.map(([x, z], k) => {
      const g0 = groundAt(...mid[0]) + 1, g1 = groundAt(...mid[N - 1]) + 1;
      if (k <= t0) return g0 + (spec.deck - g0) * Math.pow(k / t0, 0.8);
      if (k >= t1) return g1 + (spec.deck - g1) * Math.pow((N - 1 - k) / (N - 1 - t1), 0.8);
      return spec.deck + 2.5 * Math.sin(((k - t0) / (t1 - t0)) * Math.PI);
    });
    bridges.push({
      name: spec.re.source.replace(/^\^/, ""), kind: spec.kind, hw,
      p: mid.flatMap(([x, z], k) => [Math.round(x * 10), Math.round(ys[k] * 10), Math.round(z * 10)]),
      towers: spec.kind !== "girder" ? [t0, t1] : null, towerH: spec.tower,
    });
  }
  console.log(`big bridges: ${bridges.map((b) => b.name).join(", ")}`);
  return { x0: box.x0, z0: box.z0, cell, w: W, h: H, data: buf, bridges };
}
