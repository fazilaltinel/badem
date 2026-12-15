// People: pedestrians on footways, squares and sidewalks (they stop to look at Badem), simit sellers with
// their red carts at the busy spots, and the fishermen who line the Galata Bridge with their rods.
import * as THREE from "three";
import type { RoadProfile } from "../world/ground";
import type { HotspotData } from "../world/data";
import type { Furniture } from "../world/furniture";
import { Residents } from "./residents";
import { Builder, rand } from "../world/geom";
import { CYL, place } from "../world/shapes";
import type { Tier } from "../engine/quality";
import type { Crossings } from "./crossings";
import { Figures, STRIDE } from "./figures";
import type { Walk, WalkSpace } from "./walks";
import { Path, rnd } from "./path";

const C = (h: string) => new THREE.Color(h);
/** walkers within this of the camera keep out of each other's way (beyond, nobody would see) */
const NEAR = 70;
const ROAD = { main: 0, street: 1, ped: 3, steps: 4 };
interface Pet { x: number; z: number; yaw: number; cx: number; cy: number; cz: number; cyaw: number; ph: number; t: number; wait: number; bend: number; stroke: number; side0: number }
interface Walker {
  chat?: { delay: number; period: number }; gesture?: number; carrying?: boolean;
  bridge?: boolean; home?: number; fishing?: boolean; x?: number; z?: number; hx?: number; hz?: number; dodge?: number; stuck?: number; kerb?: number; noticed?: boolean; pet?: Pet; sideBack?: number; path: Path; s: number; s0: number; s1: number; dir: 1 | -1; speed: number; side: number; pause: number; phase: number; still: boolean; yaw: number; looking: number }

const HAND = new THREE.Vector3(0.22, 0, 0.56);

// Reserve standing room during population, including where several paths meet.
class Spacing {
  private cells = new Map<number, THREE.Vector3[]>();

  free(p: THREE.Vector3) {
    const key = Math.floor(p.x)*65536 + Math.floor(p.z);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = this.cells.get(key + i*65536 + j);
      if (list) for (const other of list) if (other.distanceToSquared(p) < 0.76**2) return false;
    }
    return true;
  }

  add(p: THREE.Vector3) {
    const key = Math.floor(p.x)*65536 + Math.floor(p.z);
    let list = this.cells.get(key);
    if (!list) this.cells.set(key, list = []);
    list.push(p.clone());
  }
}

/** Something on the ground walkers step round, and nudge aside if they cannot. */
export interface Obstacle { x: number; y: number; z: number; r: number; nudge(dx: number, dz: number): void }

export class People {
  readonly group = new THREE.Group();
  /** where the Galata Bridge fishermen stand (and which way the water is) */
  readonly fishermen: { pos: THREE.Vector3; out: THREE.Vector3 }[] = [];
  /** simit carts */
  readonly carts: THREE.Vector3[] = [];
  private walkers: Walker[] = [];
  readonly figures: Figures;
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();
  private frame = 0;
  private time = 0;
  private residents?: Residents;
  /** the people stroking Badem: whether they are at it, where the hand and the head are */
  readonly petters: { stroking: boolean; hand: THREE.Vector3; head: THREE.Vector3 }[] = [];
  /** how Badem is (set by the game each frame): where a hand strokes her depends on it */
  catPose: "sit" | "lie" | "stand" = "sit";
  private petting: Walker[] = [];

  constructor(profiles: RoadProfile[], hotspots: HotspotData[], piers: number[], material: THREE.Material, count: number, tier: Tier, private space: WalkSpace, occupied: (x: number, z: number, r: number) => boolean = () => false, private ground?: (x: number, z: number) => number, private crossings?: Crossings, private furniture?: Furniture) {
    if (furniture) this.residents = new Residents(furniture, space, ground);
    const r = rnd(1001);
    const runs = space.takeRoutes();
    const usable = profiles.filter(p => p.c === ROAD.ped && p.total > 12);
    const paths = usable.map(p => Path.fromProfile(p));
    // busier near the sights and the piers
    const busy: [number, number][] = hotspots.slice(1).map((h) => h.pos);
    for (let i = 0; i < piers.length; i += 2) busy.push([piers[i] / 10, piers[i + 1] / 10]);
    const weight = runs.map(({ prof, path, start, length, side }) => {
      path.sample(start + length / 2, this.p);
      const near = Math.min(...busy.map(([bx, bz]) => Math.hypot(bx - this.p.x, bz - this.p.z)));
      if (prof.hero) return length * 8;
      // A wide pedestrian avenue beside the tracks has room for crowds
      // on both sides. Keep its footfall when the centre is reserved.
      if (side && prof.c === ROAD.ped && prof.hw > 4) return length * 2 * prof.hw * (1 + 3 * Math.exp(-near / 230));
      return length * (side ? 0.5 : prof.c === ROAD.ped ? 2.5 : 1) * (1 + 14 * Math.exp(-near / 230));
    });
    let total = 0;
    const sums = weight.map(w => total += w);
    const pick = () => {
      const x = r() * total;
      let lo = 0, hi = sums.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (sums[m] <= x) lo = m + 1; else hi = m; }
      return runs[lo];
    };
    const spacing = new Spacing();
    for (let i = 0; i < count && runs.length; i++) {
      const { path, prof, start, length, side: home } = pick();
      const span = Math.min(length, 40 + r() * 120);
      const s0 = start + r() * (length - span);
      const spread = home && prof.c === ROAD.ped ? Math.max(0.6, prof.hw - 3.5) : home ? 0.6 : prof.hw * 1.4;
      const side = home + (r() - 0.5) * (prof.hero ? 1.2 : spread);
      const kerb = prof.hero ? prof.hw + 0.4 : prof.c === ROAD.ped ? 2 : Math.abs(home) - 0.45;
      const carrying = !prof.bridge && !!home && !!(prof.hero || prof.c === ROAD.ped || prof.c <= 1) && rand(i, 23) < 0.065;
      const w: Walker = { path, home, carrying, bridge: prof.bridge, s0, s1: s0 + span, s: s0 + r() * span,
        dir: r() < 0.5 ? 1 : -1, speed: 1.0 + r() * 0.5, side, pause: 0, phase: r() * 10, still: false,
        yaw: 0, looking: 0, ...(home ? { kerb } : {}) };
      for (let attempt = 0; attempt < 4; attempt++) {
        if (attempt) w.s = s0 + rand(i, attempt) * span;
        path.sample(w.s, this.p, this.d);
        this.p.x -= this.d.z * side;
        this.p.z += this.d.x * side;
        if (!spacing.free(this.p) || occupied(this.p.x, this.p.z, 0.32)) continue;
        if (!space.clear(this.p.x, this.p.y, this.p.z, prof.bridge)) continue;
        spacing.add(this.p);
        this.walkers.push(w);
        break;
      }
    }
    if (runs.length) this.addGroups(pick, Math.round(count / 11), r, spacing);
    this.addFishermen(usable, profiles, hotspots, r);
    // simit carts at the sights (not the solemn ones, and never within their grounds) and the piers
    const calm = hotspots.filter((h) => h.calm);
    const quiet = (x: number, z: number) => calm.some((h) => Math.hypot(h.pos[0] - x, h.pos[1] - z) < h.calm!);
    const vendors: [number, number][] = hotspots.filter((h) => h.at && !h.calm).map((h) => h.pos);
    for (let i = 0; i < piers.length; i += 2) vendors.push([piers[i] / 10, piers[i + 1] / 10]);
    this.addSimitSellers(usable, paths, profiles, vendors.filter(([x, z]) => !quiet(x, z)), material, r, quiet, occupied);

    this.figures = new Figures(this.group, tier);
  }

  /**
   * Badem asks to be stroked at (cx, cy, cz): the nearest free walker who can see her comes over, crouches,
   * strokes her a few seconds and walks on (a second one may come from another side). False if nobody can.
   */
  pet(cx: number, cy: number, cz: number, catYaw = 0): boolean {
    if (this.petting.length >= 2) return false;
    let best = -1, bd = 2.8 * 2.8;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (w.still || w.pet || w.carrying || w.x === undefined) continue;
      const dx = cx - w.x, dz = cz - w.z!, d2 = dx * dx + dz * dz;
      if (d2 > bd || d2 < 0.16) continue;
      // (it sees her: she is not behind it, unless it is already looking at her)
      w.path.sample(w.s, this.p, this.d);
      if (w.looking <= 0 && dx * this.d.x * w.dir + dz * this.d.z * w.dir < -0.3 * Math.sqrt(d2)) continue;
      if (Math.abs(this.p.y - cy) > 0.9) continue;
      best = i; bd = d2;
    }
    if (best < 0) return false;
    const w = this.walkers[best];
    // kneel at her side, facing across her (never before her face, where the arm would go through her head):
    // the side the walker is on first, the other if that is taken, else from behind
    const fx = Math.sin(catYaw), fz = Math.cos(catYaw);
    const onRight = (w.x! - cx) * fz - (w.z! - cz) * fx > 0; // (right of her = (fz, -fx))
    const sides = onRight ? [catYaw - Math.PI / 2, catYaw + Math.PI / 2] : [catYaw + Math.PI / 2, catYaw - Math.PI / 2];
    for (const yaw of [...sides, sides[0] + 0.35, sides[1] - 0.35, catYaw]) {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      // stand where the hand reaches her: the hand is HAND ahead-and-right of the feet
      const x = cx - (HAND.x * c + HAND.z * sn), z = cz - (-HAND.x * sn + HAND.z * c);
      if (!this.space.clear(x, cy, z, w.bridge) || !this.space.clear((x + w.x!) / 2, cy, (z + w.z!) / 2, w.bridge)) continue;
      if (this.petting.some((o) => Math.hypot(o.pet!.x - x, o.pet!.z - z) < 0.7)) continue;
      if (w.dodge) { w.side += w.dodge; w.dodge = 0; } // (where it was stepping aside is where it starts from)
      w.pet = { x, z, yaw, cx, cy, cz, cyaw: catYaw, ph: 0, t: 3.5 + Math.random() * 2.5, wait: 0, bend: 0, stroke: 0, side0: w.side };
      this.petting.push(w);
      return true;
    }
    return false;
  }

  /** One petter's step: over to her, down, stroking, up, and on its way. */
  private petStep(w: Walker, i: number, dt: number, badem: THREE.Vector3 | null) {
    const p = w.pet!;
    w.path.sample(w.s, this.p, this.d);
    const nx = -this.d.z, nz = this.d.x;
    let x = this.p.x + nx * w.side, z = this.p.z + nz * w.side;
    const y = this.ground?.(x, z) ?? this.p.y;
    const gone = !badem || Math.hypot(badem.x - p.cx, badem.z - p.cz) > 0.85 || Math.abs(badem.y - p.cy) > 0.8;
    if (gone && p.ph < 3) p.ph = p.ph === 0 ? 4 : 3;              // she left: up again
    let walking = false, yaw = p.yaw;
    if (p.ph === 0) {                                              // over to her
      const ex = p.x - x, ez = p.z - z, d = Math.hypot(ex, ez), st = Math.min(d, 1.25 * dt);
      if (d > 0.06 && (p.wait += dt) < 7) {
        const mx = (ex / d) * st, mz = (ez / d) * st;
        w.s = THREE.MathUtils.clamp(w.s + mx * this.d.x + mz * this.d.z, w.s0, w.s1);
        w.side += mx * nx + mz * nz;
        x += mx; z += mz; walking = true;
        w.phase += dt * 1.25 * STRIDE;
        if (d > 0.4) yaw = Math.atan2(ex, ez);
      } else p.ph = d > 0.35 ? 4 : 1;
    } else if (p.ph === 1) { if ((p.bend += dt / 0.55) >= 1) { p.bend = 1; p.ph = 2; } }
    else if (p.ph === 2) { p.stroke += dt; if ((p.t -= dt) <= 0) p.ph = 3; }
    else if (p.ph === 3) { if ((p.bend -= dt / 0.5) <= 0) { p.bend = 0; p.ph = 4; } }
    // turn smoothly to where it is going, then to her
    let dy = yaw - w.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    w.yaw += THREE.MathUtils.clamp(dy, -6 * dt, 6 * dt);
    w.x = x; w.z = z;
    if (p.ph === 4) {
      this.petting.splice(this.petting.indexOf(w), 1);
      w.sideBack = p.side0; w.pet = undefined; w.pause = 0.4; w.looking = 0;
    }
    let hand: THREE.Vector3 | undefined;
    if (p.bend > 0) {
      // the hand follows her shape (her own frame: z along her, y up; her head is big): sitting, over the
      // top of her head and down its back; standing or lying, along her back behind the head. The palm
      // rests on the surface (its centre 5 cm above it).
      const u = (Math.sin(p.stroke * 3.6) + 1) / 2;       // 0 … 1 … 0 along the stroke
      const [z0, y0, z1, y1] = this.catPose === "sit" ? [0.12, 0.72, -0.08, 0.62] : this.catPose === "stand" ? [-0.15, 0.33, -0.3, 0.33] : [-0.04, 0.3, -0.2, 0.27];
      const along = z0 + (z1 - z0) * u, up = y0 + (y1 - y0) * u + 0.05;
      const bx = Math.sin(p.cyaw), bz = Math.cos(p.cyaw);
      hand = new THREE.Vector3(p.cx + bx * along, p.cy + up, p.cz + bz * along);
    }
    this.figures.draw(i, x, y, z, w.yaw, w, walking ? 1 : 0, hand);
  }

  /** Little groups standing and chatting (2–4 people facing each other), mostly on footways and squares. */
  private addGroups(pick: () => Walk, n: number, r: () => number, spacing: Spacing) {
    for (let g = 0; g < n; g++) {
      const { path, prof, start, length, side } = pick();
      const sc = start + 2 + r() * (length - 4);
      const sideC = side ? side + Math.sign(side) * (prof.hero ? 0 : 0.55) : (r() - 0.5) * prof.hw;
      const group: Walker[] = [], spots: THREE.Vector3[] = [];
      const m = 2 + Math.floor(r() * 3), rad = 0.45 + m * 0.08, a0 = r() * Math.PI * 2;
      for (let j = 0; j < m; j++) {
        const a = a0 + (j / m) * Math.PI * 2 + (r() - 0.5) * 0.4;
        const ca = Math.cos(a) * rad, sa = Math.sin(a) * rad;
        const yaw = Math.atan2(sa, -ca); // face the middle of the group
        const s = sc + ca;
        path.sample(s, this.p, this.d);
        const off = sideC + sa;
        const x = this.p.x - this.d.z * off, z = this.p.z + this.d.x * off;
        if (!this.space.clear(x, this.p.y, z, prof.bridge) || this.furniture?.occupied(x, z, 0.48)) break;
        const spot = new THREE.Vector3(x, this.p.y, z);
        if (!spacing.free(spot) || spots.some(p => p.distanceToSquared(spot) < 0.76**2)) break;
        spots.push(spot);
        const chat = { delay: a0 + j * 2.6, period: m * 2.6 };
        group.push({ chat, path, bridge: prof.bridge, s0: s, s1: s, s, dir: 1, speed: 0, side: off, pause: 0, phase: r() * 10, still: true, yaw, looking: 0 });
      }
      if (group.length === m) {
        for (const spot of spots) spacing.add(spot);
        this.walkers.push(...group);
      }
    }
  }

  /** Fishermen along both edges of the Galata Bridge, rods out over the Golden Horn. */
  private addFishermen(_usable: RoadProfile[], profiles: RoadProfile[], hotspots: HotspotData[], r: () => number) {
    const g = hotspots.find((h) => h.id === "galata");
    if (!g) return;
    const rods: number[] = [];
    // the bridge is several parallel ways (carriageways, tram, footways): fish only from the outer railings,
    // i.e. where no other part of the bridge lies further out
    const bridge = profiles.filter((p) => p.bridge && p.total > 60 && Math.hypot(p.pts[0][0] - g.pos[0], p.pts[0][1] - g.pos[1]) < 600);
    const segs: [number, number, number, number, number][] = [];
    for (const p of bridge) for (let i = 1; i < p.pts.length; i++) segs.push([p.pts[i - 1][0], p.pts[i - 1][1], p.pts[i][0], p.pts[i][1], p.hw]);
    const covered = (x: number, z: number) => segs.some(([ax, az, bx, bz, hw]) => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < hw + 0.2;
    });
    for (const p of profiles) {
      if (!p.bridge || p.total < 150 || p.c > 3) continue;
      const mid = p.pts[Math.floor(p.pts.length / 2)];
      if (Math.hypot(mid[0] - g.pos[0], mid[1] - g.pos[1]) > 260) continue;
      const path = Path.fromProfile(p);
      for (const side of [-1, 1]) {
        for (let s = 25; s < path.length - 25; s += 9 + r() * 14) {
          if (r() < 0.35) continue;
          path.sample(s, this.p, this.d);
          const ox = -this.d.z * side, oz = this.d.x * side;
          let outer = true;
          for (const k of [1.2, 3, 6, 10]) if (covered(this.p.x + ox * (p.hw + k), this.p.z + oz * (p.hw + k))) { outer = false; break; }
          if (!outer) continue;
          const off = side * (p.hw - 0.4);
          this.walkers.push({ fishing: true, path, s0: s, s1: s, s, dir: 1, speed: 0, side: off, pause: 0, phase: r() * 10, still: true, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2, looking: 0 });
          // the rod: from the hands out and up over the railing, then the line down to the water
          path.sample(s, this.p, this.d);
          const nx = -this.d.z * side, nz = this.d.x * side;
          const hx = this.p.x + nx * (p.hw - 0.1), hz = this.p.z + nz * (p.hw - 0.1), hy = this.p.y + 1.2;
          this.fishermen.push({ pos: new THREE.Vector3(this.p.x + nx * (p.hw - 0.4), this.p.y, this.p.z + nz * (p.hw - 0.4)), out: new THREE.Vector3(nx, 0, nz) });
          const tx = hx + nx * 3.6, tz = hz + nz * 3.6, ty = hy + 2.2;
          rods.push(hx, hy, hz, tx, ty, tz, tx, ty, tz, tx + nx * 0.3, 0.05, tz + nz * 0.3);
        }
      }
    }
    if (rods.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(rods, 3));
      this.group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: "#2b2520", transparent: true, opacity: 0.85 })));
    }
  }

  /** Red simit carts with a seller, near the piers and the sights. */
  private addSimitSellers(usable: RoadProfile[], paths: Path[], profiles: RoadProfile[], busy: [number, number][], material: THREE.Material, r: () => number, quiet: (x: number, z: number) => boolean, occupied: (x: number, z: number, r: number) => boolean) {
    const b = new Builder();
    const label: number[] = [];
    // carriageways and tram tracks the carts must keep off
    const roads = profiles.filter((p) => p.c === ROAD.main || p.c === ROAD.street || p.c === 2 || p.c === 5);
    const onRoad = (x: number, z: number) => roads.some((pr) => {
      for (let i = 1; i < pr.pts.length; i++) {
        const [ax, az] = pr.pts[i - 1], [bx, bz] = pr.pts[i];
        if (Math.min(ax, bx) - x > 20 || x - Math.max(ax, bx) > 20 || Math.min(az, bz) - z > 20 || z - Math.max(az, bz) > 20) continue;
        const ddx = bx - ax, ddz = bz - az, l2 = ddx * ddx + ddz * ddz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * ddx + (z - az) * ddz) / l2));
        if (Math.hypot(ax + ddx * u - x, az + ddz * u - z) < pr.hw * Math.max(pr.wf[i - 1], pr.wf[i]) + 1.3) return true;
      }
      return false;
    });
    for (const [bx, bz] of busy) {
      // on a footway or square near this busy spot, standing on it (not out in a street)
      const cand: { k: number; i: number; d: number }[] = [];
      paths.forEach((path, k) => {
        if (usable[k].c !== ROAD.ped) return;
        for (let i = 0; i < path.pts.length; i += 2) {
          const pt = path.pts[i], d = Math.hypot(pt.x - bx, pt.z - bz);
          if (d > 15 && d < 140 && !quiet(pt.x, pt.z)) cand.push({ k, i, d });
        }
      });
      cand.sort((a, c) => a.d - c.d);
      let spot: { path: Path; s: number; side: number } | null = null;
      for (const c of cand.slice(0, 80)) {
        const path = paths[c.k], s = path.along[c.i], hw = usable[c.k].hw;
        path.sample(s, this.p, this.d);
        for (const side of hw > 2.2 ? [hw - 1.1, -(hw - 1.1), 0] : [0]) {
          const x = this.p.x - this.d.z * side, z = this.p.z + this.d.x * side;
          const seller = side > 0 ? -0.8 : 0.8;
          if (!this.space.clear(x, this.p.y, z, usable[c.k].bridge, true) ||
              !this.space.clear(x - this.d.z * seller, this.p.y, z + this.d.x * seller, usable[c.k].bridge, true)) continue;
          if (!onRoad(x, z) && !occupied(x, z, 1.2) && !this.carts.some((q) => Math.hypot(q.x - x, q.z - z) < 30)) { spot = { path, s, side }; break; }
        }
        if (spot) break;
      }
      if (!spot) continue;
      const best = { path: spot.path, s: spot.s };
      best.path.sample(best.s, this.p, this.d);
      // along the footway, its lettered side to the passers-by, the seller standing beside it
      const yaw = Math.atan2(this.d.x, this.d.z);
      const cx = this.p.x - this.d.z * spot.side, cz = this.p.z + this.d.x * spot.side, cy = this.ground ? this.ground(cx, cz) : this.p.y;
      this.carts.push(new THREE.Vector3(cx, cy, cz));
      simitCart(b, label, cx, cy, cz, yaw);
      // the seller stands behind the cart
      this.walkers.push({ path: best.path, s0: best.s, s1: best.s, s: best.s, dir: 1, speed: 0, side: spot.side + (spot.side > 0 ? -0.8 : 0.8), pause: 0, phase: r() * 10, still: true, yaw: yaw + (spot.side > 0 ? -Math.PI / 2 : Math.PI / 2), looking: 0 });
    }
    if (!b.empty) {
      const mesh = new THREE.Mesh(b.build(), material);
      mesh.castShadow = true;
      this.group.add(mesh);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.Float32BufferAttribute(label.filter((_, i) => i % 5 < 3), 3));
      lg.setAttribute("uv", new THREE.Float32BufferAttribute(label.filter((_, i) => i % 5 >= 3), 2));
      lg.computeVertexNormals();
      this.group.add(new THREE.Mesh(lg, new THREE.MeshLambertMaterial({ map: simitciTexture(), alphaTest: 0.5 })));
    }
  }

  private grid = new Map<string, number[]>();
  /** things on the ground near the camera that walkers step round (Badem's boxes) */
  obstacles: (near: THREE.Vector3, r: number) => Obstacle[] = () => [];
  /** on a hero street: how far across the pavement reaches on that side (to the shop fronts), and the ground there */
  pavement: ((x: number, z: number) => { wall: number; y: number } | null) | null = null;
  private obs: Obstacle[] = [];

  private ahead: { ahead: number; lat: number; clear: number; rel: number }[] = [];

  /**
   * Looks ahead for anyone (or Badem, or a box) in its way and picks where across the footway to walk:
   * the sideways place that passes everyone with room, preferring its own right and the middle, with
   * the least swerve. It slows or falls in behind when it cannot pass yet; head-on pairs with no room
   * squeeze past slowly instead of both waiting. Returns the pace (1 free … 0).
   */
  private avoid(w: Walker, i: number, dt: number, badem: THREE.Vector3 | null, near: boolean): number {
    if (w.x === undefined || w.hx === undefined) return 1;
    const hx = w.hx, hz = w.hz!;
    // the path's own sideways (side and dodge are measured along it)
    const nx = -hz * w.dir, nz = hx * w.dir;
    const list = this.ahead;
    list.length = 0;
    const add = (ox: number, oz: number, clear: number, rel = 0) => {
      const rx = ox - w.x!, rz = oz - w.z!;
      const ahead = rx * hx + rz * hz;
      if (ahead < -0.7 || ahead > 2.4) return; // (and still alongside: no drifting back until past)
      const lat = rx * nx + rz * nz;
      if (Math.abs(lat) > clear + 2.7) return;
      list.push({ ahead, lat, clear, rel });
    };
    if (badem) add(badem.x, badem.z, 0.75);
    if (near && this.residents) for (const o of this.residents.waiting) add(o.x, o.z, 0.64);
    if (near) this.furniture?.nearby(w.x, w.z!, 4.5, p => {
      if (p.kind === "shelter" || p.kind === "bench") {
        const half = p.kind === "bench" ? 0.61 : 1.39;
        const a = Math.cos(p.yaw)*half, b = -Math.sin(p.yaw)*half;
        const gap = p.kind === "bench" ? 0.79 : 1.1;
        add(p.x, p.z, gap);
        add(p.x+a, p.z+b, gap);
        add(p.x-a, p.z-b, gap);
      } else add(p.x, p.z, p.kind === "kiosk" ? 1.7 : p.kind === "planter" || p.kind === "tea" ? 1.18 : 0.55);
    });
    for (const o of this.obs) if (Math.abs(o.x - w.x) < 3 && Math.abs(o.z - w.z!) < 3) add(o.x, o.z, o.r + 0.32);
    const cx = Math.floor(w.x / 2), cz = Math.floor(w.z! / 2);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const j of this.grid.get(`${cx + a},${cz + b}`) ?? []) {
        if (j === i) continue;
        const o = this.walkers[j];
        add(o.x!, o.z!, 0.62, o.still || o.hx === undefined ? 0 : o.hx * hx + o.hz! * hz);
      }
    }
    const dodge = w.dodge ?? 0;
    let best = 0;
    if (list.length) {
      const right = hz * nx - hx * nz > 0 ? 1 : -1; // (its walking right, in the path's sideways)
      let bestCost = Infinity;
      for (let k = -5; k <= 5; k++) {
        const c = k * 0.26;
        if (w.kerb && Math.sign(w.side) * (w.side + c) < w.kerb) continue; // (on a hero street: never off the pavement)
        let cost = Math.abs(c) * 0.15 + Math.abs(c - dodge) * 0.25 + (c * right < 0 ? 0.06 : 0);
        for (const o of list) {
          const gap = Math.abs(o.lat - (c - dodge));
          if (gap < o.clear) cost += (o.clear - gap) * (o.ahead < 0.05 ? 3 : 3 / (0.5 + o.ahead));
        }
        if (cost < bestCost) { bestCost = cost; best = c; }
      }
    }
    // how fast: slower while still getting aside, waiting behind when there is no way by yet
    let pace = 1;
    for (const o of list) {
      if (o.ahead <= 0.05 || Math.abs(o.lat) >= o.clear) continue;
      const then = Math.abs(o.lat - (best - dodge));
      if (o.rel > 0.5 || then < o.clear * 0.9) pace = Math.min(pace, THREE.MathUtils.clamp((o.ahead - o.clear * 0.85) / 0.9, o.rel < -0.5 ? 0.3 : 0, 1));
      else if (o.ahead < 1.2) pace = Math.min(pace, 0.35 + o.ahead * 0.5);
    }
    const d = best - dodge;
    w.dodge = dodge + Math.sign(d) * Math.min(Math.abs(d), (list.length ? 1.4 : 0.5) * dt);
    return pace;
  }

  /** Walkers out walking within r of p (not standing still, not busy stroking her): where they are. */
  walkersNear(p: THREE.Vector3, r: number): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (const w of this.walkers) {
      if (w.still || w.pet || w.x === undefined) continue;
      if (Math.abs(w.x - p.x) < r && Math.abs(w.z! - p.z) < r) { w.path.sample(w.s, this.q2); out.push(new THREE.Vector3(w.x, this.q2.y, w.z)); }
    }
    return out;
  }

  /** How many people are within r metres of p (for the crowd murmur). */
  countNear(p: THREE.Vector3, r: number): number {
    let n = 0;
    for (const w of this.walkers) { w.path.sample(w.s, this.q2); if (Math.abs(this.q2.x - p.x) < r && Math.abs(this.q2.z - p.z) < r) n++; }
    return n;
  }
  private q2 = new THREE.Vector3();

  update(dt: number, camera: THREE.Vector3, badem: THREE.Vector3 | null) {
    this.frame++;
    this.time += dt;
    this.figures.start(camera, dt);
    this.residents?.update(dt, camera, badem, this.figures);
    // who is where near the camera (last frame), in 2 m cells: walkers look ahead for others and for her
    const grid = this.grid;
    grid.clear();
    this.obs = this.obstacles(camera, NEAR);
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (w.x === undefined || Math.abs(w.x - camera.x) > NEAR || Math.abs(w.z! - camera.z) > NEAR) continue;
      const k = `${Math.floor(w.x / 2)},${Math.floor(w.z! / 2)}`;
      const l = grid.get(k);
      if (l) l.push(i); else grid.set(k, [i]);
    }
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (w.pet) { this.petStep(w, i, dt, badem); continue; }
      if (w.sideBack !== undefined) { // after stroking her: back to its place across the way, little by little
        const d = w.sideBack - w.side;
        if (Math.abs(d) < 0.05) { w.side = w.sideBack; w.sideBack = undefined; } else w.side += Math.sign(d) * Math.min(Math.abs(d), 0.6 * dt);
      }
      // (where it was last drawn decides how often to bother: far away, now and then; very far, rarely)
      const d2 = w.x === undefined ? 0 : (w.x - camera.x)**2 + (w.z! - camera.z)**2;
      const far = d2 > 300**2;
      const period = d2 > 900**2 ? 24 : far ? 8 : 1;
      if (far && (i + this.frame) % period) continue;
      const step = dt * period;
      let walking = !w.still;
      // stop and look at Badem when she is close (now and then: not every walker that passes her)
      // (each passer-by decides once as they come near her, and only about one in five stops)
      if (badem && w.x !== undefined && !w.still && !far) {
        const bd = Math.hypot(badem.x - w.x, badem.z - w.z!);
        if (bd > 6) w.noticed = false;
        else if (!w.noticed && bd < 3.2) { w.noticed = true; if (Math.random() < 0.2) w.looking = 1.5; }
      }
      if (w.looking > 0) { w.looking -= step; walking = false; }
      // keep clear of the people ahead and of her: step aside to pass, slow when boxed in
      const pace = !far && walking ? this.avoid(w, i, dt, badem, d2 < NEAR**2) : 1;
      // held up for long (a jam it cannot get through): it gives up and goes back the way it came
      w.stuck = walking && pace < 0.1 ? (w.stuck ?? 0) + dt : 0;
      if (w.stuck > 3) { w.dir = (w.dir * -1) as 1 | -1; w.pause = 0.5 + Math.random(); w.stuck = 0; }
      if (walking) {
        if (w.pause > 0) { w.pause -= step; walking = false; }
        else {
          w.s += w.dir * w.speed * pace * step;
          if (w.s > w.s1 || w.s < w.s0) { w.dir = (w.dir * -1) as 1 | -1; w.s = Math.min(Math.max(w.s, w.s0), w.s1); w.pause = Math.random() * 3; }
          w.phase += step * w.speed * pace * STRIDE;
        }
      }
      w.path.sample(w.s, this.p, this.d);
      let off = w.side + (w.dodge ?? 0);
      let px = this.p.x - this.d.z * off, pz = this.p.z + this.d.x * off;
      // (on the surface where it stands, across a sloping street as well as along it)
      if (this.ground && !far) this.p.y = this.ground(px, pz);
      // a hero street's walkers keep between the kerb and the shop fronts, on the pavement's own ground
      if (w.kerb && this.pavement && !far) {
        const pv = this.pavement(px, pz);
        if (pv) {
          const sg = Math.sign(w.side) || 1, out = Math.max(w.kerb, pv.wall - 0.45);
          if (sg * off > out) { const fix = sg * out - off; w.dodge = (w.dodge ?? 0) + fix; off += fix; px = this.p.x - this.d.z * off; pz = this.p.z + this.d.x * off; }
          this.p.y = pv.y;
        }
      }
      // never through her: if it would be on top of her (a corner it did not see coming), it steps aside
      if (badem && !far && Math.abs(badem.y - this.p.y) < 1) {
        const bx = px - badem.x, bz = pz - badem.z, bd = Math.hypot(bx, bz);
        if (bd < 0.45) {
          const lat = bx * -this.d.z + bz * this.d.x; // (how far it is to her side, across its path)
          const push = (lat >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 0.45 * 0.45 - (bd * bd - lat * lat))) - lat;
          w.dodge = (w.dodge ?? 0) + push; off += push;
          if (w.kerb && Math.sign(w.side) * off < w.kerb) { const fix = Math.sign(w.side) * w.kerb - off; w.dodge += fix; off += fix; }
          px = this.p.x - this.d.z * off; pz = this.p.z + this.d.x * off;
        }
      }
      // A dodge or a wide stride can leave the safe run beside a bend.
      if (w.home !== undefined && !far && !this.space.clear(px, this.p.y, pz, w.bridge)) {
        px = this.p.x - this.d.z * w.home;
        pz = this.p.z + this.d.x * w.home;
        w.dodge = 0;
        if (this.ground) this.p.y = this.ground(px, pz);
      }
      w.x = px; w.z = pz; w.hx = this.d.x * w.dir; w.hz = this.d.z * w.dir;
      // a box it could not step round: it nudges it out of the way with a foot
      if (!far) for (const o of this.obs) {
        const dx = o.x - px, dz = o.z - pz, d = Math.hypot(dx, dz), min = o.r + 0.24;
        if (d < min && Math.abs(o.y - this.p.y) < 0.8) o.nudge((dx / (d || 1)) * (min - d), (dz / (d || 1)) * (min - d));
      }
      let yaw = w.still ? Math.atan2(this.d.x, this.d.z) + w.yaw : Math.atan2(this.d.x * w.dir, this.d.z * w.dir);
      if (w.chat && d2 < NEAR**2) {
        const beat = (this.time + w.chat.delay) % w.chat.period;
        w.gesture = beat > 2 ? 0 : Math.sin(beat*Math.PI/2) * (0.81 + 0.19*Math.sin(beat*7));
      }
      if (w.carrying && w.pause > 0) yaw = Math.atan2(this.d.x, this.d.z) - Math.sign(w.side)*Math.PI/2;
      if (w.looking > 0 && badem) yaw = Math.atan2(badem.x - px, badem.z - pz);
      this.figures.draw(i, px, this.p.y, pz, yaw, w, walking ? Math.min(1, pace * 2) : 0);
    }
    this.crossings?.update(dt, camera, badem, this.figures);
    this.figures.finish();
    // who is stroking her, for her side of it (purring, hearts, what they say)
    this.petters.length = 0;
    for (const w of this.petting) {
      const p = w.pet!;
      // (bent over her, the head leans forward of the feet)
      const lean = 0.45 * p.bend;
      this.petters.push({ stroking: p.ph === 2, hand: new THREE.Vector3(p.cx, p.cy + 0.33, p.cz), head: new THREE.Vector3(w.x! + Math.sin(w.yaw) * lean, p.cy + 1.7 - 0.75 * p.bend, w.z! + Math.cos(w.yaw) * lean) });
    }
  }
}

// ------------------------------------------------------------------------------------------ the simit cart
const GOLD = C("#c9a24a"), GOLD_D = C("#9c7a2e"), CART_RED = C("#b3202a"), CART_RED_D = C("#8e1820"), GLASS = C("#d8e6ea"),
  SIMIT = C("#a8652a"), TYRE = C("#1c1c1c"), FRINGE = C("#f1ece0"), HUB = C("#c41f2b");

/** "SİMİTÇİ" in gold capitals, for both sides of the carts. */
let simitciTex: THREE.CanvasTexture | null = null;
function simitciTexture(): THREE.CanvasTexture {
  if (simitciTex) return simitciTex;
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = 128;
  const ctx = cv.getContext("2d")!;
  ctx.font = '700 92px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineWidth = 6; ctx.strokeStyle = "#7a5a1c"; ctx.strokeText("SİMİTÇİ", 256, 68);
  ctx.fillStyle = "#e2bd62"; ctx.fillText("SİMİTÇİ", 256, 68);
  simitciTex = new THREE.CanvasTexture(cv);
  simitciTex.colorSpace = THREE.SRGBColorSpace;
  simitciTex.anisotropy = 4;
  return simitciTex;
}

/**
 * The İstanbul simit cart: red body, gold-spoked wheels, a glass case of simits and a red canopy on gold
 * poles. Built along `yaw`; label quads go into `label` as x, y, z, u, v.
 */
function simitCart(b: Builder, label: number[], cx: number, cy: number, cz: number, yaw: number) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw), px = -dz, pz = dx;
  const at = (u: number, y: number, w: number): [number, number, number] => [cx + dx * u + px * w, cy + y, cz + dz * u + pz * w];
  const box = (u: number, y: number, w: number, hu: number, hy: number, hw: number, col: THREE.Color, top?: THREE.Color) => { const [x, yy, z] = at(u, y, w); b.box(x, yy, z, dx, dz, hu, hy, hw, col, top); };
  const wheelQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw - Math.PI / 2);
  const M = (p: [number, number, number], q: THREE.Quaternion, s: [number, number, number]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), q, new THREE.Vector3(...s));
  // the body
  box(0, 0.78, 0, 0.72, 0.3, 0.36, CART_RED, GOLD);
  box(0, 1.09, 0, 0.76, 0.02, 0.4, GOLD);                                  // gold rim round the top
  box(0, 0.49, 0, 0.74, 0.02, 0.38, GOLD_D);
  // four wheels, the spokes gold, tyres black, hubs red
  for (const u of [-0.55, 0.55]) for (const w of [-0.42, 0.42]) {
    const c = at(u, 0.4, w);
    b.add(new THREE.TorusGeometry(0.37, 0.025, 4, 18), M(c, wheelQ, [1, 1, 1]), TYRE);
    b.add(new THREE.TorusGeometry(0.34, 0.015, 4, 18), M(c, wheelQ, [1, 1, 1]), GOLD);
    for (let k = 0; k < 6; k++) {
      const q = wheelQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (k * Math.PI) / 6));
      b.add(new THREE.BoxGeometry(0.02, 0.68, 0.015), M(c, q, [1, 1, 1]), GOLD);
    }
    b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 8).rotateX(Math.PI / 2), M(c, wheelQ, [1, 1, 1]), HUB);
  }
  // the glass case: gold base, posts and a moulded top, the panes, simits on a rail and a heap below
  box(0, 1.14, 0, 0.46, 0.03, 0.3, GOLD_D);
  box(0, 1.47, 0, 0.42, 0.3, 0.26, GLASS);
  for (const u of [-0.44, 0.44]) for (const w of [-0.28, 0.28]) box(u, 1.47, w, 0.025, 0.31, 0.025, GOLD);
  box(0, 1.8, 0, 0.5, 0.04, 0.33, GOLD);
  box(0, 1.86, 0, 0.44, 0.03, 0.29, GOLD_D);
  for (let k = 0; k < 4; k++) for (const w of [-0.27, 0.27]) {
    b.add(new THREE.TorusGeometry(0.075, 0.025, 5, 10), M(at(-0.3 + k * 0.2, 1.6, w), wheelQ, [1, 1, 1]), SIMIT);
  }
  for (let k = 0; k < 7; k++) {
    const [x, y, z] = at(-0.3 + (k % 4) * 0.2, 1.24 + Math.floor(k / 4) * 0.04, (k % 2 ? 0.08 : -0.08));
    b.add(new THREE.TorusGeometry(0.075, 0.025, 5, 10), place(x, y, z, 1, 1, 1, yaw + k, Math.PI / 2), SIMIT);
  }
  // the canopy: gold poles at the corners, a red awning with a white fringe
  for (const u of [-0.72, 0.72]) for (const w of [-0.38, 0.38]) {
    const [x, , z] = at(u, 0, w);
    b.add(new THREE.CylinderGeometry(0.018, 0.018, 1.3, 6), place(x, cy + 1.75, z, 1, 1, 1), GOLD);
  }
  box(0, 2.42, 0, 0.98, 0.04, 0.6, CART_RED, CART_RED);
  box(0, 2.52, 0, 0.9, 0.06, 0.5, CART_RED_D, CART_RED);
  for (const w of [-0.6, 0.6]) box(0, 2.33, w, 0.98, 0.06, 0.012, FRINGE);
  for (const u of [-0.98, 0.98]) box(u, 2.33, 0, 0.012, 0.06, 0.6, FRINGE);
  // SİMİTÇİ on both long sides of the body
  for (const sd of [-1, 1]) {
    const w = sd * 0.375, hl = 0.5, y0 = 0.66, y1 = 0.9;
    const A = at(-hl * sd, y0, w), B = at(hl * sd, y0, w), Cc = at(hl * sd, y1, w), D = at(-hl * sd, y1, w);
    for (const [p, u, v] of [[A, 0, 0], [B, 1, 0], [Cc, 1, 1], [A, 0, 0], [Cc, 1, 1], [D, 0, 1]] as [[number, number, number], number, number][]) label.push(...p, u, v);
  }
}
