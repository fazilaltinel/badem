// Mapped trees share their silhouettes across distances. Nearby trees gain forks and clusters
// of leaves, without duplicating the crowns of an entire city's worth of trees.
import * as THREE from "three";
import type { Tier } from "../engine/quality";
import type { CityIndex, Terrain } from "./data";
import { Builder, rand } from "./geom";
import { batch, painted, shade, upload } from "./instances";
import { place } from "./shapes";

const bark = new THREE.Color("#65503d");
const leaves = new THREE.IcosahedronGeometry(1, 0);
const trunk = new THREE.CylinderGeometry(0.155, 0.285, 1, 6, 1, true);
const fork = new THREE.CylinderGeometry(0.07, 0.149, 1, 5, 1, true);
const tone = (n: number) => new THREE.Color(n, n, n);
const fresh = ["#708e45", "#557b48", "#85994d", "#65905a", "#597e40"].map(c => new THREE.Color(c));
const CELL = 1000;
const heights = [3.7, 2.2, 5.9, 7.5, 2.95];
const crownY = 1.52;

// At map scale the crown is only a few pixels wide. Reuse the cell's colours and transforms.
function distantTree(kind: number) {
  const b = new Builder({ wall: false, pat: false });
  if (kind === 1) b.add(new THREE.ConeGeometry(1, 1, 5, 1, true), place(0, 5.65, 0, 1.48, 8.5, 1.48), tone(0.88));
  else b.add(new THREE.OctahedronGeometry(1), place(0, heights[kind] + crownY, 0, 3.24, 2.85, 3.05), tone(0.91));
  return b.build();
}

function tree(kind: number) {
  const b = new Builder({ wall: false, pat: false });
  const h = heights[kind];
  b.add(trunk, place(0, h / 2 - 0.15, 0, 1, h + 0.3, 1), bark);
  if (kind === 1) {
    for (let i = 0; i < 3; i++) b.add(new THREE.ConeGeometry(1, 1, 7), place(0, 3.9 + i * 2, 0, 1.35 - i * 0.24, 5, 1.35 - i * 0.24), tone(0.71 + 0.14 * i));
  } else if (kind === 3) {
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5, c = Math.cos(a), s = Math.sin(a);
      const y = h + 0.44 + (i % 2) * 0.53;
      for (const k of [-1, 1]) {
        const x = 1.22 * c + 0.33 * k * s, z = 1.22 * s - 0.33 * k * c;
        b.tri([0, h, 0], [x, y - 0.18, z], [1.3 * c, y, 1.3 * s], tone(0.88));
        b.tri([1.3 * c, y, 1.3 * s], [x, y - 0.18, z], [2.7 * c, y - 1.35, 2.7 * s], tone(1));
      }
    }
  } else {
    b.add(leaves, place(0, h + crownY, 0, 3.1, 2.75, 2.83), tone(0.91));
  }
  return b.build();
}

function branches() {
  const b = new Builder({ wall: false, pat: false });
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, c = Math.cos(a), s = Math.sin(a);
    const y = (i % 3) * 0.43;
    b.add(fork, place(0.74 * s, -0.36 + y / 2, 0.74 * c, 1, 2.32 + y * 0.6, 1, a, 0.76 - y * 0.24), bark);
    b.add(leaves, place(1.87 * s, 0.66 + y, 1.87 * c, 1.84, 1.38 + y * 0.6, 1.6, a, 0.17), tone(0.54 + y * 0.47));
    b.add(leaves, place(1.44 * s, 2.44 + y, 1.44 * c, 1.71, 1.36, 1.56, a), tone(0.86 + y * 0.16));
  }
  return b.build();
}

export class Trees {
  readonly group = new THREE.Group();
  private close = batch(this.group, branches(), 2048);
  private shade = shade(this.group, 2048);
  private cells: { mesh: THREE.InstancedMesh; kind: number }[] = [];
  private full = heights.map((_, k) => tree(k));
  private far = this.full.map((geo, k) => k === 3 ? geo : distantTree(k));
  private last = new THREE.Vector3(Infinity, 0, 0);
  private range = 0;

  constructor(idx: CityIndex, t: Terrain) {
    const grid = new Map<string, number[]>();
    const data = idx.trees, tint = new THREE.Color();
    for (let i = 0; i < data.length; i += 3) {
      const key = [Math.floor(data[i] / (10 * CELL)), Math.floor(data[i + 1] / (10 * CELL)), data[i + 2]].join("/");
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key)!.push(i);
    }
    const palm = painted.clone();
    palm.onBeforeCompile = painted.onBeforeCompile;
    palm.side = THREE.DoubleSide;
    this.close.castShadow = true;
    for (const items of grid.values()) {
      const kind = data[items[0] + 2];
      const m = new THREE.InstancedMesh(this.full[kind], kind === 3 ? palm : painted, items.length);
      items.forEach((i, j) => {
        const x = data[i] / 10, z = data[i + 1] / 10;
        const r = rand(i, 1), size = 0.74 + r * 0.47;
        const w = kind === 2 || kind === 4 ? size * 0.77 : size;
        const h = (kind === 4 ? 0.76 : 1) * (0.85 + rand(i, 2) * 0.35);
        m.setMatrixAt(j, place(x, t.height(x, z), z, w, h, w, rand(i, 3) * 6.28));
        const color = kind === 1 ? "#396648" : kind === 3 ? "#578847" : kind === 4 ? "#d97aa8" : fresh[Math.floor(rand(i, 4) * fresh.length)];
        m.setColorAt(j, tint.set(color).multiplyScalar(0.85 + r * 0.3));
      });
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      this.cells.push({ mesh: m, kind });
      this.group.add(m);
    }
  }

  update(camera: THREE.Vector3, tier: Tier) {
    const range = Math.min(180, 40 + tier.rLite * 0.1);
    if (this.range === range && this.last.distanceToSquared(camera) < 9) return;
    this.range = range;
    this.last.copy(camera);
    this.close.count = this.shade.count = 0;
    const mat = new THREE.Matrix4(), p = new THREE.Vector3(), scale = new THREE.Vector3(), color = new THREE.Color();
    for (const { mesh: cell, kind } of this.cells) {
      const distance = cell.boundingSphere!.distanceToPoint(camera);
      cell.geometry = distance > Math.max(850, tier.rLite) ? this.far[kind] : this.full[kind];
      if (distance > range) continue;
      for (let i = 0; i < cell.count; i++) {
        cell.getMatrixAt(i, mat);
        p.setFromMatrixPosition(mat);
        const d2 = p.distanceToSquared(camera);
        if (d2 >= range * range) continue;
        const detail = Math.min(1, (1 - Math.sqrt(d2) / range) * 3);
        if (this.shade.count < this.shade.instanceMatrix.count) {
          const w = (kind === 1 || kind === 3 ? 0.88 : 2.6) * detail;
          this.shade.setMatrixAt(this.shade.count++, place(p.x, p.y + 0.022, p.z, w, 1, w));
        }
        if (kind === 1 || kind === 3 || this.close.count >= this.close.instanceMatrix.count) continue;
        // Nest the extra leaves inside the crown at the edge of the detail radius.
        const size = 0.5 + 0.5 * detail;
        mat.elements[13] += (heights[kind] + crownY * (1 - size)) * mat.elements[5];
        mat.scale(scale.setScalar(size));
        cell.getColorAt(i, color);
        this.close.setMatrixAt(this.close.count, mat);
        this.close.setColorAt(this.close.count++, color);
      }
    }
    upload(this.close);
    upload(this.shade);
  }
}
