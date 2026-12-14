// Run with node --import tsx/esm --test tests/streets.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as THREE from "three";
import type { GroundLight } from "../src/engine/groundLight";
import { fitStreets } from "../pipeline/clearance";
import { Physics } from "../src/game/physics";
import { driveableRuns, edge, kerb, sectionNormals, walkWidth } from "../src/world/sections";
import { rankSpaces } from "../src/life/parking";
import { Path } from "../src/life/path";
import { WalkSpace } from "../src/life/walks";
import { buildTile } from "../src/world/buildings";
import { terrainOf, type CityIndex } from "../src/world/data";
import { makeRoads, surfaceHeight } from "../src/world/ground";
import { ROAD, Streets } from "../src/world/streets";
import { KIND, ROOF, STYLE } from "../src/world/styles";

const terrain = { x0: -50, z0: -50, cell: 10, w: 11, h: 11 };
const heights = new Float32Array(121).fill(20);
const road = (c: number, w: number, p: number[], b = 0) => ({ c, w, p, b, l: 0 });

test("unmarked paths yield to asphalt, bridges stay up, walks resume beyond a junction", async () => {
  const t = terrainOf(terrain, heights);
  const idx = { terrain, roads: [
    road(ROAD.main, 120, [-400, 0, 400, 0]),
    road(ROAD.ped, 24, [0, -400, 0, 400]),
    road(ROAD.ped, 24, [200, -400, 200, 400], 1),
  ] } as CityIndex;
  const { profiles, lanes, solids } = makeRoads(idx, t, { apply() {} } as GroundLight);
  const surface = surfaceHeight(profiles, t);
  assert.equal(surface(0, 0), 20.14);
  assert.equal(surface(0, 32).toFixed(2), "20.16");
  assert.ok(surface(20, 0) > 21);
  assert.ok(solids().collision.getAttribute("position").array.every(Number.isFinite));
  globalThis.requestAnimationFrame = cb => { cb(performance.now()); return 0; };
  const space = new WalkSpace(lanes);
  await space.prepare([], profiles);
  const runs = space.takeRoutes();
  assert.equal(runs.filter(r => r.prof.bridge).length, 1);
  const paths = runs.filter(r => !r.prof.bridge);
  assert.equal(paths.length, 2);
  for (const run of paths) for (let i = 0; i <= run.length; i += 0.25) {
    const p = run.path.sample(run.start + i, new THREE.Vector3());
    assert.ok(!lanes.contains(p.x, p.z, false));
  }
});

test("traffic and parking follow the same taper on a sloped road", () => {
  const profile = { pts: [[0, 0], [3, 0], [6, 0]], ys: [0, 4, 4], plo: [-4, -2, -2], phi: [5, 4, 2] } as Parameters<typeof Path.fromProfile>[0];
  const path = Path.fromProfile(profile), edges = new THREE.Vector2();
  assert.deepEqual(path.laneEdges(profile, 2.5, edges).toArray(), [-3, 4.5]);
  assert.deepEqual(path.laneEdges(profile, 6.5, edges).toArray(), [-2, 3]);
  assert.deepEqual(path.laneEdges(profile, path.length, edges).toArray(), [-2, 2]);
});

test("walks stop at the ceremonial steps outside the hall footprint", async () => {
  const t = terrainOf(terrain, heights);
  const idx = { terrain, roads: [road(ROAD.ped, 24, [-290, -400, -290, 400])] } as CityIndex;
  const { profiles, lanes } = makeRoads(idx, t, { apply() {} } as GroundLight);
  const rings: [number, number][][] = [[[-20, -12], [20, -12], [20, 12], [-20, 12]]];
  const hall = { base: 20, top: 45, floors: 1, seed: 1, roof: ROOF.flat, roofH: 0, kind: KIND.anitkabir, style: STYLE.stone, rings };
  const space = new WalkSpace(lanes);
  space.reserveLandmarks(idx, [hall], new Streets(idx, t.height));
  await space.prepare([hall], profiles, () => Infinity);
  const runs = space.takeRoutes();
  assert.equal(runs.length, 2);
  assert.ok(runs[0].start + runs[0].length < 28);
  assert.ok(runs[1].start > 52);
  assert.ok(space.clear(-39, 20, 0));
  assert.ok(!space.clear(-29, 20, 0));
});

test("a wall crossing a ridge clears the high point at every detail level", () => {
  const data = heights.slice();
  data[60] = 23;
  const t = terrainOf(terrain, data);
  const idx = { terrain, roads: [road(ROAD.main, 90, [-300, -35, 300, -35])] } as CityIndex;
  const streets = new Streets(idx, t.height);
  const rings: [number, number][][] = [[[-9, 0], [-9, 8], [9, 8], [9, 0]]];
  for (const lv of [0, 1, 2] as const) {
    const g = buildTile([{ base: 20, top: 35, floors: 4, seed: 42, roof: ROOF.flat, roofH: 0, kind: KIND.none, style: STYLE.commercial, rings }], lv, streets)!;
    const { position, aWall, aPat } = g.attributes;
    let checked = 0;
    for (let i = 0; i < position.count; i += 3) {
      if (!aPat.getX(i) || aWall.getX(i + 1) <= 0 || position.getZ(i) || position.getZ(i + 1)) continue;
      const floor = position.getY(i) - aWall.getY(i);
      assert.ok(floor >= 23.269);
      assert.ok(position.getY(i) < 20);
      checked++;
    }
    assert.equal(checked, 2); // both triangles of the front wall
  }
});

const wall = (a: number, b: number, raised = false) => ({
  style: STYLE.apartman, raised, rings: [[[-5, a], [5, a], [5, b], [-5, b]]] as [number, number][][],
});

function fitted(buildings: ReturnType<typeof wall>[], extra: ReturnType<typeof road>[] = [], crossings: number[][] = []) {
  const t = terrainOf(terrain, heights);
  const idx = { terrain, roads: [road(ROAD.main, 100, [-420, 0, 420, 0]), ...extra], crossings } as CityIndex;
  fitStreets(idx, t, buildings, idx.roads.map(() => ({ hw: "secondary" })));
  const roads = makeRoads(idx, t, { apply() {} } as GroundLight);
  return { ...roads, idx, t, p: roads.profiles[0], surface: surfaceHeight(roads.profiles, t) };
}

test("a close wall narrows only its own side, with room for a walk and shade", () => {
  const { p, idx, t, surface, lanes, cells, mesh } = fitted([wall(3.6, 9), wall(-2, -8, true)]);
  assert.equal(edge(p, 7, -1), 5);
  assert.equal(edge(p, 7, 1), 2.5);
  assert.equal(edge(p, 0, 1), 5);
  assert.ok(walkWidth(p, 7, 1) >= 1.1);
  assert.equal(surface(0, 0), 20.14);
  assert.equal(surface(0, 3.1).toFixed(2), "20.27");
  assert.ok(!lanes.contains(0, 3.1, false));
  const d = new Streets(idx, t.height).projection({ ax: -5, az: 3.6, bx: 5, bz: 3.6 }, 1.3);
  assert.ok(d >= 0.9 && d < 1);
  const count = mesh.children.length;
  cells.pavements.update(new THREE.Vector3(), 120, Infinity);
  assert.ok(mesh.children.length > count);
  cells.pavements.update(new THREE.Vector3(), 0, Infinity);
  assert.equal(mesh.children.length, count);
});

test("a crossing lowers the kerb, side streets cut the walk, bridges keep their decks", () => {
  const { p, profiles, surface } = fitted([], [
    road(ROAD.street, 60, [240, 300, 240, 0]), road(ROAD.main, 90, [-240, -400, -240, 400], 1),
  ], [[0, -100, 0, 100]]);
  assert.equal(kerb(p, 7, 1), 0);
  assert.ok(walkWidth(p, 7, 1) > 0);
  assert.equal(surface(0, 6), 20.14);
  assert.equal(walkWidth(p, 11, 1), 0);
  assert.equal(kerb(p, 11, -1), 0.13);
  assert.equal(profiles[2].section, undefined);
});

test("traffic stops at a centreline obstruction and can use the clear ends", () => {
  const { p } = fitted([wall(-1, 1)]);
  assert.equal(edge(p, 7, -1) + edge(p, 7, 1), 0);
  const runs = driveableRuns(p);
  assert.equal(runs.length, 2);
  assert.ok(runs[0][1] < 7 && runs[1][0] > 7);
  assert.equal(runs[1][1], p.pts.length - 1);
});

test("ways continuing around a bend share a cross section", () => {
  const { p, profiles } = fitted([], [road(ROAD.main, 100, [420, 0, 510, 25])]);
  assert.deepEqual(sectionNormals(p).at(-1), sectionNormals(profiles[1])[0]);
});

test("rank taxis use existing bays along their own street, never the crossing road", () => {
  const rank = { x: 0, z: 0, cars: [20, 0, 0, 20, 54, 0, 20, 108, 0] };
  const spaces = [2, 0, 8, Math.PI, 2, 0, 0, Math.PI / 2, 2, 0, 2, 0, -5, 0, 5, 0, 2, 0, 30, 0];
  assert.deepEqual(rankSpaces(rank, spaces), [2, 0]);
  assert.deepEqual(rankSpaces(rank, []), []);
});

test("Badem walks up and down either kerb without jumping in Rapier", async () => {
  const { t, solids } = fitted([]);
  const { collision, pavement } = solids();
  const patch = pavement(0, 0);
  assert.ok(patch.length && patch.every(Number.isFinite));
  const physics = await Physics.create(t, () => true, () => null, 250, collision, [], 0.1875, pavement);
  physics.ensureAround(0, 0, true);
  for (const dir of [-1, 1]) {
    physics.teleport(new THREE.Vector3(2, 20.35, dir * 4));
    for (let i = 0; i < 55; i++) physics.move(new THREE.Vector3(0, -0.015, dir * 0.04));
    assert.ok(physics.position.z * dir > 5.8);
    assert.ok(Math.abs(physics.position.y - 20.47) < 0.03);
    for (let i = 0; i < 55; i++) physics.move(new THREE.Vector3(0, -0.015, -dir * 0.04));
    assert.ok(physics.position.z * dir < 4.5);
    assert.ok(Math.abs(physics.position.y - 20.34) < 0.03);
  }
});
