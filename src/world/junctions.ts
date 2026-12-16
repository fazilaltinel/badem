import { Color } from "three";
import type { CityIndex, Terrain } from "./data";
import type { Builder, V3 } from "./geom";
import type { RoadProfile } from "./ground";
import type { Lanes } from "./lanes";
import { edge, sectionNormals, walkWidth } from "./sections";

type Arm = { dx: number; dz: number; left: number; right: number; angle: number; paved: boolean; run: number; profile: RoadProfile; index: number };
type Pt = [number, number];
export interface Corner { x: number; z: number; h: number; arc: Pt[]; kerb: boolean }
const asphalt = new Color("#616369"), stone = new Color("#c6b9a5"), shadow = new Color("#968c80");

// Pair neighbouring arms in angular order. Only an actual shared point can
// create a corner. A bridge or the covered part of a tunnel never joins it.
export function corners(profiles: RoadProfile[], lanes: Lanes) {
  const nodes = new Map<string, Arm[]>();
  const key = (x: number,z: number) => Math.round(x*10)+","+Math.round(z*10);
  for (const p of profiles) if (!p.bridge && p.c <= 1) {
    for (const i of [0,p.pts.length-1]) nodes.set(key(...p.pts[i]),[]);
  }
  // (a passage that ends at a street's start is one of that junction's roads: its mouth stays open)
  const joining = profiles.flatMap(p => p.bore?.joins ? [p.bore.road] : []);
  for (const p of [...profiles, ...joining]) {
    if (p.bridge || p.c > 1 || p.hasPinch) continue;
    const ends = joining.includes(p);
    for (let i = ends ? p.pts.length-1 : 0; i < p.pts.length; i++) {
      if (p.cut && i >= p.cut[0] && i <= p.cut[1]) continue;
      const [x,z] = p.pts[i], list = nodes.get(key(x,z));
      if (!list) continue;
      for (const s of [-1,1]) {
        if (!p.pts[i+s]) continue;
        const dx = p.pts[i+s][0]-x, dz = p.pts[i+s][1]-z, len = Math.hypot(dx,dz);
        if (len < 0.2) continue;
        const run = s > 0 ? p.total-p.along[i] : p.along[i];
        const j = Math.max(0,Math.min(i+2*s,p.pts.length-1));
        list.push({ profile:p, index:i, dx: dx/len, dz: dz/len, angle: Math.atan2(dz,dx), left: edge(p,i,-s),
          right: edge(p,i,s), paved: !!(walkWidth(p,j,1) || walkWidth(p,j,-1)), run });
      }
    }
  }
  const result: Corner[] = [];
  for (const [id,arms] of nodes) {
    if (arms.length < 2) continue;
    // Leave the box clear on the through road as well as the side street.
    if (arms.length >= 3) for (const arm of arms) arm.profile.np[arm.index] = 1;
    const [x,z] = id.split(",").map(v => Number(v)/10);
    arms.sort((a,b) => a.angle-b.angle);
    for (let i = 0; i < arms.length; i++) {
      const a = arms[i], b = arms[(i+1)%arms.length];
      const cross = a.dx*b.dz-a.dz*b.dx, dot = a.dx*b.dx+a.dz*b.dz;
      const u = a.right, v = b.left;
      if (Math.min(u,v) < 1) continue;
      if (cross < -0.12) {
        // Outside of a bend where the two square ribbon ends leave a gap.
        const arc: Pt[] = [[x-a.dz*u,z+a.dx*u], [x+b.dz*v,z-b.dx*v]];
        result.push({ x,z,h: 0.12,arc,kerb: false });
        continue;
      }
      if (arms.length < 3 || cross < 0.66 || dot > 0.5) continue;
      const along = (v+u*dot)/cross, back = (u+v*dot)/cross;
      const r = Math.min(2.6,u*0.65,v*0.65,a.run-along,b.run-back);
      if (r < 0.7 || Math.min(along,back) < 0) continue;
      const cx = x+a.dx*along-a.dz*u, cz = z+a.dz*along+a.dx*u;
      const arc: Pt[] = [];
      for (let k = 0; k <= 4; k++) {
        const t = k/4, l = (1-t)**2*r, m = t*t*r;
        arc.push([cx+l*a.dx+m*b.dx, cz+l*a.dz+m*b.dz]);
      }
      // Exclude through lanes and narrow forks from raised edging.
      const kerb = a.paved && b.paved && !arc.some(([X,Z]) => lanes.contains(X,Z,false,-0.12));
      result.push({ x: cx, z: cz, h: 0.14, arc, kerb });
    }
  }
  return result;
}

export function layCorner(c: Corner, t: Terrain, b: Builder, draw: boolean) {
  const point = (x: number,z: number,h: number): V3 => [x,t.height(x,z)+h,z];
  const centre = point(c.x,c.z,c.h);
  if (!c.kerb) {
    let last = point(...c.arc[0],c.h);
    for (let i=1;i<c.arc.length;i++) {
      const next = point(...c.arc[i],c.h);
      b.tri(centre,next,last,asphalt);
      last = next;
    }
    return;
  }
  // Use the same normal on both sides of a join. The kerb fades into
  // the adjoining paving and the back slopes down to the ground.
  const rim = c.arc.map(([x,z],i) => {
    const [X,Z] = c.arc[Math.min(c.arc.length-1,i+1)];
    const [u,v] = c.arc[Math.max(0,i-1)];
    const l = Math.hypot(X-u,Z-v) || 1;
    const dx = (Z-v)/l, dz = (u-X)/l;
    const h = c.h+(i && i<c.arc.length-1 ? 0.11 : 0.003);
    return [point(x,z,c.h),point(x,z,h),point(x+dx*0.26,z+dz*0.26,h),
      point(x+dx*1.18,z+dz*1.18,-0.025)];
  });
  for (let i=1;i<rim.length;i++) {
    const [a,left,p,back] = rim[i-1], [d,right,q,end] = rim[i];
    b.tri(centre,d,a,asphalt);
    if (draw) {
      b.quad(a,d,right,left,shadow);
      b.quad(left,right,q,p,stone);
    } else b.quad(a,d,q,p,stone);
    b.quad(p,q,end,back,stone);
  }
}

// Raised central edges follow the mapped clockwise-in-screen-space inner
// kerb. Drop any section where another road crosses the ring.
export function islands(idx: CityIndex, profiles: RoadProfile[], lanes: Lanes, t: Terrain, b: Builder) {
  const point = (x: number,z: number,h: number): V3 => [x,t.height(x,z)+h,z];
  for (const ri of idx.roundabouts ?? []) {
    const p = profiles[ri], n = sectionNormals(p);
    if (p.bridge || p.cut) continue;
    const at = (i: number, d: number, h: number) => {
      const w = edge(p,i,-1)+d;
      return point(p.pts[i][0]-n[i][0]*w,p.pts[i][1]-n[i][1]*w,h);
    };
    for (let i = 1; i < p.pts.length; i++) {
      const a = at(i-1,0.06,0.24), d = at(i,0.06,0.24);
      if ([a,d].some(v => lanes.contains(v[0],v[2],false,-0.12))) continue;
      b.quad(at(i-1,0.06,0),at(i,0.06,0),d,a,shadow);
      b.quad(a,d,at(i,0.48,0.21),at(i-1,0.48,0.21),stone);
      b.quad(at(i-1,0.48,0.21),at(i,0.48,0.21),at(i,0.65,0),at(i-1,0.65,0),shadow);
    }
  }
  for (const index of idx.refuges ?? []) {
    const line = idx.crossings![index];
    const x = line[0]/10, z = line[1]/10, dx = line.at(-2)!/10-x, dz = line.at(-1)!/10-z;
    const length = Math.hypot(dx,dz);
    if (length < 8) continue;
    const ux = dx/length, uz = dz/length;
    // A median must separate two carriageways. Keep the crossing itself flush.
    let start = -1, road = false;
    for (let s = 0; s < length; s += 0.3) {
      if (!lanes.contains(x+ux*s,z+uz*s,false)) {
        if (road && start < 0) start = s;
        continue;
      }
      road = true;
      if (start >= 0 && s-start >= 1.2) {
        const m = (start+s)/2, w = Math.min(1.4,(s-start)/2-0.25);
        for (const side of [-1,1]) {
          const a = x+ux*m-side*uz*2.1, c = z+uz*m+side*ux*2.1;
          if (!lanes.contains(a,c,false,w+0.1)) b.box(a,t.height(a,c)+0.09,c,ux,uz,w,0.115,0.38,shadow,stone);
        }
      }
      start = -1;
    }
  }
}
