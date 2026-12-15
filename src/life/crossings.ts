// A walker waits on the pavement, claims the marked crossing in a gap,
// then releases each stretch behind them as they reach the other kerb.
import { Vector3 } from "three";
import { STRIDE, type Figures } from "./figures";
import { Path, rnd } from "./path";
import { Body, RoadSpace } from "./roadSpace";
import type { WalkSpace } from "./walks";

interface Crossing {
  line: number[];
  path: Path; strips: Body[]; s: number; dir: number; wait: number;
  phase: number; looking: number; pace: number; yaw: number;
}

export class Crossings {
  private paths: Crossing[] = [];
  private p = new Vector3();
  private d = new Vector3();
  private random = rnd(859);

  constructor(lines: number[][], private traffic: RoadSpace, walks: WalkSpace, height: (x: number, z: number) => number,
    occupied?: (x: number, z: number, r: number) => boolean) {
    for (const line of lines) {
      const pts: Vector3[] = [];
      for (let i = 0; i < line.length; i += 2) {
        const x = line[i] / 10, z = line[i + 1] / 10;
        pts.push(new Vector3(x, height(x, z), z));
      }
      const last = pts.length - 1;
      const kerb = (p: Vector3, q: Vector3) => {
        this.d.subVectors(p, q).normalize();
        for (let i = 0; i <= 8; i++) {
          if (walks.clear(p.x, p.y, p.z, false, true) && !occupied?.(p.x, p.z, 0.45)) return true;
          p.addScaledVector(this.d, 0.45);
          p.y = height(p.x, p.z);
        }
        return false;
      };
      if (last < 1 || !kerb(pts[0], pts[1]) || !kerb(pts[last], pts[last - 1])) continue;
      const path = new Path(pts);
      if (path.length < 5 || path.length > 30) continue;
      const strips: Body[] = [];
      let valid = true, road = false;
      for (let s = 0; s < path.length; s += 0.6) {
        const p = path.sample(s, this.p, this.d);
        if (!walks.clearOfWalls(p.x, p.y, p.z, true) || Math.abs(this.d.y) > 0.32) {
          valid = false; break;
        }
        if (!walks.clear(p.x, p.y, p.z)) road = true;
        else if (occupied?.(p.x, p.z, 0.3)) { valid = false; break; }
      }
      if (!valid || !road) continue;
      const n = Math.ceil(path.length / 2);
      for (let i = 0; i < n; i++) {
        const b = new Body("walker", 0.48, path.length / (2 * n) + 0.26);
        path.sample((i + 0.5) * path.length / n, this.p, this.d);
        b.x = this.p.x; b.y = this.p.y; b.z = this.p.z;
        b.dx = this.d.x; b.dz = this.d.z; b.priority = 3;
        strips.push(b);
      }
      this.paths.push({ line, path, strips, s: 0, dir: 1, wait: 1 + this.random() * 13, phase: 0,
        looking: 0, pace: 1.1 + this.random() * 0.4, yaw: 0 });
    }
  }

  update(dt: number, camera: Vector3, cat: Vector3 | null, figures: Pick<Figures, "draw">) {
    this.paths.forEach((w, i) => {
      const { path, strips } = w;
      if (camera.distanceToSquared(path.pts[0]) > 145 ** 2) {
        if (w.wait <= 0) {
          for (const b of strips) this.traffic.remove(b);
          w.s = 0; w.dir = 1; w.wait = 4;
        }
        return;
      }
      if (w.wait > 0 && (w.wait -= dt) <= 0) {
        const signals = this.traffic.signals;
        if (signals && !signals.canWalk(w.line,path.length/w.pace)) w.wait = 0.35;
        else if (strips.some(b => !this.traffic.free(b, b.x, b.y, b.z, Math.atan2(b.dx, b.dz), 2))) w.wait = 0.6;
        else for (const b of strips) this.traffic.place(b, b.x, b.y, b.z, Math.atan2(b.dx, b.dz));
      }
      const step = dt * w.pace;
      const s = Math.min(path.length, Math.max(0, w.s + w.dir * step));
      const walking = w.wait <= 0 && (!cat || path.sample(s, this.p).distanceToSquared(cat) > 0.65 ** 2);
      if (walking) {
        w.s = s;
        w.phase += step * STRIDE;
        const done = s === 0 || s === path.length;
        for (let j = 0; j < strips.length; j++) {
          const b = strips[j], at = (j + 0.5) * path.length / strips.length;
          if (Number.isFinite(b.cell) && (done || (s - at) * w.dir > b.length + 0.4)) this.traffic.remove(b);
        }
        if (done) { w.dir *= -1; w.wait = 12 + 18 * this.random(); }
      }
      const p = path.sample(w.s, this.p, this.d);
      const yaw = Math.atan2(this.d.x * w.dir, this.d.z * w.dir);
      w.yaw += Math.atan2(Math.sin(yaw - w.yaw), Math.cos(yaw - w.yaw)) * Math.min(1, dt * 6);
      figures.draw(20000 + i, p.x, p.y, p.z, w.yaw, w, walking ? 1 : 0);
    });
  }
}
