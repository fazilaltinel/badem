import * as THREE from "three";

// Keep in sync with pipeline/buildings.ts
export const STYLE = { apartman: 0, wooden: 1, commercial: 2, stone: 3, mosque: 4, minaret: 5, canopy: 6, church: 7, tower: 8, part: 9 } as const;
export const ROOF = { auto: 0, flat: 1, dome: 2, pyramidal: 3, onion: 4, hipped: 5, gabled: 6, skillion: 7, domes: 8, bazaar: 9, bedesten: 10 } as const;
export const KIND = { none: 0, galata: 1, beyazitTower: 2, ayasofya: 3, sultanahmet: 4, anitkabir: 5, atakule: 6, tbmm: 7, hacibayram: 8, portico: 9, guven: 10, uniGate: 11, shops: 12, galatasaray: 13, restored: 14, brick: 15 } as const;

const C = (hex: string) => new THREE.Color(hex);
const list = (...hex: string[]) => hex.map(C);

export const WALLS: Record<number, THREE.Color[]> = {
  [STYLE.apartman]: list("#e8dcc4", "#d9c7a8", "#e6d2b5", "#cfc9bd", "#e2c6a6", "#d8d0c0", "#c9b79c", "#eadfcf", "#d6b99a", "#c4c6bf", "#e7cfb0", "#d3bfa5"),
  [STYLE.wooden]: list("#c98f6b", "#b5694e", "#d8b07a", "#8f6a52", "#e0c7a0", "#a7745a", "#88947f", "#d39a82", "#c7a37a"),
  [STYLE.commercial]: list("#d6d2c8", "#c7c2b8", "#e0d8c8", "#bdb6aa", "#cfc2ad"),
  [STYLE.stone]: list("#d9ccb0", "#cdbf9f", "#e2d6bb", "#c8b796"),
  [STYLE.mosque]: list("#e6dfcf", "#ddd3bf", "#e9e2d2"),
  [STYLE.minaret]: list("#eee8da"),
  [STYLE.canopy]: list("#9a9389"),
  [STYLE.church]: list("#d4c3a3", "#c9b89a"),
  [STYLE.tower]: list("#c9b48f", "#bba783"),
  [STYLE.part]: list("#e3dccc"),
};

/** Wall colours of landmark parts and towers by KIND. */
export const KIND_WALL: Record<number, THREE.Color> = {
  1: C("#b9a98a"), // Galata: rough grey-ochre stone
  2: C("#d8d2c4"),
  3: C("#d39a76"), // Ayasofya: the famous rose-ochre plaster
  4: C("#e4dfd3"), // Sultanahmet: pale grey stone
  13: C("#e6b53c"), // Galatasaray Lisesi: its ochre yellow
  14: C("#f1ece2"), // restored old houses (Hacı Bayram): whitewashed plaster
  15: C("#9a5639"), // new buildings in brick (round Hacı Bayram's square)
};

export const ROOF_TILE = list("#b5654a", "#a85a42", "#c2785a", "#9d4f3c", "#b86c4f");
export const ROOF_FLAT = list("#b9b2a6", "#a8a196", "#c4bdb1", "#9f9a92");
export const LEAD = C("#8f989e");
export const LEAD_DARK = C("#7d868c");
export const PLINTH = C("#9c9284");

export const IRON = C("#3b3a38");
export const TANKS = list("#d9d8d2", "#c9cbc6", "#4f78a8", "#e2e0d6");
export const AWNINGS = list("#a8362c", "#2f5d8a", "#2f6b45", "#c98d2b", "#7a3b2c", "#e1d9c4");
export const STONE_DARK = C("#a99c86");
export const COLUMN = list("#e6e0d2", "#cfc4ae");
