// Things to play with, about the city: a ball of yarn that unrolls behind her, footballs in the parks and
// side streets, bottle caps and balls of paper to bat about, a nazar bead someone dropped, a plastic bag
// the wind pushes along, cardboard boxes to sit in, and food: a simit, a fish by the fishermen.
// Z picks a thing up in her mouth (or eats it, if it is food) and drops it; F swats it; running into a ball
// kicks it. They roll, bounce and settle against the city's own collision world.
import * as THREE from "three";
import type { Mover } from "../life/mover";
import type { Obstacle } from "../life/people";
import type { Game } from "../game/game";
import type { Context } from "../game/input";
import type { RoadProfile } from "../world/ground";
import type { CityIndex } from "../world/data";
import { t } from "../ui/i18n";
import { audio } from "../audio/audio";
import { discover } from "./discoveries";

type Kind = "yarn" | "ball" | "cap" | "paper" | "nazar" | "bag" | "box" | "simit" | "fish";
interface Toy {
  kind: Kind; mesh: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; r: number; bounce: number; spin: THREE.Vector3;
  home: THREE.Vector3; gone: number; rest: boolean; food: boolean; trail?: { line: THREE.Mesh; pts: number[]; n: number };
}

const lam = (c: string) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
const MAX_TRAIL = 400;

function make(kind: Kind): { mesh: THREE.Object3D; r: number; bounce: number } {
  const g = new THREE.Group();
  switch (kind) {
    case "yarn": {
      const col = ["#2f9e95", "#c8463c", "#e0a93a", "#6b5aa6"][Math.floor(Math.random() * 4)];
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), lam(col)));
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.006, 3, 14), lam(col));
        w.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        g.add(w);
      }
      return { mesh: g, r: 0.06, bounce: 0.25 };
    }
    case "ball": {
      // a football: white with dark patches
      const geo = new THREE.IcosahedronGeometry(0.11, 1).toNonIndexed();
      const c = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < c.length / 9; i++) { const dark = i % 5 === 0 ? 0.15 : 0.95; c.fill(dark, i * 9, i * 9 + 9); }
      geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
      g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
      return { mesh: g, r: 0.11, bounce: 0.6 };
    }
    case "cap":
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 10), lam(["#c62828", "#1f6fb2", "#f2c230"][Math.floor(Math.random() * 3)])));
      return { mesh: g, r: 0.016, bounce: 0.3 };
    case "paper":
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 0), lam("#f1eee6")));
      return { mesh: g, r: 0.04, bounce: 0.2 };
    case "nazar": {
      // the blue eye bead on a little loop of cord
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 16).rotateX(Math.PI / 2), lam("#1d4fa3")));
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.013, 14).rotateX(Math.PI / 2), lam("#f4f4f4")));
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.014, 12).rotateX(Math.PI / 2), lam("#6fb3e6")));
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.015, 8).rotateX(Math.PI / 2), lam("#111")));
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.002, 3, 10).translate(0, 0.042, 0), lam("#8a1f1f")));
      return { mesh: g, r: 0.032, bounce: 0.3 };
    }
    case "bag": {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1).scale(1, 0.7, 0.8), new THREE.MeshLambertMaterial({ color: Math.random() < 0.5 ? "#f5f5f2" : "#3a6fb7", flatShading: true, transparent: true, opacity: 0.85 }));
      g.add(m);
      for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 3, 8, Math.PI).translate(s * 0.04, 0.08, 0), lam("#f5f5f2")));
      return { mesh: g, r: 0.09, bounce: 0.1 };
    }
    case "box": {
      // an open cardboard box: four sides and a bottom, the flaps open
      const card = lam("#b88a55"), cardD = lam("#9d7244");
      const W = 0.72, D = 0.46, H = 0.26, T = 0.012;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(W, T, D).translate(0, T / 2, 0), cardD));
      for (const s of [-1, 1]) {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(W, H, T).translate(0, H / 2, s * D / 2), card));
        g.add(new THREE.Mesh(new THREE.BoxGeometry(T, H, D).translate(s * W / 2, H / 2, 0), card));
        const flap = new THREE.Mesh(new THREE.BoxGeometry(W, T, D * 0.45), card);
        flap.position.set(0, H + 0.02, s * (D / 2 + D * 0.2)); flap.rotation.x = -s * 0.5;
        g.add(flap);
      }
      for (const c of g.children) c.position.y -= 0.34; // (its bottom on the ground: things sit r above it)
      return { mesh: g, r: 0.34, bounce: 0 };
    }
    case "simit":
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 12).rotateX(Math.PI / 2), lam("#b8742e")));
      return { mesh: g, r: 0.03, bounce: 0.1 };
    case "fish": {
      const m = lam("#b9c4cc");
      g.add(new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6).scale(0.035, 0.03, 0.11), m));
      g.add(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.13), m));
      return { mesh: g, r: 0.03, bounce: 0.05 };
    }
  }
}

export class Toys {
  readonly group = new THREE.Group();
  private toys: Toy[] = [];
  private held: Toy | null = null;
  private wind = new THREE.Vector2(0.8, 0.3);
  private ray = new THREE.Vector3();
  private boxed: Toy | null = null;
  /** the box she sits in, as a seat that stays put (the game carries her on it like on a ride) */
  private boxSeat: Mover | null = null;

  /** Boxes on the ground (things walkers step round, or nudge aside). */
  boxes(near: THREE.Vector3, r: number): Obstacle[] {
    const out: Obstacle[] = [];
    for (const t of this.toys) {
      if (t.kind !== "box" || t.gone > 0 || t === this.boxed || Math.abs(t.pos.x - near.x) > r || Math.abs(t.pos.z - near.z) > r) continue;
      out.push({ x: t.pos.x, y: t.pos.y - t.r, z: t.pos.z, r: t.r, nudge: (dx, dz) => { t.pos.x += dx; t.pos.z += dz; t.mesh.position.copy(t.pos); } });
    }
    return out;
  }

  constructor(idx: CityIndex, profiles: RoadProfile[], private game: Game, fishSpots: THREE.Vector3[]) {
    // Q by a box: into it; Q in the box: out of it
    game.onSit = () => {
      if (game.paused) return false;
      if (this.boxed && game.seat?.mv === this.boxSeat) { game.hopOff(); return true; }
      const box = this.held || game.mode !== "move" || game.seat ? null : this.boxNear();
      if (box) { this.getIn(box); return true; }
      return false;
    };
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // footway points near a place, on the paving (the footways are drawn a little above the ground)
    const near = (cx: number, cz: number, r: number) => {
      const out: THREE.Vector3[] = [];
      for (const p of profiles) {
        if (p.c !== 3 && p.c !== 1) continue;
        for (let i = 0; i < p.pts.length; i += 2) {
          const [x, z] = p.pts[i];
          if (Math.abs(x - cx) < r && Math.abs(z - cz) < r && Math.hypot(x - cx, z - cz) < r) out.push(new THREE.Vector3(x, p.ys[i] + 0.02, z));
        }
      }
      return out;
    };
    const place = (kind: Kind, at: THREE.Vector3) => {
      const { mesh, r, bounce } = make(kind);
      const pos = at.clone(); pos.y += r;
      mesh.position.copy(pos);
      mesh.rotation.y = rnd() * 6.28;
      this.group.add(mesh);
      const toy: Toy = { kind, mesh, pos, vel: new THREE.Vector3(), r, bounce, spin: new THREE.Vector3(), home: pos.clone(), gone: 0, rest: true, food: kind === "simit" || kind === "fish" };
      if (kind === "yarn") {
        // the thread: a narrow ribbon laid on the ground (a line would be one pixel wide)
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(MAX_TRAIL * 2 * 3), 3));
        const idxs: number[] = [];
        for (let i = 0; i < MAX_TRAIL - 1; i++) idxs.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        geo.setIndex(idxs);
        geo.setDrawRange(0, 0);
        const colour = ((mesh.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial).color;
        // (drawn over the ground surface like the painted markings: drawn and physics ground differ by a few
        // centimetres, which would hide stretches of it)
        const line = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
        line.renderOrder = 2;
        line.frustumCulled = false;
        this.group.add(line);
        toy.trail = { line, pts: new Array(MAX_TRAIL * 3).fill(0), n: 0 };
      }
      this.toys.push(toy);
    };
    const scatter = (cx: number, cz: number, r: number, kinds: Kind[], n: number) => {
      const spots = near(cx, cz, r);
      for (let i = 0; i < n && spots.length; i++) {
        const s = spots[Math.floor(rnd() * spots.length)];
        place(kinds[Math.floor(rnd() * kinds.length)], s.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.2, 0, (rnd() - 0.5) * 1.2)));
      }
    };
    // at the sights: yarn, caps, paper, a nazar bead, a box; parks: balls, yarn, a bag in the wind
    for (const h of idx.hotspots) if (h.at && !h.calm) scatter(h.pos[0], h.pos[1], 140, ["yarn", "yarn", "cap", "paper", "nazar", "box", "ball", "simit"], 9);
    for (const z of idx.soundZones ?? []) {
      if (z.k === "park") scatter(z.x, z.z, z.r * 0.8, ["ball", "ball", "yarn", "bag", "paper", "box"], 7);
      if (z.k === "busy" || z.k === "bazaar") scatter(z.x, z.z, z.r * 0.7, ["cap", "paper", "box", "bag", "simit", "nazar"], 6);
    }
    // a fish or two by the fishermen
    for (const f of fishSpots) if (rnd() < 0.35) place("fish", f.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8)));
  }

  /** Things about within r of p (for her roaming on her own): where, what, whether food. */
  near(p: THREE.Vector3, r: number): { pos: THREE.Vector3; kind: string; food: boolean }[] {
    const out: { pos: THREE.Vector3; kind: string; food: boolean }[] = [];
    for (const t of this.toys) {
      if (t.gone > 0 || t === this.held) continue;
      if (Math.abs(t.pos.x - p.x) < r && Math.abs(t.pos.z - p.z) < r && Math.abs(t.pos.y - p.y) < 3) out.push({ pos: t.pos, kind: t.kind, food: t.food });
    }
    return out;
  }
  /** What she has in her mouth, if anything. */
  get holding(): string | null { return this.held?.kind ?? null; }

  /** What she could do with the nearest thing in reach (for the key hints and buttons). */
  private nearest(reach: number): Toy | null {
    const me = this.game.position, f = this.game.forward;
    let best: Toy | null = null, bd = reach;
    for (const toy of this.toys) {
      if (toy.gone > 0 || toy === this.held || toy.kind === "box") continue;
      const mouth = me.clone().addScaledVector(f, 0.28);
      const d = Math.hypot(toy.pos.x - mouth.x, toy.pos.z - mouth.z) + Math.abs(toy.pos.y - toy.r - me.y) * 0.5;
      if (d < bd) { bd = d; best = toy; }
    }
    return best;
  }

  /** The point in front of her mouth where she carries things. */
  private mouth(): THREE.Vector3 {
    return this.game.position.clone().addScaledVector(this.game.forward, 0.44).add(new THREE.Vector3(0, 0.17, 0));
  }

  /** Context and actions, before the game consumes its own input. */
  update(dt: number, time: number, contexts: Context[]) {
    const g = this.game;
    const inp = g.input;
    const playing = g.active && !g.paused && !g.seat;
    if (playing) {
      const near = this.held ? null : this.nearest(0.42);
      if (this.held) contexts.push({ key: "Z", action: "grab", label: t(this.held.food ? "tEat" : "tDrop") });
      else if (near) contexts.push({ key: "Z", action: "grab", label: t(near.food ? "tEat" : "tPick") });
      const swatTarget = this.nearest(0.55);
      if (!this.held && swatTarget && !swatTarget.food) contexts.push({ key: "F", action: "swat", label: t("tSwat") });
      if (inp.take("grab")) {
        if (this.held) {
          const h = this.held;
          this.held = null;
          if (h.food) { this.eat(h); }
          else { h.rest = false; h.vel.set(g.forward.x * 0.6, 0.5, g.forward.z * 0.6); }
        } else if (near) {
          if (near.food) this.eat(near);
          else { this.held = near; near.rest = false; discover("toy"); }
        }
      }
      if (inp.take("swat") && swatTarget && !this.held) {
        // a quick paw: the thing flies off ahead and a little sideways
        const f = g.forward, side = new THREE.Vector3(f.z, 0, -f.x).multiplyScalar((Math.random() - 0.5) * 1.6);
        const k = swatTarget.kind === "box" ? 0 : swatTarget.kind === "ball" ? 3.4 : 2.6;
        swatTarget.vel.set(f.x * k + side.x, 1.4 + Math.random(), f.z * k + side.z);
        swatTarget.spin.set(Math.random() * 12, 0, Math.random() * 12);
        swatTarget.rest = false;
        audio.play("wings", swatTarget.pos, { gain: 0.15, rate: 2.2 });
      }
      // if it fits, she sits: Q by a box and she hops in
      const box = this.held || g.mode !== "move" ? null : this.boxNear();
      if (box) contexts.push({ key: "Q", action: "sit", label: t("tInBox") });
    } else if (this.boxed && g.active && g.seat?.mv === this.boxSeat) {
      // in the box: Q (or Space) and she hops out
      if (!g.paused) {
        contexts.push({ key: "Q", action: "sit", label: t("tOutBox") });
      }
      inp.take("grab"); inp.take("swat");
    } else {
      inp.take("grab"); inp.take("swat");
      if (this.held && !g.active) this.held = null;
    }
    if (this.boxed && g.seat?.mv !== this.boxSeat) { this.boxed = null; this.boxSeat = null; }
    this.simulate(dt, time);
  }

  /** The box she is next to (on her level), if any. */
  private boxNear(): Toy | null {
    const me = this.game.position;
    let best: Toy | null = null, bd = 0.85;
    for (const toy of this.toys) {
      if (toy.kind !== "box" || toy.gone > 0 || Math.abs(toy.pos.y - toy.r - me.y) > 0.5) continue;
      const d = Math.hypot(toy.pos.x - me.x, toy.pos.z - me.z);
      if (d < bd) { bd = d; best = toy; }
    }
    return best;
  }

  /** Into the box: she sits in the middle of it along its length, facing the way nearer her own. */
  private getIn(box: Toy) {
    const g = this.game;
    box.mesh.updateMatrix();
    const yaw = box.mesh.rotation.y;
    // (the box's long side is its x: a heading of yaw ± π/2 looks along it)
    const d = (a: number) => Math.abs(Math.atan2(Math.sin(a - g.heading), Math.cos(a - g.heading)));
    const face = d(yaw + Math.PI / 2) < d(yaw - Math.PI / 2) ? Math.PI / 2 : -Math.PI / 2;
    const floor = box.pos.y - box.r; // (its bottom is on the ground)
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(box.pos.x, floor, box.pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
    this.boxSeat = { id: -1, matrix, boxes: [], position: new THREE.Vector3(box.pos.x, floor, box.pos.z) };
    this.boxed = box;
    // (sitting, her haunches are well behind her paws: she is set forward so all of her is in)
    g.sitOn(this.boxSeat, new THREE.Vector3(Math.sign(face) * 0.17, 0.015, 0), face);
    discover("box");
  }

  private eat(toy: Toy) {
    this.game.eat(3);
    toy.gone = 120; // back after a while (someone drops another)
    toy.mesh.visible = false;
    discover(toy.kind === "fish" ? "fish" : "simit");
  }

  private simulate(dt: number, time: number) {
    const g = this.game, phys = g.phys;
    this.wind.set(Math.sin(time * 0.05) * 0.9, Math.cos(time * 0.037) * 0.6);
    const me = g.active ? g.position : null;
    for (const toy of this.toys) {
      if (toy.gone > 0) { if ((toy.gone -= dt) <= 0) { toy.pos.copy(toy.home); toy.vel.set(0, 0, 0); toy.rest = true; toy.mesh.visible = true; toy.mesh.position.copy(toy.pos); } continue; }
      if (toy === this.held) {
        const m = this.mouth();
        toy.vel.subVectors(m, toy.pos).divideScalar(Math.max(dt, 1e-3));
        toy.pos.copy(m);
        toy.mesh.position.copy(m);
        toy.mesh.rotation.y = g.heading;
        this.trail(toy);
        continue;
      }
      if (!phys || !me || toy.pos.distanceToSquared(me) > 60 * 60) continue; // (only near her, with physics)
      // she runs into it: a kick (a ball goes far, a cap skitters, the box shuffles)
      const dx = toy.pos.x - me.x, dz = toy.pos.z - me.z, dist = Math.hypot(dx, dz);
      if (dist < toy.r + 0.2 && Math.abs(toy.pos.y - me.y) < 0.4 && g.speed > 0.4 && toy.kind !== "box") {
        const k = (toy.kind === "ball" ? 1.4 : 1) * g.speed;
        toy.vel.x = (dx / (dist || 1)) * k; toy.vel.z = (dz / (dist || 1)) * k; toy.vel.y = Math.max(toy.vel.y, 0.6);
        toy.rest = false;
      }
      // a box is in her way: she nudges it along (it slides, it does not jump)
      if (toy.kind === "box" && toy !== this.boxed && dist < toy.r + 0.2 && Math.abs(toy.pos.y - toy.r - me.y) < 0.5) {
        const push = toy.r + 0.2 - dist, nx = dx / (dist || 1), nz = dz / (dist || 1);
        const wall = phys.ray(toy.pos, new THREE.Vector3(nx, 0, nz), toy.r + push);
        if (!wall || Math.abs(wall.normal.y) >= 0.6) {
          toy.pos.x += nx * push; toy.pos.z += nz * push;
          toy.mesh.position.copy(toy.pos);
          toy.mesh.rotation.y += push * (Math.random() - 0.5) * 2;
        }
      }
      // the bag drifts with the wind, lifting now and then
      if (toy.kind === "bag") {
        toy.rest = false;
        toy.vel.x += (this.wind.x - toy.vel.x) * dt * 0.8;
        toy.vel.z += (this.wind.y - toy.vel.z) * dt * 0.8;
        if (Math.random() < dt * 0.3) toy.vel.y += 1.2;
      }
      if (toy.rest) continue;
      // gravity, wall bounces, ground
      toy.vel.y -= (toy.kind === "bag" ? 3 : 14) * dt;
      const step = toy.vel.clone().multiplyScalar(dt);
      const hl = Math.hypot(step.x, step.z);
      if (hl > 1e-5) {
        this.ray.set(step.x / hl, 0, step.z / hl);
        const hit = phys.ray(toy.pos, this.ray, hl + toy.r);
        if (hit && Math.abs(hit.normal.y) < 0.6) {
          const n = new THREE.Vector3(hit.normal.x, 0, hit.normal.z).normalize();
          const vn = toy.vel.dot(n);
          toy.vel.addScaledVector(n, -(1 + Math.max(0.2, toy.bounce)) * vn);
          step.set(0, step.y, 0);
        }
      }
      toy.pos.add(step);
      const down = phys.ray(toy.pos.clone().setY(toy.pos.y + 0.5), new THREE.Vector3(0, -1, 0), 3);
      if (down && toy.pos.y - toy.r <= down.point.y) {
        toy.pos.y = down.point.y + toy.r;
        if (toy.vel.y < 0) toy.vel.y = -toy.vel.y * toy.bounce < 0.3 ? 0 : -toy.vel.y * toy.bounce;
        const fr = toy.kind === "ball" ? 0.6 : toy.kind === "yarn" ? 1.4 : 3; // rolling things roll on
        toy.vel.x *= Math.max(0, 1 - fr * dt); toy.vel.z *= Math.max(0, 1 - fr * dt);
        if (toy.kind !== "bag" && Math.hypot(toy.vel.x, toy.vel.z) < 0.05 && Math.abs(toy.vel.y) < 0.05) { toy.vel.set(0, 0, 0); toy.rest = true; }
      } else if (!down) { // off the edge of the world (the sea): back home later
        toy.gone = 30; toy.mesh.visible = false; continue;
      }
      // rolling: spin along the way it goes
      const v = Math.hypot(toy.vel.x, toy.vel.z);
      if (toy.kind === "ball" || toy.kind === "yarn" || toy.kind === "paper") {
        toy.mesh.rotation.x += (toy.vel.z / toy.r) * dt;
        toy.mesh.rotation.z -= (toy.vel.x / toy.r) * dt;
      } else if (v > 0.05) toy.mesh.rotation.y += toy.spin.x * dt * 0.2;
      toy.mesh.position.copy(toy.pos);
      this.trail(toy);
    }
  }

  /** The yarn's thread: laid on the ground behind the ball as it goes (carried, under her chin). */
  private trail(toy: Toy) {
    const tr = toy.trail;
    if (!tr) return;
    const p = tr.pts;
    const x = toy.pos.x, z = toy.pos.z;
    const y = toy === this.held ? this.game.position.y + 0.03 : toy.pos.y - toy.r + 0.03;
    if (tr.n > 0 && Math.hypot(p[(tr.n - 1) * 3] - x, p[(tr.n - 1) * 3 + 2] - z) < 0.1) return;
    if (tr.n >= MAX_TRAIL) { p.copyWithin(0, 3); tr.n = MAX_TRAIL - 1; }
    p[tr.n * 3] = x; p[tr.n * 3 + 1] = y; p[tr.n * 3 + 2] = z;
    tr.n++;
    if (tr.n === 150) discover("yarn");
    // the ribbon's two edges, 1.4 cm apart, across the way it runs
    const a = tr.line.geometry.getAttribute("position") as THREE.BufferAttribute, arr = a.array as Float32Array;
    for (let i = 0; i < tr.n; i++) {
      const j = Math.min(i + 1, tr.n - 1), k = Math.max(i - 1, 0);
      let dx = p[j * 3] - p[k * 3], dz = p[j * 3 + 2] - p[k * 3 + 2];
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const w = 0.007;
      arr.set([p[i * 3] - dz * w, p[i * 3 + 1], p[i * 3 + 2] + dx * w, p[i * 3] + dz * w, p[i * 3 + 1], p[i * 3 + 2] - dx * w], i * 6);
    }
    a.needsUpdate = true;
    tr.line.geometry.setDrawRange(0, Math.max(0, tr.n - 1) * 6);
  }
}
