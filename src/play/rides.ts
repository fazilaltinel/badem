// Things to ride: shared e-scooters along the streets' edges and motor couriers in the traffic lanes.
// C hops on (scooter deck, courier's box) and takes or hands back the handlebars; Space hops off.
import * as THREE from "three";
import type { Game } from "../game/game";
import type { Context } from "../game/input";
import type { Mover } from "../life/mover";
import type { RoadSpace } from "../life/roadSpace";
import type { Network } from "../life/driving";
import { Riders, type Ride } from "../life/riders";
import { RideModels, type Kind } from "../life/twoWheelers";
import { t } from "../ui/i18n";
import { audio } from "../audio/audio";
import { discover } from "./discoveries";

/** where she sits on each, in its own frame (x right, y up, z forward) */
// (on the scooter's long deck between the rider's feet and the stem, clear of both; in the courier's box at
// its front, so her tail stays inside)
const SEAT: Record<Kind, THREE.Vector3> = { scooter: new THREE.Vector3(0, 0.15, 0.17), moto: new THREE.Vector3(0, 0.82, -0.68) };

/**
 * The courier firm is Badem's own, Badem Teslimat: boxes in the app's red, with its almond-and-paw logo
 * (turned over: a cream almond, the paw in red) and the name.
 */
const BRAND_RED = "#c2412d", BRAND_CREAM = "#fbf6ee";
let brandTex: THREE.CanvasTexture | null = null;
function brandDecal(): THREE.Material {
  if (!brandTex) {
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 300;
    const ctx = cv.getContext("2d")!;
    brandTex = new THREE.CanvasTexture(cv);
    brandTex.colorSpace = THREE.SRGBColorSpace;
    brandTex.anisotropy = 4;
    const draw = () => {
      ctx.fillStyle = BRAND_RED; ctx.fillRect(0, 0, 256, 300);
      // the logo (public/brand/badem-mark.svg, drawn 64 units across): the almond, then the paw in it
      ctx.save();
      ctx.translate(128 - 2.4 * 32, 4); ctx.scale(2.4, 2.4);
      ctx.fillStyle = BRAND_CREAM;
      ctx.fill(new Path2D("M32 61.5C24.8 51.5 13 39.5 13 25C13 12 21.2 2.8 32 2.8C42.8 2.8 51 12 51 25C51 39.5 39.2 51.5 32 61.5Z"));
      ctx.fillStyle = BRAND_RED;
      ctx.fill(new Path2D("M24.6 34.2C24.6 28.4 28.2 25.4 32 25.4C35.8 25.4 39.4 28.4 39.4 34.2C39.4 37.6 36.4 38.4 32 37.2C27.6 38.4 24.6 37.6 24.6 34.2Z"));
      for (const [x, y, r] of [[23.6, 22.6, -22], [28.6, 17.2, -8], [35.4, 17.2, 8], [40.4, 22.6, 22]]) {
        ctx.beginPath(); ctx.ellipse(x, y, 2.9, 3.7, (r * Math.PI) / 180, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = BRAND_CREAM;
      ctx.textAlign = "center";
      ctx.font = '700 44px Fraunces, Georgia, "Times New Roman", serif';
      ctx.fillText("BADEM", 128, 214);
      ctx.font = '600 31px Fraunces, Georgia, "Times New Roman", serif';
      ctx.fillText("TESLİMAT", 128, 256);
      brandTex!.needsUpdate = true;
    };
    draw();
    // (again once the app's display face has loaded, if it had not yet)
    void document.fonts?.load('700 44px Fraunces').then(draw, () => {});
  }
  return new THREE.MeshLambertMaterial({ map: brandTex });
}
export class Rides {
  readonly group = new THREE.Group();
  readonly movers: Mover[];
  private riders: Riders;
  private models: RideModels;
  private rides: Ride[];
  private p = new THREE.Vector3();
  private next = new THREE.Vector3();
  private time = 0;

  constructor(network: Network, centres: [number,number][], private game: Game, density: number,
    quiet: (x:number,z:number)=>boolean, traffic: RoadSpace) {
    this.riders = new Riders(network,traffic,centres,quiet,density);
    this.rides = this.riders.rides;
    this.movers = this.rides.map(r => r.mv);
    this.models = new RideModels(this.group,Math.max(1,this.rides.length),brandDecal());
  }

  /** The ride she sits on, if it is one of these. */
  private mine(): Ride | null {
    const s = this.game.seat;
    return s ? this.rides.find((r) => r.mv === s.mv) ?? null : null;
  }

  /** Before the game moves her: the rides go along their routes, or where she steers one. */
  tick(dt: number, view: THREE.Vector3, range: number) {
    const g = this.game, me = g.active ? g.position : null;
    const mine = this.mine(), low = range <= 450;
    this.time += dt;
    this.models.begin();
    for (const r of this.rides) {
      const dist = view.distanceToSquared(r.pos);
      if (r !== mine && !r.driven && !r.parked && dist > (Math.min(1050,range)+45)**2) continue;
      this.riders.step(r,dt,view,me,r === mine,this.drive);
      if (r !== mine && dist > (low ? 125 : 180)**2) continue;
      this.models.draw(r.kind,r.tint,r.mv.matrix,r !== mine && dist > (low ? 38 : 66)**2,
        r.roll,r.steer,r.slope,Math.abs(r.speed)<0.15,r.braking,this.time%0.8<0.4 ? r.blink : 0);
    }
    this.models.end();
  }

  private drive = (r: Ride, dt: number) => {
    const g = this.game, phys = g.phys, inp = g.input;
    const throttle = inp.move.y, steer = inp.move.x;
    const max = r.max * 1.15;
    const want = throttle > 0.1 ? throttle * max : throttle < -0.1 ? throttle * 1.5 : 0;
    r.speed += THREE.MathUtils.clamp(want - r.speed, -(throttle < -0.1 ? 7 : 3) * dt, 3 * dt);
    // (yaw grows turning left, toward +x seen from behind: right on the stick turns it the other way)
    r.yaw -= steer * (r.kind === "scooter" ? 2.1 : 1.6) * dt * THREE.MathUtils.clamp(Math.abs(r.speed) / 2.5, 0.25, 1) * Math.sign(r.speed || 1);
    const fwd = new THREE.Vector3(Math.sin(r.yaw), 0, Math.cos(r.yaw));
    const step = r.speed * dt;
    if (phys && Math.abs(step) > 1e-4) {
      const dir = fwd.clone().multiplyScalar(Math.sign(step));
      // (from its nose, clear of its own collision box and of her)
      const nose = r.kind === "moto" ? 1.2 : 0.65;
      const from = r.pos.clone().addScaledVector(dir, nose).add(new THREE.Vector3(0, 0.45, 0));
      const free = phys.sweep(from, dir, Math.abs(step) + 0.25, 0.2);
      if (free < Math.abs(step) + 0.2) { r.speed *= -0.2; return; } // a bump: it stops
      const next = r.pos.clone().addScaledVector(fwd, step);
      // the ground ahead: a kerb up or down at most (never up a wall or onto a roof, nor off a quay)
      // (looked for just ahead of its nose: under itself the ray would find its own collision box)
      const probe = next.clone().addScaledVector(dir, nose + 0.05);
      const ground = phys.ray(probe.setY(r.pos.y + 0.45), new THREE.Vector3(0, -1, 0), 1.4);
      if (!ground || ground.normal.y < 0.6 || ground.point.y < 1.4 || ground.point.y > r.pos.y + 0.35) { r.speed *= -0.2; return; }
      r.pos.set(next.x, THREE.MathUtils.lerp(r.pos.y, ground.point.y, 1 - Math.exp(-15 * dt)), next.z);
    }
  }

  /** After the game: hop on, take the handlebars, hand them back, horn; and what to show for it. */
  update(contexts: Context[]) {
    const g = this.game, inp = g.input;
    if (!g.active || g.paused) { inp.take("ride"); return; }
    const mine = this.mine();
    if (mine) {
      contexts.push({ key: "C", action: "ride", label: t(mine.driven ? "tHandBack" : "tDrive") });
      if (mine.driven) contexts.push({ key: "F", action: "swat", label: t("tBeep") });
      contexts.push({ key: "Space", action: "hop", label: t("tHopOff") });
      if (inp.take("ride")) {
        mine.driven = !mine.driven;
        if (mine.driven) discover("driver");
        else {
          // handed back: on its route again (if it is near it) it carries on; else it waits for her to go
          const path = mine.route.path;
          let best = 1.25**2;
          for (let i=1;i<path.pts.length;i++) {
            const a = path.pts[i-1], b = path.pts[i];
            const d = this.next.subVectors(b,a);
            const f = THREE.MathUtils.clamp(this.p.subVectors(mine.pos,a).dot(d)/(d.lengthSq() || 1),0,1);
            const distance = this.p.lerpVectors(a,b,f).distanceToSquared(mine.pos);
            if (distance>=best) continue;
            best = distance;
            mine.s = THREE.MathUtils.lerp(path.along[i-1],path.along[i],f);
          }
          mine.parked = best < 1.25**2 ? 0 : 0.01;
          mine.speed = mine.body.speed = mine.pause = 0;
        }
      }
      if (mine.driven && inp.take("swat")) audio.play("beep", mine.pos, { rate: mine.kind === "scooter" ? 1.35 : 1.15, variant: this.rides.indexOf(mine) });
      audio.spot("moto", mine.kind === "moto" ? mine.pos : null, 0.8 + 0.6 * Math.abs(mine.speed) / mine.max);
      return;
    }
    audio.spot("moto", null);
    // free again: whatever she drove carries on (it rejoins its route when she has gone)
    for (const r of this.rides) if (r.driven) { r.driven = false; r.parked = 20; r.speed = r.body.speed = 0; }
    // near one: hop on
    const me = g.position;
    let best: Ride | null = null, bd = 1.7;
    for (const r of this.rides) {
      if (me.distanceToSquared(r.pos) > 12) continue;
      const seat = this.p.copy(SEAT[r.kind]).applyMatrix4(r.mv.matrix);
      const d = Math.hypot(seat.x - me.x, seat.z - me.z);
      if (d < bd && Math.abs(seat.y - me.y) < 1.4) { bd = d; best = r; }
    }
    if (best) contexts.push({ key: "C", action: "ride", label: t("tHopOn") });
    if (inp.take("ride") && best) {
      g.sitOn(best.mv, SEAT[best.kind]);
      best.speed = Math.min(best.speed, best.max * 0.7);
      discover(best.kind === "scooter" ? "scooter" : "courier");
    }
  }
}
