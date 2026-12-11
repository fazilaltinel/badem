// Landmark models brought in from outside (made with pipeline/landmark-models.ts): one flat colour, faceted
// like the rest of the city, each placed on the feature it belongs to.
import * as THREE from "three";
import type { CityIndex, Terrain } from "./data";
import { Builder } from "./geom";
import { ZAFER_SEAT } from "./monuments";

/** A landmark model as the city draws it: one flat colour, faceted, casting shadows. */
export async function loadLandmark(url: string, color?: string): Promise<THREE.Object3D> {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const g = await new GLTFLoader().loadAsync(url);
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // its own colours, painted on import (pipeline/landmark-models.ts), else the one given
    const painted = !!m.geometry.getAttribute("color");
    m.material = new THREE.MeshLambertMaterial(painted && !color ? { vertexColors: true, flatShading: true } : { color: color ?? "#cccccc", flatShading: true });
    m.castShadow = m.receiveShadow = true;
  });
  return g.scene;
}

/**
 * The city's landmark models (Ayasofya, the Galata Tower…), each where the map build fitted it. `solid` gets
 * each one's triangles in world space, for Badem to bump into and climb.
 */
export function placeLandmarks(idx: CityIndex, t: Terrain, solid: (g: THREE.BufferGeometry) => void): { group: THREE.Group; inside: (x: number, y: number, z: number) => boolean } {
  const group = new THREE.Group();
  // each model's ground plan: 1 m cells (in its own frame) with the height it rises to there
  const plans: { x: number; z: number; y: number; cos: number; sin: number; cells: Map<string, number>; feet: Map<string, number> }[] = [];
  for (const lm of idx.landmarks ?? []) {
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
        const g = (me.geometry.index ? me.geometry.toNonIndexed() : me.geometry.clone()).applyMatrix4(me.matrixWorld);
        for (const k of Object.keys(g.attributes)) if (k !== "position") g.deleteAttribute(k);
        solid(g);
        // (the plan, from the model's own triangles before they were placed)
        const loc = me.geometry.index ? me.geometry.toNonIndexed() : me.geometry;
        const a = loc.getAttribute("position").array as Float32Array;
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
  const inside = (x: number, y: number, z: number) => plans.some((p) => {
    const dx = x - p.x, dz = z - p.z;
    // (into the model's frame: undoing its turn)
    const lx = dx * p.cos - dz * p.sin, lz = dx * p.sin + dz * p.cos;
    const k = `${Math.floor(lx)},${Math.floor(lz)}`, h = p.cells.get(k);
    // (from the foot of its walls: under what overhangs, the Galata Tower's balcony, is outside)
    return h !== undefined && h > 3 && y > p.y + Math.max(0.05, (p.feet.get(k) ?? 0) - 0.3) && y < p.y + h - 0.6;
  });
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
