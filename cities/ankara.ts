import type { CityConfig } from "./types";

// Ankara from Ulus, Hacı Bayram and the citadel in the north through Kızılay to Atakule and Çankaya in the
// south, Gazi and the National Library in the west to the castle, Kurtuluş Parkı and Seğmenler in the east,
// in full detail; the rest of the city around it as the simpler "outer" city. No sea: a city of hills.
export const ankara: CityConfig = {
  id: "ankara",
  name: { tr: "Ankara", en: "Ankara" },
  origin: { lat: 39.915, lon: 32.851 },
  bbox: [39.879, 32.826, 39.95, 32.874],
  demTiles: ["N39_00_E032_00"],
  outer: { bbox: [39.82, 32.7, 40.0, 33.0], demTiles: ["N39_00_E032_00"], cell: 40 },
  // Akay has several underground forks. Follow the north-to-west through lanes.
  underpasses: [
    [204494303, 1536274164, 241495166, 852394884, 892171164, 124897308],
    // The short open section on İnönü leads straight into a second tunnel.
    [124897308, 124897331, 124897221],
    // Atatürk Bulvarı
    [10652795, 239008015, 239008017], [27800111, 239008014, 239008013],
    // Hipodrom Caddesi to Talatpaşa Bulvarı and back
    [226588013, 1220699118, 435399790, 435399795], [435399794, 435399789, 1220699117, 435399793],
    // 2004 Kavşağı
    [482612977, 124897341, 124897309], [482729152, 124897371, 16210183],
    // Celal Bayar Bulvarı
    [651940167, 646584819, 646584820], [1526181146, 646584821, 646584822],
    // Kuğulu Park, northbound Atatürk Bulvarı. Two covered ways meet at node 6380779166.
    [8743185, 233924260, 227090524, 5062700],
    // Kuğulu Park, southbound to Cinnah Caddesi: the tunnel under the junction, then the open cut below.
    [10652790, 227090527, 9861325, 9861326],
  ],
  // Cinnah Caddesi south of Kuğulu Park (layer -1, no tunnel tag): street imagery (April 2026) shows two
  // lanes in an open cut, walls about 5 m high where the roof ends, falling to low parapets with railings
  // as it climbs to the merge with the street-level link, where Cinnah Caddesi widens to four lanes.
  openCuts: [9861325],
  // The street-level Cinnah link (way 217932675) is mapped 5 to 6 m from the open cut's centre, over the
  // cut's west half; in street imagery the two lie side by side with the cut's wall between them. Its
  // points move away from the cut (its start with the junction there, Gelibolu Sokak's end with the
  // second); the merge stays.
  nodeShift: {
    85899210: [0.37, -1.25], 1388624740: [0.71, -2.4], 4544273960: [0.71, -2.4], 6942433140: [0.43, -1.44],
  },
  // The Altındağ–Çankaya boundary (approximate) runs roughly south of Ulus and Gençlik Parkı
  districts: [{ name: "Altındağ", poly: [[39.9325, 32.8], [39.97, 32.8], [39.97, 32.9], [39.9325, 32.9]] }, { name: "Çankaya" }],
  // The citadel inside its walls (the hull of the mapped walls): old Ankara houses, timber and plaster
  oldTowns: [[[39.93892, 32.86172], [39.93793, 32.86312], [39.93761, 32.86378], [39.93759, 32.86427], [39.9389, 32.86559], [39.93935, 32.86568], [39.94163, 32.8659], [39.94185, 32.86534], [39.9421, 32.86361], [39.94204, 32.86193]]],
  // Plates since 2021: the whole name in white on one line on brick red, a black band below with the district, on a black post
  // OSM platforms on and around Atatürk Bulvarı, including Güvenpark.
  busStops: [
    [39.92265, 32.85405], [39.92509, 32.85462], [39.924, 32.85476], [39.92401, 32.85443],
    [39.92364, 32.8547], [39.92114, 32.85625], [39.92388, 32.85438], [39.9189, 32.85438], [39.91832, 32.85397],
  ],
  plate: { bg: "#b5383a", fg: "#ffffff", band: "#161616", bandFg: "#ffffff", oneLine: true, post: "#1f2123" },
  // Tunalı Hilmi from Kuğulu Park to John F. Kennedy Caddesi: three lanes north, cars parked along the right
  // kerb, Turkish flags strung across, shops all the way
  heroes: [{
    id: "tunali", name: "Tunalı Hilmi Caddesi", from: [39.90252, 32.8605], to: [39.90908, 32.86187],
    park: true,
    posts: [
      { lat: 39.90352, lon: 32.86017, plates: [["Esat", "up"], ["Kızılay", "up"], ["Dikmen", "left"], ["Ayrancı", "left"]] },
      // at the John F. Kennedy Caddesi junction, on the far left corner
      { lat: 39.90925, lon: 32.86182, plates: [["Esat", "up"], ["Ulus", "up"], ["Kızılay", "left"], ["Ayrancı", "left"]] },
    ],
  }, {
    // John F. Kennedy Caddesi from Tunalı to the Bestekar junction, one-way west: no flags across, and at its
    // end the famous direction sign, tagged and stickered all over
    id: "jfk", name: "John F. Kennedy Caddesi", from: [39.909085, 32.86187], to: [39.909086, 32.859022],
    park: true, flags: false, width: 10, lanes: 3,
    // the two petrol stations at the Bestekar end, one either side
    stations: [{ lat: 39.908881, lon: 32.858486, look: "red" }, { lat: 39.909384, lon: 32.859072, look: "blue" }],
    posts: [{ lat: 39.909025, lon: 32.85912, graffiti: true, plates: [["Eskişehir", "up", "blue"], ["Ayrancı", "up"], ["Dikmen", "up"], ["Kızılay", "right"]] }],
  }],
  // The building before the direction sign is mapped on the carriageway; it stands back behind its pavement, railing and front garden
  shift: { 225734156: [-5, 0] },
  retag: {
    // round Hacı Bayram's square, the new buildings of its complex: two storeys of brick under red tiles
    928922042: { "building:material": "brick", "building:levels": "2", "roof:shape": "hipped" },
    928922043: { "building:material": "brick", "building:levels": "2", "roof:shape": "hipped" },
    922918571: { "building:material": "brick", "building:levels": "2", "roof:shape": "hipped" },
    928922034: { "building:material": "brick", "building:levels": "2", "roof:shape": "hipped" },
    928922029: { "building:material": "brick", "building:levels": "2", "roof:shape": "hipped" },
    928922033: { "building:material": "brick", "building:levels": "2", "roof:shape": "hipped" },
    // Ulus' early Republican buildings (the First National style): cut stone under hipped roofs of red tile
    419393108: { building: "public", "building:levels": "2", "roof:shape": "hipped" }, // the First Parliament
    419393082: { building: "public", "building:levels": "2", "roof:shape": "hipped" }, // the Second Parliament
    289497043: { building: "public", "building:levels": "3", "roof:shape": "hipped" }, // İş Bankası's first head office
    783229342: { building: "public", "building:levels": "2", "roof:shape": "hipped" }, // Ankara Palas
    783129542: { building: "public", "building:levels": "3", "roof:shape": "hipped" }, // Ziraat Bankası's old head office
    781371779: { building: "public", "building:levels": "2", "roof:shape": "hipped" }, // the old Ministry of Finance
    17420291: { building: "public", "building:levels": "3", "roof:shape": "hipped" }, // Ulus' post office
    // EGO's block on the square: mapped at 30 storeys, about 40 m tall
    318276263: { "building:levels": "13" },
  },
  // Hacı Bayram's square, the mosque and the temple on one levelled terrace (its north edge over the houses below)
  terraces: [{ ring: [[39.944938, 32.857364], [39.944938, 32.858489], [39.944397, 32.858618], [39.944046, 32.858489], [39.943820, 32.857903], [39.943820, 32.857364]] }],
  // the quarter round Hacı Bayram: restored old houses, whitewashed, under red tiles
  restored: [[[39.9436, 32.8562], [39.9472, 32.8562], [39.9472, 32.8614], [39.9436, 32.8614]]],
  // Kuğulu Park: Tunalı Hilmi Bey on his pedestal at the north entrance, the paved plaza with its kiosks and the
  // taxi rank, the pond with its fountains, fence and swan houses
  planting: [
    { name: "Kuğulu Park", mix: ["plane", "broad", "poplar", "plane", "judas", "broad", "plane", "broad"], willows: true, spacing: 7 },
    // The valley's mapped woods surround large grassy clearings.
    { name: "Seğmenler Parkı", mix: ["broad", "pine", "broad", "plane", "pine"], openLawns: true },
  ],
  parks: [{
    // Ulus: the old centre's shopping streets, a shop under a sign in every front
    id: "ulus", name: "",
    rows: [
      { set: "ulus", street: "Anafartalar Caddesi" }, { set: "ulus", street: "Çankırı Caddesi" },
      { set: "ulus", street: "Konya Sokağı" }, { set: "ulus", street: "Çıkrıkçılar Yokuşu" }, { set: "ulus", street: "Çıkrıkçılar Yokuşu Sokak" },
      { set: "ulus", street: "Şan Sokağı" }, { set: "ulus", street: "Hisar Parkı Caddesi" },
    ],
  }, {
    // Hacı Bayram's square: its pale stone paving crossed by a grid of dark bands, single lamps along its paths
    id: "hacibayram", name: "", areaId: 922918563, paving: "hacibayram", lamps: "single",
  }, {
    id: "kugulu", name: "Kuğulu Park",
    statue: { lat: 39.90234, lon: 32.86041, bearing: 15, name: "TUNALI HİLMİ BEY", lines: ["1871 - 1928", "T.B.M.M.", "BOLU VE ZONGULDAK", "MİLLETVEKİLİ"] },
    plaza: 11,
    kiosks: [[39.90241, 32.86012], [39.90235, 32.86001], [39.90228, 32.85993]],
    taxi: [39.90247, 32.86058],
    // the walk along the park's north side, from Atatürk Bulvarı to the Tunalı corner: cafés and pubs all the way
    cafes: [[39.902603, 32.859344], [39.902642, 32.85965], [39.902573, 32.859667], [39.902616, 32.860008], [39.902584, 32.860015], [39.902627, 32.86043]],
  }],
  soundZones: [
    { k: "busy", lat: 39.9208, lon: 32.8541, r: 330 },      // Kızılay
    { k: "busy", lat: 39.9223, lon: 32.856, r: 150 },       // Sakarya Caddesi
    { k: "busy", lat: 39.9045, lon: 32.8605, r: 200 },      // Tunalı Hilmi
    { k: "park", lat: 39.9016, lon: 32.8607, r: 110 },      // Kuğulu Park
    { k: "park", lat: 39.9366, lon: 32.8497, r: 300 },      // Gençlik Parkı
    { k: "park", lat: 39.9195, lon: 32.852, r: 130 },       // Güvenpark
    { k: "park", lat: 39.8995, lon: 32.8675, r: 200 },      // Seğmenler
    { k: "park", lat: 39.9283, lon: 32.8679, r: 220 },      // Kurtuluş Parkı
    { k: "solemn", lat: 39.9256, lon: 32.838, r: 430 },     // Anıtkabir
    { k: "hill", lat: 39.9407, lon: 32.8644, r: 280 },      // the citadel
    { k: "cafe", lat: 39.9402, lon: 32.8642, r: 140 },      // its cafés
  ],
  hotspots: [
    { id: "city", name: { tr: "Ankara", en: "Ankara" }, note: { tr: "Bütün şehir", en: "The whole city" }, lat: 39.915, lon: 32.851, dist: 14000, pitch: 50, heading: 0 },
    { id: "overview", name: { tr: "Merkez", en: "City centre" }, note: { tr: "Ankara Kalesi'nden Atakule'ye", en: "From Ankara Castle to Atakule" }, lat: 39.902, lon: 32.852, dist: 6100, pitch: 40, heading: 350 }, // framed so both the castle and Atakule are in view
    { id: "anitkabir", name: { tr: "Anıtkabir", en: "Anıtkabir" }, at: { tr: "Anıtkabir'de", en: "at Anıtkabir" }, note: { tr: "Atatürk'ün anıt mezarı, 1953", en: "Atatürk's mausoleum, 1953" }, lat: 39.9256, lon: 32.838, dist: 300, pitch: 24, heading: 300, calm: 420 },
    { id: "kizilay", name: { tr: "Kızılay", en: "Kızılay" }, at: { tr: "Kızılay'da", en: "in Kızılay" }, note: { tr: "Güvenpark ve şehrin kalbi", en: "Güvenpark and the heart of the city" }, lat: 39.9205, lon: 32.8543, dist: 420, pitch: 30, heading: 180 },
    { id: "kocatepe", name: { tr: "Kocatepe Camii", en: "Kocatepe Mosque" }, at: { tr: "Kocatepe Camii'nde", en: "at Kocatepe Mosque" }, note: { tr: "Ankara'nın en büyük camii, 1987", en: "Ankara's largest mosque, 1987" }, lat: 39.9167, lon: 32.8601, dist: 380, pitch: 26, heading: 60 },
    { id: "tbmm", name: { tr: "TBMM", en: "Parliament" }, at: { tr: "Meclis'te", en: "at the Parliament" }, note: { tr: "Türkiye Büyük Millet Meclisi", en: "Grand National Assembly of Turkey" }, lat: 39.9112, lon: 32.8516, dist: 520, pitch: 30, heading: 200, calm: 320 },
    { id: "ulus", name: { tr: "Ulus", en: "Ulus" }, at: { tr: "Ulus'ta", en: "in Ulus" }, note: { tr: "Zafer Anıtı ve eski Ankara", en: "Victory Monument and old Ankara" }, lat: 39.9417, lon: 32.8546, dist: 360, pitch: 26, heading: 30 },
    { id: "hacibayram", name: { tr: "Hacı Bayram", en: "Hacı Bayram" }, at: { tr: "Hacı Bayram'da", en: "at Hacı Bayram" }, note: { tr: "Cami ve Augustus Tapınağı", en: "Mosque and the Temple of Augustus" }, lat: 39.9444, lon: 32.858, dist: 260, pitch: 26, heading: 70 },
    { id: "kale", name: { tr: "Ankara Kalesi", en: "Ankara Castle" }, at: { tr: "Kale'de", en: "at the Castle" }, note: { tr: "Surlar ve eski evler", en: "Walls and old houses" }, lat: 39.9407, lon: 32.8644, dist: 420, pitch: 30, heading: 60 },
    { id: "genclik", name: { tr: "Gençlik Parkı", en: "Gençlik Park" }, at: { tr: "Gençlik Parkı'nda", en: "in Gençlik Park" }, note: { tr: "Havuzlu cumhuriyet parkı", en: "A Republic-era park with a pool" }, lat: 39.9366, lon: 32.8497, dist: 380, pitch: 30, heading: 330 },
    { id: "kugulu", name: { tr: "Kuğulu Park", en: "Swan Park" }, at: { tr: "Kuğulu Park'ta", en: "at Swan Park" }, note: { tr: "Kuğuların havuzu", en: "The swans' pond" }, lat: 39.9016, lon: 32.8607, dist: 300, pitch: 28, heading: 180 },
    { id: "atakule", name: { tr: "Atakule", en: "Atakule" }, at: { tr: "Atakule'de", en: "at Atakule" }, note: { tr: "125 metrelik kule, 1989", en: "125 m tower, 1989" }, lat: 39.8858, lon: 32.8557, dist: 480, pitch: 22, heading: 200 },
  ],
};
