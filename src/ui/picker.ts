// The first screen when no city is in the address: who Badem is, then a paper map of Turkey with a pin
// (the Badem mark) on each explorable city, plus city cards. The last city visited is remembered and
// offered first; /istanbul and /ankara skip this screen.
import { getLang, onLang, setLang, t } from "./i18n";
import { markSvg } from "./brand";

export interface CityChoice { id: string; name: { tr: string; en: string }; lat: number; lon: number }

export const CITIES: CityChoice[] = [
  { id: "istanbul", name: { tr: "İstanbul", en: "Istanbul" }, lat: 41.01, lon: 28.97 },
  { id: "ankara", name: { tr: "Ankara", en: "Ankara" }, lat: 39.92, lon: 32.85 },
];

// Turkey, much simplified (lon, lat): Anatolia, and Thrace across the Bosphorus
const ANATOLIA = [[29.1, 41.22], [29.6, 41.2], [30.3, 41.2], [31.4, 41.3], [32.3, 41.72], [33.0, 42.0], [34.0, 41.98], [35.1, 42.05], [35.5, 41.7], [36.0, 41.72], [36.4, 41.27], [37.0, 41.15], [37.6, 41.05], [38.4, 40.95], [39.4, 41.0], [40.1, 40.95], [40.6, 41.03], [41.5, 41.5], [42.5, 41.45], [43.2, 41.25], [43.5, 41.05], [43.7, 40.7], [43.6, 40.4], [44.1, 40.0], [44.8, 39.7], [44.4, 39.4], [44.1, 39.0], [44.3, 38.4], [44.4, 37.8], [44.6, 37.3], [44.1, 37.15], [43.0, 37.35], [42.4, 37.1], [41.2, 37.1], [40.2, 37.1], [39.2, 36.7], [38.2, 36.85], [37.0, 36.65], [36.6, 36.8], [36.7, 36.2], [36.4, 35.8], [35.85, 35.9], [36.2, 36.6], [35.6, 36.75], [35.3, 36.6], [34.6, 36.8], [34.0, 36.3], [33.6, 36.15], [32.8, 36.02], [32.0, 36.5], [31.4, 36.8], [30.7, 36.88], [30.5, 36.35], [30.0, 36.22], [29.4, 36.25], [28.9, 36.62], [28.2, 36.72], [27.4, 37.0], [27.2, 37.4], [26.6, 38.3], [26.9, 38.5], [26.7, 39.0], [26.2, 39.42], [26.1, 40.0], [26.6, 40.4], [27.3, 40.38], [28.0, 40.42], [29.0, 40.4], [29.5, 40.72], [29.9, 40.75], [29.3, 40.86], [29.05, 41.02]];
const THRACE = [[26.05, 40.75], [26.4, 40.6], [26.2, 40.05], [26.6, 40.48], [27.5, 40.97], [28.5, 41.0], [29.0, 41.04], [29.05, 41.24], [28.3, 41.5], [27.9, 41.95], [27.2, 42.08], [26.4, 41.75], [26.6, 41.3]];

const K = 60, LON0 = 25.6, LAT0 = 42.4, COSL = Math.cos((39 * Math.PI) / 180);
const px = (lon: number) => (lon - LON0) * COSL * K;
const py = (lat: number) => (LAT0 - lat) * K;
const W = Math.ceil(px(45.2)), H = Math.ceil(py(35.6));
const path = (ring: number[][]) => "M" + ring.map(([lon, lat]) => `${px(lon).toFixed(1)} ${py(lat).toFixed(1)}`).join("L") + "Z";

// Badem's paw prints (the pad and toes of the logo's paw), a short walk down the page towards the map: left,
// right, left, right, the toes pointing the way she goes
const PAW = `<path d="M24.6 34.2C24.6 28.4 28.2 25.4 32 25.4C35.8 25.4 39.4 28.4 39.4 34.2C39.4 37.6 36.4 38.4 32 37.2C27.6 38.4 24.6 37.6 24.6 34.2Z"/><ellipse cx="23.6" cy="22.6" rx="2.9" ry="3.7" transform="rotate(-22 23.6 22.6)"/><ellipse cx="28.6" cy="17.2" rx="2.9" ry="3.7" transform="rotate(-8 28.6 17.2)"/><ellipse cx="35.4" cy="17.2" rx="2.9" ry="3.7" transform="rotate(8 35.4 17.2)"/><ellipse cx="40.4" cy="22.6" rx="2.9" ry="3.7" transform="rotate(22 40.4 22.6)"/>`;
// (`at`: when the first of them appears, the first time, in seconds)
const prints = (n: number, at: number, from = 0) => Array.from({ length: n }, (_, k) => {
  const i = from + k, side = i % 2 ? 1 : -1, drift = Math.sin(i * 0.9) * 10;
  return `<svg class="print" viewBox="19 12 26 28" style="--at:${(at + k * 0.4).toFixed(2)}s;--x:${(side * 11 + drift).toFixed(1)}px;--r:${(180 + side * 12 + drift).toFixed(1)}deg">${PAW}</svg>`;
}).join("");
// the first time: the first line, three prints, the second line, three more, then the rest of the page
const LINE1_PAWS_AT = 0.9, LINE2_AT = 2.4, SETTLE_MS = 4500;

/** Shows the picker and resolves with the chosen city id. */
export function pickCity(): Promise<string> {
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.id = "picker";
    document.body.append(el);
    const last = localStorage.getItem("city");
    // the first time, her story shows alone for a moment before the map comes; after that it is all there
    const staged = !localStorage.getItem("introSeen") && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    let settle = 0;
    const settled = () => { clearTimeout(settle); el.classList.add("settled"); localStorage.setItem("introSeen", "1"); };
    if (staged) { el.classList.add("staged"); settle = window.setTimeout(settled, SETTLE_MS); } else settled();
    const render = () => {
      const L = getLang();
      const pins = CITIES.map((c, n) => `<button class="pin" type="button" data-city="${c.id}" style="--n:${n};left:${((px(c.lon) / W) * 100).toFixed(2)}%;top:${((py(c.lat) / H) * 100).toFixed(2)}%" aria-label="${c.name[L]}">${markSvg()}</button>`).join("");
      const cards = CITIES.map((c) => `<button class="city${c.id === last ? " last" : ""}" type="button" data-city="${c.id}">
          <span class="ci">${markSvg()}</span><span class="ct"><b>${c.name[L]}</b></span>
          ${c.id === last ? `<em>${t("lastCity")}</em>` : ""}</button>`).join("");
      el.innerHTML = `<header>${markSvg({ seam: true, className: "logo" })}<span class="wordmark">Badem</span>
          <span class="seg"><button type="button" data-lang="tr" class="${L === "tr" ? "on" : ""}">TR</button><button type="button" data-lang="en" class="${L === "en" ? "on" : ""}">EN</button></span></header>
        <section class="intro"><h1 class="story">${t("introA")}</h1><div class="trail" aria-hidden="true">${prints(3, LINE1_PAWS_AT)}</div>
          <p class="story second" style="--at:${LINE2_AT}s">${t("introB")}</p><div class="trail" aria-hidden="true">${prints(3, LINE2_AT + 0.7, 3)}</div></section>
        <div class="choose"><h2 class="ask">${t("pickCity")}</h2>
        <div class="map"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${path(ANATOLIA)}"/><path d="${path(THRACE)}"/></svg>${pins}</div>
        <div class="cities">${cards}</div></div>`;
      el.querySelectorAll<HTMLElement>("[data-city]").forEach((b) => b.addEventListener("click", () => {
        const id = b.dataset.city!;
        localStorage.setItem("city", id);
        el.classList.add("leaving");
        setTimeout(() => el.remove(), 450);
        resolve(id);
      }));
      el.querySelectorAll<HTMLButtonElement>("[data-lang]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang as "tr" | "en")));
    };
    render();
    // (a tap or a key while her story shows brings the rest straight away)
    if (staged) { el.addEventListener("pointerdown", settled, { once: true }); addEventListener("keydown", settled, { once: true }); }
    onLang(() => { if (el.isConnected) render(); });
  });
}
