import * as THREE from "three";
import type { Terrain, Underpass } from "./data";
import { Excavation } from "./excavation";
import { Builder, type V3 } from "./geom";
import type { RoadProfile } from "./ground";
import { sectionNormals } from "./sections";

export interface Bore {
  road: RoadProfile;
  start: number;
  entrance: number;
  exit: number;
  end: number;
}

// Keep the surface network intact for pavements, buildings and pedestrians.
// Cars and riders get one continuous directed street, including both approaches.
export function connect(profiles: RoadProfile[], links: Underpass[], t: Terrain) {
  for (const link of links) {
    const a = profiles[link.from], b = profiles[link.to];
    const pts = a.pts.slice(), entrance = pts.length-1;
    for (let k = 2; k < link.p.length; k += 2) {
      const [x, z] = pts[pts.length-1], dx = link.p[k]/10-x, dz = link.p[k+1]/10-z;
      const n = Math.ceil(Math.hypot(dx,dz)/5);
      for (let i = 1; i <= n; i++) pts.push([x+dx*i/n, z+dz*i/n]);
    }
    const exit = pts.length-1;
    pts.push(...b.pts.slice(1));
    let total = 0;
    const along = pts.map(([x,z], i) => i ? total += Math.hypot(x-pts[i-1][0],z-pts[i-1][1]) : 0);
    // Leave the junctions at either end flat. Heights are estimates from the
    // surface DEM. Keep a full bus height of clearance below the crossing.
    let start = entrance, end = exit;
    // Give footbridges above the approach enough headroom. Keep at least
    // two surface segments for lane transitions on short connectors.
    while (start > 2 && along[entrance]-along[start] < 75) start--;
    while (end < pts.length-3 && along[end]-along[exit] < 75) end++;
    const depth = 5.6;
    const ys = pts.map(([x,z], i) => {
      if (i <= start) return a.ys[i];
      if (i >= end) return b.ys[i-exit];
      if (i >= entrance && i <= exit) return t.height(x,z)-depth;
      const lo = i < entrance ? start : exit, hi = i < entrance ? entrance : end;
      const u = (along[i]-along[lo])/(along[hi]-along[lo]);
      const y0 = lo === start ? a.ys[start] : t.height(...pts[lo])-depth;
      const y1 = hi === end ? b.ys[end-exit] : t.height(...pts[hi])-depth;
      return y0 + (y1-y0)*u;
    });
    const hw = link.lanes*1.6;
    const band = (side: "plo" | "phi", sign: number) => pts.map((_, i) => {
      if (i <= start) return a[side][i];
      if (i >= end) return b[side][i-exit];
      // Pavements can taper over an approach as its lanes merge at the exit.
      const kerb = i <= entrance ? a[side][i] : i >= exit ? b[side][i-exit] : sign*hw;
      return sign * Math.min(hw, Math.abs(kerb));
    });
    const road: RoadProfile = { c: a.c, oneway: true, bridge: false, lanes: link.lanes, hw,
      pts, ys, along, total, lo: -hw, hi: hw, plo: band("plo",-1), phi: band("phi",1),
      np: new Uint8Array(pts.length), wf: pts.map(() => 1), rampW: [], ends: [0,0],
      startNormal: a.startNormal, endNormal: b.endNormal, below: [start,end] };
    a.bore = { road, start, entrance, exit, end };
    a.cut = [start, entrance];
    b.cut = [0, end-exit];
  }
}

export function drivingRoads(profiles: RoadProfile[]) {
  return profiles.filter(p => !p.cut || p.bore).map(p => p.bore?.road ?? p);
}

const asphalt = new THREE.Color("#595b60"), paint = new THREE.Color("#e4dfcd");
const stone = new THREE.Color("#ada69c"), top = new THREE.Color("#d4cdbf"), base = new THREE.Color("#696866");
const liner = new THREE.Color("#847f78"), soffit = new THREE.Color("#514e4d"), lamp = new THREE.Color("#fff1c8");

export function buildPassage(bore: Bore, t: Terrain, cuts: Excavation, solid: Builder, b: Builder) {
  const { road, start, entrance, exit, end } = bore;
  const { pts, ys, along, lanes } = road;
  const normals = sectionNormals(road);
  for (let j = start; j < end; j++) {
    const covered = j >= entrance && j < exit;
    const point = (i: number, u: number, h = 0, surface = false): V3 => {
      const [cx,cz] = pts[i], [nx,nz] = normals[i];
      const x = cx+nx*u, z = cz+nz*u;
      const y = surface ? t.height(x,z) : ys[i] + (i === start || i === end ? t.height(x,z)-t.height(cx,cz) : 0);
      return [x,y+h,z];
    };
    const width = (i: number, s: number) => s < 0 ? road.plo[i] : road.phi[i];
    const A = point(j,road.plo[j]), B = point(j,road.phi[j]);
    const C = point(j+1,road.phi[j+1]), D = point(j+1,road.plo[j+1]);
    if (!covered) cuts.add([A,B,C,D]);
    solid.quad(A,B,C,D,asphalt);
    const fade = Math.min(along[j]-along[entrance],along[exit]-along[j+1]);
    const dim = covered ? 0.45 + 0.34*Math.exp(-fade/12) : 1;
    b.quad(A,B,C,D,asphalt.clone().multiplyScalar(dim));
    for (let n = 0; n <= lanes; n++) {
      if (n && n !== lanes && (j-start)%2) continue;
      const offset = (i: number) => THREE.MathUtils.lerp(road.plo[i]+0.24,road.phi[i]-0.24,n/lanes);
      const a = offset(j), c = offset(j+1);
      b.quad(point(j,a-0.055,0.025),point(j,a+0.055,0.025),point(j+1,c+0.055,0.025),
        point(j+1,c-0.055,0.025),paint.clone().multiplyScalar(dim));
    }
    for (const s of [-1,1]) {
      const a = width(j,s), c = width(j+1,s);
      const foot = point(j,a), toe = point(j+1,c);
      const high = point(j,a,covered ? 4.65 : 0.64,!covered);
      const far = point(j+1,c,covered ? 4.65 : 0.64,!covered);
      solid.quad(foot,toe,far,high,stone);
      b.quad(foot,toe,far,high,covered ? liner : stone);
      b.quad(point(j,a-0.012*s),point(j+1,c-0.012*s),point(j+1,c-0.012*s,0.32),point(j,a-0.012*s,0.32),base);
      if (covered) {
        b.quad(point(j,a-0.02*s,1),point(j+1,c-0.02*s,1),point(j+1,c-0.02*s,1.11),point(j,a-0.02*s,1.11),top);
        if (j%2 === 0) b.quad(point(j,a-0.35*s,4.62),point(j,a-0.55*s,4.62),
          point(j+1,c-0.55*s,4.62),point(j+1,c-0.35*s,4.62),lamp);
      } else {
        const outer = point(j,a+0.27*s,0.64,true), last = point(j+1,c+0.27*s,0.64,true);
        b.quad(high,far,last,outer,top);
        b.quad(outer,last,point(j+1,c+0.27*s,-0.35,true),point(j,a+0.27*s,-0.35,true),stone);
        solid.quad(high,far,last,outer,top);
      }
    }
    if (covered) {
      const roof = [A,B,C,D].map(([x,y,z]): V3 => [x,y+4.65,z]);
      b.quad(roof[0],roof[1],roof[2],roof[3],soffit);
      solid.quad(roof[0],roof[1],roof[2],roof[3],soffit);
      for (const i of [j,j+1]) if (i === entrance || i === exit) {
        const l = road.plo[i], r = road.phi[i];
        const a = point(i,l,4.65), c = point(i,r,4.65), d = point(i,r,0.64,true), e = point(i,l,0.64,true);
        b.quad(a,c,d,e,stone);
        solid.quad(a,c,d,e,stone);
      }
    }
  }
}
