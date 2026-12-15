import * as THREE from "three";
import type { Builder } from "./geom";
import type { RoadProfile } from "./ground";

// A seat can be clear at its centre while one end sticks across a junction.
export function pathClearance(paths: Pick<RoadProfile, "hw" | "pts">[], trees: [number, number][]) {
  const segments = paths.flatMap(p => p.pts.slice(1).map(([x, z], i) => {
    const [a, b] = p.pts[i], dx = x - a, dz = z - b;
    return { a, b, dx, dz, length2: dx * dx + dz * dz || 1, r: p.hw + 0.34 };
  }));
  function open(x: number, z: number) {
    for (const [a, b] of trees) if ((x - a) ** 2 + (z - b) ** 2 < 0.85 ** 2) return false;
    for (const { a, b, dx, dz, length2, r } of segments) {
      const u = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / length2));
      if ((x - a - u * dx) ** 2 + (z - b - u * dz) ** 2 < r * r) return false;
    }
    return true;
  }
  return (x: number, z: number, dx: number, dz: number, half: number) =>
    open(x, z) && (!half || (open(x + dx * half, z + dz * half) && open(x - dx * half, z - dz * half)));
}

/** Slats in a cast-iron frame. Collision stays a single flat seat for Badem's paws. */
export function bench(b: Builder, x: number, y: number, z: number, fx: number, fz: number, width: number, wood: THREE.Color, iron: THREE.Color) {
  const slat = (u: number, h: number, v: number, w: number, t: number, d: number, paint: THREE.Color) =>
    b.box(x + fz * u + fx * v, y + h, z - fx * u + fz * v, fz, -fx, w, t, d, paint);
  const dark = wood.clone().multiplyScalar(0.83);
  for (let i = 0; i < 4; i++) slat(0, 0.45, i * 0.112 - 0.168, width, 0.027, 0.049, i % 2 ? wood : dark);
  for (let i = 0; i < 3; i++) slat(0, 0.612 + i * 0.111, -0.18 - i * 0.019, width, 0.048, 0.022, i % 2 ? dark : wood);
  for (const s of [-1, 1]) {
    const u = s * (width - 0.121);
    slat(u, 0.398, 0, 0.036, 0.031, 0.231, iron);
    slat(u, 0.43, -0.241, 0.03, 0.43, 0.028, iron);
    slat(u, 0.31, 0.157, 0.032, 0.31, 0.034, iron);
    slat(u, 0.615, -0.021, 0.038, 0.021, 0.219, iron);
  }
}
