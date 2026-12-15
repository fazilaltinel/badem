# Street life in İstanbul and Ankara

Phase 5 brings furniture, light and everyday activity together. A bench has one position,
height and facing direction. The park or street builder registers it, the ground shader
uses it for contact shade and the crowd uses it for seating and avoidance.

## Stops and references

The city inputs cover a small sample of OpenStreetMap platforms. The cached city extracts
lacked a complete stop layer and the live Overpass queries failed. These are the nodes in
configuration order, consulted through Mapcarta.

- Ankara, Atatürk Bulvarı and the Kızılay area
  [4621720954](https://mapcarta.com/N4621720954),
  [9906618864](https://mapcarta.com/N9906618864),
  [9906618860](https://mapcarta.com/N9906618860),
  [4621720940](https://mapcarta.com/N4621720940),
  [9906618858](https://mapcarta.com/N9906618858),
  [4563052472](https://mapcarta.com/N4563052472),
  [4621720942](https://mapcarta.com/N4621720942),
  [9906618851](https://mapcarta.com/N9906618851) and
  [9906618840](https://mapcarta.com/N9906618840).
- İstanbul, [Taksim](https://mapcarta.com/N4737705122),
  [Park Otel](https://mapcarta.com/N5596423325),
  [Tarlabaşı](https://mapcarta.com/N7112399780),
  [Eminönü](https://mapcarta.com/N9655469807) and
  [Aksaray](https://mapcarta.com/N3499281485).

The game fits the platform to the same side of a nearby road. Clearance and slope
determine whether a shelter, a pole or neither fits. Only positions are mapped.
Dimensions, shelter type, waiting passengers and exact placement are estimates.
For the design see [İETT covered stops](https://iett.istanbul/BBImages/Slider/Image/2022-performans-1.pdf#page=20),
[İETT stop markers](https://iett.istanbul/BBImages/Slider/Image/2023-i%CC%87ett-faali%CC%87yet-raporu.pdf#page=58)
and the [Ankara municipal bulletin](https://s.ankara.bel.tr/files/7114/8282/1076/614.pdf#page=3).
The game uses original geometry. The route panels have no invented names or advertising.

In an isolated street furniture build, Ankara placed six shelters and one pole from
nine points. İstanbul placed three shelters and two poles from five points. The previous
procedural placement produced hundreds of shelters without map evidence. Other districts
will have fewer stops until a fuller inventory is available. Park and hero street objects
can further restrict placement. The bus traffic simulation runs independently of the stops.

## Cost and checks

Low tier, camera one metre above the surface at the hotspot, street furniture and parked
vehicles only. Compare enabled batches and triangles before camera culling, using the same
street profiles, lane checks and building exclusions for each build. This isolated test
excludes park and hero street furniture, moving traffic, people and the rest of the scene.

| Location | Phase 4 batches | Phase 5 batches | Phase 4 triangles | Phase 5 triangles |
| --- | ---: | ---: | ---: | ---: |
| Kuğulu | 9 | 9 | 105,866 | 36,542 |
| Kızılay | 7 | 6 | 106,764 | 23,916 |
| Galata | 3 | 3 | 62,632 | 10,064 |
| İstiklal | 6 | 6 | 117,130 | 26,852 |
| Taksim | 7 | 6 | 106,618 | 22,260 |

Simpler distant lamps and bins, fewer shelters and shared batches reduce geometry.
Startup still pays for fitting and indexing objects. The new residents share the existing
figure batches, with a maximum of 16 within 48 m. Parcels use one additional nearby batch.
People turn toward the pavement edge with a parcel at a pause. There is no recipient
or simulated exchange. Flocks exclude distant birds from their uploads beyond 130 m.

- At full crowd density, compare pairs of walker centres less than 0.5 m apart within
  65 m of each hotspot. An isolated initial placement check without simit sellers, piers,
  crossings or park extras found 11 pairs at Kuğulu, 2 at Kızılay, 2 at Galata, 10 at
  İstiklal and 6 at Taksim before reserving standing room. It found zero at all five
  afterwards. Walkers may still bunch as they move. Test passing and petting during play.
- Run `TRAFFIC_REPORT=1 node --import tsx/esm --test tests/*.test.ts` and `npm run build`.
  The traffic run found zero overlaps and zero off-road centres in 110,514 sampled
  vehicle positions. Kerb overhang is a separate check. No built file exceeded 25 MB.
- Checked a shelter beside Güvenpark, a seat on İstiklal and the pond path at Kuğulu.
  The 1024 × 640 and 390 × 844 desktop browser checks cover framing and rendering.
  Map flights still cause frame drops and automatic tier changes. Measure sustained
  frame time, loading, memory and touch response on a mid-range phone before release.
