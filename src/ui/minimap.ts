// The minimap while playing as Badem, in the manner of a driving game's radar: a round map that turns
// with the camera (ahead is always up), Badem as an arrow in the middle, the sights as markers (pinned
// to the rim when they are further away), and N on the rim. Tap or click it to switch between a near and
// a wide view. The city is drawn once into an offscreen image (ground, water, buildings, streets); each
// frame only a rotated piece of it is copied.
import { dataUrl, type BuildingRec, type CityIndex, type HotspotData } from "../world/data";
import { getLang } from "./i18n";

const M_PER_PX = 2;          // offscreen map resolution
const RADII = [130, 360];    // metres from Badem to the rim: near, wide
const C = {
  water: "#8fb8c4", land: "#ece5d6", building: "#c4ae8f", landmark: "#98a1a5",
  main: "#ffffff", street: "#fdfaf3", ped: "#f4eddf", rail: "#8f877b",
  ink: "#1b2733", red: "#c2412d", blue: "#1e4f91", paper: "#f4eee2",
};

export class Minimap {
  private el: HTMLElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private map: HTMLCanvasElement;
  private mctx: CanvasRenderingContext2D;
  private size = 0;
  private dpr = 1;
  private zoom = 0;
  private radius = RADII[0];
  private sights: HotspotData[];
  private roadsDrawn = false;
  private groundReady = false;
  private pending: BuildingRec[] = [];

  constructor(private idx: CityIndex) {
    this.el = document.createElement("div");
    this.el.id = "minimap";
    this.el.setAttribute("role", "img");
    this.cv = document.createElement("canvas");
    this.el.append(this.cv);
    document.body.append(this.el);
    this.ctx = this.cv.getContext("2d")!;
    this.el.addEventListener("click", () => { this.zoom = 1 - this.zoom; });
    this.sights = idx.hotspots.filter((h) => h.at);

    const { box } = idx;
    this.map = document.createElement("canvas");
    this.map.width = Math.ceil((box.x1 - box.x0) / M_PER_PX);
    this.map.height = Math.ceil((box.z1 - box.z0) / M_PER_PX);
    this.mctx = this.map.getContext("2d")!;
    this.mctx.fillStyle = C.water;
    this.mctx.fillRect(0, 0, this.map.width, this.map.height);
    // the ground: land where the ground texture is opaque (its alpha is the coastline), in one flat colour
    const img = new Image();
    img.src = dataUrl(idx.city, "ground.png");
    img.decode().then(() => {
      const tmp = document.createElement("canvas");
      tmp.width = this.map.width; tmp.height = this.map.height;
      const t = tmp.getContext("2d")!;
      t.drawImage(img, 0, 0, tmp.width, tmp.height);
      t.globalCompositeOperation = "source-in";
      t.fillStyle = C.land;
      t.fillRect(0, 0, tmp.width, tmp.height);
      this.mctx.drawImage(tmp, 0, 0);
    }).catch(() => undefined).finally(() => {
      this.groundReady = true;
      this.addBuildings(this.pending);
      this.pending = [];
      this.drawRoads();
    });
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  private px(x: number) { return (x - this.idx.box.x0) / M_PER_PX; }
  private pz(z: number) { return (z - this.idx.box.z0) / M_PER_PX; }

  /** Building footprints, once the tile records are in (drawn under the streets). */
  addBuildings(recs: BuildingRec[]) {
    if (!this.groundReady) { this.pending.push(...recs); return; }
    const m = this.mctx;
    for (const r of recs) {
      const ring = r.rings[0];
      if (ring.length < 3) continue;
      m.beginPath();
      ring.forEach(([x, z], i) => (i ? m.lineTo(this.px(x), this.pz(z)) : m.moveTo(this.px(x), this.pz(z))));
      m.closePath();
      m.fillStyle = r.style === 4 || r.style === 5 ? C.landmark : C.building;
      m.fill();
    }
    if (this.roadsDrawn && recs.length) this.drawRoads(); // streets stay on top
  }

  private drawRoads() {
    this.roadsDrawn = true;
    const m = this.mctx;
    m.lineCap = m.lineJoin = "round";
    // footways first, then streets, then main roads on top; trams and rail as thin dark lines
    for (const pass of [[3, 4], [1, 2], [0], [5, 6]]) {
      for (const r of this.idx.roads) {
        if (!pass.includes(r.c)) continue;
        m.beginPath();
        for (let i = 0; i < r.p.length; i += 2) {
          const x = this.px(r.p[i] / 10), z = this.pz(r.p[i + 1] / 10);
          if (i) m.lineTo(x, z); else m.moveTo(x, z);
        }
        const w = r.w / 10 / M_PER_PX;
        m.strokeStyle = r.c === 0 ? C.main : r.c <= 2 ? C.street : r.c <= 4 ? C.ped : C.rail;
        m.lineWidth = r.c >= 5 ? 0.6 : Math.max(r.c <= 2 ? 1.6 : 0.9, w);
        m.stroke();
      }
    }
  }

  private resize() {
    this.dpr = Math.min(devicePixelRatio, 2);
    const s = this.el.clientWidth || 160;
    this.size = s;
    this.cv.width = this.cv.height = Math.round(s * this.dpr);
  }

  private shown = false;
  show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.el.classList.toggle("on", on);
    if (on) this.resize();
  }

  /**
   * pos: Badem (x, z); heading: the way she faces (forward = (sin h, cos h)); yaw: the camera's yaw (its
   * view is (−sin yaw, −cos yaw)), which is turned to point up.
   */
  update(x: number, z: number, heading: number, yaw: number, dt: number) {
    if (!this.shown) return;
    if (!this.size) this.resize();
    this.radius += (RADII[this.zoom] - this.radius) * (1 - Math.exp(-6 * dt));
    const s = this.size * this.dpr, c = s / 2, ctx = this.ctx;
    const k = (c - 4 * this.dpr) / this.radius; // screen px per metre
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, c, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = C.water; ctx.fillRect(0, 0, s, s);
    // the city, turned so the camera's view points up, centred on her
    ctx.translate(c, c);
    ctx.rotate(yaw);
    ctx.scale(k * M_PER_PX, k * M_PER_PX);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.map, -this.px(x), -this.pz(z));
    ctx.restore();

    // from world offsets to screen: turned by the camera's yaw
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const toScreen = (dx: number, dz: number): [number, number] => [c + (dx * cs - dz * sn) * k, c + (dx * sn + dz * cs) * k];

    // the sights: inside the view where they are, else on the rim pointing their way
    const rim = c - 9 * this.dpr;
    ctx.font = `600 ${10 * this.dpr}px system-ui, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const h of this.sights) {
      let [sx, sy] = toScreen(h.pos[0] - x, h.pos[1] - z);
      const dx = sx - c, dy = sy - c, d = Math.hypot(dx, dy);
      const inside = d <= rim;
      if (!inside) { sx = c + (dx / d) * rim; sy = c + (dy / d) * rim; }
      ctx.beginPath();
      ctx.arc(sx, sy, (inside ? 5 : 3.5) * this.dpr, 0, Math.PI * 2);
      ctx.fillStyle = C.blue; ctx.fill();
      ctx.lineWidth = 1.5 * this.dpr; ctx.strokeStyle = C.paper; ctx.stroke();
    }

    // north on the rim
    const [nx, ny] = toScreen(0, -1e6);
    const nd = Math.hypot(nx - c, ny - c), nr = c - 9 * this.dpr;
    const ex = c + ((nx - c) / nd) * nr, ey = c + ((ny - c) / nd) * nr;
    ctx.beginPath(); ctx.arc(ex, ey, 8 * this.dpr, 0, Math.PI * 2);
    ctx.fillStyle = C.ink; ctx.fill();
    ctx.fillStyle = C.paper;
    ctx.fillText(getLang() === "tr" ? "K" : "N", ex, ey + 0.5 * this.dpr);

    // Badem: an arrow the way she faces
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const ax = fx * cs - fz * sn, ay = fx * sn + fz * cs; // her heading on screen
    const a = Math.atan2(ay, ax);
    ctx.save();
    ctx.translate(c, c); ctx.rotate(a);
    const u = this.dpr;
    ctx.beginPath();
    ctx.moveTo(9 * u, 0); ctx.lineTo(-6 * u, 6.5 * u); ctx.lineTo(-3 * u, 0); ctx.lineTo(-6 * u, -6.5 * u); ctx.closePath();
    ctx.fillStyle = C.red; ctx.fill();
    ctx.lineWidth = 2 * u; ctx.strokeStyle = C.paper; ctx.stroke();
    ctx.restore();
  }
}
