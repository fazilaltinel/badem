// Keeps every tile at the right level of detail for the camera, building meshes within a
// per-frame time budget (nearest first) and freeing detail that is not needed.
import * as THREE from "three";
import type { Tier } from "../engine/quality";
import { buildTile, type Level } from "./buildings";
import { loadTile, type BuildingRec, type CityIndex } from "./data";
import type { Streets } from "./streets";
import { pointIn, type P2 } from "./footprint";

interface Tile {
  key: string;
  cx: number;
  cz: number;
  recs: BuildingRec[] | null;
  mesh: (THREE.Mesh | null | undefined)[]; // per level; null = built but empty
  shown: number;
  dist: number;
}

export class TileManager {
  readonly group = new THREE.Group();
  private tiles: Tile[];
  buildingCount = 0;
  loaded = 0;
  stats = { far: 0, lite: 0, full: 0, tris: 0 };
  /** how far tiles are drawn (follows the haze, which grows with camera height) */
  range = 12000;

  constructor(private idx: CityIndex, private streets: Streets, private material: THREE.Material, private tier: Tier) {
    this.tiles = idx.tiles.map((key) => {
      const [i, j] = key.split("_").map(Number);
      return { key, cx: (i + 0.5) * idx.tile, cz: (j + 0.5) * idx.tile, recs: null, mesh: [], shown: -1, dist: Infinity };
    });
  }

  setTier(t: Tier) { this.tier = t; }

  /** Every building record loaded so far (for the minimap). */
  allRecs(): BuildingRec[] { return this.tiles.flatMap((t) => t.recs ?? []); }

  /** Whether (x, y, z) is within a building's walls (between its floor and a little below its roof). */
  insideAt(x: number, y: number, z: number): boolean {
    const T = this.idx.tile;
    for (const t of this.tiles) {
      if (!t.recs || Math.abs(t.cx - x) > T || Math.abs(t.cz - z) > T) continue;
      for (const r of t.recs) {
        if (r.style === 6 || y <= r.base - 0.5 || y >= r.top - 0.6 || r.top - r.base <= 2) continue; // (canopies are open)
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
      for (const r of t.recs) if (r.top > top && pointIn(x, z, r.rings[0] as P2[])) top = r.top;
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
        t.recs = await loadTile(this.idx, t.key);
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

  /** While Badem plays, what she touches must match what is drawn: full detail at least this close. */
  minFull = 0;

  private want(d: number): Level {
    if (d < Math.max(this.tier.rFull, this.minFull)) return 2;
    if (d < this.tier.rLite) return 1;
    return 0;
  }

  update(camera: THREE.Camera) {
    const cp = camera.position;
    for (const t of this.tiles) t.dist = Math.hypot(t.cx - cp.x, t.cz - cp.z, Math.max(0, cp.y - 40) * 0.8);
    const order = this.tiles.filter((t) => t.recs).sort((a, b) => a.dist - b.dist);
    const t0 = performance.now();
    for (const t of order) {
      const want = this.want(t.dist);
      // build what is missing: far always (so nothing pops out), then the wanted level
      for (const lv of [0, want] as Level[]) {
        if (t.mesh[lv] !== undefined) continue;
        if (performance.now() - t0 > this.tier.budgetMs) break;
        const g = buildTile(t.recs!, lv, this.streets);
        if (g) {
          const m = new THREE.Mesh(g, this.material);
          m.castShadow = m.receiveShadow = true;
          m.visible = false;
          this.group.add(m);
          t.mesh[lv] = m;
        } else t.mesh[lv] = null;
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
    this.stats.far = this.stats.lite = this.stats.full = this.stats.tris = 0;
    for (const t of this.tiles) {
      if (t.shown === 0) this.stats.far++; else if (t.shown === 1) this.stats.lite++; else if (t.shown === 2) this.stats.full++;
      const m = t.shown >= 0 ? t.mesh[t.shown] : null;
      if (m) this.stats.tris += m.geometry.getAttribute("position").count / 3;
    }
  }
}
