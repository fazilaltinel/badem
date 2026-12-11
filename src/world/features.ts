// Landmarks that are not buildings: the Valens Aqueduct, city walls (Byzantine sea walls, Topkapı's
// Sur-u Sultani, Galata), the Hippodrome obelisks and columns.
import * as THREE from "three";
import type { CityIndex, Terrain } from "./data";
import { Builder, rand, type V3 } from "./geom";
import { CONE4, CYL, DOME, HALF_DOME, OCT, place } from "./shapes";
import { zaferAniti } from "./monuments";

const C = (h: string) => new THREE.Color(h);
const AQUEDUCT = C("#b7a481"), AQUEDUCT_DARK = C("#9c8a6a");
const WALL = C("#b3a585"), WALL_TOP = C("#a39577"), BRICK = C("#9d6a52");
const OBELISK = { granite: C("#b88d7c"), stone: C("#a8987c"), base: C("#cfc5b0") };
const MARBLE = C("#e2dccd"), BRONZE = C("#5d5146");

type Pt = [number, number];
const pts = (p: number[]): Pt[] => { const o: Pt[] = []; for (let i = 0; i < p.length; i += 2) o.push([p[i] / 10, p[i + 1] / 10]); return o; };

/** Even samples along a polyline, every `step` metres: position, unit direction, distance. */
function walk(line: Pt[], step: number): { x: number; z: number; dx: number; dz: number; s: number }[] {
  const out: { x: number; z: number; dx: number; dz: number; s: number }[] = [];
  let acc = 0, next = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    while (next <= acc + len) {
      const t = next - acc;
      out.push({ x: ax + dx * t, z: az + dz * t, dx, dz, s: next });
      next += step;
    }
    acc += len;
  }
  return out;
}

function aqueduct(b: Builder, line: Pt[], h: number, t: Terrain) {
  const bay = 8.4, pier = 3.4, depth = 7.6, half = depth / 2;
  const s = walk(line, bay);
  if (s.length < 2) return;
  let gmin = Infinity;
  for (const p of s) gmin = Math.min(gmin, t.height(p.x, p.z));
  const topY = gmin + h; // the water channel runs level
  for (let i = 0; i < s.length - 1; i++) {
    const p = s[i], q = s[i + 1];
    const g = Math.min(t.height(p.x, p.z), t.height(q.x, q.z));
    const H = topY - g;
    if (H < 2) continue;
    const tiers = Math.max(1, Math.round(H / 13));
    const th = H / tiers;
    const nx = -p.dz, nz = p.dx;
    // piers and arch bays, tier by tier
    for (let k = 0; k < tiers; k++) {
      const y0 = g + k * th, y1 = y0 + th;
      const pw = pier * (1 - k * 0.12);
      b.box(p.x + p.dx * (pw / 2), (y0 + y1) / 2, p.z + p.dz * (pw / 2), p.dx, p.dz, pw / 2, th / 2, half * (1 - k * 0.06), k % 2 ? AQUEDUCT_DARK : AQUEDUCT);
      // the arch: a stepped spandrel over the opening
      const open = bay - pw, r = open / 2, spring = y1 - r - 0.8;
      const cx = p.x + p.dx * (pw + r), cz = p.z + p.dz * (pw + r);
      const n = 5;
      for (let j = 0; j < n; j++) {
        const a0 = Math.PI * (j / n), a1 = Math.PI * ((j + 1) / n);
        const u0 = -Math.cos(a0) * r, u1 = -Math.cos(a1) * r, v0 = Math.sin(a0) * r, v1 = Math.sin(a1) * r;
        for (const side of [1, -1]) {
          const o = half * (1 - k * 0.06) * side;
          const P = (u: number, y: number): V3 => [cx + p.dx * u + nx * o, y, cz + p.dz * u + nz * o];
          const tri = (A: V3, B2: V3, C2: V3) => b.triOut(A, B2, C2, [cx - nx * o * 3, y1, cz - nz * o * 3], AQUEDUCT);
          tri(P(u0, spring + v0), P(u1, spring + v1), P(u1, y1));
          tri(P(u0, spring + v0), P(u1, y1), P(u0, y1));
        }
        // soffit of the arch
        const a = (u: number, v: number, o: number): V3 => [cx + p.dx * u + nx * o, spring + v, cz + p.dz * u + nz * o];
        const hw = half * (1 - k * 0.06);
        b.triOut(a(u0, v0, hw), a(u1, v1, hw), a(u1, v1, -hw), [cx, spring - 10, cz], AQUEDUCT_DARK);
        b.triOut(a(u0, v0, hw), a(u1, v1, -hw), a(u0, v0, -hw), [cx, spring - 10, cz], AQUEDUCT_DARK);
      }
      // the leg of the arch down to the next pier
      void q;
    }
  }
  // the channel on top
  for (let i = 0; i < s.length - 1; i++) {
    const p = s[i], q = s[i + 1];
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
    b.box(mx, topY + 0.8, mz, p.dx, p.dz, Math.hypot(q.x - p.x, q.z - p.z) / 2 + 0.05, 0.8, half + 0.2, AQUEDUCT_DARK);
  }
}

function wall(b: Builder, line: Pt[], h: number, t: Terrain, lv: number) {
  const thick = 3.2, s = walk(line, 4);
  if (s.length < 2) return;
  for (let i = 0; i < s.length - 1; i++) {
    const p = s[i], q = s[i + 1];
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const g = Math.min(t.height(p.x, p.z), t.height(q.x, q.z));
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
    b.box(mx, g - 2 + (h + 2) / 2, mz, p.dx, p.dz, len / 2 + 0.25, (h + 2) / 2, thick / 2, i % 9 === 4 ? BRICK : WALL, WALL_TOP);
    if (lv && i % 1 === 0) { // merlons on both edges
      const nx = -p.dz, nz = p.dx;
      for (const side of [1, -1]) b.box(mx + nx * side * (thick / 2 - 0.35), g + h + 0.6, mz + nz * side * (thick / 2 - 0.35), p.dx, p.dz, 0.8, 0.6, 0.35, WALL);
    }
  }
  // towers every ~60 m
  for (const p of walk(line, 60).slice(1)) {
    const g = t.height(p.x, p.z);
    const tw = 4.6 + rand(Math.floor(p.s), 1) * 1.4;
    b.box(p.x, g - 2 + (h + 6) / 2, p.z, p.dx, p.dz, tw, (h + 6) / 2, tw, WALL, WALL_TOP);
    if (lv) for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const nx = -p.dz, nz = p.dx;
      b.box(p.x + p.dx * u * (tw - 0.5) + nx * v * (tw - 0.5), g + h + 4.6, p.z + p.dz * u * (tw - 0.5) + nz * v * (tw - 0.5), p.dx, p.dz, 0.55, 0.6, 0.55, WALL);
    }
  }
}

function obelisk(b: Builder, line: Pt[], h: number, name: string | undefined, t: Terrain) {
  let x = 0, z = 0;
  for (const [px, pz] of line) { x += px; z += pz; }
  x /= line.length; z /= line.length;
  const g = t.height(x, z);
  const egyptian = /Theodosius/.test(name ?? "");
  const baseH = egyptian ? 6 : h * 0.12, shaftH = h - baseH;
  const w = egyptian ? 1.2 : 1.7;
  b.box(x, g + baseH / 2, z, 1, 0, w * 1.9, baseH / 2, w * 1.9, OBELISK.base);
  const col = egyptian ? OBELISK.granite : OBELISK.stone;
  // tapered four-sided shaft and pyramidion
  b.add(new THREE.CylinderGeometry(w * 0.72, w, shaftH * 0.94, 4, 1), place(x, g + baseH + (shaftH * 0.94) / 2, z, 1, 1, 1, Math.PI / 4), col);
  b.add(CONE4, place(x, g + baseH + shaftH * 0.94 + shaftH * 0.03, z, w * 0.72, shaftH * 0.06, w * 0.72, Math.PI / 4), col);
}

/**
 * A statue on a stepped andesite pedestal. The equestrian one is Ulus' Victory Monument (Krippel, 1927): a
 * relief-banded pedestal, soldiers at its foot, a rider on a walking horse. A standing statue is a robed
 * figure on a plinth.
 */
function statue(b: Builder, line: Pt[], h: number, horse: boolean, t: Terrain) {
  const [x, z] = line[0];
  const g = t.height(x, z);
  const andesite = C("#8a857c"), andesiteD = C("#6f6a62"), bronze = C("#4a4436"), bronzeL = C("#5a5443"), patina = C("#55625a");
  const cap = (r: number, len: number, m: THREE.Matrix4, col: THREE.Color) => b.add(new THREE.CapsuleGeometry(r, len, 4, 10), m, col);
  const M = (px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(new THREE.Vector3(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(sx, sy, sz));
  if (!horse) {
    const ped = h * 0.45, fh = h - ped;
    b.box(x, g + 0.3, z, 1, 0, 1.6, 0.4, 1.6, andesite, andesiteD);
    b.box(x, g + 0.7 + (ped - 0.7) / 2, z, 1, 0, 1.0, (ped - 0.7) / 2, 1.0, andesite, andesiteD);
    cap(fh * 0.13, fh * 0.55, M(x, g + ped + fh * 0.4, z), bronze);
    b.add(new THREE.SphereGeometry(fh * 0.08, 10, 8), M(x, g + ped + fh * 0.86, z), bronze);
    return;
  }
  // the pedestal: two steps, the plinth with a band of reliefs, a moulded top
  const ped = h * 0.56, W = 2.6, D = 1.7;
  b.box(x, g + 0.2, z, 1, 0, W + 2.4, 0.3, D + 2.4, andesite, andesiteD);
  b.box(x, g + 0.6, z, 1, 0, W + 1.4, 0.2, D + 1.4, andesite, andesiteD);
  b.box(x, g + 0.8 + (ped - 1.4) / 2, z, 1, 0, W, (ped - 1.4) / 2, D, andesite, andesiteD);
  b.box(x, g + ped * 0.42, z, 1, 0, W + 0.04, 0.55, D + 0.04, bronzeL);                // the relief band
  b.box(x, g + ped - 0.35, z, 1, 0, W + 0.3, 0.3, D + 0.3, andesite, andesiteD);        // cornice
  // soldiers at its foot: two at the front corners, one at the back, at ease, rifles grounded
  for (const [ox, oz, ry] of [[W + 0.75, D - 0.2, Math.PI / 2], [W + 0.75, -D + 0.2, Math.PI / 2], [-W - 0.75, 0, -Math.PI / 2]]) {
    const sx = x + ox, sz = z + oz, sy = g + 0.8;
    cap(0.24, 1.1, M(sx, sy + 1.05, sz, 0, ry), patina);                                  // body and coat
    b.add(new THREE.SphereGeometry(0.17, 10, 8), M(sx, sy + 1.95, sz), patina);           // head
    b.add(new THREE.SphereGeometry(0.21, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(sx, sy + 2.0, sz, 0, 0, 0, 1, 0.55, 1), patina); // helmet
    cap(0.035, 1.25, M(sx + Math.sin(ry) * 0.12 + Math.cos(ry) * 0.32, sy + 0.95, sz + Math.cos(ry) * 0.12 - Math.sin(ry) * 0.32), patina); // rifle
  }
  // the horse, walking: head towards +x
  const s = (h - ped) / 4.4, top = g + ped;
  const hy = top + 1.75 * s;                                     // the barrel's height
  cap(0.48 * s, 1.35 * s, M(x, hy, z, 0, 0, Math.PI / 2, 1, 1, 0.92), bronze);                       // barrel
  cap(0.42 * s, 0.25 * s, M(x + 0.85 * s, hy + 0.12 * s, z), bronze);                                 // chest
  cap(0.44 * s, 0.25 * s, M(x - 0.85 * s, hy + 0.08 * s, z), bronze);                                 // hindquarters
  cap(0.25 * s, 0.75 * s, M(x + 1.3 * s, hy + 0.55 * s, z, 0, 0, -0.95), bronze);                    // neck, forward and up
  cap(0.15 * s, 0.5 * s, M(x + 1.86 * s, hy + 0.72 * s, z, 0, 0, -2.45), bronze);                    // head, carried low and forward
  for (const sd of [-1, 1]) b.add(new THREE.ConeGeometry(0.05 * s, 0.16 * s, 5), M(x + 1.78 * s, hy + 1.05 * s, z + sd * 0.07 * s), bronze); // ears
  b.box(x + 1.22 * s, hy + 0.86 * s, z, 1, 0, 0.26 * s, 0.07 * s, 0.035 * s, bronzeL);            // mane
  cap(0.08 * s, 0.6 * s, M(x - 1.35 * s, hy - 0.35 * s, z, 0, 0, 0.35), bronze);                     // tail
  // legs: a walk (one fore lifted a little)
  for (const [lx, lz, lift, lean] of [[0.8, 0.22, 0.25, -0.35], [0.8, -0.22, 0, 0.08], [-0.75, 0.24, 0, 0.12], [-0.75, -0.24, 0.05, -0.1]]) {
    const len = 1.2 * s - lift * s;
    cap(0.11 * s, len, M(x + lx * s + Math.sin(lean) * len * 0.5, hy - 0.3 * s - len / 2 - 0.12 * s + lift * s * 0.5, z + lz * s, 0, 0, lean), bronze);
  }
  // the rider: upright, cape falling behind, reins in hand
  const ry0 = hy + 0.42 * s;
  for (const sd of [-1, 1]) cap(0.1 * s, 0.55 * s, M(x + 0.12 * s, ry0 - 0.15 * s, z + sd * 0.34 * s, 0, 0, 0.5), bronze); // legs at the flanks
  cap(0.23 * s, 0.55 * s, M(x + 0.05 * s, ry0 + 0.55 * s, z), bronze);                               // body in uniform
  b.add(new THREE.ConeGeometry(0.42 * s, 1.0 * s, 10, 1, true), M(x - 0.12 * s, ry0 + 0.45 * s, z, 0, 0, -0.18), bronzeL); // the cape
  for (const sd of [-1, 1]) cap(0.07 * s, 0.42 * s, M(x + 0.28 * s, ry0 + 0.52 * s, z + sd * 0.2 * s, 0, 0, -0.9), bronze); // arms to the reins
  cap(0.08 * s, 0.06 * s, M(x + 0.05 * s, ry0 + 1.0 * s, z), bronze);                                // neck
  b.add(new THREE.SphereGeometry(0.15 * s, 12, 10), M(x + 0.06 * s, ry0 + 1.18 * s, z), bronze);     // head (no features)
}

// ----------------------------------------------------------------------------------------- the Blue Mosque
/**
 * Sultan Ahmed's mosque (1616): a square prayer hall under a cascade of domes (central dome 23.5 m across,
 * 43 m high; half-domes, exedrae, corner domes, four weight turrets) and a courtyard ringed by a domed
 * portico with the şadırvan. The six minarets come from OSM and are drawn with the other minarets.
 */
function blueMosque(b: Builder, p: number[], g: number) {
  const stone = C("#d8d2c4"), stoneD = C("#bdb6a7"), lead = C("#8f979c"), leadD = C("#7b8388"), glass = C("#38434c"), gold = C("#c9a24a");
  const cx = p[0] / 10, cz = p[1] / 10, ux = p[2] / 1000, uz = p[3] / 1000, s = p[4] / 10, depth = p[5] / 10, yw = p[6] / 10;
  const vx = -uz, vz = ux;
  const at = (u: number, v: number): [number, number] => [cx + ux * u + vx * v, cz + uz * u + vz * v];
  const yaw = (du: number, dv: number) => Math.atan2(ux * du + vx * dv, uz * du + vz * dv); // rotation that turns +z to (du, dv)
  const box = (u: number, v: number, y0: number, y1: number, hu: number, hv: number, col: THREE.Color, top?: THREE.Color) => {
    const [x, z] = at(u, v);
    b.box(x, (y0 + y1) / 2, z, ux, uz, hu, (y1 - y0) / 2, hv, col, top);
  };
  const dome = (u: number, v: number, y: number, r: number, rise = 0.82, col = lead) => {
    const [x, z] = at(u, v);
    b.add(DOME[2], place(x, y, z, r, r * rise, r), col);
  };
  const half = (u: number, v: number, y: number, r: number, du: number, dv: number, rise = 0.82) => {
    const [x, z] = at(u, v);
    b.add(HALF_DOME[2], place(x, y, z, r, r * rise, r, yaw(du, dv)), lead);
  };
  const alem = (u: number, v: number, y: number, k = 1) => {
    const [x, z] = at(u, v);
    b.add(CYL[0], place(x, y + 0.9 * k, z, 0.12 * k, 1.8 * k, 0.12 * k), gold);
    b.add(CYL[1], place(x, y + 2.1 * k, z, 0.3 * k, 0.12 * k, 0.3 * k), gold);
  };
  const R = 11.75;                 // the central dome's radius
  const wall = 21;                 // the hall's walls
  // ---- the prayer hall
  box(0, 0, g - 0.6, g + wall, s, s, stone, stoneD);
  box(0, 0, g + wall - 0.5, g + wall + 0.6, s + 0.35, s + 0.35, stoneD);           // cornice
  for (const k of [-1, 1]) for (const w of [0.28, 0.6]) {                         // rows of arched windows
    for (let i = -5; i <= 5; i++) {
      const t = (i / 5.6) * s;
      box(k * (s + 0.06), t, g + wall * w, g + wall * w + 2.4, 0.05, 0.7, glass);
      box(t, k * (s + 0.06), g + wall * w, g + wall * w + 2.4, 0.7, 0.05, glass);
    }
  }
  // the square under the dome, rising above the hall roof on its four arches
  box(0, 0, g + wall, g + wall + 7, R + 0.8, R + 0.8, stone, stoneD);
  // corner domes
  for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const o = (s + R) / 2 + 0.6;
    box(a * o, c * o, g + wall, g + wall + 1.6, 5.6, 5.6, stone);
    dome(a * o, c * o, g + wall + 1.6, 5.3);
    alem(a * o, c * o, g + wall + 1.6 + 5.3 * 0.82, 0.6);
  }
  // the four half-domes, and two exedrae under each
  for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    half(du * R, dv * R, g + wall + 3, R, du, dv, 0.86);
    for (const sgn of [-1, 1]) {
      const eu = du * (R + 2) + dv * sgn * 7.2, ev = dv * (R + 2) + du * sgn * 7.2;
      half(eu, ev, g + wall, 4.6, du, dv, 0.9);
    }
    box(du * (R + 6.5), dv * (R + 6.5), g + wall, g + wall + 0.9, du ? 6.2 : 10.8, dv ? 6.2 : 10.8, stoneD);
  }
  // four octagonal weight turrets at the corners of the dome's square, with little domes
  for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const [x, z] = at(a * (R + 0.6), c * (R + 0.6));
    b.add(OCT, place(x, g + wall + 7 + 2.5, z, 2.3, 5, 2.3), stone);
    b.add(DOME[2], place(x, g + wall + 12, z, 2.4, 2.4, 2.4), lead);
    alem(a * (R + 0.6), c * (R + 0.6), g + wall + 14.4, 0.5);
  }
  // the drum with its ring of windows, and the great dome
  const dy = g + wall + 7;
  { const [x, z] = at(0, 0);
    b.add(CYL[2], place(x, dy + 2.2, z, R + 0.4, 4.4, R + 0.4), stone);
    b.add(CYL[2], place(x, dy + 2.4, z, R + 0.46, 1.9, R + 0.46), glass);
    b.add(CYL[2], place(x, dy + 4.5, z, R + 0.7, 0.4, R + 0.7), stoneD);
    b.add(DOME[2], place(x, dy + 4.6, z, R + 0.3, (R + 0.3) * 0.8, R + 0.3), lead);
  }
  alem(0, 0, dy + 4.6 + (R + 0.3) * 0.8, 1.4);
  // ---- the courtyard, before the hall (towards -u): a portico of small domes round an open court
  const u0 = -s - depth, u1 = -s, wide = 6.6;
  const ph = 8.5;                                     // portico height
  box(u0 + wide / 2, 0, g - 0.6, g + ph, wide / 2, yw, stone, stoneD);                  // far side
  box(u1 - wide / 2, 0, g - 0.6, g + ph, wide / 2, yw, stone, stoneD);                  // the hall's side
  for (const k of [-1, 1]) box((u0 + u1) / 2, k * (yw - wide / 2), g - 0.6, g + ph, depth / 2, wide / 2, stone, stoneD);
  // the little domes along it
  const step = 5.4;
  const along = (ua: number, va: number, ub: number, vb: number) => {
    const len = Math.hypot(ub - ua, vb - va), n = Math.max(1, Math.round(len / step));
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; dome(ua + (ub - ua) * t, va + (vb - va) * t, g + ph, 2.4, 0.85, leadD); }
  };
  along(u0 + wide / 2, -yw + wide / 2, u0 + wide / 2, yw - wide / 2);
  along(u1 - wide / 2, -yw + wide / 2, u1 - wide / 2, yw - wide / 2);
  for (const k of [-1, 1]) along(u0 + wide, k * (yw - wide / 2), u1 - wide, k * (yw - wide / 2));
  // the arcade facing the court: pillars along the inner edge
  for (const [ua, va, ub, vb] of [[u0 + wide, -yw + wide, u0 + wide, yw - wide], [u1 - wide, -yw + wide, u1 - wide, yw - wide], [u0 + wide, -yw + wide, u1 - wide, -yw + wide], [u0 + wide, yw - wide, u1 - wide, yw - wide]]) {
    const len = Math.hypot(ub - ua, vb - va), n = Math.max(1, Math.round(len / step));
    for (let i = 0; i <= n; i++) { const t = i / n; box(ua + (ub - ua) * t, va + (vb - va) * t, g, g + ph - 1.4, 0.4, 0.4, stoneD); }
  }
  // the great gate on the far side, a tall portal under a dome
  box(u0 + wide / 2, 0, g - 0.6, g + ph + 4.5, wide / 2 + 0.6, 4.6, stone, stoneD);
  dome(u0 + wide / 2, 0, g + ph + 4.5, 3.2);
  box(u0 - 0.06, 0, g, g + ph + 1.5, 0.06, 2.2, glass);
  // the şadırvan in the middle of the court
  { const [x, z] = at((u0 + u1) / 2, 0);
    b.add(OCT, place(x, g + 0.9, z, 3.2, 1.8, 3.2), stoneD);
    b.add(OCT, place(x, g + 2.6, z, 2.4, 1.6, 2.4), stone);
    b.add(DOME[2], place(x, g + 3.4, z, 3.4, 1.6, 3.4), lead);
  }
}

// ------------------------------------------------------------------------------------- Beyazıt Mosque
/**
 * Beyazıt Mosque (1506): a stone prayer hall about 40 m square, central dome 17 m across (44 m high),
 * half-domes on the main axis, four small domes per side aisle, weight turrets, hospice wings out to the
 * two minarets (from OSM, drawn with the others), and a courtyard of 24 small domes round the şadırvan.
 */
function beyazitMosque(b: Builder, p: number[], g: number) {
  const stone = C("#d9d0bd"), stoneD = C("#bfb4a0"), lead = C("#8f979c"), leadD = C("#7b8388"), glass = C("#38434c"), gold = C("#c9a24a"), red = C("#a65a4a");
  const cx = p[0] / 10, cz = p[1] / 10, ux = p[2] / 1000, uz = p[3] / 1000, ul = p[4] / 10;
  const vx = -uz, vz = ux;
  const at = (u: number, v: number): [number, number] => [cx + ux * u + vx * v, cz + uz * u + vz * v];
  const yaw = (du: number, dv: number) => Math.atan2(ux * du + vx * dv, uz * du + vz * dv);
  const box = (u: number, v: number, y0: number, y1: number, hu: number, hv: number, col: THREE.Color, top?: THREE.Color) => {
    const [x, z] = at(u, v);
    b.box(x, (y0 + y1) / 2, z, ux, uz, hu, (y1 - y0) / 2, hv, col, top);
  };
  const dome = (u: number, v: number, y: number, r: number, rise = 0.82, col = lead) => {
    const [x, z] = at(u, v);
    b.add(DOME[2], place(x, y, z, r, r * rise, r), col);
  };
  const alem = (u: number, v: number, y: number, k = 1) => {
    const [x, z] = at(u, v);
    b.add(CYL[0], place(x, y + 0.9 * k, z, 0.12 * k, 1.8 * k, 0.12 * k), gold);
    b.add(CYL[1], place(x, y + 2.1 * k, z, 0.3 * k, 0.12 * k, 0.3 * k), gold);
  };
  const S = 20.5, wall = 20, R = 8.6;
  // ---- the hall, with two rows of arched windows
  box(0, 0, g - 0.6, g + wall, S, S, stone, stoneD);
  box(0, 0, g + wall - 0.4, g + wall + 0.5, S + 0.35, S + 0.35, stoneD);
  for (const k of [-1, 1]) for (const w of [0.25, 0.55]) for (let i = -4; i <= 4; i++) {
    const t = (i / 4.6) * S;
    box(k * (S + 0.06), t, g + wall * w, g + wall * w + 2.6, 0.05, 0.75, glass);
    box(t, k * (S + 0.06), g + wall * w, g + wall * w + 2.6, 0.75, 0.05, glass);
  }
  // the square of the dome's arches above the roof, the drum with its twenty windows, the dome
  box(0, 0, g + wall, g + wall + 6, R + 1.6, R + 1.6, stone, stoneD);
  { const [x, z] = at(0, 0), dy = g + wall + 6;
    b.add(CYL[2], place(x, dy + 2.4, z, R + 0.4, 4.8, R + 0.4), stone);
    b.add(CYL[2], place(x, dy + 2.6, z, R + 0.46, 2.0, R + 0.46), glass);
    b.add(CYL[2], place(x, dy + 4.9, z, R + 0.7, 0.4, R + 0.7), stoneD);
    b.add(DOME[2], place(x, dy + 5, z, R + 0.3, (R + 0.3) * 0.86, R + 0.3), lead);
    alem(0, 0, dy + 5 + (R + 0.3) * 0.86, 1.3);
  }
  // half-domes on the main axis, against the dome's square
  for (const du of [-1, 1]) {
    const [x, z] = at(du * (R + 1.6), 0);
    b.add(HALF_DOME[2], place(x, g + wall + 0.5, z, R + 0.4, (R + 0.4) * 0.82, R + 0.4, yaw(du, 0)), lead);
  }
  // four small domes down each side aisle
  for (const k of [-1, 1]) for (let i = 0; i < 4; i++) {
    const u = -S + (S / 4) * (2 * i + 1), v = k * (R + 1.6 + (S - R - 1.6) / 2);
    box(u, v, g + wall, g + wall + 1.2, 4.6, 4.6, stone);
    dome(u, v, g + wall + 1.2, 4.2);
    alem(u, v, g + wall + 1.2 + 4.2 * 0.82, 0.5);
  }
  // weight turrets at the corners of the dome's square
  for (const [a, c] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const [x, z] = at(a * (R + 1.6), c * (R + 1.6));
    b.add(OCT, place(x, g + wall + 6 + 2, z, 1.6, 4, 1.6), stone);
    b.add(DOME[2], place(x, g + wall + 10, z, 1.7, 1.7, 1.7), lead);
  }
  // ---- the wings to the minarets, either side of the hall's front: three domed rooms each
  for (const k of [-1, 1]) {
    box(-12.5, k * 32.5, g - 0.6, g + 12, 8, 12, stone, stoneD);
    box(-12.5, k * 32.5, g + 11.6, g + 12.4, 8.3, 12.3, stoneD);
    for (let i = 0; i < 3; i++) { const v = k * (22.4 + 4 * (2 * i + 1) * 0.86); dome(-12.5, v, g + 12.4, 3.4, 0.8, leadD); }
    for (let i = 0; i < 3; i++) box(-20.56, k * (24.5 + i * 7), g + 4, g + 6.8, 0.05, 0.8, glass);
  }
  // ---- the courtyard: a portico of 24 small domes round the open court, a portal at the far end
  const u1 = -S, u0 = Math.min(-S - 36, -ul - 21), yw = 22.4, wide = 6.6, ph = 9;
  box(u0 + wide / 2, 0, g - 0.6, g + ph, wide / 2, yw, stone, stoneD);
  box(u1 - wide / 2, 0, g - 0.6, g + ph, wide / 2, yw, stone, stoneD);
  for (const k of [-1, 1]) box((u0 + u1) / 2, k * (yw - wide / 2), g - 0.6, g + ph, (u1 - u0) / 2, wide / 2, stone, stoneD);
  // red and white voussoirs: a band of red stone round the portico's top
  for (const k of [-1, 1]) box((u0 + u1) / 2, k * (yw - wide + 0.05), g + ph - 2.2, g + ph - 1.6, (u1 - u0) / 2 - wide, 0.05, red);
  const ring: [number, number][] = [];
  const nu = 7, nv = 7;
  for (let i = 0; i < nu; i++) { const t = u0 + wide / 2 + ((u1 - u0 - wide) * i) / (nu - 1); ring.push([t, -yw + wide / 2], [t, yw - wide / 2]); }
  for (let j = 1; j < nv - 1; j++) { const t = -yw + wide / 2 + ((2 * yw - wide) * j) / (nv - 1); ring.push([u0 + wide / 2, t], [u1 - wide / 2, t]); }
  for (const [u, v] of ring.slice(0, 24)) { dome(u, v, g + ph, 2.5, 0.85, leadD); alem(u, v, g + ph + 2.1, 0.35); }
  for (const [ua, va, ub, vb] of [[u0 + wide, -yw + wide, u0 + wide, yw - wide], [u1 - wide, -yw + wide, u1 - wide, yw - wide], [u0 + wide, -yw + wide, u1 - wide, -yw + wide], [u0 + wide, yw - wide, u1 - wide, yw - wide]]) {
    const n = 5;
    for (let i = 0; i <= n; i++) { const t = i / n; box(ua + (ub - ua) * t, va + (vb - va) * t, g, g + ph - 1.6, 0.42, 0.42, i % 2 ? red : stoneD); }
  }
  box(u0 + wide / 2, 0, g - 0.6, g + ph + 5, wide / 2 + 0.8, 4.8, stone, stoneD);
  box(u0 - 0.06, 0, g, g + ph + 1.5, 0.06, 2.3, glass);
  { const [x, z] = at((u0 + u1) / 2, 0);
    b.add(OCT, place(x, g + 0.9, z, 3.0, 1.8, 3.0), stoneD);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.add(CYL[0], place(x + Math.cos(a) * 3.2, g + 2.4, z + Math.sin(a) * 3.2, 0.16, 3, 0.16), stoneD); }
    b.add(new THREE.ConeGeometry(4.4, 2.2, 8, 1), place(x, g + 5, z, 1, 1, 1), lead);
  }
}

// ---------------------------------------------------------------------------------------- Anıtkabir
const TRAVERTINE = C("#e6dcc6"), TRAV_SHADE = C("#cfc3aa"), TRAV_DARK = C("#a89c83");

/**
 * One of Anıtkabir's ten towers: a square travertine block on a plinth, a band of reliefs under a deep
 * cornice, a low stepped pyramid roof and a bronze spear-tip finial.
 */
function anitTower(b: Builder, [x, z]: Pt, h: number, t: Terrain) {
  const g = t.height(x, z), w = h * 0.36;
  b.box(x, g + 0.5, z, 1, 0, w + 0.8, 0.8, w + 0.8, TRAVERTINE, TRAV_SHADE);          // plinth
  b.box(x, g + 1.3 + (h - 3.6) / 2, z, 1, 0, w, (h - 3.6) / 2, w, TRAVERTINE, TRAV_SHADE); // the block
  b.box(x, g + h - 2.6, z, 1, 0, w + 0.05, 0.45, w + 0.05, TRAV_DARK);                  // the relief band
  b.box(x, g + h - 1.6, z, 1, 0, w + 0.55, 0.35, w + 0.55, TRAVERTINE, TRAV_SHADE);    // cornice
  b.box(x, g + h - 1.05, z, 1, 0, w * 0.9, 0.2, w * 0.9, TRAV_SHADE);                   // first step
  b.box(x, g + h - 0.7, z, 1, 0, w * 0.66, 0.15, w * 0.66, TRAV_SHADE);                 // second step
  b.add(CONE4, place(x, g + h - 0.05, z, w * 0.62, 1.3, w * 0.62, Math.PI / 4), TRAV_SHADE); // low pyramid
  b.add(CONE4, place(x, g + h + 1.6, z, 0.28, 2.2, 0.28, Math.PI / 4), BRONZE);       // the spear tip
}

/**
 * The Lion Road: twelve pairs of Hittite-style lions on plinths facing across the road, and at its head
 * two groups of three standing robed figures.
 */
function lionRoad(b: Builder, line: Pt[], t: Terrain) {
  const stone = C("#d9cfb8"), shade = C("#c3b89f");
  const steps = walk(line, 1);
  const total = steps.length ? steps[steps.length - 1].s : 0;
  if (total < 60) return;
  const first = 30, last = total - 12, n = 12;
  for (let i = 0; i < n; i++) {
    const at = first + ((last - first) * i) / (n - 1);
    const p = steps[Math.min(steps.length - 1, Math.round(at))];
    for (const side of [-1, 1]) {
      const nx = -p.dz * side, nz = p.dx * side;          // out from the road's middle
      const x = p.x + nx * 6.2, z = p.z + nz * 6.2, g = t.height(x, z);
      // the plinth, long along the road
      b.box(x, g + 0.45, z, p.dx, p.dz, 1.25, 0.6, 0.55, stone, shade);
      // the lion lies along the road, its head turned to look across it
      const y = g + 1.05;
      b.box(x, y + 0.42, z, p.dx, p.dz, 0.95, 0.38, 0.4, stone);                          // body
      b.box(x + p.dx * 0.95, y + 0.62, z + p.dz * 0.95, p.dx, p.dz, 0.34, 0.5, 0.48, shade); // the mane
      b.box(x + p.dx * 1.05 - nx * 0.28, y + 0.72, z + p.dz * 1.05 - nz * 0.28, nx, nz, 0.28, 0.3, 0.28, stone); // head, towards the road
      for (const fz of [-0.22, 0.22]) b.box(x + p.dx * 1.18 - nx * 0.1 + nz * 0 + -p.dz * fz, y + 0.1, z + p.dz * 1.18 - nz * 0.1 + p.dx * fz, p.dx, p.dz, 0.32, 0.1, 0.1, stone); // forepaws
      b.box(x - p.dx * 0.9, y + 0.12, z - p.dz * 0.9, p.dx, p.dz, 0.2, 0.12, 0.42, stone);   // haunch
    }
  }
  // the two statue groups at the head of the road
  const s0 = steps[Math.min(steps.length - 1, 12)];
  for (const side of [-1, 1]) {
    const nx = -s0.dz * side, nz = s0.dx * side;
    const cx = s0.x + nx * 15, cz = s0.z + nz * 15, g = t.height(cx, cz);
    b.box(cx, g + 0.7, cz, s0.dx, s0.dz, 3.2, 0.8, 1.6, stone, shade);
    for (let k = -1; k <= 1; k++) {
      const fx = cx + s0.dx * k * 1.9, fz = cz + s0.dz * k * 1.9;
      b.add(CYL[1], place(fx, g + 1.5 + 1.75, fz, 0.42, 3.5, 0.36), shade);              // robed figure
      b.add(CYL[1], place(fx, g + 1.5 + 3.75, fz, 0.22, 0.5, 0.22), shade);              // head
    }
  }
}

/** The broad stairway from the Ceremonial Plaza up to the Hall of Honour's podium. */
function anitStairs(b: Builder, p: number[], top: number, t: Terrain) {
  const sx = p[0] / 10, sz = p[1] / 10, ex = p[2] / 10, ez = p[3] / 10, w = p[4] / 10;
  const len = Math.hypot(ex - sx, ez - sz) || 1, dx = (ex - sx) / len, dz = (ez - sz) / len;
  const bottom = t.height(ex, ez);
  const rise = Math.max(0.5, top - bottom);
  const n = Math.max(6, Math.round(rise / 0.16));
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;                              // from the podium outwards
    const y = top - rise * (i / n);
    const cx = sx + dx * len * u, cz = sz + dz * len * u;
    b.box(cx, (y + bottom) / 2 - 0.2, cz, dx, dz, len / n / 2 + 0.02, (y - bottom) / 2 + 0.2, w / 2, TRAVERTINE, TRAV_SHADE);
  }
  // the low walls either side
  for (const sd of [-1, 1]) {
    const cx = sx + dx * len / 2 - dz * sd * (w / 2 + 0.4), cz = sz + dz * len / 2 + dx * sd * (w / 2 + 0.4);
    b.box(cx, (top + bottom) / 2 + 0.2, cz, dx, dz, len / 2, (top - bottom) / 2 + 0.6, 0.4, TRAVERTINE, TRAV_SHADE);
  }
}

function column(b: Builder, line: Pt[], h: number, name: string | undefined, t: Terrain) {
  const [x, z] = line[0];
  const g = t.height(x, z);
  if (/Yılanlı/.test(name ?? "")) {
    b.add(CYL[1], place(x, g + 0.6, z, 1.6, 1.2, 1.6), OBELISK.base);
    b.add(CYL[1], place(x, g + 1.2 + (h - 1.2) / 2, z, 0.38, h - 1.2, 0.38), BRONZE);
    return;
  }
  b.box(x, g + 1.2, z, 1, 0, 1.6, 1.2, 1.6, OBELISK.base);
  b.add(CYL[2], place(x, g + 2.4 + (h - 4) / 2, z, 0.85, h - 4, 0.85), MARBLE);
  b.box(x, g + h - 0.8, z, 1, 0, 1.25, 0.8, 1.25, MARBLE);
}

export function makeFeatures(idx: CityIndex, t: Terrain): THREE.BufferGeometry | null {
  const b = new Builder();
  for (const f of idx.features ?? []) {
    const line = pts(f.p);
    if (f.t === "aqueduct") aqueduct(b, line, f.h, t);
    else if (f.t === "wall") wall(b, line, f.h, t, 1);
    else if (f.t === "obelisk") obelisk(b, line, f.h, f.name, t);
    else if (f.t === "column") column(b, line, f.h, f.name, t);
    else if (f.t === "equestrian" && /Zafer Anıtı/.test(f.name ?? "")) zaferAniti(b, line[0][0], t.height(line[0][0], line[0][1]), line[0][1], f.a ?? 270, { rider: false }); // (the horse and rider: a model, see landmarks.ts)
    else if (f.t === "equestrian" || f.t === "statue") statue(b, line, f.h, f.t === "equestrian", t);
    else if (f.t === "anittower") anitTower(b, line[0], f.h, t);
    else if (f.t === "lions") lionRoad(b, line, t);
    else if (f.t === "anitstairs") anitStairs(b, f.p, f.h, t);
    else if (f.t === "bluemosque") blueMosque(b, f.p, f.h);
    else if (f.t === "beyazitmosque") beyazitMosque(b, f.p, f.h);
  }
  return b.empty ? null : b.build();
}
