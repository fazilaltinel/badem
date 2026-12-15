import * as THREE from "three";
import { Builder } from "../world/geom";
import { CYL, place } from "../world/shapes";

const iron = new THREE.Color("#344043"), rim = new THREE.Color("#858d88");
const timber = new THREE.Color("#a66a41"), band = new THREE.Color("#b53729");
const milk = new THREE.Color("#e0d9c3");

// Both forms share the upright marker. Leave timetable and advertising space unlettered.
export function stopGeometry(covered: boolean) {
  const b = new Builder();
  const x = covered ? 1.68 : 0, z = covered ? 0.46 : 0;
  b.add(CYL[0], place(x, 1.32, z, 0.043, 2.94, 0.043), iron);
  b.box(x, 2.62, z, 1, 0, 0.22, 0.24, 0.046, band);
  b.box(x, 2.57, z, 1, 0, 0.186, 0.146, 0.05, milk);
  b.box(x, 1.46, z, 1, 0, 0.146, 0.235, 0.061, rim);
  if (!covered) return b.build();

  b.box(0, 2.35, 0, 1, 0, 1.87, 0.068, 0.77, iron, rim);
  b.box(0, 2.295, 0.767, 1, 0, 1.865, 0.016, 0.013, rim);
  for (const a of [-1.72, -0.58, 0.58, 1.72]) {
    b.box(a, 1.09, -0.648, 1, 0, 0.044, 1.21, 0.062, iron);
    b.box(a, 0.09, -0.648, 1, 0, 0.09, 0.15, 0.092, rim);
    b.box(a, 2.23, -0.06, 1, 0, 0.04, 0.053, 0.64, iron);
  }
  for (const y of [0.23, 1.04, 1.12, 2.18])
    b.box(0, y, -0.65, 1, 0, 1.72, 0.019, 0.022, y > 1 && y < 2 ? milk : iron);
  b.box(-1.72, 1.23, -0.08, 1, 0, 0.062, 1.04, 0.57, iron);
  b.box(-1.72, 1.29, -0.08, 1, 0, 0.066, 0.881, 0.51, rim);
  for (const a of [-0.92, 0.92]) b.box(a, 0.175, -0.353, 1, 0, 0.047, 0.265, 0.134, iron);
  for (let i = 0; i < 4; i++) b.box(0, 0.45, -0.515 + i*0.11, 1, 0, 1.18, 0.028, 0.048, timber);
  return b.build();
}

// One transparent batch for all nearby back panels, with an open entrance.
export function stopGlass() {
  const g = new THREE.PlaneGeometry(3.42, 1.95).translate(0, 1.205, -0.65);
  const m = new THREE.MeshLambertMaterial({ color: "#90b3b7", transparent: true, opacity: 0.3,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  return { g, m };
}
