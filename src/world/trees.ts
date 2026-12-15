// Static tree cells share their transforms between the map and street meshes.
// Only the trees around the camera get secondary branches and contact shade.
import * as THREE from "three";
import type { Tier } from "../engine/quality";
import type { CityIndex, Terrain } from "./data";
import { forms, plantSeed, TREE } from "./flora";
import { rand } from "./geom";
import { batch, painted, shade, upload } from "./instances";
import { place } from "./shapes";
import { branches, tree, undergrowth } from "./treeModels";

const colours = [
  ["#738e43", "#577a46", "#819747", "#669050", "#4f783c"],
  ["#376249", "#405e3b"], ["#6d9042", "#80a04d", "#75964b"],
  ["#578847"], ["#c97693", "#d68ba8"], ["#91a956", "#87a25b"],
  ["#7c994a", "#779547"], ["#386747", "#496e46"],
].map(list => list.map(c => new THREE.Color(c)));

const CELL = 1000;
const BLOCK = 64;
const key = (i: number, j: number) => i * 65536 + j;

interface Grove {
  mesh: THREE.InstancedMesh;
  full: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  detail?: THREE.InstancedMesh;
  kind: number;
}

export class Trees {
  readonly group = new THREE.Group();
  private shade = shade(this.group, 1024);
  private cells: Grove[] = [];
  private detail: THREE.InstancedMesh[] = [];
  private blocks = new Map<number, Map<Grove, number[]>>();
  private shrubs?: THREE.InstancedMesh;
  private last = new THREE.Vector3(Infinity, 0, 0);
  private range = 0;

  constructor(private idx: CityIndex, private t: Terrain) {
    const grid = new Map<number, number[]>();
    const data = idx.trees, tint = new THREE.Color();
    for (let i = 0; i < data.length; i += 3) {
      const k = key(Math.floor(data[i] / (10 * CELL)), Math.floor(data[i + 1] / (10 * CELL))) * forms.length + data[i + 2];
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k)!.push(i);
    }
    const palm = painted.clone();
    palm.onBeforeCompile = painted.onBeforeCompile;
    palm.side = THREE.DoubleSide;
    const models = new Map<number, Omit<Grove, "mesh">>();
    for (const items of grid.values()) {
      const kind = data[items[0] + 2];
      let model = models.get(kind);
      if (!model) {
        const full = tree(kind);
        const far = kind === TREE.palm ? full : tree(kind, true);
        const detail = kind === TREE.palm || kind === TREE.cypress ? undefined :
          batch(this.group, branches(kind), kind === TREE.broad ? 1024 : 256);
        if (detail) { detail.castShadow = true; this.detail.push(detail); }
        model = { full, far, kind, detail };
        models.set(kind, model);
      }
      const m = new THREE.InstancedMesh(model.full, kind === TREE.palm ? palm : painted, items.length);
      const grove = { mesh: m, ...model };
      items.forEach((i, j) => {
        const x = data[i] / 10, z = data[i + 1] / 10, seed = plantSeed(data[i], data[i + 1]);
        const age = rand(seed, 1), w = 0.69 + age * 0.57;
        const h = 0.76 + age * 0.33 + rand(seed, 2) * 0.18;
        m.setMatrixAt(j, place(x, t.height(x, z), z, w, h, w * (0.82 + rand(seed, 5) * 0.32), rand(seed, 3) * 6.28));
        const palette = colours[kind];
        m.setColorAt(j, tint.copy(palette[Math.floor(rand(seed, 4) * palette.length)]).multiplyScalar(0.84 + rand(seed, 6) * 0.33));
        const k = key(Math.floor(x / BLOCK), Math.floor(z / BLOCK));
        let block = this.blocks.get(k);
        if (!block) this.blocks.set(k, block = new Map());
        if (!block.has(grove)) block.set(grove, []);
        block.get(grove)!.push(j);
      });
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      this.cells.push(grove);
      this.group.add(m);
    }
    if (idx.shrubs?.length) this.shrubs = batch(this.group, undergrowth(), Math.min(idx.shrubs.length / 2, 256));
  }

  update(camera: THREE.Vector3, tier: Tier) {
    const range = Math.min(180, 40 + tier.rLite * 0.1);
    if (this.range === range && this.last.distanceToSquared(camera) < 9) return;
    this.range = range;
    this.last.copy(camera);
    for (const cell of this.cells) {
      const distance = cell.mesh.boundingSphere!.distanceToPoint(camera);
      cell.mesh.geometry = distance > Math.max(850, tier.rLite) ? cell.far : cell.full;
    }
    this.shade.count = 0;
    for (const m of this.detail) m.count = 0;
    const mat = new THREE.Matrix4(), p = new THREE.Vector3(), scale = new THREE.Vector3(), color = new THREE.Color();
    const street = Math.max(0, tier.rFull);
    const cap = !street ? 96 : street <= 160 ? 192 : 768;
    let remaining = cap;
    const ix = Math.floor(camera.x / BLOCK), iz = Math.floor(camera.z / BLOCK);
    // Visit the closest blocks first so dense woodlands cannot exhaust the budget from afar.
    for (let ring = 0; ring <= Math.ceil(range / BLOCK); ring++) {
      for (let x = -ring; x <= ring; x++) for (let z = -ring; z <= ring; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== ring) continue;
        const block = this.blocks.get(key(ix + x, iz + z));
        if (!block) continue;
        for (const [{ mesh, kind, detail }, indices] of block) for (const i of indices) {
          mesh.getMatrixAt(i, mat);
          p.setFromMatrixPosition(mat);
          const d2 = p.distanceToSquared(camera);
          if (d2 >= range * range) continue;
          const fade = Math.min(1, (1 - Math.sqrt(d2) / range) * 3);
          const [h, y, radius] = forms[kind];
          if (this.shade.count < this.shade.instanceMatrix.count) {
            const w = (kind === TREE.palm ? 0.88 : radius * 0.76) * mat.elements[5] * fade;
            const shadow = place(p.x, p.y + 0.025, p.z, w, 1, w);
            shadow.elements[1] = (this.t.height(p.x + w, p.z) - this.t.height(p.x - w, p.z)) / 2;
            shadow.elements[9] = (this.t.height(p.x, p.z + w) - this.t.height(p.x, p.z - w)) / 2;
            this.shade.setMatrixAt(this.shade.count++, shadow);
          }
          if (!detail || !remaining || detail.count >= detail.instanceMatrix.count) continue;
          const size = 0.36 + 0.64 * fade;
          mat.elements[13] += (h + y * (1 - size)) * mat.elements[5];
          mat.scale(scale.setScalar(size));
          mesh.getColorAt(i, color);
          detail.setMatrixAt(detail.count, mat);
          detail.setColorAt(detail.count++, color);
          remaining--;
        }
      }
    }
    for (const m of this.detail) upload(m);
    upload(this.shade);
    if (this.shrubs && this.idx.shrubs) {
      const a = this.idx.shrubs, m = this.shrubs;
      m.count = 0;
      for (let i = 0; i < a.length && m.count < Math.min(cap, m.instanceMatrix.count); i += 2) {
        const x = a[i] / 10, z = a[i + 1] / 10, seed = plantSeed(a[i], a[i + 1]);
        const d = p.set(x, this.t.height(x, z), z).distanceTo(camera);
        if (d >= range) continue;
        const s = (0.69 + rand(seed) * 0.55) * Math.min(1, (range - d) / 12);
        m.setMatrixAt(m.count, place(x, p.y, z, s, s, s, rand(seed, 1) * 6.28));
        m.setColorAt(m.count++, color.set(rand(seed, 2) < 0.5 ? "#608339" : "#869844"));
      }
      upload(m);
    }
  }
}
