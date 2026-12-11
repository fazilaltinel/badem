// Birds on the ground: pigeons on the square before Yeni Cami and in the Hippodrome, gulls resting on the
// Galata Bridge railings. They peck and shuffle until Badem runs at them, then burst up, circle a while
// and come back down.
import * as THREE from "three";
import { audio } from "../audio/audio";

interface Bird { home: THREE.Vector3; pos: THREE.Vector3; vel: THREE.Vector3; yaw: number; air: number; phase: number }

function birdGeometry(body: [number, number, number], neck: [number, number, number], head: number): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, [number, number, number]][] = [
    [new THREE.SphereGeometry(1, 8, 6).scale(0.09, 0.08, 0.15).translate(0, 0.11, 0), body],
    [new THREE.SphereGeometry(head, 8, 6).translate(0, 0.2, 0.11), neck],
    [new THREE.ConeGeometry(0.012, 0.04, 4).rotateX(Math.PI / 2).translate(0, 0.2, 0.17), [0.25, 0.2, 0.2]],
  ];
  const pos: number[] = [], col: number[] = [];
  for (const [g, c] of parts) {
    const a = g.toNonIndexed().getAttribute("position");
    for (let i = 0; i < a.count; i++) { pos.push(a.getX(i), a.getY(i), a.getZ(i)); col.push(...c); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}
function wingGeometry(side: number, color: [number, number, number]): THREE.BufferGeometry {
  const s = side;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.13, 0.06, s * 0.22, 0.13, -0.02, 0, 0.13, -0.08], 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute([...color, ...color, ...color], 3));
  g.computeVertexNormals();
  return g;
}

export class GroundFlock {
  readonly group = new THREE.Group();
  private birds: Bird[] = [];
  private body: THREE.InstancedMesh;
  private wings: THREE.InstancedMesh[];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private one = new THREE.Vector3(1, 1, 1);
  private sc = new THREE.Vector3();
  onScatter: () => void = () => {};

  constructor(spots: THREE.Vector3[], kind: "pigeon" | "gull") {
    const pigeon = kind === "pigeon";
    const size = pigeon ? 1 : 1.5;
    for (const p of spots) this.birds.push({ home: p.clone(), pos: p.clone(), vel: new THREE.Vector3(), yaw: Math.random() * 6.3, air: 0, phase: Math.random() * 10 });
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const bodyCol: [number, number, number] = pigeon ? [0.52, 0.55, 0.6] : [0.96, 0.96, 0.95];
    const neckCol: [number, number, number] = pigeon ? [0.38, 0.47, 0.45] : [0.98, 0.98, 0.97];
    const wingCol: [number, number, number] = pigeon ? [0.6, 0.62, 0.67] : [0.74, 0.77, 0.8];
    this.body = new THREE.InstancedMesh(birdGeometry(bodyCol, neckCol, pigeon ? 0.05 : 0.055), mat, spots.length);
    this.wings = [1, -1].map((s) => new THREE.InstancedMesh(wingGeometry(s, wingCol), mat, spots.length));
    for (const im of [this.body, ...this.wings]) { im.frustumCulled = false; this.group.add(im); }
    this.sc.setScalar(size);
  }

  update(dt: number, t: number, badem: THREE.Vector3 | null, bademSpeed: number) {
    let scattered = false;
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      if (b.air <= 0 && badem && bademSpeed > 1.2 && b.pos.distanceTo(badem) < 4.5) {
        // off they go: up and away from her
        const away = b.pos.clone().sub(badem).setY(0).normalize();
        b.vel.set(away.x * (2 + Math.random() * 2), 4 + Math.random() * 3, away.z * (2 + Math.random() * 2));
        b.air = 7 + Math.random() * 6;
        scattered = true;
      }
      let flap = 0;
      if (b.air > 0) {
        b.air -= dt;
        if (b.air > 3) {
          // climb and circle
          b.vel.y += (1.5 - b.vel.y) * dt * 0.8;
          const c = new THREE.Vector3(-b.vel.z, 0, b.vel.x).multiplyScalar(0.6 * dt);
          b.vel.add(c);
        } else {
          // glide back home and land
          const to = b.home.clone().sub(b.pos);
          b.vel.lerp(to.multiplyScalar(1 / Math.max(b.air, 0.4)), Math.min(1, dt * 3));
        }
        b.pos.addScaledVector(b.vel, dt);
        if (b.air <= 0) { b.pos.copy(b.home); b.vel.set(0, 0, 0); }
        b.yaw = Math.atan2(b.vel.x, b.vel.z);
        flap = Math.sin(t * 22 + b.phase) * 0.9;
      } else {
        // pecking and the odd little shuffle
        if (Math.sin(t * 0.7 + b.phase * 3) > 0.97) b.yaw += dt * 2;
      }
      const peck = b.air > 0 ? 0 : Math.max(0, Math.sin(t * 3 + b.phase * 2)) * 0.5;
      this.q.setFromEuler(this.e.set(peck, b.yaw, 0, "YXZ"));
      this.m.compose(b.pos, this.q, this.sc);
      this.body.setMatrixAt(i, this.m);
      this.wings.forEach((w, k) => {
        this.q.setFromEuler(this.e.set(peck, b.yaw, (k ? -1 : 1) * (b.air > 0 ? flap : -0.15), "YXZ"));
        this.m.compose(b.pos, this.q, this.sc);
        w.setMatrixAt(i, this.m);
      });
    }
    this.body.instanceMatrix.needsUpdate = true;
    for (const w of this.wings) w.instanceMatrix.needsUpdate = true;
    if (scattered) {
      audio.play("wings", badem);
      this.onScatter();
    }
    void this.one;
  }
}
