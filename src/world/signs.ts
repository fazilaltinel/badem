// Street name plates at important junctions, in each city's municipal style (İstanbul: white on red over a
// purple band, kind on its own line; Ankara: whole name on one line, white on brick red over a black band).
// One post per corner, one plate per street turned along it. All plates share one texture atlas.
import * as THREE from "three";
import type { CityIndex, Terrain } from "./data";

const KINDS = /\s+(Caddesi|Bulvarı|Sokağı|Sokak|Meydanı|Yolu|Çıkmazı|Yokuşu|Geçidi|Köprüsü|Parkı|Merdivenleri)$/i;
const CELL_W = 512, CELL_H = 176, COLS = 4, PAGE_ROWS = 23;
const TOUCH = matchMedia("(pointer: coarse)").matches;
const PLATE_W = 0.95, PLATE_H = 0.33, POST_H = 2.9;

/** Splits "Atatürk Bulvarı" into ("ATATÜRK", "BULVARI"). */
function split(name: string): [string, string] {
  const m = KINDS.exec(name);
  const up = (s: string) => s.toLocaleUpperCase("tr");
  return m ? [up(name.slice(0, m.index)), up(m[1])] : [up(name), ""];
}

/** A rounded rectangle path (the canvas's own roundRect needs Safari 16). */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPlate(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, district: string, mahalle: string, style: NonNullable<CityIndex["plate"]>) {
  const [main, kind] = split(name);
  const band = CELL_H * 0.24, r = 14;
  // rounded plate; the cell around it stays transparent
  ctx.clearRect(x, y, CELL_W, CELL_H);
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x + 2, y + 2, CELL_W - 4, CELL_H - 4, r);
  ctx.clip();
  const rim = new Path2D();
  rim.moveTo(x+14, y+5); rim.lineTo(x+CELL_W-14, y+5);
  ctx.fillStyle = style.bg; ctx.fillRect(x, y, CELL_W, CELL_H);
  ctx.fillStyle = style.band; ctx.fillRect(x, y + CELL_H - band, CELL_W, band);
  ctx.strokeStyle = "rgba(255,248,226,0.64)"; ctx.lineWidth = 3; ctx.stroke(rim);
  for (const a of [13, CELL_W-13]) {
    ctx.beginPath(); ctx.arc(x+a, y+CELL_H*0.38, 4.5, 0, 2*Math.PI);
    ctx.fillStyle = "#812a2b"; ctx.fill();
    ctx.beginPath(); ctx.arc(x+a, y+CELL_H*0.38-2, 3.5, 0, 2*Math.PI);
    ctx.fillStyle = "#d3cbbf"; ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = style.fg; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  const font = (s: number) => `700 ${s}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;
  const fit = (text: string, start: number, room: number, min = Math.min(24, start - 8)) => { let size = start; ctx.font = font(size); while (ctx.measureText(text).width > room && size > min) { size -= 1; ctx.font = font(size); } };
  if (style.oneLine || !kind) {
    // Ankara: the whole name on one line ("ATATÜRK BULVARI")
    const line = kind ? `${main} ${kind}` : main;
    fit(line, 70, CELL_W - 70);
    ctx.textAlign = "center";
    ctx.fillText(line, x + CELL_W / 2 - 8, y + 88);
  } else {
    // İstanbul: the name large, its kind (CADDESİ, SOKAĞI…) under it
    fit(main, 74, CELL_W - 70);
    ctx.fillText(main, x + 22, y + 78);
    ctx.font = font(34); ctx.fillText(kind, x + 24, y + 118);
  }
  ctx.font = font(36); ctx.textAlign = "right"; ctx.fillText("»", x + CELL_W - 22, y + CELL_H - band - 8);
  // band text: Ankara "GÖKSU MAHALLESİ - ETİMESGUT" in one run,
  // İstanbul the neighbourhood at the left and the district at the right
  ctx.fillStyle = style.bandFg; ctx.textAlign = "left";
  const by = y + CELL_H - band / 2 + 9, up = (t: string) => t.toLocaleUpperCase("tr");
  if (style.oneLine) {
    const line = mahalle ? `${up(mahalle)} MAHALLESİ - ${up(district)}` : up(district);
    fit(line, 24, CELL_W - 48, 15);
    ctx.fillText(line, x + 24, by);
  } else {
    ctx.font = font(28); ctx.textAlign = "right";
    ctx.fillText(up(district), x + CELL_W - 22, by);
    const dw = ctx.measureText(up(district)).width;
    if (mahalle) { ctx.textAlign = "left"; fit(`${up(mahalle)} MAH.`, 28, CELL_W - 70 - dw, 15); ctx.fillText(`${up(mahalle)} MAH.`, x + 24, by); }
  }
}

export function makeSigns(idx: CityIndex, t: Terrain): THREE.Group | null {
  const signs = idx.signs ?? [];
  const style = idx.plate;
  if (!signs.length || !style) return null;
  // one atlas cell per name + neighbourhood, paged at most 2048 × 4048 so phones can hold them
  const cells = new Map<string, number>();
  for (const s of signs) for (const p of s.p) { const k = `${p.n}|${s.d}|${s.m ?? ""}`; if (!cells.has(k)) cells.set(k, cells.size); }
  const perPage = COLS * PAGE_ROWS, pages = Math.ceil(cells.size / perPage);
  const texs: THREE.CanvasTexture[] = [];
  for (let pg = 0; pg < pages; pg++) {
    const cv = document.createElement("canvas");
    cv.width = CELL_W * COLS; cv.height = CELL_H * Math.min(PAGE_ROWS, Math.ceil((cells.size-pg*perPage)/COLS));
    const ctx = cv.getContext("2d")!;
    for (const [k, i] of cells) {
      if (Math.floor(i / perPage) !== pg) continue;
      const j = i % perPage, [n, d, m] = k.split("|");
      drawPlate(ctx, (j % COLS) * CELL_W, Math.floor(j / COLS) * CELL_H, n, d, m, style);
    }
    // (on a phone a plate is a few dozen pixels across: half the resolution, a quarter of the memory)
    let img = cv;
    if (TOUCH) {
      img = document.createElement("canvas");
      img.width = cv.width / 2; img.height = cv.height / 2;
      img.getContext("2d")!.drawImage(cv, 0, 0, img.width, img.height);
      cv.width = cv.height = 0;
    }
    const tex = new THREE.CanvasTexture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    texs.push(tex);
  }
  const rowsPerPage = texs.map(t => t.image.height / (TOUCH ? CELL_H / 2 : CELL_H));

  const pos: number[][] = texs.map(() => []), uv: number[][] = texs.map(() => []), post: number[] = [];
  let page = 0;
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, v0: number, u1: number, v1: number) => {
    pos[page].push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
    uv[page].push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  };
  const box = (x: number, y0: number, z: number, r: number, h: number) => {
    const P = (dx: number, y: number, dz: number) => [x + dx, y, z + dz];
    const faces = [[[-r, -r], [r, -r]], [[r, -r], [r, r]], [[r, r], [-r, r]], [[-r, r], [-r, -r]]];
    for (const [[ax, az], [bx, bz]] of faces) post.push(...P(ax, y0, az), ...P(bx, y0, bz), ...P(bx, y0 + h, bz), ...P(ax, y0, az), ...P(bx, y0 + h, bz), ...P(ax, y0 + h, az));
  };
  for (const s of signs) {
    const x = s.x / 10, z = s.z / 10, g = t.height(x, z);
    box(x, g - 0.2, z, 0.045, POST_H + PLATE_H);
    box(x, g - 0.06, z, 0.077, 0.23);
    s.p.forEach((p, k) => {
      const ci = cells.get(`${p.n}|${s.d}|${s.m ?? ""}`)!;
      page = Math.floor(ci / perPage);
      const i = ci % perPage;
      const u0 = (i % COLS) / COLS, u1 = u0 + 1 / COLS;
      const rows = rowsPerPage[page];
      const v1 = 1 - Math.floor(i / COLS) / rows, v0 = v1 - 1 / rows;
      const l = Math.hypot(p.dx, p.dz) || 1, dx = p.dx / l, dz = p.dz / l;
      const y0 = g + POST_H - 0.05 - k * (PLATE_H + 0.06), y1 = y0 + PLATE_H;
      box(x, y0 + 0.039, z, 0.062, 0.055);
      box(x, y1 - 0.09, z, 0.062, 0.055);
      const ax = x + dx * 0.05, az = z + dz * 0.05, bx = x + dx * (0.05 + PLATE_W), bz = z + dz * (0.05 + PLATE_W);
      const nx = -dz * 0.012, nz = dx * 0.012; // both faces, a hair apart
      quad(new THREE.Vector3(ax + nx, y0, az + nz), new THREE.Vector3(bx + nx, y0, bz + nz), new THREE.Vector3(bx + nx, y1, bz + nz), new THREE.Vector3(ax + nx, y1, az + nz), u0, v0, u1, v1);
      quad(new THREE.Vector3(bx - nx, y0, bz - nz), new THREE.Vector3(ax - nx, y0, az - nz), new THREE.Vector3(ax - nx, y1, az - nz), new THREE.Vector3(bx - nx, y1, bz - nz), u0, v0, u1, v1);
    });
  }
  const g = new THREE.Group();
  const plates = texs.map((tex, k) => {
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.Float32BufferAttribute(pos[k], 3));
    pg.setAttribute("uv", new THREE.Float32BufferAttribute(uv[k], 2));
    pg.computeVertexNormals();
    const m = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ map: tex, side: THREE.FrontSide, alphaTest: 0.5 }));
    m.castShadow = true;
    return m;
  });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.Float32BufferAttribute(post, 3));
  sg.computeVertexNormals();
  const posts = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ color: style.post ?? "#8d9297" }));
  posts.castShadow = true;
  g.add(posts, ...plates);
  return g;
}
