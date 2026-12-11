// Places the landmark models made by pipeline/landmark-models.ts on the map: each one turned and moved so that
// its ground plan covers the mapped outline it replaces (a model knows nothing of north or of its address).
import { existsSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import type { Pt } from "./geo";

const CELL = 1;

/** The model's ground plan: every 1 m cell its triangles cover, with the height it rises to there. */
export async function modelPlan(file: string): Promise<{ x: number; z: number; h: number }[] | null> {
  if (!existsSync(file)) return null;
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(file);
  const cells = new Map<string, { x: number; z: number; h: number }>();
  for (const me of doc.getRoot().listMeshes()) for (const p of me.listPrimitives()) {
    const pos = p.getAttribute("POSITION")!.getArray() as Float32Array, ix = p.getIndices()?.getArray();
    const n = ix ? ix.length : pos.length / 3;
    for (let t = 0; t < n; t += 3) {
      const v = [0, 1, 2].map((k) => (ix ? ix[t + k] : t + k) * 3);
      const xs = v.map((a) => pos[a]), zs = v.map((a) => pos[a + 2]), top = Math.max(...v.map((a) => pos[a + 1]));
      const x0 = Math.floor(Math.min(...xs) / CELL), x1 = Math.floor(Math.max(...xs) / CELL), z0 = Math.floor(Math.min(...zs) / CELL), z1 = Math.floor(Math.max(...zs) / CELL);
      for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const k = `${i},${j}`, c = cells.get(k);
        if (c) c.h = Math.max(c.h, top); else cells.set(k, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, h: top });
      }
    }
  }
  return [...cells.values()];
}

const inRing = (x: number, z: number, r: Pt[]) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};

/**
 * The turn (three.js rotation about y) and position that lay the model's plan over the target outline: the
 * turn that covers it best, among near ties the one that brings the model's tallest mass over `tall` (the
 * main building), then a small shift to settle it.
 */
export function fitPlan(plan: { x: number; z: number; h: number }[], target: Pt[][], tall?: Pt, turnDeg = 0, yawDeg?: number): { x: number; z: number; yaw: number; iou: number } {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of target) for (const [x, z] of r) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  const T = new Set<string>();
  let tx = 0, tz = 0;
  for (let x = Math.floor(x0); x <= x1; x += CELL) for (let z = Math.floor(z0); z <= z1; z += CELL) {
    if (!target.some((r) => inRing(x + 0.5, z + 0.5, r))) continue;
    T.add(`${Math.floor(x)},${Math.floor(z)}`); tx += x + 0.5; tz += z + 0.5;
  }
  tx /= T.size; tz /= T.size;
  let mx = 0, mz = 0;
  for (const c of plan) { mx += c.x; mz += c.z; }
  mx /= plan.length; mz /= plan.length;
  const H = Math.max(...plan.map((c) => c.h));
  // main mass: what rises between a third and four fifths of the height (domes over a hall, not minaret tips or a low courtyard)
  const tallCells = plan.filter((c) => c.h > H * 0.3 && c.h < H * 0.8);
  const hx = tallCells.reduce((a, c) => a + c.x, 0) / tallCells.length, hz = tallCells.reduce((a, c) => a + c.z, 0) / tallCells.length;
  // three.js turns (x, z) by θ about y into (x cos θ + z sin θ, −x sin θ + z cos θ)
  const turn = (x: number, z: number, th: number): Pt => [x * Math.cos(th) + z * Math.sin(th), -x * Math.sin(th) + z * Math.cos(th)];
  const score = (th: number, ox: number, oz: number) => {
    let hit = 0;
    for (const c of plan) { const [x, z] = turn(c.x - mx, c.z - mz, th); if (T.has(`${Math.floor(tx + ox + x)},${Math.floor(tz + oz + z)}`)) hit++; }
    return hit / (plan.length + T.size - hit);
  };
  const tries: { th: number; s: number }[] = [];
  for (let d = 0; d < 360; d += 1) { const th = (d * Math.PI) / 180; tries.push({ th, s: score(th, 0, 0) }); }
  const best = Math.max(...tries.map((t) => t.s));
  const near = tries.filter((t) => t.s > best * 0.94);
  const tallPenalty = (th: number) => { if (!tall) return 0; const [x, z] = turn(hx - mx, hz - mz, th); return Math.hypot(tx + x - tall[0], tz + z - tall[1]); };
  const pick = near.reduce((a, t) => (tallPenalty(t.th) < tallPenalty(a.th) - 0.5 || (Math.abs(tallPenalty(t.th) - tallPenalty(a.th)) <= 0.5 && t.s > a.s) ? t : a));
  // a plan near square fits as well a quarter turn off: the city file may give `turn`, clockwise on the map
  // from the best fit (three.js turns the other way)
  if (turnDeg) { pick.th -= (turnDeg * Math.PI) / 180; pick.s = score(pick.th, 0, 0); }
  // or it may give `yaw` outright: then only the shift is fitted
  const fixed = yawDeg != null;
  if (fixed) { pick.th = (yawDeg * Math.PI) / 180; pick.s = score(pick.th, 0, 0); }
  // settle it: a little turn and shift either way
  let bx = 0, bz = 0, bth = pick.th, bs = pick.s;
  for (let dd = fixed ? 0 : -2; dd <= (fixed ? 0 : 2); dd += 0.5) for (let ox = -6; ox <= 6; ox += 1) for (let oz = -6; oz <= 6; oz += 1) {
    const th = pick.th + (dd * Math.PI) / 180, s = score(th, ox, oz);
    if (s > bs) { bs = s; bx = ox; bz = oz; bth = th; }
  }
  // where the model's own origin goes: the target's centre, less its plan centre turned
  const [cx, cz] = turn(mx, mz, bth);
  return { x: tx + bx - cx, z: tz + bz - cz, yaw: bth, iou: bs };
}

/** Whether a map point stands under the model as placed (where it rises above 2 m): what it covers goes. */
export function covers(plan: { x: number; z: number; h: number }[], at: { x: number; z: number; yaw: number }): (x: number, z: number) => boolean {
  const cells = new Set(plan.filter((c) => c.h > 2).map((c) => `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`));
  const co = Math.cos(at.yaw), si = Math.sin(at.yaw);
  return (x, z) => {
    const dx = x - at.x, dz = z - at.z;
    // undo three.js's turn: (x, z) → (x cos θ − z sin θ, x sin θ + z cos θ)
    const lx = dx * co - dz * si, lz = dx * si + dz * co;
    return cells.has(`${Math.floor(lx / CELL)},${Math.floor(lz / CELL)}`);
  };
}
