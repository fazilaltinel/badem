// Builds tile meshes off the page's thread, so the city fills in without stalling the camera. It keeps each
// tile's file (compact) and reads the buildings from it for every build, and hands back the vertex data
// without copying it.
import { setBazaar } from "./bazaar";
import { buildTile, type Level } from "./buildings";
import { parseTile, terrainOf, type CityIndex } from "./data";
import { Streets } from "./streets";

export interface TileWorkerInit {
  type: "init";
  tile: number;
  roads: CityIndex["roads"];
  shops: Streets["shops"];
  areas: Streets["areas"];
  bazaar: CityIndex["bazaar"];
  terrain: CityIndex["terrain"];
  heights: Float32Array;
}
export type TileWorkerMsg = TileWorkerInit
  | { type: "tile"; key: string; buf: ArrayBuffer }
  | { type: "build"; id: number; key: string; lv: Level };
export interface TileAttr { name: string; array: Float32Array | Uint16Array; itemSize: number; normalized: boolean }
export interface TileWorkerResult { id: number; attrs: TileAttr[] | null }

let tileSize = 100;
let streets: Streets | null = null;
const files = new Map<string, ArrayBuffer>();

self.onmessage = (e: MessageEvent<TileWorkerMsg>) => {
  const m = e.data;
  if (m.type === "init") {
    tileSize = m.tile;
    const idx = { roads: m.roads, bazaar: m.bazaar, terrain: m.terrain } as CityIndex;
    setBazaar(idx);
    const t = terrainOf(m.terrain, m.heights);
    streets = new Streets(idx, (x, z) => t.height(x, z), m.shops, m.areas);
  } else if (m.type === "tile") files.set(m.key, m.buf);
  else {
    const buf = files.get(m.key);
    const g = buf && streets ? buildTile(parseTile(buf, m.key, tileSize), m.lv, streets) : null;
    const attrs: TileAttr[] | null = g ? Object.entries(g.attributes).map(([name, a]) => {
      const b = a as unknown as { array: Float32Array | Uint16Array; itemSize: number; normalized: boolean };
      return { name, array: b.array, itemSize: b.itemSize, normalized: b.normalized };
    }) : null;
    const res: TileWorkerResult = { id: m.id, attrs };
    (self as unknown as Worker).postMessage(res, attrs ? attrs.map((a) => a.array.buffer) : []);
  }
};
