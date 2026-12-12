export type Lang = "tr" | "en";

const STRINGS = {
  loading: { tr: "{city} yükleniyor", en: "Loading {city}" },
  introA: { tr: "Badem gezmeyi, oynamayı ve sevilmeyi çok seven bir kedi.", en: "Badem is a cat who loves wandering, playing and being loved." },
  introB: { tr: "Gerçek verilerden yapılmış şehirlerde onunla maceraya çıkmaya hazır mısın?", en: "Ready to set off on an adventure with her through cities made from real data?" },
  pickCity: { tr: "Hangi şehirden başlayalım?", en: "Which city shall we start in?" },
  lastCity: { tr: "Son gezdiğin", en: "Last visited" },
  changeCity: { tr: "Şehir değiştir", en: "Change city" },
  tagline: { tr: "Bir kedinin gözünden şehirler", en: "Cities through a cat's eyes" },
  play: { tr: "Badem ol", en: "Play as Badem" },
  places: { tr: "Yerler", en: "Places" },
  views: { tr: "Manzaralar", en: "Views" },
  sights: { tr: "Görülecek yerler", en: "Sights" },
  noLand: { tr: "Badem suyu pek sevmez. Karada bir yer daha hoşuna gider.", en: "Badem isn't fond of water. She'd much prefer somewhere on land." },
  pick: { tr: "Badem nereden başlasın? Haritada bir yere dokun", en: "Where should Badem start? Tap a spot on the map" },
  navTouch: { tr: "Sürükleyerek kaydır, iki parmakla yakınlaş, uzaklaş ve döndür", en: "Drag to move, pinch to zoom, twist to turn" },
  navMouse: { tr: "Sürükleyerek kaydır, tekerlekle yakınlaş ve uzaklaş, sağ tıkla sürükleyerek döndür", en: "Drag to move, scroll to zoom, right-drag to turn" },
  walkTip: { tr: "Yürümek için daireyi sürükle", en: "Drag the circle to walk" },
  cancel: { tr: "Vazgeç", en: "Cancel" },
  backToMap: { tr: "Haritaya dön", en: "Back to map" },
  menu: { tr: "Menü", en: "Menu" },
  sound: { tr: "Ses", en: "Sound" },
  album: { tr: "Albüm", en: "Album" },
  photo: { tr: "Fotoğraf", en: "Photo" },
  discoveries: { tr: "Keşifler", en: "Discoveries" },
  quality: { tr: "Görüntü kalitesi", en: "Graphics quality" },
  language: { tr: "Dil", en: "Language" },
  about: { tr: "Hakkında", en: "About" },
  controls: { tr: "Kontroller", en: "Controls" },
  close: { tr: "Kapat", en: "Close" },
  auto: { tr: "Otomatik", en: "Auto" },
  lowest: { tr: "En düşük", en: "Lowest" },
  low: { tr: "Düşük", en: "Low" },
  medium: { tr: "Orta", en: "Medium" },
  high: { tr: "Yüksek", en: "High" },
  ultra: { tr: "Ultra", en: "Ultra" },
  now: { tr: "şu an", en: "now" },
  jump: { tr: "Zıpla", en: "Jump" },
  sit: { tr: "Otur", en: "Sit" },
  lie: { tr: "Uyu", en: "Nap" },
  meowBtn: { tr: "Miyav", en: "Meow" },
  exit: { tr: "Harita", en: "Map" },
  // controls help
  kMove: { tr: "yürü", en: "walk" },
  kRun: { tr: "koş", en: "run" },
  kJump: { tr: "zıpla (basılı tut: daha yükseğe)", en: "jump (hold to leap higher)" },
  kSit: { tr: "otur", en: "sit" },
  kNap: { tr: "uzan, uyu", en: "lie down, nap" },
  kMeow: { tr: "miyavla", en: "meow" },
  kGrab: { tr: "al, ye, bırak", en: "pick up, eat, drop" },
  kSwat: { tr: "pati at", en: "swat" },
  kRide: { tr: "bin, sür, bırak", en: "hop on, drive, hand back" },
  roam: { tr: "Kendi gezsin", en: "Let her roam" },
  aHungry: { tr: "acıktı, yiyecek arıyor", en: "is hungry, looking for food" },
  aEat: { tr: "yemek yiyor", en: "is eating" },
  aBeg: { tr: "simitçiden bir parça umuyor", en: "hopes for a bit of simit" },
  aPlay: { tr: "oynuyor", en: "is playing" },
  aChase: { tr: "oyuncağının peşinde", en: "is chasing her toy" },
  aCarry: { tr: "oyuncağını taşıyor", en: "is carrying her toy" },
  aBox: { tr: "bir kutuya göz koydu", en: "has spotted a box" },
  aInBox: { tr: "kutusunda oturuyor", en: "is sitting in a box" },
  aLove: { tr: "sevilmek istiyor", en: "wants a cuddle" },
  aWaitPet: { tr: "birinin yanında oturuyor", en: "is sitting by someone" },
  aPetted: { tr: "seviliyor", en: "is being stroked" },
  aNapSpot: { tr: "uyuyacak bir yer arıyor", en: "is looking for a place to nap" },
  aSleep: { tr: "şekerleme yapıyor", en: "is napping" },
  aExplore: { tr: "etrafı keşfediyor", en: "is exploring" },
  aLook: { tr: "etrafa bakıyor", en: "is looking around" },
  mPetted: { tr: "Bu anı çek", en: "Snap this moment" },
  mNap: { tr: "Uyurken çek", en: "Snap her napping" },
  tPick: { tr: "Al", en: "Pick up" },
  tDrop: { tr: "Bırak", en: "Drop" },
  tEat: { tr: "Ye", en: "Eat" },
  tSwat: { tr: "Pati at", en: "Swat" },
  tInBox: { tr: "Kutuya gir", en: "Get in the box" },
  tOutBox: { tr: "Kutudan çık", en: "Get out" },
  tHopOn: { tr: "Bin", en: "Hop on" },
  tDrive: { tr: "Sür", en: "Take the handlebars" },
  tHandBack: { tr: "Bırak", en: "Hand back" },
  tHopOff: { tr: "İn", en: "Hop off" },
  tBeep: { tr: "Korna", en: "Horn" },
  kPhoto: { tr: "fotoğraf modu", en: "photo mode" },
  kAlbum: { tr: "albüm", en: "album" },
  kMap: { tr: "haritaya dön", en: "back to map" },
  kLook: { tr: "Badem olarak gezerken fareyle etrafa bak (önce şehre tıkla, Esc ile bırak); tekerlekle yakınlaş", en: "As Badem, look around with the mouse (click the city first, Esc lets go); scroll to zoom" },
  kExplore: { tr: "Haritada: sürükleyerek ya da WASD ile kaydır, tekerlekle yakınlaş ve uzaklaş, sağ tıkla sürükleyerek döndür ve eğ, 1–9 ile yerlere git. Dokunmatikte: tek parmakla kaydır, iki parmakla yakınlaş ve döndür, iki parmağı yukarı ya da aşağı kaydırarak eğ", en: "On the map: drag or WASD to move, scroll to zoom, right-drag to turn and tilt, 1–9 to go to places. On touch: one finger moves, a pinch zooms and turns, two fingers up or down tilt" },
  kTouch: { tr: "Dokunmatik: sol çubukla yürü, ekranı sürükleyerek etrafa bak; zıplamak, oturmak, uyumak ve miyavlamak için düğmeleri kullan. Bir oyuncağın, scooter'ın ya da kuryenin yanındayken yapabileceklerin düğme olarak çıkar; sürerken çubukla yön ver", en: "Touch: walk with the left stick and drag the screen to look around; use the buttons to jump, sit, nap and meow. Near a toy, a scooter or a courier, buttons show what you can do; when you drive, the stick steers" },
  // about
  aboutBody: {
    tr: "Badem gezmeyi, oyun oynamayı ve sevilmeyi çok seven bir kedi. Badem'le şehirlerin gerçek verilerinden yapılmış haritalarında maceraya çıkmaya hazır mısın?",
    en: "Badem is a cat who loves wandering, playing and being loved. Ready to set off on an adventure with Badem, across maps of cities made from their real data?",
  },
  // the elevation data's notices (the Copernicus WorldDEM-30 licence, Article 6)
  demTitle: { tr: "Yükseklik verisi", en: "Elevation data" },
  demBody: { tr: "Şehirlerin tepeleri ve yamaçları Copernicus WorldDEM-30 yükseklik verisinden yapıldı; veri oyun için yumuşatıldı, yeniden örneklendi ve yer yer düzlendi.", en: "The cities' hills and slopes are made from the Copernicus WorldDEM-30 elevation data, smoothed, resampled and levelled in places for the game." },
  demLiability: { tr: "Copernicus programından yasa gereği ya da yetki devriyle sorumlu kuruluşlar, Copernicus WorldDEM-30'un herhangi bir kullanımından dolayı hiçbir sorumluluk taşımaz.", en: "The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30." },
  demLicence: { tr: "Verinin lisansı", en: "The data's licence" },
  creditsTitle: { tr: "Teşekkürler", en: "Credits" },
  // (OpenStreetMap's credit, as its attribution guidelines allow: "© OpenStreetMap" with a link to its
  // copyright page; the rest of what the game is made with is credited in its source)
  credits: {
    tr: "Harita verisi: © <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">OpenStreetMap</a> · Yükseklik verisi: <a href=\"#\" data-go=\"dem\">Copernicus WorldDEM-30</a>",
    en: "Map data: © <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">OpenStreetMap</a> · Elevation data: <a href=\"#\" data-go=\"dem\">Copernicus WorldDEM-30</a>",
  },
} as const;

let lang: Lang = (localStorage.getItem("lang") as Lang) || (navigator.language.startsWith("tr") ? "tr" : "en");
const listeners: (() => void)[] = [];
document.documentElement.lang = lang; // so CSS uppercasing uses the right rules (i → I in English, i → İ in Turkish)

export const getLang = () => lang;
export function setLang(l: Lang) {
  lang = l;
  localStorage.setItem("lang", l);
  document.documentElement.lang = l;
  listeners.forEach((f) => f());
}
export const onLang = (f: () => void) => listeners.push(f);

export function t(key: keyof typeof STRINGS, vars: Record<string, string | number> = {}): string {
  let s: string = STRINGS[key][lang];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, typeof v === "number" ? v.toLocaleString(lang) : v);
  return s;
}
