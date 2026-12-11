// Badem: a procedural low-poly brown tabby.
// The body is a hierarchy of joints with faceted parts attached; every pose is computed each frame
// and every joint is spring-smoothed toward it, so any state flows into any other
// (walk into a jump, a sit into a belly-up nap, …). Cat space: +Y up, +Z forward.
import * as THREE from "three";

export const CAT_SCALE = 1.25;

const C = (h: string) => new THREE.Color(h);
const COL = {
  base: C("#857561"), light: C("#a2927b"), stripe: C("#4a3d32"), dorsal: C("#372c24"), cream: C("#efe8dc"), brow: C("#c4b6a0"),
  belly: C("#bf9a6c"), nose: C("#d69a8c"), eye: C("#b3ad6a"), eyeIn: C("#8c8a4e"), pupil: C("#120f0d"), rim: C("#2c241f"),
  tip: C("#221c18"), earIn: C("#e0b8ac"), mouth: C("#6a3a36"), paw: C("#8d7e6c"), toe: C("#b3a593"),
};

type ColorFn = (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, t);
/** Soft low-frequency noise for fur variation (no per-face speckle). */
const soft = (x: number, y: number, z: number) => 0.5 + 0.25 * Math.sin(x * 37 + y * 11) * Math.sin(z * 29 - y * 17) + 0.25 * Math.sin(x * 13 - z * 21 + y * 5);

const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const GLOSS = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: new THREE.Color("#666") });

/** Smooth-shaded part, coloured per vertex by `fn(position, normal)` so patterns blend softly. */
function part(geo: THREE.BufferGeometry, fn: ColorFn | THREE.Color, mat: THREE.Material = MAT): THREE.Mesh {
  geo.computeVertexNormals();
  const p = geo.getAttribute("position"), n = geo.getAttribute("normal");
  const col = new Float32Array(p.count * 3);
  const v = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    nn.fromBufferAttribute(n, i);
    const c = fn instanceof THREE.Color ? fn : fn(v, nn);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  return m;
}

const ellipsoid = (rx: number, ry: number, rz: number, seg = 32) => new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)).scale(rx, ry, rz);
const capsule = (r: number, len: number, down: number) => new THREE.CapsuleGeometry(r, len, 8, 14).translate(0, -down, 0);

// ---- fur patterns ---------------------------------------------------------
/** Torso: soft mackerel stripes over back and flanks, a darker dorsal line, buff belly, cream bib. */
const torsoFur = (zOff: number, bibFront = false): ColorFn => (p, n) => {
  let c = mix(COL.base, COL.light, soft(p.x, p.y, p.z) * 0.6);
  const z = p.z + zOff;
  const band = Math.abs(Math.sin((z + 0.012 * Math.sin(p.y * 40)) * 21));          // stripes across the body
  const side = smooth(-0.55, 0.1, n.y);                                               // fade out toward the belly
  c = mix(c, COL.stripe, smooth(0.6, 0.92, band) * side * 0.95);
  c = mix(c, COL.dorsal, smooth(0.035, 0.01, Math.abs(p.x)) * smooth(0.06, 0.1, p.y)); // dorsal line
  c = mix(c, COL.belly, smooth(-0.35, -0.75, n.y));
  if (bibFront) c = mix(c, COL.cream, smooth(0.55, 0.85, n.z) * smooth(-0.04, 0.0, p.y) * smooth(0.07, 0.03, p.y) * 0.9); // small bib below the chin
  return c;
};

const headFur: ColorFn = (p, n) => {
  const { x, y, z } = p;
  let c = mix(COL.base, COL.light, 0.35 + soft(x, y, z) * 0.4);
  // the "M" and crown stripes
  const forehead = smooth(0.02, 0.05, y) * smooth(-0.03, 0.02, z);
  const lines = Math.max(smooth(0.012, 0.004, Math.abs(x)), smooth(0.009, 0.003, Math.abs(Math.abs(x) - 0.027)) * smooth(0.04, 0.055, y));
  c = mix(c, COL.stripe, forehead * lines * 0.9);
  c = mix(c, COL.stripe, smooth(0.06, 0.075, y) * smooth(0.02, -0.01, z) * smooth(0.6, 0.95, Math.abs(Math.sin(x * 95))) * 0.7);
  // pale "eyebrows"
  c = mix(c, COL.brow, smooth(0.04, 0.06, z) * smooth(0.016, 0.026, y) * smooth(0.054, 0.044, y) * smooth(0.012, 0.022, Math.abs(x)) * smooth(0.064, 0.05, Math.abs(x)));
  // cheek line
  c = mix(c, COL.stripe, smooth(0.055, 0.065, Math.abs(x)) * smooth(0.008, 0.002, Math.abs(y - 0.004 + (Math.abs(x) - 0.06) * 0.45)) * smooth(-0.01, 0.02, z) * 0.75);
  // cream chin and lower face
  c = mix(c, COL.cream, smooth(-0.025, -0.05, y) * smooth(-0.02, 0.03, z));
  void n;
  return c;
};

const legFur = (ring: number, front: boolean): ColorFn => (p) => {
  const c = mix(COL.base, COL.light, 0.4);
  return mix(c, COL.stripe, smooth(0.6, 0.9, Math.sin(p.y * ring)) * (front ? 0.55 : 0.7));
};

// ---- rig ------------------------------------------------------------------
export type CatState = "idle" | "walk" | "run" | "crouch" | "air" | "swim" | "sit" | "loaf" | "sleep" | "scramble" | "eat";

export interface CatInput {
  state: CatState;
  speed: number;   // m/s over ground
  velY: number;
  charge: number;  // 0..1 jump charge
  meow: number;    // 0..1 envelope while meowing
  ground?: number; // m/s actually travelled (unscaled), for paws that stay planted
}

const J = <T extends THREE.Object3D>(o: T, parent: THREE.Object3D, x = 0, y = 0, z = 0): T => { o.position.set(x, y, z); parent.add(o); return o; };

export class Cat {
  readonly root = new THREE.Group();
  private j: Record<string, THREE.Object3D> = {};
  private cur: Record<string, number> = {};
  private tgt: Record<string, number> = {};
  private phase = 0;
  private time = 0;
  private blinkT = 2;
  private look = { yaw: 0, pitch: 0, next: 2 };
  private earTwitch = 0;

  constructor() {
    const r = this.root;
    const body = new THREE.Group();          // whole body pose (height, pitch, belly-up roll)
    J(body, r, 0, 0.2, -0.06);
    const hips = J(new THREE.Group(), body);
    // one soft bean: the hip and chest ellipsoids overlap a lot, the belly hangs a little
    hips.add(part(ellipsoid(0.124, 0.118, 0.165), torsoFur(-0.05)));
    hips.add(part(ellipsoid(0.108, 0.08, 0.17).translate(0, -0.045, 0.09), torsoFur(0.04)));
    const chest = J(new THREE.Group(), hips, 0, 0.012, 0.18);
    chest.add(part(ellipsoid(0.116, 0.118, 0.155), torsoFur(0.14, true)));
    chest.add(part(ellipsoid(0.078, 0.084, 0.08).translate(0, 0.058, 0.085), (p, n) => mix(torsoFur(0.2)(p, n), COL.cream, smooth(0.35, 0.7, n.z) * smooth(0.09, 0.06, p.y) * smooth(0.02, 0.045, p.y)))); // neck + bib
    const neck = J(new THREE.Group(), chest, 0, 0.075, 0.11);
    const head = J(new THREE.Group(), neck, 0, 0.05, 0.05);
    head.scale.setScalar(1.18); // a big round face
    head.add(part(ellipsoid(0.1, 0.086, 0.088, 40), headFur));
    for (const sd of [-1, 1]) head.add(part(ellipsoid(0.044, 0.038, 0.042).translate(sd * 0.058, -0.024, 0.03), headFur)); // full cheeks
    // muzzle: two soft whisker pads, a tiny chin, a little pink nose
    for (const sd of [-1, 1]) head.add(part(ellipsoid(0.026, 0.021, 0.022).translate(sd * 0.0165, -0.03, 0.074), COL.cream));
    head.add(part(ellipsoid(0.0105, 0.007, 0.0075).translate(0, -0.0135, 0.0925), COL.nose, GLOSS));
    const jaw = J(new THREE.Group(), head, 0, -0.038, 0.045);
    jaw.add(part(ellipsoid(0.023, 0.012, 0.028).translate(0, -0.006, 0.02), COL.cream));
    head.add(part(ellipsoid(0.019, 0.011, 0.019).translate(0, -0.04, 0.06), COL.mouth));
    // eyes: big, round, glossy hazel with a darker inner ring, dark rims and two catchlights
    const eyes = J(new THREE.Group(), head);
    for (const sd of [-1, 1]) {
      const e = J(new THREE.Group(), eyes, sd * 0.036, 0.013, 0.071);
      e.rotation.y = sd * 0.36;
      e.add(part(ellipsoid(0.0265, 0.0265, 0.011, 24), COL.rim));
      e.add(part(ellipsoid(0.0235, 0.0235, 0.013, 24).translate(0, 0, 0.002), (p) => mix(COL.eye, COL.eyeIn, smooth(0.016, 0.006, Math.hypot(p.x, p.y)) * 0.6), GLOSS));
      e.add(part(ellipsoid(0.0085, 0.0165, 0.006, 20).translate(0, 0, 0.0125), COL.pupil, GLOSS));
      e.add(part(ellipsoid(0.0048, 0.0048, 0.003, 12).translate(0.007, 0.009, 0.0145), C("#ffffff")));
      e.add(part(ellipsoid(0.0022, 0.0022, 0.002, 10).translate(-0.006, -0.008, 0.0145), C("#ffffff")));
      this.j[sd < 0 ? "eyeR" : "eyeL"] = e;
    }
    // ears: small, rounded, wide apart, pink inside
    for (const sd of [-1, 1]) {
      const ear = J(new THREE.Group(), head, sd * 0.06, 0.056, -0.006);
      ear.rotation.z = -sd * 0.55;
      const shell = new THREE.ConeGeometry(0.03, 0.046, 18, 4).scale(1, 1, 0.5).translate(0, 0.016, 0);
      ear.add(part(shell, (p) => mix(COL.base, COL.stripe, smooth(0.024, 0.038, p.y) * 0.75)));
      const inner = new THREE.ConeGeometry(0.019, 0.033, 14, 3).scale(1, 1, 0.3).translate(0, 0.013, 0.0085);
      ear.add(part(inner, COL.earIn));
      this.j[sd < 0 ? "earR" : "earL"] = ear;
    }
    // whiskers
    const w: number[] = [];
    for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) w.push(sd * 0.03, -0.028 - k * 0.004, 0.084, sd * 0.14, -0.012 - k * 0.022, 0.07 - k * 0.01);
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(w, 3));
    head.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: "#f8f6f0", transparent: true, opacity: 0.8 })));

    // legs: soft capsules, round paws with pale toes
    const leg = (parent: THREE.Object3D, name: string, x: number, y: number, z: number, hind: boolean) => {
      const top = J(new THREE.Group(), parent, x, y, z);
      top.add(part(hind ? capsule(0.05, 0.045, 0.042).scale(1, 1, 1.15) : capsule(0.033, 0.064, 0.046), legFur(hind ? 45 : 60, !hind)));
      const mid = J(new THREE.Group(), top, 0, hind ? -0.085 : -0.092, hind ? 0.012 : 0);
      mid.add(part(capsule(0.026, 0.058, 0.04), legFur(70, !hind)));
      const paw = J(new THREE.Group(), mid, 0, -0.082, 0);
      paw.add(part(ellipsoid(0.031, 0.019, 0.039, 20).translate(0, 0, 0.012), (p) => mix(COL.paw, COL.toe, smooth(0.01, 0.04, p.z))));
      this.j[name + "1"] = top; this.j[name + "2"] = mid; this.j[name + "3"] = paw;
    };
    leg(chest, "FL", 0.064, -0.03, 0.06, false);
    leg(chest, "FR", -0.064, -0.03, 0.06, false);
    leg(hips, "HL", 0.074, -0.02, -0.05, true);
    leg(hips, "HR", -0.074, -0.02, -0.05, true);

    // tail: a fluffy taper, soft dark rings, a solid dark tip; a ball at each joint keeps bends round
    let parent: THREE.Object3D = J(new THREE.Group(), hips, 0, 0.055, -0.14);
    this.j.tail0 = parent;
    const ringCol = (i: number) => (p: THREE.Vector3) => {
      if (i >= 5) return COL.tip;
      const t = -p.z / 0.052 + i; // position along the tail in segments
      return mix(mix(COL.base, COL.light, 0.3), COL.stripe, smooth(0.55, 0.85, Math.abs(Math.sin(t * Math.PI))) * 0.9);
    };
    for (let i = 0; i < 7; i++) {
      const len = 0.052, r0 = 0.033 - i * 0.0019, r1 = r0 - 0.0019;
      const seg = new THREE.CylinderGeometry(r1, r0, len, 14, 3, true).translate(0, len / 2, 0).rotateX(-Math.PI / 2);
      parent.add(part(seg, ringCol(i)));
      parent.add(part(ellipsoid(r0, r0, r0, 16), ringCol(i)));
      const next = J(new THREE.Group(), parent, 0, 0, -len);
      this.j["tail" + (i + 1)] = next;
      parent = next;
    }
    parent.add(part(ellipsoid(0.02, 0.02, 0.026, 16).translate(0, 0, -0.008), COL.tip)); // rounded tip
    Object.assign(this.j, { body, hips, chest, neck, head, jaw, eyes });
    r.scale.setScalar(CAT_SCALE);
  }

  private set(k: string, v: number) { this.tgt[k] = v; }

  /** Pose targets for this frame. */
  private pose(inp: CatInput, dt: number) {
    const t = this.time;
    const T = this.tgt;
    for (const k of Object.keys(T)) T[k] = 0;
    this.set("bodyY", 0.2);
    this.set("eyes", 1);
    this.set("tail0.x", 0.25);
    for (let i = 1; i <= 7; i++) this.set(`tail${i}.x`, -0.06), this.set(`tail${i}.y`, 0.12 * Math.sin(t * 1.3 + i * 0.6));
    // default leg angles: hind legs bent like a cat's
    for (const s of ["HL", "HR"]) { this.set(`${s}1.x`, -0.35); this.set(`${s}2.x`, 0.6); this.set(`${s}3.x`, -0.25); }

    const gait = (A: number, offs: Record<string, number>, lift: number) => {
      for (const [leg, o] of Object.entries(offs)) {
        const a = 2 * Math.PI * (this.phase + o);
        const s = Math.sin(a), c = Math.cos(a);
        const hind = leg[0] === "H";
        this.tgt[`${leg}1.x`] = (hind ? -0.35 : 0) - A * s;
        this.tgt[`${leg}2.x`] = (hind ? 0.6 : 0) + lift * Math.max(0, c) * (hind ? 0.9 : 1.1);
        this.tgt[`${leg}3.x`] = (hind ? -0.25 : 0) - lift * Math.max(0, c) * 0.6;
      }
    };

    switch (inp.state) {
      case "idle": {
        this.set("chest.x", 0.015 * Math.sin(t * 2.2));
        this.set("head.y", this.look.yaw); this.set("head.x", this.look.pitch);
        this.set("tail0.x", 0.1);
        break;
      }
      case "walk": {
        gait(0.42, { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 }, 0.9);
        this.set("bodyY", 0.2 + 0.006 * Math.abs(Math.sin(2 * Math.PI * this.phase * 2)));
        this.set("head.y", this.look.yaw * 0.3);
        this.set("tail0.x", 0.55);
        for (let i = 1; i <= 7; i++) this.set(`tail${i}.x`, i < 4 ? -0.05 : -0.16);
        break;
      }
      case "run": {
        gait(0.85, { FL: 0, FR: 0.08, HL: 0.5, HR: 0.58 }, 1.2);
        const f = Math.sin(2 * Math.PI * this.phase);
        this.set("hips.x", 0.16 * f); this.set("chest.x", -0.22 * f);
        this.set("bodyY", 0.195 + 0.03 * Math.max(0, -f));
        this.set("head.x", 0.15 * f);
        this.set("tail0.x", 0.2);
        for (let i = 1; i <= 7; i++) this.set(`tail${i}.x`, -0.02), this.set(`tail${i}.y`, 0);
        break;
      }
      case "crouch": {
        const k = inp.charge;
        this.set("bodyY", 0.2 - 0.055 * k);
        for (const s of ["FL", "FR"]) { this.set(`${s}1.x`, -0.5 * k); this.set(`${s}2.x`, 1.1 * k); this.set(`${s}3.x`, -0.6 * k); }
        for (const s of ["HL", "HR"]) { this.set(`${s}1.x`, -0.35 - 0.6 * k); this.set(`${s}2.x`, 0.6 + 0.9 * k); this.set(`${s}3.x`, -0.25 - 0.3 * k); }
        this.set("hips.x", 0.12 * k);
        this.set("tail0.x", 0.1 - 0.3 * k);
        for (let i = 1; i <= 7; i++) this.set(`tail${i}.y`, 0.25 * k * Math.sin(t * 16 + i)); // the butt wiggle
        break;
      }
      case "air": {
        const up = THREE.MathUtils.clamp(inp.velY / 5, -1, 1);
        for (const s of ["FL", "FR"]) { this.set(`${s}1.x`, up > 0 ? -1.1 : -0.45); this.set(`${s}2.x`, up > 0 ? 0.2 : 0); }
        for (const s of ["HL", "HR"]) { this.set(`${s}1.x`, up > 0 ? 0.9 : -0.5); this.set(`${s}2.x`, up > 0 ? 0.2 : 0.7); this.set(`${s}3.x`, up > 0 ? 0.4 : -0.2); }
        this.set("hips.x", -0.15 * up);
        this.set("tail0.x", 0.4);
        for (let i = 1; i <= 7; i++) this.set(`tail${i}.x`, 0.05), this.set(`tail${i}.y`, 0);
        break;
      }
      case "scramble": {
        gait(1.0, { FL: 0, FR: 0.5, HL: 0.25, HR: 0.75 }, 1.3);
        this.set("hips.x", -0.45);
        this.set("tail0.x", 0.3);
        break;
      }
      case "swim": {
        gait(0.7, { FL: 0, HR: 0, FR: 0.5, HL: 0.5 }, 1.0);
        this.set("bodyY", 0.2);
        this.set("hips.x", 0.08);
        this.set("neck.x", -0.35); this.set("head.x", -0.25);
        this.set("earL.x", -0.5); this.set("earR.x", -0.5);
        this.set("tail0.x", 0);
        for (let i = 1; i <= 7; i++) this.set(`tail${i}.x`, 0), this.set(`tail${i}.y`, 0.1 * Math.sin(t * 6 + i));
        break;
      }
      case "sit": {
        // upright, front paws together, staring up at you
        this.set("bodyY", 0.12);
        this.set("hips.x", -0.62);
        for (const s of ["FL", "FR"]) { this.set(`${s}1.x`, 0.62); this.set(`${s}2.x`, 0); this.set(`${s}3.x`, 0); }
        this.tgt["FL1.z"] = -0.05; this.tgt["FR1.z"] = 0.05;
        for (const s of ["HL", "HR"]) { this.set(`${s}1.x`, -1.45); this.set(`${s}2.x`, 2.3); this.set(`${s}3.x`, -0.75); }
        this.set("neck.x", 0.25); this.set("head.x", 0.12 + this.look.pitch * 0.5); this.set("head.y", this.look.yaw * 0.6);
        // tail down to the ground behind her, then curled forward around her paws
        this.set("tail0.x", -1.15); this.set("tail0.y", 0.35);
        this.set("tail1.x", 0.55);
        for (let i = 2; i <= 7; i++) this.set(`tail${i}.y`, 0.32), this.set(`tail${i}.x`, 0.02);
        this.set("tail7.x", 0.2 * Math.sin(t * 1.5)); // the tip flicks
        break;
      }
      case "eat":
      case "loaf": {
        this.set("bodyY", 0.125);
        for (const s of ["FL", "FR"]) { this.set(`${s}1.x`, -1.35); this.set(`${s}2.x`, 2.4); this.set(`${s}3.x`, -0.9); }
        for (const s of ["HL", "HR"]) { this.set(`${s}1.x`, -1.45); this.set(`${s}2.x`, 2.3); this.set(`${s}3.x`, -0.75); }
        this.set("neck.x", 0.1); this.set("head.x", 0.15);
        this.set("eyes", 0.45);
        this.set("tail0.x", -0.3); this.set("tail0.y", -0.8);
        for (let i = 1; i <= 7; i++) this.set(`tail${i}.y`, -0.3);
        break;
      }
      case "sleep": {
        // belly up, paws curled, head tipped to the side
        this.set("bodyY", 0.135);
        this.set("bodyRoll", Math.PI);
        for (const s of ["FL", "FR"]) { this.set(`${s}1.x`, -0.9); this.set(`${s}2.x`, 1.7); this.set(`${s}3.x`, 1.1); }
        this.tgt["FL1.z"] = 0.35; this.tgt["FR1.z"] = -0.35;
        for (const s of ["HL", "HR"]) { this.set(`${s}1.x`, -0.75); this.set(`${s}2.x`, 1.0); this.set(`${s}3.x`, 0.6); }
        this.tgt["HL1.z"] = 0.55; this.tgt["HR1.z"] = -0.55;
        this.set("neck.z", 0.35); this.set("head.y", 0.35); this.set("head.x", -0.25);
        this.set("eyes", 0.06);
        this.set("chest.x", 0.025 * Math.sin(t * 1.4)); // slow breathing
        this.set("tail0.x", -0.1); this.set("tail0.y", 0.5);
        for (let i = 1; i <= 7; i++) this.set(`tail${i}.y`, 0.12), this.set(`tail${i}.x`, 0);
        break;
      }
    }
    // blinking and ear twitches when awake
    if (inp.state !== "sleep") {
      if (this.blinkT < 0.13) this.tgt.eyes = Math.min(this.tgt.eyes, 0.08);
      if (this.earTwitch > 0) this.tgt[(Math.floor(t) % 2 ? "earL" : "earR") + ".x"] = -0.5;
    }
    if (inp.meow > 0) {
      const e = Math.sin(Math.PI * inp.meow);
      this.tgt["jaw.x"] = 0.5 * e;
      this.tgt["head.x"] = (this.tgt["head.x"] ?? 0) - 0.3 * e;
      this.tgt.eyes = Math.min(this.tgt.eyes, 1 - 0.4 * e);
    }
    void dt;
  }

  update(dt: number, inp: CatInput) {
    this.time += dt;
    // gait phase: strides per second follow ground speed
    const stride = inp.state === "run" ? 0.55 : inp.state === "swim" ? 0.25 : inp.state === "scramble" ? 0.2 : 0.3;
    this.phase = (this.phase + (dt * Math.max(inp.speed, inp.state === "swim" || inp.state === "scramble" ? 0.8 : 0)) / (stride * CAT_SCALE)) % 1;
    this.blinkT -= dt;
    if (this.blinkT < 0) this.blinkT = 2.5 + Math.random() * 3.5;
    this.earTwitch -= dt;
    if (this.earTwitch < -4 - Math.random() * 6) this.earTwitch = 0.25;
    this.look.next -= dt;
    if (this.look.next < 0) {
      this.look.next = 2 + Math.random() * 4;
      this.look.yaw = (Math.random() - 0.5) * 1.2;
      this.look.pitch = (Math.random() - 0.6) * 0.4;
    }
    this.pose(inp, dt);

    const fast = inp.state === "walk" || inp.state === "run" || inp.state === "swim" || inp.state === "scramble";
    for (const [k, v] of Object.entries(this.tgt)) {
      const rate = k === "bodyRoll" ? 2.6 : fast ? 22 : 9;
      const c = this.cur[k] ?? 0;
      this.cur[k] = c + (v - c) * (1 - Math.exp(-rate * dt));
    }
    // apply
    const cur = this.cur, j = this.j;
    j.body.position.y = cur.bodyY ?? 0.2;
    j.body.rotation.z = cur.bodyRoll ?? 0;
    for (const [k, v] of Object.entries(cur)) {
      const dot = k.indexOf(".");
      if (dot < 0) continue;
      const o = j[k.slice(0, dot)];
      if (o) o.rotation[k.slice(dot + 1) as "x" | "y" | "z"] = v;
    }
    const eo = Math.max(0.06, cur.eyes ?? 1);
    j.eyeL.scale.y = j.eyeR.scale.y = eo;
  }
}
