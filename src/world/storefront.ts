// One shared atlas for the mapped shop rows. The map supplies the frontage and district.
// Keep the displays unbranded where individual tenants are unknown.
import * as THREE from "three";
import { Quads, tex } from "./atlas";
import { rand, type Builder } from "./geom";

const W = 512, H = 352, COLS = 4;
const finishes = [
  "#295848", "#885538", "#263646", "#a14a41",
  "#733932", "#52665e", "#806243", "#36536a",
  "#92573b", "#343038", "#487777", "#693949",
].map(c => new THREE.Color(c));
const wares = ["#c06945", "#ca974f", "#ede0bd", "#487978", "#7b4750", "#5a7180"];
const brass = "#d9b579";

function display(c: CanvasRenderingContext2D, id: number) {
  const frame = finishes[id].getStyle();
  const paint = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const shape = (color: string, ...pts: number[]) => {
    c.beginPath();
    for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.closePath(); c.fillStyle = color; c.fill();
  };
  const disc = (color: string, x: number, y: number, r: number) => {
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = color; c.fill();
  };
  const gradient = (top: string, bottom: string, y: number, h: number) => {
    const g = c.createLinearGradient(0, y, 0, y+h);
    g.addColorStop(0, top); g.addColorStop(1, bottom);
    c.fillStyle = g; c.fillRect(0, y, W, h);
  };

  // Back wall and returns in perspective, seen through the glass.
  gradient("#211e25", id % 2 ? "#946450" : "#796348", 0, H);
  shape("#31292a", 0, 56, 84, 129, 84, 280, 0, 346);
  shape("#443332", W, 56, 438, 129, 438, 280, W, 346);
  // Ceiling returns, recessed lighting and a second room beyond the door.
  shape("#211e25", 0, 56, W, 56, 438, 129, 84, 129);
  for (const x of [102, 233, 364]) {
    paint("#604a39", x, 113, 46, 4);
    paint("#efce99", x + 4, 114, 38, 2);
  }
  paint("#382c2a", 86, 157, 69, 123);
  paint("#201d20", 90, 162, 58, 115);
  paint("#594232", 94, 168, 43, 99);
  paint("#332726", 117, 181, 20, 86);
  paint("#ded3aa", 94, 168, 43, 4);
  shape("#726355", 84, 280, 438, 280, W, 346, 0, 346);

  if (id === 1 || id === 3) {
    // Bakery trays under glass.
    paint("#482d25", 175, 169, 301, 120);
    for (let row = 0; row < 3; row++) {
      const y = 269 - row * 34;
      paint("#d8a475", 177, y, 296, 5);
      for (let i = 0; i < 8; i++) {
        const x = 195 + i * 37;
        if (rand(i, row + id) < 0.12) continue;
        if (row === 2 && id === 1) {
          disc("#c88745", x, y - 12, 12);
          disc("#553524", x, y - 12, 6);
          paint("#f0be74", x - 8, y - 20, 7, 3);
        } else if (row === 1) {
          paint("#d69848", x - 14, y - 13, 28, 13);
          paint("#f3c573", x - 14, y - 13, 28, 4);
          paint("#97a14e", x - 8, y - 16, 16, 4);
        } else {
          disc("#da964d", x, y - 8, 9);
          paint("#e6b97b", x - 7, y - 15, 11, 3);
        }
      }
    }
    paint("#c0986d", 170, 167, 311, 5);
    gradient("#c5dae630", "#f6cca300", 169, 120);
  } else if (id < 4) {
    // Café counter, cups and saucers.
    paint("#342726", 170, 207, 323, 80);
    for (let x = 177; x < 480; x += 14) paint("#795038", x, 218, 9, 68);
    paint("#c49a6a", 167, 201, 329, 8);
    for (let i = 0; i < 4; i++) {
      const x = 213 + i * 57;
      paint("#d5ae7e", x - 4, 198, 30, 3);
      disc("#f3e2bf", x + 22, 189, 6);
      disc("#42302a", x + 22, 189, 3);
      shape("#f5e5c5", x, 183, x+22, 183, x+18, 198, x+4, 198);
    }
    for (const x of [242, 395]) {
      paint("#261f21", x - 4, 239, 8, 50);
      paint("#352529", x - 35, 235, 70, 7);
      paint("#b07a4c", x - 34, 233, 68, 4);
    }
  } else if (id < 8) {
    // Shelved books and ceramics.
    for (let row = 0; row < 3; row++) {
      const y = 263 - row * 48;
      paint("#33272a", 182, y - 41, 275, 43);
      for (let x = 192; x < 440;) {
        const h = 18 + Math.floor(rand(x, row + id) * 19);
        const col = wares[Math.floor(rand(x, id - row) * wares.length)];
        if (id % 2) {
          disc(col, x+11, y-12, 12);
          paint(col, x+5, y-h, 12, h-10);
          paint("#ebc789", x+3, y-h, 16, 3);
          paint("#e6ce9f", x+1, y-12, 20, 3);
          x += 36;
        } else {
          paint(col, x, y-h, 9, h);
          paint("#dcb983", x+1, y-h+4, 7, 2);
          x += x % 4 ? 11 : 18;
        }
      }
      paint("#af835b", 179, y, 282, 4);
    }
  } else if (id === 9 || id === 10) {
    // Clothing rail.
    paint(brass, 179, 142, 294, 4);
    for (let i = 0; i < 7; i++) {
      const x = 208 + 38 * i;
      const col = wares[(id + i) % wares.length];
      paint(brass, x-1, 145, 3, 15);
      shape(col, x-22, 170, x, 156, x+22, 170, x+28, 203, x+15, 205,
        x+17, 245, x-17, 245, x-15, 205, x-28, 203);
      paint("#1c181937", x-17, 174, 8, 70);
    }
  } else {
    // Two dress forms in a glazed bay.
    for (const x of [244, 399]) {
      const col = wares[(id + x) % wares.length];
      paint(brass, x-2, 153, 4, 137);
      disc("#d4bda2", x, 146, 12);
      shape(col, x-25, 166, x-7, 159, x, 168, x+7, 159, x+25, 166, x+35, 207,
        x+23, 209, x+17, 188, x+15, 209, x+32, 261, x-32, 261, x-15, 209, x-17, 188, x-23, 209, x-35, 207);
      paint("#49342e", x-17, 208, 34, 5);
      paint(brass, x-4, 207, 8, 7);
    }
  }
  // Warm pendant lights and a cool reflection across the whole shop.
  for (const x of id % 2 ? [238, 407] : [105, 238, 405]) {
    const y = id < 4 ? 138 + (x % 9) : 110;
    paint("#302826", x-1, 46, 2, y-46);
    if (id % 2) {
      disc("#ffdc9b", x, y, 10);
      disc("#ffedb8", x - 2, y - 1, 7);
    } else {
      disc("#ffdc9b", x, y, 9);
      shape(brass, x-7, y-15, x+7, y-15, x+19, y, x-19, y);
      paint("#ffedb8", x-16, y, 32, 3);
    }
  }
  // Broken reflections of the upper storeys, fading towards the street.
  for (let x = -30; x < W; x += 52) {
    const y = 99 + Math.floor(rand(x, id) * 9);
    shape("#c0d2d61b", x, y, x+39, y, x+32, y+56, x-7, y+56);
    paint("#1b263020", x+13, y, 3, 56);
  }
  gradient("#779abc92", "#8aadb300", 57, 208);
  shape("#dfefef23", 91, 54, 161, 54, 53, 327, -17, 327);
  shape("#dfefef18", 352, 54, 491, 54, 394, 308, 255, 308);
  shape("#dfefef22", 327, 54, 339, 54, 242, 308, 230, 308);

  // Recessed panels, glazed transom, door pull and threshold.
  const panel = (x: number, y: number, w: number, h: number) => {
    paint(frame, x, y, w, h);
    paint("#201c208c", x+5, y+5, w-10, h-10);
    paint(frame, x+8, y+8, w-16, h-16);
    paint("#fce3bc49", x+6, y+h-6, w-12, 2);
  };
  panel(0, 0, W, 56);
  // Layered timber rails above the glass, with small brass corner fittings.
  paint("#17141663", 0, 1, W, 5);
  for (const x of [20, W-20]) {
    disc(brass, x, 27, 4);
    disc("#6e502e", x, 27, 2);
  }
  paint(brass, 8, 48, W-16, 2);
  for (let x = 22; x < W; x += id % 2 ? 80 : 40) paint(frame, x, 56, 4, 33);
  if (id % 3 === 1) {
    for (let x = 0; x < W; x += 32) paint("#221d2266", x, 12, 2, 30);
  }
  gradient("#161721b0", "#10101400", 55, 57);
  for (const x of [7, 145, 316, 492]) {
    paint("#1e1c20", x-3, 54, 19, H-54);
    paint(frame, x, 54, 13, H-54);
    paint("#fae2be55", x+1, 54, 2, H-54);
  }
  paint(frame, 0, 85, W, 10);
  paint("#191820", 0, 95, W, 3);
  panel(17, 302, 131, 39);
  for (const x of [157, 326]) panel(x, 285, 169, 56);
  paint(brass, 125, 218, 5, 47);
  for (const y of [218, 261]) paint("#efd6a3", 122, y, 11, 4);
  paint("#29242a", 0, 340, W, 12);
}

let material: THREE.MeshLambertMaterial | undefined;
function shopMaterial() {
  if (material) return material;
  const cv = document.createElement("canvas");
  cv.width = W * COLS; cv.height = H * finishes.length / COLS;
  const ctx = cv.getContext("2d")!;
  finishes.forEach((_, i) => {
    ctx.save();
    ctx.translate(i % COLS * W, Math.floor(i / COLS) * H);
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    display(ctx, i);
    ctx.restore();
  });
  material = new THREE.MeshLambertMaterial({ map: tex(cv) });
  return material;
}

/** Keep each display level and its bottom rail above the uphill pavement. */
export function displayBase(height: (x: number, z: number) => number, x: number, z: number, dx: number, dz: number, w: number) {
  const a = dx * w / 2, b = dz * w / 2;
  return Math.max(height(x, z), height(x - a, z - b), height(x + a, z + b)) - 0.055;
}

/** Recess the door behind the projecting display. All faces in one district share a mesh. */
export class Storefronts {
  private faces = new Quads();

  add(b: Builder, set: string, seed: number, x: number, z: number, dx: number, dz: number, width: number, base: number, top: number) {
    const first = set === "arasta" || set === "galipdede" ? 4 : 0;
    const count = set === "cafes" || first ? 4 : finishes.length;
    const id = first + Math.floor(rand(seed, 1) * count);
    const trim = finishes[id];
    const flip = rand(seed, 2) < 0.5;
    const w = width - 0.16;
    const pt = (s: number, out: number, y: number) =>
      new THREE.Vector3(x + dx * w * (s - 0.5) - dz * out, y, z + dz * w * (s - 0.5) + dx * out);
    const u = (s: number) => (id % COLS + 0.01 + (flip ? 1-s : s) * 0.98) / COLS;
    const v = 1 - Math.floor(id / COLS) * COLS / finishes.length;
    const strip = (a: number, l: number, end: number, r: number) =>
      this.faces.quad(pt(a, l, base), pt(end, r, base), pt(end, r, top), pt(a, l, top),
        u(a), v - 0.99 * COLS / finishes.length, u(end), v - 0.01 * COLS / finishes.length);
    const split = flip ? 0.71 : 0.29;
    const left = flip ? 0.18 : 0.045, right = flip ? 0.045 : 0.18;
    strip(0, 0, 0.02, left);
    strip(0.02, left, split, left);
    strip(split, left, split + 0.02, right);
    strip(split + 0.02, right, 0.98, right);
    strip(0.98, right, 1, 0);
    b.box(x - dz * 0.12, top, z + dx * 0.12, dx, dz, w/2 + 0.06, 0.065, 0.15, trim);
    // The step returns into the recessed door, clear of the glass display.
    const door = pt(flip ? 0.85 : 0.15, 0.135, base);
    b.box(door.x, base - 0.052, door.z, dx, dz, w*0.13, 0.157, 0.124, new THREE.Color("#887869"), new THREE.Color("#c2b6a3"));
    return trim;
  }

  attach(group: THREE.Group) {
    if (!this.faces.pos.length) return;
    const mesh = this.faces.mesh(shopMaterial());
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}
