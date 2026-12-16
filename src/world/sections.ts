import type { RoadProfile } from "./ground";

/**
 * How many steps of about 6 m a street segment is laid in. A length like 12 m may come out as
 * 12.000000000000002 in one JavaScript engine and 12 in another: the tolerance gives every browser (and the
 * pipeline, which stores a section per step) the same count.
 */
export function stepsAlong(length: number) {
  return Math.max(1, Math.ceil(length / 6 - 1e-6));
}

// Per point, in decimetres from the mapped centreline. The first pair gives
// the left and right kerbs, the second pair the usable pavement on each side.
export function edge(p: RoadProfile, i: number, side: number) {
  return p.section ? p.section[4 * i + (side > 0 ? 1 : 0)] / 10 : p.hw * p.wf[i];
}

export function walkWidth(p: RoadProfile, i: number, side: number) {
  return p.section ? (p.section[4 * i + (side > 0 ? 3 : 2)] & 127) / 10 : 0;
}

export function kerb(p: RoadProfile, i: number, side: number) {
  const w = p.section?.[4 * i + (side > 0 ? 3 : 2)];
  return w && w < 128 ? 0.13 : 0;
}

export function sectionNormals({ pts, startNormal, endNormal }: RoadProfile) {
  return pts.map((_, i) => {
    if (!i && startNormal) return startNormal;
    if (i === pts.length - 1 && endNormal) return endNormal;
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)];
    const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  });
}

// If a wall reaches the centreline, even decimetre rounding of the final
// tile can put the road inside it. Don't route vehicles along that seam.
function driveable(p: RoadProfile, i: number) {
  return p.phi[i] - p.plo[i] >= 2.25 && edge(p, i, -1) >= 0.2 && edge(p, i, 1) >= 0.2;
}

// A single pinch point shouldn't empty the rest of a long street. Keep both
// ends of each driveable run far enough apart for a vehicle to turn around.
export function driveableRuns(p: RoadProfile) {
  const runs: [number, number][] = [];
  if (!p.hasPinch) return [[0, p.pts.length - 1]];
  let start = 0;
  for (let i = 0; i <= p.pts.length; i++) {
    if (i < p.pts.length && driveable(p, i)) continue;
    if (i > start && p.along[i - 1] - p.along[start] >= 24) runs.push([start, i - 1]);
    start = i + 1;
  }
  return runs;
}

export function fitLanes(p: RoadProfile) {
  for (let i = 0; i < p.pts.length; i++) {
    p.plo[i] = Math.max(p.plo[i], -edge(p, i, -1));
    p.phi[i] = Math.min(p.phi[i], edge(p, i, 1));
    if (p.plo[i] > p.phi[i]) p.plo[i] = p.phi[i] = 0;
    if (!driveable(p, i)) p.hasPinch = true;
    if (p.phi[i] - p.plo[i] < 2.3 * (p.lanes || (p.oneway ? 1 : 2))) p.np[i] = 1;
  }
}
