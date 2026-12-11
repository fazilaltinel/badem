// Brings outside 3D models (generated with Tripo, or downloaded under a licence that allows it) into Badem's
// look: one mesh, no textures, simplified to a triangle budget, standing on y = 0 at the origin and scaled to
// its real height, painted in a few flat colours by the rule its kind of building takes (lead domes over stone
// walls, a pylon of red granite among bronzes) and kept in its vertices. The city places it (cities/*.ts).
//   npm run build:models            (all of them)
//   npm run build:models -- <id>    (one)
// Sources live in raw/models/ (not shipped); the results in public/models/landmarks/<id>.glb.
import { existsSync, mkdirSync } from "node:fs";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, flatten, join, prune, simplify, transformMesh, weld } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

/** How a model is coloured, from each vertex's height, facing and place (models come without colours). */
export type Paint =
  | { kind: "one"; color: string }                                   // all one colour (a bronze statue)
  | { kind: "mosque"; wall: string; lead?: string; paving?: string }  // domes, roofs and caps in lead over stone
  | { kind: "tower"; wall: string; roof?: string }                    // stone walls, a cone of lead
  | { kind: "monument"; base: string; pylon: string; bronze: string }; // a stone base, a pylon among bronzes

export interface LandmarkModel {
  id: string;
  src: string;          // under raw/models/
  height: number;       // metres from its feet to its top, as it stands in the city
  tris: number;         // triangle budget after simplifying
  credit: string;       // who made it and under what terms (shown in the credits)
  /** turn it about y (degrees) so that it faces +z, its front, before anything else */
  turn?: number;
  /** widen its plan by this much, its height kept (a model drawn too narrow for its height: Ayasofya's) */
  spread?: number;
  paint: Paint;
}

export const MODELS: LandmarkModel[] = [
  // Ulus' Victory Monument (Heinrich Krippel, 1927): Atatürk on horseback in field uniform, generated with
  // Tripo from photographs of the bronze. Stands on the pedestal drawn in code (src/world/monuments.ts).
  // (Tripo's model has the horse along −x, head first: turned a quarter so it faces +z)
  { id: "zafer-rider", src: "raw/models/zafer-rider.glb", height: 4.6, tris: 14000, turn: 90, credit: "Generated with Tripo AI for Badem", paint: { kind: "one", color: "#4d4233" } },
  // Ayasofya: the great dome on its ring of windows, the semi-domes, buttresses, four minarets, the tombs and
  // outbuildings round it; the famous rose-ochre plaster under lead. (Tripo drew its plan too tight for its
  // height: dome to tombs 59.5 m where the map has 77.5 m; widened to suit.)
  { id: "ayasofya", src: "raw/models/ayasofya.glb", height: 60, spread: 1.3, tris: 32000, credit: "Generated with Tripo AI for Badem", paint: { kind: "mosque", wall: "#d39a76" } },
  // Sultanahmet: the cascade of domes over the hall, the arcaded courtyard, six minarets, in pale grey stone
  { id: "sultanahmet", src: "raw/models/sultanahmet.glb", height: 64, tris: 32000, credit: "Generated with Tripo AI for Badem", paint: { kind: "mosque", wall: "#e4dfd3" } },
  // the Galata Tower: rough grey-ochre stone, the gallery, its cone in lead
  { id: "galata-tower", src: "raw/models/galata-tower.glb", height: 67, tris: 14000, credit: "Generated with Tripo AI for Badem", paint: { kind: "tower", wall: "#b9a98a" } },
  // Taksim's Republic Monument: the pylon in red granite, the bronze groups and flags, the pale stone base
  { id: "taksim-cumhuriyet-aniti", src: "raw/models/taksim-cumhuriyet-aniti.glb", height: 12.5, tris: 18000, credit: "Generated with Tripo AI for Badem", paint: { kind: "monument", base: "#cdc3b2", pylon: "#a26f5a", bronze: "#4a4a3e" } },
];

const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** A colour for every vertex of the (indexed, merged) mesh, by the model's paint rule. */
function paintVertices(pos: Float32Array, idx: Uint32Array | Uint16Array, H: number, paint: Paint): Uint8Array<ArrayBuffer> {
  const n = pos.length / 3, nrm = new Float32Array(n * 3);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { nrm[k] += nx; nrm[k + 1] += ny; nrm[k + 2] += nz; }
  }
  // (the monument's pylon: the plan of what stands above nine tenths of its height)
  let px0 = Infinity, px1 = -Infinity, pz0 = Infinity, pz1 = -Infinity;
  if (paint.kind === "monument") for (let i = 0; i < n; i++) if (pos[i * 3 + 1] > H * 0.9) { px0 = Math.min(px0, pos[i * 3]); px1 = Math.max(px1, pos[i * 3]); pz0 = Math.min(pz0, pos[i * 3 + 2]); pz1 = Math.max(pz1, pos[i * 3 + 2]); }
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1, ny = nrm[i * 3 + 1] / l;
    let c: string;
    if (paint.kind === "one") c = paint.color;
    else if (paint.kind === "mosque") {
      const lead = paint.lead ?? "#8f989e";
      if (ny > 0.85 && y < 2.5) c = paint.paving ?? "#cfc6b4";                // the courtyard's and terrace's paving
      else if ((ny > 0.35 && y > 4) || (y > H * 0.72 && ny > 0.1)) c = lead;   // domes, roofs, the minarets' caps
      else c = paint.wall;
    } else if (paint.kind === "tower") c = y > H * 0.76 && ny > 0.1 ? paint.roof ?? "#7d868c" : paint.wall;
    else {
      const m = 0.25;
      // (the pylon's faces are flat and square to its axes; the figures' surfaces turn every way)
      const ax = Math.max(Math.abs(nrm[i * 3]), Math.abs(nrm[i * 3 + 1]), Math.abs(nrm[i * 3 + 2])) / l;
      const inPylon = x > px0 - m && x < px1 + m && z > pz0 - m && z < pz1 + m;
      if (y < H * 0.3 && !inPylon) c = paint.base;   // (the stepped base and the drums the groups stand on)
      else if (y < H * 0.2) c = paint.base;
      else if (inPylon && (ax > 0.93 || y > H * 0.62)) c = paint.pylon;
      else c = paint.bronze;
    }
    const [r, g, b] = hex(c);
    out.set([r, g, b, 255], i * 4);
  }
  return out;
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function build(m: LandmarkModel) {
  if (!existsSync(m.src)) { console.log(`${m.id}: no source at ${m.src}, skipped`); return; }
  const doc: Document = await io.read(m.src);
  const root = doc.getRoot();
  // no textures, no animation: the game colours it flat
  for (const t of root.listTextures()) t.dispose();
  for (const a of root.listAnimations()) a.dispose();
  for (const mat of root.listMaterials()) { mat.setBaseColorTexture(null).setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicRoughnessTexture(null); }
  // only positions: UVs, normals and colours go (normals come back flat in the game)
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) for (const s of p.listSemantics()) if (s !== "POSITION") p.setAttribute(s, null);
  await doc.transform(flatten(), join({ keepNamed: false }), weld(), dedup(), prune());

  // into one mesh, then measured: turned to face +z, scaled to its height, its feet on y = 0 at the origin
  const meshes = root.listMeshes();
  const before = meshes.reduce((n, me) => n + me.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION")!.getCount()) / 3, 0), 0);
  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  // (column-major 4×4 matrices, as glTF keeps them)
  const a = ((m.turn ?? 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
  const T = [c, 0, -sn, 0, 0, 1, 0, 0, sn, 0, c, 0, 0, 0, 0, 1];
  for (const me of meshes) {
    transformMesh(me, T as never);
    for (const p of me.listPrimitives()) {
      const a = p.getAttribute("POSITION")!, v: number[] = [];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]); } }
    }
  }
  const s = m.height / (max[1] - min[1]);
  const w = s * (m.spread ?? 1);
  const S = [w, 0, 0, 0, 0, s, 0, 0, 0, 0, w, 0, (-(min[0] + max[0]) / 2) * w, -min[1] * s, (-(min[2] + max[2]) / 2) * w, 1];
  for (const me of meshes) transformMesh(me, S as never);
  // the nodes carry no transform of their own
  for (const n of root.listNodes()) n.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

  await MeshoptSimplifier.ready;
  const ratio = Math.min(1, m.tris / Math.max(1, before));
  await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02, lockBorder: false }), weld(), prune());
  const after = root.listMeshes().reduce((n, me) => n + me.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0);

  // its colours, by its paint rule, into its vertices (and the material white, so they show as they are)
  for (const me of root.listMeshes()) for (const p of me.listPrimitives()) {
    const pos = p.getAttribute("POSITION")!.getArray() as Float32Array, ix = p.getIndices()!.getArray() as Uint32Array;
    const col = new Uint8Array(paintVertices(pos, ix, m.height, m.paint));
    p.setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setArray(col).setNormalized(true).setBuffer(root.listBuffers()[0]));
    p.getMaterial()?.setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(1);
  }
  mkdirSync("public/models/landmarks", { recursive: true });
  const out = `public/models/landmarks/${m.id}.glb`;
  await io.write(out, doc);
  const size = (await import("node:fs")).statSync(out).size;
  console.log(`${m.id}: ${Math.round(before)} → ${Math.round(after)} triangles, ${(max[1] - min[1]).toFixed(2)} → ${m.height} m tall, ${(size / 1024).toFixed(0)} KB → ${out}`);
}

const only = process.argv[2];
for (const m of MODELS) if (!only || m.id === only) await build(m);
