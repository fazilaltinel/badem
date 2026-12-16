export interface Hotspot {
  id: string;
  name: { tr: string; en: string };
  /** "Badem ___": Turkish locative ("Ayasofya'da") and English ("at Hagia Sophia"); sights with it are photo spots */
  at?: { tr: string; en: string };
  /** a solemn place (a mausoleum, the parliament): no vendors, kiosks or tea gardens within this many metres */
  calm?: number;
  /** one line for the Places sheet */
  note?: { tr: string; en: string };
  lat: number;
  lon: number;
  /** camera distance from the target, metres */
  dist: number;
  /** camera elevation angle, degrees */
  pitch: number;
  /** compass bearing the camera looks towards, degrees */
  heading: number;
}

export interface CityConfig {
  id: string;
  name: { tr: string; en: string };
  /** projection origin */
  origin: { lat: number; lon: number };
  /** data extent: south, west, north, east */
  bbox: [number, number, number, number];
  /** Copernicus GLO-30 tiles covering the bbox, e.g. "N41_00_E028_00" */
  demTiles: string[];
  /** a wider area drawn as a simple far city (land, hills and building heights from the elevation model) */
  outer?: { bbox: [number, number, number, number]; demTiles: string[]; cell: number };
  hotspots: Hotspot[];
  /** Directed OSM way chains, including both surface approaches. */
  underpasses?: number[][];
  /**
   * Lowered ways (negative layer, no tunnel tag) verified as open cuts that continue a tunnel: no roof,
   * retaining walls, and the exit ramp climbs along their whole length to the next street.
   */
  openCuts?: number[];
  /** OSM street nodes mapped out of place, moved by [metres north, metres east]: every way through one moves with it */
  nodeShift?: Record<number, [number, number]>;
  /** Mapped passenger platforms, latitude and longitude. */
  busStops?: [number, number][];
  /** Use the named park's OSM footprint. The mix fills unrecorded trees only. */
  planting?: { name: string; mix: import("../src/world/flora").TreeForm[]; openLawns?: boolean; willows?: boolean; spacing?: number }[];
  /**
   * Districts (ilçe) for the street plates: the first whose polygon holds the plate, or, for one given by a
   * reference point, the one on the same piece of land (Fatih and Beyoğlu face each other across the
   * Golden Horn); the last is the default.
   */
  districts?: { name: string; poly?: [number, number][]; ref?: [number, number] }[];
  /** areas (lat, lon rings) left out of the detailed city: the far city draws them */
  cut?: [number, number][][];
  /** old quarters inside walls (lat, lon rings): their buildings are drawn as two-storey timber houses */
  oldTowns?: [number, number][][];
  /** quarters of restored old houses (Hacı Bayram): two storeys, whitewashed, under red tiles */
  restored?: [number, number][][];
  /**
   * Landmark models (public/models/landmarks/<model>.glb, made by pipeline/landmark-models.ts) standing in for
   * what the code would draw: either fitted over the mapped building of a landmark kind, which they replace,
   * or set at a place facing `bearing` (degrees; the model's front is where it looks). `clear`: the mapped
   * features within that many metres go (a statue mapped where the model stands). `turn`: degrees clockwise on
   * the map from the best fit, for a plan near square that fits as well a quarter turn off; `yaw`: the turn
   * outright (three.js degrees about y), taken from the real building, only the position then fitted.
   */
  landmarks?: { model: string; replace?: "ayasofya" | "sultanahmet" | "galata"; turn?: number; yaw?: number; lat?: number; lon?: number; bearing?: number; clear?: number }[];
  /** levelled ground (a square on a terrace): the terrain inside each ring at one height, by default its average */
  terraces?: { ring: [number, number][]; height?: number }[];
  /** Ottoman quarters (lat, lon rings): their smaller buildings are painted timber houses with bay windows, up to four storeys */
  ottoman?: [number, number][][];
  /** OSM building ids to leave out: outlines of buildings that are gone */
  gone?: number[];
  /** OSM tags to set on buildings whose mapping is wrong, by OSM id */
  retag?: Record<number, Record<string, string>>;
  /** OSM building outlines mapped out of place, moved by [metres north, metres east], by OSM id */
  shift?: Record<number, [number, number]>;
  /**
   * Sound zones (lat, lon, radius m): where the soundscape changes. bazaar / grandbazaar: market calls;
   * busy: a crowded square or street; park: birds; hill: wind on the heights; solemn: hushed (no crowd or
   * traffic noise); cafe: café murmur.
   */
  soundZones?: { k: "bazaar" | "grandbazaar" | "busy" | "park" | "hill" | "solemn" | "cafe" | "musician"; lat: number; lon: number; r: number }[];
  /**
   * Hero streets, drawn closer to the real thing (src/world/hero.ts): the named street between two points,
   * its shop signs on every ground floor, flags and lights strung across, planters on the pavements, and direction plates where they stand.
   */
  heroes?: {
    id: string;
    /** the street's name in OSM */
    name: string;
    from: [number, number];
    to: [number, number];
    /** one-way: cars park along the right-hand kerb (traffic keeps to the other lanes) */
    park?: boolean;
    /** its real width (m) and lane count, where OSM has none (the parking lane included) */
    width?: number;
    lanes?: number;
    /** flags and light garlands strung across (default: yes) */
    flags?: boolean;
    /** petrol stations along it: where (the lot's middle), and which look (red canopy, or blue with a gas pylon) */
    stations?: { lat: number; lon: number; look: "red" | "blue" }[];
    /** direction plates on posts: where, and each plate (a place, its arrow, and "blue" for an intercity
     *  destination, its name on a blue field); graffiti: tagged and stickered all over, with a sprayed wall behind */
    posts?: { lat: number; lon: number; graffiti?: boolean; plates: [string, "up" | "left" | "right", "blue"?][] }[];
  }[];
  /**
   * Parks drawn closer to the real thing (src/world/parks.ts), by their OSM name: a statue on its pedestal
   * (where, the way it faces, the name and lines carved below), the paved plaza round it, kiosks, a taxi rank
   * (a booth and taxis waiting at the nearest kerb); and round the pond: a wooden fence, fountain jets, swan
   * houses; benches, barrel bins and lamps along the paths, flags strung through the trees.
   */
  parks?: {
    id: string; name: string;
    statue?: { lat: number; lon: number; bearing: number; name: string; lines: string[] };
    plaza?: number;
    kiosks?: [number, number][];
    taxi?: [number, number];
    /** a row of cafés and pubs: the walk (lat, lon points) whose building fronts get café signs, awnings and terraces */
    cafes?: [number, number][];
    /** rows of shops along walks: the building fronts facing each walk get that set's signs and fittings
     *  (divanyolu: Old City shops, flags on the fronts; arasta: bazaar stalls under awnings, displays out front) */
    rows?: { line?: [number, number][]; street?: string; reach?: number; set: "divanyolu" | "arasta" | "cafes" | "sultanahmet" | "istiklal" | "galipdede" | "ulus" }[];
    /** direction plates on posts (brown: the tourist signs to the sights): where, the way they face, the plates */
    posts?: { lat: number; lon: number; bearing: number; style?: "brown"; plates: [string, "up" | "left" | "right", string?][] }[];
    /** the pond's fittings: a low wooden picket fence or a white iron hoop fence; one tall jet or a ring of them; swan houses */
    pond?: { fence: "picket" | "hoop"; jets: "centre" | "ring"; houses?: boolean };
    /** lamp posts along the paths: two lanterns on an arm, or one on top */
    lamps?: "double" | "single";
    /** of the park's trees, how many are palms and how many Judas trees (pink in spring) */
    palms?: number;
    judas?: number;
    /** a monument drawn from its own model (the OSM building there is left out): the German Fountain */
    monument?: { kind: "almanCesmesi"; lat: number; lon: number };
    /** more models placed at a point, facing `bearing`: the Basilica Cistern's entrance, the water tower, the ATM pavilion, a booth, etc. */
    monuments?: { kind: "cistern" | "waterTower" | "atm" | "booth" | "palace" | "tramStop" | "republic" | "tunel" | "gsGate" | "akm" | "flagpole" | "stAntoine" | "cicekPasaji" | "taksimMosque" | "galataSquare" | "flagLine" | "geziTerrace" | "maksem"; lat: number; lon: number; bearing: number; name?: string; line?: [number, number][] }[];
    /** the tram line's tall two-armed lamp posts between these corners (south-west, north-east) */
    tramLamps?: [[number, number], [number, number]];
    /** pave the area's outline: the Hippodrome's pale stone with dark bands */
    paving?: "hippodrome" | "hacibayram";
    /** the area by its OSM id, where it has no name to be found by (a paved square) */
    areaId?: number;
  }[];
  /** street plate colours: background, lettering, lower band */
  plate?: { bg: string; fg: string; band: string; bandFg: string; oneLine?: boolean; post?: string };
}
