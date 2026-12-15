import { Color } from "three";
import { PATTERN } from "../engine/facade";
import { Builder, type V3 } from "./geom";
import { IRON } from "./styles";

export interface Front {
  ax: number; az: number; bx: number; bz: number; len: number;
  floor: number; shopH: number; pattern: number;
  pat: number; seed: number; balconies?: number; awning?: boolean;
}

// Pack only projections that were built. Keep the low eleven bits for the
// original entrance and seed, and leave the map and lite wall layouts alone.
export function shadeFront(b: Builder, e: Front) {
  const code = (e.balconies ?? 0) * 2 + Number(!!e.awning);
  if (!code) return;
  for (let i = 0; i < 6; i++) b.pat.set(e.pat + i * 4 + 3, e.seed + code * 2048);
}

const reveal = new Color("#635a50");
const railGlass = new Color("#586467");

// Mouldings against a wall only need the face and its two returns,
// plus the top and soffit where the projection meets the light.
export function ledge(b: Builder, e: Front, y: number, width: number, height: number, depth: number, col: Color) {
  const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len;
  const x = (e.bx + e.ax) / 2, z = (e.bz + e.az) / 2;
  const at = (u: number, v: number, d: number): V3 => [x + dx * u - dz * d, y + v, z + dz * u + dx * d];
  const w = width / 2;
  const a = at(-w, 0, depth), c = at(w, 0, depth), d = at(w, height, depth), f = at(-w, height, depth);
  const A = at(-w, 0, 0), C = at(w, 0, 0), D = at(w, height, 0), F = at(-w, height, 0);
  b.quad(a, c, d, f, col);
  b.quad(f, d, D, F, col);
  b.quad(A, C, c, a, col.clone().multiplyScalar(0.69));
  b.quad(A, a, f, F, col);
  b.quad(c, C, D, d, col);
}

export function balcony(b: Builder, e: Front, y: number, width: number, depth: number, col: Color, glazed: boolean) {
  const dx = (e.bx - e.ax) / e.len, dz = (e.bz - e.az) / e.len;
  const x = (e.bx + e.ax) / 2, z = (e.bz + e.az) / 2;
  ledge(b, e, y - 0.1, width, 0.18, depth, col);
  // Thin folded panels, with a continuous handrail and side returns.
  const panel = [PATTERN.balcony, 1, 0, glazed ? 1 : 0];
  const w = width / 2 - 0.06, d = depth - 0.04;
  const left = x - dx * w, lz = z - dz * w, right = x + dx * w, rz = z + dz * w;
  const front = (ax: number, az: number, bx: number, bz: number) => {
    b.wallQuad(ax, az, bx, bz, y + 0.08, y + 1.08, glazed ? railGlass : col, y + 0.08, 1, panel);
    b.wallQuad(bx, bz, ax, az, y + 0.08, y + 1.08, glazed ? IRON : reveal, y + 0.08, 1, panel);
  };
  front(left, lz, left - dz*d, lz + dx*d);
  front(left - dz*d, lz + dx*d, right - dz*d, rz + dx*d);
  front(right - dz*d, rz + dx*d, right, rz);
}
