// Local ground shading. Red holds wall contact, green holds the sun projection used
// on tiers without shadow maps. One texel is 25 cm, including on a phone.
import * as THREE from "three";
import type { Furniture } from "../world/furniture";
import type { CityIndex } from "../world/data";
import type { TileManager } from "../world/tiles";
import { forms, plantSeed } from "../world/flora";
import { rand } from "../world/geom";

const SIZE = 512, WIDTH = 128, STEP = 16;

export class GroundLight {
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private centre = new THREE.Vector2();
  private focus = new THREE.Vector2();
  private weights = new THREE.Vector2();
  private ready = false;
  private furniture?: Furniture;

  setFurniture(furniture: Furniture) {
    this.furniture = furniture;
    this.ready = false;
  }

  constructor(private idx: CityIndex, private sun: THREE.Vector3) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = SIZE;
    this.ctx = cv.getContext("2d", { alpha: false })!;
    this.texture = new THREE.CanvasTexture(cv);
    this.texture.flipY = false;
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
  }

  apply(mat: THREE.MeshLambertMaterial) {
    const compile = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + "-ground-light";
    mat.onBeforeCompile = (s, renderer) => {
      compile.call(mat, s, renderer);
      s.uniforms.uGroundShade = { value: this.texture };
      s.uniforms.uShadeCentre = { value: this.centre };
      s.uniforms.uShadeFocus = { value: this.focus };
      s.uniforms.uShadeWeight = { value: this.weights };
      s.vertexShader = "varying vec2 vGroundXZ;\n" + s.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nvGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;");
      s.fragmentShader = `
        varying vec2 vGroundXZ;
        uniform vec2 uShadeCentre, uShadeFocus, uShadeWeight;
        uniform sampler2D uGroundShade;
      ` + s.fragmentShader.replace("#include <alphatest_fragment>", `#include <alphatest_fragment>
        vec2 delta = vGroundXZ - uShadeFocus;
        float radius2 = dot(delta, delta);
        if (uShadeWeight.x > 0.0 && radius2 < 2704.0) {
          vec2 uv = (vGroundXZ - uShadeCentre) / ${WIDTH}.0 + 0.5;
          vec2 mask = texture2D(uGroundShade, uv).rg;
          float amount = dot(mask, uShadeWeight) * (1.0 - smoothstep(729.0, 2704.0, radius2));
          diffuseColor.rgb *= 1.0 - amount * vec3(1.0, 0.89, 0.71);
        }`);
    };
    return mat;
  }

  update(at: THREE.Vector3 | null, tiles: TileManager, realShadows: boolean) {
    if (!at) { this.weights.set(0, 0); this.ready = false; return; }
    if (realShadows !== (this.weights.y === 0)) this.ready = false;
    this.weights.set(0.33, realShadows ? 0 : 0.42);
    this.focus.set(at.x, at.z);
    // Fade around the player. A 12 m margin leaves 52 m covered even at the next refresh.
    if (this.ready && Math.abs(at.x - this.centre.x) < 12 && Math.abs(at.z - this.centre.y) < 12) return;
    // Snap to whole texels. Overlapping parts of successive patches align as Badem walks.
    const x = Math.round(at.x / STEP) * STEP, z = Math.round(at.z / STEP) * STEP;
    this.ready = true;
    this.centre.set(x, z);

    const c = this.ctx, scale = SIZE / WIDTH;
    c.setTransform(scale, 0, 0, scale, SIZE / 2 - x * scale, SIZE / 2 - z * scale);
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "#000";
    c.fillRect(x - WIDTH / 2, z - WIDTH / 2, WIDTH, WIDTH);
    const sx = -this.sun.x / this.sun.y, sz = -this.sun.z / this.sun.y;
    const walls = new Path2D();
    c.beginPath();
    for (const rec of tiles.buildingsNear(x, z, WIDTH)) {
      const h = Math.min(65, rec.top - rec.base);
      if (h < 1.5) continue;
      for (const ring of rec.rings) {
        if (ring.length < 3) continue;
        let connected = false;
        for (let i = 0; i < ring.length; i++) {
          const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
          const reach = 68 + h;
          if (Math.min(ax, bx) > x + reach || Math.max(ax, bx) < x - reach ||
              Math.min(az, bz) > z + reach || Math.max(az, bz) < z - reach) {
            connected = false;
            continue;
          }
          if (!connected) walls.moveTo(ax, az);
          walls.lineTo(bx, bz);
          connected = true;
          // Only edges facing away from the sun. Consistent winding keeps overlaps solid.
          if ((bx - ax) * sz <= (bz - az) * sx) continue;
          c.moveTo(ax, az); c.lineTo(bx, bz);
          c.lineTo(bx + sx * h, bz + sz * h); c.lineTo(ax + sx * h, az + sz * h);
          c.closePath();
        }
      }
    }
    c.fillStyle = "#00ff00";
    c.fill();
    // Inexpensive projected silhouettes for shadowless tiers. Work in metres
    // and repaint only as the local ground texture moves to another patch.
    if (!realShadows) {
      c.lineCap = "round";
      c.beginPath();
      this.furniture?.nearby(x, z, 98, p => {
        const h = p.kind === "lamp" ? 4.2 : p.kind === "stop" ? 2.8 : p.kind === "bollard" ? 0.8 : 0;
        if (!h) return;
        c.moveTo(p.x, p.z); c.lineTo(p.x + sx*h, p.z + sz*h);
      });
      c.lineWidth = 0.21;
      c.strokeStyle = "rgba(0,255,0,0.62)";
      c.stroke();
      c.lineCap = "butt";
    }
    const trunks = new Path2D();
    const trees = this.idx.trees;
    c.beginPath();
    for (let i = 0; i < trees.length; i += 3) {
      const tx = trees[i] / 10, tz = trees[i + 1] / 10;
      if (Math.abs(tx - x) > 80 || Math.abs(tz - z) > 80) continue;
      const [trunk, lift, w] = forms[trees[i + 2]];
      const seed = plantSeed(trees[i], trees[i + 1]), age = rand(seed, 1);
      const radius = w * (0.69 + age * 0.57);
      const base = 0.26 + age * 0.21;
      trunks.moveTo(tx + base, tz);
      trunks.arc(tx, tz, base, 0, Math.PI * 2);
      const h = (trunk + lift) * (0.76 + age * 0.33 + rand(seed, 2) * 0.18);
      const cx = tx + sx * h, cz = tz + sz * h;
      c.moveTo(cx + radius, cz);
      c.ellipse(cx, cz, radius, radius * 1.12, 0, 0, 2 * Math.PI);
    }
    c.fillStyle = "rgba(0,255,0,0.68)";
    c.fill();
    c.globalCompositeOperation = "lighter";
    // Contact under furniture and trunks is independent of the sun. It
    // follows slopes and kerbs because it lives on the surface itself.
    c.beginPath();
    this.furniture?.nearby(x, z, 96, p => {
      if (p.kind === "lamp" || p.kind === "bollard" || p.kind === "stop") {
        c.moveTo(p.x+0.28, p.z);
        c.arc(p.x, p.z, 0.28, 0, Math.PI * 2);
        return;
      }
      const w = p.kind === "shelter" ? 2 : p.kind === "kiosk" ? 1.5 : p.kind === "bin" ? 0.35 : 1.05;
      const d = p.kind === "kiosk" || p.kind === "tea" ? w*0.8 : p.kind === "planter" ? 0.59 : 0.36;
      const ox = p.x - (p.kind === "shelter" ? 0.36 * Math.sin(p.yaw) : 0);
      const oz = p.z - (p.kind === "shelter" ? 0.36 * Math.cos(p.yaw) : 0);
      c.moveTo(ox + w*Math.cos(p.yaw), oz - w*Math.sin(p.yaw));
      c.ellipse(ox, oz, w, d, -p.yaw, 0, 2*Math.PI);
    });
    c.fillStyle = "#820000";
    c.fill(trunks);
    c.fill();
    c.lineJoin = "round";
    for (const width of [4.8, 2.6, 1.3, 0.6]) {
      c.lineWidth = width;
      c.strokeStyle = "#400000";
      c.stroke(walls);
    }
    this.texture.needsUpdate = true;
  }
}
