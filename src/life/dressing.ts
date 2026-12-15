// Street dressing: lamp posts, bollards, benches, bins, İETT bus shelters, büfe kiosks, tea-garden tables
// and parked cars. Instanced per kind, drawn only near the camera. Solid pieces become one static
// collider so Badem can hop onto a car roof or a bench.
import * as THREE from "three";
import type { Tier } from "../engine/quality";
import type { CityIndex } from "../world/data";
import { laneCount, type RoadProfile } from "../world/ground";
import type { Lanes } from "../world/lanes";
import { Furniture, platform } from "../world/furniture";
import { stopGeometry, stopGlass } from "./stops";
import { bench } from "../world/bench";
import { Builder } from "../world/geom";
import { CYL, OCT, place } from "../world/shapes";
import type { WalkSpace } from "./walks";
import { edge } from "../world/sections";
import { Body, RoadSpace } from "./roadSpace";
import { rankSpaces } from "./parking";
import { Path, rnd } from "./path";
import { carGeometry, distantVehicle } from "./vehicles";
import { batch, painted, shade, upload } from "../world/instances";
import { CAR_COLORS } from "./traffic";

const C = (h: string) => new THREE.Color(h);
const ROAD = { main: 0, street: 1, ped: 3 };
/** indices into CAR_COLORS without the taxi yellow */
const PARKED = CAR_COLORS.map((c, i) => [c, i] as const).filter(([c]) => c.getHexString() !== "f2c400").map(([, i]) => i);

type Kind = "lamp" | "bollard" | "bench" | "bin" | "shelter" | "stop" | "kiosk" | "tea" | "car";

// geometry in a local frame: +z faces the street, y up, origin on the ground
function lampGeometry(distant = false) {
  const b = new Builder();
  const iron = C("#1f2b27"), glass = C("#fff1c4");
  if (distant) {
    b.box(0, 2.12, 0, 1, 0, 0.075, 2.12, 0.075, iron);
    b.box(0, 4.25, 0.36, 1, 0, 0.085, 0.05, 0.42, iron);
    b.box(0, 4.04, 0.62, 1, 0, 0.16, 0.18, 0.16, glass);
    return b.build();
  }
  b.add(OCT, place(0, 0.35, 0, 0.16, 0.7, 0.16), iron); // fluted base
  b.add(CYL[1], place(0, 2.3, 0, 0.065, 3.9, 0.065), iron);
  b.add(CYL[1], place(0, 4.25, 0.32, 0.03, 0.7, 0.03, 0, Math.PI / 2), iron); // the arm out over the pavement
  b.add(OCT, place(0, 4.05, 0.62, 0.17, 0.36, 0.17), glass); // lantern
  b.add(new THREE.CylinderGeometry(0.066, 0.238, 0.16, 8), place(0, 4.297, 0.62, 1, 1, 1), iron);
  b.add(OCT, place(0, 3.857, 0.62, 0.18, 0.048, 0.18), iron);
  for (const s of [-1, 1]) b.box(s * 0.161, 4.05, 0.62, 1, 0, 0.012, 0.208, 0.013, iron);
  for (const h of [0.1, 0.714]) b.add(OCT, place(0, h, 0, 0.173, 0.057, 0.173), C("#484c42"));
  return b.build();
}
function bollardGeometry() {
  const b = new Builder();
  const iron = C("#262a2e");
  b.add(CYL[1], place(0, 0.38, 0, 0.09, 0.76, 0.09), iron);
  b.add(OCT, place(0, 0.8, 0, 0.11, 0.1, 0.11), iron);
  return b.build();
}
function benchGeometry() {
  const b = new Builder();
  const wood = C("#8a5a34"), iron = C("#2b2f30");
  bench(b, 0, 0, 0, 0, 1, 0.8, wood, iron);
  return b.build();
}
function binGeometry() {
  const b = new Builder();
  const metal = C("#303c39");
  const shell = new THREE.LatheGeometry([[0.175, 0.04], [0.226, 0.68], [0.25, 0.71],
    [0.25, 0.76], [0.165, 0.77], [0.146, 0.69]].map(([x,y]) => new THREE.Vector2(x,y)), 10);
  b.add(shell, place(0, 0, 0, 1, 1, 1), C("#39574b"));
  b.add(CYL[0], place(0, 0.044, 0, 0.19, 0.112, 0.19), metal);
  b.add(CYL[0], place(0, 0.667, 0, 0.166, 0.024, 0.166), C("#171a18"));
  for (const x of [-0.22, 0.22]) b.box(x, 0.79, 0, 1, 0, 0.015, 0.133, 0.04, metal);
  b.add(new THREE.CylinderGeometry(0.16, 0.26, 0.052, 8), place(0, 0.93, 0, 1, 1, 1), metal);
  return b.build();
}
function kioskGeometry() {
  const b = new Builder();
  const white = C("#f2efe6"), red = C("#c8302a"), glass = C("#cfe3ea"), roof = C("#3a3f3c");
  b.box(0, 1.2, 0, 1, 0, 1.2, 1.2, 0.85, white, roof);
  b.box(0, 1.55, 0.86, 1, 0, 0.95, 0.45, 0.02, glass);
  b.box(0, 2.25, 1.05, 1, 0, 1.25, 0.05, 0.3, red); // awning
  b.box(0, 0.95, 1.05, 1, 0, 1.0, 0.04, 0.22, white); // counter
  b.box(0, 2.43, 0, 1, 0, 1.261, 0.062, 0.94, roof);
  for (const x of [-0.94, -0.343, 0.343, 0.94]) b.box(x, 1.545, 0.892, 1, 0, 0.023, 0.467, 0.018, roof);
  b.box(0, 0.122, 0, 1, 0, 1.208, 0.122, 0.858, roof);
  for (let i = -5; i <= 5; i++) b.box(i * 0.225, 2.168, 1.335, 1, 0, 0.1125, 0.068, 0.014, i % 2 ? red : white);
  return b.build();
}
function teaGeometry() {
  // a low tea-garden table with four stools
  const b = new Builder();
  const top = C("#c9b28a"), leg = C("#3b3229"), stool = C("#8a3a2a"), glass = C("#b5562a");
  b.add(CYL[1], place(0, 0.55, 0, 0.36, 0.04, 0.36), top);
  b.add(CYL[0], place(0, 0.27, 0, 0.04, 0.54, 0.04), leg);
  const tea = new THREE.LatheGeometry([[0.032, 0], [0.024, 0.029], [0.017, 0.054], [0.027, 0.088], [0, 0.088]].map(([x, y]) => new THREE.Vector2(x, y)), 7);
  b.add(CYL[1], place(0, 0.026, 0, 0.198, 0.052, 0.198), leg);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.4;
    b.add(CYL[0], place(Math.cos(a) * 0.62, 0.36, Math.sin(a) * 0.62, 0.16, 0.06, 0.16), stool);
    b.add(CYL[0], place(Math.cos(a) * 0.62, 0.17, Math.sin(a) * 0.62, 0.03, 0.34, 0.03), leg);
    b.add(CYL[0], place(Math.cos(a) * 0.62, 0.019, Math.sin(a) * 0.62, 0.12, 0.038, 0.12), leg);
    const x = Math.cos(a) * 0.209, z = Math.sin(a) * 0.209;
    b.add(OCT, place(x, 0.577, z, 0.063, 0.014, 0.063), C("#f9ecd3"));
    b.add(tea, place(x, 0.584, z, 1, 1, 1), glass);
  }
  return b.build();
}

/** Half extents (x along, y, z toward street) and centre height of each solid kind's collision box. */
const SOLID: Partial<Record<Kind, [number, number, number, number, number?, number?][]>> = {
  car: [[2.15, 0.42, 0.88, 0.52], [1.15, 0.24, 0.8, 1.12]],
  bench: [[0.8, 0.03, 0.22, 0.45]],
  shelter: [[1.87, 0.068, 0.77, 2.35], [1.18, 0.028, 0.21, 0.45, 0, -0.35], [1.72, 1.08, 0.044, 1.14, 0, -0.65], [0.062, 1.04, 0.57, 1.23, -1.72, -0.08]],
  kiosk: [[1.2, 1.2, 0.85, 1.2]],
  tea: [[0.36, 0.28, 0.36, 0.28]],
  bin: [[0.22, 0.43, 0.22, 0.43]],
};
/** Draw distance (m) per kind at High; scaled by tier. */
const RANGE: Record<Kind, number> = { lamp: 650, bollard: 180, bench: 260, bin: 200, shelter: 310, stop: 190, kiosk: 450, tea: 300, car: 450 };
const TIER_RANGE: Record<Tier["name"], number> = { lowest: 0.4, low: 0.55, medium: 0.75, high: 1, ultra: 1.35 };

interface Set { kind: Kind; mesh: THREE.InstancedMesh; taxi?: THREE.InstancedMesh; far?: THREE.InstancedMesh; items: number[]; colors?: THREE.Color[]; cidx?: number[]; pitch?: number[] } // items: x, y, z, yaw

export class Dressing {
  readonly group = new THREE.Group();
  readonly traffic: RoadSpace;
  /** Whether street furniture (a bench, bin, shelter, kiosk or tea table) stands within r metres of (x, z). */
  occupied: (x: number, z: number, r: number) => boolean = () => false;
  /** static collision triangles (positions only) for Physics */
  readonly collision: THREE.BufferGeometry;
  private sets: Set[] = [];
  private glass?: THREE.InstancedMesh;
  private shadows = shade(this.group, 1024);
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastHeight = Infinity;
  private scale = 1;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);

  constructor(idx: CityIndex, profiles: RoadProfile[], roads: Lanes, material: THREE.Material, tier: Tier, space: WalkSpace, ground?: (x: number, z: number) => number, readonly furniture = new Furniture()) {
    this.traffic = new RoadSpace(roads);
    const r = rnd(4242);
    const items: Record<Kind, number[]> = { lamp: [], bollard: [], bench: [], bin: [], shelter: [], stop: [], kiosk: [], tea: [], car: [] };
    this.occupied = furniture.occupied;
    const trunks = new Set<number>();
    const treeKey = (x: number, z: number) => Math.floor(x) * 65536 + Math.floor(z);
    for (let i = 0; i < idx.trees.length; i += 3) trunks.add(treeKey(idx.trees[i]/10, idx.trees[i+1]/10));
    const carCol: number[] = [];
    const carPitch: number[] = [];
    // (solemn places, Anıtkabir and the parliament, get no kiosks or tea tables anywhere in their grounds)
    const calm = idx.hotspots.filter((h) => h.calm);
    const quiet = (x: number, z: number) => calm.some((h) => Math.hypot(h.pos[0] - x, h.pos[1] - z) < h.calm!);
    const busy: [number, number][] = idx.hotspots.filter((h) => h.at && !h.calm).map((h) => h.pos);
    for (let i = 0; i < (idx.piers ?? []).length; i += 2) busy.push([idx.piers[i] / 10, idx.piers[i + 1] / 10]);
    const nearBusy = (x: number, z: number, d: number) => busy.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < d);
    // zebra crossings: keep them clear
    const xing = new Set<string>();
    const ck = (x: number, z: number) => `${Math.round(x / 6)},${Math.round(z / 6)}`;
    for (const line of idx.crossings ?? []) for (let i = 0; i < line.length; i += 2) {
      const x = line[i] / 10, z = line[i + 1] / 10;
      for (const dx of [-6, 0, 6]) for (const dz of [-6, 0, 6]) xing.add(ck(x + dx, z + dz));
    }
    const P = new THREE.Vector3(), D = new THREE.Vector3(), band = new THREE.Vector2();
    // a point beside the path at distance s, `off` metres to the side (+ right of travel); yaw faces the path
    // carriageways and tram tracks: nothing but parked cars may stand on them (a lamp placed at one
    // way's edge can land on the next way, as on the Galata Bridge where footway, road and tram overlap)
    const RC = 12, roadGrid = new Map<string, [RoadProfile, number][]>();
    for (const pr of profiles) {
      if (!(pr.c === ROAD.main || pr.c === ROAD.street || pr.c === 2 || pr.c === 5)) continue;
      for (let i = 1; i < pr.pts.length; i++) {
        const [ax, az] = pr.pts[i - 1], [bx, bz] = pr.pts[i];
        for (const [x, z] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2], [bx, bz]]) {
          const id = `${Math.floor(x / RC)},${Math.floor(z / RC)}`;
          const l = roadGrid.get(id);
          if (!l) roadGrid.set(id, [[pr, i]]); else if (l[l.length - 1][0] !== pr || l[l.length - 1][1] !== i) l.push([pr, i]);
        }
      }
    }
    // the tram's tracks: no car parks on a street the tram runs along (İstiklal's cobbled ends)
    const tramPts = new Set<string>();
    for (const pr of profiles) if (pr.c === 5) for (let i = 1; i < pr.pts.length; i++) {
      const [ax, az] = pr.pts[i - 1], [bx, bz] = pr.pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3);
      for (let k = 0; k <= n; k++) tramPts.add(`${Math.floor((ax + ((bx - ax) * k) / n) / 6)},${Math.floor((az + ((bz - az) * k) / n) / 6)}`);
    }
    const nearTram = (x: number, z: number) => { const cx = Math.floor(x / 6), cz = Math.floor(z / 6); for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (tramPts.has(`${cx + dx},${cz + dz}`)) return true; return false; };
    let current: RoadProfile | null = null;
    const onRoad = (x: number, z: number, margin: number) => {
      const cx = Math.floor(x / RC), cz = Math.floor(z / RC);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [pr, i] of roadGrid.get(`${cx + dx},${cz + dz}`) ?? []) {
        if (pr === current) continue;
        const [ax, az] = pr.pts[i - 1], [bx, bz] = pr.pts[i];
        const ddx = bx - ax, ddz = bz - az, l2 = ddx * ddx + ddz * ddz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * ddx + (z - az) * ddz) / l2));
        if (Math.hypot(ax + ddx * u - x, az + ddz * u - z) < pr.hw * Math.max(pr.wf[i - 1], pr.wf[i]) + margin) return true;
      }
      return false;
    };
    const put = (k: Kind, path: Path, s: number, off: number, along = false) => {
      path.sample(s, P, D);
      const len = Math.hypot(D.x, D.z) || 1;
      const nx = -D.z / len, nz = D.x / len; // right-hand normal
      if (current?.section && k !== "car") {
        const i = path.seg(s), side = Math.sign(off);
        const u = (s - path.along[i]) / (path.along[i + 1] - path.along[i] || 1);
        off += side * (edge(current, i, side) * (1 - u) + edge(current, i + 1, side) * u - current.hw);
      }
      const x = P.x + nx * off, z = P.z + nz * off;
      if (k !== "car" && !space.clear(x, P.y, z, current?.bridge, k !== "bollard" && k !== "lamp")) return false;
      if (xing.has(ck(x, z))) return false;
      if ((k === "kiosk" || k === "tea") && quiet(x, z)) return false;
      if (k !== "car" && onRoad(x, z, k === "lamp" || k === "bollard" ? 0.25 : 0.5)) return false;
      // parked cars stand on their own street only, never across another one (a street that runs straight
      // over a junction would park cars in the middle of the crossing street); a hero street's keep the
      // mouths of the side streets clear
      if (k === "car") {
        if (onRoad(x, z, current?.park ? 3 : 0.4) || nearTram(x, z)) return false;
        // A centre on the asphalt can still leave a bumper across the pavement on a bend.
        for (const d of [-2.15, 2.15]) {
          const ax = x + nz * d, az = z - nx * d;
          if (xing.has(ck(ax, az)) || !roads.contains(ax + nx, az + nz, false) ||
              !roads.contains(ax - nx, az - nz, false)) return false;
        }
      }
      const yaw = along ? Math.atan2(D.x, D.z) : Math.atan2(-nx * Math.sign(off), -nz * Math.sign(off));
      const y = ground ? ground(x, z) : P.y;
      if (k !== "car") {
        if (!furniture.fits(k, x, z)) return false;
        const w = k === "shelter" ? 1.87 : k === "bench" ? 0.8 : k === "kiosk" ? 1.21 : k === "tea" ? 0.78 : 0;
        const depth = k === "shelter" ? 0.77 : k === "kiosk" ? 0.88 : k === "bench" ? 0.25 : k === "tea" ? 0.78 : 0;
        const cx = Math.cos(yaw), sx = Math.sin(yaw);
        for (const u of w ? [-w, 0, w] : [0]) for (const v of depth ? [-depth, depth] : [0]) {
          const a = x + cx*u + sx*v, b = z - sx*u + cx*v;
          if (trunks.has(treeKey(a, b)) || xing.has(ck(a, b))) return false;
          if (w && (!space.clear(a, y, b, current?.bridge, true) || (ground && Math.abs(ground(a, b)-y) > 0.16))) return false;
        }
        furniture.add(k, x, y, z, yaw);
      }
      if (k === "car") {
        const b = new Body("parked", 0.99, 2.18);
        if (!this.traffic.free(b, x, y, z, yaw, 0.2)) return false;
        this.traffic.place(b, x, y, z, yaw);
      }
      items[k].push(x, y, z, yaw);
      // (a parked car lies along the slope of the street: level, its ends would float or dig in on a hill)
      if (k === "car") carPitch.push(-Math.asin(THREE.MathUtils.clamp(D.y, -1, 1)));
      return true;
    };

    for (const [a, b] of idx.busStops ?? []) {
      const cx = Math.floor(a / (10 * RC)), cz = Math.floor(b / (10 * RC));
      const segments: [RoadProfile, number][] = [];
      for (let i = cx-2; i <= cx+2; i++) for (let j = cz-2; j <= cz+2; j++)
        segments.push(...roadGrid.get(`${i},${j}`) ?? []);
      const match = platform(a/10, b/10, segments);
      if (!match) continue;
      const { road, i, u, side } = match;
      current = road;
      const path = Path.fromProfile(road);
      const s = path.along[i-1]*(1-u) + path.along[i]*u;
      if (!put("shelter", path, s, side*(road.hw+1.44))) put("stop", path, s, side*(road.hw+0.72));
    }
    for (const pr of profiles) {
      current = pr;
      if (pr.total < 20) continue;
      const path = Path.fromProfile(pr);
      const L = path.length, main = pr.c === ROAD.main, street = pr.c === ROAD.street, ped = pr.c === ROAD.ped;
      const busyHere = nearBusy(pr.pts[0][0], pr.pts[0][1], 450);
      // (on bridges the lamps stand on the footways only)
      if (((main || street) && !pr.bridge) || (ped && pr.hw > 1.5)) {
        // lamp posts on the pavement edge; both sides of main roads, alternating on streets
        const step = main ? 26 : 30;
        let side = 1;
        for (let s = 8 + r() * 10; s < L - 6; s += step + r() * 6) {
          // (a broad pedestrian street or square runs from wall to wall: its lamps stand inside its edge)
          const edge = ped && pr.hw >= 3 ? pr.hw - 0.9 : pr.hw + 0.45;
          if (main) { put("lamp", path, s, edge); put("lamp", path, s + step / 2, -edge); }
          else { if (!put("lamp", path, s, side * edge)) put("lamp", path, s, -side * edge); side = -side; }
        }
      }
      if (pr.bridge) continue;
      if ((main || street) && L > 30 && (busyHere ? r() < 0.55 : r() < 0.18)) {
        // a run of bollards keeping cars off the pavement
        const side = r() < 0.5 ? 1 : -1, s0 = 8 + r() * Math.max(1, L - 30), n = 6 + Math.floor(r() * 12);
        for (let k = 0; k < n && s0 + k * 1.7 < L - 6; k++) put("bollard", path, s0 + k * 1.7, side * (pr.hw + 0.46));
      }
      if (ped && pr.hw >= 1.2) {
        for (let s = 10 + r() * 20; s < L - 8; s += 28 + r() * 30) {
          const side = r() < 0.5 ? 1 : -1, edge = pr.hw >= 3 ? pr.hw - 1.1 : pr.hw + 0.35;
          if (put("bench", path, s, side * edge) && r() < 0.45) put("bin", path, s + 1.3, side * edge);
        }
      }
      if ((main || street) && !main && L > 25) for (let s = 15 + r() * 40; s < L - 10; s += 70 + r() * 60) put("bin", path, s, (r() < 0.5 ? 1 : -1) * (pr.hw + 0.6));
      // Keep both ends inside the local lane band, including on narrowing streets.
      const lanes = laneCount(pr);
      if (pr.park && pr.oneway && lanes > 1) {
        for (let s = 12 + r() * 4; s < L - 12; s += 5.4 + r() * 0.9) {
          if (r() < 0.12) { s += 2 + r() * 5; continue; }
          const { x, y } = path.laneEdges(pr, s, band);
          const off = y - (y - x) / lanes / 2;
          if ((y - x) / lanes < 2.4) continue;
          if (put("car", path, s, off, true)) carCol.push(r() < 0.06 ? 0 : PARKED[Math.floor(r() * PARKED.length)]);
        }
      }
      // Outside a designated bay, leave room for every moving lane.
      if (street && !pr.park && (pr.oneway ? lanes === 1 && pr.hw >= 2.2 : pr.hw >= 5.4)) {
        const sides = pr.oneway ? [-1] : [-1, 1];
        for (const side of sides) for (let s = 9 + r() * 4; s < L - 9; s += 5.9 + r() * 1.1) {
          if (r() < 0.3) { s += 3 + r() * 8; continue; } // gaps: doorways, a missing car
          const { x, y } = path.laneEdges(pr, s, band);
          if (y - x < (pr.oneway ? 4.4 : 6.4 * lanes)) continue;
          const off = side < 0 ? x + 1.1 : y - 1.1;
          if (put("car", path, s, off, true)) {
            const yaw = items.car.length - 1;
            if (side < 0 && r() < 0.5) { items.car[yaw] += Math.PI; carPitch[carPitch.length - 1] *= -1; } // parked either way round
            carCol.push(r() < 0.08 ? 0 : PARKED[Math.floor(r() * PARKED.length)]); // the odd taxi; mostly private cars
          }
        }
      }
    }
    // tea gardens and kiosks by the sights and piers, on the nearest wide footway or square
    // (squares and broad footways; not a shopping street from wall to wall like İstiklal, where tables in
    // the middle of the crowd would make every shop front a café)
    const wide = profiles.filter((p) => p.c === ROAD.ped && p.hw >= 3.5 && p.hw < 6 && p.total > 25 && !p.bridge);
    for (const [bx, bz] of busy) {
      let best: { pr: RoadProfile; i: number; d: number } | null = null;
      for (const pr of wide) for (let i = 0; i < pr.pts.length; i++) {
        const d = Math.hypot(pr.pts[i][0] - bx, pr.pts[i][1] - bz);
        if (d > 25 && d < 220 && (!best || d < best.d)) best = { pr, i, d };
      }
      if (!best) continue;
      current = best.pr;
      const path = Path.fromProfile(best.pr), s0 = best.pr.along[best.i];
      // (on the square or footway itself, along its edge: past the edge would be a wall or a shop door)
      put("kiosk", path, Math.min(path.length - 3, s0 + 6), best.pr.hw - 1.4);
      const side = -1, n = 4 + Math.floor(r() * 5);
      for (let k = 0; k < n; k++) put("tea", path, Math.max(2, Math.min(path.length - 2, s0 - 4 + (k >> 1) * 1.9)), side * (best.pr.hw - 0.8 - (k & 1) * 1.6));
    }

    // Rank positions describe the intended queue. Use the nearest checked
    // spaces along that street instead of adding a second row across a junction.
    for (const { taxi } of idx.parks ?? []) if (taxi?.cars.length) {
      for (const i of rankSpaces(taxi, items.car)) {
        carCol[i] = 0;
        const yaw = i * 4 + 3;
        if (Math.cos(items.car[yaw] - taxi.cars[2] / 100) < 0) {
          items.car[yaw] += Math.PI;
          carPitch[i] *= -1;
        }
      }
    }

    // instanced sets
    const geos: Record<Kind, () => THREE.BufferGeometry> = { lamp: lampGeometry, bollard: bollardGeometry, bench: benchGeometry, bin: binGeometry, shelter: () => stopGeometry(true), stop: () => stopGeometry(false), kiosk: kioskGeometry, tea: teaGeometry, car: carGeometry };
    for (const k of Object.keys(items) as Kind[]) {
      const n = items[k].length / 4;
      if (!n) continue;
      const mesh = new THREE.InstancedMesh(geos[k](), k === "car" ? painted : material, n);
      mesh.frustumCulled = false;
      mesh.castShadow = k !== "bollard";
      mesh.receiveShadow = true;
      mesh.count = 0;
      const set: Set = { kind: k, mesh, items: items[k] };
      if (k === "car") {
        const taxis = carCol.filter(c => c === 0).length;
        if (taxis) set.taxi = batch(this.group, carGeometry(false, true), taxis);
        set.colors = CAR_COLORS; set.cidx = carCol; set.pitch = carPitch;
        set.far = batch(this.group, distantVehicle(false), n);
      }
      if (k === "lamp") set.far = batch(this.group, lampGeometry(true), n, material);
      if (k === "shelter") {
        const { g, m } = stopGlass();
        this.glass = batch(this.group, g, n, m);
        this.glass.instanceMatrix = mesh.instanceMatrix;
      }
      this.sets.push(set);
      this.group.add(mesh);
    }

    // one static collider for the solid pieces
    const tris: number[] = [];
    const corner = (x: number, z: number, yaw: number, ax: number, az: number): [number, number] => {
      // local x runs along the street (perpendicular to the facing direction), local z toward the street
      const c = Math.cos(yaw), s = Math.sin(yaw);
      return [x + ax * c + az * s, z - ax * s + az * c];
    };
    for (const k of Object.keys(SOLID) as Kind[]) {
      const it = items[k];
      for (let i = 0; i < it.length; i += 4) {
        const [x, y, z, yaw] = [it[i], it[i + 1], it[i + 2], it[i + 3]];
        for (const [hx, hy, hz, cy, ox = 0, oz = 0] of SOLID[k]!) {
          // cars are laid along the street (their local z is the direction of travel): swap the extents
          const [ex, ez] = k === "car" ? [hz, hx] : [hx, hz];
          const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => corner(x, z, yaw, ox + a * ex, oz + b * ez));
          const y0 = y + cy - hy, y1 = y + cy + hy;
          const V = (j: number, yy: number) => [pts[j][0], yy, pts[j][1]];
          const quad = (a: number[], b: number[], c: number[], d: number[]) => tris.push(...a, ...b, ...c, ...a, ...c, ...d);
          quad(V(0, y1), V(1, y1), V(2, y1), V(3, y1));
          for (let j = 0; j < 4; j++) quad(V(j, y0), V((j + 1) % 4, y0), V((j + 1) % 4, y1), V(j, y1));
        }
      }
    }
    this.collision = new THREE.BufferGeometry();
    this.collision.setAttribute("position", new THREE.Float32BufferAttribute(tris, 3));
    this.setTier(tier);
  }

  setTier(t: Tier) { this.scale = TIER_RANGE[t.name]; this.last.set(1e9, 0, 0); }

  get counts(): Record<string, number> { return Object.fromEntries(this.sets.map((s) => [s.kind, s.items.length / 4])); }

  /** Draw what is near `at` (cheap; re-filtered only after the camera has moved a little). */
  update(at: THREE.Vector3, height: number) {
    const moved = Math.hypot(at.x - this.last.x, at.z - this.last.z);
    if (moved < 25 && Math.abs(height - this.lastHeight) < 25) return;
    this.lastHeight = height;
    this.last.copy(at);
    this.shadows.count = 0;
    for (const set of this.sets) {
      const R = RANGE[set.kind] * this.scale, R2 = R * R;
      const it = set.items;
      set.mesh.count = 0;
      if (set.far) set.far.count = 0;
      if (set.taxi) set.taxi.count = 0;
      const detail = set.kind === "lamp" ? 48 + 60 * this.scale : 100 + 60 * this.scale;
      if (height < R) for (let i = 0; i < it.length; i += 4) {
        const dx = it[i] - at.x, dz = it[i + 2] - at.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > R2) continue;
        const near = set.taxi && set.cidx![i / 4] === 0 ? set.taxi : set.mesh;
        const mesh = set.far && d2 + height * height > detail ** 2 ? set.far : near;
        const n = mesh.count++;
        this.p.set(it[i], it[i + 1], it[i + 2]);
        if (set.pitch) this.q.setFromEuler(this.e.set(set.pitch[i / 4], it[i + 3], 0, "YXZ"));
        else this.q.setFromAxisAngle(this.up, it[i + 3]);
        mesh.setMatrixAt(n, this.m.compose(this.p, this.q, this.one));
        if (set.colors) mesh.setColorAt(n, set.colors[set.cidx![i / 4]]);
        if (height < 100 && d2 < 100 ** 2 && this.shadows.count < this.shadows.instanceMatrix.count) {
          const size = SOLID[set.kind]?.[0];
          const w = set.kind === "car" ? 1.31 : size ? size[0] * 1.43 : 0.35;
          const d = set.kind === "car" ? 2.88 : size ? size[2] * 1.82 : 0.35;
          this.shadows.setMatrixAt(this.shadows.count++, this.m.multiply(place(0, 0.021, 0, w, 1, d)));
        }
      }
      if (set.kind === "shelter" && this.glass) {
        this.glass.count = set.mesh.count;
        this.glass.visible = this.glass.count > 0;
      }
      upload(set.mesh);
      if (set.far) upload(set.far);
      if (set.taxi) upload(set.taxi);
    }
    upload(this.shadows);
  }
}
