# Badem's city roadmap

The goal is to recognise a street before reading its sign and feel present there as a cat.
Keep the low-poly style. Study real streets, their proportions, everyday activity and differences
between districts. Keep the interface quiet and follow [İznik](DESIGN.md).

## Current work

**Phase 6, roads, infrastructure and mobility**, is approved for both cities. Work on
`codex/phase-6-mobility` from Phase 5 at `57afc23`. 6B, 6C and 6D are implemented. The next work is the remaining 6A coverage.
Test each checkpoint before building on it. Keep the four checkpoints together on this branch.

Phase 5 combines the original Phases 5, 6 and 7 on `codex/phase-5-street-life` for
İstanbul and Ankara. It builds on Phase 4 at `488bcd8` on `codex/phase-4-trees-parks`,
based on Phase 3 at `e72d245` on `codex/phase-3-architecture`. This includes Phase 2 at `4129016`
on `codex/phase-2-traffic` and Phase 1 at `ab99871` on `codex/phase-1-streets`.
**Cat-scale exploration** (original Phase 8) follows mobility and still needs approval.
Preserve the work across branches. Ask before each further phase, create a fresh branch and
commit the tested changes there. Never merge or push to `main`. It publishes to badem.city.

### Phase 6 checkpoints

- **6A. Road connectivity.** Start with Akay Kavşağı and Haşim İşcan Alt Geçidi.
  Trace mapped entrances through underground ways to real exits. Separate overlapping
  roads by level. Replace solid boxes with descending approaches, retaining walls,
  recessed portals and lit interiors. Share the road surface between traffic, Badem's
  physics and rendering. Handle incomplete connections explicitly and flag uncertain
  data. Test through trips, queues, riders and surface traffic overhead.
- **6B. Intersections.** Build continuous junction surfaces with rounded kerbs, lane
  transitions, dropped crossings, verified road markings, medians, islands and roundabouts.
  Fit turns to lanes and keep vehicles out when the exit is blocked. Review drainage,
  barriers, reflectors, pedestrian bridge railings and stairs against local references.
- **6C. Traffic signals.** Import signal nodes and retain crossing tags. Group signals by
  junction and approach. Distinguish mapped pole positions from inferred kerb placements.
  Coordinate vehicle and pedestrian phases, amber and clearance intervals, stop lines,
  braking, turning and yielding. Simulate timing unless verified data is available.
  Use shared geometry and lit lens colours. Check queues and conflicting movements.
- **6D. Two-wheel mobility.** Share pedestrian proportions and clothing with riders.
  Improve helmets, grips, steering, leaning, feet at stops, wheels, brakes and delivery
  boxes. Preserve Badem's riding controls. Model parking, courier stops and connected
  routes. Check indicators, following distances, merges and bus positioning. Aim for
  two to three times as many encounters on busy walks through local distribution.
  Batch models before raising density and keep quiet areas quiet.

Precompute static geometry and route links. Limit detailed interiors, traffic simulation
and animated parts by distance and tier. Compare phone and desktop views, triangle and
draw counts, file sizes and frame times. Check the low tier and record device limits.
Keep map rebuilds and their generated data in the same checkpoint.

### 6B–6D implementation and checks

- **6B** fills ribbon gaps, rounds eligible junction corners in the streamed pavement
  and physics meshes, and keeps divider paint out of crossings. Raised edges follow
  mapped roundabouts and safe gaps at tagged refuge islands. Standalone footbridges
  have railings. Mapped stairs with sufficient rise have treads above a smooth collider.
  Vehicles check exit space before turning and stop short of a crossing road when
  they cannot continue. Drainage, reflectors and additional barriers still need
  verified locations. Do not scatter these along every road.
- **6C** imports OSM signal nodes and crossing attributes. Ankara has 347 mapped
  nodes and İstanbul 255. A node can serve several approaches. The simulation
  infers right-side kerb positions and stop lines from road geometry, and skips
  unsafe sites. The test scene places 448 and 221 vehicle heads respectively,
  with 117 and 46 controlled crossings. These are simulated junction groups,
  timings and placements. The city indexes do not contain surveyed pole positions
  or actual signal schedules. Three instanced draws cover visible signals.
- **6D** shares pedestrian models, routes, signal timing and vehicle footprints.
  Couriers and scooters use a base fleet of 105 plus 50 trips weighted toward
  destinations. In the high-density test fixture, starting positions within 300 m
  of a destination increased from 28 to 65 in Ankara and from 29 to 76 in İstanbul.
  Across the twelve 90-second runs, 31 distinct rider encounters within 120 m
  included 14 from the base fleet, counted once per run. This varies by location.
  Akay had no riders in range. Check rider trips there with the next 6A work.
  Low uses two distant batches beyond 38 m and drops riders past 125 m.
- The mixed traffic check sampled 180,885 car and bus poses and 25,360 rider poses
  with no detected overlaps or off-road centres. Recheck with the command below
  after updates. These are sampled positions, not full city coverage.
- Local checks use `/ankara?debug&signal=330` and `/istanbul?debug&signal=180`.
  Add `&rider=1` or `&rider=60` to follow a scooter or courier in the dev build.
  On Low at 390 × 844, the settled İstanbul crossing showed 88 calls, 0.41 million
  triangles and 56–60 fps (about 17–18 ms per frame) in a desktop browser.
  A more demanding Ankara rider view showed 19 fps on Medium at phone size
  during a viewport change. Loading and abrupt camera moves still cause stalls.
  Verify on physical phones.

### 6A underpass coverage

Use the [Phase 6A development guide](UNDERPASSES.md) for the Kuğulu example, route
checks, rebuild steps and mobile budgets. The [portal inventory](UNDERPASS-INVENTORY.md)
links the remaining fallback locations in both cities to their source map ways.

Use `/ankara?debug&underpass=1` or `/istanbul?debug&underpass=5` on the dev server.
Change the number to check another entrance. Tap the open ramp to drop Badem
below street level. A pair of numbers identifies two directions or distinct routes.

| City | Preview | Route |
| --- | --- | --- |
| Ankara | 0, 1 | Akay north to west, then the next underpass on İsmet İnönü Bulvarı |
| Ankara | 2, 3 | Atatürk Bulvarı |
| Ankara | 4, 5 | Hipodrom Caddesi and Talatpaşa Bulvarı |
| Ankara | 6, 7 | 2004 Kavşağı |
| Ankara | 8, 9 | Celal Bayar Bulvarı |
| Ankara | 10, 11 | Atatürk Bulvarı at Kuğulu Park: northbound, and southbound through an open cut to Cinnah Caddesi |
| İstanbul | 0, 1 | Haşim İşcan Alt Geçidi |
| İstanbul | 2, 3 | Atatürk Bulvarı and Gazi Mustafa Kemalpaşa Caddesi |
| İstanbul | 4, 5 | Cumhuriyet Caddesi to Tarlabaşı, and Tarlabaşı to Asker Ocağı via Taksim |

The city configs list directed OSM ways. The pipeline checks node continuity and
divides the straight open section between two tunnels on İnönü so the ramps meet
at street level. The depth (5.6 m), clearance (4.65 m) and ramp lengths are estimates.
Short one-way links can carry buses through to a matching lane on the next street.
Warm ceiling strips use vertex colours. There are no extra light sources.

- `tests/underpasses.test.ts` checks 13,879 lane positions, both spawn levels,
  controller travel, through trips and bus exits. A rider blocks a queue of a bus
  and two cars at each exit. With the rider moved overhead, the slowest queue
  cleared the ramp in 18.8 s in Ankara and 20.3 s in İstanbul without recycling.
- Run `TRAFFIC_REPORT=1 node --import tsx/esm --test tests/traffic.test.ts`
  for 90 seconds of simulated traffic per site and density. Both densities at
  Akay and Taksim showed no overlaps or off-road centres. Across 12,774 ramp
  and tunnel samples there, the longest continuous stop was 0.2 s.
- The 10 paired Ankara routes use five passage meshes (13,914 triangles). The six İstanbul
  routes use three (8,352 triangles). Terrain cuts add 2,231 and 928 net triangles
  respectively. The two indexes grew by 659 bytes combined since the pilot.
  The desktop browser showed about 60 fps on Low at 390 × 844 inside Taksim
  (134 calls, 0.82 million triangles). Confirm on a physical phone.
- **Kuğulu Park, northbound Atatürk Bulvarı** (preview 10). Ways 8743185 → 233924260 →
  227090524 → 5062700 share nodes 29427582, 6380779166 and 94023828 in travel order. All are
  `oneway=yes`, the two inner ways `tunnel=yes` and `layer=-1`, two lanes; live OSM matched the
  cache on 16 December 2026. Street imagery is not yet checked. Entrance `7506,15804`, exit
  `7139,14205`. Ankara fallback records went from 88 to 86; routes 0–9 are unchanged. 863 lane
  probes over 321 m, a car's through trip, a bus exit from both lanes and a cleared queue pass.
  In the 90-second report, 3–5 traversals per run at both mouths, longest wait 0.2 s, no
  overlaps. Badem walked down, through 5.6 m below the street and back on desktop. On the
  Android emulator at Low inside the bore: 50–55 fps, about 1.4 GB.
- **Kuğulu Park, southbound to Cinnah Caddesi** (preview 11). Ways 10652790 → 227090527 →
  9861325 → 9861326. Way 9861325 (layer -1, no tunnel tag) is listed in `openCuts`: street
  imagery (April 2026) shows two lanes in an open cut, walls about 5 m high where the roof ends,
  falling to low parapets as it climbs, then level with the street where it merges with the
  street-level link (way 217932675) and Cinnah Caddesi widens to four lanes. The compiler keeps
  the roof's end as a point (`open` in the generated route). The exit ramp climbs over the whole
  cut, is level for its last 15 m and has no walls there (the merge), and the route ends at the
  merge so Cinnah Caddesi keeps its four lanes as a street of its own. The link was mapped over
  the cut's west half; `nodeShift` moves its points 1.3–2.5 m away (its junctions move with
  them). Ankara fallback records went from 86 to 84; routes 0–10 are unchanged; İstanbul's data
  is byte for byte the same. 1,184 lane probes over 441 m, a through trip, bus exits and a
  cleared queue pass (the queue fixture now allows the time to drive a ramp longer than 75 m).
  Both directions share one mesh (3,410 triangles, capped at 3,600 beside the 15,000 of the
  other passages, which stand 800 m and more away).
- Street-level road surfaces, their collision skirts and pavements now stop at an open ramp's
  wall (in metre-long pieces beside it); pavements along a ramp lose their gutter and kerb bevel.
  Probing every half metre across the passages, Ankara's ten earlier routes went from up to 279
  surface hits each to a few probe seams, and both Kuğulu routes have none.
- Open at Kuğulu Park: in the 90-second report at high density, cars on the southbound cut wait
  up to 27 s. The cause is 35 m south: a car joining Cinnah Caddesi from way 852520049
  (a one-way residential street) waits for an exit spot that stays occupied, most likely by a parked car, and blocks
  the lane behind it. Fix the merge rule before relying on that report.
- Next: audit all remaining portals, connect verified routes, prevent traffic entering
  unresolved ends and test each entrance and exit.
  Include the remaining Akay forks, service connections and rider journeys.
  Review obstructions at Gençlik Caddesi and İstanbul Caddesi in Ankara. Coastal
  roads in İstanbul also need below-sea-level handling. The 84 Ankara and 62 İstanbul
  fallback portal records can include duplicates. Keep uncertain links closed.

### Phase 5 checkpoints

The [street life notes](STREET-LIFE.md) cover references, measurements and remaining gaps.
Keep all three checkpoints together when continuing from this branch.

- **5a** (`616422f`) covers furniture, signs, walls, entrances and paving. Rebuilt both
  maps and removed the Gezi and Seğmenler views from Places. Keep both parks in the world.
  Only a small set of mapped bus stops is available. Expand coverage with verified data.
- **5b** (`ed5fe0a`, original Phase 6) adds contact shade and uses the placement of real
  geometry for overhangs, vehicle footprints and street objects.
- **5c** (original Phase 7) seats people on benches, adds waiting passengers, gestures,
  parcel carriers and local animal reactions. Space walkers and groups at spawn.
  Passing through busy crowds still needs playtesting.
- All 39 tests passed with `TRAFFIC_REPORT=1`. The production build passed with the
  existing chunk size and GLTFLoader warnings. Checked Kızılay, İstiklal and Kuğulu
  in the running game. Measure sustained performance and touch on physical phones.

### Phase 4 checkpoint

Both cities share new trees, slope-aware shade, pond edges and clearance checks for
park furniture. [Park references and measurements](PARKS.md) explain the estimates
for Kuğulu, Seğmenler and Gezi. Phase 5 removed the last two views from Places. Both city datasets
were rebuilt. On low, the tree layer has 14–24% fewer triangles at the three comparison
points before camera culling, with 6–18 more enabled batches.

- Checked all three parks at cat height, including desktop and 390 × 844 views.
  Rechecked the Kuğulu fountain, swan houses and bank, and a bench that had extended
  across a path at Gezi. Crowds bunched near the pond. See Phase 5c for the spacing changes.
- New destinations changed traffic distribution and exposed a car cutting a corner
  near İstiklal. Turns now check the lane grid and try tighter curves when needed.
  The 90-second runs at two densities found zero overlaps and zero off-road centres
  across 99,386 sampled car and bus positions. Body corners can still overhang kerbs.
- All 29 tests passed with and without `TRAFFIC_REPORT=1` using
  `node --import tsx/esm --test tests/*.test.ts`. The production build passed with the
  existing chunk size and GLTFLoader warnings. All files are under 25 MB.
  Frame rate still dipped during map flights. Test sustained performance, memory and
  touch input on physical phones before release.

### Phase 3 checkpoint

Both cities share the new window, entrance, balcony, shopfront and roof details.
[Architecture references](ARCHITECTURE.md) cover seven areas with local variations.
The appearance of ordinary buildings is inferred from neighbourhood references and map
features. Keep checking individual streets against real views before making corrections.

- Run `ARCHITECTURE_REPORT=1 node --import tsx/esm --test tests/*.test.ts` and
  `npm run build`. All 23 tests passed and all built files were below 25 MB. Vite still
  warns about the Rapier chunk size and mixed static and dynamic GLTFLoader imports.
- Compared all 44,998 building records in 806 tiles at each level with `4129016`.
  Each tile still produces one building mesh. The figures below sum the whole city at
  a single detail level. The game streams a mix of levels as the camera moves.

| City | Far triangles, before → after | Lite | Full |
|---|---:|---:|---:|
| Ankara | 362,485 → 362,233 | 695,247 → 578,463 | 2,734,021 → 2,683,703 |
| İstanbul | 504,307 → 503,461 | 1,262,288 → 1,165,841 | 3,928,070 → 3,315,993 |

- Checked Kızılay and the Kuğulu approach in Ankara, plus Galata and İstiklal in İstanbul.
  Desktop and 390 × 844 views exposed a projecting bay cutting into an arched window on
  İstiklal. Rechecked the same spot after aligning the geometry with the window columns.
- The desktop browser slowed during loading and camera flights. Sustained frame times,
  shader cost, touch play and memory on a physical mid-range phone remain unverified.
  Some open spaces around Kızılay still look bare. Use mapped landscaping and furniture
  references in Phases 4 and 5.

### Phase 2 checkpoint

Both cities now share a grid of oriented vehicle footprints. Cars and buses follow offset
lanes, take curved turns and queue at merges. Parked vehicles, trams, scooters, couriers
and walkers on checked zebra crossings share that space. Ordinary walks avoid the tram
tracks. Nearby wheels and brake lamps animate in the existing instanced vehicle batches.

- Run `TRAFFIC_REPORT=1 node --import tsx/esm --test tests/*.test.ts` for the longer
  checks and `npm run build`. All 18 tests and the build passed. No built asset reached 25 MB.
- The 90-second runs at 10 Hz sampled 116,368 car and bus positions within 200 m of
  Kuğulu, Kızılay, Galata Bridge and İstiklal at low and high density. Independent boxes
  from the vehicle transforms found zero overlaps with other cars, buses, parked cars or
  trams. All sampled centres were on mapped road surfaces. Traffic was still moving in
  the final three seconds in each run. The default test uses 25 seconds per run.
- A separate 60-second simulation checked 105 scooters and couriers in İstanbul and
  104 in Ankara against the traffic grid. No overlaps were detected. Player steering
  and every possible junction were outside that check.
- Checked Kuğulu at 1040 × 650 and İstiklal at 390 × 844 in the desktop browser.
  Frame rate dipped during the map flight and recovered at street level. Measure loading,
  sustained frame times, memory and touch controls on physical phones before release.
- A centre on asphalt does not guarantee every corner of a turning bus clears the kerb.
  Busy merges can still queue. At disconnected road ends, traffic waits until it can
  rejoin off camera and away from Badem. Do not invent missing links in the map.

### Phase 1 checkpoint

Both cities have fitted road widths, raised kerbs and lowered crossings. The map builder
calculates clearances. Nearby pavement meshes and collision patches load as Badem moves.
The taxi rank uses checked parking spaces. The Kuğulu Park approach exposed the moving
vehicle overlaps addressed in Phase 2.

- Run `node --import tsx/esm --test tests/*.test.ts` and `npm run build`. All 12 tests
  passed on this branch, including walking up and down both kerbs in Rapier.
- The audit samples non-bridge main roads and streets about every metre, 0.5 m inside
  each edge or on the centreline where narrower. Using the original widths, 2,351 roads
  had samples inside buildings. Fitted widths left 22 in İstanbul and 16 in Ankara.
  Every remaining case also has a mapped centreline conflict. No sampled hit was on a
  section open to cars. Check references before changing any of those map features.
  Run `STREET_REPORT=1 node --import tsx/esm --test tests/city-streets.test.ts` for
  road indices in the current city files. They can change on a rebuild.
- All 2,343,763 pedestrian route samples cleared driving lanes and walls. These checks
  cover routes and street geometry. Vehicle bodies, turns and moving crowds need separate tests.
- Checked Galata and Kuğulu Park in the local game, including a 390 × 844 viewport and
  a desktop view. Physical phone frame times, memory and touch play still need measurement.
  On the lowest tier the nearby pavement batches at the Galata and Kuğulu map targets
  contained 1,320 and 7,712 triangles respectively, across one and four meshes.

## Sequence

1. **Street geometry.** Fit road edges independently between real walls. Leave space for
   shopfronts and pedestrians. Check building corners, balconies, awnings, parking, trees and
   lamps. Give pavements height, kerbstone joints, gutters and dropped crossings. Keep
   intersections, stairs, hills, bridges and shared lanes traversable. Use the same geometry for
   drawing, ground heights and collision. Flag questionable source data for review.
2. **Traffic and pedestrian safety.** Check spawn spacing, queues, junction priority, turning
   curves, crossings, parked vehicles, buses, trams and couriers. Include braking, wheel movement
   and brake lights. Use nearby lane and occupancy checks. Measure body overlaps separately
   from lane containment, including on the low tier.
3. **Architecture.** Build reference sets for Tunalı Hilmi, Kızılay, Çankaya, Ulus, Galata,
   İstiklal and Sultanahmet. Vary proportions, window recesses, curtains, balconies, entrances,
   shop interiors and rooflines according to the area. Ground dishes, tanks and other equipment.
4. **Trees and parks.** Follow actual planting, paths, pond edges and local species. Vary age,
   canopy shape, branching and understory. Compare Kuğulu, Gezi and Seğmenler at cat height.
5. **Street life** combines three checkpoints.
   - **5a. Street furniture and materials.** Fit stops, planters, street plates, bins, wall finishes,
     thresholds and paving transitions to real locations. Only use verified text and licensed assets.
   - **5b. Light and shade.** Add contact shade where buildings, balconies, awnings, vehicles, trees
     and street objects meet their surroundings. Prefer baked detail and vertex colours.
   - **5c. Everyday life.** People waiting, talking, sitting, making deliveries and noticing animals.
     Let birds and street cats respond locally. Simplify distant behaviour.

6. **Roads, infrastructure and mobility.** Follow the four Phase 6 checkpoints above.

**After mobility, Phase 8. Cat-scale exploration.** Look for low walls, ledges, gaps, chairs,
sheltered resting places, water bowls and sunny steps. Make them useful to Badem on ordinary streets.

## Reviewing each phase

- Prioritise shared improvements across both cities. Check Tunalı Hilmi, Kızılay, Galata and
  İstiklal, plus ordinary narrow streets and slopes. Compare map view and Badem's view.
- Preserve the quality tiers. Prefer offline calculations, shared materials, instancing and nearby
  detail. Track frame time, draw calls, triangles, loading, memory and file sizes. Aim for steady
  30 fps on mid-range phones and 60 fps on capable phones and desktop. A phone-sized desktop
  window checks composition. Record physical device measurements separately.
- Follow the build and verification instructions in [AGENTS.md](../AGENTS.md). Record remaining
  problems, test results and the next approved step when resuming after a context change.
