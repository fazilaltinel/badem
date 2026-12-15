# Phase 6A developer guide

**Start with the northbound Atatürk Bulvarı passage beside Kuğulu Park.** Trace one direction, rebuild Ankara, prove a complete trip, then commit that route. Treat the southbound Cinnah Caddesi passage as a separate investigation. The two directions look similar in the game but have different map tags, widths and connections.

This guide describes game commit `7983a45` on `codex/phase-6-mobility`. It adds no routes. The [roadmap](ROADMAP.md#6a-underpass-coverage) lists the 10 working Ankara directions and 6 İstanbul directions. The [remaining portal inventory](UNDERPASS-INVENTORY.md) gives the map location, source way, endpoint node and possible connecting ways for **every current fallback position**.

| If you want to… | Start here |
| --- | --- |
| Add your first route | [Set up](#1-prepare-a-safe-working-branch) · [Kuğulu worked example](#3-work-through-kuğulu-park) · [Check the way IDs](#5-run-a-candidate-through-the-compiler-in-memory) |
| Find another location | [Map inventory](UNDERPASS-INVENTORY.md) · [Trace a chain](#4-audit-the-rest-of-both-cities) |
| Diagnose a broken passage | [Engine and file map](#2-understand-what-the-engine-builds) · [Error lookup](#5-run-a-candidate-through-the-compiler-in-memory) |
| Verify and save your work | [Rebuild](#6-edit-rebuild-and-inspect-what-changed) · [Mobile budget](#7-keep-the-mobile-budget-and-tests-meaningful) · [Checks](#8-run-the-release-checks-locally) · [Commit](#9-record-a-small-reviewable-checkpoint) |

## 1. Prepare a safe working branch

Start in the repository root. Leave `main` alone. A push there publishes the game. If you already have the guide branch checked out, start from that clean checkout so your new branch includes these notes. Otherwise choose the branch containing both the guide and the Phase 6 work. Use a different branch name if you have already started this batch.

```sh
git status -sb
git log -3 --oneline
git merge-base --is-ancestor 7983a45 HEAD && echo "Phase 6 base present"
git switch -c codex/phase-6a-kugulu
node --version
```

Check for a clean working tree and the success message **before** switching. Node 22.18.0 was used for the checks below. Run `npm ci` if dependencies are missing. The map files in `public/data/` are already built. The input caches in `raw/` are ignored by Git. If the caches are missing, skip ahead to the rebuild instructions in section 6, rebuild the unmodified city first, and inspect any differences before using the way IDs below. Use the same source snapshot for the entire batch. Keep a copy of a working cache outside Git if you plan to refresh it.

Get a baseline while the dev server is stopped.

```sh
node --import tsx/esm --test tests/underpasses.test.ts
npm run build
```

| Baseline | Ankara | İstanbul |
| --- | ---: | ---: |
| Directed routes | 10 | 6 |
| Fallback records | 88 | 62 |
| Distinct fallback positions | 87 | 62 |
| Passage meshes | 5 | 3 |
| Passage triangles | 13,914 | 8,352 |
| Slowest queue after release | 18.8 s | 20.3 s |

A record is a mouth. A route is a complete directed trip. A single real junction may have many of each. The inventory also includes service roads, negative-layer ways and building passages. Never turn the number of records into a target number of tunnels. A fork can be missing even when its shared mouth is already open.

## 2. Understand what the engine builds

A dark, solid box means there is an entry in `index.portals`. The road builder found a possible underground endpoint near a surface endpoint. The fallback is drawn by `makePortals` and acts as an obstacle. Deleting it by hand leaves a broken route.

A working passage has an entry in `index.underpasses`. One route contains an incoming surface way, one or more covered ways and an outgoing surface way. The incoming way ends at the first covered node. The outgoing way begins at the last covered node. Every adjacent pair must share the **exact same node ID in travel order**.

```text
incoming surface       covered way(s)         outgoing surface
─────────╲________________________________________╱──────────
         start      entrance             exit     end
         open ramp   intact ground above    open ramp
```

| Question | File and function to read |
| --- | --- |
| Where do I add an ordinary route? | [Ankara](../cities/ankara.ts) or [İstanbul](../cities/istanbul.ts), `underpasses` in [CityConfig](../cities/types.ts) |
| What is in the map cache? | [fetch.ts](../pipeline/fetch.ts), `streets` query and `fetchOsm`. [geo.ts](../pipeline/geo.ts) converts latitude/longitude to east/south metres. |
| What makes a route valid? | [roads.ts](../pipeline/roads.ts), `buildRoads`, `buildPortals`, `splitApproaches` and `buildUnderpasses` |
| How do the headwalls disappear? | [build.ts](../pipeline/build.ts) removes fallback positions matching either endpoint of a compiled route, including duplicates at that exact decimetre key. |
| Where is height decided? | [underpasses.ts](../src/world/underpasses.ts), `connect` assembles one continuous profile and marks the two original roads with `cut`. `drivingRoads` substitutes the combined profile for traffic. |
| How is the road drawn? | `buildPassage` in the same file builds floor, retaining walls, ceiling, trim, markings and matching solids. [ground.ts](../src/world/ground.ts) groups nearby passages and suppresses cut surface segments. |
| How can Badem reach the lower level? | [excavation.ts](../src/world/excavation.ts) clips terrain on open ramps for both the render mesh and [Rapier patches](../src/game/physics.ts). [main.ts](../src/main.ts) includes the passage meshes in map picking. Check `Physics.openSpot` and [followcam.ts](../src/game/followcam.ts) when a tap or camera snaps upstairs. |
| Who can use it? | [driving.ts](../src/life/driving.ts) builds streets, lane paths and turns. [traffic.ts](../src/life/traffic.ts), [riders.ts](../src/life/riders.ts) and [roadSpace.ts](../src/life/roadSpace.ts) handle movement, signals, occupancy, queues and height separation. |

**Units matter.** The city config holds OSM **way IDs**. A generated [Underpass](../src/world/data.ts) holds `from` and `to` as **indices in that build’s roads array**, `lanes` as a count, and `p` as the flattened covered centreline `[x0,z0,x1,z1,…]` in decimetres. The client uses metres. East increases x, south increases z. In `portals`, the fields are `[x,z,dx,dz,width]` with x, z and width in decimetres and direction multiplied by 100. That direction points **into the opening at either end**, so it cannot tell you which way cars go.

## 3. Work through Kuğulu Park

The cached map has four fallback positions within 500 m of `kugulu`. Use [the inventory](UNDERPASS-INVENTORY.md#ankara) for clickable map references. Recheck against the local cache and recent real imagery before accepting dimensions, access or cover.

### A. Atatürk Bulvarı, south to north

| Role | OSM way | First node → last node | Cache observation |
| --- | --- | --- | --- |
| Incoming | [8743185](https://www.openstreetmap.org/way/8743185) | 29427580 → 29427582 | Surface, two lanes |
| Covered | [233924260](https://www.openstreetmap.org/way/233924260) | 29427582 → 6380779166 | `tunnel=yes`, about 45 m |
| Covered | [227090524](https://www.openstreetmap.org/way/227090524) | 6380779166 → 94023828 | `tunnel=yes`, about 120 m |
| Outgoing | [5062700](https://www.openstreetmap.org/way/5062700) | 94023828 → 94046403 | Surface, two lanes |

Try the read-only check in section 5 **before** editing. With the current cache it accepts this candidate. After verifying the real street, the proposed addition at the end of `cities/ankara.ts`’s `underpasses` array is

```ts
// Kuğulu Park, northbound Atatürk Bulvarı. Two covered ways meet at node 6380779166.
[8743185, 233924260, 227090524, 5062700],
```

Appending preserves the existing numbered previews. Expect **slot 10**, two lanes, entrance `7506,15804` and exit `7139,14205`. The current in-memory check gives `from=934` and `to=922`. These indices can change on a rebuild. In isolation this would bring Ankara to 11 routes and remove two fallback records, leaving 86 if nothing else changes.

**Two performance checks will need attention.** A read-only trial using the current fitted streets, terrain and candidate link produced 15,344 passage triangles in 6 meshes. Both bus lanes found an onward turn. This was an estimate made without regenerating the map or driving Badem through it. The current test requires fewer than 15,000 triangles and at most half as many meshes as routes. For 11 routes that allows only 5 meshes. See section 7 before accepting a new baseline.

### B. Cinnah Caddesi, north to south

| Role to investigate | OSM way | First node → last node | Why it matters |
| --- | --- | --- | --- |
| Incoming | [10652790](https://www.openstreetmap.org/way/10652790) | 60564877 → 94046367 | Two lanes, ends at `7064,14224` |
| Covered | [227090527](https://www.openstreetmap.org/way/227090527) | 94046367 → 29431479 | About 172 m with `tunnel=yes` |
| Unresolved | [9861325](https://www.openstreetmap.org/way/9861325) | 29431479 → 29431481 | About 193 m, `layer=-1`, `width=4`, `lane_markings=no`, no tunnel or lane count tag |
| Onward | [9861326](https://www.openstreetmap.org/way/9861326) | 29431481 → 276961525 | Four lanes, starts at `6617,17782` |
| Other incoming link | [217932675](https://www.openstreetmap.org/way/217932675) | 85899210 → 29431481 | Joins the same node. It also ends here, so it cannot be the outgoing way. |

The four-way chain `10652790 → 227090527 → 9861325 → 9861326` fails **Review cover**. Ending it one way earlier fails **Review underpass approach 9861325** because `buildRoads` skips negative layers. Both failures are reproducible with section 5. Also, the current lane default would infer two lanes for the 4 m stretch, calling for 6.4 m inside the passage. Do not use this chain as a drop-in fix.

First identify the real end of the roof, the start and end of the open trench, actual lane count, and where the side link joins at grade. Check both the overhead street and the lower road in imagery. A negative layer only establishes relative order. It does not say where a roof exists or how deep the roadway is.

- **If the continuation is an open depressed road**, represent it explicitly as open. Keep the covered section’s ceiling separate. Extend the profile with the measured open section and a safe climb to the merge. Clip terrain only over the exposed part. The standard exit ramp uses roughly 75 m and cannot express an arbitrary 193 m trench by itself.
- **If only part is covered**, use verified boundary nodes or distances and split the geometry there. Keep the remainder open. If the entire way is genuinely covered, document the evidence in a narrowly scoped city correction and validate the effective width.
- **If the evidence is insufficient**, record the unresolved way and leave it closed. Add a stopping point upstream of the obstruction if necessary. Give drivers a legal alternate continuation where one exists. Keep any off-camera recycling out of sight and never recycle a ridden vehicle.

A mixed open/covered chain needs a small schema change. One option is an optional list of verified spans with a way ID, cover type, start/end distance and lane or width information. This is a design suggestion, **not an existing field**. Keep corrections in the city config. Teach the compiler to validate order and continuity, split at span boundaries before simplifying, and prevent the original surface ribbon from being drawn twice. Carry the spans through the generated type, `connect`, `buildPassage`, excavation and tests. Keep the current simple arrays working unchanged. Never globally promote every negative-layer way to a tunnel.

## 4. Audit the rest of both cities

Start with the [inventory](UNDERPASS-INVENTORY.md). To reproduce the Kuğulu lookup locally, paste this entire block into the terminal from the repository root. Change `ankara kugulu 500` to `istanbul taksim 500` or `istanbul all` for the whole city. It only reads files. It includes nearby endpoints to help find candidates. A match within 1.1 m is a search aid only.

```sh
node - ankara kugulu 500 <<'JS'
const fs = require('node:fs')
const [city, place = 'all', metres = '500'] = process.argv.slice(2)
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'))
const idx = json('public/data/' + city + '/index.json')
const ways = json('raw/' + city + '/osm-streets.json')
const { lat, lon, kx, kz } = idx.proj
const centre = idx.hotspots.find(h => h.id === place)?.pos
if (!centre && place !== 'all') throw Error('Unknown hotspot ' + place)
const portals = idx.portals ?? []
const groups = new Map()
for (const [x,z,dx,dz,w] of portals) {
  if (centre && Math.hypot(x/10-centre[0], z/10-centre[1]) > Number(metres)) continue
  const key = x + ',' + z
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push({ dx, dz, width:w/10 })
}
console.log('City records', portals.length, 'Selected locations', groups.size)
for (const [key, mouths] of groups) {
  const [x,z] = key.split(',').map(Number)
  const north = lat - z/10/kz, east = lon + x/10/kx
  console.log(key, north.toFixed(6), east.toFixed(6), mouths)
  for (const w of ways) {
    const t = w.tags ?? {}
    if (!t.highway || !w.nodes?.length || !w.geometry?.length) continue
    for (const i of [0, -1]) {
      const p = w.geometry.at(i)
      if (Math.hypot((p.lon-east)*kx, (p.lat-north)*kz) > 1.1) continue
      console.log(i === 0 ? 'starts' : 'ends', w.id, w.nodes[0], '->', w.nodes.at(-1),
        t.name ?? '-', t.highway, 'oneway', t.oneway, 'layer', t.layer,
        'tunnel', t.tunnel, 'lanes', t.lanes, 'width', t.width)
    }
  }
}
JS
```

For each mouth, follow node IDs through the cache. The other endpoint of the first way can be far outside your search radius. This second lookup catches intermediate ways that never create a surface portal. Change the city and node ID on the first line, then repeat at the next node.

```sh
node - ankara 6380779166 <<'JS'
const [city, id] = process.argv.slice(2)
const ways = require('./raw/' + city + '/osm-streets.json')
for (const way of ways) {
  if (!way.tags?.highway || !way.nodes?.includes(Number(id))) continue
  console.log(way.id, way.nodes[0], '->', way.nodes.at(-1), way.tags)
}
JS
```

1. Match the mouth to a real road and direction. Look at the current OSM way and its history if the live geometry differs from the cache. Use the cache IDs for the build you are testing.
2. Follow one legal direction from a surface way to a surface way. Verify the last node equals the next first node on every hop. A node in the middle of a way requires a deliberate split. A bridge crossing in plan view is not a turn.
3. Check signs and lane markings in real references where available. Record the reference, date, lane count, vehicle restrictions, cover boundaries, branches, planned ramp lengths, and any conflicting tags. Never copy third-party imagery into the game.
4. Trace the opposite direction independently. Do not reverse an array of IDs. Opposite carriageways usually have different IDs and endpoints.
5. Check that both surface ends are inside the detailed map and long enough for the ramp, and that the exit feeds a real onward street. Look for buildings, walls, footbridges, parked vehicles, signal heads and pedestrian paths over the proposed cut.
6. Classify the work before editing. Use the table below. Group related directions in a batch only when they can be verified independently.

| Case | How to proceed |
| --- | --- |
| Ordinary through route | Append one array in the city config. Require literal `oneway=yes` on every way and `tunnel=yes` on every interior way. Approach ways must survive `buildRoads`, be non-bridge one-way segments, and meet the covered endpoints. |
| Consecutive tunnels joined by a surface way | Study Ankara previews 0 and 1. Way `124897308` is the first exit and the second entry. `splitApproaches` only supports an approach that simplifies to exactly two points and is at least 160 m long. It divides it at the midpoint before street fitting. |
| Two-way road, `oneway=-1`, `oneway=1`, missing direction or `covered=yes` alone | The current compiler cannot accept these as ordinary directed chains. Verify direction and access. Implement explicit normalization or a shared two-way road model with tests if needed. Reversing a way also means reversing geometry, node order and direction-dependent metadata. |
| Shared bore, fork or merge | The current entry profile owns one `bore`, and a covered way or fitted approach cannot be reused freely. Model the common trunk once, create a level-aware junction at the real split, and give each branch its own exit. Avoid overlapping floors and duplicated traffic. Test simultaneous queues. |
| Service road, garage, building passage, rail or pedestrian tunnel | Determine actual access. `Network` normally routes cars on main and street classes. A fallback on a service road does not justify buses or a full-width public tunnel. Keep an explicit exclusion or add the appropriate access model. |
| Missing, clipped or ambiguous geometry | Check for a stale cache, an OSM split or the map boundary. Record why it is blocked. Never join by proximity, delete every headwall, or route a player or vehicle into an unverified void. |

**Suggested order after Kuğulu.** Work through uncomplicated paired routes in both cities. Revisit obstructions on Gençlik Caddesi and İstanbul Caddesi in Ankara. Then handle the remaining Akay forks, shared service connections and coastal İstanbul routes separately. Review way endpoints even where no portal remains. The matching rule removes every headwall at an accepted endpoint, including coincident service passages.

## 5. Run a candidate through the compiler in memory

Run this **before adding the candidate to the config**. Replace the arguments after `-` with the city and the directed way IDs. The command reads the installed TypeScript modules, checked-in map bounds and local raw streets. It writes nothing. It mirrors the road selection and two-metre inset in `pipeline/build.ts` for the current city bounds.

```sh
node --import tsx/esm --input-type=module - ankara 8743185 233924260 227090524 5062700 <<'JS'
import { readFileSync } from 'node:fs'
import { cities } from './cities/index.ts'
import { buildRoads, splitApproaches, buildUnderpasses } from './pipeline/roads.ts'

const [city, ...args] = process.argv.slice(2)
const ways = JSON.parse(readFileSync('raw/' + city + '/osm-streets.json', 'utf8'))
const idx = JSON.parse(readFileSync('public/data/' + city + '/index.json', 'utf8'))
const { x0, z0, x1, z1 } = idx.box
const roads = buildRoads(idx.proj, ways, { x0:x0+2, z0:z0+2, x1:x1-2, z1:z1-2 })
const chains = [...(cities[city].underpasses ?? []), args.map(Number)]
splitApproaches(roads, chains)
const links = buildUnderpasses(idx.proj, ways, roads, chains)
const { from, to, lanes, p } = links.at(-1)
console.log({ slot: links.length-1, from, to, lanes, entry:p.slice(0,2), exit:p.slice(-2) })
JS
```

If the route has already been added, use `const chains = cities[city].underpasses ?? []` and inspect the desired slot instead of appending a duplicate. A successful lookup checks source connectivity and approach selection only. Street fitting, terrain, traffic, collision and visual validation still require the actual build.

| Error or symptom | First checks |
| --- | --- |
| `Review missing, shared or reversed underpass way` | Inspect the raw way ID, nodes, geometry, literal one-way value and reuse of an interior way in a previous chain. |
| `Disconnected underpass before way` | Compare the preceding last node with this first node. Look for an omitted connector, wrong direction or fork. |
| `Review cover on underpass` | At least one inner way is required. Every inner way must be tagged `tunnel=yes`. Investigate open cuts and layers separately. |
| `Review underpass approach` | Inspect whether `buildRoads` filtered, clipped or split the way, whether the approach is already occupied, and whether each endpoint coordinate matches within 0.01 m. |
| `Review shared approach` or `Short shared approach` | Inspect the simplified geometry and length. A curved or short stretch needs its own continuous vertical profile. |
| Black box survives after rebuilding | Inspect both endpoint pairs of `p` against `idx.portals`, including duplicates. Confirm correct city, successful build and a fresh browser load. Check for a separate nearby bore. |
| Car or bus stops at an apparently open exit | Check the exit street’s start node and height, legal onward lanes, turn clearance, blocked exit, signal phase, parked bodies and barriers. `Network.plan` must produce a usable turn for the intended vehicle. |
| Badem falls, bounces upstairs or hits an invisible wall | Compare the passage floor, terrain clip, original road cut, fallback solids, streamed pavement and building colliders at the first failed coordinate. A good centreline can still hide a bad outer lane. |
| No traffic through a new route in a random run | Check `drivingRoads`, class, fitted width, one-way orientation and simulation range. Use a deterministic through trip before changing density. |

## 6. Edit, rebuild and inspect what changed

**Stop Vite before any map build.** Use Control-C in its terminal. Run the following commands separately. Rebuild only the affected city for a config edit. Rebuild both when changing shared pipeline logic. A cache refresh is a separate change that may alter unrelated streets and way IDs.

```sh
npm run build:map -- ankara
git status -sb
git diff --stat
```

For İstanbul use `npm run build:map -- istanbul`. Do not edit `public/data/<city>/index.json` manually. The build owns it. Review the generated files even if only the index was expected to change. If the build fails partway through, fix the cause and rebuild successfully before restarting Vite. On a fresh machine the first build needs network access for missing inputs. Use `npm run build:map -- ankara --refresh` only for a deliberate source update.

List generated slots and check for leftover mouth keys. This works without the raw cache.

```sh
node - ankara <<'JS'
const idx = require('./public/data/' + process.argv[2] + '/index.json')
const mouths = new Set((idx.portals ?? []).map(p => p.slice(0,2).join()))
console.log('Fallback records', idx.portals?.length, 'distinct keys', mouths.size)
console.table((idx.underpasses ?? []).map(({from,to,lanes,p}, slot) => {
  const entry = p.slice(0,2).join(), exit = p.slice(-2).join()
  return { slot, from, to, lanes, entry, exit, blocked:mouths.has(entry) || mouths.has(exit) }
}))
JS
```

Check that existing routes have not silently changed. In a new direction, the expected `from` and `to` are the incoming and outgoing surface segments. Reordering road indices between builds is possible. Compare endpoint coordinates and source ways, not indices alone.

## 7. Keep the mobile budget and tests meaningful

The profile currently resamples the covered centreline at steps no longer than 5 m. It tries to leave two surface segments at each end and uses ramps of roughly 75 m where space allows. The floor is estimated at terrain height minus 5.6 m. The ceiling is 4.65 m above the floor. The nominal half-width is `1.6 × lanes` metres, limited by the fitted approach edges. The compiler takes the minimum lane count across the chain, using two when unspecified. Inspect narrow passages, steep approaches and curves individually. These defaults are estimates.

**Before changing test expectations**, read [underpasses.test.ts](../tests/underpasses.test.ts) and [traffic.test.ts](../tests/traffic.test.ts).

- The directed counts are pinned to 10 and 6. After verifying a config edit, update only the expected count for the city you changed. Keep an independent expectation so a missing link fails the test. Add an assertion for the new mouth pair or a specific failure case.
- Tests currently expect **every** route to support a bus, have a bus exit for each lane, span over 100 m from ramp start to end and have more than 100 probes per lane on average. Short or restricted passages need a separate explicit fixture with access rules. Preserve coverage for the existing routes.
- The queue fixture puts one stationary rider in front of a bus and two cars for 12 s, then moves that rider 5.6 m overhead. All three must clear within the next 30 s without overlap or a jump of 2 m or more in a 0.1 s frame. It exercises an obstruction, not an actual riding journey. Add a real courier trip and a player handover check for new routes. Scooters normally use street-class roads only.
- The controller walks the whole profile in 0.15 m steps. A lane ray every 0.75 m must find the floor within 0.18 m. There are separate checks for a tap just inside the bore, a walkable surface above, absence of duplicate portals and an uninterrupted trip by the same car. Add a check for any new fork, short connector, tight curve or upper crossing.
- The 90-second traffic report exercises Kuğulu, Kızılay, Akay, Galata, İstiklal and Taksim at two densities. Its dedicated ramp views currently use Ankara slot 1 and İstanbul slot 5. It does **not** automatically centre a run on every new mouth. Add the new entry and exit as explicit test locations, using `link.p`’s first and last coordinate pairs divided by 10. Count actual traversals and waits on that link. Keep the existing locations.

**When a new route exceeds a rendering limit**

1. Measure the before/after triangle counts and the number of `roads.openings` meshes in the diagnostics. Measure actual visible calls and frame time at the same camera poses too. Total city geometry and visible geometry answer different questions.
2. Keep static geometry batched. `makeRoads` groups passage midpoints within 350 m of a group’s first midpoint. A distant, isolated passage may need its own batch for culling. Combining distant routes can save one call while drawing many hidden triangles.
3. First look for redundant faces and detail on straight runs. Keep floor, seams, height samples and clipping aligned. Preserve the positions needed for map taps. Use vertex colours for ceiling strips, avoid a light per lamp, and avoid a mesh per segment.
4. If a larger city genuinely needs a different budget, record city-specific limits and the measured rationale in the tests and roadmap. Keep a regression cap for existing routes and a measured allowance for new geometry. Do not simply delete the 15,000-triangle or mesh assertions. Keep each shipped file under 25 MB. Check [quality.ts](../src/engine/quality.ts) before changing any tier.
5. Compare Low and Lowest on a real mid-range phone when possible. Separate startup, streaming, settled and camera-turn results. Report resolution, tier, draw calls, triangles, frame time, stalls and hardware. A desktop phone-sized window checks layout but cannot establish phone GPU performance.

## 8. Run the release checks locally

```sh
node --import tsx/esm --test tests/underpasses.test.ts
TRAFFIC_REPORT=1 node --import tsx/esm --test tests/traffic.test.ts
node --import tsx/esm --test tests/*.test.ts
npm run build
node_modules/.bin/tsc --ignoreConfig --noEmit --moduleResolution bundler --module esnext --target es2022 --skipLibCheck --strict --types node,vite/client tests/underpasses.test.ts tests/traffic.test.ts
git diff --check
find dist -type f -size +24999999c
```

The file-size check should print nothing. The separate type check covers tests outside the main `tsconfig.json`. Read failures before changing expectations. A green build alone does not prove the ramp can be driven.

Start the dev server **only when ready to play**.

```sh
npm run dev -- --host 127.0.0.1 --port 5191 --strictPort
```

Use [Akay](http://127.0.0.1:5191/ankara?debug&underpass=1) and [Taksim](http://127.0.0.1:5191/istanbul?debug&underpass=5) as controls. Replace the number with the generated zero-based slot. [Ankara slot 10](http://127.0.0.1:5191/ankara?debug&underpass=10) is only valid **after** adding and rebuilding the northbound candidate as the next route. An invalid slot may show the overview. Use the dev build for these camera shortcuts.

### Drive and walk the same route

- [ ] Check both mouths from overhead and at cat height. Look for doubled asphalt, visible terrain inside the cut, stray markings, exposed seams, floating lamps and walls across the lane.
- [ ] Tap the exposed ramp and then the surface above. Confirm Badem starts on the intended level. Walk down, through and out, then back. Turn the camera at the mouth, on a slope and beneath the roof.
- [ ] Watch vehicles cross overhead while traffic travels below. Stop on the lower lane, let a queue form, leave it, and watch the same vehicles clear. Check both approaches with signals active. A finite red phase should release the queue.
- [ ] Check nearby signals and pedestrian paths after conversion. `Signals` currently skips cut profiles. A genuine surface signal sharing a long approach may need the surface segment split or a level-aware stop mapping. Keep upper-level walkers and furniture out of exposed cuts.
- [ ] Take a ride where legal. Check boarding, steering, braking, handover, parking, the horn and dismounting on keyboard and touch. `?debug&rider=60` follows a fleet index and does not guarantee a rider on your new road.
- [ ] Move far enough away for terrain and pavement patches to unload, then return. Repeat at desktop and phone width. Confirm the older Akay and Taksim routes still work. Stop Vite with Control-C before the next rebuild.

### Special case for coastal İstanbul

A physically valid dry tunnel may lie below the sea threshold. Review `Physics.openSpot` (rejects hits under 1.2 m), the `firm` and swimming checks in [game.ts](../src/game/game.ts), the 1.4 m ground check in [rides.ts](../src/play/rides.ts), the sea surface and camera behaviour together. Prove a point lies on a dry, connected passage floor at the correct level before making a local exception. Test the shore, open water, wet terrain, ferries and the upper surface as negative controls. Do not lower the water threshold globally.

## 9. Record a small, reviewable checkpoint

Use a short note per direction in your branch or the roadmap. Keep the inventory as a dated baseline or annotate decisions without erasing unresolved cases.

```text
City / real road / direction / source date
Entry key / exit key / ordered way IDs / verified shared nodes
Evidence for cover, width, lanes, access, grade and junctions
Decision and reason / unresolved branches or exclusions
Preview slot / affected generated files / portal count before and after
Lane probes / through trips / longest queue / rider and upper-level checks
Meshes and triangles before and after / visible calls / device and frame time
Tests run / manual locations checked / remaining risks
```

Stage the files you actually reviewed. For the first Ankara config-only batch, adjust the following list to match your changes. Include any other generated outputs that legitimately changed, and include source edits for shared behaviour in the same commit.

```sh
git status -sb
git add cities/ankara.ts public/data/ankara/index.json tests/underpasses.test.ts
git diff --cached --stat
git diff --cached --check
git branch --show-current
```

Confirm the branch is your feature branch. Review the staged source and generated summary. Only then commit locally.

```sh
git commit -m "Connect northbound Atatürk Bulvarı at Kuğulu Park and verify traffic"
git status -sb
```

If a route fails, remove that candidate from the config on your feature branch, rebuild the same city with the same cache, and rerun the checks. Keep the evidence for the next attempt. Leave publication and merging to a separate decision.
