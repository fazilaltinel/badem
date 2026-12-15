import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Color, Group } from "three";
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
