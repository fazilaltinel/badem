// City life: ferries and their gulls, the T1 tram, traffic, pedestrians, simit sellers, fishermen and
// street cats. Density follows the quality tier. Movers (ferries, tram cars, cars) can carry Badem.
import * as THREE from "three";
import { ROAD } from "../world/streets";
import type { Tier } from "../engine/quality";
import type { CityIndex } from "../world/data";
import type { RoadProfile } from "../world/ground";
import { Gulls, StreetCats } from "./animals";
import { Ferries } from "./ferries";
import type { Mover } from "./mover";
import { Path, rnd } from "./path";
import type { WalkSpace } from "./walks";
import { Crossings } from "./crossings";
import type { Furniture } from "../world/furniture";
import { People } from "./people";
import { audio } from "../audio/audio";
import { Signals } from "./signals";
import { RoadSpace } from "./roadSpace";
import { Cars, Trams } from "./traffic";

const DENSITY: Record<Tier["name"], number> = { lowest: 0.25, low: 0.5, medium: 0.75, high: 1, ultra: 1.3 };

export class Life {
  readonly group = new THREE.Group();
  readonly ferries: Ferries;
  readonly trams: Trams;
  readonly cars: Cars;
  readonly people: People;
  readonly gulls: Gulls;
  cats: StreetCats | null = null;
  readonly movers: Mover[];
  private t = 0;

  constructor(idx: CityIndex, profiles: RoadProfile[], material: THREE.Material, tier: Tier, catUrl: string, space: WalkSpace, terrain: (x: number, z: number) => number, isLand?: (x: number, z: number) => boolean, occupied?: (x: number, z: number, r: number) => boolean, ground?: (x: number, z: number) => number, readonly traffic = new RoadSpace(), furniture?: Furniture) {
    const k = DENSITY[tier.name];
    this.ferries = new Ferries(idx, material, isLand);
    const sound = (name: "tram" | "beep", at: THREE.Vector3) => audio.play(name, at);
    this.trams = new Trams(profiles, material, traffic, sound);
    if (traffic.lanes) {
      traffic.signals = new Signals(idx, profiles, traffic.lanes, ground ?? terrain, occupied);
      this.group.add(traffic.signals.group);
    }
    this.cars = new Cars(profiles, k, idx.hotspots.slice(1).map((h) => h.pos), terrain, traffic, sound);
    // people as the streets hold them: about 30 per km of footway and street (× k), weighted to the sights
    let walkKm = 0;
    for (const p of profiles) if ((p.c === ROAD.ped || p.c === ROAD.steps || p.c === ROAD.street) && p.total > 12) walkKm += p.total / 1000;
    const crossings = new Crossings(idx.crossings ?? [], traffic, space, ground ?? terrain, occupied);
    this.people = new People(profiles, idx.hotspots, idx.piers ?? [], material, Math.min(14000, Math.round(walkKm * 30 * k)), tier, space, occupied, ground, crossings, furniture);
    const centres: [number, number][] = [];
    for (let i = 0; i < (idx.piers ?? []).length; i += 2) centres.push([idx.piers[i] / 10, idx.piers[i + 1] / 10]);
    this.gulls = new Gulls(centres.length ? centres : [[0, 0]], this.ferries.boats.filter((b) => b.kind !== "motor").map((b) => b.mesh), Math.round((centres.length ? 200 : 0) * k)); // (gulls follow the ferries: none inland)
    this.group.add(this.ferries.group, this.trams.group, this.cars.group, this.people.group, this.gulls.group);
    // ferries keep their boat type in `kind`; anything that isn't a tram or a car is a ferry
    this.movers = [...(this.ferries.boats as unknown as Mover[]), ...this.trams.movers, ...this.cars.movers];

    // street cats: half round the sights, half anywhere in the city's footways and side streets (by length)
    const r = rnd(7);
    const near = (x: number, z: number) => idx.hotspots.slice(1).some((h) => Math.hypot(h.pos[0] - x, h.pos[1] - z) < 380);
    const walks = profiles.filter((p) => (p.c === 3 || p.c === 1) && p.total > 20 && !p.bridge);
    const bySights = walks.filter((p) => near(...p.pts[0]));
    const pick = (list: RoadProfile[]) => {
      const total = list.reduce((a, p) => a + p.total, 0);
      let x = r() * total;
      for (const p of list) if ((x -= p.total) <= 0) return p;
      return list[list.length - 1];
    };
    const n = Math.round(44 * k), spots: { path: Path; s: number }[] = [];
    for (let i = 0; i < n && walks.length; i++) {
      const p = pick(i % 2 === 0 && bySights.length ? bySights : walks);
      spots.push({ path: Path.fromProfile(p), s: r() * p.total });
    }
    const coatUrl = (id: string) => catUrl.replace(/badem\.glb$/, `cats/${id}.jpg`);
    StreetCats.create(catUrl, coatUrl, spots, n).then((c) => { this.cats = c; this.group.add(c.group); }).catch((e) => console.warn("street cats", e));
  }

  update(dt: number, camera: THREE.Vector3, badem: THREE.Vector3 | null, tier: Tier, view: THREE.Camera, riding?: Mover | null) {
    this.t += dt;
    this.ferries.update(dt, this.t);
    this.trams.update(dt, badem, riding);
    this.traffic.signals?.update(dt,camera,Math.min(tier.rLite*0.5,320));
    this.cars.update(dt, badem, camera, Math.min(1050, tier.rLite), view, riding);
    this.people.update(dt, camera, badem);
    this.gulls.update(dt, this.t, badem ?? camera);
    this.cats?.update(dt, camera, badem);
  }
}
