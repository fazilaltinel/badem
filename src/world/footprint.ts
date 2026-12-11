// Footprint analysis: area, centroid, convexity and the minimum-area oriented rectangle.
export type P2 = [number, number];

export function area(r: P2[]): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return Math.abs(a / 2);
}

export function centre(r: P2[]): P2 {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f; cx += (r[j][0] + r[i][0]) * f; cz += (r[j][1] + r[i][1]) * f;
  }
  if (Math.abs(a) < 1e-6) return r[0];
  return [cx / (3 * a), cz / (3 * a)];
}

export function isConvex(r: P2[]): boolean {
  let sign = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], c = r[(i + 2) % r.length];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cr) < 1e-6) continue;
    const s = Math.sign(cr);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

export interface OBB { cx: number; cz: number; dx: number; dz: number; L: number; W: number } // d = unit long axis; L, W half extents

export function obb(r: P2[]): OBB {
  let best: OBB = { cx: 0, cz: 0, dx: 1, dz: 0, L: 0, W: 0 }, bestA = Infinity;
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) continue;
    const ux = (bx - ax) / l, uz = (bz - az) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of r) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const a = (u1 - u0) * (v1 - v0);
    if (a < bestA) {
      bestA = a;
      const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
      const cx = uc * ux - vc * uz, cz = uc * uz + vc * ux;
      const hu = (u1 - u0) / 2, hv = (v1 - v0) / 2;
      best = hu >= hv ? { cx, cz, dx: ux, dz: uz, L: hu, W: hv } : { cx, cz, dx: -uz, dz: ux, L: hv, W: hu };
    }
  }
  return best;
}

export function pointIn(x: number, z: number, r: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
