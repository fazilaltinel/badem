// Petting: when Badem sits, lies down or meows right by someone on the pavement, they come over, crouch and
// stroke her for a few seconds (src/life/people.ts does the people). She purrs, little hearts rise, and the
// one stroking her says something now and then (a speech bubble, in the game's language).
import * as THREE from "three";
import type { Game } from "../game/game";
import type { People } from "../life/people";
import { getLang } from "../ui/i18n";
import { discover } from "./discoveries";

const SAY = {
  tr: ["Ay, ne tatlı!", "Gel pisi pisi", "Kim bu güzel kedi?", "Aferin sana", "Ne yumuşak tüylerin var"],
  en: ["Aww, so sweet!", "Here, kitty kitty", "Who's a lovely cat?", "Good girl", "So soft!"],
};

function heartGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.15, -0.35, -0.5, -0.1, -0.5, 0.2);
  s.bezierCurveTo(-0.5, 0.45, -0.25, 0.55, 0, 0.32);
  s.bezierCurveTo(0.25, 0.55, 0.5, 0.45, 0.5, 0.2);
  s.bezierCurveTo(0.5, -0.1, 0.15, -0.35, 0, -0.5);
  return new THREE.ShapeGeometry(s, 6).scale(0.09, 0.09, 0.09);
}

export class Petting {
  readonly group = new THREE.Group();
  private ask = 0;
  private lastMode = "move";
  private heartT = 0;
  private hearts: { mesh: THREE.Mesh; life: number; vx: number }[] = [];
  private heartGeo = heartGeometry();
  private heartMat = new THREE.MeshBasicMaterial({ color: "#c2412d", side: THREE.DoubleSide, transparent: true });
  private bubble: HTMLElement;
  private bubbleT = 0;
  private lastSay = -99;
  private was = false;
  private time = 0;

  constructor(private game: Game, private people: People, private quiet: (x: number, z: number) => boolean) {
    this.bubble = document.createElement("div");
    this.bubble.className = "say";
    this.bubble.hidden = true;
    document.body.append(this.bubble);
  }

  /** She meowed: a moment later (so a sit-then-meow is one request), someone near may come. */
  meowed() { this.ask = 0.35; }

  update(dt: number, camera: THREE.Camera) {
    const g = this.game;
    this.time += dt;
    // sitting or lying down asks too
    if (g.active && g.mode !== this.lastMode && (g.mode === "sit" || g.mode === "loaf")) this.ask = 0.35;
    this.lastMode = g.mode;
    if (this.ask > 0 && (this.ask -= dt) <= 0 && g.active && !g.seat && !g.swimming && g.grounded) {
      const p = g.position;
      if (!this.quiet(p.x, p.z)) this.people.pet(p.x, p.y, p.z, g.heading);
    }
    this.people.catPose = g.mode === "sit" ? "sit" : g.mode === "loaf" || g.mode === "sleep" ? "lie" : "stand";
    const hands = this.people.petters.filter((a) => a.stroking);
    g.petted = hands.length > 0;
    if (hands.length) {
      if (!this.was) {
        this.was = true;
        discover("petted");
        // a word from the one stroking her (not every time)
        if (this.time - this.lastSay > 16) {
          this.lastSay = this.time;
          const lines = SAY[getLang() === "tr" ? "tr" : "en"];
          this.bubble.textContent = lines[Math.floor(Math.random() * lines.length)];
          this.bubble.hidden = false;
          this.bubbleT = 2.6;
        }
      }
      // little hearts rising from her
      if ((this.heartT -= dt) <= 0) {
        this.heartT = 0.6 + Math.random() * 0.5;
        const m = new THREE.Mesh(this.heartGeo, this.heartMat.clone());
        m.position.copy(g.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.5, (Math.random() - 0.5) * 0.2));
        this.group.add(m);
        this.hearts.push({ mesh: m, life: 1.4, vx: (Math.random() - 0.5) * 0.15 });
      }
    } else this.was = false;
    for (const h of [...this.hearts]) {
      h.life -= dt;
      h.mesh.position.y += dt * 0.45;
      h.mesh.position.x += h.vx * dt;
      h.mesh.quaternion.copy(camera.quaternion); // facing the camera
      (h.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, h.life / 0.5);
      if (h.life <= 0) { this.group.remove(h.mesh); (h.mesh.material as THREE.Material).dispose(); this.hearts.splice(this.hearts.indexOf(h), 1); }
    }
    // the speech bubble over the head of whoever is stroking her
    if (this.bubbleT > 0) {
      this.bubbleT -= dt;
      const who = this.people.petters[0];
      if (!who || this.bubbleT <= 0 || !g.active) { this.bubble.hidden = true; this.bubbleT = 0; }
      else {
        const v = who.head.clone().add(new THREE.Vector3(0, 0.45, 0)).project(camera);
        if (v.z > 1) this.bubble.hidden = true;
        else {
          this.bubble.hidden = false;
          this.bubble.style.left = `${((v.x + 1) / 2) * innerWidth}px`;
          this.bubble.style.top = `${((1 - v.y) / 2) * innerHeight}px`;
        }
      }
    }
  }
}
