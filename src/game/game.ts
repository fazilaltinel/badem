// Playing as Badem in the city: drop in from the map, walk, run, jump (hold to leap higher),
// scramble up ledges, swim, sit, nap belly-up and meow. The camera follows her and never goes
// through walls. Physics (Rapier) loads only when you start playing.
import * as THREE from "three";
import type { MapControls } from "../engine/mapControls";
import { shade } from "../world/instances";
import { SEA_Y } from "../world/ground";
import type { CityIndex, Terrain } from "../world/data";
import { loadLandMask } from "../world/landmask";
import { BademModel } from "./bademModel";
import { Cat, CAT_SCALE, type CatInput, type CatState } from "./cat";
import { Input } from "./input";
import { meow } from "./meow";
import { audio } from "../audio/audio";
import { Physics } from "./physics";
import { FollowCam } from "./followcam";
import type { Mover } from "../life/mover";

const R = 0.15 * CAT_SCALE;              // collision ball radius
const GRAVITY = 18;
const WALK = 1.1 * CAT_SCALE, RUN = 4.6 * CAT_SCALE, SWIM = 0.9 * CAT_SCALE;
const HOP = 0.55, LEAP = 2.9;            // jump heights (m): tap, full charge
const CHARGE_TIME = 0.6;

export interface GameDeps {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  idx: CityIndex;
  terrain: Terrain;
  tileGeometry: (key: string) => THREE.BufferGeometry | null;
  /** the street surfaces and the bridge decks, made when they are first needed */
  roads: () => { collision: THREE.BufferGeometry; bridges: THREE.BufferGeometry };
  statics: THREE.BufferGeometry[];
  /** whether a point is within a building's walls (seen from inside, its walls are not drawn) */
  inside?: (x: number, y: number, z: number) => boolean;
  /** whether a point is in a pond or pool in a park (water at ground level: no going in) */
  pond?: (x: number, z: number) => boolean;
}

/** How far her body reaches from the ball's centre: nose, rump, and the flanks (angle from heading, metres). */
const BODY_REACH: [number, number][] = [[0, 0.3], [Math.PI, 0.27], [Math.PI / 2, 0.12], [-Math.PI / 2, 0.12], [0.6, 0.22], [-0.6, 0.22]];

export class Game {
  active = false;
  private physics: Physics | null = null;
  private loading: Promise<Physics> | null = null;
  private cat: { root: THREE.Object3D; update(dt: number, inp: CatInput): void } = new Cat();
  readonly input = new Input();
  private isLand: ((x: number, z: number) => boolean) | null = null;

  // player state
  private vel = new THREE.Vector3();
  heading = 0;
  grounded = false;
  swimming = false;
  /** horizontal speed, m/s */
  speed = 0;
  /** called when she meows (for the street cats and fishermen) */
  onMeow: () => void = () => {};
  private eatT = 0;
  private charge = 0;
  private wasJump = false;
  mode: "move" | "sit" | "loaf" | "sleep" | "eat" = "move";
  private restT = 0;
  private meowT = 0;
  private scramble: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  private lastSafe = new THREE.Vector3();
  /** the follow camera (the autopilot steers by its view, and turns it slowly while she naps) */
  readonly cam: FollowCam;
  private footY = 0;
  private contact: THREE.InstancedMesh;
  private tilt = 0;
  private lean = 0;
  private insideT = 0;
  private lastHeading = 0;
  /** how fast she actually went this frame (m/s over the ground), for the paws */
  private moved = 0;
  private savedView: { near: number; far: number; min: number; max: number; polar: number } | null = null;
  onExit: () => void = () => {};
  /** Q first goes here (a box to get into or out of): true if that took it. */
  onSit: () => boolean = () => false;
  /** things she can ride (set by the city once life is running) */
  movers: Mover[] = [];
  riding: Mover | null = null;
  private ridePrev = new THREE.Matrix4();
  /** seated on a vehicle (a scooter's deck, a courier's box): carried exactly where `at` is on it, facing yaw */
  seat: { mv: Mover; at: THREE.Vector3; yaw: number } | null = null;
  private seatJump = false;

  /** someone is stroking her (she purrs) */
  petted = false;

  /** The physics world, once loaded (for things that roll and bounce in the city). */
  get phys(): Physics | null { return this.physics; }

  /** She hops onto a vehicle and sits there (`at` in its own frame). */
  sitOn(mv: Mover, at: THREE.Vector3, yaw = 0) {
    this.seat = { mv, at: at.clone(), yaw };
    this.riding = mv;
    this.mode = "sit";
    this.vel.set(0, 0, 0);
    this.speed = 0;
    this.seatJump = this.input.jump;
  }

  /** Off the vehicle: a hop to the side. */
  hopOff() {
    if (!this.seat) return;
    const yaw = this.heading;
    this.seat = null;
    this.riding = null;
    this.mode = "move";
    this.vel.set(Math.cos(yaw) * 2.2, 4.2, -Math.sin(yaw) * 2.2);
    this.grounded = false;
  }

  constructor(private d: GameDeps) {
    this.contact = shade(d.scene, 1);
    this.contact.count = 1;
    this.contact.visible = false;
    this.contact.scale.set(0.39, 1, 0.53);
    this.cam = new FollowCam(d.camera, d.controls.domElement as HTMLCanvasElement, (x, z) => d.terrain.height(x, z));
  }

  private async loadMask() {
    this.isLand ??= await loadLandMask(this.d.idx);
  }

  /** Loads Rapier and the land mask (once). */
  prepare(): Promise<Physics> {
    this.loading ??= (async () => {
      await this.loadMask();
      // the repainted model; the procedural cat stays as a fallback if it can't load
      try { this.cat = await BademModel.load(`${import.meta.env.BASE_URL}models/badem.glb`); }
      catch (e) { console.warn("Badem model failed to load, using the procedural cat", e); }
      const roads = this.d.roads();
      return Physics.create(this.d.terrain, this.isLand!, this.d.tileGeometry, this.d.idx.tile, roads.collision, [roads.bridges, ...this.d.statics], R);
    })();
    return this.loading;
  }

  /**
   * Adds a collider that arrived late (a landmark model): straight into the world if it exists or is being
   * built, else with the rest when it is.
   */
  addStatic(g: THREE.BufferGeometry) {
    this.d.statics.push(g);
    void this.loading?.then((p) => p.addStatic(g));
  }

  /** Drops her at (or near) `at`; false if there is nowhere to stand there (the sea, say). */
  async enter(at: THREE.Vector3): Promise<boolean> {
    this.physics = await this.prepare();
    const p = this.physics;
    p.ensureAround(at.x, at.z, true);
    // never drop her into a crack between walls or domes, nor inside a building
    // (and a tap on the water puts her on the nearest shore)
    const pond = this.d.pond ?? (() => false);
    const wet = !this.isLand!(at.x, at.z) || pond(at.x, at.z);
    const blocked = (x: number, y: number, z: number) => !!this.d.inside?.(x, y, z) || pond(x, z);
    const spot = p.openSpot(at, blocked, wet || this.d.inside?.(at.x, at.y + 0.1, at.z) ? 60 : 10)
      ?? (wet ? null : p.openSpot(at, blocked, 60));
    if (!spot) return false; // only water around: she is not dropped in
    at = spot;
    const start = at.clone().add(new THREE.Vector3(0, 0.6, 0));
    const moving = this.active; // already playing: she is only moved (a place picked from the list)
    if (moving) { this.seat = null; this.riding = null; this.petted = false; }
    p.teleport(start);
    this.lastSafe.copy(start);
    this.vel.set(0, 0, 0);
    this.speed = 0;
    this.mode = "move";
    this.scramble = null;
    this.heading = Math.atan2(at.x - this.d.camera.position.x, at.z - this.d.camera.position.z);
    this.cat.root.position.copy(start).y -= R;
    this.footY = start.y - R; this.tilt = 0;
    this.cat.root.rotation.y = this.heading;
    this.d.scene.add(this.cat.root);
    if (moving) {
      this.cam.start({ pos: this.focusAt(start), heading: this.heading, speed: 0, grounded: false, sprinting: false });
      meow(0.25);
      return true;
    }

    const { camera, controls } = this.d;
    this.savedView = { near: camera.near, far: camera.far, min: controls.minDistance, max: controls.maxDistance, polar: controls.maxPolarAngle };
    camera.near = 0.08; camera.far = 14000; camera.updateProjectionMatrix();
    controls.enabled = false; // the follow camera has its own mouse and touch handling
    this.cam.start({ pos: this.focusAt(start), heading: this.heading, speed: 0, grounded: false, sprinting: false });
    this.input.attach();
    document.body.classList.add("playing");
    this.active = true;
    meow(0.25);
    return true;
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this.seat = null;
    this.input.detach();
    document.body.classList.remove("playing");
    this.d.scene.remove(this.cat.root);
    this.contact.visible = false;
    audio.purr(false);
    const { camera, controls } = this.d;
    const v = this.savedView!;
    camera.near = v.near; camera.far = v.far; camera.updateProjectionMatrix();
    Object.assign(controls, { minDistance: v.min, maxDistance: v.max, maxPolarAngle: v.polar });
    this.cam.stop();
    controls.enabled = true;
    this.onExit();
  }

  /** Photo mode: she stays put (no movement input) but can still be posed, and the camera can orbit. */
  paused = false;

  /** Poses for photo mode. */
  pose(p: "sit" | "nap" | "loaf" | "meow" | "stand") {
    if (p === "meow") { if (this.meowT <= 0) { this.meowT = 0.001; meow(); this.onMeow(); } return; }
    this.mode = p === "sit" ? "sit" : p === "loaf" ? "loaf" : p === "nap" ? "sleep" : "move";
    this.restT = p === "nap" ? 3 : 0;
  }

  /** A treat landed in front of her: stop and eat for a few seconds. */
  eat(seconds = 3.5) {
    if (!this.grounded || this.swimming) return;
    this.mode = "eat";
    this.eatT = seconds;
    this.vel.set(0, this.vel.y, 0);
    this.speed = 0;
  }

  /** The follow camera's yaw (for the minimap: its view points up). */
  get viewYaw() { return this.cam.yaw; }

  /** The way she faces, as a unit vector. */
  get forward() { return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)); }

  /** Where Badem is (her feet), for the map camera. */
  get position() { return this.cat.root.position; }

  update(dt: number) {
    if (!this.active || !this.physics) return;
    const p = this.physics, inp = this.input;
    inp.poll();
    if (this.paused) { // photo mode: ignore movement and actions, keep everything else running
      inp.move.set(0, 0); inp.jump = false; inp.sprint = false;
      for (const a of ["sit", "lie", "meow", "exit"] as const) inp.take(a); // photo mode handles its own keys
    }
    if (inp.take("exit")) { this.exit(); return; }
    if (!this.seat) inp.take("hop");
    let pos = p.position;
    const was = pos.clone();
    p.ensureAround(pos.x, pos.z);
    p.syncMovers(this.movers, pos, 70);
    // riding: move with whatever she stands on (ferry, tram, car), and turn with it
    if (this.riding && !this.scramble && !this.seat) {
      const delta = this.riding.matrix.clone().multiply(this.ridePrev.clone().invert());
      const carried = pos.clone().applyMatrix4(delta);
      const dyaw = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(delta), "YXZ").y;
      if (carried.distanceTo(pos) < 5) { p.teleport(carried); this.heading += dyaw; this.cam.yaw += dyaw; pos = p.position; }
      this.ridePrev.copy(this.riding.matrix);
    }

    // camera-relative move direction
    const [cfx, cfz] = this.cam.forward;
    const fwd = new THREE.Vector3(cfx, 0, cfz);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const wish = fwd.multiplyScalar(inp.move.y).add(right.multiplyScalar(inp.move.x));
    const moving = wish.lengthSq() > 0.01;

    // resting states
    if (inp.take("sit") && !this.onSit()) this.mode = this.mode === "sit" ? "move" : "sit";
    if (inp.take("lie")) { this.mode = this.mode === "loaf" || this.mode === "sleep" ? "move" : "loaf"; this.restT = 0; }
    if (inp.take("meow") && this.meowT <= 0) { this.meowT = 0.001; meow(); this.onMeow(); }
    if (!this.seat && (moving || inp.jump || !this.grounded)) this.mode = "move";
    if (this.mode === "eat" && (this.eatT -= dt) <= 0) this.mode = "move";
    this.restT += dt;
    if (this.mode === "loaf" && this.restT > 2.5) this.mode = "sleep";

    // seated on a vehicle: carried on it, sitting; Space hops off
    if (this.seat) {
      const s = this.seat;
      const at = s.at.clone().applyMatrix4(s.mv.matrix);
      p.teleport(at.setY(at.y + R + 0.01));
      this.heading = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().extractRotation(s.mv.matrix), "YXZ").y + s.yaw;
      this.grounded = true; this.swimming = false; this.charge = 0;
      this.mode = "sit";
      this.vel.set(0, 0, 0);
      // (her speed is the vehicle's: the camera swings in behind as it goes)
      this.speed = dt > 0 ? Math.min(Math.hypot(at.x - was.x, at.z - was.z) / dt, 15) : 0;
      if ((inp.jump && !this.seatJump) || inp.take("hop")) this.hopOff();
      this.seatJump = inp.jump;
      this.wasJump = inp.jump;
      pos = p.position;
      this.lastSafe.copy(pos);
    } else if (this.scramble) {
      const s = this.scramble;
      s.t = Math.min(1, s.t + dt / 0.32);
      const e = s.t * s.t * (3 - 2 * s.t);
      const q = new THREE.Vector3().lerpVectors(s.from, s.to, e);
      q.y = THREE.MathUtils.lerp(s.from.y, s.to.y, Math.min(1, e * 1.6));
      p.teleport(q);
      if (s.t >= 1) { this.scramble = null; this.vel.set(0, 0, 0); }
    } else {
      // steering: she turns toward where you point (quickly when slow, more gently at a run, little in
      // the air), then goes the way she faces, slowing while she comes round
      let want = 0;
      if (moving && this.mode === "move") {
        const d = Math.atan2(Math.sin(Math.atan2(wish.x, wish.z) - this.heading), Math.cos(Math.atan2(wish.x, wish.z) - this.heading));
        const rate = (this.grounded || this.swimming ? THREE.MathUtils.lerp(11, 7, THREE.MathUtils.clamp((this.speed - 3) / 3, 0, 1)) : 5) * dt;
        this.heading += THREE.MathUtils.clamp(d, -rate, rate);
        const pace = Math.min(1, wish.length()); // a stick pushed part way walks slower
        want = (this.swimming ? SWIM : inp.sprint ? RUN : WALK) * (pace < 0.96 ? 0.35 + 0.65 * pace : 1) * (0.3 + 0.7 * Math.max(0, Math.cos(d))) * (this.charge > 0 ? 0.45 : 1);
      }
      const up = (this.grounded || this.swimming ? 15 : 4) * dt, down = (this.grounded ? 20 : 6) * dt;
      this.speed += THREE.MathUtils.clamp(want - this.speed, -down, up);
      this.vel.x = Math.sin(this.heading) * this.speed;
      this.vel.z = Math.cos(this.heading) * this.speed;

      // jumping: hold to charge, release to leap
      const canJump = this.grounded || this.swimming;
      if (inp.jump && canJump) this.charge = Math.min(1, this.charge + dt / CHARGE_TIME);
      if (!inp.jump && this.wasJump && canJump) {
        const h = (this.swimming ? 0.5 : 1) * (HOP + (LEAP - HOP) * this.charge) + (this.swimming ? 1.6 : 0);
        this.vel.y = Math.sqrt(2 * GRAVITY * h);
        this.grounded = false;
        this.swimming = false;
        this.charge = 0;
      }
      if (!inp.jump) this.charge = 0;
      this.wasJump = inp.jump;

      // water
      const overWater = !this.isLand!(pos.x, pos.z);
      if (overWater && pos.y < SEA_Y + R * 0.4 && this.vel.y <= 0) {
        if (!this.swimming) audio.play("splash", pos);
        this.swimming = true;
      }
      if (!overWater || pos.y > SEA_Y + R * 1.2) this.swimming = false;
      if (this.swimming) {
        this.vel.y = (SEA_Y + R * 0.15 - pos.y) * 6; // bob at the surface
      } else {
        this.vel.y -= GRAVITY * dt;
      }

      // the water's edge stops her: a step is only taken where there is something to stand on above the sea
      // (ground, a quay, a pier, a bridge, a ferry's deck), a little ahead of her nose; walking at the shore
      // at an angle she slides along it
      if (!this.swimming && (this.vel.x || this.vel.z)) {
        const down = new THREE.Vector3(0, -1, 0);
        const firm = (dx: number, dz: number) => {
          const l = Math.hypot(dx, dz);
          if (l < 1e-6) return true;
          const x = pos.x + dx + (dx / l) * 0.32, z = pos.z + dz + (dz / l) * 0.32;
          if (this.d.pond?.(x, z)) return false; // (a park's pond: she keeps to its edge)
          const hit = p.ray(new THREE.Vector3(x, pos.y + 1.2, z), down, 60);
          return !!hit && hit.point.y > SEA_Y + 1.2; // (land and quays are 1.6 m up at least; below is the bank down to the sea bed)
        };
        const dx = this.vel.x * dt, dz = this.vel.z * dt;
        if (!firm(dx, dz)) {
          if (firm(dx, 0)) this.vel.z = 0;
          else if (firm(0, dz)) this.vel.x = 0;
          else { this.vel.x = this.vel.z = 0; this.speed = 0; }
        }
      }
      const res = p.move(this.vel.clone().multiplyScalar(dt));
      // pressing into a wall: she slows to what she can actually make (sliding along it still counts)
      const made = dt > 0 ? Math.hypot(res.moved.x, res.moved.z) / dt : this.speed;
      if (this.grounded && made < this.speed * 0.5) this.speed = Math.max(made, this.speed - 12 * dt);
      this.grounded = res.grounded && this.vel.y <= 0.1;
      if (this.grounded) this.vel.y = Math.max(this.vel.y, -1);
      // bumping a ceiling stops the rise
      if (this.vel.y > 0 && res.moved.y < this.vel.y * dt * 0.5) this.vel.y = 0;
      pos = p.position;

      // scramble up a ledge she is jumping at
      if (!this.grounded && !this.swimming && moving && this.vel.y < 3.5) {
        const dir = wish.clone().normalize();
        const probe = pos.clone().addScaledVector(dir, R + 0.28).add(new THREE.Vector3(0, 1.1, 0));
        const hit = p.ray(probe, new THREE.Vector3(0, -1, 0), 1.6);
        const feet = pos.y - R;
        if (hit && hit.normal.y > 0.65 && hit.point.y > feet + 0.25 && hit.point.y < feet + 1.15) {
          const room = p.ray(hit.point.clone().add(new THREE.Vector3(0, 0.05, 0)), new THREE.Vector3(0, 1, 0), R * 2.2);
          if (!room) this.scramble = { from: pos.clone(), to: hit.point.clone().add(new THREE.Vector3(0, R + 0.03, 0)), t: 0 };
        }
      }
      // the physics body is a ball under her middle; her head and rump reach further. Keep them out of
      // walls by pushing back from anything the body outline touches (slides along, never through).
      if (!this.scramble) {
        const push = new THREE.Vector3();
        for (const [a, len] of BODY_REACH) {
          const dir = new THREE.Vector3(Math.sin(this.heading + a), 0, Math.cos(this.heading + a));
          for (const dy of [0.02, 0.14]) {
            const hit = p.ray(pos.clone().setY(pos.y + dy), dir, len);
            if (hit && Math.abs(hit.normal.y) < 0.6) { push.addScaledVector(dir, -(len - hit.toi)); break; }
          }
        }
        if (push.lengthSq() > 1e-6) { p.move(push.clampLength(0, 0.2)); pos = p.position; }
      }
      // slipped under a thin surface (a street drawn a little above the ground, a kerb, a deck): a ray
      // from just above her finds it over her feet; put her back on top
      if (!this.swimming) {
        const feet = pos.y - R;
        const top = p.ray(pos.clone().setY(pos.y + 0.6), new THREE.Vector3(0, -1, 0), 0.6 + R);
        if (top && top.normal.y > 0.7 && top.point.y > feet + 0.04 && top.point.y < feet + 0.35) {
          p.teleport(top.point.clone().setY(top.point.y + R + 0.02));
          pos = p.position;
          this.vel.y = Math.max(this.vel.y, 0);
        }
      }
      // inside a building's walls (they are only drawn from outside, so she would be fenced in by walls she
      // cannot see): out to the nearest open spot
      this.insideT -= dt;
      if (this.insideT <= 0 && this.d.inside) {
        this.insideT = 0.5;
        const pond = this.d.pond ?? (() => false);
        if (this.d.inside(pos.x, pos.y - R + 0.1, pos.z) || (pond(pos.x, pos.z) && !this.seat)) {
          const out = p.openSpot(pos.clone().setY(pos.y - R), (x, y, z) => this.d.inside!(x, y, z) || pond(x, z), 60);
          if (out) {
            p.teleport(out.clone().setY(out.y + R + 0.05));
            pos = p.position;
            this.vel.set(0, 0, 0);
          }
        }
      }
      if (this.grounded && !overWater) this.lastSafe.copy(pos);
      if (pos.y < -15) { p.teleport(this.lastSafe); this.vel.set(0, 0, 0); }
    }
    pos = p.position;
    this.moved = dt > 0 && !this.riding ? Math.min(Math.hypot(pos.x - was.x, pos.z - was.z) / dt, 12) : this.speed;
    const on = this.seat ? this.seat.mv : this.grounded || this.mode !== "move" ? p.standingOn(pos) : null;
    if (on !== this.riding) { this.riding = on; if (on) this.ridePrev.copy(on.matrix); }
    if (this.riding) this.lastSafe.copy(pos);

    // (she faces the way she is steered; a shove from a wall or a ride does not turn her)
    const hv = Math.hypot(this.vel.x, this.vel.z);

    // animate
    if (this.meowT > 0) this.meowT = this.meowT + dt / 0.7 >= 1 ? 0 : this.meowT + dt / 0.7;
    let state: CatState;
    if (this.scramble) state = "scramble";
    else if (this.swimming) state = "swim";
    else if (!this.grounded) state = "air";
    else if (this.charge > 0) state = "crouch";
    else if (this.mode !== "move") state = this.mode;
    else state = hv > RUN * 0.6 ? "run" : hv > 0.12 ? "walk" : "idle";
    this.cat.update(dt, { state, speed: hv / CAT_SCALE, velY: this.vel.y, charge: this.charge, meow: this.meowT, ground: this.moved });
    audio.purr(state === "sleep" || this.petted);
    const root = this.cat.root;
    // paws on the surface: the ball rests on its lowest point, which on a slope or a kerb edge is not
    // under her middle, so snap to the ground under her and tilt with the slope front to back
    let footY = pos.y - R, tilt = 0;
    this.contact.visible = false;
    if (this.grounded && !this.swimming) {
      const down = new THREE.Vector3(0, -1, 0);
      const fw = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      const g0 = p.ray(pos, down, R + 0.45);
      const gf = p.ray(pos.clone().addScaledVector(fw, 0.22), down, R + 0.6);
      const gb = p.ray(pos.clone().addScaledVector(fw, -0.22), down, R + 0.6);
      if (g0 && g0.normal.y > 0.5) {
        footY = g0.point.y;
        // Even with shadow maps off, keep the paws grounded on sloping streets.
        this.contact.visible = !this.seat;
        this.contact.position.copy(g0.point).y += 0.016;
        this.contact.quaternion.setFromUnitVectors(this.contact.up, g0.normal);
        this.contact.rotateY(this.heading);
      }
      if (gf && gb) tilt = THREE.MathUtils.clamp(Math.atan2(gf.point.y - gb.point.y, 0.44), -0.45, 0.45);
    }
    this.footY = this.grounded ? THREE.MathUtils.lerp(this.footY, footY, 1 - Math.exp(-20 * dt)) : footY;
    this.tilt += (tilt - this.tilt) * (1 - Math.exp(-10 * dt));
    root.position.set(pos.x, this.footY + (this.swimming ? -0.12 : 0), pos.z);
    // she leans into turns, more the faster she goes
    const yawRate = dt > 0 ? Math.atan2(Math.sin(this.heading - this.lastHeading), Math.cos(this.heading - this.lastHeading)) / dt : 0;
    this.lastHeading = this.heading;
    this.lean += (THREE.MathUtils.clamp(-yawRate * hv * 0.035, -0.28, 0.28) - this.lean) * (1 - Math.exp(-8 * dt));
    root.rotation.set(-this.tilt, this.heading, this.grounded ? this.lean : this.lean * 0.5, "YXZ");

    this.followCamera(dt, pos);
  }

  /** The point on her back the camera follows. */
  private focusAt(pos: THREE.Vector3) {
    return new THREE.Vector3(pos.x, pos.y - R + 0.32 * CAT_SCALE, pos.z);
  }

  /** Third-person camera (followcam.ts); the orbit target is kept on her for photo mode and the map. */
  private followCamera(dt: number, pos: THREE.Vector3) {
    const focus = this.focusAt(pos);
    this.d.controls.target.copy(focus);
    this.cam.lockable = !this.paused;
    // on a moving vehicle the view settles in behind, whichever side it started on
    if (this.seat && this.speed > 0.6) {
      const d = Math.atan2(Math.sin(this.heading + Math.PI - this.cam.yaw), Math.cos(this.heading + Math.PI - this.cam.yaw));
      this.cam.yaw += d * (1 - Math.exp(-1.8 * dt));
    }
    this.cam.update(dt, { pos: focus, heading: this.heading, speed: this.speed, grounded: this.grounded, sprinting: this.speed > WALK * 1.2 }, this.physics!, WALK, RUN);
    this.cat.root.visible = this.cam.distance > 0.42; // rather no cat than the inside of one
  }
}
