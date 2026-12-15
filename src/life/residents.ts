import type { Vector3 } from "three";
import { rand } from "../world/geom";
import type { Furniture } from "../world/furniture";
import type { WalkSpace } from "./walks";
import type { Figures } from "./figures";

interface Resident {
  id: number; x: number; y: number; z: number; yaw: number; seated: boolean;
  phase: number; glance: number; looking: number; foot: number;
}

// Keep a seat's occupant stable across camera cuts. Only query again after moving
// a few metres. The outer margin keeps people in view between queries.
export class Residents {
  private x = Infinity;
  private z = Infinity;
  private time = 0;
  private local: Resident[] = [];
  readonly waiting: Resident[] = [];

  constructor(private furniture: Furniture, private space: Pick<WalkSpace, "clear">,
    private ground?: (x: number, z: number) => number) {}

  private collect(x: number, z: number) {
    this.x = x;
    this.z = z;
    this.local.length = 0;
    this.furniture.nearby(x, z, 55, p => {
      if (p.kind !== "bench" && p.kind !== "shelter" && p.kind !== "stop") return;
      const seed = Math.imul(Math.round(p.x * 10), 65537) + Math.round(p.z * 10);
      if (p.kind === "bench" && rand(seed) > 0.38) return;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
      const add = (u: number, v: number, seated: boolean) => {
        const a = p.x + u*fz + v*fx, b = p.z - u*fx + v*fz;
        const footX = seated ? a + 0.43*fx : a, footZ = seated ? b + 0.43*fz : b;
        if (!this.space.clear(footX, p.y, footZ, false, true)) return false;
        if (p.kind === "stop" && this.furniture.occupied(a, b, 0.33)) return false;
        const floor = this.ground?.(footX, footZ) ?? p.y;
        if (Math.abs(floor - p.y) > 0.12) return false;
        const id = 30000 + Math.floor(rand(seed, seated ? 1 : 2) * 1e7);
        this.local.push({ id, x: a, z: b, y: seated ? p.y : floor, yaw: p.yaw, seated,
          phase: rand(id) * 6.28, glance: 0, looking: 0, foot: seated ? floor - p.y : 0 });
        return true;
      };
      if (p.kind === "bench") add((rand(seed, 3)-0.5)*0.68, 0.025, true);
      else if (p.kind === "shelter") {
        add(-0.44, -0.35, true);
        add(0.8, 0.31, false);
      } else if (!add(-0.7, 0, false)) add(0.7, 0, false);
    });
    this.local.sort((a, b) => (a.x-x)**2 + (a.z-z)**2 - (b.x-x)**2 - (b.z-z)**2);
  }

  update(dt: number, camera: Vector3, cat: Vector3 | null, figures: Pick<Figures, "draw">) {
    this.time += dt;
    if ((this.x-camera.x)**2 + (this.z-camera.z)**2 > 25) this.collect(camera.x, camera.z);
    this.waiting.length = 0;
    let count = 0;
    for (const p of this.local) {
      if ((p.x-camera.x)**2 + (p.z-camera.z)**2 + (p.y-camera.y)**2 > 48**2) continue;
      const watch = cat && cat.distanceToSquared(p) < 3.5**2 && Math.abs(cat.y-p.y) < 1.2;
      const angle = watch ? Math.atan2(cat.x-p.x, cat.z-p.z) - p.yaw : 0;
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
      // Look down at a passing cat or glance up the road for the bus.
      p.looking = watch && Math.abs(turn) < 1.35 ? 1 : 0;
      const target = p.looking ? turn * 0.66 : (p.seated ? 0.24 : 0.76) * Math.sin(this.time*0.8 + p.phase);
      p.glance += (target - p.glance) * Math.min(1, dt*5);
      if (!p.seated) this.waiting.push(p);
      figures.draw(p.id, p.x, p.y, p.z, p.yaw, p, 0);
      if (++count === 16) break;
    }
  }
}
