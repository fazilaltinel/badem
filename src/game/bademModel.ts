// Badem from public/models/badem.glb: Vuena's CC0 cat (rigged, 12 animation clips), repainted as Badem by
// pipeline/badem-model.ts. Same interface as the procedural Cat, so the game can use either.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { CAT_SCALE, type CatInput, type CatState } from "./cat";

// a real cat's size: hips about 17 cm up, some 48 cm nose to tail root (the model's original size is about 60 % of that)
export const MODEL_SCALE = 1.4;

/**
 * Leg sequences, as the fraction of the stride at which each paw starts its stance
 * (order: left fore, right fore, left hind, right hind), the share of the stride a paw is on the ground,
 * and how far each leg swings (radians either side). Cats walk in a lateral sequence, trot in diagonal
 * pairs and gallop with the hind pair then the fore pair.
 */
// hz: the fastest a cat cycles that gait; beyond it the stride lengthens through time in the air
// (a fast trot floats a little, a gallop is mostly flight). rock: how much the body pitches each stride.
const GAITS = {
  walk: { off: [0.25, 0.75, 0, 0.5], duty: 0.62, swing: 0.42, hz: 2.6, rock: 0.015, fold: 0.9 },
  trot: { off: [0, 0.5, 0.5, 0], duty: 0.5, swing: 0.5, hz: 3.6, rock: 0.03, fold: 1.0 },
  gallop: { off: [0.58, 0.68, 0, 0.12], duty: 0.3, swing: 0.8, hz: 3.4, rock: 0.16, fold: 1.3 },
};
const LEGS = [["FrontUpperLeg_L", "FrontLowerLeg_L"], ["FrontUpperLeg_R", "FrontLowerLeg_R"], ["BackUpperLeg_L", "BackLowerLeg_L"], ["BackUpperLeg_R", "BackLowerLeg_R"]] as const;
const X = new THREE.Vector3(1, 0, 0);
type Clip = "idle" | "idle_alt" | "walk" | "run" | "jump" | "sit" | "sleep" | "call" | "eat";

export class BademModel {
  readonly root = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<Clip, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName: Clip | null = null;
  private idleT = 0;
  private meowing = false;
  private roll = 0;
  private body: THREE.Object3D;
  // procedural paws: bones, stride phase, the current leg sequence (eased between gaits)
  private legs: { upper: THREE.Bone; lower: THREE.Bone; fore: boolean; ru: THREE.Quaternion; rl: THREE.Quaternion }[] = [];
  private legLen = 0.17;
  private phase = 0;
  private off = [...GAITS.walk.off];
  private duty = GAITS.walk.duty;
  private swing = GAITS.walk.swing;
  private hz = GAITS.walk.hz;
  private rock = GAITS.walk.rock;
  private fold = GAITS.walk.fold;
  private gaitW = 0; // 0 standing … 1 fully stepping
  private q = new THREE.Quaternion();

  private constructor(gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] }) {
    this.body = gltf.scene;
    this.body.scale.setScalar(MODEL_SCALE);
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; }
    });
    this.root.add(this.body);
    this.mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) this.actions.set(clip.name as Clip, this.mixer.clipAction(clip));
    const call = this.actions.get("call");
    if (call) { call.setLoop(THREE.LoopOnce, 1); call.clampWhenFinished = false; }
    this.mixer.addEventListener("finished", (e) => { if (e.action === call) this.meowing = false; });
    this.play("idle", 0);
    const bone = (n: string): THREE.Bone | null => gltf.scene.getObjectByName(n) as THREE.Bone | null;
    for (const [u, l] of LEGS) { const upper = bone(u), lower = bone(l); if (upper && lower) this.legs.push({ upper, lower, fore: u.startsWith("Front"), ru: upper.quaternion.clone(), rl: lower.quaternion.clone() }); }
    // leg length: hip joint height above the ground in the rest pose
    if (this.legs.length) {
      gltf.scene.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      this.legs[0].upper.getWorldPosition(p);
      this.legLen = Math.max(0.08, p.y);
    }
  }

  static async load(url: string): Promise<BademModel> {
    const gltf = await new GLTFLoader().loadAsync(url);
    return new BademModel(gltf);
  }

  private play(name: Clip, fade = 0.22): THREE.AnimationAction | undefined {
    const a = this.actions.get(name);
    if (!a) return;
    if (this.currentName !== name) {
      a.reset().setEffectiveWeight(1).play();
      if (this.current) a.crossFadeFrom(this.current, fade, false);
      this.current = a;
      this.currentName = name;
    }
    return a;
  }

  update(dt: number, inp: CatInput) {
    if (inp.meow > 0 && inp.meow < 0.05 && !this.meowing) { // a meow just started
      this.meowing = true;
      this.play("call", 0.12);
    }
    if (!this.meowing) this.pose(inp, dt);
    // belly-up when she has been asleep a while: roll onto her back
    const wantRoll = inp.state === "sleep" ? Math.PI : 0;
    this.roll += (wantRoll - this.roll) * (1 - Math.exp(-2.2 * dt));
    this.body.rotation.z = this.roll;
    this.body.rotation.x = 0; // (the gallop rocks it below)
    // rolling about the feet would sink her: lift by the height of her middle so she rolls about it instead
    this.body.position.y = (1 - Math.cos(this.roll)) * 0.13 * MODEL_SCALE;
    // (legs back to rest first: the clips set what they animate, and the steps are added on top each frame)
    for (const l of this.legs) { l.upper.quaternion.copy(l.ru); l.lower.quaternion.copy(l.rl); }
    this.mixer.update(dt);
    this.paws(dt, inp);
  }

  /**
   * Paws that step in time with the ground going by, on top of the clip (whose own leg swing is tiny):
   * each paw is planted while the body passes over it, then lifts and swings forward. The stride follows
   * how far she actually travels, so her feet do not slide; the sequence eases from walk to trot to gallop.
   */
  private paws(dt: number, inp: CatInput) {
    if (!this.legs.length) return;
    const v = inp.ground ?? inp.speed * CAT_SCALE;
    const stepping = (inp.state === "walk" || inp.state === "run") && v > 0.05;
    this.gaitW += ((stepping ? 1 : 0) - this.gaitW) * (1 - Math.exp(-10 * dt));
    if (this.gaitW < 0.01) return;
    const g = v < 0.9 ? GAITS.walk : v < 3.4 ? GAITS.trot : GAITS.gallop;
    const k = 1 - Math.exp(-5 * dt);
    for (let i = 0; i < 4; i++) {
      const d = ((g.off[i] - this.off[i] + 1.5) % 1) - 0.5; // the short way round the cycle
      this.off[i] = (this.off[i] + d * k + 1) % 1;
    }
    this.duty += (g.duty - this.duty) * k;
    this.swing += (g.swing - this.swing) * k;
    this.hz += (g.hz - this.hz) * k;
    this.rock += (g.rock - this.rock) * k;
    this.fold += (g.fold - this.fold) * k;
    // stride length: how far the body travels while a paw is down, over the stance share of the cycle;
    // faster than the gait's natural rhythm, the stride grows instead (time in the air)
    const stride = (2 * this.legLen * Math.sin(this.swing)) / this.duty;
    this.phase = (this.phase + Math.min(v / stride, this.hz) * dt) % 1;
    const w = this.gaitW;
    this.legs.forEach((leg, i) => {
      const p = (this.phase + this.off[i]) % 1;
      let swing: number, lift: number;
      if (p < this.duty) { // planted: the leg sweeps from forward to back as she passes over it
        swing = -this.swing + (2 * this.swing * p) / this.duty;
        lift = 0;
      } else { // in the air: back to the front, the lower leg folding to clear the ground
        const u = (p - this.duty) / (1 - this.duty);
        swing = this.swing - 2 * this.swing * (0.5 - 0.5 * Math.cos(Math.PI * u));
        lift = Math.sin(Math.PI * u);
      }
      // +x swings a leg back (see the rig); fore legs fold the wrist back, hind legs the hock forward
      leg.upper.quaternion.multiply(this.q.setFromAxisAngle(X, swing * w));
      leg.lower.quaternion.multiply(this.q.setFromAxisAngle(X, (leg.fore ? 1 : -1) * this.fold * lift * w));
    });
    // the body rises a little as each pair passes over its paws
    // the body: a little bob at a walk; at a gallop it bounds, rocking nose-up as the hind legs push off
    // and nose-down as the fore legs land
    const c = 2 * Math.PI * this.phase;
    const bound = this.rock / 0.16; // 0 at a walk … 1 at a gallop
    this.body.position.y += (Math.abs(Math.sin(c)) * 0.012 * (1 - bound) + (0.5 + 0.5 * Math.sin(c - 0.6)) * 0.05 * bound) * w;
    this.body.rotation.x = -Math.sin(c) * this.rock * w;
  }

  private pose(inp: CatInput, dt: number) {
    const s: CatState = inp.state;
    let a: THREE.AnimationAction | undefined;
    switch (s) {
      case "walk": a = this.play("walk"); if (a) a.timeScale = THREE.MathUtils.clamp(inp.speed / 1.3, 0.5, 1.6); break;
      case "run": a = this.play("run"); if (a) a.timeScale = THREE.MathUtils.clamp(this.hz * 0.53 * 0.8, 0.6, 1.4); break;
      case "scramble": a = this.play("run", 0.08); if (a) a.timeScale = 1.6; break;
      case "swim": a = this.play("walk"); if (a) a.timeScale = 1.7; break;
      case "crouch": // hold the wind-up of the jump clip
        a = this.play("jump", 0.15);
        if (a) { a.timeScale = 0; a.time = 0.12 + 0.12 * inp.charge; }
        break;
      case "air": // rising and falling poses from the jump clip
        a = this.play("jump", 0.1);
        if (a) { a.timeScale = 0; a.time = THREE.MathUtils.lerp(a.time, inp.velY > 0 ? 0.45 : 0.8, 1 - Math.exp(-10 * dt)); }
        break;
      case "sit": a = this.play("sit", 0.3); if (a) a.timeScale = 1; break;
      case "eat": a = this.play("eat", 0.25); if (a) a.timeScale = 1; break;
      case "loaf":
      case "sleep": a = this.play("sleep", 0.4); if (a) a.timeScale = 1; break;
      default: {
        // idle, with the occasional alternative idle
        this.idleT -= dt;
        if (this.idleT < 0) this.idleT = 5 + Math.random() * 6;
        a = this.play(this.idleT < 2.4 && this.currentName !== "walk" ? "idle_alt" : "idle", 0.3);
        if (a) a.timeScale = 1;
      }
    }
  }
}
