import * as THREE from "three";
import type { CityIndex, Terrain } from "./data";
import { galata } from "./galata";
import { Builder } from "./geom";
import { ZAFER_SEAT } from "./monuments";

// The import palette contains sRGB bytes. Convert once for Lambert lighting and
// darken recesses where adjacent edges rise above the local tangent plane.
function shadeRelief(g: THREE.BufferGeometry) {
  if (!g.index) return;
  g.computeVertexNormals();
  const { position, normal, color } = g.attributes;
  const edges = new Float32Array(position.count), count = new Uint16Array(position.count);
  const p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3();
  const ids = g.index.array;
  for (let i = 0; i < ids.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = ids[i + j], b = ids[i + (j + 1) % 3];
      q.fromBufferAttribute(position, b).sub(p.fromBufferAttribute(position, a)).normalize();
      edges[a] += q.dot(n.fromBufferAttribute(normal, a));
      edges[b] -= q.dot(n.fromBufferAttribute(normal, b));
      count[a]++; count[b]++;
    }
  }
  const c = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const depth = Math.max(0, edges[i] / (count[i] || 1));
    c.fromBufferAttribute(color, i).convertSRGBToLinear().multiplyScalar(1 - Math.min(0.48, depth * 1.45));
    color.setXYZ(i, c.r, c.g, c.b);
  }
  g.deleteAttribute("normal"); // flat shading uses the triangle, not the averaged normal
}

/** A landmark model as the city draws it: faceted and casting shadows. */
export async function loadLandmark(url: string, color?: string): Promise<THREE.Object3D> {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const g = await new GLTFLoader().loadAsync(url);
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // its own colours, painted on import (pipeline/landmark-models.ts), else the one given
    const painted = !!m.geometry.getAttribute("color");
    if (painted && !color) shadeRelief(m.geometry);
    m.material = new THREE.MeshLambertMaterial(painted && !color ? { vertexColors: true, flatShading: true } : { color: color ?? "#cccccc", flatShading: true });
    m.castShadow = m.receiveShadow = true;
  });
  return g.scene;
}

/**
 * The city's landmark models (Ayasofya, the Galata Tower…), each where the map build fitted it. `solid` gets
 * each one's triangles in world space, for Badem to bump into and climb.
 */
export function placeLandmarks(idx: CityIndex, t: Terrain, facade: THREE.Material, solid: (g: THREE.BufferGeometry) => void): { group: THREE.Group; inside: (x: number, y: number, z: number) => boolean } {
  const group = new THREE.Group();
  // each model's ground plan: 1 m cells (in its own frame) with the height it rises to there
  const plans: { x: number; z: number; y: number; cos: number; sin: number; cells: Map<string, number>; feet: Map<string, number> }[] = [];
  for (const lm of idx.landmarks ?? []) {
    if (lm.file === "galata-tower.glb") {
      // The map supplies the centre and base. Build the south-facing portal in world space.
      const b = new Builder();
      galata(b, lm.x, lm.z, lm.y, 67, 7.5, 2);
      const mesh = new THREE.Mesh(b.build({ normals: false }), facade);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      solid(mesh.geometry);
      continue;
    }
    loadLandmark(`${import.meta.env.BASE_URL}models/landmarks/${lm.file}`).then((m) => {
      m.position.set(lm.x, lm.y, lm.z);
      m.rotation.y = lm.yaw;
      group.add(m);
      m.updateMatrixWorld(true);
      const cells = new Map<string, number>();
      // also the lowest point of the model over each cell: a wall's foot, which may stand above its base
      const feet = new Map<string, number>();
      m.traverse((o) => {
        const me = o as THREE.Mesh;
        if (!me.isMesh) return;
        // Read the local plan before transforming those same vertices for collision.
        const g = me.geometry.index ? me.geometry.toNonIndexed() : me.geometry.clone();
        for (const k of Object.keys(g.attributes)) if (k !== "position") g.deleteAttribute(k);
        const a = g.getAttribute("position").array as Float32Array;
        for (let i = 0; i < a.length; i += 9) {
          const top = Math.max(a[i + 1], a[i + 4], a[i + 7]), foot = Math.min(a[i + 1], a[i + 4], a[i + 7]);
          const x0 = Math.floor(Math.min(a[i], a[i + 3], a[i + 6])), x1 = Math.floor(Math.max(a[i], a[i + 3], a[i + 6]));
          const z0 = Math.floor(Math.min(a[i + 2], a[i + 5], a[i + 8])), z1 = Math.floor(Math.max(a[i + 2], a[i + 5], a[i + 8]));
          if ((x1 - x0) * (z1 - z0) > 400) continue; // (a big flat piece, the courtyard's floor: not a roof over her)
          for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
            const k = `${cx},${cz}`;
            if ((cells.get(k) ?? -Infinity) < top) cells.set(k, top);
            if ((feet.get(k) ?? Infinity) > foot) feet.set(k, foot);
          }
        }
        solid(g.applyMatrix4(me.matrixWorld));
      });
      plans.push({ x: lm.x, z: lm.z, y: lm.y, cos: Math.cos(lm.yaw), sin: Math.sin(lm.yaw), cells, feet });
      // foundation: on a slope the underside would hang open, so a stone plinth runs down to the ground
      // round its edge wherever the ground is lower than its base
      const co = Math.cos(lm.yaw), si = Math.sin(lm.yaw), b = new Builder(), stone = new THREE.Color("#c4b8a2");
      let n = 0;
      for (const [k, h] of cells) {
        if (h < 0.5) continue;
        const [cx, cz] = k.split(",").map(Number);
        // only under walls that reach the base, not under overhangs (the Galata Tower's balcony)
        const based = (key: string) => (cells.get(key) ?? 0) >= 0.5 && (feet.get(key) ?? 0) <= 2;
        if (!based(k)) continue;
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => !based(`${cx + dx},${cz + dz}`));
        if (!edge) continue;
        const lx = cx + 0.5, lz = cz + 0.5, x = lm.x + lx * co + lz * si, z = lm.z - lx * si + lz * co;
        const g = Math.min(t.height(x, z), t.height(x + 0.5, z), t.height(x - 0.5, z), t.height(x, z + 0.5), t.height(x, z - 0.5));
        // (up to the foot of the wall over it: on level ground too, where a wall of the model stops short of it)
        const top = lm.y + Math.min(h, (feet.get(k) ?? 0) + 0.3);
        if (g > top - 0.35) continue;
        // (a cell's column, turned with the model: its sides along the model's own axes)
        b.box(x, (g - 0.3 + top) / 2, z, co, -si, 0.56, (top - g + 0.3) / 2, 0.56, stone);
        n++;
      }
      if (n) {
        const geo = b.build();
        const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
        solid(geo);
      }
    }).catch(() => console.warn(`landmark model ${lm.file} did not load`));
  }
  /**
   * Whether (x, y, z) is within a model's walls, under its roofs. Models only have outsides, so without this
   * the player would find them hollow through a doorway or gap.
   */
  const tower = idx.landmarks?.find(l => l.file === "galata-tower.glb");
  const inModel = (x: number, y: number, z: number) => plans.some((p) => {
    const dx = x - p.x, dz = z - p.z;
    // (into the model's frame: undoing its turn)
    const lx = dx * p.cos - dz * p.sin, lz = dx * p.sin + dz * p.cos;
    const k = `${Math.floor(lx)},${Math.floor(lz)}`, h = p.cells.get(k);
    // (from the foot of its walls: under what overhangs, the Galata Tower's balcony, is outside)
    return h !== undefined && h > 3 && y > p.y + Math.max(0.05, (p.feet.get(k) ?? 0) - 0.3) && y < p.y + h - 0.6;
  });
  const inside = (x: number, y: number, z: number) => {
    if (tower && y < tower.y + 47.8) {
      const radius = y > tower.y + 42.8 ? 6.8 : 7.45;
      if ((x - tower.x) ** 2 + (z - tower.z) ** 2 < radius * radius) return true;
    }
    return inModel(x, y, z);
  };
  return { group, inside };
}

/** Which features carry a model, and where on them it stands. */
export const FEATURE_MODELS = [
  // Ulus' Victory Monument: the rider, standing on the pedestal drawn in code
  { match: (f: { t: string; name?: string }) => f.t === "equestrian" && /Zafer Anıtı/.test(f.name ?? ""), file: "zafer-rider.glb", color: undefined as string | undefined, seat: ZAFER_SEAT },
];

/** Places the models of the city's features (each model faces +z; the feature's bearing is where it looks). */
export function featureModels(idx: CityIndex, t: Terrain): THREE.Group {
  const group = new THREE.Group();
  for (const f of idx.features ?? []) {
    const fm = FEATURE_MODELS.find((m) => m.match(f));
    if (!fm) continue;
    const x = f.p[0] / 10, z = f.p[1] / 10, yaw = THREE.MathUtils.degToRad(90 - (f.a ?? 270));
    loadLandmark(`${import.meta.env.BASE_URL}models/landmarks/${fm.file}`, fm.color).then((m) => {
      m.position.set(x + Math.cos(yaw) * fm.seat.forward, t.height(x, z) + fm.seat.up, z - Math.sin(yaw) * fm.seat.forward);
      m.rotation.y = yaw + Math.PI / 2;
      group.add(m);
    }).catch(() => console.warn(`landmark model ${fm.file} did not load`));
  }
  return group;
}
