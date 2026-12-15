// Lambert material that paints windows, shop fronts, timber siding and stone courses in the
// fragment shader from the aWall / aPat attributes (see world/geom.ts). Far away the pattern
// fades into its average colour, so there is no shimmering.
import * as THREE from "three";

export const PATTERN = { none: 0, apartman: 1, wooden: 2, commercial: 3, stone: 4, mosque: 5, historic: 6, balcony: 7, masonry: 8, ribbon: 9, modern: 10, tenement: 11 } as const;

// Lay out openings once per wall. Projecting bays use these same divisions.
export function windowColumns(pattern: number, seed: number, length: number) {
  const style = (Math.abs(seed) % 1000 * 0.618034) % 1;
  let pitch: number;
  switch (pattern) {
    case PATTERN.apartman: pitch = 2.62 + 0.62 * style; break;
    case PATTERN.wooden: pitch = 1.75; break;
    case PATTERN.commercial: pitch = 3.3; break;
    case PATTERN.stone: pitch = 3.6; break;
    case PATTERN.mosque: pitch = 4.2; break;
    case PATTERN.historic: pitch = 2.42 + 0.45 * style; break;
    case PATTERN.ribbon: pitch = 2.14 + 0.94 * style; break;
    case PATTERN.modern: pitch = 3.37 + 0.87 * style; break;
    case PATTERN.tenement: pitch = 2.18 + 0.54 * style; break;
    default: return 0;
  }
  return Math.floor(length / pitch + 0.28);
}

const DECL = /* glsl */ `
varying vec4 vWall;
flat varying vec4 vPat;
float fHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fBox(float d, float hw, float aa) { return 1.0 - smoothstep(hw - aa, hw + aa, abs(d)); }
float fBand(float v, float lo, float hi, float aa) { return smoothstep(lo - aa, lo + aa, v) * (1.0 - smoothstep(hi - aa, hi + aa, v)); }

// Dressed stone courses end at a narrow sill beneath the plaster.
vec3 footing(vec3 wall, float u, float v, float seed, float aa) {
  float row = floor((v - 0.39) / 0.32);
  vec2 cell = vec2(u / 0.76 + 0.5 * mod(row, 2.0), (v - 0.39) / 0.32);
  vec2 border = (0.5 - abs(fract(cell) - 0.5)) * vec2(0.76,0.32);
  float cut = min(border.x, border.y);
  float grain = fHash(floor(cell) + seed);
  vec3 stone = mix(wall, vec3(0.37,0.34,0.30), 0.49) * (0.69 + 0.17 * grain);
  float detail = 1.0 - smoothstep(0.012, 0.07, aa);
  stone *= 1.0 + detail * (0.12 * fBand(cut, 0.006, 0.014, aa) - 0.27 * fBox(cut, 0.006, aa));
  return stone * (1.0 + 0.32 * fBand(v, 0.39, 0.45, aa));
}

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
  if (x > post && aa < 0.07) {
    // Shelves in the shadow behind the shop glass. Vary the silhouettes
    // without assigning a tenant or lettering to an unmapped frontage.
    float row = floor((y - 0.77) / 0.51);
    float sy = y - 0.77 - row * 0.51;
    float item = (x - post) / (0.12 + h * 0.14);
    float tone = fHash(vec2(floor(item) + seed, row));
    float back = fBand(y, 0.75, 2.12, aa);
    float wares = fBox(fract(item)-0.5, 0.39, aa * 5.0) * fBand(sy, 0.04, 0.12 + tone * 0.28, aa);
    vec3 stock = mix(vec3(0.12,0.24,0.23),vec3(0.51,0.23,0.08), tone);
    glass = mix(glass, stock, wares * back * 0.62);
    glass += vec3(0.28,0.16,0.07) * fBand(sy, 0.0, 0.045, aa) * back;
  }
  glass += vec3(0.078,0.09,0.1) * fBand(x - y * 0.45, 0.35, 0.91, aa);
  glass *= 1.0 - 0.48 * smoothstep(2.16, 2.76, y);
  float pull = fBox(x - post + 0.17, 0.024, aa) * fBand(y, 0.87, 1.37, aa);
  return mix(mix(frame, glass, pane), vec3(0.68,0.5,0.26), pull);
}

// Double leaf doors with a shadowed reveal, transom and inset timber panels.
vec3 entry(vec3 wall, float x, float y, float aa, float kind) {
  vec3 wood = kind < 0.46 ? vec3(0.19,0.079,0.038) : vec3(0.044,0.082,0.086);
  float side = abs(x);
  if (y < 0.075) return mix(wall, vec3(0.39,0.35,0.31), 0.58) * (0.61 + 0.55 * fBand(y, 0.049, 0.073, aa));
  if (side > 0.86 || y > 2.5) return wall * (side < 0.96 ? 0.47 : 1.11);
  float hinge = abs(side - 0.41);
  float pane = fBox(hinge, 0.305, aa);
  vec3 col = wood * (0.7 + 0.3 * smoothstep(0.0, 1.0, y));
  col *= 1.0 - 0.46 * pane * fBand(y, 0.2, 0.66, aa);
  vec3 glass = mix(vec3(0.035,0.044,0.046), vec3(0.19,0.24,0.25), smoothstep(0.7,2.25,y));
  float light = max(fBand(y, 0.8, 2.04, aa), fBand(y, 2.16, 2.43, aa));
  col = mix(col, glass, pane * light);
  float pull = fBox(side - 0.12, 0.023, aa) * fBand(y, 0.91, 1.32, aa);
  col = mix(col, vec3(0.68,0.47,0.21), pull);
  return col * (0.5 + 0.5 * smoothstep(0.0, 0.23, min(0.86 - side, 2.5 - y)));
}

// Only the side of the wall beneath a projection loses skylight.
float overhang(float px) {
  if (px > 0.15 || vPat.w < 2047.5) return 1.0;
  float code = floor((vPat.w + 0.5) / 2048.0);
  float x = abs(vWall.x - vWall.z * 0.5);
  float y = vWall.y;
  float shade = 0.0;
  if (mod(code, 2.0) > 0.5) {
    float d = 3.3 - y;
    shade = 0.39 * fBox(x, vWall.z*0.42, 0.17) * fBand(d, 0.0, 0.52, 0.11) * (1.0 - smoothstep(0.03, 0.6, d));
  }
  float floors = floor(code / 64.0);
  if (floors > 0.0) {
    float halfWidth = mod(floor(code * 0.5), 32.0) * 0.25;
    float below = abs(vPat.z);
    float level = (below > 0.0 ? below : vPat.y) - 0.1;
    float row = clamp(ceil((y - level) / vPat.y), 0.0, floors - 1.0);
    float d = level + row * vPat.y - y;
    shade = max(shade, 0.41 * fBox(x, halfWidth, 0.17) * step(0.0,d) * (1.0 - smoothstep(0.0, 0.85, d)));
  }
  return 1.0 - shade * (1.0 - smoothstep(0.045,0.15,px));
}

vec3 facade(vec3 base, float px) {
  int gridCode = int(vPat.x + 0.5);
  int p = gridCode % 16;
  if (p == 0) return base;
  float u = vWall.x, v = vWall.y, len = vWall.z, H = vWall.w;
  float tag = mod(floor(vPat.w + 0.5), 2048.0);
  bool entrance = tag >= 1000.0;
  float fh = vPat.y, gh = abs(vPat.z), seed = tag - (entrance ? 1000.0 : 0.0);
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
    float brace = fBox(x - 0.5*pitch + 0.035, 0.023, aa);
    vec3 col = mix(base, panel, inset) * (1.0 - 0.27 * brace);
    return mix(col, vec3(0.075,0.082,0.083), fBand(v, 0.9, 0.97, aa)) + vec3(0.15) * fBox(v - 0.985, 0.016, aa);
  }
  // Skip fine shading once the window is only a few pixels across.
  vec3 avg = mix(base, vec3(0.16), (p == 3 || p == 9) ? 0.20 : 0.095);
  if (px > 2.4 || (px >= 0.48 && v < gh)) return avg;
  float fade = smoothstep(0.15, 0.48, px);
  // Solid stepped plinth below the first floor, including the downhill end of shops.
  if (v < 0.0) return mix(footing(base, u, v, seed, aa), avg, fade);
  if (vPat.z < 0.0 && v < gh) return mix(base * 0.69, avg, fade);
  if (gh > 0.5 && v < gh && len > 0.01)
    return mix(shopFloor(base, u, v, len, gh, seed, aa), avg, fade);

  float style = fract(seed * 0.618034);
  bool classic = p == 4 || p == 6 || p == 11;
  bool wide = p == 3 || p == 9 || p == 10;
  float ww = classic ? 1.25 : 1.62, wh = classic ? 1.87 : 1.54, sill = 0.81;
  if (p == 1) ww += 0.44 * (style - 0.5);
  else if (p == 2) { ww = 0.78; wh = 1.6; sill = 0.8; }
  else if (p == 3) { ww = 2.58; wh = 1.9; sill = 0.7; }
  else if (p == 4) { ww = 1.2; wh = 2.3; sill = 1.0; }
  else if (p == 5) { ww = 1.0; wh = 1.9; sill = 1.8; }
  else if (p == 6) { sill = 0.65; wh = min(2.35, fh - 1.02); }
  else if (p == 9) { sill = 0.65; wh = min(2.15, fh - 1.04); }
  else if (p == 10) { ww = 2.41 + 0.63 * style; sill = 0.76; wh = min(1.83, fh - 1.2); }
  else if (p == 11) { ww = 1.02 + style * 0.35; sill = 0.78; wh = min(2.13, fh - 1.16); }
  float vv = v - gh, fi = floor(vv / fh), fv = vv - fi * fh;
  float n = float(gridCode / 16);
  // Odd bay count aligns the entrance with a complete column of windows.
  if (entrance && v < fh) n = len < 6.3 ? 1.0 : max(3.0, 2.0 * floor((n - 1.0) * 0.5) + 1.0);
  float bay = len / max(n, 1.0);
  float bi = floor(u / max(0.01, bay)), x = abs(u - (bi + 0.5) * bay);
  float w = p == 9 ? bay * 0.48 : min(ww * 0.5, bay * 0.395);
  float mid = u - 0.5 * len;
  // Keep the same openings on the map and at street level. Drop trim and
  // interior detail while the window itself still covers several pixels.
  if (px > 0.15) {
    if (n >= 1.0 && fi * fh + sill + wh <= H - gh - 0.12) {
      float pane = fBox(x, w, aa) * fBox(fv - sill - 0.5 * wh, 0.5 * wh, aa);
      vec3 simple = mix(base, vec3(0.11,0.15,0.17), pane * 0.86);
      avg = mix(simple, avg, smoothstep(0.65, 2.4, px));
    }
    if (px >= 0.48) return avg;
  }
  if (entrance && v < 2.62 && abs(mid) < 1.05) return mix(entry(base, mid, v, aa, style), avg, fade);
  if (v < 0.46 && p != 2 && p != 5) return mix(footing(base, u, v, seed, aa), avg, fade);
  float y = fv - sill;
  float edge = min(u, len - u);
  float top = H - v;
  vec3 col = base * (0.72 + 0.28 * smoothstep(0.0, 1.6, v));
  if (p == 2) col *= 1.0 - 0.17 * fBox(mod(v, 0.24) - 0.12, 0.017, aa);
  if (p == 4 || p == 5) col *= 1.0 - 0.11 * fBox(mod(v, 0.62) - 0.31, 0.019, aa);
  if (p != 5) {
    // Floor ledges catch the light on top and shade the plaster underneath.
    float ledge = classic ? 0.21 : 0.135;
    if (p == 9) {
      // Horizontal spandrels and thin vertical aluminium fins.
      float band = fBand(fv, 0.07, sill - 0.12, aa);
      col *= 1.0 - (0.19 + 0.42 * style) * band;
      col *= 1.0 - 0.32 * fBox(x - bay * 0.5 + 0.085, 0.045, aa);
    }
    if (p == 10) {
      float fascia = fBand(fv, 0.04, 0.34, aa);
      col = mix(col, style < 0.5 ? vec3(0.24,0.31,0.3) : base * 0.68, fascia);
    }
    col *= 1.0 + 0.16 * fBand(fv, 0.0, ledge, aa) - 0.19 * fBand(fv, fh-0.13, fh, aa);
    col *= 1.0 + 0.18 * fBand(top, 0.025, 0.21, aa) - 0.29 * fBand(top, 0.21, 0.38, aa);
    if (classic || p == 2) col *= 1.0 + 0.15 * fBox(edge - 0.16, 0.135, aa);
    if (classic && top < 0.61) col *= 1.0 - 0.22 * fBand(top, 0.45, 0.57, aa);
    if (p == 6 && edge < 0.43) {
      float block = fBox(mod(vv, 0.48) - 0.24, 0.22, aa);
      col *= 0.79 + block * 0.33;
    }
  }
  if ((entrance && fi == 0.0 && abs(mid) < bay * 0.5) || n < 1.0 || vv < 0.0 || fi * fh + sill + wh > H - gh - 0.12 || x > w + 0.27 + aa)
    return mix(col, avg, fade);

  // Signed distance to the opening. Arch, reveal and outer moulding share the same outline.
  float d = max(x - w, max(-y, y - wh));
  if ((p == 4 || p == 5 || (p == 6 && (fi == 0.0 || style > 0.68))) && y > wh - w)
    d = length(vec2(x, y - wh + w)) - w;
  vec3 trim = p == 2 ? vec3(0.81,0.75,0.61) : base * 1.12 + 0.035;
  if (p == 9) trim = mix(vec3(0.12,0.14,0.14), vec3(0.52,0.54,0.53), style);
  col = mix(col, trim, 1.0 - smoothstep(0.125-aa, 0.125+aa, d));
  col *= 1.0 - 0.44 * fBox(d - 0.022, 0.041, aa);
  float ledge = fBox(x, w + 0.21, aa);
  col *= 1.0 - 0.3 * ledge * fBand(y, -0.25, -0.12, aa);
  col = mix(col, trim * 1.05, ledge * fBand(y, -0.14, -0.042, aa));
  if (p == 6 || (p == 11 && style > 0.5)) {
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
    float mullion = fBox(wide ? x - w * 0.34 : x, 0.031, aa);
    float reveal = min(-d, wh - y);
    float shade = 1.0 - smoothstep(0.0, classic ? 0.22 : 0.14, reveal);
    vec3 pane = glass;
    if ((p <= 3 || p == 6 || p >= 9) && h > 0.29) {
      float offset = u - (bi + 0.5) * bay;
      float fold = abs(fract(offset * 6.0) - 0.5);
      float opening = w * (1.24 - h) + y * (0.08 - 0.16 * style);
      float curtain = smoothstep(opening - aa, opening + aa, abs(offset + (style - 0.5) * 0.28));
      float blind = smoothstep(wh * (1.39 - h) - aa, wh * (1.39 - h) + aa, y);
      vec3 cloth = mix(vec3(0.34,0.37,0.34), vec3(0.7,0.57,0.4), style);
      float fabric = p == 9 ? blind : max(curtain * 0.82, blind * 0.86);
      pane = mix(pane, cloth * (0.85 + 0.35 * fold), fabric);
    }
    // The dark inside edge and sunlit jamb sit behind the outer frame.
    pane = mix(pane, wide && style < 0.54 ? vec3(0.066,0.077,0.076) : trim * 0.72, max(crossbar, mullion));
    pane += vec3(0.13,0.14,0.14) * fBand(-d, 0.052, 0.097, aa);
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
      .replace("#include <common>", "#include <common>\nattribute vec4 aWall;\nattribute vec4 aPat;\nvarying vec4 vWall;\nflat varying vec4 vPat;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWall = aWall;\nvPat = aPat;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\n" + DECL)
      .replace("void main() {", "void main() {\n  float fPx = max(length(fwidth(vWall.xy)), 1e-4);")
      .replace("#include <color_fragment>", "#include <color_fragment>\n  diffuseColor.rgb = facade(diffuseColor.rgb, fPx) * overhang(fPx);");
  };
  m.customProgramCacheKey = () => "facade-v7";
  return m;
}
