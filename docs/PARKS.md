# Trees and parks

Use **Places** for Swan Park (Kuğulu) in Ankara. Reach Seğmenler from the map
near Kuğulu and Gezi from Taksim Square in İstanbul. The latter two parks have no
separate Places entries. Check the map and walk the paths beside each pond. Keep the shore visible from Badem's height.

## Mapping and references

OpenStreetMap supplies the boundaries, paths, bodies of water, individual trees and
tree rows. The builder uses genus, species and leaf type where recognised. Many records
lack these tags. Unclassified street trees use a broadleaf form. The park mixes, ages,
branching, colours and extra planting are estimates. The illustrations and photos in the
following references were used for study only.

- **Kuğulu** ([map](https://www.openstreetmap.org/way/10126955)). Keep the north
  plaza and kiosks clear, with taller plane trees, poplars, pink Judas trees and low
  shrubs beyond. Use willows near the water. See the
  [Ankara guide, p. 104](https://hacibayram.edu.tr/api/files/1/Hac%C4%B1bayram%20AHBV/dilmer%28tr-TR%29/Ankara%27da%20Yasam%20Rehberi.pdf#page=104),
  [park description](https://okuldisiogrenme.eba.gov.tr/mekan-detay/kugulu-park-5136),
  [Ankara Visit](https://ankaravisit.com/tr/places/kugulu-park) and the
  [pond photograph in the provincial environment report](https://webdosya.csb.gov.tr/db/ced/icerikler/ankara_-cdr2021-20220902104900.pdf#page=200).
- **Seğmenler** ([map](https://www.openstreetmap.org/relation/15262208)). Preserve
  the open valley lawn. Concentrate the mix of broadleaf trees and pines in the mapped
  woodland patches. See [ANFA's park overview](https://anfa.com.tr/segmenler-parki/)
  and the [regional vegetation guide](https://ankara.meb.gov.tr/meb_iys_dosyalar/2025_02/07102248_sehirlerimizankara_31102024_kucuk1.pdf#page=58).
- **Gezi** ([map](https://www.openstreetmap.org/way/4471925)). Leave the long paths
  and grass plots open. Use planes alongside broadleaf forms for the other deciduous
  trees. See the [municipal bulletin, p. 38](https://www.ibb.gov.tr/tr-TR/BilgiHizmetleri/Yayinlar/IstanbulBultenleri/Documents/2013/haziran2013_istanbul_bulteni.pdf#page=38)
  and [İstanbul Ağaç's 2024 report, p. 83](https://agac.istanbul/faaliyetraporu2024/agac-2024-faaliyet-raporu-ev.pdf#page=83).

## Cost and checks

The city config selects a park by its OSM name. The map build handles spacing,
exclusion zones, grass tones and the local grade around water. Extra trunks keep
3.5 m from existing trees. Both cities use the same instanced models. Nearby branches
and shade are selected from 64 m blocks. The lowest and low tiers cap secondary
branch instances at 96 and 192 respectively.

The table compares Phase 3 (`e72d245`) and Phase 4 at fixed map coordinates, one
metre above terrain. Each number sums tree mesh triangles times instance counts
before camera culling, including nearby details, shrubs and contact shade. Batches
count enabled, nonempty meshes. These figures exclude the rest of the scene.

| Park (x, z in m) | Lowest triangles | Low triangles | High triangles | Batches |
|---|---:|---:|---:|---:|
| Kuğulu (797, 1440) | 702,880 → 557,921 | 710,536 → 567,339 | 792,520 → 635,273 | 42 → 60 |
| Seğmenler (967, 2098) | 659,536 → 505,809 | 674,056 → 511,993 | 844,192 → 629,911 | 42 → 58 |
| Gezi (1258, −2997) | 119,562 → 100,582 | 131,442 → 112,742 | 168,330 → 147,754 | 43 → 49 |

At Kuğulu the nearby portion on low grew from 20,328 to 29,966 triangles. The
total fell because distant trees are simpler and overlapping procedural planting
is less dense. Measure draw calls, loading, memory and sustained frame times during
a walk on a mid-range phone before drawing conclusions about performance.

Run `node --import tsx/esm --test tests/parks.test.ts` for checks at fixed coordinates
independent of the Places list.
Keep the traffic tests in the review because Places also affects vehicle distribution.
