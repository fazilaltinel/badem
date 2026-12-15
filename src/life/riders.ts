import * as THREE from "three";
import { moverId, type Mover } from "./mover";
import { Body, type RoadSpace } from "./roadSpace";
import { Network, routePose, type Route, type Street } from "./driving";
import { inTheWay } from "./traffic";
import { ROAD } from "../world/streets";
import type { RoadProfile } from "../world/ground";
import type { Kind } from "./twoWheelers";

export interface Ride {
  body: Body; kind: Kind; mv: Mover; tint: number;
  route: Route; home: Street; s: number; max: number;
  speed: number; pause: number; yaw: number; pos: THREE.Vector3;
  driven: boolean; parked: number; untilStop: number;
  roll: number; steer: number; slope: number; braking: boolean; blink: number;
}

export class Riders {
  readonly rides: Ride[] = [];
  readonly baseCount: number;
  private seed = 99;
  private rnd = () => (this.seed = this.seed * 16807 % 2147483647) / 2147483647;
  private d = new THREE.Vector3();
  private p = new THREE.Vector3();
  private streets = new Set<RoadProfile>();
  private courier = (p: RoadProfile) => this.streets.has(p);
  private scooter = (p: RoadProfile) => p.c === ROAD.street && this.courier(p);

  constructor(private network: Network, private traffic: RoadSpace, centres: [number, number][],
    quiet: (x:number,z:number)=>boolean, density: number) {
    const rnd = this.rnd;
    for (const {road} of network.streets) {
      if (!road.hasPinch && !road.pts.some(([x,z]) => quiet(x,z))) this.streets.add(road);
    }
    // Keep the city-wide population. Weight the additional trips towards
    // streets within a short walk of a destination, away from quiet grounds.
    const populate = (kind: Kind, count: number, local: boolean) => {
      const moto = kind === "moto", allow = moto ? this.courier : this.scooter;
      let total = 0;
      const choices: Street[] = [], sums: number[] = [];
      for (const s of network.streets) {
        if (!allow(s.road) || s.length < (local ? 35 : 60)) continue;
        const [x,z] = s.road.pts[(s.start+s.end)>>1];
        let distance = Infinity;
        for (const [cx,cz] of centres) distance = Math.min(distance,Math.hypot(x-cx,z-cz));
        if (local && distance > 300) continue;
        choices.push(s);
        sums.push(total += s.length*(1+12*Math.exp(-distance/350)));
      }
      for (let i = 0; i < Math.round(count*density) && choices.length; i++) {
        const sample = rnd()*total;
        const home = choices[sums.findIndex(s => s >= sample)];
        const route = network.route(home,home.road.oneway || rnd()<0.5,0,false,moto ? 0.92 : 0.62);
        const mv: Mover = {
          id: moverId(), kind:"car", matrix:new THREE.Matrix4(), position:new THREE.Vector3(),
          boxes: moto ? [{half:[0.25,0.2,0.35],at:[0,0.97,-0.8]}, {half:[0.13,0.25,0.5],at:[0,0.5,0]}]
            : [{half:[0.08,0.03,0.5],at:[0,0.12,0]}],
        };
        const body = new Body("ride",moto ? 0.41 : 0.34,moto ? 1.18 : 0.66,mv.id);
        body.priority = 1;
        const r: Ride = { body,kind,mv,route,home,tint:Math.floor(rnd()*100),s:0,max:moto ? 7+rnd()*2 : 4.2+rnd(),
          speed:0,pause:0,yaw:0,pos:new THREE.Vector3(),driven:false,parked:0,untilStop:60+rnd()*250,
          roll:0,steer:0,slope:0,braking:false,blink:0 };
        for (let j=0;j<8;j++) {
          r.s = 4+rnd()*(route.path.length-8);
          this.sample(r);
          if (!traffic.free(body,r.pos.x,r.pos.y,r.pos.z,r.yaw,0.6)) continue;
          this.commit(r);
          this.rides.push(r);
          break;
        }
      }
    };
    populate("scooter",55,false);
    populate("moto",50,false);
    this.baseCount = this.rides.length;
    populate("scooter",24,true);
    populate("moto",26,true);
  }

  private sample(r: Ride) {
    routePose(r.route,r.s,false,r.pos,this.d);
    r.yaw = Math.atan2(this.d.x,this.d.z);
    r.slope = Math.asin(this.d.y);
  }

  private commit(r: Ride) {
    this.traffic.place(r.body,r.pos.x,r.pos.y,r.pos.z,r.yaw,r.speed);
    r.mv.matrix.makeRotationY(r.yaw).setPosition(r.pos);
    r.mv.position.copy(r.pos);
  }

  step(r: Ride, dt: number, view: THREE.Vector3, cat: THREE.Vector3 | null, aboard: boolean, drive: (r: Ride,dt:number)=>void) {
    const { route, s, yaw, speed, slope, parked } = r;
    r.blink = 0;
    if (r.driven) { drive(r,dt); r.slope = 0; r.pause = 0; }
    else if (r.parked > 0) {
      if (aboard || (cat && cat.distanceToSquared(r.pos)<40**2) || view.distanceToSquared(r.pos)<185**2) return;
      r.parked -= dt;
      if (r.parked > 0) return;
      route.path.sample(s,this.p);
      if (view.distanceToSquared(this.p)<185**2) { r.parked = 1; return; }
      this.sample(r);
    } else this.follow(r,dt,view,aboard ? null : cat,aboard);
    if (!this.traffic.free(r.body,r.pos.x,r.pos.y,r.pos.z,r.yaw)) {
      r.s = s; r.route = route; r.yaw = yaw; r.slope = slope;
      r.pos.copy(r.mv.position); r.speed = 0;
      if (parked > 0) r.parked = 1;
    }
    r.braking = r.speed < 0.18 || speed > r.speed+0.1*dt;
    const turn = Math.atan2(Math.sin(r.yaw-yaw),Math.cos(r.yaw-yaw));
    const steer = r.speed > 0.25 ? THREE.MathUtils.clamp(turn/Math.max(dt,0.001)*0.32,-0.48,0.48) : 0;
    r.steer += (steer-r.steer)*(1-Math.exp(-8*dt));
    r.roll = (r.roll+dt*r.speed/(r.kind === "moto" ? 0.28 : 0.1))%(2*Math.PI);
    this.commit(r);
  }

  private follow(r: Ride, dt: number, view: THREE.Vector3, cat: THREE.Vector3 | null, aboard: boolean) {
    const { route, body } = r, road = route.street.road;
    const end = route.path.length-r.s;
    if (r.pause > 0) { r.pause -= dt; return; }
    if (end < 24 && !route.planned)
      this.network.plan(route,0,false,this.rnd,r.kind === "moto" ? this.courier : this.scooter);
    const turn = route.turn;
    let target = this.traffic.limit(body,r.max);
    if (turn && r.s < turn.at) {
      const left = turn.at-r.s;
      target = Math.min(target,Math.sqrt(turn.limit**2+6*left));
      turn.next.path.sample(turn.resume+body.length+0.6,this.p,this.d);
      if (!this.traffic.free(body,this.p.x,this.p.y,this.p.z,Math.atan2(this.d.x,this.d.z),0.4))
        target = Math.min(target,Math.sqrt(7*Math.max(0,left-body.length-0.4)));
      if (left < 12) {
        const cross = this.d.x*body.dz-this.d.z*body.dx;
        if (Math.abs(cross)>0.25) r.blink = Math.sign(cross);
      }
    } else if (!turn && route.planned) {
      const room = end-(route.setback ?? 0);
      target = Math.min(target,Math.sqrt(7*Math.max(0,room-body.length-0.7)));
      if (room < body.length+1 && !aboard && view.distanceToSquared(r.pos)>185**2) {
        const next = this.network.route(r.home,r.home.road.oneway || this.rnd()<0.5,0,false,route.kerb);
        if (view.distanceToSquared(next.path.pts[0])>195**2) {
          r.route = next; r.s = 4; r.speed = 0;
          this.sample(r);
          return;
        }
      }
    }
    const signal = this.traffic.signals?.car(route,r.s,body.length,r.speed,Infinity) ?? Infinity;
    target = Math.min(target,signal);
    this.d.set(body.dx,0,body.dz);
    if (cat && inTheWay(r.pos,this.d,cat,r.kind === "moto" ? 7 : 5,1.4)) target = 0;
    // Pull up only alongside a broad, clear kerb, away from approaches
    // and signal queues. The same footprint stays reserved during the stop.
    if (r.untilStop < 12 && r.s>14 && end>24 && !road.bridge && !road.below && !road.park &&
        road.hw >= 3 && !Number.isFinite(signal) && !aboard) {
      r.blink = -1;
      target = Math.min(target,Math.sqrt(6*Math.max(0,r.untilStop)));
      if (r.untilStop<=0 && r.speed<0.1) {
        r.untilStop = 120+this.rnd()*260;
        r.pause = r.kind === "moto" ? 12+this.rnd()*12 : 4+this.rnd()*5;
        r.speed = 0;
        return;
      }
    } else if (r.untilStop<12) r.untilStop = 12;
    r.speed += THREE.MathUtils.clamp(target-r.speed,-7*dt,2.5*dt);
    r.s += r.speed*dt;
    r.untilStop -= r.speed*dt;
    if (turn && r.s>=turn.at+turn.path.length) {
      r.s += turn.resume-turn.at-turn.path.length;
      r.route = turn.next;
    }
    this.sample(r);
  }
}
