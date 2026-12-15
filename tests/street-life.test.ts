import { strict as assert } from "node:assert";
import { test } from "node:test";
import { People } from "../src/life/people";
import { WalkSpace } from "../src/life/walks";
import { Lanes } from "../src/world/lanes";
import { Residents } from "../src/life/residents";
import { Figures } from "../src/life/figures";
import { GroundFlock } from "../src/play/flocks";
import type { Tier } from "../src/engine/quality";
import { Color, Group, InstancedMesh, Matrix4, MeshLambertMaterial, Vector3 } from "three";
import { Builder } from "../src/world/geom";
import { shadeFront } from "../src/world/frontage";
import { vehicleShade } from "../src/world/instances";
import { Furniture, platform } from "../src/world/furniture";
import { roadProfile } from "../src/world/ground";
import { terrainOf } from "../src/world/data";
import { stopGeometry, stopGlass } from "../src/life/stops";

test("an offset platform keeps its own kerb and cannot jump to a distant block", () => {
  const flat = terrainOf({ x0: 0, z0: 0, cell: 10, w: 2, h: 2 }, new Float32Array(4));
  const road = roadProfile({ p: [0,0,0,200], c: 0, w: 80, l: 0, b: 0 }, flat);
  const segments = road.pts.slice(1).map((_, i) => [road, i+1] as [typeof road, number]);
  assert.equal(platform(-5.5, 6, segments)?.side, 1);
  assert.equal(platform(5.5, 6, segments)?.side, -1);
  assert.equal(platform(18, 6, segments), undefined);
  road.bridge = true;
  assert.equal(platform(-5.5, 6, segments), undefined);
});

test("furniture clears adjacent fixtures across cell boundaries", () => {
  const grid = new Furniture();
  grid.add("shelter", 11.95, 1, -0.1, 0);
  assert.ok(!grid.fits("lamp", 12.1, 0.2));
  assert.ok(!grid.fits("bench", 14, 0));
  assert.ok(grid.fits("bin", 15, 0));
  let n = 0;
  grid.nearby(13, 1, 3, () => n++);
  assert.equal(n, 1);
});

test("the shelter has a clear front and a single transparent rear pane", () => {
  const {g, m} = stopGlass();
  g.computeBoundingBox();
  assert.ok(m.forceSinglePass && !m.depthWrite && g.boundingBox!.max.z < -0.6);
  assert.ok(stopGeometry(true).attributes.position.count / 3 < 380);
  assert.ok(stopGeometry(false).attributes.position.count / 3 < 70);
});

test("overhang tags preserve the entrance, wall seed and window grid", () => {
  const b = new Builder();
  b.wallQuad(0, 0, 7, 0, 0, 12, new Color(), 0, 12, [1, 3, 0, 1483]);
  shadeFront(b, { ax: 0, az: 0, bx: 7, bz: 0, len: 7, floor: 0, shopH: 0, pattern: 1,
    pat: 0, seed: 1483, balconies: 3*32 + 8 });
  const a = b.build().attributes.aPat;
  for (let i = 0; i < 6; i++) {
    assert.equal(a.getW(i)%2048, 1483);
    assert.equal(Math.floor(a.getW(i)/2048/64), 3);
    assert.ok(a.getX(i) > 16);
  }
});

test("vehicle shade fades around the footprint in a single batch", () => {
  const mesh = vehicleShade(new Group(), 100);
  const {position, color} = mesh.geometry.attributes;
  let core = 0;
  for (let i = 0; i < position.count; i++) {
    if (Math.max(Math.abs(position.getX(i)), Math.abs(position.getZ(i))) === 1) assert.equal(color.getW(i), 0);
    else if (color.getW(i) > 0.4) core++;
  }
  assert.equal(core, 4);
  assert.equal(mesh.geometry.index!.count/3, 18);
});

test("passengers sit on the slats and look towards a passing cat on a rotated platform", () => {
  const grid = new Furniture();
  grid.add("shelter", 10, 1, 0, Math.PI/2);
  const view = new Vector3(12, 1, 0);
  const people = new Residents(grid, { clear: () => true }, () => 1.06);
  const sample = () => {
    const out: Parameters<Figures["draw"]>[] = [];
    people.update(1/30, view, view, { draw: (...args) => out.push(args) });
    return out.sort((a,b) => Number(b[5].seated) - Number(a[5].seated));
  };
  const first = sample();
  assert.equal(first.length, 2);
  assert.equal(first[0][5].seated, true);
  assert.equal(first[0][1], 9.65);
  assert.equal(first[0][2], 1);
  assert.equal(first[0][5].looking, 1);
  assert.ok(Math.abs(first[0][5].foot! - 0.06) < 1e-6);
  assert.equal(first[1][2], 1.06);
  view.x = 80;
  assert.equal(sample().length, 0);
  view.x = 12;
  assert.deepEqual(sample().map(p => p[0]), first.map(p => p[0]));
});

test("waiting crowds respect clearances and the local cap", () => {
  const grid = new Furniture();
  for (let i = -10; i < 11; i++) grid.add("stop", i*3, 0, 0, 0);
  for (const open of [true, false]) {
    const people = new Residents(grid, { clear: () => open });
    let count = 0;
    people.update(0.05, new Vector3(), null, { draw: () => count++ });
    assert.equal(count, open ? 16 : 0);
  }
});

test("a distant passenger keeps bent legs, with a grounded foot on each side", () => {
  const parent = new Group();
  const figures = new Figures(parent, { name: "lowest" } as Tier);
  figures.start(new Vector3(30, 0, 0), 0.03);
  figures.draw(33, 0, 0, 0, 0, { seated: true, foot: 0.07, phase: 0, looking: 0 }, 0);
  figures.finish();
  const meshes = parent.children[0].children as InstancedMesh[];
  const legs = meshes.find(m => m.count === 4)!;
  const m = new Matrix4();
  for (let i = 0; i < 4; i++) {
    legs.getMatrixAt(i, m);
    const end = new Vector3(0, -0.875, 0).applyMatrix4(m);
    assert.ok(end.z > 0.35 && end.z < 0.47);
    assert.ok(Math.abs(end.y - (i%2 ? 0.07 : 0.55)) < 1e-5);
  }
});

test("pigeons hop, gulls stay perched, and a sprint scatters the local flock once", () => {
  for (const kind of ["gull", "pigeon"] as const) {
    const here = new Vector3(), away = new Vector3(555, 0, 0), cat = new Vector3(0, 0, 1);
    const flock = new GroundFlock([away, here], kind);
    let calls = 0;
    flock.onScatter = () => calls++;
    for (let i = 0; i < 10; i++) flock.update(0.02, i*0.02, cat, 0.3, here);
    const mesh = flock.group.children[0] as InstancedMesh;
    const m = new Matrix4();
    mesh.getMatrixAt(0, m);
    assert.equal(mesh.count, 1);
    assert.equal(m.elements[13] > 0.08, kind === "pigeon");
    assert.equal(calls, 0);
    for (let i = 0; i < 12; i++) flock.update(0.02, 0.2+i*0.02, cat, 3, here);
    assert.equal(calls, 1);
    flock.update(0.02, 0.6, null, 0, new Vector3(300, 0, 0));
    assert.ok(flock.group.children.every(m => !m.visible));
  }
});

test("people starting on intersecting park paths leave room for one another", async () => {
  const flat = terrainOf({ x0: 0, z0: 0, cell: 10, w: 4, h: 4 }, new Float32Array(16));
  const paths = [[150, 0, 150, 300], [0, 150, 300, 150]].map(p =>
    roadProfile({ p, c: 3, w: 32, l: 0, b: 0 }, flat));
  const space = new WalkSpace(new Lanes(paths));
  await space.prepare([], paths, () => Infinity);
  const people = new People(paths, [], [], new MeshLambertMaterial(), 140, { name: "low" } as Tier, space);
  const starts: Vector3[] = [];
  people.figures.draw = (_, x, y, z) => starts.push(new Vector3(x,y,z));
  people.update(0, new Vector3(), null);
  assert.ok(starts.length > 65);
  for (let i = 0; i < starts.length; i++) for (let j = 0; j < i; j++)
    assert.ok(starts[i].distanceTo(starts[j]) >= 0.75);
});
