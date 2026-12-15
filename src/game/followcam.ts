// Third-person camera while playing as Badem: behind and a little above her; look around with the mouse
// (click locks the pointer, Esc releases) or a finger drag. It swings back behind her when left alone,
// climbs over obstacles behind her, and never goes through walls or under the ground.
import * as THREE from "three";
import type { Physics } from "./physics";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);
const clamp = THREE.MathUtils.clamp;

export interface FollowTarget {
  pos: THREE.Vector3;      // a point on her back, which the camera looks at
  heading: number;         // the way she faces (forward = (sin h, 0, cos h))
  speed: number;           // m/s
  grounded: boolean;
  sprinting: boolean;
}

/** How far behind her the camera starts, and its field of view at a walk: wide enough to see the street
 *  around her, not just the cat (the wheel or a pinch still zooms from 0.9 to 12 m). */
const DIST = 5.2, FOV = 58, PITCH = 0.36;

export class FollowCam {
  /** where the camera sits around her: yaw (camera at (sin yaw, ·, cos yaw) from her) and pitch above level */
  yaw = 0;
  pitch = PITCH;
  dist = DIST;
  private cur = DIST;
  private lift = 0;
  private quiet = 9; // seconds since the player last moved the view
  private t = new THREE.Vector3();
  private fov = FOV;
  private baseFov = 40;
  private intro: { t: number; from: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private dir = new THREE.Vector3();
  private look = new THREE.Vector3();
  private drags = new Map<number, [number, number]>();
  private pinch = 0;
  private on = false;
  /** whether a click may lock the pointer (not in photo mode, where the mouse is for the buttons) */
  lockable = true;

  constructor(private camera: THREE.PerspectiveCamera, private canvas: HTMLCanvasElement, private terrainHeight: (x: number, z: number) => number) {}

  /** The way the camera looks, flat on the ground (W walks this way). */
  get forward(): [number, number] { return [-Math.sin(this.yaw), -Math.cos(this.yaw)]; }

  start(target: FollowTarget) {
    this.baseFov = this.camera.fov;
    this.yaw = target.heading + Math.PI; // behind her
    this.pitch = PITCH; this.dist = this.cur = DIST; this.lift = 0; this.quiet = 9; this.fov = FOV;
    this.t.copy(target.pos);
    this.intro = { t: 0, from: this.camera.position.clone(), look: target.pos.clone() };
    if (!this.on) {
      this.on = true;
      this.canvas.addEventListener("pointerdown", this.down);
      addEventListener("pointermove", this.move);
      addEventListener("pointerup", this.up);
      addEventListener("pointercancel", this.up);
      this.canvas.addEventListener("wheel", this.wheel, { passive: false });
    }
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    this.canvas.removeEventListener("pointerdown", this.down);
    removeEventListener("pointermove", this.move);
    removeEventListener("pointerup", this.up);
    removeEventListener("pointercancel", this.up);
    this.canvas.removeEventListener("wheel", this.wheel);
    this.drags.clear();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  private turn(dx: number, dy: number) {
    this.yaw -= dx * 0.0032;
    this.pitch = clamp(this.pitch + dy * 0.0028, -0.4, 1.38);
    this.quiet = 0;
  }
  private down = (e: PointerEvent) => {
    this.drags.set(e.pointerId, [e.clientX, e.clientY]);
    if (e.pointerType === "mouse" && this.lockable && document.pointerLockElement !== this.canvas) {
      // the mouse steers the view without holding a button (Esc lets go)
      try { (this.canvas.requestPointerLock?.() as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* not allowed here */ }
    }
    if (this.drags.size === 2) this.pinch = this.spread();
  };
  private move = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && document.pointerLockElement === this.canvas) { this.turn(e.movementX, e.movementY); return; }
    const last = this.drags.get(e.pointerId);
    if (!last) return;
    if (this.drags.size === 2) { // two fingers: pinch to come closer or step back
      this.drags.set(e.pointerId, [e.clientX, e.clientY]);
      const s = this.spread();
      if (this.pinch > 0 && s > 0) this.dist = clamp(this.dist * (this.pinch / s), 0.9, 12);
      this.pinch = s;
      return;
    }
    this.turn(e.clientX - last[0], e.clientY - last[1]);
    this.drags.set(e.pointerId, [e.clientX, e.clientY]);
  };
  private up = (e: PointerEvent) => { this.drags.delete(e.pointerId); this.pinch = 0; };
  private wheel = (e: WheelEvent) => { e.preventDefault(); this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.0012), 0.9, 12); };
  private spread() {
    const p = [...this.drags.values()];
    return p.length < 2 ? 0 : Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
  }

  update(dt: number, target: FollowTarget, phys: Physics, walk: number, run: number) {
    this.quiet += dt;
    if (!this.lockable && document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    // a moment after the player lets the view be, it drifts round behind her as she walks
    // (not while she comes toward the camera: then it would spin)
    if (this.quiet > 1.1 && target.speed > 0.6) {
      const d = wrap(target.heading + Math.PI - this.yaw);
      if (Math.abs(d) < 2.3) this.yaw += d * ease(dt, 1.5 * clamp(target.speed / 3, 0.4, 1.4));
    }
    // follow her smoothly (a little slower up and down, so steps and kerbs don't jolt the view)
    this.t.x += (target.pos.x - this.t.x) * ease(dt, 16);
    this.t.z += (target.pos.z - this.t.z) * ease(dt, 16);
    this.t.y += (target.pos.y - this.t.y) * ease(dt, target.grounded ? 9 : 14);
    if (this.t.distanceTo(target.pos) > 6) this.t.copy(target.pos); // (a teleport: no long glide)

    // something in the way behind her: look over it from higher up
    const aim = (lift: number) => {
      const p = Math.min(1.42, this.pitch + lift), cp = Math.cos(p);
      return this.dir.set(Math.sin(this.yaw) * cp, Math.sin(p), Math.cos(this.yaw) * cp);
    };
    let want = 0, best = -1;
    for (const lift of [0, 0.3, 0.6, 0.95]) {
      const f = phys.sweep(this.t, aim(lift), this.dist, 0.12);
      if (f > best + 0.25) { best = f; want = lift; }
      if (f > this.dist * 0.8) break;
    }
    this.lift += (want - this.lift) * ease(dt, want > this.lift ? 7 : 2.2);
    aim(this.lift);
    const free = phys.sweep(this.t, this.dir, this.dist, 0.12) - 0.06;
    this.cur = free < this.cur ? Math.max(0.3, free) : this.cur + (Math.min(free, this.dist) - this.cur) * ease(dt, 4);
    const pos = this.t.clone().addScaledVector(this.dir, this.cur);
    const ground = this.terrainHeight(pos.x, pos.z) + 0.3;
    // Under a crossing the surface DEM describes the roof. The sphere sweep
    // already keeps the camera inside the bore and above its actual floor.
    if (pos.y < ground && this.t.y >= this.terrainHeight(this.t.x, this.t.z)) pos.y = ground;

    // a touch wider when she runs
    const fov = FOV + 8 * clamp((target.speed - walk) / (run - walk), 0, 1);
    this.fov += (fov - this.fov) * ease(dt, 4);
    // look a little over her, so she sits in the lower part of the view with the street ahead of her
    this.look.copy(this.t); this.look.y += 0.15 + 0.17 * this.cur;
    if (this.intro) { // gliding down from the map view
      const k = (this.intro.t += dt / 1.5), e = k >= 1 ? 1 : k * k * (3 - 2 * k);
      this.camera.position.lerpVectors(this.intro.from, pos, e);
      this.camera.fov = THREE.MathUtils.lerp(this.baseFov, this.fov, e);
      this.look.lerpVectors(this.intro.look, this.look, e);
      if (k >= 1) this.intro = null;
    } else {
      this.camera.position.copy(pos);
      this.camera.fov = this.fov;
    }
    this.camera.lookAt(this.look);
    this.camera.updateProjectionMatrix();
  }

  /** How close the camera is to her (to hide her rather than show the inside of her). */
  get distance() { return this.cur; }
}
