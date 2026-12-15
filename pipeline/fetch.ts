// Downloads raw data into raw/<city>/ and caches it. Re-run with --refresh to re-download.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { CityConfig } from "../cities/types";

const OVERPASS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const UA = "badem-map-builder/0.1";

export interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  nodes?: number[];
  geometry?: { lat: number; lon: number }[];
  members?: { type: string; ref: number; role: string; geometry?: { lat: number; lon: number }[] }[];
}

const QUERIES: Record<string, (bb: string) => string> = {
  buildings: (bb) => `
    way["building"](${bb});
    relation["building"]["type"="multipolygon"](${bb});
    way["building:part"](${bb});
    way["man_made"~"tower|minaret"](${bb});`,
  signals: (bb) => `node["highway"="traffic_signals"](${bb});`,
  streets: (bb) => `
    way["highway"](${bb});
    way["railway"~"^(tram|rail|light_rail|narrow_gauge|platform)$"](${bb});
    way["man_made"~"^(pier|breakwater|quay)$"](${bb});
    relation["man_made"~"^(pier|breakwater)$"](${bb});`,
  ground: (bb) => `
    way["natural"="coastline"](${bb});
    way["natural"~"^(water|wood|scrub|grassland|beach|sand)$"](${bb});
    relation["natural"~"^(water|wood|scrub)$"](${bb});
    way["landuse"](${bb});
    relation["landuse"](${bb});
    way["leisure"~"^(park|garden|pitch|playground|stadium|track)$"](${bb});
    relation["leisure"~"^(park|garden)$"](${bb});
    way["place"="square"](${bb});
    way["amenity"~"^(parking|marketplace|grave_yard)$"](${bb});
    way["area:highway"](${bb});
    node["natural"="tree"](${bb});
    way["natural"="tree_row"](${bb});`,
  features: (bb) => `
    way["man_made"~"^(aqueduct|obelisk|column)$"](${bb});
    way["bridge"="aqueduct"](${bb});
    way["historic"="aqueduct"](${bb});
    node["man_made"~"^(obelisk|column)$"](${bb});
    node["historic"~"^(monument|memorial|column|obelisk)$"](${bb});
    way["historic"~"^(monument|column|obelisk)$"](${bb});
    way["barrier"="city_wall"](${bb});
    way["historic"="citywalls"](${bb});
    relation["historic"="citywalls"](${bb});
    way["name"~"Kapalıçarşı|Bedesten|Grand Bazaar"](${bb});
    relation["name"~"Kapalıçarşı|Grand Bazaar"](${bb});`,
  // districts (ilçe, level 6) and neighbourhoods (mahalle, level 8), for the street plates
  admin: (bb) => `
    relation["boundary"="administrative"]["admin_level"~"^(6|8)$"](${bb});`,
  transit: (bb) => `
    way["route"="ferry"](${bb});
    node["amenity"="ferry_terminal"](${bb});
    way["amenity"="ferry_terminal"](${bb});`,
};

async function overpass(query: string): Promise<OsmElement[]> {
  // The public servers are shared and sometimes down for a while (overloaded, or a database being
  // rebuilt): go round the mirrors, then wait a minute and go round again, for up to ~45 minutes.
  let lastErr: unknown;
  for (let round = 0; round < 45; round++) {
    for (const url of OVERPASS) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
          body: "data=" + encodeURIComponent(query),
        });
        if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
        const text = await res.text();
        if (!text.startsWith("{")) throw new Error(`${url} → ${/Error<\/strong>: ([^<]*)/.exec(text)?.[1]?.trim() ?? "not JSON"}`);
        return (JSON.parse(text) as { elements: OsmElement[] }).elements;
      } catch (e) {
        lastErr = e;
        console.warn(`  overpass failed (${String(e).slice(0, 160)})`);
      }
    }
    console.warn(`  all servers busy or down; trying again in a minute (round ${round + 1})`);
    await new Promise((r) => setTimeout(r, 60000));
  }
  throw lastErr;
}

/** Coastline for the wider "outer" area (one small query). */
export async function fetchOuterCoast(city: CityConfig, refresh = false): Promise<OsmElement[]> {
  const file = `raw/${city.id}/osm-outer-coast.json`;
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const [s, w, n, e] = city.outer!.bbox;
  console.log("osm outer coastline: downloading…");
  const els = await overpass(`[out:json][timeout:600];(way["natural"="coastline"](${s},${w},${n},${e}););out geom;`);
  writeFileSync(file, JSON.stringify(els));
  return els;
}

/** Big road bridges of the outer area (the Bosphorus suspension bridges, the Haliç bridge). */
export async function fetchOuterBridges(city: CityConfig, refresh = false): Promise<OsmElement[]> {
  const file = `raw/${city.id}/osm-outer-bridges.json`;
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const [s, w, n, e] = city.outer!.bbox;
  console.log("osm outer bridges: downloading…");
  const els = await overpass(`[out:json][timeout:300];(way["highway"~"^(motorway|trunk)$"]["bridge"](${s},${w},${n},${e}););out geom;`);
  writeFileSync(file, JSON.stringify(els));
  return els;
}

/** Big green areas (parks, woods, cemeteries) of the outer area, so the far city leaves them open. */
export async function fetchOuterGreen(city: CityConfig, refresh = false): Promise<OsmElement[]> {
  const file = `raw/${city.id}/osm-outer-green.json`;
  if (!refresh && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const [s, w, n, e] = city.outer!.bbox;
  const bb = `${s},${w},${n},${e}`;
  console.log("osm outer green: downloading…");
  const els = await overpass(`[out:json][timeout:600][maxsize:536870912];(
    way["landuse"~"^(forest|grass|cemetery|meadow|recreation_ground|village_green)$"](${bb});
    relation["landuse"~"^(forest|cemetery|grass)$"](${bb});
    way["leisure"~"^(park|golf_course|nature_reserve|garden|stadium|pitch)$"](${bb});
    relation["leisure"~"^(park|golf_course|nature_reserve)$"](${bb});
    way["natural"~"^(wood|scrub|heath|grassland|water)$"](${bb});
    relation["natural"~"^(wood|scrub|water)$"](${bb});
  );out geom;`);
  writeFileSync(file, JSON.stringify(els));
  return els;
}

export async function fetchOsm(city: CityConfig, refresh = false): Promise<Record<string, OsmElement[]>> {
  const dir = `raw/${city.id}`;
  mkdirSync(dir, { recursive: true });
  const [s, w, n, e] = city.bbox;
  const bb = `${s},${w},${n},${e}`;
  const out: Record<string, OsmElement[]> = {};
  for (const [name, q] of Object.entries(QUERIES)) {
    const file = `${dir}/osm-${name}.json`;
    if (!refresh && existsSync(file)) {
      out[name] = JSON.parse(readFileSync(file, "utf8"));
      console.log(`osm ${name}: cached (${out[name].length} elements)`);
      continue;
    }
    console.log(`osm ${name}: downloading…`);
    // in quarters, so a busy public server can answer each piece within its time limit; elements on the
    // seams come back in more than one piece and are kept once
    const parts: OsmElement[] = [];
    const seen = new Set<string>();
    const ms = (s + n) / 2, mw = (w + e) / 2;
    // (boundaries are few and large: one piece, or each quarter would bring the same districts again)
    const pieces = name === "admin" ? [[s, w, n, e]] : [[s, w, ms, mw], [s, mw, ms, e], [ms, w, n, mw], [ms, mw, n, e]];
    for (const [ps, pw, pn, pe] of pieces) {
      const got = await overpass(`[out:json][timeout:300][maxsize:536870912];(${q(`${ps},${pw},${pn},${pe}`)});out geom;`);
      for (const el of got) { const k = `${el.type}/${el.id}`; if (!seen.has(k)) { seen.add(k); parts.push(el); } }
      console.log(`  …a quarter: ${got.length} elements`);
    }
    const els = parts;
    writeFileSync(file, JSON.stringify(els));
    out[name] = els;
    console.log(`osm ${name}: ${els.length} elements`);
  }
  return out;
}

export function demUrl(tile: string): string {
  const name = `Copernicus_DSM_COG_10_${tile}_DEM`;
  return `https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`;
}

// Fetch only when run directly: `tsx pipeline/fetch.ts istanbul`
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { cities } = await import("../cities");
  const city = cities[process.argv[2] ?? "istanbul"];
  await fetchOsm(city, process.argv.includes("--refresh"));
}
