// The city beyond the detailed area, drawn simply so the map feels complete: real coastline and hills,
// green parks and woods, and a carpet of mid-rise blocks whose height follows the real skyline
// (the extra height of tall buildings comes from the elevation model). Density follows the quality tier.
import * as THREE from "three";
import type { Tier } from "../engine/quality";
import { dataUrl, type CityIndex } from "./data";
import { makeBigBridges } from "./bridges";
import { WALLS, STYLE } from "./styles";

const C = (h: string) => new THREE.Color(h);
const LAND = C("#cbbfaa"), GREEN = C("#86ad5c");
// block sampling step per tier (never none: without blocks the outer city is a bare plain)
const STEP: Record<Tier["name"], number> = { lowest: 5, low: 4, medium: 3, high: 2, ultra: 2 };
const CHUNK = 2000; // m: blocks are grouped so off-screen chunks are skipped

interface Grid { x0: number; z0: number; cell: number; w: number; h: number; ground: Int16Array; extra: Uint8Array; land: Uint8Array }

/** A tiny tiled texture: one window per bay and floor. */
function windowTexture(): THREE.Texture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 32;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = "#4a4f57"; ctx.fillRect(10, 9, 13, 14);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Lambert with the window texture tiled by each instance's real size (≈3.4 m bays, 3.1 m floors); roofs plain. */
function blockMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: windowTexture() });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        if (abs(normal.y) < 0.5) { float wd = abs(normal.x) > 0.5 ? sc.z : sc.x; vMapUv = vMapUv * vec2(wd / 3.4, sc.y / 3.1); }
        else vMapUv = vec2(0.03);
      #endif`);
  };
  m.customProgramCacheKey = () => "outer-blocks-v1";
  return m;
}

const hash = (a: number, b: number) => { let t = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0; t = Math.imul(t ^ (t >>> 13), 0x5bd1e995); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };

export class OuterCity {
  readonly group = new THREE.Group();
  private blocks = new THREE.Group();
  private g: Grid;

  private cut: [number, number][][];

  private constructor(g: Grid, private inner: CityIndex["box"], idx: CityIndex) {
    this.g = g;
    this.cut = (idx.cut ?? []).map((r) => { const o: [number, number][] = []; for (let i = 0; i < r.length; i += 2) o.push([r[i] / 10, r[i + 1] / 10]); return o; });
    this.group.add(this.ground(), this.blocks, makeBigBridges(idx));
  }

  /** The lowest ground in the outer grid (an inland city's plain stretches out from about there). */
  get lowest(): number {
    let m = Infinity;
    const g = this.g.ground;
    for (let i = 0; i < g.length; i++) if (this.g.land[i] && g[i] < m) m = g[i];
    return m === Infinity ? 0 : m / 10;
  }

  /** Land in the outer city grid (40 m cells, sampled bilinearly-ish by nearest cell). */
  isLand(x: number, z: number): boolean {
    const { x0, z0, cell, w, h, land } = this.g;
    const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
    if (i < 0 || j < 0 || i >= w || j >= h) return false;
    return land[j * w + i] > 0;
  }

  static async load(idx: CityIndex): Promise<OuterCity | null> {
    if (!idx.outer) return null;
    const buf = await (await fetch(dataUrl(idx.city, "outer.bin"))).arrayBuffer();
    const { w, h } = idx.outer, n = w * h;
    return new OuterCity({ ...idx.outer, ground: new Int16Array(buf, 0, n), extra: new Uint8Array(buf, n * 2, n), land: new Uint8Array(buf, n * 3, n) }, idx.box, idx);
  }

  /** In an area cut out of the detailed city (drawn here instead). */
  private inCut(x: number, z: number) {
    return this.cut.some((r) => {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, zi] = r[i], [xj, zj] = r[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      return inside;
    });
  }

  private insideInner(x: number, z: number, margin = 0) {
    const b = this.inner;
    return x > b.x0 + margin && x < b.x1 - margin && z > b.z0 + margin && z < b.z1 - margin;
  }

  /**
   * Coarse ground (every other cell), a little below the detailed terrain so the two never fight. In pieces
   * of at most 128 × 128 cells indexed with 16 bits: some GPUs drop a mesh indexed with 32.
   */
  private ground(): THREE.Group {
    const { x0, z0, cell, w, h, ground, land } = this.g;
    const s = 2, W = Math.floor((w - 1) / s) + 1, H = Math.floor((h - 1) / s) + 1;
    const pos = new Float32Array(W * H * 3), col = new Float32Array(W * H * 4), nrm = new Float32Array(W * H * 3);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const gi = Math.min(i * s, w - 1), gj = Math.min(j * s, h - 1), k = gj * w + gi, v = j * W + i;
      const x = x0 + (gi + 0.5) * cell, z = z0 + (gj + 0.5) * cell;
      pos[v * 3] = x; pos[v * 3 + 1] = ground[k] / 10 - 0.6; pos[v * 3 + 2] = z;
      const c = land[k] === 2 ? GREEN : LAND;
      const n = 0.94 + hash(gi, gj) * 0.08;
      col[v * 4] = c.r * n; col[v * 4 + 1] = c.g * n; col[v * 4 + 2] = c.b * n; col[v * 4 + 3] = land[k] ? 1 : 0;
    }
    // (normals from the whole grid, so neighbouring pieces light their shared edge alike)
    const y = (i: number, j: number) => pos[(Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))) * 3 + 1];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const nx = -(y(i + 1, j) - y(i - 1, j)) / (2 * s * cell), nz = -(y(i, j + 1) - y(i, j - 1)) / (2 * s * cell), l = Math.hypot(nx, 1, nz), v = j * W + i;
      nrm[v * 3] = nx / l; nrm[v * 3 + 1] = 1 / l; nrm[v * 3 + 2] = nz / l;
    }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.5 });
    const group = new THREE.Group();
    const PIECE = 128;
    for (let j0 = 0; j0 < H - 1; j0 += PIECE) for (let i0 = 0; i0 < W - 1; i0 += PIECE) {
      const pw = Math.min(PIECE, W - 1 - i0) + 1, ph = Math.min(PIECE, H - 1 - j0) + 1;
      const idx: number[] = [];
      for (let j = 0; j < ph - 1; j++) for (let i = 0; i < pw - 1; i++) {
        const xa = x0 + ((i0 + i) * s + 0.5) * cell, za = z0 + ((j0 + j) * s + 0.5) * cell, xb = xa + s * cell, zb = za + s * cell;
        if (this.insideInner(xa, za, 30) && this.insideInner(xb, zb, 30)) continue; // the detailed terrain is there
        const a = j * pw + i, b = a + 1, c = a + pw, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      if (!idx.length) continue;
      const pp = new Float32Array(pw * ph * 3), pc = new Float32Array(pw * ph * 4), pn = new Float32Array(pw * ph * 3);
      for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
        const v = (j0 + j) * W + i0 + i, k = j * pw + i;
        pp.set(pos.subarray(v * 3, v * 3 + 3), k * 3); pn.set(nrm.subarray(v * 3, v * 3 + 3), k * 3); pc.set(col.subarray(v * 4, v * 4 + 4), k * 4);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pp, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(pc, 4));
      geo.setAttribute("normal", new THREE.BufferAttribute(pn, 3));
      geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }

  /** (Re)build the blocks for a quality tier. */
  setTier(t: Tier) {
    for (const c of [...this.blocks.children]) { (c as THREE.InstancedMesh).geometry.dispose(); this.blocks.remove(c); }
    const step = STEP[t.name];
    if (!step) return;
    const { x0, z0, cell, w, h, ground, extra, land } = this.g;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
    // walls light, roof darker and warmer; the instance colour tints both
    const p = box.getAttribute("position");
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) {
      const top = p.getY(i) > 0.99 && p.getY(i + 1) > 0.99 && p.getY(i + 2) > 0.99;
      const c = top ? [0.78, 0.6, 0.52] : [1, 1, 1];
      for (let k = 0; k < 3; k++) col.set(c, (i + k) * 3);
    }
    box.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = blockMaterial();
    const chunks = new Map<string, { m: THREE.Matrix4[]; c: THREE.Color[] }>();
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const palette = WALLS[STYLE.apartman];
    for (let j = 0; j + step <= h; j += step) for (let i = 0; i + step <= w; i += step) {
      // a block where most of the cells are built-up land
      let built = 0, gmin = Infinity, ex = 0;
      for (let b = 0; b < step; b++) for (let a = 0; a < step; a++) {
        const k = (j + b) * w + (i + a);
        if (land[k] === 1) built++;
        gmin = Math.min(gmin, ground[k] / 10);
        ex = Math.max(ex, extra[k]);
      }
      if (built < step * step * 0.6) continue;
      const cx = x0 + (i + step / 2) * cell, cz = z0 + (j + step / 2) * cell;
      if (this.insideInner(cx, cz, -15) && !this.inCut(cx, cz)) continue;
      const r = hash(i, j), r2 = hash(j + 7, i + 3);
      const span = step * cell;
      const key = `${Math.floor(cx / CHUNK)},${Math.floor(cz / CHUNK)}`;
      let ch = chunks.get(key);
      if (!ch) chunks.set(key, (ch = { m: [], c: [] }));
      const rot = (r - 0.5) * 0.5;
      Q.setFromAxisAngle(up, rot);
      // near the detailed area: split the block into several buildings with street gaps; farther: one mass
      const b = this.inner;
      const edge = Math.max(b.x0 - cx, cx - b.x1, b.z0 - cz, cz - b.z1);
      const lots = edge < 1500 ? 2 : 1;
      const sub = span / lots;
      for (let v = 0; v < lots; v++) for (let u = 0; u < lots; u++) {
        const rr = hash(i * 7 + u, j * 13 + v), rr2 = hash(j * 5 + v, i * 11 + u);
        if (lots > 1 && rr < 0.15) continue; // an open lot or a small square
        const height = 7 + rr * 15 + Math.min(ex, 120) * 0.85 * (lots > 1 ? 0.5 + rr2 : 1);
        const fx = sub * (0.6 + rr2 * 0.28), fz = sub * (0.6 + rr * 0.28);
        const ox = (u + 0.5) * sub - span / 2, oz = (v + 0.5) * sub - span / 2;
        P.set(cx + ox * Math.cos(rot) + oz * Math.sin(rot), gmin - 1, cz - ox * Math.sin(rot) + oz * Math.cos(rot));
        M.compose(P, Q, S.set(fx, height + 1, fz));
        ch.m.push(M.clone());
        ch.c.push(palette[Math.floor((lots > 1 ? rr2 : r2) * palette.length)]);
      }
    }
    for (const ch of chunks.values()) {
      const im = new THREE.InstancedMesh(box, mat, ch.m.length);
      ch.m.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, ch.c[i]); });
      im.computeBoundingSphere();
      im.receiveShadow = true;
      this.blocks.add(im);
    }
  }
}
