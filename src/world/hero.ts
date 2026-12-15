// Hero streets: one street drawn close to the real thing (Ankara's Tunalı Hilmi Caddesi): shop windows, awnings,
// flag and light strings across the street, planters, bins, crossing signs and direction plates.
// Parked cars and street trees come from dressing.ts and the pipeline.
import * as THREE from "three";
import type { CityIndex, Terrain } from "./data";
import type { Furniture } from "./furniture";
import type { Lanes } from "./lanes";
import type { Streets } from "./streets";
import { Builder, rand, solidGeometry } from "./geom";
import { CYL, OCT, place } from "./shapes";
import { Quads, tex } from "./atlas";
import { displayBase, Storefronts } from "./storefront";

type Hero = NonNullable<CityIndex["heroes"]>[number];
const C = (h: string) => new THREE.Color(h);

/** The Turkish flag (proportions from the flag law: crescent and star off the hoist), and a plain white one. */
export function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, turkish: boolean) {
  ctx.fillStyle = turkish ? "#e30a17" : "#f7f7f4"; ctx.fillRect(x, y, w, h);
  if (!turkish) return;
  const G = h, cx = x + G * 0.5, cy = y + h / 2;
  ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(cx, cy, G * 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#e30a17"; ctx.beginPath(); ctx.arc(cx + G * 0.0625, cy, G * 0.2, 0, Math.PI * 2); ctx.fill();
  // star: centre 1/3 G from the crescent's outer circle, radius 1/8 G, one point toward the hoist
  const sx = cx + G * 0.0625 + G * 0.2 + G * 0.0 + G * 0.125 * 0.9, r = G * 0.125;
  ctx.fillStyle = "#ffffff"; ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI + (i * Math.PI) / 5, rr = i % 2 ? r * 0.382 : r;
    ctx.lineTo(sx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
}

export function drawPlate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, name: string, arrow: "up" | "left" | "right", blue = false, graffiti = 0, brown = false, sub = "") {
  // white with black lettering, or a tourist sign: white on brown
  const bg = brown ? "#6b3a1e" : "#ffffff", fg = brown ? "#ffffff" : "#111111";
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = fg; ctx.lineWidth = 6; ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  ctx.fillStyle = fg;
  // arrow on the side it points to (ahead: at the start)
  const ax = arrow === "right" ? x + w - h * 0.62 : x + h * 0.62, ay = y + h / 2, s = h * 0.28;
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(arrow === "up" ? -Math.PI / 2 : arrow === "left" ? Math.PI : 0);
  ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(0, -s * 0.85); ctx.lineTo(0, -s * 0.32); ctx.lineTo(-s, -s * 0.32); ctx.lineTo(-s, s * 0.32); ctx.lineTo(0, s * 0.32); ctx.lineTo(0, s * 0.85); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = `700 ${h * 0.5}px 'Helvetica Neue', Arial, sans-serif`; ctx.textBaseline = "middle";
  // the name reads from the left: after the arrow, or from the edge when the arrow is at the right
  ctx.textAlign = "left";
  const tx = arrow === "right" ? x + h * 0.4 : x + h * 1.15;
  // long names shrink to fit between the arrow and the edge
  const room = w - h * 1.55;
  for (let px = h * 0.5; ctx.measureText(name).width > room && px > h * 0.25; px -= 2) ctx.font = `700 ${px}px 'Helvetica Neue', Arial, sans-serif`;
  if (blue) { // an intercity destination: white on a blue field
    const tw = ctx.measureText(name).width;
    ctx.fillStyle = "#1d4fa3"; ctx.fillRect(tx - 12, y + h * 0.16, tw + 24, h * 0.68);
    ctx.fillStyle = "#ffffff";
  }
  if (sub) { // English subtitle, smaller
    ctx.fillText(name, tx, y + h * 0.38);
    ctx.font = `500 ${h * 0.26}px 'Helvetica Neue', Arial, sans-serif`;
    ctx.fillText(sub, tx, y + h * 0.75);
  } else ctx.fillText(name, tx, y + h / 2 + 2);
  if (graffiti) tag(ctx, x, y, w, h, graffiti);
}

/** Tags, scrawls and stickers over a surface (seeded). */
function tag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number) {
  let k = seed * 9301 + 49297;
  const r = () => ((k = (k * 9301 + 49297) % 233280) / 233280);
  const inks = ["#d1202f", "#111111", "#2b6fd6", "#e6007e", "#1b9e3e", "#7a2fb5"];
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  // marker scrawls: loops and zig-zags
  for (let n = 0; n < 3 + Math.floor(r() * 4); n++) {
    ctx.strokeStyle = inks[Math.floor(r() * inks.length)]; ctx.lineWidth = 2 + r() * 5; ctx.lineCap = "round";
    ctx.beginPath();
    let px = x + r() * w, py = y + r() * h;
    ctx.moveTo(px, py);
    for (let i = 0; i < 6 + r() * 8; i++) { px += (r() - 0.45) * h * 0.7; py += (r() - 0.5) * h * 0.6; ctx.quadraticCurveTo(px + (r() - 0.5) * 30, py - 20 * r(), px, py); }
    ctx.stroke();
  }
  // stickers
  for (let n = 0; n < 1 + Math.floor(r() * 3); n++) {
    const sw = h * (0.25 + r() * 0.4), sh = h * (0.2 + r() * 0.35);
    ctx.fillStyle = ["#ffffff", "#f6d32d", "#111111", "#e74c3c", "#3498db"][Math.floor(r() * 5)];
    ctx.save(); ctx.translate(x + r() * (w - sw), y + r() * (h - sh)); ctx.rotate((r() - 0.5) * 0.5);
    ctx.fillRect(0, 0, sw, sh);
    ctx.fillStyle = r() < 0.5 ? "#e74c3c" : "#222222"; ctx.fillRect(sw * 0.15, sh * 0.3, sw * 0.7, sh * 0.15); ctx.fillRect(sw * 0.15, sh * 0.6, sw * 0.5, sh * 0.12);
    ctx.restore();
  }
  ctx.restore();
}

/** A petrol station's price pylon: the (made-up) brand at the top, the prices below in lit digits. */
function drawPylon(ctx: CanvasRenderingContext2D, x: number, w: number, h: number, red: boolean) {
  ctx.fillStyle = red ? "#d71920" : "#1d4fa3"; ctx.fillRect(x, 0, w, h);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(x + 10, 10, w - 20, w - 20);
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (red) { // a red drop and the name
    ctx.fillStyle = "#d71920"; ctx.beginPath(); ctx.moveTo(x + w / 2, 30); ctx.quadraticCurveTo(x + w / 2 + 40, 85, x + w / 2, 105); ctx.quadraticCurveTo(x + w / 2 - 40, 85, x + w / 2, 30); ctx.fill();
    ctx.font = "900 30px Arial, sans-serif"; ctx.fillText("PETROL", x + w / 2, 128);
  } else { // a yellow swoosh, GAZ
    ctx.fillStyle = "#ffd400"; ctx.beginPath(); ctx.arc(x + w / 2, 70, 40, Math.PI * 0.6, Math.PI * 2.1); ctx.lineTo(x + w / 2 + 10, 70); ctx.fill();
    ctx.fillStyle = "#1d4fa3"; ctx.font = "900 34px Arial, sans-serif"; ctx.fillText("GAZ", x + w / 2, 128);
  }
  ctx.fillStyle = "#ffffff"; ctx.font = "700 22px Arial, sans-serif"; ctx.fillText(red ? "MARKET" : "ultra market", x + w / 2, 180);
  const rows = [["BENZİN", "73,80"], ["MOTORİN", "87,00"], ["LPG", "46,59"]];
  rows.forEach(([n, p], i) => {
    const yy = 230 + i * 120;
    ctx.fillStyle = "#111111"; ctx.fillRect(x + 12, yy, w - 24, 100);
    ctx.fillStyle = "#ffffff"; ctx.font = "700 18px Arial, sans-serif"; ctx.fillText(n, x + w / 2, yy + 22);
    ctx.fillStyle = "#ff3b1f"; ctx.font = "700 44px 'Courier New', monospace"; ctx.fillText(p, x + w / 2, yy + 66);
  });
}

/** A wall sprayed over: big bubble letters, fills and outlines, tags over the top. */
function drawWall(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#8f8a84"; ctx.fillRect(0, 0, w, h);
  let k = 7;
  const r = () => ((k = (k * 9301 + 49297) % 233280) / 233280);
  const fills = ["#f2c230", "#2fb5a3", "#e94b8a", "#5b8def", "#9bd14a", "#ff7a2f", "#ffffff"];
  for (let n = 0; n < 14; n++) { // colour fields
    ctx.fillStyle = fills[Math.floor(r() * fills.length)];
    ctx.beginPath(); ctx.ellipse(r() * w, r() * h, w * (0.06 + r() * 0.12), h * (0.2 + r() * 0.35), r() * 3, 0, Math.PI * 2); ctx.fill();
  }
  const words = ["BADEM", "ANK", "06", "MİYAV", "KEDİ", "TUNA", "ZRT", "OK!"];
  for (let n = 0; n < 7; n++) { // bubble letters, outlined
    ctx.save(); ctx.translate(r() * w * 0.85, h * (0.35 + r() * 0.55)); ctx.rotate((r() - 0.5) * 0.3);
    ctx.font = `900 ${h * (0.3 + r() * 0.3)}px 'Arial Black', Impact, sans-serif`;
    const word = words[Math.floor(r() * words.length)];
    ctx.lineWidth = 10; ctx.strokeStyle = "#111111"; ctx.strokeText(word, 0, 0);
    ctx.fillStyle = fills[Math.floor(r() * fills.length)]; ctx.fillText(word, 0, 0);
    ctx.restore();
  }
  tag(ctx, 0, 0, w, h, 3); tag(ctx, 0, 0, w, h, 11);
}

// ------------------------------------------------------------------------------------------ the street
export class HeroStreets {
  readonly group = new THREE.Group();
  /** solid pieces (planters, kiosks) for Badem to bump into and hop onto */
  readonly collision = new THREE.BufferGeometry();
  private lights: THREE.LineSegments[] = [];
  private streets: { foot: (x: number, z: number) => { s: number; d: number; side: number }; wallAt: (s: number, side: number) => number; hw: number }[] = [];

  /** On a hero street's pavement: distance from the street's middle to the shop fronts on that side, and the
   *  ground height there. Null off the hero streets. */
  pavement(x: number, z: number): { wall: number; y: number } | null {
    for (const st of this.streets) {
      const f = st.foot(x, z);
      if (f.d > st.hw + 9) continue;
      return { wall: st.wallAt(f.s, f.side), y: this.t.height(x, z) };
    }
    return null;
  }

  constructor(idx: CityIndex, private t: Terrain, private lanes: Lanes, private walls: Streets, private furniture: Furniture) {
    const solid = new Builder({ col: false, wall: false, pat: false }) // (collision only: positions);
    for (const h of idx.heroes ?? []) this.build(h, idx, solid);
    const g = solidGeometry(solid);
    this.collision.setAttribute("position", g.getAttribute("position"));
  }

  private build(h: Hero, idx: CityIndex, solid: Builder) {
    const t = this.t;
    const line: [number, number][] = [];
    for (let i = 0; i < h.p.length; i += 2) line.push([h.p[i] / 10, h.p[i + 1] / 10]);
    const along: number[] = [0];
    for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const L = along[along.length - 1], hw = h.w / 20;
    /** where s metres along is, and the way along there */
    const at = (s: number) => {
      s = Math.max(0, Math.min(L, s));
      let i = 1;
      while (i < along.length - 1 && along[i] < s) i++;
      const [ax, az] = line[i - 1], [bx, bz] = line[i], l = along[i] - along[i - 1] || 1, u = (s - along[i - 1]) / l;
      return { x: ax + (bx - ax) * u, z: az + (bz - az) * u, dx: (bx - ax) / l, dz: (bz - az) / l };
    };
    /** a point `across` metres to the right of travel, s along */
    const off = (s: number, across: number) => { const p = at(s); return { x: p.x - p.dz * across, z: p.z + p.dx * across, dx: p.dx, dz: p.dz }; };
    const foot = (x: number, z: number) => {
      let best = { s: 0, d: Infinity, side: 1 };
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        const px = ax + dx * u, pz = az + dz * u, d = Math.hypot(x - px, z - pz);
        if (d < best.d) best = { s: along[i - 1] + Math.sqrt(l2) * u, d, side: Math.sign((x - px) * -dz + (z - pz) * dx) || 1 };
      }
      return best;
    };

    // the building line on each side, every few metres (for the strings across)
    const fronts: { ax: number; az: number; bx: number; bz: number; side: number; base: number; s0: number; s1: number; d: number }[] = [];
    for (let i = 0; i < h.fronts.length; i += 6) {
      const ax = h.fronts[i] / 10, az = h.fronts[i + 1] / 10, bx = h.fronts[i + 2] / 10, bz = h.fronts[i + 3] / 10;
      const fa = foot(ax, az), fb = foot(bx, bz);
      fronts.push({ ax, az, bx, bz, side: h.fronts[i + 4], base: h.fronts[i + 5] / 10, s0: Math.min(fa.s, fb.s), s1: Math.max(fa.s, fb.s), d: (fa.d + fb.d) / 2 });
    }
    const wallAt = (s: number, side: number) => {
      let d = Infinity;
      for (const f of fronts) if (f.side === side && s >= f.s0 - 1 && s <= f.s1 + 1) d = Math.min(d, f.d);
      return d === Infinity ? hw + 6 : d;
    };

    this.streets.push({ foot, wallAt, hw });
    const col = new Builder();
    const shops = new Storefronts();
    const flagQ = new Quads(), plateQ = new Quads(), wallQ = new Quads();

    // Shop windows step down the hill with the pavement.
    for (const f of fronts) {
      const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
      // wall's outward normal, toward the street line
      let dx = (f.bx - f.ax) / len, dz = (f.bz - f.az) / len, nx = -dz, nz = dx;
      const mx = (f.ax + f.bx) / 2, mz = (f.az + f.bz) / 2, fm = foot(mx, mz), p = at(fm.s);
      if ((p.x - mx) * nx + (p.z - mz) * nz < 0) { nx = -nx; nz = -nz; }
      // a → b runs left to right as seen from the street
      let ax = f.ax, az = f.az;
      if (dx * nz - dz * nx < 0) { ax = f.bx; az = f.bz; dx = -dx; dz = -dz; }
      const n = Math.max(1, Math.round(len / 6.5)), uw = len / n;
      // top of the shop floor: 3.8 m above the higher end of the front, as buildings.ts draws it
      const shopTop = Math.max(f.base, t.height(f.ax, f.az), t.height(f.bx, f.bz)) + 3.8;
      const seed = Math.floor(Math.abs(mx * 13.7 + mz * 7.1)) + 1;
      for (let k = 0; k < n; k++) {
        if (uw < 2.6) continue;
        const cx = ax + dx * uw * (k + 0.5), cz = az + dz * uw * (k + 0.5);
        const base = displayBase(t.height, cx, cz, dx, dz, uw);
        const topY = Math.min(shopTop, base + 4.04);
        const trim = shops.add(col, h.id, seed + k * 31, cx, cz, dx, dz, uw, base, topY);
        if (rand(seed, 40 + k) < 0.32) {
          const ac = trim, ac2 = ac.clone().multiplyScalar(0.8), aw = Math.min(uw - 0.4, 6);
          const top = topY - 0.57, A = [cx - dx * aw / 2, cz - dz * aw / 2], Bp = [cx + dx * aw / 2, cz + dz * aw / 2];
          const out = this.walls.projection({ ax: A[0], az: A[1], bx: Bp[0], bz: Bp[1] }, 1.25), drop = out * 0.44;
          if (out < 0.4) continue;
          col.quad([A[0] + nx * 0.05, top, A[1] + nz * 0.05], [A[0] + nx * out, top - drop, A[1] + nz * out], [Bp[0] + nx * out, top - drop, Bp[1] + nz * out], [Bp[0] + nx * 0.05, top, Bp[1] + nz * 0.05], ac);
          col.quad([Bp[0] + nx * 0.05, top, Bp[1] + nz * 0.05], [Bp[0] + nx * out, top - drop, Bp[1] + nz * out], [A[0] + nx * out, top - drop, A[1] + nz * out], [A[0] + nx * 0.05, top, A[1] + nz * 0.05], ac2);
          col.quad([A[0] + nx * out, top - drop, A[1] + nz * out], [A[0] + nx * out, top - drop - 0.22, A[1] + nz * out], [Bp[0] + nx * out, top - drop - 0.22, Bp[1] + nz * out], [Bp[0] + nx * out, top - drop, Bp[1] + nz * out], ac2); // the valance
        }
      }
    }
    shops.attach(this.group);

    // ---- strings across the street: flags zig-zagging from roof line to roof line, light garlands between
    const ropes: number[] = [], lightPts: number[] = [];
    const FLAG_W = 0.66, FLAG_H = 0.44;
    for (let s = 14, k = 0; h.flags && s < L - 10; s += 21, k++) {
      const lightString = k % 3 === 2;
      const sa = s, sb = s + (lightString ? 0 : 9) * (k % 2 ? 1 : -1);
      const da = wallAt(sa, -1), db = wallAt(sb, 1);
      const A = off(sa, -(da - 0.2)), Bq = off(sb, db - 0.2);
      const ya = t.height(A.x, A.z) + 8.2 + rand(k, 1) * 1.5, yb = t.height(Bq.x, Bq.z) + 8.2 + rand(k, 2) * 1.5;
      const span = Math.hypot(Bq.x - A.x, Bq.z - A.z), sag = Math.min(1.6, span * 0.07);
      const pt = (u: number) => new THREE.Vector3(A.x + (Bq.x - A.x) * u, ya + (yb - ya) * u - sag * 4 * u * (1 - u), A.z + (Bq.z - A.z) * u);
      const N = 24;
      for (let i = 0; i < N; i++) { const p0 = pt(i / N), p1 = pt((i + 1) / N); ropes.push(...p0.toArray(), ...p1.toArray()); }
      const dirx = (Bq.x - A.x) / span, dirz = (Bq.z - A.z) / span;
      if (lightString) {
        // white light strands hanging from it, longer toward the middle
        for (let u = 0.04; u < 0.97; u += 0.4 / span) {
          const p = pt(u), len = 0.4 + 1.3 * Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(u * 37));
          lightPts.push(p.x, p.y, p.z, p.x, p.y - len, p.z);
        }
        for (let i = 0; i < N; i++) { const p0 = pt(i / N), p1 = pt((i + 1) / N); lightPts.push(p0.x, p0.y - 0.06, p0.z, p1.x, p1.y - 0.06, p1.z); }
        continue;
      }
      // flags hung by their top edge, red and white by turns (occasionally two reds)
      const nFlags = Math.floor(span / (FLAG_W + 0.32));
      for (let i = 0; i < nFlags; i++) {
        const u = (i + 0.5) / nFlags, c = pt(u);
        const turkish = i % 2 === 0 || rand(k * 31 + i, 5) < 0.2;
        const hx = dirx * FLAG_W / 2, hz = dirz * FLAG_W / 2;
        flagQ.quad(new THREE.Vector3(c.x - hx, c.y - FLAG_H, c.z - hz), new THREE.Vector3(c.x + hx, c.y - FLAG_H, c.z + hz),
          new THREE.Vector3(c.x + hx, c.y, c.z + hz), new THREE.Vector3(c.x - hx, c.y, c.z - hz), turkish ? 0 : 0.5, 0, turkish ? 0.5 : 1, 1);
      }
    }

    // ---- pavements: brick planters (west side), green bins on posts, crossing signs
    const brick = C("#9b4a32"), brickTop = C("#b8b0a2"), iron = C("#3b3f42"), binGreen = C("#2f8a3e");
    const leaves = new THREE.IcosahedronGeometry(1, 0);
    for (let s = 20; s < L - 15; s += 24) {
      const d = wallAt(s, -1);
      if (d < hw + 4) continue; // (not where the pavement is narrow)
      const p = off(s, -(hw + 1.6)), y = t.height(p.x, p.z);
      if (this.lanes.contains(p.x, p.z, false, 1.05)) continue;
      if (!this.furniture.fits("planter", p.x, p.z)) continue;
      this.furniture.add("planter", p.x, y, p.z, Math.atan2(-p.dz, p.dx));
      solid.box(p.x, y + 0.3, p.z, p.dx, p.dz, 0.9, 0.32, 0.45, brick);
      col.box(p.x, y + 0.24, p.z, p.dx, p.dz, 0.87, 0.3, 0.42, brick, C("#51412f"));
      for (const side of [-1, 1]) {
        col.box(p.x - p.dz * side * 0.397, y+0.575, p.z + p.dx * side * 0.397, p.dx, p.dz, 0.91, 0.049, 0.062, brickTop);
        col.box(p.x + p.dx * side * 0.85, y+0.575, p.z + p.dz * side * 0.85, p.dx, p.dz, 0.06, 0.049, 0.335, brickTop);
      }
      for (let i = -1; i <= 1; i++) {
        const h = 0.25 + 0.18 * rand(Math.floor(s), i+4);
        col.add(leaves, place(p.x + p.dx*i*0.51, y+0.48+h*0.68, p.z + p.dz*i*0.51, 0.42, h, 0.36, s+i),
          C(i === 0 ? "#688239" : "#4f7536"));
      }
    }
    for (let s = 35; s < L - 15; s += 48) for (const side of [-1, 1]) {
      const p = off(s + (side > 0 ? 20 : 0), side * (hw + 0.55)), y = t.height(p.x, p.z);
      if (this.lanes.contains(p.x, p.z, false, 0.35)) continue;
      if (!this.furniture.fits("bin", p.x, p.z)) continue;
      this.furniture.add("bin", p.x, y, p.z, Math.atan2(-p.dz, p.dx));
      col.add(CYL[1], place(p.x, y + 0.5, p.z, 0.035, 1.0, 0.035), iron);
      col.add(CYL[1], place(p.x - side * p.dz * 0.2, y + 0.75, p.z + side * p.dx * 0.2, 0.2, 0.55, 0.2), binGreen);
    }
    // the blue crossing signs at the zebra crossings over the street, one on each kerb
    const crossQ = new Quads();
    for (const cr of idx.crossings ?? []) {
      let mx = 0, mz = 0;
      for (let i = 0; i < cr.length; i += 2) { mx += cr[i] / 10; mz += cr[i + 1] / 10; }
      mx /= cr.length / 2; mz /= cr.length / 2;
      const fc = foot(mx, mz);
      if (fc.d > hw || fc.s < 5 || fc.s > L - 5) continue;
      for (const side of [-1, 1]) {
        const p = off(fc.s - 1.5, side * (hw + 0.45)), y = t.height(p.x, p.z);
        if (this.lanes.contains(p.x, p.z, false, 0.25)) continue;
        col.add(CYL[1], place(p.x, y + 1.3, p.z, 0.035, 2.6, 0.035), iron);
        // facing the traffic coming up the street
        const rx = -p.dz * 0.3, rz = p.dx * 0.3, fx = p.x - p.dx * 0.05, fz = p.z - p.dz * 0.05;
        crossQ.quad(new THREE.Vector3(fx - rx, y + 2.15, fz - rz), new THREE.Vector3(fx + rx, y + 2.15, fz + rz), new THREE.Vector3(fx + rx, y + 2.75, fz + rz), new THREE.Vector3(fx - rx, y + 2.75, fz - rz), 0, 0, 1, 1);
      }
    }

    // ---- direction plates on their post, facing the traffic coming up the street
    const plates = h.posts.flatMap((p) => p.plates);
    const PW = 512, PH = 112;
    for (const post of h.posts) {
      const fp = foot(post.x / 10, post.z / 10);
      const x = post.x / 10, z = post.z / 10, y = t.height(x, z);
      if (this.lanes.contains(x, z, false, 0.25)) continue;
      const l = Math.hypot(post.dx, post.dz) || 1, dx = post.dx / l, dz = post.dz / l, rx = -dz, rz = dx;
      col.add(CYL[1], place(x, y + 1.9, z, 0.05, 3.8, 0.05), C("#6d7378"));
      if (post.g) {
        // stickers up the pole, and a sprayed wall behind the pavement
        const stick = ["#ffffff", "#f6d32d", "#e74c3c", "#111111", "#3498db", "#e6007e", "#27ae60"];
        for (let k = 0; k < 26; k++) {
          const a = rand(k, 3) * Math.PI * 2, hy = y + 0.3 + rand(k, 4) * 2.9;
          col.box(x + Math.sin(a) * 0.052, hy, z + Math.cos(a) * 0.052, Math.cos(a), -Math.sin(a), 0.035 + rand(k, 5) * 0.02, 0.04 + rand(k, 6) * 0.06, 0.004, C(stick[Math.floor(rand(k, 7) * stick.length)]));
        }
        const back = fp.side * (hw + 3.6), s0 = fp.s - 7, s1 = Math.min(L, fp.s + 3);
        const A = off(s0, back), Bw = off(s1, back), ya = t.height(A.x, A.z), yb = t.height(Bw.x, Bw.z), wy = Math.min(ya, yb) - 0.2, top = Math.max(ya, yb) + 2.1;
        const toStreet = -fp.side;
        const P0 = new THREE.Vector3(A.x, wy, A.z), P1 = new THREE.Vector3(Bw.x, wy, Bw.z), P2 = new THREE.Vector3(Bw.x, top, Bw.z), P3 = new THREE.Vector3(A.x, top, A.z);
        // a quad along the way faces right of travel, so flip it on the right-hand side
        if (toStreet > 0) wallQ.quad(P0, P1, P2, P3, 0, 0, 1, 1); else wallQ.quad(P1, P0, P3, P2, 0, 0, 1, 1);
        const mx = (A.x + Bw.x) / 2, mz = (A.z + Bw.z) / 2, ll = Math.hypot(Bw.x - A.x, Bw.z - A.z) || 1;
        const wallBox = (bb: Builder) => bb.box(mx - A.dz * fp.side * 0.12, (wy + top) / 2, mz + A.dx * fp.side * 0.12, (Bw.x - A.x) / ll, (Bw.z - A.z) / ll, ll / 2, (top - wy) / 2, 0.1, C("#7c7770"));
        wallBox(col); wallBox(solid);
      }
      post.plates.forEach((pl, k) => {
        const i = plates.indexOf(pl), yTop = y + 3.6 - k * 0.38, yBot = yTop - 0.33, w = 1.35;
        const fx = x - dx * 0.07, fz = z - dz * 0.07;
        const v1 = 1 - i / plates.length, v0 = v1 - 1 / plates.length;
        // plates go out over the pavement if there is room before the shop fronts, else out over the kerb
        const room = wallAt(fp.s, fp.side) - fp.d > w + 0.4;
        const away = (post.side || fp.side) * (room ? 1 : -1), a = away > 0 ? -0.25 : -w + 0.25, b = a + w;
        plateQ.quad(new THREE.Vector3(fx + rx * a, yBot, fz + rz * a), new THREE.Vector3(fx + rx * b, yBot, fz + rz * b), new THREE.Vector3(fx + rx * b, yTop, fz + rz * b), new THREE.Vector3(fx + rx * a, yTop, fz + rz * a), 0, v0, 1, v1);
        col.box(x + rx * (a + b) / 2, (yTop + yBot) / 2, z + rz * (a + b) / 2, rx, rz, w / 2, 0.165, 0.03, C("#9ea3a7"));
      });
    }

    // ---- petrol stations: a canopy on four columns over two pump islands, a tall price pylon by the road
    const pylonQ = new Quads(), STN = ["red", "blue"];
    for (const st of h.stations ?? []) {
      const l = Math.hypot(st.dx, st.dz) || 1, dx = st.dx / l, dz = st.dz / l, nx = -dz * st.side, nz = dx * st.side; // n: away from the road
      const cx = st.x / 10, cz = st.z / 10, y = t.height(cx, cz) + 0.12;
      const red = st.look === "red", brand = C(red ? "#d71920" : "#1d4fa3"), white = C("#f2f2ee"), grey = C("#9aa0a6");
      const at = (a: number, o: number) => ({ x: cx + dx * a + nx * o, z: cz + dz * a + nz * o });
      // canopy: white underside, a band of the brand's colour round it
      col.box(cx, y + 5.35, cz, dx, dz, 7, 0.3, 4.5, white);
      col.box(cx, y + 5.75, cz, dx, dz, 7.1, 0.22, 4.6, brand, white);
      for (const [a, o] of [[-5, -2.6], [5, -2.6], [-5, 2.6], [5, 2.6]]) {
        const p = at(a, o);
        const pillar = (bb: Builder) => bb.box(p.x, y + 2.6, p.z, dx, dz, 0.2, 2.6, 0.2, grey);
        pillar(col); pillar(solid);
      }
      for (const o of [-1.4, 1.4]) {
        const p = at(0, o);
        const island = (bb: Builder) => bb.box(p.x, y + 0.12, p.z, dx, dz, 2.6, 0.12, 0.5, C("#c9c4bb"));
        island(col); island(solid);
        for (const a of [-1.3, 1.3]) {
          const q = at(a, o);
          const pump = (bb: Builder) => bb.box(q.x, y + 1.0, q.z, dx, dz, 0.35, 0.85, 0.25, white, brand);
          pump(col); pump(solid);
          col.box(q.x, y + 1.6, q.z, dx, dz, 0.36, 0.18, 0.26, brand);
        }
      }
      // the shop behind
      const sp = at(0, 9.5);
      const shop = (bb: Builder) => bb.box(sp.x, y + 1.6, sp.z, dx, dz, 4.5, 1.6, 2.6, white, C("#bdb8ae"));
      shop(col); shop(solid);
      col.box(sp.x - nx * 2.62, y + 2.9, sp.z - nz * 2.62, dx, dz, 3.8, 0.28, 0.04, brand);
      // the pylon at the kerb, its panel facing the traffic coming along
      const pp = at(-8, -3.2), py = t.height(pp.x, pp.z) + 0.12;
      const pylon = (bb: Builder) => bb.box(pp.x, py + 3.5, pp.z, nx, nz, 0.7, 3.5, 0.22, brand);
      pylon(col); pylon(solid);
      const li = STN.indexOf(st.look), u0 = li / STN.length, u1 = u0 + 1 / STN.length;
      for (const sd of [-1, 1]) { // both faces
        const fx = pp.x + dx * 0.23 * sd, fz = pp.z + dz * 0.23 * sd, hx = nx * 0.68, hz = nz * 0.68;
        const A = new THREE.Vector3(fx - hx, py + 0.3, fz - hz), Bv = new THREE.Vector3(fx + hx, py + 0.3, fz + hz), Cv = new THREE.Vector3(fx + hx, py + 6.9, fz + hz), D = new THREE.Vector3(fx - hx, py + 6.9, fz - hz);
        // (wound to face out from the pylon on this side)
        const nrm = new THREE.Vector3().subVectors(Bv, A).cross(new THREE.Vector3().subVectors(D, A));
        if (nrm.x * dx + nrm.z * dz > 0 === sd > 0) pylonQ.quad(A, Bv, Cv, D, u0, 0, u1, 1); else pylonQ.quad(Bv, A, D, Cv, u0, 0, u1, 1);
      }
    }

    // ---- the textures
    const flagCv = document.createElement("canvas");
    flagCv.width = 384; flagCv.height = 128;
    const fctx = flagCv.getContext("2d")!;
    drawFlag(fctx, 0, 0, 192, 128, true); drawFlag(fctx, 192, 0, 192, 128, false);
    const plateCv = document.createElement("canvas");
    plateCv.width = PW; plateCv.height = PH * Math.max(1, plates.length);
    const plctx = plateCv.getContext("2d")!;
    plates.forEach((p, i) => drawPlate(plctx, 0, i * PH, PW, PH, p[0], p[1], p[2] === "blue", h.posts.find((q) => q.plates.includes(p))?.g ? i + 2 : 0));
    const pylonCv = document.createElement("canvas");
    pylonCv.width = 2 * 160; pylonCv.height = 768;
    drawPylon(pylonCv.getContext("2d")!, 0, 160, 768, true); drawPylon(pylonCv.getContext("2d")!, 160, 160, 768, false);
    const wallCv = document.createElement("canvas");
    wallCv.width = 1024; wallCv.height = 256;
    drawWall(wallCv.getContext("2d")!, 1024, 256);
    const crossCv = document.createElement("canvas");
    crossCv.width = crossCv.height = 128;
    const cctx = crossCv.getContext("2d")!;
    cctx.fillStyle = "#1f5fbf"; cctx.fillRect(0, 0, 128, 128);
    cctx.fillStyle = "#ffffff"; cctx.beginPath(); cctx.moveTo(64, 14); cctx.lineTo(116, 110); cctx.lineTo(12, 110); cctx.closePath(); cctx.fill();
    cctx.fillStyle = "#111111"; cctx.beginPath(); cctx.arc(64, 48, 8, 0, Math.PI * 2); cctx.fill();
    cctx.fillRect(59, 56, 10, 26); cctx.fillRect(50, 80, 8, 20); cctx.fillRect(70, 80, 8, 20);
    for (let i = 0; i < 4; i++) cctx.fillRect(28 + i * 20, 102, 12, 5);

    const lam = (map: THREE.Texture, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ map, ...extra });
    const meshes = [
      flagQ.mesh(lam(tex(flagCv), { side: THREE.DoubleSide })),
      plateQ.mesh(lam(tex(plateCv), { side: THREE.DoubleSide })),
      crossQ.mesh(lam(tex(crossCv), { side: THREE.DoubleSide })),
      wallQ.mesh(lam(tex(wallCv))),
      pylonQ.mesh(lam(tex(pylonCv))),
    ];
    const solidMesh = new THREE.Mesh(col.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    for (const m of [...meshes, solidMesh]) m.castShadow = true;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.Float32BufferAttribute(ropes, 3));
    const rope = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: "#3a3a3a" }));
    const lg = new THREE.BufferGeometry();
    lg.setAttribute("position", new THREE.Float32BufferAttribute(lightPts, 3));
    const lights = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: "#fffbe8" }));
    this.lights.push(lights);
    this.group.add(...meshes, solidMesh, rope, lights);
  }
}
