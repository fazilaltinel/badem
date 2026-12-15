// Local architectural references are documented in docs/ARCHITECTURE.md.
// Use the same lookup for every LOD and every tile worker. Only fill in
// missing details on ordinary buildings. Explicit shapes and landmarks win.
import { Color } from "three";
import { PATTERN } from "../engine/facade";
import type { BuildingRec, CityIndex } from "./data";
import { pick, rand } from "./geom";
import { KIND, STYLE } from "./styles";

type Neighbourhood = "tunali" | "cankaya" | "kizilay" | "ulus" | "galata" | "istiklal" | "sultanahmet";
const centres: Record<string, [Neighbourhood, number]> = {
  kizilay: ["kizilay", 600], ulus: ["ulus", 360], atakule: ["cankaya", 750],
  galatakulesi: ["galata", 460], istiklal: ["istiklal", 450],
  sultanahmet: ["sultanahmet", 600], ayasofya: ["sultanahmet", 340],
};
const cell = 50;
export const block = (x: number, z: number) => Math.floor(x / cell) * 65536 + Math.floor(z / cell);

export function neighbourhoods(idx: CityIndex) {
  const areas = new Map<number, Neighbourhood>();
  const mark = (x: number, z: number, area: Neighbourhood, radius: number) => {
    for (let i = Math.floor((x - radius) / cell); i <= (x + radius) / cell; i++)
      for (let j = Math.floor((z - radius) / cell); j <= (z + radius) / cell; j++) {
        const a = (i + 0.5) * cell, b = (j + 0.5) * cell;
        if ((a - x) ** 2 + (b - z) ** 2 < radius ** 2) areas.set(block(a, b), area);
      }
  };
  for (const s of idx.signs ?? []) {
    if (s.d === "Çankaya") mark(s.x / 10, s.z / 10, "cankaya", 420);
    if (s.d === "Beyoğlu" && (s.m === "Şahkulu" || s.m === "Bereketzade" || s.m === "Müeyyedzade"))
      mark(s.x / 10, s.z / 10, "galata", 220);
  }
  for (const h of idx.hotspots ?? []) {
    const centre = Object.hasOwn(centres, h.id) && centres[h.id];
    if (centre) mark(...h.pos, ...centre);
  }
  for (const street of idx.heroes ?? []) if (street.id === "tunali" || street.id === "jfk") {
    for (let i = 0; i < street.fronts.length; i += 6)
      mark(street.fronts[i] / 10, street.fronts[i + 1] / 10, "tunali", 95);
  }
  for (const park of idx.parks ?? []) for (const row of park.rows ?? []) {
    if (row.set !== "istiklal" && row.set !== "galipdede") continue;
    for (let i = 0; i < row.fronts.length; i += 7)
      mark(row.fronts[i] / 10, row.fronts[i + 1] / 10, row.set === "istiklal" ? "istiklal" : "galata", 85);
  }
  return areas;
}

const palette = (...hex: string[]) => hex.map(c => new Color(c));
const finishes = {
  tunali: palette("#e4dcca", "#cbc7b9", "#ecdabe", "#b3b9b4", "#dbb59d", "#e5e3da"),
  cankaya: palette("#eddcc0", "#c6c9bb", "#d3b09b", "#e7e1cf", "#cbc6bb", "#dcd1b6"),
  kizilay: palette("#bec3c0", "#d7d0c1", "#acb4b3", "#e4dbc4", "#b6917b"),
  ulus: palette("#deccac", "#d1b599", "#e9e1ca", "#c0af9c"),
  galata: palette("#dca876", "#e4c994", "#c59680", "#c7c6b8", "#dfcbb3", "#acb9b4"),
  istiklal: palette("#ead9b9", "#c5b5a0", "#d3a790", "#ece5d4", "#cfbf9c"),
  sultanahmet: palette("#e7c7a4", "#c69876", "#e4dfc7", "#b6c5b5", "#c3afa0"),
};

export function architecture(rec: BuildingRec, area?: Neighbourhood) {
  const { style, kind, seed, floors } = rec;
  if (!area || (kind !== KIND.none && kind !== KIND.shops) ||
    (style !== STYLE.apartman && style !== STYLE.commercial)) return;
  const shop = style === STYLE.commercial, variant = rand(seed, 27);
  const wall = pick(finishes[area], seed);
  const modern = area === "cankaya" || area === "tunali" || area === "kizilay";
  const historic = area === "galata" || area === "istiklal";
  // Keep a mix of eras even along a single block.
  let pattern: number = PATTERN.tenement;
  if (modern) {
    if (shop) pattern = variant < 0.77 ? PATTERN.ribbon : PATTERN.commercial;
    else if (area === "kizilay" && variant < 0.65) pattern = PATTERN.ribbon;
    else pattern = variant < 0.17 ? PATTERN.apartman : PATTERN.modern;
  } else if (historic) {
    const ornate = area === "istiklal" ? 0.68 : 0.23;
    if (variant < ornate) pattern = PATTERN.historic;
    else if (variant > 0.92) pattern = shop ? PATTERN.commercial : PATTERN.apartman;
  } else if (area === "ulus") {
    if (shop && variant < 0.46) pattern = PATTERN.ribbon;
    else if (variant > 0.52) pattern = PATTERN.stone;
  } else if (variant < 0.25) pattern = PATTERN.apartman;
  const pitch = modern ? 0.1 : area === "sultanahmet" ? 0.82 : historic ? 0.47 : 0.32;
  const tiled = floors <= 7 && rand(seed, 5) < pitch;
  const bay = !modern && area !== "ulus" && rand(seed, 12) < (historic ? 0.46 : 0.3);
  return { area, wall, pattern, tiled, bay, modern, historic };
}
