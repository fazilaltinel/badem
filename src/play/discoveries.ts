// Discoveries: little things to find while playing as Badem. Saved in the browser; each one found pops a
// toast with a chime. The panel lists them all, with a hint for the ones still hidden.
import { audio } from "../audio/audio";
import { getLang } from "../ui/i18n";
import { icon, type IconName } from "../ui/icons";

type T = { tr: string; en: string };
export interface Def { id: string; icon: IconName; name: T; hint: T; city?: "istanbul" | "ankara" }

export const DISCOVERIES: Def[] = [
  { id: "fish", city: "istanbul", icon: "fish", name: { tr: "Balıkçının dostu", en: "Fisherman's friend" }, hint: { tr: "Galata Köprüsü'ndeki bir balıkçıya miyavla.", en: "Meow at a fisherman on the Galata Bridge." } },
  { id: "simit", icon: "circle-dot", name: { tr: "Simit kırıntısı", en: "Simit crumbs" }, hint: { tr: "Bir simitçinin yanında otur.", en: "Sit by a simit seller." } },
  { id: "pigeons", city: "istanbul", icon: "feather", name: { tr: "Güvercin kovalayan", en: "Pigeon chaser" }, hint: { tr: "Yeni Cami önündeki güvercinlere koş.", en: "Run at the pigeons before Yeni Cami." } },
  { id: "pigeons_ank", city: "ankara", icon: "feather", name: { tr: "Güvercin kovalayan", en: "Pigeon chaser" }, hint: { tr: "Kızılay'daki güvercinlere koş.", en: "Run at the pigeons in Kızılay." } },
  { id: "gulls", city: "istanbul", icon: "feather", name: { tr: "Martı telaşı", en: "Gull ruckus" }, hint: { tr: "Köprüde dinlenen martıları ürküt.", en: "Startle the gulls resting on the bridge." } },
  { id: "friend", icon: "cat", name: { tr: "Yeni arkadaş", en: "A new friend" }, hint: { tr: "Bir sokak kedisine miyavla.", en: "Meow at a street cat." } },
  { id: "friends5", icon: "paw", name: { tr: "Mahallenin kedisi", en: "Neighbourhood cat" }, hint: { tr: "Beş sokak kedisiyle tanış.", en: "Make friends with five street cats." } },
  { id: "ferry", city: "istanbul", icon: "ship", name: { tr: "Vapur yolcusu", en: "Ferry passenger" }, hint: { tr: "Bir vapurla bir dakika yolculuk et.", en: "Ride a ferry for a minute." } },
  { id: "tram", city: "istanbul", icon: "train", name: { tr: "Tramvay turu", en: "Tram ride" }, hint: { tr: "Tramvayın üstünde yolculuk et.", en: "Ride on top of a tram." } },
  { id: "car", icon: "car", name: { tr: "Otostopçu", en: "Hitchhiker" }, hint: { tr: "Bir arabanın tavanına atla.", en: "Jump onto a car's roof." } },
  { id: "roof", icon: "home", name: { tr: "Çatı kedisi", en: "Rooftop cat" }, hint: { tr: "Yüksek bir çatıya tırman.", en: "Climb onto a high roof." } },
  { id: "nap_ayasofya", city: "istanbul", icon: "moon", name: { tr: "Ayasofya'da şekerleme", en: "Nap at Hagia Sophia" }, hint: { tr: "Ayasofya'nın yanında uyu.", en: "Take a nap by Hagia Sophia." } },
  { id: "nap_bazaar", city: "istanbul", icon: "building-store", name: { tr: "Çarşı şekerlemesi", en: "Bazaar nap" }, hint: { tr: "Kapalıçarşı'nın yanında uyu.", en: "Take a nap by the Grand Bazaar." } },
  { id: "obelisk", city: "istanbul", icon: "building-monument", name: { tr: "Hipodrom nöbeti", en: "Hippodrome watch" }, hint: { tr: "Bir dikilitaşın dibinde otur.", en: "Sit at the foot of an obelisk." } },
  { id: "aqueduct", city: "istanbul", icon: "building-arch", name: { tr: "Kemer altında", en: "Under the arches" }, hint: { tr: "Bozdoğan Kemeri'nin altından geç.", en: "Walk under the Valens Aqueduct." } },
  { id: "galata", city: "istanbul", icon: "building-castle", name: { tr: "Kulenin dibinde", en: "At the tower's foot" }, hint: { tr: "Galata Kulesi'ne git.", en: "Visit the Galata Tower." } },
  { id: "atakule", city: "ankara", icon: "building-castle", name: { tr: "Kulenin dibinde", en: "At the tower's foot" }, hint: { tr: "Atakule'ye git.", en: "Visit Atakule." } },
  { id: "kale", city: "ankara", icon: "building-castle", name: { tr: "Kale kedisi", en: "Castle cat" }, hint: { tr: "Ankara Kalesi'ne çık.", en: "Climb up to Ankara Castle." } },
  { id: "guvenpark", city: "ankara", icon: "armchair", name: { tr: "Güvenpark molası", en: "Güvenpark break" }, hint: { tr: "Kızılay'da, Güvenpark'ta otur.", en: "Sit down in Güvenpark, Kızılay." } },
  { id: "nap_kocatepe", city: "ankara", icon: "moon", name: { tr: "Kocatepe'de şekerleme", en: "Nap at Kocatepe" }, hint: { tr: "Kocatepe Camii'nin yanında uyu.", en: "Take a nap by Kocatepe Mosque." } },
  { id: "petted", icon: "paw", name: { tr: "Sevilen kedi", en: "Much loved" }, hint: { tr: "Kaldırımda birinin yanında otur ya da miyavla.", en: "Sit or meow by someone on the pavement." } },
  { id: "toy", icon: "ball-football", name: { tr: "Oyuncakçı", en: "Playful" }, hint: { tr: "Bir oyuncağı Z ile ağzına al.", en: "Pick up a toy with Z." } },
  { id: "yarn", icon: "paw", name: { tr: "Yumak çözen", en: "Yarn unraveller" }, hint: { tr: "Bir yün yumağını taşıyarak ipini uzat.", en: "Carry a ball of yarn and let its thread run out." } },
  { id: "box", icon: "box", name: { tr: "Kutu kedisi", en: "If it fits, I sit" }, hint: { tr: "Bir karton kutunun içinde otur.", en: "Sit inside a cardboard box." } },
  { id: "scooter", icon: "scooter", name: { tr: "Scooter yolcusu", en: "Scooter passenger" }, hint: { tr: "Bir scooter'a C ile atla.", en: "Hop onto a scooter with C." } },
  { id: "courier", icon: "motorbike", name: { tr: "Kurye kedi", en: "Courier cat" }, hint: { tr: "Bir kuryenin kutusuna atla.", en: "Hop into a courier's box." } },
  { id: "driver", icon: "steering-wheel", name: { tr: "Direksiyonda Badem", en: "Badem at the wheel" }, hint: { tr: "Bindiğin aracın kontrolünü C ile al.", en: "Take the handlebars of what you ride with C." } },
  { id: "photo", icon: "camera", name: { tr: "Fotoğrafçı", en: "Photographer" }, hint: { tr: "P ile fotoğraf moduna geç, Boşluk ile çek.", en: "Press P for photo mode, Space to shoot." } },
  { id: "spots5", icon: "photo-star", name: { tr: "Kartpostal koleksiyoncusu", en: "Postcard collector" }, hint: { tr: "Beş farklı yerde fotoğraf çek.", en: "Take photos at five different sights." } },
];

const KEY = "discoveries";
const found = new Set<string>(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
const listeners: (() => void)[] = [];

let city = "istanbul";
/** The discoveries of the city being explored (and the ones found anywhere). */
export const setDiscoveryCity = (id: string) => { city = id; };
export const discoveryList = () => DISCOVERIES.filter((d) => !d.city || d.city === city);
export const isFound = (id: string) => found.has(id);
export const foundCount = () => discoveryList().filter((d) => found.has(d.id)).length;
export const onDiscovery = (f: () => void) => listeners.push(f);

/** A small paper card at the top: an icon, an eyebrow and a line. */
export function notify(ic: IconName, eyebrow: string, line: string, ms = 3600) {
  toast(`<span class="badge">${icon(ic)}</span><div><small>${eyebrow}</small><b>${line}</b></div>`, ms);
}

export function toast(html: string, ms = 3800) {
  let box = document.getElementById("toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.append(box); }
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = html;
  box.append(el);
  requestAnimationFrame(() => el.classList.add("in"));
  setTimeout(() => { el.classList.remove("in"); setTimeout(() => el.remove(), 500); }, ms);
}

export function discover(id: string) {
  if (found.has(id)) return;
  const d = DISCOVERIES.find((x) => x.id === id);
  if (!d) return;
  found.add(id);
  localStorage.setItem(KEY, JSON.stringify([...found]));
  audio.play("chime");
  const L = getLang();
  notify(d.icon, L === "tr" ? "Yeni keşif" : "New discovery", d.name[L]);
  listeners.forEach((f) => f());
}

