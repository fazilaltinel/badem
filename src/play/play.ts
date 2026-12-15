// Easter eggs while playing as Badem: fishermen toss her a fish when she meows at them, simit sellers drop
// her a piece when she sits by the cart, street cats meow back and become friends, pigeons and resting
// gulls scatter when she runs at them; rides, swims, rooftops, naps and visits count as discoveries.
import * as THREE from "three";
import type { Game } from "../game/game";
import type { Life } from "../life/life";
import type { CityIndex, Terrain } from "../world/data";
import type { RoadProfile } from "../world/ground";
import { discover } from "./discoveries";
import { audio } from "../audio/audio";
import { GroundFlock } from "./flocks";
import { Toys } from "./toys";
import { Rides } from "./rides";
import { Petting } from "./pet";
import type { Context } from "../game/input";

interface Treat { mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; landed: boolean; life: number }

const FISH = (() => {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: "#b9c4cc" });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6).scale(0.035, 0.03, 0.11), mat));
  g.add(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.13), mat));
  return g;
})();
const SIMIT = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 12).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#b8742e" }));

export class Play {
  readonly group = new THREE.Group();
  private flocks: GroundFlock[] = [];
  private treats: Treat[] = [];
  private friends = new Set<number>(JSON.parse(localStorage.getItem("friends") ?? "[]"));
  private ride = { ferry: 0, tram: 0, car: 0 };
  private sitT = 0;
  private simitCool = 0;
  private fishCool = new Map<number, number>();
  private spots: Record<string, THREE.Vector3> = {};
  private obelisks: THREE.Vector3[] = [];
  private aqueduct: [number, number][][] = [];
  readonly toys: Toys;
  readonly rides: Rides;
  readonly petting: Petting;

  constructor(idx: CityIndex, private terrain: Terrain, private life: Life, private game: Game, profiles: RoadProfile[], density = 1, private camera: THREE.Camera = new THREE.PerspectiveCamera()) {
    for (const h of idx.hotspots) this.spots[h.id] = new THREE.Vector3(h.pos[0], terrain.height(h.pos[0], h.pos[1]), h.pos[1]);
    for (const f of idx.features ?? []) {
      const pts: [number, number][] = [];
      for (let i = 0; i < f.p.length; i += 2) pts.push([f.p[i] / 10, f.p[i + 1] / 10]);
      if (f.t === "obelisk") {
        const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]);
        this.obelisks.push(new THREE.Vector3(c[0], terrain.height(c[0], c[1]), c[1]));
      }
      if (f.t === "aqueduct") this.aqueduct.push(pts);
    }
    // pigeons on footways and squares at the city's busy spots
    const onFootways = (centre: THREE.Vector3 | undefined, r: number, n: number): THREE.Vector3[] => {
      if (!centre) return [];
      const cand: THREE.Vector3[] = [];
      for (const p of profiles) {
        if (p.c !== 3) continue;
        p.pts.forEach(([x, z], i) => { if (Math.hypot(x - centre.x, z - centre.z) < r) cand.push(new THREE.Vector3(x, p.ys[i], z)); });
      }
      return Array.from({ length: cand.length ? n : 0 }, () => {
        const c = cand[Math.floor(Math.random() * cand.length)];
        // on the paving itself (the footway is drawn a little above the ground), never beside it
        return new THREE.Vector3(c.x + (Math.random() - 0.5) * 1.6, c.y + 0.01, c.z + (Math.random() - 0.5) * 1.6);
      });
    };
    const hippodrome = this.obelisks[0] ?? this.spots.sultanahmet;
    // (Istanbul: Yeni Cami and the Hippodrome; Ankara: Kızılay, Kocatepe and round Kuğulu Park's pond)
    for (const spots of [onFootways(this.spots.eminonu, 70, 70), onFootways(hippodrome, 70, 36), onFootways(this.spots.kizilay, 80, 60), onFootways(this.spots.kocatepe, 70, 36), onFootways(this.spots.kugulu, 45, 40)]) {
      if (!spots.length) continue;
      const f = new GroundFlock(spots, "pigeon");
      f.onScatter = at => { audio.play("wings", at); discover(idx.city === "ankara" ? "pigeons_ank" : "pigeons"); };
      this.flocks.push(f);
    }
    // gulls resting on the Galata Bridge, by the fishermen
    const rest = life.people.fishermen.filter((_, i) => i % 4 === 1).map((f) => f.pos.clone().addScaledVector(f.out, 0.35));
    if (rest.length) {
      const g = new GroundFlock(rest, "gull");
      g.onScatter = at => { audio.play("wings", at); discover("gulls"); };
      this.flocks.push(g);
    }
    for (const f of this.flocks) this.group.add(f.group);
    game.onMeow = () => this.onMeow();
    // toys about the city, and scooters and couriers to ride
    this.toys = new Toys(idx, profiles, game, life.people.fishermen.map((f) => f.pos.clone()));
    const calm = idx.hotspots.filter((h) => h.calm);
    this.rides = new Rides(life.cars.network, idx.hotspots.slice(1).map((h) => h.pos), game, density, (x, z) => calm.some((h) => Math.hypot(h.pos[0] - x, h.pos[1] - z) < h.calm!), life.traffic);
    // people stop to stroke her when she sits, lies down or meows by them (not at the solemn places)
    this.petting = new Petting(game, life.people, (x, z) => calm.some((h) => Math.hypot(h.pos[0] - x, h.pos[1] - z) < h.calm!));
    this.group.add(this.toys.group, this.rides.group, this.petting.group);
  }

  private toss(proto: THREE.Object3D, from: THREE.Vector3) {
    const to = this.game.position.clone().addScaledVector(this.game.forward, 0.38).add(new THREE.Vector3(0, 0.04, 0));
    const mesh = proto.clone();
    mesh.position.copy(from);
    this.group.add(mesh);
    this.treats.push({ mesh, from: from.clone(), to, t: 0, landed: false, life: 6 });
  }

  private onMeow() {
    this.petting.meowed();
    const me = this.game.position;
    // a fisherman nearby tosses her a fish
    this.life.people.fishermen.forEach((f, i) => {
      if (f.pos.distanceTo(me) > 3.5 || (this.fishCool.get(i) ?? 0) > 0) return;
      this.fishCool.set(i, 25);
      setTimeout(() => this.toss(FISH, f.pos.clone().add(new THREE.Vector3(0, 1.3, 0))), 600);
      setTimeout(() => discover("fish"), 1500);
    });
    // street cats meow back
    const cats = this.life.cats;
    if (cats) cats.cats.forEach((c, i) => {
      if (c.root.position.distanceTo(me) > 4.5) return;
      setTimeout(() => cats.greet(c), 450 + Math.random() * 400);
      if (!this.friends.has(i)) {
        this.friends.add(i);
        localStorage.setItem("friends", JSON.stringify([...this.friends]));
        discover("friend");
        if (this.friends.size >= 5) discover("friends5");
      }
    });
  }

  /** Before the game moves her (the rides she may be sitting on move first). */
  tick(dt: number, view: THREE.Vector3, range: number) { this.rides.tick(dt, view, range); }

  update(dt: number, t: number) {
    const g = this.game, playing = g.active;
    // what she can do here and now (the rides first: on one, F is its horn)
    const ctx: Context[] = [];
    this.rides.update(ctx);
    this.toys.update(dt, t, ctx);
    g.input.setContext(playing && !g.paused ? ctx : []);
    this.petting.update(dt, this.camera);
    const me = playing ? g.position : null;
    for (const f of this.flocks) f.update(dt, t, me, playing ? g.speed : 0, this.camera.position);
    for (const [k, v] of this.fishCool) this.fishCool.set(k, v - dt);
    this.simitCool -= dt;

    // treats fly in an arc and land in front of her; she stops to eat
    for (const tr of [...this.treats]) {
      if (!tr.landed) {
        tr.t = Math.min(1, tr.t + dt / 0.75);
        tr.mesh.position.lerpVectors(tr.from, tr.to, tr.t);
        tr.mesh.position.y += Math.sin(Math.PI * tr.t) * 1.4;
        tr.mesh.rotation.x += dt * 9;
        if (tr.t >= 1) { tr.landed = true; tr.mesh.rotation.set(0, Math.random() * 6, 0); if (playing && g.position.distanceTo(tr.to) < 1.5) g.eat(3.5); }
      } else if ((tr.life -= dt) <= 0) {
        this.group.remove(tr.mesh);
        this.treats.splice(this.treats.indexOf(tr), 1);
      } else if (tr.life < 3) tr.mesh.scale.setScalar(Math.max(0.01, tr.life / 3)); // eaten bit by bit
    }
    if (!playing || !me) return;

    // sitting by a simit cart
    const cart = this.life.people.carts.find((c) => c.distanceTo(me) < 3.5);
    if (cart && g.mode === "sit" && this.simitCool <= 0) {
      this.sitT += dt;
      if (this.sitT > 1.8) {
        this.sitT = 0;
        this.simitCool = 20;
        this.toss(SIMIT, cart.clone().add(new THREE.Vector3(0, 1.4, 0)));
        setTimeout(() => { if (g.mode === "sit") g.eat(3.5); discover("simit"); }, 900);
      }
    } else this.sitT = 0;

    // rides
    const r = g.riding;
    if (r && !g.seat) {
      const k = r.kind === "tram" ? "tram" : r.kind === "car" ? "car" : "ferry";
      this.ride[k] += dt;
      if (this.ride[k] > ({ ferry: 60, tram: 20, car: 6 } as const)[k]) discover(k);
    }
    if (g.grounded && !r && me.y - this.terrain.height(me.x, me.z) > 8) discover("roof");
    if (this.spots.atakule && Math.hypot(this.spots.atakule.x - me.x, this.spots.atakule.z - me.z) < 45) discover("atakule");
    if (this.spots.kale && Math.hypot(this.spots.kale.x - me.x, this.spots.kale.z - me.z) < 90) discover("kale");
    if (g.mode === "sit" && this.spots.kizilay && Math.hypot(this.spots.kizilay.x - me.x, this.spots.kizilay.z - me.z) < 130) discover("guvenpark");
    if (g.mode === "sleep") {
      if (this.spots.kocatepe && me.distanceTo(this.spots.kocatepe) < 150) discover("nap_kocatepe");
      if (this.spots.ayasofya && me.distanceTo(this.spots.ayasofya) < 150) discover("nap_ayasofya");
      if (this.spots.kapalicarsi && me.distanceTo(this.spots.kapalicarsi) < 170) discover("nap_bazaar");
    }
    if (g.mode === "sit" && this.obelisks.some((o) => Math.hypot(o.x - me.x, o.z - me.z) < 9)) discover("obelisk");
    if (this.spots.galatakulesi && Math.hypot(this.spots.galatakulesi.x - me.x, this.spots.galatakulesi.z - me.z) < 30) discover("galata");
    for (const line of this.aqueduct) for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const u = Math.max(0, Math.min(1, ((me.x - ax) * dx + (me.z - az) * dz) / l2));
      if (Math.hypot(ax + dx * u - me.x, az + dz * u - me.z) < 4 && me.y - this.terrain.height(me.x, me.z) < 3) discover("aqueduct");
    }
  }
}
