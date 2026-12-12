// Photo mode (P: viewfinder, looks, zoom, grid, poses) and the album (V).
// Each shot becomes a print: the frame on a cream card with title, date, coordinates, a round mini-map
// and a postmark. Prints are kept in the browser (IndexedDB).
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { audio } from "../audio/audio";
import type { Game } from "../game/game";
import { getLang } from "../ui/i18n";
import { dataUrl, type CityIndex, type HotspotData } from "../world/data";
import { discover, notify, toast } from "./discoveries";
import { icon } from "../ui/icons";

// ---------------------------------------------------------------- storage
interface Shot {
  id: number; time: number; blob: Blob;
  spot: string | null;            // hotspot id when taken at a sight
  pos: [number, number, number];  // what was photographed (Badem, or the view's centre)
  cam: [number, number, number]; target: [number, number, number];
  city?: { tr: string; en: string }; // (photos from before it was kept: the city on screen)
}
const DB = "badem-album", STORE = "photos";
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await openDb();
  return new Promise((res, rej) => { const q = f(d.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}

// ---------------------------------------------------------------- looks
interface Look { id: string; name: { tr: string; en: string }; css: string; vignette: number; grain: number }
const LOOKS: Look[] = [
  { id: "natural", name: { tr: "Doğal", en: "Natural" }, css: "none", vignette: 0, grain: 0 },
  { id: "golden", name: { tr: "Altın saat", en: "Golden hour" }, css: "sepia(0.22) saturate(1.3) contrast(1.06) brightness(1.04) hue-rotate(-6deg)", vignette: 0.25, grain: 0 },
  { id: "old", name: { tr: "Eski fotoğraf", en: "Old photo" }, css: "sepia(0.75) contrast(1.12) brightness(0.96) saturate(0.85)", vignette: 0.55, grain: 0.07 },
  { id: "bw", name: { tr: "Siyah beyaz", en: "Black & white" }, css: "grayscale(1) contrast(1.2) brightness(1.02)", vignette: 0.35, grain: 0.04 },
  { id: "pastel", name: { tr: "Pastel", en: "Pastel" }, css: "saturate(0.7) brightness(1.1) contrast(0.88)", vignette: 0, grain: 0 },
  { id: "blue", name: { tr: "Mavi saat", en: "Blue hour" }, css: "hue-rotate(12deg) saturate(1.15) brightness(0.88) contrast(1.12)", vignette: 0.35, grain: 0 },
];

// ---------------------------------------------------------------- the print
const PAPER = "#f6f1e6", INK = "#223142", SOFT = "#7c7466", STAMP = "rgba(150, 32, 32, 0.78)";
const PL = 1440, PS = 1080, PAD = 48, BAND = 230; // (the photo's long and short sides; the card round it)

function vignette(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, k: number) {
  if (!k) return;
  const g = ctx.createRadialGradient(x + w / 2, y + h / 2, h * 0.35, x + w / 2, y + h / 2, h * 0.85);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(20,12,4,${k})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}
function grain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, k: number) {
  if (!k) return;
  const img = ctx.getImageData(x, y, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 255 * k; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, x, y);
}

export interface PhotoDeps {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  game: () => Game | undefined;
  idx: () => CityIndex | undefined;
  /** fly the map camera to a stored view (Show on the map) */
  showOnMap: (cam: THREE.Vector3, target: THREE.Vector3) => void;
}

export class Photo {
  active = false;
  private want = false;
  private look = 0;
  private grid = false;
  private fov = 40;
  private ui: HTMLElement | null = null;
  private ground: HTMLImageElement | null = null;

  constructor(private d: PhotoDeps) {
    addEventListener("resize", () => this.placeFrame()); // (the frame follows the screen turning)
    addEventListener("keydown", (e) => this.key(e), true);
  }

  // -------------------------------------------------------------- photo mode
  toggle() { if (this.active) this.exit(); else this.enter(); }

  enter() {
    if (this.active || !this.d.idx()) return;
    this.active = true;
    this.fov = this.d.camera.fov;
    const g = this.d.game();
    if (g?.active) g.paused = true;
    document.body.classList.add("photomode");
    const ui = (this.ui = document.createElement("div"));
    ui.id = "viewfinder";
    ui.innerHTML = `<div class="frame"><i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i><div class="thirds"></div></div><div class="vig"></div>
      <div class="vf-chip"><b class="vf-place"></b><span class="look"></span></div>
      <div class="bar">
        <div class="left"><button class="vb" data-k="f" type="button">${icon("sparkles")}<span class="lk"></span></button>
          <button class="vb" data-k="g" type="button">${icon("grid-3x3")}</button>
          <button class="vb" data-k="-" type="button">${icon("zoom-out")}</button><button class="vb" data-k="=" type="button">${icon("zoom-in")}</button></div>
        <button class="shoot" type="button"><i></i></button>
        <div class="right"><span class="poses"><button class="vb" data-k="q" type="button">${icon("armchair")}</button><button class="vb" data-k="e" type="button">${icon("zzz")}</button>
          <button class="vb" data-k="m" type="button">${icon("message-circle")}</button><button class="vb" data-k="t" type="button">${icon("bread")}</button></span>
          <button class="vb" data-k="p" type="button">${icon("x")}</button></div>
        <div class="hint"></div>
      </div>`;
    ui.querySelector(".shoot")!.addEventListener("click", () => this.shoot());
    ui.querySelectorAll<HTMLButtonElement>(".bar .vb").forEach((b) => b.addEventListener("click", () => this.command(b.dataset.k!)));
    document.body.append(ui);
    this.placeFrame();
    this.refresh();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    const g = this.d.game();
    if (g) { g.paused = false; if (g.active && g.mode !== "move") g.pose("stand"); }
    this.d.camera.fov = this.fov;
    this.d.camera.updateProjectionMatrix();
    this.d.renderer.domElement.style.filter = "";
    document.body.classList.remove("photomode");
    this.ui?.remove();
    this.ui = null;
  }

  private refresh() {
    if (!this.ui) return;
    const L = getLang(), lk = LOOKS[this.look];
    this.ui.querySelector(".vf-place")!.textContent = this.title();
    this.ui.querySelector(".look")!.textContent = `${lk.name[L]} · ${Math.round(this.d.camera.fov)}°`;
    this.ui.classList.toggle("grid", this.grid);
    (this.ui.querySelector(".vig") as HTMLElement).style.opacity = String(lk.vignette * 1.4);
    this.ui.querySelector(".lk")!.textContent = lk.name[L];
    this.ui.querySelector('[data-k="g"]')!.classList.toggle("on", this.grid);
    const tips: Record<string, [string, string]> = { f: ["Görünüm (F)", "Look (F)"], g: ["Izgara (G)", "Grid (G)"], "-": ["Uzaklaş (−)", "Zoom out (−)"], "=": ["Yakınlaş (=)", "Zoom in (=)"],
      q: ["Otur (Q)", "Sit (Q)"], e: ["Uyu (E)", "Nap (E)"], m: ["Miyav (M)", "Meow (M)"], t: ["Somun (T)", "Loaf (T)"], p: ["Kapat (P)", "Close (P)"] };
    this.ui.querySelectorAll<HTMLElement>(".vb").forEach((b) => { const tp = tips[b.dataset.k!][L === "tr" ? 0 : 1]; b.title = tp; b.setAttribute("aria-label", tp); });
    this.ui.querySelector(".shoot")!.setAttribute("aria-label", L === "tr" ? "Çek (Boşluk)" : "Shoot (Space)");
    const playing = !!this.d.game()?.active;
    (this.ui.querySelector(".poses") as HTMLElement).style.display = playing ? "contents" : "none";
    this.ui.querySelector(".hint")!.textContent = L === "tr"
      ? `Boşluk çek · F görünüm · − = yakınlaş · G ızgara${playing ? " · Q otur · E uyu · M miyav · T somun" : ""} · V albüm · P çık`
      : `Space shoot · F look · − = zoom · G grid${playing ? " · Q sit · E nap · M meow · T loaf" : ""} · V album · P done`;
    this.d.renderer.domElement.style.filter = lk.css === "none" ? "" : lk.css;
  }

  private command(k: string) {
    const g = this.d.game();
    switch (k) {
      case " ": this.shoot(); break;
      case "f": this.look = (this.look + 1) % LOOKS.length; break;
      case "g": this.grid = !this.grid; break;
      case "-": this.d.camera.fov = Math.min(75, this.d.camera.fov + 5); this.d.camera.updateProjectionMatrix(); break;
      case "=": case "+": this.d.camera.fov = Math.max(15, this.d.camera.fov - 5); this.d.camera.updateProjectionMatrix(); break;
      case "q": g?.active && g.pose(g.mode === "sit" ? "stand" : "sit"); break;
      case "e": g?.active && g.pose(g.mode === "sleep" ? "stand" : "nap"); break;
      case "m": g?.active && g.pose("meow"); break;
      case "t": g?.active && g.pose(g.mode === "loaf" ? "stand" : "loaf"); break;
      case "p": case "escape": this.exit(); return;
    }
    this.refresh();
  }

  private key(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === "SELECT" || e.repeat) return;
    const k = e.key.toLowerCase();
    if (document.getElementById("album")) { // album keys
      if (k === "v" || k === "escape") { this.closeAlbum(); e.stopPropagation(); }
      else if (k === "arrowleft") this.albumStep(-1);
      else if (k === "arrowright") this.albumStep(1);
      return;
    }
    if (k === "v") { void this.openAlbum(); e.stopPropagation(); return; }
    if (!this.active) { if (k === "p") { this.enter(); e.stopPropagation(); } return; }
    if ([" ", "f", "g", "-", "=", "+", "q", "e", "m", "t", "p", "escape"].includes(k)) {
      e.preventDefault();
      e.stopPropagation(); // photo mode owns these keys
      this.command(k);
    }
  }

  // -------------------------------------------------------------- where are we
  private subject(): THREE.Vector3 {
    const g = this.d.game();
    return g?.active ? g.position.clone() : this.d.controls.target.clone();
  }
  private spot(p: THREE.Vector3): HotspotData | null {
    let best: HotspotData | null = null, bd = 380;
    for (const h of this.d.idx()?.hotspots ?? []) {
      if (!h.at) continue;
      const d = Math.hypot(h.pos[0] - p.x, h.pos[1] - p.z);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }
  /** The city the photo is taken in (its first place is the city itself). */
  private city(): { tr: string; en: string } {
    return this.d.idx()?.hotspots[0]?.name ?? { tr: "İstanbul", en: "Istanbul" };
  }
  /** "Badem Ankara'da" / "Badem in Ankara": the city, wherever in it; without Badem the sight, else the city. */
  private title(p = this.subject(), withCat = !!this.d.game()?.active): string {
    const L = getLang(), s = this.spot(p), city = this.city();
    if (withCat) return L === "tr" ? `Badem ${locative(city.tr)}` : `Badem in ${city.en}`;
    return s ? s.name[L] : city[L];
  }
  /** The sight it was taken at (Ulus, Ayasofya…), named on the print beside the date; none away from them. */
  private sightName(p: THREE.Vector3): string | null {
    const s = this.spot(p);
    return s ? s.name[getLang()] : null;
  }

  // -------------------------------------------------------------- shooting
  /** A picture of the scene as it is, without the photo mode (a moment worth keeping, taken in passing). */
  snap() { this.want = true; }

  shoot() {
    if (!this.active) this.enter();
    this.want = true;
  }

  /** The photo's shape: tall screens take tall pictures (3:4), the rest wide ones (4:3). */
  private aspect(): number { const el = this.d.renderer.domElement; return el.clientHeight > el.clientWidth ? 3 / 4 : 4 / 3; }

  /** The corner marks (and the thirds) frame exactly what the photo will hold: the middle of the screen at its shape. */
  private placeFrame() {
    const f = this.ui?.querySelector(".frame") as HTMLElement | null;
    if (!f) return;
    const w = innerWidth, h = innerHeight, ar = this.aspect();
    let fw = w, fh = h;
    if (w / h > ar) fw = h * ar; else fh = w / ar;
    const inset = 14;
    Object.assign(f.style, { left: `${(w - fw) / 2 + inset}px`, top: `${(h - fh) / 2 + inset}px`, width: `${fw - 2 * inset}px`, height: `${fh - 2 * inset}px` });
  }

  /** Call right after renderer.render(): the drawing buffer still holds the frame. */
  afterRender() {
    if (!this.want) return;
    this.want = false;
    const src = this.d.renderer.domElement;
    // crop the frame to the photo's shape around the centre (what the viewfinder's corner marks show)
    const ar = this.aspect(), PW = ar > 1 ? PL : PS, PH = ar > 1 ? PS : PL;
    let sw = src.width, sh = src.height;
    if (sw / sh > ar) sw = sh * ar; else sh = sw / ar;
    const sx = (src.width - sw) / 2, sy = (src.height - sh) / 2;
    const photo = document.createElement("canvas");
    photo.width = PW; photo.height = PH;
    const pc = photo.getContext("2d")!;
    const lk = LOOKS[this.look];
    if ("filter" in pc && lk.css !== "none") pc.filter = lk.css;
    pc.drawImage(src, sx, sy, sw, sh, 0, 0, PW, PH);
    pc.filter = "none";
    vignette(pc, 0, 0, PW, PH, lk.vignette);
    grain(pc, 0, 0, PW, PH, lk.grain);

    audio.play("shutter");
    const flash = document.createElement("div");
    flash.id = "flash";
    document.body.append(flash);
    setTimeout(() => flash.remove(), 450);

    const subj = this.subject(), withCat = !!this.d.game()?.active, s = this.spot(subj);
    const meta = {
      time: Date.now(), spot: s?.id ?? null,
      pos: subj.toArray() as [number, number, number],
      cam: this.d.camera.position.toArray() as [number, number, number],
      target: this.d.controls.target.toArray() as [number, number, number],
      city: this.city(),
    };
    void this.print(photo, subj, this.title(subj, withCat), withCat, meta.time).then((card) =>
      card.toBlob(async (blob) => {
        if (!blob) return;
        await tx("readwrite", (st) => st.add({ ...meta, blob }));
        const L = getLang();
        notify("photo", L === "tr" ? "Albüme eklendi" : "Added to the album", this.title(subj, withCat), 2600);
        discover("photo");
        const all = (await tx("readonly", (st) => st.getAll())) as Shot[];
        if (new Set(all.map((x) => x.spot).filter(Boolean)).size >= 5) discover("spots5");
      }, "image/jpeg", 0.9));
  }

  /** The print: photo on a cream card, title, date and coordinates, a round mini-map and a postmark. */
  private async print(photo: HTMLCanvasElement, p: THREE.Vector3, title: string, withCat: boolean, time: number): Promise<HTMLCanvasElement> {
    const idx = this.d.idx()!;
    const L = getLang();
    const PW = photo.width, PH = photo.height, W = PW + 2 * PAD, H = PAD + PH + BAND;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const c = cv.getContext("2d")!;
    // paper with a faint fibre texture
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(120,100,70,${Math.random() * 0.05})`; c.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1); }
    // the photo, with a thin shadow line
    c.fillStyle = "rgba(0,0,0,0.12)";
    c.fillRect(PAD - 1, PAD - 1, PW + 2, PH + 3);
    c.drawImage(photo, PAD, PAD);

    // title and details
    const ty = PAD + PH + 84;
    c.textBaseline = "alphabetic";
    c.fillStyle = INK;
    if (withCat) {
      c.font = "700 60px system-ui, -apple-system, 'Segoe UI', sans-serif";
      c.fillText("Badem", PAD, ty);
      const w = c.measureText("Badem ").width;
      c.font = "400 60px system-ui, -apple-system, 'Segoe UI', sans-serif";
      c.fillText(title.replace(/^Badem /, ""), PAD + w, ty);
    } else {
      c.font = "700 60px system-ui, -apple-system, 'Segoe UI', sans-serif";
      c.fillText(title, PAD, ty);
    }
    const lat = idx.proj.lat - p.z / idx.proj.kz, lon = idx.proj.lon + p.x / idx.proj.kx;
    const date = new Date(time);
    const ds = date.toLocaleDateString(L === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
    const ts = date.toLocaleTimeString(L === "tr" ? "tr-TR" : "en-GB", { hour: "2-digit", minute: "2-digit" });
    c.fillStyle = SOFT;
    // (the sight first, when it was taken at one; the line kept clear of the mini-map)
    const sight = withCat ? this.sightName(p) : null;
    const line = `${sight ? `${sight} · ` : ""}${ds} · ${ts} · ${lat.toFixed(5)}° N, ${lon.toFixed(5)}° E`;
    let fs = 32;
    do { c.font = `400 ${fs}px system-ui, -apple-system, 'Segoe UI', sans-serif`; } while (c.measureText(line).width > W - 2 * PAD - 340 && --fs > 20);
    c.fillText(line, PAD, ty + 54);
    // round mini-map, half over the photo's lower right corner
    await this.minimap(c, W - PAD - 160, PAD + PH + 10, 150, p, idx);
    // postmark over the upper right corner of the photo
    this.postmark(c, W - PAD - 130, PAD + 120, date, this.city().tr);
    return cv;
  }

  private async minimap(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, p: THREE.Vector3, idx: CityIndex) {
    if (!this.ground) {
      const img = new Image();
      img.src = dataUrl(idx.city, "ground.png");
      await img.decode().catch(() => undefined);
      this.ground = img;
    }
    const span = 170; // metres from the centre to the rim
    const k = r / span;
    c.save();
    c.shadowColor = "rgba(0,0,0,0.25)"; c.shadowBlur = 18; c.shadowOffsetY = 4;
    c.beginPath(); c.arc(cx, cy, r + 9, 0, Math.PI * 2); c.fillStyle = "#fff"; c.fill();
    c.restore();
    c.save();
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
    c.fillStyle = "#86b7cc"; // the sea
    c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    const res = idx.ground.res;
    c.imageSmoothingEnabled = true;
    c.drawImage(this.ground, (p.x - span - idx.box.x0) / res, (p.z - span - idx.box.z0) / res, (2 * span) / res, (2 * span) / res, cx - r, cy - r, 2 * r, 2 * r);
    // streets
    c.lineCap = "round"; c.lineJoin = "round";
    const widths = [5, 3.4, 2.2, 2, 1.6, 2.2, 2.2];
    for (const pass of [0, 1]) {
      for (const rd of idx.roads) {
        if (rd.c >= 5) continue;
        let near = false;
        for (let i = 0; i < rd.p.length; i += 8) if (Math.abs(rd.p[i] / 10 - p.x) < span * 1.3 && Math.abs(rd.p[i + 1] / 10 - p.z) < span * 1.3) { near = true; break; }
        if (!near) continue;
        c.beginPath();
        for (let i = 0; i < rd.p.length; i += 2) {
          const x = cx + (rd.p[i] / 10 - p.x) * k, y = cy + (rd.p[i + 1] / 10 - p.z) * k;
          if (i) c.lineTo(x, y); else c.moveTo(x, y);
        }
        c.strokeStyle = pass ? (rd.c === 0 ? "#fffaf0" : "#f4eee2") : "rgba(110,100,85,0.35)";
        c.lineWidth = widths[rd.c] + (pass ? 0 : 2);
        c.stroke();
      }
    }
    c.restore();
    // the paw marker
    c.beginPath(); c.arc(cx, cy, 17, 0, Math.PI * 2); c.fillStyle = "#c8452e"; c.fill();
    c.lineWidth = 4; c.strokeStyle = "#fff"; c.stroke();
    c.fillStyle = "#fff";
    c.beginPath(); c.ellipse(cx, cy + 3, 6, 5, 0, 0, Math.PI * 2); c.fill();
    for (const [dx, dy] of [[-7, -5], [-2.5, -9], [2.5, -9], [7, -5]]) { c.beginPath(); c.arc(cx + dx, cy + dy, 2.4, 0, Math.PI * 2); c.fill(); }
    // north
    c.font = "800 30px system-ui, sans-serif"; c.textAlign = "center"; c.fillStyle = INK;
    c.fillText("N", cx, cy - r + 36);
    c.textAlign = "left";
  }

  private postmark(c: CanvasRenderingContext2D, cx: number, cy: number, date: Date, city: string) {
    c.save();
    c.translate(cx, cy);
    c.rotate(-0.21);
    c.strokeStyle = STAMP; c.fillStyle = STAMP;
    // wavy cancellation lines running out to the left
    c.lineWidth = 3.5;
    for (let l = 0; l < 4; l++) {
      c.beginPath();
      for (let x = -300; x <= -70; x += 6) { const y = -27 + l * 18 + Math.sin(x / 14) * 5; if (x === -300) c.moveTo(x, y); else c.lineTo(x, y); }
      c.stroke();
    }
    c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 80, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 56, 0, Math.PI * 2); c.stroke();
    // lettering around the ring, upright and left to right both on the top and along the bottom
    const arc = (text: string, radius: number, top: boolean) => {
      c.font = "700 19px system-ui, sans-serif";
      c.textAlign = "center";
      const chars = text.split(""), step = 0.2;
      chars.forEach((ch, i) => {
        const a = (i - (chars.length - 1) / 2) * step;
        c.save();
        if (top) { c.rotate(a); c.translate(0, -radius); c.fillText(ch, 0, 7); }
        else { c.rotate(-a); c.translate(0, radius); c.fillText(ch, 0, 7); }
        c.restore();
      });
    };
    arc(city.toLocaleUpperCase("tr-TR"), 68, true);
    arc(date.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" }), 68, false);
    // a paw print in the middle, in the same ink
    c.beginPath(); c.ellipse(0, 7, 13, 11, 0, 0, Math.PI * 2); c.fill();
    for (const [dx, dy, r] of [[-15, -8, 5.5], [-5.5, -17, 5.5], [5.5, -17, 5.5], [15, -8, 5.5]]) { c.beginPath(); c.arc(dx, dy, r, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }

  // -------------------------------------------------------------- album
  private shots: Shot[] = [];
  private urls: string[] = [];
  private at = 0;

  closeAlbum() {
    document.getElementById("album")?.remove();
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }

  private albumStep(d: number) {
    if (!this.shots.length) return;
    this.at = Math.min(this.shots.length - 1, Math.max(0, this.at + d));
    this.renderAlbum("one");
  }

  async openAlbum() {
    if (document.getElementById("album")) { this.closeAlbum(); return; }
    if (this.active) this.exit();
    this.shots = ((await tx("readonly", (s) => s.getAll())) as Shot[]).sort((a, b) => b.time - a.time);
    this.urls = this.shots.map((s) => URL.createObjectURL(s.blob));
    this.at = 0;
    const el = document.createElement("div");
    el.id = "album";
    document.body.append(el);
    this.renderAlbum(this.shots.length ? "one" : "grid");
  }

  private renderAlbum(view: "one" | "grid") {
    const el = document.getElementById("album");
    if (!el) return;
    const L = getLang(), tr = L === "tr";
    const spots = (this.d.idx()?.hotspots ?? []).filter((h) => h.at);
    const got = new Set(this.shots.map((s) => s.spot).filter(Boolean)).size;
    const n = this.shots.length;
    const head = `<header><b>${tr ? "Badem'in albümü" : "Badem's album"}</b><span>${n} ${tr ? "fotoğraf" : n === 1 ? "photo" : "photos"} · ${icon("map-pin")} ${got} / ${spots.length} ${tr ? "fotoğraf noktası" : "photo spots"}</span>
      <nav>${view === "one" ? `<button class="ab all" type="button">${icon("layout-grid")}<span>${tr ? "Tümü" : "All"}</span></button>` : ""}<button class="ab close" type="button" aria-label="${tr ? "Kapat" : "Close"}" title="${tr ? "Kapat" : "Close"} (V)">${icon("x")}</button></nav></header>`;
    if (view === "grid" || !n) {
      el.innerHTML = head + (n
        ? `<div class="grid">${this.shots.map((s, i) => `<button data-i="${i}" type="button"><img src="${this.urls[i]}" alt=""></button>`).join("")}</div>`
        : `<div class="empty"><p><b>${tr ? "Henüz fotoğraf yok" : "No photos yet"}</b>${tr ? "Kamera düğmesiyle (P) fotoğraf moduna geç." : "Use the camera button (P) to take one."}</p></div>`)
        + `<div class="spots">${spots.map((h) => `<span class="${this.shots.some((s) => s.spot === h.id) ? "on" : ""}">${h.name[L]}</span>`).join("")}</div>`;
      el.querySelectorAll<HTMLButtonElement>(".grid button").forEach((b) => b.addEventListener("click", () => { this.at = +b.dataset.i!; this.renderAlbum("one"); }));
    } else {
      const s = this.shots[this.at];
      el.innerHTML = head + `<figure><img src="${this.urls[this.at]}" alt=""></figure>
        <div class="actions">
          <button class="ab prev" type="button" ${this.at === 0 ? "disabled" : ""} aria-label="${tr ? "Daha yeni" : "Newer"}">${icon("chevron-left")}</button>
          <button class="ab light share" type="button">${icon("share")}<span>${tr ? "Paylaş" : "Share"}</span></button>
          <button class="ab dl" type="button">${icon("download")}<span>${tr ? "İndir" : "Download"}</span></button>
          <button class="ab map" type="button">${icon("map-2")}<span>${tr ? "Haritada" : "On the map"}</span></button>
          <button class="ab danger del" type="button" aria-label="${tr ? "Sil" : "Delete"}">${icon("trash")}</button>
          <button class="ab next" type="button" ${this.at >= n - 1 ? "disabled" : ""} aria-label="${tr ? "Daha eski" : "Older"}">${icon("chevron-right")}</button></div>`;
      const name = `badem-${new Date(s.time).toISOString().slice(0, 19).replace(/[:T]/g, "-")}.jpg`;
      el.querySelector(".prev")!.addEventListener("click", () => this.albumStep(-1));
      el.querySelector(".next")!.addEventListener("click", () => this.albumStep(1));
      el.querySelector(".dl")!.addEventListener("click", () => { const a = document.createElement("a"); a.href = this.urls[this.at]; a.download = name; a.click(); });
      el.querySelector(".share")!.addEventListener("click", async () => {
        const file = new File([s.blob], name, { type: "image/jpeg" });
        const c = s.city ?? this.city();
        const text = tr ? `Badem'le ${locative(c.tr)} geziyorum. badem.city` : `Exploring ${c.en} with Badem. badem.city`;
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "Badem", text }).catch(() => undefined);
        else { const a = document.createElement("a"); a.href = this.urls[this.at]; a.download = name; a.click(); toast(tr ? "Bu tarayıcı paylaşamıyor, indirildi." : "This browser can't share; downloaded instead.", 2500); }
      });
      el.querySelector(".map")!.addEventListener("click", () => {
        this.closeAlbum();
        const g = this.d.game();
        if (g?.active) g.exit();
        this.d.showOnMap(new THREE.Vector3(...s.cam), new THREE.Vector3(...s.target));
      });
      el.querySelector(".del")!.addEventListener("click", async () => {
        await tx("readwrite", (st) => st.delete(s.id));
        URL.revokeObjectURL(this.urls[this.at]);
        this.shots.splice(this.at, 1);
        this.urls.splice(this.at, 1);
        this.at = Math.min(this.at, this.shots.length - 1);
        this.renderAlbum(this.shots.length ? "one" : "grid");
      });
    }
    el.querySelector(".close")!.addEventListener("click", () => this.closeAlbum());
    el.querySelector(".all")?.addEventListener("click", () => this.renderAlbum("grid"));
  }
}

/** Turkish "in": the locative suffix by vowel harmony and the last sound ("Ankara'da", "İstanbul'da", "İzmir'de", "Bursa'da"). */
export function locative(name: string): string {
  const low = name.toLocaleLowerCase("tr");
  const vowel = [...low].reverse().find((c) => "aıoueiöü".includes(c)) ?? "a";
  const hard = "fstkçşhp".includes(low[low.length - 1]);
  return `${name}'${hard ? "t" : "d"}${"aıou".includes(vowel) ? "a" : "e"}`;
}
