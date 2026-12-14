// Parks and squares: Ankara's Kuğulu Park (statue and plaza, kiosks, taxi rank, pond with fence and fountain
// jets, benches, bins, lamps, strings of flags), plus the shop rows, squares and street furniture of the Old
// City, İstiklal and Ulus.
import * as THREE from "three";
import type { CityIndex, Terrain } from "./data";
import type { RoadProfile } from "./ground";
import { Builder, rand, solidGeometry } from "./geom";
import { CYL, OCT, place } from "./shapes";
import { pointIn } from "./footprint";
import { drawFlag, drawPlate, drawSign, Quads, tex, type Shop } from "./hero";
import { akmBuilding, almanCesmesi, atmPavilion, bigFlagpole, boothWithBed, cicekPasaji, maksem, cisternEntrance, galatasarayGate, ibrahimPasaPalace, republicMonument, stAntoine, taksimMosque, tramStop, tunaliHilmiStatue, tunelLattice, waterTower } from "./monuments";
import { carGeometry } from "../life/vehicles";
import { bench } from "./bench";
import { painted, shade } from "./instances";

const C = (h: string) => new THREE.Color(h);
/** The cafés and pubs along the park (made-up names) */
const CAFES: Shop[] = [
  { n: "KAFE", sub: "KUĞULU", bg: "#2f4a3a", fg: "#f1e4c8" },
  { n: "PUB", sub: "SINCE 1994", bg: "#1b1b1b", fg: "#e0b13a" },
  { n: "TATLICI", sub: "KÜNEFE · SÜTLAÇ", bg: "#7a1f1f", fg: "#ffffff" },
  { n: "KÖFTECİ", sub: "PİYAZ · AYRAN", bg: "#13304f", fg: "#f3e2b0", font: "serif" },
  { n: "COFFEE", sub: "& BAKERY", bg: "#3b2a20", fg: "#f6e7c8" },
  { n: "ROCK BAR", bg: "#111111", fg: "#e2382b" },
  { n: "BİSTRO", sub: "KAHVALTI", bg: "#efe6d4", fg: "#5a2e1a", font: "serif" },
  { n: "ÇAY BAHÇESİ", bg: "#2e6b3c", fg: "#ffffff" },
];
/** The Old City's shops along Divanyolu (made-up names in the spirit of what is there) */
const OLDCITY: Shop[] = [
  { n: "BAKLAVA", sub: "& LOKUM", bg: "#1b5e20", fg: "#e8c766" },
  { n: "LOKUM", sub: "TURKISH DELIGHT", bg: "#c2185b", fg: "#ffffff" },
  { n: "HALI · KİLİM", sub: "CARPETS", bg: "#7a1f1f", fg: "#f3d9a4", font: "serif" },
  { n: "DÖNER", sub: "KASAP DÖNER", bg: "#111111", fg: "#f2b632" },
  { n: "PASTANE", sub: "BÖREK · POĞAÇA", bg: "#f3e6cf", fg: "#6b3b22", font: "serif" },
  { n: "BOOK SHOP", sub: "KİTAP", bg: "#7d1d1d", fg: "#ffffff" },
  { n: "DÖVİZ", sub: "USD 37,50 · EUR 40,00", bg: "#0d0d0d", fg: "#ff3b1f" },
  { n: "KEBAP", sub: "LOKANTA", bg: "#5d3a24", fg: "#f6e7c8" },
  { n: "HEDİYELİK", sub: "SOUVENIRS", bg: "#1f3a63", fg: "#ffffff" },
  { n: "ECZANE", bg: "#ffffff", fg: "#d71920" },
  { n: "KAFE", sub: "TÜRK KAHVESİ", bg: "#3b2a20", fg: "#f6e7c8" },
  { n: "SERAMİK", sub: "ÇİNİ", bg: "#1565c0", fg: "#ffffff" },
];
/** The Arasta Bazaar's shops behind the Blue Mosque */
const ARASTA: Shop[] = [
  { n: "HALI · KİLİM", sub: "SINCE 1965", bg: "#5a1a22", fg: "#f3d9a4", font: "serif" },
  { n: "SERAMİK", sub: "İZNİK ÇİNİ", bg: "#5a1a22", fg: "#9fd3e8", font: "serif" },
  { n: "HAMAM", sub: "PEŞTEMAL · HAVLU", bg: "#5a1a22", fg: "#ffffff" },
  { n: "LAMBA", sub: "MOZAİK", bg: "#5a1a22", fg: "#f2c230" },
  { n: "BAKIR", sub: "COPPER", bg: "#5a1a22", fg: "#e0915a", font: "serif" },
  { n: "TAKI", sub: "JEWELLERY", bg: "#5a1a22", fg: "#f3e2b0" },
];
/** Round Sultanahmet: small hotels, rooftop cafés, restaurants, carpet and souvenir shops */
const SULTANAHMET: Shop[] = [
  { n: "OTEL", sub: "BOUTIQUE HOTEL", bg: "#26425e", fg: "#ffffff", font: "serif" },
  { n: "HOTEL", sub: "SULTANAHMET", bg: "#5a1a22", fg: "#f3e2b0", font: "serif" },
  { n: "TERRACE", sub: "CAFE · RESTAURANT", bg: "#2e5a3a", fg: "#f6e7c8" },
  { n: "KÖFTECİ", sub: "1920'DEN BERİ", bg: "#7a1f1f", fg: "#ffffff" },
  { n: "HALI", sub: "CARPET & KILIM", bg: "#7a1f1f", fg: "#f3d9a4", font: "serif" },
  { n: "KEBAP", sub: "OCAKBAŞI", bg: "#5d3a24", fg: "#f6e7c8" },
  { n: "SOUVENIR", sub: "HEDİYELİK", bg: "#1f3a63", fg: "#ffffff" },
  { n: "LOKUM", sub: "BAKLAVA", bg: "#1b5e20", fg: "#e8c766" },
  { n: "TÜRK KAHVESİ", bg: "#3b2a20", fg: "#f6e7c8", font: "serif" },
  { n: "HAMAM", sub: "TURKISH BATH", bg: "#13304f", fg: "#f3e2b0", font: "serif" },
  { n: "SERAMİK", sub: "İZNİK", bg: "#1565c0", fg: "#ffffff" },
  { n: "MARKET", bg: "#2e7d32", fg: "#ffffff" },
];
/** İstiklal: bookshops, a simit bakery, sweets and ice cream, records, cinemas and passages, clothes and shoes */
const ISTIKLAL: Shop[] = [
  { n: "KİTAPÇI", sub: "SAHAF · KİTABEVİ", bg: "#7d1d1d", fg: "#ffffff", font: "serif" },
  { n: "SİMİT", sub: "FIRIN · KAFE", bg: "#c8742e", fg: "#ffffff" },
  { n: "DONDURMA", sub: "MARAŞ", bg: "#1565c0", fg: "#ffffff" },
  { n: "LOKUM", sub: "ŞEKERCİ 1777", bg: "#1b5e20", fg: "#e8c766", font: "serif" },
  { n: "PLAK", sub: "MÜZİK MARKET", bg: "#111111", fg: "#f2c230" },
  { n: "SİNEMA", sub: "PASAJ", bg: "#5a1a22", fg: "#f3e2b0", font: "serif" },
  { n: "AYAKKABI", bg: "#222222", fg: "#ffffff" },
  { n: "MODA", sub: "GİYİM", bg: "#d6203a", fg: "#ffffff" },
  { n: "COFFEE", sub: "& CO.", bg: "#1e3932", fg: "#ffffff" },
  { n: "DÖNER", sub: "& İSKENDER", bg: "#b3202a", fg: "#ffd34d" },
  { n: "MİDYE", sub: "KOKOREÇ", bg: "#f2c230", fg: "#7a1f1f" },
  { n: "KOZMETİK", bg: "#16a3a8", fg: "#ffffff" },
  { n: "BALIK", sub: "EKMEK", bg: "#1f3a63", fg: "#ffffff" },
  { n: "ELEKTRONİK", bg: "#0d47a1", fg: "#ffffff" },
  { n: "GÖZLÜK", sub: "OPTİK", bg: "#111111", fg: "#ffffff" },
  { n: "BANKA", bg: "#ff6200", fg: "#ffffff" },
];
/** Galip Dede and Yüksek Kaldırım: the music shops below the Galata Tower and Tünel */
const GALIPDEDE: Shop[] = [
  { n: "MÜZİK ALETLERİ", bg: "#3b2a20", fg: "#f3d9a4", font: "serif" },
  { n: "GİTAR", sub: "AMFİ · EFEKT", bg: "#111111", fg: "#e2382b" },
  { n: "BAĞLAMA", sub: "SAZ · UD", bg: "#5d3a24", fg: "#f6e7c8", font: "serif" },
  { n: "DAVUL", sub: "PERKÜSYON", bg: "#1f3a63", fg: "#ffffff" },
  { n: "PİYANO", sub: "KLAVYE", bg: "#222222", fg: "#ffffff" },
  { n: "NEY", sub: "MEVLEVİ", bg: "#2e5a3a", fg: "#f3e2b0", font: "serif" },
  { n: "HEDİYELİK", sub: "GALATA", bg: "#7a1f1f", fg: "#ffffff" },
  { n: "KAFE", sub: "KULE MANZARALI", bg: "#3b2a20", fg: "#f6e7c8" },
];
/** Ulus: the old centre's shops along Anafartalar, Çankırı and the bazaar lanes (made-up names in their spirit) */
const ULUS: Shop[] = [
  { n: "KUYUMCU", sub: "ALTIN · GÜMÜŞ", bg: "#1b1b1b", fg: "#e0b13a", font: "serif" },
  { n: "TEKSTİL", sub: "PERDE · NEVRESİM", bg: "#2f5d8a", fg: "#ffffff" },
  { n: "ÇANTA", sub: "BAVUL · CÜZDAN", bg: "#7a1f1f", fg: "#ffffff" },
  { n: "AYAKKABI", bg: "#222222", fg: "#ffffff" },
  { n: "LOKANTA", sub: "EV YEMEKLERİ", bg: "#2e6b3c", fg: "#ffffff", font: "serif" },
  { n: "PASTANE", sub: "BÖREK · POĞAÇA", bg: "#c8742e", fg: "#ffffff" },
  { n: "GELİNLİK", sub: "ABİYE", bg: "#f2e6ea", fg: "#8a2a4a", font: "serif" },
  { n: "SAAT", sub: "TAMİR", bg: "#13304f", fg: "#f3e2b0" },
  { n: "KIRTASİYE", bg: "#f2c230", fg: "#1b1b1b" },
  { n: "BAKIRCI", sub: "EL SANATLARI", bg: "#8a4a2a", fg: "#f6e7c8", font: "serif" },
  { n: "ŞAPKA", sub: "KASKET · FES", bg: "#3b2a20", fg: "#f3d9a4" },
  { n: "ECZANE", bg: "#d7263d", fg: "#ffffff" },
];
const SETS = { cafes: CAFES, divanyolu: OLDCITY, arasta: ARASTA, sultanahmet: SULTANAHMET, istiklal: ISTIKLAL, galipdede: GALIPDEDE, ulus: ULUS };
const ALL = [...CAFES, ...OLDCITY, ...ARASTA, ...SULTANAHMET, ...ISTIKLAL, ...GALIPDEDE, ...ULUS], ACOLS = 4, AROWS = Math.ceil(ALL.length / ACOLS);
const PARASOL = ["#f4f1e8", "#b3202a", "#2f5d8a", "#e8e2d0"].map((h) => new THREE.Color(h));
const RUBBLE_C = C("#a39684"), DOME_S = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
const WHITE_IRON = C("#f2f1ec"), BAR = new THREE.CylinderGeometry(1, 1, 1, 4, 1);
const WOOD = C("#8a5a35"), WOOD_D = C("#6b432a"), BENCH = C("#2f5a3a"), IRON = C("#1f2422"), LANTERN = C("#fff1c4");

export class Parks {
  readonly group = new THREE.Group();
  /** solid pieces (fence, kiosks, benches, statue, taxis) for Badem */
  readonly collision = new THREE.BufferGeometry();

  constructor(idx: CityIndex, private t: Terrain, profiles: RoadProfile[]) {
    const solid = new Builder({ col: false, wall: false, pat: false }) // (collision only: positions);
    for (const pk of idx.parks ?? []) this.build(pk, idx, profiles, solid);
    this.collision.setAttribute("position", solidGeometry(solid).getAttribute("position"));
  }

  private build(pk: NonNullable<CityIndex["parks"]>[number], idx: CityIndex, profiles: RoadProfile[], solid: Builder) {
    const t = this.t, col = new Builder();
    const ring: [number, number][] = [];
    for (let i = 0; i < pk.ring.length; i += 2) ring.push([pk.ring[i] / 10, pk.ring[i + 1] / 10]);
    const inPark = (x: number, z: number) => ring.length > 2 && pointIn(x, z, ring);
    const both = (f: (b: Builder) => void) => { f(col); f(solid); };
    const flagQ = new Quads(), pennQ = new Quads();
    const hoop = pk.pond?.fence === "hoop", ringJets = pk.pond?.jets === "ring", houses = pk.pond ? !!pk.pond.houses : true;

    // ---- the pond(s) inside the park
    const ponds = (idx.ponds ?? []).map((pd) => { const r: [number, number][] = []; for (let i = 0; i < pd.p.length; i += 2) r.push([pd.p[i] / 10, pd.p[i + 1] / 10]); return r; })
      .filter((r) => r.length > 2 && inPark(r[0][0], r[0][1]));
    const wet = (x: number, z: number) => ponds.some((r) => pointIn(x, z, r));
    for (const r of ponds) {
      // the fence, a little out from the water's edge: pickets on two rails
      const n = r.length;
      let area = 0;
      for (let i = 0; i < n; i++) { const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n]; area += ax * bz - bx * az; }
      const out = area > 0 ? -1 : 1; // (which side of each edge is outside)
      for (let i = 0; i < n; i++) {
        const [ax, az] = r[i], [bx, bz] = r[(i + 1) % n], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.05) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz * out, nz = dx * out;
        const o = 0.45, A = [ax + nx * o, az + nz * o], Bp = [bx + nx * o, bz + nz * o];
        const mx = (A[0] + Bp[0]) / 2, mz = (A[1] + Bp[1]) / 2, y = t.height(mx, mz);
        solid.box(mx, y + 0.45, mz, dx, dz, len / 2 + 0.03, 0.45, 0.04, WOOD_D);
        if (hoop) {
          // a low white iron fence: a rail along the top, a row of overlapping hoops below it
          col.box(mx, y + 0.55, mz, dx, dz, len / 2 + 0.02, 0.018, 0.018, WHITE_IRON);
          for (let s = 0; s < len; s += 0.35) {
            const px = A[0] + dx * s, pz = A[1] + dz * s, py = t.height(px, pz);
            for (let k = 0; k < 6; k++) { // (half a hoop: a few short bars round an arc of 0.3 m)
              const a0 = Math.PI * (k / 6), a1 = Math.PI * ((k + 1) / 6), r = 0.3;
              const x0 = px + dx * (Math.cos(a0) * r), z0 = pz + dz * (Math.cos(a0) * r), y0 = py + 0.08 + Math.sin(a0) * 0.42;
              const x1 = px + dx * (Math.cos(a1) * r), z1 = pz + dz * (Math.cos(a1) * r), y1 = py + 0.08 + Math.sin(a1) * 0.42;
              const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, l = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
              col.add(BAR, new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0).normalize()), new THREE.Vector3(0.015, l, 0.015)), WHITE_IRON);
            }
          }
          continue;
        }
        for (const ry of [0.3, 0.62]) col.box(mx, y + ry, mz, dx, dz, len / 2 + 0.03, 0.035, 0.025, WOOD_D);
        for (let s = 0.12; s < len; s += 0.22) {
          const px = A[0] + dx * s, pz = A[1] + dz * s;
          col.box(px, t.height(px, pz) + 0.42, pz, dx, dz, 0.035, 0.42, 0.018, WOOD);
          col.add(OCT, place(px, t.height(px, pz) + 0.86, pz, 0.03, 0.06, 0.02, Math.atan2(dx, dz)), WOOD);
        }
      }
      // the middle of the water (the point farthest from its shore) for the big jet, two small ones either side
      let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
      for (const [x, z] of r) { bx0 = Math.min(bx0, x); bz0 = Math.min(bz0, z); bx1 = Math.max(bx1, x); bz1 = Math.max(bz1, z); }
      const edge = (x: number, z: number) => {
        let d = Infinity;
        for (let i = 0; i < n; i++) {
          const [ax, az] = r[i], [cx, cz] = r[(i + 1) % n], ddx = cx - ax, ddz = cz - az, l2 = ddx * ddx + ddz * ddz || 1;
          const u = Math.max(0, Math.min(1, ((x - ax) * ddx + (z - az) * ddz) / l2));
          d = Math.min(d, Math.hypot(ax + ddx * u - x, az + ddz * u - z));
        }
        return d;
      };
      const inner: { x: number; z: number; d: number }[] = [];
      for (let x = bx0; x <= bx1; x += 1) for (let z = bz0; z <= bz1; z += 1) if (pointIn(x, z, r)) inner.push({ x, z, d: edge(x, z) });
      inner.sort((a, b) => b.d - a.d);
      const mid = inner[0];
      if (mid) {
        const wy = t.height(mid.x, mid.z) + 0.05;
        if (ringJets) {
          // a tall jet in the middle and a ring of smaller ones round it, leaning in
          this.jet(mid.x, wy, mid.z, 5.0, 0.26);
          const rr = Math.max(1.5, mid.d * 0.6);
          for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; this.jet(mid.x + Math.cos(a) * rr, wy, mid.z + Math.sin(a) * rr, 1.8, 0.07); }
        } else {
          this.jet(mid.x, wy, mid.z, 6.5, 0.32);
          const far = inner.filter((p) => Math.hypot(p.x - mid.x, p.z - mid.z) > 6 && p.d > 2.5);
          for (const p of far.slice(0, 1).concat(far.filter((q) => Math.hypot(q.x - far[0].x, q.z - far[0].z) > 8).slice(0, 1))) this.jet(p.x, wy, p.z, 2.4, 0.14);
        }
        // swan houses: little wooden huts on the water, near the shore
        const near = houses ? inner.filter((p) => p.d > 1.4 && p.d < 2.4) : [];
        const homes: { x: number; z: number }[] = [];
        for (const p of near) if (homes.length < 3 && homes.every((h) => Math.hypot(h.x - p.x, h.z - p.z) > 12)) homes.push(p);
        for (const [k, h] of homes.entries()) {
          const yaw = rand(k, 9) * Math.PI * 2, dx = Math.sin(yaw), dz = Math.cos(yaw);
          col.box(h.x, wy + 0.12, h.z, dx, dz, 0.9, 0.12, 0.75, WOOD_D);         // its raft
          col.box(h.x, wy + 0.65, h.z, dx, dz, 0.6, 0.42, 0.5, WOOD);            // the hut
          col.box(h.x - dz * 0.51, wy + 0.5, h.z + dx * 0.51, dx, dz, 0.2, 0.25, 0.01, C("#2a1c12")); // its door
          for (const sg of [-1, 1]) { // the gabled roof, two sloping boards
            const rx = h.x + dz * sg * 0.28, rz = h.z - dx * sg * 0.28;
            col.add(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4().compose(new THREE.Vector3(rx, wy + 1.22, rz), new THREE.Quaternion().setFromEuler(new THREE.Euler(sg * 0.65, Math.atan2(dx, dz), 0, "YXZ")), new THREE.Vector3(0.08, 0.75, 1.35)), C("#5a3a22"));
          }
        }
      }
    }

    // ---- the statue and its plaza
    if (pk.statue) {
      const sx = pk.statue.x / 10, sz = pk.statue.z / 10, sy = t.height(sx, sz) + 0.06;
      // the plaza: a disc of dark stone paving round it, a yellow tactile strip across its front
      if (pk.plaza > 0) {
        const R = pk.plaza, N = 40, cv = document.createElement("canvas");
        cv.width = cv.height = 512;
        const c = cv.getContext("2d")!;
        c.fillStyle = "#5d5b58"; c.fillRect(0, 0, 512, 512);
        for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { c.fillStyle = (i + j) % 3 ? "#666461" : "#545250"; c.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); }
        const ptex = tex(cv); ptex.wrapS = ptex.wrapT = THREE.RepeatWrapping;
        const pos: number[] = [], uv: number[] = [];
        for (let i = 0; i < N; i++) {
          const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
          // (the centre, then the far edge point before the near one: wound to face up)
          for (const [x, z] of [[sx, sz], [sx + Math.cos(a1) * R, sz + Math.sin(a1) * R], [sx + Math.cos(a0) * R, sz + Math.sin(a0) * R]]) {
            pos.push(x, t.height(x, z) + 0.05, z); uv.push(x / 8, z / 8);
          }
        }
        const pg = new THREE.BufferGeometry();
        pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        pg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        pg.computeVertexNormals();
        const plaza = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ map: ptex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        plaza.receiveShadow = true;
        this.group.add(plaza);
        // the tactile strip: yellow, a metre in front of the statue, across
        const yaw = THREE.MathUtils.degToRad(90 - pk.statue.bearing), fx = Math.cos(yaw), fz = -Math.sin(yaw);
        const cx = sx + fx * (R - 2), cz = sz + fz * (R - 2);
        col.box(cx, t.height(cx, cz) + 0.07, cz, -fz, fx, R * 0.7, 0.02, 0.3, C("#e8c22a"));
      }
      solid.box(sx, sy + 1.0, sz, 1, 0, 0.66, 1.0, 0.66, C("#cfcac0")); // (the block, for Badem to bump into: drawn by the statue)
      const face = tunaliHilmiStatue(col, sx, sy, sz, pk.statue.bearing);
      // the lettering cut in the front of the block
      const cv = document.createElement("canvas");
      cv.width = 256; cv.height = 320;
      const c = cv.getContext("2d")!;
      c.fillStyle = "#cfcac0"; c.fillRect(0, 0, 256, 320);
      c.fillStyle = "#4a4640"; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = "700 26px Georgia, 'Times New Roman', serif"; c.fillText(pk.statue.name, 128, 60);
      c.font = "600 20px Georgia, serif";
      pk.statue.lines.forEach((l, i) => c.fillText(l, 128, 110 + i * 34));
      const lt = tex(cv), hw = face.w / 2, rx = face.nz, rz = -face.nx; // (to the right, looking at it)
      const fxp = face.cx + face.nx * 0.005, fzp = face.cz + face.nz * 0.005;
      const lq = new Quads();
      lq.quad(new THREE.Vector3(fxp - rx * hw, face.y0, fzp - rz * hw), new THREE.Vector3(fxp + rx * hw, face.y0, fzp + rz * hw),
        new THREE.Vector3(fxp + rx * hw, face.y1, fzp + rz * hw), new THREE.Vector3(fxp - rx * hw, face.y1, fzp - rz * hw), 0, 0, 1, 1);
      const lm = lq.mesh(new THREE.MeshLambertMaterial({ map: lt }));
      this.group.add(lm);
    }

    // ---- kiosks: wooden huts with a green awning over the counter
    for (const k of pk.kiosks) {
      const x = k.x / 10, z = k.z / 10, y = t.height(x, z) + 0.05, yaw = k.yaw / 100, dx = Math.sin(yaw), dz = Math.cos(yaw);
      const rx = dz, rz = -dx; // (along its front)
      both((b) => b.box(x, y + 1.25, z, rx, rz, 1.4, 1.25, 1.1, WOOD, C("#5a3a22")));
      col.box(x + dx * 1.11, y + 1.35, z + dz * 1.11, rx, rz, 1.0, 0.5, 0.01, C("#2a1c12")); // the open counter
      col.add(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4().compose(new THREE.Vector3(x + dx * 1.5, y + 2.25, z + dz * 1.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.35, yaw, 0, "YXZ")), new THREE.Vector3(3.0, 0.05, 1.0)), C("#2f7a46"));
      col.box(x, y + 2.62, z, rx, rz, 1.55, 0.12, 1.25, C("#5a3a22"));
      col.box(x + dx * 1.187, y + 0.844, z + dz * 1.187, rx, rz, 1.185, 0.05, 0.193, C("#ae7647"));
      for (const u of [-1.224, 1.224]) col.box(x + rx * u + dx * 1.1, y + 1.24, z + rz * u + dz * 1.1, rx, rz, 0.052, 1.24, 0.061, C("#583321"));
    }

    // ---- the taxi rank: a booth with its sign, taxis waiting at the kerb
    if (pk.taxi) {
      const x = pk.taxi.x / 10, z = pk.taxi.z / 10, y = t.height(x, z) + 0.05;
      both((b) => b.box(x, y + 1.2, z, 1, 0, 1.1, 1.2, 0.9, C("#e9e4d8"), C("#f2c400")));
      col.box(x, y + 1.5, z + 0.91, 1, 0, 0.8, 0.45, 0.01, C("#2a3238"));
      col.box(x, y + 2.55, z, 1, 0, 1.0, 0.15, 0.25, C("#f2c400"));
      col.box(x, y + 2.36, z, 1, 0, 1.194, 0.047, 1.067, IRON);
      col.box(x, y + 0.176, z, 1, 0, 1.108, 0.176, 0.91, C("#e4ae22"));
      col.box(x, y + 1.03, z + 0.935, 1, 0, 0.892, 0.036, 0.106, IRON);
      for (const s of [-1, 1]) {
        col.box(x + s * 1.106, y + 1.5, z, 1, 0, 0.016, 0.45, 0.576, C("#354954"));
        col.box(x + s * 0.273, y + 1.5, z + 0.93, 1, 0, 0.019, 0.45, 0.017, IRON);
      }
      const tm = new THREE.InstancedMesh(carGeometry(false, true), painted, Math.max(1, pk.taxi.cars.length / 3));
      const shadows = shade(this.group, tm.count);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion();
      for (let i = 0; i < pk.taxi.cars.length; i += 3) {
        const cx = pk.taxi.cars[i] / 10, cz = pk.taxi.cars[i + 1] / 10, yw = pk.taxi.cars[i + 2] / 100;
        tm.setMatrixAt(i / 3, m.compose(new THREE.Vector3(cx, t.height(cx, cz) + 0.14, cz), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yw), new THREE.Vector3(1, 1, 1)));
        tm.setColorAt(i / 3, C("#f2c400"));
        shadows.setMatrixAt(shadows.count++, m.multiply(place(0, 0.016, 0, 1.31, 1, 2.88)));
        solid.box(cx, t.height(cx, cz) + 0.75, cz, Math.cos(yw), -Math.sin(yw), 0.88, 0.62, 2.15, C("#f2c400"));
      }
      tm.castShadow = true;
      this.group.add(tm);
    }

    // ---- rows of shops along the walks (café row, Divanyolu, Arasta Bazaar): a sign over each, then by kind an
    // awning and lit terrace (cafés), the odd flag on a pole (Old City), or a maroon awning over goods on stands (bazaar)
    const signQ = new Quads(), bulbs: number[] = [], lightLines: number[] = [];
    let anyRow = false;
    for (const row of pk.rows ?? []) {
      const fronts = row.fronts, set = row.set as keyof typeof SETS, shops = SETS[set] ?? CAFES;
      for (let i = 0; i < fronts.length; i += 7) {
        anyRow = true;
        let ax = fronts[i] / 10, az = fronts[i + 1] / 10, bx = fronts[i + 2] / 10, bz = fronts[i + 3] / 10;
        const base = fronts[i + 4] / 10, wx = fronts[i + 5] / 10, wz = fronts[i + 6] / 10;
        const len = Math.hypot(bx - ax, bz - az);
        let dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz, nz = dx;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if ((wx - mx) * nx + (wz - mz) * nz < 0) { nx = -nx; nz = -nz; }
        if (dx * nz - dz * nx < 0) { [ax, az, bx, bz] = [bx, bz, ax, az]; dx = -dx; dz = -dz; } // (left to right, seen from the walk)
        const room = Math.max(1.4, Math.min(3.2, Math.hypot(wx - mx, wz - mz) + 0.8)); // (how far out a terrace or a stand reaches)
        const top = Math.max(base, t.height(ax, az), t.height(bx, bz)) + 3.8;
        const unit = set === "arasta" ? 3.6 : set === "divanyolu" ? 4.2 : 5;
        const n = Math.max(1, Math.round(len / unit)), uw = len / n;
        for (let k = 0; k < n; k++) {
          if (uw < 2.4) continue;
          const seed = Math.floor(Math.abs(mx * 7 + mz * 13)) + k * 31;
          const shop = shops[Math.floor(rand(seed, 1) * shops.length)], ci = ALL.indexOf(shop);
          const cx = ax + dx * uw * (k + 0.5), cz = az + dz * uw * (k + 0.5), bw = Math.min(uw - 0.4, 5.5);
          const y0 = top - 0.85, y1 = top;
          col.box(cx + nx * 0.09, (y0 + y1) / 2, cz + nz * 0.09, dx, dz, bw / 2, 0.425, 0.08, C("#2b2b2b"));
          const u0 = (ci % ACOLS) / ACOLS, u1 = u0 + 1 / ACOLS, v1 = 1 - Math.floor(ci / ACOLS) / AROWS, v0 = v1 - 1 / AROWS;
          const fx = cx + nx * 0.175, fz = cz + nz * 0.175;
          signQ.quad(new THREE.Vector3(fx - dx * bw / 2, y0, fz - dz * bw / 2), new THREE.Vector3(fx + dx * bw / 2, y0, fz + dz * bw / 2),
            new THREE.Vector3(fx + dx * bw / 2, y1, fz + dz * bw / 2), new THREE.Vector3(fx - dx * bw / 2, y1, fz - dz * bw / 2), u0, v0, u1, v1);
          const P = (e: number, o: number, y: number): [number, number, number] => [cx + dx * e + nx * o, y, cz + dz * e + nz * o];
          const awning = (colr: THREE.Color, aw: number, out: number, drop: number) => {
            const at = y0 - 0.1;
            col.quad(P(-aw / 2, 0.05, at), P(-aw / 2, out, at - drop), P(aw / 2, out, at - drop), P(aw / 2, 0.05, at), colr);
            col.quad(P(aw / 2, 0.05, at), P(aw / 2, out, at - drop), P(-aw / 2, out, at - drop), P(-aw / 2, 0.05, at), colr.clone().multiplyScalar(0.8));
          };
          if (set === "cafes") {
            // the awning, the café's colour, out over the terrace; tables with chairs, a parasol over some
            awning(C(shop.bg), Math.min(uw - 0.5, 5), Math.min(room, 2.2), 0.6);
            for (const e of [-uw / 4, uw / 4]) {
              const o = Math.min(room - 0.5, 1.5), tx = cx + dx * e + nx * o, tz = cz + dz * e + nz * o, ty = t.height(tx, tz) + 0.05;
              col.add(CYL[1], place(tx, ty + 0.74, tz, 0.38, 0.04, 0.38), C("#e8e4da"));
              both((b) => b.add(CYL[0], place(tx, ty + 0.37, tz, 0.05, 0.74, 0.05), IRON));
              for (const sg of [-1, 1]) {
                const hx = tx + dx * sg * 0.62, hz = tz + dz * sg * 0.62;
                col.box(hx, ty + 0.45, hz, dx, dz, 0.2, 0.03, 0.2, WOOD_D);
                col.box(hx + dx * sg * 0.19, ty + 0.7, hz + dz * sg * 0.19, -dz, dx, 0.2, 0.25, 0.02, WOOD_D);
                for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) col.box(hx + dx * lx - dz * lz, ty + 0.22, hz + dz * lx + dx * lz, dx, dz, 0.015, 0.22, 0.015, IRON);
              }
              if (rand(seed, e > 0 ? 7 : 8) < 0.6) {
                col.add(CYL[0], place(tx, ty + 1.3, tz, 0.025, 1.3, 0.025), C("#d8d4cc"));
                col.add(new THREE.ConeGeometry(1, 1, 8), place(tx, ty + 2.35, tz, 1.15, 0.45, 1.15), PARASOL[Math.floor(rand(seed, 9) * PARASOL.length)]);
              }
            }
          } else if (set === "arasta") {
            // a long maroon awning, and the goods out front on a stand: carpets, ceramics, lamps
            awning(C("#7a2430"), uw - 0.2, Math.min(room, 1.8), 0.7);
            const o = Math.min(room - 0.4, 0.9), sx = cx + nx * o, sz = cz + nz * o, sy = t.height(sx, sz) + 0.05;
            both((b) => b.box(sx, sy + 0.45, sz, dx, dz, Math.min(uw / 2 - 0.4, 1.2), 0.45, 0.3, WOOD_D));
            const goods = ["#b23a2e", "#2f5d8a", "#d9a33a", "#3f7f5b", "#e8e2d0", "#7a3b8f"];
            for (let gx = -1; gx <= 1; gx++) for (let gy = 0; gy < 2; gy++) {
              const gc = C(goods[Math.floor(rand(seed + gx * 7, 20 + gy) * goods.length)]);
              col.box(sx + dx * gx * 0.6, sy + 0.95 + gy * 0.25, sz + dz * gx * 0.6, dx, dz, 0.22, 0.1, 0.2, gc);
            }
            // a hanging carpet beside the door
            col.box(cx + dx * (uw / 2 - 0.5) + nx * 0.06, y0 - 1.2, cz + dz * (uw / 2 - 0.5) + nz * 0.06, dx, dz, 0.4, 0.9, 0.01, C(goods[Math.floor(rand(seed, 30) * goods.length)]));
          } else {
            // the Old City: an occasional awning, and a Turkish flag on a pole out from the first floor
            // (İstiklal's and Galipdede's shops have none: their fronts are glass and shutters under the signs)
            const light = (() => { const c = C(shop.bg); return c.r + c.g + c.b > 2.2; })();
            if (set !== "istiklal" && set !== "galipdede" && !light && rand(seed, 40) < 0.3) awning(C(shop.bg), Math.min(uw - 0.6, 4), 1.1, 0.5);
            if (rand(seed, 41) < 0.22) {
              // the pole out from the first floor, rising; the flag hangs from it by its hoist, its fly falling
              const px = cx + dx * (uw / 2 - 0.3), pz = cz + dz * (uw / 2 - 0.3), py = top + 2.4;
              const tipx = px + nx * 1.5, tipz = pz + nz * 1.5, tipy = py + 0.85;
              col.add(BAR, new THREE.Matrix4().compose(new THREE.Vector3((px + tipx) / 2, (py + tipy) / 2, (pz + tipz) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(tipx - px, tipy - py, tipz - pz).normalize()), new THREE.Vector3(0.025, Math.hypot(1.5, 0.85), 0.025)), C("#d8d4cc"));
              col.add(OCT, place(tipx, tipy + 0.05, tipz, 0.05, 0.1, 0.05), C("#c9a24a"));
              const at = (f: number) => new THREE.Vector3(px + (tipx - px) * f, py + (tipy - py) * f - 0.03, pz + (tipz - pz) * f);
              const h0 = at(0.32), h1 = at(0.95), DROP = 1.45;
              // (the flag's top edge, the crescent's side, toward the pole's tip; the fly end at the bottom)
              const lo0 = h0.clone().setY(h0.y - DROP), lo1 = h1.clone().setY(h1.y - DROP);
              flagQ.quadUV(h0, h1, lo1, lo0, [0, 0], [0, 1], [0.5, 1], [0.5, 0]);
            }
          }
        }
        if (set === "cafes") {
          // string lights along the whole front, sagging between brackets, at the awnings' edge
          const ly = top - 1.6, segs = Math.max(2, Math.round(len / 2.5)), lo = Math.min(room, 2.2) + 0.05;
          for (let k = 0; k < segs; k++) {
            const a0 = k / segs, a1 = (k + 1) / segs;
            for (let j = 0; j < 6; j++) {
              const u = a0 + (a1 - a0) * (j / 6), u2 = a0 + (a1 - a0) * ((j + 1) / 6), sag = (v: number) => 0.25 * Math.sin(Math.PI * (v - a0) / (a1 - a0));
              const p0 = [ax + dx * len * u + nx * lo, ly - sag(u), az + dz * len * u + nz * lo], p1 = [ax + dx * len * u2 + nx * lo, ly - sag(u2), az + dz * len * u2 + nz * lo];
              lightLines.push(...p0, ...p1);
              if (j % 2 === 0) bulbs.push(...p0);
            }
          }
        }
      }
      // the bazaar itself: a single-storey arcade of shops on both sides of its lane, each shop with its sign,
      // its maroon awning and its goods out front; flags strung across the lane between them
      if (set === "arasta" && row.line && row.line.length >= 4) {
        anyRow = true;
        const L: [number, number][] = [];
        for (let i = 0; i < row.line.length; i += 2) L.push([row.line[i] / 10, row.line[i + 1] / 10]);
        const HALF = 2.6, DEEP = 3.4, HIGH = 3.6, STONE = C("#cdbfa5"), STONE_D = C("#b9aa8e");
        let k2 = 0;
        for (let i = 1; i < L.length; i++) {
          const [ax, az] = L[i - 1], [bx, bz] = L[i], len = Math.hypot(bx - ax, bz - az);
          if (len < 2) continue;
          const dx = (bx - ax) / len, dz = (bz - az) / len;
          for (const side of [-1, 1]) {
            const nx = -dz * side, nz = dx * side; // (from the lane out to this side)
            const n = Math.max(1, Math.floor(len / 3.6)), uw = len / n;
            for (let k = 0; k < n; k++, k2++) {
              const e = uw * (k + 0.5), cx = ax + dx * e + nx * (HALF + DEEP / 2), cz = az + dz * e + nz * (HALF + DEEP / 2);
              const g = t.height(cx, cz);
              both((b) => b.box(cx, g + HIGH / 2 - 0.2, cz, dx, dz, uw / 2, HIGH / 2 + 0.2, DEEP / 2, STONE, STONE_D));
              // the shop's front, facing the lane: its open door, its sign above, the awning, its goods on a stand
              const fx = ax + dx * e + nx * HALF, fz = az + dz * e + nz * HALF, fy = t.height(fx, fz);
              const ox = -nx, oz = -nz; // (out into the lane)
              col.box(fx + ox * 0.01, fy + 1.15, fz + oz * 0.01, dx, dz, uw / 2 - 0.35, 1.15, 0.01, C("#2a1c12"));
              const seed = k2 * 17 + 3, shop = ARASTA[Math.floor(rand(seed, 1) * ARASTA.length)], ci = ALL.indexOf(shop);
              const u0 = (ci % ACOLS) / ACOLS, u1 = u0 + 1 / ACOLS, v1 = 1 - Math.floor(ci / ACOLS) / AROWS, v0 = v1 - 1 / AROWS;
              const sw = uw - 0.5, y0 = fy + 2.55, y1 = y0 + 0.6, sx = fx + ox * 0.02, sz = fz + oz * 0.02;
              // (left to right as seen from the lane)
              const rx = oz, rz = -ox;
              signQ.quad(new THREE.Vector3(sx - rx * sw / 2, y0, sz - rz * sw / 2), new THREE.Vector3(sx + rx * sw / 2, y0, sz + rz * sw / 2),
                new THREE.Vector3(sx + rx * sw / 2, y1, sz + rz * sw / 2), new THREE.Vector3(sx - rx * sw / 2, y1, sz - rz * sw / 2), u0, v0, u1, v1);
              const P = (a: number, o: number, y: number): [number, number, number] => [fx + rx * a + ox * o, y, fz + rz * a + oz * o];
              const ac = C("#7a2430"), at = y0 - 0.08;
              col.quad(P(-uw / 2, 0.02, at), P(-uw / 2, 1.3, at - 0.55), P(uw / 2, 1.3, at - 0.55), P(uw / 2, 0.02, at), ac);
              col.quad(P(uw / 2, 0.02, at), P(uw / 2, 1.3, at - 0.55), P(-uw / 2, 1.3, at - 0.55), P(-uw / 2, 0.02, at), ac.clone().multiplyScalar(0.8));
              const goods = ["#b23a2e", "#2f5d8a", "#d9a33a", "#3f7f5b", "#e8e2d0", "#7a3b8f"];
              const gx0 = fx + ox * 0.6 + rx * (uw / 4), gz0 = fz + oz * 0.6 + rz * (uw / 4), gy = t.height(gx0, gz0);
              both((b) => b.box(gx0, gy + 0.4, gz0, rx, rz, 0.55, 0.4, 0.3, WOOD_D));
              for (let gi = -1; gi <= 1; gi++) col.box(gx0 + rx * gi * 0.35, gy + 0.9, gz0 + rz * gi * 0.35, rx, rz, 0.15, 0.1, 0.18, C(goods[Math.floor(rand(seed, 20 + gi) * goods.length)]));
              col.box(fx + ox * 0.03 - rx * (uw / 2 - 0.5), fy + 1.2, fz + oz * 0.03 - rz * (uw / 2 - 0.5), rx, rz, 0.4, 0.85, 0.01, C(goods[Math.floor(rand(seed, 30) * goods.length)])); // a hanging carpet
            }
          }
          // flags across the lane every few metres
          for (let s2 = 3; s2 < len; s2 += 7) {
            const px = ax + dx * s2 - dz * HALF, pz = az + dz * s2 + dx * HALF, qx = ax + dx * s2 + dz * HALF, qz = az + dz * s2 - dx * HALF;
            const y = Math.max(t.height(px, pz), t.height(qx, qz)) + 4.3, ux = (qx - px) / (2 * HALF), uz = (qz - pz) / (2 * HALF);
            for (let f = 0; f < 6; f++) {
              const u = (f + 0.5) / 6, fcx = px + (qx - px) * u, fcz = pz + (qz - pz) * u, cy = y - 0.35 * 4 * u * (1 - u);
              flagQ.quad(new THREE.Vector3(fcx - ux * 0.3, cy - 0.4, fcz - uz * 0.3), new THREE.Vector3(fcx + ux * 0.3, cy - 0.4, fcz + uz * 0.3), new THREE.Vector3(fcx + ux * 0.3, cy, fcz + uz * 0.3), new THREE.Vector3(fcx - ux * 0.3, cy, fcz - uz * 0.3), f % 2 ? 0.5 : 0, 0, f % 2 ? 1 : 0.5, 1);
            }
          }
        }
        continue;
      }
      // the bazaar: flags strung across the lane, from front to front, every few metres along it
      if (set === "arasta" && fronts.length >= 7) {
        for (let i = 0; i < fronts.length; i += 7) {
          const ax = fronts[i] / 10, az = fronts[i + 1] / 10, bx = fronts[i + 2] / 10, bz = fronts[i + 3] / 10, wx = fronts[i + 5] / 10, wz = fronts[i + 6] / 10;
          const len = Math.hypot(bx - ax, bz - az);
          for (let s2 = 2; s2 < len; s2 += 6) {
            const px = ax + (bx - ax) * (s2 / len), pz = az + (bz - az) * (s2 / len);
            const qx = px + (wx - (ax + bx) / 2) * 2, qz = pz + (wz - (az + bz) / 2) * 2; // (to the far side of the lane)
            const y = Math.max(t.height(px, pz), t.height(qx, qz)) + 4.6;
            const span = Math.hypot(qx - px, qz - pz), ux = (qx - px) / (span || 1), uz = (qz - pz) / (span || 1);
            const nF = Math.max(1, Math.floor(span / 0.8));
            for (let f = 0; f < nF; f++) {
              const u = (f + 0.5) / nF, cx = px + (qx - px) * u, cz = pz + (qz - pz) * u, cy = y - 0.4 * 4 * u * (1 - u);
              flagQ.quad(new THREE.Vector3(cx - ux * 0.3, cy - 0.4, cz - uz * 0.3), new THREE.Vector3(cx + ux * 0.3, cy - 0.4, cz + uz * 0.3), new THREE.Vector3(cx + ux * 0.3, cy, cz + uz * 0.3), new THREE.Vector3(cx - ux * 0.3, cy, cz - uz * 0.3), f % 2 ? 0.5 : 0, 0, f % 2 ? 1 : 0.5, 1);
            }
          }
        }
      }
    }
    if (anyRow) {
      const ccv = document.createElement("canvas");
      ccv.width = 640 * ACOLS; ccv.height = 112 * AROWS;
      const cc = ccv.getContext("2d")!;
      ALL.forEach((c, i) => drawSign(cc, (i % ACOLS) * 640, Math.floor(i / ACOLS) * 112, 640, 112, c));
      this.group.add(signQ.mesh(new THREE.MeshLambertMaterial({ map: tex(ccv) })));
      if (lightLines.length) {
        const lg = new THREE.BufferGeometry();
        lg.setAttribute("position", new THREE.Float32BufferAttribute(lightLines, 3));
        this.group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: "#2a2a2a" })));
        const bg = new THREE.BufferGeometry();
        bg.setAttribute("position", new THREE.Float32BufferAttribute(bulbs, 3));
        this.group.add(new THREE.Points(bg, new THREE.PointsMaterial({ color: "#ffe7a3", size: 0.12 })));
      }
    }

    // ---- along the paths in the park: benches, barrel bins, two-lantern lamps
    const paths = profiles.filter((p) => p.c === 3 && p.pts.some(([x, z]) => inPark(x, z)));
    let k = 0;
    for (const p of paths) {
      for (let i = 1; i < p.pts.length; i++) {
        const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.5) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz, nz = dx;
        for (let s = 2; s < len; s += 4.5) {
          k++;
          const side = k % 2 ? 1 : -1, off = p.hw + 0.55;
          const x = ax + dx * s + nx * side * off, z = az + dz * s + nz * side * off;
          if (!inPark(x, z) || wet(x, z) || wet(x + nx * side * 0.8, z + nz * side * 0.8)) continue;
          const y = t.height(x, z) + 0.05, fx = -nx * side, fz = -nz * side; // (facing the path)
          const kind = k % 7;
          if (kind === 0 || kind === 3 || kind === 5) {
            // a bench: green slats on two cast-iron sides, facing the path
            solid.box(x, y + 0.45, z, dx, dz, 0.85, 0.04, 0.22, BENCH);
            bench(col, x, y, z, fx, fz, 0.85, BENCH, IRON);
          } else if (kind === 2) {
            both((b) => b.add(CYL[1], place(x, y + 0.42, z, 0.22, 0.84, 0.22), WOOD)); // the barrel bin
            for (const h of [0.128, 0.713, 0.85]) col.add(CYL[1], place(x, y + h, z, 0.23, 0.049, 0.23), IRON);
            col.add(CYL[1], place(x, y + 0.879, z, 0.181, 0.012, 0.181), C("#211f1c"));
          } else if (kind === 6 && pk.lamps === "single") {
            // the Old City's lamp: a fluted black post, one lantern on top under a little crown
            col.add(OCT, place(x, y + 0.3, z, 0.12, 0.6, 0.12), IRON);
            col.add(CYL[1], place(x, y + 1.9, z, 0.055, 3.2, 0.055), IRON);
            col.add(OCT, place(x, y + 3.75, z, 0.17, 0.5, 0.17), LANTERN);
            col.add(new THREE.ConeGeometry(1, 1, 8), place(x, y + 4.12, z, 0.24, 0.28, 0.24), IRON);
          } else if (kind === 6) {
            col.add(CYL[1], place(x, y + 2.0, z, 0.06, 4.0, 0.06), IRON);
            col.box(x, y + 3.85, z, dx, dz, 0.5, 0.03, 0.03, IRON);
            for (const e of [-0.48, 0.48]) {
              col.add(OCT, place(x + dx * e, y + 3.62, z + dz * e, 0.13, 0.32, 0.13), LANTERN);
              col.add(CYL[0], place(x + dx * e, y + 3.83, z + dz * e, 0.16, 0.06, 0.16), IRON);
            }
          }
        }
      }
    }

    // ---- direction plates on their posts (the brown tourist signs), facing those coming the way they point
    const posts = pk.posts ?? [];
    if (posts.length) {
      const all = posts.flatMap((p) => p.plates.map((pl) => ({ pl, brown: p.style === "brown" })));
      const PW = 640, PH = 112, pq = new Quads();
      let idxp = 0;
      for (const post of posts) {
        const x = post.x / 10, z = post.z / 10, y = t.height(x, z) + 0.05;
        const b = THREE.MathUtils.degToRad(post.bearing), dx = Math.sin(b), dz = -Math.cos(b), rx = -dz, rz = dx; // (d: the way read; r: to the right)
        both((bb) => bb.add(CYL[1], place(x, y + 1.9, z, 0.05, 3.8, 0.05), C("#3a3d40")));
        post.plates.forEach((_, k) => {
          const i = idxp++, yTop = y + 3.6 - k * 0.42, yBot = yTop - 0.36, w = 1.7;
          const fx = x - dx * 0.07, fz = z - dz * 0.07, v1 = 1 - i / all.length, v0 = v1 - 1 / all.length;
          const a = -w + 0.25, bnd = a + w; // (all to the left of the post)
          pq.quad(new THREE.Vector3(fx + rx * a, yBot, fz + rz * a), new THREE.Vector3(fx + rx * bnd, yBot, fz + rz * bnd), new THREE.Vector3(fx + rx * bnd, yTop, fz + rz * bnd), new THREE.Vector3(fx + rx * a, yTop, fz + rz * a), 0, v0, 1, v1);
          col.box(x + rx * (a + bnd) / 2 + dx * 0.02, (yTop + yBot) / 2, z + rz * (a + bnd) / 2 + dz * 0.02, rx, rz, w / 2, 0.18, 0.03, C("#9ea3a7"));
        });
      }
      const cv = document.createElement("canvas");
      cv.width = PW; cv.height = PH * all.length;
      const c = cv.getContext("2d")!;
      all.forEach((e, i) => drawPlate(c, 0, i * PH, PW, PH, e.pl[0], e.pl[1], false, 0, e.brown, e.pl[2] ?? ""));
      this.group.add(pq.mesh(new THREE.MeshLambertMaterial({ map: tex(cv), side: THREE.DoubleSide })));
    }

    // ---- flowerbeds: tulips, red, yellow and white, in rows
    for (const bed of pk.beds ?? []) {
      const r: [number, number][] = [];
      for (let i = 0; i < bed.length; i += 2) r.push([bed[i] / 10, bed[i + 1] / 10]);
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of r) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
      const tulip = [C("#d7263d"), C("#f2c230"), C("#f4f1e8"), C("#e05a9c")];
      for (let x = x0; x <= x1; x += 0.32) for (let z = z0; z <= z1; z += 0.32) {
        if (!pointIn(x, z, r)) continue;
        const y = t.height(x, z), k = Math.floor((x - x0) / 1.3) % tulip.length;
        col.add(CYL[0], place(x, y + 0.15, z, 0.012, 0.3, 0.012), C("#3f7a35"));
        col.add(OCT, place(x, y + 0.34, z, 0.06, 0.1, 0.06), tulip[k]);
      }
    }

    // ---- a monument from its own model: the German Fountain at the head of the Hippodrome
    if (pk.monument?.kind === "almanCesmesi") {
      const mx = pk.monument.x / 10, mz = pk.monument.z / 10, my = t.height(mx, mz);
      almanCesmesi(col, mx, my, mz);
      solid.add(OCT, place(mx, my + 2.0, mz, 3.6, 4.0, 3.6), C("#e8e2d4"));
    }

    // ---- models round the Basilica Cistern's entrance
    const lineRopes: number[] = [];
    // (the lowest ground under a building's plan, so it stands on its downhill side)
    const low = (x: number, z: number, r: number) => { let y = Infinity; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) y = Math.min(y, t.height(x + i * r, z + j * r)); return y; };
    for (const m of pk.monuments ?? []) {
      const mx = m.x / 10, mz = m.z / 10, my = t.height(mx, mz), b = THREE.MathUtils.degToRad(m.bearing), fx = Math.sin(b), fz = -Math.cos(b);
      if (m.kind === "stAntoine") {
        const y = low(mx, mz, 14);
        stAntoine(col, mx, y, mz, m.bearing);
        solid.box(mx, y + 10, mz, fx, fz, 23, 10, 9.5, C("#a24c36"));
      } else if (m.kind === "cicekPasaji") {
        const y = low(mx, mz, 14), face = cicekPasaji(col, mx, y, mz, m.bearing, 25, 43);
        solid.box(mx, y + 10, mz, fx, fz, 21.5, 10, 12.5, C("#e3d3b3"));
        const cv = document.createElement("canvas");
        cv.width = 512; cv.height = 64;
        const c = cv.getContext("2d")!;
        c.fillStyle = "#e3d3b3"; c.fillRect(0, 0, 512, 64);
        c.fillStyle = "#3a2a1c"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "700 44px Georgia, serif";
        c.fillText("ÇİÇEK PASAJI", 256, 34);
        const hw = face.w / 2, rx = face.nz, rz = -face.nx, q = new Quads();
        q.quad(new THREE.Vector3(face.cx - rx * hw, face.y0, face.cz - rz * hw), new THREE.Vector3(face.cx + rx * hw, face.y0, face.cz + rz * hw),
          new THREE.Vector3(face.cx + rx * hw, face.y1, face.cz + rz * hw), new THREE.Vector3(face.cx - rx * hw, face.y1, face.cz - rz * hw), 0, 0, 1, 1);
        this.group.add(q.mesh(new THREE.MeshLambertMaterial({ map: tex(cv) })));
      } else if (m.kind === "taksimMosque") {
        const y = low(mx, mz, 16);
        taksimMosque(col, mx, y, mz, m.bearing);
        solid.box(mx, y + 8.5, mz, fx, fz, 15, 8.5, 15, C("#ece6da"));
        solid.add(CYL[1], place(mx, y + 20, mz, 10.6, 6, 10.6), C("#ece6da"));
        solid.box(mx - fx * 2, y + 4.5, mz - fz * 2, fx, fz, 12, 4.5, 45, C("#ece6da"));
      } else if (m.kind === "maksem") {
        const y = low(mx, mz, 4);
        maksem(col, mx, y, mz);
        solid.add(OCT, place(mx, y + 3.5, mz, 4.5, 7, 4.5), C("#d9cdb6"));
      } else if (m.kind === "galataSquare") {
        const r: [number, number][] = [];
        for (let k = 0; k < 40; k++) r.push([mx + Math.cos((k / 40) * Math.PI * 2) * 26, mz + Math.sin((k / 40) * Math.PI * 2) * 26]);
        this.pave(r, "galata");
      } else if (m.kind === "flagLine" && m.line && m.line.length >= 4) {
        this.flagLine(m.line, col, solid, flagQ, lineRopes);
      } else if (m.kind === "geziTerrace" && m.line) {
        this.terrace(m.line, mx, mz, fx, fz, col, solid);
      } else if (m.kind === "cistern") {
        const face = cisternEntrance(col, mx, my, mz, m.bearing);
        solid.box(mx, my + 2.3, mz, -fz, fx, 5.5, 2.3, 3.8, C("#e6dccb"));
        // its name over the door
        const cv = document.createElement("canvas");
        cv.width = 512; cv.height = 100;
        const c = cv.getContext("2d")!;
        c.fillStyle = "#e6dccb"; c.fillRect(0, 0, 512, 100);
        c.fillStyle = "#5a2e1a"; c.textAlign = "center"; c.textBaseline = "middle";
        c.font = "700 40px Georgia, serif"; c.fillText("YEREBATAN SARNICI", 256, 36);
        c.font = "500 24px Georgia, serif"; c.fillText("BASILICA CISTERN", 256, 76);
        const hw = face.w / 2, rx = face.nz, rz = -face.nx, q = new Quads();
        q.quad(new THREE.Vector3(face.cx - rx * hw, face.y0, face.cz - rz * hw), new THREE.Vector3(face.cx + rx * hw, face.y0, face.cz + rz * hw),
          new THREE.Vector3(face.cx + rx * hw, face.y1, face.cz + rz * hw), new THREE.Vector3(face.cx - rx * hw, face.y1, face.cz - rz * hw), 0, 0, 1, 1);
        this.group.add(q.mesh(new THREE.MeshLambertMaterial({ map: tex(cv) })));
      } else if (m.kind === "palace") {
        ibrahimPasaPalace(col, mx, my, mz, m.bearing);
        solid.box(mx, my + 5, mz, -fz, fx, 36, 5, 7.5, C("#c9bda6"));
      } else if (m.kind === "tramStop") {
        tramStop(col, mx, my, mz, m.bearing);
        solid.box(mx, my + 0.17, mz + 0, fx, fz, 20, 0.18, 1.5, C("#a9a49b"));
        // the stop's name on the shelter's board, facing the track
        const rx = Math.cos(b), rz = Math.sin(b); // (to the platform's right, away from the track)
        const cx = mx + rx * 1.15 - rx * 0.05, cz = mz + rz * 1.15 - rz * 0.05, y0 = my + 0.35 + 2.75, y1 = y0 + 0.4;
        const cv = document.createElement("canvas");
        cv.width = 512; cv.height = 64;
        const c = cv.getContext("2d")!;
        c.fillStyle = "#1f3a63"; c.fillRect(0, 0, 512, 64);
        c.fillStyle = "#ffffff"; c.font = "700 40px 'Helvetica Neue', Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(m.name ?? "", 256, 34);
        const q = new Quads(), hw = 1.55;
        // (read from the track: left to right runs back along the platform)
        q.quad(new THREE.Vector3(cx + fx * hw, y0, cz + fz * hw), new THREE.Vector3(cx - fx * hw, y0, cz - fz * hw), new THREE.Vector3(cx - fx * hw, y1, cz - fz * hw), new THREE.Vector3(cx + fx * hw, y1, cz + fz * hw), 0, 0, 1, 1);
        this.group.add(q.mesh(new THREE.MeshLambertMaterial({ map: tex(cv) })));
      } else if (m.kind === "republic") {
        republicMonument(col, mx, my, mz, m.bearing);
        solid.add(CYL[1], place(mx, my + 1.75, mz, 5.1, 3.5, 5.1), C("#cdc3b2"));
        solid.box(mx, my + 9.0, mz, fx, fz, 1.5, 5.6, 2.5, C("#a26f5a"));
      } else if (m.kind === "tunel") {
        tunelLattice(col, mx, my, mz);
        solid.add(CYL[1], place(mx, my + 3.7, mz, 1.1, 7.4, 1.1), C("#26292c"));
      } else if (m.kind === "gsGate") {
        galatasarayGate(col, mx, my, mz, m.bearing);
        solid.box(mx, my + 3, mz, -fz, fx, 4.4, 3, 0.8, C("#eeeae0"));
        // the railing along the school's front: a low stone wall, black iron bars with spear tops, stone pillars
        // with urns every few metres (not across the gate)
        if (m.line) for (let i = 2; i < m.line.length; i += 2) {
          const ax = m.line[i - 2] / 10, az = m.line[i - 1] / 10, bx = m.line[i] / 10, bz = m.line[i + 1] / 10;
          const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
          for (let s2 = 0; s2 < len; s2 += 0.5) {
            const l = Math.min(0.5, len - s2), x = ax + dx * (s2 + l / 2), z = az + dz * (s2 + l / 2);
            if (Math.hypot(x - mx, z - mz) < 4.6) continue;
            const y = t.height(x, z);
            [col, solid].forEach((bb) => bb.box(x, y + 0.35, z, dx, dz, l / 2 + 0.01, 0.55, 0.3, C("#e4ded0")));
            col.box(x, y + 0.92, z, dx, dz, l / 2 + 0.01, 0.04, 0.34, C("#d2cbbb"));
            col.box(x, y + 1.9, z, dx, dz, 0.02, 0.95, 0.02, IRON);
            col.box(x, y + 2.9, z, dx, dz, 0.035, 0.08, 0.035, IRON);
            solid.box(x, y + 1.9, z, dx, dz, l / 2, 0.95, 0.05, IRON);
            col.box(x, y + 2.72, z, dx, dz, l / 2 + 0.01, 0.03, 0.025, IRON);   // (the top rail, the spear tips over it)
            col.box(x, y + 1.1, z, dx, dz, l / 2 + 0.01, 0.03, 0.025, IRON);
            if (Math.round(s2 * 2) % 14 === 0) {
              col.box(x, y + 1.6, z, dx, dz, 0.35, 1.6, 0.35, C("#eeeae0"));
              col.box(x, y + 3.3, z, dx, dz, 0.42, 0.12, 0.42, C("#d6d0c2"));
              col.add(OCT, place(x, y + 3.7, z, 0.22, 0.6, 0.22), C("#eeeae0"));
            }
          }
        }
      } else if (m.kind === "akm") {
        const faces = akmBuilding(col, mx, my, mz, m.bearing, 120, 76);
        solid.box(mx, my + 13, mz, fx, fz, 60, 13, 38, C("#7d8b94"));
        // the lattice: pale aluminium frames in staggered rows, the blue-grey glass behind
        const cv = document.createElement("canvas");
        cv.width = 512; cv.height = 256;
        const c = cv.getContext("2d")!;
        c.fillStyle = "#d7dadb"; c.fillRect(0, 0, 512, 256);
        const glass = ["#5f7d93", "#6b8aa0", "#58758b", "#7494a9"];
        for (let row = 0; row < 8; row++) for (let k = -1; k < 9; k++) {
          const w = 46 + ((row * 3 + k) % 3) * 6, x0 = k * 64 + (row % 2) * 32 + 6;
          c.fillStyle = glass[(row * 5 + k * 3 + 8) % 4]; c.fillRect(x0, row * 32 + 6, w, 22);
        }
        const lt = tex(cv); lt.wrapS = lt.wrapT = THREE.RepeatWrapping;
        const q = new Quads();
        for (const f of faces) {
          const rx = f.nz, rz = -f.nx, hw = f.w / 2, ox = f.cx + f.nx * 0.12, oz = f.cz + f.nz * 0.12;
          q.quad(new THREE.Vector3(ox - rx * hw, f.y0, oz - rz * hw), new THREE.Vector3(ox + rx * hw, f.y0, oz + rz * hw),
            new THREE.Vector3(ox + rx * hw, f.y1, oz + rz * hw), new THREE.Vector3(ox - rx * hw, f.y1, oz - rz * hw), 0, 0, f.w / 16, (f.y1 - f.y0) / 8);
        }
        this.group.add(q.mesh(new THREE.MeshLambertMaterial({ map: lt })));
      } else if (m.kind === "flagpole") {
        const h = 42;
        bigFlagpole(col, mx, my, mz, h);
        solid.add(CYL[1], place(mx, my + 1, mz, 1.2, 2, 1.2), C("#b9b2a6"));
        // the great flag, flying out from the pole's top (the way the pole's bearing points)
        const w = 12, hh = 8, rx = Math.sin(b), rz = -Math.cos(b), top = my + h - 0.5;
        flagQ.quad(new THREE.Vector3(mx, top - hh, mz), new THREE.Vector3(mx + rx * w, top - hh - 0.6, mz + rz * w), new THREE.Vector3(mx + rx * w, top - 0.6, mz + rz * w), new THREE.Vector3(mx, top, mz), 0, 0, 0.5, 1);
      } else if (m.kind === "waterTower") {
        waterTower(col, mx, my, mz, m.bearing);
        solid.box(mx, my + 5, mz, -fz, fx, 1.6, 5, 1.7, RUBBLE_C);
      } else if (m.kind === "atm") {
        atmPavilion(col, mx, my, mz, m.bearing);
        solid.box(mx, my + 1.3, mz, -fz, fx, 3.2, 1.3, 0.8, C("#9aa0a6"));
      } else {
        boothWithBed(col, mx, my, mz, m.bearing);
        solid.box(mx, my + 1.25, mz, -fz, fx, 0.9, 1.25, 0.9, C("#e9e4d8"));
      }
    }

    // ---- the tram line's tall lamp posts: two curled arms, a lamp under a dome at the end of each
    if (pk.tramLamps) {
      const [[x0, z0], [x1, z1]] = pk.tramLamps.map(([x, z]) => [x / 10, z / 10]);
      const bx0 = Math.min(x0, x1), bx1 = Math.max(x0, x1), bz0 = Math.min(z0, z1), bz1 = Math.max(z0, z1);
      for (const pr of profiles) {
        if (pr.c !== 5) continue;
        let next = 8;
        for (let i = 1; i < pr.pts.length; i++) {
          const [ax, az] = pr.pts[i - 1], [bx, bz] = pr.pts[i], len = Math.hypot(bx - ax, bz - az);
          if (len < 0.01) continue;
          const dx = (bx - ax) / len, dz = (bz - az) / len;
          for (; next < pr.along[i]; next += 28) {
            const u = (next - pr.along[i - 1]) / len, x = ax + dx * u * len + -dz * 2.6, z = az + dz * u * len + dx * 2.6;
            if (x < bx0 || x > bx1 || z < bz0 || z > bz1) continue;
            const y = t.height(x, z);
            col.add(OCT, place(x, y + 0.35, z, 0.16, 0.7, 0.16), IRON);
            col.add(CYL[1], place(x, y + 3.5, z, 0.07, 6.4, 0.07), IRON);
            col.add(OCT, place(x, y + 6.8, z, 0.06, 0.5, 0.06), IRON);
            for (const sg of [-1, 1]) {
              const ex = x + dx * sg * 0.75, ez = z + dz * sg * 0.75;
              col.box(x + dx * sg * 0.38, y + 6.35, z + dz * sg * 0.38, dx, dz, 0.38, 0.03, 0.03, IRON);
              col.add(OCT, place(ex, y + 6.1, ez, 0.16, 0.3, 0.16), LANTERN);
              col.add(DOME_S, place(ex, y + 6.25, ez, 0.26, 0.16, 0.26), IRON);
            }
            solid.box(x, y + 3.5, z, dx, dz, 0.1, 3.5, 0.1, IRON);
          }
        }
      }
    }

    // ---- the area's paving: the Hippodrome's pale stone crossed by dark bands
    if (pk.paving && ring.length > 2) this.pave(ring, pk.paving);

    // ---- flags strung through the trees round the plaza and over the paths
    const trees: [number, number][] = [];
    for (let i = 0; i < idx.trees.length; i += 3) {
      const x = idx.trees[i] / 10, z = idx.trees[i + 1] / 10;
      if (inPark(x, z) && !wet(x, z)) trees.push([x, z]);
    }
    const ropes: number[] = [...lineRopes];
    const used = new Set<number>();
    // (Kuğulu Park's, round its statue's plaza: not every park or square with trees has them)
    const centre = pk.statue ? [pk.statue.x / 10, pk.statue.z / 10] : null;
    if (centre) {
      // the trees nearest the plaza, each tied to its nearest untied neighbour
      const near = trees.map((p, i) => ({ p, i, d: Math.hypot(p[0] - centre[0], p[1] - centre[1]) })).filter((q) => q.d < 45).sort((a, b) => a.d - b.d).slice(0, 18);
      for (const a of near) {
        let best: (typeof near)[number] | null = null, bd = Infinity;
        for (const b of near) {
          if (b.i === a.i || used.has(b.i * 1000 + a.i)) continue;
          const d = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
          if (d > 6 && d < 24 && d < bd) { bd = d; best = b; }
        }
        if (!best) continue;
        used.add(a.i * 1000 + best.i);
        const [ax, az] = a.p, [bx, bz] = best.p, span = bd;
        const ya = t.height(ax, az) + 5.2, yb = t.height(bx, bz) + 5.2, sag = span * 0.08;
        const pt = (u: number) => new THREE.Vector3(ax + (bx - ax) * u, ya + (yb - ya) * u - sag * 4 * u * (1 - u), az + (bz - az) * u);
        for (let i = 0; i < 16; i++) ropes.push(...pt(i / 16).toArray(), ...pt((i + 1) / 16).toArray());
        const dx = (bx - ax) / span, dz = (bz - az) / span, nF = Math.floor(span / 0.85);
        for (let i = 0; i < nF; i++) {
          const u = (i + 0.5) / nF, c = pt(u), kind = (i + a.i) % 4;
          if (kind === 3) { // a coloured pennant, a triangle
            const hx = dx * 0.25, hz = dz * 0.25, cu = ((i + a.i) % 5) / 5;
            pennQ.quad(new THREE.Vector3(c.x, c.y - 0.5, c.z), new THREE.Vector3(c.x + 0.001, c.y - 0.5, c.z), new THREE.Vector3(c.x + hx, c.y, c.z + hz), new THREE.Vector3(c.x - hx, c.y, c.z - hz), cu + 0.1, 0, cu + 0.1, 1);
          } else {
            const turkish = kind !== 1, hx = dx * 0.32, hz = dz * 0.32;
            flagQ.quad(new THREE.Vector3(c.x - hx, c.y - 0.42, c.z - hz), new THREE.Vector3(c.x + hx, c.y - 0.42, c.z + hz), new THREE.Vector3(c.x + hx, c.y, c.z + hz), new THREE.Vector3(c.x - hx, c.y, c.z - hz), turkish ? 0 : 0.5, 0, turkish ? 0.5 : 1, 1);
          }
        }
      }
    }

    // ---- build
    const fcv = document.createElement("canvas");
    fcv.width = 384; fcv.height = 128;
    const fc = fcv.getContext("2d")!;
    drawFlag(fc, 0, 0, 192, 128, true); drawFlag(fc, 192, 0, 192, 128, false);
    const pcv = document.createElement("canvas");
    pcv.width = 320; pcv.height = 8;
    const pc = pcv.getContext("2d")!;
    ["#e30a17", "#1f5fbf", "#f2c230", "#2e9e5b", "#ffffff"].forEach((h, i) => { pc.fillStyle = h; pc.fillRect(i * 64, 0, 64, 8); });
    const dbl = { side: THREE.DoubleSide } as const;
    const meshes = [
      flagQ.mesh(new THREE.MeshLambertMaterial({ map: tex(fcv), ...dbl })),
      pennQ.mesh(new THREE.MeshLambertMaterial({ map: tex(pcv), ...dbl })),
      new THREE.Mesh(col.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })),
    ];
    for (const m of meshes) m.castShadow = true;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.Float32BufferAttribute(ropes, 3));
    this.group.add(...meshes, new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: "#3a3a3a" })));
  }

  /** Paves an outline: 2 m squares inside it, each corner on the ground, under one stone texture with dark bands. */
  private pave(ring: [number, number][], style: "hippodrome" | "galata" | "hacibayram") {
    const t = this.t;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    const S = 1, pos: number[] = [], uv: number[] = []; // (1 m squares: a fine edge along the outline)
    const v = (x: number, z: number) => { pos.push(x, t.height(x, z) + 0.06, z); uv.push(x / 24, z / 24); };
    for (let x = x0; x < x1; x += S) for (let z = z0; z < z1; z += S) {
      if (!pointIn(x + S / 2, z + S / 2, ring)) continue;
      // (wound to face up)
      v(x, z); v(x, z + S); v(x + S, z + S); v(x, z); v(x + S, z + S); v(x + S, z);
    }
    const cv = document.createElement("canvas");
    cv.width = cv.height = 512;
    const c = cv.getContext("2d")!;
    if (style === "hippodrome") {
      c.fillStyle = "#d4d0c8"; c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) { c.fillStyle = (i * 7 + j * 3) % 5 ? "#cfcbc2" : "#c8c3ba"; c.fillRect(i * 16 + 1, j * 16 + 1, 14, 14); }
      c.strokeStyle = "#6f6d6a"; c.lineWidth = 22;
      // (the dark bands cross on the diagonal, a lattice of big diamonds)
      for (const sg of [1, -1]) { c.beginPath(); c.moveTo(0, sg > 0 ? 0 : 512); c.lineTo(512, sg > 0 ? 512 : 0); c.stroke(); }
    } else if (style === "hacibayram") {
      // Hacı Bayram's square: large pale grey slabs, a grid of dark grey bands, small dark squares set between
      c.fillStyle = "#c4c1ba"; c.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { c.fillStyle = (i * 5 + j * 3) % 4 ? "#c9c6bf" : "#bdbab3"; c.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); }
      c.fillStyle = "#6f6e6b";
      for (let k = 0; k < 2; k++) { c.fillRect(k * 256, 0, 10, 512); c.fillRect(0, k * 256, 512, 10); }
      c.fillStyle = "#5e5d5a";
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) c.fillRect(64 + i * 128 - 9, 64 + j * 128 - 9, 18, 18);
    } else {
      // Galata: small grey-brown granite setts, crossed by bands of red brick laid in a grid
      c.fillStyle = "#6f675d"; c.fillRect(0, 0, 512, 512);
      const setts = ["#8d8478", "#9a9184", "#7f776c", "#948a7c", "#857d71"];
      for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { c.fillStyle = setts[(i * 13 + j * 7 + ((i * j) % 3)) % 5]; c.fillRect(i * 8 + (j % 2) * 4, j * 8 + 1, 7, 6); }
      c.fillStyle = "#9c4a35";
      for (let k = 0; k < 4; k++) { c.fillRect(k * 128, 0, 14, 512); c.fillRect(0, k * 128, 512, 14); }
      c.fillStyle = "#b45a40";
      for (let k = 0; k < 4; k++) for (let i = 0; i < 64; i++) { c.fillRect(k * 128 + 1, i * 8 + 1, 12, 3); c.fillRect(i * 8 + 1, k * 128 + 1, 3, 12); }
    }
    const pt = tex(cv); pt.wrapS = pt.wrapT = THREE.RepeatWrapping;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: pt, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.receiveShadow = true;
    this.group.add(m);
  }

  /**
   * A string of Turkish flags across a square: a tall white mast at each end of `line` (decimetres), the line
   * sagging between their tops, a flag hanging from it every couple of metres.
   */
  private flagLine(line: number[], col: Builder, solid: Builder, flagQ: Quads, ropes: number[]) {
    const t = this.t, MAST = 15, MAST_C = C("#e6e8ea");
    const ax = line[0] / 10, az = line[1] / 10, bx = line[line.length - 2] / 10, bz = line[line.length - 1] / 10;
    for (const [x, z] of [[ax, az], [bx, bz]]) {
      const y = t.height(x, z);
      col.add(CYL[1], place(x, y + 0.3, z, 0.35, 0.6, 0.35), C("#9a9690"));
      col.add(CYL[1], place(x, y + MAST / 2, z, 0.14, MAST, 0.14), MAST_C);
      col.add(OCT, place(x, y + MAST + 0.15, z, 0.2, 0.3, 0.2), C("#c9a24a"));
      solid.add(CYL[1], place(x, y + MAST / 2, z, 0.2, MAST, 0.2), MAST_C);
    }
    const span = Math.hypot(bx - ax, bz - az), ya = t.height(ax, az) + MAST - 0.4, yb = t.height(bx, bz) + MAST - 0.4, sag = Math.min(3.5, span * 0.05);
    const pt = (u: number) => new THREE.Vector3(ax + (bx - ax) * u, ya + (yb - ya) * u - sag * 4 * u * (1 - u), az + (bz - az) * u);
    for (let i = 0; i < 24; i++) ropes.push(...pt(i / 24).toArray(), ...pt((i + 1) / 24).toArray());
    const dx = (bx - ax) / span, dz = (bz - az) / span, n = Math.floor(span / 2.1);
    for (let i = 1; i < n; i++) {
      const c = pt(i / n), hx = dx * 0.8, hz = dz * 0.8;
      flagQ.quad(new THREE.Vector3(c.x - hx, c.y - 1.1, c.z - hz), new THREE.Vector3(c.x + hx, c.y - 1.1, c.z + hz), new THREE.Vector3(c.x + hx, c.y, c.z + hz), new THREE.Vector3(c.x - hx, c.y, c.z - hz), 0, 0, 0.5, 1);
    }
  }

  /**
   * Gezi Park's edge over Taksim Square: the terrace wall with a white stone balustrade along `line`
   * (decimetres), the broad flight of steps up into the park at (sx, sz) climbing along (fx, fz), and the row
   * of red ticket kiosks at the foot of the wall.
   */
  private terrace(line: number[], sx: number, sz: number, fx: number, fz: number, col: Builder, solid: Builder) {
    const t = this.t, STONE = C("#e9e5dc"), STONE_D = C("#cfcac0"), WALL = C("#bdb6aa"), STEPW = 22, STEPD = 10;
    const pts: [number, number][] = [];
    for (let i = 0; i < line.length; i += 2) pts.push([line[i] / 10, line[i + 1] / 10]);
    let kiosks = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.3) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      let nx = -dz, nz = dx;
      if (nx * fx + nz * fz < 0) { nx = -nx; nz = -nz; }          // (n: into the park)
      for (let s = 0; s < len; s += 2) {
        const l = Math.min(2, len - s), x = ax + dx * (s + l / 2), z = az + dz * (s + l / 2);
        if (Math.hypot(x - sx, z - sz) < STEPW / 2 + 0.5) continue;
        const yo = t.height(x - nx * 3, z - nz * 3), yi = t.height(x + nx * 3, z + nz * 3), top = Math.max(yi, yo + 0.4);
        [col, solid].forEach((bb) => bb.box(x, (yo - 0.5 + top) / 2, z, dx, dz, l / 2 + 0.02, (top - yo + 0.5) / 2, 0.35, WALL));
        col.box(x, top + 0.08, z, dx, dz, l / 2 + 0.02, 0.08, 0.3, STONE_D);
        for (let k = 0; k < 5; k++) { const u = s + (k + 0.5) * (l / 5); col.add(CYL[1], place(ax + dx * u, top + 0.5, az + dz * u, 0.09, 0.75, 0.09), STONE); }
        col.box(x, top + 0.95, z, dx, dz, l / 2 + 0.02, 0.09, 0.22, STONE);
        solid.box(x, top + 0.5, z, dx, dz, l / 2, 0.5, 0.2, STONE);
        // the kiosks along the foot of the wall's first stretch
        if (kiosks < 7 && i === 1 && s >= 4) {
          kiosks++;
          const kx = x - nx * 1.6, kz = z - nz * 1.6, ky = t.height(kx, kz);
          [col, solid].forEach((bb) => bb.box(kx, ky + 1.3, kz, dx, dz, 0.95, 1.3, 0.9, C("#b72b2b")));
          col.box(kx - nx * 0.91, ky + 1.55, kz - nz * 0.91, dx, dz, 0.7, 0.35, 0.02, C("#2a3138"));
          col.box(kx, ky + 2.68, kz, dx, dz, 1.05, 0.08, 1.0, C("#f1f1ef"));
        }
      }
    }
    // the steps: a broad flight from the square up to the park, stone cheeks either side
    const rx = -fz, rz = fx;
    const y0 = t.height(sx - fx * (STEPD / 2 + 1), sz - fz * (STEPD / 2 + 1)), y1 = Math.max(t.height(sx + fx * (STEPD / 2 + 1), sz + fz * (STEPD / 2 + 1)), y0 + 1.2);
    const N = Math.max(6, Math.round((y1 - y0) / 0.16)), tread = STEPD / N;
    for (let k = 0; k < N; k++) {
      const h = (y1 - y0) * ((k + 1) / N), cx = sx + fx * (-STEPD / 2 + (k + 0.5) * tread), cz = sz + fz * (-STEPD / 2 + (k + 0.5) * tread);
      [col, solid].forEach((bb) => bb.box(cx, y0 - 0.25 + (h + 0.25) / 2, cz, fx, fz, tread / 2 + 0.01, (h + 0.25) / 2, STEPW / 2, k % 2 ? STONE_D : STONE));
    }
    for (const sg of [-1, 1]) {
      const cx = sx + rx * sg * (STEPW / 2 + 0.3), cz = sz + rz * sg * (STEPW / 2 + 0.3);
      [col, solid].forEach((bb) => bb.box(cx, (y0 + y1) / 2 + 0.2, cz, fx, fz, STEPD / 2, (y1 - y0) / 2 + 0.7, 0.3, WALL));
    }
  }

  private jets: { mesh: THREE.Mesh; h: number; t: number }[] = [];

  /** A fountain jet: a white column rising from the water, falling back in a wider plume. */
  private jet(x: number, y: number, z: number, h: number, r: number) {
    const mat = new THREE.MeshLambertMaterial({ color: "#f4f8fb", transparent: true, opacity: 0.78, emissive: "#9fb4c4", emissiveIntensity: 0.25, depthWrite: false });
    const g = new THREE.Group();
    const column = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r, h, 10, 1, true).translate(0, h / 2, 0), mat);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(r * 3.2, h * 0.55, 12, 1, true).translate(0, h * 0.72, 0), mat);
    const foam = new THREE.Mesh(new THREE.CylinderGeometry(r * 3.4, r * 4, 0.25, 14).translate(0, 0.12, 0), mat);
    g.add(column, plume, foam);
    g.position.set(x, y, z);
    this.group.add(g);
    this.jets.push({ mesh: column, h, t: Math.random() * 10 });
  }

  /** The jets breathe a little. */
  update(dt: number) {
    for (const j of this.jets) {
      j.t += dt;
      j.mesh.scale.y = 1 + 0.05 * Math.sin(j.t * 2.3) + 0.03 * Math.sin(j.t * 5.1);
    }
  }
}
