// Build only lanes that traffic actually uses. Each path runs in the direction
// of travel, with the fitted width, cross slope and parking strip already applied.
import * as THREE from "three";
import { laneCount, type RoadProfile } from "../world/ground";
import { Lanes } from "../world/lanes";
import { driveableRuns, sectionNormals } from "../world/sections";
import { ROAD } from "../world/streets";
import { drivingRoads } from "../world/underpasses";
import { Path } from "./path";

export interface Street {
  road: RoadProfile;
  start: number;
  end: number;
  length: number;
  a: string;
  b: string;
  lanes: number;
  paths: Map<number, Path>;
  bus: boolean;
}

export interface Route {
  path: Path;
  street: Street;
  exit: string;
  turn?: { path: Path; at: number; next: Route; resume: number; limit: number };
  planned: boolean;
  setback?: number; // distance to the edge of a crossing road at a dead end
  kerb?: number; // two-wheelers keep a narrow margin inside the fitted edge
}

export class Network {
  readonly streets: Street[] = [];
  private nodes = new Map<string, Street[]>();

  constructor(profiles: RoadProfile[], private terrain?: (x: number, z: number) => number, private lanes = new Lanes(profiles)) {
    const key = (x: number, z: number) => `${Math.round(x / 2)},${Math.round(z / 2)}`;
    const short: Street[] = [];
    for (const road of drivingRoads(profiles)) {
      const connector = road.c === ROAD.main && road.oneway && road.total <= 16;
      if (road.c > ROAD.street || road.total < (connector ? 4 : 8)) continue;
      for (const [start, end] of driveableRuns(road)) {
        const a = key(...road.pts[start]), b = key(...road.pts[end]);
        const length = road.along[end] - road.along[start], lanes = laneCount(road);
        // At a merge, a three-lane one-way can taper to a single lane.
        // A bus may continue there if the fitted carriageway still holds it.
        const required = road.oneway ? 2.85 : 2.7 * lanes;
        const bus = road.c === ROAD.main && length > 16 && road.phi.every((hi, i) => hi - road.plo[i] >= required);
        const street = { road, start, end, length, a, b, lanes, paths: new Map(), bus };
        if (connector) short.push(street);
        if (length < 8) continue;
        this.streets.push(street);
        for (const k of road.oneway ? [a] : [a, b]) {
          const l = this.nodes.get(k);
          if (l) l.push(street); else this.nodes.set(k, [street]);
        }
      }
    }

    // OSM can split a straight avenue into pieces shorter than a bus.
    // Follow a short link only to a matching onward lane, working back from
    // the far end. Never use a sub-8 m piece as a separate spawn street.
    for (let pass = 0; pass < 4; pass++) {
      let added = false;
      for (const s of short) {
        if (s.bus || s.a === s.b || s.road.hasPinch) continue;
        const p = s.road, [x,z] = p.pts[s.end], [ax,az] = p.pts[s.start];
        const next = this.nodes.get(s.b)?.find(q => {
          if (!q.bus || !q.road.oneway || q.road.bridge !== p.bridge || q.lanes !== s.lanes) return false;
          const [u,v] = q.road.pts[q.start], [bx,bz] = q.road.pts[q.start+1];
          return Math.hypot(u-x,v-z) < 0.1 && Math.abs(p.ys[s.end]-q.road.ys[q.start]) < 0.3 &&
            (x-ax)*(bx-u)+(z-az)*(bz-v) > 0.95*s.length*Math.hypot(bx-u,bz-v);
        });
        if (!next || !p.phi.every((hi,i) => hi-p.plo[i] >= 2.85)) continue;
        s.bus = true;
        if (s.length < 8) {
          const list = this.nodes.get(s.a) ?? [];
          list.push(s);
          this.nodes.set(s.a, list);
        }
        added = true;
      }
      if (!added) break;
    }

    // A side road can end midway along a through road. Add onward routes
    // at those junctions without splitting the through lane or counting it twice.
    const exits = new Map<string, number>();
    for (const s of this.streets) {
      exits.set(s.b, s.road.ys[s.end]);
      if (!s.road.oneway) exits.set(s.a, s.road.ys[s.start]);
    }
    for (const s of this.streets) {
      const { road } = s;
      for (let i = s.start + 1; i < s.end; i++) {
        if (road.below && i > road.below[0] && i < road.below[1]) continue;
        const node = key(...road.pts[i]), height = exits.get(node);
        if (height === undefined || Math.abs(height - road.ys[i]) > 2 || node === s.a || node === s.b) continue;
        const list = this.nodes.get(node) ?? [];
        if (list.some(other => other.road === road)) continue;
        const length = road.along[s.end] - road.along[i];
        if (length > 8) list.push({ ...s, start: i, a: node, length, paths: new Map() });
        if (!road.oneway && s.length - length > 8)
          list.push({ ...s, end: i, b: node, length: s.length - length, paths: new Map() });
        this.nodes.set(node, list);
      }
    }
  }

  route(street: Street, forward: boolean, choice: number, bus: boolean, kerb?: number): Route {
    const { road, start, end, lanes, paths } = street;
    const mid = Math.round(lanes / 2);
    const first = road.oneway || !forward ? 0 : mid;
    const last = road.oneway ? lanes - Number(!!road.park && lanes > 1) : forward ? lanes : mid;
    const lane = lanes === 1 ? 0 : first + choice % Math.max(1, last - first);
    const key = (kerb ? 100 + kerb : lane * 2 + 1 + Number(bus)) * (forward ? 1 : -1);
    let path = paths.get(key);
    if (!path) {
      const normals = sectionNormals(road), pts: THREE.Vector3[] = [];
      for (let i = start; i <= end; i++) {
        const [x, z] = road.pts[i], lo = road.plo[i], hi = road.phi[i];
        const room = kerb ?? (bus ? 1.36 : 1.04);
        let d = lo + (hi - lo) * (lane + 0.5) / lanes;
        if (road.oneway && lanes === 1 && road.c === ROAD.street && road.hw >= 2.2)
          d += THREE.MathUtils.clamp((hi - lo - 2.2) / 2, 0, 1.1);
        if (kerb) d = forward ? hi - kerb : lo + kerb;
        d = hi - lo < 2 * room ? (hi + lo) / 2 : THREE.MathUtils.clamp(d, lo + room, hi - room);
        const px = x + normals[i][0] * d, pz = z + normals[i][1] * d;
        const inside = road.below && i > road.below[0] && i < road.below[1];
        const dy = this.terrain && !road.bridge && !inside ? this.terrain(px, pz) - this.terrain(x, z) : 0;
        pts.push(new THREE.Vector3(px, road.ys[i] + dy, pz));
      }
      path = new Path(forward ? pts : pts.reverse());
      paths.set(key, path);
    }
    return { street, path, kerb, exit: forward ? street.b : street.a, planned: false };
  }

  // Connect the two offset lanes before the front reaches the junction.
  // Arc length along the curve keeps the vehicle moving at its actual speed.
  plan(route: Route, choice: number, bus: boolean, random: () => number, allow?: (p: RoadProfile) => boolean) {
    route.planned = true;
    const { street, exit, path } = route;
    const options = (this.nodes.get(exit) ?? []).filter(s => s.road !== street.road && (!bus || s.bus) && (!allow || allow(s.road)));
    const u = new THREE.Vector3(), v = new THREE.Vector3();
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    while (options.length) {
      const s = options.splice(Math.floor(random() * options.length), 1)[0];
      const next = this.route(s, s.a === exit, choice, bus, route.kerb);
      // A wide arc can clip the inside kerb of a narrow junction. Try a later
      // turn before ruling it out. The lane grid is shared with pedestrians.
      for (const trim of bus ? [9, 6] : [5, 3, 2]) {
        const at = path.length - Math.min(trim, path.length * 0.4);
        const resume = Math.min(trim, next.path.length * 0.4);
        path.sample(at, a, u);
        next.path.sample(resume, b, v);
        const dot = u.dot(v);
        if (dot < -0.65 || (bus && dot < -0.1) || Math.abs(a.y - b.y) > 3 || a.distanceTo(b) < 1) continue;
        const arm = a.distanceTo(b) * (dot < 0.7 ? 0.42 : 1 / 3);
        const curve = new THREE.CubicBezierCurve3(a, a.clone().addScaledVector(u, arm), b.clone().addScaledVector(v, -arm), b);
        const points = curve.getPoints(10);
        const bridge = street.road.bridge;
        if (points.some(p => !this.lanes.contains(p.x, p.z, bridge, -0.25) &&
          (bridge === s.road.bridge || !this.lanes.contains(p.x, p.z, s.road.bridge, -0.25)))) continue;
        route.turn = { at, path: new Path(points), next, resume, limit: dot > 0.9 ? 12 : dot > 0.5 ? 6 : 3.6 };
        return;
      }
    }
    // A rider may reach a boulevard it cannot join. The mapped end is in
    // the middle of the boulevard, so stop short of its nearest edge.
    path.sample(path.length,a,u);
    let setback = 0;
    for (const next of this.nodes.get(exit) ?? []) {
      if (next.road === street.road) continue;
      const i = next.a === exit ? next.start : next.end;
      const j = i === next.start ? i+1 : i-1;
      const p = next.road;
      if (Math.abs(p.ys[i]-a.y)>2) continue;
      const dx = p.pts[j][0]-p.pts[i][0], dz = p.pts[j][1]-p.pts[i][1];
      const sine = Math.abs(dx*u.z-dz*u.x)/(Math.hypot(dx,dz) || 1);
      if (sine>0.4) setback = Math.max(setback,Math.max(-p.plo[i],p.phi[i])/sine);
    }
    route.setback = Math.min(setback,path.length*0.55);
  }
}

// The wheelbase spans multiple short map segments. Sample both axles so the
// body turns progressively even at tightly spaced points on the same street.
const rear = new THREE.Vector3(), front = new THREE.Vector3();
function point(route: Route, u: number, out: THREE.Vector3) {
  const t = route.turn;
  if (!t || u < t.at) return route.path.sample(u, out);
  if (u <= t.at + t.path.length) return t.path.sample(u - t.at, out);
  return t.next.path.sample(t.resume + u - t.at - t.path.length, out);
}

export function routePose(route: Route, s: number, bus: boolean, p: THREE.Vector3, d: THREE.Vector3) {
  const axle = bus ? 3.67 : 1.35;
  point(route, s, p);
  point(route, s - axle, rear);
  point(route, s + axle, front);
  d.subVectors(front, rear).normalize();
}
