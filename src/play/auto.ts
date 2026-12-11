// Roam mode: Badem goes about the city by herself. Five needs rise slowly (hunger, play, affection, sleep,
// curiosity); the strongest picks something near to do. She drives the same input as the player, and any
// player move takes the controls back.
import * as THREE from "three";
import type { Game } from "../game/game";
import type { People } from "../life/people";
import type { CityIndex } from "../world/data";
import type { RoadProfile } from "../world/ground";
import type { Toys } from "./toys";
import { t } from "../ui/i18n";
import { icon } from "../ui/icons";

type Key = Parameters<typeof t>[0];
type Need = "hunger" | "play" | "love" | "sleep" | "curious";
type Step =
  | { k: "go"; to: () => THREE.Vector3 | null; near: number; run: boolean; say: string; then: () => void; t: number; best: number }
  | { k: "wait"; t: number; say: string; then: () => void; until?: () => boolean }
  | { k: "idle"; t: number };

/** how fast each need grows (per second) */
const RATE: Record<Need, number> = { hunger: 1 / 150, play: 1 / 80, love: 1 / 100, sleep: 1 / 260, curious: 1 / 55 };

export class AutoPilot {
  on = false;
  private need: Record<Need, number> = { hunger: 0.3, play: 0.6, love: 0.5, sleep: 0.1, curious: 0.7 };
  private step: Step = { k: "idle", t: 0 };
  private move = new THREE.Vector2();
  private last = new THREE.Vector3();
  private progressT = 0;
  private avoid = 0;
  private avoidHold = 0;
  private fails = 0;
  private line: HTMLElement;
  private moment: HTMLButtonElement;
  private momentT = 0;
  private momentCool = 0;
  private wasPetted = false;
  private wasSleeping = false;
  private footways: THREE.Vector3[] = [];
  private shown = "";
  onChange: () => void = () => {};

  constructor(private game: Game, private people: People, private toys: Toys, private idx: CityIndex, profiles: RoadProfile[], private snap: () => void) {
    for (const p of profiles) if (p.c === 3) for (let i = 0; i < p.pts.length; i += 3) this.footways.push(new THREE.Vector3(p.pts[i][0], p.ys[i], p.pts[i][1]));
    this.line = document.createElement("div");
    this.line.className = "roamline";
    this.line.hidden = true;
    this.moment = document.createElement("button");
    this.moment.className = "moment";
    this.moment.type = "button";
    this.moment.hidden = true;
    this.moment.addEventListener("click", (e) => { e.stopPropagation(); this.snap(); this.moment.hidden = true; this.momentT = 0; });
    document.body.append(this.line, this.moment);
    game.input.onTakeover = () => this.set(false);
  }

  toggle() { this.set(!this.on); }

  /** She was moved somewhere else: forget the old plan and look around anew. */
  replan() { if (this.on) { this.step = { k: "idle", t: 0.8 }; this.fails = 0; } }

  set(on: boolean) {
    const g = this.game;
    if (on && !g.active) return;
    if (on === this.on) return;
    this.on = on;
    if (on) {
      if (g.seat) g.input.press("hop"); // (off whatever she rides first)
      this.step = { k: "idle", t: 0.6 };
      g.input.auto = { move: this.move.set(0, 0), sprint: false, jump: false };
    } else {
      g.input.auto = null;
      this.line.hidden = true;
      this.moment.hidden = true;
    }
    this.onChange();
  }

  private say(key: string) {
    if (key === this.shown) return;
    this.shown = key;
    this.line.textContent = `Badem ${t(key as Key)}`;
    this.line.hidden = false;
  }

  update(dt: number) {
    const g = this.game;
    if (this.on && !g.active) this.set(false);
    for (const n of Object.keys(RATE) as Need[]) this.need[n] = Math.min(1, this.need[n] + RATE[n] * dt);
    this.momentCool -= dt;
    if (this.momentT > 0 && (this.momentT -= dt) <= 0) this.moment.hidden = true;
    if (!this.on) return;
    if (g.paused) { this.halt(); return; }       // (photo mode: she stays put)
    // moments worth a photo: someone stroking her, her falling asleep
    if (g.petted && !this.wasPetted) this.offer("mPetted");
    if (g.mode === "sleep" && !this.wasSleeping) this.offer("mNap");
    this.wasPetted = g.petted; this.wasSleeping = g.mode === "sleep";
    // napping: the view drifts slowly round her
    if (g.mode === "sleep") g.cam.yaw += dt * 0.1;

    const s = this.step;
    if (s.k === "idle") { this.halt(); if ((s.t -= dt) <= 0) this.choose(); return; }
    if (s.k === "wait") {
      this.halt();
      this.say(s.say);
      if ((s.t -= dt) <= 0 || s.until?.()) s.then();
      return;
    }
    // going somewhere
    const to = s.to();
    if (!to) { this.rest(1); return; }
    this.say(s.say);
    const me = g.position;
    const dx = to.x - me.x, dz = to.z - me.z, d = Math.hypot(dx, dz);
    if (d < s.near) { this.halt(); this.fails = 0; s.then(); return; }
    if ((s.t -= dt) <= 0) { this.fail(); return; }                  // too long: something else
    // no nearer for a few seconds (stuck behind something, or going round and round): give up on it
    if (d < s.best - 1) { s.best = d; this.progressT = 0; this.fails = 0; }
    else if ((this.progressT += dt) > 4) { this.fail(); return; }
    this.steer(dx / d, dz / d, d, s.run);
  }

  /** Heads for (dx, dz), around what stands in the way, by the camera-relative move the game reads. */
  private steer(dx: number, dz: number, d: number, run: boolean) {
    const g = this.game, phys = g.phys;
    let ang = Math.atan2(dx, dz);
    if (phys) {
      // (tested above kerb height: a kerb or a footway's edge is no obstacle to a cat)
      const me = g.position.clone().add(new THREE.Vector3(0, 0.42, 0));
      const free = (a: number) => phys.sweep(me, new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), 1.1, 0.14) > 0.9;
      this.avoidHold -= 1 / 60;
      if (this.avoidHold > 0) { /* keep going round the way she chose */ }
      else if (!free(ang + this.avoid)) {
        // the nearest way round (keeping to the side it already chose, so it does not dither)
        let found = false;
        for (const k of [0.4, 0.8, 1.2, 1.6, 2.1]) {
          for (const sgn of this.avoid >= 0 ? [1, -1] : [-1, 1]) {
            if (free(ang + sgn * k)) { this.avoid = sgn * k; this.avoidHold = 0.5; found = true; break; }
          }
          if (found) break;
        }
        if (!found) this.avoid = Math.PI * 0.7;
      } else this.avoid *= 0.9;
      ang += this.avoid;
    }
    const wx = Math.sin(ang), wz = Math.cos(ang);
    const [fx, fz] = g.cam.forward;
    const rx = -fz, rz = fx;
    const pace = d < 2.5 ? 0.55 : 1; // (slowing as she gets there)
    this.move.set((wx * rx + wz * rz) * pace, (wx * fx + wz * fz) * pace);
    g.input.auto = { move: this.move, sprint: run && d > 8, jump: false };
  }

  private halt() {
    this.move.set(0, 0);
    if (this.game.input.auto) { this.game.input.auto.move = this.move; this.game.input.auto.sprint = false; }
  }

  private rest(t: number) { this.step = { k: "idle", t }; this.avoid = 0; }

  /** Could not get there. Several times in a row: she is shut in somewhere, so off to the nearest footway. */
  private fail() {
    if (++this.fails >= 4) {
      this.fails = 0;
      const me = this.game.position, phys = this.game.phys;
      // (the nearest footway, preferring one on her level)
      const way = this.footways.reduce((b, f) => (f.distanceTo(me) > 3 && f.distanceTo(me) < (b ? b.distanceTo(me) : 1e9) ? f : b), undefined as THREE.Vector3 | undefined);
      const spot = way && phys?.openSpot(way, () => false, 8);
      if (spot) phys!.teleport(spot.add(new THREE.Vector3(0, 0.45, 0)));
    }
    this.rest(1);
  }

  private go(to: () => THREE.Vector3 | null, near: number, run: boolean, say: string, then: () => void) {
    const p = to();
    const d = p ? p.distanceTo(this.game.position) : 0;
    this.last.copy(this.game.position); this.progressT = 0; this.avoid = 0;
    this.step = { k: "go", to, near, run, say, then, t: d / (run ? 4 : 1.3) + 10, best: d };
  }

  private wait(t: number, say: string, then: () => void, until?: () => boolean) { this.step = { k: "wait", t, say, then, until }; }

  private act(a: "sit" | "lie" | "meow" | "grab" | "swat") { this.game.input.press(a); }

  private offer(key: string) {
    if (this.momentCool > 0) return;
    this.momentCool = 40;
    this.moment.innerHTML = `${icon("camera")}<span>${t(key as Key)}</span>`;
    this.moment.hidden = false;
    this.momentT = 6;
  }

  /** Picks the next thing to do: the strongest need that has something for it near. */
  private choose() {
    const g = this.game, me = g.position;
    if (g.mode !== "move") { // (getting up first)
      this.act(g.mode === "sit" ? "sit" : "lie");
    }
    // (whatever is still in her mouth from a carry cut short goes down first)
    if (this.toys.holding) { this.act("grab"); this.rest(0.6); return; }
    const needs = (Object.keys(this.need) as Need[]).sort((a, b) => this.need[b] - this.need[a]);
    for (const n of needs) if (this.need[n] > 0.25 && this.plan(n, me)) return;
    this.plan("curious", me) || this.rest(2);
  }

  private plan(n: Need, me: THREE.Vector3): boolean {
    const g = this.game;
    const nearest = <T extends { pos: THREE.Vector3 }>(xs: T[]) => xs.sort((a, b) => a.pos.distanceTo(me) - b.pos.distanceTo(me))[0];
    switch (n) {
      case "hunger": {
        const food = nearest(this.toys.near(me, 60).filter((x) => x.food));
        if (food) {
          this.go(() => food.pos, 0.38, true, "aHungry", () => {
            this.act("grab");
            this.wait(3.6, "aEat", () => { this.need.hunger = 0; this.rest(1); });
          });
          return true;
        }
        const cart = this.people.carts.filter((c) => c.distanceTo(me) < 70 && Math.abs(c.y - me.y) < 2.5).sort((a, b) => a.distanceTo(me) - b.distanceTo(me))[0];
        if (cart) {
          this.go(() => cart, 2.4, true, "aHungry", () => {
            this.act("sit");
            // the seller tosses her a piece; she eats it
            this.wait(9, "aBeg", () => { this.need.hunger = Math.max(0, this.need.hunger - 0.6); this.rest(1); }, () => g.mode === "eat");
          });
          return true;
        }
        return false;
      }
      case "play": {
        const toys = this.toys.near(me, 50).filter((x) => !x.food && x.kind !== "box");
        const toy = nearest(toys);
        const box = nearest(this.toys.near(me, 40).filter((x) => x.kind === "box"));
        if (box && (!toy || Math.random() < 0.25)) { // if it fits, she sits
          this.go(() => box.pos, 0.6, false, "aBox", () => { this.act("sit"); this.wait(8 + Math.random() * 6, "aInBox", () => { this.need.play = 0; this.rest(1); }); });
          return true;
        }
        if (!toy) return false;
        this.go(() => toy.pos, 0.4, true, "aPlay", () => {
          if (toy.kind === "ball" || Math.random() < 0.35) {
            // bat it about: a swat, run after it, another
            let n = 2 + Math.floor(Math.random() * 3);
            const again = () => {
              this.act("swat");
              if (--n <= 0) { this.wait(1, "aPlay", () => { this.need.play = Math.max(0, this.need.play - 0.7); this.rest(1); }); return; }
              this.wait(1.2, "aPlay", () => this.go(() => toy.pos, 0.42, true, "aChase", again));
            };
            again();
          } else {
            // carry it off somewhere and drop it
            this.act("grab");
            const a = Math.random() * Math.PI * 2, far = 6 + Math.random() * 10;
            const there = this.game.position.clone().add(new THREE.Vector3(Math.sin(a) * far, 0, Math.cos(a) * far));
            this.wait(0.4, "aPlay", () => this.go(() => there, 0.8, Math.random() < 0.5, "aCarry", () => {
              this.act("grab");
              this.wait(1.5, "aPlay", () => { this.need.play = Math.max(0, this.need.play - 0.8); this.rest(1); });
            }));
          }
        });
        return true;
      }
      case "love": {
        const ws = this.people.walkersNear(me, 45).filter((w) => Math.abs(w.y - me.y) < 2.5);
        if (!ws.length) return false;
        // someone walking near: go and sit in their way (they stop and stroke her), meow if nobody comes
        ws.sort((a, b) => a.distanceTo(me) - b.distanceTo(me));
        const who = ws[0];
        this.go(() => who, 1.6, false, "aLove", () => {
          this.act("sit");
          this.wait(4, "aWaitPet", () => {
            if (g.petted) this.wait(8, "aPetted", () => { this.need.love = 0; this.rest(1); }, () => !g.petted);
            else { this.act("meow"); this.wait(5, "aWaitPet", () => { this.need.love = Math.max(0, this.need.love - (g.petted ? 1 : 0.3)); this.rest(1); }, () => g.petted); }
          }, () => g.petted);
        });
        return true;
      }
      case "sleep": {
        // a quiet place: a park if one is near, else where she is
        const parks = (this.idx.soundZones ?? []).filter((z) => z.k === "park").map((z) => new THREE.Vector3(z.x, me.y, z.z)).filter((p) => p.distanceTo(me) < 160);
        const nap = () => {
          this.act("lie");
          this.wait(18 + Math.random() * 18, "aSleep", () => { this.need.sleep = 0; this.act("lie"); this.rest(2); });
        };
        const park = parks.sort((a, b) => a.distanceTo(me) - b.distanceTo(me))[0];
        if (park && park.distanceTo(me) > 15) {
          const spot = this.footways.filter((f) => f.distanceTo(park) < 60 && Math.abs(f.y - me.y) < 6).sort(() => Math.random() - 0.5)[0] ?? park;
          this.go(() => spot, 1.2, false, "aNapSpot", nap);
        } else { this.wait(0.5, "aNapSpot", nap); }
        return true;
      }
      case "curious": {
        // off to look round: a footway some way off, now and then a sight
        const sights = this.idx.hotspots.filter((h) => h.at && !h.calm).map((h) => new THREE.Vector3(h.pos[0], me.y, h.pos[1])).filter((p) => p.distanceTo(me) < 250 && p.distanceTo(me) > 30);
        let to: THREE.Vector3 | undefined;
        if (sights.length && Math.random() < 0.3) to = sights[Math.floor(Math.random() * sights.length)];
        else {
          const cand = this.footways.filter((f) => { const d = f.distanceTo(me); return d > 20 && d < 70 && Math.abs(f.y - me.y) < 2.5; });
          to = cand[Math.floor(Math.random() * cand.length)];
        }
        if (!to) return false;
        const dest = to;
        this.go(() => dest, 2, Math.random() < 0.3, "aExplore", () => {
          if (Math.random() < 0.5) this.act("meow");
          else this.act("sit");
          this.wait(3 + Math.random() * 3, "aLook", () => { this.need.curious = 0; if (g.mode !== "move") this.act(g.mode === "sit" ? "sit" : "lie"); this.rest(1); });
        });
        return true;
      }
    }
  }
}
