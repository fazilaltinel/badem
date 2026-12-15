// Keeps every tile at the right level of detail for the camera, building meshes within a
// per-frame time budget (nearest first) and freeing detail that is not needed.
import * as THREE from "three";
import type { Tier } from "../engine/quality";
import { KIND, STYLE } from "./styles";
import { buildTile, hallPlan, type Level } from "./buildings";
import { loadTile, parseTile, type BuildingRec, type CityIndex, type Terrain } from "./data";
import type { Streets } from "./streets";
import type { TileWorkerMsg, TileWorkerResult } from "./tileWorker";
import { pointIn, type P2 } from "./footprint";

interface Tile {
  key: string;
  cx: number;
  cz: number;
  recs: BuildingRec[] | null;
  mesh: (THREE.Mesh | null | undefined)[]; // per level; null = built but empty
  shown: number;
  dist: number;
  base: number; // the lowest building base: far meshes that arrive after the reveal rise from it
}
const RISE = 0.6; // seconds

/** The workers that build tile meshes, each with its share of the tiles. */
class Builders {
  private workers: Worker[] = [];
  private busy: number[] = [];
  private waiting = new Map<number, (g: THREE.BufferGeometry | null) => void>();
  private next = 0;
  failed = false;
  /** builds waiting at each worker: few once the camera moves (they would wait there out of nearest-first order) */
  depth = 2;

  constructor(n: number, idx: CityIndex, terrain: Terrain, { shops, areas }: Streets) {
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL("./tileWorker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<TileWorkerResult>) => {
        this.busy[i]--;
        const done = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        let g: THREE.BufferGeometry | null = null;
        if (e.data.attrs) {
          g = new THREE.BufferGeometry();
          for (const a of e.data.attrs) g.setAttribute(a.name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
          g.computeBoundingSphere();
        }
        done?.(g);
      };
      w.onerror = () => { this.failed = true; };
      const init: TileWorkerMsg = { type: "init", tile: idx.tile, roads: idx.roads, shops, areas, bazaar: idx.bazaar, terrain: idx.terrain, heights: terrain.data };
      w.postMessage(init);
      this.workers.push(w);
      this.busy.push(0);
    }
  }

  private of(key: string) {
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
    return Math.abs(h) % this.workers.length;
  }

  give(key: string, buf: ArrayBuffer) {
    const m: TileWorkerMsg = { type: "tile", key, buf };
    this.workers[this.of(key)].postMessage(m, [buf]);
  }

  /** Whether the tile's worker can take another build now. */
  free(key: string) { return this.busy[this.of(key)] < this.depth; }

  stop() { for (const w of this.workers) w.terminate(); }

  build(key: string, lv: Level, done: (g: THREE.BufferGeometry | null) => void) {
    const i = this.of(key), id = this.next++;
    this.busy[i]++;
    this.waiting.set(id, done);
    const m: TileWorkerMsg = { type: "build", id, key, lv };
    this.workers[i].postMessage(m);
  }
}

export class TileManager {
  readonly group = new THREE.Group();
  private tiles: Tile[];
  buildingCount = 0;
  loaded = 0;
  stats = { far: 0, lite: 0, full: 0, tris: 0 };
  /** how far tiles are drawn (follows the haze, which grows with camera height) */
  range = 12000;

  private builders: Builders | null = null;
  private building = new Set<string>(); // tile:level at a worker

  /** `workers`: how many to build with (none: here, a little each frame) */
  constructor(private idx: CityIndex, private streets: Streets, private material: THREE.Material, private tier: Tier, private terrain?: Terrain, workers = 0) {
    if (terrain && workers > 0 && typeof Worker !== "undefined") {
      try { this.builders = new Builders(workers, idx, terrain, streets); } catch { this.builders = null; }
    }
    this.tiles = idx.tiles.map((key) => {
      const [i, j] = key.split("_").map(Number);
      return { key, cx: (i + 0.5) * idx.tile, cz: (j + 0.5) * idx.tile, recs: null, mesh: [], shown: -1, dist: Infinity, base: 0 };
    });
  }

  setTier(t: Tier) { this.tier = t; }

  /** Builds here from now on, and frees the workers' memory (on a phone, once the whole city stands). */
  stopWorkers() {
    this.builders?.stop();
    this.builders = null;
    this.building.clear();
  }

  /** Every building record loaded so far (for the minimap). */
  allRecs(): BuildingRec[] { return this.tiles.flatMap((t) => t.recs ?? []); }

  /** Walk only nearby tiles, allowing for buildings that extend beyond their tile. */
  *buildingsNear(x: number, z: number, radius: number) {
    const reach = radius + this.idx.tile;
    for (const t of this.tiles) {
      if (!t.recs || Math.abs(t.cx - x) > reach || Math.abs(t.cz - z) > reach) continue;
      for (const r of t.recs) {
        const start = r.rings[0]?.[0];
        if (start && Math.abs(start[0] - x) < radius + 60 && Math.abs(start[1] - z) < radius + 60) yield r;
      }
    }
  }

  /** Whether (x, y, z) is within a building's walls (between its floor and a little below its roof). */
  insideAt(x: number, y: number, z: number): boolean {
    const T = this.idx.tile;
    for (const t of this.tiles) {
      if (!t.recs || Math.abs(t.cx - x) > T || Math.abs(t.cz - z) > T) continue;
      for (const r of t.recs) {
        // The mapped envelope includes the open colonnade. Use the same level
        // terrace as the mesh so Badem can stand between the pillars.
        if (r.kind === KIND.anitkabir) {
          if (r.style === STYLE.part || !pointIn(x, z, r.rings[0])) continue;
          const h = hallPlan(r, this.streets);
          const u = Math.abs((x - h.cx) * h.dx + (z - h.cz) * h.dz);
          const v = Math.abs((z - h.cz) * h.dx - (x - h.cx) * h.dz);
          if (y < h.floor - 0.05 || (y < h.roof && u < h.L - 7 && v < h.W - 7)) return true;
          continue;
        }
        if (r.style === STYLE.canopy || y <= r.base - 0.5 || y >= r.top - 0.6 || r.top - r.base <= 2) continue; // (canopies are open)
        if (!pointIn(x, z, r.rings[0] as P2[])) continue;
        if (r.rings.slice(1).some((h) => pointIn(x, z, h as P2[]))) continue; // a courtyard
        return true;
      }
    }
    return false;
  }

  /** Height of the roof of the building at (x, z), or -Infinity where there is none (from the footprints). */
  roofAt(x: number, z: number): number {
    let top = -Infinity;
    const T = this.idx.tile;
    for (const t of this.tiles) {
      if (!t.recs || Math.abs(t.cx - x) > T || Math.abs(t.cz - z) > T) continue;
      for (const r of t.recs) {
        if (r.kind === KIND.anitkabir && r.style !== STYLE.part && pointIn(x, z, r.rings[0])) {
          top = Math.max(top, hallPlan(r, this.streets).roof + 5.05);
        } else if (r.top > top && pointIn(x, z, r.rings[0])) top = r.top;
      }
    }
    return top;
  }

  /** Full-detail geometry of a tile for collisions (reuses the visible mesh when it exists). */
  collisionGeometry(key: string): THREE.BufferGeometry | null {
    const t = this.tiles.find((x) => x.key === key);
    if (!t?.recs) return null;
    return t.mesh[2]?.geometry ?? buildTile(t.recs, 2, this.streets);
  }

  /** Downloads all tile records (small), nearest to `near` first. */
  async load(near: THREE.Vector3, onProgress: (f: number) => void) {
    const queue = this.tiles.slice().sort((a, b) => Math.hypot(a.cx - near.x, a.cz - near.z) - Math.hypot(b.cx - near.x, b.cz - near.z));
    const worker = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const buf = await loadTile(this.idx, t.key);
        t.recs = parseTile(buf, t.key, this.idx.tile);
        this.builders?.give(t.key, buf);
        t.base = t.recs.reduce((m, r) => Math.min(m, r.base), Infinity);
        if (!Number.isFinite(t.base)) t.base = 0;
        this.buildingCount += t.recs.length;
        this.loaded++;
        onProgress(this.loaded / this.tiles.length);
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
  }

  get farProgress() {
    return this.tiles.filter((t) => t.mesh[0] !== undefined).length / this.tiles.length;
  }

  /** The share of tiles within r of p that have their buildings (downloaded and built for the far view). */
  readyShare(p: THREE.Vector3, r: number): number {
    const near = this.tiles.filter((t) => Math.hypot(t.cx - p.x, t.cz - p.z) <= r);
    return near.length ? near.filter((t) => t.recs !== null && t.mesh[0] !== undefined).length / near.length : 1;
  }

  /** Whether every tile within r of p has its buildings (downloaded and built for the far view). */
  readyAround(p: THREE.Vector3, r: number): boolean {
    return this.tiles.every((t) => Math.hypot(t.cx - p.x, t.cz - p.z) > r || (t.recs !== null && t.mesh[0] !== undefined));
  }

  /** Where to build first, while the city is filling in (the place the camera is heading for). */
  buildNear: THREE.Vector3 | null = null;
  /** Once the city is on screen, far meshes that arrive rise into place instead of appearing at once. */
  revealed = false;
  private rising: { m: THREE.Mesh; base: number; t: number }[] = [];

  /** While Badem plays, what she touches must match what is drawn: full detail at least this close. */
  minFull = 0;

  private want(d: number): Level {
    if (d < Math.max(this.tier.rFull, this.minFull)) return 2;
    if (d < this.tier.rLite) return 1;
    return 0;
  }

  private last = performance.now();
  /** Far meshes rising from their tile's ground: scaled up about its lowest base, eased. */
  private rise() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.rising.length) return;
    for (const r of this.rising) {
      r.t = Math.min(1, r.t + dt / RISE);
      const s = 1 - (1 - r.t) ** 3;
      r.m.scale.y = Math.max(0.001, s);
      r.m.position.y = r.base * (1 - s);
    }
    this.rising = this.rising.filter((r) => r.t < 1);
  }

  private place(t: Tile, lv: Level, g: THREE.BufferGeometry | null) {
    if (!g) { t.mesh[lv] = null; return; }
    const m = new THREE.Mesh(g, this.material);
    m.castShadow = m.receiveShadow = true;
    m.visible = false;
    this.group.add(m);
    t.mesh[lv] = m;
    if (lv === 0 && this.revealed) { m.scale.y = 0.001; m.position.y = t.base; this.rising.push({ m, base: t.base, t: 0 }); }
  }

  /** `farOnly`: while the city is being set up, only the far meshes (the camera is not in place yet) */
  update(camera: THREE.Camera, farOnly = false) {
    // (before the city shows, its order is fixed: the glide's end outwards, so the workers may queue more)
    if (this.builders) this.builders.depth = this.revealed ? 2 : 24;
    const cp = camera.position;
    // Detail depends on height above the street, even in cities high above sea level.
    const altitude = cp.y - (this.terrain?.height(cp.x, cp.z) ?? 0);
    const dy = Math.max(0, altitude - 40) * 0.8;
    for (const t of this.tiles) t.dist = Math.hypot(t.cx - cp.x, t.cz - cp.z, dy);
    const bn = this.buildNear;
    const key = (t: Tile) => (bn ? Math.hypot(t.cx - bn.x, t.cz - bn.z) : t.dist);
    const order = this.tiles.filter((t) => t.recs).sort((a, b) => key(a) - key(b));
    const t0 = performance.now();
    for (const t of order) {
      const want = farOnly ? 0 : this.want(t.dist);
      // build what is missing: far always (so nothing pops out), then the wanted level
      for (const lv of [0, want] as Level[]) {
        if (t.mesh[lv] !== undefined) continue;
        const b = this.builders && !this.builders.failed ? this.builders : null;
        if (b) {
          const k = `${t.key}:${lv}`;
          if (this.building.has(k) || !b.free(t.key)) continue;
          this.building.add(k);
          b.build(t.key, lv, (g) => { this.building.delete(k); if (t.mesh[lv] === undefined) this.place(t, lv, g); else g?.dispose(); });
          continue;
        }
        if (performance.now() - t0 > this.tier.budgetMs) break;
        this.place(t, lv, buildTile(t.recs!, lv, this.streets));
      }
      // show the best level available up to the wanted one
      let show = -1;
      if (t.dist < this.range) for (let lv = want; lv >= 0; lv--) if (t.mesh[lv] !== undefined) { show = lv; break; }
      if (show !== t.shown) {
        t.mesh.forEach((m, lv) => m && (m.visible = lv === show));
        t.shown = show;
      }
      // free detail well outside its radius
      for (const lv of [1, 2] as Level[]) {
        const r = lv === 2 ? Math.max(this.tier.rFull, this.minFull) : this.tier.rLite;
        const m = t.mesh[lv];
        if (m !== undefined && lv > want && t.dist > r * 1.35 + 150) {
          if (m) { this.group.remove(m); m.geometry.dispose(); }
          t.mesh[lv] = undefined;
        }
      }
    }
    this.rise();
    this.stats.far = this.stats.lite = this.stats.full = this.stats.tris = 0;
    for (const t of this.tiles) {
      if (t.shown === 0) this.stats.far++; else if (t.shown === 1) this.stats.lite++; else if (t.shown === 2) this.stats.full++;
      const m = t.shown >= 0 ? t.mesh[t.shown] : null;
      if (m) this.stats.tris += m.geometry.getAttribute("position").count / 3;
    }
  }
}
