// Statues and monuments built from boxes, ellipsoids and limbs: Ulus' Victory Monument (Zafer Anıtı, Heinrich
// Krippel, 1927) with its horse, rider and bronzes, Güven Anıtı, the Taksim and Hippodrome monuments, and the
// landmark gates, churches and pavilions of the Old City and Beyoğlu. Figures are smooth forms, with no faces.
import * as THREE from "three";
import type { Builder } from "./geom";
import { DOME, OCT, place } from "./shapes";

type V = [number, number, number];
const C = (h: string) => new THREE.Color(h);
const BRONZE = C("#4d4233"), BRONZE_L = C("#5f5241"), BRONZE_D = C("#3d3428");
const MARBLE = C("#e7dfcf"), MARBLE_D = C("#d3c8b1"), MARBLE_T = C("#efe9dc"), RELIEF = C("#cfc3a8"), CARVED = C("#ddd2bb"), PAVING = C("#bdb5a6");

const UP = new THREE.Vector3(0, 1, 0);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const SPH = new THREE.SphereGeometry(1, 14, 10);
const CYL_C = new THREE.CylinderGeometry(1, 1, 1, 10, 1), CYL_R = new THREE.CylinderGeometry(1, 1, 1, 32, 1);
const SPH_LO = new THREE.SphereGeometry(1, 10, 7);

/** Places parts in a local frame: x forward, y up, z to the right-hand side, at (x, y, z) turned by `yaw`. */
class Rig {
  P: THREE.Matrix4;
  constructor(public b: Builder, x: number, y: number, z: number, yaw: number, public s = 1) {
    this.P = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(1, 1, 1));
  }
  /** A child frame (a figure on its own spot, turned its own way, at its own scale). */
  child(x: number, y: number, z: number, yaw: number, s: number): Rig {
    const r = new Rig(this.b, 0, 0, 0, 0, s);
    r.P = this.P.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x * this.s, y * this.s, z * this.s), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(1, 1, 1)));
    return r;
  }
  private m(c: V, q: THREE.Quaternion, sc: V): THREE.Matrix4 {
    const s = this.s;
    return this.P.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(c[0] * s, c[1] * s, c[2] * s), q, new THREE.Vector3(sc[0] * s, sc[1] * s, sc[2] * s)));
  }
  box(c: V, size: V, col: THREE.Color, rz = 0, ry = 0, rx = 0) {
    this.b.add(BOX, this.m(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), size), col);
  }
  /** An ellipsoid, optionally tilted about z (pitch, in the forward/up plane). */
  ell(c: V, r: V, col: THREE.Color, rz = 0, lo = false) {
    this.b.add(lo ? SPH_LO : SPH, this.m(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), r), col);
  }
  /** A limb from a to b, tapering from radius r0 to r1, rounded at both ends. */
  limb(a: V, bb: V, r0: number, r1: number, col: THREE.Color, seg = 8) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...bb), d = B.clone().sub(A), len = d.length();
    if (len < 1e-4) return;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
    const mid: V = [(a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2, (a[2] + bb[2]) / 2];
    this.b.add(new THREE.CylinderGeometry(r1, r0, len, seg, 1, true), this.m(mid, q, [1, 1, 1]), col);
    this.b.add(SPH_LO, this.m(a, new THREE.Quaternion(), [r0, r0, r0]), col);
    this.b.add(SPH_LO, this.m(bb, new THREE.Quaternion(), [r1, r1, r1]), col);
  }
  /** A square-sectioned block tapering from (w0 × d0) at its foot to (w1 × d1) at its top. */
  taper(c: V, w0: number, d0: number, w1: number, d1: number, h: number, col: THREE.Color) {
    // a four-sided cylinder turned 45°, scaled so its sides are the given widths
    const g = new THREE.CylinderGeometry(1, 1, 1, 4, 1).rotateY(Math.PI / 4);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const top = p.getY(i) > 0, sx = Math.sign(p.getX(i)), sz = Math.sign(p.getZ(i));
      p.setXYZ(i, (sx * (top ? w1 : w0)) / 2, p.getY(i), (sz * (top ? d1 : d0)) / 2);
    }
    g.computeVertexNormals();
    this.b.add(g, this.m([c[0], c[1] + h / 2, c[2]], new THREE.Quaternion(), [1, h, 1]), col);
  }
  cyl(c: V, r0: number, r1: number, h: number, col: THREE.Color, seg = 12, rz = 0) {
    this.b.add(new THREE.CylinderGeometry(r1, r0, h, seg, 1), this.m(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), [1, 1, 1]), col);
  }
}

// ------------------------------------------------------------------------------------------- figures
/** A standing or striding figure from its joints (life size, metres, feet on y = 0, facing +x). */
interface Pose {
  hip: V; chest: V; head: V;
  sh: [V, V]; el: [V, V]; ha: [V, V];   // shoulders, elbows, hands: left (−z), right (+z)
  kn: [V, V]; ft: [V, V];               // knees, ankles
  skirt?: number;                       // a long dress or coat flaring to this radius at the hem
}

function figure(r: Rig, p: Pose, col: THREE.Color, dark: THREE.Color) {
  // legs
  for (const i of [0, 1]) {
    const h: V = [p.hip[0], p.hip[1] - 0.05, p.hip[2] + (i ? 0.1 : -0.1)];
    r.limb(h, p.kn[i], 0.085, 0.065, col);
    r.limb(p.kn[i], p.ft[i], 0.065, 0.05, dark);                                             // puttees/boots
    r.box([p.ft[i][0] + 0.07, p.ft[i][1] - 0.03, p.ft[i][2]], [0.27, 0.08, 0.1], dark);       // feet
  }
  // body: hips, a tunic over the chest, the neck
  r.ell(p.hip, [0.15, 0.13, 0.19], col);
  const mid: V = [(p.hip[0] + p.chest[0]) / 2, (p.hip[1] + p.chest[1]) / 2, (p.hip[2] + p.chest[2]) / 2];
  const lean = Math.atan2(p.chest[0] - p.hip[0], p.chest[1] - p.hip[1]);
  r.ell(mid, [0.15, 0.24, 0.19], col, -lean);
  r.ell(p.chest, [0.14, 0.14, 0.21], col, -lean);
  if (p.skirt) {
    const hem: V = [p.hip[0] - 0.02, 0.18, p.hip[2]];
    r.limb(hem, [p.hip[0], p.hip[1] + 0.05, p.hip[2]], p.skirt, 0.17, col, 10);
  }
  r.limb([p.chest[0], p.chest[1] + 0.1, p.chest[2]], [p.head[0], p.head[1] - 0.08, p.head[2]], 0.055, 0.05, col);
  r.ell(p.head, [0.1, 0.12, 0.095], col);
  // arms
  for (const i of [0, 1]) {
    r.limb(p.sh[i], p.el[i], 0.06, 0.05, col);
    r.limb(p.el[i], p.ha[i], 0.05, 0.04, col);
    r.ell(p.ha[i], [0.05, 0.055, 0.04], col);
  }
}

/** The 1915–22 soldier's helmet (a round crown and a short brim). */
function helmet(r: Rig, head: V, col: THREE.Color) {
  r.ell([head[0], head[1] + 0.04, head[2]], [0.13, 0.1, 0.125], col);
  r.cyl([head[0], head[1] + 0.0, head[2]], 0.155, 0.15, 0.02, col);
}

function rifle(r: Rig, a: V, b: V, col: THREE.Color) {
  r.limb(a, b, 0.03, 0.02, col, 5);
  // the bayonet beyond the muzzle
  const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
  r.limb(b, [b[0] + (d[0] / l) * 0.4, b[1] + (d[1] / l) * 0.4, b[2] + (d[2] / l) * 0.4], 0.012, 0.004, col, 4);
}

/** The soldier stepping forward, his right arm raised ahead, the rifle with fixed bayonet in his left. */
function soldierStriding(r: Rig) {
  const p: Pose = {
    hip: [0, 0.98, 0], chest: [0.12, 1.4, 0], head: [0.2, 1.68, 0],
    sh: [[0.12, 1.48, -0.2], [0.14, 1.48, 0.2]],
    el: [[0.18, 1.2, -0.27], [0.42, 1.62, 0.2]],
    ha: [[0.36, 1.06, -0.26], [0.66, 1.84, 0.16]],
    kn: [[0.34, 0.6, -0.1], [-0.16, 0.52, 0.1]],
    ft: [[0.36, 0.1, -0.1], [-0.42, 0.12, 0.1]],
  };
  figure(r, p, BRONZE, BRONZE_D);
  helmet(r, p.head, BRONZE_D);
  rifle(r, [0.05, 0.7, -0.27], [0.78, 1.55, -0.27], BRONZE_D);
}

/** The soldier at ease, the right hand shading his eyes as he looks far off, the rifle grounded at his side. */
function soldierLooking(r: Rig) {
  const p: Pose = {
    hip: [0, 0.98, 0], chest: [0.02, 1.42, 0], head: [0.06, 1.7, 0],
    sh: [[0.02, 1.49, -0.21], [0.02, 1.49, 0.21]],
    el: [[0.02, 1.2, -0.3], [0.2, 1.5, 0.36]],
    ha: [[0.1, 1.0, -0.28], [0.16, 1.73, 0.08]],
    kn: [[0.08, 0.55, -0.11], [-0.04, 0.55, 0.12]],
    ft: [[0.1, 0.1, -0.12], [-0.08, 0.1, 0.13]],
  };
  figure(r, p, BRONZE, BRONZE_D);
  helmet(r, p.head, BRONZE_D);
  rifle(r, [0.12, 0.05, -0.36], [0.12, 1.25, -0.36], BRONZE_D);
}

/** The woman of the war of independence, bent forward under an artillery shell carried on her back. */
function womanWithShell(r: Rig) {
  const p: Pose = {
    hip: [0, 0.9, 0], chest: [0.32, 1.2, 0], head: [0.52, 1.3, 0],
    sh: [[0.3, 1.3, -0.2], [0.3, 1.3, 0.2]],
    el: [[0.24, 1.48, -0.3], [0.5, 1.05, 0.26]],
    ha: [[0.12, 1.58, -0.18], [0.62, 0.86, 0.2]],
    kn: [[0.3, 0.5, -0.1], [-0.1, 0.48, 0.1]],
    ft: [[0.34, 0.1, -0.1], [-0.24, 0.1, 0.1]],
    skirt: 0.34,
  };
  figure(r, p, BRONZE, BRONZE_D);
  // headscarf falling to her shoulders
  r.ell([p.head[0] - 0.03, p.head[1] + 0.01, 0], [0.13, 0.14, 0.12], BRONZE_L);
  r.limb([p.head[0] - 0.06, p.head[1], 0], [p.chest[0] - 0.12, p.chest[1] + 0.06, 0], 0.11, 0.17, BRONZE_L, 8);
  // the shell across her back, nose up over her left shoulder
  r.limb([-0.12, 1.08, 0.05], [0.18, 1.62, -0.12], 0.085, 0.085, BRONZE_L, 10);
  r.limb([0.18, 1.62, -0.12], [0.26, 1.78, -0.16], 0.085, 0.012, BRONZE_L, 10);
  // a cloth bundle on her hip
  r.ell([-0.06, 0.95, 0.22], [0.12, 0.1, 0.08], BRONZE_L);
}

// ----------------------------------------------------------------------------------- horse and rider
/** The horse standing square, neck arched and head drawn in; life size, facing +x, hooves on y = 0. */
function horse(r: Rig) {
  const c = BRONZE, d = BRONZE_D;
  r.ell([0, 1.27, 0], [0.82, 0.37, 0.3], c);                    // barrel
  r.ell([0.6, 1.32, 0], [0.4, 0.41, 0.29], c);                  // chest and shoulder
  r.ell([-0.62, 1.36, 0], [0.42, 0.4, 0.32], c);                // quarters
  r.ell([-0.5, 1.14, 0], [0.3, 0.3, 0.27], c);                  // thigh
  // neck, rising and arching
  r.limb([0.7, 1.42, 0], [1.0, 1.86, 0], 0.32, 0.2, c, 10);
  r.limb([1.0, 1.86, 0], [1.14, 2.04, 0], 0.2, 0.15, c, 10);
  r.box([0.9, 1.92, 0], [0.62, 0.1, 0.07], d, 0.98);          // the mane, cropped
  // head, carried low on the bit (forehead near upright)
  r.limb([1.18, 2.02, 0], [1.36, 1.55, 0], 0.13, 0.085, c, 8);
  r.ell([1.37, 1.56, 0], [0.08, 0.09, 0.085], c);               // muzzle
  for (const sd of [-1, 1]) r.limb([1.13, 2.1, sd * 0.06], [1.1, 2.24, sd * 0.08], 0.03, 0.008, c, 5); // ears
  // legs: forearm/gaskin, then cannon, then hoof
  const legs: { top: V; knee: V; foot: V; hind: boolean }[] = [
    { top: [0.62, 1.05, -0.17], knee: [0.66, 0.55, -0.17], foot: [0.68, 0.08, -0.17], hind: false },
    { top: [0.6, 1.05, 0.17], knee: [0.74, 0.58, 0.17], foot: [0.86, 0.12, 0.17], hind: false },   // stepping
    { top: [-0.62, 1.05, -0.18], knee: [-0.8, 0.6, -0.18], foot: [-0.72, 0.08, -0.18], hind: true },
    { top: [-0.6, 1.05, 0.18], knee: [-0.66, 0.6, 0.18], foot: [-0.52, 0.08, 0.18], hind: true },
  ];
  for (const l of legs) {
    r.limb(l.top, l.knee, l.hind ? 0.12 : 0.1, 0.065, c);
    r.limb(l.knee, l.foot, 0.055, 0.05, c);
    r.cyl([l.foot[0] + 0.02, 0.05, l.foot[2]], 0.08, 0.065, 0.1, d, 8);
  }
  // the tail, full and long, falling close behind
  r.limb([-1.0, 1.5, 0], [-1.12, 1.2, 0], 0.07, 0.1, c, 8);
  r.limb([-1.12, 1.2, 0], [-1.12, 0.55, 0], 0.1, 0.13, c, 8);
  // the saddle cloth and saddle
  r.box([0.0, 1.6, 0], [0.62, 0.06, 0.66], d);
  for (const sd of [-1, 1]) r.box([0.0, 1.38, sd * 0.33], [0.6, 0.42, 0.03], d);
  // bridle and reins to the rider's hands
  r.limb([1.3, 1.62, -0.09], [0.48, 1.98, -0.13], 0.012, 0.012, d, 4);
  r.limb([1.3, 1.62, 0.09], [0.48, 1.98, 0.13], 0.012, 0.012, d, 4);
}

/** The rider upright in field uniform and peaked cap, reins gathered in both hands. */
function rider(r: Rig) {
  const c = BRONZE, d = BRONZE_D;
  for (const sd of [-1, 1]) {
    r.limb([0.02, 1.77, sd * 0.17], [0.34, 1.6, sd * 0.33], 0.095, 0.075, c);       // thighs along the flanks
    r.limb([0.34, 1.6, sd * 0.33], [0.3, 1.12, sd * 0.34], 0.07, 0.06, d);          // riding boots
    r.box([0.36, 1.07, sd * 0.34], [0.26, 0.08, 0.1], d);
  }
  r.ell([0.0, 1.8, 0], [0.18, 0.13, 0.21], c);                                       // seat, the coat's skirts
  r.limb([-0.02, 1.8, 0], [0.04, 2.3, 0], 0.17, 0.19, c, 10);                       // the tunic
  r.cyl([0.0, 1.92, 0], 0.18, 0.18, 0.05, d, 10);                                     // belt
  r.ell([0.04, 2.3, 0], [0.15, 0.1, 0.23], c);                                       // shoulders
  for (const sd of [-1, 1]) {
    r.limb([0.05, 2.32, sd * 0.21], [0.2, 2.06, sd * 0.22], 0.06, 0.052, c);       // upper arms
    r.limb([0.2, 2.06, sd * 0.22], [0.46, 1.98, sd * 0.13], 0.05, 0.042, c);       // forearms
    r.ell([0.48, 1.98, sd * 0.13], [0.05, 0.05, 0.045], c);                         // gloved hands
  }
  r.limb([0.05, 2.38, 0], [0.06, 2.48, 0], 0.06, 0.055, c);                         // neck, high collar
  r.ell([0.07, 2.57, 0], [0.105, 0.12, 0.095], c);                                  // head
  // the peaked officer's cap: band, a crown wider than the band, a visor ahead
  r.cyl([0.07, 2.66, 0], 0.104, 0.108, 0.06, d, 12);
  r.cyl([0.07, 2.71, 0], 0.11, 0.13, 0.05, c, 12);
  r.box([0.17, 2.64, 0], [0.1, 0.015, 0.17], d, -0.25);
}

// ---------------------------------------------------------------------------------------- the pedestal
function pedestal(r: Rig, seed: number) {
  // the square it stands in, the broad plinth with a chamfered top, the shaft, cornice and top slab
  r.box([0, 0.15, 0], [12, 0.3, 9.5], PAVING);
  r.box([0, 0.3 + 0.55, 0], [6.4, 1.1, 5.0], MARBLE_D);
  r.taper([0, 1.4, 0], 6.4, 5.0, 5.6, 4.2, 0.4, MARBLE);
  r.box([0, 1.8 + 0.12, 0], [5.2, 0.24, 3.8], MARBLE_D);
  const y0 = 2.04, H = 3.85;
  r.taper([0, y0, 0], 4.6, 3.4, 4.1, 3.0, H, MARBLE);
  // pilasters at the corners
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    r.taper([sx * 2.08, y0, sz * 1.48], 0.5, 0.5, 0.44, 0.44, H, MARBLE_T);
  }
  // relief panels: two on each long face (a battle above, the people below), one tall on each end
  // a panel: a raised field, and on it a crowd of figures in low relief (bodies, heads, here and there a
  // horse), deterministic
  const panel = (cx: number, cy: number, cz: number, w: number, h: number, alongX: boolean, out: number, k0: number) => {
    const t = 0.05;
    r.box([cx, cy, cz], alongX ? [w + 0.16, h + 0.16, t] : [t, h + 0.16, w + 0.16], MARBLE_D);
    r.box([cx + (alongX ? 0 : out * 0.02), cy, cz + (alongX ? out * 0.02 : 0)], alongX ? [w, h, t] : [t, h, w], RELIEF);
    const n = Math.round(w / 0.36);
    for (let i = 0; i < n; i++) {
      const rr = (j: number) => frac(Math.sin(seed * 7.1 + (k0 + i) * 12.9898 + j * 78.233) * 43758.5453);
      const u = -w / 2 + (i + 0.5) * (w / n) + (rr(0) - 0.5) * 0.1;
      const fh = h * (0.55 + 0.25 * rr(1)), base = cy - h / 2 + 0.08;
      const at = (dy: number, du = 0): V => alongX ? [cx + u + du, base + dy, cz + out * 0.05] : [cx + out * 0.05, base + dy, cz + u + du];
      const sz = (a: number, b: number): V => alongX ? [a, b, 0.035] : [0.035, b, a];
      if (rr(2) < 0.18 && i < n - 1) {
        // a horse across the panel
        r.ell(at(fh * 0.52, 0.15), sz(0.3, 0.13), CARVED, 0, true);
        r.ell(at(fh * 0.72, 0.42), sz(0.08, 0.14), CARVED, 0, true);
        for (const lx of [-0.05, 0.3]) r.ell(at(fh * 0.25, lx), sz(0.035, fh * 0.25), CARVED, 0, true);
        i++;
        continue;
      }
      r.ell(at(fh * 0.45), sz(0.09, fh * 0.42), CARVED, alongX ? (rr(3) - 0.5) * 0.5 : 0, true);
      r.ell(at(fh * 0.94), sz(0.065, 0.075), CARVED, 0, true);
    }
  };
  for (const sd of [-1, 1]) {
    // (set on the tapering faces: the face at height y lies at half its width there)
    const face = (y: number, w0: number, w1: number) => (w0 + ((w1 - w0) * (y - y0)) / H) / 2 + 0.01;
    for (const [y, h, k] of [[y0 + 2.75, 1.15, 10], [y0 + 1.15, 1.1, 25]]) panel(0, y, sd * face(y, 3.4, 3.0), 2.9, h, true, sd, sd * k);
    for (const [y, h, k] of [[y0 + 2.6, 1.3, 40], [y0 + 1.0, 1.0, 55]]) panel(sd * face(y, 4.6, 4.1), y, 0, 1.6, h, false, sd, sd * k);
  }
  // frieze, cornice, the sloped top slab and the bronze plate the horse stands on
  r.box([0, y0 + H + 0.12, 0], [4.3, 0.24, 3.2], MARBLE_D);
  r.box([0, y0 + H + 0.36, 0], [4.75, 0.24, 3.6], MARBLE_T);
  r.taper([0, y0 + H + 0.48, 0], 4.6, 3.5, 4.1, 3.0, 0.28, MARBLE);
  return y0 + H + 0.76;
}

const frac = (v: number) => v - Math.floor(v);

/** Where a horse-and-rider model stands on the Victory Monument: forward of its centre, on the pedestal's top. */
export const ZAFER_SEAT = { forward: 0.15, up: 2.04 + 3.85 + 0.76 };

/**
 * Ulus' Victory Monument at (x, g, z), the horse facing `bearing` (degrees from north, clockwise).
 * The figures are larger than life (the horse and rider at 1.7×, the soldiers at 1.35×).
 */
export function zaferAniti(b: Builder, x: number, g: number, z: number, bearing: number, opts: { rider?: boolean } = {}) {
  // local x forward: rotating +x to the bearing (world x east, z south)
  const yaw = THREE.MathUtils.degToRad(90 - bearing);
  const R = new Rig(b, x, g, z, yaw);
  const top = pedestal(R, 7);
  // (the horse and rider from code, unless a model stands there instead: see ZAFER_SEAT)
  if (opts.rider !== false) {
    const H = R.child(0.15, top, 0, 0, 1.7);
    horse(H);
    rider(H);
  }
  // the bronzes at its foot, on their own low plinths: the soldiers before its front corner, the woman at the back
  const plinth = (px: number, pz: number, w: number, d: number) => { R.box([px, 0.3 + 0.4, pz], [w, 0.8, d], MARBLE_D); return 1.1; };
  const y1 = plinth(3.9, -3.4, 1.7, 1.5);
  soldierStriding(R.child(3.9, y1, -3.4, -0.35, 1.35));
  const y2 = plinth(4.3, 1.6, 1.3, 1.3);
  soldierLooking(R.child(4.3, y2, 1.6, 0.5, 1.35));
  const y3 = plinth(-3.9, -3.2, 1.5, 1.3);
  womanWithShell(R.child(-3.9, y3, -3.2, 0.15, 1.35));
}

// ------------------------------------------------------------------------------------------ Güven Anıtı
const ANDESITE = C("#94705a"), ANDESITE_D = C("#7d5d4a"), ANDESITE_L = C("#a7826a"), PATINA = C("#46524a"), PATINA_D = C("#38423b");

/** A stone figure in high relief against the wall behind it: legs, coat, shoulders, arms at its sides, head. */
function reliefFigure(r: Rig, u: number, y: number, z: number, h: number, lean: number, col: THREE.Color) {
  const at = (du: number, dy: number, dz = 0): V => [u + du + lean * dy * 0.25, y + dy * h, z + dz * h];
  for (const sd of [-1, 1]) r.ell(at(sd * 0.055 * h, 0.24), [0.05 * h, 0.24 * h, 0.05 * h], col, 0, true);   // legs
  r.ell(at(0, 0.5), [0.12 * h, 0.13 * h, 0.07 * h], col, 0, true);                                          // coat
  r.ell(at(0, 0.66), [0.13 * h, 0.15 * h, 0.08 * h], col, 0, true);                                         // chest
  r.ell(at(0, 0.79), [0.16 * h, 0.045 * h, 0.08 * h], col, 0, true);                                        // shoulders
  for (const sd of [-1, 1]) r.ell(at(sd * 0.16 * h, 0.6), [0.04 * h, 0.17 * h, 0.05 * h], col, sd * 0.08, true); // arms
  r.ell(at(0, 0.84), [0.04 * h, 0.04 * h, 0.04 * h], col, 0, true);                                         // neck
  r.ell(at(0, 0.91), [0.058 * h, 0.068 * h, 0.06 * h], col, 0, true);                                       // head
}

/**
 * Güven Anıtı (Anton Hanak and Josef Thorak, 1935) in Güvenpark: a 37 m plinth of Mamak andesite with an
 * 8 m central block and 2 m relief wings either side (gendarmerie, police, the intellectual, the farmer);
 * on its front Atatürk among the people in high relief, on its back two bronze figures 6 m tall over the
 * words TÜRK ÖĞÜN ÇALIŞ GÜVEN. `ring` is its mapped plan, a U open to the front.
 */
export function guvenAniti(b: Builder, ring: [number, number][], g: number, o: { cx: number; cz: number; dx: number; dz: number; L: number; W: number }, front: number) {
  // local x along the plinth, z towards the front
  const yaw = Math.atan2(-o.dz, o.dx) + (front < 0 ? Math.PI : 0);
  const R = new Rig(b, o.cx, g, o.cz, yaw);
  const zb = -o.W + 3.0;                                    // the line of the block and wings
  const L = Math.max(12, o.L);
  // plinth and steps along the whole length
  R.box([0, 0.35, zb], [2 * L + 1, 0.7, 6.4], ANDESITE_D);
  R.box([0, 0.85, zb], [2 * L - 1, 0.3, 4.4], ANDESITE);
  // the wings, carved on both faces
  for (const sd of [-1, 1]) {
    const u0 = sd * 5.2, u1 = sd * (L - 0.6), mid = (u0 + u1) / 2, len = Math.abs(u1 - u0);
    R.box([mid, 1.0 + 1.15, zb], [len, 2.3, 2.0], ANDESITE);
    R.box([mid, 3.4, zb], [len + 0.2, 0.22, 2.2], ANDESITE_D);
    for (const face of [-1, 1]) {
      const n = Math.floor(len / 0.95);
      for (let i = 0; i < n; i++) {
        const u = Math.min(u0, u1) + (i + 0.5) * (len / n);
        reliefFigure(R, u, 1.1, zb + face * 1.05, 1.95, Math.sin(i * 1.7 + sd) * 0.25, ANDESITE_L);
      }
    }
  }
  // the central block, a little narrower at the top, with a cornice
  R.taper([0, 1.0, zb], 9.6, 4.2, 9.0, 3.8, 7.6, ANDESITE);
  R.box([0, 8.75, zb], [9.4, 0.3, 4.1], ANDESITE_D);
  // front: Atatürk among the people, a close group of tall figures in high relief
  R.box([0, 4.4, zb + 2.0], [8.2, 6.2, 0.12], ANDESITE_D);
  const heights = [4.6, 4.9, 5.1, 5.5, 5.1, 4.9, 4.6];
  heights.forEach((h, i) => reliefFigure(R, -3.15 + i * 1.05, 1.35, zb + 2.12, h, (i - 3) * 0.05, ANDESITE_L));
  // back: the two bronzes on their inscribed pedestal
  R.box([0, 1.0 + 0.7, zb - 3.4], [6.2, 1.4, 2.4], ANDESITE_D);
  const s = 6 / 1.8;
  soldierLookingPose(R.child(-1.2, 2.4, zb - 3.4, Math.PI, s), PATINA, PATINA_D);
  orator(R.child(1.2, 2.4, zb - 3.4, Math.PI, s), PATINA, PATINA_D);
}

function soldierLookingPose(r: Rig, col: THREE.Color, dark: THREE.Color) {
  const p: Pose = {
    hip: [0, 0.98, 0], chest: [0.04, 1.42, 0], head: [0.08, 1.7, 0],
    sh: [[0.04, 1.49, -0.21], [0.04, 1.49, 0.21]],
    el: [[0.02, 1.2, -0.3], [0.1, 1.2, 0.3]],
    ha: [[0.08, 0.98, -0.26], [0.18, 1.0, 0.25]],
    kn: [[0.1, 0.55, -0.11], [-0.04, 0.55, 0.12]],
    ft: [[0.12, 0.1, -0.12], [-0.08, 0.1, 0.13]],
  };
  figure(r, p, col, dark);
}

/** A man in a long coat, one arm raised ahead (the speaker of the group). */
function orator(r: Rig, col: THREE.Color, dark: THREE.Color) {
  const p: Pose = {
    hip: [0, 0.98, 0], chest: [0.06, 1.42, 0], head: [0.1, 1.7, 0],
    sh: [[0.06, 1.49, -0.21], [0.06, 1.49, 0.21]],
    el: [[0.06, 1.2, -0.29], [0.34, 1.6, 0.24]],
    ha: [[0.12, 0.98, -0.27], [0.58, 1.78, 0.22]],
    kn: [[0.14, 0.55, -0.1], [-0.06, 0.55, 0.12]],
    ft: [[0.16, 0.1, -0.1], [-0.1, 0.1, 0.13]],
    skirt: 0.26,
  };
  figure(r, p, col, dark);
}

// ---------------------------------------------------------------------------- İstanbul University gate
const GATE_STONE = C("#ddd3c1"), GATE_TRIM = C("#c3b7a2"), GATE_DARK = C("#2c2925"), GATE_RED = C("#a3473b"),
  GATE_GREEN = C("#3f5e45"), GATE_GOLD = C("#c9a54a"), CLOCK = C("#f2efe6"), GATE_WHITE = C("#f0eadc");

/** An arched opening on a face of constant z (facing +z when out > 0): a dark recess, round-headed. */
function archOpening(r: Rig, x: number, y0: number, z: number, w: number, h: number, out: number, col = GATE_DARK) {
  const rr = w / 2, rect = Math.max(0.1, h - rr);
  r.box([x, y0 + rect / 2, z + out * 0.03], [w, rect, 0.12], col);
  const disc = new THREE.CylinderGeometry(rr, rr, 0.12, 14, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
  r.b.add(disc, r.P.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x * r.s, (y0 + rect) * r.s, (z + out * 0.03) * r.s), new THREE.Quaternion(), new THREE.Vector3(r.s, r.s, r.s))), col);
}

/** Alternating red and white voussoirs round the head of an arch, a continuous band. */
function voussoirs(r: Rig, x: number, ySpring: number, z: number, rad: number, n: number) {
  const seg = (Math.PI * (rad + 0.4)) / (n + 1);
  for (let i = 0; i <= n; i++) {
    const a = ((i + 0.5) / (n + 1)) * Math.PI;
    r.box([x + Math.cos(a) * (rad + 0.4), ySpring + Math.sin(a) * (rad + 0.4), z], [seg * 1.04, 0.85, 0.16], i % 2 ? GATE_RED : GATE_WHITE, a - Math.PI / 2);
  }
  // the jambs below the springing, in the same bands
  for (const sd of [-1, 1]) for (let k = 0; k < 4; k++) r.box([x + sd * (rad + 0.4), ySpring - 0.4 - k * 0.85, z], [0.85, 0.85, 0.16], (k + 1) % 2 ? GATE_RED : GATE_WHITE);
}

/** Battlements round the top of a block (centre x, width w, depth d, at height y). */
function battlements(r: Rig, x: number, z: number, w: number, d: number, y: number) {
  r.box([x, y + 0.25, z], [w + 0.5, 0.5, d + 0.5], GATE_TRIM);                    // corbelled band
  const m = (px: number, pz: number) => r.box([px, y + 0.5 + 0.45, pz], [0.6, 0.9, 0.6], GATE_STONE);
  for (let t = -w / 2; t <= w / 2 + 0.01; t += 1.25) { m(x + t, z - d / 2); m(x + t, z + d / 2); }
  for (let t = -d / 2 + 1.25; t < d / 2 - 0.1; t += 1.25) { m(x - w / 2, z + t); m(x + w / 2, z + t); }
}

/**
 * İstanbul University's main gate on Beyazıt Square (Seraskerlik Kapısı, 1866): a tall
 * central block of pale stone with a great round arch of red and white voussoirs between two lower arches
 * on clustered columns, lattice panels over them, three green inscription panels with gold lettering, a
 * moulded frieze and attic with the university's name, and a crenellated crest with the round emblem; at
 * each side a lower crenellated kiosk with a clock face, arched windows and an arched door.
 * `o` is its mapped plan (long axis along the gate); `front` the sign of the side facing the square.
 */
export function seraskerGate(b: Builder, g: number, o: { cx: number; cz: number; dx: number; dz: number; L: number; W: number }, front: number) {
  const yaw = Math.atan2(-o.dz, o.dx) + (front < 0 ? Math.PI : 0);
  const R = new Rig(b, o.cx, g, o.cz, yaw);
  const L = Math.max(13, o.L);                         // half the width (≈ 16 m)
  const cw = L * 1.08, ch = 18.5, cd = 9;              // the central block
  const kw = (2 * L - cw) / 2, kh = 12.7, kd = 8;      // the kiosks
  // the central block
  R.box([0, -0.5 + (ch + 0.5) / 2, 0], [cw, ch + 0.5, cd], GATE_STONE);
  R.box([0, 15.4, 0], [cw + 0.5, 0.5, cd + 0.5], GATE_TRIM);                        // frieze cornice
  R.box([0, ch, 0], [cw + 0.6, 0.45, cd + 0.6], GATE_TRIM);                          // top cornice
  // crest: a raised crenellated parapet over the middle, with the round emblem
  R.box([0, ch + 1.0, 0], [cw * 0.42, 1.6, cd * 0.6], GATE_STONE);
  for (let t = -cw * 0.21; t <= cw * 0.21 + 0.01; t += 0.9) R.box([t, ch + 2.1, cd * 0.3], [0.45, 0.6, 0.4], GATE_STONE);
  for (const face of [-1, 1]) {
    const z = face * (cd / 2);
    // the great arch, its voussoirs, the two side arches with their columns
    archOpening(R, 0, 0, z, 6, 10.4, face);
    voussoirs(R, 0, 10.4 - 3, z + face * 0.06, 3.0, 14);
    for (const sx of [-1, 1]) {
      archOpening(R, sx * 5.4, 0, z, 2.4, 5.6, face);
      for (const cxo of [3.6, 7.2]) R.cyl([sx * cxo, 2.8, z + face * 0.25], 0.22, 0.22, 5.6, GATE_TRIM, 8);
      R.box([sx * 5.4, 8.6, z + face * 0.05], [3.2, 3.6, 0.1], GATE_TRIM);         // lattice panel
      for (let k = -3; k <= 3; k++) for (const d of [-1, 1]) {
        // a diamond lattice: two sets of short diagonal strips, clipped to the panel
        for (let j = -3; j <= 3; j++) {
          const px = sx * 5.4 + j * 0.42 + (k % 2 ? 0.21 : 0), py = 8.6 + k * 0.42;
          if (Math.abs(px - sx * 5.4) > 1.4 || Math.abs(py - 8.6) > 1.6) continue;
          R.box([px, py, z + face * 0.11], [0.34, 0.05, 0.04], GATE_STONE, d * 0.79);
        }
      }
    }
    // three green panels with gold lettering
    for (const [px, pw] of [[-5.6, 2.6], [0, 7.2], [5.6, 2.6]]) {
      R.box([px, 12.1, z + face * 0.06], [pw, 1.3, 0.1], GATE_GREEN);
      for (let t = -pw / 2 + 0.25; t < pw / 2 - 0.2; t += 0.17) {
        const h = 0.25 + 0.55 * Math.abs(Math.sin(t * 9.1 + px)), lean = Math.sin(t * 5.3) * 0.5;
        R.box([px + t, 11.95 + h / 2, z + face * 0.12], [0.06, h, 0.04], GATE_GOLD, lean);
      }
      R.box([px, 11.75, z + face * 0.12], [pw - 0.5, 0.06, 0.04], GATE_GOLD);
    }
    // the university's name on the frieze, gold
    for (let t = -4.2; t <= 4.21; t += 0.3) if (Math.abs(((t + 4.2) / 0.3) % 9 - 8) > 0.5) R.box([t, 14.4, z + face * 0.1], [0.14, 0.5, 0.05], GATE_GOLD);
    // the emblem in the crest
    R.b.add(new THREE.CylinderGeometry(0.8, 0.8, 0.15, 16).rotateX(Math.PI / 2), R.P.clone().multiply(new THREE.Matrix4().makeTranslation(0, ch + 1.0, face * (cd * 0.3 + 0.05))), GATE_TRIM);
  }
  // the two kiosks
  for (const sx of [-1, 1]) {
    const x = sx * (cw / 2 + kw / 2);
    R.box([x, -0.5 + (kh + 0.5) / 2, 0], [kw, kh + 0.5, kd], GATE_STONE);
    battlements(R, x, 0, kw, kd, kh);
    for (const face of [-1, 1]) {
      const z = face * (kd / 2);
      archOpening(R, x, 0, z, 2.4, 4.2, face);                                       // door
      for (const wx of [-1.6, 1.6]) archOpening(R, x + wx, 5.8, z, 1.1, 2.4, face);  // windows
      R.b.add(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 18).rotateX(Math.PI / 2), R.P.clone().multiply(new THREE.Matrix4().makeTranslation(x, 10.0, z + face * 0.08)), GATE_TRIM);
      R.b.add(new THREE.CylinderGeometry(0.52, 0.52, 0.14, 18).rotateX(Math.PI / 2), R.P.clone().multiply(new THREE.Matrix4().makeTranslation(x, 10.0, z + face * 0.1)), CLOCK);
      R.box([x, 10.15, z + face * 0.18], [0.05, 0.38, 0.03], GATE_DARK, 0);         // the hands
      R.box([x + 0.12, 10.0, z + face * 0.18], [0.28, 0.05, 0.03], GATE_DARK, 0.3);
    }
  }
}

// ------------------------------------------------------------------------------------- Tunalı Hilmi Bey
const PED_STONE = C("#cfcac0"), PED_STEP = C("#a9a49b");

/**
 * Tunalı Hilmi Bey (1871–1928) at the head of Kuğulu Park, where his street begins: a bronze of him in a
 * suit, standing, his left arm at his side and his right hand at his chest, on a pale stone block over a
 * low step. `bearing` is the way he faces (compass degrees). Returns the block's front face (for the
 * lettering): its middle, the way it faces, its width and its top and bottom.
 */
export function tunaliHilmiStatue(b: Builder, x: number, g: number, z: number, bearing: number) {
  const yaw = THREE.MathUtils.degToRad(90 - bearing);
  const R = new Rig(b, x, g, z, yaw);
  R.box([0, 0.12, 0], [2.0, 0.3, 2.0], PED_STEP);
  R.box([0, 0.27 + 0.8, 0], [1.25, 1.6, 1.25], PED_STONE);
  R.box([0, 1.93, 0], [1.4, 0.14, 1.4], PED_STEP);
  const p: Pose = {
    hip: [0, 0.98, 0], chest: [0.03, 1.42, 0], head: [0.05, 1.71, 0],
    sh: [[0.02, 1.49, -0.21], [0.02, 1.49, 0.21]],
    el: [[0.0, 1.2, -0.28], [0.2, 1.24, 0.25]],
    ha: [[0.03, 0.95, -0.27], [0.21, 1.4, 0.06]],
    kn: [[0.02, 0.55, -0.1], [0.04, 0.55, 0.1]],
    ft: [[0.05, 0.08, -0.11], [0.08, 0.08, 0.13]],
  };
  const F = R.child(0, 2.0, 0, 0, 1.2);
  figure(F, p, BRONZE, BRONZE_D);
  // the jacket's skirt over the hips, and his moustache
  F.ell([0.01, 0.9, 0], [0.17, 0.16, 0.21], BRONZE);
  F.box([0.15, 1.64, 0], [0.03, 0.025, 0.08], BRONZE_D);
  const fx = Math.cos(yaw), fz = -Math.sin(yaw); // (the Rig's +x, in the world)
  return { cx: x + fx * 0.63, cz: z + fz * 0.63, nx: fx, nz: fz, w: 1.05, y0: g + 0.45, y1: g + 1.75 };
}

// ------------------------------------------------------------------------------------ the German Fountain
const AC_MARBLE = C("#ece6d8"), AC_MARBLE_D = C("#d6cfbe"), PORPHYRY = C("#6a3b3f"), COPPER = C("#5f9e86"), COPPER_D = C("#4d8570"), AC_GOLD = C("#c9a24a"), AC_BRONZE = C("#5a4a35");

/**
 * The German Fountain (Alman Çeşmesi, 1900) at the north end of the Hippodrome: an octagonal neo-Byzantine
 * pavilion of white marble on two steps, a parapet with bronze spouts all round, eight porphyry columns
 * carrying round arches, a cornice with a gilded band, and a green copper dome with a gilded finial.
 */
export function almanCesmesi(b: Builder, x: number, g: number, z: number) {
  const oct = (y: number, r: number, h: number, col: THREE.Color) => b.add(OCT, place(x, g + y + h / 2, z, r, h, r, Math.PI / 8), col);
  oct(0, 4.3, 0.3, AC_MARBLE_D);
  oct(0.3, 3.9, 0.3, AC_MARBLE);
  oct(0.6, 3.4, 1.05, AC_MARBLE);        // the parapet round the basin
  oct(1.65, 3.5, 0.12, AC_MARBLE_D);     // its coping
  const R = 3.05;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, cx = x + Math.cos(a) * R, cz = z + Math.sin(a) * R;
    b.add(CYL_C, place(cx, g + 1.77 + 1.6, cz, 0.2, 3.2, 0.2), PORPHYRY);                       // the column
    b.add(BOX, place(cx, g + 1.77 + 3.3, cz, 0.5, 0.22, 0.5, -a), AC_MARBLE);                    // its capital
    b.add(CYL_C, place(cx, g + 1.77 + 0.08, cz, 0.28, 0.16, 0.28), AC_MARBLE_D);                // its base
    // a bronze spout from the parapet below each bay
    const sa = a + Math.PI / 8, sx = x + Math.cos(sa) * 3.45, sz = z + Math.sin(sa) * 3.45;
    b.add(BOX, place(sx, g + 1.1, sz, 0.22, 0.12, 0.12, -sa), AC_BRONZE);
    // the arch over the bay to the next column: voussoirs round a half circle
    const a2 = ((k + 1) / 8) * Math.PI * 2, x2 = x + Math.cos(a2) * R, z2 = z + Math.sin(a2) * R;
    const mx = (cx + x2) / 2, mz = (cz + z2) / 2, half = Math.hypot(x2 - cx, z2 - cz) / 2, ux = (x2 - cx) / (2 * half), uz = (z2 - cz) / (2 * half);
    const spring = g + 1.77 + 3.41;
    for (let j = 0; j < 7; j++) {
      const t0 = Math.PI * (j / 7), t1 = Math.PI * ((j + 1) / 7), tm = (t0 + t1) / 2;
      const px = mx - ux * Math.cos(tm) * half * 0.9, pz = mz - uz * Math.cos(tm) * half * 0.9, py = spring + Math.sin(tm) * half * 0.75;
      b.add(BOX, new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(-uz, ux), tm - Math.PI / 2, "YXZ")), new THREE.Vector3(0.42, half * 0.9 * (t1 - t0) + 0.04, 0.42)), j % 2 ? AC_MARBLE : AC_MARBLE_D);
    }
  }
  // the wall over the arches, the cornice with its gilded band, the drum and the dome
  oct(5.45, 3.35, 0.55, AC_MARBLE);
  oct(6.0, 3.55, 0.18, AC_GOLD);
  oct(6.18, 3.6, 0.22, AC_MARBLE_D);
  oct(6.4, 2.9, 0.5, AC_MARBLE);
  b.add(DOME[2], place(x, g + 6.9, z, 2.95, 2.4, 2.95), COPPER);
  b.add(CYL_C, place(x, g + 6.92, z, 3.0, 0.12, 3.0), COPPER_D);
  b.add(SPH_LO, place(x, g + 9.45, z, 0.28, 0.28, 0.28), AC_GOLD);
  b.add(CYL_C, place(x, g + 9.95, z, 0.05, 0.8, 0.05), AC_GOLD);
}

// ------------------------------------------------------------------- round the Basilica Cistern's entrance
const BRICK = C("#a4513a"), LIME = C("#e6dccb"), TILE = C("#b5654a"), RUBBLE = C("#a39684"), RUBBLE_D = C("#8c7f6d");

/**
 * The Basilica Cistern's entrance on Yerebatan Caddesi, as it stood until its restoration: a single-storey
 * pavilion of pale stone in wide courses, each course parted by two thin stripes of red brick, framed
 * rectangular windows, the door in the middle of the street front, and a low hipped roof of terracotta
 * tiles on deep eaves. `bearing` is the way its front faces. Returns its front face for the name over the door.
 */
export function cisternEntrance(b: Builder, x: number, g: number, z: number, bearing: number) {
  const yaw = THREE.MathUtils.degToRad(90 - bearing);
  const R = new Rig(b, x, g, z, yaw);
  const L = 7.6, W = 11.0, H = 3.9; // (depth from the front, length along the street, wall height: its mapped footprint)
  R.box([0, 0.2, 0], [L + 0.2, 0.4, W + 0.2], C("#a8a196")); // (the plinth)
  for (let y = 0.4, k = 0; y < H; k++) {
    const h = k % 3 === 0 ? 0.62 : 0.07;
    R.box([0, y + h / 2, 0], [L, Math.min(h, H - y), W], k % 3 === 0 ? LIME : BRICK);
    y += h;
  }
  // the eaves and the roof
  R.box([0, H + 0.08, 0], [L + 1.3, 0.16, W + 1.3], C("#efe8da"));
  R.taper([0, H + 0.16, 0], L + 1.2, W + 1.2, 0.3, W - L + 0.3, 1.7, TILE);
  // windows along the front and the ends, framed in white; the door in the middle of the front
  const win = (fx: number, fz: number, along: "x" | "z") => {
    const sz: V = along === "z" ? [0.06, 1.3, 0.95] : [0.95, 1.3, 0.06], fr: V = along === "z" ? [0.05, 1.55, 1.2] : [1.2, 1.55, 0.05];
    R.box([fx, 2.15, fz], fr, C("#f4efe4"));
    R.box([fx + (along === "z" ? Math.sign(fx) * 0.02 : 0), 2.15, fz + (along === "x" ? Math.sign(fz) * 0.02 : 0)], sz, C("#2f2a26"));
  };
  for (const zz of [-4.1, -2.4, 2.4, 4.1]) win(L / 2 + 0.03, zz, "z");
  for (const xx of [-1.6, 1.6]) { win(xx, W / 2 + 0.03, "x"); win(xx, -W / 2 - 0.03, "x"); }
  R.box([L / 2 + 0.03, 1.35, 0], [0.05, 2.7, 2.2], C("#f4efe4"));
  R.box([L / 2 + 0.06, 1.25, 0], [0.05, 2.5, 1.8], C("#3a2a1e"));
  const fx = Math.cos(yaw), fz = -Math.sin(yaw);
  return { cx: x + fx * (L / 2 + 0.1), cz: z + fz * (L / 2 + 0.1), nx: fx, nz: fz, w: 3.4, y0: g + 2.85, y1: g + 3.55 };
}

/**
 * İbrahim Paşa Palace (1520s), today the Museum of Turkish and Islamic Arts, along the Hippodrome's west side:
 * a long two-storey range, its ground floor of stone with brick courses and an arched gate in the middle,
 * its upper floor a row of round-arched windows in pairs, under a hipped roof of red tiles on deep eaves.
 * `bearing` is the way its front faces (onto the Hippodrome).
 */
export function ibrahimPasaPalace(b: Builder, x: number, g: number, z: number, bearing: number) {
  const yaw = THREE.MathUtils.degToRad(90 - bearing);
  const R = new Rig(b, x, g, z, yaw);
  const D = 15, W = 72, H1 = 5.2, H2 = 4.6; // (depth, length along the street, the two floors)
  R.box([0, 0.3, 0], [D + 0.4, 0.6, W + 0.4], C("#9c9284"));
  for (let y = 0.6, k = 0; y < H1; k++) { const h = k % 2 ? 0.1 : 0.55; R.box([0, y + h / 2, 0], [D, Math.min(h, H1 - y), W], k % 2 ? BRICK : C("#c9bda6")); y += h; }
  R.box([0, H1 + 0.12, 0], [D + 0.3, 0.24, W + 0.3], C("#b9ad97"));
  R.box([0, H1 + 0.24 + H2 / 2, 0], [D, H2, W], C("#d8ccb5"));
  R.box([0, H1 + H2 + 0.3, 0], [D + 1.8, 0.2, W + 1.8], C("#efe8da"));
  R.taper([0, H1 + H2 + 0.4, 0], D + 1.6, W + 1.6, 0.4, W - D + 0.4, 3.2, TILE);
  // the upper windows: round-arched, in pairs, all along the front
  for (let zz = -W / 2 + 3; zz <= W / 2 - 3; zz += 4.2) for (const o of [-0.65, 0.65]) {
    R.box([D / 2 + 0.03, H1 + 2.3, zz + o], [0.06, 1.7, 0.85], C("#2a2520"));
    R.ell([D / 2 + 0.03, H1 + 3.15, zz + o], [0.04, 0.42, 0.42], C("#2a2520"));
  }
  // small square windows in the ground floor, and the arched gate in the middle
  for (let zz = -W / 2 + 4; zz <= W / 2 - 4; zz += 6) if (Math.abs(zz) > 4) R.box([D / 2 + 0.03, 3.4, zz], [0.06, 0.9, 0.8], C("#2a2520"));
  R.box([D / 2 + 0.04, 1.8, 0], [0.06, 3.0, 2.6], C("#2a2520"));
  R.ell([D / 2 + 0.04, 3.3, 0], [0.05, 1.3, 1.3], C("#2a2520"));
  // its terrace before it: a low wall with flagpoles
  R.box([D / 2 + 6, 0.45, 0], [0.4, 0.9, W - 8], C("#b9ad97"));
  for (const zz of [-8, -4, 4, 8]) {
    R.box([D / 2 + 5.6, 4.5, zz], [0.08, 9, 0.08], C("#d8d8d8"));
    R.box([D / 2 + 5.6, 8.2, zz + 0.65], [0.02, 0.9, 1.3], C("#e30a17"));
  }
}

/**
 * A T1 tram stop (Sultanahmet's): a raised side platform with a yellow tactile strip along its edge and steps
 * down at its end, steel bollards along the back, the ticket turnstiles, and a small shelter with the stop's
 * name. `bearing` is the way the platform runs (its long axis); its edge to the track is on its left.
 */
export function tramStop(b: Builder, x: number, g: number, z: number, bearing: number) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  const Lp = 40, Wp = 3.0, Hp = 0.35; // (+x along the platform, +z to its right, away from the track)
  R.box([0, Hp / 2, 0], [Lp, Hp, Wp], C("#a9a49b"));
  R.box([0, Hp + 0.01, -Wp / 2 + 0.3], [Lp, 0.02, 0.4], C("#e8c22a"));
  for (let k = 0; k < 3; k++) R.box([Lp / 2 + 0.3 + k * 0.3, (Hp * (3 - k)) / 6, 0], [0.3, (Hp * (3 - k)) / 3, Wp], C("#9a958c")); // (the steps down)
  for (let xx = -Lp / 2 + 1; xx < Lp / 2; xx += 1.6) R.box([xx, Hp + 0.45, Wp / 2 - 0.15], [0.12, 0.9, 0.12], C("#b8bcc0"));
  for (const zz of [-0.4, 0.4]) R.box([Lp / 2 - 1.5, Hp + 0.55, zz], [0.5, 1.1, 0.25], C("#c62828")); // (turnstiles)
  // the shelter: posts, a curved glass roof, its name board
  for (const xx of [-4, 4]) for (const zz of [-0.4, Wp / 2 - 0.3]) R.box([xx, Hp + 1.3, zz], [0.08, 2.6, 0.08], C("#3a3f44"));
  R.box([0, Hp + 2.65, 0.35], [9, 0.1, 2.0], C("#9fb3c0"));
  R.box([0, Hp + 2.95, Wp / 2 - 0.3], [3.2, 0.5, 0.08], C("#1f3a63"));
}

/** The Ottoman water tower (su terazisi) at the corner of Divanyolu and Alemdar: a tall square pier of rubble
 *  stone with brick courses, its top broken off unevenly. */
export function waterTower(b: Builder, x: number, g: number, z: number, bearing: number) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  R.box([0, 5, 0], [3.4, 10, 3.2], RUBBLE);
  for (let y = 1.6; y < 10; y += 1.8) R.box([0, y, 0], [3.44, 0.22, 3.24], BRICK);
  // the broken top: uneven blocks
  R.box([-0.8, 10.6, -0.7], [1.6, 1.2, 1.6], RUBBLE_D);
  R.box([0.7, 10.3, 0.6], [1.8, 0.6, 1.8], RUBBLE);
  R.box([0.9, 10.9, -0.9], [1.2, 1.8, 1.2], RUBBLE_D);
}

/** The ATM pavilion before it: a row of bank machines under a small hipped metal roof, the İBB's blue panel at its end. */
export function atmPavilion(b: Builder, x: number, g: number, z: number, bearing: number) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  const fronts = [C("#e2582b"), C("#9aa0a6"), C("#e2582b"), C("#d9d9d9"), C("#c62828")];
  fronts.forEach((c, i) => {
    const zz = (i - 2) * 1.05;
    R.box([0, 1.15, zz], [1.6, 2.3, 1.0], c);
    R.box([0.81, 1.5, zz], [0.02, 0.35, 0.45], C("#1b2a33")); // (the screen)
  });
  R.box([0, 1.3, 2.95], [1.6, 2.6, 0.5], C("#1f5fbf")); // (the İBB panel)
  R.box([0, 2.45, 0], [2.0, 0.15, 6.4], C("#c9ccd0"));
  R.taper([0, 2.52, 0], 2.0, 6.4, 0.2, 4.6, 0.7, C("#9aa0a6"));
}

/** A small booth with a pitched roof (the tourist police or information), and its flowerbed edged in logs. */
export function boothWithBed(b: Builder, x: number, g: number, z: number, bearing: number) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  R.box([0, 1.25, 0], [1.8, 2.5, 1.8], C("#e9e4d8"));
  R.box([0.91, 1.5, 0], [0.02, 0.9, 1.3], C("#2a3238"));
  R.taper([0, 2.5, 0], 2.2, 2.2, 0.2, 0.2, 0.6, C("#8f969c"));
  // the flowerbed beside it: a ring of upright logs round red geraniums
  for (let i = 0; i < 24; i++) {
    const t = i / 24, along = t < 0.5 ? -3.6 + t * 2 * 3 : -0.6 - (t - 0.5) * 2 * 3, side = t < 0.5 ? -1.3 : 1.3;
    R.box([side, 0.22, along], [0.18, 0.44, 0.18], C("#8a6a4a"));
  }
  R.box([0, 0.3, -2.1], [2.4, 0.2, 3.0], C("#4f7a3a"));
  for (let i = 0; i < 14; i++) R.ell([(i % 4 - 1.5) * 0.5, 0.45, -3.3 + Math.floor(i / 4) * 0.75], [0.18, 0.12, 0.18], C("#d7263d"), 0, true);
}

// ------------------------------------------------------------------------------------------- Beyoğlu
const PYLON = C("#a26f5a"), PYLON_D = C("#8a5b48"), PYLON_L = C("#b5826b"), DRUM = C("#cdc3b2"), DRUM_D = C("#b3a998"), GRANITE = C("#b9b2a6"), REP_BRONZE = C("#3f4238"), REP_BRONZE_D = C("#31332c");

/** A standing figure in a long coat, arms down or one hand on the chest (the statesmen of the groups). */
function statesman(r: Rig, col: THREE.Color, dark: THREE.Color, arm = 0) {
  const p: Pose = {
    hip: [0, 0.98, 0], chest: [0.03, 1.42, 0], head: [0.06, 1.7, 0],
    sh: [[0.03, 1.49, -0.21], [0.03, 1.49, 0.21]],
    el: [[0.0, 1.2, -0.29], arm ? [0.16, 1.24, 0.24] : [0.02, 1.2, 0.29]],
    ha: [[0.04, 0.98, -0.27], arm ? [0.16, 1.42, 0.08] : [0.06, 0.98, 0.27]],
    kn: [[0.1, 0.55, -0.11], [-0.02, 0.55, 0.12]],
    ft: [[0.12, 0.1, -0.12], [-0.06, 0.1, 0.13]],
    skirt: 0.27,
  };
  figure(r, p, col, dark);
  r.ell([p.head[0], p.head[1] + 0.1, p.head[2]], [0.11, 0.07, 0.11], dark); // kalpak
}

/** A soldier holding a flag on its pole, the cloth hanging in folds beside him. */
function flagBearer(r: Rig, col: THREE.Color, dark: THREE.Color) {
  soldierLookingPose(r, col, dark);
  helmet(r, [0.08, 1.7, 0], dark);
  r.limb([0.2, 0.1, 0.3], [0.2, 3.0, 0.3], 0.025, 0.02, dark, 5);
  r.box([0.2, 2.45, 0.62], [0.06, 1.0, 0.62], col, 0.12);
  r.box([0.16, 1.9, 0.7], [0.06, 0.5, 0.4], col, -0.1);
}

/**
 * Taksim's Cumhuriyet Anıtı (Pietro Canonica, 1928): an 11 m pylon of reddish granite on a broad round
 * drum of pale stone. Each wide face holds a round-headed arch with figures in relief, a medallion above
 * it, the narrow ends a diamond with a round boss; before the faces stand the bronze groups: the War of
 * Independence on the south face (towards İstiklal), the Republic on the north. `bearing`: where the south
 * face looks.
 */
export function republicMonument(b: Builder, x: number, g: number, z: number, bearing: number) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  // the low round platform with its kerb and lawn ring, then the drum and its cornice
  b.add(CYL_R, place(x, g + 0.15, z, 8.2, 0.3, 8.2), GRANITE);
  b.add(CYL_R, place(x, g + 0.32, z, 7.6, 0.06, 7.6), C("#6f8f4e"));
  b.add(CYL_R, place(x, g + 0.4, z, 5.6, 0.5, 5.6), DRUM_D);
  b.add(CYL_R, place(x, g + 1.9, z, 5.0, 2.6, 5.0), DRUM);
  b.add(CYL_R, place(x, g + 3.3, z, 5.25, 0.3, 5.25), DRUM_D);
  // panels sunk in the drum all round
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    b.add(BOX, place(x + Math.cos(a) * 4.98, g + 1.9, z + Math.sin(a) * 4.98, 0.06, 1.6, 1.6, -a), DRUM_D);
  }
  const y0 = 3.45, H = 11, D = 3.0, W = 5.0;
  // the pylon: a plinth course, the shaft, a cornice and its low cap
  R.box([0, y0 + 0.4, 0], [D + 0.6, 0.8, W + 0.6], PYLON_D);
  R.box([0, y0 + H / 2, 0], [D, H, W], PYLON);
  R.box([0, y0 + H - 0.9, 0], [D + 0.3, 0.35, W + 0.3], PYLON_D);
  R.box([0, y0 + H + 0.1, 0], [D + 0.2, 0.4, W + 0.2], PYLON_L);
  R.taper([0, y0 + H + 0.3, 0], D, W, D * 0.6, W * 0.75, 0.6, PYLON_D);
  // grain: a few darker courses across the stone
  for (let y = y0 + 1.6; y < y0 + H - 1.5; y += 1.3) R.box([0, y, 0], [D + 0.02, 0.05, W + 0.02], PYLON_D);
  for (const sx of [-1, 1]) {
    const fx = sx * (D / 2);
    // the arch: a deep frame, its recess, its round head
    R.box([fx + sx * 0.02, y0 + 4.2, 0], [0.06, 6.0, 3.3], PYLON_L);
    R.box([fx + sx * 0.04, y0 + 4.2, 0], [0.06, 5.8, 2.8], PYLON_D);
    R.ell([fx, y0 + 7.2, 0], [0.08, 1.65, 1.65], PYLON_L);
    R.ell([fx + sx * 0.03, y0 + 7.2, 0], [0.08, 1.4, 1.4], PYLON_D);
    // the relief in the arch: a crowd of figures beneath a flag
    for (let i = -2; i <= 2; i++) reliefFigure(R, fx + sx * 0.05, y0 + 1.6 + Math.abs(i) * 0.15, i * 0.5, 2.6 - Math.abs(i) * 0.2, 0, C("#7d5a49"));
    R.box([fx + sx * 0.08, y0 + 6.6, 0.3], [0.06, 1.0, 1.4], C("#7d5a49"), 0, 0);
    // the round medallion over the arch, a wreath ring and its boss
    R.cyl([fx + sx * 0.05, y0 + 9.4, 0], 0.75, 0.75, 0.1, PYLON_L, 18, Math.PI / 2);
    R.cyl([fx + sx * 0.1, y0 + 9.4, 0], 0.5, 0.5, 0.1, REP_BRONZE, 16, Math.PI / 2);
  }
  // the narrow ends: a tall blind arch and a diamond with a round boss
  for (const sz of [-1, 1]) {
    const fz = sz * (W / 2);
    R.box([0, y0 + 4.0, fz + sz * 0.03], [1.5, 5.6, 0.06], PYLON_D);
    R.ell([0, y0 + 6.8, fz], [0.75, 0.75, 0.08], PYLON_D);
    R.box([0, y0 + 9.3, fz + sz * 0.03], [1.0, 1.0, 0.06], C("#ddd0b8"), Math.PI / 4);
    R.ell([0, y0 + 9.3, fz + sz * 0.06], [0.33, 0.33, 0.06], REP_BRONZE);
  }
  // the bronze groups on the drum, a little over life size
  const s = 1.45, c = REP_BRONZE, d = REP_BRONZE_D;
  // south: the War of Independence, Atatürk at the centre, his commanders and soldiers either side
  const S = (zz: number, xx: number, yaw: number, f: (r: Rig) => void) => f(R.child(xx, y0, zz, yaw, s));
  S(0, 2.3, 0, (r) => statesman(r, c, d, 1));
  S(-1.0, 2.0, 0.2, (r) => statesman(r, c, d));
  S(1.0, 2.0, -0.2, (r) => statesman(r, c, d));
  S(-2.0, 1.8, 0.4, (r) => soldierLookingPose(r, c, d));
  S(2.1, 1.8, -0.5, (r) => { orator(r, c, d); helmet(r, [0.1, 1.7, 0], d); });
  S(-2.8, 1.1, 0.9, (r) => flagBearer(r, c, d));
  S(2.8, 1.0, -0.9, (r) => soldierLookingPose(r, c, d));
  // north: the Republic, Atatürk in civilian dress with İnönü and Çakmak, a crowd of soldiers behind
  S(0, -2.3, Math.PI, (r) => statesman(r, c, d, 1));
  S(-1.0, -2.05, Math.PI - 0.15, (r) => statesman(r, c, d));
  S(1.0, -2.05, Math.PI + 0.15, (r) => statesman(r, c, d));
  S(-2.1, -1.8, Math.PI - 0.4, (r) => { soldierLookingPose(r, c, d); helmet(r, [0.08, 1.7, 0], d); });
  S(2.1, -1.8, Math.PI + 0.4, (r) => { soldierLookingPose(r, c, d); helmet(r, [0.08, 1.7, 0], d); });
  S(-2.9, -0.9, Math.PI - 1.0, (r) => flagBearer(r, c, d));
  S(2.9, -0.9, Math.PI + 1.0, (r) => { orator(r, c, d); });
}

/** Tünel square's black iron lattice cone (a tall open cage of crossing bars), on its little base of bollards. */
export function tunelLattice(b: Builder, x: number, g: number, z: number) {
  const H = 7.5, R0 = 1.2, R1 = 0.35, N = 10;
  for (let k = 0; k < N; k++) for (const tw of [-1, 1]) {
    const a0 = (k / N) * Math.PI * 2, a1 = a0 + tw * 0.9;
    const p0 = new THREE.Vector3(x + Math.cos(a0) * R0, g + 0.3, z + Math.sin(a0) * R0), p1 = new THREE.Vector3(x + Math.cos(a1) * R1, g + H, z + Math.sin(a1) * R1);
    const mid = p0.clone().add(p1).multiplyScalar(0.5), d = p1.clone().sub(p0), len = d.length();
    b.add(CYL_C, new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(0.035, len, 0.035)), C("#26292c"));
  }
  for (const y of [0.4, 2.5, 4.6]) {
    const r = R0 + (R1 - R0) * (y / H);
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; b.add(BOX, place(x + Math.cos(a) * r, g + y, z + Math.sin(a) * r, 0.05, 0.05, (Math.PI * 2 * r) / 16 + 0.05, -a), C("#26292c")); }
  }
}

/**
 * Galatasaray Lisesi's gate on İstiklal: on each side a white stone pier of two
 * columns on a pedestal, an entablature over them and a great urn on top; between them the black iron gates
 * hung with gilt medallions, under a gilt fanlight arch. (The railing along the front is drawn by the
 * caller.) `bearing`: the way it faces.
 */
export function galatasarayGate(b: Builder, x: number, g: number, z: number, bearing: number) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  const STONE = C("#eeeae0"), STONE_D = C("#d6d0c2"), IRON = C("#1b1d1f"), GILT = C("#c9a24a");
  const OPEN = 4.4, PIER = 2.2;
  for (const sz of [-1, 1]) {
    const pz = sz * (OPEN / 2 + PIER / 2);
    R.box([0, 0.6, pz], [1.6, 1.2, PIER + 0.2], STONE_D);                 // the pedestal
    for (const cz of [-0.55, 0.55]) {                                       // the pair of columns
      R.cyl([0, 1.35, pz + cz], 0.3, 0.3, 0.3, STONE_D, 12);
      R.cyl([0, 3.4, pz + cz], 0.25, 0.22, 3.8, STONE, 12);
      R.box([0, 5.45, pz + cz], [0.6, 0.3, 0.6], STONE_D);
    }
    R.box([-0.25, 3.4, pz], [0.6, 4.1, PIER - 0.3], STONE_D);               // the pier behind them
    R.box([0, 5.85, pz], [1.5, 0.5, PIER + 0.3], STONE);                    // entablature and cornice
    R.box([0, 6.2, pz], [1.7, 0.2, PIER + 0.5], STONE_D);
    R.box([0, 6.6, pz], [0.9, 0.6, 0.9], STONE);                            // the urn's plinth, the urn
    R.cyl([0, 7.05, pz], 0.25, 0.45, 0.3, STONE, 12);
    R.ell([0, 7.45, pz], [0.45, 0.4, 0.45], STONE);
    R.cyl([0, 7.95, pz], 0.12, 0.22, 0.4, STONE, 10);
    R.ell([0, 8.2, pz], [0.14, 0.14, 0.14], STONE);
  }
  // the gates: two leaves of bars between rails, gilt medallions on them
  for (let k = -8; k <= 8; k++) R.box([0, 2.5, k * (OPEN / 17)], [0.04, 4.6, 0.04], IRON);
  for (const y of [0.4, 2.0, 4.7]) R.box([0, y, 0], [0.07, 0.1, OPEN], IRON);
  for (const sz of [-1, 1]) for (const y of [1.3, 3.2]) {
    R.cyl([0.05, y, sz * OPEN / 4], 0.45, 0.45, 0.06, GILT, 16, Math.PI / 2);
    R.cyl([0.08, y, sz * OPEN / 4], 0.3, 0.3, 0.06, IRON, 16, Math.PI / 2);
  }
  // the fanlight: a gilt half wheel over the gates
  R.box([0.03, 4.85, 0], [0.12, 0.15, OPEN], GILT);
  // (its rim: a gilt half ring of short pieces)
  for (let k = 0; k < 14; k++) {
    const a0 = (k / 14) * Math.PI, a1 = ((k + 1) / 14) * Math.PI, rz = OPEN / 2, ry = 1.55;
    const z0 = Math.cos(a0) * rz, y0 = Math.sin(a0) * ry, z1 = Math.cos(a1) * rz, y1 = Math.sin(a1) * ry;
    R.box([0.04, 4.85 + (y0 + y1) / 2, (z0 + z1) / 2], [0.06, 0.1, Math.hypot(z1 - z0, y1 - y0) + 0.02], GILT, 0, 0, -Math.atan2(y1 - y0, z1 - z0));
  }
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * Math.PI, L = 1.55;
    R.box([0.04, 4.85 + Math.sin(a) * L / 2, Math.cos(a) * (OPEN / 2) / 2], [0.05, 0.06, Math.hypot(Math.cos(a) * OPEN / 2, Math.sin(a) * L)], GILT, 0, 0, -Math.atan2(Math.sin(a) * L, Math.cos(a) * OPEN / 2));
  }
}

/**
 * The new Atatürk Kültür Merkezi (Murat Tabanlıoğlu, 2021) on Taksim Square: a
 * long closed block whose every side above the glazed ground floor is a pale aluminium lattice of staggered
 * rectangles over blue-grey glass (the lattice itself is drawn by the caller on the faces this returns), a
 * dark band along the roof, the entrance under a deep canopy on the square. (The red sphere of the opera
 * hall is inside, out of sight.) `bearing`: the way the front looks; D its depth, W its width along the square.
 */
export function akmBuilding(b: Builder, x: number, g: number, z: number, bearing: number, D: number, W: number) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  const H = 26, GF = 5, GLASS = C("#4f6372"), CORE = C("#7d8b94"), BAND = C("#3b4045"), PAVE = C("#b9b6b0");
  R.box([0, GF + (H - GF) / 2, 0], [D, H - GF, W], CORE);
  R.box([0, H + 0.9, 0], [D + 0.6, 1.8, W + 0.6], BAND);
  // the ground floor, set back behind slender columns, glazed all round
  R.box([0, GF / 2, 0], [D - 3, GF, W - 3], GLASS);
  for (const sx of [-1, 1]) for (let u = -W / 2 + 0.4; u <= W / 2; u += 6) R.box([sx * (D / 2 - 0.4), GF / 2, u], [0.5, GF, 0.5], CORE);
  for (const sz of [-1, 1]) for (let u = -D / 2 + 0.4; u <= D / 2; u += 6) R.box([u, GF / 2, sz * (W / 2 - 0.4)], [0.5, GF, 0.5], CORE);
  // the canopy over the entrance on the square, and the steps before it
  R.box([D / 2 + 4, GF + 0.3, 0], [8, 0.6, W * 0.5], BAND);
  R.box([D / 2 + 2, 0.12, 0], [4, 0.24, W * 0.55], PAVE);
  const rad = THREE.MathUtils.degToRad(bearing), fx = Math.sin(rad), fz = -Math.cos(rad), rx = -fz, rz = fx;
  // the four faces for the lattice: centre, outward normal, width, from GF to H
  return [
    { cx: x + fx * D / 2, cz: z + fz * D / 2, nx: fx, nz: fz, w: W },
    { cx: x - fx * D / 2, cz: z - fz * D / 2, nx: -fx, nz: -fz, w: W },
    { cx: x + rx * W / 2, cz: z + rz * W / 2, nx: rx, nz: rz, w: D },
    { cx: x - rx * W / 2, cz: z - rz * W / 2, nx: -rx, nz: -rz, w: D },
  ].map((f) => ({ ...f, y0: g + GF, y1: g + H }));
}

/** A tall flagpole with a great Turkish flag (the flag is drawn by the caller): just the pole and its base. */
export function bigFlagpole(b: Builder, x: number, g: number, z: number, h: number) {
  b.add(CYL_C, place(x, g + 0.4, z, 1.2, 0.8, 1.2), GRANITE);
  b.add(CYL_C, place(x, g + h / 2, z, 0.18, h, 0.18), C("#d9dcdf"));
  b.add(SPH_LO, place(x, g + h + 0.3, z, 0.3, 0.3, 0.3), C("#c9a24a"));
}

// ------------------------------------------------------------------------ İstiklal's church, passage, mosque
const ANT_BRICK = C("#a24c36"), ANT_BRICK_D = C("#8c412e"), ANT_TRIM = C("#e9e1d1"), ANT_ROOF = C("#6b6e70"), ANT_GLASS = C("#2e3d52");

/** A pointed (lancet) window on a wall whose face looks along `nx` (±1) at x = fx, or along z if `onZ`. */
function lancet(r: Rig, f: number, n: number, y0: number, u: number, w: number, h: number, onZ = false, fill = ANT_GLASS, frame = ANT_TRIM) {
  const at = (o: number, y: number): V => (onZ ? [u, y, f + n * o] : [f + n * o, y, u]);
  const sz = (t: number, hh: number, ww: number): V => (onZ ? [ww, hh, t] : [t, hh, ww]);
  r.box(at(0.03, y0 + h / 2), sz(0.08, h, w + 0.35), frame);
  r.box(at(0.03, y0 + h), sz(0.08, (w + 0.35) * 0.72, (w + 0.35) * 0.72), frame, onZ ? Math.PI / 4 : 0, 0, onZ ? 0 : Math.PI / 4);
  r.box(at(0.07, y0 + (h - 0.1) / 2 + 0.05), sz(0.08, h - 0.1, w), fill);
  r.box(at(0.07, y0 + h), sz(0.08, w * 0.71, w * 0.71), fill, onZ ? Math.PI / 4 : 0, 0, onZ ? 0 : Math.PI / 4);
}

/**
 * Sent Antuan (St. Anthony of Padua, Giulio Mongeri, 1912), İstiklal's Venetian neo-Gothic basilica in red
 * brick with pale stone trim, set back behind its courtyard: a tall gabled front with a rose window over
 * three pointed portals between pinnacled buttresses, the nave and its aisles behind, a transept, an apse.
 * `bearing`: the way the front looks (towards İstiklal); L its length, W its width at the transept.
 */
export function stAntoine(b: Builder, x: number, g: number, z: number, bearing: number, L = 46, W = 26) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  const F = L / 2, NW = 11, AW = 3.6, NH = 19, AH = 11;
  // nave, aisles, their roofs
  R.box([-1, NH / 2, 0], [L - 2, NH, NW], ANT_BRICK);
  R.taper([-1, NH, 0], L - 2, NW + 0.6, L - 2, 0.1, 5, ANT_ROOF);
  for (const sz of [-1, 1]) {
    R.box([-1, AH / 2, sz * (NW / 2 + AW / 2)], [L - 2, AH, AW], ANT_BRICK);
    R.box([-1, AH + 0.25, sz * (NW / 2 + AW / 2)], [L - 2, 0.5, AW + 0.4], ANT_ROOF);
    // the clerestory's lancets over the aisle roofs, the aisles' below; buttresses between
    for (let i = 0; i < 6; i++) {
      const u = F - 6 - i * 4.6;
      if (u < -F + 12 && u > -F + 3) continue;
      lancet(R, sz * (NW / 2), sz, AH + 1.5, u, 1.2, 4.2, true);
      lancet(R, sz * (NW / 2 + AW), sz, 2.5, u, 1.0, 5, true);
      R.box([u - 2.3, AH / 2, sz * (NW / 2 + AW + 0.3)], [0.8, AH, 0.6], ANT_BRICK_D);
    }
    // brick corbel band under the eaves
    R.box([-1, NH - 0.6, sz * (NW / 2 + 0.06)], [L - 2, 0.5, 0.1], ANT_TRIM);
  }
  // the transept across the back, its gabled ends with a round window, the crossing's slender spire
  const TX = -F + 9;
  R.box([TX, NH / 2, 0], [9, NH, W], ANT_BRICK);
  R.taper([TX, NH, 0], 9.6, W, 0.1, W, 4.5, ANT_ROOF);
  for (const sz of [-1, 1]) {
    lancet(R, sz * (W / 2), sz, 4, TX, 2.4, 9, true);
    R.ell([TX, NH - 2.5, sz * (W / 2 + 0.05)], [1.3, 1.3, 0.12], ANT_TRIM);
    R.ell([TX, NH - 2.5, sz * (W / 2 + 0.1)], [1.0, 1.0, 0.1], ANT_GLASS);
  }
  R.cyl([TX, NH + 5.5, 0], 1.3, 1.3, 3, ANT_BRICK_D, 8);
  R.cyl([TX, NH + 9.5, 0], 1.4, 0.05, 5, ANT_ROOF, 8);
  // the apse, half round behind the transept
  R.cyl([-F + 4.5, (NH - 3) / 2, 0], 5, 5, NH - 3, ANT_BRICK, 14);
  R.cyl([-F + 4.5, NH - 1.5, 0], 5.3, 0.4, 4, ANT_ROOF, 14);
  // the front: the gable wall standing proud, a stone band, three portals, the rose window, the pinnacles
  const FW = NW + AW * 2 + 1.2, fx = F;
  R.box([fx - 0.4, NH / 2, 0], [0.9, NH, FW], ANT_BRICK);
  R.taper([fx - 0.35, NH, 0], 0.9, NW + 1, 0.9, 0.3, 7, ANT_BRICK);
  R.taper([fx - 0.55, NH, 0], 0.9, NW + 2, 0.9, 0.3, 7.6, ANT_TRIM);   // (the stone coping of the gable, edging it)
  for (const y of [0.4, 8.2, NH - 0.4]) R.box([fx + 0.08, y, 0], [0.12, 0.35, FW], ANT_TRIM);
  // portals: a deep pointed arch framed in stone, the doors dark
  for (const [u, w, h] of [[0, 3.2, 5.6], [-(NW / 2 + AW / 2), 1.8, 4], [NW / 2 + AW / 2, 1.8, 4]] as [number, number, number][]) {
    R.box([fx + 0.12, 0.3 + h / 2, u], [0.25, h, w + 1.0], ANT_TRIM);
    R.box([fx + 0.12, 0.3 + h, u], [0.25, (w + 1) * 0.72, (w + 1) * 0.72], ANT_TRIM, 0, 0, Math.PI / 4);
    R.box([fx + 0.2, 0.3 + (h - 0.2) / 2, u], [0.2, h - 0.2, w], C("#3b2a22"));
    R.box([fx + 0.2, 0.3 + h, u], [0.2, w * 0.71, w * 0.71], C("#3b2a22"), 0, 0, Math.PI / 4);
  }
  // the rose window: a stone wheel, its glass, the tracery's spokes
  R.cyl([fx + 0.1, 13.2, 0], 2.9, 2.9, 0.3, ANT_TRIM, 24, Math.PI / 2);
  R.cyl([fx + 0.2, 13.2, 0], 2.4, 2.4, 0.2, ANT_GLASS, 24, Math.PI / 2);
  for (let k = 0; k < 8; k++) R.box([fx + 0.3, 13.2, 0], [0.06, 4.8, 0.14], ANT_TRIM, 0, 0, (k / 8) * Math.PI);
  R.cyl([fx + 0.32, 13.2, 0], 0.5, 0.5, 0.1, ANT_TRIM, 12, Math.PI / 2);
  // lancets over the side portals, a statue's niche over the door
  for (const sz of [-1, 1]) lancet(R, fx, 1, 9.5, sz * (NW / 2 + AW / 2), 1.1, 4.5);
  R.box([fx + 0.15, 7.4, 0], [0.2, 1.4, 1.2], ANT_TRIM);
  // four buttresses up the front, rising into pinnacles with little spires; small ones along the gable
  for (const u of [-FW / 2 + 0.4, -NW / 2 - 0.3, NW / 2 + 0.3, FW / 2 - 0.4]) {
    const tall = Math.abs(u) < NW / 2 + 1, top = tall ? NH + 4 : NH + 1.5;
    R.box([fx + 0.25, top / 2, u], [1.1, top, 0.8], ANT_BRICK_D);
    for (const y of [8.2, NH - 0.4]) R.box([fx + 0.3, y, u], [1.2, 0.35, 0.95], ANT_TRIM);
    R.cyl([fx + 0.25, top + 1.4, u], 0.55, 0.03, 2.8, ANT_TRIM, 8);
  }
  R.cyl([fx - 0.4, NH + 8.2, 0], 0.25, 0.25, 1.2, ANT_TRIM, 6);
  R.box([fx - 0.4, NH + 9.2, 0], [0.12, 1.1, 0.12], ANT_TRIM);   // (the cross on the gable)
  R.box([fx - 0.4, NH + 9.4, 0], [0.12, 0.12, 0.7], ANT_TRIM);
}

const PERA_STONE = C("#e3d3b3"), PERA_TRIM = C("#efe5cf"), PERA_SHADE = C("#c9b590"), PERA_DARK = C("#2f2a26"), PERA_IRON = C("#25292b"), PERA_ROOF = C("#5d6468");

/**
 * Çiçek Pasajı, the Cité de Péra (Kleanthis Zanos, 1876): a five-storey Second Empire block on İstiklal, in
 * pale stone; a rusticated ground floor of round-arched shopfronts with the passage's tall arched entrance in
 * the middle, pilasters and pedimented windows above, iron balconies, a deep cornice and a mansard with
 * dormers. `bearing`: the way the İstiklal front looks; L its length along İstiklal, D its depth. Returns
 * the frame of the name board over the entrance.
 */
export function cicekPasaji(b: Builder, x: number, g: number, z: number, bearing: number, L = 42, D = 30) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  const H = 20, GF = 5.5, FL = 3.6, fx = D / 2;
  R.box([0, H / 2, 0], [D, H, L], PERA_STONE);
  // the mansard and its dormers, the passage's glazed ridge along the middle
  R.taper([0, H + 0.6, 0], D - 0.4, L - 0.4, D - 5, L - 5, 3.6, PERA_ROOF);
  R.box([0, H + 0.3, 0], [D + 0.8, 0.6, L + 0.8], PERA_TRIM);
  for (let u = -L / 2 + 3; u <= L / 2 - 3; u += 4.2) {
    R.box([fx - 1.3, H + 2.0, u], [1.4, 1.9, 1.3], PERA_TRIM);
    R.box([fx - 0.6, H + 1.8, u], [0.1, 1.2, 0.75], PERA_DARK);
    R.taper([fx - 1.3, H + 2.95, u], 1.5, 1.5, 0.2, 1.5, 0.6, PERA_ROOF);
  }
  R.box([-2, H + 4.4, 0], [3, 0.5, L - 8], C("#9fb3bd"));
  // the shop floor: rusticated courses and a row of round-headed openings, the entrance in the middle
  for (let y = 0.5; y < GF; y += 0.55) R.box([fx + 0.03, y, 0], [0.06, 0.05, L], PERA_SHADE);
  R.box([fx + 0.08, GF, 0], [0.3, 0.45, L + 0.2], PERA_TRIM);
  const n = Math.floor(L / 4.2), step = L / n;
  for (let i = 0; i < n; i++) {
    const u = -L / 2 + step * (i + 0.5), mid = Math.abs(u) < step / 2;
    const w = mid ? 3.6 : 2.6, h = mid ? GF - 0.2 : GF - 1.4;
    R.box([fx + 0.06, (h - w / 2) / 2, u], [0.1, h - w / 2, w], mid ? C("#4a3c30") : C("#3b4a4f"));
    R.ell([fx + 0.02, h - w / 2, u], [0.1, w / 2, w / 2], mid ? C("#4a3c30") : C("#3b4a4f"));
    R.box([fx + 0.1, h - w / 2 + w / 2 + 0.15, u], [0.12, 0.5, 0.5], PERA_TRIM);   // (the keystone)
    if (!mid) R.box([fx + 0.5, 2.9, u], [1.0, 0.1, w + 0.2], C("#7a2a22"), -0.35);   // a maroon awning
  }
  // the upper floors: pilasters between the bays, a pedimented window in each, balconies on the first
  for (let f = 0; f < 4; f++) {
    const y = GF + 0.8 + f * FL;
    for (let i = 0; i < n; i++) {
      const u = -L / 2 + step * (i + 0.5);
      R.box([fx + 0.05, y + 1.1, u], [0.1, 2.3, 1.3], PERA_DARK);
      R.box([fx + 0.08, y + 1.1, u], [0.08, 2.5, 1.55], PERA_TRIM);
      R.box([fx + 0.06, y + 1.1, u], [0.12, 2.3, 1.3], PERA_DARK);
      R.box([fx + 0.15, y + 2.55, u], [0.3, 0.2, 1.8], PERA_TRIM);
      if (f === 1) R.taper([fx + 0.15, y + 2.65, u], 0.3, 1.8, 0.3, 0.1, 0.45, PERA_TRIM);
      if (f === 0 || f === 3 || i % 2 === 0 && f === 2) {
        R.box([fx + 0.45, y - 0.05, u], [0.9, 0.15, 1.9], PERA_TRIM);
        R.box([fx + 0.88, y + 0.45, u], [0.05, 0.9, 1.9], PERA_IRON);
      }
    }
    for (let i = 0; i <= n; i++) R.box([fx + 0.12, y + 1.4, -L / 2 + step * i], [0.25, FL, 0.55], PERA_TRIM);
    R.box([fx + 0.1, y + FL - 0.85, 0], [0.18, 0.18, L], PERA_SHADE);
  }
  R.box([fx + 0.35, H - 0.3, 0], [0.8, 0.6, L + 0.4], PERA_TRIM);   // the cornice
  for (let u = -L / 2 + 0.6; u < L / 2; u += 1.1) R.box([fx + 0.25, H - 0.85, u], [0.45, 0.4, 0.25], PERA_TRIM); // its brackets
  // the side walls along the streets: the same windows, plainer
  for (const sz of [-1, 1]) for (let f = 0; f < 4; f++) for (let u = -D / 2 + 3; u < D / 2 - 2; u += 3.4) {
    R.box([u, GF + 1.9 + f * FL, sz * (L / 2 + 0.04)], [1.2, 2.2, 0.08], PERA_DARK);
    R.box([u, GF + 3.15 + f * FL, sz * (L / 2 + 0.06)], [1.6, 0.2, 0.12], PERA_TRIM);
  }
  const rx = Math.sin(THREE.MathUtils.degToRad(bearing)), rz = -Math.cos(THREE.MathUtils.degToRad(bearing));
  return { cx: x + rx * (fx + 0.2), cz: z + rz * (fx + 0.2), nx: rx, nz: rz, w: 7, y0: g + GF + 0.15, y1: g + GF + 0.75 };
}

const TM_STONE = C("#ece6da"), TM_STONE_D = C("#d8d0c1"), TM_LEAD = C("#a3abb0"), TM_LEAD_D = C("#8e979c"), TM_GLASS = C("#4c5c66"), TM_GOLD = C("#c9a24a");

/** A minaret: a square base, the round shaft with two balconies, the pencil cap and its finial. */
function minaret(r: Rig, x: number, z: number, H: number) {
  r.box([x, 9, z], [3.4, 18, 3.4], TM_STONE);
  r.cyl([x, 18.6, z], 2.0, 1.5, 1.2, TM_STONE_D, 12);
  r.cyl([x, 19.2 + (H - 27) / 2, z], 1.4, 1.25, H - 27, TM_STONE, 12);
  for (const f of [0.5, 0.78]) {
    const y = 19 + (H - 27) * f;
    r.cyl([x, y, z], 1.3, 2.1, 0.9, TM_STONE_D, 12);
    r.cyl([x, y + 0.9, z], 2.1, 2.1, 0.9, TM_STONE, 12);
  }
  r.cyl([x, H - 6.6, z], 1.35, 1.35, 1.6, TM_STONE, 12);
  r.cyl([x, H - 3, z], 1.45, 0.05, 6.0, TM_LEAD, 12);
  r.cyl([x, H + 0.6, z], 0.05, 0.05, 1.4, TM_GOLD, 5);
}

/**
 * Taksim Camii (Şefik Birkiye, 2021) on the square's west side, in pale stone with lead-grey domes: a domed
 * hall on a drum of windows with domed turrets at its corners, a tall arched front of glazing to the square
 * between the two minarets, and long low wings either side under rows of small domes. `bearing`: the way the
 * front looks (to the square); L its length along the square.
 */
export function taksimMosque(b: Builder, x: number, g: number, z: number, bearing: number, L = 92) {
  const R = new Rig(b, x, g, z, THREE.MathUtils.degToRad(90 - bearing));
  const S = 30, H = 17, DR = 10;
  R.box([0, H / 2, 0], [S, H, S], TM_STONE);
  R.box([0, H + 0.3, 0], [S + 0.6, 0.6, S + 0.6], TM_STONE_D);
  // the drum and the dome, its finial; windows round the drum
  R.cyl([0, H + 2.6, 0], DR + 0.6, DR + 0.6, 4.6, TM_STONE, 24);
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    R.box([Math.cos(a) * (DR + 0.62), H + 2.6, Math.sin(a) * (DR + 0.62)], [0.08, 2.2, 1.0], TM_GLASS, 0, -a);
  }
  R.cyl([0, H + 5.0, 0], DR + 0.9, DR + 0.9, 0.4, TM_STONE_D, 24);
  R.ell([0, H + 5.2, 0], [DR, DR * 0.92, DR], TM_LEAD);
  R.cyl([0, H + 5.2 + DR * 0.92 + 1.2, 0], 0.08, 0.08, 2.4, TM_GOLD, 5);
  R.ell([0, H + 5.2 + DR * 0.92 + 0.7, 0], [0.25, 0.25, 0.25], TM_GOLD);
  // turrets at the corners of the hall, their little domes
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = sx * (S / 2 - 3), tz = sz * (S / 2 - 3);
    R.cyl([tx, H + 2.2, tz], 2.2, 2.2, 4.4, TM_STONE, 8);
    R.ell([tx, H + 4.4, tz], [2.3, 2.0, 2.3], TM_LEAD);
    R.cyl([tx, H + 6.7, tz], 0.05, 0.05, 1, TM_GOLD, 4);
  }
  // the front to the square: a tall pointed arch of glazing in a stone frame, two tiers of arches below it
  const fx = S / 2;
  R.box([fx + 0.6, H / 2 + 1, 0], [1.2, H + 2, 16], TM_STONE);
  R.taper([fx + 0.6, H + 2, 0], 1.2, 16, 1.2, 4, 3.5, TM_STONE);
  R.box([fx + 1.25, 9.5, 0], [0.1, 12, 10], TM_GLASS);
  R.box([fx + 1.25, 15.5, 0], [0.1, 5, 5], TM_GLASS, 0, 0, Math.PI / 4);
  for (let y = 4; y < 16; y += 3) R.box([fx + 1.3, y, 0], [0.06, 0.12, 10], TM_STONE_D);
  for (let u = -4; u <= 4; u += 2) R.box([fx + 1.3, 9.5, u], [0.06, 12, 0.12], TM_STONE_D);
  for (const sz of [-1, 1]) for (let i = 0; i < 2; i++) for (const y of [1.5, 8]) {
    const u = sz * (9.5 + i * 3);
    R.box([fx + 0.05, y + 2, u], [0.1, 4, 2], TM_GLASS);
    R.ell([fx + 0.03, y + 4, u], [0.1, 1, 1], TM_GLASS);
  }
  // the two minarets at the front corners
  for (const sz of [-1, 1]) minaret(R, fx + 1, sz * (S / 2 + 1.5), 50);
  // the wings: long, low, arcaded on the front, a row of small domes and a bigger one at each end
  const WL = (L - S) / 2 - 3;
  for (const sz of [-1, 1]) {
    const wc = sz * (S / 2 + 3 + WL / 2), WD = S - 6, WH = 9;
    R.box([-2, WH / 2, wc], [WD, WH, WL], TM_STONE);
    R.box([-2, WH + 0.25, wc], [WD + 0.4, 0.5, WL + 0.4], TM_STONE_D);
    for (let u = -WL / 2 + 2; u < WL / 2 - 1; u += 3.2) {
      R.box([WD / 2 - 1.95, 2.6, wc + u], [0.1, 3.4, 2.0], TM_GLASS);
      R.ell([WD / 2 - 1.97, 4.3, wc + u], [0.1, 1, 1], TM_GLASS);
      R.box([WD / 2 - 1.9, 3.0, wc + u + 1.6], [0.3, 6, 0.5], TM_STONE_D);
    }
    for (let i = 0; i < 4; i++) {
      const u = wc + sz * (-WL / 2 + 4 + i * ((WL - 8) / 3)), big = i === 3;
      R.cyl([-2, WH + 1, u], big ? 4 : 2.4, big ? 4 : 2.4, 2, TM_STONE, 12);
      R.ell([-2, WH + 2, u], big ? [4.2, 3.6, 4.2] : [2.6, 2.2, 2.6], TM_LEAD_D);
      R.cyl([-2, WH + (big ? 6.2 : 4.6), u], 0.05, 0.05, 1, TM_GOLD, 4);
    }
  }
}

const MK_STONE = C("#d9cdb6"), MK_STONE_D = C("#c3b599"), MK_LEAD = C("#8f989d");

/**
 * Taksim Maksemi (1732), the old water distribution house at the head of İstiklal: a squat octagon of cut
 * stone with a blind arch in each face, a moulded cornice and a low lead dome.
 */
export function maksem(b: Builder, x: number, g: number, z: number) {
  const R = new Rig(b, x, g, z, 0);
  const r = 4.3, H = 5.6;
  R.cyl([0, 0.25, 0], r + 0.4, r + 0.4, 0.5, MK_STONE_D, 8);
  R.cyl([0, H / 2 + 0.4, 0], r, r, H, MK_STONE, 8);
  for (let y = 1.2; y < H; y += 0.6) R.cyl([0, y, 0], r + 0.02, r + 0.02, 0.05, MK_STONE_D, 8);
  for (let k = 0; k < 8; k++) {
    // (the faces of an 8-sided cylinder lie between its corners: their middles at (k + 0.5) eighths)
    const a = ((k + 0.5) / 8) * Math.PI * 2, d = r * Math.cos(Math.PI / 8) + 0.03;
    const fx = Math.sin(a) * d, fz = Math.cos(a) * d, w = 2.0;
    const ry = a - Math.PI / 2;
    R.box([fx, 2.5, fz], [0.08, 3.2, w], MK_STONE_D, 0, ry);
    R.box([fx * 1.005, 4.1, fz * 1.005], [0.08, w * 0.72, w * 0.72], MK_STONE_D, 0, ry, Math.PI / 4);
    R.box([fx * 1.01, 2.4, fz * 1.01], [0.06, 2.8, w - 0.5], C("#b9aa8c"), 0, ry);
  }
  R.cyl([0, H + 0.55, 0], r + 0.45, r + 0.1, 0.5, MK_STONE_D, 8);
  R.cyl([0, H + 1.1, 0], r - 0.3, r - 0.3, 0.6, MK_STONE, 8);
  R.ell([0, H + 1.4, 0], [r - 0.5, 1.9, r - 0.5], MK_LEAD);
  R.cyl([0, H + 3.6, 0], 0.05, 0.05, 0.9, C("#c9a24a"), 5);
}
