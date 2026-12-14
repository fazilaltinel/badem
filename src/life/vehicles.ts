// Dimensions follow the decks that Badem can land on. Local +z is the front.
import * as THREE from "three";
import { painted } from "../world/instances";
import { Builder, type V3 } from "../world/geom";
import { CYL, place } from "../world/shapes";

const C = (hex: string) => new THREE.Color(hex);
const paint = C("#ffffff"), rubber = C("#222327"), trim = C("#3a4248"), alloy = C("#a9b0ad");
const glass = C("#354954"), lamp = C("#fff0c6"), tail = C("#b52924");
const steel = C("#728189");

function wheels(b: Builder, width: number, axle: number, r: number) {
  for (const s of [-1, 1]) for (const z of [-axle, axle]) {
    // Rotate the axle onto x, keeping the wheel circular.
    b.add(CYL[2], place(s * (width - 0.078), r, z, r, 0.22, r, Math.PI / 2, Math.PI / 2), rubber);
    b.add(CYL[1], place(s * (width + 0.036), r, z, r * 0.61, 0.02, r * 0.61, Math.PI / 2, Math.PI / 2), alloy);
    b.add(CYL[0], place(s * (width + 0.052), r, z, r * 0.29, 0.016, r * 0.29, Math.PI / 2, Math.PI / 2), trim);
  }
}

export function carGeometry(hatch = false, taxi = false) {
  const b = new Builder({ wall: false, pat: false });
  let last: V3[] = [];
  function ring(y: number, w: number, rear: number, front: number, bevel: number, col: THREE.Color) {
    const points: V3[] = [
      [-w + bevel, y, front], [w - bevel, y, front], [w, y, front - bevel], [w, y, rear + bevel],
      [w - bevel, y, rear], [-w + bevel, y, rear], [-w, y, rear + bevel], [-w, y, front - bevel],
    ];
    for (let i = 0; i < last.length; i++) {
      const j = (i + 1) % last.length;
      b.quad(last[i], last[j], points[j], points[i], col);
    }
    last = points;
  }
  ring(0.24, 0.8, -2.01, 2, 0.18, rubber);
  ring(0.34, 0.873, -2.14, 2.14, 0.16, trim);
  ring(0.69, 0.88, -2.15, 2.15, 0.19, paint);
  ring(0.79, 0.858, -2.1, 2.04, 0.19, paint);
  ring(0.89, 0.829, hatch ? -1.96 : -1.57, 1.18, 0.12, paint);
  ring(0.93, 0.815, hatch ? -1.92 : -1.5, 1.12, 0.12, trim);
  const rear = hatch ? -1.61 : -1.08;
  ring(1.31, 0.701, rear, 0.53, 0.1, glass);
  ring(1.37, 0.673, rear + 0.072, 0.46, 0.12, paint);
  for (let i = 2; i < last.length; i++) b.tri(last[0], last[i - 1], last[i], paint);
  for (const s of [-1, 1]) {
    b.box(s * 0.576, 0.657, 2.14, 1, 0, 0.164, 0.064, 0.022, lamp);
    b.box(s * 0.562, 0.674, -2.147, 1, 0, 0.179, 0.071, 0.018, tail);
    b.box(s * 0.881, 0.922, 0.83, 1, 0, 0.105, 0.046, 0.067, paint);
    for (const z of [-1.08, 0.025]) b.box(s * 0.865, 0.757, z, 1, 0, 0.012, 0.019, 0.084, trim);
    for (const z of [-0.24, ...(hatch ? [-1.15] : [])]) {
      const p = (side: number, y: number): V3 => [s * (y === 0.93 ? 0.819 : 0.705), y, z + side * 0.047];
      b.quad(p(s, 0.93), p(-s, 0.93), p(-s, 1.31), p(s, 1.31), rubber);
    }
  }
  b.box(0, 0.564, 2.15, 1, 0, 0.357, 0.104, 0.016, rubber);
  b.box(0, 0.385, 2.151, 1, 0, 0.618, 0.031, 0.014, trim);
  b.box(0, 0.56, -2.155, 1, 0, 0.207, 0.056, 0.012, alloy);
  if (taxi) {
    b.box(0, 1.394, -0.28, 1, 0, 0.274, 0.024, 0.099, trim);
    b.box(0, 1.457, -0.28, 1, 0, 0.231, 0.059, 0.078, C("#ffca42"));
  }
  const wheelStart = b.pos.length / 3;
  wheels(b, 0.88, 1.35, 0.32);
  const g = b.build();
  g.userData.wheelStart = wheelStart;
  return g;
}

export function busGeometry() {
  const b = new Builder({ wall: false, pat: false });
  b.box(0, 1.65, 0, 1, 0, 1.25, 1.35, 6, paint, alloy);
  b.box(0, 2.03, 0, 1, 0, 1.262, 0.599, 5.92, glass);
  b.box(0, 2.047, 6, 1, 0, 1.196, 0.826, 0.028, glass);
  b.box(0, 2.118, -6, 1, 0, 1.114, 0.535, 0.025, glass);
  b.box(0, 3.08, -1.2, 1, 0, 0.961, 0.08, 1.86, alloy);
  b.box(0, 2.74, 6.03, 1, 0, 1.14, 0.13, 0.015, rubber);
  for (const s of [-1, 1]) {
    for (let z = -5.5; z < 6; z += 1.42) b.box(s * 1.266, 2.03, z, 1, 0, 0.012, 0.6, 0.045, rubber);
    b.box(s * 1.26, 1.339, 0, 1, 0, 0.01, 0.065, 5.94, lamp);
    b.box(s * 0.918, 0.777, 6.02, 1, 0, 0.219, 0.088, 0.016, lamp);
    b.box(s * 1.086, 0.89, -6.02, 1, 0, 0.092, 0.269, 0.016, tail);
  }
  for (const z of [-2.07, 5.12]) {
    b.box(-1.282, 1.519, z, 1, 0, 0.014, 1.139, 0.604, rubber);
    for (const s of [-1, 1]) b.box(-1.302, 1.53, z + s * 0.283, 1, 0, 0.011, 1.047, 0.236, glass);
  }
  for (let j = 0; j < 5; j++) b.box(0, 0.74 + j * 0.1, -6.012, 1, 0, 0.68, 0.024, 0.011, steel);
  const wheelStart = b.pos.length / 3;
  wheels(b, 1.25, 3.67, 0.5);
  const g = b.build();
  g.userData.wheelStart = wheelStart;
  return g;
}

export function distantVehicle(bus: boolean) {
  const b = new Builder({ wall: false, pat: false });
  const w = bus ? 1.25 : 0.88, d = bus ? 6 : 2.15, h = bus ? 1.45 : 0.9;
  b.box(0, h / 2 + 0.064, 0, 1, 0, w, h / 2, d, paint);
  b.box(0, h + (bus ? 0.77 : 0.26), -0.1, 1, 0, w * 0.91, bus ? 0.74 : 0.22, d * (bus ? 0.98 : 0.54), glass, paint);
  return b.build();
}

// One motion attribute per near instance. The wheels and brake lamps remain
// in the body batch, with no per-wheel draw calls or extra light sources.
export function movingPaint(g: THREE.BufferGeometry, capacity: number, bus: boolean) {
  const parts = new Int8Array(g.attributes.position.count);
  const col = g.attributes.color;
  for (let i = 0; i < parts.length; i++) {
    if (i >= g.userData.wheelStart) parts[i] = 1;
    else if (col.getX(i) > 0.35 && col.getY(i) < 0.05 && col.getZ(i) < 0.05) parts[i] = 2;
  }
  g.setAttribute("part", new THREE.BufferAttribute(parts, 1));
  g.setAttribute("motion", new THREE.InstancedBufferAttribute(new Float32Array(3 * capacity), 3).setUsage(THREE.DynamicDrawUsage));
  const mat = painted.clone();
  mat.customProgramCacheKey = () => bus ? "movingBus" : "movingCar";
  mat.onBeforeCompile = (shader, renderer) => {
    painted.onBeforeCompile(shader, renderer);
    shader.vertexShader = "attribute float part; attribute vec3 motion; varying float brake;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      brake = part > 1.5 ? motion.z : 0.;
      if (part == 1.) {
        vec2 hub = vec2(${bus ? "0.5" : "0.32"}, sign(position.z) * ${bus ? "3.67" : "1.35"});
        transformed.yz = hub + mat2(motion.x, motion.y, -motion.y, motion.x) * (position.yz - hub);
      }
    `);
    shader.fragmentShader = "varying float brake;\n" + shader.fragmentShader.replace("#include <emissivemap_fragment>", `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.45, 0.045, 0.012) * brake;
    `);
  };
  return mat;
}
