// Builds a city's game data (terrain, ground, buildings, streets, features) from the fetched OSM and elevation data.
//   npm run build:map -- istanbul [--refresh]
import { mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { cities } from "../cities";
import { landPolygons } from "./coast";
import { fetchOsm, type OsmElement } from "./fetch";
import { makeProjection, pointInRing, project, signedArea, type Pt } from "./geo";
const dm = (v: number) => Math.round(v * 10);
import { paintGround } from "./ground";
import { buildBuildings, KIND, packTile, resolveParts, ROOF, STYLE, type Building } from "./buildings";
import { toLine, toPolys } from "./osm";
import { buildUnderpasses, buildCrossings, buildPortals, buildRoads, buildTrees, moveNodes, splitApproaches, ROAD_CLASS } from "./roads";
import { buildTerrain, sample } from "./terrain";
import { buildOuter } from "./outer";
import { covers, fitPlan, modelPlan } from "./landmarks";
import { fitStreets } from "./clearance";
import { planting } from "./planting";
import { terrainOf } from "../src/world/data";
import { Lanes } from "../src/world/lanes";

const TILE = 250;
const GROUND_RES = 3;

const city = cities[process.argv[2] ?? "istanbul"];
if (!city) throw new Error("unknown city");
const out = `public/data/${city.id}`;
const t0 = Date.now();

const osm = await fetchOsm(city, process.argv.includes("--refresh"));
const proj = makeProjection(city);
moveNodes(proj, osm.streets, city.nodeShift ?? {});
const [s, w, n, e] = city.bbox;
const [x0, z1] = project(proj, s, w), [x1, z0] = project(proj, n, e);
const box = { x0: Math.floor(x0), z0: Math.floor(z0), x1: Math.ceil(x1), z1: Math.ceil(z1) };
console.log(`extent ${(box.x1 - box.x0) | 0} × ${(box.z1 - box.z0) | 0} m`);

// areas cut out of the detailed city (left to the simple far city, which draws them like the rest of it):
// whatever stands, runs or grows mostly inside them is dropped here, before anything is built from it
const cuts = (city.cut ?? []).map((r) => r.map(([la, lo]) => project(proj, la, lo)));
const inCut = (x: number, z: number) => cuts.some((r) => pointInRing(x, z, r));
if (cuts.length) {
  const centreOf = (el: OsmElement): [number, number] | null => {
    const pts = el.geometry ?? el.members?.flatMap((m) => m.geometry ?? []) ?? (el.lat != null ? [{ lat: el.lat, lon: el.lon! }] : []);
    const ok = pts.filter(Boolean);
    if (!ok.length) return null;
    return project(proj, ok.reduce((a, q) => a + q.lat, 0) / ok.length, ok.reduce((a, q) => a + q.lon, 0) / ok.length);
  };
  for (const k of Object.keys(osm)) {
    if (k === "admin") continue; // (boundaries name the plates outside it too)
    const before = osm[k].length;
    osm[k] = osm[k].filter((el) => {
      if (el.tags?.natural === "coastline") return true;
      if (k === "streets" && el.geometry?.length) {
        // a street is dropped if most of it lies in the cut (one crossing its edge stays, ending there)
        const inside = el.geometry.filter((q) => q && inCut(...project(proj, q.lat, q.lon))).length;
        return inside < el.geometry.length / 2;
      }
      const c = centreOf(el);
      return !c || !inCut(c[0], c[1]);
    });
    if (osm[k].length !== before) console.log(`cut: ${before - osm[k].length} ${k}`);
  }
}

// 1. coast → land
const coastWays = osm.ground.filter((el) => el.tags?.natural === "coastline").map((el) => toLine(proj, el));
const { land, coast } = landPolygons(coastWays, box);
console.log(`land polygons: ${land.length}, coast pieces: ${coast.length}`);

// 2. ground texture
const groundEls = [...osm.ground, ...osm.streets.filter((el) => el.tags?.man_made || (el.tags?.highway === "pedestrian" && el.tags?.area === "yes"))];
const parkNames = new Set(city.planting?.map(p => p.name));
const ground = paintGround(proj, box, land, groundEls, GROUND_RES, parkNames);

// 3. terrain: ground-only heights; land at least 1.6 m above the sea, sea pinned to that level
const terrain = await buildTerrain(city, proj, box, 10);
// (ponds and pools are holes in the land mask too, but they keep the ground's height: only the sea is
// pinned to sea level, or an inland city's ponds would be pits hundreds of metres deep)
const inlandWater = osm.ground.filter((el) => el.tags?.natural === "water" || el.tags?.landuse === "basin" || el.tags?.landuse === "reservoir")
  .flatMap((el) => toPolys(proj, el)).map((p) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of p.outer) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return { ring: p.outer, x0: x0 - 15, z0: z0 - 15, x1: x1 + 15, z1: z1 + 15 };
  });
const nearInlandWater = (x: number, z: number) => inlandWater.some((w) => x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1);
for (let j = 0; j < terrain.h; j++) for (let i = 0; i < terrain.w; i++) {
  const k = j * terrain.w + i;
  const x = box.x0 + i * terrain.cell, z = box.z0 + j * terrain.cell;
  terrain.data[k] = ground.isLand(x, z) || (land.length && nearInlandWater(x, z) && land.some((r) => pointInRing(x, z, r))) ? Math.max(terrain.data[k], 1.6) : 1.6;
}

// At small ornamental ponds the elevation grid follows the hillside straight
// through the water. Level the bank and ease it back into the park paths.
const parkRings = osm.ground.filter(e => e.tags?.name && parkNames.has(e.tags.name))
  .flatMap(e => toPolys(proj, e).map(p => p.outer));
const terraces = (city.terraces ?? []).map(tr => ({
  ring: tr.ring.map(([la, lo]) => project(proj, la, lo)), height: tr.height, bank: 0,
}));
for (const { ring } of inlandWater) {
  if (Math.abs(signedArea(ring)) < 20 || !parkRings.some(p => ring.every(([x, z]) => pointInRing(x, z, p)))) continue;
  terraces.push({ ring, height: undefined, bank: terrain.cell });
}
for (const { ring: r, height, bank } of terraces) {
  const inside: number[] = [];
  for (let j = 0; j < terrain.h; j++) for (let i = 0; i < terrain.w; i++) {
    if (pointInRing(box.x0 + i * terrain.cell, box.z0 + j * terrain.cell, r)) inside.push(j * terrain.w + i);
  }
  if (!inside.length) continue;
  const level = height ?? inside.reduce((a, k) => a + terrain.data[k], 0) / inside.length;
  for (const k of inside) terrain.data[k] = level;
  // round it, the ground eases back to the hillside over 30 m (one cell would be a ramp a path folds over)
  const BLEND = bank ? 16 : 30;
  const dist = (x: number, z: number) => {
    let d = Infinity;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, az] = r[j], [bx, bz] = r[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      d = Math.min(d, Math.hypot(ax + dx * u - x, az + dz * u - z));
    }
    return d;
  };
  let eased = 0;
  for (let j = 0; j < terrain.h; j++) for (let i = 0; i < terrain.w; i++) {
    const x = box.x0 + i * terrain.cell, z = box.z0 + j * terrain.cell;
    if (pointInRing(x, z, r)) continue;
    const d = Math.max(0, dist(x, z) - bank);
    if (d >= BLEND) continue;
    const t = d / BLEND, w = t * t * (3 - 2 * t), k = j * terrain.w + i;
    terrain.data[k] = level + (terrain.data[k] - level) * w;
    eased++;
  }
  console.log(`terrace: ${inside.length} cells at ${level.toFixed(1)} m, ${eased} eased round it`);
}

// 4. buildings
// the cached OSM may cover a larger area than the box: keep what stands inside it
const inBox = ([x, z]: [number, number]) => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1;
const gone = new Set(city.gone ?? []);
const retag = city.retag ?? {};
const shift = city.shift ?? {};
const moved = (e: (typeof osm.buildings)[number]) => {
  const d = shift[e.id];
  if (!d || !e.geometry) return e;
  const dlat = d[0] / 111320, dlon = d[1] / (111320 * Math.cos((city.origin.lat * Math.PI) / 180));
  return { ...e, geometry: e.geometry.map((p) => ({ lat: p.lat + dlat, lon: p.lon + dlon })) };
};
const buildings = resolveParts(buildBuildings(proj, osm.buildings.filter((e) => !gone.has(e.id)).map((e) => moved(retag[e.id] ? { ...e, tags: { ...e.tags, ...retag[e.id] } } : e)), terrain)).filter((b) => inBox(b.c));
// Ottoman quarters (Sultanahmet's hotel streets): the smaller buildings painted timber houses, up to four storeys
for (const ring of city.ottoman ?? []) {
  const r = ring.map(([la, lo]) => project(proj, la, lo));
  let n = 0;
  for (const b of buildings) {
    if ((b.style !== STYLE.apartman && b.style !== STYLE.commercial) || b.kind || !pointInRing(b.c[0], b.c[1], r)) continue;
    if (Math.abs(signedArea(b.rings[0])) > 420) continue; // (the big blocks, the old courthouse, stay as they are)
    b.style = STYLE.wooden;
    b.floors = Math.min(b.floors, 4);
    b.top = Math.min(b.top, b.base + b.floors * 3.0 + 0.6);
    n++;
  }
  console.log(`ottoman quarter: ${n} houses`);
}
// old quarters inside walls (Ankara's citadel): two-storey timber houses, not apartment blocks
for (const ring of city.oldTowns ?? []) {
  const r = ring.map(([la, lo]) => project(proj, la, lo));
  let n = 0;
  for (const b of buildings) {
    if ((b.style !== STYLE.apartman && b.style !== STYLE.commercial) || b.kind || !pointInRing(b.c[0], b.c[1], r)) continue;
    b.style = STYLE.wooden;
    b.floors = Math.min(b.floors, 2);
    b.top = Math.min(b.top, b.base + b.floors * 2.9 + 0.6);
    n++;
  }
  console.log(`old town: ${n} houses`);
}

// quarters of restored old houses: whitewashed two-storey houses under red tiled hipped roofs
for (const ring of city.restored ?? []) {
  const r = ring.map(([la, lo]) => project(proj, la, lo));
  let n = 0;
  for (const b of buildings) {
    if ((b.style !== STYLE.apartman && b.style !== STYLE.commercial && b.style !== STYLE.wooden) || b.kind || !pointInRing(b.c[0], b.c[1], r)) continue;
    if (Math.abs(signedArea(b.rings[0])) > 900) continue;
    b.style = STYLE.wooden;
    b.kind = KIND.restored;
    b.floors = Math.min(b.floors, 2);
    b.top = Math.min(b.top, b.base + b.floors * 3.1 + 0.6);
    n++;
  }
  console.log(`restored quarter: ${n} houses`);
}

// Anıtkabir is mapped pillar by pillar, with its roof slab as one more piece: whatever stands inside the
// Hall of Honour's outline is part of it (plain travertine, no windows or tiled roofs)
for (const hall of buildings.filter((b) => b.kind === KIND.anitkabir && b.style !== STYLE.part)) {
  for (const b of buildings) {
    if (b === hall || b.kind === KIND.anitkabir) continue;
    if (pointInRing(b.c[0], b.c[1], hall.rings[0])) { b.kind = KIND.anitkabir; b.style = STYLE.part; b.roof = ROOF.flat; }
  }
}
// Atakule is mapped as a tower part and its shaft as another: one tower, drawn once (from the widest)
for (const tower of buildings.filter((b) => b.kind === KIND.atakule)) {
  for (const b of buildings) if (b !== tower && b.kind !== KIND.atakule && pointInRing(b.c[0], b.c[1], tower.rings[0]) && b.top - b.base > 30) b.kind = KIND.atakule;
}

// The Grand Bazaar is mapped as a covered market area with no buildings inside: one low block whose roof
// the client draws as the real roofscape (src/world/bazaar.ts): barrel vaults over the inner streets, rows
// of small domes over the shops, and the two bedestens standing a little higher under their lead dome grids.
const bazaarOutlines: Pt[][] = [];
for (const el of osm.ground) {
  if (!/^Kapalı ?[Çç]arşı$/.test(el.tags?.name ?? "")) continue;
  for (const p of toPolys(proj, el)) {
    let gmin = Infinity, gsum = 0;
    for (const [x, z] of p.outer) { const g = sample(terrain, x, z); gmin = Math.min(gmin, g); gsum += g; }
    let cx = 0, cz = 0;
    for (const [x, z] of p.outer) { cx += x; cz += z; }
    bazaarOutlines.push(p.outer);
    buildings.push({
      id: el.id, style: STYLE.stone, floors: 2, base: gmin, top: gsum / p.outer.length + 8, roof: ROOF.bazaar, roofH: 0, kind: 0, raised: false,
      seed: el.id % 32767, rings: [p.outer, ...p.holes], c: [cx / p.outer.length, cz / p.outer.length],
    });
  }
}
const inBazaar = (x: number, z: number) => bazaarOutlines.some((o) => pointInRing(x, z, o));
// the bedestens: their own blocks, 3 m above the bazaar roof; the shop buildings mapped inside them go
const bazaarTop = buildings.find((b) => b.roof === ROOF.bazaar)?.top ?? 0;
const bedestens = osm.features.filter((el) => /Bedesten$/.test(el.tags?.name ?? "") && el.tags?.amenity === "marketplace").flatMap((el) => toPolys(proj, el).map((p) => ({ el, p })));
for (let i = buildings.length - 1; i >= 0; i--) {
  const b = buildings[i];
  if (b.roof !== ROOF.bazaar && bedestens.some(({ p }) => pointInRing(b.c[0], b.c[1], p.outer))) buildings.splice(i, 1);
}
for (const { el, p } of bedestens) {
  let gmin = Infinity, cx = 0, cz = 0;
  for (const [x, z] of p.outer) { gmin = Math.min(gmin, sample(terrain, x, z)); cx += x; cz += z; }
  buildings.push({
    id: el.id, style: STYLE.stone, floors: 2, base: gmin, top: Math.max(bazaarTop, gmin + 8) + 3, roof: ROOF.bedesten, roofH: 0, kind: 0, raised: false,
    seed: el.id % 32767, rings: [p.outer], c: [cx / p.outer.length, cz / p.outer.length],
  });
}
// the bazaar's inner streets (mapped as building passages): the vaults run along them
const bazaarStreets: number[][] = [];
for (const el of osm.streets) {
  const t = el.tags ?? {};
  if (el.type !== "way" || !/^(pedestrian|footway|living_street|service)$/.test(t.highway ?? "")) continue;
  const line = toLine(proj, el);
  if (line.length < 2) continue;
  const inside = line.filter(([x, z]) => inBazaar(x, z)).length;
  if (inside < line.length * 0.5) continue;
  bazaarStreets.push(line.flatMap(([x, z]) => [dm(x), dm(z)]));
}
console.log(`grand bazaar: ${bazaarOutlines.length} outline, ${bedestens.length} bedestens, ${bazaarStreets.length} vaulted streets`);

// Ponds and pools: inland water, cut out of the ground texture; the client draws their surface (and puts
// swans on the ones in Kuğulu Park, "the park with swans")
const swanParks = osm.ground.filter((el) => /Kuğulu/.test(el.tags?.name ?? "") && el.tags?.leisure === "park").flatMap((el) => toPolys(proj, el));
const ponds: { p: number[]; swans?: 1 }[] = [];
for (const el of osm.ground) {
  const t = el.tags ?? {};
  if (!(t.natural === "water" || t.landuse === "basin" || t.landuse === "reservoir") || t.building) continue; // (a fountain kiosk is no pond)
  for (const poly of toPolys(proj, el)) {
    const ring = poly.outer;
    if (Math.abs(signedArea(ring)) < 20 || !ring.some(inBox)) continue;
    let cx = 0, cz = 0;
    for (const [x, z] of ring) { cx += x; cz += z; }
    cx /= ring.length; cz /= ring.length;
    const swans = swanParks.some((pk) => pointInRing(cx, cz, pk.outer));
    ponds.push({ p: ring.flatMap(([x, z]) => [dm(x), dm(z)]), ...(swans ? { swans: 1 as const } : {}) });
  }
}
console.log(`ponds: ${ponds.length} (${ponds.filter((p) => p.swans).length} with swans)`);

// The Blue Mosque, drawn from its real plan rather than its OSM parts (whose heights are exaggerated: the central
// dome is 64 m instead of 43). Its six minarets fix the plan: four round the hall, two at the courtyard's far corners.
const blueMosque: number[] | null = (() => {
  const el = osm.buildings.find((e) => /^Sultan ?[Aa]hmet Cami/.test(e.tags?.name ?? ""));
  if (!el) return null;
  const poly = toPolys(proj, el)[0];
  if (!poly) return null;
  let mx = 0, mz = 0;
  for (const [x, z] of poly.outer) { mx += x; mz += z; }
  mx /= poly.outer.length; mz /= poly.outer.length;
  const mins = buildings.filter((b) => b.style === STYLE.minaret && b.roof === ROOF.pyramidal && Math.hypot(b.c[0] - mx, b.c[1] - mz) < 170)
    .sort((a, b) => Math.hypot(a.c[0] - mx, a.c[1] - mz) - Math.hypot(b.c[0] - mx, b.c[1] - mz)).slice(0, 6);
  if (mins.length !== 6) { console.warn(`blue mosque: ${mins.length} minarets, keeping the OSM parts`); return null; }
  // the hall's four: the four with the smallest sum of distances to the other three of a near-square
  let best: Building[] = [], bestErr = Infinity;
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) for (let d = c + 1; d < 6; d++) {
    const q = [mins[a], mins[b], mins[c], mins[d]];
    const ds: number[] = [];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) ds.push(Math.hypot(q[i].c[0] - q[j].c[0], q[i].c[1] - q[j].c[1]));
    ds.sort((x, y) => x - y);
    const err = Math.abs(ds[0] - ds[3]) + Math.abs(ds[4] - ds[5]) + Math.abs(ds[4] - ds[0] * Math.SQRT2);
    if (err < bestErr) { bestErr = err; best = q; }
  }
  const yard = mins.filter((m) => !best.includes(m));
  const hx = best.reduce((a, m) => a + m.c[0], 0) / 4, hz = best.reduce((a, m) => a + m.c[1], 0) / 4;
  const yx = (yard[0].c[0] + yard[1].c[0]) / 2, yz = (yard[0].c[1] + yard[1].c[1]) / 2;
  let ux = hx - yx, uz = hz - yz;
  const ul = Math.hypot(ux, uz); ux /= ul; uz /= ul;               // from the courtyard to the qibla wall
  const vx = -uz, vz = ux;
  const halfHall = Math.max(...best.map((m) => Math.abs((m.c[0] - hx) * ux + (m.c[1] - hz) * uz))) - 2.5;
  const halfYard = Math.abs((yard[0].c[0] - yard[1].c[0]) * vx + (yard[0].c[1] - yard[1].c[1]) * vz) / 2 - 2.5;
  const yardDepth = ul - halfHall - 2.5;
  // the OSM parts and the turrets mapped as minarets go: the model draws them
  const inPlan = (x: number, z: number) => {
    const u = (x - hx) * ux + (z - hz) * uz, v = (x - hx) * vx + (z - hz) * vz;
    return u > -halfHall - yardDepth - 4 && u < halfHall + 6 && Math.abs(v) < Math.max(halfHall, halfYard) + 6;
  };
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i];
    if (mins.includes(b) || !inPlan(b.c[0], b.c[1])) continue;
    if (b.style === STYLE.part || b.style === STYLE.minaret || b.style === STYLE.mosque || b.kind === KIND.sultanahmet) buildings.splice(i, 1);
  }
  const g = Math.min(...best.map((m) => m.base));
  console.log(`blue mosque: hall ${(2 * halfHall).toFixed(0)} m, courtyard ${yardDepth.toFixed(0)} × ${(2 * halfYard).toFixed(0)} m`);
  return [dm(hx), dm(hz), Math.round(ux * 1000), Math.round(uz * 1000), dm(halfHall), dm(yardDepth), dm(halfYard), dm(g)];
})();

// Beyazıt Mosque (1506), drawn from its plan: a 40 m square hall under a 17 m dome (44 m high), a courtyard as big
// as the hall, and wings out to the two minarets. The mapped outline and dome give the centre and the qibla axis.
const beyazitMosque: number[] | null = (() => {
  const el = osm.buildings.find((e) => /^Beyazıt Cami/.test(e.tags?.name ?? "") && e.tags?.building === "mosque");
  const domeEl = el && osm.buildings.find((e) => e.tags?.["building:part"] === "dome" && e.type === "way" && toLine(proj, e).length > 8 &&
    toPolys(proj, el).some((p) => { const l = toLine(proj, e); const c = l.reduce((a, q) => [a[0] + q[0] / l.length, a[1] + q[1] / l.length], [0, 0]); return pointInRing(c[0], c[1], p.outer); }));
  if (!el || !domeEl) { console.warn("beyazıt mosque: plan not found, keeping the OSM outline"); return null; }
  const poly = toPolys(proj, el)[0];
  const dl = toLine(proj, domeEl);
  const [dx, dz] = dl.reduce((a, q) => [a[0] + q[0] / dl.length, a[1] + q[1] / dl.length], [0, 0]);
  const court = poly.holes.flat();
  if (!court.length) return null;
  const [cx, cz] = court.reduce((a, q) => [a[0] + q[0] / court.length, a[1] + q[1] / court.length], [0, 0]);
  let ux = dx - cx, uz = dz - cz;
  const ul = Math.hypot(ux, uz); ux /= ul; uz /= ul;
  // the mapped buildings it replaces (the outline and the dome); the minarets stay, at their real height
  const inside = (x: number, z: number) => pointInRing(x, z, poly.outer);
  let g = Infinity;
  for (let i = buildings.length - 1; i >= 0; i--) {
    const b = buildings[i];
    if (b.style === STYLE.minaret && Math.hypot(b.c[0] - dx, b.c[1] - dz) < 60) { b.top = b.base + 57; continue; }
    if (inside(b.c[0], b.c[1]) && (b.style === STYLE.mosque || b.style === STYLE.part || b.style === STYLE.canopy)) { g = Math.min(g, b.base); buildings.splice(i, 1); }
  }
  if (!isFinite(g)) g = sample(terrain, dx, dz);
  console.log(`beyazıt mosque: court ${ul.toFixed(0)} m before the dome`);
  return [dm(dx), dm(dz), Math.round(ux * 1000), Math.round(uz * 1000), dm(ul), dm(g)];
})();

// Landmark features drawn by src/world/features.ts
const anitHall = buildings.find((b) => b.kind === KIND.anitkabir && b.style !== STYLE.part);
const hallOf = ([x, z]: Pt) => !!anitHall && Math.hypot(anitHall.c[0] - x, anitHall.c[1] - z) < 450;
const num = (v?: string) => (v ? parseFloat(v.replace(",", ".")) : NaN);
const features: { t: string; h: number; p: number[]; name?: string; a?: number }[] = [];
for (const el of osm.features) {
  const t = el.tags ?? {};
  const line = el.type === "way" ? toLine(proj, el) : el.lat != null ? [project(proj, el.lat, el.lon!)] : [];
  if (!line.length) continue;
  const flat = line.flatMap(([x, z]) => [dm(x), dm(z)]);
  if (t.bridge === "aqueduct" || t.historic === "aqueduct") features.push({ t: "aqueduct", h: num(t.height) || 22, p: flat });
  else if (t.barrier === "city_wall" || (t.historic === "citywalls" && el.type === "way" && !t.building)) {
    const h = num(t.height) || (/Hipodrom/.test(t.name ?? "") ? 9 : /Galata/.test(t.name ?? "") ? 5 : 11);
    features.push({ t: "wall", h: Math.min(h, 16), p: flat });
  } else if (t.man_made === "obelisk" || t.historic === "obelisk") features.push({ t: "obelisk", h: num(t.height) || (el.type === "node" ? 6 : 18), p: flat, name: t.name });
  else if (t.historic === "column" || t.memorial === "column") features.push({ t: "column", h: /Gotlar/.test(t.name ?? "") ? 18.5 : /Yılanlı/.test(t.name ?? "") ? 5.5 : 10, p: flat, name: t.name });
  // Anıtkabir's ten towers (named points): drawn as the towers themselves
  else if (el.type === "node" && t.historic === "monument" && /Kulesi$/.test(t.name ?? "") && hallOf(line[0]))
    features.push({ t: "anittower", h: /Hürriyet|İstiklal/.test(t.name ?? "") ? 15 : 13.5, p: flat, name: t.name });
  // statues on pedestals: the equestrian ones (Ulus' Victory Monument) as horse and rider
  else if (el.type === "node" && t.name && (t.artwork_type === "statue" || t.memorial === "statue" || t.statue) && /Anıt|Heykel|Monument|Statue/i.test(t.name + (t.alt_name ?? "")))
    // which way it faces: OSM's direction, or for Ulus' monument west, towards the first parliament
    features.push({ t: t.statue === "equestrian" ? "equestrian" : "statue", h: num(t.height) || (t.statue === "equestrian" ? 10 : 7), p: flat, name: t.name, a: num(t.direction) || (/Zafer Anıtı/.test(t.name) ? 270 : undefined) });
}
if (anitHall) {
  const towers = features.filter((f) => f.t === "anittower");
  const head = towers.filter((f) => /Hürriyet|İstiklal/.test(f.name ?? "")).map((f) => [f.p[0] / 10, f.p[1] / 10] as Pt);
  const plazaTowers = towers.filter((f) => !/Hürriyet|İstiklal/.test(f.name ?? "")).map((f) => [f.p[0] / 10, f.p[1] / 10] as Pt);
  // the Lion Road, running from the two towers at its head to the plaza
  const road = osm.streets.find((el) => el.tags?.name === "Aslanlı Yol");
  if (road && head.length) {
    let line = toLine(proj, road);
    const hx = (head[0][0] + (head[1] ?? head[0])[0]) / 2, hz = (head[0][1] + (head[1] ?? head[0])[1]) / 2;
    if (Math.hypot(line[0][0] - hx, line[0][1] - hz) > Math.hypot(line[line.length - 1][0] - hx, line[line.length - 1][1] - hz)) line = line.reverse();
    features.push({ t: "lions", h: 0, p: line.flatMap(([x, z]) => [dm(x), dm(z)]) });
  }
  // the stairway from the plaza up to the Hall of Honour, on the side facing the plaza
  if (plazaTowers.length) {
    const px = plazaTowers.reduce((a, p) => a + p[0], 0) / plazaTowers.length, pz = plazaTowers.reduce((a, p) => a + p[1], 0) / plazaTowers.length;
    let dx = px - anitHall.c[0], dz = pz - anitHall.c[1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let ext = 0, wid = 0;
    for (const [x, z] of anitHall.rings[0]) { ext = Math.max(ext, (x - anitHall.c[0]) * dx + (z - anitHall.c[1]) * dz); wid = Math.max(wid, Math.abs(-(x - anitHall.c[0]) * dz + (z - anitHall.c[1]) * dx)); }
    const parts = buildings.filter((b) => b.kind === KIND.anitkabir && b.style === STYLE.part && b.top - b.base > 10);
    const podiumTop = parts.length ? Math.min(...parts.map((b) => b.base)) : anitHall.base + 5;
    const sx = anitHall.c[0] + dx * ext, sz = anitHall.c[1] + dz * ext;
    features.push({ t: "anitstairs", h: podiumTop, p: [dm(sx), dm(sz), dm(sx + dx * 14), dm(sz + dz * 14), dm(wid * 1.1)] });
    // the porticos round the plaza: drawn as colonnades, not as offices
    for (const b of buildings) {
      if (b.kind || b.style === STYLE.part) continue;
      const d = Math.hypot(b.c[0] - px, b.c[1] - pz);
      if (d < 120 && Math.hypot(b.c[0] - anitHall.c[0], b.c[1] - anitHall.c[1]) > 30) { b.kind = KIND.portico; b.style = STYLE.stone; b.roof = ROOF.flat; }
    }
    features.push({ t: "plaza", h: 0, p: [dm(px), dm(pz)] });
  }
}
if (blueMosque && !(city.landmarks ?? []).some((l) => l.replace === "sultanahmet")) features.push({ t: "bluemosque", h: blueMosque[7] / 10, p: blueMosque.slice(0, 7) });
if (beyazitMosque) features.push({ t: "beyazitmosque", h: beyazitMosque[5] / 10, p: beyazitMosque.slice(0, 5) });
console.log(`features: ${features.map((f) => f.t).join(", ")}`);

// Ferry lines (OSM route=ferry, real crossings over water) and terminals, for city life
const ferries: { name: string; p: number[] }[] = [];
const piers: number[] = [];
for (const el of osm.transit ?? []) {
  const t = el.tags ?? {};
  if (el.type === "way" && t.route === "ferry") {
    const line = toLine(proj, el);
    let len = 0;
    for (let i = 1; i < line.length; i++) len += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (len > 300 && len < 16000) ferries.push({ name: t.name ?? "", p: line.flatMap(([x, z]) => [dm(x), dm(z)]) });
  } else if (el.type === "node" && t.amenity === "ferry_terminal") {
    const [x, z] = project(proj, el.lat!, el.lon!);
    piers.push(dm(x), dm(z));
  }
}
console.log(`ferry lines: ${ferries.length}, terminals: ${piers.length / 2}`);
// where a park's monument is drawn from its own model (the German Fountain), the OSM building there goes
for (const pk of city.parks ?? []) {
  // (and under the placed models that stand on a mapped building: the cistern's entrance, the palace, the tram stop)
  const spots = [...(pk.monument ? [pk.monument] : []), ...(pk.monuments ?? []).filter((m) => /^(cistern|palace|tramStop|akm|stAntoine|cicekPasaji|taksimMosque|maksem)$/.test(m.kind))];
  for (const m of spots) {
    const [mx, mz] = project(proj, m.lat, m.lon);
    // (the building there, and the parts mapped within it: a mosque's domes and minarets)
    const hit = buildings.filter((b) => pointInRing(mx, mz, b.rings[0]));
    for (let i = buildings.length - 1; i >= 0; i--) {
      const b = buildings[i];
      if (hit.includes(b) || Math.hypot(b.c[0] - mx, b.c[1] - mz) < 4 || hit.some((h) => pointInRing(b.c[0], b.c[1], h.rings[0]))) buildings.splice(i, 1);
    }
  }
}
// landmark models in place of what the code would draw: fitted over the mapped building they replace, or set
// where the city file says
const landmarks: { file: string; x: number; z: number; y: number; yaw: number }[] = [];
for (const lm of city.landmarks ?? []) {
  const plan = await modelPlan(`public/models/landmarks/${lm.model}.glb`);
  if (!plan) { console.log(`landmark ${lm.model}: no model, skipped`); continue; }
  if (lm.replace) {
    let target: Pt[][] = [], tall: Pt | undefined, ground = Infinity;
    if (lm.replace === "sultanahmet") {
      if (!blueMosque) continue;
      // its plan from the mapped mosque (blueMosque above): the hall and the courtyard before it
      const [hx, hz, ux, uz, hh, yd, hy, g] = [blueMosque[0] / 10, blueMosque[1] / 10, blueMosque[2] / 1000, blueMosque[3] / 1000, blueMosque[4] / 10, blueMosque[5] / 10, blueMosque[6] / 10, blueMosque[7] / 10];
      const vx = -uz, vz = ux, P = (u: number, v: number): Pt => [hx + ux * u + vx * v, hz + uz * u + vz * v];
      target = [[P(hh, hh), P(-hh, hh), P(-hh, -hh), P(hh, -hh)], [P(-hh, hy), P(-hh - yd, hy), P(-hh - yd, -hy), P(-hh, -hy)]];
      tall = [hx, hz]; ground = g;
      // (its six minarets, mapped on their own, go too: the model has its own)
      for (let i = buildings.length - 1; i >= 0; i--) {
        const b = buildings[i];
        if ((b.style === STYLE.minaret || b.style === STYLE.part || b.style === STYLE.mosque) && Math.hypot(b.c[0] - (hx - ux * yd / 2), b.c[1] - (hz - uz * yd / 2)) < hh + yd + 25) buildings.splice(i, 1);
      }
    } else {
      const k = KIND[lm.replace];
      const mine = buildings.filter((b) => b.kind === k || b.partOf === k);
      if (!mine.length) { console.log(`landmark ${lm.model}: nothing mapped to replace`); continue; }
      target = mine.map((b) => b.rings[0]);
      const main = mine.reduce((a, b) => (b.top - b.base > a.top - a.base ? b : a));
      tall = main.c; ground = Math.min(...mine.map((b) => b.base));
      for (let i = buildings.length - 1; i >= 0; i--) if (mine.includes(buildings[i])) buildings.splice(i, 1);
    }
    // pinned outright where the city file gives its place and yaw; else fitted over the outline
    const f = lm.lat != null && lm.lon != null && lm.yaw != null
      ? (() => { const [x, z] = project(proj, lm.lat!, lm.lon!); return { x, z, yaw: (lm.yaw! * Math.PI) / 180, iou: NaN }; })()
      : fitPlan(plan, target, tall, lm.turn ?? 0, lm.yaw);
    landmarks.push({ file: `${lm.model}.glb`, x: f.x, z: f.z, y: ground, yaw: f.yaw });
    // what the model itself shows (Ayasofya's tombs, say) is not drawn again from the map
    const under = covers(plan, f);
    let gone = 0;
    // (and what reaches in under it: a school or a fountain's canopy of the same complex, mapped half inside it)
    const overlaps = (b: Building) => under(b.c[0], b.c[1]) || b.rings[0].filter(([x, z]) => under(x, z)).length >= Math.max(1, 0.15 * b.rings[0].length);
    for (let i = buildings.length - 1; i >= 0; i--) if (overlaps(buildings[i])) { buildings.splice(i, 1); gone++; }
    if (gone) console.log(`  (${gone} mapped buildings under it go)`);
    console.log(`landmark ${lm.model}: over the mapped ${lm.replace}, turned ${((f.yaw * 180) / Math.PI).toFixed(0)}°, ${Number.isNaN(f.iou) ? "pinned" : `covering ${(f.iou * 100).toFixed(0)}% of it`}`);
  } else if (lm.lat != null && lm.lon != null) {
    const [x, z] = project(proj, lm.lat, lm.lon);
    // (the model's front is +z; three.js turns +z by θ into (sin θ, cos θ), and a bearing b looks to (sin b, −cos b))
    landmarks.push({ file: `${lm.model}.glb`, x, z, y: sample(terrain, x, z), yaw: Math.PI - ((lm.bearing ?? 0) * Math.PI) / 180 });
    console.log(`landmark ${lm.model}: at its place, facing ${lm.bearing ?? 0}°`);
  }
}

const tiles = new Map<string, Building[]>();
for (const b of buildings) {
  const k = `${Math.floor(b.c[0] / TILE)}_${Math.floor(b.c[1] / TILE)}`;
  tiles.set(k, [...(tiles.get(k) ?? []), b]);
}

// 5. streets, trees
const inner = { x0: box.x0 + 2, z0: box.z0 + 2, x1: box.x1 - 2, z1: box.z1 - 2 };
const roads = buildRoads(proj, osm.streets, inner);
splitApproaches(roads, city.underpasses ?? []);
// the ceremonial avenues are broad, whatever width OSM gives them (none: a footway's default)
for (const r of roads) if (r.name === "Aslanlı Yol") r.w = Math.max(r.w, 15);
// hero streets given their real width and lanes (between their two ends only)
for (const h of city.heroes ?? []) {
  if (!h.width && !h.lanes) continue;
  const [fx, fz] = project(proj, ...h.from), [tx, tz] = project(proj, ...h.to);
  const x0 = Math.min(fx, tx) - 25, x1 = Math.max(fx, tx) + 25, z0 = Math.min(fz, tz) - 25, z1 = Math.max(fz, tz) + 25;
  for (const r of roads) {
    if (r.name !== h.name || !r.pts.some(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1)) continue;
    if (h.width) r.w = h.width;
    if (h.lanes) r.lanes = h.lanes;
  }
}
// (a bridge's deck heights are given at its points: a footbridge mapped end to end in one line would lose
// the height it needs over the road in the middle, so bridges get a point every 4 m)
for (const r of roads) {
  if (!r.bridge) continue;
  const pts: Pt[] = [r.pts[0]];
  for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
    for (let k = 1; k <= n; k++) pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  r.pts = pts;
}
// Decks over water: whatever crosses the sea is a bridge (OSM sometimes leaves a span untagged, like the
// middle of the Atatürk Bridge), held at a clearance above the water with ramps down to the shores.
const CLEAR = 5.5, RAMP = 0.08;
const bridgeEnds = roads.filter((r) => r.bridge).flatMap((r) => [r.pts[0], r.pts[r.pts.length - 1]]);
const touchesBridge = (r: (typeof roads)[number]) =>
  [r.pts[0], r.pts[r.pts.length - 1]].some(([x, z]) => bridgeEnds.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 2));
const deckY = new Map<(typeof roads)[number], number[]>();
for (const r of roads) {
  const wet = r.pts.map(([x, z]) => !ground.isLand(x, z));
  // also test midpoints of long segments
  for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
    if (!ground.isLand((ax + bx) / 2, (az + bz) / 2)) wet[i] = wet[i - 1] = wet[i] || wet[i - 1] || Math.hypot(bx - ax, bz - az) > 20;
  }
  if (!wet.some(Boolean)) continue;
  const along: number[] = [0];
  for (let i = 1; i < r.pts.length; i++) along.push(along[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
  // only real crossings: a continuous stretch over water of 30 m or more (shore roads just graze the mask)
  let run = 0, best = 0;
  for (let i = 1; i < r.pts.length; i++) { run = wet[i] && wet[i - 1] ? run + along[i] - along[i - 1] : 0; best = Math.max(best, run); }
  if (best < 30) continue;
  // the coastline is older than some reclaimed land (Yenikapı): untagged ways only count when they are
  // short spans joined to a tagged bridge
  if (!r.bridge && !(along[along.length - 1] < 300 && touchesBridge(r))) continue;
  r.bridge = true;
  // distance along the way to the nearest wet vertex → deck height target
  const wetAt = along.filter((_, i) => wet[i]);
  deckY.set(r, along.map((s) => Math.max(0, CLEAR - RAMP * Math.min(...wetAt.map((w) => Math.abs(w - s))))));
}
console.log(`ways over water held up as bridges: ${deckY.size}`);
// Decks over streets and rails: a bridge is held at a clearance over what it crosses below it (a footbridge
// over a boulevard, say: its layer alone would lift it half a metre and the cars would drive through it),
// level across the road's width and easing down towards its ends. A bridge mapped in pieces (a footbridge's
// span and the ramps to it) is taken whole: it comes down to the street at its own ends only, and each
// piece says how far its ends are from those (`ramps`) and how long the whole bridge is (`span`).
const ramps = new Map<(typeof roads)[number], { a: number; b: number; span: number }>();
const clearY = new Map<(typeof roads)[number], number[]>(); // (the least height of the deck over the streets below)
const footbridges = new Set<(typeof roads)[number]>(); // (bridges for walking alone: not the pavements of a road bridge)
{
  const BELOW = new Set<number>([ROAD_CLASS.main, ROAD_CLASS.street, ROAD_CLASS.service, ROAD_CLASS.tram, ROAD_CLASS.rail]);
  const ROAD_CLEAR = 5.2, RAIL_CLEAR = 6;
  const cross = (a: Pt, b: Pt, c: Pt, d: Pt): number | null => {
    const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
    const den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  };
  type R = (typeof roads)[number];
  const box = (r: R) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of r.pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return [x0, z0, x1, z1];
  };
  // the bridges' pieces as one graph: a node per vertex (pieces of one class meeting at an end share it)
  const key = ([x, z]: Pt) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  const bridges = roads.filter((r) => r.bridge);
  const ends = new Map<string, R[]>();
  for (const r of bridges) for (const e of [r.pts[0], r.pts[r.pts.length - 1]]) {
    const k = `${r.c}:${key(e)}`, l = ends.get(k);
    if (l) l.push(r); else ends.set(k, [r]);
  }
  const id = new Map(roads.map((r, i) => [r, i]));
  const node = (r: R, i: number) => (i === 0 || i === r.pts.length - 1) ? `${r.c}:${key(r.pts[i])}` : `${id.get(r)}#${i}`;
  const adj = new Map<string, [string, number][]>();
  const link = (u: string, v: string, d: number) => { (adj.get(u) ?? adj.set(u, []).get(u)!).push([v, d]); (adj.get(v) ?? adj.set(v, []).get(v)!).push([u, d]); };
  for (const r of bridges) for (let i = 1; i < r.pts.length; i++) link(node(r, i - 1), node(r, i), Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
  // distances over the bridge from some sources (each with a head start)
  const spread = (src: [string, number][]) => {
    const dist = new Map<string, number>(src.map(([n, d]) => [n, d]));
    const q = [...src];
    while (q.length) {
      q.sort((a, b) => b[1] - a[1]);
      const [u, du] = q.pop()!;
      if (du > (dist.get(u) ?? Infinity)) continue;
      for (const [v, w] of adj.get(u) ?? []) if (du + w < (dist.get(v) ?? Infinity)) { dist.set(v, du + w); q.push([v, du + w]); }
    }
    return dist;
  };
  // its own ends: where a piece ends and no other piece of it carries on
  // footbridges: walkways bridged on their own, with no road or railway bridge beside them (a footbridge
  // comes down at the pitch of a flight of stairs; a road or railway, and the pavements along it, gently)
  const carried = bridges.filter((r) => r.c !== ROAD_CLASS.ped && r.c !== ROAD_CLASS.steps);
  for (const r of bridges) {
    if (r.c !== ROAD_CLASS.ped && r.c !== ROAD_CLASS.steps) continue;
    const near = carried.some((o) => o.pts.some(([x, z]) => r.pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 14)));
    if (!near) footbridges.add(r);
  }
  const slope = (r: R) => (footbridges.has(r) ? 0.4 : 0.12);
  const open = [...ends].filter(([, l]) => l.length === 1).map(([k]) => [k, 0] as [string, number]);
  const toEnd = spread(open);
  // each whole bridge: its pieces, and its length
  const seen = new Set<R>();
  for (const r of bridges) {
    if (seen.has(r)) continue;
    const group: R[] = [], stack = [r];
    seen.add(r);
    while (stack.length) {
      const q = stack.pop()!;
      group.push(q);
      for (const e of [q.pts[0], q.pts[q.pts.length - 1]]) for (const o of ends.get(`${q.c}:${key(e)}`) ?? []) if (!seen.has(o)) { seen.add(o); stack.push(o); }
    }
    let span = 0;
    for (const q of group) for (let i = 1; i < q.pts.length; i++) span += Math.hypot(q.pts[i][0] - q.pts[i - 1][0], q.pts[i][1] - q.pts[i - 1][1]);
    if (group.length > 1) for (const q of group) ramps.set(q, { a: toEnd.get(node(q, 0)) ?? 0, b: toEnd.get(node(q, q.pts.length - 1)) ?? 0, span });
  }
  // what each bridge crosses below it, and the height to clear there
  const lower = roads.filter((o) => BELOW.has(o.c) && !o.bridge).map((o) => ({ o, b: box(o) }));
  const hits: { at: [string, number][]; y: number; half: number; slope: number }[] = [];
  for (const r of bridges) {
    const [x0, z0, x1, z1] = box(r);
    for (const { o, b } of lower) {
      if (o.layer >= Math.max(1, r.layer) || b[2] < x0 || b[0] > x1 || b[3] < z0 || b[1] > z1) continue;
      for (let i = 1; i < r.pts.length; i++) for (let j = 1; j < o.pts.length; j++) {
        const t = cross(r.pts[i - 1], r.pts[i], o.pts[j - 1], o.pts[j]);
        if (t == null) continue;
        const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        // (not the streets it joins at its ends)
        const len = Math.hypot(bx - ax, bz - az), u = node(r, i - 1), v = node(r, i);
        if (Math.min((toEnd.get(u) ?? 0) + len * t, (toEnd.get(v) ?? 0) + len * (1 - t)) < 3) continue;
        // (the highest ground the street below covers there: across its width it may slope by a metre or two)
        const half = o.w / 2 + 1;
        let g = -Infinity;
        for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) g = Math.max(g, sample(terrain, x + (a * half) / 2, z + (c * half) / 2));
        hits.push({ at: [[u, len * t], [v, len * (1 - t)]], y: g + 0.2 + (o.c === ROAD_CLASS.rail || o.c === ROAD_CLASS.tram ? RAIL_CLEAR : ROAD_CLEAR), half, slope: slope(r) });
      }
    }
  }
  // the deck at each vertex: the highest any crossing asks for, easing down with the distance from it
  const need = new Map<string, number>();
  for (const h of hits) for (const [n, d] of spread(h.at)) need.set(n, Math.max(need.get(n) ?? -Infinity, h.y - h.slope * Math.max(0, d - h.half)));
  let held = 0;
  for (const r of bridges) {
    const ys = r.pts.map((_, i) => need.get(node(r, i)));
    if (ys.every((y) => y === undefined)) continue;
    clearY.set(r, ys.map((y) => y ?? 0));
    held++;
  }
  console.log(`bridge ways held clear over streets and rails: ${held}, ${hits.length} crossings; bridges in pieces: ${ramps.size} pieces`);
}
// where no tree stands: inside buildings, on paved squares and pedestrian areas, car parks and water, and
// on the streets (park scatter otherwise covers whole sites, Anıtkabir's plaza and colonnades included)
const BLOCK = 24;
const blockers = new Map<string, Pt[][]>();
const addBlock = (ring: Pt[]) => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  for (let i = Math.floor(x0 / BLOCK); i <= Math.floor(x1 / BLOCK); i++) for (let j = Math.floor(z0 / BLOCK); j <= Math.floor(z1 / BLOCK); j++) {
    const k = `${i},${j}`, l = blockers.get(k);
    if (l) l.push(ring); else blockers.set(k, [ring]);
  }
};
for (const b of buildings) addBlock(b.rings[0]);
// (trees mapped one by one are kept off buildings only: they are planted in squares too, as at Hacı Bayram)
const inBuilding = new Map(blockers);
for (const [k, l] of inBuilding) inBuilding.set(k, [...l]);
for (const el of [...osm.ground, ...osm.streets]) {
  const t = el.tags ?? {};
  const paved = t.place === "square" || (t.highway === "pedestrian" && t.area === "yes") || t["area:highway"] || t.amenity === "parking" || t.natural === "water" || t.landuse === "basin" || t.man_made === "pier";
  if (paved) for (const p of toPolys(proj, el)) addBlock(p.outer);
}
const roadSegs = new Map<string, [number, number, number, number, number][]>();
for (const r of roads) for (let i = 1; i < r.pts.length; i++) {
  const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / BLOCK) || 1;
  const seg: [number, number, number, number, number] = [ax, az, bx, bz, r.w / 2 + 1];
  for (let j = 0; j <= n; j++) {
    const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n;
    const k = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`, l = roadSegs.get(k);
    if (l) { if (l[l.length - 1] !== seg) l.push(seg); } else roadSegs.set(k, [seg]);
  }
}
const blocked = (x: number, z: number, roadsToo: boolean) => {
  const k = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`;
  if ((blockers.get(k) ?? []).some((r) => pointInRing(x, z, r))) return true;
  if (!roadsToo) return false;
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const [ax, az, bx, bz, hw] of roadSegs.get(`${Math.floor(x / BLOCK) + di},${Math.floor(z / BLOCK) + dj}`) ?? []) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    if (Math.hypot(ax + dx * u - x, az + dz * u - z) < hw) return true;
  }
  return false;
};
// the carriageways and tram tracks alone (footways and squares are where plates stand)
const carSegs = new Map<string, [number, number, number, number, number][]>();
for (const r of roads) {
  if (!(r.c === 0 || r.c === 1 || r.c === 2 || r.c === 5)) continue;
  for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
    const seg: [number, number, number, number, number] = [ax, az, bx, bz, r.w / 2 + 0.3];
    for (const [x, z] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2], [bx, bz]]) {
      const k = `${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`, l = carSegs.get(k);
      if (l) { if (l[l.length - 1] !== seg) l.push(seg); } else carSegs.set(k, [seg]);
    }
  }
}
const carriageway = (x: number, z: number) => {
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const [ax, az, bx, bz, hw] of carSegs.get(`${Math.floor(x / BLOCK) + di},${Math.floor(z / BLOCK) + dj}`) ?? []) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    if (Math.hypot(ax + dx * u - x, az + dz * u - z) < hw) return true;
  }
  return false;
};
const trees = buildTrees(proj, osm.ground).filter(([x, z]) => inBox([x, z]))
  .filter(([x, z]) => !(inBuilding.get(`${Math.floor(x / BLOCK)},${Math.floor(z / BLOCK)}`) ?? []).some((r) => pointInRing(x, z, r)));
const plantingPlan = planting(city, proj, osm.ground, ponds, (x, z) => inBox([x, z]) && !blocked(x, z, true));
for (const [x, z] of trees) plantingPlan.remember(x, z);
// scatter trees in parks (round) and cemeteries (cypress)
for (const el of osm.ground) {
  const t = el.tags ?? {};
  const kind = t.landuse === "cemetery" || t.amenity === "grave_yard" ? 1 : t.leisure === "park" || t.leisure === "garden" || t.natural === "wood" || t.landuse === "forest" ? 0 : -1;
  if (kind < 0) continue;
  for (const p of toPolys(proj, el)) {
    let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
    for (const [x, z] of p.outer) { bx0 = Math.min(bx0, x); bz0 = Math.min(bz0, z); bx1 = Math.max(bx1, x); bz1 = Math.max(bz1, z); }
    const step = kind === 1 ? 9 : city.planting?.find(rule => rule.name === t.name)?.spacing ?? 11;
    for (let x = bx0; x < bx1; x += step) for (let z = bz0; z < bz1; z += step) {
      const jx = x + (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453 % 1) * step * 0.8;
      const jz = z + (Math.sin(x * 39.346 + z * 11.135) * 24634.6345 % 1) * step * 0.8;
      if (!inBox([jx, jz]) || !pointInRing(jx, jz, p.outer) || p.holes.some((hh) => pointInRing(jx, jz, hh))) continue;
      if (Math.abs(Math.sin(jx * 3.1 + jz * 7.7)) < 0.25) continue; // gaps
      if (blocked(jx, jz, true)) continue;
      const form = plantingPlan.scatter(jx, jz, kind, t.natural === "wood" || t.landuse === "forest");
      if (form !== undefined) trees.push([jx, jz, form]);
    }
  }
}

// Hero streets (src/world/hero.ts): the named street between its two ends as one line in the direction of
// travel, the building walls that front it (for the shop signs; those buildings get shop floors), street
// trees along both pavements, and the plates on their posts
const heroRoads = new Set<(typeof roads)[number]>();
const heroes = (city.heroes ?? []).map((h) => {
  const named = roads.filter((r) => r.name === h.name && (r.c === 0 || r.c === 1));
  // the pieces joined end to end into the longest chains
  const near = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5;
  const chains: Pt[][] = named.map((r) => r.pts.slice() as Pt[]);
  for (let joined = true; joined;) {
    joined = false;
    for (let i = 0; i < chains.length && !joined; i++) for (let j = 0; j < chains.length && !joined; j++) {
      if (i === j) continue;
      const a = chains[i], b = chains[j];
      if (near(a[a.length - 1], b[0])) { chains[i] = [...a, ...b.slice(1)]; chains.splice(j, 1); joined = true; }
    }
  }
  const f = project(proj, ...h.from), t = project(proj, ...h.to);
  // where a point falls on a chain: segment and fraction, and how far off it is
  const foot = (c: Pt[], p: Pt) => {
    let best = { i: 0, u: 0, d: Infinity };
    for (let i = 1; i < c.length; i++) {
      const [ax, az] = c[i - 1], [bx, bz] = c[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2));
      const d = Math.hypot(ax + dx * u - p[0], az + dz * u - p[1]);
      if (d < best.d) best = { i, u, d };
    }
    return best;
  };
  const chain = chains.map((c) => ({ c, d: foot(c, f).d + foot(c, t).d })).sort((a, b) => a.d - b.d)[0]?.c;
  if (!chain) { console.warn(`hero street ${h.id}: ${h.name} not found`); return null; }
  let a = foot(chain, f), b = foot(chain, t);
  const at = (q: { i: number; u: number }): Pt => [chain[q.i - 1][0] + (chain[q.i][0] - chain[q.i - 1][0]) * q.u, chain[q.i - 1][1] + (chain[q.i][1] - chain[q.i - 1][1]) * q.u];
  const rev = a.i > b.i || (a.i === b.i && a.u > b.u);
  if (rev) [a, b] = [b, a];
  let line: Pt[] = [at(a), ...chain.slice(a.i, b.i), at(b)];
  if (rev) line = line.reverse(); // (from → to: for a one-way street, the way it runs)
  for (const r of named) if (r.pts.some((p) => foot(line, p).d < 2)) heroRoads.add(r);
  const hw = Math.max(...named.map((r) => r.w)) / 2;
  const along: number[] = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  // where a point is against the line: how far along, how far across (+ right of travel), the way there
  const rel = (p: Pt) => {
    const q = foot(line, p), [ax, az] = line[q.i - 1], [bx, bz] = line[q.i];
    const l = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / l, dz = (bz - az) / l;
    const cx = ax + (bx - ax) * q.u, cz = az + (bz - az) * q.u;
    const side = (p[0] - cx) * -dz + (p[1] - cz) * dx; // + to the right of travel
    return { s: along[q.i - 1] + l * q.u, across: side, dx, dz, cx, cz, end: (q.i === 1 && q.u === 0) || (q.i === line.length - 1 && q.u === 1) };
  };
  // the walls that front it: along it, facing it, the nearest on each side
  const cand: { e: [number, number, number, number]; side: number; d: number; s0: number; s1: number; b: Building }[] = [];
  for (const bd of buildings) {
    if (bd.kind || bd.style === STYLE.mosque || bd.style === STYLE.minaret) continue;
    const ring = bd.rings[0];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 2.5) continue;
      const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const r = rel(m);
      if (r.end) continue;
      const d = Math.abs(r.across);
      if (d < hw + 0.5 || d > hw + 18) continue;
      if (Math.abs(((q[0] - p[0]) * r.dx + (q[1] - p[1]) * r.dz) / len) < 0.8) continue; // along the street
      if ((r.cx - m[0]) * (m[0] - bd.c[0]) + (r.cz - m[1]) * (m[1] - bd.c[1]) <= 0) continue; // facing it
      const s0 = rel(p).s, s1 = rel(q).s;
      cand.push({ e: [p[0], p[1], q[0], q[1]], side: Math.sign(r.across), d, s0: Math.min(s0, s1), s1: Math.max(s0, s1), b: bd });
    }
  }
  const BIN = 3, nearest = new Map<string, number>();
  for (const c of cand) for (let s = Math.floor(c.s0 / BIN); s <= Math.floor(c.s1 / BIN); s++) {
    const k = `${c.side},${s}`;
    nearest.set(k, Math.min(nearest.get(k) ?? Infinity, c.d));
  }
  const fronts: number[] = [];
  for (const c of cand) {
    let ok = 0, n = 0;
    for (let s = Math.floor(c.s0 / BIN); s <= Math.floor(c.s1 / BIN); s++, n++) if (c.d <= (nearest.get(`${c.side},${s}`) ?? Infinity) + 2) ok++;
    if (ok < n * 0.6) continue;
    if (c.b.style === STYLE.apartman || c.b.style === STYLE.commercial) c.b.kind = KIND.shops;
    fronts.push(...c.e.map(dm), c.side, dm(c.b.base));
  }
  // the plate posts, at the kerb on their side of the street (where the given point falls along it)
  // (on the pavement: off any carriageway, a junction's included, and out of the buildings; the nearest such
  // spot to the given point, at the kerb when it can be)
  const inBuildingAt = (x: number, z: number) => buildings.some((bd) => Math.abs(bd.c[0] - x) < 80 && Math.abs(bd.c[1] - z) < 80 && pointInRing(x, z, bd.rings[0]));
  const clearAt = (x: number, z: number) => ![[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].some(([ox, oz]) => carriageway(x + ox, z + oz)) && ![[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => inBuildingAt(x + ox, z + oz));
  const posts = (h.posts ?? []).map((pt) => {
    const g = project(proj, pt.lat, pt.lon), r = rel(g), side = Math.sign(r.across) || -1;
    let best: Pt | null = null, bd = Infinity;
    const kx = r.cx - r.dz * side * (hw + 1.1), kz = r.cz + r.dx * side * (hw + 1.1);
    // first along the kerb on its own side (within a few metres), then anywhere near the given point
    for (let ds = 0; ds <= 3 && !best; ds += 0.5) for (const sg of ds ? [1, -1] : [1]) {
      const x = kx + r.dx * ds * sg, z = kz + r.dz * ds * sg;
      if (!best && clearAt(x, z)) best = [x, z];
    }
    if (!best) for (let rr = 0.5; rr <= 14 && !best; rr += 0.5) for (let a = 0; a < 24; a++) {
      const x = g[0] + Math.cos((a / 24) * Math.PI * 2) * rr, z = g[1] + Math.sin((a / 24) * Math.PI * 2) * rr;
      const d = Math.hypot(x - kx, z - kz);
      if (d < bd && clearAt(x, z)) { bd = d; best = [x, z]; }
    }
    const [x, z] = best ?? [kx, kz];
    return { x, z, dx: r.dx, dz: r.dz, side, plates: pt.plates, graffiti: pt.graffiti };
  });
  console.log(`hero street ${h.id}: ${along[along.length - 1].toFixed(0)} m, ${fronts.length / 6} shop fronts, ${posts.length} plate posts`);
  return {
    id: h.id, park: h.park ? 1 : 0, w: dm(hw * 2), p: line.flatMap(([x, z]) => [dm(x), dm(z)]), fronts,
    flags: h.flags === false ? 0 : 1,
    posts: posts.map((pt) => ({ x: dm(pt.x), z: dm(pt.z), dx: Math.round(pt.dx * 100), dz: Math.round(pt.dz * 100), side: pt.side, plates: pt.plates, ...(pt.graffiti ? { g: 1 } : {}) })),
    stations: (h.stations ?? []).map((st) => { const g = project(proj, st.lat, st.lon), r = rel(g); return { x: dm(g[0]), z: dm(g[1]), dx: Math.round(r.dx * 100), dz: Math.round(r.dz * 100), side: Math.sign(r.across) || 1, look: st.look }; }),
  };
}).filter((h) => h !== null);

// Parks drawn closer to the real thing (src/world/parks.ts): the park's outline, its statue, kiosks and taxi rank
// placed on open ground (off the carriageways, out of the buildings and the water)
const parks = (city.parks ?? []).map((pk) => {
  const el = pk.areaId ? [...osm.ground, ...osm.streets].find((e) => e.id === pk.areaId)
    : pk.name ? osm.ground.find((e) => e.tags?.name === pk.name && (e.tags?.leisure === "park" || e.tags?.leisure === "garden" || e.tags?.highway === "pedestrian" || e.tags?.place === "square")) : undefined;
  const ring = el ? toPolys(proj, el)[0]?.outer : undefined;
  const inBld = (x: number, z: number) => buildings.some((bd) => Math.abs(bd.c[0] - x) < 80 && Math.abs(bd.c[1] - z) < 80 && pointInRing(x, z, bd.rings[0]));
  const wet = (x: number, z: number) => ponds.some((pd) => { const r: Pt[] = []; for (let i = 0; i < pd.p.length; i += 2) r.push([pd.p[i] / 10, pd.p[i + 1] / 10]); return pointInRing(x, z, r); });
  const open = (x: number, z: number, m: number) => [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].every(([ox, oz]) => !carriageway(x + ox, z + oz) && !inBld(x + ox, z + oz) && !wet(x + ox, z + oz));
  const near = (g: Pt, m: number): Pt => {
    if (open(g[0], g[1], m)) return g;
    for (let rr = 0.5; rr <= 15; rr += 0.5) for (let a = 0; a < 24; a++) {
      const x = g[0] + Math.cos((a / 24) * Math.PI * 2) * rr, z = g[1] + Math.sin((a / 24) * Math.PI * 2) * rr;
      if (open(x, z, m)) return [x, z];
    }
    return g;
  };
  const st = pk.statue ? near(project(proj, pk.statue.lat, pk.statue.lon), 1.2) : null;
  const kiosks = (pk.kiosks ?? []).map(([la, lo]) => {
    const [x, z] = near(project(proj, la, lo), 1.4);
    const yaw = st ? Math.atan2(st[0] - x, st[1] - z) : 0; // (their counters toward the plaza)
    return { x: dm(x), z: dm(z), yaw: Math.round(yaw * 100) };
  });
  // the taxi rank: a booth on the pavement, taxis waiting at the nearest kerb along it
  let taxi: { x: number; z: number; cars: number[] } | undefined;
  if (pk.taxi) {
    const [bx, bz] = near(project(proj, ...pk.taxi), 1);
    let best: { d: number; x: number; z: number; dx: number; dz: number; w: number; side: number } | null = null;
    for (const r of roads) {
      if (!(r.c === 0 || r.c === 1) || r.bridge || r.layer < 0) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, az] = r.pts[i - 1], [cx, cz] = r.pts[i], dx = cx - ax, dz = cz - az, l2 = dx * dx + dz * dz || 1, l = Math.sqrt(l2);
        const u = Math.max(0, Math.min(1, ((bx - ax) * dx + (bz - az) * dz) / l2)), px = ax + dx * u, pz = az + dz * u, d = Math.hypot(bx - px, bz - pz);
        if (!best || d < best.d) best = { d, x: px, z: pz, dx: dx / l, dz: dz / l, w: r.w, side: Math.sign((bx - px) * -dz + (bz - pz) * dx) || 1 };
      }
    }
    const cars: number[] = [];
    if (best) for (let k = -1; k <= 1; k++) {
      const o = best.side * (best.w / 2 - 1.2), x = best.x + best.dx * k * 5.4 - best.dz * o, z = best.z + best.dz * k * 5.4 + best.dx * o;
      cars.push(dm(x), dm(z), Math.round(Math.atan2(best.dx, best.dz) * 100));
    }
    taxi = { x: dm(bx), z: dm(bz), cars };
  }
  // rows of shops (and the café row): building walls along each walk, facing it, within a few metres of it
  const rowsIn = [...(pk.rows ?? []), ...(pk.cafes ? [{ line: pk.cafes, set: "cafes" as const }] : [])];
  const rows: { set: string; fronts: number[]; line: number[] }[] = [];
  for (const row of rowsIn) {
    const cafes: number[] = [];
    // (a walk given point by point, or a street by its name: every way of it)
    const walks: Pt[][] = row.street ? roads.filter((r) => r.name === row.street).map((r) => r.pts as Pt[]) : row.line ? [row.line.map(([la, lo]) => project(proj, la, lo))] : [];
    rows.push({ set: row.set, fronts: cafes, line: row.line ? row.line.flatMap(([la, lo]) => project(proj, la, lo).map(dm)) : [] });
    for (const walk of walks) {
    if (walk.length < 2) continue;
    const foot = (p: Pt) => {
      let best = { d: Infinity, x: 0, z: 0, dx: 0, dz: 0 };
      for (let i = 1; i < walk.length; i++) {
        const [ax, az] = walk[i - 1], [bx, bz] = walk[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, l = Math.sqrt(l2);
        const u = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2)), x = ax + dx * u, z = az + dz * u, d = Math.hypot(p[0] - x, p[1] - z);
        if (d < best.d) best = { d, x, z, dx: dx / l, dz: dz / l };
      }
      return best;
    };
    let wx0 = Infinity, wz0 = Infinity, wx1 = -Infinity, wz1 = -Infinity;
    for (const [x, z] of walk) { wx0 = Math.min(wx0, x); wz0 = Math.min(wz0, z); wx1 = Math.max(wx1, x); wz1 = Math.max(wz1, z); }
    for (const bd of buildings) {
      const r0 = bd.rings[0];
      if (bd.c[0] < wx0 - 60 || bd.c[0] > wx1 + 60 || bd.c[1] < wz0 - 60 || bd.c[1] > wz1 + 60) continue; // (near the walk's whole length)
      for (let i = 0; i < r0.length; i++) {
        const p = r0[i], q = r0[(i + 1) % r0.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (len < 2.5) continue;
        const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], f = foot(m);
        if (f.d > (row.reach ?? 9) || f.d < 0.3) continue; // (a wide avenue's fronts stand further from its middle)
        if ((f.x - m[0]) * (m[0] - bd.c[0]) + (f.z - m[1]) * (m[1] - bd.c[1]) <= 0) continue; // (facing the walk)
        if (Math.abs(((q[0] - p[0]) * f.dx + (q[1] - p[1]) * f.dz) / len) < 0.6) continue;
        if ((bd.kind && bd.kind !== KIND.shops) || bd.style === STYLE.mosque || bd.style === STYLE.minaret || bd.style === STYLE.church) continue; // (not the mosques and landmarks)
        if (bd.style === STYLE.apartman || bd.style === STYLE.commercial || bd.style === STYLE.stone || bd.style === STYLE.wooden) bd.kind = KIND.shops; // (shop floors on it)
        if (cafes.some((_, k) => k % 7 === 0 && cafes[k] === dm(p[0]) && cafes[k + 1] === dm(p[1]))) continue; // (once per wall)
        cafes.push(dm(p[0]), dm(p[1]), dm(q[0]), dm(q[1]), dm(bd.base), dm(f.x), dm(f.z));
      }
    }
    }
  }
  // direction plates on posts, each on open ground near its point
  const posts = (pk.posts ?? []).map((pt) => { const [x, z] = near(project(proj, pt.lat, pt.lon), 0.8); return { x: dm(x), z: dm(z), bearing: pt.bearing, style: pt.style, plates: pt.plates }; });
  // flowerbeds in the park, and some of its trees turned into palms (kind 3) and Judas trees (kind 4)
  const beds: number[][] = [];
  if (ring) for (const e of osm.ground) {
    if (e.tags?.landuse !== "flowerbed") continue;
    for (const pl of toPolys(proj, e)) if (pl.outer.some(([x, z]) => pointInRing(x, z, ring))) beds.push(pl.outer.flatMap(([x, z]) => [dm(x), dm(z)]));
  }
  if (ring && (pk.palms || pk.judas)) {
    const mine = trees.filter(([x, z]) => pointInRing(x, z, ring));
    let np = pk.palms ?? 0, nj = pk.judas ?? 0;
    for (let i = 0; i < mine.length && (np || nj); i++) {
      if (i % 3 === 0 && np) { mine[i][2] = 3; np--; } else if (i % 3 === 1 && nj) { mine[i][2] = 4; nj--; }
    }
  }
  const mon = pk.monument ? (() => { const [x, z] = project(proj, pk.monument!.lat, pk.monument!.lon); return { kind: pk.monument!.kind, x: dm(x), z: dm(z) }; })() : undefined;
  console.log(`park ${pk.id}: ${ring ? ring.length : 0} outline points, statue ${st ? "placed" : "-"}, ${kiosks.length} kiosks, taxis ${taxi ? taxi.cars.length / 3 : 0}, ${rows.map((r) => `${r.fronts.length / 7} ${r.set} fronts`).join(", ")}, ${beds.length} flowerbeds${mon ? ", monument" : ""}`);
  return {
    id: pk.id, ring: ring ? ring.flatMap(([x, z]) => [dm(x), dm(z)]) : [], plaza: pk.plaza ?? 0, kiosks, taxi, rows, beds, monument: mon,
    pond: pk.pond, lamps: pk.lamps, paving: pk.paving, posts,
    monuments: (pk.monuments ?? []).map((m) => { const [x, z] = project(proj, m.lat, m.lon); return { kind: m.kind, x: dm(x), z: dm(z), bearing: m.bearing, ...(m.name ? { name: m.name } : {}), ...(m.line ? { line: m.line.flatMap(([la, lo]) => project(proj, la, lo).map(dm)) } : {}) }; }),
    tramLamps: pk.tramLamps ? pk.tramLamps.map(([la, lo]) => project(proj, la, lo).map(dm)) : undefined,
    statue: st && pk.statue ? { x: dm(st[0]), z: dm(st[1]), bearing: pk.statue.bearing, name: pk.statue.name, lines: pk.statue.lines } : undefined,
  };
});
// (a monument drawn from its own model replaces the mapped feature there: the Republic Monument's statue)
for (const lm of city.landmarks ?? []) {
  if (!lm.clear || lm.lat == null || lm.lon == null) continue;
  const [mx, mz] = project(proj, lm.lat, lm.lon);
  for (let i = features.length - 1; i >= 0; i--) if (Math.hypot(features[i].p[0] / 10 - mx, features[i].p[1] / 10 - mz) < lm.clear) features.splice(i, 1);
}
for (const pk of city.parks ?? []) for (const m of pk.monuments ?? []) {
  if (m.kind !== "republic") continue;
  const [mx, mz] = project(proj, m.lat, m.lon);
  for (let i = features.length - 1; i >= 0; i--) if (Math.hypot(features[i].p[0] / 10 - mx, features[i].p[1] / 10 - mz) < 8) features.splice(i, 1);
}

// Street name plates at the important junctions: where two differently named streets meet and one of them
// is a main road, a named square or pedestrian street, or any named street near a sight. A post on the
// corner carries a plate for each street, turned along it; the lower band names the district.
const signs: { x: number; z: number; d: string; m?: string; p: { n: string; dx: number; dz: number }[] }[] = [];
{
  const sights = city.hotspots.filter((h) => h.at).map((h) => project(proj, h.lat, h.lon));
  const nearSight = (x: number, z: number) => sights.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 380);
  const important = (r: (typeof roads)[number], x: number, z: number) => /^(trunk|primary|secondary|tertiary)$/.test(r.hw ?? "") || r.hw === "pedestrian" || nearSight(x, z);
  const nodes = new Map<string, { r: (typeof roads)[number]; dir: [number, number] }[]>();
  for (const r of roads) {
    if (!r.name || r.bridge || r.c > 3 || r.pts.length < 2) continue;
    for (const end of [0, r.pts.length - 1]) {
      const p = r.pts[end], q = r.pts[end === 0 ? 1 : end - 1];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const k = `${Math.round(p[0])},${Math.round(p[1])}`;
      const e = { r, dir: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] as [number, number] };
      const list = nodes.get(k);
      if (list) list.push(e); else nodes.set(k, [e]);
    }
  }
  // (and where a street crosses a hero street, both running on through the shared vertex: a node of its own)
  const mids = new Map<string, Set<(typeof roads)[number]>>();
  for (const r of roads) {
    if (!r.name || r.bridge || r.c > 3) continue;
    for (let i = 1; i < r.pts.length - 1; i++) {
      const k = `${Math.round(r.pts[i][0])},${Math.round(r.pts[i][1])}`, m = mids.get(k);
      if (m) m.add(r); else mids.set(k, new Set([r]));
    }
  }
  const crossings = new Set<string>();
  for (const [k, rs] of mids) if (!nodes.has(k) && [...rs].some((r) => heroRoads.has(r)) && new Set([...rs].map((r) => r.name)).size > 1) { nodes.set(k, []); crossings.add(k); }
  // a side street often ends on a vertex in the middle of the street it joins (Tunalı Hilmi is one long way):
  // that street passes through the node, both ways
  // (on the hero streets only: elsewhere the plates stay where they were)
  for (const r of roads) {
    if (!r.name || r.bridge || r.c > 3) continue;
    for (let i = 1; i < r.pts.length - 1; i++) {
      const k = `${Math.round(r.pts[i][0])},${Math.round(r.pts[i][1])}`, list = nodes.get(k);
      if (!list || list.some((w) => w.r === r)) continue;
      if (!heroRoads.has(r) && !crossings.has(k)) continue;
      for (const q of [r.pts[i + 1], r.pts[i - 1]]) {
        const p = r.pts[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        list.push({ r, dir: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] });
      }
    }
  }
  const cand: { x: number; z: number; score: number; ways: { r: (typeof roads)[number]; dir: [number, number] }[]; all: { r: (typeof roads)[number]; dir: [number, number] }[] }[] = [];
  for (const [k, ways] of nodes) {
    const [x, z] = k.split(",").map(Number);
    if (!inBox([x, z])) continue;
    const byName = new Map<string, { r: (typeof roads)[number]; dir: [number, number] }>();
    for (const w of ways) if (!byName.has(w.r.name!)) byName.set(w.r.name!, w);
    if (byName.size < 2) continue;
    const distinct = [...byName.values()];
    if (!distinct.some((w) => important(w.r, x, z))) continue;
    const score = distinct.reduce((a, w) => a + (w.r.c === 0 ? 3 : w.r.hw === "pedestrian" ? 2 : 1), 0) + (nearSight(x, z) ? 2 : 0);
    cand.push({ x, z, score, ways: distinct.slice(0, 3), all: ways });
  }
  cand.sort((a, b) => b.score - a.score);
  const landOf = (x: number, z: number) => land.findIndex((r) => pointInRing(x, z, r));
  // the real boundaries when OSM has them (ilçe at level 6, mahalle at level 8), else the config's
  const admin = (osm.admin ?? []).flatMap((el) => toPolys(proj, el).map((p) => ({ lv: el.tags?.admin_level, name: el.tags?.name ?? "", p })));
  const adminAt = (x: number, z: number, lv: string) =>
    admin.find((a) => a.lv === lv && a.name && pointInRing(x, z, a.p.outer) && !a.p.holes.some((h) => pointInRing(x, z, h)))?.name;
  const district = (x: number, z: number) => {
    const real = adminAt(x, z, "6");
    if (real) return real.replace(/\s+(İlçesi|Belediyesi)$/, "");
    const ds = city.districts ?? [];
    for (const d of ds) {
      if (d.poly && pointInRing(x, z, d.poly.map(([la, lo]) => project(proj, la, lo)))) return d.name;
      if (d.ref) { const [rx, rz] = project(proj, d.ref[0], d.ref[1]); const li = landOf(x, z); if (li >= 0 && li === landOf(rx, rz)) return d.name; }
    }
    return ds[ds.length - 1]?.name ?? "";
  };
  for (const c of cand) {
    // (along a hero street every side street gets its corner plate)
    const hero = c.ways.some((w) => heroRoads.has(w.r));
    if (signs.length >= (hero ? 520 : 240) || signs.some((s) => (hero ? Math.hypot(s.x / 10 - c.x, s.z / 10 - c.z) < 25 : Math.hypot(s.x - c.x, s.z - c.z) < 85))) continue;
    // on a corner between two of the streets, clear of the buildings and the carriageways (the old town's
    // corners are often built right up to the street: try every corner, nearer the kerb if need be)
    const inBuilding = (x: number, z: number) => buildings.some((bd) => bd.style !== STYLE.part && Math.abs(bd.c[0] - x) < 60 && Math.abs(bd.c[1] - z) < 60 && pointInRing(x, z, bd.rings[0]));
    const corners: [number, number, number][] = [];
    for (let i = 0; i < c.ways.length; i++) for (let j = i + 1; j < c.ways.length; j++) {
      const a = c.ways[i], b = c.ways[j];
      let cx = a.dir[0] + b.dir[0], cz = a.dir[1] + b.dir[1];
      const cl = Math.hypot(cx, cz);
      if (cl < 0.2) { cx = -a.dir[1]; cz = a.dir[0]; } else { cx /= cl; cz /= cl; }
      const w = Math.max(a.r.w, b.r.w) / 2;
      for (const sgn of [1, -1]) corners.push([sgn * cx, sgn * cz, w]);
    }
    // never on a carriageway (with a kerb's margin), nor on a traffic island: a spot with roads close on
    // most sides is a median between carriageways, not a pavement corner
    const onRoad = (x: number, z: number) => [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].some(([ox, oz]) => carriageway(x + ox, z + oz));
    const island = (x: number, z: number) => {
      let n = 0, built = false;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        if ([2.5, 5].some((r) => carriageway(x + Math.cos(a) * r, z + Math.sin(a) * r))) n++;
        if (!built) built = [6, 12, 20].some((r) => inBuilding(x + Math.cos(a) * r, z + Math.sin(a) * r));
      }
      // ringed by roads, or far from any building (out in the middle of a boulevard or square)
      return n >= 7 || (!built && n >= 4);
    };
    let spot: [number, number] | null = null;
    // on a hero street: the real kerb corners, a little in from the edge of each of the two streets
    if (hero) {
      const ws = c.all;
      for (const extra of [1.2, 0.8, 1.8]) for (let i = 0; i < ws.length && !spot; i++) for (let j = 0; j < ws.length && !spot; j++) {
        if (i === j) continue;
        const u = ws[i].dir, v = ws[j].dir, sin = Math.abs(u[0] * v[1] - u[1] * v[0]);
        if (sin < 0.35) continue;
        const ha = ws[i].r.w / 2 + extra, hb = ws[j].r.w / 2 + extra;
        const x = c.x + (u[0] * hb + v[0] * ha) / sin, z = c.z + (u[1] * hb + v[1] * ha) / sin;
        if (inBuilding(x, z) || onRoad(x, z)) continue;
        spot = [x, z];
      }
    }
    for (const extra of [1.8, 1.2, 2.6, 3.4]) for (const [cx, cz, w] of corners) {
      if (spot) break;
      const x = c.x + cx * (w + extra), z = c.z + cz * (w + extra);
      if (inBuilding(x, z) || onRoad(x, z) || island(x, z)) continue;
      spot = [x, z];
    }
    if (!spot) continue;
    const [x, z] = spot;
    signs.push({ x: dm(x), z: dm(z), d: district(x, z), m: adminAt(x, z, "8")?.replace(/\s+Mahallesi$/, ""), p: c.ways.map((w) => ({ n: w.r.name!, dx: Math.round(w.dir[0] * 100), dz: Math.round(w.dir[1] * 100) })) });
  }
  console.log(`street plates: ${signs.length} posts`);
}

// 6. the wider city, drawn simply
const outer = await buildOuter(city, proj, process.argv.includes("--refresh"));

// 7. write
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/tiles`, { recursive: true });
writeFileSync(`${out}/ground.png`, ground.png);
if (outer) writeFileSync(`${out}/outer.bin`, outer.data);
const tq = new Int16Array(terrain.data.length);
terrain.data.forEach((v, i) => (tq[i] = Math.round(v * 10)));
writeFileSync(`${out}/terrain.bin`, Buffer.from(tq.buffer));
const tileList: string[] = [];
for (const [k, bs] of tiles) {
  const [i, j] = k.split("_").map(Number);
  writeFileSync(`${out}/tiles/${k}.bin`, Buffer.from(packTile(bs, i * TILE, j * TILE).buffer));
  tileList.push(k);
}
const crossings = buildCrossings(proj, osm.streets, inner);
const circles = new Set(osm.streets.filter(e => e.tags?.junction === "roundabout").map(e => e.id));
const signalNodes = new Set(osm.signals.map(n => n.id));
const controlledWays = new Map<number,number[]>();
for (const way of osm.streets) {
  const ids = way.nodes?.filter(id => signalNodes.has(id));
  if (ids?.length) controlledWays.set(way.id, ids);
}
const approaches = new Map<number,number[]>();
roads.forEach((r,i) => {
  if (!r.osmId || r.c > 1 || r.bridge) return;
  for (const id of controlledWays.get(r.osmId) ?? []) {
    const list = approaches.get(id) ?? [];
    list.push(i);
    approaches.set(id,list);
  }
});
const signals = osm.signals.map(n => {
  const [x,z] = project(proj,n.lat!,n.lon!);
  const direction = n.tags?.["traffic_signals:direction"] ?? n.tags?.direction;
  return { x: dm(x), z: dm(z), roads: approaches.get(n.id) ?? [],
    dir: direction === "forward" ? 1 : direction === "backward" ? -1 : 0 };
});
const index = {
  signals,
  city: city.id,
  name: city.name,
  proj,
  box,
  tile: TILE,
  tiles: tileList,
  terrain: { x0: terrain.x0, z0: terrain.z0, cell: terrain.cell, w: terrain.w, h: terrain.h },
  ground: { w: ground.w, h: ground.h, res: ground.res },
  coast: coast.map((l) => l.flatMap(([x, z]: Pt) => [dm(x), dm(z)])),
  roads: roads.map((r) => ({
    c: r.c, w: dm(r.w), b: r.bridge ? 1 : 0, l: r.layer, o: r.oneway ? 1 : 0, n: r.lanes, p: r.pts.flatMap(([x, z]) => [dm(x), dm(z)]),
    ...(heroRoads.has(r) ? { h: 1 } : {}),
    ...(heroRoads.has(r) && (city.heroes ?? []).some((h) => h.park && h.name === r.name) ? { k: 1 } : {}),
    ...(deckY.has(r) ? { y: deckY.get(r)!.map(dm) } : {}),
    ...(clearY.has(r) ? { q: clearY.get(r)!.map(dm), ...(footbridges.has(r) ? { f: 1 } : {}) } : {}),
    ...(ramps.has(r) ? { ra: [dm(ramps.get(r)!.a), dm(ramps.get(r)!.b), dm(ramps.get(r)!.span)] as [number, number, number] } : {}),
  })),
  roundabouts: roads.flatMap((r,i) => r.osmId && circles.has(r.osmId) ? [i] : []),
  signalCrossings: crossings.flatMap((c,i) => c.signal ? [i] : []),
  refuges: crossings.flatMap((c,i) => c.island ? [i] : []),
  unpainted: crossings.flatMap((c,i) => c.unpainted ? [i] : []),
  crossings: crossings.map(({points}) => points.flatMap(([x, z]) => [dm(x), dm(z)])),
  bazaar: { streets: bazaarStreets },
  ponds,
  signs,
  heroes,
  parks,
  busStops: city.busStops?.map(([lat, lon]) => project(proj, lat, lon).map(dm)),
  plate: city.plate,
  underpasses: buildUnderpasses(proj, osm.streets, roads, city.underpasses ?? [], city.openCuts),
  portals: buildPortals(proj, osm.streets, inner).map(([x, z, dx, dz, w]) => [dm(x), dm(z), Math.round(dx * 100), Math.round(dz * 100), dm(w)]),
  trees: trees.flatMap(([x, z, k]) => [dm(x), dm(z), k]),
  shrubs: plantingPlan.shrubs,
  landmarks,
  features,
  soundZones: (city.soundZones ?? []).map((z) => { const [x, zz] = project(proj, z.lat, z.lon); return { k: z.k, x: Math.round(x), z: Math.round(zz), r: z.r }; }),
  cut: cuts.length ? cuts.map((r) => r.flatMap(([x, z]) => [dm(x), dm(z)])) : undefined,
  outer: outer ? { x0: outer.x0, z0: outer.z0, cell: outer.cell, w: outer.w, h: outer.h, bridges: outer.bridges } : undefined,
  ferries,
  piers,
  hotspots: city.hotspots.map((h) => ({ ...h, pos: project(proj, h.lat, h.lon) })),
};
// Service passages can share an entrance with a through road. Remove every
// duplicate headwall at that point, while retaining unrelated portals.
const mouths = new Set(index.underpasses.flatMap(({ p }) =>
  [p.slice(0, 2).join(), p.slice(-2).join()]));
index.portals = index.portals.filter(([x, z]) => !mouths.has([x, z].join()));
const profiles = fitStreets(index, terrainOf(index.terrain, Float32Array.from(tq, v => v / 10)), buildings, roads);
const lanes = new Lanes(profiles);
index.trees = trees.filter(([x, z]) => !lanes.contains(dm(x) / 10, dm(z) / 10, false, 0.25)).flatMap(([x, z, k]) => [dm(x), dm(z), k]);
console.log(`streets: ${profiles.filter(p => p.section).length} fitted, ${profiles.filter(p => p.c < 2 && p.hasPinch).length} with a traffic restriction`);
writeFileSync(`${out}/index.json`, JSON.stringify(index));

const counts = Object.entries(STYLE).map(([k, v]) => `${k} ${buildings.filter((b) => b.style === v).length}`).join(", ");
console.log(`buildings ${buildings.length} (${counts}) in ${tiles.size} tiles`);
console.log(`roads ${roads.length}, trees ${trees.length}, tunnel portals ${index.portals.length}`);
console.log(`index.json ${(statSync(`${out}/index.json`).size / 1e6).toFixed(2)} MB, ground.png ${(ground.png.length / 1e6).toFixed(2)} MB (${ground.w}×${ground.h})`);
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
