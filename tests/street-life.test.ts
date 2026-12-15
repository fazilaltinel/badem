import { strict as assert } from "node:assert";
import { test } from "node:test";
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
