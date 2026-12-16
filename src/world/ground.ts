// Terrain (draped ground texture, water cut out by alpha), sea, quay walls, streets and trees.
import * as THREE from "three";
import { Excavation } from "./excavation";
import { buildPassage, connect, type Bore } from "./underpasses";
import { corners, islands } from "./junctions";
import { Lanes } from "./lanes";
import { edge, fitLanes, sectionNormals } from "./sections";
import { Pavements, pavementLift } from "./pavements";
import type { GroundLight } from "../engine/groundLight";
import { dataUrl, type CityIndex, type Terrain } from "./data";
import { Builder, rand, releaseAfterUpload, solidGeometry } from "./geom";

export const SEA_Y = 0;

/**
 * The ground: the terrain grid under the ground texture, in square pieces of at most 128 × 128 cells. Each
 * piece stays under 65,536 vertices, so it is indexed with 16 bits: some GPUs (phone emulators among them)
 * drop a mesh indexed with 32, and pieces out of view are skipped.
 */
export async function makeTerrainMesh(idx: CityIndex, t: Terrain, light: GroundLight, cuts: Excavation): Promise<THREE.Group> {
  const { w, h, cell, x0, z0 } = t;
  const gw = idx.ground.w * idx.ground.res, gh = idx.ground.h * idx.ground.res;
  const tex = await new THREE.TextureLoader().loadAsync(dataUrl(idx.city, "ground.png"));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 });
  terrainDetail(mat);
  light.apply(mat);
  const group = new THREE.Group();
  const PIECE = 128;
  for (let j0 = 0; j0 < h - 1; j0 += PIECE) for (let i0 = 0; i0 < w - 1; i0 += PIECE) {
    const pw = Math.min(PIECE, w - 1 - i0) + 1, ph = Math.min(PIECE, h - 1 - j0) + 1; // vertices across, down
    const pos = new Float32Array(pw * ph * 3), uv = new Float32Array(pw * ph * 2), nrm = new Float32Array(pw * ph * 3);
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
      const k = j * pw + i, gi = i0 + i, gj = j0 + j, x = x0 + gi * cell, z = z0 + gj * cell;
      pos[k * 3] = x; pos[k * 3 + 1] = t.data[gj * w + gi]; pos[k * 3 + 2] = z;
      uv[k * 2] = (x - idx.box.x0) / gw; uv[k * 2 + 1] = 1 - (z - idx.box.z0) / gh;
      // (the normal from the whole grid, so neighbouring pieces light their shared edge alike)
      const hx = t.data[gj * w + Math.min(w - 1, gi + 1)] - t.data[gj * w + Math.max(0, gi - 1)];
      const hz = t.data[Math.min(h - 1, gj + 1) * w + gi] - t.data[Math.max(0, gj - 1) * w + gi];
      const sx = (gi > 0 && gi < w - 1 ? 2 : 1) * cell, sz = (gj > 0 && gj < h - 1 ? 2 : 1) * cell;
      const nx = -hx / sx, nz = -hz / sz, l = Math.hypot(nx, 1, nz);
      nrm[k * 3] = nx / l; nrm[k * 3 + 1] = 1 / l; nrm[k * 3 + 2] = nz / l;
    }
    const index = new Uint16Array((pw - 1) * (ph - 1) * 6);
    let p = 0;
    for (let j = 0; j < ph - 1; j++) for (let i = 0; i < pw - 1; i++) {
      const a = j * pw + i, b = a + 1, c = a + pw, d = c + 1;
      index[p++] = a; index[p++] = c; index[p++] = b; index[p++] = b; index[p++] = c; index[p++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    const clipped = cuts.clip(pos, index, pw, cell);
    g.setIndex(new THREE.BufferAttribute(clipped?.kept ?? index, 1));
    if (clipped?.extra.length) {
      const patch = new THREE.BufferGeometry(), v = clipped.extra;
      const coords = new Float32Array(v.length/3*2);
      for (let i = 0; i < v.length/3; i++) {
        coords[i*2] = (v[i*3] - idx.box.x0)/gw;
        coords[i*2+1] = 1 - (v[i*3+2] - idx.box.z0)/gh;
      }
      patch.setAttribute("position", new THREE.BufferAttribute(v, 3));
      patch.setAttribute("uv", new THREE.BufferAttribute(coords, 2));
      patch.computeVertexNormals();
      const fill = new THREE.Mesh(patch, mat);
      fill.receiveShadow = true;
      group.add(fill);
    }
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

export function makeQuays(idx: CityIndex, t: Terrain): THREE.Mesh {
  const b = new Builder();
  const stone = new THREE.Color("#a59d8e");
  for (const line of idx.coast) {
    for (let i = 2; i < line.length; i += 2) {
      const ax = line[i - 2] / 10, az = line[i - 1] / 10, bx = line[i] / 10, bz = line[i + 1] / 10;
      const ha = Math.max(t.height(ax, az), 1.6), hb = Math.max(t.height(bx, bz), 1.6);
      b.quad([ax, SEA_Y - 3, az], [bx, SEA_Y - 3, bz], [bx, hb, bz], [ax, ha, az], stone);
    }
  }
  const m = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

// Keep in sync with pipeline/roads.ts
const ROAD_COLORS = ["#65676a", "#908b84", "#989189", "#c7bdae", "#bcb3a4", "#857d74", "#7f786f"].map((c) => new THREE.Color(c));
/** Height of a bridge footway above the carriageway (stepping down to street level at its ends). */
const KERB = 0.16;
function kerbAt(c: number, bridge: number | boolean | undefined, s: number, total: number): number {
  if (!bridge || (c !== 3 && c !== 4)) return 0;
  const e = Math.min(1, Math.min(s, total - s) / 10);
  return KERB * e * e * (3 - 2 * e);
}
const KERB_COL = new THREE.Color("#a89f92");
const ROAD_LIFT = [0.14, 0.12, 0.1, 0.16, 0.16, 0.2, 0.2];
const RAIL = new THREE.Color("#4a4540");
const DECK = new THREE.Color("#8d8578");

/** Street ribbons draped on the terrain; also returns the bridge decks alone (for physics). */
export interface RoadProfile {
  cut?: [number, number];   // surface intervals replaced by an open ramp
  bore?: Bore;              // attached only to the incoming road
  below?: [number, number]; // ramp-to-ramp interval on the through route
  c: number;              // class (see pipeline/roads.ts)
  oneway: boolean;
  lanes: number;          // from OSM, 0 when unknown
  hw: number;             // half width, m
  bridge: boolean;
  pts: [number, number][]; // resampled every ≤ 6 m
  ys: number[];           // surface height at each point
  along: number[];        // distance from the start
  total: number;
  rampW: number[];        // bridges: 0 at the ends, 1 once fully up on the deck
  ends: [number, number]; // a bridge mapped in pieces: how far this piece's ends are from the whole bridge's
  wf: number[];           // drawn width factor (tapers where streets of another width join)
  np: Uint8Array;         // 1 where no lane markings are painted (inside junctions)
  park?: boolean;         // the right-hand lane is for parking (a hero street)
  hero?: boolean;         // a hero street (busy: more people on its pavements, more traffic)
  lo: number;             // the free part of the street across (+ right of travel along the way):
  hi: number;             //   a footway or tram track mapped alongside may cover an edge
  lift?: Float32Array;     // footpaths dip under carriageways at unmarked crossings
  cover?: number[];       // a tram track: the lift of the street surface it is laid in, per point (-1: none, its own bed)
  plo: number[];          // the band the lane lines are laid in, per point (tapered, blended at joins)
  phi: number[];
  section?: Uint8Array;
  hasPinch?: boolean;
  startNormal?: number[];
  endNormal?: number[];
}

/** A street's centreline resampled to follow the hills, with the height it is drawn at (bridges arch). */
export function roadProfile(r: CityIndex["roads"][number], t: Terrain): RoadProfile {
  const raw: [number, number][] = [];
  for (let i = 0; i < r.p.length; i += 2) raw.push([r.p[i] / 10, r.p[i + 1] / 10]);
  const pts: [number, number][] = [raw[0]];
  const deck: number[] = [r.y ? r.y[0] / 10 : 0]; // minimum deck height over water (from the pipeline)
  const clear: number[] = [r.q ? r.q[0] / 10 : 0]; // and the least, held to the very ends, over the streets below
  for (let i = 1; i < raw.length; i++) {
    const [ax, az] = raw[i - 1], [bx, bz] = raw[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 6));
    for (let k = 1; k <= n; k++) {
      pts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
      deck.push(r.y ? (r.y[i - 1] + (r.y[i] - r.y[i - 1]) * (k / n)) / 10 : 0);
      clear.push(r.q ? (r.q[i - 1] + (r.q[i] - r.q[i - 1]) * (k / n)) / 10 : 0);
    }
  }
  let total = 0;
  const along = pts.map((p, i) => (i ? (total += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])) : 0));
  // a bridge's ends sit at street level (terrain + lift; over water the terrain is held at the quay height);
  // everything that lifts the deck (clearance, arch, layer) comes in over a ramp
  const lift = ROAD_LIFT[r.c];
  const g0 = Math.max(t.height(...pts[0]), 1.6) + lift, g1 = Math.max(t.height(...pts[pts.length - 1]), 1.6) + lift;
  // (a bridge mapped in pieces ramps over the whole bridge's length, down at its own ends only)
  const [ra, rb, span] = r.ra ? [r.ra[0] / 10, r.ra[1] / 10, r.ra[2] / 10] : [0, 0, total];
  const ramp = Math.min(45, span * 0.22);
  const rampW: number[] = [];
  const ys = pts.map(([x, z], i) => {
    const ground = t.height(x, z) + lift;
    if (!r.b) { rampW.push(0); return ground; }
    const f = total ? along[i] / total : 0;
    const end = g0 + (g1 - g0) * f;
    const arch = Math.min(3, total * 0.012) * Math.sin(Math.PI * f);
    const e = Math.min(ra + along[i], rb + total - along[i]) / (ramp || 1);
    const w = e >= 1 ? 1 : e * e * (3 - 2 * e);
    rampW.push(w);
    const target = Math.max(end + arch + 0.4, deck[i] + 0.5 * r.l, ground + 0.2);
    // over the streets below: a footbridge's clearance rises from its ends as steeply as stairs; a road's or
    // railway's (and its pavements') at most 12% (its approaches are not lifted with it)
    const dEnd = Math.min(ra + along[i], rb + total - along[i]);
    const over = Math.min(clear[i], end + (r.f ? 0.5 : 0.12) * dEnd);
    // footways on a bridge stand a kerb above the carriageway they run beside (and partly overlap)
    return Math.max(end + (target - end) * w, over, ground) + kerbAt(r.c, r.b, ra + along[i], ra + total + rb);
  });
  return { c: r.c, oneway: !!r.o, lanes: r.n ?? 0, hw: r.w / 20, bridge: !!r.b, pts, ys, along, total, rampW, ends: [ra, rb], wf: pts.map(() => 1), np: new Uint8Array(pts.length), park: r.k === 1, hero: r.h === 1, lo: -r.w / 20, hi: r.w / 20, plo: [], phi: [] };
}

/** The terrain the street surfaces are being draped on (set while makeRoads runs). */
let DRAPE: Terrain | null = null;

/** Street ribbons draped on the terrain; also returns the bridge decks alone. */
const PAINT = new THREE.Color("#e8e5dc");

/** A painted line along a street at a sideways offset: solid, or dashed 3 m on / 5 m off. */
function paintLine(b: Builder, prof: RoadProfile, sides: number[][], offset: (i: number) => number, width: number, dashed: boolean) {
  const { pts, ys, along } = prof;
  const at = (i: number, f: number, dw: number): THREE.Vector3Tuple => {
    const j = Math.min(i + 1, pts.length - 1);
    const x = pts[i][0] + (pts[j][0] - pts[i][0]) * f, z = pts[i][1] + (pts[j][1] - pts[i][1]) * f;
    const nx = sides[i][0] + (sides[j][0] - sides[i][0]) * f, nz = sides[i][1] + (sides[j][1] - sides[i][1]) * f;
    const o = offset(i) + (offset(j) - offset(i)) * f + dw;
    const px = x + nx * o, pz = z + nz * o;
    return [px, (prof.bridge || !DRAPE ? ys[i] + (ys[j] - ys[i]) * f : DRAPE.height(px, pz) + ROAD_LIFT[prof.c]) + 0.03, pz];
  };
  const strip = (i: number, f0: number, f1: number) =>
    b.quad(at(i, f0, -width / 2), at(i, f0, width / 2), at(i, f1, width / 2), at(i, f1, -width / 2), PAINT);
  for (let i = 0; i < pts.length - 1; i++) {
    const s0 = along[i], s1 = along[i + 1], len = s1 - s0;
    if (prof.cut && i >= prof.cut[0] && i < prof.cut[1]) continue;
    if (len < 1e-3 || prof.np[i] || prof.np[i + 1]) continue; // no lines inside a junction
    if (!dashed) { strip(i, 0, 1); continue; }
    // pieces of this segment that fall on a dash
    for (let d = Math.floor(s0 / 8) * 8; d < s1; d += 8) {
      const a = Math.max(d, s0), e = Math.min(d + 3, s1);
      if (e > a) strip(i, (a - s0) / len, (e - s0) / len);
    }
  }
}

/** Lane markings on main roads: edge lines, dashed lane dividers, a solid centre line on two-way roads. */
function laneMarkings(b: Builder, prof: RoadProfile, sides: number[][]) {
  // laid across the free part of the road (so no lane disappears under a footway mapped alongside),
  // narrowing with the road and blended into the next piece where a road is mapped in several ways
  const width = prof.hi - prof.lo;
  if (prof.c !== 0 || width < 6.5) return;
  const n = laneCount(prof);
  const { plo, phi } = prof;
  const across = (f: number) => (i: number) => plo[i] + (phi[i] - plo[i]) * f;
  paintLine(b, prof, sides, (i) => plo[i] + 0.35, 0.15, false);
  paintLine(b, prof, sides, (i) => phi[i] - 0.35, 0.15, false);
  const centre = prof.oneway ? -1 : Math.round(n / 2);
  for (let k = 1; k < n; k++) {
    const o = across(k / n);
    if (k === centre) { paintLine(b, prof, sides, (i) => o(i) - 0.12, 0.12, false); paintLine(b, prof, sides, (i) => o(i) + 0.12, 0.12, false); }
    else paintLine(b, prof, sides, o, 0.13, true);
  }
}

/** Zebra crossings: bars parallel to the road, laid along each crossing footway. */
function zebras(b: Builder, idx: CityIndex, t: Terrain, lanes: Lanes) {
  const unpainted = new Set(idx.unpainted);
  for (const [index,line] of (idx.crossings ?? []).entries()) {
    if (unpainted.has(index)) continue;
    for (let i = 2; i < line.length; i += 2) {
      const ax = line[i - 2] / 10, az = line[i - 1] / 10, bx = line[i] / 10, bz = line[i + 1] / 10;
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 2 || L > 40) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, vx = -uz, vz = ux;
      for (let d = 0.3; d < L - 0.3; d += 0.9) {
        const cx = ax + ux * (d + 0.25), cz = az + uz * (d + 0.25);
        if (!lanes.contains(cx,cz,false,-0.2)) continue;
        const P = (su: number, sv: number): THREE.Vector3Tuple => {
          const x = cx + ux * su * 0.25 + vx * sv * 1.5, z = cz + uz * su * 0.25 + vz * sv * 1.5;
          return [x, t.height(x, z) + ROAD_LIFT[0] + 0.035, z];
        };
        b.quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), PAINT);
      }
    }
  }
}

/** The streets, laid in square cells as they are needed (see makeRoads). */
/** The street surfaces Badem walks on, and the bridge decks. */
export interface RoadSolids { cuts: Excavation; bridges: THREE.BufferGeometry; collision: THREE.BufferGeometry; pavement: Pavements["collision"] }

export interface StreetCells {
  pavements: Pavements;
  /** builds the cells nearest p, for at most budgetMs */
  update(p: THREE.Vector3, budgetMs: number): void;
  /** whether every cell within r of p is built */
  readyAround(p: THREE.Vector3, r: number): boolean;
  readonly done: boolean;
}

/**
 * The streets. What other things need of them is made at once: their profiles (where props and people
 * stand), the surface Badem walks on and the bridge decks. What is only seen, the paved surfaces, lane
 * markings, rails and kerbs, is laid cell by cell (CELL metres square) as the camera nears, nearest first,
 * a few milliseconds a frame; the first cells come before the city shows.
 */
export function streetProfiles(idx: Pick<CityIndex, "roads" | "underpasses" | "crossings">, t: Terrain) {
  const profiles = idx.roads.map((r) => roadProfile(r, t));
  taperJoins(profiles);
  freeWidths(profiles);
  clearOverlaps(profiles,idx.crossings);
  blendLaneBands(profiles);
  idx.roads.forEach((r, i) => {
    if (!r.section) return;
    const data = atob(r.section), p = profiles[i];
    if (data.length !== p.pts.length * 4) throw new Error("Street section length mismatch");
    p.section = new Uint8Array(data.length);
    for (let j = 0; j < data.length; j++) p.section[j] = data.charCodeAt(j);
    fitLanes(p);
  });
  if (idx.underpasses) connect(profiles, idx.underpasses, t);
  return profiles;
}

export function makeRoads(idx: CityIndex, t: Terrain, light: Pick<GroundLight, "apply">): { openings: THREE.Mesh[]; cuts: Excavation; mesh: THREE.Group; profiles: RoadProfile[]; lanes: Lanes; solids: () => RoadSolids; cells: StreetCells } {
  DRAPE = t;
  const profiles = streetProfiles(idx, t);
  const lanes = new Lanes(profiles);
  meetRoads(profiles, lanes, t);
  tramsOnTop(profiles, t);
  // each point's sideways direction along its street
  const sideCache = new Map<number, number[][]>();
  const sides = (ri: number) => sideCache.get(ri) ?? (sideCache.set(ri, sectionNormals(profiles[ri])), sideCache.get(ri)!);

  /** One stretch of a street (point i-1 to i of street ri), into whichever builders are given. */
  const emit = (ri: number, i: number, b: Builder | null, coll: Builder | null, decks: Builder | null) => {
    const r = idx.roads[ri], prof = profiles[ri];
    if (prof.cut && i > prof.cut[0] && i <= prof.cut[1]) return;
    const { pts, ys, hw, wf } = prof;
    const col = ROAD_COLORS[r.c];
    // paving: footways, squares and steps in stone flags; most old-city streets and lanes in setts
    // (Arnavut kaldırımı); main roads and bridges stay asphalt
    const pave = r.b ? 0 : r.c === 3 || r.c === 4 ? 2 : (r.c === 1 || r.c === 2) && Math.abs(r.p[0] * 7 + r.p[1] * 13) % 10 < 7 ? 1 : 0;
    const sd = sides(ri);
    const [nax, naz] = sd[i - 1], [nbx, nbz] = sd[i];
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    let ya = ys[i - 1], yb = ys[i];
    const L = (x: number, z: number, nx: number, nz: number, s: number, y: number): THREE.Vector3Tuple => [x + nx * s, y, z + nz * s];
    const ha = hw * wf[i - 1], hb = hw * wf[i];
    const la = edge(prof, i - 1, -1), lb = edge(prof, i, -1), ra0 = edge(prof, i - 1, 1), rb0 = edge(prof, i, 1);
    if (la + lb + ra0 + rb0 === 0) return;
    // a tram track laid in a street or square: no bed of its own, only the rails set in that paving
    const inStreet = !!prof.cover && prof.cover[i - 1] >= 0 && prof.cover[i] >= 0;
    // the surface follows the ground across its width too (a level ribbon would float on one side of a hill
    // and sink on the other), so it is sampled every few metres
    const lift = prof.cover ? Math.max(prof.cover[i - 1], prof.cover[i], ROAD_LIFT[r.c]) : ROAD_LIFT[r.c];
    const segL = Math.hypot(bx - ax, bz - az);
    const nA = r.b ? 1 : Math.max(1, Math.ceil(segL / 4.5)), nC = r.b ? 1 : Math.max(1, Math.ceil((ha + hb) / 4.5));
    const P = (fa: number, fc: number, dy = 0): THREE.Vector3Tuple => {
      const a = (ra0 + la) * fc - la, c = (rb0 + lb) * fc - lb;
      const x = (ax + nax * a) * (1 - fa) + (bx + nbx * c) * fa;
      const z = (az + naz * a) * (1 - fa) + (bz + nbz * c) * fa;
      const h0 = prof.lift ? liftAt(prof, i, fa) : lift;
      return [x, (r.b ? ya + (yb - ya) * fa : t.height(x, z) + h0) + dy, z];
    };
    // Beside an open ramp the surface stops at its wall: each cross-section keeps its part outside the ramps
    // (none where the centre of the street is in one).
    const reach = Math.max(la, lb, ra0, rb0) + 1;
    const nearCut = !r.b && cuts.near(Math.min(ax, bx) - reach, Math.min(az, bz) - reach, Math.max(ax, bx) + reach, Math.max(az, bz) + reach);
    let trimmed = 0;
    const across = (fa: number): [number, number] | null => {
      if (!nearCut) return [0, 1];
      const open = (fc: number) => { const [x, , z] = P(fa, fc); return cuts.inside(x, z); };
      const mid = (la / (la + ra0 || 1)) * (1 - fa) + (lb / (lb + rb0 || 1)) * fa;
      if (open(mid)) return null;
      const edgeAt = (lo: number, hi: number) => { for (let n = 0; n < 10; n++) { const m = (lo + hi) / 2; if (open(m) === open(lo)) lo = m; else hi = m; } return open(lo) ? hi : lo; };
      const left = open(0) ? edgeAt(0, mid) : 0, right = open(1) ? edgeAt(mid, 1) : 1;
      if (left > 0) trimmed |= 1;
      if (right < 1) trimmed |= 2;
      return [left, right];
    };
    // (in metre-long rows there, so the trimmed edge follows the wall)
    const nRows = nearCut ? Math.max(nA, Math.ceil(segL)) : nA, rows = nearCut ? nRows : 1;
    const spans = Array.from({ length: nRows + 1 }, (_, k) => across(k / nRows));
    const C = (span: [number, number], c: number) => span[0] + (span[1] - span[0]) * c;
    if (!inStreet) {
      // Distance along the centreline keeps the joints continuous around bends.
      const start = prof.along[i - 1];
      if (b) for (let ia = 0; ia < nRows; ia++) for (let ic = 0; ic < nC; ic++) {
        const s0 = spans[ia], s1 = spans[ia + 1];
        if (!s0 || !s1) continue;
        const f0 = ia / nRows, f1 = (ia + 1) / nRows, c0 = ic / nC, c1 = (ic + 1) / nC;
        b.paving(P(f0, C(s0, c0)), P(f0, C(s0, c1)), P(f1, C(s1, c1)), P(f1, C(s1, c0)), col, pave,
          start + f0 * segL, (c0 * 2 - 1) * hw, start + f1 * segL, (c1 * 2 - 1) * hw);
      }
      // Preserve the smooth walking collider under the treads. Only
      // mapped steps with a measurable rise get a stepped silhouette.
      if (b && r.c === 4 && segL > 0.5 && Math.abs(yb-ya)>segL*0.1) {
        const count = Math.min(Math.ceil(Math.abs(yb-ya)/0.15),Math.floor(segL/0.25));
        const rise = Math.abs(yb-ya)/count;
        for (let j=0;j<count;j++) {
          const a = ya<yb ? j/count : 1-j/count, d = a+Math.sign(yb-ya)/count;
          const left = P(a,0,0.012), right = P(a,1,0.012);
          const lo = P(d,0,0.012), hi = P(d,1,0.012);
          const u = P(a,0,rise+0.012), v = P(a,1,rise+0.012);
          b.quad(left,right,v,u,KERB_COL);
          b.quad(u,v,hi,lo,col);
          b.tri(left,u,lo,KERB_COL);
          b.tri(right,v,hi,KERB_COL);
        }
      }
      if (coll) for (let ia = 0; ia < rows; ia++) for (let ic = 0; ic < nC; ic++) {
        const s0 = spans[ia * nRows / rows], s1 = spans[(ia + 1) * nRows / rows];
        if (!s0 || !s1) continue;
        const f0 = ia / rows, f1 = (ia + 1) / rows, c0 = ic / nC, c1 = (ic + 1) / nC;
        coll.quad(P(f0, C(s0, c0)), P(f0, C(s0, c1)), P(f1, C(s1, c1)), P(f1, C(s1, c0)), col);
      }
      if (!r.b && coll) for (const s of [-1, 1]) {
        const RAMP = 0.8;
        const ox = (x: number, nx: number, w: number) => x + nx * s * w;
        const wa = (s > 0 ? ra0 : la) + RAMP, wb = (s > 0 ? rb0 : lb) + RAMP;
        // (no skirt down into a ramp)
        if (nearCut && (trimmed & (s > 0 ? 2 : 1) || spans.some((sp) => !sp) || [0, 0.25, 0.5, 0.75, 1].some((f) =>
          cuts.inside(ox(ax, nax, wa) * (1 - f) + ox(bx, nbx, wb) * f, ox(az, naz, wa) * (1 - f) + ox(bz, nbz, wb) * f)))) continue;
        const ga = t.height(ox(ax, nax, wa), ox(az, naz, wa)) - 0.02, gb = t.height(ox(bx, nbx, wb), ox(bz, nbz, wb)) - 0.02;
        const a0 = P(0, s > 0 ? 1 : 0), b0 = P(1, s > 0 ? 1 : 0);
        const a1: THREE.Vector3Tuple = [ox(ax, nax, wa), Math.min(ga, a0[1]), ox(az, naz, wa)];
        const b1: THREE.Vector3Tuple = [ox(bx, nbx, wb), Math.min(gb, b0[1]), ox(bz, nbz, wb)];
        coll.quad(a0, b0, b1, a1, col);
      }
    }
    if (r.b) decks?.quad(L(ax, az, nax, naz, -ha, ya), L(ax, az, nax, naz, ha, ya), L(bx, bz, nbx, nbz, hb, yb), L(bx, bz, nbx, nbz, -hb, yb), col);
    if ((r.c === 5 || r.c === 6) && b) {
      // the rails, following the ground like the surface they lie on
      const nR = r.b ? 1 : Math.max(1, Math.ceil(segL / 2));
      for (const s of [-0.72, 0.72]) {
        const g = 0.07, f = (c: number) => 0.5 + c / (2 * Math.max(ha, 0.8));
        const dy = inStreet ? 0.025 : 0.04;
        for (let k = 0; k < nR; k++) {
          const f0 = k / nR, f1 = (k + 1) / nR;
          b.quad(P(f0, f(s - g), dy), P(f0, f(s + g), dy), P(f1, f(s + g), dy), P(f1, f(s - g), dy), RAIL);
        }
      }
    }
    if (r.b) {
      // Only standalone footbridges. A footway on a road bridge shares
      // its deck, so edging both sides there would fence off the road.
      if (r.f && segL>0.01) for (const side of [0,1]) {
        const posts = Math.ceil(segL/1.8);
        if (b) {
          for (let j=0;j<posts;j++) {
            const [x,y,z] = P(j/posts,side,0.515);
            b.box(x,y,z,1,0,0.042,0.515,0.042,RAIL);
          }
          const w = 0.036/Math.max(0.5,hw*2);
          for (const h of [0.53,1.03]) {
            b.quad(P(0,side,h-0.04),P(1,side,h-0.04),P(1,side,h+0.04),P(0,side,h+0.04),RAIL);
            b.quad(P(0,side-w,h+0.04),P(1,side-w,h+0.04),P(1,side+w,h+0.04),P(0,side+w,h+0.04),RAIL);
          }
        }
        coll?.quad(P(0,side),P(1,side),P(1,side,1.06),P(0,side,1.06),RAIL);
      }
      // one deck under the bridge's parallel ways (carriageways, tram, footways), so no water shows
      // between them; its fascia runs along the outside
      // (a little narrower where the bridge comes down to the street)
      const endFade = (d: number) => { const e = Math.min(1, d / 6); return e * e * (3 - 2 * e); };
      const [ra, rb] = prof.ends;
      const ea = endFade(Math.min(ra + prof.along[i - 1], rb + prof.total - prof.along[i - 1])), eb = endFade(Math.min(ra + prof.along[i], rb + prof.total - prof.along[i]));
      // (only on the quay: where there is water below, the slab stays full width to the very end)
      const wet = (x: number, z: number, nx: number, nz: number, w: number) => t.height(x + nx * w, z + nz * w) < 1.62 || t.height(x - nx * w, z - nz * w) < 1.62;
      const fa = wet(ax, az, nax, naz, ha + 1.4) ? 1 : ea, fb = wet(bx, bz, nbx, nbz, hb + 1.4) ? 1 : eb;
      const Wa = ha + (1.1 + 0.3 * prof.rampW[i - 1]) * fa, Wb = hb + (1.1 + 0.3 * prof.rampW[i]) * fb;
      // the slab lies at carriageway level, also under a footway (which stands a kerb higher)
      const dk = kerbAt(r.c, r.b, ra + prof.along[i - 1], ra + prof.total + rb), dkb = kerbAt(r.c, r.b, ra + prof.along[i], ra + prof.total + rb);
      if ((dk || dkb) && b) for (const s of [-1, 1]) { // the kerb faces
        b.quad(L(ax, az, nax, naz, s * ha, ya - dk - 0.06), L(bx, bz, nbx, nbz, s * hb, yb - dkb - 0.06), L(bx, bz, nbx, nbz, s * hb, yb), L(ax, az, nax, naz, s * ha, ya), KERB_COL);
      }
      ya -= dk; yb -= dkb;
      // past the ends by a metre and a half, so no hairline of water shows where the bridge meets the quay
      const sl = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / sl, uz = (bz - az) / sl;
      const xa = i === 1 ? 1.5 : 0, xb = i === pts.length - 1 ? 1.5 : 0;
      b?.quad(L(ax - ux * xa, az - uz * xa, nax, naz, -Wa, ya - 0.06), L(ax - ux * xa, az - uz * xa, nax, naz, Wa, ya - 0.06), L(bx + ux * xb, bz + uz * xb, nbx, nbz, Wb, yb - 0.06), L(bx + ux * xb, bz + uz * xb, nbx, nbz, -Wb, yb - 0.06), DECK);
      decks?.quad(L(ax, az, nax, naz, -Wa, ya - 0.06), L(ax, az, nax, naz, Wa, ya - 0.06), L(bx, bz, nbx, nbz, Wb, yb - 0.06), L(bx, bz, nbx, nbz, -Wb, yb - 0.06), DECK);
      if (b) for (const s of [-1, 1]) {
        b.quad(L(ax, az, nax, naz, s * Wa, ya - 1.2), L(bx, bz, nbx, nbz, s * Wb, yb - 1.2), L(bx, bz, nbx, nbz, s * Wb, yb - 0.06), L(ax, az, nax, naz, s * Wa, ya - 0.06), DECK);
      }
    }
  };

  // each stretch filed under the cell of its middle
  const CELL = 500;
  const cellKey = (x: number, z: number) => `${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`;
  const cellStretches = new Map<string, number[]>(); // ri, i pairs
  const cellRoads = new Map<string, number[]>(); // streets whose lane markings go with the cell
  for (let ri = 0; ri < idx.roads.length; ri++) {
    const pts = profiles[ri].pts;
    for (let i = 1; i < pts.length; i++) {
      const k = cellKey((pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2);
      (cellStretches.get(k) ?? cellStretches.set(k, []).get(k)!).push(ri, i);
    }
    const mid = pts[Math.floor(pts.length / 2)];
    const k = cellKey(mid[0], mid[1]);
    (cellRoads.get(k) ?? cellRoads.set(k, []).get(k)!).push(ri);
  }

  // the cells, as they are needed: each one's surfaces and markings, one mesh each
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  pavingShader(mat);
  light.apply(mat);
  const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  light.apply(paintMat);
  const m = new THREE.Group();
  const add = (g: THREE.BufferGeometry, material: THREE.Material) => {
    const part = new THREE.Mesh(g, material);
    part.receiveShadow = true;
    releaseAfterUpload(part); // (drawn only: Badem walks on the collision surface)
    m.add(part);
  };
  const cuts = new Excavation();
  const coll = new Builder({ col: false, wall: false, pat: false });
  const openings: THREE.Mesh[] = [];
  const lining = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true });
  // Batch nearby bores, especially the two directions of a divided road.
  // Distant crossings keep separate bounds for frustum culling.
  const groups: { x: number; z: number; builder: Builder }[] = [];
  for (const { bore } of profiles) if (bore) {
    const a = bore.road.pts[bore.entrance], b = bore.road.pts[bore.exit];
    const x = (a[0]+b[0])/2, z = (a[1]+b[1])/2;
    let group = groups.find(g => Math.hypot(x-g.x, z-g.z) < 350);
    if (!group) {
      group = { x, z, builder: new Builder({ wall: false, pat: false }) };
      groups.push(group);
    }
    buildPassage(bore, t, cuts, coll, group.builder);
  }
  for (const { builder } of groups) {
    const surface = builder.build({ normals: false });
    // Keep the positions for map taps on exposed ramps.
    const mesh = new THREE.Mesh(surface, lining);
    mesh.receiveShadow = true;
    openings.push(mesh);
  }
  // the zebra crossings, all at once (few)
  const zebra = new Builder({ wall: false, pat: false });
  zebras(zebra, idx, t, lanes);
  islands(idx, profiles, lanes, t, zebra);
  if (!zebra.empty) add(zebra.build({ wall: false, pat: false, normals: false }), paintMat);
  const pending = new Set([...cellStretches.keys(), ...cellRoads.keys()]);
  const centre = (k: string) => { const [i, j] = k.split("_").map(Number); return [(i + 0.5) * CELL, (j + 0.5) * CELL]; };
  const buildCell = (k: string) => {
    pending.delete(k);
    const b = new Builder({ wall: false });
    const paint = new Builder({ wall: false, pat: false });
    const st = cellStretches.get(k) ?? [];
    for (let n = 0; n < st.length; n += 2) emit(st[n], st[n + 1], b, null, null);
    for (const ri of cellRoads.get(k) ?? []) laneMarkings(paint, profiles[ri], sides(ri));
    if (!b.empty) add(b.build({ wall: false, pat3: true, normals: false }), mat); // (the paving shader reads aPat.xyz only)
    if (!paint.empty) add(paint.build({ wall: false, pat: false, normals: false }), paintMat);
  };
  const pavements = new Pavements(profiles, t, m, mat, sides, ROAD_LIFT, corners(profiles,lanes), cuts);
  const cells: StreetCells = {
    pavements,
    update(p, budgetMs) {
      if (!pending.size) return;
      const t0 = performance.now();
      const order = [...pending].sort((a, c) => { const [ax, az] = centre(a), [cx, cz] = centre(c); return Math.hypot(ax - p.x, az - p.z) - Math.hypot(cx - p.x, cz - p.z); });
      for (const k of order) { buildCell(k); if (performance.now() - t0 > budgetMs) break; }
    },
    readyAround(p, r) {
      for (const k of pending) { const [x, z] = centre(k); if (Math.hypot(x - p.x, z - p.z) <= r + CELL * 0.71) return false; } // (any cell reaching into the circle)
      return true;
    },
    get done() { return pending.size === 0; },
  };
  // what Badem walks on, made when her physics is: the street surfaces, each with a gentle ramp down to the
  // ground on both sides (bare edges would be ledges at the height of her middle), and the bridge decks
  let made: RoadSolids | null = null;
  const solids = () => {
    if (made) return made;
    const decks = new Builder({ col: false, wall: false, pat: false });
    for (let ri = 0; ri < idx.roads.length; ri++) for (let i = 1; i < profiles[ri].pts.length; i++) emit(ri, i, null, coll, decks);
    islands(idx, profiles, lanes, t, coll);
    return (made = { cuts, bridges: solidGeometry(decks), collision: solidGeometry(coll), pavement: pavements.collision });
  };
  return { openings, cuts, mesh: m, profiles, lanes, solids, cells };
}

/** Tunnel and underpass mouths where a street dives under: concrete headwall, dark opening. */
export function makePortals(idx: CityIndex, t: Terrain): THREE.BufferGeometry | null {
  const b = new Builder();
  const concrete = new THREE.Color("#b9b1a3"), cap = new THREE.Color("#9d958a"), dark = new THREE.Color("#141414");
  for (const [xd, zd, dxp, dzp, wd] of idx.portals ?? []) {
    const x = xd / 10, z = zd / 10, w = wd / 10;
    const l = Math.hypot(dxp, dzp) || 1, dx = dxp / l, dz = dzp / l;
    const y = t.height(x, z);
    const px = -dz, pz = dx; // across the road
    const H = 4.8, half = w / 2;
    const at = (along: number, across: number): [number, number] => [x + dx * along + px * across, z + dz * along + pz * across];
    // the dark way in
    const [ix, iz] = at(3.2, 0);
    b.box(ix, y + H / 2 - 0.3, iz, px, pz, half, H / 2 + 0.3, 2.2, dark);
    // piers either side and the lintel over the opening
    for (const s of [-1, 1]) { const [qx, qz] = at(1.4, s * (half + 0.7)); b.box(qx, y + (H + 1.4) / 2 - 0.6, qz, px, pz, 0.7, (H + 1.4) / 2 + 0.6, 1.4, concrete, cap); }
    const [lx, lz] = at(1.4, 0);
    b.box(lx, y + H + 0.7, lz, px, pz, half + 1.4, 0.7, 1.4, concrete, cap);
    // low retaining walls running back along the approach
    for (const s of [-1, 1]) { const [rx, rz] = at(-6, s * (half + 0.35)); b.box(rx, y + 0.5, rz, dx, dz, 7.2, 0.9, 0.3, concrete, cap); }
  }
  return b.empty ? null : b.build();
}

/** Shared, mipmapped aggregate for asphalt, stone and grass. */
let grainMap: THREE.DataTexture | undefined;
function stoneGrain() {
  if (grainMap) return grainMap;
  const data = new Uint8Array(128 * 128);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(rand(i, 21) * 256);
  const map = new THREE.DataTexture(data, 128, 128, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  grainMap = map;
  return map;
}

/** The land-cover raster is three metres per pixel. Sharpen lawn boundaries close up
 * and give the surrounding paved ground finer joints without changing the coastline. */
function terrainDetail(mat: THREE.MeshLambertMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = { value: stoneGrain() };
    sh.fragmentShader = "uniform sampler2D uGrain;\n" + sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
      float groundPx = length(fwidth(vGroundXZ));
      float nearGround = 1.0 - smoothstep(0.035, 0.22, groundPx);
      if (nearGround > 0.0) {
        vec3 land = diffuseColor.rgb;
        float fine = texture2D(uGrain, vGroundXZ * 0.36).r - 0.5;
        float mottle = texture2D(uGrain, vGroundXZ * 0.012).r - 0.5;
        // Grass and plaster-toned ground from the land-cover palette in pipeline/ground.ts.
        float green = clamp((land.g - land.r + 0.07) / 0.29, 0.0, 1.0);
        float lawn = smoothstep(0.31, 0.65, green + 0.13 * mottle);
        land += (lawn - green) * vec3(-0.15, -0.075, -0.105);
        vec2 slab = abs(fract(vGroundXZ / 0.76) - 0.5);
        float joint = smoothstep(0.487 - groundPx, 0.497 + groundPx, max(slab.x, slab.y));
        float paved = smoothstep(0.32, 0.44, land.b) * (1.0 - lawn);
        land *= 1.0 - 0.24 * joint * paved * (1.0 - smoothstep(0.009, 0.05, groundPx));
        land *= 1.0 + (0.09 + 0.16 * lawn) * fine + (0.045 + 0.19 * lawn) * mottle;
        diffuseColor.rgb = mix(diffuseColor.rgb, max(land, vec3(0.0)), nearGround);
      }`);
  };
}

/** Staggered stone courses with shaded joints and a light-catching bevel. */
function pavingShader(mat: THREE.MeshLambertMaterial) {
  const grain = stoneGrain();
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrain = { value: grain };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aPat;\nvarying vec3 vPave;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPave = aPat;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vPave;
uniform sampler2D uGrain;
float pHash(vec2 p) {
  vec3 h = fract(vec3(p.xyx) * 0.1031);
  h += dot(h, h.yzx + 33.33);
  return fract((h.x + h.y) * h.z);
}
vec3 paving(float kind, vec2 uv, float px) {
  bool small = kind < 1.5;
  vec2 size = small ? vec2(0.225, 0.17) : vec2(1.1, 0.55);
  vec2 q = uv / size;
  q.x += 0.5 * mod(floor(q.y), 2.0);
  if (small) q.x += 0.32 * pHash(vec2(floor(q.y), 3.0));
  vec2 local = (fract(q) - 0.5) * size;
  vec2 edge = size * 0.5 - abs(local);
  float d = min(edge.x, edge.y);
  if (small) d = min(d, (edge.x + edge.y - 0.022) * 0.707);
  float tone = pHash(floor(q)) - 0.5;
  float jointWidth = small ? 0.008 : 0.005;
  float aa = max(px * 0.55, 0.002);
  float joint = 1.0 - smoothstep(jointWidth - aa, jointWidth + aa, d);
  float bevel = 1.0 - smoothstep(jointWidth, jointWidth + aa + 0.015, d);
  float facing = edge.x < edge.y ? sign(local.x) : sign(local.y);
  vec3 stone = vec3(1.0) + tone * (small ? vec3(0.31,0.29,0.25) : vec3(0.12,0.15,0.2));
  stone *= 1.0 + facing * 0.14 * bevel * (1.0 - smoothstep(0.008, 0.032, px));
  return mix(stone, vec3(small ? 0.55 : 0.68), joint);
}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
  vec2 uv = vPave.yz;
  float px = length(fwidth(uv));
  float grain = texture2D(uGrain, uv * 0.39).r - 0.5;
  if (vPave.x > 2.5 && (vPave.x > 3.5 || uv.y < 0.19)) {
    // Continuous kerbstone joints along the cap and face. A narrow dark gutter
    // and a worn lip keep the step readable even with shadows disabled.
    float aa = max(0.001, px * 0.55);
    float joint = 1.0 - smoothstep(0.004-aa, 0.004+aa, abs(fract(uv.x + 0.5)-0.5));
    float fade = 1.0 - smoothstep(0.012, 0.11, px);
    float shade = 1.0;
    if (vPave.x < 3.5) shade += 0.14 + 0.22 * (1.0 - smoothstep(0.0, 0.025, uv.y)) - 0.36 * smoothstep(0.177, 0.19, uv.y);
    else if (vPave.x > 4.5) shade -= 0.38 * smoothstep(0.0, 0.16, uv.y);
    else shade -= 0.25 * (1.0 - smoothstep(0.06, 0.14, uv.y));
    diffuseColor.rgb *= mix(1.0, shade - 0.4 * joint + grain * 0.14, fade);
  } else if (vPave.x > 0.5) {
    float range = vPave.x < 1.5 ? 0.074 : 0.24;
    float fade = 1.0 - smoothstep(0.018, range, px);
    if (fade > 0.0) {
      // A soldier course beside the kerb terminates the staggered slab joints.
      vec2 slab = uv;
      if (vPave.x > 2.5 && uv.y < 0.49) {
        slab = vec2(uv.x * 3.66, (uv.y - 0.19) * 1.833);
        diffuseColor.rgb *= 1.0 - 0.105 * fade;
      } else if (vPave.x > 1.5) slab.y -= 0.49;
      diffuseColor.rgb *= mix(vec3(1.0), paving(vPave.x, slab, px), fade);
    }
    diffuseColor.rgb *= 1.0 + grain * 0.094;
  } else if (px > 0.0) {
    diffuseColor.rgb *= 1.0 + grain * 0.17;
  }`);
  };
}

/**
 * Where streets join. OSM ways meet at shared nodes, at their ends or anywhere along another way.
 * - A street that carries straight on into a narrower one tapers over its last stretch to that width
 *   (two ways meeting end to end both go to the middle width), so the join is a smooth narrowing.
 * - Near a junction (a split, a merge, a side street) no lane lines are painted, as on real junction
 *   boxes; otherwise each way's edge and lane lines would cross the others'.
 */
function taperJoins(profiles: RoadProfile[]) {
  const family = (c: number) => (c <= 2 ? 0 : c <= 4 ? 1 : -1); // motor roads; footways and steps; (rails: none)
  const grid = new Map<string, [number, number][]>(); // 2 m cells → [profile, point]
  const key = (x: number, z: number) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
  profiles.forEach((p, k) => {
    if (family(p.c) < 0) return;
    p.pts.forEach(([x, z], i) => { const id = key(x, z); const l = grid.get(id); if (l) l.push([k, i]); else grid.set(id, [[k, i]]); });
  });
  const dirAt = (p: RoadProfile, i: number): [number, number] => {
    const a = p.pts[Math.max(0, i - 1)], b = p.pts[Math.min(p.pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const taper = (p: RoadProfile, start: boolean, target: number, L: number) => {
    for (let i = 0; i < p.pts.length; i++) {
      const d = start ? p.along[i] : p.total - p.along[i];
      if (d >= L) continue;
      const u = d / L, w = 1 - u * u * (3 - 2 * u);
      p.wf[i] *= 1 + (target / p.hw - 1) * w;
    }
  };
  const clearLines = (p: RoadProfile, start: boolean, D: number) => {
    for (let i = 0; i < p.pts.length; i++) if ((start ? p.along[i] : p.total - p.along[i]) < D) p.np[i] = 1;
  };
  profiles.forEach((A, ka) => {
    if (family(A.c) < 0 || A.pts.length < 2) return;
    for (const start of [true, false]) {
      const ie = start ? 0 : A.pts.length - 1;
      const [ex, ez] = A.pts[ie];
      // the other ways touching this end: nearest point of each
      const hits = new Map<number, { i: number; d: number }>();
      const cx = Math.floor(ex / 2), cz = Math.floor(ez / 2);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [k, i] of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
        if (k === ka || family(profiles[k].c) !== family(A.c)) continue;
        const d = Math.hypot(profiles[k].pts[i][0] - ex, profiles[k].pts[i][1] - ez);
        if (d < 1.2 && (!hits.has(k) || d < hits.get(k)!.d)) hits.set(k, { i, d });
      }
      if (!hits.size) continue;
      // which way it heads out of this end, and the touching way that carries straight on
      const [adx, adz] = dirAt(A, ie);
      const out: [number, number] = start ? [-adx, -adz] : [adx, adz];
      let cont: { k: number; i: number; atEnd: boolean } | null = null, best = 0.82;
      for (const [k, { i }] of hits) {
        const B = profiles[k], [bx, bz] = dirAt(B, i);
        const c = Math.abs(out[0] * bx + out[1] * bz);
        if (c > best) { best = c; cont = { k, i, atEnd: i === 0 || i === B.pts.length - 1 }; }
      }
      const L = Math.min(24, A.total * 0.45);
      const simple = hits.size === 1 && cont && cont.atEnd; // two ways end to end: a plain continuation
      if (cont) {
        const B = profiles[cont.k];
        // Two roads meeting on a bend must end on the same cross-section.
        // Independent normals leave a wedge of bare terrain between ribbons.
        if (A.c <= 2 && !A.bridge && !B.bridge && cont.atEnd && hits.get(cont.k)!.d < 0.01) {
          const [dx, dz] = dirAt(B, cont.i);
          const sign = start === (cont.i === 0) ? -1 : 1;
          const x = adx + sign * dx, z = adz + sign * dz, len = Math.hypot(x, z);
          if (len > 1.8) A[start ? "startNormal" : "endNormal"] = [-z / len, x / len];
        }
        if (simple && Math.abs(B.hw - A.hw) > 0.3) taper(A, start, (A.hw + B.hw) / 2, L);
        else if (!simple && B.hw < A.hw - 0.3) taper(A, start, B.hw, L);
      }
      // where two ways meet end to end with a different number of lanes, the lines stop over the narrowing
      if (simple && A.lanes !== profiles[cont!.k].lanes) clearLines(A, start, L);
    }
  });
}

// A mapped path can continue across a street without being a marked crossing. Sink only
// the overlapping stretches below the asphalt. The same heights feed drawing and physics.
function meetRoads(profiles: RoadProfile[], lanes: Lanes, t: Terrain) {
  for (const p of profiles) {
    if (p.bridge || (p.c !== 3 && p.c !== 4)) continue;
    for (let i = 1; i < p.pts.length; i++) {
      const [x, z] = p.pts[i - 1], [X, Z] = p.pts[i];
      const n = Math.ceil((p.along[i] - p.along[i - 1]) / 1.5) || 1;
      const margin = Math.min(2, p.hw * Math.max(p.wf[i - 1], p.wf[i]));
      for (let j = 0; j <= n; j++) {
        if (!lanes.contains(x + (X - x) * j / n, z + (Z - z) * j / n, false, margin)) continue;
        p.lift ??= new Float32Array(p.pts.length).fill(ROAD_LIFT[p.c]);
        p.lift[i - 1] = p.lift[i] = 0.055;
        p.ys[i - 1] = t.height(x, z) + p.lift[i - 1];
        p.ys[i] = t.height(X, Z) + p.lift[i];
        break;
      }
    }
  }
}

function liftAt(p: RoadProfile, i: number, u: number) {
  return p.lift ? p.lift[i - 1] + (p.lift[i] - p.lift[i - 1]) * u : ROAD_LIFT[p.c];
}

/**
 * Tram tracks run in the street. Where a track lies inside a street or square surface, it gets no bed of its
 * own: its rails are set in that paving, at that surface's height (`cover`, the surface's lift above the
 * ground, per track point). Elsewhere it runs on its own bed.
 */
function tramsOnTop(profiles: RoadProfile[], t: Terrain) {
  const CELL = 12;
  const grid = new Map<string, [RoadProfile, number][]>();
  for (const p of profiles) {
    if (p.c === 5 || p.c === 6 || p.bridge) continue;
    for (let i = 1; i < p.pts.length; i++) {
      const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i];
      for (const [x, z] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2], [bx, bz]]) {
        const id = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        const l = grid.get(id);
        if (!l) grid.set(id, [[p, i]]); else if (l[l.length - 1][0] !== p || l[l.length - 1][1] !== i) l.push([p, i]);
      }
    }
  }
  for (const tr of profiles) {
    if (tr.c !== 5 || tr.bridge) continue;
    tr.cover = tr.pts.map(([x, z]) => {
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      let top = -1;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [p, i] of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
        const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i];
        const ddx = bx - ax, ddz = bz - az, l2 = ddx * ddx + ddz * ddz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * ddx + (z - az) * ddz) / l2));
        const d = Math.hypot(ax + ddx * u - x, az + ddz * u - z);
        // (the rails, 0.8 m either side of the centre, both within that surface)
        if (d > p.hw * Math.min(p.wf[i - 1], p.wf[i]) - 0.9) continue;
        top = Math.max(top, liftAt(p, i, u));
      }
      return top;
    });
    // (the trams ride on the surface the rails are set in)
    tr.ys = tr.pts.map(([x, z], k) => t.height(x, z) + (tr.cover![k] >= 0 ? tr.cover![k] : ROAD_LIFT[5]));
  }
}

/**
 * How much of each street is free for driving, as [left, right] offsets from its centreline (right of
 * travel along +s is positive): a footway or a tram track mapped alongside may cover part of it.
 */
function freeWidths(profiles: RoadProfile[]) {
  const CELL = 12, grid = new Map<string, [RoadProfile, number][]>();
  for (const q of profiles) {
    if (q.c !== 3 && q.c !== 4 && q.c !== 5) continue;
    for (let i = 1; i < q.pts.length; i++) {
      const [ax, az] = q.pts[i - 1], [bx, bz] = q.pts[i];
      for (const [x, z] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2], [bx, bz]]) {
        const id = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        const l = grid.get(id);
        if (!l) grid.set(id, [[q, i]]); else if (l[l.length - 1][0] !== q || l[l.length - 1][1] !== i) l.push([q, i]);
      }
    }
  }
  const free = (p: RoadProfile): [number, number] => {
    let lo = -p.hw, hi = p.hw, n = 0;
    for (let j = 0; j < p.pts.length; j++) {
      const [x, z] = p.pts[j];
      const a = p.pts[Math.max(0, j - 1)], b = p.pts[Math.min(p.pts.length - 1, j + 1)];
      const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / dl, nz = (b[0] - a[0]) / dl; // right of +s
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      let jlo = -p.hw, jhi = p.hw;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [q, i] of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
        if (p.bridge !== q.bridge) continue;
        const [ax, az] = q.pts[i - 1], [bx, bz] = q.pts[i];
        const ddx = bx - ax, ddz = bz - az, l2 = ddx * ddx + ddz * ddz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * ddx + (z - az) * ddz) / l2));
        const qx = ax + ddx * u - x, qz = az + ddz * u - z;
        const o = qx * nx + qz * nz, along = Math.abs(qx * nz - qz * nx);
        if (along > 2 || Math.abs(o) >= p.hw + q.hw) continue; // not alongside, or not overlapping
        // the other way must run alongside (a crossing footway is not an edge)
        if (Math.abs((ddx * (b[0] - a[0]) + ddz * (b[1] - a[1])) / (Math.sqrt(l2) * dl)) < 0.85) continue;
        if (o > 0) jhi = Math.min(jhi, o - q.hw); else jlo = Math.max(jlo, o + q.hw);
      }
      if (jlo > -p.hw || jhi < p.hw) n++;
      lo = Math.max(lo, jlo); hi = Math.min(hi, jhi);
    }
    // only where it runs alongside for a good part of the street; never squeezed below a lane each way
    if (n < p.pts.length * 0.3) return [-p.hw, p.hw];
    return [Math.min(lo, -Math.min(p.hw, 1.4)), Math.max(hi, Math.min(p.hw, 1.4))];
  };
  for (const p of profiles) if (p.c === 0 || p.c === 1) [p.lo, p.hi] = free(p);
}

/** Lanes of a street: from OSM, else as many as fit its free width (at least one each way on two-way streets). */
export function laneCount(p: RoadProfile): number {
  return p.lanes || Math.max(p.oneway ? 1 : 2, Math.round((p.hi - p.lo) / (p.c === 0 ? 3.4 : 3.2)));
}

/**
 * Junction boxes: no lane lines on a way where it runs over the surface of another motor road that is
 * at least as important (a side street's lines stop at the main road; at a fork or a merge of equal
 * ways neither paints over the other). The more important road keeps its lines through the junction,
 * and ways joined end to end (a long road mapped in short pieces) keep theirs continuous.
 */
function clearOverlaps(profiles: RoadProfile[], crossings: number[][] = []) {
  const motor = (p: RoadProfile) => p.c <= 2;
  const rank = (p: RoadProfile) => (2 - p.c) * 100 + p.hw; // class first, then width
  const CELL = 16, grid = new Map<string, [RoadProfile, number][]>();
  for (const q of profiles) {
    if (!motor(q)) continue;
    for (let i = 1; i < q.pts.length; i++) {
      const [ax, az] = q.pts[i - 1], [bx, bz] = q.pts[i];
      for (const [x, z] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2], [bx, bz]]) {
        const id = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        const l = grid.get(id);
        if (!l) grid.set(id, [[q, i]]); else if (l[l.length - 1][0] !== q || l[l.length - 1][1] !== i) l.push([q, i]);
      }
    }
  }
  // Interrupt the divider on both approaches, including an oblique
  // crossing where the centreline meets the zebra before the edge line.
  for (const line of crossings) for (let k=2;k<line.length;k+=2) {
    const x = line[k-2]/10, z = line[k-1]/10;
    const dx = line[k]/10-x, dz = line[k+1]/10-z;
    const n = Math.ceil(Math.hypot(dx,dz)/2);
    for (let j=0;j<=n && n>0;j++) {
      const u = x+dx*j/n, v = z+dz*j/n;
      const a = Math.floor(u/CELL), b = Math.floor(v/CELL);
      for (let m=a-1;m<=a+1;m++) for (let l=b-1;l<=b+1;l++)
        for (const [p,i] of grid.get(`${m},${l}`) ?? []) {
          if (p.bridge || p.c !== 0 || p.np[i]) continue;
          const [X,Z] = p.pts[i], [X0,Z0] = p.pts[i-1];
          const tx = X-X0, tz = Z-Z0, len = Math.hypot(tx,tz);
          if (len && Math.abs((X-u)*tz-(Z-v)*tx) <= len*(p.hw+0.5) &&
              Math.abs((X-u)*tx+(Z-v)*tz) <= len*4.8) p.np[i] = 1;
        }
    }
  }
  for (const A of profiles) {
    if (!motor(A)) continue;
    const ra = rank(A);
    for (let k = 0; k < A.pts.length; k++) {
      const [x, z] = A.pts[k];
      const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
      let covered = false;
      for (let dx = -1; dx <= 1 && !covered; dx++) for (let dz = -1; dz <= 1 && !covered; dz++) for (const [B, i] of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
        if (B === A || rank(B) < ra) continue;
        const [ax, az] = B.pts[i - 1], [bx, bz] = B.pts[i];
        const ddx = bx - ax, ddz = bz - az, l2 = ddx * ddx + ddz * ddz || 1;
        const u = ((x - ax) * ddx + (z - az) * ddz) / l2;
        if (u < 0 || u > 1) continue; // beyond its ends: a way carrying on from it, not across it
        const d = Math.hypot(ax + ddx * u - x, az + ddz * u - z);
        if (d < B.hw * Math.min(B.wf[i - 1], B.wf[i]) + A.hw * 0.6 - 0.3) { covered = true; break; }
      }
      if (covered) A.np[k] = 1;
    }
  }
}

/**
 * The band lane lines are laid in, per point: the free width, narrowing with the road, and where a road
 * is mapped as several ways end to end with the same lanes, blended over the last stretch of each to
 * meet in the middle, so the lines run on without a jump.
 */
function blendLaneBands(profiles: RoadProfile[]) {
  for (const p of profiles) { p.plo = p.wf.map((w) => p.lo * w); p.phi = p.wf.map((w) => p.hi * w); }
  const key = (q: [number, number]) => `${Math.round(q[0] * 2)},${Math.round(q[1] * 2)}`;
  const ends = new Map<string, { p: RoadProfile; start: boolean }[]>();
  for (const p of profiles) {
    if (p.c > 2) continue;
    for (const start of [true, false]) {
      const id = key(start ? p.pts[0] : p.pts[p.pts.length - 1]);
      const l = ends.get(id);
      if (l) l.push({ p, start }); else ends.set(id, [{ p, start }]);
    }
  }
  const band = (e: { p: RoadProfile; start: boolean }): [number, number] => {
    const i = e.start ? 0 : e.p.pts.length - 1;
    return [e.p.plo[i], e.p.phi[i]];
  };
  const jobs: [{ p: RoadProfile; start: boolean }, number, number][] = [];
  for (const list of ends.values()) {
    if (list.length !== 2) continue;
    const [a, c] = list;
    if (laneCount(a.p) !== laneCount(c.p) || a.p.oneway !== c.p.oneway) continue;
    // c's band in a's frame: the same way round if one ends where the other starts, else mirrored
    const same = a.start !== c.start;
    const [clo, chi] = band(c);
    const [alo, ahi] = band(a);
    const lo = (alo + (same ? clo : -chi)) / 2, hi = (ahi + (same ? chi : -clo)) / 2;
    jobs.push([a, lo, hi]);
    jobs.push([c, same ? lo : -hi, same ? hi : -lo]);
  }
  for (const [e, lo, hi] of jobs) {
    const p = e.p, L = Math.min(24, p.total * 0.45);
    const i0 = e.start ? 0 : p.pts.length - 1;
    const dlo = lo - p.plo[i0], dhi = hi - p.phi[i0];
    for (let i = 0; i < p.pts.length; i++) {
      const d = e.start ? p.along[i] : p.total - p.along[i];
      if (d >= L) continue;
      const u = d / L, w = 1 - u * u * (3 - 2 * u);
      p.plo[i] += dlo * w; p.phi[i] += dhi * w;
    }
  }
}

export interface Pond { ring: [number, number][]; y: number; swans: boolean }

// Both rails meeting at a bend need the same end point. Limit the mitre at sharp turns.
export function bankLine(r: Pond["ring"], width: number): Pond["ring"] {
  const n = r.length;
  let area = 0;
  const normals = r.map(([x, z], i) => {
    const [a, b] = r[(i + 1) % n], length = Math.hypot(a - x, b - z) || 1;
    area += x * b - z * a;
    return [(b - z) / length, (x - a) / length];
  });
  return r.map(([x, z], i) => {
    const [ax, az] = normals[(i + n - 1) % n], [bx, bz] = normals[i];
    const scale = Math.sign(area) * width / Math.max(0.55, 1 + ax * bx + az * bz);
    return [x + (ax + bx) * scale, z + (az + bz) * scale];
  });
}

/** A level water surface a little below the lowest bank, shared with birds and park fittings. */
export function makePonds(idx: CityIndex, t: Terrain, material: THREE.Material) {
  const pos: number[] = [];
  const ponds: Pond[] = [];
  const banks = new Builder({ wall: false, pat: false });
  const wet = new THREE.Color("#59594a"), rim = new THREE.Color("#ad9e82"), face = new THREE.Color("#8a816d");
  for (const pd of idx.ponds ?? []) {
    const ring: [number, number][] = [];
    for (let i = 0; i < pd.p.length; i += 2) ring.push([pd.p[i] / 10, pd.p[i + 1] / 10]);
    if (ring.length < 3) continue;
    let y = Infinity;
    for (const [x, z] of ring) y = Math.min(y, t.height(x, z));
    y -= 0.25;
    ponds.push({ ring, y, swans: !!pd.swans });
    // Close the gap between the level water and the sloping cut in the terrain.
    const coping = pd.swans ? bankLine(ring, 0.65) : undefined;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[j], [x, z] = ring[i];
      const ha = t.height(a, b) + 0.05, hb = t.height(x, z) + 0.05;
      if (coping) {
        const [u, v] = coping[j], [s, q] = coping[i];
        banks.quad([a, y - 0.1, b], [x, y - 0.1, z], [x, y + 0.1, z], [a, y + 0.1, b], wet);
        banks.quad([a, ha, b], [x, hb, z], [s, t.height(s, q) + 0.04, q], [u, t.height(u, v) + 0.04, v], rim);
      }
      const low = y + (coping ? 0.1 : -0.1);
      banks.quad([a, low, b], [x, low, z], [x, hb, z], [a, ha, b], face);
    }
    const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const tri of tris) for (const k of [tri[0], tri[2], tri[1]]) pos.push(ring[k][0], y, ring[k][1]);
  }
  if (!pos.length) return { mesh: null, ponds };
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  const edge = new THREE.Mesh(banks.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  edge.receiveShadow = true;
  mesh.add(edge);
  mesh.receiveShadow = true;
  return { mesh, ponds };
}

/**
 * The height of whatever Badem or a prop would stand on at (x, z): the street, square or footway surface
 * there (each draped a hand's width above the ground), a bridge deck, or else the bare ground.
 */
export function surfaceHeight(profiles: RoadProfile[], t: Terrain): (x: number, z: number) => number {
  const CELL = 16;
  const grid = new Map<string, [RoadProfile, number][]>();
  for (const p of profiles) {
    if (p.c === 6) continue;
    for (let i = 1; i < p.pts.length; i++) {
      const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CELL));
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        const id = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        const l = grid.get(id);
        if (!l) grid.set(id, [[p, i]]); else if (l[l.length - 1][0] !== p || l[l.length - 1][1] !== i) l.push([p, i]);
      }
    }
  }
  return (x, z) => {
    const g = t.height(x, z);
    let y = g;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [p, i] of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
      const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i];
      const ddx = bx - ax, ddz = bz - az, l2 = ddx * ddx + ddz * ddz || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * ddx + (z - az) * ddz) / l2));
      const dist = Math.hypot(ax + ddx * u - x, az + ddz * u - z);
      if (p.section) {
        if (u === 0 || u === 1) {
          const beyond = (x - ax - ddx * u) * ddx + (z - az - ddz * u) * ddz;
          if (beyond * beyond > 0.0001 * l2) continue;
        }
        const side = ddx * (z - az) - ddz * (x - ax) > 0 ? 1 : -1;
        const out = dist - (edge(p, i - 1, side) * (1 - u) + edge(p, i, side) * u);
        const lift = ROAD_LIFT[p.c];
        y = Math.max(y, g + (out <= 0 ? lift : pavementLift(p, i, side, u, out, lift)));
        continue;
      }
      if (dist > p.hw * Math.max(p.wf[i - 1], p.wf[i])) continue;
      if (p.bridge) y = Math.max(y, p.ys[i - 1] + (p.ys[i] - p.ys[i - 1]) * u);
      else if (p.c === 5) { if (!p.cover || p.cover[i] < 0) y = Math.max(y, g + ROAD_LIFT[5]); }
      else y = Math.max(y, g + liftAt(p, i, u));
    }
    return y;
  };
}
