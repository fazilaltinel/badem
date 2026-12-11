// Building footprints → style, height and terrain base, packed per tile.
import type { OsmElement } from "./fetch";
import { centroid, pointInRing, signedArea, simplifyRing, type Projection, type Ring } from "./geo";
import { toPolys } from "./osm";
import { sample, type Grid } from "./terrain";

// Keep in sync with src/world/styles.ts
export const STYLE = { apartman: 0, wooden: 1, commercial: 2, stone: 3, mosque: 4, minaret: 5, canopy: 6, church: 7, tower: 8, part: 9 } as const;

// Keep in sync with src/world/styles.ts
export const ROOF = { auto: 0, flat: 1, dome: 2, pyramidal: 3, onion: 4, hipped: 5, gabled: 6, skillion: 7, domes: 8, bazaar: 9, bedesten: 10 } as const;

/** Landmark codes. Mosques with hand-set proportions: 100 + 10 × semi-domes + minarets to generate. */
export const KIND = { none: 0, galata: 1, beyazitTower: 2, ayasofya: 3, sultanahmet: 4, anitkabir: 5, atakule: 6, tbmm: 7, hacibayram: 8, portico: 9, guven: 10, uniGate: 11, shops: 12, galatasaray: 13, restored: 14, brick: 15 } as const;
const HERO_MOSQUES: [RegExp, number][] = [
  [/^Süleymaniye Cami/, 120],
  [/^Beyazıt Cami/, 120],
  [/^Yeni Cami/, 142],
  [/^Şehzadebaşı Cami|^Şehzade Mehmet Cami/, 142],
  [/^Fatih Cami/, 142],
  [/^Nuruosmaniye Cami/, 102],
  [/^Rüstem Paşa Cami/, 101],
  [/^Küçük Ayasofya Cami/, 101],
  [/^Sokollu Mehmet Paşa Cami/, 101],
  [/^Laleli Cami/, 102],
  // Kocatepe (1987): four half-domes, four minarets of 88 m at the corners of the prayer hall (encoded 5)
  [/^Kocatepe Cami/, 145],
];

export interface Building {
  id: number;
  style: number;
  floors: number;
  base: number; // metres: lowest ground under the footprint, or the bottom of a raised part
  top: number;  // metres, roof height (absolute)
  roof: number; // ROOF code
  roofH: number; // metres
  kind: number;
  partOf?: number; // landmark kind inherited by building parts
  raised: boolean;
  seed: number;
  rings: Ring[]; // [outer, ...holes]
  c: [number, number];
}

function rand(id: number, k = 0): number {
  let t = (Math.imul(id | 0, 2654435761) ^ Math.imul(k + 1, 40503)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

function num(v?: string): number | null {
  if (!v) return null;
  const n = parseFloat(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function classify(t: Record<string, string>, area: number, id: number): number {
  const b = t.building ?? "";
  if (t["tower:type"] === "minaret" || b === "minaret" || t.man_made === "minaret") return STYLE.minaret;
  // (some minarets are mapped as small towers tagged building=mosque, as at Beyazıt)
  if ((t["building:part"] || b === "mosque") && t.man_made === "tower" && area < 40) return STYLE.minaret;
  if (b === "mosque" || (t.amenity === "place_of_worship" && t.religion === "muslim" && area > 60)) return STYLE.mosque;
  if (b === "church" || b === "cathedral" || b === "synagogue" || (t.amenity === "place_of_worship" && t.religion !== "muslim")) return STYLE.church;
  if (t.man_made === "tower" || t.man_made === "lighthouse") return STYLE.tower;
  if (b === "roof" || b === "canopy" || b === "carport") return STYLE.canopy;
  if (t.historic || b === "palace" || b === "public" || b === "government" || b === "university" || b === "school" || b === "hospital" || b === "train_station" || b === "museum" || b === "ruins")
    return STYLE.stone;
  if (b === "commercial" || b === "retail" || b === "office" || b === "hotel") return STYLE.commercial;
  // (a "house" the size of a block is a mansion or an institution, in stone)
  if ((b === "house" || b === "detached") && area > 600) return STYLE.stone;
  if (b === "house" || b === "detached" || (area < 90 && rand(id, 7) < 0.35)) return STYLE.wooden;
  return rand(id, 9) < 0.18 ? STYLE.commercial : STYLE.apartman;
}

function floorsFor(style: number, area: number, id: number): number {
  const r = rand(id, 3);
  switch (style) {
    case STYLE.wooden: return 2 + Math.floor(r * 2);
    case STYLE.apartman: return area < 60 ? 3 + Math.floor(r * 2) : area < 250 ? 4 + Math.floor(r * 3) : 5 + Math.floor(r * 3);
    case STYLE.commercial: return area < 120 ? 3 + Math.floor(r * 3) : 4 + Math.floor(r * 4);
    case STYLE.stone: return area < 300 ? 2 + Math.floor(r * 2) : 3 + Math.floor(r * 2);
    default: return 1;
  }
}

export function buildBuildings(proj: Projection, els: OsmElement[], terrain: Grid): Building[] {
  const out: Building[] = [];
  for (const el of els) {
    const t = el.tags ?? {};
    const isPart = !!t["building:part"] && !t.building;
    if (t.building === "construction" || t.building === "no" || t.location === "underground" || t.building === "ruins") continue;
    // (passages and tunnels mapped as buildings: they run under the streets)
    if (t.tunnel === "yes" || t.man_made === "tunnel" || t.indoor === "yes") continue;
    // stations below the street (metro, suburban rail), mapped with a negative layer and no location: they
    // would stand on the roads above them
    const layer = parseFloat((t.layer ?? "0").split(";")[0]) || 0;
    if (layer < 0 && (t.building === "train_station" || t.building === "transportation" || t.public_transport || t.railway)) continue;
    for (const p of toPolys(proj, el)) {
      const outer = simplifyRing(p.outer, 0.25);
      const area = signedArea(outer);
      if (outer.length < 3 || area < 4) continue;
      const minH = num(t.min_height) ?? 0;
      let style = isPart ? STYLE.part : classify(t, area, el.id);
      if (isPart && minH < 1 && (t.man_made === "tower" || t["tower:type"] === "minaret") && area < 40) style = STYLE.minaret;
      const levels = num(t["building:levels"]);
      const tagH = num(t.height);
      let floors = levels ? Math.max(1, Math.round(levels)) : floorsFor(style, area, el.id);
      // (a footprint the size of a kiosk or a booth, an ATM's or a guard's: one storey, not a thin tower)
      if (!levels && area < 25 && style !== STYLE.minaret && style !== STYLE.tower) floors = 1;
      const fh = style === STYLE.stone || style === STYLE.commercial ? 3.6 : 3.1;
      let h = tagH ?? floors * fh + (style === STYLE.wooden ? 0.6 : 0.9);
      if (style === STYLE.mosque && !tagH) h = Math.min(22, Math.max(7, Math.sqrt(area) * 0.42));
      if (style === STYLE.minaret && !tagH) h = Math.min(70, Math.max(18, 30 + Math.sqrt(area) * 2.5));
      if (style === STYLE.church && !tagH) h = Math.min(24, Math.max(9, Math.sqrt(area) * 0.5));
      if (style === STYLE.canopy && !tagH) h = 4;
      if (style === STYLE.tower && !tagH) h = 25;
      if (style === STYLE.mosque || style === STYLE.minaret) floors = 1;
      const rings = [outer, ...p.holes.map((r) => simplifyRing(r, 0.25)).filter((r) => r.length >= 3)];
      let gmin = Infinity, gmax = -Infinity, gsum = 0;
      for (const [x, z] of outer) { const g = sample(terrain, x, z); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); gsum += g; }
      const gavg = gsum / outer.length;
      if (isPart && !tagH) h = Math.max(minH + 3, levels ? levels * 3.5 : 8);
      let roof: number = ROOF[(t["roof:shape"] ?? "auto") as keyof typeof ROOF] ?? ROOF.flat;
      // the Spice Bazaar: an L of stone halls under rows of small lead domes, like a bedesten
      if (/^Mısır Çarşısı$/.test(t.name ?? "")) { roof = ROOF.bedesten; style = STYLE.stone; }
      const span = Math.sqrt(area / Math.PI);
      let roofH = num(t["roof:height"]) ?? 0;
      if (!roofH) {
        if (roof === ROOF.dome) roofH = Math.min(span, (h - minH) * 0.8);
        else if (roof === ROOF.onion) roofH = Math.min(span * 1.6, (h - minH) * 0.8);
        else if (roof === ROOF.pyramidal) roofH = Math.min(area < 50 ? span * 3 : span * (outer.length >= 12 ? 1.2 : 0.5), (h - minH) * 0.6);
        else if (roof === ROOF.hipped || roof === ROOF.gabled) roofH = Math.min(span * 0.5, 5);
      }
      const name = t.name ?? "";
      let kind: number = KIND.none;
      if (/^Galata Kulesi/.test(name)) kind = KIND.galata;
      else if (/^Beyazıt Kulesi/.test(name)) kind = KIND.beyazitTower;
      else if (/^Ayasofya$|Ayasofya-i Kebir/.test(name)) kind = KIND.ayasofya;
      else if (/^Sultanahmet Cami|^Sultan Ahmet Cami/.test(name)) kind = KIND.sultanahmet;
      else if (/^Anıtkabir($| Şeref Holü| Mozole)|Atatürk'ün Mozolesi/i.test(name)) kind = KIND.anitkabir;
      else if (/^Atakule$/i.test(name)) kind = KIND.atakule;
      else if (/^Türkiye Büyük Millet Meclisi$/.test(name)) kind = KIND.tbmm;
      else if (/^Hacı Bayram(-ı)? Veli Camii/.test(name)) kind = KIND.hacibayram;
      else if (/^Güven(lik)? (Abidesi|Anıtı)$|^Güvenpark Anıtı$/.test(name)) kind = KIND.guven;
      else if (/^Seraskerlik Kapısı$|^İstanbul Üniversitesi (Ana )?(Giriş )?Kapısı$/.test(name)) kind = KIND.uniGate;
      else if (/^Galatasaray Lisesi$/.test(name) && area > 2000) kind = KIND.galatasaray;
      else if (t["building:material"] === "brick" && style !== STYLE.mosque) kind = KIND.brick;
      else if (style === STYLE.mosque) kind = HERO_MOSQUES.find(([re]) => re.test(name))?.[1] ?? 0;
      if (kind === KIND.ayasofya) style = STYLE.mosque;
      // Hacı Bayram stands level on its terrace at the uphill ground, its plinth reaching down the slope: the
      // drop is passed in roofH (its roof is drawn by its own code)
      if (kind === KIND.hacibayram) { out.push({ id: el.id, style, floors, base: gmax, top: gmax + h, roof, roofH: gmax - gmin, kind, raised: false, seed: Math.floor(rand(el.id, 1) * 32767), rings, c: centroid(outer) }); continue; }
      out.push({
        id: el.id, style, floors, base: minH > 0 ? gavg + minH : gmin, top: gavg + h, roof, roofH, kind, raised: minH > 0,
        seed: Math.floor(rand(el.id, 1) * 32767), rings, c: centroid(outer),
      });
    }
  }
  return out;
}

/** Parts (Simple 3D Buildings) replace their outline: drop outlines mostly covered by non-minaret parts,
 *  and let the parts inherit the outline's landmark kind (for colours). */
export function resolveParts(bs: Building[]): Building[] {
  const parts = bs.filter((b) => b.style === STYLE.part || (b.style === STYLE.minaret && b.id && b.raised === false));
  const drop = new Set<Building>();
  for (const b of bs) {
    if (b.style === STYLE.part || b.style === STYLE.minaret) continue;
    const ring = b.rings[0];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    let covered = 0;
    const inside: Building[] = [];
    for (const p of parts) {
      const [cx, cz] = p.c;
      if (cx < x0 || cx > x1 || cz < z0 || cz > z1 || !pointInRing(cx, cz, ring)) continue;
      inside.push(p);
      if (p.style === STYLE.part && !p.raised) covered += signedArea(p.rings[0]);
    }
    if (!inside.length) continue;
    for (const p of inside) if (!p.partOf) p.partOf = b.kind || (b.style === STYLE.mosque ? KIND.sultanahmet : 0);
    // a mosque whose parts carry no real heights (Kocatepe: a dome part 8 m high) is better drawn by the
    // parametric generator from its outline than as low slabs
    const tallest = Math.max(...inside.filter((p) => p.style === STYLE.part).map((p) => p.top - p.base), 0);
    if (b.style === STYLE.mosque && tallest < 18) { for (const p of inside) if (p.style === STYLE.part) drop.add(p); continue; }
    if (covered >= 0.45 * signedArea(ring)) drop.add(b);
    // a mosque only partly described by parts (Süleymaniye: four minarets and a bare dome mass) keeps its
    // outline and the parametric domes; then only its minaret parts are used
    else if (b.style === STYLE.mosque) for (const p of inside) if (p.style === STYLE.part) drop.add(p);
  }
  return bs.filter((b) => !drop.has(b));
}

/** Packs buildings of one tile. Layout (Int16): count, then per building:
 *  style, floors, seed, base(dm), top(dm), roof, roofH(dm), kind, ringCount, then per ring: n, x0,z0, x1,z1, … (dm, relative to tile origin). */
export function packTile(bs: Building[], ox: number, oz: number): Int16Array {
  const a: number[] = [bs.length];
  const dm = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * 10)));
  for (const b of bs) {
    a.push(b.style, b.floors, b.seed, dm(b.base), dm(b.top), b.roof, dm(b.roofH), b.partOf || b.kind, b.rings.length); // (a part's own landmark wins over its building's "none")
    for (const r of b.rings) {
      a.push(r.length);
      for (const [x, z] of r) a.push(dm(x - ox), dm(z - oz));
    }
  }
  return Int16Array.from(a);
}
