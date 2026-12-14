// Lambert material that paints windows, shop fronts, timber siding and stone courses in the
// fragment shader from the aWall / aPat attributes (see world/geom.ts). Far away the pattern
// fades into its average colour, so there is no shimmering.
import * as THREE from "three";

export const PATTERN = { none: 0, apartman: 1, wooden: 2, commercial: 3, stone: 4, mosque: 5, historic: 6, balcony: 7, masonry: 8 } as const;

const DECL = /* glsl */ `
varying vec4 vWall;
varying vec4 vPat;
float fHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fBox(float d, float hw, float aa) { return 1.0 - smoothstep(hw - aa, hw + aa, abs(d)); }
float fBand(float v, float lo, float hi, float aa) { return smoothstep(lo - aa, lo + aa, v) * (1.0 - smoothstep(hi - aa, hi + aa, v)); }

// Ordinary commercial streets. The mapped shopping rows have their own display windows.
vec3 shopFloor(vec3 wall, float u, float v, float len, float gh, float seed, float aa) {
  float width = len / max(1.0, floor(len / 4.4 + 0.5));
  float bay = floor(u / width);
  float h = fHash(vec2(bay, seed));
  float x = u - bay * width;
  if (h < 0.5) x = width - x;
  float y = v - (gh - 3.8);
  float edge = min(x, width - x);
  vec3 frame = h < 0.42 ? vec3(0.055, 0.088, 0.083) : h < 0.72 ? vec3(0.19, 0.092, 0.047) : vec3(0.065, 0.073, 0.087);
  vec3 col = wall * (0.73 + 0.18 * smoothstep(0.0, 0.9, y));
  if (edge < 0.14 || width < 1.8) return col;
  if (y > 3.48) return wall * (0.68 + 0.42 * fBand(y, 3.56, 3.76, aa));
  if (y > 2.86) return frame * (1.0 + 0.65 * fBox(y - 3.39, 0.026, aa));
  if (h < 0.14) {
    float slat = fBox(mod(y, 0.115) - 0.058, 0.012, aa);
    return vec3(0.31, 0.324, 0.33) * (0.82 + 0.18 * smoothstep(0.0, 1.5, y) - 0.25 * slat);
  }
  // A glazed entrance, an adjacent display, transom and recessed kickplate.
  float post = min(width * 0.46, 1.32);
  float bottom = x < post ? 0.14 : 0.56;
  float pane = fBand(y, bottom, 2.76, aa) * smoothstep(0.23-aa, 0.23+aa, edge);
  pane *= 1.0 - max(fBox(x - post, 0.049, aa), fBox(y - 2.19, 0.044, aa));
  vec3 glass = mix(vec3(0.052,0.062,0.061), vec3(0.22,0.309,0.35), smoothstep(0.6, 2.7, y));
  if (x > post) {
    float shelf = fBox(y - 0.92, 0.045, aa) + fBox(y - 1.47, 0.03, aa);
    glass += vec3(0.19,0.111,0.047) * shelf;
  }
  glass += vec3(0.078,0.09,0.1) * fBand(x - y * 0.45, 0.35, 0.91, aa);
  glass *= 1.0 - 0.48 * smoothstep(2.16, 2.76, y);
  float pull = fBox(x - post + 0.17, 0.024, aa) * fBand(y, 0.87, 1.37, aa);
  return mix(mix(frame, glass, pane), vec3(0.68,0.5,0.26), pull);
}

vec3 facade(vec3 base, float px) {
  int p = int(vPat.x + 0.5);
  if (p == 0) return base;
  float u = vWall.x, v = vWall.y, len = vWall.z, H = vWall.w;
  float fh = vPat.y, gh = abs(vPat.z), seed = floor(vPat.w + 0.5);
  float aa = px * 0.7;
  if (p == 8) {
    if (px > 0.28) return base;
    float row = floor(v / 0.32);
    vec2 size = vec2(0.48 + 0.42 * fHash(vec2(row, 2.0)), 0.32);
    vec2 cell = vec2(u + row * 0.37, v) / size;
    float tone = fHash(floor(cell)) - 0.5;
    vec2 edge = (0.5 - abs(fract(cell) - 0.5)) * size;
    float joint = 1.0 - smoothstep(0.014 - aa, 0.014 + aa, min(edge.x, edge.y));
    vec3 stone = base * (1.0 + tone * vec3(0.41, 0.43, 0.48) + 0.18 * joint);
    return mix(stone, base, smoothstep(0.04, 0.28, px));
  }
  if (p == 7) {
    // Panel seams and handrail on the solid balcony front, using its existing two triangles.
    float pitch = len / max(1.0, floor(len / 1.2 + 0.5));
    float x = abs(mod(u, pitch) - 0.5 * pitch);
    float inset = fBox(x, 0.5 * pitch - 0.045, aa) * fBand(v, 0.13, 0.88, aa);
    vec3 panel = seed > 0.5 ? vec3(0.13, 0.192, 0.204) * (0.52 + 0.49 * v) : base * 0.78;
    return mix(base, panel, inset) + vec3(0.13) * fBox(v - 0.965, 0.023, aa);
  }
  // Skip fine shading once the window is only a few pixels across.
  vec3 avg = mix(base, vec3(0.16), p == 3 ? 0.20 : 0.095);
  if (px > 0.48) return avg;
  float fade = smoothstep(0.15, 0.48, px);
  // Solid stepped plinth below the first floor, including the downhill end of shops.
  if (v < 0.0) {
    float joint = fBox(mod(-v, 0.38) - 0.19, 0.012, aa);
    return mix(base * (0.66 - 0.1 * joint), avg, fade);
  }
  if (vPat.z < 0.0 && v < gh) return mix(base * 0.69, avg, fade);
  if (gh > 0.5 && v < gh && len > 0.01)
    return mix(shopFloor(base, u, v, len, gh, seed, aa), avg, fade);

  float style = fract(seed * 0.618034);
  bool classic = p == 4 || p == 6;
  float bay = 2.86, ww = classic ? 1.25 : 1.62, wh = classic ? 1.87 : 1.54, sill = 0.81;
  if (p == 2) { bay = 1.75; ww = 0.78; wh = 1.6; sill = 0.8; }
  else if (p == 3) { bay = 3.3; ww = 2.58; wh = 1.9; sill = 0.7; }
  else if (p == 4) { bay = 3.6; ww = 1.2; wh = 2.3; sill = 1.0; }
  else if (p == 5) { bay = 4.2; ww = 1.0; wh = 1.9; sill = 1.8; }
  else if (p == 6) { bay = 2.42 + 0.45 * style; sill = 0.65; wh = min(2.35, fh - 1.02); }

  float vv = v - gh, fi = floor(vv / fh), fv = vv - fi * fh;
  float n = floor(len / bay + 0.28);
  bay = len / max(n, 1.0);
  float bi = floor(u / max(0.01, bay)), x = abs(u - (bi + 0.5) * bay);
  float w = min(ww * 0.5, bay * 0.395);
  float y = fv - sill;
  float edge = min(u, len - u);
  float top = H - v;
  vec3 col = base * (0.72 + 0.28 * smoothstep(0.0, 1.6, v));
  if (p == 2) col *= 1.0 - 0.17 * fBox(mod(v, 0.24) - 0.12, 0.017, aa);
  if (p == 4 || p == 5) col *= 1.0 - 0.11 * fBox(mod(v, 0.62) - 0.31, 0.019, aa);
  if (p != 5) {
    // Floor ledges catch the light on top and shade the plaster underneath.
    float ledge = classic ? 0.21 : 0.135;
    col *= 1.0 + 0.16 * fBand(fv, 0.0, ledge, aa) - 0.19 * fBand(fv, fh-0.13, fh, aa);
    col *= 1.0 + 0.18 * fBand(top, 0.025, 0.21, aa) - 0.29 * fBand(top, 0.21, 0.38, aa);
    if (classic || p == 2) col *= 1.0 + 0.15 * fBox(edge - 0.16, 0.135, aa);
    if (p == 6 && edge < 0.43) {
      float block = fBox(mod(vv, 0.48) - 0.24, 0.22, aa);
      col *= 0.79 + block * 0.33;
    }
  }
  if (n < 1.0 || vv < 0.0 || fi * fh + sill + wh > H - gh - 0.12 || x > w + 0.27 + aa)
    return mix(col, avg, fade);

  // Signed distance to the opening. Arch, reveal and outer moulding share the same outline.
  float d = max(x - w, max(-y, y - wh));
  if ((p == 4 || p == 5 || (p == 6 && (fi == 0.0 || style > 0.68))) && y > wh - w)
    d = length(vec2(x, y - wh + w)) - w;
  vec3 trim = p == 2 ? vec3(0.81,0.75,0.61) : base * 1.12 + 0.035;
  col = mix(col, trim, 1.0 - smoothstep(0.125-aa, 0.125+aa, d));
  col *= 1.0 - 0.44 * fBox(d - 0.022, 0.041, aa);
  float ledge = fBox(x, w + 0.21, aa);
  col *= 1.0 - 0.3 * ledge * fBand(y, -0.25, -0.12, aa);
  col = mix(col, trim * 1.05, ledge * fBand(y, -0.14, -0.042, aa));
  if (p == 6) {
    // Projecting lintel and a small keystone above the window.
    col *= 1.0 - 0.29 * ledge * fBand(y - wh, 0.055, 0.18, aa);
    col = mix(col, trim, ledge * fBand(y - wh, 0.18, 0.28, aa));
    col = mix(col, trim * 1.09, fBox(x, 0.095, aa) * fBand(y - wh, -0.025, 0.21, aa));
  }

  float h = fHash(vec2(bi + seed * 0.37, fi + seed * 0.11));
  vec3 glass = mix(vec3(0.045,0.061,0.071), vec3(0.185,0.271,0.325), clamp(y/wh,0.0,1.0)) * (0.65 + h * 0.62);
  if (px < 0.12) {
    float detail = 1.0 - smoothstep(0.05, 0.12, px);
    float crossbar = fBox(y - wh * (p == 2 ? 0.51 : 0.71), 0.028, aa);
    float mullion = fBox(p == 3 ? x - w * 0.34 : x, 0.031, aa);
    float shade = 1.0 - smoothstep(0.0, 0.15, min(w-x, wh-y));
    vec3 pane = glass;
    if ((p <= 3 || p == 6) && h > 0.38) {
      float curtain = smoothstep(w * (1.28-h) - aa, w * (1.28-h) + aa, x);
      float blind = smoothstep(wh * (1.52-h) - aa, wh * (1.52-h) + aa, y);
      pane = mix(pane, vec3(0.51,0.46,0.36), max(curtain * 0.68, blind * 0.86));
    }
    pane = mix(pane, p == 3 ? vec3(0.05,0.063,0.07) : trim * 0.71, max(crossbar, mullion));
    glass = mix(glass, pane * (1.0 - shade * 0.45), detail);
  }
  col = mix(col, glass, 1.0 - smoothstep(-0.038-aa, -0.038+aa, d));
  return mix(col, avg, fade);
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
  m.customProgramCacheKey = () => "facade-v5";
  return m;
}
