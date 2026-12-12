// The interface around the city (docs/DESIGN.md): the wordmark top-left, two tools top-right, a hint at the
// bottom until Badem has been dropped once, and sheets that open on demand from the menu (Places,
// Discoveries, Controls, About). Sheets slide in from the right on wide screens and up from the bottom on phones.
import type { Quality, TierName } from "../engine/quality";
import { TIERS } from "../engine/quality";
import { audio } from "../audio/audio";
import type { HotspotData } from "../world/data";
import { discoveryList, foundCount, isFound, onDiscovery } from "../play/discoveries";
import { getLang, onLang, setLang, t } from "./i18n";
import { icon } from "./icons";
import { fillLoaderMark, loaderMarkSvg, markSvg } from "./brand";

export type Mode = "loading" | "explore" | "playing";
type SheetKind = "places" | "menu" | "discoveries" | "controls" | "about" | "dem";

export interface HudHandlers {
  onPlace: (i: number) => void;
  onExitGame: () => void;
  onPhoto: () => void;
  onRoam: () => void;
  onAlbum: () => void;
  onChangeCity: () => void;
}

const h = (html: string) => { const d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild as HTMLElement; };
const touch = matchMedia("(pointer: coarse)").matches;

export class Hud {
  private mode: Mode = "loading";
  private hotspots: HotspotData[] = [];
  private sheet: { kind: SheetKind; el: HTMLElement } | null = null;
  private activePlace = -1;
  private hintTimer = 0;
  /** How to move the map, taught once: in the hint's place until the first drag, or for a while after the city shows; navSeen2, as the gestures changed and are taught again. */
  private navHint = !localStorage.getItem("navSeen2");
  private navTimer = 0;
  private root: HTMLElement;

  constructor(private hd: HudHandlers, private quality: Quality) {
    document.body.classList.toggle("touch", touch);
    this.root = h(`<div id="hud">
      <button class="chip" id="chip" type="button">${markSvg({ seam: true })}<span class="wordmark">Badem</span></button>
      <div class="tools" id="tools">
        <button class="ib roam" id="t-roam" type="button" role="switch" aria-checked="false">${icon("paw")}<span class="lbl"></span><i class="sw"><b></b></i></button>
        <button class="ib" id="t-photo" type="button">${icon("camera")}</button>
        <button class="ib" id="t-menu" type="button">${icon("menu-2")}</button>
      </div>
      <div class="dock" id="dock"></div>
      <div class="keys" id="keys" hidden></div>
    </div>`);
    document.body.append(this.root);
    this.$("#t-photo").addEventListener("click", () => hd.onPhoto());
    this.$("#t-roam").addEventListener("click", (e) => { e.stopPropagation(); hd.onRoam(); });
    // (the wordmark goes home: back to the map where the cities are chosen; About is in the menu)
    this.$("#chip").addEventListener("click", () => this.hd.onChangeCity());
    this.$("#t-menu").addEventListener("click", () => this.toggleSheet("menu"));
    addEventListener("keydown", (e) => { if (e.key === "Escape" && this.sheet) { this.closeSheet(); e.stopPropagation(); } }, true);
    onLang(() => this.render());
    onDiscovery(() => this.render());
    audio.onChange(() => this.render());
    quality.onChange(() => this.render());
    this.render();
  }

  private $(s: string) { return this.root.querySelector(s) as HTMLElement; }

  setHotspots(list: HotspotData[]) { this.hotspots = list; this.render(); }
  setActivePlace(i: number) { this.activePlace = i; }

  /** The roam button shows whether she is going about on her own. */
  setRoam(on: boolean) { this.$("#t-roam").setAttribute("aria-checked", String(on)); }

  setMode(m: Mode) {
    this.mode = m;
    document.body.dataset.mode = m;
    if (m === "playing" && !touch) this.showKeys(9000);
    if (m === "explore" && this.navHint && !this.navTimer) this.navTimer = window.setTimeout(() => this.endNavHint(), 14000);
    if (m !== "playing") this.$("#keys").hidden = true;
    this.render();
  }

  // ---------------------------------------------------------------- loader
  static loader(): { progress: (f: number) => void; done: () => void; error: (msg: string) => void; city: (name: string) => void } {
    const el = document.getElementById("loader")!;
    el.innerHTML = `<div class="mark">${loaderMarkSvg()}<span class="wordmark">Badem</span><span class="tag">${t("tagline")}</span></div>
      <span class="cap"></span>`;
    const logo = el.querySelector(".logo")!;
    fillLoaderMark(logo, 0);
    return {
      progress: (f) => fillLoaderMark(logo, f),
      city: (name) => ((el.querySelector(".cap") as HTMLElement).textContent = t("loading", { city: name })),
      done: () => el.classList.add("done"),
      error: (msg) => ((el.querySelector(".cap") as HTMLElement).textContent = msg),
    };
  }

  // ---------------------------------------------------------------- render
  render() {
    const L = getLang();
    this.$("#t-photo").setAttribute("aria-label", t("photo"));
    this.$("#t-roam").setAttribute("aria-label", t("roam"));
    this.$("#t-roam .lbl").textContent = t("roam");
    this.$("#chip").setAttribute("aria-label", `Badem · ${t("changeCity")}`);
    this.$("#t-menu").setAttribute("aria-label", t("menu"));
    // a dot on the menu when there is something new to see (a discovery found since the panel was opened)
    const dock = this.$("#dock");
    if (this.mode === "loading") dock.innerHTML = "";
    else if (this.mode === "explore") {
      // the places, and (Badem is dropped by tapping the map) a quiet line saying so beside them
      dock.innerHTML = `<button class="pill" id="d-places" type="button">${icon("map-pin")}<span>${t("places")}</span></button>
        <div class="pill hint quiet" id="d-hint">${this.hintHtml()}</div>`;
      this.$("#d-places").addEventListener("click", () => this.toggleSheet("places"));
    } else {
      dock.innerHTML = touch ? "" : `<button class="pill" id="d-map" type="button">${icon("arrow-left")}<span>${t("backToMap")}</span></button>
        <button class="pill ghost" id="d-keys" type="button" aria-label="${t("controls")}">${icon("keyboard")}</button>`;
      this.$("#d-map")?.addEventListener("click", () => this.hd.onExitGame());
      this.$("#d-keys")?.addEventListener("click", () => this.showKeys(0));
    }
    this.renderKeys();
    if (this.sheet) this.fillSheet(this.sheet.kind, this.sheet.el);
    void L;
  }

  private hintHtml() {
    return this.navHint ? `${icon(touch ? "hand-move" : "mouse")}<span>${t(touch ? "navTouch" : "navMouse")}</span>` : `${icon("paw")}<span>${t("pick")}</span>`;
  }

  /** The map has been moved (or the lesson has stood long enough): the hint goes back to where to start. */
  endNavHint() {
    if (!this.navHint) return;
    this.navHint = false;
    clearTimeout(this.navTimer);
    localStorage.setItem("navSeen2", "1");
    const el = this.root.querySelector<HTMLElement>("#d-hint");
    if (!el) return;
    el.classList.add("fading");
    setTimeout(() => { el.innerHTML = this.hintHtml(); el.classList.remove("fading"); }, 180);
  }

  /** The key legend shown when play starts, then folded away (toggle with the keyboard button). */
  private showKeys(ms: number) {
    const k = this.$("#keys");
    clearTimeout(this.hintTimer);
    if (!k.hidden && !ms) { k.hidden = true; return; }
    k.hidden = false;
    if (ms) this.hintTimer = window.setTimeout(() => (k.hidden = true), ms);
  }
  private renderKeys() {
    const kb = (keys: string[], what: string) => `<span>${keys.map((x) => `<kbd>${x}</kbd>`).join("")}<em>${what}</em></span>`;
    this.$("#keys").innerHTML = [kb(["W", "A", "S", "D"], t("kMove")), kb([getLang() === "tr" ? "Fare" : "Mouse"], getLang() === "tr" ? "bak" : "look"), kb(["⇧"], t("kRun")), kb([getLang() === "tr" ? "Boşluk" : "Space"], t("kJump").split(",")[0]),
      kb(["Q"], t("kSit")), kb(["E"], t("kNap").split(",")[0]), kb(["M"], t("kMeow")), kb(["Z"], t("kGrab")), kb(["F"], t("kSwat")), kb(["C"], t("kRide")), kb(["P"], t("kPhoto")), kb(["Esc"], t("kMap"))].join("");
  }

  // ---------------------------------------------------------------- sheets
  toggleSheet(kind: SheetKind) {
    if (this.sheet?.kind === kind) { this.closeSheet(); return; }
    this.closeSheet(true);
    const el = h(`<aside class="sheet" role="dialog" aria-modal="false"></aside>`);
    document.body.append(el);
    this.sheet = { kind, el };
    this.fillSheet(kind, el);
    requestAnimationFrame(() => el.classList.add("open"));
    if (kind === "discoveries") { localStorage.setItem("seenFound", String(foundCount())); this.render(); }
  }

  closeSheet(instant = false) {
    const s = this.sheet;
    if (!s) return;
    this.$("#chip").classList.remove("open");
    this.sheet = null;
    if (instant) { s.el.remove(); return; }
    s.el.classList.remove("open");
    setTimeout(() => s.el.remove(), 300);
  }

  private fillSheet(kind: SheetKind, el: HTMLElement) {
    const L = getLang();
    // (back to the menu; from the elevation data's notice, back to About)
    const up: SheetKind = kind === "dem" ? "about" : "menu";
    const head = (title: string, back = false) => `<header>${back ? `<button class="ib flat" data-back type="button" aria-label="${t(up === "about" ? "about" : "menu")}">${icon("arrow-left")}</button>` : ""}<h2>${title}</h2>
      <button class="ib flat" data-close type="button" aria-label="${t("close")}">${icon("x")}</button></header>`;
    let body = "";
    if (kind === "places") {
      const row = (p: HotspotData, i: number) => `<button class="row${i === this.activePlace ? " on" : ""}" data-place="${i}" type="button">
        <span class="ri">${icon(p.at ? "map-pin" : "world")}</span><span class="rt"><b class="display">${p.name[L]}</b></span>
        ${!touch && i < 9 ? `<kbd>${i + 1}</kbd>` : ""}</button>`;
      const views = this.hotspots.map((p, i) => [p, i] as const).filter(([p]) => !p.at);
      const sights = this.hotspots.map((p, i) => [p, i] as const).filter(([p]) => p.at);
      body = head(t("places"), true) + `<div class="body"><p class="eyebrow">${t("views")}</p>${views.map(([p, i]) => row(p, i)).join("")}
        <p class="eyebrow">${t("sights")}</p>${sights.map(([p, i]) => row(p, i)).join("")}</div>`;
    } else if (kind === "menu") {
      const q = this.quality;
      const opts = ["auto", ...TIERS.map((x) => x.name).reverse()].map((n) => `<option value="${n}"${q.choice === n ? " selected" : ""}>${t(n as TierName | "auto")}</option>`).join("");
      body = head(t("menu")) + `<div class="body">
        <button class="row" data-go="city" type="button"><span class="ri">${icon("map-2")}</span><span class="rt"><b>${t("changeCity")}</b></span>${icon("chevron-right")}</button>
        <button class="row" data-go="places" type="button"><span class="ri">${icon("map-pin")}</span><span class="rt"><b>${t("places")}</b></span>${icon("chevron-right")}</button>
        <button class="row" data-go="album" type="button"><span class="ri">${icon("photo")}</span><span class="rt"><b>${t("album")}</b></span>${icon("chevron-right")}</button>
        <button class="row" data-go="discoveries" type="button"><span class="ri">${icon("trophy")}</span><span class="rt"><b>${t("discoveries")}</b></span>
          <span class="count">${foundCount()} / ${discoveryList().length}</span>${icon("chevron-right")}</button>
        <div class="sep"></div>
        <label class="row" data-toggle="sound"><span class="ri">${icon(audio.enabled ? "volume" : "volume-off")}</span><span class="rt"><b>${t("sound")}</b></span>
          <span class="switch${audio.enabled ? " on" : ""}" role="switch" aria-checked="${audio.enabled}"><i></i></span></label>
        <div class="row"><span class="ri">${icon("language")}</span><span class="rt"><b>${t("language")}</b></span>
          <span class="seg"><button type="button" data-lang="tr" class="${L === "tr" ? "on" : ""}">Türkçe</button><button type="button" data-lang="en" class="${L === "en" ? "on" : ""}">English</button></span></div>
        <div class="row"><span class="ri">${icon("gauge")}</span><span class="rt"><b>${t("quality")}</b>${q.choice === "auto" ? `<small>${t(q.tier.name)} · ${t("now")}</small>` : ""}</span>
          <select data-quality aria-label="${t("quality")}">${opts}</select></div>
        <div class="sep"></div>
        <button class="row" data-go="controls" type="button"><span class="ri">${icon("keyboard")}</span><span class="rt"><b>${t("controls")}</b></span>${icon("chevron-right")}</button>
        <button class="row" data-go="about" type="button"><span class="ri">${icon("info-circle")}</span><span class="rt"><b>${t("about")}</b></span>${icon("chevron-right")}</button>
      </div>`;
    } else if (kind === "discoveries") {
      body = head(`${t("discoveries")} <span class="muted">${foundCount()} / ${discoveryList().length}</span>`, true) + `<div class="body">${discoveryList().map((d) => {
        const on = isFound(d.id);
        return `<div class="row static${on ? " found" : ""}"><span class="ri">${icon(on ? d.icon : "lock")}</span><span class="rt"><b>${on ? d.name[L] : "· · ·"}</b><small>${d.hint[L]}</small></span>${on ? `<span class="tick">${icon("check")}</span>` : ""}</div>`;
      }).join("")}</div>`;
    } else if (kind === "controls") {
      body = head(t("controls"), true) + `<div class="body prose">
        <dl class="keys-list">${([["W A S D", "kMove"], ["⇧", "kRun"], [L === "tr" ? "Boşluk" : "Space", "kJump"], ["Q", "kSit"], ["E", "kNap"], ["M", "kMeow"], ["Z", "kGrab"], ["F", "kSwat"], ["C", "kRide"], ["P", "kPhoto"], ["V", "kAlbum"], ["Esc", "kMap"]] as const)
          .map(([k, w]) => `<dt>${k.split(" ").map((x) => `<kbd>${x}</kbd>`).join("")}</dt><dd>${t(w)}</dd>`).join("")}</dl>
        <p class="small">${t("kLook")}. ${t("kExplore")}.</p>
        <p class="small">${t("kTouch")}.</p>
      </div>`;
    } else if (kind === "dem") {
      // the notices the Copernicus WorldDEM-30 licence asks for (Article 6 b and c): the first word for word
      body = head(t("demTitle"), true) + `<div class="body prose">
        <p>${t("demBody")}</p>
        <p class="small">"produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"</p>
        <p class="small">${t("demLiability")}</p>
        <p class="small"><a href="https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf" target="_blank" rel="noopener">${t("demLicence")}</a></p>
      </div>`;
    } else {
      body = head(t("about"), true) + `<div class="body prose">
        <p class="lead display">${t("aboutBody")}</p>
        <p class="eyebrow">${t("creditsTitle")}</p>
        <p class="small">${t("credits")}</p>
      </div>`;
    }
    el.innerHTML = `<div class="grip" aria-hidden="true"></div>` + body;
    el.querySelector("[data-close]")?.addEventListener("click", () => this.closeSheet());
    el.querySelector("[data-back]")?.addEventListener("click", () => { this.closeSheet(true); this.toggleSheet(up); });
    el.querySelectorAll<HTMLElement>("[data-place]").forEach((b) => b.addEventListener("click", () => {
      this.activePlace = +b.dataset.place!;
      this.hd.onPlace(this.activePlace);
      if (touch) this.closeSheet(); else this.fillSheet(kind, el);
    }));
    el.querySelectorAll<HTMLElement>("[data-go]").forEach((b) => b.addEventListener("click", (e) => {
      e.preventDefault(); // (a link in the credits opens a sheet too)
      const go = b.dataset.go!;
      if (go === "album") { this.closeSheet(true); this.hd.onAlbum(); }
      else if (go === "city") { this.closeSheet(true); this.hd.onChangeCity(); }
      else { this.closeSheet(true); this.toggleSheet(go as SheetKind); }
    }));
    el.querySelector("[data-toggle=sound]")?.addEventListener("click", (e) => { e.preventDefault(); audio.setEnabled(!audio.enabled); });
    el.querySelectorAll<HTMLButtonElement>("[data-lang]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang as "tr" | "en")));
    el.querySelector<HTMLSelectElement>("[data-quality]")?.addEventListener("change", (e) => this.quality.set((e.target as HTMLSelectElement).value as TierName | "auto"));
  }
}
