// Loads what pipeline/build.ts writes to public/data/<city>/.
import { stepsAlong } from "./sections";
export interface HotspotData {
  id: string;
  name: { tr: string; en: string };
  at?: { tr: string; en: string };
  note?: { tr: string; en: string };
  calm?: number;
  pos: [number, number];
  dist: number;
  pitch: number;
  heading: number;
}

// Surface road indices and the intervening one-way centreline in decimetres.
/** `open`: how many of the last centreline points lie in an open cut beyond the roof's end */
export interface Underpass { from: number; to: number; lanes: number; p: number[]; open?: number }

export interface CityIndex {
  city: string;
  proj: { lat: number; lon: number; kx: number; kz: number };
  name: { tr: string; en: string };
  box: { x0: number; z0: number; x1: number; z1: number };
  /** where the soundscape changes (metres): bazaar, busy, park, hill, solemn, cafe */
  soundZones?: { k: string; x: number; z: number; r: number }[];
  /** areas cut out of the detailed city (decimetre rings): the far city draws them */
  cut?: number[][];
  tile: number;
  tiles: string[];
  terrain: { x0: number; z0: number; cell: number; w: number; h: number };
  ground: { w: number; h: number; res: number };
  coast: number[][];
  /** k: 1 on a hero street whose right-hand lane is for parking; h: 1 on any hero street */
  roads: { c: number; w: number; b: number; l: number; o?: number; n?: number; k?: number; h?: number; y?: number[]; q?: number[]; f?: number; ra?: [number, number, number]; p: number[]; section?: string }[];
  crossings?: number[][];
  roundabouts?: number[]; // road indices
  signals?: { x: number; z: number; roads: number[]; dir: number }[]; // dm, direction along the way
  signalCrossings?: number[]; // indices into crossings, as are refuges and unpainted
  refuges?: number[];
  unpainted?: number[];
  /** Passenger platform points, x and z in decimetres. */
  busStops?: number[][];
  /** tunnel mouths: x, z (dm), direction into the tunnel ×100, width (dm) */
  underpasses?: Underpass[];
  portals?: number[][];
  /** Grand Bazaar: its inner streets (dm polylines), for the vaults */
  bazaar?: { streets: number[][] };
  /** ponds and pools (outer ring, dm); swans: one with swans on it (Kuğulu Park) */
  ponds?: { p: number[]; swans?: 1 }[];
  /** street plate posts: position (dm), district, and a plate per street (name, its direction ×100) */
  signs?: { x: number; z: number; d: string; m?: string; p: { n: string; dx: number; dz: number }[] }[];
  /** hero streets (src/world/hero.ts): centreline (dm, the way traffic runs), width (dm), the walls fronting
   *  it (ax, az, bx, bz in dm, side: + right of travel, base height in dm) and direction plate posts */
  heroes?: { id: string; park: number; flags: number; w: number; p: number[]; fronts: number[]; posts: { x: number; z: number; dx: number; dz: number; side: number; g?: number; plates: [string, "up" | "left" | "right", "blue"?][] }[]; stations?: { x: number; z: number; dx: number; dz: number; side: number; look: "red" | "blue" }[] }[];
  /** parks drawn closer to the real thing (src/world/parks.ts); positions in dm, yaw ×100 */
  /** landmark models placed on the map (metres; yaw: three.js rotation about y; y: the ground they stand on) */
  landmarks?: { file: string; x: number; z: number; y: number; yaw: number }[];
  parks?: { id: string; ring: number[]; plaza: number; rows?: { set: string; fronts: number[]; line?: number[] }[]; beds?: number[][]; monument?: { kind: "almanCesmesi"; x: number; z: number }; pond?: { fence: "picket" | "hoop"; jets: "centre" | "ring"; houses?: boolean }; lamps?: "double" | "single"; paving?: "hippodrome" | "hacibayram"; posts?: { x: number; z: number; bearing: number; style?: "brown"; plates: [string, "up" | "left" | "right", string?][] }[]; monuments?: { kind: "cistern" | "waterTower" | "atm" | "booth" | "palace" | "tramStop" | "republic" | "tunel" | "gsGate" | "akm" | "flagpole" | "stAntoine" | "cicekPasaji" | "taksimMosque" | "galataSquare" | "flagLine" | "geziTerrace" | "maksem"; x: number; z: number; bearing: number; name?: string; line?: number[] }[]; tramLamps?: number[][]; kiosks: { x: number; z: number; yaw: number }[]; taxi?: { x: number; z: number; cars: number[] }; statue?: { x: number; z: number; bearing: number; name: string; lines: string[] } }[];
  plate?: { bg: string; fg: string; band: string; bandFg: string; oneLine?: boolean; post?: string };
  trees: number[];
  /** Low planting beneath park trees, x and z in decimetres. */
  shrubs?: number[];
  ferries: { name: string; p: number[] }[];
  outer?: {
    x0: number; z0: number; cell: number; w: number; h: number;
    bridges?: { name: string; kind: "suspension" | "hybrid" | "girder"; p: number[]; hw: number; towers: [number, number] | null; towerH: number }[];
  };
  piers: number[];
  features: { t: "aqueduct" | "wall" | "obelisk" | "column"; h: number; p: number[]; name?: string; a?: number }[];
  hotspots: HotspotData[];
}

export interface Terrain {
  x0: number; z0: number; cell: number; w: number; h: number;
  data: Float32Array;
  height(x: number, z: number): number;
}

export const dataUrl = (city: string, file: string) => `${import.meta.env.BASE_URL}data/${city}/${file}`;

export async function loadIndex(city: string): Promise<CityIndex> {
  const r = await fetch(dataUrl(city, "index.json"));
  if (!r.ok) throw new Error(`index.json: HTTP ${r.status}`);
  const idx: CityIndex = await r.json();
  // A street whose stored section does not match its steps keeps the default widths, rather than the city
  // failing to load.
  for (const road of idx.roads) {
    if (!road.section) continue;
    let steps = 1;
    for (let i = 2; i < road.p.length; i += 2) steps += stepsAlong(Math.hypot(road.p[i] / 10 - road.p[i - 2] / 10, road.p[i + 1] / 10 - road.p[i - 1] / 10));
    if (atob(road.section).length !== steps * 4) { console.warn("Street section length mismatch, default widths used"); delete road.section; }
  }
  return idx;
}

export async function loadTerrain(idx: CityIndex): Promise<Terrain> {
  const buf = await (await fetch(dataUrl(idx.city, "terrain.bin"))).arrayBuffer();
  const q = new Int16Array(buf);
  const data = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) data[i] = q[i] / 10;
  return terrainOf(idx.terrain, data);
}

/** The terrain from its grid of heights. */
export function terrainOf(grid: { x0: number; z0: number; cell: number; w: number; h: number }, data: Float32Array): Terrain {
  const { x0, z0, cell, w, h } = grid;
  return {
    x0, z0, cell, w, h, data,
    // Interpolates on the same two triangles per cell as the rendered terrain mesh (diagonal from
    // the cell's north-east to its south-west corner), so anything placed with this sits exactly on it.
    height(x, z) {
      const fx = Math.min(Math.max((x - x0) / cell, 0), w - 1.001);
      const fz = Math.min(Math.max((z - z0) / cell, 0), h - 1.001);
      const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
      const i = iz * w + ix;
      const a = data[i], b = data[i + 1], c = data[i + w], d = data[i + w + 1];
      return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
    },
  };
}

export interface BuildingRec {
  style: number; floors: number; seed: number; base: number; top: number;
  roof: number; roofH: number; kind: number;
  rings: [number, number][][];
}

export async function loadTile(idx: CityIndex, key: string): Promise<ArrayBuffer> {
  return (await fetch(dataUrl(idx.city, `tiles/${key}.bin`))).arrayBuffer();
}

/** A tile's buildings from its file. */
export function parseTile(buf: ArrayBuffer, key: string, tileSize: number): BuildingRec[] {
  const a = new Int16Array(buf);
  const [ti, tj] = key.split("_").map(Number);
  const ox = ti * tileSize, oz = tj * tileSize;
  const out: BuildingRec[] = [];
  let p = 0;
  const n = a[p++];
  for (let k = 0; k < n; k++) {
    const style = a[p++], floors = a[p++], seed = a[p++], base = a[p++] / 10, top = a[p++] / 10;
    const roof = a[p++], roofH = a[p++] / 10, kind = a[p++], nr = a[p++];
    const rings: [number, number][][] = [];
    for (let r = 0; r < nr; r++) {
      const m = a[p++];
      const ring: [number, number][] = [];
      for (let i = 0; i < m; i++) { ring.push([ox + a[p] / 10, oz + a[p + 1] / 10]); p += 2; }
      rings.push(ring);
    }
    out.push({ style, floors, seed, base, top, roof, roofH, kind, rings });
  }
  return out;
}
