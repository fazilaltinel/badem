import * as THREE from "three";
import { rand, type Builder, type V3 } from "./geom";

const timber = new THREE.Color("#9a643f"), eave = new THREE.Color("#603c28");
const roof = new THREE.Color("#81462e"), opening = new THREE.Color("#261c16");

export function swanHouse(b: Builder, x: number, y: number, z: number, angle: number) {
  const dx = Math.sin(angle), dz = Math.cos(angle);
  const at = (u: number, h: number, v: number): V3 => [x + dx*u - dz*v, y + h, z + dz*u + dx*v];
  b.box(x, y + 0.08, z, dx, dz, 0.9, 0.11, 0.75, eave, timber);
  b.box(x, y + 0.58, z, dx, dz, 0.6, 0.39, 0.5, timber);
  for (const v of [-0.501, 0.501]) {
    b.tri(at(-0.6, 0.97, v), at(0.6, 0.97, v), at(0, 1.38, v), timber);
    b.quad(at(-0.22, 0.19, v), at(0.22, 0.19, v), at(0.22, 0.73, v), at(-0.22, 0.73, v), opening);
  }
  for (const u of [-0.73, 0.73]) {
    b.quad(at(0, 1.42, -0.62), at(0, 1.42, 0.62), at(u, 0.92, 0.62), at(u, 0.92, -0.62), roof);
    b.quad(at(u, 0.92, -0.62), at(u, 0.92, 0.62), at(u, 0.86, 0.62), at(u, 0.86, -0.62), eave);
  }
}

// A single translucent batch per jet. A few broken ribbons follow ballistic arcs
// with a feathered crest, so even the large fountain can be seen through.
const water = new THREE.MeshBasicMaterial({
  vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
});
export function fountain(height: number, radius: number) {
  const positions: number[] = [], colours: number[] = [];
  const vertex = (p: V3, alpha: number) => {
    positions.push(...p);
    colours.push(0.78, 0.91, 1, alpha);
  };
  const strip = (a: V3, b: V3, c: V3, d: V3, lo: number, hi: number) => {
    vertex(a, lo); vertex(b, lo); vertex(c, hi);
    vertex(a, lo); vertex(c, hi); vertex(d, hi);
  };
  const count = height > 4 ? 18 : 9;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4, dx = Math.sin(angle), dz = Math.cos(angle);
    const h = height * (0.65 + rand(i, 4) * 0.35), reach = radius * (1.8 + 4.4 * rand(i, 5));
    const at = (t: number, side: number): V3 => {
      const w = side * radius * (0.14 + t * 0.22);
      return [dx * t * reach - dz * w, 4 * h * t * (1 - t), dz * t * reach + dx * w];
    };
    const opacity = [0.67, 0.48, 0.32, 0.21, 0.12, 0.06, 0];
    for (let k = 0; k < 6; k++) {
      const t = k / 6, u = (k + 1) / 6;
      strip(at(t, -1), at(t, 1), at(u, 1), at(u, -1), opacity[k], opacity[k + 1]);
    }
    for (let j = 0; j < 3; j++) {
      const t = 0.47 + rand(i, 8 + j) * 0.51;
      vertex(at(t, -0.19), 0.76); vertex(at(t, 0.19), 0.76); vertex(at(t + 0.014, 0), 0.22);
    }
  }
  const circle = (i: number, r: number): V3 => [Math.sin(i * Math.PI / 10) * r, 0.036, Math.cos(i * Math.PI / 10) * r];
  for (let i = 0; i < 20; i++) {
    const r = radius * 4.4;
    strip(circle(i, 0.01), circle(i + 1, 0.01), circle(i + 1, r), circle(i, r), 0.8, 0);
    strip(circle(i, r), circle(i + 1, r), circle(i + 1, r * 1.12), circle(i, r * 1.12), 0.43, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 4));
  return new THREE.Mesh(g, water);
}
