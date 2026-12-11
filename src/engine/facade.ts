// Lambert material that paints windows, shop fronts, timber siding and stone courses in the
// fragment shader from the aWall / aPat attributes (see world/geom.ts). Far away the pattern
// fades into its average colour, so there is no shimmering.
import * as THREE from "three";

export const PATTERN = { none: 0, apartman: 1, wooden: 2, commercial: 3, stone: 4, mosque: 5 } as const;

const DECL = /* glsl */ `
varying vec4 vWall;
varying vec4 vPat;
float fHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fBox(float d, float hw, float aa) { return 1.0 - smoothstep(hw - aa, hw + aa, abs(d)); }
float fBand(float v, float lo, float hi, float aa) { return smoothstep(lo - aa, lo + aa, v) * (1.0 - smoothstep(hi - aa, hi + aa, v)); }

vec3 facade(vec3 base, float px) {
  int p = int(vPat.x + 0.5);
  if (p == 0) return base;
  float u = vWall.x, v = vWall.y, len = vWall.z, H = vWall.w;
  float fh = vPat.y, gh = vPat.z, seed = vPat.w;
  float aa = px * 0.75;

  float bay = 3.0, ww = 1.3, wh = 1.5, sill = 0.9;
  if (p == 2) { bay = 1.75; ww = 0.78; wh = 1.6; sill = 0.8; }
  else if (p == 3) { bay = 3.3; ww = 2.5; wh = 1.9; sill = 0.7; }
  else if (p == 4) { bay = 3.6; ww = 1.2; wh = 2.3; sill = 1.0; }
  else if (p == 5) { bay = 4.2; ww = 1.0; wh = 1.9; sill = 1.8; }

  vec3 col = base;
  // surface texture: timber siding, stone courses, concrete floor slabs
  if (p == 2) col *= 1.0 - 0.09 * fBand(fract(v / 0.24), 0.0, 0.18, 0.04 + px * 4.0) * (1.0 - smoothstep(0.05, 0.12, px));
  if (p == 4 || p == 5) col *= 1.0 - 0.06 * fBand(fract(v / 0.62), 0.0, 0.08, 0.02 + px) * (1.0 - smoothstep(0.08, 0.2, px));

  float vv = v - gh;
  float fi = floor(vv / fh), fv = vv - fi * fh;
  float rows = floor((H - gh - 0.6) / fh);
  if (p == 1 && vv > 0.0 && fi < rows) col = mix(col, col * 1.1 + 0.02, fBand(fv, 0.0, 0.22, aa));

  float n = floor(len / bay);
  float off = (len - n * bay) * 0.5;
  float lu = u - off;
  float bi = floor(lu / bay);
  float fu = lu - (bi + 0.5) * bay;
  float ok = step(0.0, lu) * step(lu, n * bay) * step(0.0, vv) * step(fi, rows - 1.0) * step(1.0, n);
  float h = fHash(vec2(bi + seed * 0.37, fi + seed * 0.11));

  float win = fBox(fu, ww * 0.5, aa) * fBand(fv, sill, sill + wh, aa);
  if (p >= 4) { // arched heads
    float cy = sill + wh - ww * 0.5;
    win *= 1.0 - step(cy, fv) * smoothstep(ww * 0.5 - aa, ww * 0.5 + aa, length(vec2(fu, fv - cy)));
  }
  float frame = fBox(fu, ww * 0.5 + 0.12, aa) * fBand(fv, sill - 0.12, sill + wh + 0.12, aa);
  vec3 frameC = p == 2 ? vec3(0.86, 0.82, 0.74) : col * 1.15 + 0.03;
  vec3 glass = mix(vec3(0.055, 0.07, 0.085), vec3(0.14, 0.17, 0.19), h);
  if (h > 0.84) glass = vec3(0.42, 0.36, 0.26);            // curtains
  if (p == 2 && h < 0.2) glass = vec3(0.32, 0.22, 0.14);    // closed wooden shutters
  vec3 detail = mix(col, frameC, frame * ok * 0.85);
  detail = mix(detail, glass, win * ok);

  // shop floor: storefront or metal shutter per bay, coloured sign band above
  if (gh > 0.5 && v < gh) {
    float sb = 3.2;
    float sn = max(1.0, floor(len / sb));
    float sw = len / sn;
    float si = floor(u / sw);
    float su = u - (si + 0.5) * sw;
    float sh = fHash(vec2(si + seed * 0.71, 3.0));
    vec3 front = sh < 0.35 ? vec3(0.32, 0.33, 0.33) * (0.9 + 0.1 * step(0.5, fract(v / 0.12))) : vec3(0.08, 0.075, 0.07);
    if (sh > 0.85) front = vec3(0.33, 0.21, 0.12);
    float door = fBox(su, sw * 0.5 - 0.25, aa) * fBand(v, 0.05, gh - 0.95, aa);
    vec3 signC = sh < 0.25 ? vec3(0.55, 0.08, 0.06) : sh < 0.5 ? vec3(0.08, 0.2, 0.42) : sh < 0.7 ? vec3(0.1, 0.32, 0.16) : vec3(0.72, 0.55, 0.12);
    float band = fBand(v, gh - 0.85, gh - 0.3, aa) * fBox(su, sw * 0.5 - 0.15, aa);
    detail = mix(col * 0.92, front, door);
    detail = mix(detail, signC, band);
    win = door; ok = 1.0;
  }

  // far away: average colour
  float cover = (ww * wh) / (bay * fh) * step(1.0, n);
  vec3 avg = mix(col, vec3(0.16, 0.16, 0.16), cover * 0.45); // from afar windows read lighter than up close
  return mix(detail, avg, smoothstep(0.18, 0.55, px));
}
`;

export function makeFacadeMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aWall;\nattribute vec4 aPat;\nvarying vec4 vWall;\nvarying vec4 vPat;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWall = aWall;\nvPat = aPat;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + DECL)
      .replace("void main() {", "void main() {\n  float fPx = max(length(fwidth(vWall.xy)), 1e-4);")
      .replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.rgb = facade(diffuseColor.rgb, fPx);");
  };
  m.customProgramCacheKey = () => "facade-v3";
  return m;
}
