import * as THREE from "three";
import type { CityIndex } from "../world/data";
import type { RoadProfile } from "../world/ground";
import type { Lanes } from "../world/lanes";
import { Builder } from "../world/geom";
import { batch, upload } from "../world/instances";
import type { Route } from "./driving";

type Junction = { x: number; z: number; dx: number; dz: number; offset: number; walk: boolean; dual: boolean };
type Stop = { junction: Junction; s: number; dir: number; phase: number };
type Head = { stop: Stop; matrix: THREE.Matrix4; line: THREE.Matrix4 };
const red = new THREE.Color("#ff3925"), amber = new THREE.Color("#ffac1c"), green = new THREE.Color("#32ea92");

// A simulated clock shared by all approaches. Three seconds amber followed
// by two seconds with all vehicles held before the conflicting phase.
export function signalPhase(time: number, phase: number, dual: boolean, walk: boolean) {
  const vehicle = dual ? 60 : 30;
  const t = time % (vehicle + (walk ? 34 : 0));
  const local = t - phase*30;
  return { light: local < 0 || local >= 28 ? 0 : local >= 25 ? 1 : 2,
    walkLeft: t >= vehicle ? vehicle+32-t : 0 };
}

function housing() {
  const b = new Builder({ wall: false, pat: false });
  const metal = new THREE.Color("#444844"), black = new THREE.Color("#222420");
  b.box(0,1.29,0,1,0,0.045,1.29,0.045,metal);
  b.box(0,0.18,0,1,0,0.085,0.18,0.085,black);
  b.box(0,2.79,0,1,0,0.195,0.525,0.115,black);
  for (const y of [2.47,2.79,3.11]) b.box(0,y+0.143,0.18,1,0,0.154,0.02,0.086,metal);
  return b.build();
}

export class Signals {
  readonly group = new THREE.Group();
  private stops = new Map<RoadProfile, Stop[]>();
  private crossings = new Map<number[], Junction>();
  private heads: Head[] = [];
  private time = 0;
  private refresh = 0;
  private posts: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private lines: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private origin = new THREE.Vector3();

  constructor(idx: CityIndex, profiles: RoadProfile[], lanes: Lanes, height: (x:number,z:number)=>number,
    occupied?: (x:number,z:number,r:number)=>boolean) {
    const nodes: Junction[] = [];
    const nearby = (x:number,z:number) => nodes.find(j => (x-j.x)**2+(z-j.z)**2 < 26**2);
    // A signal node on a road denotes the control point. Infer a pole on
    // the right kerb, never on the centreline or in a neighbouring lane.
    const add = (p: RoadProfile, x:number,z:number,direction:number, group?: Junction) => {
      if (p.bridge || p.c > 1 || p.cut || p.hasPinch) return;
      let best = 6**2, s = 0, i = -1, dx = 0, dz = 0;
      for (let k = 1; k < p.pts.length; k++) {
        const [a,b] = p.pts[k-1], [u,v] = p.pts[k], l = p.along[k]-p.along[k-1];
        if (l < 0.01) continue;
        const t = THREE.MathUtils.clamp(((x-a)*(u-a)+(z-b)*(v-b))/(l*l),0,1);
        const d = (x-a-t*(u-a))**2+(z-b-t*(v-b))**2;
        if (d < best) { best=d; s=p.along[k-1]+t*l; i=k; dx=(u-a)/l; dz=(v-b)/l; }
      }
      if (i < 0) return;
      let junction = group ?? nearby(x,z);
      if (!junction) {
        junction = { x,z,dx,dz,offset: Math.abs(Math.round(x*7+z*3))%29, dual:false,walk:false };
        // Register only after finding a safe location for a head.
      }
      const phase = Math.abs(dx*junction.dx+dz*junction.dz) < 0.7 ? 1 : 0;
      const list = this.stops.get(p) ?? [];
      let controlled: Junction | undefined;
      for (const dir of p.oneway ? [1] : [1,-1]) {
        if (direction && direction !== dir) continue;
        const dist = dir > 0 ? s : p.total-s;
        if (dist < 3) continue;
        const at = s-dir*Math.min(dist-1, dist > p.total-2 ? 7 : 3.2);
        const prior = list.find(q => q.dir === dir && Math.abs(q.s-at) < 18);
        if (prior) { controlled = prior.junction; continue; }
        let k = i;
        while (k > 1 && p.along[k-1] > at) k--;
        while (k < p.pts.length-1 && p.along[k] < at) k++;
        const [a,b] = p.pts[k-1], [u,v] = p.pts[k];
        const len = Math.hypot(u-a,v-b);
        if (!len) continue;
        const tx = (u-a)/len, tz = (v-b)/len;
        const lane = p.oneway ? p.phi[k]-p.plo[k] : dir > 0 ? p.phi[k] : -p.plo[k];
        if (lane < 1.45) continue;
        const side = dir > 0 ? p.phi[k] : p.plo[k];
        const cx = a+tx*(at-p.along[k-1]), cz = b+tz*(at-p.along[k-1]);
        const stop = { junction, dir, phase, s:at };
        for (let n = 0; n < 5; n++) {
          const offset = side+dir*(0.46+0.15*n);
          const px = cx-tz*offset-tx*dir*n, pz = cz+tx*offset-tz*dir*n;
          if (lanes.contains(px,pz,false,0.2) || occupied?.(px,pz,0.22)) continue;
          const matrix = new THREE.Matrix4().makeRotationY(Math.atan2(-tx*dir,-tz*dir));
          matrix.setPosition(px,height(px,pz),pz);
          const mid = side-dir*lane/2, lx = cx-tz*mid, lz = cz+tx*mid;
          const slope = (height(lx+tz,lz-tx)-height(lx-tz,lz+tx))*dir/2;
          const line = matrix.clone().multiply(new THREE.Matrix4().makeRotationZ(Math.atan(slope))).scale(new THREE.Vector3(lane-0.45,0.012,0.24));
          line.setPosition(lx,height(lx,lz)+0.035,lz);
          this.heads.push({stop,matrix,line});
          if (!nodes.includes(junction)) nodes.push(junction);
          controlled = junction;
          if (phase) junction.dual = true;
          list.push(stop);
          this.stops.set(p,list);
          break;
        }
      }
      return controlled;
    };
    for (const n of idx.signals ?? []) for (const ri of n.roads) add(profiles[ri],n.x/10,n.z/10,n.dir);
    // Signal-controlled footways sometimes lack a separate pole node.
    // Intersect only local road segments with those mapped crossing ways.
    const cells = new Map<number, Set<RoadProfile>>();
    const cell = (x:number,z:number) => Math.floor(x/20)*65536+Math.floor(z/20);
    for (const p of profiles) if (p.c <= 1 && !p.bridge && !p.cut) for (const [x,z] of p.pts) {
      const k = cell(x,z);
      if (!cells.has(k)) cells.set(k,new Set());
      cells.get(k)!.add(p);
    }
    for (const index of idx.signalCrossings ?? []) {
      const line = idx.crossings![index];
      const x = line[0]/10, z = line[1]/10, dx = line.at(-2)!/10-x, dz = line.at(-1)!/10-z;
      const cx = x+dx/2, cz = z+dz/2;
      let j: Junction | undefined;
      const seen = new Set<RoadProfile>();
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
        for (const p of cells.get(cell(cx,cz)+a*65536+b) ?? []) {
          if (seen.has(p)) continue;
          seen.add(p);
          for (let i=1;i<p.pts.length;i++) {
            const [u,v] = p.pts[i-1], ex=p.pts[i][0]-u, ez=p.pts[i][1]-v;
            const den = dx*ez-dz*ex;
            if (Math.abs(den) < 0.1) continue;
            const f = ((u-x)*ez-(v-z)*ex)/den, g = ((u-x)*dz-(v-z)*dx)/den;
            if (f<0 || f>1 || g<0 || g>1) continue;
            j = add(p,x+dx*f,z+dz*f,0,j) ?? j;
            break;
          }
        }
      if (j) { j.walk = true; this.crossings.set(line,j); }
    }
    const n = Math.max(1,this.heads.length);
    this.posts = batch(this.group,housing(),n);
    this.lamps = batch(this.group,new THREE.CircleGeometry(0.119,10),n,new THREE.MeshBasicMaterial());
    this.lines = batch(this.group,new THREE.BoxGeometry(),n,new THREE.MeshLambertMaterial({color:0xe8e5d9}));
  }

  private state(stop: Stop) {
    const j = stop.junction;
    return signalPhase(this.time+j.offset,stop.phase,j.dual,j.walk).light;
  }

  canWalk(line: number[], seconds: number) {
    const j = this.crossings.get(line);
    return !j || signalPhase(this.time+j.offset,0,j.dual,true).walkLeft >= seconds;
  }

  limit(road: RoadProfile, along: number, dir: number, half: number, speed: number, target: number) {
    const stops = this.stops.get(road);
    if (!stops) return target;
    for (const stop of stops) {
      const gap = (stop.s-along)*dir-half;
      if (dir !== stop.dir || gap < -0.25 || gap > 35) continue;
      const light = this.state(stop);
      if (light === 2 || (light === 1 && gap < speed*speed/8)) continue;
      target = Math.min(target,Math.sqrt(7*Math.max(0,gap-0.6)));
    }
    return target;
  }

  car(route: Route, s:number, half:number, speed:number, target:number) {
    const { street, path } = route, p = street.road;
    if (!this.stops.has(p) || s > (route.turn?.at ?? Infinity)) return target;
    const dir = route.exit === street.b ? 1 : -1;
    const i = path.seg(s), f = (s-path.along[i])/(path.along[i+1]-path.along[i] || 1);
    const k = dir > 0 ? street.start+i : street.end-i;
    const along = p.along[k]+f*(p.along[k+dir]-p.along[k]);
    return this.limit(p,along,dir,half,speed,target);
  }

  update(dt: number, view: THREE.Vector3, range: number) {
    this.time += dt;
    if ((this.refresh -= dt) > 0) return;
    this.refresh = 0.12;
    let i = 0;
    for (const h of this.heads) {
      if (this.origin.setFromMatrixPosition(h.matrix).distanceToSquared(view) > range*range) continue;
      this.posts.setMatrixAt(i,h.matrix);
      this.lines.setMatrixAt(i,h.line);
      const l = this.state(h.stop);
      this.m.makeTranslation(0,3.11-l*0.32,0.12).premultiply(h.matrix);
      this.lamps.setMatrixAt(i,this.m);
      this.lamps.setColorAt(i,l === 2 ? green : l === 1 ? amber : red);
      i++;
    }
    for (const mesh of [this.posts,this.lines,this.lamps]) { mesh.count=i; upload(mesh); }
  }
}
