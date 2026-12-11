// People: pedestrians on footways, squares and sidewalks (they stop to look at Badem), simit sellers with
// their red carts at the busy spots, and the fishermen who line the Galata Bridge with their rods.
import * as THREE from "three";
import type { RoadProfile } from "../world/ground";
import type { HotspotData } from "../world/data";
import { Builder } from "../world/geom";
import { CYL, place } from "../world/shapes";
import { Path, rnd } from "./path";

const C = (h: string) => new THREE.Color(h);
/** walkers within this of the camera keep out of each other's way (beyond, nobody would see) */
const NEAR = 70;
const ROAD = { main: 0, street: 1, ped: 3, steps: 4 };
const CLOTHES = ["#2f4b7c", "#7a2e2e", "#3a3a3a", "#d8d2c4", "#5c6b3a", "#9a6a3a", "#4c3b5e", "#c9772e", "#2e6a6a", "#8c8c8c", "#b13a4a", "#f0eee8"].map(C);
const LEGS = ["#2b2f3a", "#3b3b3b", "#4a4136", "#1f2430", "#6b6457"].map(C);
const SKIN = ["#e8c4a6", "#d7a888", "#b8805e", "#f0d2b8"].map(C);

function bodyGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  const w = new THREE.Color(1, 1, 1);
  b.add(new THREE.CapsuleGeometry(0.21, 0.42, 3, 8), place(0, 1.18, 0, 1, 1, 0.75), w); // torso (clothes colour)
  b.add(new THREE.CapsuleGeometry(0.06, 0.4, 2, 6), place(0.27, 1.15, 0, 1, 1, 1, 0, 0), w); // arms
  b.add(new THREE.CapsuleGeometry(0.06, 0.4, 2, 6), place(-0.27, 1.15, 0, 1, 1, 1, 0, 0), w);
  return b.build();
}
function headGeometry(): THREE.BufferGeometry {
  const b = new Builder();
  b.add(new THREE.SphereGeometry(0.13, 10, 8), place(0, 1.66, 0.01, 1, 1.08, 1), new THREE.Color(1, 1, 1));
  b.add(new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), place(0, 1.69, -0.01, 1, 1, 1), C("#2a2018")); // hair
  return b.build();
}
function legGeometry(): THREE.BufferGeometry {
  return new THREE.CapsuleGeometry(0.075, 0.68, 2, 6).translate(0, -0.42, 0); // pivot at the hip
}

interface Pet { x: number; z: number; yaw: number; cx: number; cy: number; cz: number; cyaw: number; ph: number; t: number; wait: number; bend: number; stroke: number; side0: number; slot: number }
interface Walker { x?: number; z?: number; hx?: number; hz?: number; dodge?: number; stuck?: number; kerb?: number; noticed?: boolean; pet?: Pet; sideBack?: number; path: Path; s: number; s0: number; s1: number; dir: 1 | -1; speed: number; side: number; pause: number; phase: number; still: boolean; yaw: number; looking: number }

/**
 * A person crouching to stroke Badem. The crowd's figures are one shape each, so a petter is drawn as its
 * own jointed figure (hips, leaning body, kneeling leg, reaching arm) while it bends down.
 */
const HAND = new THREE.Vector3(0.22, 0, 0.56);     // where the stroking hand is, crouched, in the person's own frame
class PetFigure {
  readonly root = new THREE.Group();
  private hip = new THREE.Group();
  private torso = new THREE.Group();
  private arm = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private mats = { clothes: new THREE.MeshLambertMaterial(), skin: new THREE.MeshLambertMaterial(), legs: new THREE.MeshLambertMaterial(), hair: new THREE.MeshLambertMaterial({ color: "#2a2018" }) };
  constructor() {
    const m = this.mats;
    this.root.add(this.hip);
    this.hip.add(this.torso);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 3, 8), m.clothes);
    body.scale.set(1, 1, 0.75); body.position.y = 0.28; this.torso.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), m.skin);
    head.position.set(0, 0.76, 0.03); this.torso.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), m.hair);
    hair.position.set(0, 0.79, 0.01); this.torso.add(hair);
    const left = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.4, 2, 6), m.clothes);  // the other arm, hanging
    left.position.set(-0.27, 0.25, 0.02); left.rotation.x = 0.25; this.torso.add(left);
    // the stroking arm: pointed at the hand target each frame (its capsule runs along +z from the shoulder)
    const a = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.42, 2, 6).rotateX(Math.PI / 2).translate(0, 0, 0.27), m.clothes);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), m.skin); fist.position.z = 0.56;
    this.arm.add(a, fist);
    this.root.add(this.arm);
    // legs with knees: a thigh from the hip, a shin from the knee
    for (const [g, x] of [[this.legL, -0.1], [this.legR, 0.1]] as [THREE.Group, number][]) {
      g.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.3, 2, 6).translate(0, -0.21, 0), m.legs));
      const knee = new THREE.Group();
      knee.position.y = -0.42;
      knee.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.3, 2, 6).translate(0, -0.21, 0), m.legs));
      g.add(knee);
      g.position.x = x; this.hip.add(g);
    }
    this.root.visible = false;
  }
  colour(clothes: THREE.Color, skin: THREE.Color, legs: THREE.Color) {
    this.mats.clothes.color.copy(clothes); this.mats.skin.color.copy(skin); this.mats.legs.color.copy(legs);
  }
  /** Bent `bend` (0 standing … 1 crouched), the hand at `hand` (world). */
  pose(x: number, y: number, z: number, yaw: number, bend: number, hand: THREE.Vector3) {
    const r = this.root;
    r.visible = true;
    r.position.set(x, y, z); r.rotation.set(0, yaw, 0);
    this.hip.position.y = 0.9 - 0.45 * bend;
    this.torso.rotation.x = 0.6 * bend;                   // leaning over her
    // kneeling: one thigh forward with the shin straight down, the other knee on the ground, shin behind
    this.legL.rotation.x = -1.45 * bend; this.legL.children[1].rotation.x = 1.45 * bend;
    this.legR.rotation.x = 0.15 * bend; this.legR.children[1].rotation.x = 1.5 * bend;
    r.updateMatrixWorld(true);
    // the shoulder, where the torso puts it, and the arm from there to the hand
    const sh = new THREE.Vector3(0.27, 0.48, 0.02).applyMatrix4(this.torso.matrixWorld);
    this.arm.position.copy(r.worldToLocal(sh.clone()));
    const lift = new THREE.Vector3().copy(hand).setY(hand.y + (1 - bend) * 0.5);
    this.arm.lookAt(lift);
    // (the arm reaches exactly to the hand: never past it, into her)
    const reach = sh.distanceTo(lift);
    this.arm.scale.set(1, 1, THREE.MathUtils.clamp(reach / 0.56, 0.45, 1.25));
  }
  hide() { this.root.visible = false; }
}

/** Something on the ground walkers step round, and nudge aside if they cannot. */
export interface Obstacle { x: number; y: number; z: number; r: number; nudge(dx: number, dz: number): void }

export class People {
  readonly group = new THREE.Group();
  /** where the Galata Bridge fishermen stand (and which way the water is) */
  readonly fishermen: { pos: THREE.Vector3; out: THREE.Vector3 }[] = [];
  /** simit carts */
  readonly carts: THREE.Vector3[] = [];
  private walkers: Walker[] = [];
  private body: THREE.InstancedMesh;
  private head: THREE.InstancedMesh;
  private legs: THREE.InstancedMesh;
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private one = new THREE.Vector3(1, 1, 1);
  private frame = 0;
  private figures = [new PetFigure(), new PetFigure()];
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);
  private col = new THREE.Color();
  private col2 = new THREE.Color();
  private col3 = new THREE.Color();
  /** the people stroking Badem: whether they are at it, where the hand and the head are */
  readonly petters: { stroking: boolean; hand: THREE.Vector3; head: THREE.Vector3 }[] = [];
  /** how Badem is (set by the game each frame): where a hand strokes her depends on it */
  catPose: "sit" | "lie" | "stand" = "sit";
  private petting: Walker[] = [];

  constructor(profiles: RoadProfile[], hotspots: HotspotData[], piers: number[], material: THREE.Material, count: number, occupied: (x: number, z: number, r: number) => boolean = () => false, private ground?: (x: number, z: number) => number) {
    const r = rnd(1001);
    // (a hero street is mapped with its pavements on the road itself: its walkers keep to those)
    // (not the zebra crossings: footways that run across a carriageway, where walkers would pace up and down the road)
    const segGrid = new Map<string, [number, number, number, number, number][]>();
    for (const q of profiles) {
      if (q.c !== ROAD.main && q.c !== ROAD.street) continue;
      for (let i = 1; i < q.pts.length; i++) {
        const [ax, az] = q.pts[i - 1], [bx, bz] = q.pts[i], k = `${Math.floor((ax + bx) / 60)},${Math.floor((az + bz) / 60)}`;
        const l = segGrid.get(k), seg: [number, number, number, number, number] = [ax, az, bx, bz, q.hw];
        if (l) l.push(seg); else segGrid.set(k, [seg]);
      }
    }
    const onCarriageway = (x: number, z: number) => {
      const cx = Math.floor(x / 30), cz = Math.floor(z / 30);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [ax, az, bx, bz, hw] of segGrid.get(`${cx + i},${cz + j}`) ?? []) {
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        if (Math.hypot(ax + dx * u - x, az + dz * u - z) < hw - 0.3) return true;
      }
      return false;
    };
    const crossing = (p: RoadProfile) => p.c === ROAD.ped && p.total < 40 && onCarriageway(...p.pts[Math.floor(p.pts.length / 2)]);
    const usable = profiles.filter((p) => (p.c === ROAD.ped || p.c === ROAD.steps || p.c === ROAD.street || p.hero) && p.total > 12 && !crossing(p));
    const paths = usable.map((p) => Path.fromProfile(p));
    // busier near the sights and the piers
    const busy: [number, number][] = hotspots.slice(1).map((h) => h.pos);
    for (let i = 0; i < piers.length; i += 2) busy.push([piers[i] / 10, piers[i + 1] / 10]);
    const weight = usable.map((p) => {
      const [x, z] = p.pts[Math.floor(p.pts.length / 2)];
      const near = Math.min(...busy.map(([bx, bz]) => Math.hypot(bx - x, bz - z)));
      if (p.hero) return p.total * 16; // (one of the busiest streets in town)
      return p.total * (p.c === ROAD.ped ? 2.5 : 1) * (1 + 14 * Math.exp(-near / 230)); // (crowds gather at the sights and piers)
    });
    const total = weight.reduce((a, b) => a + b, 0);
    const pick = () => { let x = r() * total; for (let i = 0; i < weight.length; i++) if ((x -= weight[i]) <= 0) return i; return 0; };
    for (let i = 0; i < count; i++) {
      const k = pick(), path = paths[k], prof = usable[k];
      const span = Math.min(path.length, 40 + r() * 120);
      const s0 = r() * (path.length - span);
      const side = prof.hero ? (r() < 0.5 ? -1 : 1) * (prof.hw + 0.9 + r() * 1.3) : prof.c === ROAD.street ? (r() < 0.5 ? -1 : 1) * Math.max(0.4, prof.hw - 0.7) : (r() - 0.5) * prof.hw * 1.4;
      this.walkers.push({ path, s0, s1: s0 + span, s: s0 + r() * span, dir: r() < 0.5 ? 1 : -1, speed: 1.0 + r() * 0.5, side, pause: 0, phase: r() * 10, still: false, yaw: 0, looking: 0, ...(prof.hero ? { kerb: prof.hw + 0.45 } : {}) });
    }
    this.addGroups(usable, paths, weight, total, Math.round(count / 11), r);
    this.addFishermen(usable, profiles, hotspots, r);
    // simit carts at the sights (not the solemn ones, and never within their grounds) and the piers
    const calm = hotspots.filter((h) => h.calm);
    const quiet = (x: number, z: number) => calm.some((h) => Math.hypot(h.pos[0] - x, h.pos[1] - z) < h.calm!);
    const vendors: [number, number][] = hotspots.filter((h) => h.at && !h.calm).map((h) => h.pos);
    for (let i = 0; i < piers.length; i += 2) vendors.push([piers[i] / 10, piers[i + 1] / 10]);
    this.addSimitSellers(usable, paths, profiles, vendors.filter(([x, z]) => !quiet(x, z)), material, r, quiet, occupied);

    const n = this.walkers.length;
    this.body = new THREE.InstancedMesh(bodyGeometry(), material, n);
    this.head = new THREE.InstancedMesh(headGeometry(), material, n);
    this.legs = new THREE.InstancedMesh(legGeometry(), material, n * 2);
    for (let i = 0; i < n; i++) {
      this.body.setColorAt(i, CLOTHES[Math.floor(r() * CLOTHES.length)]);
      this.head.setColorAt(i, SKIN[Math.floor(r() * SKIN.length)]);
      const leg = LEGS[Math.floor(r() * LEGS.length)];
      this.legs.setColorAt(i * 2, leg); this.legs.setColorAt(i * 2 + 1, leg);
    }
    for (const im of [this.body, this.head, this.legs]) { im.frustumCulled = false; this.group.add(im); }
    for (const f of this.figures) this.group.add(f.root);
  }

  /**
   * Badem asks to be stroked at (cx, cy, cz): the nearest free walker who can see her comes over, crouches,
   * strokes her a few seconds and walks on (a second one may come from another side). False if nobody can.
   */
  pet(cx: number, cy: number, cz: number, catYaw = 0): boolean {
    if (this.petting.length >= 2) return false;
    let best = -1, bd = 2.8 * 2.8;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (w.still || w.pet || w.x === undefined) continue;
      const dx = cx - w.x, dz = cz - w.z!, d2 = dx * dx + dz * dz;
      if (d2 > bd || d2 < 0.16) continue;
      // (it sees her: she is not behind it, unless it is already looking at her)
      w.path.sample(w.s, this.p, this.d);
      if (w.looking <= 0 && dx * this.d.x * w.dir + dz * this.d.z * w.dir < -0.3 * Math.sqrt(d2)) continue;
      if (Math.abs(this.p.y - cy) > 0.9) continue;
      best = i; bd = d2;
    }
    if (best < 0) return false;
    const w = this.walkers[best];
    // kneel at her side, facing across her (never before her face, where the arm would go through her head):
    // the side the walker is on first, the other if that is taken, else from behind
    const fx = Math.sin(catYaw), fz = Math.cos(catYaw);
    const onRight = (w.x! - cx) * fz - (w.z! - cz) * fx > 0; // (right of her = (fz, -fx))
    const sides = onRight ? [catYaw - Math.PI / 2, catYaw + Math.PI / 2] : [catYaw + Math.PI / 2, catYaw - Math.PI / 2];
    for (const yaw of [...sides, sides[0] + 0.35, sides[1] - 0.35, catYaw]) {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      // stand where the hand reaches her: the hand is HAND ahead-and-right of the feet
      const x = cx - (HAND.x * c + HAND.z * sn), z = cz - (-HAND.x * sn + HAND.z * c);
      if (this.petting.some((o) => Math.hypot(o.pet!.x - x, o.pet!.z - z) < 0.7)) continue;
      const slot = this.figures.findIndex((_, k) => !this.petting.some((o) => o.pet!.slot === k));
      if (w.dodge) { w.side += w.dodge; w.dodge = 0; } // (where it was stepping aside is where it starts from)
      w.pet = { x, z, yaw, cx, cy, cz, cyaw: catYaw, ph: 0, t: 3.5 + Math.random() * 2.5, wait: 0, bend: 0, stroke: 0, side0: w.side, slot };
      this.body.getColorAt(best, this.col); this.head.getColorAt(best, this.col2); this.legs.getColorAt(best * 2, this.col3);
      this.figures[slot].colour(this.col, this.col2, this.col3);
      this.petting.push(w);
      return true;
    }
    return false;
  }

  /** One petter's step: over to her, down, stroking, up, and on its way. True while it is drawn as a figure. */
  private petStep(w: Walker, i: number, dt: number, badem: THREE.Vector3 | null, t: number): boolean {
    const p = w.pet!;
    w.path.sample(w.s, this.p, this.d);
    const nx = -this.d.z, nz = this.d.x;
    let x = this.p.x + nx * w.side, z = this.p.z + nz * w.side;
    const y = this.p.y;
    const gone = !badem || Math.hypot(badem.x - p.cx, badem.z - p.cz) > 0.85 || Math.abs(badem.y - p.cy) > 0.8;
    if (gone && p.ph < 3) p.ph = p.ph === 0 ? 4 : 3;              // she left: up again
    let walking = false, yaw = p.yaw;
    if (p.ph === 0) {                                              // over to her
      const ex = p.x - x, ez = p.z - z, d = Math.hypot(ex, ez), st = Math.min(d, 1.25 * dt);
      if (d > 0.06 && (p.wait += dt) < 7) {
        const mx = (ex / d) * st, mz = (ez / d) * st;
        w.s = THREE.MathUtils.clamp(w.s + mx * this.d.x + mz * this.d.z, 0, w.path.length);
        w.side += mx * nx + mz * nz;
        x += mx; z += mz; walking = true;
        w.phase += dt * 1.25 * 2.6;
        if (d > 0.4) yaw = Math.atan2(ex, ez);
      } else p.ph = d > 0.35 ? 4 : 1;
    } else if (p.ph === 1) { if ((p.bend += dt / 0.55) >= 1) { p.bend = 1; p.ph = 2; } }
    else if (p.ph === 2) { p.stroke += dt; if ((p.t -= dt) <= 0) p.ph = 3; }
    else if (p.ph === 3) { if ((p.bend -= dt / 0.5) <= 0) { p.bend = 0; p.ph = 4; } }
    // turn smoothly to where it is going, then to her
    let dy = yaw - w.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    w.yaw += THREE.MathUtils.clamp(dy, -6 * dt, 6 * dt);
    w.x = x; w.z = z;
    const fig = this.figures[p.slot];
    if (p.ph === 4) {
      fig.hide();
      this.petting.splice(this.petting.indexOf(w), 1);
      w.sideBack = p.side0; w.pet = undefined; w.pause = 0.4; w.looking = 0;
      return false;
    }
    if (p.bend > 0) {
      // the hand follows her shape (her own frame: z along her, y up; her head is big): sitting, over the
      // top of her head and down its back; standing or lying, along her back behind the head. The palm
      // rests on the surface (its centre 5 cm above it).
      const u = (Math.sin(p.stroke * 3.6) + 1) / 2;       // 0 … 1 … 0 along the stroke
      const [z0, y0, z1, y1] = this.catPose === "sit" ? [0.12, 0.72, -0.08, 0.62] : this.catPose === "stand" ? [-0.15, 0.33, -0.3, 0.33] : [-0.04, 0.3, -0.2, 0.27];
      const along = z0 + (z1 - z0) * u, up = y0 + (y1 - y0) * u + 0.05;
      const bx = Math.sin(p.cyaw), bz = Math.cos(p.cyaw);
      const hand = new THREE.Vector3(p.cx + bx * along, p.cy + up, p.cz + bz * along);
      fig.pose(x, y, z, w.yaw, p.bend, hand);
      for (const im of [this.body, this.head]) im.setMatrixAt(i, this.zero);
      this.legs.setMatrixAt(i * 2, this.zero); this.legs.setMatrixAt(i * 2 + 1, this.zero);
      return true;
    }
    fig.hide();
    // walking over: drawn as itself
    const swing = walking ? Math.sin(w.phase) * 0.5 : 0;
    this.q.setFromEuler(this.e.set(0, w.yaw, 0));
    this.m.compose(this.p.set(x, y + (walking ? Math.abs(Math.cos(w.phase)) * 0.04 : 0), z), this.q, this.one);
    this.body.setMatrixAt(i, this.m); this.head.setMatrixAt(i, this.m);
    for (const sd of [-1, 1]) {
      this.q.setFromEuler(this.e.set(swing * sd, w.yaw, 0, "YXZ"));
      this.m.compose(this.legAt.set(x + Math.cos(w.yaw) * 0.11 * sd, y + 0.9, z - Math.sin(w.yaw) * 0.11 * sd), this.q, this.one);
      this.legs.setMatrixAt(i * 2 + (sd > 0 ? 1 : 0), this.m);
    }
    void t;
    return false;
  }

  /** Little groups standing and chatting (2–4 people facing each other), mostly on footways and squares. */
  private addGroups(usable: RoadProfile[], paths: Path[], weight: number[], total: number, n: number, r: () => number) {
    const pick = () => { let x = r() * total; for (let i = 0; i < weight.length; i++) if ((x -= weight[i]) <= 0) return i; return 0; };
    for (let g = 0; g < n; g++) {
      const k = pick(), path = paths[k], prof = usable[k];
      if (path.length < 6) continue;
      const sc = 2 + r() * (path.length - 4);
      const sideC = prof.hero ? (r() < 0.5 ? -1 : 1) * (prof.hw + 1.4) : prof.c === ROAD.street ? (r() < 0.5 ? -1 : 1) * Math.max(0.5, prof.hw - 0.6) : (r() - 0.5) * prof.hw;
      path.sample(sc, this.p, this.d);
      const base = Math.atan2(this.d.x, this.d.z);
      const m = 2 + Math.floor(r() * 3), rad = 0.45 + m * 0.08, a0 = r() * Math.PI * 2;
      for (let j = 0; j < m; j++) {
        const a = a0 + (j / m) * Math.PI * 2 + (r() - 0.5) * 0.4;
        const ca = Math.cos(a) * rad, sa = Math.sin(a) * rad;
        // facing the middle of the group: the direction back toward the centre, in world terms
        const wx = -(this.d.x * ca + -this.d.z * sa), wz = -(this.d.z * ca + this.d.x * sa);
        const yaw = Math.atan2(wx, wz) - base;
        const s = sc + ca;
        this.walkers.push({ path, s0: s, s1: s, s, dir: 1, speed: 0, side: sideC + sa, pause: 0, phase: r() * 10, still: true, yaw, looking: 0, ...(prof.hero ? { kerb: prof.hw + 0.45 } : {}) });
      }
    }
  }

  /** Fishermen along both edges of the Galata Bridge, rods out over the Golden Horn. */
  private addFishermen(_usable: RoadProfile[], profiles: RoadProfile[], hotspots: HotspotData[], r: () => number) {
    const g = hotspots.find((h) => h.id === "galata");
    if (!g) return;
    const rods: number[] = [];
    // the bridge is several parallel ways (carriageways, tram, footways): fish only from the outer railings,
    // i.e. where no other part of the bridge lies further out
    const bridge = profiles.filter((p) => p.bridge && p.total > 60 && Math.hypot(p.pts[0][0] - g.pos[0], p.pts[0][1] - g.pos[1]) < 600);
    const segs: [number, number, number, number, number][] = [];
    for (const p of bridge) for (let i = 1; i < p.pts.length; i++) segs.push([p.pts[i - 1][0], p.pts[i - 1][1], p.pts[i][0], p.pts[i][1], p.hw]);
    const covered = (x: number, z: number) => segs.some(([ax, az, bx, bz, hw]) => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      return Math.hypot(ax + dx * t - x, az + dz * t - z) < hw + 0.2;
    });
    for (const p of profiles) {
      if (!p.bridge || p.total < 150 || p.c > 3) continue;
      const mid = p.pts[Math.floor(p.pts.length / 2)];
      if (Math.hypot(mid[0] - g.pos[0], mid[1] - g.pos[1]) > 260) continue;
      const path = Path.fromProfile(p);
      for (const side of [-1, 1]) {
        for (let s = 25; s < path.length - 25; s += 9 + r() * 14) {
          if (r() < 0.35) continue;
          path.sample(s, this.p, this.d);
          const ox = -this.d.z * side, oz = this.d.x * side;
          let outer = true;
          for (const k of [1.2, 3, 6, 10]) if (covered(this.p.x + ox * (p.hw + k), this.p.z + oz * (p.hw + k))) { outer = false; break; }
          if (!outer) continue;
          const off = side * (p.hw - 0.4);
          this.walkers.push({ path, s0: s, s1: s, s, dir: 1, speed: 0, side: off, pause: 0, phase: r() * 10, still: true, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2, looking: 0 });
          // the rod: from the hands out and up over the railing, then the line down to the water
          path.sample(s, this.p, this.d);
          const nx = -this.d.z * side, nz = this.d.x * side;
          const hx = this.p.x + nx * (p.hw - 0.1), hz = this.p.z + nz * (p.hw - 0.1), hy = this.p.y + 1.2;
          this.fishermen.push({ pos: new THREE.Vector3(this.p.x + nx * (p.hw - 0.4), this.p.y, this.p.z + nz * (p.hw - 0.4)), out: new THREE.Vector3(nx, 0, nz) });
          const tx = hx + nx * 3.6, tz = hz + nz * 3.6, ty = hy + 2.2;
          rods.push(hx, hy, hz, tx, ty, tz, tx, ty, tz, tx + nx * 0.3, 0.05, tz + nz * 0.3);
        }
      }
    }
    if (rods.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(rods, 3));
      this.group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: "#2b2520", transparent: true, opacity: 0.85 })));
    }
  }

  /** Red simit carts with a seller, near the piers and the sights. */
  private addSimitSellers(usable: RoadProfile[], paths: Path[], profiles: RoadProfile[], busy: [number, number][], material: THREE.Material, r: () => number, quiet: (x: number, z: number) => boolean, occupied: (x: number, z: number, r: number) => boolean) {
    const b = new Builder();
    const label: number[] = [];
    // carriageways and tram tracks the carts must keep off
    const roads = profiles.filter((p) => p.c === ROAD.main || p.c === ROAD.street || p.c === 2 || p.c === 5);
    const onRoad = (x: number, z: number) => roads.some((pr) => {
      for (let i = 1; i < pr.pts.length; i++) {
        const [ax, az] = pr.pts[i - 1], [bx, bz] = pr.pts[i];
        if (Math.min(ax, bx) - x > 20 || x - Math.max(ax, bx) > 20 || Math.min(az, bz) - z > 20 || z - Math.max(az, bz) > 20) continue;
        const ddx = bx - ax, ddz = bz - az, l2 = ddx * ddx + ddz * ddz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * ddx + (z - az) * ddz) / l2));
        if (Math.hypot(ax + ddx * u - x, az + ddz * u - z) < pr.hw * Math.max(pr.wf[i - 1], pr.wf[i]) + 1.3) return true;
      }
      return false;
    });
    for (const [bx, bz] of busy) {
      // on a footway or square near this busy spot, standing on it (not out in a street)
      const cand: { k: number; i: number; d: number }[] = [];
      paths.forEach((path, k) => {
        if (usable[k].c !== ROAD.ped) return;
        for (let i = 0; i < path.pts.length; i += 2) {
          const pt = path.pts[i], d = Math.hypot(pt.x - bx, pt.z - bz);
          if (d > 15 && d < 140 && !quiet(pt.x, pt.z)) cand.push({ k, i, d });
        }
      });
      cand.sort((a, c) => a.d - c.d);
      let spot: { path: Path; s: number; side: number } | null = null;
      for (const c of cand.slice(0, 80)) {
        const path = paths[c.k], s = path.along[c.i], hw = usable[c.k].hw;
        path.sample(s, this.p, this.d);
        for (const side of hw > 2.2 ? [hw - 1.1, -(hw - 1.1), 0] : [0]) {
          const x = this.p.x - this.d.z * side, z = this.p.z + this.d.x * side;
          if (!onRoad(x, z) && !occupied(x, z, 1.2) && !this.carts.some((q) => Math.hypot(q.x - x, q.z - z) < 30)) { spot = { path, s, side }; break; }
        }
        if (spot) break;
      }
      if (!spot) continue;
      const best = { path: spot.path, s: spot.s };
      best.path.sample(best.s, this.p, this.d);
      // along the footway, its lettered side to the passers-by, the seller standing beside it
      const yaw = Math.atan2(this.d.x, this.d.z);
      const cx = this.p.x - this.d.z * spot.side, cz = this.p.z + this.d.x * spot.side, cy = this.ground ? this.ground(cx, cz) : this.p.y;
      this.carts.push(new THREE.Vector3(cx, cy, cz));
      simitCart(b, label, cx, cy, cz, yaw);
      // the seller stands behind the cart
      this.walkers.push({ path: best.path, s0: best.s, s1: best.s, s: best.s, dir: 1, speed: 0, side: spot.side + (spot.side > 0 ? -0.8 : 0.8), pause: 0, phase: r() * 10, still: true, yaw: yaw + (spot.side > 0 ? -Math.PI / 2 : Math.PI / 2), looking: 0 });
    }
    if (!b.empty) {
      const mesh = new THREE.Mesh(b.build(), material);
      mesh.castShadow = true;
      this.group.add(mesh);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.Float32BufferAttribute(label.filter((_, i) => i % 5 < 3), 3));
      lg.setAttribute("uv", new THREE.Float32BufferAttribute(label.filter((_, i) => i % 5 >= 3), 2));
      lg.computeVertexNormals();
      this.group.add(new THREE.Mesh(lg, new THREE.MeshLambertMaterial({ map: simitciTexture(), alphaTest: 0.5 })));
    }
  }

  private grid = new Map<string, number[]>();
  /** things on the ground near the camera that walkers step round (Badem's boxes) */
  obstacles: (near: THREE.Vector3, r: number) => Obstacle[] = () => [];
  /** on a hero street: how far across the pavement reaches on that side (to the shop fronts), and the ground there */
  pavement: ((x: number, z: number) => { wall: number; y: number } | null) | null = null;
  private obs: Obstacle[] = [];

  private ahead: { ahead: number; lat: number; clear: number; rel: number }[] = [];

  /**
   * Looks ahead for anyone (or Badem, or a box) in its way and picks where across the footway to walk:
   * the sideways place that passes everyone with room, preferring its own right and the middle, with
   * the least swerve. It slows or falls in behind when it cannot pass yet; head-on pairs with no room
   * squeeze past slowly instead of both waiting. Returns the pace (1 free … 0).
   */
  private avoid(w: Walker, i: number, dt: number, badem: THREE.Vector3 | null): number {
    if (w.x === undefined || w.hx === undefined) return 1;
    const hx = w.hx, hz = w.hz!;
    // the path's own sideways (side and dodge are measured along it)
    const nx = -hz * w.dir, nz = hx * w.dir;
    const list = this.ahead;
    list.length = 0;
    const add = (ox: number, oz: number, clear: number, rel = 0) => {
      const rx = ox - w.x!, rz = oz - w.z!;
      const ahead = rx * hx + rz * hz;
      if (ahead < -0.7 || ahead > 2.4) return; // (and still alongside: no drifting back until past)
      const lat = rx * nx + rz * nz;
      if (Math.abs(lat) > clear + 2.7) return;
      list.push({ ahead, lat, clear, rel });
    };
    if (badem) add(badem.x, badem.z, 0.75);
    for (const o of this.obs) if (Math.abs(o.x - w.x) < 3 && Math.abs(o.z - w.z!) < 3) add(o.x, o.z, o.r + 0.32);
    const cx = Math.floor(w.x / 2), cz = Math.floor(w.z! / 2);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const j of this.grid.get(`${cx + a},${cz + b}`) ?? []) {
        if (j === i) continue;
        const o = this.walkers[j];
        add(o.x!, o.z!, 0.62, o.still || o.hx === undefined ? 0 : o.hx * hx + o.hz! * hz);
      }
    }
    const dodge = w.dodge ?? 0;
    let best = 0;
    if (list.length) {
      const right = hz * nx - hx * nz > 0 ? 1 : -1; // (its walking right, in the path's sideways)
      let bestCost = Infinity;
      for (let k = -5; k <= 5; k++) {
        const c = k * 0.26;
        if (w.kerb && Math.sign(w.side) * (w.side + c) < w.kerb) continue; // (on a hero street: never off the pavement)
        let cost = Math.abs(c) * 0.15 + Math.abs(c - dodge) * 0.25 + (c * right < 0 ? 0.06 : 0);
        for (const o of list) {
          const gap = Math.abs(o.lat - (c - dodge));
          if (gap < o.clear) cost += (o.clear - gap) * (o.ahead < 0.05 ? 3 : 3 / (0.5 + o.ahead));
        }
        if (cost < bestCost) { bestCost = cost; best = c; }
      }
    }
    // how fast: slower while still getting aside, waiting behind when there is no way by yet
    let pace = 1;
    for (const o of list) {
      if (o.ahead <= 0.05 || Math.abs(o.lat) >= o.clear) continue;
      const then = Math.abs(o.lat - (best - dodge));
      if (o.rel > 0.5 || then < o.clear * 0.9) pace = Math.min(pace, THREE.MathUtils.clamp((o.ahead - o.clear * 0.85) / 0.9, o.rel < -0.5 ? 0.3 : 0, 1));
      else if (o.ahead < 1.2) pace = Math.min(pace, 0.35 + o.ahead * 0.5);
    }
    const d = best - dodge;
    w.dodge = dodge + Math.sign(d) * Math.min(Math.abs(d), (list.length ? 1.4 : 0.5) * dt);
    return pace;
  }

  /** Walkers out walking within r of p (not standing still, not busy stroking her): where they are. */
  walkersNear(p: THREE.Vector3, r: number): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (const w of this.walkers) {
      if (w.still || w.pet || w.x === undefined) continue;
      if (Math.abs(w.x - p.x) < r && Math.abs(w.z! - p.z) < r) { w.path.sample(w.s, this.q2); out.push(new THREE.Vector3(w.x, this.q2.y, w.z)); }
    }
    return out;
  }

  /** How many people are within r metres of p (for the crowd murmur). */
  countNear(p: THREE.Vector3, r: number): number {
    let n = 0;
    for (const w of this.walkers) { w.path.sample(w.s, this.q2); if (Math.abs(this.q2.x - p.x) < r && Math.abs(this.q2.z - p.z) < r) n++; }
    return n;
  }
  private q2 = new THREE.Vector3();
  private legAt = new THREE.Vector3();

  update(dt: number, t: number, camera: THREE.Vector3, badem: THREE.Vector3 | null) {
    this.frame++;
    // who is where near the camera (last frame), in 2 m cells: walkers look ahead for others and for her
    const grid = this.grid;
    grid.clear();
    this.obs = this.obstacles(camera, NEAR);
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (w.x === undefined || Math.abs(w.x - camera.x) > NEAR || Math.abs(w.z! - camera.z) > NEAR) continue;
      const k = `${Math.floor(w.x / 2)},${Math.floor(w.z! / 2)}`;
      const l = grid.get(k);
      if (l) l.push(i); else grid.set(k, [i]);
    }
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      if (w.pet) { this.petStep(w, i, dt, badem, t); continue; }
      if (w.sideBack !== undefined) { // after stroking her: back to its place across the way, little by little
        const d = w.sideBack - w.side;
        if (Math.abs(d) < 0.05) { w.side = w.sideBack; w.sideBack = undefined; } else w.side += Math.sign(d) * Math.min(Math.abs(d), 0.6 * dt);
      }
      // (where it was last drawn decides how often to bother: far away, now and then; very far, rarely)
      const dist = w.x === undefined ? 0 : Math.hypot(w.x - camera.x, w.z! - camera.z);
      const far = dist > 300;
      if (far && (i + this.frame) % (dist > 900 ? 24 : 8)) continue;
      const step = far ? dt * 8 : dt;
      let walking = !w.still;
      // stop and look at Badem when she is close (now and then: not every walker that passes her)
      // (each passer-by decides once as they come near her, and only about one in five stops)
      if (badem && w.x !== undefined && !w.still) {
        const bd = Math.hypot(badem.x - w.x, badem.z - w.z!);
        if (bd > 6) w.noticed = false;
        else if (!w.noticed && bd < 3.2) { w.noticed = true; if (Math.random() < 0.2) w.looking = 1.5; }
      }
      if (w.looking > 0) { w.looking -= step; walking = false; }
      // keep clear of the people ahead and of her: step aside to pass, slow when boxed in
      const pace = !far && walking ? this.avoid(w, i, dt, badem) : 1;
      // held up for long (a jam it cannot get through): it gives up and goes back the way it came
      w.stuck = walking && pace < 0.1 ? (w.stuck ?? 0) + dt : 0;
      if (w.stuck > 3) { w.dir = (w.dir * -1) as 1 | -1; w.pause = 0.5 + Math.random(); w.stuck = 0; }
      if (walking) {
        if (w.pause > 0) { w.pause -= step; walking = false; }
        else {
          w.s += w.dir * w.speed * pace * step;
          if (w.s > w.s1 || w.s < w.s0) { w.dir = (w.dir * -1) as 1 | -1; w.s = Math.min(Math.max(w.s, w.s0), w.s1); w.pause = Math.random() * 3; }
          w.phase += step * w.speed * 2.6;
        }
      }
      w.path.sample(w.s, this.p, this.d);
      let off = w.side + (w.dodge ?? 0);
      let px = this.p.x - this.d.z * off, pz = this.p.z + this.d.x * off;
      // (on the surface where it stands, across a sloping street as well as along it)
      if (this.ground && !far) this.p.y = this.ground(px, pz);
      // a hero street's walkers keep between the kerb and the shop fronts, on the pavement's own ground
      if (w.kerb && this.pavement && !far) {
        const pv = this.pavement(px, pz);
        if (pv) {
          const sg = Math.sign(w.side) || 1, out = Math.max(w.kerb, pv.wall - 0.45);
          if (sg * off > out) { const fix = sg * out - off; w.dodge = (w.dodge ?? 0) + fix; off += fix; px = this.p.x - this.d.z * off; pz = this.p.z + this.d.x * off; }
          this.p.y = pv.y;
        }
      }
      // never through her: if it would be on top of her (a corner it did not see coming), it steps aside
      if (badem && !far && Math.abs(badem.y - this.p.y) < 1) {
        const bx = px - badem.x, bz = pz - badem.z, bd = Math.hypot(bx, bz);
        if (bd < 0.45) {
          const lat = bx * -this.d.z + bz * this.d.x; // (how far it is to her side, across its path)
          const push = (lat >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 0.45 * 0.45 - (bd * bd - lat * lat))) - lat;
          w.dodge = (w.dodge ?? 0) + push; off += push;
          if (w.kerb && Math.sign(w.side) * off < w.kerb) { const fix = Math.sign(w.side) * w.kerb - off; w.dodge += fix; off += fix; }
          px = this.p.x - this.d.z * off; pz = this.p.z + this.d.x * off;
        }
      }
      w.x = px; w.z = pz; w.hx = this.d.x * w.dir; w.hz = this.d.z * w.dir;
      // a box it could not step round: it nudges it out of the way with a foot
      if (!far) for (const o of this.obs) {
        const dx = o.x - px, dz = o.z - pz, d = Math.hypot(dx, dz), min = o.r + 0.24;
        if (d < min && Math.abs(o.y - this.p.y) < 0.8) o.nudge((dx / (d || 1)) * (min - d), (dz / (d || 1)) * (min - d));
      }
      let yaw = w.still ? Math.atan2(this.d.x, this.d.z) + w.yaw : Math.atan2(this.d.x * w.dir, this.d.z * w.dir);
      if (w.looking > 0 && badem) yaw = Math.atan2(badem.x - px, badem.z - pz);
      const swing = walking ? Math.sin(w.phase) * 0.5 : 0;
      const bob = walking ? Math.abs(Math.cos(w.phase)) * 0.04 : Math.sin(t * 1.3 + w.phase) * 0.005;
      this.p.set(px, this.p.y + bob, pz);
      this.q.setFromEuler(this.e.set(0, yaw, 0));
      this.m.compose(this.p, this.q, this.one);
      this.body.setMatrixAt(i, this.m);
      this.head.setMatrixAt(i, this.m);
      for (const s of [-1, 1]) {
        this.q.setFromEuler(this.e.set(swing * s, yaw, 0, "YXZ"));
        const lx = Math.cos(yaw) * 0.11 * s, lz = -Math.sin(yaw) * 0.11 * s;
        this.m.compose(this.legAt.set(px + lx, this.p.y + 0.9, pz + lz), this.q, this.one);
        this.legs.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), this.m);
      }
    }
    this.body.instanceMatrix.needsUpdate = this.head.instanceMatrix.needsUpdate = this.legs.instanceMatrix.needsUpdate = true;
    // who is stroking her, for her side of it (purring, hearts, what they say)
    this.petters.length = 0;
    for (const w of this.petting) {
      const p = w.pet!, f = this.figures[p.slot];
      // (bent over her, the head leans forward of the feet)
      const lean = 0.45 * p.bend;
      this.petters.push({ stroking: p.ph === 2, hand: new THREE.Vector3(p.cx, p.cy + 0.33, p.cz), head: new THREE.Vector3(w.x! + Math.sin(w.yaw) * lean, p.cy + 1.7 - 0.75 * p.bend, w.z! + Math.cos(w.yaw) * lean) });
      void f;
    }
  }
}

// ------------------------------------------------------------------------------------------ the simit cart
const GOLD = C("#c9a24a"), GOLD_D = C("#9c7a2e"), CART_RED = C("#b3202a"), CART_RED_D = C("#8e1820"), GLASS = C("#d8e6ea"),
  SIMIT = C("#a8652a"), TYRE = C("#1c1c1c"), FRINGE = C("#f1ece0"), HUB = C("#c41f2b");

/** "SİMİTÇİ" in gold capitals, for both sides of the carts. */
let simitciTex: THREE.CanvasTexture | null = null;
function simitciTexture(): THREE.CanvasTexture {
  if (simitciTex) return simitciTex;
  const cv = document.createElement("canvas");
  cv.width = 512; cv.height = 128;
  const ctx = cv.getContext("2d")!;
  ctx.font = '700 92px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineWidth = 6; ctx.strokeStyle = "#7a5a1c"; ctx.strokeText("SİMİTÇİ", 256, 68);
  ctx.fillStyle = "#e2bd62"; ctx.fillText("SİMİTÇİ", 256, 68);
  simitciTex = new THREE.CanvasTexture(cv);
  simitciTex.colorSpace = THREE.SRGBColorSpace;
  simitciTex.anisotropy = 4;
  return simitciTex;
}

/**
 * The İstanbul simit cart: red body, gold-spoked wheels, a glass case of simits and a red canopy on gold
 * poles. Built along `yaw`; label quads go into `label` as x, y, z, u, v.
 */
function simitCart(b: Builder, label: number[], cx: number, cy: number, cz: number, yaw: number) {
  const dx = Math.sin(yaw), dz = Math.cos(yaw), px = -dz, pz = dx;
  const at = (u: number, y: number, w: number): [number, number, number] => [cx + dx * u + px * w, cy + y, cz + dz * u + pz * w];
  const box = (u: number, y: number, w: number, hu: number, hy: number, hw: number, col: THREE.Color, top?: THREE.Color) => { const [x, yy, z] = at(u, y, w); b.box(x, yy, z, dx, dz, hu, hy, hw, col, top); };
  const wheelQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw - Math.PI / 2);
  const M = (p: [number, number, number], q: THREE.Quaternion, s: [number, number, number]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), q, new THREE.Vector3(...s));
  // the body
  box(0, 0.78, 0, 0.72, 0.3, 0.36, CART_RED, GOLD);
  box(0, 1.09, 0, 0.76, 0.02, 0.4, GOLD);                                  // gold rim round the top
  box(0, 0.49, 0, 0.74, 0.02, 0.38, GOLD_D);
  // four wheels, the spokes gold, tyres black, hubs red
  for (const u of [-0.55, 0.55]) for (const w of [-0.42, 0.42]) {
    const c = at(u, 0.4, w);
    b.add(new THREE.TorusGeometry(0.37, 0.025, 4, 18), M(c, wheelQ, [1, 1, 1]), TYRE);
    b.add(new THREE.TorusGeometry(0.34, 0.015, 4, 18), M(c, wheelQ, [1, 1, 1]), GOLD);
    for (let k = 0; k < 6; k++) {
      const q = wheelQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (k * Math.PI) / 6));
      b.add(new THREE.BoxGeometry(0.02, 0.68, 0.015), M(c, q, [1, 1, 1]), GOLD);
    }
    b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 8).rotateX(Math.PI / 2), M(c, wheelQ, [1, 1, 1]), HUB);
  }
  // the glass case: gold base, posts and a moulded top, the panes, simits on a rail and a heap below
  box(0, 1.14, 0, 0.46, 0.03, 0.3, GOLD_D);
  box(0, 1.47, 0, 0.42, 0.3, 0.26, GLASS);
  for (const u of [-0.44, 0.44]) for (const w of [-0.28, 0.28]) box(u, 1.47, w, 0.025, 0.31, 0.025, GOLD);
  box(0, 1.8, 0, 0.5, 0.04, 0.33, GOLD);
  box(0, 1.86, 0, 0.44, 0.03, 0.29, GOLD_D);
  for (let k = 0; k < 4; k++) for (const w of [-0.27, 0.27]) {
    b.add(new THREE.TorusGeometry(0.075, 0.025, 5, 10), M(at(-0.3 + k * 0.2, 1.6, w), wheelQ, [1, 1, 1]), SIMIT);
  }
  for (let k = 0; k < 7; k++) {
    const [x, y, z] = at(-0.3 + (k % 4) * 0.2, 1.24 + Math.floor(k / 4) * 0.04, (k % 2 ? 0.08 : -0.08));
    b.add(new THREE.TorusGeometry(0.075, 0.025, 5, 10), place(x, y, z, 1, 1, 1, yaw + k, Math.PI / 2), SIMIT);
  }
  // the canopy: gold poles at the corners, a red awning with a white fringe
  for (const u of [-0.72, 0.72]) for (const w of [-0.38, 0.38]) {
    const [x, , z] = at(u, 0, w);
    b.add(new THREE.CylinderGeometry(0.018, 0.018, 1.3, 6), place(x, cy + 1.75, z, 1, 1, 1), GOLD);
  }
  box(0, 2.42, 0, 0.98, 0.04, 0.6, CART_RED, CART_RED);
  box(0, 2.52, 0, 0.9, 0.06, 0.5, CART_RED_D, CART_RED);
  for (const w of [-0.6, 0.6]) box(0, 2.33, w, 0.98, 0.06, 0.012, FRINGE);
  for (const u of [-0.98, 0.98]) box(u, 2.33, 0, 0.012, 0.06, 0.6, FRINGE);
  // SİMİTÇİ on both long sides of the body
  for (const sd of [-1, 1]) {
    const w = sd * 0.375, hl = 0.5, y0 = 0.66, y1 = 0.9;
    const A = at(-hl * sd, y0, w), B = at(hl * sd, y0, w), Cc = at(hl * sd, y1, w), D = at(-hl * sd, y1, w);
    for (const [p, u, v] of [[A, 0, 0], [B, 1, 0], [Cc, 1, 1], [A, 0, 0], [Cc, 1, 1], [D, 0, 1]] as [[number, number, number], number, number][]) label.push(...p, u, v);
  }
}
