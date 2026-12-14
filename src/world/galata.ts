// Galata Tower. +z faces the south entrance. Heights follow the tower's two
// projecting galleries and lead cone, scaled together to the mapped height.
import * as THREE from "three";
import { Builder, type V3 } from "./geom";
import { place, type Level } from "./shapes";
import { IRON, LEAD_DARK } from "./styles";
import { PATTERN } from "../engine/facade";

export function galata(b: Builder, cx: number, cz: number, y0: number, H: number, r: number, lv: Level) {
  const stone = new THREE.Color("#b3a389"), cornice = new THREE.Color("#d2c4ab"), dark = new THREE.Color("#594937");
  const glass = new THREE.Color("#243138"), brick = new THREE.Color("#955942"), marble = new THREE.Color("#ded4be");
  const n = lv === 2 ? 48 : lv ? 32 : 16, tau = Math.PI * 2;
  const Y = (h: number) => y0 + h * H / 67;
  const ring = (lo: number, hi: number, a: number, c: number, col: THREE.Color) => {
    const g = new THREE.CylinderGeometry(c, a, Y(hi) - Y(lo), n);
    b.add(g, place(cx, (Y(lo) + Y(hi)) / 2, cz, 1, 1, 1), col);
    g.dispose();
  };
  const pt = (a: number, d: number, y: number, u = 0): V3 =>
    [cx + d * Math.sin(a) + u * Math.cos(a), Y(y), cz + d * Math.cos(a) - u * Math.sin(a)];
  const box = (a: number, d: number, u: number, y: number, w: number, h: number, depth: number, col: THREE.Color) => {
    const [x, yy, z] = pt(a, d, y, u);
    b.box(x, yy, z, Math.cos(a), -Math.sin(a), w / 2, h * H / 134, depth / 2, col);
  };
  // Unwrap the courses continuously around the perimeter.
  for (let i = 0; i < n; i++) {
    const [ax,,az] = pt(i * tau / n, r, 0), [bx,,bz] = pt((i + 1) * tau / n, r, 0);
    b.wallQuad(ax, az, bx, bz, y0 - 1, Y(37), stone, y0, H, [PATTERN.masonry, 0, 0, 0], i * Math.hypot(bx - ax, bz - az));
  }
  ring(36.5, 37, r, r + 0.46, dark);
  ring(37, 37.42, r + 0.46, r + 0.46, cornice);
  ring(37.42, 42, r, r, stone);
  ring(42, 42.65, r, r + 1.04, dark);
  ring(42.65, 43, r + 1.04, r + 1.04, cornice);
  ring(43, 47.35, r - 0.65, r - 0.65, cornice);
  ring(47.35, 47.8, r - 0.65, r + 0.16, dark);
  ring(47.8, 48.1, r + 0.16, r + 0.16, marble);
  ring(48.1, 64.8, r + 0.16, 0.13, LEAD_DARK);
  ring(64.8, 67, 0.13, 0.04, IRON);
  if (!lv) return;
  const arch = (a: number, d: number, y: number, w: number, h: number, frame: THREE.Color) => {
    // Faces share their spring line. The outer arch is a band of voussoirs.
    const face = (x: number, v: number) => pt(a, d + 0.026, y + v, x);
    const radius = w / 2, trim = 0.165;
    b.quad(face(-radius, 0), face(radius, 0), face(radius, h), face(-radius, h), glass);
    const arc = (j: number, R: number) => face(Math.cos(j * Math.PI / 8) * R, h + Math.sin(j * Math.PI / 8) * R);
    for (let j = 0; j < 8; j++) {
      b.tri(face(0, h), arc(j, radius), arc(j + 1, radius), glass);
      b.quad(arc(j, radius), arc(j, radius + trim), arc(j + 1, radius + trim), arc(j + 1, radius), j % 2 ? frame : frame.clone().multiplyScalar(0.8));
    }
    box(a, d, 0, y - 0.095, w + 0.48, 0.19, 0.35, cornice);
    for (const s of [-1, 1]) box(a, d, s * (radius + trim / 2), y + h / 2, trim, h, 0.22, frame);
    if (w > 1) {
      box(a, d + 0.065, 0, y + h / 2, 0.064, h, 0.064, frame);
      box(a, d + 0.065, 0, y + h, w, 0.072, 0.064, frame);
    }
  };
  for (let i = 0; i < 16; i++) {
    const a = tau * i / 16;
    arch(a, r, 38.15, 1.53, 2.32, cornice);
    arch(a, r - 0.65, 43.2, 1.4, 2.65, dark);
  }
  for (let i = 0; i < 48; i++) {
    const a = tau * i / 48;
    box(a, r + 0.41, 0, 42.02, 0.39, 0.87, 1.12, stone);
    box(a, r + 0.94, 0, 43.54, 0.053, 1.08, 0.053, IRON);
    for (const y of [43.25, 44.08]) box(a + tau / 96, r + 0.92, 0, y, (r + 1) * tau / 48, 0.06, 0.06, IRON);
  }
  for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) {
    arch((i + (j % 2) * 0.5) * tau / 6, r, 7.8 + j * 6.25, j >= 3 ? 1.12 : 0.76, 1.47, brick);
  }
  // Paired flights to the raised marble portal.
  box(0, r + 0.82, 0, 0.48, 3.85, 2.7, 2.24, stone);
  box(0, r + 0.82, 0, 1.91, 4.02, 0.16, 2.34, marble);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const h = 1.83 - 0.173 * i;
      box(0, r + 0.82, s * (2.17 + 0.32 * i), h - 0.08, 0.32, 0.16, 2.24, marble);
      box(0, r + 0.82, s * (2.17 + 0.32 * i), (h - 0.96) / 2, 0.32, h + 0.64, 2.2, stone);
    }
    box(0, r, s * 1.37, 3.92, 0.39, 3.86, 0.68, marble);
    box(0, r + 0.08, s * 0.58, 3.76, 1.14, 3.54, 0.18, dark);
    for (let i = 0; i < 3; i++) box(0, r + 0.182, s * 0.58, 2.62 + i * 1.14, 0.85, 0.92, 0.05, IRON);
  }
  box(0, r, 0, 5.93, 3.25, 0.74, 0.6, marble);
  box(0, r, 0, 6.43, 3.66, 0.26, 0.92, cornice);
}
