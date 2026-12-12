// Keyboard and touch input for Badem. Touch: a joystick on the left (push far to run),
// action buttons on the right. One-shot actions are queued and consumed by the player.
import * as THREE from "three";
import { t } from "../ui/i18n";
import { icon } from "../ui/icons";

export type Action = "sit" | "lie" | "meow" | "exit" | "grab" | "swat" | "ride" | "hop";

/** A thing she can do right now (near a toy, on a scooter…): its key, the action, what it says. */
export interface Context { key: string; action: Action; label: string }

export class Input {
  readonly move = new THREE.Vector2(); // x right, y forward
  sprint = false;
  jump = false;
  private actions = new Set<Action>();
  private keys = new Set<string>();
  private stick = new THREE.Vector2();
  private ui: HTMLElement;
  private onKey = (e: KeyboardEvent) => this.key(e, e.type === "keydown");
  private onBlur = () => { this.keys.clear(); this.userJump = false; };
  /** what the player presses for jumping (jump itself is that, or the autopilot's) */
  private userJump = false;
  /** the autopilot's input while she roams on her own (null: the player's) */
  auto: { move: THREE.Vector2; sprint: boolean; jump: boolean } | null = null;
  /** the player took the controls back while she roamed */
  onTakeover: () => void = () => {};
  private ctxEl: HTMLElement;
  private ctxKey = "";

  constructor() {
    this.ui = document.createElement("div");
    this.ui.id = "touch";
    this.ui.innerHTML = `<div class="top"><button class="ib" data-a="exit" type="button">${icon("arrow-left")}</button></div>
      <div class="pill hint quiet tip" hidden>${icon("walk")}<span></span></div>
      <div class="stick"><i></i></div><div class="btns">
      <button data-a="sit" type="button">${icon("armchair")}</button><button data-a="lie" type="button">${icon("zzz")}</button>
      <button data-a="meow" type="button">${icon("message-circle")}</button><button data-a="photo" type="button">${icon("camera")}</button>
      <button data-a="jump" class="big" type="button">${icon("arrow-big-up")}<span></span></button></div>`;
    const knob = this.ui.querySelector(".stick i") as HTMLElement;
    const pad = this.ui.querySelector(".stick") as HTMLElement;
    let id: number | null = null;
    const set = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect();
      const v = new THREE.Vector2(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)).divideScalar(r.width / 2);
      if (v.length() > 1) v.normalize();
      this.stick.set(v.x, -v.y);
      knob.style.transform = `translate(${v.x * 34}px, ${v.y * 34}px)`;
    };
    pad.addEventListener("pointerdown", (e) => { id = e.pointerId; pad.setPointerCapture(id); set(e); e.stopPropagation(); this.endTip(); });
    pad.addEventListener("pointermove", (e) => { if (e.pointerId === id) set(e); });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = null; this.stick.set(0, 0); knob.style.transform = ""; };
    pad.addEventListener("pointerup", end);
    pad.addEventListener("pointercancel", end);
    for (const b of this.ui.querySelectorAll<HTMLButtonElement>("button")) {
      const a = b.dataset.a!;
      // back to the map on the finger's lift, as a button does: on its touch, the badge that slides into its
      // place as the controls go would take the tap and leave the city
      if (a === "exit") { b.addEventListener("click", () => this.actions.add("exit")); continue; }
      b.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        if (a === "jump") this.userJump = true;
        else if (a === "photo") this.onPhoto();
        else this.actions.add(a as Action);
      });
      b.addEventListener("pointerup", () => { if (a === "jump") this.userJump = false; });
      b.addEventListener("pointerleave", () => { if (a === "jump") this.userJump = false; });
    }
    // what she can do here and now: key pills on a keyboard, buttons to tap on a phone
    this.ctxEl = document.createElement("div");
    this.ctxEl.id = "ctx";
    this.ctxEl.addEventListener("pointerdown", (e) => {
      const b = (e.target as HTMLElement).closest("button");
      if (!b) return;
      e.stopPropagation(); e.preventDefault();
      this.actions.add(b.dataset.a as Action);
    });
    this.label();
  }

  /** Shows what she can do now (an empty list hides it). */
  setContext(list: Context[]) {
    const key = list.map((c) => c.key + c.label).join("|");
    if (key === this.ctxKey) return;
    this.ctxKey = key;
    this.ctxEl.innerHTML = list.map((c) => `<button type="button" data-a="${c.action}"><kbd>${c.key}</kbd>${c.label}</button>`).join("");
  }

  onPhoto: () => void = () => {};

  label() {
    const names: Record<string, string> = { jump: t("jump"), sit: t("sit"), lie: t("lie"), meow: t("meowBtn"), exit: t("exit"), photo: t("photo") };
    for (const b of this.ui.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-label", names[b.dataset.a!]);
    (this.ui.querySelector(".big span") as HTMLElement).textContent = t("jump");
    (this.ui.querySelector(".tip span") as HTMLElement).textContent = t("walkTip");
  }

  /** How to walk, taught once on a phone: until the stick is first used, or for a while after she lands. */
  private tipTimer = 0;
  private endTip() {
    const tip = this.ui.querySelector(".tip") as HTMLElement;
    clearTimeout(this.tipTimer);
    if (tip.hidden) return;
    localStorage.setItem("walkSeen", "1");
    tip.classList.add("fading");
    setTimeout(() => { tip.hidden = true; tip.classList.remove("fading"); }, 180);
  }

  attach() {
    document.body.append(this.ui, this.ctxEl);
    if (!localStorage.getItem("walkSeen") && matchMedia("(pointer: coarse)").matches) {
      (this.ui.querySelector(".tip") as HTMLElement).hidden = false;
      this.tipTimer = window.setTimeout(() => this.endTip(), 10000);
    }
    addEventListener("keydown", this.onKey);
    addEventListener("keyup", this.onKey);
    addEventListener("blur", this.onBlur);
  }

  detach() {
    this.ui.remove();
    this.ctxEl.remove();
    this.setContext([]);
    removeEventListener("keydown", this.onKey);
    removeEventListener("keyup", this.onKey);
    removeEventListener("blur", this.onBlur);
    this.onBlur();
    this.actions.clear();
  }

  private key(e: KeyboardEvent, down: boolean) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "SELECT" || tag === "INPUT") return;
    const k = e.key.toLowerCase();
    if (down) this.keys.add(k); else this.keys.delete(k);
    if (k === " ") { this.userJump = down; e.preventDefault(); }
    if (down && !e.repeat) {
      if (k === "q") this.actions.add("sit");
      if (k === "e") this.actions.add("lie");
      if (k === "m") this.actions.add("meow");
      if (k === "z") this.actions.add("grab");
      if (k === "f") this.actions.add("swat");
      if (k === "c") this.actions.add("ride");
      if (k === "escape") this.actions.add("exit");
    }
  }

  /** Call once per frame before reading. */
  poll() {
    const k = this.keys;
    const f = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
    const r = (k.has("d") || k.has("arrowright") ? 1 : 0) - (k.has("a") || k.has("arrowleft") ? 1 : 0);
    this.move.set(r, f);
    if (this.move.lengthSq() > 1) this.move.normalize();
    if (this.stick.lengthSq() > 0.01) this.move.copy(this.stick);
    this.sprint = k.has("shift") || this.stick.length() > 0.92;
    this.jump = this.userJump;
    if (this.auto) {
      // she is roaming: any move or jump of the player's own takes the controls back
      if (this.move.lengthSq() > 0.01 || this.userJump) { this.auto = null; this.onTakeover(); }
      else { this.move.copy(this.auto.move); this.sprint = this.auto.sprint; this.jump = this.auto.jump; }
    }
  }

  /** Presses an action, as a key or a button would (the autopilot). */
  press(a: Action) { this.actions.add(a); }

  /** Whether an action is waiting (without taking it). */
  has(a: Action): boolean { return this.actions.has(a); }

  take(a: Action): boolean {
    const had = this.actions.has(a);
    this.actions.delete(a);
    return had;
  }
}
