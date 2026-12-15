import * as THREE from "three";
import { TREE, forms } from "./flora";
import { Builder, rand, type V3 } from "./geom";
import { place } from "./shapes";

const tau = Math.PI * 2;
const bark = new THREE.Color("#73503a"), pale = new THREE.Color("#968675");
const shade = new THREE.Color("#513c31");
const tone = (n: number) => new THREE.Color(n, n, n);
const builder = () => new Builder({ wall: false, pat: false });
const limb = new THREE.CylinderGeometry(0.52, 1, 1, 4, 1, true);

function branch(b: Builder, a: V3, c: V3, radius: number, colour: THREE.Color) {
  const v = new THREE.Vector3(...c).sub(new THREE.Vector3(...a));
  const mid = new THREE.Vector3(...a).addScaledVector(v, 0.5);
  const scale = new THREE.Vector3(radius, v.length(), radius);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
  b.add(limb, new THREE.Matrix4().compose(mid, q, scale), colour);
}

// Offset rings break up the outline. Neutral facets take the instance's leaf colour.
function crown(b: Builder, centre: V3, width: number, height: number, depth: number, seed: number, light: number, sides = 5) {
  const [x, y, z] = centre;
  const top: V3 = [x + width * 0.17, y + height * 0.95, z - depth * 0.11];
  const bottom: V3 = [x - width * 0.13, y - height * 0.78, z];
  const ring = (a: number, h: number, r: number): V3[] => Array.from({ length: sides }, (_, i) => {
    const angle = a + i * tau / sides;
    const s = r * (0.87 + 0.24 * rand(seed, i + 9));
    return [x + width * Math.sin(angle) * s, y + height * (h + rand(seed, i) * 0.21), z + depth * Math.cos(angle) * s];
  });
  const lo = ring(seed, sides === 4 ? -0.1 : -0.62, 1);
  const hi = sides === 4 ? lo : ring(seed + 0.43, 0.48, 0.84);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides, l = light * (0.85 + rand(seed, i + 17) * 0.29);
    b.triOut(bottom, lo[i], lo[j], centre, tone(l * 0.52));
    if (lo !== hi) {
      b.triOut(lo[i], hi[i], lo[j], centre, tone(l * 0.79));
      b.triOut(lo[j], hi[i], hi[j], centre, tone(l * 0.95));
    }
    b.triOut(top, hi[j], hi[i], centre, tone(l * 1.19));
  }
}

export function tree(kind: number, far = false) {
  const b = builder(), [h, y, w, r] = forms[kind];
  if (!far) {
    const width = kind === TREE.plane ? 0.47 : kind === TREE.palm ? 0.22 : 0.31;
    const wood = kind === TREE.plane ? pale : bark;
    const at = (i: number, y: number, s: number): V3 =>
      [Math.cos(i * tau / 6) * s * width + y * 0.018, y, Math.sin(i * tau / 6) * s * width];
    for (let i = 0; i < 6; i++) {
      const colour = wood.clone().multiplyScalar(0.69 + 0.38 * rand(i, 7));
      b.quad(at(i, -0.32, 1), at(i, h, 0.55), at(i + 1, h, 0.55), at(i + 1, -0.32, 1), colour);
    }
  }
  if (kind === TREE.cypress || kind === TREE.pine) {
    const layers = far ? 1 : 3;
    for (let i = 0; i < layers; i++) {
      const size = w * (1 - i * 0.19), length = r * (far ? 2 : 1.12);
      const level = h + y - r + i * r * 0.44;
      b.add(new THREE.ConeGeometry(1, 1, far ? 5 : 6, 1, far),
        place(0, level + length / 2, 0, size, length, size * 0.89, i * 1.4), tone(far ? 0.87 : 0.68 + i * 0.22));
    }
  } else if (kind === TREE.palm) {
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5, c = Math.cos(a), s = Math.sin(a);
      const lift = h + 0.44 + (i % 2) * 0.53;
      for (const k of [-1, 1]) {
        const x = 1.22 * c + 0.33 * k * s, z = 1.22 * s - 0.33 * k * c;
        b.tri([0, h, 0], [x, lift - 0.18, z], [1.3 * c, lift, 1.3 * s], tone(0.88));
        b.tri([1.3 * c, lift, 1.3 * s], [x, lift - 0.18, z], [2.7 * c, lift - 1.35, 2.7 * s], tone(1));
      }
    }
  } else {
    crown(b, [0, h + y, 0], w, r, w * 0.9, 10 + kind, 1, far ? 4 : 5);
  }
  return b.build();
}

// The origin is the fork. The same small set of meshes serves both cities.
export function branches(kind: number) {
  const b = builder(), [, y, w, r] = forms[kind];
  const willow = kind === TREE.willow, pine = kind === TREE.pine;
  const wood = kind === TREE.plane ? pale : bark;
  const n = willow ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, dx = Math.sin(a), dz = Math.cos(a);
    const rise = (i + 0.5) / n;
    const reach = w * (pine ? 0.86 - rise * 0.4 : 0.65 + rand(i, 63) * 0.24);
    const lift = y + r * (willow ? -0.05 : rise * 1.17 - 0.63);
    const elbow: V3 = [dx * reach * 0.44, lift * 0.27 - 0.66, dz * reach * 0.44];
    const tip: V3 = [dx * reach, lift, dz * reach];
    branch(b, [0, -1.62 + rise * 0.84, 0], elbow, kind === TREE.plane ? 0.27 : 0.175, wood);
    branch(b, elbow, tip, 0.108, i % 2 ? wood : shade);
    const l = 0.79 + rise * 0.36;
    crown(b, tip, w * 0.53, r * (pine ? 0.22 : 0.52), w * 0.46, i + 14, l);
    if (willow) {
      // Long sprays hang below the perimeter, leaving a gap under the centre.
      const length = 1.55 + rand(i, 37) * 0.9;
      crown(b, [tip[0] * 1.23, lift - length * 0.67, tip[2] * 1.23], 0.91, length, 0.98, i + 37, 0.95);
    } else {
      const upper = !pine && i % 2 === 0, offset = upper ? 0.75 : 1.25;
      crown(b, [tip[0] * offset, lift + r * (upper ? 0.4 : 0.07), tip[2] * offset],
        w * 0.42, r * (pine ? 0.18 : 0.35), w * 0.37, i + 24, l * 1.15);
    }
  }
  return b.build();
}

export function undergrowth() {
  const b = builder();
  crown(b, [0, 0.28, 0], 0.78, 0.57, 0.68, 9, 0.92);
  crown(b, [-0.56, 0.17, 0.12], 0.55, 0.44, 0.48, 12, 1.12);
  crown(b, [0.46, 0.13, -0.42], 0.48, 0.38, 0.42, 11, 0.84);
  for (let i = 0; i < 16; i++) {
    const x = Math.cos(i * 2.4), z = Math.sin(i * 2.4);
    b.triOut([0.78 * x, -0.12, 0.78 * z], [x + z * 0.14, -0.1, z - x * 0.14],
      [1.12 * x, 0.18 + 0.22 * rand(i, 98), 1.12 * z], [0, 0, 0], tone(1.26));
  }
  return b.build();
}
