import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Vector3 } from "three";
import { buildUnderpasses } from "../pipeline/roads";
import { Physics } from "../src/game/physics";
import { Path } from "../src/life/path";
import { Body, overlaps } from "../src/life/roadSpace";
import { Network, routePose } from "../src/life/driving";
import { Cars } from "../src/life/traffic";
import { terrainOf, type CityIndex } from "../src/world/data";
import { makePortals, makeRoads, type RoadProfile } from "../src/world/ground";
import { Excavation } from "../src/world/excavation";

test("a gap between mapped nodes never becomes a driveable link", () => {
  const ways = [1,2,3].map(id => ({ type: "way" as const, id, nodes: [id*2,id*2+1],
    geometry: [], tags: { oneway: "yes" } }));
  assert.throws(() => buildUnderpasses({ lat: 0, lon: 0, kx: 1, kz: 1 }, ways, [], [[1,2,3]]), /Disconnected/);
});

test("an oblique cut removes the same area across terrain grid seams", () => {
  const cuts = new Excavation();
  cuts.add([[0,0,0], [0,0,2], [2,0,4], [2,0,2]]);
  for (const x of [0,1]) {
    const p = Float32Array.from([0,1,2,3,4].flatMap(z => [x,0,z,x+1,0,z]));
    const idx = Uint16Array.from([0,2,4,6].flatMap(i => [i,i+2,i+1,i+1,i+2,i+3]));
    const { kept, extra } = cuts.clip(p, idx, 2, 1)!;
    let area = kept.length/6;
    for (let i = 0; i < extra.length; i+=9) {
      area += ((extra[i+5]-extra[i+2])*(extra[i+6]-extra[i]) -
        (extra[i+3]-extra[i])*(extra[i+8]-extra[i+2]))/2;
    }
    assert.ok(Math.abs(area-2) < 1e-5);
  }
});

// A stationary rider holds a bus and two cars just inside each exit. Then
// keep the same footprint overhead while traffic climbs the ramp. Follow
// the same vehicles until the last vehicle clears the ramp.
function checkQueues(cars: Cars, profiles: RoadProfile[]) {
  const fleet = cars["cars"], network = cars["network"];
  const queue = [fleet.find(c => c.bus)!, ...fleet.filter(c => !c.bus).slice(0,2)];
  assert.ok(queue[0] && queue.length === 3);
  for (const c of fleet) cars.space.remove(c.body);
  fleet.splice(0, fleet.length, ...queue);
  const rider = new Body("ride", 0.4, 1.18);
  const stop = new Vector3(), dir = new Vector3();
  let count = 0, slowest = 0;
  for (const { bore } of profiles) {
    if (!bore) continue;
    const { road, exit, end } = bore;
    const street = network.streets.find(s => s.road === road)!;
    const lane = count % street.lanes;
    queue.forEach((c,i) => {
      c.route = network.route(street, true, lane, c.bus);
      c.home = street;
      c.lane = lane;
      c.s = c.route.path.along[exit] - [14,28,40][i];
      c.speed = 4; c.wait = 0;
      routePose(c.route, c.s, c.bus, c.mv.position, dir);
      const {x,y,z} = c.mv.position;
      cars.space.place(c.body,x,y,z,Math.atan2(dir.x,dir.z),c.speed);
    });
    const path = queue[0].route.path;
    path.sample(path.along[exit],stop,dir);
    const yaw = Math.atan2(dir.x,dir.z);
    cars.space.place(rider, stop.x, stop.y, stop.z, yaw);
    const before = queue.map(c => c.mv.position.clone());
    // 30 s to clear a standard ramp of about 75 m, and the time to drive any longer one (an open cut) at 5 m/s
    const limit = 420 + Math.ceil(Math.max(0, path.along[end]-path.along[exit]-75)/5*10);
    let frame = 0;
    for (; frame < limit; frame++) {
      if (frame === 120) {
        assert.ok(queue.every(c => c.speed < 0.2 && c.mv.position.distanceTo(stop) < 34), `queue did not form at ${street.a}`);
        cars.space.place(rider,stop.x,stop.y+5.6,stop.z,yaw);
      }
      cars.update(0.1,null,stop,450);
      for (let i = 0; i < queue.length; i++) {
        const c = queue[i];
        assert.ok(c.mv.position.distanceTo(before[i]) < 2, "queue must clear without recycling");
        before[i].copy(c.mv.position);
        assert.ok(!overlaps(c.body,rider));
        for (let j = 0; j < i; j++) assert.ok(!overlaps(c.body,queue[j].body));
      }
      if (frame > 120 && queue.every(c => c.route.street !== street || c.s > c.route.path.along[end])) break;
    }
    assert.ok(frame < limit, `queue did not clear at ${street.a}`);
    slowest = Math.max(slowest,(frame-120)/10);
    cars.space.remove(rider);
    count++;
  }
  return { count, slowest };
}

for (const city of ["ankara","istanbul"]) test(city+" through lanes have a continuous floor and overhead clearance", async ctx => {
  const dir = "public/data/"+city+"/";
  const idx: CityIndex = JSON.parse(readFileSync(dir+"index.json","utf8"));
  const buf = readFileSync(dir+"terrain.bin");
  const t = terrainOf(idx.terrain, Float32Array.from(new Int16Array(buf.buffer,buf.byteOffset,buf.length/2), v => v/10));
  const roads = makeRoads(idx, t, { apply: mat => mat });
  const net = new Network(roads.profiles,t.height,roads.lanes);
  const queues = checkQueues(new Cars(roads.profiles,0.5,[],t.height),roads.profiles);
  assert.equal(queues.count,idx.underpasses!.length);
  ctx.diagnostic(`${queues.count} queues cleared, longest ${queues.slowest} s after release`);
  const { collision, bridges, pavement, cuts } = roads.solids();
  const phys = await Physics.create(t, () => true, () => null, idx.tile, collision, [bridges,makePortals(idx,t)!], 0.1875, pavement, cuts);
  const down = new Vector3(0,-1,0), pos = new Vector3();
  assert.equal(idx.underpasses?.length, city === "ankara" ? 12 : 6);
  // Kuğulu Park, both directions: their mouths open and no headwall is left at any of them. Southbound,
  // the roof ends at 7168,15929 and an open cut climbs to Cinnah Caddesi.
  if (city === "ankara") {
    const [north, south] = [idx.underpasses![10], idx.underpasses![11]];
    assert.deepEqual([north.p.slice(0,2), north.p.slice(-2)], [[7506,15804], [7139,14205]]);
    assert.deepEqual([south.p.slice(0,2), south.p.slice(-2)], [[7064,14224], [6617,17782]]);
    assert.ok(north.open === undefined && south.open === 1);
    assert.deepEqual(south.p.slice(-4,-2), [7168,15929]);
    for (const [x,z] of [[7506,15804], [7139,14205], [7064,14224], [6617,17782]])
      assert.ok(!idx.portals?.some(p => p[0] === x && p[1] === z));
  }
  assert.ok(roads.openings.length <= idx.underpasses!.length / 2, `${roads.openings.length} passage meshes`);
  for (const link of idx.underpasses!) {
    const {road,start,end,entrance,exit} = roads.profiles[link.from].bore!;
    ctx.diagnostic(`approach ${link.from}`);
    const street = net.streets.find(s => s.road === road)!;
    assert.ok(street && street.bus);
    for (const i of [entrance,exit])
      assert.ok(!idx.portals?.some(([x,z]) => Math.hypot(x/10-road.pts[i][0],z/10-road.pts[i][1]) < 0.2));
    const mid = road.pts[(entrance+exit)>>1];
    phys.ensureAround(mid[0],mid[1],true);
    const centre = Path.fromProfile(road);
    centre.sample(centre.along[entrance]+2,pos);
    const spot = phys.openSpot(pos);
    assert.ok(spot && spot.distanceTo(pos) < 0.15, "a tap inside the opening stays on the lower level");
    const upper = phys.openSpot(pos.clone().setY(t.height(pos.x,pos.z)));
    assert.ok(upper && upper.y > pos.y+4.5, "the crossing above is still walkable");

    centre.sample(centre.along[start]-1,pos);
    phys.teleport(pos.clone().setY(pos.y+0.22));
    for (let s = centre.along[start]-1; s <= centre.along[end]+1; s += 0.15) {
      centre.sample(s,pos);
      const delta = pos.clone().sub(phys.position);
      delta.y = -0.065;
      phys.move(delta);
      assert.ok(phys.position.distanceTo(pos) < 0.35, `blocked at ${pos.toArray()} vs ${phys.position.toArray()}`);
    }
    // Follow individual vehicles on an isolated link. A recycled car cannot
    // count as a through trip by disappearing at one portal and reappearing.
    const cars = new Cars([roads.profiles[link.from],roads.profiles[link.to]],2,[],t.height);
    const entered = new Set<number>(), passed = new Set<number>();
    const previous = cars.movers.map(m => m.position.clone());
    const mouth = centre.pts[entrance], far = centre.pts[exit];
    for (let i = 0; i < 1000 && !passed.size; i++) {
      cars.update(0.1, upper, pos, 1200);
      cars.movers.forEach(({id,position}, j) => {
        if (previous[j].distanceTo(position) > 2) entered.delete(id);
        if (position.distanceTo(mouth) < 5) entered.add(id);
        if (entered.has(id) && position.distanceTo(far) < 5) passed.add(id);
        previous[j].copy(position);
      });
    }
    assert.ok(passed.size, `no through trip from approach ${link.from}`);
    let samples = 0;
    for (let lane = 0; lane < road.lanes; lane++) {
      const route = net.route(street,true,lane,true);
      net.plan(route,lane,true,()=>0);
      assert.ok(route.turn, `no bus exit from ${link.from} lane ${lane}`);
      const {path} = route;
      assert.ok(Number.isFinite(path.length) && path.along[end] - path.along[start] > 100);
      for (let s = path.along[start]-1; s < path.along[end]+1; s += 0.75) {
        path.sample(s,pos);
        const hit = phys.ray(pos.clone().setY(pos.y+3.65),down,4.2);
        assert.ok(hit && Math.abs(pos.y-hit.point.y)<0.18,
          `lane ${lane} at ${pos.toArray()} floor ${hit?.point.y}`);
        samples++;
      }
    }
    assert.ok(samples > 100 * road.lanes);
    ctx.diagnostic(`${samples} lane probes over ${Math.round(road.along[end]-road.along[start])} m`);
  }
  // The first passages keep their cap. Kuğulu's pair, 800 m from any other and drawn apart (so culled
  // wherever it cannot be seen), is measured on its own: 3,458 triangles, the southbound open cut included.
  const count = (m: (typeof roads.openings)[number]) => m.geometry.attributes.position.count/3;
  const kugulu = city === "ankara" ? roads.openings.find(m => {
    m.geometry.computeBoundingSphere();
    return m.geometry.boundingSphere!.distanceToPoint(new Vector3(750.6,0,1580.4).setY(m.geometry.boundingSphere!.center.y)) <= 0;
  }) : undefined;
  if (city === "ankara") assert.ok(kugulu && count(kugulu) < 3600, `Kuğulu passages ${kugulu && count(kugulu)} triangles`);
  const triangles = roads.openings.filter(m => m !== kugulu).reduce((n,m) => n + count(m), 0);
  assert.ok(triangles < 15000);
  ctx.diagnostic(`${triangles} triangles in ${roads.openings.length - (kugulu ? 1 : 0)} other passage meshes` +
    (kugulu ? `, Kuğulu ${count(kugulu)}` : ""));
});
