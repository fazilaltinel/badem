// The city's sound, from CC0 recordings (public/sounds/, see public/sounds/CREDITS.md).
//
//   beds       looped ambiences cross-faded by where you are (main.ts works out the mix: the sea and gulls
//              only by the water, the bazaar in the bazaars, traffic by the big roads, birds in the parks,
//              wind up high), all through an ambience bus that is muffled from high above the city
//   spots      looped sounds at a place (a fountain, a simit seller calling, a ferry's engine, a street musician), panned in 3D
//   one-shots  gulls, ferry horns, tram bells, car horns, pigeons taking off, splashes, meows, the shutter,
//              each from a few variants, placed in 3D around the listener on the camera
// Clips load when first wanted. The context starts on the first click or key press, as browsers require.
import * as THREE from "three";

const BASE = `${import.meta.env.BASE_URL}sounds/`;

export type Bed = "sea" | "shore" | "harbour" | "gulls" | "bazaar" | "grandbazaar" | "busy" | "street" | "cafe" | "traffic" | "quiet" | "park" | "wind" | "hill";
/** each bed's clip and its level in the mix (the clips are loudness-matched; these balance the places) */
const BEDS: Record<Bed, [string, number]> = {
  sea: ["amb_sea", 0.55], shore: ["amb_shore", 0.5], harbour: ["amb_harbour", 0.55], gulls: ["amb_gulls", 0.4],
  bazaar: ["amb_bazaar", 0.6], grandbazaar: ["amb_grandbazaar", 0.7], busy: ["amb_busy", 0.55], street: ["amb_street", 0.45],
  cafe: ["amb_cafe", 0.45], traffic: ["amb_traffic", 0.45], quiet: ["amb_quiet", 0.45], park: ["amb_park", 0.5],
  wind: ["amb_wind", 0.5], hill: ["amb_hill", 0.5],
};

type Shot = "gull" | "horn" | "tram" | "beep" | "splash" | "wings" | "chime" | "shutter" | "carPass" | "tramPass" | "busPass" | "motoPass";
const SHOTS: Record<Shot, { clips: string[]; gain: number; ref: number }> = {
  gull: { clips: ["gull_1"], gain: 0.5, ref: 25 },
  horn: { clips: ["ferry_horn_1", "ferry_horn_2", "ship_horn"], gain: 0.8, ref: 250 },
  tram: { clips: ["tram_bell_1", "tram_bell_2"], gain: 0.55, ref: 30 },
  beep: { clips: ["car_horn_1", "car_horn_2", "car_horn_3"], gain: 0.5, ref: 15 },
  splash: { clips: ["splash_1", "splash_2"], gain: 0.7, ref: 8 },
  wings: { clips: ["pigeons_1", "pigeons_2", "pigeons_3"], gain: 0.6, ref: 12 },
  chime: { clips: ["chime"], gain: 0.45, ref: 0 },
  shutter: { clips: ["shutter_1", "shutter_2"], gain: 0.6, ref: 0 },
  carPass: { clips: ["car_pass_1", "car_pass_2"], gain: 0.5, ref: 12 },
  tramPass: { clips: ["tram_pass"], gain: 0.55, ref: 20 },
  busPass: { clips: ["bus_pass"], gain: 0.55, ref: 15 },
  motoPass: { clips: ["moto_pass"], gain: 0.5, ref: 12 },
};
const MEOWS = ["meow_1", "meow_2", "meow_3", "meow_4"];
export type Spot = "fountain" | "vendor" | "ferry" | "moto" | "musician";
const SPOTS: Record<Spot, [string, number, number]> = { fountain: ["fountain", 0.5, 6], vendor: ["vendor", 0.7, 8], ferry: ["ferry_idle", 0.5, 25], moto: ["car_idle", 0.55, 4], musician: ["musician", 0.75, 7] };

class CityAudio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private ambience!: GainNode;
  private muffle!: BiquadFilterNode;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private beds = new Map<Bed, { g: GainNode; started: boolean }>();
  private spots = new Map<Spot, { g: GainNode; pan: PannerNode; started: boolean; src?: AudioBufferSourceNode }>();
  private purrNode: { g: GainNode; src: AudioBufferSourceNode } | null = null;
  private engineVoices: { bus: boolean; g: GainNode; pan: PannerNode; src: AudioBufferSourceNode | null }[] = [];
  enabled = localStorage.getItem("sound") !== "off";
  private listeners: (() => void)[] = [];

  constructor() {
    const start = () => { this.start(); removeEventListener("pointerdown", start); removeEventListener("keydown", start); };
    addEventListener("pointerdown", start);
    addEventListener("keydown", start);
  }

  onChange(f: () => void) { this.listeners.push(f); }

  setEnabled(on: boolean) {
    this.enabled = on;
    localStorage.setItem("sound", on ? "on" : "off");
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.2);
    this.listeners.forEach((f) => f());
  }

  private start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    // a gentle limiter, so many sounds at once never clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.01; comp.release.value = 0.25;
    this.master.connect(comp).connect(ctx.destination);
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = "lowpass"; this.muffle.frequency.value = 18000; this.muffle.Q.value = 0.5;
    this.ambience = ctx.createGain();
    this.ambience.connect(this.muffle).connect(this.master);
  }

  private load(name: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(name);
    if (!p) {
      const ctx = this.ctx!;
      p = fetch(`${BASE}${name}.mp3`).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).catch(() => null);
      this.buffers.set(name, p);
    }
    return p;
  }

  /** A looping source on `out`, starting somewhere in the clip; the loop skips the encoder's padding. */
  private loop(buf: AudioBuffer, out: AudioNode, rate = 1) {
    const src = this.ctx!.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = Math.min(0.06, buf.duration / 4);
    src.loopEnd = buf.duration - Math.min(0.06, buf.duration / 4);
    src.playbackRate.value = rate;
    src.connect(out);
    src.start(0, src.loopStart + Math.random() * (src.loopEnd - src.loopStart));
    return src;
  }

  private panner(pos: THREE.Vector3, ref: number): PannerNode {
    const pan = this.ctx!.createPanner();
    pan.panningModel = "equalpower";
    pan.distanceModel = "inverse";
    pan.refDistance = ref;
    pan.rolloffFactor = 1.2;
    pan.maxDistance = 5000;
    pan.positionX.value = pos.x; pan.positionY.value = pos.y; pan.positionZ.value = pos.z;
    return pan;
  }

  /**
   * Every frame: the listener rides on the camera; the beds fade to the mix (0…1 each, missing = 0);
   * `muffle` 0…1 takes the top off the ambience (high above the city it is a distant murmur).
   */
  update(camera: THREE.Camera, mix: Partial<Record<Bed, number>>, muffle = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, L = ctx.listener;
    const p = camera.position, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, t, 0.05); L.positionY.setTargetAtTime(p.y, t, 0.05); L.positionZ.setTargetAtTime(p.z, t, 0.05);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.05); L.forwardY.setTargetAtTime(fwd.y, t, 0.05); L.forwardZ.setTargetAtTime(fwd.z, t, 0.05);
      L.upX.setTargetAtTime(up.x, t, 0.05); L.upY.setTargetAtTime(up.y, t, 0.05); L.upZ.setTargetAtTime(up.z, t, 0.05);
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
    this.muffle.frequency.setTargetAtTime(18000 * Math.pow(500 / 18000, THREE.MathUtils.clamp(muffle, 0, 1)), t, 0.4);
    for (const bed of Object.keys(BEDS) as Bed[]) {
      const w = THREE.MathUtils.clamp(mix[bed] ?? 0, 0, 1);
      let b = this.beds.get(bed);
      if (!b && w < 0.01) continue;
      if (!b) {
        const g = ctx.createGain();
        g.gain.value = 0;
        g.connect(this.ambience);
        b = { g, started: false };
        this.beds.set(bed, b);
        const bb = b;
        void this.load(BEDS[bed][0]).then((buf) => { if (buf && !bb.started) { bb.started = true; this.loop(buf, g); } });
      }
      b.g.gain.setTargetAtTime(w * BEDS[bed][1], t, 0.8);
    }
  }

  /** A looped sound at a place, or silent when `pos` is null (the nearest fountain, seller, ferry). */
  spot(kind: Spot, pos: THREE.Vector3 | null, rate = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    let s = this.spots.get(kind);
    if (!s && !pos) return;
    if (!s) {
      const g = ctx.createGain();
      g.gain.value = 0;
      const pan = this.panner(pos!, SPOTS[kind][2]);
      g.connect(pan).connect(this.master);
      s = { g, pan, started: false };
      this.spots.set(kind, s);
      const ss = s;
      void this.load(SPOTS[kind][0]).then((buf) => { if (buf && !ss.started) { ss.started = true; ss.src = this.loop(buf, g); } });
    }
    s.src?.playbackRate.setTargetAtTime(rate, t, 0.3);
    if (pos) {
      s.pan.positionX.setTargetAtTime(pos.x, t, 0.1); s.pan.positionY.setTargetAtTime(pos.y, t, 0.1); s.pan.positionZ.setTargetAtTime(pos.z, t, 0.1);
    }
    s.g.gain.setTargetAtTime(pos ? SPOTS[kind][1] : 0, t, 0.5);
  }

  /**
   * The engines of the cars nearest the listener (three cars and a bus at most): each idles where its car
   * is, its pitch rising as the car speeds up, and falls silent when no car is near.
   */
  engines(cars: { pos: THREE.Vector3; speed: number; bus: boolean }[]) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.engineVoices.length) {
      for (const bus of [false, false, false, true]) {
        const g = ctx.createGain();
        g.gain.value = 0;
        const pan = this.panner(new THREE.Vector3(), bus ? 9 : 6);
        g.connect(pan).connect(this.master);
        const v = { bus, g, pan, src: null as AudioBufferSourceNode | null };
        this.engineVoices.push(v);
        void this.load(bus ? "bus_idle" : "car_idle").then((buf) => { if (buf) v.src = this.loop(buf, g, 0.9 + Math.random() * 0.2); });
      }
    }
    const cs = cars.filter((c) => !c.bus).slice(0, 3), bs = cars.filter((c) => c.bus).slice(0, 1);
    let ci = 0;
    for (const v of this.engineVoices) {
      const c = v.bus ? bs[0] : cs[ci++];
      if (!c) { v.g.gain.setTargetAtTime(0, t, 0.4); continue; }
      v.pan.positionX.setTargetAtTime(c.pos.x, t, 0.05); v.pan.positionY.setTargetAtTime(c.pos.y + 0.5, t, 0.05); v.pan.positionZ.setTargetAtTime(c.pos.z, t, 0.05);
      v.g.gain.setTargetAtTime(v.bus ? 0.5 : 0.35 + 0.15 * c.speed, t, 0.3);
      v.src?.playbackRate.setTargetAtTime(0.85 + 0.6 * c.speed, t, 0.4);
    }
  }

  /** One of the variants of a sound, at `pos` (or everywhere when null). */
  /** `variant`: always the same one of the sound's recordings (a vehicle's own horn), else one at random. */
  play(kind: Shot, pos: THREE.Vector3 | null = null, opts: { rate?: number; gain?: number; variant?: number } = {}) {
    const s = SHOTS[kind];
    const i = opts.variant != null ? Math.abs(Math.floor(opts.variant)) % s.clips.length : Math.floor(Math.random() * s.clips.length);
    this.clip(s.clips[i], pos, s.ref, (opts.gain ?? 1) * s.gain, opts.rate ?? (opts.variant != null ? 1 : 0.94 + Math.random() * 0.12));
  }

  private clip(name: string, pos: THREE.Vector3 | null, ref: number, gain: number, rate: number) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    void this.load(name).then((buf) => {
      if (!buf) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;
      src.playbackRate.value = rate;
      g.gain.value = gain;
      src.connect(g);
      if (pos && ref > 0) g.connect(this.panner(pos, ref)).connect(this.master);
      else g.connect(this.master);
      src.start();
    });
  }

  /** A cat's meow: one of the recordings, pitched by the cat (Badem 1; the street cats around her vary). */
  meow(pos: THREE.Vector3 | null = null, pitch = 1, volume = 0.35) {
    this.clip(MEOWS[Math.floor(Math.random() * MEOWS.length)], pos, 6, volume * 1.8, pitch * (0.95 + Math.random() * 0.1));
  }

  /** Purring while she naps. */
  purr(on: boolean) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    if (on && !this.purrNode) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.master);
      const node = { g, src: null as unknown as AudioBufferSourceNode };
      this.purrNode = node;
      void this.load("cat_purr").then((buf) => {
        if (!buf || this.purrNode !== node) return;
        node.src = this.loop(buf, g);
        g.gain.setTargetAtTime(0.45, ctx.currentTime, 0.8);
      });
    } else if (!on && this.purrNode) {
      const node = this.purrNode;
      this.purrNode = null;
      node.g.gain.setTargetAtTime(0, t, 0.3);
      setTimeout(() => { try { node.src?.stop(); } catch { /* not started */ } }, 1500);
    }
  }
}

export const audio = new CityAudio();
