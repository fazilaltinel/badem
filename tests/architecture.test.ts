import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { architecture, block } from "../src/world/architecture";
import { setBazaar } from "../src/world/bazaar";
import { buildTile, type Level } from "../src/world/buildings";
import { parseTile, terrainOf, type BuildingRec, type CityIndex } from "../src/world/data";
import { pointIn } from "../src/world/footprint";
import { Builder } from "../src/world/geom";
import { onRoof, rooftop } from "../src/world/rooftops";
import { Streets } from "../src/world/streets";
import { KIND, ROOF, STYLE } from "../src/world/styles";

const idx = {
  terrain: { x0: -50, z0: -50, cell: 10, w: 11, h: 11 },
  roads: [{ c: 0, w: 80, p: [-300, -65, 300, -65], b: 0, l: 0 }],
  hotspots: [{ id: "atakule", pos: [0, 0] }],
} as CityIndex;
const rec: BuildingRec = {
  base: 20, top: 35, floors: 4, seed: 1, style: STYLE.apartman, kind: KIND.none,
  roof: ROOF.flat, roofH: 0, rings: [[[-9, 0], [-9, 8], [9, 8], [9, 0]]],
};

test("local finishes preserve landmarks, explicit building types and roof shapes", () => {
  assert.equal(architecture(rec), undefined);
  assert.equal(architecture({ ...rec, kind: KIND.galata }, "galata"), undefined);
  assert.equal(architecture({ ...rec, style: STYLE.wooden }, "sultanahmet"), undefined);
  const streets = new Streets(idx, () => 20);
  streets.areas.set(block(0, 4), "sultanahmet");
  const tiled = Array.from({ length: 50 }, (_, seed) => ({ ...rec, seed }))
    .find(r => architecture(r, "sultanahmet")?.tiled)!;
  const maxY = (r: BuildingRec) => {
    const g = buildTile([r], 1, streets)!;
    g.computeBoundingBox();
    return g.boundingBox!.max.y;
  };
  // The parapet still rises above an explicitly flat roof.
  assert.ok(maxY(tiled) < rec.top + 1);
  assert.ok(maxY({ ...tiled, roof: ROOF.auto }) > rec.top + 1);
});

test("one residential doorway on level pavement, none over steep drops or mapped displays", () => {
  const streets = new Streets(idx, () => 20);
  const tags = (s: Streets, r: BuildingRec, lv: Level) => {
    const a = buildTile([r], lv, s)!.attributes.aPat;
    let doors = 0, displays = 0;
    for (let i = 0; i < a.count; i++) {
      if (a.getW(i) % 2048 >= 1000) doors++;
      if (a.getZ(i) < 0) displays++;
    }
    return [doors, displays];
  };
  assert.deepEqual(tags(streets, rec, 0), [0, 0]);
  const slope = new Streets(idx, x => 24 + x * 0.4);
  streets.shops.set("90,0,-90,0", "avenue");
  for (const lv of [1, 2] as const) {
    assert.deepEqual(tags(streets, rec, lv), [6, 0]);
    assert.deepEqual(tags(slope, rec, lv), [0, 0]);
    assert.deepEqual(tags(streets, { ...rec, kind: KIND.shops }, lv), [0, 6]);
  }
});

test("projecting bays cover whole columns of the façade at both visible detail levels", () => {
  const streets = new Streets(idx, () => 20);
  streets.areas.set(block(0, 4), "istiklal");
  let checked = 0;
  for (let seed = 0; seed < 50; seed++) for (const lv of [1, 2] as const) {
    const { aPat, position: p } = buildTile([{ ...rec, seed }], lv, streets)!.attributes;
    let pitch = 0;
    for (let i = 0; i < p.count; i += 3) {
      if (p.getX(i) <= p.getX(i + 1) || aPat.getX(i) < 16) continue;
      if (p.getZ(i) === 0) pitch = 18 / Math.floor(aPat.getX(i) / 16);
      if (p.getZ(i) >= 0) continue;
      assert.ok(pitch > 0);
      for (const edge of [p.getX(i) + 0.08, p.getX(i + 1) - 0.08]) {
        const column = (edge + 9) / pitch;
        assert.ok(Math.abs(column - Math.round(column)) < 1e-5);
      }
      checked++;
    }
  }
  assert.ok(checked > 20);
});

test("equipment has a base on the roof and stays clear of courtyards and concave corners", () => {
  const rings: BuildingRec["rings"] = [
    [[0, 0], [0, 18], [12, 18], [12, 8], [22, 8], [22, 0]],
    [[4, 4], [8, 4], [8, 10], [4, 10]],
  ];
  assert.ok(onRoof(rings, 2, 2, 1));
  for (const [x, z] of [[6, 6], [3.5, 6], [11.4, 7.4], [18, 12], [21.5, 4]])
    assert.ok(!onRoof(rings, x, z, 1));
  let built = 0;
  for (let seed = 0; seed < 50; seed++) {
    const b = new Builder();
    rooftop(b, { ...rec, rings, seed }, 272);
    if (b.empty) continue;
    built++;
    const p = b.build().attributes.position;
    let low = Infinity;
    for (let i = 0; i < p.count; i++) {
      assert.ok(pointIn(p.getX(i), p.getZ(i), rings[0]));
      assert.ok(!pointIn(p.getX(i), p.getZ(i), rings[1]));
      low = Math.min(low, p.getY(i));
    }
    assert.equal(low, rec.top);
  }
  assert.ok(built > 25);
});

test("seven reference tiles render at all detail levels within the combined building budget", t => {
  const totals = [0, 0, 0];
  for (const [city, keys] of Object.entries({
    ankara: ["3_4", "1_-3", "1_12", "1_-12"], istanbul: ["0_-7", "1_-10", "1_2"],
  })) {
    const dir = `public/data/${city}/`;
    const bytes = (name: string) => {
      const b = readFileSync(dir + name);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    };
    const index: CityIndex = JSON.parse(readFileSync(dir + "index.json", "utf8"));
    setBazaar(index);
    const terrain = terrainOf(index.terrain, Float32Array.from(new Int16Array(bytes("terrain.bin")), v => v / 10));
    const s = new Streets(index, terrain.height);
    const worker = new Streets({ roads: index.roads, terrain: index.terrain } as CityIndex,
      terrain.height, structuredClone(s.shops), structuredClone(s.areas));
    const areas = city === "ankara" ? ["tunali", "kizilay", "cankaya", "ulus"] : ["galata", "istiklal", "sultanahmet"];
    const report = process.env.ARCHITECTURE_REPORT === "1";
    const all = [0, 0, 0], peak = [0, 0, 0];
    for (const key of report ? index.tiles : keys) {
      const i = keys.indexOf(key);
      const recs = parseTile(bytes(`tiles/${key}.bin`), key, index.tile);
      if (i >= 0) assert.ok(recs.some(r => s.areas.get(block(...r.rings[0][0])) === areas[i]), key);
      const counts = ([0, 1, 2] as const).map(lv => {
        const g = buildTile(recs, lv, worker)!;
        assert.ok(Number.isFinite(g.boundingSphere!.radius));
        if (i >= 0 && lv === 1) {
          const local = buildTile(recs, lv, s)!;
          assert.deepEqual(g.attributes.aPat.array, local.attributes.aPat.array);
          assert.deepEqual(g.attributes.color.array, local.attributes.color.array);
        }
        const triangles = g.attributes.position.count / 3;
        if (i >= 0) totals[lv] += triangles;
        all[lv] += triangles;
        peak[lv] = Math.max(peak[lv], triangles);
        return triangles;
      });
      if (i >= 0) t.diagnostic(`${city} ${key} ${areas[i]} ${counts.join(" / ")}`);
    }
    if (report) t.diagnostic(`${city} ${index.tiles.length} tiles, total ${all.join(" / ")}, peak ${peak.join(" / ")}`);
  }
  t.diagnostic(`Building triangles, far / lite / full  ${totals.join(" / ")}`);
  // Same seven tiles at 4129016. Recheck the sample if map coverage changes.
  assert.ok(totals[0] <= 8570 && totals[1] <= 16122 && totals[2] <= 71280);
});
