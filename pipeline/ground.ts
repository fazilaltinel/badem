// Paints the ground texture: land vs water (alpha), and land cover colours.
import { createCanvas } from "@napi-rs/canvas";
import type { OsmElement } from "./fetch";
import type { Pt, Ring, Projection } from "./geo";
import { toLine, toPolys } from "./osm";

export const GROUND_COLORS = {
  land: "#d2c8b6",
  built: "#cdc2ae",
  green: "#8eac60",
  grass: "#a1b96c",
  wood: "#62864e",
  cemetery: "#7d9f5c",
  pitch: "#72ad57",
  plaza: "#e2d8c4",
  parking: "#bcb6ab",
  rail: "#b4ada2",
  sand: "#e7d8ab",
  pier: "#b9ae9a",
  earth: "#b7a184",
};

function coverOf(t: Record<string, string>): keyof typeof GROUND_COLORS | "water" | null {
  if (t.natural === "water" || t.landuse === "basin" || t.landuse === "reservoir") return "water";
  if (t.landuse === "cemetery" || t.amenity === "grave_yard") return "cemetery";
  if (t.natural === "wood" || t.landuse === "forest" || t.natural === "scrub") return "wood";
  if (t.leisure === "park" || t.leisure === "garden" || t.landuse === "recreation_ground" || t.landuse === "village_green") return "green";
  if (t.landuse === "grass" || t.landuse === "meadow" || t.natural === "grassland" || t.leisure === "playground") return "grass";
  if (t.leisure === "pitch" || t.leisure === "stadium" || t.leisure === "track") return "pitch";
  if (t.place === "square" || t.amenity === "marketplace" || t["area:highway"] || t.highway === "pedestrian") return "plaza";
  if (t.amenity === "parking") return "parking";
  if (t.landuse === "railway") return "rail";
  // cleared and building land (Hıdırlıktepe's hillside north of the citadel): bare earth and patchy grass
  if (t.landuse === "construction" || t.landuse === "brownfield" || t.landuse === "greenfield" || t.landuse === "landfill" || t.natural === "bare_rock") return "earth";
  if (t.natural === "beach" || t.natural === "sand") return "sand";
  if (t.man_made === "pier" || t.man_made === "breakwater" || t.man_made === "quay") return "pier";
  if (t.landuse) return "built";
  return null;
}

// draw order: later wins
const ORDER: (keyof typeof GROUND_COLORS)[] = ["built", "earth", "rail", "parking", "cemetery", "green", "grass", "wood", "pitch", "sand", "plaza", "pier"];

export interface GroundRaster {
  png: Buffer;
  w: number; h: number; res: number;
  isLand: (x: number, z: number) => boolean;
}

export function paintGround(
  proj: Projection,
  box: { x0: number; z0: number; x1: number; z1: number },
  land: Ring[],
  elements: OsmElement[],
  res: number,
  parkNames = new Set<string>(),
): GroundRaster {
  const w = Math.ceil((box.x1 - box.x0) / res), h = Math.ceil((box.z1 - box.z0) / res);
  const cv = createCanvas(w, h);
  const ctx = cv.getContext("2d");
  const px = (p: Pt): [number, number] => [(p[0] - box.x0) / res, (p[1] - box.z0) / res];
  const path = (rings: Ring[]) => {
    ctx.beginPath();
    for (const r of rings) {
      r.forEach((p, i) => (i ? ctx.lineTo(...px(p)) : ctx.moveTo(...px(p))));
      ctx.closePath();
    }
  };

  ctx.fillStyle = GROUND_COLORS.land;
  path(land);
  ctx.fill("nonzero");

  const groups = new Map<string, OsmElement[]>();
  for (const el of elements) {
    const c = coverOf(el.tags ?? {});
    if (c) groups.set(c, [...(groups.get(c) ?? []), el]);
  }
  for (const c of ORDER) {
    ctx.fillStyle = GROUND_COLORS[c];
    ctx.strokeStyle = GROUND_COLORS[c];
    for (const el of groups.get(c) ?? []) {
      const polys = toPolys(proj, el);
      if (polys.length && c === "earth") {
        // dry soil, and grass come back in patches over it (deterministic, from the element's id)
        let seed = el.id % 2147483646 || 1;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (const p of polys) {
          ctx.save();
          path([p.outer, ...p.holes]); ctx.clip("evenodd"); ctx.fill("evenodd");
          let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
          for (const [x, z] of p.outer) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
          const n = Math.min(4000, Math.round(((x1 - x0) * (z1 - z0)) / 180));
          for (let k = 0; k < n; k++) {
            const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), r = (3 + rnd() * 9) / res;
            ctx.fillStyle = ["#9db56a", "#8fa95e", "#a7a978", "#c2ad8c", "#a8916f"][Math.floor(rnd() * 5)];
            ctx.globalAlpha = 0.55 + rnd() * 0.35;
            ctx.beginPath(); ctx.arc(...px([x, z]), r, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = GROUND_COLORS.earth;
          ctx.restore();
        }
      } else if (c === "green" && el.tags?.name && parkNames.has(el.tags.name)) {
        // Bake broad shifts in grass colour into the existing map. Keep all
        // changes clipped to the planting bed, including its inner clearings.
        let seed = el.id % 2147483646 || 1;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (const p of polys) {
          ctx.save();
          path([p.outer, ...p.holes]); ctx.clip("evenodd"); ctx.fill("evenodd");
          let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
          for (const [x, z] of p.outer) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
          const n = Math.min(900, Math.round((x1 - x0) * (z1 - z0) / 540));
          for (let i = 0; i < n; i++) {
            const [x, y] = px([x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0)]);
            const r = (8 + rnd() * 18) / res;
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            const colour = rnd() < 0.5 ? "#e0c971" : "#386140";
            g.addColorStop(0, colour + "38"); g.addColorStop(1, colour + "00");
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
          }
          ctx.restore();
        }
      } else if (polys.length) {
        for (const p of polys) { path([p.outer, ...p.holes]); ctx.fill("evenodd"); }
      } else if (c === "pier") {
        // piers mapped as lines
        const l = toLine(proj, el);
        ctx.lineWidth = 6 / res;
        ctx.lineCap = "butt";
        ctx.beginPath();
        l.forEach((p, i) => (i ? ctx.lineTo(...px(p)) : ctx.moveTo(...px(p))));
        ctx.stroke();
      }
    }
  }
  // inland water cuts holes
  ctx.globalCompositeOperation = "destination-out";
  for (const el of groups.get("water") ?? []) for (const p of toPolys(proj, el)) { path([p.outer, ...p.holes]); ctx.fill("evenodd"); }
  ctx.globalCompositeOperation = "source-over";

  const img = ctx.getImageData(0, 0, w, h).data;
  const isLand = (x: number, z: number) => {
    const i = Math.floor((x - box.x0) / res), j = Math.floor((z - box.z0) / res);
    if (i < 0 || j < 0 || i >= w || j >= h) return false;
    return img[(j * w + i) * 4 + 3] > 127;
  };
  return { png: cv.toBuffer("image/png"), w, h, res, isLand };
}
