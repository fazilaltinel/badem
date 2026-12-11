// Writes the brand files into public/brand: the mark as SVG (favicon and full size with the seam) and the
// PNG icons for phones (home screen) and app manifests. Run: npx tsx pipeline/brand.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { MARK_PATHS } from "../src/ui/brand";

const RED = "#c2412d", SEAM = "#a93623", PAPER = "#fbf6ee", BG = "#f4eee2";
const { PIN, SEAM: SEAM_D, PAD, TOES } = MARK_PATHS;
const toes = TOES.map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="2.9" ry="3.7" transform="rotate(${r} ${x} ${y})"/>`).join("");
const svg = (seam: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="${PIN}" fill="${RED}"/>`
  + (seam ? `<path d="${SEAM_D}" fill="none" stroke="${SEAM}" stroke-width="2.2" stroke-linecap="round"/>` : "")
  + `<g fill="${PAPER}"><path d="${PAD}"/>${toes}</g></svg>\n`;

mkdirSync("public/brand", { recursive: true });
writeFileSync("public/brand/favicon.svg", svg(false));
writeFileSync("public/brand/badem-mark.svg", svg(true));

// home-screen icons: the mark on paper, with room around it (iOS rounds the corners itself)
for (const [name, size, pad] of [["apple-touch-icon.png", 180, 0.16], ["icon-192.png", 192, 0.16], ["icon-512.png", 512, 0.16]] as const) {
  const cv = createCanvas(size, size), c = cv.getContext("2d");
  c.fillStyle = BG; c.fillRect(0, 0, size, size);
  const s = (size * (1 - 2 * pad)) / 64;
  c.translate(size * pad, size * pad); c.scale(s, s);
  c.fillStyle = RED; c.fill(new Path2D(PIN));
  c.strokeStyle = SEAM; c.lineWidth = 2.2; c.lineCap = "round"; c.stroke(new Path2D(SEAM_D));
  c.fillStyle = PAPER; c.fill(new Path2D(PAD));
  for (const [x, y, r] of TOES) {
    c.save(); c.translate(x, y); c.rotate((r * Math.PI) / 180);
    c.beginPath(); c.ellipse(0, 0, 2.9, 3.7, 0, 0, Math.PI * 2); c.fill(); c.restore();
  }
  writeFileSync(`public/brand/${name}`, cv.toBuffer("image/png"));
}
console.log("brand: favicon.svg, badem-mark.svg, apple-touch-icon.png, icon-192.png, icon-512.png");
