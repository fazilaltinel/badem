// Rapier world for Badem: a ball character controller against streamed static colliders.
//   terrain   2 m trimesh patches per 250 m tile; water cells are sunk to the sea bed
//   buildings the tile's full-detail mesh as a trimesh (walls, roofs, awnings, cumbas…)
//   static    bridges, quay walls, aqueduct and city walls (once)
import type * as R from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { Excavation } from "../world/excavation";
import type { Terrain } from "../world/data";
import type { Mover } from "../life/mover";
import { STREET_PATCH as PATCH, type Pavements } from "../world/pavements";

type RAPIER = typeof R;
const CELL = 2, SEA_BED = -4;

export interface Hit { toi: number; point: THREE.Vector3; normal: THREE.Vector3 }

export class Physics {
  private world: R.World;
  private cc: R.KinematicCharacterController;
  readonly body: R.Collider;
  private patches = new Map<string, R.Collider>();
  private buildings = new Map<string, R.Collider | null>();
  private queue: string[] = [];
  private roadTris = new Map<string, Float32Array>(); // road ribbon triangles bucketed by terrain patch
  private moverColliders = new Map<number, R.Collider[]>(); // mover id → its boxes
  private colliderMover = new Map<number, Mover>();          // collider handle → mover

  private constructor(private R: RAPIER, private terrain: Terrain, private isLand: (x: number, z: number) => boolean,
    private tileGeometry: (key: string) => THREE.BufferGeometry | null, private tileSize: number, readonly radius: number,
    private pavement: Pavements["collision"], private cuts?: Excavation) {
    this.world = new R.World({ x: 0, y: 0, z: 0 });
    this.cc = this.world.createCharacterController(0.015);
    this.cc.setUp({ x: 0, y: 1, z: 0 });
    this.cc.enableAutostep(0.22, 0.12, false);
    this.cc.enableSnapToGround(0.18);
    this.cc.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
    this.cc.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    this.cc.setSlideEnabled(true);
    this.body = this.world.createCollider(R.ColliderDesc.ball(radius)); // a free collider: moved by hand
  }

  static async create(terrain: Terrain, isLand: (x: number, z: number) => boolean, tileGeometry: (key: string) => THREE.BufferGeometry | null,
    tileSize: number, roads: THREE.BufferGeometry, statics: THREE.BufferGeometry[], radius: number, pavement: Pavements["collision"], cuts?: Excavation): Promise<Physics> {
    const R = await import("@dimforge/rapier3d-compat");
    await R.init();
    const p = new Physics(R, terrain, isLand, tileGeometry, tileSize, radius, pavement, cuts);
    for (const g of statics) p.addStatic(g);
    // streets are drawn a little above the terrain: walk on them, not under them
    // (counted first, then copied into one compact array per patch)
    const a = roads.getAttribute("position").array;
    const patchOf = (i: number) => `t${Math.floor((a[i] + a[i + 3] + a[i + 6]) / 3 / PATCH)}_${Math.floor((a[i + 2] + a[i + 5] + a[i + 8]) / 3 / PATCH)}`;
    const count = new Map<string, number>();
    for (let i = 0; i < a.length; i += 9) { const k = patchOf(i); count.set(k, (count.get(k) ?? 0) + 9); }
    const fill = new Map<string, number>();
    for (const [k, n] of count) { p.roadTris.set(k, new Float32Array(n)); fill.set(k, 0); }
    for (let i = 0; i < a.length; i += 9) {
      const k = patchOf(i), at = fill.get(k)!;
      p.roadTris.get(k)!.set(a.subarray(i, i + 9), at);
      fill.set(k, at + 9);
    }
    // (the whole city's street ribbons are in the patches now: the mesh they came from is not needed again)
    roads.deleteAttribute("position");
    return p;
  }

  private statics = new Set<THREE.BufferGeometry>();
  /** A static piece, once (also one that arrives after the world exists: a landmark model loaded later). */
  addStatic(g: THREE.BufferGeometry) {
    if (this.statics.has(g)) return;
    this.statics.add(g);
    this.addTrimesh(g);
  }

  private addTrimesh(g: THREE.BufferGeometry): R.Collider | null {
    const pos = g.getAttribute("position").array as Float32Array;
    const n = pos.length / 3;
    if (n < 3) return null;
    const idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    const desc = this.R.ColliderDesc.trimesh(new Float32Array(pos), idx);
    return desc ? this.world.createCollider(desc) : null;
  }

  private terrainPatch(px: number, pz: number): R.Collider | null {
    const n = PATCH / CELL + 1;
    const v = new Float32Array(n * n * 3);
    const x0 = px * PATCH, z0 = pz * PATCH;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL, k = (j * n + i) * 3;
      v[k] = x; v[k + 1] = this.isLand(x, z) ? this.terrain.height(x, z) : SEA_BED; v[k + 2] = z;
    }
    const idx = new Uint32Array((n - 1) * (n - 1) * 6);
    let p = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.set([a, c, b, b, c, d], p);
      p += 6;
    }
    // append the street ribbons of this patch
    const road = this.roadTris.get(`t${px}_${pz}`) ?? new Float32Array(0);
    const nv = n * n;
    const walk = this.pavement(px, pz);
    const clipped = this.cuts?.clip(v, idx, n, CELL);
    const kept = clipped?.kept ?? idx;
    const verts = new Float32Array(v.length + road.length + walk.length + (clipped?.extra.length ?? 0));
    verts.set(v); verts.set(road, v.length); verts.set(walk, v.length + road.length);
    if (clipped) verts.set(clipped.extra, v.length + road.length + walk.length);
    const all = new Uint32Array(kept.length + verts.length/3 - nv);
    all.set(kept);
    for (let i = 0; i < verts.length/3 - nv; i++) all[kept.length + i] = nv + i;
    const desc = this.R.ColliderDesc.trimesh(verts, all);
    return desc ? this.world.createCollider(desc) : null;
  }

  /** Make sure colliders exist around (x, z). `now` builds everything at once (spawning), otherwise a few per call. */
  ensureAround(x: number, z: number, now = false) {
    const want: string[] = [];
    const r = 1;
    const px = Math.floor(x / PATCH), pz = Math.floor(z / PATCH);
    for (let j = pz - r; j <= pz + r; j++) for (let i = px - r; i <= px + r; i++) want.push(`t${i}_${j}`);
    const tx = Math.floor(x / this.tileSize), tz = Math.floor(z / this.tileSize);
    const tr = Math.ceil(160 / this.tileSize);
    for (let j = tz - tr; j <= tz + tr; j++) for (let i = tx - tr; i <= tx + tr; i++) want.push(`b${i}_${j}`);
    for (const k of want) if (!this.patches.has(k) && !this.buildings.has(k) && !this.queue.includes(k)) this.queue.push(k);
    // nearest first
    const d = (k: string) => {
      const [i, j] = k.slice(1).split("_").map(Number);
      const s = k[0] === "t" ? PATCH : this.tileSize;
      return Math.hypot((i + 0.5) * s - x, (j + 0.5) * s - z);
    };
    this.queue.sort((a, b) => d(a) - d(b));
    const t0 = performance.now();
    let added = false;
    while (this.queue.length && (now || performance.now() - t0 < 4)) {
      added = true;
      const k = this.queue.shift()!;
      const [i, j] = k.slice(1).split("_").map(Number);
      if (k[0] === "t") { const c = this.terrainPatch(i, j); if (c) this.patches.set(k, c); }
      else {
        const g = this.tileGeometry(`${i}_${j}`);
        this.buildings.set(k, g ? this.addTrimesh(g) : null);
      }
    }
    if (added) this.world.step(); // new colliders become visible to queries after a step
    // drop colliders that are far away
    for (const [k, c] of [...this.patches, ...this.buildings]) {
      if (d(k) > 700) {
        if (c) this.world.removeCollider(c, false);
        this.patches.delete(k); this.buildings.delete(k);
      }
    }
  }

  /** Collision boxes for movers (ferries, trams, cars) within `radius` of `near`, posed where they are now. */
  syncMovers(movers: Mover[], near: THREE.Vector3, radius: number) {
    const keep = new Set<number>();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const mv of movers) {
      if (mv.position.distanceToSquared(near) > radius * radius) continue;
      keep.add(mv.id);
      let cs = this.moverColliders.get(mv.id);
      if (!cs) {
        cs = mv.boxes.map((b) => this.world.createCollider(this.R.ColliderDesc.cuboid(...b.half)));
        this.moverColliders.set(mv.id, cs);
        for (const c of cs) this.colliderMover.set(c.handle, mv);
      }
      mv.boxes.forEach((b, i) => {
        m.copy(mv.matrix).multiply(new THREE.Matrix4().makeTranslation(...b.at));
        m.decompose(p, q, sc);
        cs![i].setTranslation({ x: p.x, y: p.y, z: p.z });
        cs![i].setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      });
    }
    for (const [id, cs] of this.moverColliders) {
      if (keep.has(id)) continue;
      for (const c of cs) { this.colliderMover.delete(c.handle); this.world.removeCollider(c, false); }
      this.moverColliders.delete(id);
    }
  }

  /** The mover Badem is standing on, if any. */
  standingOn(pos: THREE.Vector3): Mover | null {
    const hit = this.world.castRay(new this.R.Ray(pos, { x: 0, y: -1, z: 0 }), this.radius + 0.35, true, undefined, undefined, this.body);
    return hit ? this.colliderMover.get(hit.collider.handle) ?? null : null;
  }

  get position(): THREE.Vector3 {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  teleport(p: THREE.Vector3) {
    this.body.setTranslation({ x: p.x, y: p.y, z: p.z });
    this.world.step();
  }

  /** Moves the character by `delta`, sliding along obstacles. Returns whether it is grounded. */
  move(delta: THREE.Vector3): { grounded: boolean; moved: THREE.Vector3 } {
    this.cc.computeColliderMovement(this.body, { x: delta.x, y: delta.y, z: delta.z });
    const m = this.cc.computedMovement();
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    this.world.step();
    return { grounded: this.cc.computedGrounded(), moved: new THREE.Vector3(m.x, m.y, m.z) };
  }

  /** How far a ball of radius r can travel from `from` along unit `dir` (up to max) before touching anything. */
  sweep(from: THREE.Vector3, dir: THREE.Vector3, max: number, r: number): number {
    const ball = (this.sweepBall ??= new this.R.Ball(r));
    ball.radius = r;
    const hit = this.world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, dir, ball, 0, max, false, undefined, undefined, this.body);
    return hit ? hit.time_of_impact : max;
  }
  private sweepBall?: R.Ball;

  /** A spot near `at` with room for a cat (no wall within ~0.45 m), searched in rings up to 10 m out. */
  /** null when there is nowhere to stand within reach (only water, or only the inside of buildings). */
  openSpot(at: THREE.Vector3, inside: (x: number, y: number, z: number) => boolean = () => false, reach = 10): THREE.Vector3 | null {
    const room = new this.R.Ball(0.42), rot = { x: 0, y: 0, z: 0, w: 1 }, down = new THREE.Vector3(0, -1, 0);
    const step = reach > 12 ? 2 : 1;
    for (let ring = 0; ring <= reach; ring += step) {
      const n = ring === 0 ? 1 : Math.max(10, Math.round(ring * 3));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + ring * 0.7;
        const fx = at.x + Math.cos(a) * ring, fz = at.z + Math.sin(a) * ring;
        // An oblique map tap can hit the road just inside a tunnel mouth.
        // Honour that floor first, then search the surrounding surface as usual.
        const ground = this.terrain.height(fx, fz);
        const top = ring === 0 && at.y < ground - 2.5 ? at.y + 2.5 : Math.max(at.y, ground) + 2.5;
        const hit = this.ray(new THREE.Vector3(fx, top, fz), down, 12 + top - at.y);
        if (!hit || hit.normal.y < 0.6 || hit.point.y < 1.2) continue; // (not the sea bed: she stays out of the water)
        if (inside(hit.point.x, hit.point.y, hit.point.z)) continue; // within a building's walls
        const c = hit.point.clone().setY(hit.point.y + 0.5);
        if (!this.world.intersectionWithShape(c, rot, room, undefined, undefined, this.body)) return hit.point;
      }
    }
    return null;
  }

  ray(from: THREE.Vector3, dir: THREE.Vector3, max: number): Hit | null {
    const hit = this.world.castRayAndGetNormal(new this.R.Ray(from, dir), max, true, undefined, undefined, this.body);
    if (!hit) return null;
    return { toi: hit.timeOfImpact, point: from.clone().addScaledVector(dir, hit.timeOfImpact), normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z) };
  }
}
