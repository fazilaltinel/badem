// The T1 tram on its OSM tracks, and cars, yellow taxis and İETT buses wandering the street network.
// Traffic keeps to the right and stops for Badem when she is in the way.
import * as THREE from "three";
import { Network, routePose, type Route, type Street } from "./driving";
import { Body, RoadSpace } from "./roadSpace";
import type { RoadProfile } from "../world/ground";
import { Builder } from "../world/geom";
import { batch, vehicleShade, upload } from "../world/instances";
import { busGeometry, carGeometry, distantVehicle, movingPaint } from "./vehicles";
import { CYL, place } from "../world/shapes";
import { moverId, type Mover } from "./mover";
import { chain, Path, rnd } from "./path";
type Sound = (name: "beep" | "tram", at: THREE.Vector3) => void;

const C = (h: string) => new THREE.Color(h);
const ROAD = { main: 0, street: 1, tram: 5 };

/** Is `who` in front of a vehicle at `p` heading `dir`, within `ahead` m and `side` m of its line? */
export function inTheWay(p: THREE.Vector3, dir: THREE.Vector3, who: THREE.Vector3 | null, ahead: number, side: number): boolean {
  if (!who) return false;
  const dx = who.x - p.x, dz = who.z - p.z, dy = who.y - p.y;
  if (Math.abs(dy) > 3) return false;
  const f = dx * dir.x + dz * dir.z;
  const l = Math.abs(-dx * dir.z + dz * dir.x);
  return f > 0 && f < ahead && l < side;
}

// ---------------------------------------------------------------- tram
const MOD = 6.6, MODS = 5;

function tramModule(front: boolean): THREE.BufferGeometry {
  const b = new Builder();
  const white = C("#f3f1ec"), red = C("#c8202a"), glass = C("#1b2430"), grey = C("#5b5f63");
  const hl = MOD / 2 - 0.15;
  b.box(0, 0.75, 0, 0, 1, hl, 0.45, 1.32, red);      // skirt
  b.box(0, 1.35, 0, 0, 1, hl, 0.15, 1.32, white);
  b.box(0, 2.05, 0, 0, 1, hl, 0.55, 1.33, glass);    // window band
  b.box(0, 2.95, 0, 0, 1, hl, 0.35, 1.32, white, C("#d9d6cf"));
  for (const s of [-1, 1]) {
    for (let z = -2.55; z < 3; z += 1.32) b.box(s * 1.338, 2.05, z, 1, 0, 0.016, 0.55, 0.041, grey);
    b.box(s * 1.347, 1.39, -1.71, 1, 0, 0.013, 1.2, 0.61, grey);
    for (const e of [-1, 1]) b.box(s * 1.365, 1.52, -1.71 + 0.28 * e, 1, 0, 0.01, 0.987, 0.24, glass);
    if (front) b.box(s * 0.91, 0.762, hl + 0.03, 1, 0, 0.202, 0.085, 0.045, C("#fff6da"));
  }
  if (front) b.box(0, 2.0, hl, 0, 1, 0.25, 0.9, 1.2, glass);
  b.box(0, 3.45, 0, 0, 1, 1.0, 0.15, 0.6, grey);     // roof equipment
  b.box(0, 0.3, 0, 0, 1, hl - 0.3, 0.3, 1.1, C("#2a2a2a"));
  return b.build();
}

/** The nostalgic tram on İstiklal (a single track run both ways): one short car, red below and cream
 *  above, a row of windows, a rounded roof with its trolley pole, the same face at both ends. */
function nostalgicTram(): THREE.BufferGeometry {
  const b = new Builder();
  const red = C("#b3202a"), cream = C("#efe3c4"), glass = C("#1b2430"), dark = C("#2a2a2a");
  const hl = MOD / 2 - 0.1;
  b.box(0, 0.35, 0, 0, 1, hl - 0.4, 0.3, 1.0, dark);                // the running gear
  b.box(0, 1.05, 0, 0, 1, hl, 0.45, 1.15, red);
  b.box(0, 1.52, 0, 0, 1, hl, 0.04, 1.16, C("#d9b45a"));            // a gilt line
  b.box(0, 2.0, 0, 0, 1, hl, 0.45, 1.16, glass);                    // the windows
  for (let z = -hl + 0.4; z <= hl - 0.3; z += 0.75) b.box(0, 2.0, z, 0, 1, 0.06, 0.45, 1.17, cream); // (the pillars between them)
  b.box(0, 2.6, 0, 0, 1, hl, 0.16, 1.15, cream);
  b.box(0, 2.82, 0, 0, 1, hl - 0.2, 0.08, 1.0, C("#8c8c86"));       // the roof
  const brass = C("#c29952"), rim = C("#554035");
  for (const e of [-1, 1]) {
    const z = e * (hl + 0.038);
    b.box(0, 1.99, z, 1, 0, 1.02, 0.437, 0.045, glass);
    for (const x of [-1.03, -0.419, 0.419, 1.03]) b.box(x, 2, z + 0.05 * e, 1, 0, 0.041, 0.46, 0.021, cream);
    b.box(0, 1.538, z, 1, 0, 1.154, 0.04, 0.087, brass);
    b.box(0, 0.654, z, 1, 0, 1.169, 0.066, 0.085, dark);
    b.box(0, 0.41, z, 1, 0, 0.694, 0.078, 0.176, dark);
    // The centre headlamp and paired marker lights on the Taksim–Tünel car.
    for (const side of [-1, 0, 1]) {
      const r = side ? 0.076 : 0.162, x = side * 0.61;
      b.add(CYL[2], place(x, 1.152, z + 0.047 * e, r, 0.158, r, 0, Math.PI / 2), rim);
      b.add(CYL[2], place(x, 1.152, z + 0.136 * e, r * 0.76, 0.036, r * 0.76, 0, Math.PI / 2), side ? dark : C("#ffedbe"));
    }
    for (const x of [-0.963, 0.963]) b.add(CYL[0], place(x, 1.078, z + 0.038 * e, 0.02, 0.63, 0.02), brass);
    for (const end of [-1, 1]) {
      b.box(e * 1.159, 1.395, end * 2.49, 1, 0, 0.037, 0.95, 0.416, rim);
      b.box(e * 1.203, 1.812, end * 2.49, 1, 0, 0.018, 0.479, 0.346, glass);
      b.box(e * 1.188, 0.39, end * 2.49, 1, 0, 0.127, 0.049, 0.487, dark);
    }
    b.box(e * 0.996, 1.11, 0, 0, 1, 1.96, 0.025, 0.2, brass);
  }
  b.box(0, 2.963, 0, 1, 0, 0.58, 0.075, 2.38, cream, rim);
  b.add(CYL[1], place(0, 3.061, 0, 0.193, 0.093, 0.193), dark);
  b.add(CYL[0], place(0, 3.742, -1.272, 0.036, 2.892, 0.036, 0, -1.107), dark);
  return b.build();
}

interface Track { path: Path; dir: 1 | -1 | 0; pair: Track | null } // dir 0: a single track, run both ways
interface Tram { bodies: Body[]; track: Track; path: Path; s: number; dir: 1 | -1; speed: number; wait: number; nextStop: number; mods: THREE.Mesh[]; movers: Mover[]; blocked?: boolean }

/** The point of a path nearest to p, and its distance along the path. */
function nearestOn(path: Path, p: THREE.Vector3): { s: number; p: THREE.Vector3 } {
  let best = Infinity, bs = 0;
  const q = new THREE.Vector3();
  for (let i = 1; i < path.pts.length; i++) {
    const a = path.pts[i - 1], b = path.pts[i];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
    const d = Math.hypot(a.x + dx * u - p.x, a.z + dz * u - p.z);
    if (d < best) { best = d; bs = path.along[i - 1] + u * (path.along[i] - path.along[i - 1]); }
  }
  path.sample(bs, q);
  return { s: bs, p: q };
}

export class Trams {
  readonly group = new THREE.Group();
  readonly movers: Mover[] = [];
  private trams: Tram[] = [];
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private d = new THREE.Vector3();

  constructor(profiles: RoadProfile[], material: THREE.Material, private space = new RoadSpace(), private sound?: Sound) {
    const lines = chain(profiles.filter((p) => p.c === ROAD.tram).map((p) => p.pts.map(([x, z], i) => new THREE.Vector3(x, p.ys[i], z))), 2)
      .map((pts) => new Path(pts)).filter((p) => p.length > 700);
    // The T1 is mapped as two tracks, one for each direction. Pair each track with the one running
    // alongside it; trams keep to the right-hand track and change over at the end of the line.
    const tracks: Track[] = lines.map((path) => ({ path, dir: 0, pair: null }));
    const P = new THREE.Vector3(), D = new THREE.Vector3();
    for (const a of tracks) {
      if (a.pair) continue;
      let best: Track | null = null, bestN = 0, side = 0;
      for (const b of tracks) {
        if (b === a || b.pair) continue;
        let n = 0, sd = 0;
        for (let s = 0; s < a.path.length; s += 40) {
          a.path.sample(s, P, D);
          const q = nearestOn(b.path, P);
          const o = new THREE.Vector3().subVectors(q.p, P);
          if (Math.hypot(o.x, o.z) < 8) { n++; sd += o.x * -D.z + o.z * D.x; }
        }
        if (n > bestN) { bestN = n; best = b; side = sd; }
      }
      if (!best || bestN < 5) continue;
      // the right-hand side of travel along +s is (-dz, dx): if the other track lies there, this one runs backwards
      a.dir = side > 0 ? -1 : 1;
      best.dir = (-a.dir) as 1 | -1;
      // …unless both were digitised the same way round: the other one then runs with +s reversed too
      const sb = nearestOn(best.path, a.path.pts[0]).s, se = nearestOn(best.path, a.path.pts[a.path.pts.length - 1]).s;
      if (se < sb) best.dir = a.dir;
      a.pair = best; best.pair = a;
    }
    const geoFront = tramModule(true), geoMid = tramModule(false), geoOld = nostalgicTram();
    const r = rnd(1871);
    // (a single track with no pair, İstiklal's: one old tram, a single car, going up and back down the line;
    // two on one track would meet head on. Only the longest such line gets it.)
    const single = tracks.filter((t) => !t.pair).sort((a, b) => b.path.length - a.path.length)[0];
    for (const track of tracks) {
      const path = track.path;
      const old = !track.pair, nm = old ? 1 : MODS;
      const n = old ? (track === single ? 1 : 0) : Math.max(1, Math.floor(path.length / 1100));
      for (let k = 0; k < n; k++) {
        const mods: THREE.Mesh[] = [], movers: Mover[] = [];
        for (let m = 0; m < nm; m++) {
          const mesh = new THREE.Mesh(old ? geoOld : m === 0 || m === MODS - 1 ? geoFront : geoMid, material);
          if (m === MODS - 1) mesh.rotation.order = "YXZ";
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.matrixAutoUpdate = false;
          this.group.add(mesh);
          mods.push(mesh);
          const mv: Mover = { id: moverId(), kind: "tram", matrix: mesh.matrix, position: mesh.position, boxes: [{ half: [1.35, 1.75, MOD / 2], at: [0, 1.75, 0] }] };
          movers.push(mv);
          this.movers.push(mv);
        }
        const bodies = mods.map(() => {
          const body = new Body("tram", old ? 1.21 : 1.38, MOD / 2, movers[0].id);
          body.priority = 4;
          return body;
        });
        this.trams.push({ bodies, track, path, s: MOD * nm + ((k + r()) / n) * (path.length - 2 * MOD * nm), dir: track.dir || (r() < 0.5 ? 1 : -1), speed: 0, wait: 0, nextStop: 300 + r() * 300, mods, movers });
      }
    }
    // A mapped terminal may also carry a parked vehicle. Only start
    // trains whose complete footprints fit, including all trailing modules.
    this.trams = this.trams.filter(t => {
      if (this.pose(t, true)) { this.pose(t, false); return true; }
      this.group.remove(...t.mods);
      for (const mv of t.movers) this.movers.splice(this.movers.indexOf(mv), 1);
      return false;
    });
  }

  update(dt: number, badem: THREE.Vector3 | null, riding?: Mover | null) {
    for (const t of this.trams) {
      const L = MOD * t.mods.length;
      t.path.sample(t.s, this.p, this.d);
      if (t.dir < 0) this.d.negate();
      const blocked = !(riding && t.movers.includes(riding)) && inTheWay(this.p, this.d, badem, 9, 1.8);
      let target = 8;
      if (t.wait > 0) { t.wait -= dt; target = 0; if (t.wait <= 0) this.sound?.("tram", this.p); }
      if (blocked) { target = 0; if (!t.blocked) this.sound?.("tram", this.p); }
      t.blocked = blocked;
      const lead = t.bodies[0];
      if (Number.isFinite(lead.cell)) target = Math.min(target, this.space.limit(lead, target));
      const toEnd = t.dir > 0 ? t.path.length - t.s : t.s;
      if (toEnd < 40 || t.nextStop < 40) target = Math.min(target, 1.5 + Math.min(toEnd, t.nextStop) * 0.15);
      t.speed += (target - t.speed) * (1 - Math.exp(-(target < t.speed ? 2.2 : 0.8) * dt));
      const oldS = t.s, oldTrack = t.track, oldDir = t.dir, oldStop = t.nextStop, oldWait = t.wait;
      const step = t.speed * dt;
      t.s += t.dir * step;
      t.nextStop -= step;
      if (t.nextStop <= 0) { t.wait = 14; t.nextStop = 420 + Math.random() * 200; }
      // the front runs within [L, length] going +s and within [0, length − L] going −s
      const lo = t.dir > 0 ? L : 0, hi = t.dir > 0 ? t.path.length : t.path.length - L;
      if (t.s > hi || t.s < lo) {
        t.wait = 20;
        t.speed = 0;
        const pair = t.track.pair;
        if (pair && pair.dir) {
          // over the crossover onto the other track, heading back
          t.path.sample(Math.min(Math.max(t.s, 0), t.path.length), this.p);
          t.track = pair; t.path = pair.path; t.dir = pair.dir as 1 | -1;
          const s = nearestOn(pair.path, this.p).s;
          t.s = t.dir > 0 ? Math.max(s, L) : Math.min(s, pair.path.length - L);
        } else {
          // On a single line, the trailing end becomes the new front.
          t.s = Math.min(Math.max(t.s, lo), hi) - t.dir * L;
          t.dir = (t.dir * -1) as 1 | -1;
        }
      }
      // Check the entire train before committing any module on a bend.
      if (!this.pose(t, true)) {
        t.track = oldTrack; t.path = oldTrack.path; t.s = oldS; t.dir = oldDir;
        t.speed = 0; t.nextStop = oldStop; t.wait = oldWait;
      }
      this.pose(t, false);
    }
  }

  private pose(t: Tram, test: boolean) {
    // Modules trail behind the front along the track.
    const nm = t.mods.length;
    for (let m = 0; m < nm; m++) {
      const sm = t.s - t.dir * (m + 0.5) * MOD;
      t.path.sample(sm - t.dir * MOD * 0.45, this.p);
      t.path.sample(sm + t.dir * MOD * 0.45, this.q);
      const dx = this.q.x - this.p.x, dz = this.q.z - this.p.z, dy = this.q.y - this.p.y;
      const yaw = Math.atan2(dx, dz);
      this.p.lerp(this.q, 0.5);
      if (test) {
        if (!this.space.free(t.bodies[m], this.p.x, this.p.y, this.p.z, yaw, 0.03)) return false;
        continue;
      }
      this.space.place(t.bodies[m], this.p.x, this.p.y, this.p.z, yaw, t.speed);
      const mesh = t.mods[m];
      mesh.position.copy(this.p);
      mesh.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), yaw + (nm > 1 && m === nm - 1 ? Math.PI : 0), 0, "YXZ");
      mesh.updateMatrix();
    }
    return true;
  }
}

// ---------------------------------------------------------------- cars
export const CAR_COLORS = ["#f2c400", "#f2c400", "#f2c400", "#e8e8e8", "#c9ccd0", "#2a2d33", "#7a1f1f", "#2f4d6b", "#8a8d91", "#f4f4f2", "#3d5a40"].map(C);
const BUS_COLORS = ["#2f6fb5", "#c8302a", "#3b8c5a"].map(C); // İETT liveries (colour of the lower body)

interface Car {
  signal?: number;
  home: Street; route: Route; lane: number; s: number; speed: number; max: number; bus: boolean;
  color: THREE.Color; mv: Mover; body: Body; blocked: boolean; brake: boolean; roll: number; wait: number;
}

export class Cars {
  readonly group = new THREE.Group();
  readonly movers: Mover[] = [];
  private cars: Car[] = [];
  readonly network: Network;
  private random = rnd(1923);
  private shadows: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh[];
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private eul = new THREE.Euler();
  private qt = new THREE.Quaternion();
  private shadow = new THREE.Matrix4();
  private junctions = new Map<string, Car>();
  private frustum = new THREE.Frustum();
  private bounds = new THREE.Sphere();
  private projection = new THREE.Matrix4();

  constructor(profiles: RoadProfile[], k: number, centres: [number, number][] = [], terrain?: (x: number, z: number) => number,
    readonly space = new RoadSpace(), private sound?: Sound) {
    this.network = new Network(profiles, terrain, space.lanes);
    const { streets } = this.network, r = this.random;
    let total = 0, count = 0;
    const hero: Street[] = [];
    const sums = streets.map(s => {
      const main = s.road.c === ROAD.main;
      count += s.length * (main ? 9 : 2) * k / 1000;
      if (s.road.hero) for (let n = Math.round(s.length * 0.035 * k); n > 0; n--) hero.push(s);
      const [x, z] = s.road.pts[(s.start + s.end) >> 1];
      let near = Infinity;
      for (const [cx, cz] of centres) near = Math.min(near, (x - cx) ** 2 + (z - cz) ** 2);
      return total += s.length * (main ? 3 : 1) * (1 + 6 * Math.exp(-Math.sqrt(near) / 450));
    });
    const pick = () => {
      const x = r() * total;
      let lo = 0, hi = streets.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (sums[m] <= x) lo = m + 1; else hi = m; }
      return streets[lo];
    };
    let buses = 0;
    // Give the busiest streets first choice of safe spawn points. Use a
    // bounded number of retries even when a short street is already full.
    for (let i = 0; i < Math.round(count) + hero.length; i++) {
      let street = hero[i] ?? pick();
      const bus = street.bus && r() < 0.12, lane = Math.floor(r() * 4);
      const id = moverId(), body = new Body(bus ? "bus" : "car", bus ? 1.32 : 0.99, bus ? 6.06 : 2.18, id);
      const colors = bus ? BUS_COLORS : CAR_COLORS;
      const mv: Mover = {
        id, kind: "car", matrix: new THREE.Matrix4(), position: new THREE.Vector3(),
        boxes: bus ? [{ half: [1.25, 1.35, 6.0], at: [0, 1.65, 0] }] : [{ half: [0.88, 0.32, 2.15], at: [0, 0.62, 0] }, { half: [0.8, 0.24, 1.15], at: [0, 1.12, -0.2] }],
      };
      for (let j = 0; j < 12; j++) {
        if (j >= 3) street = pick();
        if (bus && !street.bus) continue;
        const route = this.network.route(street, street.road.oneway || r() < 0.5, lane, bus);
        const pad = bus ? 9.5 : 5.25;
        if (route.path.length < pad * 2) continue;
        const s = pad + r() * (route.path.length - 2 * pad);
        routePose(route, s, bus, this.p, this.d);
        if (!this.clear(body, 0.6)) continue;
        const c: Car = { home: street, route, lane, s, body, mv, bus, speed: 0, wait: 0, blocked: false, brake: false, roll: 0,
          max: (bus ? 0.8 : 1) * (0.8 + r() * 0.4), color: colors[Math.floor(r() * colors.length)] };
        this.commit(c);
        this.cars.push(c); this.movers.push(mv);
        if (bus) buses++;
        break;
      }
    }
    this.shadows = vehicleShade(this.group, Math.max(1, this.cars.length));
    this.bodies = [carGeometry(), carGeometry(true), carGeometry(false, true), busGeometry(), distantVehicle(false), distantVehicle(true)]
      .map((geometry, i) => {
        const capacity = Math.max(1, i === 3 || i === 5 ? buses : this.cars.length - buses);
        const mesh = batch(this.group, geometry, capacity, i < 4 ? movingPaint(geometry, capacity, i === 3) : undefined);
        mesh.castShadow = i < 4;
        return mesh;
      });
  }

  private clear(b: Body, margin = 0.08) {
    return this.space.free(b, this.p.x, this.p.y, this.p.z, Math.atan2(this.d.x, this.d.z), margin);
  }

  private commit(c: Car) {
    const yaw = Math.atan2(this.d.x, this.d.z);
    c.body.priority = c.route.street.road.c === ROAD.main ? 2 : 1;
    this.space.place(c.body, this.p.x, this.p.y, this.p.z, yaw, c.speed);
    this.eul.set(-Math.asin(THREE.MathUtils.clamp(this.d.y, -1, 1)), yaw, 0, "YXZ");
    c.mv.matrix.compose(this.p, this.qt.setFromEuler(this.eul), this.one);
    c.mv.position.copy(this.p);
  }

  // A route can end at the city boundary or a pinch point. Return to the
  // original street only when both poses are off camera and clear of Badem.
  private recycle(c: Car, camera: THREE.Vector3, cat: THREE.Vector3 | null, view?: THREE.Camera) {
    c.wait = 7;
    const unseen = (p: THREE.Vector3) => {
      if (cat && cat.distanceToSquared(p) < 36 ** 2) return false;
      if (!view) return p.distanceToSquared(camera) > 60 ** 2;
      this.bounds.set(p, c.body.length + 1);
      return p.distanceToSquared(camera) > 32 ** 2 && !this.frustum.intersectsSphere(this.bounds);
    };
    if (!unseen(c.mv.position)) return;
    const street = c.home;
    for (let i = 0; i < 5; i++) {
      const route = this.network.route(street, street.road.oneway || this.random() < 0.5, c.lane, c.bus);
      const pad = c.bus ? 9.5 : 5.25;
      if (route.path.length < pad * 2) continue;
      const s = pad + this.random() * (route.path.length - pad * 2);
      routePose(route, s, c.bus, this.p, this.d);
      if (!unseen(this.p) || !this.clear(c.body, 1.3)) continue;
      c.s = s; c.route = route; c.wait = 0; c.speed = 0; c.brake = false;
      this.commit(c);
      return;
    }
  }

  private advance(c: Car, dt: number, cat: THREE.Vector3 | null) {
    const { body, route, bus } = c;
    const remaining = route.path.length - c.s - (route.setback ?? 0);
    const turn = route.turn;
    // Leave the box clear until the whole vehicle fits on its outgoing lane.
    let yielding = false;
    if (turn && c.s < turn.at && turn.at-c.s < 20) {
      yielding = this.junctions.get(route.exit) !== c;
    }
    let target = c.max * (body.priority === 2 ? 9 : 5.5);
    if (turn) target = Math.min(target, Math.sqrt(turn.limit ** 2 + 6 * Math.max(0, turn.at - c.s)));
    else if (route.planned) target = Math.min(target, Math.sqrt(7 * Math.max(0, remaining - body.length - 0.5)));
    if (yielding && turn) target = Math.min(target, Math.sqrt(7 * Math.max(0, turn.at - c.s - body.length - 0.5)));
    this.d.set(body.dx, 0, body.dz);
    const blocked = inTheWay(c.mv.position, this.d, cat, body.length + 3 + c.speed * 1.25, body.width + 0.55);
    if (blocked && !c.blocked && this.random() < 0.6) this.sound?.("beep", c.mv.position);
    c.blocked = blocked;
    target = blocked ? 0 : this.space.limit(body, target);
    // A straight-line prediction can see a parked car beyond a tight bend.
    // Inch along the actual curve, still testing the full footprint below.
    if (!blocked && !yielding && c.wait > 2 && (turn || remaining > body.length + 1)) target = Math.max(target, 0.45);
    target = Math.min(target, c.signal ?? Infinity);
    c.brake = target < c.speed - 0.2 || target < 0.2;
    const speed = c.speed + THREE.MathUtils.clamp(target - c.speed, -(blocked ? 9 : 5) * dt, (bus ? 1.55 : 2.6) * dt);
    const distance = speed * dt;
    let s = c.s + distance;
    routePose(route, s, bus, this.p, this.d);
    const tooClose = cat && Math.abs(cat.y - this.p.y) < 1.1 &&
      Math.abs((cat.x - this.p.x) * this.d.z - (cat.z - this.p.z) * this.d.x) < body.width + 0.29 &&
      Math.abs((cat.x - this.p.x) * this.d.x + (cat.z - this.p.z) * this.d.z) < body.length + 0.38;
    if (!distance || tooClose || !this.clear(body)) {
      body.speed = c.speed = 0;
      c.brake = true;
      c.wait += dt;
      return;
    }
    if (turn && s >= turn.at + turn.path.length) {
      s = turn.resume + s - turn.at - turn.path.length;
      c.route = turn.next;
    }
    c.wait = speed < 0.5 ? c.wait + dt : 0; c.speed = speed; c.s = s;
    c.roll = (c.roll + distance / (bus ? 0.5 : 0.32)) % (2 * Math.PI);
    this.commit(c);
  }

  nearest(p: THREE.Vector3, r: number, n: number) {
    const out: { pos: THREE.Vector3; speed: number; bus: boolean; d: number }[] = [];
    for (const c of this.cars) {
      const q = c.mv.position;
      if (Math.abs(q.x - p.x) > r || Math.abs(q.z - p.z) > r) continue;
      const d = q.distanceTo(p);
      if (d < r) out.push({ pos: q, speed: c.speed / (c.max * (c.body.priority === 2 ? 9 : 5.5)), bus: c.bus, d });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, n);
  }

  update(dt: number, badem: THREE.Vector3 | null, camera: THREE.Vector3, range: number, view?: THREE.Camera, riding?: Mover | null) {
    if (view) this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse));
    // Admit one approach at a time where lanes converge. Decide before
    // advancing so a car already turning has priority over both queues.
    this.junctions.clear();
    for (const c of this.cars) {
      const { route, s } = c;
      const left = route.path.length - s;
      if (camera.distanceToSquared(c.mv.position) > (range + 45) ** 2) continue;
      c.signal = this.space.signals?.car(route,s,c.body.length,c.speed,Infinity);
      if (left > 25) continue;
      if (!route.planned) this.network.plan(route, c.lane, c.bus, this.random);
      if (!route.turn || (c.signal ?? Infinity) < Infinity) continue;
      // A blocked exit must not reserve the junction against another approach.
      const turn = route.turn;
      if (s < turn.at) {
        turn.next.path.sample(turn.resume + c.body.length + 0.8, this.p, this.d);
        if (!this.clear(c.body, 0.5)) continue;
      }
      const first = this.junctions.get(route.exit);
      if (!first || left < first.route.path.length - first.s) this.junctions.set(route.exit, c);
    }
    this.shadows.count = 0;
    for (const mesh of this.bodies) mesh.count = 0;
    for (const c of this.cars) {
      let d2 = camera.distanceToSquared(c.mv.position);
      if (d2 > (range + 45) ** 2) continue;
      if (dt > 0) {
        this.advance(c, Math.min(dt, 0.1), c.mv === riding ? null : badem);
        if (c.mv !== riding && ((c.wait > 8 && !Number.isFinite(c.signal)) || c.mv.position.distanceToSquared(camera) > (range + 45) ** 2)) {
          this.recycle(c, camera, badem, view);
          d2 = camera.distanceToSquared(c.mv.position);
        }
      }
      if (d2 > range * range) continue;
      const near = c.bus ? 3 : c.color.equals(CAR_COLORS[0]) ? 2 : c.mv.id % 2;
      const mesh = this.bodies[d2 > Math.min(140, range / 4) ** 2 ? (c.bus ? 5 : 4) : near];
      const motion = mesh.geometry.getAttribute("motion");
      if (motion) motion.setXYZ(mesh.count, Math.cos(c.roll), Math.sin(c.roll), Number(c.brake));
      mesh.setMatrixAt(mesh.count, c.mv.matrix);
      mesh.setColorAt(mesh.count++, c.color);
      if (d2 < 95 ** 2) {
        this.shadow.copy(c.mv.matrix).multiply(place(0, 0.027, 0, c.bus ? 1.91 : 1.31, 1, c.bus ? 7.56 : 2.88));
        this.shadows.setMatrixAt(this.shadows.count++, this.shadow);
      }
    }
    upload(this.shadows);
    for (const mesh of this.bodies) {
      upload(mesh);
      const motion = mesh.geometry.getAttribute("motion");
      if (motion instanceof THREE.InstancedBufferAttribute && mesh.count) {
        motion.clearUpdateRanges(); motion.addUpdateRange(0, mesh.count * 3); motion.needsUpdate = true;
      }
    }
  }
}
