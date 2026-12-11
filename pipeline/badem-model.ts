// Repaints Vuena's CC0 low-poly cat (raw/vuena/animal_cat.glb) as Badem and writes public/models/badem.glb.
//   npm run build:badem
// Each texel is traced back to its surface point (bind pose, via the UVs) and its bone, so the tabby coat is
// painted in 3D; the original details are recoloured by colour class (eyes hazel, orange fur Badem's coat).
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import * as THREE from "three";

const SRC = "raw/vuena/animal_cat.glb", OUT = "public/models/badem.glb", SIZE = 1024;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(SRC);
const root = doc.getRoot();

// drop the mobile LOD: one mesh is plenty for one cat
for (const n of root.listNodes()) if (n.getName() === "cat_LOD1") { n.getMesh()?.dispose(); n.dispose(); }

const prim = root.listMeshes().find((m) => m.getName() === "cat_LOD0")!.listPrimitives()[0];
const P = prim.getAttribute("POSITION")!, N = prim.getAttribute("NORMAL")!, UV = prim.getAttribute("TEXCOORD_0")!;
const JO = prim.getAttribute("JOINTS_0")!, WE = prim.getAttribute("WEIGHTS_0")!, IDX = prim.getIndices()!;
const skin = root.listSkins()[0];
const jointNames = skin.listJoints().map((j) => j.getName());
const ibm = skin.getInverseBindMatrices()!;
const jointPos = jointNames.map((_, i) => {
  const m = new THREE.Matrix4().fromArray(ibm.getElement(i, []) as number[]).invert();
  return new THREE.Vector3().setFromMatrixPosition(m);
});
const J = (name: string) => jointNames.indexOf(name);

// ---- source texture
const mat = root.listMaterials()[0];
const tex = mat.getBaseColorTexture()!;
const img = await loadImage(Buffer.from(tex.getImage()!));
const W = img.width, H = img.height;
const src = createCanvas(W, H).getContext("2d");
src.drawImage(img, 0, 0);
const S = src.getImageData(0, 0, W, H).data;

// ---- rasterise the mesh in UV space: position, normal, dominant joint per texel
const pos = new Float32Array(W * H * 3), nrm = new Float32Array(W * H * 3), joint = new Int16Array(W * H).fill(-1);
const v = (acc: typeof P, i: number) => acc.getElement(i, []) as number[];
const dominant = (i: number) => { const j = v(JO, i), w = v(WE, i); let b = 0; for (let k = 1; k < 4; k++) if (w[k] > w[b]) b = k; return j[b]; };
for (let t = 0; t < IDX.getCount(); t += 3) {
  const ids = [IDX.getScalar(t), IDX.getScalar(t + 1), IDX.getScalar(t + 2)];
  const uv = ids.map((i) => { const u = v(UV, i); return [u[0] * W, u[1] * H]; });
  const x0 = Math.max(0, Math.floor(Math.min(...uv.map((p) => p[0])))), x1 = Math.min(W - 1, Math.ceil(Math.max(...uv.map((p) => p[0]))));
  const y0 = Math.max(0, Math.floor(Math.min(...uv.map((p) => p[1])))), y1 = Math.min(H - 1, Math.ceil(Math.max(...uv.map((p) => p[1]))));
  const [a, b, c] = uv;
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
  if (Math.abs(den) < 1e-9) continue;
  const ps = ids.map((i) => v(P, i)), ns = ids.map((i) => v(N, i)), js = ids.map(dominant);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5;
    const l0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den;
    const l1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den;
    const l2 = 1 - l0 - l1;
    if (l0 < -0.02 || l1 < -0.02 || l2 < -0.02) continue;
    const k = y * W + x;
    for (let d = 0; d < 3; d++) {
      pos[k * 3 + d] = ps[0][d] * l0 + ps[1][d] * l1 + ps[2][d] * l2;
      nrm[k * 3 + d] = ns[0][d] * l0 + ns[1][d] * l1 + ns[2][d] * l2;
    }
    joint[k] = js[l0 >= l1 && l0 >= l2 ? 0 : l1 >= l2 ? 1 : 2];
  }
}

// spread the 3D data a few texels past each UV island so seams and mip-maps don't show the fallback colour
for (let pass = 0; pass < 6; pass++) {
  const fill: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (joint[k] >= 0) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const kk = yy * W + xx;
      if (joint[kk] >= 0) { fill.push([k, kk]); break; }
    }
  }
  for (const [k, kk] of fill) {
    joint[k] = joint[kk];
    for (let d = 0; d < 3; d++) { pos[k * 3 + d] = pos[kk * 3 + d]; nrm[k * 3 + d] = nrm[kk * 3 + d]; }
  }
}

// ---- Badem's palette, and the street cats' coats on the same body
const C = (h: string) => new THREE.Color(h).convertLinearToSRGB(); // work in display (sRGB) values, like the PNG
interface Coat {
  id: string;
  base: string; light: string; stripe: string; dorsal: string; cream: string; belly: string; paw: string; tip: string; hazel: string; earTip: string;
  tabby: number;                                  // how strongly the tabby stripes show (0: a plain coat)
  white?: "bib" | "van" | "calico";               // white chest and paws / white all over but head and tail / calico
  patch?: [string, string];                       // the patches' colours (van: one grey; calico: ginger and black)
}
const BADEM: Coat = {
  id: "badem", base: "#857561", light: "#a3937c", stripe: "#4b3e33", dorsal: "#382d25", cream: "#efe8dc",
  belly: "#bf9a6c", paw: "#a39581", tip: "#231d19", hazel: "#b5ae62", earTip: "#5e5043", tabby: 1,
};
// Istanbul's and Ankara's street cats, by the coats one meets most
const STREET: Coat[] = [
  { id: "sarman", base: "#c06f2c", light: "#dc9a56", stripe: "#8e4417", dorsal: "#7a3912", cream: "#f3e4cc", belly: "#e7c59a", paw: "#e7c59a", tip: "#8e4417", hazel: "#c9a23a", earTip: "#8e4417", tabby: 1 },
  { id: "tekir", base: "#7f7d78", light: "#a6a39c", stripe: "#3f3d3a", dorsal: "#33312e", cream: "#e9e6df", belly: "#b7b2a8", paw: "#9c9890", tip: "#262422", hazel: "#9fb25a", earTip: "#4a4845", tabby: 1 },
  { id: "tuxedo", base: "#1f1d1c", light: "#2c2a28", stripe: "#1f1d1c", dorsal: "#161514", cream: "#f2efe8", belly: "#f2efe8", paw: "#f2efe8", tip: "#161514", hazel: "#c8b23a", earTip: "#161514", tabby: 0, white: "bib" },
  { id: "calico", base: "#f1ece2", light: "#f7f3ec", stripe: "#f1ece2", dorsal: "#f1ece2", cream: "#f4f0e8", belly: "#f4f0e8", paw: "#f4f0e8", tip: "#2a2523", hazel: "#c9a23a", earTip: "#2a2523", tabby: 0, white: "calico", patch: ["#c8742e", "#2a2523"] },
  { id: "kara", base: "#1d1b1a", light: "#2a2725", stripe: "#1d1b1a", dorsal: "#141312", cream: "#2b2826", belly: "#232120", paw: "#232120", tip: "#141312", hazel: "#d9b63a", earTip: "#141312", tabby: 0 },
  { id: "ak", base: "#eeebe4", light: "#f6f3ee", stripe: "#eeebe4", dorsal: "#eeebe4", cream: "#f4f1ea", belly: "#f4f1ea", paw: "#f4f1ea", tip: "#6f6c68", hazel: "#8fb0c8", earTip: "#8a8782", tabby: 0, white: "van", patch: ["#86837e", "#86837e"] },
];
let coat = BADEM;
const COL = {
  base: C(BADEM.base), light: C(BADEM.light), stripe: C(BADEM.stripe), dorsal: C(BADEM.dorsal), cream: C(BADEM.cream),
  belly: C(BADEM.belly), paw: C(BADEM.paw), tip: C(BADEM.tip), hazel: C(BADEM.hazel), earTip: C(BADEM.earTip),
};
const useCoat = (c: Coat) => { coat = c; for (const k of Object.keys(COL) as (keyof typeof COL)[]) COL[k] = C(c[k]); };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const soft = (x: number, y: number, z: number) => 0.5 + 0.25 * Math.sin(x * 23 + y * 9) * Math.sin(z * 19 - y * 13) + 0.25 * Math.sin(x * 11 - z * 15 + y * 5);

const HEAD = new Set(["Head", "Jaw", "Lids", "Ear_L", "Ear_R", "Neck"].map(J));
const BODY = new Set(["Root", "Hips", "Spine"].map(J));
const TAIL = new Set(["Tail_1", "Tail_2"].map(J));
const EARS = new Set(["Ear_L", "Ear_R"].map(J));
const LOWER = new Set(["FrontLowerLeg_L", "FrontLowerLeg_R", "BackLowerLeg_L", "BackLowerLeg_R"].map(J));
const tailBase = jointPos[J("Tail_1")];
let tailLen = 0;
for (let k = 0; k < W * H; k++) if (TAIL.has(joint[k])) tailLen = Math.max(tailLen, Math.hypot(pos[k * 3] - tailBase.x, pos[k * 3 + 1] - tailBase.y, pos[k * 3 + 2] - tailBase.z));

/** The coat at a surface point: the tabby pattern, then the coat's white and its patches over it. */
function fur(x: number, y: number, z: number, nx: number, ny: number, nz: number, j: number): THREE.Color {
  const c = tabbyFur(x, y, z, nx, ny, nz, j);
  if (!coat.white) return c;
  const white = C(coat.cream);
  // (patches: a slow, lumpy field over the body, the same each time for the same coat)
  const pn = Math.sin(x * 29 + z * 7 + 1.3) * Math.sin(z * 25 - y * 11) + 0.6 * Math.sin(y * 21 + x * 13 - z * 5);
  if (coat.white === "bib") {
    // white chest, belly, paws and the muzzle under the eyes
    const head = HEAD.has(j) && ny < -0.35, belly = BODY.has(j) && ny < -0.15;
    return LOWER.has(j) || belly || head ? white : c;
  }
  if (coat.white === "van") {
    // white all over, the colour on the crown and the tail only
    const crown = HEAD.has(j) && !EARS.has(j) && ny > 0.25 && pn > -0.2;
    return TAIL.has(j) || crown || EARS.has(j) ? C(coat.patch![0]) : white;
  }
  // calico: white underneath and on the paws, ginger and black patches over the back, head and tail
  if (LOWER.has(j) || (BODY.has(j) && ny < -0.25)) return white;
  if (pn > 0.35) return C(coat.patch![0]);
  if (pn < -0.45) return C(coat.patch![1]);
  return white;
}

/** The tabby coat (Badem's, the sarman's, the tekir's), its stripes as strong as the coat says. */
function tabbyFur(x: number, y: number, z: number, nx: number, ny: number, nz: number, j: number): THREE.Color {
  let c = COL.base.clone().lerp(COL.light, soft(x, y, z) * 0.55);
  if (TAIL.has(j)) {
    const t = Math.hypot(x - tailBase.x, y - tailBase.y, z - tailBase.z) / Math.max(tailLen, 1e-3);
    if (t > 0.78) return COL.tip.clone();
    return c.lerp(COL.stripe, smooth(0.55, 0.85, Math.abs(Math.sin(t * Math.PI * 4.5))) * 0.9 * coat.tabby);
  }
  if (BODY.has(j)) {
    const band = Math.abs(Math.sin((z + 0.015 * Math.sin(y * 60)) * 38));
    c.lerp(COL.stripe, smooth(0.65, 0.92, band) * smooth(-0.5, 0.2, ny) * 0.7 * coat.tabby);
    c.lerp(COL.dorsal, smooth(0.03, 0.008, Math.abs(x)) * smooth(0.3, 0.7, ny));
    c.lerp(COL.belly, smooth(-0.3, -0.7, ny));
    return c;
  }
  if (LOWER.has(j) || (!HEAD.has(j) && !BODY.has(j))) {
    c.lerp(COL.stripe, smooth(0.6, 0.9, Math.sin(y * 120)) * 0.55 * coat.tabby);
    return c.lerp(COL.paw, smooth(0.05, 0.015, y));
  }
  if (EARS.has(j)) return c.lerp(COL.earTip, smooth(0.5, 0.56, y) * 0.8);
  void nx;
  c.lerp(COL.light, 0.25); // head: lighter, silvery
  // stripes running back over the crown from the forehead
  const head = jointPos[J("Head")];
  const back = smooth(0.1, -0.35, nz) * smooth(-0.1, 0.3, ny) * smooth(head.y - 0.02, head.y + 0.06, y);
  return c.lerp(COL.stripe, back * smooth(0.72, 0.95, Math.abs(Math.sin(x * 48))) * 0.75 * coat.tabby);
}

// ---- repaint
const hsl = { h: 0, s: 0, l: 0 };
const tmp = new THREE.Color();
/** The whole texture in the given coat, at the source's size. */
function paint(c: Coat) {
useCoat(c);
const out = createCanvas(W, H);
const octx = out.getContext("2d");
const O = octx.createImageData(W, H);
for (let k = 0; k < W * H; k++) {
  const r = S[k * 4], g = S[k * 4 + 1], b = S[k * 4 + 2];
  let col: THREE.Color;
  tmp.setRGB(r / 255, g / 255, b / 255);
  tmp.getHSL(hsl);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const has3d = joint[k] >= 0;
  const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], nx = nrm[k * 3], ny = nrm[k * 3 + 1], nz = nrm[k * 3 + 2], j = joint[k];
  const furHere = () => (has3d ? fur(x, y, z, nx, ny, nz, j) : COL.base.clone());
  const hue = hsl.h * 360;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const sat = mx ? (mx - mn) / mx : 0; // HSV saturation: HSL overstates it for very light colours
  if (Math.abs(r - g) < 6 && Math.abs(g - b) < 6 && r > 110 && r < 145) col = tmp.clone();                       // unused grey
  else if (lum < 75) col = tmp.clone();                                                                            // eye dark, mouth lines
  else if (hue > 90 && hue < 190 && hsl.s > 0.2) col = COL.hazel.clone().multiplyScalar(Math.min(1.15, lum / 120)); // green eyes → hazel
  else if (sat < 0.16 && lum > 195) {                                                                              // cream / white
    if (r > 250 && g > 250 && b > 250) col = tmp.clone();                                                          // eye highlights
    else if (has3d && LOWER.has(j)) col = COL.paw.clone();
    else if (has3d && BODY.has(j) && ny < -0.35) col = COL.belly.clone();
    else col = COL.cream.clone();
  } else if ((hue > 330 || hue < 15) && hsl.s > 0.4 && b >= g * 0.95) col = tmp.clone();                          // pink: ear insides, tongue
  else if (hue < 40 && hsl.s > 0.35) {                                                                             // orange fur and its darker markings
    const mark = smooth(0.6, 0.5, g / r);
    const blush = hue < 15 || (r - g > 70 && b < g && g / r > 0.5 && hue < 18) ? 1 : 0;
    col = furHere().lerp(COL.stripe, mark * (has3d && BODY.has(j) ? 0.55 : 0.9));
    if (blush) col.lerp(new THREE.Color(0.86, 0.62, 0.58), 0.25);
  } else col = furHere();
  O.data[k * 4] = Math.round(Math.min(1, col.r) * 255);
  O.data[k * 4 + 1] = Math.round(Math.min(1, col.g) * 255);
  O.data[k * 4 + 2] = Math.round(Math.min(1, col.b) * 255);
  O.data[k * 4 + 3] = 255;
}
octx.putImageData(O, 0, 0);
return out;
}
const out = paint(BADEM);
const small = createCanvas(SIZE, SIZE);
small.getContext("2d").drawImage(out, 0, 0, SIZE, SIZE);
const png = small.toBuffer("image/png");
tex.setImage(new Uint8Array(png)).setName("badem_albedo");
mat.setName("badem");
root.getAsset().copyright = "Model and animations: Vuena (CC0 1.0). Repainted as Badem.";
await io.write(OUT, doc);
const { statSync, writeFileSync } = await import("node:fs");
if (process.env.BADEM_TEXTURE_OUT) writeFileSync(process.env.BADEM_TEXTURE_OUT, png); // optional preview of the texture
console.log(`wrote ${OUT} (${(statSync(OUT).size / 1024).toFixed(0)} KB), texture ${SIZE}px, tail length ${tailLen.toFixed(3)} m`);

// ---- the street cats' coats, half size (they are seen small), as JPEGs for the game to put on the same body
const { mkdirSync } = await import("node:fs");
mkdirSync("public/models/cats", { recursive: true });
let total = 0;
for (const c of STREET) {
  const half = createCanvas(SIZE / 2, SIZE / 2);
  half.getContext("2d").drawImage(paint(c), 0, 0, SIZE / 2, SIZE / 2);
  const jpg = half.toBuffer("image/jpeg", 82);
  writeFileSync(`public/models/cats/${c.id}.jpg`, jpg);
  total += jpg.length;
}
console.log(`street cats' coats: ${STREET.map((c) => c.id).join(", ")} (${(total / 1024).toFixed(0)} KB in all) → public/models/cats/`);
