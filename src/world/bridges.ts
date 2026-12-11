// The big bridges of the wider city: the Bosphorus suspension bridges (15 Temmuz Şehitler and Fatih
// Sultan Mehmet) with their towers, sagging main cables and hangers, and the Haliç viaduct on piers.
// Positions, deck heights and tower spots come from the pipeline (pipeline/outer.ts).
import * as THREE from "three";
import type { CityIndex } from "./data";
import { Builder, type V3 } from "./geom";

const C = (h: string) => new THREE.Color(h);
const CONCRETE = C("#cfc9bd");

/** A straight beam (cable, leg) from A to B with a square section. */
function beam(b: Builder, A: THREE.Vector3, B2: THREE.Vector3, thick: number, color: THREE.Color) {
  const len = A.distanceTo(B2);
  if (len < 1e-3) return;
  const mid = A.clone().add(B2).multiplyScalar(0.5);
  const g = new THREE.BoxGeometry(thick, thick, len);
  g.applyMatrix4(new THREE.Matrix4().lookAt(A, B2, Math.abs(B2.y - A.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)));
  g.translate(mid.x, mid.y, mid.z);
  b.add(g, new THREE.Matrix4(), color);
  g.dispose();
}
const DECK = C("#8f8c86"), DECK_TOP = C("#5c5a57"), STEEL = C("#d9d6cf"), CABLE = C("#cfcbc2"), PIER = C("#a8a39a");

export function makeBigBridges(idx: CityIndex): THREE.Group {
  const group = new THREE.Group();
  const b = new Builder();
  const hangers: number[] = [];
  for (const br of idx.outer?.bridges ?? []) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < br.p.length; i += 3) pts.push(new THREE.Vector3(br.p[i] / 10, br.p[i + 1] / 10, br.p[i + 2] / 10));
    const n = pts.length, hw = br.hw;
    const side = (i: number) => {
      const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
      const d = new THREE.Vector3(c.x - a.x, 0, c.z - a.z).normalize();
      return new THREE.Vector3(-d.z, 0, d.x);
    };
    const at = (i: number, o: number, dy = 0): V3 => { const s = side(i); return [pts[i].x + s.x * o, pts[i].y + dy, pts[i].z + s.z * o]; };
    for (let i = 1; i < n; i++) {
      const j = i - 1, th = 4;
      b.quad(at(j, -hw), at(j, hw), at(i, hw), at(i, -hw), DECK_TOP);                         // road
      b.quad(at(j, hw, -th), at(j, -hw, -th), at(i, -hw, -th), at(i, hw, -th), DECK);         // underside
      for (const s of [-1, 1]) {
        b.quad(at(j, s * hw, -th), at(i, s * hw, -th), at(i, s * hw, 1.2), at(j, s * hw, 1.2), DECK); // fascia + parapet
        b.quad(at(i, s * hw, -th), at(j, s * hw, -th), at(j, s * hw, 1.2), at(i, s * hw, 1.2), DECK);
      }
    }
    if (br.kind === "girder" || !br.towers) {
      // piers every ~60 m
      const step = Math.max(1, Math.round(60 / pts[0].distanceTo(pts[1])));
      for (let i = step; i < n - 1; i += step) {
        const s = side(i), d = new THREE.Vector3(s.z, 0, -s.x);
        const top = pts[i].y - 4, bottom = -3;
        b.box(pts[i].x, (top + bottom) / 2, pts[i].z, d.x, d.z, 2.2, (top - bottom) / 2, hw * 0.7, PIER);
      }
      continue;
    }
    const [t0, t1] = br.towers;
    const topY = br.towerH;
    const V = (i: number, o: number, y: number) => { const sd = side(i); return new THREE.Vector3(pts[i].x + sd.x * o, y, pts[i].z + sd.z * o); };

    if (br.kind === "hybrid") {
      // Yavuz Sultan Selim: A-shaped concrete towers, stay-cable fans over the outer parts of the main span
      // (and the back spans), suspension cables with hangers across the middle.
      const legAt = (t: number, s: number, y: number) => V(t, s * (hw + 5) * (1 - y / topY) ** 0.9, y); // leg position at a height
      for (const t of [t0, t1]) {
        for (const sgn of [-1, 1]) {
          for (let k = 0; k < 6; k++) { // build each leg from a few tapering pieces
            const y0 = (k / 6) * (topY - 8), y1 = ((k + 1) / 6) * (topY - 8);
            beam(b, legAt(t, sgn, y0), legAt(t, sgn, y1), 7 - k * 0.6, CONCRETE);
          }
        }
        const sd = side(t), d = new THREE.Vector3(sd.z, 0, -sd.x);
        b.box(pts[t].x, pts[t].y - 7, pts[t].z, d.x, d.z, 4, 3, hw + 6, CONCRETE); // cross-beam under the deck
        b.box(pts[t].x, topY - 4, pts[t].z, d.x, d.z, 4, 6, 6, CONCRETE);          // the crown
      }
      const span = t1 - t0;
      const reach = Math.round(span * 0.3);
      for (const t of [t0, t1]) {
        const dir = t === t0 ? 1 : -1;
        for (const sgn of [-1, 1]) {
          for (let k = 1; k <= 14; k++) {
            const anchorY = topY * (0.58 + 0.36 * (k / 14));
            const top = legAt(t, sgn, anchorY);
            for (const way of [dir, -dir]) { // toward mid-span and into the back span
              const i = t + way * Math.round((k / 14) * reach);
              if (i < 1 || i > n - 2) continue;
              const deck = V(i, sgn * (hw - 1), pts[i].y + 1);
              hangers.push(top.x, top.y, top.z, deck.x, deck.y, deck.z);
            }
          }
        }
      }
      // suspension cables over the middle, from just below the tower crowns
      const sagH = (i: number) => { const f = (i - t0) / span; return pts[i].y + 4 + (topY * 0.9 - pts[i].y - 4) * (2 * f - 1) ** 2; };
      for (const sgn of [-1, 1]) {
        let prev: THREE.Vector3 | null = null;
        for (let i = t0; i <= t1; i++) {
          const f = (i - t0) / span;
          const lat = sgn * (hw - 1) * Math.min(1, 0.35 + 1.3 * Math.min(f, 1 - f) * 2);
          const p = V(i, lat, sagH(i));
          if (prev) beam(b, prev, p, 1.1, CABLE);
          prev = p;
          if (f > 0.3 && f < 0.7) hangers.push(p.x, p.y, p.z, p.x, pts[i].y + 1, p.z);
        }
      }
      continue;
    }

    // suspension: towers, main cables, hangers
    for (const t of [t0, t1]) {
      const s = side(t), d = new THREE.Vector3(s.z, 0, -s.x);
      for (const o of [-1, 1]) {
        const x = pts[t].x + s.x * o * (hw + 2), z = pts[t].z + s.z * o * (hw + 2);
        b.box(x, topY / 2 - 2, z, d.x, d.z, 3.2, topY / 2 + 2, 2.6, STEEL);
      }
      for (const y of [pts[t].y - 6, (pts[t].y + topY) / 2, topY - 4]) b.box(pts[t].x, y, pts[t].z, d.x, d.z, 2.4, 2.2, hw + 3, STEEL);
    }
    const sag = (i: number): number => {
      // main span: a parabola from tower top down to just above the deck; side spans: straight to the anchorages
      if (i >= t0 && i <= t1) { const f = (i - t0) / (t1 - t0); return pts[i].y + 3 + (topY - 2 - pts[i].y - 3) * (2 * f - 1) ** 2; }
      if (i < t0) return pts[0].y + 2 + (topY - 2 - pts[0].y - 2) * (i / t0);
      return pts[n - 1].y + 2 + (topY - 2 - pts[n - 1].y - 2) * ((n - 1 - i) / (n - 1 - t1));
    };
    for (const o of [-1, 1]) {
      const off = o * (hw + 2);
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i < n; i++) {
        const p = V(i, off, sag(i));
        if (prev) beam(b, prev, p, 0.9, CABLE);
        prev = p;
        if (i > t0 && i < t1) hangers.push(p.x, pts[i].y + 1, p.z, p.x, p.y, p.z);
      }
    }
  }
  if (!b.empty) {
    const mesh = new THREE.Mesh(b.build(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (hangers.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(hangers, 3));
    group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#d4d0c8", transparent: true, opacity: 0.8 })));
  }
  return group;
}
