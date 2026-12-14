// Run after a map rebuild with node --import tsx/esm --test tests/city-streets.test.ts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Vector3 } from "three";
import { WalkSpace } from "../src/life/walks";
import { parseTile, terrainOf, type CityIndex } from "../src/world/data";
import { streetProfiles } from "../src/world/ground";
import { Lanes } from "../src/world/lanes";
import { driveableRuns, edge, sectionNormals } from "../src/world/sections";
import { ROAD, Streets } from "../src/world/streets";

for (const city of ["istanbul", "ankara"]) test(`${city} street clearance`, async t => {
  const dir = `public/data/${city}/`;
  const bytes = (name: string) => {
    const b = readFileSync(dir + name);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const idx: CityIndex = JSON.parse(readFileSync(dir + "index.json", "utf8"));
  const terrain = terrainOf(idx.terrain, Float32Array.from(new Int16Array(bytes("terrain.bin")), v => v / 10));
  const recs = idx.tiles.flatMap(k => parseTile(bytes(`tiles/${k}.bin`), k, idx.tile));
  const profiles = streetProfiles(idx, terrain), lanes = new Lanes(profiles);
  const walks = new WalkSpace(lanes);
  walks.reserveLandmarks(idx, recs, new Streets(idx, terrain.height));
  await walks.prepare(recs, profiles, () => Infinity);
  let samples = 0;
  const pos = new Vector3(), dir3 = new Vector3();
  for (const { path, prof, side, start, length } of walks.takeRoutes()) {
    for (let s = start; s < start + length; s += 0.4) {
      path.sample(s, pos, dir3);
      const x = pos.x - dir3.z * side, z = pos.z + dir3.x * side;
      if (!walks.clear(x, pos.y, z, prof.bridge)) assert.fail(`Blocked walk at ${x}, ${z}`);
      samples++;
    }
  }
  assert.ok(samples > 0);
  for (let i = 0; i < idx.trees.length; i += 3) assert.ok(!lanes.contains(idx.trees[i] / 10, idx.trees[i + 1] / 10, false, 0.25));
  for (const s of idx.signs ?? []) assert.ok(!lanes.contains(s.x / 10, s.z / 10, false, 0.25));

  // Check the actual tile geometry, independently of the source data used to
  // fit kerbs. Separate ambiguous map centrelines from intrusions on open lanes.
  const walls = new WalkSpace(new Lanes([]));
  await walls.prepare(recs, [], () => Infinity);
  const centre = new Set<number>(), before = new Set<number>(), after = new Set<number>(), open = new Set<number>();
  profiles.forEach((p, r) => {
    if (p.bridge || p.c > ROAD.street) return;
    assert.ok(p.section);
    const normals = sectionNormals(p), runs = driveableRuns(p);
    for (let i = 1; i < p.pts.length; i++) {
      const a = p.pts[i - 1], b = p.pts[i], n = Math.ceil(p.along[i] - p.along[i - 1]);
      const traffic = runs.some(([lo, hi]) => lo < i && i <= hi);
      for (let j = 0; j < n; j++) {
        const u = (j + 0.5) / n;
        const inside = (w0: number, w1: number) => {
          const at = (k: number) => (a[k] + normals[i - 1][k] * w0) * (1 - u) + (b[k] + normals[i][k] * w1) * u;
          const x = at(0), z = at(1);
          return !walls.clear(x, terrain.height(x, z) + 0.12, z);
        };
        if (inside(0, 0)) centre.add(r);
        for (const side of [-1, 1]) {
          const inset = (w: number) => side * Math.max(0, w - 0.5);
          if (inside(inset(p.hw * p.wf[i - 1]), inset(p.hw * p.wf[i]))) before.add(r);
          if (inside(inset(edge(p, i - 1, side)), inset(edge(p, i, side)))) {
            after.add(r);
            if (traffic) open.add(r);
          }
        }
      }
    }
  });
  t.diagnostic(`${samples} walk samples. Roads with wall hits at a 0.5 m inset, ${before.size} before and ${after.size} fitted. Centreline hits on ${centre.size} roads. Open traffic hits on ${open.size} roads.`);
  if (process.env.STREET_REPORT) t.diagnostic(JSON.stringify({ centre: [...centre], fitted: [...after], open: [...open] }));
  assert.ok(after.size <= before.size);
  assert.deepEqual([...after].filter(i => !centre.has(i)), []);
  assert.deepEqual([...open], []);
});
