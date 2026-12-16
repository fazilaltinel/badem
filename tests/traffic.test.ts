import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Group, InstancedMesh, Matrix4, MeshLambertMaterial, PerspectiveCamera, Vector3 } from "three";
import { OBB } from "three/addons/math/OBB.js";
import type { Tier } from "../src/engine/quality";
import { signalPhase, Signals } from "../src/life/signals";
import { Crossings } from "../src/life/crossings";
import { Dressing } from "../src/life/dressing";
import { Network, routePose } from "../src/life/driving";
import { RideModels } from "../src/life/twoWheelers";
import { Riders } from "../src/life/riders";
import { Body, RoadSpace } from "../src/life/roadSpace";
import { Cars, Trams } from "../src/life/traffic";
import { WalkSpace } from "../src/life/walks";
import { parseTile, terrainOf, type CityIndex } from "../src/world/data";
import { streetProfiles, surfaceHeight } from "../src/world/ground";
import { Builder } from "../src/world/geom";
import { corners, layCorner } from "../src/world/junctions";
import { Lanes } from "../src/world/lanes";
import { Streets } from "../src/world/streets";

const flat = terrainOf({ x0: 0, z0: 0, cell: 10, w: 2, h: 2 }, new Float32Array(4));
const road = (p: number[], c = 1) => streetProfiles({
  roads: [{ p, c, o: 1, n: 1, w: 40, l: 0 }] as CityIndex["roads"],
}, flat)[0];

test("crossing paint interrupts lane lines, and elevated roads add no surface kerbs", () => {
  const profiles = streetProfiles({
    roads:[{p:[0,-600,0,600],c:0,o:1,n:2,w:80,l:0}] as CityIndex["roads"],
    crossings:[[-60,-20,60,20]],
  },flat);
  assert.ok(profiles[0].np.some(Boolean));
  assert.ok(!profiles[0].np[0]);
  const fork = [road([0,-600,0,0]),road([0,0,0,600]),road([0,0,600,0])];
  for (const p of fork) p.section = new Uint8Array(p.pts.length*4).fill(20);
  const arcs = corners(fork,new Lanes(fork));
  assert.ok(arcs.some(a=>a.kerb && a.arc.length===5));
  assert.ok(fork[1].np[0]);
  for (const draw of [true,false]) {
    const b = new Builder({col:draw,wall:false,pat:false});
    for (const arc of arcs) layCorner(arc,flat,b,draw);
    assert.ok(b.triangles>0);
    assert.ok(b.build().attributes.position.array.every(Number.isFinite));
  }
  fork[2].bridge = true;
  assert.ok(!corners(fork,new Lanes(fork)).some(a=>a.kerb));
});

test("opposing signal groups clear before a new green or a pedestrian phase", () => {
  for (let t = 0; t < 188; t += 0.25) {
    const a = signalPhase(t,0,true,true), b = signalPhase(t,1,true,true);
    assert.ok(!a.light || !b.light);
    if (a.walkLeft > 0) assert.equal(a.light + b.light,0);
  }
  assert.equal(signalPhase(25,0,true,true).light,1);
  assert.equal(signalPhase(28,0,true,true).light,0);
  assert.equal(signalPhase(30,1,true,true).light,2);
  assert.equal(signalPhase(94,0,true,true).light,2);
});

test("a mapped approach brakes before the line, then releases without blocking the other direction", () => {
  const p = road([0,-400,0,0]);
  const idx = { signals: [{ x:0,z:0,dir:1,roads:[0] }] } as CityIndex;
  const signals = new Signals(idx,[p],new Lanes([p]),()=>0);
  const view = new Vector3();
  signals.update(29,view,100);
  assert.equal(signals.limit(p,31,1,2,0,8),0);
  assert.equal(signals.limit(p,31,-1,2,0,8),8);
  signals.update(1,view,100);
  assert.equal(signals.limit(p,31,1,2,0,8),8);
  assert.equal(signals.group.children.length,3);
  signals.update(1,new Vector3(500,0,0),100);
  assert.ok(signals.group.children.every(m => !m.visible));
});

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

test("rider batches scale with parts, then switch to two distant silhouettes", () => {
  const group = new Group(), models = new RideModels(group,30,new MeshLambertMaterial());
  const draw = (far: boolean) => {
    models.begin();
    for (let i=0;i<30;i++) models.draw(i%2 ? "moto" : "scooter",i,new Matrix4(),far,i,0.2,0.1,i%3===0,true,1);
    models.end();
    const visible = group.children.filter(m=>m.visible) as InstancedMesh[];
    for (const mesh of visible) {
      assert.ok(mesh.count<=mesh.instanceMatrix.count);
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    }
    return visible.length;
  };
  assert.ok(draw(false)<=10);
  assert.equal(draw(true),2);
  models.begin(); models.end();
  assert.ok(group.children.every(m=>!m.visible));
});

test("riders use connected lanes and skip quiet roads", () => {
  const streets = [road([0,0,0,900]),road([0,900,0,1800]),road([0,1800,0,2700])];
  const space = new RoadSpace();
  const network = new Network(streets);
  const riders = new Riders(network,space,[],(_,z)=>z>190,0.0095);
  const r = riders.rides[0];
  r.route = network.route(network.streets[0],true,0,false,0.62);
  r.s = r.route.path.length-14;
  const camera = new Vector3(0,0,90);
  for (let i=0;i<400;i++) riders.step(r,0.1,camera,null,false,()=>{});
  assert.equal(r.route.street.road,streets[1]);
  assert.ok(r.pos.z>165 && r.pos.z<180);
  assert.ok(!r.route.turn);
});

test("a scooter ending at a boulevard waits outside the through lanes", () => {
  const side = road([0,-900,0,0]), main = road([-900,0,0,0,900,0],0);
  main.plo.fill(-6); main.phi.fill(6);
  const network = new Network([side,main]);
  const fleet = new Riders(network,new RoadSpace(),[],()=>false,0.0095);
  const r = fleet.rides[0], camera = new Vector3();
  for (let i=0;i<300;i++) fleet.step(r,0.1,camera,null,false,()=>{});
  assert.ok(r.pos.z+r.body.length<-6);
  assert.equal(r.speed,0);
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

test("the car waits outside a turn until the downstream footprint is available", () => {
  const streets = [road([0,-2000,0,0]),road([0,0,2000,0])];
  const cars = new Cars(streets,1), c = cars["cars"][0];
  c.route = cars.network.route(cars.network.streets[0],true,0,false);
  c.s = c.route.path.length-18;
  routePose(c.route,c.s,false,cars["p"],cars["d"]);
  cars["commit"](c);
  const blocker = new Body("parked",1,2.2);
  cars.space.place(blocker,8,0,0,Math.PI/2);
  const view = new Vector3(0,2,0);
  for (let i=0;i<70;i++) cars.update(0.1,null,view,260);
  assert.ok(c.route.turn && c.s+c.body.length<=c.route.turn.at);
  assert.equal(c.speed,0);
  cars.space.remove(blocker);
  for (let i=0;i<70;i++) cars.update(0.1,null,view,260);
  assert.equal(c.route.street.road,streets[1]);
  assert.ok(c.mv.position.x>9);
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
  // Ramp views: the first approach of a reference route, and both mouths of each newly connected route
  // (where its own traversals and waits are counted).
  const approach = idx.underpasses![city === "ankara" ? 1 : 5];
  const ramps = new Map<string, { x: number; z: number; link?: number }>([[city === "ankara" ? "akay" : "taksim", { x: approach.p[0]/10, z: approach.p[1]/10 }]]);
  if (city === "ankara") for (const [slot, way] of [[10, "kugulu north"], [11, "kugulu south"]] as const) {
    const p = idx.underpasses![slot].p;
    ramps.set(`${way} entrance`, { x: p[0]/10, z: p[1]/10, link: slot });
    ramps.set(`${way} exit`, { x: p.at(-2)!/10, z: p.at(-1)!/10, link: slot });
  }
  const tunnels = new Lanes(profiles.flatMap(p => p.bore ? [p.bore.road] : []));
  sites.push(...ramps.keys());
  for (const site of sites) for (const k of [0.5, 1]) {
    const camera = new PerspectiveCamera(60, 1.55, 0.1, 3000);
    const ramp = ramps.get(site);
    const [x, z] = ramp ? [ramp.x, ramp.z] : idx.hotspots.find(h => h.id === site)!.pos;
    const link = ramp?.link === undefined ? undefined : profiles[idx.underpasses![ramp.link].from].bore;
    const before = new Set<number>(), through = new Set<number>();
    let linkWait = 0;
    const p = camera.position.set(x, height(x, z) + 1, z);
    camera.updateMatrixWorld();
    const tier = { name: k === 1 ? "high" : "low" } as Tier;
    const dressing = new Dressing(idx, profiles, lanes, material, tier, walks, height);
    const space = dressing.traffic, trams = new Trams(profiles, material, space);
    space.signals = new Signals(idx, profiles, lanes, height, dressing.occupied);
    const cars = new Cars(profiles, k, idx.hotspots.slice(1).map(h => h.pos), terrain.height, space);
    const calm = idx.hotspots.filter(h=>h.calm);
    const riders = new Riders(cars.network,space,idx.hotspots.slice(1).map(h=>h.pos),
      (x,z)=>calm.some(h=>Math.hypot(h.pos[0]-x,h.pos[1]-z)<h.calm!),1);
    if (site===sites[0] && k===1) {
      const near = riders.rides.filter(r => idx.hotspots.slice(1).some(h => Math.hypot(r.pos.x-h.pos[0],r.pos.z-h.pos[1])<300));
      const base = near.filter(r=>riders.rides.indexOf(r)<riders.baseCount).length;
      t.diagnostic(`${base} near destinations before local trips`);
      t.diagnostic(`${space.signals["heads"].length} heads, ${space.signals["crossings"].size} phased crossings, ${near.length} of ${riders.rides.length} rides near destinations`);
    }
    const crossings = new Crossings(idx.crossings ?? [], space, walks, height, dressing.occupied);
    const parked: OBB[] = [];
    const points = dressing["sets"].find(s => s.kind === "car")?.items ?? [];
    for (let i = 0; i < points.length; i += 4) {
      const [a, b, c, yaw] = points.slice(i, i + 4);
      if (Math.hypot(a - x, c - z) < 220) parked.push(box(new Matrix4().makeRotationY(yaw).setPosition(a, b, c), 0.88, 2.15));
    }
    const encountered = new Set<number>();
    let rideSamples = 0, samples = 0, outside = 0, collisions = 0, moving = 0;
    const waits = new Map<number,number>();
    let tunnelSamples = 0, longest = 0;
    const frames = process.env.TRAFFIC_REPORT ? 900 : 250;
    for (let i = 0; i <= frames; i++) {
      const dt = i ? 0.1 : 0;
      space.signals.update(dt, p, k === 1 ? 320 : 225);
      trams.update(dt, null);
      cars.update(dt, null, p, k === 1 ? 1050 : 450, camera);
      crossings.update(dt, p, null, { draw() {} });
      const obstacles = parked.slice();
      for (const mv of trams.movers) if (mv.position.distanceToSquared(p) < 220 ** 2)
        obstacles.push(box(mv.matrix, 1.2, 3.25));
      for (const r of riders.rides) {
        if (r.pos.distanceToSquared(p) > (k===1 ? 1095 : 495)**2) continue;
        riders.step(r,dt,p,null,false,()=>{});
        if (r.pos.distanceToSquared(p)>200**2) continue;
        const a = box(r.mv.matrix,r.body.width,r.body.length);
        for (const b of obstacles) if (a.center.distanceToSquared(b.center)<14**2 && a.intersectsOBB(b)) collisions++;
        obstacles.push(a);
        if (r.pos.distanceToSquared(p)<120**2) encountered.add(riders.rides.indexOf(r));
        rideSamples++;
        if (!lanes.contains(r.pos.x,r.pos.z,false) && !lanes.contains(r.pos.x,r.pos.z,true) &&
            !tunnels.contains(r.pos.x,r.pos.z,false)) outside++;
      }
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
          if (link && road === link.road) linkWait = Math.max(linkWait, wait);
        } else {
          waits.delete(c.mv.id);
          if (!lanes.contains(a.center.x, a.center.z, false) && !lanes.contains(a.center.x, a.center.z, true)) outside++;
        }
        for (const b of obstacles) if (a.center.distanceToSquared(b.center) < 14 ** 2 && a.intersectsOBB(b)) collisions++;
        obstacles.push(a);
        samples++;
        if (i > frames - 30 && c.speed > 1) moving++;
        // a traversal: the same car seen before the entrance and later past the exit of this link
        if (link && road === link.road) {
          if (c.s < c.route.path.along[link.entrance]) before.add(c.mv.id);
          else if (before.has(c.mv.id) && c.s > c.route.path.along[link.exit]) through.add(c.mv.id);
        }
      }
    }
    t.diagnostic(`${site} × ${k}, ${encountered.size} distinct rides within 120 m, ${[...encountered].filter(i=>i<riders.baseCount).length} from the base fleet`);
    t.diagnostic(`${site} × ${k}, ${samples} cars, ${rideSamples} rider samples, ${collisions} overlaps, ${outside} off-road centres`);
    if (ramp) {
      t.diagnostic(`${site} × ${k}, ${tunnelSamples} ramp and tunnel samples, longest stop ${longest/10} s`);
      if (link) t.diagnostic(`${site} × ${k}, ${through.size} traversals of the link, longest wait on it ${linkWait/10} s`);
      if (link && process.env.TRAFFIC_REPORT && k === 1) assert.ok(through.size > 0, "traffic passes through the new link");
      if (process.env.TRAFFIC_REPORT) assert.ok(tunnelSamples > 0, "sample moving traffic on the underpass");
      assert.ok(longest < 150, "no sustained standstill on the ramp");
    }
    assert.ok(samples > 0 && moving > 0);
    assert.equal(collisions, 0);
    assert.equal(outside, 0);
  }
});
