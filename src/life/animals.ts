// Seagulls (flocks circling over the water, and a few always trailing the ferries) and Istanbul's street
// cats: clones of the cat model in other coats, napping, sitting and washing around the sights.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as skeletonClone } from "three/addons/utils/SkeletonUtils.js";
import type { HotspotData } from "../world/data";
import { SEA_Y } from "../world/ground";
import type { Path } from "./path";
import { rnd } from "./path";
import { audio } from "../audio/audio";

// ---------------------------------------------------------------- gulls
function gullBody(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 8, 6).scale(0.11, 0.1, 0.27);
  const head = new THREE.SphereGeometry(0.075, 8, 6).translate(0, 0.05, 0.25);
  const beak = new THREE.ConeGeometry(0.02, 0.08, 4).rotateX(Math.PI / 2).translate(0, 0.04, 0.35);
  const merged = new THREE.BufferGeometry();
  const parts = [g, head, beak].map((x) => x.toNonIndexed());
  const pos: number[] = [], col: number[] = [];
  parts.forEach((p, k) => {
    const a = p.getAttribute("position");
    for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); const c = k === 2 ? [0.95, 0.75, 0.2] : [1, 1, 1]; col.push(...c); }
  });
  merged.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  merged.computeVertexNormals();
  return merged;
}
function gullWing(side: number): THREE.BufferGeometry {
  // a flat swept wing from the shoulder outward, grey with a dark tip
  const s = side;
  const v = [0, 0, 0.08, s * 0.5, 0, 0.02, 0, 0, -0.08, 0, 0, -0.08, s * 0.5, 0, 0.02, s * 0.5, 0, -0.1, s * 0.5, 0, 0.02, s * 0.82, 0, -0.08, s * 0.5, 0, -0.1];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  const grey = [0.78, 0.8, 0.84], tip = [0.15, 0.15, 0.17];
  g.setAttribute("color", new THREE.Float32BufferAttribute([...grey, ...grey, ...grey, ...grey, ...grey, ...grey, ...tip, ...tip, ...tip], 3));
  g.computeVertexNormals();
  return g;
}

interface Gull { cx: number; cz: number; r: number; h: number; w: number; a: number; phase: number; follow: number; off: THREE.Vector3 }

export class Gulls {
  readonly group = new THREE.Group();
  private gulls: Gull[] = [];
  private body: THREE.InstancedMesh;
  private wingL: THREE.InstancedMesh;
  private wingR: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);

  constructor(flockCentres: [number, number][], ferries: THREE.Object3D[], count: number) {
    const r = rnd(1923);
    const followers = Math.min(ferries.length * 5, Math.floor(count * 0.35));
    for (let i = 0; i < count; i++) {
      if (i < followers) {
        this.gulls.push({ cx: 0, cz: 0, r: 0, h: 9 + r() * 10, w: 0, a: 0, phase: r() * 10, follow: i % ferries.length, off: new THREE.Vector3((r() - 0.5) * 18, 0, -(12 + r() * 30)) });
      } else {
        const [cx, cz] = flockCentres[Math.floor(r() * flockCentres.length)];
        this.gulls.push({ cx: cx + (r() - 0.5) * 120, cz: cz + (r() - 0.5) * 120, r: 25 + r() * 70, h: 14 + r() * 35, w: (r() < 0.5 ? -1 : 1) * (0.15 + r() * 0.15), a: r() * Math.PI * 2, phase: r() * 10, follow: -1, off: new THREE.Vector3() });
      }
    }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.body = new THREE.InstancedMesh(gullBody(), mat, count);
    this.wingL = new THREE.InstancedMesh(gullWing(1), mat, count);
    this.wingR = new THREE.InstancedMesh(gullWing(-1), mat, count);
    for (const im of [this.body, this.wingL, this.wingR]) { im.frustumCulled = false; this.group.add(im); }
    this.ferries = ferries;
    for (let i = 0; i < count; i++) this.positions.push(new THREE.Vector3(0, -999, 0));
  }
  private ferries: THREE.Object3D[];
  readonly positions: THREE.Vector3[] = [];

  private callIn = 2;

  update(dt: number, t: number, listener?: THREE.Vector3) {
    // now and then one of the gulls near you calls
    this.callIn -= dt;
    if (listener && this.callIn < 0) {
      this.callIn = 1.2 + Math.random() * 3.5;
      const near = this.positions.filter((p) => p.distanceTo(listener) < 220);
      if (near.length) audio.play("gull", near[Math.floor(Math.random() * near.length)]);
    }
    for (let i = 0; i < this.gulls.length; i++) {
      const g = this.gulls[i];
      let yaw: number, bank = 0;
      if (g.follow >= 0) {
        const f = this.ferries[g.follow];
        const o = g.off.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), f.rotation.y);
        const tx = f.position.x + o.x + Math.sin(t * 0.7 + g.phase) * 4, tz = f.position.z + o.z + Math.cos(t * 0.5 + g.phase) * 4;
        yaw = f.rotation.y + Math.sin(t * 0.4 + g.phase) * 0.6;
        this.p.set(tx, SEA_Y + g.h + Math.sin(t * 0.9 + g.phase) * 2, tz);
      } else {
        g.a += g.w * dt;
        this.p.set(g.cx + Math.cos(g.a) * g.r, SEA_Y + g.h + Math.sin(t * 0.6 + g.phase) * 3, g.cz + Math.sin(g.a) * g.r);
        yaw = Math.atan2(-Math.sin(g.a) * g.w, Math.cos(g.a) * g.w);
        bank = -Math.sign(g.w) * 0.35;
      }
      // flap for a while, then glide
      const flapping = Math.sin(t * 0.5 + g.phase * 3) > -0.2;
      const flap = flapping ? Math.sin(t * 9 + g.phase * 5) * 0.6 : 0.08;
      this.q.setFromEuler(this.e.set(0, yaw, bank, "YXZ"));
      this.m.compose(this.p, this.q, this.s);
      this.body.setMatrixAt(i, this.m);
      this.positions[i].copy(this.p);
      for (const [im, sgn] of [[this.wingL, 1], [this.wingR, -1]] as [THREE.InstancedMesh, number][]) {
        this.q.setFromEuler(this.e.set(0, yaw, bank + sgn * flap, "YXZ"));
        this.m.compose(this.p, this.q, this.s);
        im.setMatrixAt(i, this.m);
      }
    }
    this.body.instanceMatrix.needsUpdate = this.wingL.instanceMatrix.needsUpdate = this.wingR.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- street cats
// Badem's body and animations in other coats painted at build time (pipeline/badem-model.ts: sarman, tekir,
// black-and-white, calico, all black, white with grey), varied in size and build. Most keep to their spot;
// a few stroll up and down their stretch.
const COATS = ["sarman", "tekir", "tuxedo", "calico", "kara", "ak"];
const POSES = ["sleep", "sit", "idle", "eat", "idle_alt"];

interface StreetCat {
  asleep?: boolean;
  root: THREE.Object3D; mixer: THREE.AnimationMixer; belly: boolean; pose: THREE.AnimationAction; call: THREE.AnimationAction | null; pitch: number;
  // a stroller: where along its path it is, which way, how far it goes, and how long it rests at either end
  walk?: { path: Path; s: number; s0: number; s1: number; dir: 1 | -1; side: number; rest: number; action: THREE.AnimationAction; idle: THREE.AnimationAction };
}

export class StreetCats {
  readonly group = new THREE.Group();
  readonly cats: StreetCat[] = [];
  private p = new THREE.Vector3();
  private d = new THREE.Vector3();

  static async create(url: string, coatUrl: (id: string) => string, spots: { path: Path; s: number }[], count: number): Promise<StreetCats> {
    const gltf = await new GLTFLoader().loadAsync(url);
    const loader = new THREE.TextureLoader();
    const coats = await Promise.all(COATS.map((id) => loader.loadAsync(coatUrl(id)).then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t; }).catch(() => null)));
    return new StreetCats(gltf, coats, spots, count);
  }

  private constructor(gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] }, coats: (THREE.Texture | null)[], spots: { path: Path; s: number }[], count: number) {
    const r = rnd(1966);
    let base: THREE.MeshStandardMaterial | null = null;
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !base) base = ((o as THREE.Mesh).material as THREE.MeshStandardMaterial); });
    const mats = coats.filter(Boolean).map((t) => { const m = base!.clone(); m.map = t; m.color.set(1, 1, 1); return m; });
    if (!mats.length) mats.push(base!.clone()); // (no coats: Badem's own, better than none)
    const clip = (name: string) => gltf.animations.find((a) => a.name === name) ?? gltf.animations[0];
    const p = new THREE.Vector3(), d = new THREE.Vector3();
    for (let i = 0; i < Math.min(count, spots.length); i++) {
      const spot = spots[i];
      const root = skeletonClone(gltf.scene);
      const mat = mats[i % mats.length]; // (round the coats in turn: every kind about as often)
      root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = mat; m.castShadow = true; m.frustumCulled = false; } });
      // a little bigger or smaller than Badem, stockier or slighter
      const size = 0.74 + r() * 0.2, stock = 0.9 + r() * 0.24;
      root.scale.set(size * stock, size * (0.96 + r() * 0.08), size);
      const mixer = new THREE.AnimationMixer(root);
      const callClip = gltf.animations.find((a) => a.name === "call");
      const call = callClip ? mixer.clipAction(callClip) : null;
      if (call) { call.setLoop(THREE.LoopOnce, 1); call.clampWhenFinished = false; }
      const strolls = r() < 0.25 && spot.path.length > 30;
      if (strolls) {
        // up and down a stretch of the footway, by its edge
        const len = 12 + r() * 20, s0 = Math.max(1, spot.s - len / 2), s1 = Math.min(spot.path.length - 1, s0 + len);
        const walk = mixer.clipAction(clip("walk")), idle = mixer.clipAction(clip(r() < 0.5 ? "sit" : "idle"));
        walk.play();
        const c: StreetCat = { root, mixer, belly: false, pose: walk, call, pitch: 0.8 + r() * 0.5, walk: { path: spot.path, s: s0 + r() * (s1 - s0), s0, s1, dir: r() < 0.5 ? 1 : -1, side: (r() < 0.5 ? -1 : 1) * (0.8 + r() * 0.6), rest: 0, action: walk, idle } };
        mixer.addEventListener("finished", (e) => { if (e.action === call) (c.walk!.rest > 0 ? c.walk!.idle : walk).reset().fadeIn(0.3).play(); });
        this.group.add(root);
        this.cats.push(c);
        continue;
      }
      spot.path.sample(spot.s, p, d);
      const side = (r() < 0.5 ? -1 : 1) * (1.5 + r() * 1.5);
      root.position.set(p.x - d.z * side, p.y, p.z + d.x * side);
      root.rotation.y = r() * Math.PI * 2;
      const pose = POSES[Math.floor(r() * POSES.length)];
      const action = mixer.clipAction(clip(pose));
      action.play();
      mixer.setTime(r() * clip(pose).duration);
      mixer.addEventListener("finished", (e) => { if (e.action === call) { action.reset().fadeIn(0.3).play(); } });
      const belly = pose === "sleep" && r() < 0.4;
      if (belly) { root.rotation.z = Math.PI; root.position.y += 0.22; }
      this.group.add(root);
      this.cats.push({ root, mixer, belly, asleep: pose === "sleep", pose: action, call, pitch: 0.8 + r() * 0.5 });
    }
  }

  /** A cat answers Badem: looks up, meows back. */
  greet(c: StreetCat) {
    audio.meow(c.root.position, c.pitch, 0.3);
    if (c.call && !c.belly) { (c.walk ? (c.walk.rest > 0 ? c.walk.idle : c.walk.action) : c.pose).fadeOut(0.2); c.call.reset().fadeIn(0.2).play(); }
  }

  update(dt: number, camera: THREE.Vector3, badem: THREE.Vector3 | null = null) {
    for (const c of this.cats) {
      const w = c.walk;
      if (w) {
        // stroll at a cat's pace; at either end sit a while, then turn back
        if (w.rest > 0) {
          w.rest -= dt;
          if (w.rest <= 0) { w.dir = (w.dir * -1) as 1 | -1; w.idle.fadeOut(0.3); w.action.reset().fadeIn(0.3).play(); }
        } else {
          w.s += w.dir * 0.42 * dt;
          if (w.s > w.s1 || w.s < w.s0) { w.s = Math.min(Math.max(w.s, w.s0), w.s1); w.rest = 4 + Math.random() * 12; w.action.fadeOut(0.3); w.idle.reset().fadeIn(0.3).play(); }
        }
        w.path.sample(w.s, this.p, this.d);
        c.root.position.set(this.p.x - this.d.z * w.side, this.p.y, this.p.z + this.d.x * w.side);
      }
      const p = c.root.position;
      const d2 = p.distanceToSquared(camera);
      c.root.visible = d2 < 160**2;
      if (d2 >= 70**2) continue;
      if (!c.asleep && badem && p.distanceToSquared(badem) < 3.1**2 && Math.abs(badem.y-p.y) < 0.9) {
        const dx = badem.x-p.x, dz = badem.z-p.z;
        if (w && w.rest <= 0 && dx*dx + dz*dz < 1.5**2 && (dx*this.d.x + dz*this.d.z)*w.dir > 0) {
          w.rest = 2;
          w.action.fadeOut(0.3);
          w.idle.reset().fadeIn(0.3).play();
        }
        if (!w || w.rest > 0) {
          const delta = Math.atan2(dx, dz) - c.root.rotation.y;
          c.root.rotation.y += THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -2*dt, 2*dt);
        }
      }
      if (w && w.rest <= 0) c.root.rotation.y = Math.atan2(this.d.x * w.dir, this.d.z * w.dir);
      c.mixer.update(dt);
    }
  }
}

export type { HotspotData };

/**
 * Swans (and a few mallards) on a pond: white bodies with an S of a neck and an orange bill, gliding
 * slowly between spots on the water, turning gently, keeping clear of each other and of Badem.
 */
export class Swans {
  readonly group = new THREE.Group();
  private birds: { pond: number; pos: THREE.Vector3; to: THREE.Vector3; yaw: number; speed: number; duck: boolean; t: number }[] = [];
  private mesh: THREE.InstancedMesh;
  private ducks: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s1 = new THREE.Vector3(1, 1, 1);

  constructor(private ponds: { ring: [number, number][]; y: number }[], material: THREE.Material) {
    const r = rnd(4711);
    const inside = (ring: [number, number][], x: number, z: number) => {
      let c = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, zi] = ring[i], [xj, zj] = ring[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
      }
      return c;
    };
    this.spot = (k: number) => {
      const { ring, y } = this.ponds[k];
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let t = 0; t < 30; t++) {
        const x = x0 + (x1 - x0) * Math.random(), z = z0 + (z1 - z0) * Math.random();
        // keep a body length from the edge
        if (inside(ring, x, z) && [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].every(([dx, dz]) => inside(ring, x + dx, z + dz))) return new THREE.Vector3(x, y, z);
      }
      return null;
    };
    ponds.forEach((_, k) => {
      for (let i = 0; i < 9; i++) {
        const p = this.spot(k);
        if (!p) continue;
        const duck = i >= 5;
        this.birds.push({ pond: k, pos: p, to: p.clone(), yaw: r() * 6.3, speed: duck ? 0.35 : 0.25, duck, t: r() * 8 });
      }
    });
    const swans = this.birds.filter((b) => !b.duck).length, ducks = this.birds.length - swans;
    this.mesh = new THREE.InstancedMesh(swanGeometry(), material, Math.max(1, swans));
    this.ducks = new THREE.InstancedMesh(duckGeometry(), material, Math.max(1, ducks));
    this.mesh.count = swans; this.ducks.count = ducks;
    for (const im of [this.mesh, this.ducks]) { im.frustumCulled = false; im.castShadow = true; this.group.add(im); }
  }
  private spot: (k: number) => THREE.Vector3 | null;

  update(dt: number, t: number, badem: THREE.Vector3 | null) {
    let si = 0, di = 0;
    for (const b of this.birds) {
      b.t -= dt;
      const away = badem && b.pos.distanceTo(badem) < 3.5;
      if (b.t < 0 || b.pos.distanceTo(b.to) < 0.4) { const p = this.spot(b.pond); if (p) b.to.copy(p); b.t = 6 + Math.random() * 10; }
      const dx = b.to.x - b.pos.x, dz = b.to.z - b.pos.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz), turn = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
      b.yaw += turn * Math.min(1, dt * 0.8);
      const v = (away ? 3 : 1) * b.speed * Math.min(1, d) * Math.max(0, Math.cos(turn));
      b.pos.x += Math.sin(b.yaw) * v * dt; b.pos.z += Math.cos(b.yaw) * v * dt;
      const bob = Math.sin(t * 1.4 + b.t) * 0.02;
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.yaw);
      this.m.compose(new THREE.Vector3(b.pos.x, b.pos.y + bob, b.pos.z), this.q, this.s1);
      if (b.duck) this.ducks.setMatrixAt(di++, this.m); else this.mesh.setMatrixAt(si++, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = this.ducks.instanceMatrix.needsUpdate = true;
  }
}

function swanGeometry(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const white = new THREE.Color("#f6f4ee"), bill = new THREE.Color("#e07a1f"), black = new THREE.Color("#1b1b1b");
  const part = (geo: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color) => {
    geo.applyMatrix4(m);
    const n = geo.getAttribute("position").count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.push(geo.index ? geo.toNonIndexed() : geo);
  };
  const M = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(sx, sy, sz));
  part(new THREE.SphereGeometry(1, 10, 6), M(0, 0.12, -0.05, 0.28, 0.17, 0.5), white);         // body
  part(new THREE.ConeGeometry(0.2, 0.35, 6), M(0, 0.2, -0.55, 1, 1, 0.6, -1.9), white);         // tail
  part(new THREE.CylinderGeometry(0.06, 0.085, 0.47, 6), M(0, 0.42, 0.33, 1, 1, 1, 0.25), white); // neck
  part(new THREE.SphereGeometry(0.075, 8, 6), M(0, 0.64, 0.38), white);                          // head
  part(new THREE.ConeGeometry(0.03, 0.12, 6), M(0, 0.62, 0.48, 1, 1, 1, 1.75), bill);           // bill
  part(new THREE.SphereGeometry(0.028, 6, 4), M(0, 0.63, 0.43), black);                         // the black knob
  return mergeColored(g);
}

function duckGeometry(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const brown = new THREE.Color("#8a6f52"), green = new THREE.Color("#2f6b3f"), bill = new THREE.Color("#e2b23a");
  const part = (geo: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color) => {
    geo.applyMatrix4(m);
    const n = geo.getAttribute("position").count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.push(geo.index ? geo.toNonIndexed() : geo);
  };
  const M = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(sx, sy, sz));
  part(new THREE.SphereGeometry(1, 8, 6), M(0, 0.07, 0, 0.13, 0.09, 0.24), brown);
  part(new THREE.SphereGeometry(0.075, 8, 6), M(0, 0.2, 0.17), green);
  part(new THREE.ConeGeometry(0.025, 0.08, 5), M(0, 0.19, 0.25, 1, 1, 1, 1.6), bill);
  return mergeColored(g);
}

function mergeColored(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const p of parts) n += p.getAttribute("position").count;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) { pos.set(p.getAttribute("position").array as Float32Array, o * 3); col.set(p.getAttribute("color").array as Float32Array, o * 3); o += p.getAttribute("position").count; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
