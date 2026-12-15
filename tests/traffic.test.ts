import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Matrix4, MeshLambertMaterial, PerspectiveCamera, Vector3 } from "three";
import { OBB } from "three/addons/math/OBB.js";
import type { Tier } from "../src/engine/quality";
import { Crossings } from "../src/life/crossings";
import { Dressing } from "../src/life/dressing";
import { Network, routePose } from "../src/life/driving";
import { Body, RoadSpace } from "../src/life/roadSpace";
import { Cars, Trams } from "../src/life/traffic";
import { WalkSpace } from "../src/life/walks";
import { parseTile, terrainOf, type CityIndex } from "../src/world/data";
import { streetProfiles, surfaceHeight } from "../src/world/ground";
import { Lanes } from "../src/world/lanes";
import { Streets } from "../src/world/streets";

const flat = terrainOf({ x0: 0, z0: 0, cell: 10, w: 2, h: 2 }, new Float32Array(4));
const road = (p: number[], c = 1) => streetProfiles({
  roads: [{ p, c, o: 1, n: 1, w: 40, l: 0 }] as CityIndex["roads"],
}, flat)[0];

test("crossing priority, following distance, bridges and vacated grid cells", () => {
  const space = new RoadSpace();
  const car = new Body("car", 1, 2.2, 1), bus = new Body("bus", 1.32, 6.06, 2);
  car.priority = 1; bus.priority = 2;
  space.place(car, 0, 0, -9, 0, 6);
  space.place(bus, -10, 0, 0, Math.PI / 2, 6);
  assert.ok(space.limit(car, 8) < 8);
  assert.equal(space.limit(bus, 8), 8);
  assert.equal(space.free(car, -4, 0, 0, 0), false);
  assert.equal(space.free(car, -4, 5, 0, 0), true);
  space.place(bus, 0, 0, 0, 0);
  assert.equal(space.limit(car, 8), 0);
  space.place(bus, 30, 0, 0, 0);
  assert.ok(space.free(car, 0, 0, 0, 0));
  assert.equal(space.limit(car, 8), 8);
  const rider = new Body("ride", 0.4, 1.2);
  assert.equal(space.free(rider, 29, 0, 5, Math.PI / 2), false);
});

test("a one-way side road can turn into the middle of a through street", () => {
  const net = new Network([road([0, -300, 0, 0]), road([-300, 0, 0, 0, 300, 0])]);
  const r = net.route(net.streets[0], true, 0, false);
  net.plan(r, 0, false, () => 0);
  assert.ok(r.turn);
  const p = new Vector3(), d = new Vector3(), previous = new Vector3();
  for (let s = r.turn.at - 2; s < r.turn.at + r.turn.path.length + 2; s += 0.2) {
    routePose(r, s, false, p, d);
    if (previous.lengthSq()) assert.ok(previous.dot(d) > 0.95);
    previous.copy(d);
  }
  assert.ok(d.x > 0.99);
});

test("buses can follow a split avenue through short links without spawning on them", () => {
  const avenue = (p: number[]) => road(p, 0);
  const [start,link,tiny,end] = [[0,0,0,500], [0,500,0,640], [0,640,0,690], [0,690,0,1400]].map(avenue);
  const net = new Network([start,link,tiny,end]);
  assert.ok(!net.streets.some(s => s.road === tiny));
  let route = net.route(net.streets[0],true,0,true);
  for (const road of [link,tiny,end]) {
    net.plan(route,0,true,()=>0);
    assert.ok(route.turn);
    route = route.turn.next;
    assert.ok(route.street.road === road);
  }
  const corner = new Network([start,link,tiny,avenue([0,690,700,690])]);
  assert.ok(!corner.streets.find(s => s.road === link)!.bus);
});

test("a tight corner stays on the road without losing the onward route", () => {
  const streets = [road([0, -300, 0, 0]), road([0, 0, -300, 0])];
  for (const r of streets) {
    r.plo.fill(-1.3);
    r.phi.fill(1.3);
  }
  const lanes = new Lanes(streets), net = new Network(streets, undefined, lanes);
  const route = net.route(net.streets[0], true, 0, false);
  net.plan(route, 0, false, () => 0);
  assert.ok(route.turn);
  const p = new Vector3(), d = new Vector3();
  for (let s = 0; s <= route.turn.path.length; s += 0.05) {
    routePose(route, route.turn.at + s, false, p, d);
    assert.ok(lanes.contains(p.x, p.z, false));
  }
});

test("cars brake for Badem, show brake lights, then roll on again", () => {
  const cars = new Cars([road([0, 0, 0, 5000])], 1);
  assert.equal(cars.movers.length, 1);
  const pos = cars.movers[0].position, camera = pos.clone();
  for (let i = 0; i < 20; i++) cars.update(0.1, null, camera, 260);
  const cat = pos.clone(); cat.z += 12;
  for (let i = 0; i < 60; i++) cars.update(0.1, cat, camera, 260);
  const stopped = pos.z;
  assert.ok(cat.z - stopped > 2.2 && cat.z - stopped < 12);
  const g = cars["bodies"].find(m => m.count)!.geometry;
  assert.ok(g.attributes.part.array.includes(2));
  assert.ok(g.attributes.part.array.includes(1));
  const motion = g.attributes.motion;
  assert.equal(motion.getZ(0), 1);
  const angle = motion.getY(0);
  for (let i = 0; i < 20; i++) cars.update(0.1, null, camera, 260);
  assert.ok(pos.z > stopped + 2);
  assert.equal(motion.getZ(0), 0);
  assert.notEqual(motion.getY(0), angle);
  const roof = pos.clone();
  for (let i = 0; i < 20; i++) {
    roof.set(pos.x, pos.y + 1.5, pos.z + 0.5);
    cars.update(0.1, roof, camera, 260, undefined, cars.movers[0]);
  }
  assert.equal(motion.getZ(0), 0);
  assert.ok(pos.z > stopped + 12);
});

test("a walker waits for the tram, then holds the crossing until clear", () => {
  const space = new RoadSpace(), walks = new WalkSpace(new Lanes([road([0, -150, 0, 150])]));
  const crossings = new Crossings([[-40, 0, 40, 0]], space, walks, () => 0);
  const tram = new Body("tram", 1.38, 3.3, 1);
  space.place(tram, 0, 0, 0, 0);
  const cam = new Vector3();
  let last = NaN, held = false;
  const frame = () => crossings.update(0.1, cam, null, { draw(_, x) { last = x; } });
  for (let i = 0; i < 150; i++) frame();
  assert.equal(last, -4);
  space.place(tram, 0, 0, -12, 0);
  for (let i = 0; i < 100; i++) {
    frame();
    if (Math.abs(last) < 1) {
      assert.equal(space.free(tram, 0, 0, 0, 0), false);
      held = true;
    }
  }
  assert.ok(held);
  assert.equal(last, 4);
  assert.ok(space.free(tram, 0, 0, 0, 0));
});

// Reconstruct horizontal boxes independently from the rendered transforms.
// This catches misplaced meshes even if the simulation grid itself is clear.
function box(m: Matrix4, w: number, l: number) {
  const e = m.elements;
  const b = new OBB(new Vector3(e[12], e[13], e[14]), new Vector3(w, 1, l));
  b.rotation.setFromMatrix4(new Matrix4().makeRotationY(Math.atan2(e[8], e[10])));
  return b;
}

for (const city of ["ankara", "istanbul"]) test(`${city} traffic at low and high density`, async t => {
  const dir = `public/data/${city}/`;
  const bytes = (name: string) => {
    const b = readFileSync(dir + name);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const idx: CityIndex = JSON.parse(readFileSync(dir + "index.json", "utf8"));
  const terrain = terrainOf(idx.terrain, Float32Array.from(new Int16Array(bytes("terrain.bin")), v => v / 10));
  const recs = idx.tiles.flatMap(k => parseTile(bytes(`tiles/${k}.bin`), k, idx.tile));
  const profiles = streetProfiles(idx, terrain), lanes = new Lanes(profiles);
  const walks = new WalkSpace(lanes), height = surfaceHeight(profiles, terrain);
  walks.reserveLandmarks(idx, recs, new Streets(idx, terrain.height));
  await walks.prepare(recs, profiles, () => Infinity);
  const material = new MeshLambertMaterial();
  const sites = city === "ankara" ? ["kugulu", "kizilay"] : ["galata", "istiklal"];
  const ramp = city === "ankara" ? "akay" : "taksim";
  const approach = idx.underpasses![city === "ankara" ? 1 : 5];
  const tunnels = new Lanes(profiles.flatMap(p => p.bore ? [p.bore.road] : []));
  sites.push(ramp);
  for (const site of sites) for (const k of [0.5, 1]) {
    const camera = new PerspectiveCamera(60, 1.55, 0.1, 3000);
    const [x, z] = site === ramp ? [approach.p[0]/10, approach.p[1]/10] : idx.hotspots.find(h => h.id === site)!.pos;
    const p = camera.position.set(x, height(x, z) + 1, z);
    camera.updateMatrixWorld();
    const tier = { name: k === 1 ? "high" : "low" } as Tier;
    const dressing = new Dressing(idx, profiles, lanes, material, tier, walks, height);
    const space = dressing.traffic, trams = new Trams(profiles, material, space);
    const cars = new Cars(profiles, k, idx.hotspots.slice(1).map(h => h.pos), terrain.height, space);
    const crossings = new Crossings(idx.crossings ?? [], space, walks, height, dressing.occupied);
    const parked: OBB[] = [];
    const points = dressing["sets"].find(s => s.kind === "car")?.items ?? [];
    for (let i = 0; i < points.length; i += 4) {
      const [a, b, c, yaw] = points.slice(i, i + 4);
      if (Math.hypot(a - x, c - z) < 220) parked.push(box(new Matrix4().makeRotationY(yaw).setPosition(a, b, c), 0.88, 2.15));
    }
    let samples = 0, outside = 0, collisions = 0, moving = 0;
    const waits = new Map<number,number>();
    let tunnelSamples = 0, longest = 0;
    const frames = process.env.TRAFFIC_REPORT ? 900 : 250;
    for (let i = 0; i <= frames; i++) {
      const dt = i ? 0.1 : 0;
      trams.update(dt, null);
      cars.update(dt, null, p, k === 1 ? 1050 : 450, camera);
      crossings.update(dt, p, null, { draw() {} });
      const obstacles = parked.slice();
      for (const mv of trams.movers) if (mv.position.distanceToSquared(p) < 220 ** 2)
        obstacles.push(box(mv.matrix, 1.2, 3.25));
      for (const c of cars["cars"]) {
        if (p.distanceToSquared(c.mv.position) > 200 ** 2) {
          waits.delete(c.mv.id);
          continue;
        }
        const a = box(c.mv.matrix, c.bus ? 1.25 : 0.88, c.bus ? 6 : 2.15);
        const { road } = c.route.street;
        const span = road.below;
        if (span && c.s >= c.route.path.along[span[0]] && c.s <= c.route.path.along[span[1]]) {
          if (!tunnels.contains(a.center.x, a.center.z, false)) outside++;
          const wait = c.speed < 0.2 ? (waits.get(c.mv.id) ?? 0) + 1 : 0;
          waits.set(c.mv.id, wait);
          longest = Math.max(longest,wait);
          tunnelSamples++;
        } else {
          waits.delete(c.mv.id);
          if (!lanes.contains(a.center.x, a.center.z, false) && !lanes.contains(a.center.x, a.center.z, true)) outside++;
        }
        for (const b of obstacles) if (a.center.distanceToSquared(b.center) < 14 ** 2 && a.intersectsOBB(b)) collisions++;
        obstacles.push(a);
        samples++;
        if (i > frames - 30 && c.speed > 1) moving++;
      }
    }
    t.diagnostic(`${site} × ${k}, ${samples} samples, ${collisions} overlaps, ${outside} off-road centres`);
    if (site === ramp) {
      t.diagnostic(`${site} × ${k}, ${tunnelSamples} ramp and tunnel samples, longest stop ${longest/10} s`);
      if (process.env.TRAFFIC_REPORT) assert.ok(tunnelSamples > 0, "sample moving traffic on the underpass");
      assert.ok(longest < 150, "no sustained standstill on the ramp");
    }
    assert.ok(samples > 0 && moving > 0);
    assert.equal(collisions, 0);
    assert.equal(outside, 0);
  }
});
