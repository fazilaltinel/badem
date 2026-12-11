// Copernicus GLO-30 is a surface model (it includes roofs and trees). To approximate the bare
// ground we take a local minimum (erosion) and then smooth it.
import { fromUrl } from "geotiff";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { CityConfig } from "../cities/types";
import { demUrl } from "./fetch";
import { unproject, type Projection } from "./geo";

export interface Grid {
  x0: number; z0: number; cell: number; w: number; h: number;
  data: Float32Array; // row-major, row = z
}

export function sample(g: Grid, x: number, z: number): number {
  const fx = Math.min(Math.max((x - g.x0) / g.cell, 0), g.w - 1.001);
  const fz = Math.min(Math.max((z - g.z0) / g.cell, 0), g.h - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const i = iz * g.w + ix, d = g.data;
  return (d[i] * (1 - tx) + d[i + 1] * tx) * (1 - tz) + (d[i + g.w] * (1 - tx) + d[i + g.w + 1] * tx) * tz;
}

interface DemWindow { lat0: number; lon0: number; res: number; w: number; h: number; data: Float32Array }

export async function readDem(city: CityConfig, bbox = city.bbox, tiles = city.demTiles, name = "dem"): Promise<DemWindow[]> {
  const cache = `raw/${city.id}/${name}.json`;
  const [s, w, n, e] = bbox;
  if (existsSync(cache)) {
    const c = JSON.parse(readFileSync(cache, "utf8")) as (Omit<DemWindow, "data"> & { data: number[] })[];
    // (the cache is reused only if it covers the whole extent: otherwise uncovered cells would read as sea level)
    const covers = (lat: number, lon: number) => c.some((d) => lon >= d.lon0 && lon <= d.lon0 + d.w * d.res && lat <= d.lat0 && lat >= d.lat0 - d.h * d.res);
    if ([[s, w], [s, e], [n, w], [n, e]].every(([la, lo]) => covers(la, lo))) {
      console.log("dem: cached");
      return c.map((d) => ({ ...d, data: Float32Array.from(d.data) }));
    }
    console.log("dem: the cache does not cover the extent; reading again");
  }
  const out: DemWindow[] = [];
  for (const t of tiles) {
    const tiff = await fromUrl(demUrl(t));
    const img = await tiff.getImage();
    const [bx0, , , by1] = img.getBoundingBox(); // lon min, lat min, lon max, lat max
    const res = img.getResolution()[0];
    const W = img.getWidth(), H = img.getHeight();
    const m = 0.003;
    const c0 = Math.max(0, Math.floor((w - m - bx0) / res)), c1 = Math.min(W, Math.ceil((e + m - bx0) / res));
    const r0 = Math.max(0, Math.floor((by1 - (n + m)) / res)), r1 = Math.min(H, Math.ceil((by1 - (s - m)) / res));
    if (c1 <= c0 || r1 <= r0) continue;
    const ras = (await img.readRasters({ window: [c0, r0, c1, r1], interleave: true })) as unknown as Float32Array;
    out.push({ lon0: bx0 + c0 * res, lat0: by1 - r0 * res, res, w: c1 - c0, h: r1 - r0, data: Float32Array.from(ras) });
    console.log(`dem ${t}: ${c1 - c0}×${r1 - r0}`);
  }
  writeFileSync(cache, JSON.stringify(out.map((d) => ({ ...d, data: Array.from(d.data, (v) => Math.round(v * 10) / 10) }))));
  return out;
}

export function demAt(wins: DemWindow[], lat: number, lon: number): number {
  for (const d of wins) {
    const fx = (lon - d.lon0) / d.res - 0.5, fy = (d.lat0 - lat) / d.res - 0.5;
    if (fx < 0 || fy < 0 || fx > d.w - 1 || fy > d.h - 1) continue;
    const ix = Math.min(Math.floor(fx), d.w - 2), iy = Math.min(Math.floor(fy), d.h - 2), tx = fx - ix, ty = fy - iy;
    const i = iy * d.w + ix, a = d.data;
    return (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + d.w] * (1 - tx) + a[i + d.w + 1] * tx) * ty;
  }
  return 0;
}

export function filter(g: Grid, r: number, op: "min" | "max" | "mean"): Float32Array {
  const { w, h, data } = g;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const pass = (src: Float32Array, dst: Float32Array, horiz: boolean) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let acc = op === "min" ? Infinity : op === "max" ? -Infinity : 0, n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = horiz ? x + k : x, yy = horiz ? y : y + k;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const v = src[yy * w + xx];
        if (op === "min") acc = Math.min(acc, v); else if (op === "max") acc = Math.max(acc, v); else acc += v;
        n++;
      }
      dst[y * w + x] = op === "mean" ? acc / n : acc;
    }
  };
  pass(data, tmp, true);
  pass(tmp, out, false);
  return out;
}

export async function buildTerrain(city: CityConfig, proj: Projection, box: { x0: number; z0: number; x1: number; z1: number }, cell = 10): Promise<Grid> {
  const wins = await readDem(city);
  const w = Math.ceil((box.x1 - box.x0) / cell) + 1, h = Math.ceil((box.z1 - box.z0) / cell) + 1;
  const g: Grid = { x0: box.x0, z0: box.z0, cell, w, h, data: new Float32Array(w * h) };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [lat, lon] = unproject(proj, box.x0 + i * cell, box.z0 + j * cell);
    g.data[j * w + i] = demAt(wins, lat, lon);
  }
  g.data = filter(g, 4, "min"); // ±40 m erosion removes most roofs
  g.data = filter(g, 3, "mean");
  g.data = filter(g, 3, "mean");
  return g;
}
