import * as THREE from "three";
import { MapControls } from "./engine/mapControls";
import { makeFacadeMaterial } from "./engine/facade";
import { Quality, TIERS, isTouch, type Tier, type TierName } from "./engine/quality";
import { HORIZON, makeSky } from "./engine/sky";
import { GroundLight } from "./engine/groundLight";
import { makeWater } from "./engine/water";
import { loadIndex, loadTerrain, type CityIndex, type HotspotData, type Terrain } from "./world/data";
import { makePonds, makePortals, makeQuays, makeRoads, makeTerrainMesh, surfaceHeight, type StreetCells } from "./world/ground";
import { Trees } from "./world/trees";
import { Swans } from "./life/animals";
import { Game } from "./game/game";
import { WalkSpace } from "./life/walks";
import { Life } from "./life/life";
import { Dressing } from "./life/dressing";
import { OuterCity } from "./world/outer";
import { releaseAfterUpload } from "./world/geom";
import { audio } from "./audio/audio";
import { Play } from "./play/play";
import { AutoPilot } from "./play/auto";
import { pointIn } from "./world/footprint";
import { Photo, locative } from "./play/photo";
import { loadLandMask, type LandMask } from "./world/landmask";
import { makeFeatures } from "./world/features";
import { featureModels, placeLandmarks } from "./world/landmarks";
import { Streets } from "./world/streets";
import { TileManager } from "./world/tiles";
import { setBazaar } from "./world/bazaar";
import { Furniture } from "./world/furniture";
import { makeSigns } from "./world/signs";
import { HeroStreets } from "./world/hero";
import { Parks } from "./world/parks";
import { getLang, onLang, t } from "./ui/i18n";
import { icon } from "./ui/icons";
import { setDiscoveryCity, toast } from "./play/discoveries";
import { Hud } from "./ui/hud";
import { Minimap } from "./ui/minimap";
import { CITIES, pickCity } from "./ui/picker";

const QS = new URLSearchParams(location.search);
/** The city in the address: /istanbul, /ankara (or ?city=…); none: the Turkey map picker chooses. */
function cityFromUrl(): string | null {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const seg = location.pathname.slice(base.length).split("/").filter(Boolean)[0]?.toLowerCase();
  const id = QS.get("city") ?? seg ?? null;
  return id && CITIES.some((c) => c.id === id) ? id : null;
}
let CITY = cityFromUrl() ?? "";
const DEBUG = QS.has("debug");
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

// ---------- renderer, scene, camera ----------
const quality = new Quality();
const canvas = $<HTMLCanvasElement>("#view");

// (phones draw at a higher pixel ratio instead of multisampling: sharper, for about the same memory)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch && quality.tier.name !== "lowest", powerPreference: "high-performance" });
// the GPU lost (a phone that freed it while the tab slept): what was released after upload cannot go back up, so start afresh
canvas.addEventListener("webglcontextlost", () => location.reload());
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = HORIZON;
scene.fog = new THREE.Fog(HORIZON, 3000, 12000);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 2, 30000);
const controls = new MapControls(camera, canvas);
controls.maxPolarAngle = THREE.MathUtils.degToRad(86);
controls.minDistance = 20;
controls.maxDistance = 22000;

const SUN_DIR = new THREE.Vector3(-0.61, 0.66, 0.44).normalize(); // afternoon sun from the south-west
scene.add(new THREE.HemisphereLight("#d7e8ff", "#c2a18a", 1.62));
const sun = new THREE.DirectionalLight("#ffe5bd", 2.56);
sun.shadow.intensity = 0.88;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
const sky = makeSky(SUN_DIR);
scene.add(sun, sun.target, sky);
const water = makeWater(SUN_DIR, HORIZON);
scene.add(water.mesh);

function applyTier(tr: Tier) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? tr.touchPixelRatio : tr.pixelRatio));
  sun.castShadow = tr.shadows > 0;
  if (tr.shadows && sun.shadow.mapSize.x !== tr.shadows) {
    sun.shadow.map?.dispose();
    (sun.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
    sun.shadow.mapSize.set(tr.shadows, tr.shadows);
  }
  const fog = scene.fog as THREE.Fog;
  fog.far = tr.fogFar;
  fog.near = tr.fogFar * 0.22;
  tiles?.setTier(tr);
  outer?.setTier(tr);
  dressing?.setTier(tr);
  life?.people.figures.setTier(tr);
}

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- UI ----------
let idx: CityIndex;
let terrain: Terrain;
let tiles: TileManager | undefined;
let trees: Trees | undefined;
let terrainMesh: THREE.Group | undefined;
let groundLight: GroundLight | undefined;
let game: Game | undefined;
let life: Life | undefined;
let dressing: Dressing | undefined;
let minimap: Minimap | undefined;
let swans: Swans | undefined;
let signs: THREE.Group | null = null;
let outer: OuterCity | null = null;
let land: LandMask | null = null;
let landP: Promise<LandMask>;
let play: Play | undefined;
// street-level pieces still to make after the city shows (one a frame)
const later: (() => void)[] = [];
let revealAt: THREE.Vector3 | null = null;
let laterFrom = Infinity;
let walksReady = false;
let prepareWalks: Promise<void>;
let streetCells: StreetCells | null = null;
const REVEAL_R = 600; // m around the glide's end that stand before the city shows (the rest rises in during the glide)
/** Makes what is left of the street-level pieces, a frame each (before Badem is dropped in). */
async function finishDetails() {
  await prepareWalks;
  land ??= await landP; // (ferries dock clear of the piers with it)
  while (later.length) { later.shift()!(); await new Promise((r) => requestAnimationFrame(r)); }
}
let auto: AutoPilot | undefined;
// photo mode (P) and the album (V)
const photo = new Photo({
  renderer, camera, controls,
  game: () => game,
  idx: () => idx,
  showOnMap: (cam, target) => { fly = { from: [camera.position.clone(), controls.target.clone()], to: [cam, target], t: 0, dur: 2.2 }; },
});
const loader = Hud.loader();
const progress = loader.progress;
quality.onChange(applyTier);

const hud = new Hud({
  onPlace: (i) => {
    // while playing, a sight puts Badem there; a wide view leaves the game and flies out to it
    const h = idx.hotspots[i];
    if (game?.active && h.at) {
      hud.closeSheet();
      hud.setActivePlace(i);
      void game.enter(new THREE.Vector3(h.pos[0], terrain.height(h.pos[0], h.pos[1]), h.pos[1])).then((ok) => { if (ok) auto?.replan(); });
      return;
    }
    if (game?.active) game.exit();
    goTo(i);
  },
  onExitGame: () => game?.exit(),
  onPhoto: () => photo.toggle(),
  onRoam: () => auto?.toggle(),
  onAlbum: () => void photo.openAlbum(),
  onChangeCity: () => { location.href = import.meta.env.BASE_URL; }, // back to the map of Turkey
}, quality);

let heroGroup: THREE.Group | null = null;
let parkGroup: Parks | null = null;
let vendorT = 10 + Math.random() * 30; // seconds to the seller's next call (below 0: calling)
let crowdT = 0, crowdN = 0;
let carsN = 0, passT = 0;
let pondCentres: THREE.Vector3[] = [];
let musicians: { pos: THREE.Vector3; r: number }[] = []; // street musicians' spots (heard within r)

function renderText() {
  // ("Badem İstanbul'da", "Badem in Istanbul")
  if (idx) document.title = getLang() === "tr" ? `Badem ${locative(idx.name.tr)}` : `Badem in ${idx.name.en}`;
  game?.input.label();
}
onLang(renderText);

// ---------- play as Badem ----------
let downAt: [number, number] | null = null;
let entering = false;
let pointers = 0, multi = false; // a pinch is not a tap
canvas.addEventListener("pointerdown", (e) => { pointers++; if (pointers > 1) multi = true; else { multi = false; downAt = [e.clientX, e.clientY]; } });
addEventListener("pointercancel", () => (pointers = Math.max(0, pointers - 1)));
addEventListener("pointerup", () => (pointers = Math.max(0, pointers - 1)), true);
canvas.addEventListener("pointerup", async (e) => {
  if (multi) return;
  // a tap on the map (not a drag) drops Badem there while exploring
  if (document.body.dataset.mode !== "explore" || photo.active || entering || !downAt || !game || !tiles || !terrainMesh) return;
  if (e.button !== 0) return;
  if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return; // that was a drag
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const targets = [...terrainMesh.children, ...tiles.group.children.filter((m) => m.visible)];
  const hit = ray.intersectObjects(targets, false)[0];
  if (!hit) return;
  fly = null;
  hud.closeSheet();
  entering = true;
  let ok = false;
  try { if (later.length) await finishDetails(); ok = await game.enter(hit.point); } finally { entering = false; }
  if (!ok) { toast(`<span class="badge">${icon("paw")}</span><div><b>${t("noLand")}</b></div>`, 2600); return; }
  localStorage.setItem("dropped", "1");
  hud.setMode("playing");
});


// ---------- camera moves ----------
/**
 * The map camera never dips under the city. OrbitControls only limits the angle around its target, and on
 * the hills the ground beside the target can be higher than the camera: lift it over the terrain (or the
 * sea) below, by more the further it is from what it looks at.
 */
function keepAboveGround() {
  if (!terrain) return;
  const p = camera.position;
  // (and over the roof of a building it would otherwise be inside: checked only when low over the city)
  let ground = Math.max(terrain.height(p.x, p.z), 1.6);
  if (tiles && p.y - ground < 120) ground = Math.max(ground, tiles.roofAt(p.x, p.z));
  const min = ground + THREE.MathUtils.clamp(p.distanceTo(controls.target) * 0.08, 2.5, 30);
  if (p.y < min) p.y = min;
  // …and looks over the roofs between it and what it looks at, rather than at a wall
  if (!tiles || p.y - ground > 120) return;
  const tg = controls.target, d = p.distanceTo(tg);
  let need = p.y;
  for (let s = 6; s < d - 2; s += 4) {
    const f = s / d; // 0 at the target, 1 at the camera
    if (f < 0.12) continue;
    const roof = tiles.roofAt(tg.x + (p.x - tg.x) * f, tg.z + (p.z - tg.z) * f);
    if (roof === -Infinity) continue;
    need = Math.max(need, tg.y + (roof + 1.5 - tg.y) / f);
  }
  if (need > p.y) p.y = Math.min(need, p.y + 400);
}

let fly: { from: [THREE.Vector3, THREE.Vector3]; to: [THREE.Vector3, THREE.Vector3]; t: number; dur?: number } | null = null;
controls.addEventListener("start", () => { fly = null; if (document.body.dataset.mode === "explore") hud.endNavHint(); }); // any drag, pinch or scroll takes over from a camera move

function viewFor(h: HotspotData): [THREE.Vector3, THREE.Vector3] {
  const target = new THREE.Vector3(h.pos[0], terrain.height(h.pos[0], h.pos[1]) + 8, h.pos[1]);
  const hd = THREE.MathUtils.degToRad(h.heading), p = THREE.MathUtils.degToRad(h.pitch);
  const look = new THREE.Vector3(Math.sin(hd), 0, -Math.cos(hd));
  const dist = h.dist * (camera.aspect < 1 ? Math.min(2, 1 / camera.aspect ** 0.8) : 1); // portrait screens see less sideways
  const pos = target.clone().addScaledVector(look, -dist * Math.cos(p)).add(new THREE.Vector3(0, dist * Math.sin(p), 0));
  return [pos, target];
}

function goTo(i: number, instant = false, dur = 1.6) {
  const to = viewFor(idx.hotspots[i]);
  hud.setActivePlace(i);
  if (instant) { camera.position.copy(to[0]); controls.target.copy(to[1]); return; }
  fly = { from: [camera.position.clone(), controls.target.clone()], to, t: 0, dur };
}

const keys = new Set<string>();
addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "SELECT" || tag === "INPUT") return;
  keys.add(e.key.toLowerCase());
  if (document.body.dataset.mode === "explore" && /^(w|a|s|d|arrow\w+)$/.test(e.key.toLowerCase())) hud.endNavHint();
  const n = parseInt(e.key);
  if (idx && !game?.active && !photo.active && n >= 1 && n <= Math.min(9, idx.hotspots.length)) goTo(n - 1);
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());

function moveWithKeys(dt: number) {
  if (game?.active) return;
  const f = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
  const r = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  if (!f && !r) return;
  const dist = camera.position.distanceTo(controls.target);
  const fwd = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const step = fwd.multiplyScalar(f).add(right.multiplyScalar(r)).multiplyScalar(dist * 0.9 * dt);
  camera.position.add(step);
  controls.target.add(step);
  fly = null;
}

// ---------- load ----------
let ready = false;
async function main() {
  renderText();
  if (!CITY) {
    CITY = await pickCity();
    history.replaceState(null, "", `${import.meta.env.BASE_URL}${CITY}${location.search}`);
  }
  loader.city(CITIES.find((c) => c.id === CITY)!.name[getLang()]);
  setDiscoveryCity(CITY);
  idx = await loadIndex(CITY);
  // the outer city and the land mask download alongside the rest (the land mask is needed only later)
  const outerP = OuterCity.load(idx);
  landP = loadLandMask(idx);
  void landP.then((l) => (land = l));
  terrain = await loadTerrain(idx);
  renderText();
  progress(0.1);

  // the buildings first: their tiles download while the rest is made, nearest the place the opening glide
  // heads for (the city shows as soon as that part stands; the rest fills in during the glide)
  const facade = makeFacadeMaterial();
  setBazaar(idx);
  // (built in workers: more on a computer; on a phone, whose memory is tight, one, and only until the whole
  // city stands)
  const workers = isTouch ? 1 : Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 2) - 2));
  const streets = new Streets(idx, terrain.height);
  tiles = new TileManager(idx, streets, facade, quality.tier, terrain, workers);
  scene.add(tiles.group);
  const tm = tiles;
  // Local regression view for approaches that are hard to locate on the map.
  const check = import.meta.env.DEV && DEBUG && QS.has("underpass")
    ? idx.underpasses?.[Number(QS.get("underpass"))] : undefined;
  const signal = import.meta.env.DEV && DEBUG && QS.has("signal")
    ? idx.signals?.[Number(QS.get("signal"))] : undefined;
  const glideTo = idx.hotspots.find((h) => h.id === "overview") ?? idx.hotspots[0];
  revealAt = new THREE.Vector3(glideTo.pos[0], 0, glideTo.pos[1]);
  if (check) revealAt.set(check.p[0]/10, 0, check.p[1]/10);
  if (signal) revealAt.set(signal.x/10,0,signal.z/10);
  tiles.buildNear = revealAt;
  const tileFiles = tiles.load(revealAt, (f) => progress(0.1 + 0.4 * f));

  const light = groundLight = new GroundLight(idx, SUN_DIR);
  const quays = makeQuays(idx, terrain), roads = makeRoads(idx, terrain, light);
  terrainMesh = await makeTerrainMesh(idx, terrain, light, roads.cuts);
  for (const mesh of roads.openings) terrainMesh.add(mesh);
  streetCells = roads.cells;
  const walks = new WalkSpace(roads.lanes);
  prepareWalks = tileFiles.then(async () => {
    const recs = tm.allRecs();
    walks.reserveLandmarks(idx, recs, streets);
    await walks.prepare(recs, roads.profiles, () => entering || document.body.dataset.mode === "loading" ? 12 : 3);
    walksReady = true;
  });
  trees = new Trees(idx, terrain);
  scene.add(terrainMesh, quays, roads.mesh, trees.group);
  // what props and people stand on: the street and square surfaces where there are any, else the ground
  const ground = { ...terrain, height: surfaceHeight(roads.profiles, terrain) };
  outer = await outerP;
  // an inland city (Ankara): no sea; the plain runs out under the haze beyond the outer city instead
  if (!idx.coast.length && !(idx.ferries ?? []).length) {
    water.mesh.visible = false;
    const plain = new THREE.Mesh(new THREE.PlaneGeometry(400000, 400000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#cbbfaa" }));
    plain.position.y = (outer?.lowest ?? terrain.height(0, 0)) - 2;
    plain.receiveShadow = false;
    scene.add(plain);
  }
  if (outer) { scene.add(outer.group); outer.setTier(quality.tier); }
  const fg = makeFeatures(idx, terrain);
  // feature models (Ulus' horse and rider), loaded in the background
  scene.add(featureModels(idx, terrain));
  // ponds and pools
  const ponds = makePonds(idx, terrain, water.mesh.material as THREE.Material);
  if (ponds.mesh) { releaseAfterUpload(ponds.mesh); scene.add(ponds.mesh); }
  const swanPonds = ponds.ponds.filter((p) => p.swans);
  // (the pools' middles, where their sound comes from)
  pondCentres = (idx.ponds ?? []).map((pd) => {
    let x = 0, z = 0;
    for (let i = 0; i < pd.p.length; i += 2) { x += pd.p[i] / 10; z += pd.p[i + 1] / 10; }
    x /= pd.p.length / 2; z /= pd.p.length / 2;
    return new THREE.Vector3(x, terrain!.height(x, z) + 0.5, z);
  });
  musicians = (idx.soundZones ?? []).filter((z) => z.k === "musician").map((z) => ({ pos: new THREE.Vector3(z.x, terrain!.height(z.x, z.z) + 1.2, z.z), r: z.r }));
  if (swanPonds.length) { swans = new Swans(swanPonds, new THREE.MeshLambertMaterial({ vertexColors: true })); scene.add(swans.group); }
  const portals = makePortals(idx, terrain);
  if (portals) {
    const pm = new THREE.Mesh(portals, facade);
    pm.castShadow = pm.receiveShadow = true;
    scene.add(pm);
  }
  if (fg) {
    const fm = new THREE.Mesh(fg, facade);
    fm.castShadow = fm.receiveShadow = true;
    scene.add(fm);
  }
  // the game from the start, so a tap on the map works at once; what Badem bumps into joins it as it is made
  const statics = [quays.geometry, ...(fg ? [fg] : []), ...(portals ? [portals] : [])];
  let landmarksInside: (x: number, y: number, z: number) => boolean = () => false;
  game = new Game({
    scene, camera, controls, idx, terrain,
    tileGeometry: (k) => tm.collisionGeometry(k),
    roads: roads.solids,
    inside: (x, y, z) => tm.insideAt(x, y, z) || landmarksInside(x, y, z),
    pond: (x, z) => ponds.ponds.some((pd) => pointIn(x, z, pd.ring)),
    statics,
  });
  const g = game;
  const landmarks = placeLandmarks(idx, terrain, facade, (geo) => g.addStatic(geo));
  landmarksInside = landmarks.inside;
  scene.add(landmarks.group);
  g.input.onPhoto = () => photo.toggle();
  g.onExit = () => {
    const p = g.position;
    const target = new THREE.Vector3(p.x, p.y + 5, p.z);
    const dir = camera.position.clone().sub(controls.target).setY(0).normalize();
    fly = { from: [camera.position.clone(), controls.target.clone()], to: [target.clone().addScaledVector(dir, 260).add(new THREE.Vector3(0, 200, 0)), target], t: 0 };
    hud.setMode("explore");
  };
  applyTier(quality.tier);

  // the street-level life of the city: made once the city is on screen, a piece a frame (it shows only
  // close up), nearest the camera's way first; dropping Badem in before it is all made waits for it
  const furniture = new Furniture();
  let heroes: HeroStreets | null = null;
  later.push(
    () => { signs = makeSigns(idx, ground); if (signs) { releaseAfterUpload(signs); scene.add(signs); } },
    () => {
      heroes = idx.heroes?.length ? new HeroStreets(idx, ground, roads.lanes, streets, furniture) : null;
      if (heroes) { releaseAfterUpload(heroes.group); scene.add(heroes.group); heroGroup = heroes.group; g.addStatic(heroes.collision); }
    },
    () => {
      const parks = idx.parks?.length ? new Parks(idx, ground, roads.profiles, light, roads.lanes, ponds.ponds, furniture) : null;
      if (parks) { releaseAfterUpload(parks.group); scene.add(parks.group); parkGroup = parks; g.addStatic(parks.collision); }
    },
    () => { dressing = new Dressing(idx, roads.profiles, roads.lanes, facade, quality.tier, walks, ground.height, furniture); scene.add(dressing.group); g.addStatic(dressing.collision); light.setFurniture(furniture); },
    () => {
      life = new Life(idx, roads.profiles, facade, quality.tier, `${import.meta.env.BASE_URL}models/badem.glb`, walks, terrain.height, (x, z) => {
        const inBox = x >= idx.box.x0 && x <= idx.box.x1 && z >= idx.box.z0 && z <= idx.box.z1;
        return inBox ? !!land?.(x, z) : !!outer?.isLand(x, z);
      }, dressing!.occupied, ground.height, dressing!.traffic, furniture);
      scene.add(life.group);
      if (heroes) { const h = heroes; life.people.pavement = (x, z) => h.pavement(x, z); }
    },
    () => {
      play = new Play(idx, terrain, life!, g, roads.profiles, 1, camera);
      // Badem on her own (the walk button by the camera): she goes about the city by herself
      life!.people.obstacles = (near, r) => play?.toys.boxes(near, r) ?? [];
      auto = new AutoPilot(g, life!.people, play.toys, idx, roads.profiles, () => photo.snap());
      auto.onChange = () => hud.setRoam(auto!.on);
      scene.add(play.group);
      g.movers = [...life!.movers, ...play.rides.movers];
    },
  );

  hud.setHotspots(idx.hotspots);
  // open on the whole city; the glide down to the peninsula starts when its buildings stand
  if (check) {
    const [x,z,a,b] = check.p;
    const yaw = Math.atan2(a-x,b-z);
    controls.target.set(x/10, terrain.height(x/10,z/10)-4, z/10);
    camera.position.copy(controls.target).add(new THREE.Vector3(-Math.sin(yaw)*43, 22, -Math.cos(yaw)*43));
  } else if (signal) {
    const {x,z} = revealAt;
    controls.target.set(x,terrain.height(x,z)+1,z);
    camera.position.copy(controls.target).add(new THREE.Vector3(10,14,15));
  } else goTo(0, true);
  minimap = new Minimap(idx);
  ready = true;
  await tileFiles;
  minimap.addBuildings(tiles.allRecs());
  renderText();
}

if (DEBUG) Object.assign(window, { __badem: { renderer, scene, sun, camera, controls, quality, get tiles() { return tiles; }, get game() { return game; }, get life() { return life; }, get play() { return play; }, get dressing() { return dressing; }, get auto() { return auto; }, photo, audio, hud } });

// ---------- loop ----------
const clock = new THREE.Clock();
let fpsT = 0, fpsN = 0, fps = 0, lastT = performance.now();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / (fly.dur ?? 1.6));
    const e = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2;
    camera.position.lerpVectors(fly.from[0], fly.to[0], e);
    controls.target.lerpVectors(fly.from[1], fly.to[1], e);
    if (fly.t >= 1) fly = null;
  }
  moveWithKeys(dt);
  // street plates only where they could be read (not from the high map view)
  if (signs) signs.visible = !!game?.active || camera.position.distanceTo(controls.target) < 260;
  if (heroGroup) heroGroup.visible = !!game?.active || camera.position.distanceTo(controls.target) < 700;
  if (parkGroup) { parkGroup.group.visible = !!game?.active || camera.position.distanceTo(controls.target) < 700; parkGroup.update(dt); }
  // the minimap: only while playing, and out of the way in photo mode
  if (minimap) {
    const on = !!game?.active && !photo.active;
    minimap.show(on);
    if (on) { const p = game!.position; minimap.update(p.x, p.z, game!.heading, game!.viewYaw, dt); }
  }
  if (dressing) {
    const f = game?.active ? game.position : controls.target;
    dressing.update(f, game?.active ? 0 : camera.position.distanceTo(controls.target) * 0.7);
  }
  life?.update(dt, camera.position, game?.active ? game.position : null, quality.tier, camera, game?.riding);
  swans?.update(dt, clock.elapsedTime, game?.active ? game.position : null);
  auto?.update(dt);
  play?.tick(dt, camera.position, quality.tier.rLite);
  if (game?.active) game.update(dt);
  else {
    if (import.meta.env.DEV && DEBUG && QS.has("rider") && play) {
      const ride = play.rides.movers[Number(QS.get("rider"))];
      if (ride) {
        controls.minDistance = 3;
        controls.target.copy(ride.position).y += 0.92;
        camera.position.set(3.9,2.8,-2.7).applyMatrix4(ride.matrix);
      }
    }
    controls.update();
    keepAboveGround();
  }
  play?.update(dt, clock.elapsedTime);

  // the far buildings start as soon as their files arrive, while the rest of the city is set up
  if (!ready && tiles) tiles.update(camera, true);
  if (ready && tiles) {
    const loading = document.body.dataset.mode === "loading";
    const tr = quality.tier;
    if (loading) {
      // behind the loading screen, the buildings where the opening glide heads, as fast as possible; the city
      // shows as soon as they stand
      tiles.setTier({ ...tr, budgetMs: 40 });
      tiles.update(camera);
      tiles.setTier(tr);
      streetCells?.update(revealAt!, 50);
      progress(0.5 + 0.5 * tiles.readyShare(revealAt!, REVEAL_R));
      if (tiles.readyAround(revealAt!, REVEAL_R) && (streetCells?.readyAround(revealAt!, REVEAL_R) ?? true)) {
        loader.done();
        hud.setMode("explore");
        tiles.revealed = true;
        laterFrom = performance.now() + 5500; // (after the glide: it stays smooth)
        later.unshift(() => void game?.prepare()); // physics and the cat, so a tap drops her at once
        if (!(import.meta.env.DEV && DEBUG && (QS.has("underpass") || QS.has("signal") || QS.has("rider")))) setTimeout(() => { if (!fly && !game?.active) goTo(idx.hotspots.findIndex((h) => h.id === "overview"), false, 4.5); }, 700); // glide down to the peninsula
      }
    } else {
      // the rest of the city fills in, nearest the glide's end first, with a little more time a frame
      const filling = tiles.farProgress < 1;
      if (!filling && tiles.buildNear) { tiles.buildNear = null; if (isTouch) tiles.stopWorkers(); }
      if (filling) tiles.setTier({ ...tr, budgetMs: Math.max(tr.budgetMs, 8) });
      tiles.update(camera);
      if (filling) tiles.setTier(tr);
      // the streets where the camera looks (or Badem walks), then the rest
      if (streetCells && !streetCells.done) streetCells.update(game?.active ? game.position : controls.target, filling || later.length ? 3 : 6);
      // then the street-level pieces, one a frame
      if (later.length && land && walksReady && performance.now() > laterFrom) later.shift()!();
      // (the frame rate says nothing about the device while the city is still being made)
      if (!filling && !later.length && (streetCells?.done ?? true)) quality.sample();
    }
  }

  // haze scales with height so the whole-city view stays clear, the streets keep their depth
  const camDist = camera.position.distanceTo(controls.target);
  const focus = game?.active ? game.position : controls.target;
  const radius = !game?.active && camDist > 460 ? 0 : Math.min(330, quality.tier.rLite * 0.35);
  streetCells?.pavements.update(focus, radius, Math.min(2, quality.tier.budgetMs / 2));
  const fogT = scene.fog as THREE.Fog;
  const aerial = THREE.MathUtils.smoothstep(camDist, 70, 1800);
  const streetRange = Math.min(3500, 1500 + quality.tier.fogFar * 0.15);
  fogT.far = THREE.MathUtils.lerp(streetRange, Math.max(quality.tier.fogFar, camDist * 2.4), aerial);
  fogT.near = THREE.MathUtils.lerp(18, fogT.far * 0.22, aerial);
  if (tiles) tiles.range = fogT.far;
  // depth precision: from high up, low land (1.6 m above the sea) would flicker with the water;
  // pushing the near plane out with distance keeps precision where the camera looks
  if (!game?.active) {
    const near = THREE.MathUtils.clamp(camDist * 0.01, 2, 250);
    const far = Math.max(30000, fogT.far * 1.2);
    if (Math.abs(near - camera.near) > camera.near * 0.1 || Math.abs(far - camera.far) > camera.far * 0.1) {
      camera.near = near; camera.far = far; camera.updateProjectionMatrix();
    }
  }
  trees?.update(camera.position, quality.tier);
  if (tiles) groundLight?.update(game?.active ? game.position : null, tiles, sun.castShadow);
  sky.position.copy(camera.position); // the sky dome always surrounds the camera

  // the soundscape follows where you are: water nearby, people around, height above the city
  if (idx && terrain) {
    const focus = game?.active ? game.position : controls.target;
    // how much water is around (the near ring counts double): the sea is heard well back from the quay
    let water = 0;
    if (land) {
      let n = 0;
      for (const [r, w] of [[0, 2], [60, 2], [150, 1]] as [number, number][]) for (let k = 0; k < (r ? 12 : 1); k++) {
        const a = (k / 12) * Math.PI * 2;
        if (!land(focus.x + Math.cos(a) * r, focus.z + Math.sin(a) * r)) water += w;
        n += w;
      }
      water /= n;
    }
    const seaCity = (idx.coast?.length ?? 0) > 0;
    if (!seaCity) water = 0; // (a city without a sea: its pools are not the sea, the fountains are heard instead)
    crowdT -= dt;
    if (crowdT < 0 && life) {
      crowdT = 0.5;
      crowdN = life.people.countNear(focus, 45);
      carsN = 0;
      for (const m of life.cars.movers) if (Math.abs(m.position.x - focus.x) < 70 && Math.abs(m.position.z - focus.z) < 70) carsN++;
      // the nearest simit seller, fountain or pool, and ferry: their sounds come from where they are
      const nearest = (pts: THREE.Vector3[], r: number) => { let best: THREE.Vector3 | null = null, bd = r; for (const q of pts) { const d = q.distanceTo(focus); if (d < bd) { bd = d; best = q; } } return best; };
      // the seller calls out now and then (a few seconds of the recording, a different part each time),
      // not all the time: one voice on a loop soon sounds like a loop
      vendorT -= 0.5;
      if (vendorT < -8) vendorT = 40 + Math.random() * 50;
      audio.spot("vendor", vendorT <= 0 ? nearest(life.people.carts, 30) : null);
      audio.spot("fountain", nearest(pondCentres, 70));
      // a clarinet playing on İstiklal, louder as she comes up to it
      audio.spot("musician", nearest(musicians.filter((m) => m.pos.distanceTo(focus) < m.r).map((m) => m.pos), Infinity));
      audio.spot("ferry", nearest(life.ferries.boats.map((bt) => bt.mesh.position), 140));
      // a car or tram going past her
      passT -= 0.5;
      if (game?.active && passT < 0) {
        const pass = (ms: { position: THREE.Vector3 }[], kind: "carPass" | "tramPass", r: number) => {
          for (const m of ms) if (m.position.distanceTo(focus) < r) { audio.play(kind, m.position); passT = 5 + Math.random() * 5; return true; }
          return false;
        };
        if (!pass(life.trams.movers, "tramPass", 16)) {
          const c = life.cars.nearest(focus, 11, 1)[0];
          if (c && c.speed > 0.3) { audio.play(c.bus ? "busPass" : Math.random() < 0.2 ? "motoPass" : "carPass", c.pos); passT = 5 + Math.random() * 5; }
        }
      }
    }
    const height = camera.position.y - terrain.height(camera.position.x, camera.position.z);
    const ss = THREE.MathUtils.smoothstep, cl = (v: number) => THREE.MathUtils.clamp(v, 0, 1);
    // zone weight: 1 well inside a zone, fading out at its edge
    const zone = (k: string) => {
      let w = 0;
      for (const z of idx.soundZones ?? []) if (z.k === k) w = Math.max(w, 1 - ss(Math.hypot(z.x - focus.x, z.z - focus.z), z.r * 0.6, z.r));
      return w;
    };
    const ground = 1 - ss(height, 60, 900), high = ss(height, 150, 2500);
    const hush = 1 - zone("solemn");
    const coastal = cl(water * 3), people = cl(crowdN / 12) * hush;
    const grand = zone("grandbazaar"), bazaar = zone("bazaar"), park = zone("park");
    const busy = Math.max(zone("busy"), cl((crowdN - 10) / 20)) * hush * (1 - grand);
    const traffic = cl(carsN / 8) * hush * (1 - 0.6 * park) * (1 - grand);
    const street = people * (1 - busy) * (1 - grand) * (1 - bazaar);
    const hill = Math.max(zone("hill"), zone("solemn"));
    const mix = {
      sea: water * (1 - ss(height, 500, 5000)),
      harbour: coastal * people * ground,
      shore: coastal * (1 - people) * 0.8 * ground,
      gulls: Math.max(coastal, seaCity ? 0.2 : 0) * (0.35 + 0.65 * ground), // (Istanbul's gulls are everywhere)
      grandbazaar: grand * ground,
      bazaar: bazaar * ground,
      busy: busy * ground,
      street: street * ground,
      traffic: Math.max(Math.max(traffic, busy * 0.4) * ground, high * (1 - water) * 0.7), // (busy squares have their traffic)
      park: park * ground,
      cafe: zone("cafe") * ground,
      hill: hill * ground,
      quiet: (1 - Math.max(busy, street, traffic, bazaar, grand, coastal, park * 0.6, hill)) * ground * 0.9,
      wind: Math.max(high, zone("solemn") * 0.35 * ground),
    };
    audio.update(camera, mix, ss(height, 80, 1500));
    // the nearest cars' engines, when you are down among them
    if (life) audio.engines(height < 120 ? life.cars.nearest(game?.active ? game.position : camera.position, 45, 6) : []);
  }
  const span = game?.active ? 40 : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.9, 150, 1600);
  // the offsets that keep surfaces from shadowing themselves scale with the size of a shadow texel: a fixed
  // 0.6 m suits the whole city but detaches a cat's shadow from her feet and smears it beside her
  const texel = (2 * span) / Math.max(1, sun.shadow.mapSize.x);
  sun.shadow.normalBias = THREE.MathUtils.clamp(texel * 1.4, 0.02, 0.6);
  sun.shadow.radius = game?.active ? THREE.MathUtils.clamp(0.084 / texel, 1, 3) : 1;
  sun.shadow.bias = game?.active ? -0.00015 : -0.0004;
  const cam = sun.shadow.camera;
  cam.left = cam.bottom = -span;
  cam.right = cam.top = span;
  cam.near = 1;
  cam.far = span * 4 + 600;
  cam.updateProjectionMatrix();
  sun.target.position.copy(controls.target);
  sun.position.copy(controls.target).addScaledVector(SUN_DIR, span * 2 + 300);
  water.update(clock.elapsedTime);
  renderer.render(scene, camera);
  photo.afterRender();

  const now = performance.now();
  fpsT += (now - lastT) / 1000; fpsN++; lastT = now;
  if (fpsT > 0.5) { fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  if (DEBUG && tiles) {
    const p = $("#perf");
    p.hidden = false;
    const ri = renderer.info.render;
    p.textContent = `${fps.toFixed(0)} fps · ${quality.tier.name}\ncalls ${ri.calls} · tris ${(ri.triangles / 1e6).toFixed(2)}M\ntiles far ${tiles.stats.far} lite ${tiles.stats.lite} full ${tiles.stats.full}`;
  }
});

main().catch((e) => {
  console.error(e);
  loader.error(String(e));
});
