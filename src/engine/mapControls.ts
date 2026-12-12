// The map camera, moved as a map is: the ground under a finger or the mouse stays under it. One finger or
// the left button moves the map, a pinch zooms towards the fingers, a twist turns it, two fingers up or
// down tilt it; the wheel zooms towards the pointer, the right button turns and tilts.
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);
const MIN_POLAR = 0.03; // (straight down would leave lookAt without a sense of north)
const GLIDE = 6; // how fast a flick's glide settles (1/s)

interface Pt { x: number; y: number }

export class MapControls extends THREE.EventDispatcher<{ start: object; end: object }> {
  readonly target = new THREE.Vector3();
  enabled = true;
  minDistance = 20;
  maxDistance = 22000;
  maxPolarAngle = Math.PI / 2;

  private pts = new Map<number, Pt>();
  private mode: "none" | "move" | "turn" | "pinch" | "tilt" | "two" = "none";
  private twoFrom: [Pt, Pt] | null = null;
  private vel = new THREE.Vector3(); // the map's glide after a flick (m/s)
  private recent: { t: number; d: THREE.Vector3 }[] = [];
  private wheel = 0; // zoom still to come (log scale)
  private wheelAt: Pt = { x: 0, y: 0 };
  private last = performance.now();
  private ray = new THREE.Raycaster();

  constructor(private camera: THREE.PerspectiveCamera, readonly domElement: HTMLElement) {
    super();
    domElement.style.touchAction = "none";
    domElement.addEventListener("pointerdown", this.down);
    domElement.addEventListener("pointermove", this.move);
    domElement.addEventListener("pointerup", this.up);
    domElement.addEventListener("pointercancel", this.up);
    domElement.addEventListener("wheel", this.onWheel, { passive: false });
    domElement.addEventListener("contextmenu", (e) => { if (this.enabled) e.preventDefault(); });
  }

  // ------------------------------------------------------------ input
  private down = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (!this.pts.size) this.dispatchEvent({ type: "start" });
    try { this.domElement.setPointerCapture(e.pointerId); } catch { /* (a pointer the browser no longer has) */ }
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.vel.set(0, 0, 0);
    this.wheel = 0;
    this.recent = [];
    if (this.pts.size === 1) this.mode = e.pointerType === "mouse" && (e.button === 2 || e.ctrlKey || e.shiftKey) ? "turn" : "move";
    else if (this.pts.size === 2) { this.mode = "two"; this.twoFrom = this.pair(); }
  };

  private move = (e: PointerEvent) => {
    const prev = this.pts.get(e.pointerId);
    if (!this.enabled || !prev) return;
    const now = { x: e.clientX, y: e.clientY };
    if (this.mode === "move") {
      const a = this.ground(prev), b = this.ground(now);
      if (a && b) this.shift(a.sub(b));
    } else if (this.mode === "turn") {
      this.turn(-(now.x - prev.x) * 0.005, this.target);
      this.tilt(-(now.y - prev.y) * 0.003);
    } else if (this.pts.size === 2) {
      let was = this.pair();
      this.pts.set(e.pointerId, now);
      const [p2, q2] = this.pair();
      // (once it is clear what the fingers are doing, it counts from where they first touched)
      if (this.mode === "two") { this.decide(p2, q2); if (this.mode !== "two") was = this.twoFrom!; }
      if (this.mode === "tilt") this.tilt(-((p2.y - was[0].y) + (q2.y - was[1].y)) / 2 * 0.004);
      else if (this.mode === "pinch") this.pinch(was[0], was[1], p2, q2);
      return;
    }
    this.pts.set(e.pointerId, now);
  };

  private up = (e: PointerEvent) => {
    if (!this.pts.delete(e.pointerId)) return;
    if (this.pts.size === 1) { this.mode = "move"; this.recent = []; return; } // (a pinch ending in one finger moves on)
    if (this.pts.size) return;
    // a flick: the map glides on for a moment
    const t = performance.now(), d = new THREE.Vector3();
    const r = this.recent.filter((x) => t - x.t < 90);
    if (this.mode === "move" && r.length >= 2) {
      for (const x of r) d.add(x.d);
      this.vel.copy(d).divideScalar(Math.max(0.016, (t - r[0].t) / 1000));
      // (it glides at most a little over half the view's distance: a nudge on, not a throw)
      this.vel.clampLength(0, this.camera.position.distanceTo(this.target) * 0.6 * GLIDE);
    }
    this.mode = "none";
    this.dispatchEvent({ type: "end" });
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.enabled) return;
    e.preventDefault();
    // a right-drag on a trackpad (two fingers pressed) comes as scrolling: it turns and tilts, as the right
    // button does (the content following the fingers); with a button held, the wheel never zooms
    if (this.mode === "turn") { this.turn(e.deltaX * 0.005, this.target); this.tilt(e.deltaY * 0.003); return; }
    if (this.pts.size) return;
    this.dispatchEvent({ type: "start" });
    const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    // (a trackpad pinch arrives as the wheel with ctrl held, in small steps)
    this.wheel += e.deltaY * px * (e.ctrlKey ? 0.01 : 0.0015);
    this.wheelAt = { x: e.clientX, y: e.clientY };
    this.vel.set(0, 0, 0);
    this.dispatchEvent({ type: "end" });
  };

  private pair(): [Pt, Pt] {
    const [a, b] = [...this.pts.values()];
    return [{ ...a }, { ...b }];
  }

  /**
   * Two fingers: a tilt if both go up or down together, else a pinch (zoom, turn and move at once). The two
   * fingers' moves arrive one at a time, so it waits until both have moved before it judges.
   */
  private decide(p: Pt, q: Pt) {
    const [p0, q0] = this.twoFrom!;
    const dp = { x: p.x - p0.x, y: p.y - p0.y }, dq = { x: q.x - q0.x, y: q.y - q0.y };
    const lp = Math.hypot(dp.x, dp.y), lq = Math.hypot(dq.x, dq.y);
    const spread = Math.abs(Math.hypot(q.x - p.x, q.y - p.y) - Math.hypot(q0.x - p0.x, q0.y - p0.y));
    let twist = Math.atan2(q.y - p.y, q.x - p.x) - Math.atan2(q0.y - p0.y, q0.x - p0.x);
    twist = Math.abs(Math.atan2(Math.sin(twist), Math.cos(twist)));
    // (one finger running ahead tips the line between them: only a clear spread or turn counts before both move)
    if (Math.min(lp, lq) < 6) { if (spread > 30 || twist > 0.35 || Math.max(lp, lq) > 50) this.mode = "pinch"; return; }
    const ay = (dp.y + dq.y) / 2, ax = (dp.x + dq.x) / 2;
    const together = Math.sign(dp.y) === Math.sign(dq.y) && Math.abs(ay) > 1.3 * Math.abs(ax);
    this.mode = together && spread < 0.5 * (lp + lq) / 2 && twist < 0.25 ? "tilt" : "pinch";
  }

  // ------------------------------------------------------------ moves
  /** The point on the ground (the level of what the camera looks at) under a point of the screen. */
  private ground(p: Pt): THREE.Vector3 | null {
    this.sync();
    const r = this.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1), this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (d.y > -0.02) return null; // at or above the horizon
    const t = (this.target.y - o.y) / d.y;
    const far = this.camera.position.distanceTo(this.target) * 12;
    return t > 0 && t < far ? o.clone().addScaledVector(d, t) : null;
  }

  private shift(d: THREE.Vector3) {
    d.y = 0;
    this.camera.position.add(d);
    this.target.add(d);
    this.recent.push({ t: performance.now(), d: d.clone() });
    if (this.recent.length > 8) this.recent.shift();
  }

  /** Turns the view about the upright through `about`. */
  private turn(a: number, about: THREE.Vector3) {
    about = about.clone(); // (it may be the target itself, which moves here)
    for (const v of [this.camera.position, this.target]) v.sub(about).applyAxisAngle(UP, a).add(about);
  }

  /** Scales the view about a point on the ground (towards it below 1). */
  private scale(s: number, about: THREE.Vector3) {
    const d = this.camera.position.distanceTo(this.target);
    s = THREE.MathUtils.clamp(s, this.minDistance / d, this.maxDistance / d);
    about = about.clone();
    for (const v of [this.camera.position, this.target]) v.sub(about).multiplyScalar(s).add(about);
    this.target.y = about.y;
  }

  private tilt(da: number) {
    const off = this.camera.position.clone().sub(this.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.phi = THREE.MathUtils.clamp(sph.phi + da, MIN_POLAR, this.maxPolarAngle);
    this.camera.position.copy(this.target).add(off.setFromSpherical(sph));
  }

  /**
   * The ground under both fingers stays under them: the move, turn and zoom that take where they were
   * to where they are, worked out on the ground itself.
   */
  private pinch(p0: Pt, q0: Pt, p1: Pt, q1: Pt) {
    const a0 = this.ground(p0), b0 = this.ground(q0), a1 = this.ground(p1), b1 = this.ground(q1);
    if (!a0 || !b0 || !a1 || !b1) return;
    const was = b0.clone().sub(a0), now = b1.clone().sub(a1);
    if (now.length() < 1e-3) return;
    const s = THREE.MathUtils.clamp(was.length() / now.length(), 0.8, 1.25);
    const turn = Math.atan2(now.z, now.x) - Math.atan2(was.z, was.x);
    const mid0 = a0.clone().add(b0).multiplyScalar(0.5), mid1 = a1.clone().add(b1).multiplyScalar(0.5);
    // (the view moves so mid1 lands on mid0, then turns and scales about it)
    this.shift(mid0.clone().sub(mid1));
    this.turn(turn, mid0);
    this.scale(s, mid0);
  }

  /** The camera's matrices, up to date with any move made since the last frame (the rays need them). */
  private sync() {
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }

  // ------------------------------------------------------------ each frame
  update() {
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.enabled && Math.abs(this.wheel) > 1e-4) {
      const k = this.wheel * (1 - Math.exp(-dt * 14));
      this.wheel -= k;
      const at = this.ground(this.wheelAt) ?? this.target.clone();
      this.scale(Math.exp(k), at);
    }
    if (this.vel.lengthSq() > 0.01 && !this.pts.size) {
      const d = this.vel.clone().multiplyScalar(dt);
      this.camera.position.add(d);
      this.target.add(d);
      this.vel.multiplyScalar(Math.exp(-dt * GLIDE));
    }
    // the angle and distance limits (a fly or the keys may have moved it too)
    const off = this.camera.position.clone().sub(this.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    const phi = THREE.MathUtils.clamp(sph.phi, MIN_POLAR, this.maxPolarAngle);
    const r = THREE.MathUtils.clamp(sph.radius, this.minDistance, this.maxDistance);
    if (phi !== sph.phi || r !== sph.radius) { sph.phi = phi; sph.radius = r; this.camera.position.copy(this.target).add(off.setFromSpherical(sph)); }
    this.sync();
  }
}
