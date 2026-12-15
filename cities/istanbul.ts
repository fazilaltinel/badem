import type { CityConfig } from "./types";

// Historic Peninsula with Galata / Karaköy across the Golden Horn in full detail; everything around it,
// up the Bosphorus to the Black Sea, as the simpler "outer" city.
export const istanbul: CityConfig = {
  id: "istanbul",
  name: { tr: "İstanbul", en: "Istanbul" },
  origin: { lat: 41.012, lon: 28.972 },
  bbox: [40.996, 28.94, 41.0415, 28.992], // (north to Taksim Meydanı and Gezi Parkı)
  demTiles: ["N40_00_E028_00", "N41_00_E028_00"],
  outer: { bbox: [40.94, 28.8, 41.25, 29.16], demTiles: ["N40_00_E028_00", "N41_00_E028_00", "N40_00_E029_00", "N41_00_E029_00"], cell: 40 },
  // Haşim İşcan's parallel service passages share nodes with both main bores.
  underpasses: [
    [91227580, 1148450971, 747087387], [1101578760, 1148450970, 91265210],
    // Atatürk Bulvarı to Gazi Mustafa Kemalpaşa Caddesi and back
    [887295435, 91227588, 677315596], [904287742, 91227581, 887295434],
    // At Taksim follow Cumhuriyet Caddesi through the fork to Asker Ocağı.
    [886025388, 167824191, 1214030597],
    [1214030596, 1525631351, 1525631353, 167824699, 721158732, 721158733],
  ],
  districts: [{ name: "Beyoğlu", ref: [41.0262, 28.9745] }, { name: "Fatih", ref: [41.0086, 28.9702] }],
  // İstanbul's street plates: white on signal red over a purple band with the district
  // OSM platforms at Taksim, Park Otel, Tarlabaşı, Eminönü and Aksaray.
  busStops: [
    [41.04109, 28.98478], [41.03533, 28.98771], [41.03662, 28.9807],
    [41.01926, 28.96498], [41.01119, 28.9483],
  ],
  plate: { bg: "#c8202f", fg: "#ffffff", band: "#6b2c87", bandFg: "#ffffff", post: "#8d9297" },
  soundZones: [
    { k: "grandbazaar", lat: 41.0107, lon: 28.968, r: 140 },
    { k: "bazaar", lat: 41.0166, lon: 28.9707, r: 90 },     // Mısır Çarşısı
    { k: "bazaar", lat: 41.0145, lon: 28.9716, r: 130 },    // Mahmutpaşa
    { k: "busy", lat: 41.0172, lon: 28.9726, r: 220 },      // Eminönü
    { k: "busy", lat: 41.0151, lon: 28.977, r: 140 },       // Sirkeci
    { k: "busy", lat: 41.0104, lon: 28.9645, r: 130 },      // Beyazıt
    { k: "busy", lat: 41.0066, lon: 28.9768, r: 150 },      // Sultanahmet square
    { k: "busy", lat: 41.0225, lon: 28.976, r: 200 },       // Karaköy
    { k: "busy", lat: 41.0322, lon: 28.9768, r: 380 },      // İstiklal
    { k: "busy", lat: 41.0369, lon: 28.9853, r: 200 },      // Taksim
    { k: "cafe", lat: 41.0257, lon: 28.9742, r: 110 },      // round the Galata Tower
    { k: "musician", lat: 41.03379, lon: 28.97813, r: 120 },  // a clarinet on İstiklal, by Çiçek Pasajı
    { k: "park", lat: 41.013, lon: 28.981, r: 230 },        // Gülhane
    { k: "park", lat: 41.0115, lon: 28.9834, r: 230 },      // Topkapı's courts
    { k: "park", lat: 41.0118, lon: 28.964, r: 110 },       // the university garden
  ],
  // Outlines of buildings that are gone: the old Republic Art Gallery on Taksim Square (now the mosque's forecourt)
  // and four outbuildings at Ayasofya's west gate (the Ayasofya model has its own court there)
  gone: [112676073, 109738924, 109738926, 109738930, 312748431],
  // Landmark models (Tripo) in place of the code's: fitted over their mapped buildings, or set at a place
  landmarks: [
    // Ayasofya: pinned by two mapped points (main dome, and the sultans' tombs to the south, which the model includes)
    { model: "ayasofya", replace: "ayasofya", lat: 41.008443, lon: 28.979854, yaw: -44.8 },
    // Sultanahmet Camii: hall to the south-east along the mapped axis (133.5°), courtyard towards the Hippodrome
    { model: "sultanahmet", replace: "sultanahmet", yaw: 226.5 },
    { model: "galata-tower", replace: "galata" },
    // Taksim Republic Monument, its Independence face (the arch with the group) towards İstiklal
    { model: "taksim-cumhuriyet-aniti", lat: 41.037, lon: 28.98512, bearing: 195, clear: 10 },
  ],
  // Mapping fixes, by OSM id. The French Consulate at İstiklal's Taksim end: a three-storey stone building, mapped as a one-storey house
  retag: {
    1581342: { building: "public", "building:levels": "3" },
    // Galatasaray Lisesi's main building: three storeys, ochre
    21441278: { name: "Galatasaray Lisesi", "building:levels": "3" },
  },
  ottoman: [
    [[41.0040, 28.9716], [41.0071, 28.9716], [41.0071, 28.9747], [41.0040, 28.9747]],
    [[41.0035, 28.9786], [41.0068, 28.9786], [41.0068, 28.9832], [41.0035, 28.9832]],
  ],
  // Sultanahmet: the park's pool (white hoop fence, ring of jets), the Hippodrome's banded paving and the German
  // Fountain, Divanyolu's shops and the Arasta Bazaar
  planting: [{ name: "Taksim Gezi Parkı", mix: ["plane", "broad", "plane", "broad", "broad"] }],
  parks: [{
    id: "sultanahmetpark", name: "Sultan Ahmet Parkı",
    pond: { fence: "hoop", jets: "ring" }, lamps: "single", palms: 7,
  }, {
    id: "hippodrome", name: "Sultanahmet Meydanı", paving: "hippodrome", lamps: "single",
    monument: { kind: "almanCesmesi", lat: 41.007105, lon: 28.976672 },
  }, {
    id: "divanyolu", name: "",
    // Alemdar Caddesi: the Basilica Cistern's entrance on Yerebatan Caddesi, the ruined water tower at the corner,
    // the ATM pavilion before it, the booth and its flowerbed
    monuments: [
      { kind: "cistern", lat: 41.008409, lon: 28.977916, bearing: 50 }, // on its OSM footprint, 7.7 × 11.1 m
      { kind: "waterTower", lat: 41.00817, lon: 28.97793, bearing: 40 },
      { kind: "atm", lat: 41.00818, lon: 28.97810, bearing: 45 },
      { kind: "booth", lat: 41.00836, lon: 28.97820, bearing: 110 },
      // İbrahim Paşa Palace (Museum of Turkish and Islamic Arts) along the Hippodrome's west side, and the
      // Sultanahmet tram stop on Divanyolu
      { kind: "palace", lat: 41.00612, lon: 28.97478, bearing: 125 },
      { kind: "tramStop", lat: 41.00814, lon: 28.97578, bearing: 277, name: "SULTANAHMET" },
    ],
    // direction sign on Alemdar Caddesi (brown, with the English beneath)
    posts: [
      { lat: 41.00818, lon: 28.97836, bearing: 210, style: "brown", plates: [["Yerebatan Sarnıcı", "right", "Basilica Cistern"], ["Kapalı Çarşı", "right", "Grand Bazaar"]] },
    ],
    tramLamps: [[41.0070, 28.9700], [41.0115, 28.9800]],
    rows: [
      { set: "divanyolu", line: [[41.008458, 28.971536], [41.008391, 28.972371], [41.008358, 28.972785], [41.008271, 28.973922], [41.00818, 28.975065]] },
      { set: "divanyolu", line: [[41.008311, 28.972361], [41.008214, 28.973454], [41.008158, 28.974377], [41.008108, 28.975186], [41.008036, 28.975886], [41.007953, 28.976511], [41.007815, 28.977488]] },
      { set: "arasta", line: [[41.004141, 28.976979], [41.00469, 28.977669], [41.004767, 28.97774], [41.005217, 28.978157], [41.005458, 28.978364]] },
      // the streets round the square: hotels, cafés, restaurants and carpet shops
      { set: "sultanahmet", street: "Yerebatan Caddesi" }, { set: "sultanahmet", street: "Alemdar Caddesi" },
      { set: "sultanahmet", street: "Mimar Mehmet Ağa Caddesi" }, { set: "sultanahmet", street: "Akbıyık Caddesi" },
      { set: "sultanahmet", street: "Kabasakal Caddesi" },
      { set: "sultanahmet", street: "Üçler Sokağı" }, { set: "sultanahmet", street: "Küçük Ayasofya Caddesi" },
      { set: "sultanahmet", street: "Dalbastı Sokağı" }, { set: "sultanahmet", street: "Caferiye Sokağı" },
      { set: "sultanahmet", street: "Nakilbent Sokağı" }, { set: "sultanahmet", street: "Tavukhane Sokağı" },
    ],
  }, {
    // Beyoğlu, from the Galata Tower up İstiklal to Taksim: shops all the way, the music shops of Galip Dede and
    // Yüksek Kaldırım, the Tünel lattice, Galatasaray Lisesi's gate, the new AKM with its red sphere and the flag before it
    id: "beyoglu", name: "",
    rows: [
      { set: "istiklal", street: "İstiklal Caddesi", reach: 15 }, { set: "istiklal", street: "İstiklal caddesi", reach: 15 },
      { set: "galipdede", street: "Galip Dede Caddesi" }, { set: "galipdede", street: "Yüksek Kaldırım Caddesi" },
      { set: "sultanahmet", street: "Galata Kulesi Sokağı" }, { set: "sultanahmet", street: "Büyük Hendek Caddesi" },
      { set: "istiklal", street: "Tünel Geçidi Sokağı" },
    ],
    monuments: [
      { kind: "tunel", lat: 41.02857, lon: 28.97433, bearing: 0 },
      // Galatasaray Lisesi's gate: railing on a low wall, urn-topped pillars, along the school's whole front
      { kind: "gsGate", lat: 41.033540, lon: 28.977630, bearing: 325, line: [[41.033154, 28.977516], [41.033210, 28.977615], [41.033432, 28.977425], [41.033534, 28.977619], [41.033606, 28.977758], [41.033649, 28.977835], [41.033469, 28.978112]] },
      // Taksim Maksemi, the old water distribution house at the head of İstiklal
      { kind: "maksem", lat: 41.036389, lon: 28.984353, bearing: 0 },
      { kind: "akm", lat: 41.036579, lon: 28.988259, bearing: 285 },
      { kind: "flagpole", lat: 41.03665, lon: 28.98730, bearing: 285 },
      // landmarks along İstiklal and round the square, drawn from their own models over their mapped plans
      { kind: "stAntoine", lat: 41.032295, lon: 28.977120, bearing: 289 },
      { kind: "cicekPasaji", lat: 41.034084, lon: 28.977946, bearing: 153 },
      { kind: "taksimMosque", lat: 41.036942, lon: 28.984095, bearing: 93 },
      // the Galata Tower's square: granite setts crossed by bands of red brick
      { kind: "galataSquare", lat: 41.025635, lon: 28.974213, bearing: 0 },
      // strings of flags across Taksim Square from tall white masts
      { kind: "flagLine", lat: 41.03682, lon: 28.98558, bearing: 0, line: [[41.03682, 28.98558], [41.03722, 28.98662]] },
      { kind: "flagLine", lat: 41.03682, lon: 28.98558, bearing: 0, line: [[41.03682, 28.98558], [41.03690, 28.98695]] },
      { kind: "flagLine", lat: 41.03682, lon: 28.98558, bearing: 0, line: [[41.03682, 28.98558], [41.03648, 28.98668]] },
      // Gezi Park's terrace over the square: its balustrade along the park's edge, the steps up, the kiosks below
      { kind: "geziTerrace", lat: 41.03735, lon: 28.98655, bearing: 15, line: [[41.037526, 28.985871], [41.037473, 28.986146], [41.037315, 28.986262], [41.037277, 28.986466], [41.037249, 28.986624], [41.037347, 28.986801], [41.037264, 28.987303], [41.037339, 28.987319]] },
    ],
  }, {
    id: "gezi", name: "Taksim Gezi Parkı", lamps: "single",
  }],
  hotspots: [
    { id: "city", name: { tr: "İstanbul", en: "Istanbul" }, note: { tr: "Bütün şehir", en: "The whole city" }, lat: 41.03, lon: 28.985, dist: 15000, pitch: 52, heading: 20 },
    { id: "bosphorus", name: { tr: "Boğaziçi", en: "Bosphorus" }, note: { tr: "Karadeniz'e kadar Boğaz", en: "The strait to the Black Sea" }, lat: 41.1, lon: 29.05, dist: 21000, pitch: 34, heading: 12 },
    { id: "overview", name: { tr: "Yarımada", en: "Peninsula" }, note: { tr: "Eski şehir", en: "The old city" }, lat: 41.011, lon: 28.97, dist: 2600, pitch: 38, heading: 20 },
    { id: "ayasofya", name: { tr: "Ayasofya", en: "Hagia Sophia" }, at: { tr: "Ayasofya'da", en: "at Hagia Sophia" }, note: { tr: "6. yüzyıl, eskiden kilise", en: "6th century, once a church" }, lat: 41.0086, lon: 28.9802, dist: 320, pitch: 28, heading: 40 },
    { id: "sultanahmet", name: { tr: "Sultanahmet", en: "Blue Mosque" }, at: { tr: "Sultanahmet'te", en: "at the Blue Mosque" }, note: { tr: "Sultanahmet Camii, 1616", en: "The Blue Mosque, 1616" }, lat: 41.0054, lon: 28.9768, dist: 340, pitch: 26, heading: 120 },
    { id: "topkapi", name: { tr: "Topkapı Sarayı", en: "Topkapı Palace" }, at: { tr: "Topkapı Sarayı'nda", en: "at Topkapı Palace" }, note: { tr: "Osmanlı sultanlarının sarayı", en: "Palace of the Ottoman sultans" }, lat: 41.0115, lon: 28.9834, dist: 520, pitch: 34, heading: 30 },
    { id: "kapalicarsi", name: { tr: "Kapalıçarşı", en: "Grand Bazaar" }, at: { tr: "Kapalıçarşı'da", en: "at the Grand Bazaar" }, note: { tr: "Kubbelerle örtülü çarşı", en: "A market under domes" }, lat: 41.0107, lon: 28.9681, dist: 380, pitch: 40, heading: 0 },
    { id: "suleymaniye", name: { tr: "Süleymaniye", en: "Süleymaniye" }, at: { tr: "Süleymaniye'de", en: "at Süleymaniye" }, note: { tr: "Mimar Sinan, 1557", en: "By Sinan, 1557" }, lat: 41.0162, lon: 28.9639, dist: 420, pitch: 24, heading: 210 },
    { id: "eminonu", name: { tr: "Yeni Cami", en: "New Mosque" }, at: { tr: "Yeni Cami'de", en: "at the New Mosque" }, note: { tr: "Eminönü'nde, 1665", en: "In Eminönü, 1665" }, lat: 41.0170, lon: 28.9713, dist: 380, pitch: 20, heading: 172 },
    { id: "galata", name: { tr: "Galata Köprüsü", en: "Galata Bridge" }, at: { tr: "Galata Köprüsü'nde", en: "on the Galata Bridge" }, note: { tr: "Haliç'in üstünde, balıkçılarıyla", en: "Over the Golden Horn, with its fishermen" }, lat: 41.0203, lon: 28.9733, dist: 520, pitch: 20, heading: 160 },
    { id: "valens", name: { tr: "Bozdoğan Kemeri", en: "Valens Aqueduct" }, at: { tr: "Bozdoğan Kemeri'nde", en: "at the Valens Aqueduct" }, note: { tr: "Roma su kemeri, 4. yüzyıl", en: "Roman aqueduct, 4th century" }, lat: 41.0157, lon: 28.9558, dist: 360, pitch: 24, heading: 60 },
    { id: "galatakulesi", name: { tr: "Galata Kulesi", en: "Galata Tower" }, at: { tr: "Galata Kulesi'nde", en: "at the Galata Tower" }, note: { tr: "Ceneviz kulesi, 1348", en: "Genoese tower, 1348" }, lat: 41.0256, lon: 28.9741, dist: 300, pitch: 20, heading: 200 },
    { id: "istiklal", name: { tr: "İstiklal Caddesi", en: "İstiklal Avenue" }, at: { tr: "İstiklal'de", en: "on İstiklal Avenue" }, note: { tr: "Tünel'den Taksim'e", en: "From Tünel to Taksim" }, lat: 41.0336, lon: 28.9777, dist: 360, pitch: 30, heading: 40 },
    { id: "taksim", name: { tr: "Taksim Meydanı", en: "Taksim Square" }, at: { tr: "Taksim'de", en: "in Taksim Square" }, note: { tr: "Cumhuriyet Anıtı", en: "The Republic Monument" }, lat: 41.0369, lon: 28.9853, dist: 380, pitch: 30, heading: 20 },
  ],
};
