// Things to ride: shared e-scooters along the streets' edges and motor couriers in the traffic lanes.
// C hops on (scooter deck, courier's box) and takes or hands back the handlebars; Space hops off.
import * as THREE from "three";
import type { Game } from "../game/game";
import type { Context } from "../game/input";
import { moverId, type Mover } from "../life/mover";
import { Body, RoadSpace } from "../life/roadSpace";
import { Path } from "../life/path";
import type { RoadProfile } from "../world/ground";
import { ROAD } from "../world/streets";
import { drivingRoads } from "../world/underpasses";
import { inTheWay } from "../life/traffic";
import { t } from "../ui/i18n";
import { audio } from "../audio/audio";
import { discover } from "./discoveries";

type Kind = "scooter" | "moto";
interface Ride {
  body: Body;
  kind: Kind; mesh: THREE.Group; mv: Mover; road: RoadProfile; path: Path; s: number; dir: 1 | -1; side: number; max: number;
  speed: number; pause: number; yaw: number; pos: THREE.Vector3;
  oneway: boolean;                  // its street is one-way: it only ever rides along it
  driven: boolean; parked: number; // seconds left before it rejoins its route after she leaves it
  untilStop: number;                // metres to its next stop (a courier's delivery, a scooter at a corner)
}

const lam = (c: string) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const M = {
  green: lam("#3c9a5b"), dark: lam("#2b2d30"), grey: lam("#8a8f94"), tyre: lam("#1b1b1b"), skin: lam("#d9a882"),
  red: lam("#c0392b"), blue: lam("#2b5fa8"), helmet: lam("#f2f2ee"),
};
const CLOTHES = ["#2f4b7c", "#7a2e2e", "#3a3a3a", "#5c6b3a", "#9a6a3a", "#4c3b5e", "#2e6a6a"].map(lam);
/** where she sits on each, in its own frame (x right, y up, z forward) */
// (on the scooter's long deck between the rider's feet and the stem, clear of both; in the courier's box at
// its front, so her tail stays inside)
const SEAT: Record<Kind, THREE.Vector3> = { scooter: new THREE.Vector3(0, 0.15, 0.17), moto: new THREE.Vector3(0, 0.82, -0.68) };

function box(g: THREE.Group, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z); b.rotation.x = rx;
  g.add(b);
  return b;
}
function wheel(g: THREE.Group, r: number, z: number, w = 0.05) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2), M.tyre);
  c.position.set(0, r, z);
  g.add(c);
}
/** A limb as a box from a to b (its thickness t). */
function limb(g: THREE.Group, m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, t: number) {
  const len = a.distanceTo(b);
  const l = new THREE.Mesh(new THREE.BoxGeometry(t, t, len), m);
  l.position.copy(a).add(b).multiplyScalar(0.5);
  l.lookAt(b.x + g.position.x, b.y + g.position.y, b.z + g.position.z); // (the group is at the origin while it is built)
  g.add(l);
}

/** A rider: standing on a scooter or seated on a motorbike, hands on the grips at (±x, gy, gz). */
function person(g: THREE.Group, seated: boolean, shirt: THREE.Material, y0: number, z0: number, grip: [number, number, number]) {
  const [gx, gy, gz] = grip;
  let shoulderY: number;
  if (seated) {
    for (const s of [-1, 1]) { box(g, M.dark, 0.13, 0.13, 0.42, s * 0.11, y0 + 0.07, z0 + 0.18); box(g, M.dark, 0.11, 0.42, 0.12, s * 0.11, y0 - 0.15, z0 + 0.36); }
    box(g, shirt, 0.38, 0.55, 0.24, 0, y0 + 0.4, z0 + 0.02, 0.15);   // leaning a little into the ride
    shoulderY = y0 + 0.62;
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), M.helmet);
    h.position.set(0, y0 + 0.84, z0 + 0.08); g.add(h);
  } else {
    for (const s of [-1, 1]) box(g, M.dark, 0.12, 0.82, 0.13, s * 0.1, y0 + 0.41, z0 + (s > 0 ? 0.06 : -0.1));
    box(g, shirt, 0.38, 0.58, 0.22, 0, y0 + 1.1, z0 + 0.06, 0.22);
    shoulderY = y0 + 1.33;
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), M.skin);
    h.position.set(0, y0 + 1.54, z0 + 0.14); g.add(h);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.dark);
    hair.position.copy(h.position); g.add(hair);
  }
  // arms from the shoulders to the grips, hands on them
  for (const s of [-1, 1]) {
    const sh = new THREE.Vector3(s * 0.21, shoulderY, z0 + (seated ? 0.1 : 0.12)), hand = new THREE.Vector3(s * gx, gy + 0.02, gz);
    limb(g, shirt, sh, hand, 0.085);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M.skin);
    fist.position.copy(hand); g.add(fist);
  }
}

function scooterMesh(shirt: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  box(g, M.green, 0.16, 0.05, 1.0, 0, 0.12, 0);                  // deck
  wheel(g, 0.1, 0.5); wheel(g, 0.1, -0.5);
  box(g, M.green, 0.05, 1.0, 0.05, 0, 0.6, 0.58, -0.08);         // stem, ahead of the deck
  box(g, M.dark, 0.5, 0.04, 0.04, 0, 1.1, 0.62);                 // handlebar
  person(g, false, shirt, 0.15, -0.3, [0.2, 1.1, 0.62]);
  return g;
}

/**
 * The courier firm is Badem's own, Badem Teslimat: boxes in the app's red, with its almond-and-paw logo
 * (turned over: a cream almond, the paw in red) and the name.
 */
const BRAND_RED = "#c2412d", BRAND_CREAM = "#fbf6ee";
const BRAND = lam(BRAND_RED);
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
let decalMat: THREE.Material | null = null;

function motoMesh(shirt: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  wheel(g, 0.28, 0.62, 0.09); wheel(g, 0.28, -0.6, 0.09);
  box(g, M.blue, 0.22, 0.3, 0.9, 0, 0.5, 0.02);                  // body
  box(g, M.dark, 0.26, 0.1, 0.55, 0, 0.7, -0.15);                // seat
  box(g, M.grey, 0.05, 0.6, 0.05, 0, 0.75, 0.6, -0.35);          // fork
  box(g, M.dark, 0.6, 0.04, 0.04, 0, 1.02, 0.52);                // handlebar
  // the delivery box, open at the top (she climbs in), long enough for a cat and her tail
  const W = 0.5, D = 0.7, H = 0.38, y0 = 0.78, z0 = -0.8;       // (well behind the rider: her head clears his back)
  box(g, BRAND, W, 0.03, D, 0, y0, z0);
  for (const s of [-1, 1]) { box(g, BRAND, W, H, 0.03, 0, y0 + H / 2, z0 + s * D / 2); box(g, BRAND, 0.03, H, D, s * W / 2, y0 + H / 2, z0); }
  // the logo and name on both sides and the back
  decalMat ??= brandDecal();
  const plane = new THREE.PlaneGeometry(0.3, 0.35);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(plane, decalMat);
    m.position.set(s * (W / 2 + 0.017), y0 + H / 2 + 0.01, z0);
    m.rotation.y = s * Math.PI / 2;
    g.add(m);
  }
  const back = new THREE.Mesh(plane, decalMat);
  back.position.set(0, y0 + H / 2 + 0.01, z0 - D / 2 - 0.017);
  back.rotation.y = Math.PI;
  g.add(back);
  person(g, true, shirt, 0.72, -0.12, [0.28, 1.02, 0.52]);
  return g;
}

export class Rides {
  readonly group = new THREE.Group();
  readonly movers: Mover[] = [];
  private rides: Ride[] = [];
  private band = new THREE.Vector2();
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private one = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private riding: Ride | null = null;
  private view = new THREE.Vector3(1e9, 0, 0);

  constructor(profiles: RoadProfile[], centres: [number, number][], private game: Game, k: number, quiet: (x: number, z: number) => boolean = () => false, private traffic = new RoadSpace()) {
    profiles = drivingRoads(profiles);
    let seed = 99;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pickFrom = (cls: number[], n: number, kind: Kind) => {
      // (none through the solemn places: Anıtkabir's grounds, the parliament's)
      const ps = profiles.filter((p) => cls.includes(p.c) && !p.hasPinch && p.total > 60 && !p.pts.some(([x, z]) => quiet(x, z)));
      const w = ps.map((p) => {
        const [x, z] = p.pts[Math.floor(p.pts.length / 2)];
        const near = centres.length ? Math.min(...centres.map(([cx, cz]) => Math.hypot(cx - x, cz - z))) : 1e9;
        return p.total * (1 + 12 * Math.exp(-near / 350));
      });
      const total = w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < n && ps.length; i++) {
        let x = rnd() * total, j = 0;
        while (j < w.length - 1 && (x -= w[j]) > 0) j++;
        const pr = ps[j], path = Path.fromProfile(pr);
        const shirt = CLOTHES[Math.floor(rnd() * CLOTHES.length)];
        const mesh = kind === "scooter" ? scooterMesh(shirt) : motoMesh(shirt);
        mesh.matrixAutoUpdate = false;
        const mv: Mover = {
          id: moverId(), kind: "car", matrix: new THREE.Matrix4(), position: new THREE.Vector3(),
          boxes: kind === "scooter" ? [{ half: [0.08, 0.03, 0.5], at: [0, 0.12, 0] }] : [{ half: [0.25, 0.2, 0.35], at: [0, 0.97, -0.8] }, { half: [0.13, 0.25, 0.5], at: [0, 0.5, 0] }],
        };
        const body = new Body("ride", kind === "moto" ? 0.41 : 0.34, kind === "moto" ? 1.18 : 0.66, mv.id);
        body.priority = 1;
        // scooters keep to the street's edge, couriers to a lane right of the middle
        // in the lane, clear of the cars parked at the kerb (and of house fronts where there is no pavement)
        const side = kind === "scooter" ? THREE.MathUtils.clamp(pr.hw * 0.35, 0.3, 1.2) : THREE.MathUtils.clamp(pr.hw * 0.4, 0.5, 2.2);
        const ride: Ride = { body, kind, mesh, mv, road: pr, path, s: 0, dir: pr.oneway || rnd() < 0.5 ? 1 : -1, oneway: pr.oneway, side, max: kind === "scooter" ? 4.2 + rnd() : 7 + rnd() * 2, speed: 0, pause: 0, yaw: 0, pos: new THREE.Vector3(), driven: false, parked: 0, untilStop: 60 + rnd() * 250 };
        for (let j = 0; j < 8; j++) {
          ride.s = 3 + rnd() * (path.length - 6);
          this.follow(ride, 0, null);
          if (!this.traffic.free(body, ride.pos.x, ride.pos.y, ride.pos.z, ride.yaw, 0.6)) continue;
          this.group.add(mesh);
          this.movers.push(mv);
          this.rides.push(ride);
          this.pose(ride);
          break;
        }
      }
    };
    pickFrom([ROAD.street], Math.round(55 * k), "scooter");
    pickFrom([ROAD.main, ROAD.street], Math.round(50 * k), "moto");
  }

  /** The ride she sits on, if it is one of these. */
  private mine(): Ride | null {
    const s = this.game.seat;
    return s ? this.rides.find((r) => r.mv === s.mv) ?? null : null;
  }

  /** Before the game moves her: the rides go along their routes, or where she steers one. */
  tick(dt: number, view?: THREE.Vector3) {
    const g = this.game, me = g.active ? g.position : null;
    if (view) this.view.copy(view);
    this.riding = this.mine();
    for (const r of this.rides) {
      const { s, dir, yaw } = r;
      if (r.driven) this.drive(r, dt);
      else if (r.parked > 0) {
        // left where she parked it: back to its route once she has gone
        if (!me || me.distanceTo(r.pos) > 40) r.parked -= dt;
        if (r.parked <= 0) r.s = nearestS(r.path, r.pos);
        else { this.pose(r); continue; }
      }
      if (!r.driven) this.follow(r, dt, me);
      if (!this.traffic.free(r.body, r.pos.x, r.pos.y, r.pos.z, r.yaw)) {
        r.s = s; r.dir = dir; r.yaw = yaw; r.pos.copy(r.mv.position);
        r.speed = 0;
      }
      this.pose(r);
    }
  }

  private follow(r: Ride, dt: number, me: THREE.Vector3 | null) {
    if (r.pause > 0) { r.pause -= dt; r.speed = 0; }
    else {
      // stop for her when she is in the way, as the cars do (from where it really is, beside the middle)
      let target = dt ? this.traffic.limit(r.body, r.max) : 0;
      const end = r.dir === 1 ? r.path.length - r.s : r.s;
      if (end < 7) target = Math.min(target, Math.sqrt(8 * Math.max(0.05, end - 1)));
      this.d.set(Math.sin(r.yaw), 0, Math.cos(r.yaw));
      if (me && this.riding !== r && inTheWay(r.pos, this.d, me, r.kind === "moto" ? 7 : 5, 1.4)) target = 0;
      r.speed += THREE.MathUtils.clamp(target - r.speed, -8 * dt, 2.5 * dt);
      r.s += r.dir * r.speed * dt;
      // a courier stops at a door to deliver; a scooter waits at a corner now and then
      r.untilStop -= r.speed * dt;
      const ramp = r.road.below;
      if (r.untilStop <= 0 && (!ramp || r.s < r.path.along[ramp[0]] || r.s > r.path.along[ramp[1]])) {
        r.untilStop = 120 + Math.random() * 260;
        r.pause = r.kind === "moto" ? 18 + Math.random() * 20 : 5 + Math.random() * 8;
      }
      if (r.s > r.path.length - 1 || r.s < 1) {
        // a one-way street is never ridden back up: out of sight, it comes round again from the start
        if (r.oneway) {
          const visible = this.view.distanceToSquared(r.pos) < 180 ** 2 || this.view.distanceToSquared(r.path.pts[0]) < 180 ** 2;
          r.s = this.riding === r || visible ? r.path.length - 1 : 1;
          r.speed = 0; r.pause = 2 + Math.random() * 4;
        }
        else { r.dir = (r.dir * -1) as 1 | -1; r.s = THREE.MathUtils.clamp(r.s, 1, r.path.length - 1); r.pause = 1 + Math.random() * 2; }
      }
    }
    r.path.sample(r.s, this.p, this.d);
    this.d.multiplyScalar(r.dir);
    r.yaw = Math.atan2(this.d.x, this.d.z);
    // (to the right of the middle, as traffic keeps in Turkey: right of travel is (−cos yaw, sin yaw))
    const { x: left, y: right } = r.path.laneEdges(r.road, r.s, this.band);
    const taper = r.oneway ? 1 : THREE.MathUtils.clamp((Math.min(r.s, r.path.length - r.s) - 1) / 6, 0, 1);
    const off = THREE.MathUtils.clamp(taper * r.side * r.dir, left + 0.46, right - 0.46) * r.dir;
    r.pos.set(this.p.x - Math.cos(r.yaw) * off, this.p.y, this.p.z + Math.sin(r.yaw) * off);
  }

  private drive(r: Ride, dt: number) {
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

  private pose(r: Ride) {
    this.traffic.place(r.body, r.pos.x, r.pos.y, r.pos.z, r.yaw, r.speed);
    // (each is a few dozen small parts: only the ones near the camera are drawn)
    r.mesh.visible = Math.abs(r.pos.x - this.view.x) < 180 && Math.abs(r.pos.z - this.view.z) < 180;
    this.q.setFromAxisAngle(this.up, r.yaw);
    r.mv.matrix.compose(r.pos, this.q, this.one);
    r.mv.position.copy(r.pos);
    r.mesh.matrix.copy(r.mv.matrix);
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
          const s0 = nearestS(mine.path, mine.pos);
          mine.path.sample(s0, this.p);
          if (this.p.distanceTo(mine.pos) < mine.side + 3) { mine.s = s0; mine.parked = 0; }
          else { mine.parked = 0.01; mine.speed = 0; }
        }
      }
      if (mine.driven && inp.take("swat")) audio.play("beep", mine.pos, { rate: mine.kind === "scooter" ? 1.35 : 1.15, variant: this.rides.indexOf(mine) });
      audio.spot("moto", mine.kind === "moto" ? mine.pos : null, 0.8 + 0.6 * Math.abs(mine.speed) / mine.max);
      return;
    }
    audio.spot("moto", null);
    // free again: whatever she drove carries on (it rejoins its route when she has gone)
    for (const r of this.rides) if (r.driven) { r.driven = false; r.parked = 20; r.speed = 0; }
    // near one: hop on
    const me = g.position;
    let best: Ride | null = null, bd = 1.7;
    for (const r of this.rides) {
      const seat = SEAT[r.kind].clone().applyMatrix4(r.mv.matrix);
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

function nearestS(path: Path, p: THREE.Vector3): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < path.pts.length; i++) { const d = path.pts[i].distanceToSquared(p); if (d < bd) { bd = d; best = path.along[i]; } }
  return best;
}
