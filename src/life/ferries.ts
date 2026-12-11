// Istanbul's ferries on their real OSM lines (route=ferry): classic double-ended Şehir Hatları vapurs,
// the Sirkeci–Harem car ferry and small motor boats. They shuttle end to end, easing in and out of the
// piers, waiting a while, and bobbing on the water. Each one is a Mover, so Badem can ride along.
import * as THREE from "three";
import type { CityIndex } from "../world/data";
import { SEA_Y } from "../world/ground";
import { Builder } from "../world/geom";
import { CYL, place, prism } from "../world/shapes";
import { moverId, type Mover, type MoverBox } from "./mover";
import { Path, rnd } from "./path";
import { audio } from "../audio/audio";

type Kind = "vapur" | "car" | "motor";
const C = (h: string) => new THREE.Color(h);
const SKIP = /Bursa|Yalova|Bandırma|Avşa|Mudanya|Armutlu|Adalar|Çınarcık|Bostancı|Bakırköy|Aşiyan|Uzun Boğaz|Moda/;

const ring = (L: number, B: number, bow: number): [number, number][] => {
  // double-ended hull outline (x = beam, z = length)
  const h = L / 2;
  return [[0, h], [B * 0.42, h - bow * 0.45], [B / 2, h - bow], [B / 2, -h + bow], [B * 0.42, -h + bow * 0.45], [0, -h], [-B * 0.42, -h + bow * 0.45], [-B / 2, -h + bow], [-B / 2, h - bow], [-B * 0.42, h - bow * 0.45]];
};
const scaleRing = (r: [number, number][], sx: number, sz: number): [number, number][] => r.map(([x, z]) => [x * sx, z * sz]);
const WIN = (fh: number) => [3, fh, 0, 5]; // facade pattern: wide windows

function vapurGeometry(): { geo: THREE.BufferGeometry; boxes: MoverBox[] } {
  const b = new Builder();
  const hull = ring(64, 12.4, 14);
  const navy = C("#1f2d3d"), white = C("#f2efe6"), deck = C("#9d8a70"), rail = C("#e8e4da"), ochre = C("#d69a2a"), black = C("#1b1b1b"), red = C("#d01c1f");
  prism(b, hull, -1.4, 1.3, navy, null, null);
  prism(b, hull, 1.3, 2.6, white, null, deck);
  prism(b, scaleRing(hull, 0.84, 0.72), 2.6, 5.2, white, WIN(2.6), white.clone().multiplyScalar(0.92));
  prism(b, scaleRing(hull, 0.7, 0.48), 5.2, 7.6, white, WIN(2.4), C("#b8b4aa"));
  for (const z of [-12.5, 12.5]) b.box(0, 8.6, z, 0, 1, 1.6, 1.0, 2.2, white, C("#c9c5bb")); // a wheelhouse at each end
  b.add(CYL[1], place(0, 9.5, 0, 1.35, 3.8, 1.35), ochre);
  b.add(CYL[1], place(0, 11.7, 0, 1.38, 0.7, 1.38), black);
  for (const s of [-1, 1]) b.box(s * 5.7, 3.1, 0, 0, 1, 20, 0.45, 0.06, rail); // deck railings
  b.box(0, 12.2, 26, 0, 1, 0.05, 2.4, 0.05, rail);                          // flagpole
  b.box(0, 13.6, 26.75, 0, 1, 0.75, 0.55, 0.03, red);                       // Turkish flag
  for (const s of [-1, 1]) b.box(s * 3.6, 8.0, 6, 0, 1, 1.4, 0.35, 0.35, C("#e2621d")); // lifeboats
  return {
    geo: b.build(),
    boxes: [
      { half: [5.9, 2.0, 27], at: [0, 0.6, 0] },
      { half: [5.1, 1.3, 22], at: [0, 3.9, 0] },
      { half: [4.2, 1.2, 15], at: [0, 6.4, 0] },
    ],
  };
}

function carFerryGeometry(): { geo: THREE.BufferGeometry; boxes: MoverBox[] } {
  const b = new Builder();
  const hull = ring(58, 15, 9);
  const navy = C("#22303f"), white = C("#f0ede4"), deck = C("#7d7a74");
  prism(b, hull, -1.4, 1.6, navy, null, null);
  prism(b, hull, 1.6, 2.4, white, null, deck);
  for (const s of [-1, 1]) b.box(s * 6.6, 4.4, 0, 0, 1, 18, 2.0, 0.6, white); // side casings
  b.box(0, 7.4, 0, 0, 1, 3.4, 1.0, 7.6, white, C("#bcb8ae"));                // bridge spanning the deck
  b.box(0, 9.2, 0, 0, 1, 1.4, 0.8, 1.8, white);
  b.add(CYL[1], place(6.4, 9.4, 0, 0.9, 3.0, 0.9), C("#d69a2a"));
  return { geo: b.build(), boxes: [{ half: [7.4, 2.0, 26], at: [0, 0.4, 0] }, { half: [7.6, 1.0, 3.4], at: [0, 7.4, 0] }] };
}

function motorGeometry(): { geo: THREE.BufferGeometry; boxes: MoverBox[] } {
  const b = new Builder();
  const hull = ring(24, 6, 7);
  prism(b, hull, -1.0, 0.6, C("#1d5d8c"), null, null);
  prism(b, hull, 0.6, 1.6, C("#f4f2ec"), null, C("#a48f72"));
  prism(b, scaleRing(hull, 0.75, 0.55), 1.6, 3.3, C("#f4f2ec"), WIN(1.7), C("#d9d5cc"));
  return { geo: b.build(), boxes: [{ half: [2.9, 1.3, 11], at: [0, 0.3, 0] }, { half: [2.2, 1.0, 6.4], at: [0, 2.6, 0] }] };
}

interface Boat extends Omit<Mover, "kind"> {
  kind: Kind;
  mesh: THREE.Mesh;
  path: Path;
  s: number;
  s0: number; // where it docks at each end: as far in as the hull stays clear of piers and quays
  s1: number;
  dir: 1 | -1;
  wait: number;
  speed: number;
  yaw: number;
  phase: number;
}

export class Ferries {
  readonly group = new THREE.Group();
  readonly boats: Boat[] = [];
  private tmp = new THREE.Vector3();
  private dirV = new THREE.Vector3();

  constructor(idx: CityIndex, material: THREE.Material, isLand: (x: number, z: number) => boolean = () => false) {
    const HULL: Record<Kind, [number, number]> = { vapur: [32, 6.2], car: [29, 7.5], motor: [12, 3] }; // half length, half beam
    const P = new THREE.Vector3(), D = new THREE.Vector3();
    const clear = (path: Path, s: number, k: Kind) => {
      path.sample(s, P, D);
      const [hl, hb] = HULL[k];
      for (let a = -1; a <= 1; a += 0.2) for (const c of [-1, -0.5, 0, 0.5, 1]) {
        const x = P.x + D.x * a * (hl + 3) - D.z * c * (hb + 2), z = P.z + D.z * a * (hl + 3) + D.x * c * (hb + 2);
        if (isLand(x, z)) return false;
      }
      return true;
    };
    const dock = (path: Path, k: Kind): [number, number] | null => {
      let s0 = 0, s1 = path.length;
      while (s0 < path.length / 2 && !clear(path, s0, k)) s0 += 2;
      while (s1 > path.length / 2 && !clear(path, s1, k)) s1 -= 2;
      return s1 - s0 > 150 ? [s0, s1] : null;
    };
    const geos = { vapur: vapurGeometry(), car: carFerryGeometry(), motor: motorGeometry() };
    const r = rnd(1453);
    for (const f of idx.ferries ?? []) {
      if (SKIP.test(f.name)) continue;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < f.p.length; i += 2) pts.push(new THREE.Vector3(f.p[i] / 10, SEA_Y, f.p[i + 1] / 10));
      const path = new Path(pts);
      if (path.length < 300) continue;
      // Golden Horn lines pass under the Galata and Atatürk bridges: small boats there, as in real life
      const kind: Kind = /Harem/.test(f.name) ? "car" : /Turyol|Dentur|Kız Kulesi|Galaport|BUDO|Eyüp|Haliç|Fener|Kasımpaşa/.test(f.name) || !f.name ? "motor" : "vapur";
      const n = path.length > 5000 && kind === "vapur" ? 2 : 1;
      const ends = dock(path, kind);
      if (!ends) continue;
      for (let k = 0; k < n; k++) {
        const g = geos[kind];
        const mesh = new THREE.Mesh(g.geo, material);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        this.boats.push({
          id: moverId(), kind, mesh, path, boxes: g.boxes, matrix: mesh.matrix, position: mesh.position,
          s0: ends[0], s1: ends[1], s: ends[0] + r() * (ends[1] - ends[0]), dir: r() < 0.5 ? 1 : -1, wait: r() * 20, speed: kind === "motor" ? 8.5 : kind === "car" ? 5 : 6.5,
          yaw: 0, phase: r() * 10,
        });
      }
    }
    for (const b of this.boats) b.mesh.matrixAutoUpdate = false;
  }

  update(dt: number, t: number) {
    for (const b of this.boats) {
      if (b.wait > 0) {
        b.wait -= dt;
        if (b.wait <= 0 && b.kind !== "motor") audio.play("horn", b.mesh.position); // casting off
      }
      else {
        const toEnd = b.dir > 0 ? b.s1 - b.s : b.s - b.s0, span = b.s1 - b.s0;
        const v = b.speed * Math.min(1, 0.15 + Math.min(toEnd, span - toEnd) / 90); // ease near the piers
        b.s += b.dir * v * dt;
        if (b.s <= b.s0 || b.s >= b.s1) {
          b.s = Math.min(Math.max(b.s, b.s0), b.s1);
          b.dir = (b.dir * -1) as 1 | -1;
          b.wait = 25 + Math.random() * 20;
        }
      }
      b.path.sample(b.s, this.tmp, this.dirV);
      // double-ended ferries never turn round; motor boats face their way of travel
      let want = Math.atan2(this.dirV.x, this.dirV.z);
      if (b.kind === "motor" && b.dir < 0) want += Math.PI;
      const d = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
      b.yaw += d * (1 - Math.exp(-(b.wait > 0 ? 0.6 : 1.5) * dt));
      const bob = Math.sin(t * 0.9 + b.phase) * 0.12;
      b.mesh.position.set(this.tmp.x, SEA_Y + bob, this.tmp.z);
      b.mesh.rotation.set(Math.sin(t * 0.7 + b.phase) * 0.012, b.yaw, Math.sin(t * 0.55 + b.phase * 2) * 0.018);
      b.mesh.updateMatrix();
    }
  }
}
