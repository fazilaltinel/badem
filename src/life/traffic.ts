// The T1 tram on its OSM tracks, and cars, yellow taxis and İETT buses wandering the street network.
// Traffic keeps to the right and stops for Badem when she is in the way.
import * as THREE from "three";
import { driveableRuns } from "../world/sections";
import { laneCount, type RoadProfile } from "../world/ground";
import { Builder } from "../world/geom";
import { batch, shade, upload } from "../world/instances";
import { busGeometry, carGeometry, distantVehicle } from "./vehicles";
import { CYL, place } from "../world/shapes";
import { moverId, type Mover } from "./mover";
import { chain, Path, rnd } from "./path";
import { audio } from "../audio/audio";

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
interface Tram { track: Track; path: Path; s: number; dir: 1 | -1; speed: number; wait: number; nextStop: number; mods: THREE.Mesh[]; movers: Mover[]; blocked?: boolean }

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

  constructor(profiles: RoadProfile[], material: THREE.Material) {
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
        this.trams.push({ track, path, s: MOD * nm + ((k + r()) / n) * (path.length - 2 * MOD * nm), dir: track.dir || (r() < 0.5 ? 1 : -1), speed: 0, wait: 0, nextStop: 300 + r() * 300, mods, movers });
      }
    }
  }

  update(dt: number, badem: THREE.Vector3 | null) {
    for (const t of this.trams) {
      const L = MOD * t.mods.length;
      t.path.sample(t.s, this.p, this.d);
      if (t.dir < 0) this.d.negate();
      const blocked = inTheWay(this.p, this.d, badem, 9, 1.8);
      let target = 8;
      if (t.wait > 0) { t.wait -= dt; target = 0; if (t.wait <= 0) audio.play("tram", this.p); }
      if (blocked) { target = 0; if (!t.blocked) audio.play("tram", this.p); }
      t.blocked = blocked;
      const toEnd = t.dir > 0 ? t.path.length - t.s : t.s - L;
      if (toEnd < 40 || t.nextStop < 40) target = Math.min(target, 1.5 + Math.min(toEnd, t.nextStop) * 0.15);
      t.speed += (target - t.speed) * (1 - Math.exp(-(target < t.speed ? 2.2 : 0.8) * dt));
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
          t.s = Math.min(Math.max(t.s, lo), hi);
          t.dir = (t.dir * -1) as 1 | -1;
        }
      }
      // modules trail behind the front along the track
      const nm = t.mods.length;
      for (let m = 0; m < nm; m++) {
        const sm = t.s - t.dir * (m + 0.5) * MOD;
        t.path.sample(sm - t.dir * MOD * 0.45, this.p);
        t.path.sample(sm + t.dir * MOD * 0.45, this.q);
        const mesh = t.mods[m];
        mesh.position.addVectors(this.p, this.q).multiplyScalar(0.5);
        const dx = this.q.x - this.p.x, dz = this.q.z - this.p.z, dy = this.q.y - this.p.y;
        mesh.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz) + (nm > 1 && m === nm - 1 ? Math.PI : 0), 0, "YXZ");
        mesh.updateMatrix();
      }
    }
  }
}

// ---------------------------------------------------------------- cars
export const CAR_COLORS = ["#f2c400", "#f2c400", "#f2c400", "#e8e8e8", "#c9ccd0", "#2a2d33", "#7a1f1f", "#2f4d6b", "#8a8d91", "#f4f4f2", "#3d5a40"].map(C);
const BUS_COLORS = ["#2f6fb5", "#c8302a", "#3b8c5a"].map(C); // İETT liveries (colour of the lower body)

interface Car { e: number; lane: number; dir: 1 | -1; s: number; speed: number; max: number; bus: boolean; color: THREE.Color; mv: Mover; blocked?: boolean }

export class Cars {
  readonly group = new THREE.Group();
  get movers(): Mover[] { return this.cars.map((c) => c.mv); }
  private cars: Car[] = [];

  /** The n cars nearest `p` within r metres: where they are, how fast they go (0…1 of their top speed), buses. */
  nearest(p: THREE.Vector3, r: number, n: number): { pos: THREE.Vector3; speed: number; bus: boolean }[] {
    const out: { pos: THREE.Vector3; speed: number; bus: boolean; d: number }[] = [];
    for (const c of this.cars) {
      const q = c.mv.position;
      if (Math.abs(q.x - p.x) > r || Math.abs(q.z - p.z) > r) continue;
      const d = q.distanceTo(p);
      if (d < r) out.push({ pos: q, speed: c.speed / c.max, bus: c.bus, d });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, n);
  }
  private band = new THREE.Vector2();
  private edges: { path: Path; start: number; road: RoadProfile; a: string; b: string; c: number; oneway: boolean; lanes: number; park: boolean; hero: boolean }[] = [];
  private nodes = new Map<string, number[]>();
  private shadows: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh[];
  private m = new THREE.Matrix4();
  private qt = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private eul = new THREE.Euler();

  constructor(profiles: RoadProfile[], k: number, centres: [number, number][] = [], private terrain?: (x: number, z: number) => number) {
    const key = (x: number, z: number) => `${Math.round(x / 2)},${Math.round(z / 2)}`;
    for (const p of profiles) {
      if ((p.c !== ROAD.main && p.c !== ROAD.street) || p.total < 8) continue;
      const lanes = laneCount(p);
      for (const [start, end] of driveableRuns(p)) {
        const a = key(...p.pts[start]), b = key(...p.pts[end]);
        const path = p.hasPinch ? new Path(p.pts.slice(start, end + 1).map(([x, z], j) => new THREE.Vector3(x, p.ys[start + j], z))) : Path.fromProfile(p);
        const i = this.edges.push({ path, start, road: p, a, b, c: p.c, oneway: p.oneway, lanes, park: !!p.park && p.oneway && lanes > 1, hero: !!p.hero }) - 1;
        for (const k of [a, b]) { const l = this.nodes.get(k); if (l) l.push(i); else this.nodes.set(k, [i]); }
      }
    }
    // as many cars as the city's roads carry: about 7 per km of main road and 2 per km of street (× k)
    let mainKm = 0, streetKm = 0;
    for (const e of this.edges) { if (e.c === ROAD.main) mainKm += e.path.length / 1000; else streetKm += e.path.length / 1000; }
    const count = Math.round((mainKm * 9 + streetKm * 2) * k);
    // busier in the centres (the sights): a big avenue there carries far more than one at the edge of town
    const weights = this.edges.map((e) => {
      const m = e.path.length / 2, p = new THREE.Vector3();
      e.path.sample(m, p);
      const near = centres.length ? Math.min(...centres.map(([x, z]) => Math.hypot(x - p.x, z - p.z))) : 1e9;
      return e.path.length * (e.c === ROAD.main ? 3 : 1) * (1 + 6 * Math.exp(-near / 450));
    });
    const total = weights.reduce((a, b) => a + b, 0);
    const r = rnd(1923);
    const pick = () => { let x = r() * total; for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) <= 0) return i; return 0; };
    let nCar = 0, nBus = 0;
    // and the hero streets, among the busiest in town, get theirs on top: about 35 cars a kilometre
    const heroE = this.edges.map((e, i) => [e, i] as const).filter(([e]) => e.hero);
    const heroCars: number[] = [];
    for (const [e, i] of heroE) for (let n = Math.round((e.path.length / 1000) * 35 * k); n > 0; n--) heroCars.push(i);
    for (let i = 0; i < count + heroCars.length; i++) {
      const e = i < count ? pick() : heroCars[i - count];
      const bus = this.edges[e].c === ROAD.main && r() < 0.12;
      const main = this.edges[e].c === ROAD.main;
      const mv: Mover = {
        id: moverId(), kind: "car", matrix: new THREE.Matrix4(), position: new THREE.Vector3(),
        boxes: bus ? [{ half: [1.25, 1.35, 6.0], at: [0, 1.65, 0] }] : [{ half: [0.88, 0.32, 2.15], at: [0, 0.62, 0] }, { half: [0.8, 0.24, 1.15], at: [0, 1.12, -0.2] }],
      };
      if (bus) nBus++; else nCar++;
      this.cars.push({ e, lane: Math.floor(r() * 4), dir: this.edges[e].oneway || r() < 0.5 ? 1 : -1, s: r() * this.edges[e].path.length, speed: 0, max: (main ? 9 : 5.5) * (0.8 + r() * 0.4) * (bus ? 0.8 : 1), bus, color: CAR_COLORS[0], mv });
    }
    for (const c of this.cars) {
      const colors = c.bus ? BUS_COLORS : CAR_COLORS;
      c.color = colors[Math.floor(r() * colors.length)];
    }
    this.shadows = shade(this.group, Math.max(1, this.cars.length));
    this.bodies = [carGeometry(), carGeometry(true), carGeometry(false, true), busGeometry(), distantVehicle(false), distantVehicle(true)]
      .map((geometry, i) => {
        const mesh = batch(this.group, geometry, Math.max(1, i === 3 || i === 5 ? nBus : nCar));
        mesh.castShadow = i < 4;
        return mesh;
      });
  }

  private respawn(): number {
    for (let t = 0; t < 20; t++) { const i = Math.floor(Math.random() * this.edges.length); if (this.edges[i].path.length > 40) return i; }
    return 0;
  }

  update(dt: number, badem: THREE.Vector3 | null, camera: THREE.Vector3, range: number) {
    this.shadows.count = 0;
    for (const mesh of this.bodies) mesh.count = 0;
    for (const c of this.cars) {
      const e = this.edges[c.e];
      e.path.sample(c.s, this.p, this.d);
      if (c.dir < 0) this.d.negate();
      const blocked = inTheWay(this.p, this.d, badem, c.bus ? 11 : 7, 2.2);
      if (blocked && !c.blocked && Math.random() < 0.6) audio.play("beep", this.p); // "a cat in the road!"
      c.blocked = blocked;
      const target = blocked ? 0 : c.max;
      c.speed += (target - c.speed) * (1 - Math.exp(-(target < c.speed ? 4 : 1) * dt));
      c.s += c.dir * c.speed * dt;
      if (c.s < 0 || c.s > e.path.length) {
        // at a junction: carry on into another street (or turn round at a dead end)
        const node = c.s < 0 ? e.a : e.b;
        const over = c.s < 0 ? -c.s : c.s - e.path.length;
        // never into a one-way street against its direction
        const options = (this.nodes.get(node) ?? []).filter((i) => i !== c.e && (!this.edges[i].oneway || this.edges[i].a === node));
        if (options.length) {
          const n = options[Math.floor(Math.random() * options.length)];
          const ne = this.edges[n];
          c.e = n;
          if (ne.a === node) { c.dir = 1; c.s = Math.min(over, ne.path.length); } else { c.dir = -1; c.s = Math.max(ne.path.length - over, 0); }
        } else if (!e.oneway) { c.dir = (c.dir * -1) as 1 | -1; c.s = Math.min(Math.max(c.s, 0), e.path.length); }
        else { c.e = this.respawn(); c.dir = 1; c.s = 0; } // a one-way that leads nowhere followable: carry on from another street
      }
      const ee = this.edges[c.e];
      ee.path.sample(c.s, this.p, this.d);
      if (c.dir < 0) this.d.negate();
      // in a lane of the free part of the road (a footway or tram track mapped alongside can cover its
      // edge): one-way streets use all their lanes, two-way ones the right-hand half
      const { road, path, lanes } = ee;
      const { x: left, y: right } = path.laneEdges(road, c.s, this.band, ee.start);
      const mid = Math.round(lanes / 2);
      const first = ee.oneway || c.dir < 0 ? 0 : mid;
      const end = ee.oneway ? lanes - Number(ee.park) : c.dir > 0 ? lanes : mid;
      const lane = first + c.lane % Math.max(1, end - first);
      const room = c.bus ? 1.35 : 1.05;
      let off = lanes === 1 ? (left + right) / 2 : left + (right - left) * (lane + 0.5) / lanes;
      // Leave a car's width at the left kerb on streets with parallel parking.
      if (ee.oneway && lanes === 1 && ee.c === ROAD.street && road.hw >= 2.2)
        off += THREE.MathUtils.clamp((right - left - 2.2) / 2, 0, 1);
      off = right - left < 2 * room ? (left + right) / 2 : THREE.MathUtils.clamp(off, left + room, right - room);
      const x = this.p.x, z = this.p.z;
      const lateral = off * c.dir / (Math.hypot(this.d.x, this.d.z) || 1);
      this.p.x -= this.d.z * lateral; this.p.z += this.d.x * lateral;
      // Follow the cross-slope at the lane, leaving elevated bridge decks level.
      if (this.terrain && !road.bridge) this.p.y += this.terrain(this.p.x, this.p.z) - this.terrain(x, z);
      this.eul.set(-Math.asin(THREE.MathUtils.clamp(this.d.y, -1, 1)), Math.atan2(this.d.x, this.d.z), 0, "YXZ");
      this.qt.setFromEuler(this.eul);
      this.m.compose(this.p, this.qt, this.one);
      c.mv.matrix.copy(this.m);
      c.mv.position.copy(this.p);
      const d2 = camera.distanceToSquared(this.p);
      if (d2 > range * range) continue;
      const near = c.bus ? 3 : c.color.equals(CAR_COLORS[0]) ? 2 : c.mv.id % 2;
      const mesh = this.bodies[d2 > Math.min(140, range / 4) ** 2 ? (c.bus ? 5 : 4) : near];
      mesh.setMatrixAt(mesh.count, this.m);
      mesh.setColorAt(mesh.count++, c.color);
      if (d2 < 95 ** 2) {
        this.m.multiply(place(0, 0.027, 0, c.bus ? 1.91 : 1.31, 1, c.bus ? 7.56 : 2.88));
        this.shadows.setMatrixAt(this.shadows.count++, this.m);
      }
    }
    upload(this.shadows);
    for (const mesh of this.bodies) upload(mesh);
  }
}
