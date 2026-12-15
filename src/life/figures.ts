// Articulated walkers close to the camera, a single silhouette farther down the street.
// Every pose, including crouching to stroke Badem, uses the same clothes and proportions.
import * as THREE from "three";
import { Builder, rand, type V3 } from "../world/geom";
import { place } from "../world/shapes";
import type { Tier } from "../engine/quality";
import { batch, shade, upload } from "../world/instances";

const C = (hex: string) => new THREE.Color(hex);
const palette = (s: string) => s.split(" ").map(h => C("#" + h));
export const tops = palette("455870 476965 c47a43 984543 445362 d3b592 5b4844 777850 3c4750 aba599 834b60 455f83 d0c5aa");
const skin = palette("dfad89 c88e6e e8bb99 ad7659 d69f7a");
const trousers = palette("30435a 34353a 4a5260 6c5746 556681 424943");
const white = C("#ffffff"), seam = C("#bbbbbb"), ink = C("#30282b"), ivory = C("#eee3cc");
const make = () => new Builder({ wall: false, pat: false });
const ball = new THREE.IcosahedronGeometry(1, 0);

// Horizontal rings, from the hem up. Offset the centres for the toe of a shoe or the curve of a chin.
type Ring = [y: number, width: number, depth: number, z?: number];
export function form(b: Builder, color: THREE.Color, rings: Ring[], n = 8) {
  const row = rings.map(([y, w, d, z = 0]) => Array.from({ length: n }, (_, i): V3 => {
    const a = (i + 0.5) * Math.PI * 2 / n;
    return [w * Math.sin(a), y, z + d * Math.cos(a)];
  }));
  for (let j = 1; j < row.length; j++) {
    const lower = row[j - 1], upper = row[j];
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      b.quad(lower[i], lower[k], upper[k], upper[i], color);
    }
  }
  const top = row[row.length - 1];
  for (let i = 2; i < n; i++) {
    b.tri(top[0], top[i - 1], top[i], color);
    b.tri(row[0][0], row[0][i], row[0][i - 1], color);
  }
}

export function coat(style: number) {
  const b = make();
  const hem = style === 1 ? -0.14 : -0.035;
  form(b, white, [[hem, 0.214, 0.147], [0.15, 0.19, 0.132], [0.44, 0.232, 0.146], [0.505, 0.165, 0.105]]);
  form(b, seam, [[hem - 0.018, 0.213, 0.148], [hem + 0.017, 0.216, 0.149]]);
  if (style === 0) {
    // Canvas backpack, straps, outside pocket and brass clasp
    const bag = C("#875135"), leather = C("#563832");
    b.box(0, 0.295, -0.18, 1, 0, 0.155, 0.19, 0.084, bag, C("#ac7345"));
    b.box(0, 0.205, -0.279, 1, 0, 0.12, 0.065, 0.023, leather, bag);
    b.box(0, 0.32, -0.27, 1, 0, 0.025, 0.034, 0.008, C("#ce9f60"));
    for (const s of [-1, 1]) b.box(s * 0.13, 0.365, 0, 1, 0, 0.019, 0.129, 0.123, leather);
  } else if (style === 1) {
    const scarf = C("#e0ae64");
    form(b, scarf, [[0.445, 0.164, 0.138], [0.55, 0.146, 0.128]]);
    b.box(0.06, 0.375, 0.133, 1, 0, 0.045, 0.12, 0.014, scarf);
    for (const y of [0.28, 0.17, 0.06]) b.add(ball, place(-0.02, y, 0.134, 0.014, 0.014, 0.009), ink);
  } else {
    form(b, seam, [[0.476, 0.13, 0.12], [0.516, 0.117, 0.108]]);
    if (style === 2) {
      b.add(ball, place(0, 0.449, -0.123, 0.225, 0.123, 0.128), seam);
      for (const s of [-1, 1]) b.box(s * 0.05, 0.419, 0.137, 1, 0, 0.006, 0.071, 0.005, ivory);
    } else {
      for (const y of [0.29, 0.345]) form(b, ivory, [[y - 0.014, 0.222, 0.146], [y + 0.014, 0.226, 0.148]]);
    }
  }
  return b.build();
}

export function head(style: number, helmet = false) {
  const b = make();
  const hair = palette("392b27 643b29 271e22 402b28 a29583")[style];
  form(b, white, [[-0.186, 0.073, 0.079], [-0.049, 0.073, 0.079]], 6);
  form(b, white, [[-0.107, 0.073, 0.083, 0.034], [-0.054, 0.123, 0.124, 0.015], [0.08, 0.135, 0.14], [0.14, 0.088, 0.1]]);
  for (const s of [-1, 1]) {
    b.add(ball, place(s * 0.118, 0, 0, 0.026, 0.041, 0.028), white);
    b.add(ball, place(s * 0.05, 0.012, 0.134, 0.012, 0.017, 0.009), ink);
    b.box(s * 0.05, 0.046, 0.135, 1, 0, 0.022, 0.005, 0.004, hair);
  }
  b.add(ball, place(0, -0.014, 0.136, 0.019, 0.022, 0.022), seam);
  if (helmet) {
    form(b, hair, [[-0.061,0.125,0.089,-0.062],[0.058,0.146,0.128,-0.02]]);
    return b.build();
  }
  form(b, hair, [[-0.061, 0.125, 0.089, -0.062], [0.071, 0.153, 0.15, -0.012], [0.145, 0.13, 0.143], [0.186, 0.069, 0.089]]);
  if (style === 1) {
    b.add(ball, place(0, 0.137, -0.135, 0.098, 0.098, 0.104), hair);
    b.add(ball, place(-0.06, 0.113, 0.095, 0.096, 0.072, 0.078), hair);
  } else if (style === 2) {
    const wool = C("#ab5036");
    form(b, wool, [[0.065, 0.16, 0.17], [0.157, 0.146, 0.157], [0.216, 0.079, 0.087]]);
    form(b, C("#883928"), [[0.056, 0.169, 0.178], [0.1, 0.167, 0.177]]);
  } else if (style === 3) {
    b.add(ball, place(0, -0.045, -0.091, 0.19, 0.242, 0.123), hair);
    for (const s of [-1, 1]) b.add(ball, place(0.123 * s, -0.02, 0.01, 0.054, 0.17, 0.105), hair);
  } else {
    b.add(ball, place(0.026, 0.144, 0.077, 0.133, 0.071, 0.089), hair);
  }
  return b.build();
}

function limb(width: number) {
  const b = make();
  form(b, white, [[-1.016, width * 0.78, width * 0.8], [-0.24, width, width], [0.022, width * 0.83, width * 0.83]], 6);
  return b.build();
}
export function shoe() {
  const b = make();
  form(b, ivory, [[0, 0.083, 0.15, 0.056], [0.029, 0.087, 0.153, 0.056]]);
  form(b, ink, [[0.029, 0.086, 0.152, 0.056], [0.07, 0.082, 0.144, 0.05], [0.117, 0.073, 0.082]]);
  return b.build();
}
function distant() {
  const b = make();
  form(b, white, [[0.849, 0.23, 0.158], [1.325, 0.262, 0.16], [1.404, 0.158, 0.115]], 6);
  for (const s of [-1, 1]) b.box(s * 0.231, 1.06, 0, 1, 0, 0.057, 0.261, 0.066, white);
  form(b, C("#b98967"), [[1.4, 0.085, 0.096], [1.595, 0.14, 0.15]], 5);
  form(b, ink, [[1.556, 0.153, 0.149, -0.024], [1.702, 0.11, 0.11]], 5);
  return b.build();
}

function parcel() {
  const b = make(), paper = C("#bc8955"), tape = C("#e1bf8a");
  b.box(0, 0, 0, 1, 0, 0.18, 0.126, 0.137, paper, C("#d9a871"));
  b.box(0, 0.091, 0, 1, 0, 0.025, 0.039, 0.14, tape);
  return b.build();
}

interface Pose {
  phase: number; fishing?: boolean; looking: number; pet?: { bend: number };
  seated?: boolean; foot?: number; glance?: number; gesture?: number; carrying?: boolean;
}
export const STRIDE = 1 / 0.195; // radians per metre of travel
const LIMIT = 384;
const ranges = { lowest: 22, low: 32, medium: 42, high: 55, ultra: 65 };
const down = new THREE.Vector3(0, -1, 0);

export class Figures {
  private group = new THREE.Group();
  private coats = [0, 1, 2, 3].map(i => batch(this.group, coat(i), LIMIT));
  private heads = [0, 1, 2, 3, 4].map(i => batch(this.group, head(i), LIMIT));
  private sleeves = batch(this.group, limb(0.077), LIMIT * 4);
  private hands = batch(this.group, ball, LIMIT * 2, new THREE.MeshLambertMaterial());
  private legs = batch(this.group, limb(0.092), LIMIT * 4);
  private shoes = batch(this.group, shoe(), LIMIT * 2);
  private parcels = batch(this.group, parcel(), LIMIT);
  private shadows = shade(this.group, LIMIT);
  private far = batch(this.group, distant(), 4096);
  private farLegs = batch(this.group, new THREE.BoxGeometry(0.152, 0.875, 0.163).translate(0, -0.4375, 0), 8192, new THREE.MeshLambertMaterial());
  private meshes = this.group.children as THREE.InstancedMesh[];
  private near = 32;
  private range = 200;
  private time = 0;
  private camera = new THREE.Vector3();
  private root = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private scale = new THREE.Vector3();
  private target = new THREE.Vector3();
  private inverse = new THREE.Matrix4();

  constructor(parent: THREE.Group, tier: Tier) {
    parent.add(this.group);
    this.setTier(tier);
  }

  setTier(tier: Tier) {
    this.near = ranges[tier.name];
    this.range = Math.min(300, this.near * 6);
  }

  start(camera: THREE.Vector3, dt: number) {
    this.time += dt;
    this.camera.copy(camera);
    for (const m of this.meshes) m.count = 0;
  }

  finish() {
    for (const m of this.meshes) upload(m);
  }

  private put(mesh: THREE.InstancedMesh, matrix: THREE.Matrix4, color: THREE.Color) {
    mesh.setMatrixAt(mesh.count, matrix.premultiply(this.root));
    mesh.setColorAt(mesh.count++, color);
  }

  private link(mesh: THREE.InstancedMesh, color: THREE.Color, x: number, y: number, z: number, x1: number, y1: number, z1: number) {
    this.v.set(x1 - x, y1 - y, z1 - z);
    const length = this.v.length();
    this.q.setFromUnitVectors(down, this.v.normalize());
    this.put(mesh, this.m.compose(this.v.set(x, y, z), this.q, this.scale.set(1, length, 1)), color);
  }

  draw(id: number, x: number, y: number, z: number, yaw: number, pose: Pose, stride: number, hand?: THREE.Vector3) {
    const d2 = this.v.set(x, y + 1, z).distanceToSquared(this.camera);
    if (d2 > this.range ** 2) return;
    const { phase, fishing, seated, carrying, gesture = 0, foot = 0 } = pose;
    const top = tops[Math.floor(rand(id, 1) * tops.length)];
    const height = 0.91 + rand(id, 2) * 0.16, width = 0.88 + rand(id, 3) * 0.27;
    const pants = trousers[Math.floor(rand(id, 4) * trousers.length)];
    this.root.copy(place(x, y, z, width, height, height, yaw));
    if (d2 > this.near ** 2 || this.shadows.count >= LIMIT) {
      if (this.far.count < this.far.instanceMatrix.count && this.farLegs.count + (seated ? 4 : 2) <= this.farLegs.instanceMatrix.count) {
        if (seated) this.root.elements[13] += 0.55 - 0.88 * height;
        this.far.setMatrixAt(this.far.count, this.root);
        this.far.setColorAt(this.far.count++, top);
        const angle = Math.sin(phase) * stride * 0.34;
        for (let s = -1; s <= 1; s += 2) {
          if (seated) {
            this.put(this.farLegs, place(s * 0.099, 0.88, 0, 1, 0.49, 1, 0, -Math.PI/2), pants);
            this.put(this.farLegs, place(s * 0.099, 0.88, 0.415, 1, (0.55-foot)/(0.875*height), 1), pants);
          } else this.put(this.farLegs, place(s * 0.099, 0.88, 0, 1, 1, 1, 0, -s * angle), pants);
        }
      }
      return;
    }

    const bend = pose.pet?.bend ?? 0;
    const face = skin[Math.floor(rand(id, 5) * skin.length)];
    const sway = Math.sin(phase) * stride;
    const hip = seated ? 0.55 / height : 0.88 - 0.046 * sway * sway - 0.4 * bend;
    const idle = Math.sin(this.time * 1.6 + id) * (1 - stride) * (1 - bend);
    const tilt = (seated ? 0.096 : 0) + 0.04 * stride + 0.62 * bend + 0.012 * idle;
    const twist = carrying ? 0 : 0.118 * sway + 0.075 * gesture;
    if (carrying) this.put(this.parcels, place(0, hip + 0.218, 0.322, 1, 1, 1), white);
    const sin = Math.sin(tilt), cos = Math.cos(tilt);
    this.put(this.coats[seated ? 3 : Math.floor(rand(id, 6) * this.coats.length)], place(0, hip, 0, 1, 1, 1, twist, tilt), top);
    this.put(this.heads[Math.floor(rand(id, 7) * this.heads.length)], place(0, hip + 0.635 * cos, 0.635 * sin, 1, 1, 1, 0.08 * idle + (pose.glance ?? 0), pose.looking > 0 ? 0.39 : 0.42 * bend + gesture * 0.1), face);
    this.shadows.setMatrixAt(this.shadows.count++, place(x + (seated ? Math.sin(yaw)*0.4 : 0), y + foot + 0.018, z + (seated ? Math.cos(yaw)*0.4 : 0), 0.46, 1, 0.39 + 0.22 * stride, yaw));

    for (let s = -1; s <= 1; s += 2) {
      // The planted foot travels back linearly. The other swings forward, clearing the pavement.
      const lift = Math.max(0, Math.cos(phase) * s) * stride;
      const az = seated ? 0.43 / height : Math.asin(Math.sin(phase) * s) / STRIDE * stride + s * 0.36 * bend;
      const ay = 0.084 + 0.105 * lift + foot / height;
      const h = hip - ay, len = Math.hypot(h, az);
      const knee = Math.sqrt(Math.max(0, 0.404 ** 2 - len ** 2 / 4)) / len;
      const ky = seated ? hip : (hip + ay) / 2 + az * knee, kz = seated ? 0.41 : az / 2 + h * knee;
      const lx = 0.099 * s;
      this.link(this.legs, pants, lx, hip, 0, lx, ky, kz);
      this.link(this.legs, pants, lx, ky, kz, lx, ay, az);
      this.put(this.shoes, place(lx, ay - 0.084, az, 1, 1, 1, 0, 0.22 * lift), white);

      const sx = s * 0.212, sy = hip + 0.418 * cos, sz = 0.418 * sin - sx * twist;
      const swing = s * sway;
      const hx = s * 0.264, hy = sy - 0.577 + 0.046 * swing ** 2, hz = sz + 0.062 - 0.218 * swing;
      const talk = s === (id % 2 ? 1 : -1) ? gesture : 0;
      this.target.set(hx + s*0.047*talk, hy + 0.55*talk, hz + 0.31*talk);
      if (seated) this.target.set(s * 0.132, hip + 0.142, 0.28);
      if (carrying) this.target.set(s * 0.196, hip + 0.137, 0.32);
      if (fishing) this.target.set(s * 0.038, (1.245 + 0.023 * s) / height, (0.38 + 0.036 * s) / height);
      if (s > 0 && hand) {
        this.v.copy(hand).applyMatrix4(this.inverse.copy(this.root).invert());
        this.target.lerp(this.v, bend);
      }
      const ex = s * 0.268, ey = (sy + this.target.y) / 2 - (fishing ? 0.204 : seated || carrying ? 0.115 : 0.19*talk), ez = (sz + this.target.z) / 2 - 0.074;
      this.link(this.sleeves, top, sx, sy, sz, ex, ey, ez);
      this.link(this.sleeves, top, ex, ey, ez, this.target.x, this.target.y, this.target.z);
      this.put(this.hands, place(this.target.x, this.target.y, this.target.z, 0.056, 0.079, 0.061), face);
    }
  }
}
