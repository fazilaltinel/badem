// Quality tiers. "auto" starts from the device class and steps down while frames are slow.
export type TierName = "lowest" | "low" | "medium" | "high" | "ultra";
export interface Tier {
  name: TierName;
  pixelRatio: number;
  touchPixelRatio: number; // phones: a small, dense screen (no multisampling there: the density smooths edges)
  shadows: 0 | 1024 | 2048 | 4096;
  rFull: number;  // metres from the camera: full detail
  rLite: number;  //                         lite detail
  fogFar: number;
  budgetMs: number; // tile building per frame
}

export const TIERS: Tier[] = [
  { name: "lowest", pixelRatio: 0.75, touchPixelRatio: 1.25, shadows: 0, rFull: 0, rLite: 260, fogFar: 4500, budgetMs: 3 },
  { name: "low", pixelRatio: 1, touchPixelRatio: 2, shadows: 0, rFull: 160, rLite: 450, fogFar: 6500, budgetMs: 4 },
  { name: "medium", pixelRatio: 1.25, touchPixelRatio: 2.5, shadows: 1024, rFull: 280, rLite: 750, fogFar: 9000, budgetMs: 5 },
  { name: "high", pixelRatio: 1.75, touchPixelRatio: 3, shadows: 2048, rFull: 420, rLite: 1100, fogFar: 12000, budgetMs: 6 },
  { name: "ultra", pixelRatio: 2, touchPixelRatio: 3, shadows: 4096, rFull: 650, rLite: 1600, fogFar: 15000, budgetMs: 8 },
];

const KEY = "quality";
export const isTouch = matchMedia("(pointer: coarse)").matches;

export class Quality {
  choice: TierName | "auto" = (localStorage.getItem(KEY) as TierName | "auto") || "auto";
  tier: Tier;
  private listeners: ((t: Tier) => void)[] = [];
  private frames = 0;
  private elapsed = 0;
  private slowStreak = 0;
  private fastStreak = 0;
  /** how many smooth seconds it takes to step back up (doubles each time a step up proves too much) */
  private upAfter = 8;
  private lastUp = 0;
  private settleUntil = 0;

  constructor() {
    this.tier = this.choice === "auto" ? this.byName(isTouch ? "low" : "high") : this.byName(this.choice);
  }

  byName(n: TierName) { return TIERS.find((t) => t.name === n)!; }
  onChange(f: (t: Tier) => void) { this.listeners.push(f); }

  set(choice: TierName | "auto") {
    this.choice = choice;
    localStorage.setItem(KEY, choice);
    this.apply(choice === "auto" ? this.byName(isTouch ? "low" : "high") : this.byName(choice));
  }

  private apply(t: Tier) {
    this.tier = t;
    this.settleUntil = performance.now() + 4000;
    this.listeners.forEach((f) => f(t));
  }

  private last = 0;

  /** Call every frame (after loading). Auto mode steps down after ~3 slow seconds.
   *  Uses wall-clock time: the game loop caps its own frame delta, which would hide very slow frames. */
  sample() {
    const now = performance.now();
    const dt = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    // frames longer than 250 ms mean a hidden or throttled tab, not a slow GPU: don't count them
    if (this.choice !== "auto" || now < this.settleUntil || document.hidden || dt > 0.25) { this.frames = 0; this.elapsed = 0; return; }
    this.frames++;
    this.elapsed += dt;
    if (this.elapsed < 1) return;
    const fps = this.frames / this.elapsed;
    this.frames = 0;
    this.elapsed = 0;
    this.slowStreak = fps < 40 ? this.slowStreak + 1 : 0;
    this.fastStreak = fps > 55 ? this.fastStreak + 1 : 0;
    const i = TIERS.indexOf(this.tier), top = TIERS.indexOf(this.byName(isTouch ? "low" : "high"));
    if (this.slowStreak >= 3 && i > 0) {
      this.slowStreak = this.fastStreak = 0;
      // (slow again soon after stepping up: wait longer before the next try)
      if (now - this.lastUp < 20000) this.upAfter = Math.min(this.upAfter * 2, 120);
      this.apply(TIERS[i - 1]);
    } else if (this.fastStreak >= this.upAfter && i < top) {
      // a slow moment (a turn of the camera over the whole city) is not the device: back up once it is smooth
      this.slowStreak = this.fastStreak = 0;
      this.lastUp = now;
      this.apply(TIERS[i + 1]);
    }
  }
}
