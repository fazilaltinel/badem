import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { InstancedMesh, MeshBasicMaterial, Vector3 } from "three";
import type { Tier } from "../src/engine/quality";
import { pathClearance } from "../src/world/bench";
import { terrainOf, type CityIndex } from "../src/world/data";
import { forms, TREE } from "../src/world/flora";
import { pointIn, type P2 } from "../src/world/footprint";
import { bankLine, makePonds } from "../src/world/ground";
import { fountain } from "../src/world/pondDetails";
import { branches, tree } from "../src/world/treeModels";
import { Trees } from "../src/world/trees";

test("park furniture clears both paths at a junction and the ends clear nearby trunks", () => {
  const clear = pathClearance([
    { pts: [[0, 0], [0, 10]], hw: 1.2 }, { pts: [[-6, 5], [6, 5]], hw: 1.2 },
  ], [[1.75, 9]]);
  assert.ok(clear(1.75, 2, 0, 1, 0.85));
  assert.ok(clear(1.75, 3, 0, 1, 0));
  assert.ok(!clear(1.75, 3, 0, 1, 0.85));
  assert.ok(!clear(1.75, 8, 0, 1, 0.85));
});

test("fence corners meet outside either winding of a pond", () => {
  const r: P2[] = [[0, 0], [7, 0], [7, 5], [0, 5]];
  const expected = [[-0.45, -0.45], [7.45, -0.45], [7.45, 5.45], [-0.45, 5.45]];
  assert.deepEqual(bankLine(r, 0.45), expected);
  assert.deepEqual(bankLine(r.reverse(), 0.45), expected.reverse());
  const jet = fountain(6.5, 0.32);
  jet.geometry.computeBoundingBox();
  assert.equal(jet.geometry.boundingBox!.min.y, 0);
  assert.ok(jet.geometry.boundingBox!.max.y <= 6.5);
  assert.equal(jet.geometry.attributes.color.count, jet.geometry.attributes.position.count);
});

test("canopies stay inexpensive on the map and local branches reach the trunk", () => {
  for (const kind of Object.values(TREE)) {
    const geo = tree(kind);
    assert.ok(geo.attributes.position.count / 3 <= 52);
    geo.computeBoundingBox();
    assert.ok(geo.boundingBox!.min.y < 0 && geo.boundingBox!.max.y > forms[kind][0]);
    if (kind === TREE.palm) continue;
    assert.ok(tree(kind, true).attributes.position.count / 3 <= 8);
    if (kind === TREE.cypress) continue;
    const detail = branches(kind);
    assert.ok(detail.attributes.position.count / 3 <= 392);
    const p = detail.attributes.position;
    let closest = Infinity;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0)
      closest = Math.min(closest, Math.hypot(p.getX(i), p.getZ(i)));
    assert.ok(closest < 0.18);
  }
});

for (const city of ["ankara", "istanbul"]) test(`${city} park banks, planting and phone budgets`, t => {
  const dir = `public/data/${city}/`;
  const idx: CityIndex = JSON.parse(readFileSync(dir + "index.json", "utf8"));
  const b = readFileSync(dir + "terrain.bin");
  const terrain = terrainOf(idx.terrain, Float32Array.from(new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2), v => v / 10));
  const { ponds } = makePonds(idx, terrain, new MeshBasicMaterial());
  const shrubs = idx.shrubs!;
  assert.ok(shrubs.length > 0);
  for (let i = 0; i < shrubs.length; i += 2) {
    const x = shrubs[i] / 10, z = shrubs[i+1] / 10;
    assert.ok(!ponds.some(p => pointIn(x, z, p.ring)));
    for (const r of idx.roads) {
      if (r.b || r.l < 0) continue;
      for (let j = 2; j < r.p.length; j += 2) {
        const a = r.p[j-2]/10, b = r.p[j-1]/10, dx = r.p[j]/10-a, dz = r.p[j+1]/10-b;
        const u = Math.max(0, Math.min(1, ((x-a)*dx + (z-b)*dz) / (dx*dx + dz*dz || 1)));
        assert.ok(Math.hypot(x-a-u*dx, z-b-u*dz) > r.w/20 + 0.8);
      }
    }
  }
  const trees = new Trees(idx, terrain);
  assert.ok(!idx.hotspots.some(h => h.id === "segmenler" || h.id === "gezi"));
  const sites: Record<string, number[]> = city === "ankara" ? { kugulu: [797, 1440], segmenler: [967, 2098] } : { gezi: [1258, -2997] };
  for (const [place, [x, z]] of Object.entries<number[]>(sites)) {
    const dist = (r: P2[]) => Math.min(...r.map(([a,b]) => Math.hypot(x-a, z-b)));
    const pd = ponds.reduce((a,b) => dist(a.ring) < dist(b.ring) ? a : b);
    const bank = Math.max(...pd.ring.map(([u,v]) => terrain.height(u,v))) - pd.y;
    assert.ok(dist(pd.ring) < 65 && bank < 0.45, `${place} bank ${bank}`);
    const kinds = new Set<number>();
    for (let i = 0; i < idx.trees.length; i += 3) {
      const a = idx.trees[i]/10, b = idx.trees[i+1]/10;
      if (Math.hypot(x-a, z-b) > 120) continue;
      assert.ok(!pointIn(a, b, pd.ring));
      kinds.add(idx.trees[i+2]);
    }
    assert.ok(kinds.has(TREE.plane) && kinds.has(TREE.broad));
    if (place === "kugulu") assert.ok(kinds.has(TREE.willow) && kinds.has(TREE.judas) && pd.swans);
    if (place === "segmenler") assert.ok(kinds.has(TREE.pine));
    for (const [rFull, rLite] of [[0,260], [160,450], [420,1100]]) {
      const camera = new Vector3(x, terrain.height(x,z)+1, z);
      const tier = { rFull, rLite } as Tier;
      trees.update(camera, tier);
      let triangles = 0, local = 0, batches = 0;
      for (const mesh of trees.group.children as InstancedMesh[]) {
        if (!mesh.visible || !mesh.count) continue;
        assert.ok(mesh.count <= mesh.instanceMatrix.count);
        const n = mesh.count * (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
        triangles += n;
        if (!mesh.frustumCulled) local += n;
        batches++;
      }
      t.diagnostic(`${place} rLite ${rLite} m, ${triangles} triangles incl. ${local} nearby, ${batches} batches before frustum culling`);
      if (rFull <= 160) {
        assert.ok(triangles < (city === "ankara" ? 650000 : 130000));
        assert.ok(local > 0 && local < 50000);
      }
      camera.y += 2500;
      trees.update(camera, tier);
      for (const m of trees.group.children as InstancedMesh[]) if (!m.frustumCulled) assert.equal(m.count, 0);
    }
  }
});
