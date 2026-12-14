# Badem's city roadmap

The goal is to recognise a street before reading its sign and feel present there as a cat.
Keep the low-poly style. Study real streets, their proportions, everyday activity and differences
between districts. Keep the interface quiet and follow [İznik](DESIGN.md).

## Current work

Phase 1 is approved for İstanbul and Ankara on `codex/phase-1-streets`, starting at `1e60c7b`.
That starting point already includes the visual, lighting, landmark and pedestrian passes.
Preserve the work across branches. Ask before each further phase, create a fresh branch and
commit the tested changes there. Never merge or push to `main`. It publishes to badem.city.

### Phase 1 checkpoint

Both cities have fitted road widths, raised kerbs and lowered crossings. The map builder
calculates clearances. Nearby pavement meshes and collision patches load as Badem moves.
The taxi rank uses checked parking spaces. Cars can still overlap each other, as seen at
the Kuğulu Park approach. Use that junction as a Phase 2 test after approval.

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
5. **Street furniture and materials.** Fit stops, planters, street plates, bins, wall finishes,
   thresholds and paving transitions to real locations. Only use verified text and licensed assets.
6. **Light and shade.** Add contact shade where buildings, balconies, awnings, vehicles, trees
   and street objects meet their surroundings. Prefer baked detail and vertex colours.
7. **Everyday life.** People waiting, talking, sitting, making deliveries and noticing animals.
   Let birds and street cats respond locally. Simplify distant behaviour.
8. **Cat-scale exploration.** Look for low walls, ledges, gaps, chairs, sheltered resting places,
   water bowls and sunny steps. Make them useful to Badem on ordinary streets.

## Reviewing each phase

- Prioritise shared improvements across both cities. Check Tunalı Hilmi, Kızılay, Galata and
  İstiklal, plus ordinary narrow streets and slopes. Compare map view and Badem's view.
- Preserve the quality tiers. Prefer offline calculations, shared materials, instancing and nearby
  detail. Track frame time, draw calls, triangles, loading, memory and file sizes. Aim for steady
  30 fps on mid-range phones and 60 fps on capable phones and desktop. A phone-sized desktop
  window checks composition. Record physical device measurements separately.
- Follow the build and verification instructions in [AGENTS.md](../AGENTS.md). Record remaining
  problems, test results and the next approved step when resuming after a context change.
