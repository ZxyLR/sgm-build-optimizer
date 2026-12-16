(function () {
/**
 * <relight-card> — Zero-Dependency Single-File WebGL G-Buffer 3D Parallax & Holographic Relighting Web Component
 *
 * Based on banana-relight-card, Copyright (c) 2026 BlacksoilShi (Potebo), MIT.
 * See ../docs/licenses/banana-relight-card-MIT.txt.
 *
 * Consumes a single 2x2 G-Buffer image:
 *   Top-Left     (Q1): RGB Albedo
 *   Top-Right    (Q2): Depth in red; material-map: green foil coverage, blue roughness.
 *   Bottom-Left  (Q3): OpenGL Tangent-Space 3D Normal Map
 *   Bottom-Right (Q4): Subject / Foil Mask; green mounting heights, blue ink guard.
 *
 * Features:
 *   - Parallax Occlusion Mapping (POM) with bounded raymarch and an edge anti-tear guard
 *   - Glare-free sRGB-preserving sculptural relighting + short penumbra relief self-shadowing
 *   - Black-ink overprint protection, highlight roll-off shoulder, and bevel-gated chroma-tinted GGX specular
 *   - Tactile SAR fingerprint / guilloché micro-etch grooves (`etch`) + Spot-UV crystal dispersion
 *   - 5 collector Holographic Foil finishes (`prism`, `cosmos` w/ vintage orbs, `gold`, `pbr`, `etch` SAR texture)
 *   - Interactive 2.38x Optical Jeweler's Loupe (`loupe` or Hold Alt) & Live 2D|3D Split Compare (`debug-mode="compare"`)
 *   - Full 360° drag-to-orbit rotation, contour-matched metal core, and 4 embossed collector card backs
 *   - Idle sleep + offscreen/tab-hidden pause + backface WebGL skip + WebGL context-loss recovery
 *
 * Zero external dependencies. Drop into any HTML page via <script type="module" src="relight-card.js"></script>.
 */

const DEFAULT_LIGHT_X = 0.93;
const DEFAULT_LIGHT_Y = 0.96;
const DEFAULT_LIGHT_Z = 1.40;

const VERT_SRC = `#version 100
attribute vec2 aPos;
#ifdef RELIGHT_LOW_FRAGMENT_PRECISION
varying mediump vec2 vUv;
#else
varying highp vec2 vUv;
#endif
uniform vec2 uCapturePose;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
  // Interactive rotation belongs to the DOM slab. During capture rotate the
  // actual front quad in perspective, with a fixed 3:4 projection.
  if (dot(uCapturePose,uCapturePose) > 0.0) {
    vec2 c = cos(uCapturePose), s = sin(uCapturePose);
    float z = -0.75 * aPos.x * s.x;
    vec2 screen = vec2(aPos.x*c.x,aPos.y*c.y-z*s.y);
    gl_Position = vec4(screen,0.0,1.0-(z*c.y+aPos.y*s.y)*0.21);
  }
}
`;

// Zero-dependency WebGL 1.0 Fragment Shader: POM + Sculptural Relight + SAR Micro-Etch + Optical Loupe
const FRAG_SRC = `#version 100
#ifndef RELIGHT_LOW_FRAGMENT_PRECISION
precision highp float;
varying highp vec2 vUv;
#else
precision mediump float;
varying mediump vec2 vUv;
#endif

uniform sampler2D uTex;
uniform vec2  uTexSize;       // Full 2x2 texture size in pixels
uniform vec2  uTilt;          // Normalized tangent view tilt (-1.48..1.48)
uniform vec3  uLightPos;      // Dynamic spotlight position in card tangent space
uniform vec3  uLightColor;    // Key spotlight RGB tint
uniform vec3  uRimColor;      // Secondary rim light RGB tint
uniform float uDepth;         // POM depth amplitude (0.0 .. 0.14, default 0.068)
uniform float uNormalScale;   // Normal relief strength (0.0 .. 2.2, default 1.28)
uniform float uLightPower;    // Spotlight intensity (0.0 .. 2.4, default 1.08)
uniform float uAmbient;       // Base ambient fill (0.15 .. 1.0, default 0.42)
uniform float uMetallic;      // Armor/bevel specular boost (0.0 .. 1.5, default 0.80)
uniform float uShadowStr;     // Heightfield self-shadow strength (0.0 .. 1.0, default 0.58)
uniform float uFoil;          // Holographic foil intensity (0.0 .. 1.5, default 0.72)
uniform int   uFoilMode;      // 0: Prism, 1: Cosmos, 2: Gilded Gold, 3: Pure PBR, 4: SAR Textured Etch
uniform float uEtch;          // Tactile SAR micro-etched ridge intensity (0.0 .. 1.2, default 0.52)
uniform float uReveal;        // 0.0 = dead flat 2D card, 1.0 = full 3D relit holo card
uniform float uWavePos;       // Awakening light sweep progress (-0.4 .. 1.5)
uniform float uTime;          // Elapsed seconds for starlight shimmer.
uniform int   uDebugMode;     // 0: Final, 1: Albedo, 2: Depth, 3: Normal, 4: Mask, 5: 2x2 Quad, 6: Clay, 7: 2D|3D Compare
uniform int   uRenderStyle;   // 0: Collector TCG (default), 1: Fine-Art Matte Portrait
uniform float uSplitPos;      // Live 2D|3D split X coordinate (0.08 .. 0.92) when uDebugMode == 7
uniform vec3  uLoupe;         // (uvX, uvY, openProgress 0..1) for 2.38x Optical Jeweler's Loupe
uniform int uProtectedDetail; // SGM Q4 green/blue detail masks; external grayscale sheets opt out.
uniform int uTransparentFront; // Q1 alpha is an opt-in die-cut silhouette.
uniform int uMaterialMap;    // SGM Q2 green foil coverage and blue roughness; depth stays in red.
#ifdef RELIGHT_LAYER_DIAGNOSTIC
uniform sampler2D uLayerAtlas;// 3x2 True Separated RGBA Layer Atlas (Bg, Top, Port / Bot, Badges, Text)
uniform vec2  uAtlasSize;     // Full layer atlas size in pixels
uniform vec2  uAtlasGrid;     // Grid cells (3,2) for 6-layer, (4,3) for 11-plane Atomic Diamond
uniform int   uUseLayers;     // 2 = 11-Plane Atomic Diamond, 1 = 6-Layer, 0 = 2x2 G-Buffer POM
uniform int   uPopOver;       // 1 = Pop-out character floats above TopFrame, 0 = Framed inside window
uniform float uLayerSpread;   // 3D shadowbox layer separation multiplier (0.0 .. 2.5, default 1.15)
#endif

// Half-texel guarded 2x2 quadrant sampler (prevents cross-quadrant bilinear bleeding)
vec2 qUv(vec2 uv, vec2 q) {
  vec2 pad = 2.0 / max(uTexSize * 0.5, vec2(64.0));
  vec2 c = clamp(uv, pad, 1.0 - pad);
  return (q + c) * 0.5;
}

vec4 sampleAlbedoTexel(vec2 uv) { return texture2D(uTex, qUv(uv, vec2(0.0, 1.0))); }
vec3 unpackAlbedo(vec4 rgba) {
  // The opted-in texture is uploaded premultiplied so scaling does not
  // interpolate black from the transparent border into the colored ink.
  return uTransparentFront == 1 ? rgba.rgb / max(rgba.a, 1.0 / 255.0) : rgba.rgb;
}
vec3 sampleAlbedo(vec2 uv) { return unpackAlbedo(sampleAlbedoTexel(uv)); }
vec4 facePixel(vec3 color, float coverage) {
  return vec4(clamp(color, 0.0, 1.0) * coverage, coverage);
}
float sampleDepth(vec2 uv)    { return texture2D(uTex, qUv(uv, vec2(1.0, 1.0))).r; }
vec3 sampleNormalRaw(vec2 uv) { return texture2D(uTex, qUv(uv, vec2(0.0, 0.0))).rgb; }
float sampleMask(vec2 uv)     { return texture2D(uTex, qUv(uv, vec2(1.0, 0.0))).r; }
vec2 mountAndInk(vec2 uv)     { return texture2D(uTex, qUv(uv, vec2(1.0, 0.0))).gb; }
float mountingHeight(vec2 uv) {
  // Interpolating between the top plane and empty space would create
  // a false middle plane. Snap just the ID lookup, never the printed art.
  vec2 size = 0.5 * uTexSize;
  return mountAndInk((floor(uv * size) + 0.5) / size).x;
}

// Project rigid fittings front to back. Their type and print travel together.
// A newly exposed edge is the side of a fitting, never a second copy of its ink.
vec2 projectMount(vec2 uv, vec2 ray, out float wall) {
  wall = 0.0;
  vec2 high = uv + ray;
  if (mountingHeight(high) > 0.84) return high;
  vec2 middle = uv + ray * 0.70;
  float m = mountingHeight(middle);
  if (m > 0.84) { wall = 1.0; return middle; }
  if (m > 0.52) return middle;
  vec2 low = uv + ray * 0.35;
  float l = mountingHeight(low);
  if (l > 0.52) { wall = 1.0; return low; }
  if (l > 0.17) return low;
  wall = step(0.17, mountingHeight(uv));
  return uv;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec3 holoSpectrum(float t) {
  return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
}

#if !defined(RELIGHT_BANANA_PBR) && !defined(RELIGHT_LAYER_DIAGNOSTIC)
#ifndef RELIGHT_STABLE_PRINT
// Resolve the first surface along an orthographic tilt ray. Perspective belongs
// to lighting and the outer card transform, not to the print at neutral tilt.
vec2 parallaxOcclusion(vec2 uv, vec2 tilt, float depthScale, float anchor) {
  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  vec2 ray = tilt * (depthScale * 0.84) * smoothstep(0.0, 0.07, edgeDist);
  // Soft-limit large rotations on the single sheet: no hidden texels to reveal.
  float rayLimit = uProtectedDetail == 1 ? 0.036 : 0.052;
  ray *= (1.0 - anchor) * inversesqrt(1.0 + dot(ray, ray) / (rayLimit * rayLimit));
  if (dot(ray, ray) < 1e-10) return uv;

  // Fixed loop bounds for WebGL 1; refine the bracket instead of snapping to
  // the same fraction of each step as a tilt crosses a height boundary.
  const float plane = 0.45;
  const float stride = 1.0 / 12.0;
  float low = 0.0;
  float found = 0.0;
  for (int i = 1; i <= 12; i++) {
    float h = 1.0 - float(i) * stride;
    float hit = step(h, sampleDepth(uv + ray * (h - plane))) * (1.0 - found);
    low = mix(low, h, hit);
    found += hit;
  }
  float high = low + stride;
  for (int i = 0; i < 3; i++) {
    float h = 0.5 * (low + high);
    float hit = step(h, sampleDepth(uv + ray * (h - plane)));
    low = mix(low, h, hit);
    high = mix(h, high, hit);
  }
  vec2 displaced = uv + ray * (0.5 * (low + high) - plane);
  if (uProtectedDetail == 1) {
    // Guard the source as well as the destination to avoid ghosting the print
    // into adjacent unprotected portrait or background pixels.
    float src = texture2D(uTex, qUv(displaced, vec2(1.0, 0.0))).g;
    float mid = texture2D(uTex, qUv(mix(uv, displaced, 0.5), vec2(1.0, 0.0))).g;
    displaced = mix(displaced, uv, smoothstep(0.0, 0.15, max(src, mid)));
  }
  return displaced;
}

#endif

// 100% Branchless 6-step Penumbra Relief Self-Shadow toward dynamic key spotlight
float reliefShadow(vec2 uv, float startDepth, vec3 L, float depthScale) {
  vec2 rayDir = L.xy / max(L.z, 0.50);
  vec2 stepUv = rayDir * vec2(uTexSize.y / uTexSize.x, 1.0) * min(depthScale, 0.075) * 0.085;
  float occ = 0.0;
  float wSum = 0.0;
  for (int i = 1; i <= 6; i++) {
    float fi = float(i);
    float t = fi / 6.0;
    float sH = sampleDepth(clamp(uv + stepUv * fi, 0.002, 0.998));
    float rayH = startDepth + t * 0.34;
    float w = 1.0 - t * 0.68;
    occ += smoothstep(0.012, 0.20, sH - rayH) * w;
    wSum += w;
  }
  float softOcc = clamp((occ / max(wSum, 0.001)) * 1.48, 0.0, 1.0);
  return clamp(1.0 - softOcc * uShadowStr, 0.32, 1.0);
}
#endif

#ifdef RELIGHT_LAYER_DIAGNOSTIC
// Half-texel guarded multi-grid Layer Atlas sampler (3x2 or 4x3 Atomic Diamond -> ZERO edge smear)
vec4 sampleLayerCell(vec2 uv, vec2 cell) {
  float inside = step(0.002, uv.x) * step(uv.x, 0.998) * step(0.002, uv.y) * step(uv.y, 0.998);
  vec2 grid = max(uAtlasGrid, vec2(1.0));
  vec2 pad = vec2(2.0 / max(uAtlasSize.x / grid.x, 64.0), 2.0 / max(uAtlasSize.y / grid.y, 64.0));
  vec2 c = clamp(uv, pad, 1.0 - pad);
  vec2 aUv = (cell + c) / grid;
  return texture2D(uLayerAtlas, aUv) * inside;
}

vec3 computeLayerNormal(vec2 uv, vec2 cell, float edgeStr, float lumaStr, float domeStr) {
  vec2 grid = max(uAtlasGrid, vec2(1.0));
  vec2 texel = vec2(1.0 / max(uAtlasSize.x / grid.x, 64.0), 1.0 / max(uAtlasSize.y / grid.y, 64.0));
  vec2 p1 = texel * 1.5;
  vec4 sL = sampleLayerCell(uv - vec2(p1.x, 0.0), cell);
  vec4 sR = sampleLayerCell(uv + vec2(p1.x, 0.0), cell);
  vec4 sD = sampleLayerCell(uv - vec2(0.0, p1.y), cell);
  vec4 sU = sampleLayerCell(uv + vec2(0.0, p1.y), cell);
  float lL = dot(sL.rgb, vec3(0.299, 0.587, 0.114));
  float lR = dot(sR.rgb, vec3(0.299, 0.587, 0.114));
  float lD = dot(sD.rgb, vec3(0.299, 0.587, 0.114));
  float lU = dot(sU.rgb, vec3(0.299, 0.587, 0.114));
  float gx = (sR.a - sL.a) * edgeStr + (lR - lL) * lumaStr;
  float gy = (sU.a - sD.a) * edgeStr + (lU - lD) * lumaStr;

  // Multi-radius volumetric pillow dome gradient (gives true 3D roundness across entire body/frame, not just 1px edges!)
  if (domeStr > 0.01) {
    vec2 p2 = texel * 9.0;
    vec2 p3 = texel * 20.0;
    float gx2 = sampleLayerCell(uv + vec2(p2.x, 0.0), cell).a - sampleLayerCell(uv - vec2(p2.x, 0.0), cell).a;
    float gy2 = sampleLayerCell(uv + vec2(0.0, p2.y), cell).a - sampleLayerCell(uv - vec2(0.0, p2.y), cell).a;
    float gx3 = sampleLayerCell(uv + vec2(p3.x, 0.0), cell).a - sampleLayerCell(uv - vec2(p3.x, 0.0), cell).a;
    float gy3 = sampleLayerCell(uv + vec2(0.0, p3.y), cell).a - sampleLayerCell(uv - vec2(0.0, p3.y), cell).a;
    gx += (gx2 * 0.65 + gx3 * 0.55) * domeStr;
    gy += (gy2 * 0.65 + gy3 * 0.55) * domeStr;
  }
  return normalize(vec3(-gx * uNormalScale, -gy * uNormalScale, 1.0));
}

float castLayerShadow(vec2 uvLower, vec2 cellUpper, vec2 shOff) {
  float a1 = sampleLayerCell(uvLower + shOff * 0.55, cellUpper).a;
  float a2 = sampleLayerCell(uvLower + shOff, cellUpper).a;
  float a3 = sampleLayerCell(uvLower + shOff * 1.45, cellUpper).a;
  float occ = clamp(a1 * 0.34 + a2 * 0.44 + a3 * 0.22, 0.0, 1.0);
  return 1.0 - occ * uShadowStr * 0.68;
}

#endif

// Cook-Torrance GGX Microfacet Specular BRDF
float ggxSpecular(vec3 N, vec3 V, vec3 L, float roughness) {
  vec3 H = normalize(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  float NdotL = max(dot(N, L), 0.001);
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * denom * denom + 1e-5);
  float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
  float Gv = NdotV / (NdotV * (1.0 - k) + k);
  float Gl = NdotL / (NdotL * (1.0 - k) + k);
  return (D * Gv * Gl) / (4.0 * NdotV * NdotL + 0.001);
}

#ifndef RELIGHT_BANANA_PBR
// Multi-layer Cosmos Starlight Glitter (aspect-corrected 4-point flares)
float cosmosSparkle(vec2 uv, vec2 tilt, float mask, float aspect) {
  float stars = 0.0;
  vec2 aspUv = vec2(uv.x * aspect, uv.y);
  vec2 aspTilt = vec2(tilt.x * aspect, tilt.y);
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    vec2 grid = (aspUv + aspTilt * (0.045 + fl * 0.035)) * (36.0 + fl * 28.0);
    vec2 id = floor(grid);
    vec2 f = fract(grid) - 0.5;
    float rnd = hash21(id + fl * 17.3);
    vec2 off = vec2(hash21(id * 1.7 + 3.1), hash21(id * 2.3 + 9.7)) - 0.5;
    vec2 p = f - off * 0.55;
    float d = length(p);
    float crossFlare = exp(-abs(p.x) * 30.0) * exp(-abs(p.y) * 6.0)
                     + exp(-abs(p.y) * 30.0) * exp(-abs(p.x) * 6.0);
    float core = 1.0 - smoothstep(0.0, 0.15, d);
    float twinkle = pow(max(0.5 + 0.5 * sin(rnd * 25.0 + tilt.x * 11.0 - tilt.y * 9.0), 1e-4), 5.0);
    stars += step(0.74, rnd) * (core + crossFlare * 0.62) * twinkle;
  }
  return stars * mix(1.0, 0.32, mask);
}

// Vintage Collector Cosmos Holo Bokeh Discs (classic circular foil orbs in background plane)
float cosmosOrbs(vec2 uv, vec2 tilt, float mask, float aspect) {
  vec2 aspUv = vec2(uv.x * aspect, uv.y);
  vec2 grid = (aspUv + vec2(tilt.x * aspect, tilt.y) * 0.062) * 14.5;
  vec2 id = floor(grid);
  vec2 f = fract(grid) - 0.5;
  float rnd = hash21(id + 41.7);
  vec2 off = (vec2(hash21(id * 2.1 + 1.3), hash21(id * 1.4 + 8.9)) - 0.5) * 0.40;
  float rad = 0.14 + 0.16 * hash21(id + 9.2);
  float d = length(f - off);
  float disc = 1.0 - smoothstep(rad - 0.035, rad, d);
  float catchAng = pow(max(0.5 + 0.5 * sin(rnd * 19.0 + tilt.x * 9.5 - tilt.y * 8.0), 1e-4), 3.2);
  return step(0.58, rnd) * disc * catchAng * (1.0 - mask * 0.80);
}

#endif

// Tactile Japanese SAR Topographic Silk Relief Grain (Moiré-free Nyquist-safe contour shimmer; fine grooves under 2.4x Loupe)
float sarMicroEtch(vec2 uv, float depth, vec2 nXY, float mask, float aspect, float inLens, vec2 tilt) {
  vec2 eUv = vec2(uv.x * aspect, uv.y);
  float tiltFade = 1.0 - 0.62 * clamp(length(tilt) * 0.48, 0.0, 1.0);
  float flow1 = eUv.x * 0.78 + eUv.y * 0.56 + 0.055 * sin(eUv.y * 8.5 + eUv.x * 5.0) + depth * 0.52 + dot(nXY, vec2(0.08, -0.07));
  float flow2 = eUv.x * 0.52 - eUv.y * 0.82 + 0.045 * cos(eUv.x * 7.5 - eUv.y * 6.0) - depth * 0.38;
  float silk = (0.5 + 0.5 * sin(flow1 * 116.0)) * 0.65 + (0.5 + 0.5 * sin(flow2 * 102.0)) * 0.35;
  float fineGroove = 0.5 + 0.5 * sin(flow1 * 260.0 + dot(nXY, vec2(4.0, -3.5)));
  float pattern = mix(silk * tiltFade, mix(silk, fineGroove, 0.65), inLens);
  float reliefWeight = mix(0.24, 1.0, smoothstep(0.08, 0.52, length(nXY)));
  return pattern * reliefWeight;
}

#ifdef RELIGHT_BANANA_PBR
#ifndef RELIGHT_STABLE_PRINT
float samplePortraitDepth(vec2 uv) {
  if (uProtectedDetail == 1 && mountAndInk(uv).x > 0.15) return 0.08;
  return sampleDepth(uv);
}

// Parallax Occlusion Mapping (centered depth pivot + 16 linear steps + 4 binary refinement steps)
vec2 bananaParallaxOcclusion(vec2 uv, vec3 viewDir, float depthAmp) {
  float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float borderGuard = smoothstep(0.0, 0.048, edgeDist);
  float amp = depthAmp * borderGuard;
  if (amp < 0.0005) return uv;

  vec2 maxShift = uProtectedDetail == 1
    ? (viewDir.xy / max(viewDir.z, 0.72)) * min(amp, 0.048)
    : (viewDir.xy / max(viewDir.z, 0.52)) * amp;
  // Center pivot at mid-depth (0.45): foreground pops OUT, background sinks DEEP
  vec2 startUv = uv + maxShift * 0.55;
  vec2 endUv   = uv - maxShift * 0.45;
  vec2 deltaUv = (endUv - startUv) / 16.0;

  float curLayer = 1.0;
  float layerStep = 1.0 / 16.0;
  vec2 curUv = startUv;

  for (int i = 0; i < 16; i++) {
    curUv += deltaUv;
    curLayer -= layerStep;
    if (curLayer <= samplePortraitDepth(curUv)) break;
  }

  // 4-step binary search refinement for razor-sharp, stair-step-free silhouettes
  vec2 loUv = curUv - deltaUv;
  vec2 hiUv = curUv;
  float loL = curLayer + layerStep;
  float hiL = curLayer;
  for (int j = 0; j < 4; j++) {
    vec2 midUv = 0.5 * (loUv + hiUv);
    float midL = 0.5 * (loL + hiL);
    float midH = samplePortraitDepth(midUv);
    if (midL > midH) { loUv = midUv; loL = midL; }
    else             { hiUv = midUv; hiL = midL; }
  }

  vec2 finalUv = 0.5 * (loUv + hiUv);
  return clamp(finalUv, vec2(0.002), vec2(0.998));
}

#endif

// Fast 6-step heightfield soft relief shadow toward dynamic key light
float bananaReliefShadow(vec2 uv, float baseH, vec3 lightDir, float depthAmp) {
  if (uShadowStr <= 0.001 || depthAmp <= 0.001) return 1.0;
  vec2 stepUv = (lightDir.xy / max(lightDir.z, 0.35)) * depthAmp * (0.14 * 8.0 / 6.0);
  float occ = 0.0;
  for (int i = 1; i <= 6; i++) {
    float fi = float(i);
    vec2 sUv = uv + stepUv * fi;
    float sH = sampleDepth(sUv);
    float rayH = baseH + lightDir.z * (fi * 0.072);
    float diff = sH - rayH;
    if (diff > 0.0) {
      occ = max(occ, diff * (1.0 - fi / 7.5) * 4.8);
    }
  }
  return clamp(1.0 - occ * uShadowStr, 0.28, 1.0);
}

// Multi-layer Cosmos Starlight Glitter (shifts at separate parallax planes)
float bananaCosmosSparkle(vec2 uv, vec2 tilt, float mask) {
  float stars = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    vec2 grid = (uv + tilt * (0.045 + fl * 0.035)) * (34.0 + fl * 26.0);
    vec2 id = floor(grid);
    vec2 f = fract(grid) - 0.5;
    float rnd = hash21(id + fl * 17.3);
    vec2 off = vec2(hash21(id * 1.7 + 3.1), hash21(id * 2.3 + 9.7)) - 0.5;
    vec2 p = f - off * 0.55;
    float d = length(p);
    float crossFlare = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 5.5)
                     + exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 5.5);
    float core = 1.0 - smoothstep(0.0, 0.16, d);
    float twinkle = pow(max(0.5 + 0.5 * sin(rnd * 25.0 + tilt.x * 11.0 - tilt.y * 9.0 + uTime * 1.4), 1e-4), 5.0);
    stars += step(0.72, rnd) * (core + crossFlare * 0.65) * twinkle;
  }
  return stars * mix(1.0, 0.48, mask);
}
#endif

#ifndef RELIGHT_LAYER_DIAGNOSTIC
vec3 finishPreview(vec3 flat2D, vec3 shadedColor, float rev, float printWeight,
                   float quadAspect, float lensOpen, float rLens, float lensR, vec2 dLensVec) {
  float diagCoord = vUv.x * 0.55 + (1.0 - vUv.y) * 0.45;
  float waveEdge = smoothstep(uWavePos - 0.14, uWavePos + 0.02, diagCoord);
  float localReveal = (uWavePos > -0.35 && uWavePos < 1.45) ? (1.0 - waveEdge) * rev : rev;
  float scanDist = (diagCoord - uWavePos) * 26.0;
  float scanGlow = (uWavePos > -0.35 && uWavePos < 1.45)
    ? exp(-scanDist * scanDist) * rev
    : 0.0;

  vec3 finalColor = mix(flat2D, shadedColor, localReveal);
  vec3 scanColor = mix(vec3(0.45, 0.92, 1.0), vec3(1.0, 0.88, 0.55), 0.45);
#ifdef RELIGHT_BANANA_PBR
  finalColor += scanColor * scanGlow * 0.95;
#else
  finalColor += scanColor * scanGlow * 0.58 * (1.0 - finalColor) * (1.0 - printWeight);
#endif

  // Live 2D | 3D Split-Screen Compare Mode (uDebugMode == 7)
  if (uDebugMode == 7) {
    float splitSide = smoothstep(uSplitPos - 0.0018, uSplitPos + 0.0018, vUv.x);
    finalColor = mix(flat2D, shadedColor, splitSide);
    float lineGlow = exp(-abs(vUv.x - uSplitPos) * 260.0);
    float lineCore = 1.0 - smoothstep(0.0005, 0.0022, abs(vUv.x - uSplitPos));
    vec2 knobD = vec2((vUv.x - uSplitPos) * quadAspect, vUv.y - 0.5);
    float diamond = 1.0 - smoothstep(0.017, 0.021, abs(knobD.x) + abs(knobD.y));
    float diamondIn = 1.0 - smoothstep(0.008, 0.011, abs(knobD.x) + abs(knobD.y));
    finalColor += mix(vec3(0.45, 0.88, 1.0), vec3(1.0, 0.88, 0.58), 0.5) * lineGlow * 0.38;
    finalColor = mix(finalColor, vec3(1.0, 0.96, 0.86), clamp(max(lineCore, diamond - diamondIn * 0.78), 0.0, 1.0));
  }

  // Optical Jeweler's Loupe Bezel, Glass Reflection Arc & Exterior Drop Shadow
  if (lensOpen > 0.005) {
    if (rLens >= lensR) {
      float extShadow = smoothstep(lensR, lensR + 0.024, rLens);
      finalColor *= mix(0.68, 1.0, extShadow);
    } else {
      float glassArc = smoothstep(0.76, 0.98, rLens / max(lensR, 0.001))
                     * clamp(dot(normalize(dLensVec + vec2(1e-5)), vec2(-0.65, 0.76)), 0.0, 1.0);
      finalColor += vec3(0.86, 0.94, 1.0) * glassArc * 0.14;
    }
    float ringDist = abs(rLens - lensR);
    float outerBezel = 1.0 - smoothstep(0.0012, 0.0045, ringDist);
    float innerLine  = 1.0 - smoothstep(0.0004, 0.0022, abs(rLens - (lensR - 0.0055)));
    float bezelAng   = 0.5 + 0.5 * cos(atan(dLensVec.y, dLensVec.x) * 2.0 - 1.1 + uTilt.x * 2.0);
    vec3 bezelCol    = mix(vec3(0.48, 0.86, 1.0), vec3(1.0, 0.88, 0.56), bezelAng);
    finalColor = mix(finalColor, bezelCol, outerBezel * 0.92);
    finalColor += vec3(1.0, 0.97, 0.88) * innerLine * 0.32;
  }
  return finalColor;
}
#endif

void main() {
  if (uDebugMode == 5) {
    vec3 col = texture2D(uTex, vUv).rgb;
    float gx = 1.0 - smoothstep(0.0, 0.003, abs(vUv.x - 0.5));
    float gy = 1.0 - smoothstep(0.0, 0.003, abs(vUv.y - 0.5));
    col = mix(col, vec3(0.45, 0.85, 1.0), max(gx, gy) * 0.85);
    gl_FragColor = vec4(col, 1.0);
    return;
  }

  float rev = clamp(uReveal, 0.0, 1.0);
  float quadAspect = uTexSize.x / max(uTexSize.y, 1.0);

  // Optional 2.38x Optical Jeweler's Loupe UV remapping (magnifies real texels + procedural micro-etch)
  vec2 baseUv = vUv;
  float lensOpen = clamp(uLoupe.z, 0.0, 1.0);
  float lensR = 0.205 * lensOpen;
  vec2 dLensVec = vec2((vUv.x - uLoupe.x) * quadAspect, vUv.y - uLoupe.y);
  float rLens = length(dLensVec);
  float inLens = 0.0;
  if (lensOpen > 0.005 && rLens < lensR) {
    inLens = 1.0;
    float rNorm = rLens / max(lensR, 0.001);
    float magInv = mix(0.41, 0.465, rNorm * rNorm);
    baseUv = clamp(uLoupe.xy + (vUv - uLoupe.xy) * magInv, vec2(0.006), vec2(0.994));
  }

  // Clip the physical face in its own space, not in parallax or loupe UVs.
  // A moving light can change the ink without changing the card's outline.
  vec4 outline = sampleAlbedoTexel(vUv);
  float coverage = uTransparentFront == 1 ? outline.a : 1.0;
  // Technical maps and exploded layers are inspection views, not card faces.
  if (coverage <= 0.0 && (uDebugMode == 1
#ifndef RELIGHT_LAYER_DIAGNOSTIC
      || uDebugMode == 0 || uDebugMode == 7
#endif
      )) { gl_FragColor = vec4(0.0); return; }
  if (uTransparentFront == 1 && inLens > 0.5 && coverage > 0.0 &&
      sampleAlbedoTexel(baseUv).a < 0.7) baseUv = vUv;

  // Off-axis perspective view vector locked to physical 3D rotation
  vec2 centered = baseUv - 0.5;
  vec3 camPos = vec3(-uTilt.x * 1.05, uTilt.y * 1.05, 1.25);
  vec3 V = normalize(camPos - vec3(centered.x * 0.42 * quadAspect, centered.y * 0.42, 0.0));

  if (uDebugMode == 1) {
    vec3 dbgCol = sampleAlbedo(baseUv);
    if (lensOpen > 0.005) {
      float bRing = 1.0 - smoothstep(0.0012, 0.0045, abs(rLens - lensR));
      dbgCol = mix(dbgCol, vec3(0.75, 0.90, 1.0), bRing * 0.9);
    }
    gl_FragColor = facePixel(dbgCol, coverage);
    return;
  }
  if (uDebugMode == 2) {
    float d = sampleDepth(baseUv);
    vec3 heat = mix(vec3(0.05, 0.08, 0.22), vec3(0.18, 0.78, 0.98), smoothstep(0.0, 0.65, d));
    heat = mix(heat, vec3(1.0, 0.96, 0.82), smoothstep(0.65, 1.0, d));
    gl_FragColor = vec4(mix(vec3(d), heat, 0.35), 1.0);
    return;
  }
  if (uDebugMode == 3) { gl_FragColor = vec4(sampleNormalRaw(baseUv), 1.0); return; }
  if (uDebugMode == 4) { gl_FragColor = vec4(vec3(sampleMask(baseUv)), 1.0); return; }

#ifdef RELIGHT_LAYER_DIAGNOSTIC
  // === 11-PLANE ATOMIC DIAMOND + 6-LAYER MULTI-PLANE WEBGL HOLOGRAPHIC ENGINE ===
  if (uUseLayers >= 1 && (uDebugMode == 0 || uDebugMode == 6 || uDebugMode == 7)) {
    if (uUseLayers == 2) {
      // === 11-PLANE ATOMIC DIAMOND ENGINE (20 Atomic Parts, 4x3 Atlas, Individual Z & PBR Materials) ===
      float spreadA = clamp(uLayerSpread, 0.0, 2.8);
      float depthAmpA = uDepth * rev * spreadA;
      vec2 pDirA = (V.xy / max(abs(V.z), 0.48)) * depthAmpA * 2.25;
      vec2 pDirPortA = pDirA * vec2(1.0, 0.48);

      // 12 Physical Z-Planes pivoted at the solid card chassis (zChassis = zBotChassis = 0.0)
      float zBgA        = -0.88;
      float zChassisA   =  0.00;
      float zPillarsA   =  0.09;
      float zPortA      = (uPopOver == 1) ? 0.26 : -0.36;
      float zBotChassisA = 0.00;
      float zPlates1A =  0.12;
      float zBezels1A =  0.19;
      float zPlates2A =  0.25;
      float zBezels2A =  0.32;
      float zEmblemsA =  0.39;
      float zTxt1A    =  0.20;
      float zTxt2A    =  0.33;

      vec2 uvBgA        = baseUv - pDirA     * zBgA;
      vec2 uvChassisA   = baseUv - pDirA     * zChassisA;
      vec2 uvPillarsA   = baseUv - pDirA     * zPillarsA;
      vec2 uvPortA      = baseUv - pDirPortA * zPortA;
      vec2 uvBotChassisA = baseUv - pDirA    * zBotChassisA;
      vec2 uvPlates1A = baseUv - pDirA     * zPlates1A;
      vec2 uvBezels1A = baseUv - pDirA     * zBezels1A;
      vec2 uvPlates2A = baseUv - pDirA     * zPlates2A;
      vec2 uvBezels2A = baseUv - pDirA     * zBezels2A;
      vec2 uvEmblemsA = baseUv - pDirA     * zEmblemsA;
      vec2 uvTxt1A    = baseUv - pDirA     * zTxt1A;
      vec2 uvTxt2A    = baseUv - pDirA     * zTxt2A;

      vec2 cBgA      = vec2(0.0, 2.0);
      vec2 cChassisA = vec2(1.0, 2.0);
      vec2 cPillarsA = vec2(2.0, 2.0);
      vec2 cPortA    = vec2(3.0, 2.0);
      vec2 cPlates1A = vec2(0.0, 1.0);
      vec2 cBezels1A = vec2(1.0, 1.0);
      vec2 cPlates2A = vec2(2.0, 1.0);
      vec2 cBezels2A = vec2(3.0, 1.0);
      vec2 cEmblemsA = vec2(0.0, 0.0);
      vec2 cTxt1A       = vec2(1.0, 0.0);
      vec2 cTxt2A       = vec2(2.0, 0.0);
      vec2 cBotChassisA = vec2(3.0, 0.0);

      float winMaskA = smoothstep(0.132, 0.138, uvChassisA.x) * smoothstep(0.865, 0.859, uvChassisA.x)
                     * smoothstep(0.296, 0.303, uvChassisA.y) * smoothstep(0.896, 0.889, uvChassisA.y);

      vec4 sBgA        = sampleLayerCell(uvBgA,        cBgA);        sBgA.a *= winMaskA;
      vec4 sChassisA   = sampleLayerCell(uvChassisA,   cChassisA);
      vec4 sPillarsA   = sampleLayerCell(uvPillarsA,   cPillarsA);
      vec4 sPortA      = sampleLayerCell(uvPortA,      cPortA);      if (uPopOver == 0) sPortA.a *= winMaskA;
      vec4 sBotChassisA = sampleLayerCell(uvBotChassisA, cBotChassisA);
      vec4 sPlates1A = sampleLayerCell(uvPlates1A, cPlates1A);
      vec4 sBezels1A = sampleLayerCell(uvBezels1A, cBezels1A);
      vec4 sPlates2A = sampleLayerCell(uvPlates2A, cPlates2A);
      vec4 sBezels2A = sampleLayerCell(uvBezels2A, cBezels2A);
      vec4 sEmblemsA = sampleLayerCell(uvEmblemsA, cEmblemsA);
      vec4 sTxt1A    = sampleLayerCell(uvTxt1A,    cTxt1A);
      vec4 sTxt2A    = sampleLayerCell(uvTxt2A,    cTxt2A);

      vec3 surfPosA = vec3(centered.x * 2.0 * quadAspect, centered.y * 2.0, 0.0);
      vec3 toLA = uLightPos - surfPosA;
      float distA = length(toLA);
      vec3 LA = toLA / max(distA, 0.001);
      float attenA = 1.0 / (1.0 + 0.20 * distA * distA);
      vec3 HA = normalize(V + LA);
      vec3 rimDirA = normalize(vec3(-uLightPos.x, -uLightPos.y * 0.6, 0.65));

      float tiltMagA = length(uTilt);
      float lightShiftA = length(uLightPos.xy - vec2(0.93, 0.96));
      float wakeA = smoothstep(0.015, 0.44, tiltMagA + lightShiftA * 0.52);
      float isClayA = (uDebugMode == 6) ? 1.0 : 0.0;
      float isFineA = (uRenderStyle == 1) ? 1.0 : 0.0;
      vec2 shVecA = (LA.xy / max(LA.z, 0.44)) * max(depthAmpA, 0.026) * 1.15;

      float slabDistA = length(centered * vec2(quadAspect, 1.0));
      vec3 accA = mix(vec3(0.095, 0.105, 0.145), vec3(0.032, 0.036, 0.055), smoothstep(0.08, 0.72, slabDistA));
      float cardShadowA = clamp(
        sampleLayerCell(uvChassisA + shVecA * 0.50, cChassisA).a +
        sampleLayerCell(uvBotChassisA + shVecA * 0.50, cBotChassisA).a +
        sampleLayerCell(uvPillarsA + shVecA * 0.60, cPillarsA).a +
        sampleLayerCell(uvPortA + shVecA * 0.75, cPortA).a, 0.0, 1.0
      );
      accA *= (1.0 - cardShadowA * 0.55);

      if (sBgA.a > 0.01) {
        vec3 nBgA = computeLayerNormal(uvBgA, cBgA, 0.9, 2.3, 0.0);
        float ndhB = max(dot(nBgA, HA), 0.0);
        float wrapB = clamp((dot(nBgA, LA) + 0.35) / 1.35, 0.0, 1.0);
        vec3 baseBgA = mix(sBgA.rgb, vec3(0.46, 0.50, 0.58), isClayA);
        vec3 colBgA = baseBgA * mix(0.60, 1.08, wrapB) * (0.86 + 0.18 * uLightPower * attenA);
        if (isClayA < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
          float diagB = dot(uvBgA, vec2(0.72, 0.69));
          float phB = diagB * 2.55 + uTilt.x * 2.35 - uTilt.y * 1.85 + dot(nBgA.xy, vec2(0.48, -0.42));
          float beamDist = diagB - 0.50 + uTilt.x * 0.50 - uTilt.y * 0.38;
          float beamW = exp(-beamDist * beamDist * 6.5);
          float beamC = exp(-beamDist * beamDist * 28.0);
          float beam2Dist = dot(uvBgA, vec2(-0.62, 0.78)) - 0.14 - uTilt.x * 0.44 - uTilt.y * 0.40;
          float beam2 = exp(-beam2Dist * beam2Dist * 14.0);
          float etchB = (uEtch > 0.001 || uFoilMode == 4) ? sarMicroEtch(uvBgA, zBgA, nBgA.xy, 0.0, quadAspect, inLens, uTilt) : 0.0;
          vec3 holoA = vec3(0.0);
          if (uFoilMode == 0) {
            holoA = holoSpectrum(phB) * (0.30 + beamW * 0.85 + beamC * 0.95 + beam2 * 0.55)
                  + holoSpectrum(phB + 0.34) * pow(max(ndhB, 1e-4), 7.0) * 0.85;
            holoA *= (0.72 + 0.65 * etchB * uEtch + 0.35 * hash21(floor(uvBgA * 110.0 + uTilt * 2.0)));
          } else if (uFoilMode == 1) {
            float orb1 = cosmosOrbs(uvBgA, uTilt, 0.0, quadAspect);
            float orb2 = cosmosOrbs(uvBgA * 1.18 + vec2(0.31, 0.17), uTilt * 1.35, 0.0, quadAspect);
            float glt = cosmosSparkle(uvBgA, uTilt, 0.0, quadAspect);
            holoA = holoSpectrum(phB * 0.85) * (0.20 + beamW * 0.55)
                  + holoSpectrum(phB + 0.25) * (orb1 * 1.10 + orb2 * 0.85)
                  + mix(vec3(1.0, 0.97, 0.90), holoSpectrum(phB + 0.52), 0.58) * glt * 2.15;
          } else if (uFoilMode == 2) {
            vec3 gCol = mix(vec3(0.96, 0.72, 0.22), vec3(1.0, 0.96, 0.76), pow(max(ndhB, 1e-4), 3.0));
            holoA = gCol * (0.32 + beamW * 0.95 + beamC * 1.05 + beam2 * 0.55) + vec3(1.0, 0.94, 0.78) * pow(max(ndhB, 1e-4), 14.0) * 0.95;
          } else {
            holoA = mix(vec3(0.92, 0.96, 1.0), holoSpectrum(phB), 0.72) * (0.18 + etchB * (0.75 + beamW * 1.25 + beamC * 1.35 + beam2 * 0.85));
          }
          colBgA += holoA * uFoil * mix(0.38, 1.0, wakeA) * mix(1.05, 0.52, isFineA);
        }
        float shPortBg = castLayerShadow(uvBgA, cPortA, shVecA * (zPortA - zBgA) * 1.45);
        float shChasBg = min(
          castLayerShadow(uvBgA, cChassisA, shVecA * (zChassisA - zBgA) * 1.15),
          castLayerShadow(uvBgA, cBotChassisA, shVecA * (zBotChassisA - zBgA) * 1.15)
        );
        float shPilBg  = castLayerShadow(uvBgA, cPillarsA, shVecA * (zPillarsA - zBgA) * 1.15);
        colBgA *= min(shPortBg, min(shChasBg, shPilBg));
        accA = mix(accA, colBgA, sBgA.a);
      }

      if (uPopOver == 0 && sPortA.a > 0.01) {
        vec3 nP = computeLayerNormal(uvPortA, cPortA, 1.8, 1.35, 1.65);
        float wrap = clamp((dot(nP, LA) + 0.32) / 1.32, 0.0, 1.0);
        float fres = pow(max(1.0 - max(dot(nP, V), 0.0), 1e-4), 2.8);
        float rimA = clamp(dot(nP, rimDirA) * 0.5 + 0.5, 0.0, 1.0);
        float pL = dot(sPortA.rgb, vec3(0.299, 0.587, 0.114));
        float pHi = 1.0 - smoothstep(0.80, 0.97, pL) * 0.78;
        vec3 colP = mix(sPortA.rgb, vec3(0.76, 0.79, 0.86), isClayA) * mix(0.68, 1.10, wrap) * (0.88 + 0.16 * uLightPower * attenA);
        colP += uRimColor * fres * (0.28 + 0.72 * rimA) * 0.44 * pHi * (0.45 + 0.55 * uLightPower);
        colP *= min(
          min(castLayerShadow(uvPortA, cChassisA, shVecA * (zChassisA - zPortA) * 1.25),
              castLayerShadow(uvPortA, cBotChassisA, shVecA * (zBotChassisA - zPortA) * 1.25)),
          castLayerShadow(uvPortA, cPillarsA, shVecA * (zPillarsA - zPortA) * 1.25));
        accA = mix(accA, colP, sPortA.a);
      }

      if (sChassisA.a > 0.01) {
        vec3 nC = computeLayerNormal(uvChassisA, cChassisA, 2.4, 1.8, 1.05);
        float ndl = max(dot(nC, LA), 0.0);
        float ndh = max(dot(nC, HA), 0.0);
        float wrap = clamp((dot(nC, LA) + 0.28) / 1.28, 0.0, 1.0);
        float bev = smoothstep(0.08, 0.55, length(nC.xy));
        float cL = dot(sChassisA.rgb, vec3(0.299, 0.587, 0.114));
        float cInk = smoothstep(0.05, 0.22, cL);
        float cHi = 1.0 - smoothstep(0.84, 0.98, cL) * 0.72;
        vec3 baseC = mix(sChassisA.rgb, vec3(0.66, 0.70, 0.77), isClayA);
        vec3 colC = baseC * mix(0.64, 1.12, wrap) * (0.86 + 0.20 * uLightPower * attenA);
        float metC = clamp((0.40 + 0.60 * bev) * uMetallic, 0.0, 1.0);
        float spC = ggxSpecular(nC, V, LA, mix(0.26, 0.09, metC)) * 0.52 + ggxSpecular(nC, V, LA, 0.07) * bev * 0.55;
        colC += min(spC * mix(uLightColor, baseC * 1.35 + vec3(0.12), 0.50) * ndl * attenA * uLightPower * metC, vec3(0.58)) * cInk * cHi;
        if (isClayA < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
          float dC = dot(uvChassisA, vec2(0.72, 0.69));
          vec3 fColC = (uFoilMode == 2) ? vec3(1.0, 0.86, 0.42) : holoSpectrum(dC * 2.0 + uTilt.x * 1.85 - uTilt.y * 1.45);
          float sweepDist = dC - 0.50 + uTilt.x * 0.45 - uTilt.y * 0.34;
          colC += fColC * (bev * pow(max(ndh, 1e-4), 8.0) * 0.75 + exp(-sweepDist * sweepDist * 10.0) * 0.38) * uFoil * mix(0.30, 1.0, wakeA) * 0.52 * cInk * cHi;
        }
        float shC = min(
          castLayerShadow(uvChassisA, cPillarsA, shVecA * 0.30),
          castLayerShadow(uvChassisA, cPlates1A, shVecA * 0.36)
        );
        if (uPopOver == 1) shC = min(shC, castLayerShadow(uvChassisA, cPortA, shVecA * (zPortA - zChassisA) * 1.45));
        colC *= shC;
        accA = mix(accA, colC, sChassisA.a);
      }

      if (sPillarsA.a > 0.01) {
        vec3 nK = computeLayerNormal(uvPillarsA, cPillarsA, 3.0, 2.2, 1.45);
        float ndl = max(dot(nK, LA), 0.0);
        float ndh = max(dot(nK, HA), 0.0);
        float wrap = clamp((dot(nK, LA) + 0.25) / 1.25, 0.0, 1.0);
        float fres = pow(max(1.0 - max(dot(nK, V), 0.0), 1e-4), 2.4);
        float bev = smoothstep(0.06, 0.52, length(nK.xy));
        float kL = dot(sPillarsA.rgb, vec3(0.299, 0.587, 0.114));
        float kInk = smoothstep(0.05, 0.20, kL);
        float kHi = 1.0 - smoothstep(0.86, 0.98, kL) * 0.65;
        vec3 baseK = mix(sPillarsA.rgb, vec3(0.74, 0.79, 0.88), isClayA);
        vec3 colK = baseK * mix(0.66, 1.16, wrap) * (0.88 + 0.22 * uLightPower * attenA);
        float spK = ggxSpecular(nK, V, LA, 0.08) * 0.85 + pow(max(ndh, 1e-4), 18.0) * 0.65;
        colK += min(spK * mix(uLightColor, baseK * 1.45 + vec3(0.18), 0.45) * ndl * attenA * uLightPower, vec3(0.75)) * kInk * kHi;
        if (isClayA < 0.5 && uFoil > 0.001) {
          float prismPh = dot(uvPillarsA, vec2(0.8, 0.6)) * 3.2 + uTilt.x * 2.6 - uTilt.y * 2.0 + dot(nK.xy, vec2(0.8, -0.6));
          colK += holoSpectrum(prismPh) * (fres * 0.55 + bev * pow(max(ndh, 1e-4), 6.0) * 0.95) * uFoil * mix(0.38, 1.0, wakeA) * 0.72 * kInk * kHi;
        }
        if (uPopOver == 1) {
          colK *= castLayerShadow(uvPillarsA, cPortA, shVecA * (zPortA - zPillarsA) * 1.45);
        }
        accA = mix(accA, colK, sPillarsA.a);
      }

      if (uPopOver == 1 && sPortA.a > 0.01) {
        vec3 nP = computeLayerNormal(uvPortA, cPortA, 1.9, 1.40, 1.75);
        float ndh = max(dot(nP, HA), 0.0);
        float wrap = clamp((dot(nP, LA) + 0.34) / 1.34, 0.0, 1.0);
        float fres = pow(max(1.0 - max(dot(nP, V), 0.0), 1e-4), 2.8);
        float rimA = clamp(dot(nP, rimDirA) * 0.5 + 0.5, 0.0, 1.0);
        float pL = dot(sPortA.rgb, vec3(0.299, 0.587, 0.114));
        float pInk = smoothstep(0.05, 0.24, pL);
        float pHi = 1.0 - smoothstep(0.80, 0.97, pL) * 0.78;
        float pMax = max(sPortA.r, max(sPortA.g, sPortA.b));
        float pMin = min(sPortA.r, min(sPortA.g, sPortA.b));
        float pSat = (pMax - pMin) / (pMax + 0.001);
        vec3 colP = mix(sPortA.rgb, vec3(0.80, 0.83, 0.90), isClayA) * mix(0.72, 1.12, wrap) * (0.90 + 0.16 * uLightPower * attenA);
        colP += uRimColor * fres * (0.30 + 0.70 * rimA) * 0.48 * pHi * (0.45 + 0.55 * uLightPower);
        float spotUv = smoothstep(0.40, 0.75, pSat) * smoothstep(0.26, 0.86, pL) * (1.0 - isClayA);
        colP += mix(vec3(1.0), holoSpectrum(dot(uvPortA, vec2(0.72, 0.69)) * 1.9 + uTilt.x * 1.75), 0.68)
              * pow(max(ndh, 1e-4), 10.0) * spotUv * mix(0.35, 1.0, wakeA) * 0.52 * pHi * pInk;
        colP *= castLayerShadow(uvPortA, cBotChassisA, shVecA * 0.24);
        accA = mix(accA, colP, sPortA.a);
      }

      if (sBotChassisA.a > 0.01) {
        vec3 nBC = computeLayerNormal(uvBotChassisA, cBotChassisA, 2.4, 1.8, 1.05);
        float ndl = max(dot(nBC, LA), 0.0);
        float ndh = max(dot(nBC, HA), 0.0);
        float wrap = clamp((dot(nBC, LA) + 0.28) / 1.28, 0.0, 1.0);
        float bev = smoothstep(0.08, 0.55, length(nBC.xy));
        float cL = dot(sBotChassisA.rgb, vec3(0.299, 0.587, 0.114));
        float cInk = smoothstep(0.05, 0.22, cL);
        float cHi = 1.0 - smoothstep(0.84, 0.98, cL) * 0.72;
        vec3 baseBC = mix(sBotChassisA.rgb, vec3(0.66, 0.70, 0.77), isClayA);
        vec3 colBC = baseBC * mix(0.64, 1.12, wrap) * (0.86 + 0.20 * uLightPower * attenA);
        float metBC = clamp((0.40 + 0.60 * bev) * uMetallic, 0.0, 1.0);
        float spBC = ggxSpecular(nBC, V, LA, mix(0.26, 0.09, metBC)) * 0.52 + ggxSpecular(nBC, V, LA, 0.07) * bev * 0.55;
        colBC += min(spBC * mix(uLightColor, baseBC * 1.35 + vec3(0.12), 0.50) * ndl * attenA * uLightPower * metBC, vec3(0.58)) * cInk * cHi;
        if (isClayA < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
          float dBC = dot(uvBotChassisA, vec2(0.72, 0.69));
          vec3 fColBC = (uFoilMode == 2) ? vec3(1.0, 0.86, 0.42) : holoSpectrum(dBC * 2.0 + uTilt.x * 1.85 - uTilt.y * 1.45);
          float sweepDist = dBC - 0.50 + uTilt.x * 0.45 - uTilt.y * 0.34;
          colBC += fColBC * (bev * pow(max(ndh, 1e-4), 8.0) * 0.75 + exp(-sweepDist * sweepDist * 10.0) * 0.38) * uFoil * mix(0.30, 1.0, wakeA) * 0.52 * cInk * cHi;
        }
        float shBC = castLayerShadow(uvBotChassisA, cPlates1A, shVecA * 0.36);
        colBC *= shBC;
        accA = mix(accA, colBC, sBotChassisA.a);
      }

      if (sPlates1A.a > 0.01) {
        vec3 nM1 = computeLayerNormal(uvPlates1A, cPlates1A, 1.1, 0.8, 0.4);
        float wrap = clamp((dot(nM1, LA) + 0.40) / 1.40, 0.0, 1.0);
        vec3 colM1 = mix(sPlates1A.rgb, vec3(0.42, 0.46, 0.54), isClayA) * mix(0.76, 1.08, wrap) * (0.90 + 0.14 * uLightPower * attenA);
        float shM1 = min(
          castLayerShadow(uvPlates1A, cBezels1A, shVecA * 0.24),
          castLayerShadow(uvPlates1A, cTxt1A, shVecA * 0.22)
        );
        colM1 *= shM1;
        accA = mix(accA, colM1, sPlates1A.a);
      }

      if (sBezels1A.a > 0.01) {
        vec3 nB1 = computeLayerNormal(uvBezels1A, cBezels1A, 2.8, 2.0, 1.25);
        float ndl = max(dot(nB1, LA), 0.0);
        float ndh = max(dot(nB1, HA), 0.0);
        float wrap = clamp((dot(nB1, LA) + 0.26) / 1.26, 0.0, 1.0);
        float bev = smoothstep(0.06, 0.52, length(nB1.xy));
        float bL = dot(sBezels1A.rgb, vec3(0.299, 0.587, 0.114));
        float bInk = smoothstep(0.05, 0.22, bL);
        float bHi = 1.0 - smoothstep(0.85, 0.98, bL) * 0.70;
        vec3 baseB1 = mix(sBezels1A.rgb, vec3(0.75, 0.79, 0.86), isClayA);
        vec3 colB1 = baseB1 * mix(0.66, 1.14, wrap) * (0.88 + 0.20 * uLightPower * attenA);
        float metB1 = clamp((0.46 + 0.54 * bev) * uMetallic, 0.0, 1.0);
        float spB1 = ggxSpecular(nB1, V, LA, mix(0.22, 0.08, metB1)) * 0.58 + ggxSpecular(nB1, V, LA, 0.06) * bev * 0.60;
        colB1 += min(spB1 * mix(uLightColor, baseB1 * 1.40 + vec3(0.14), 0.48) * ndl * attenA * uLightPower * metB1, vec3(0.65)) * bInk * bHi;
        if (isClayA < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
          float dB1 = dot(uvBezels1A, vec2(0.72, 0.69));
          vec3 fB1 = (uFoilMode == 2) ? vec3(1.0, 0.88, 0.45) : holoSpectrum(dB1 * 2.1 + uTilt.x * 1.9 - uTilt.y * 1.5);
          float sweepDist = dB1 - 0.50 + uTilt.x * 0.45 - uTilt.y * 0.34;
          colB1 += fB1 * (bev * pow(max(ndh, 1e-4), 7.0) * 0.82 + exp(-sweepDist * sweepDist * 11.0) * 0.40) * uFoil * mix(0.34, 1.0, wakeA) * 0.60 * bInk * bHi;
        }
        float shB1 = min(
          castLayerShadow(uvBezels1A, cPlates2A, shVecA * 0.26),
          castLayerShadow(uvBezels1A, cEmblemsA, shVecA * 0.42)
        );
        colB1 *= shB1;
        accA = mix(accA, colB1, sBezels1A.a);
      }

      if (sTxt1A.a > 0.01) {
        float t1Sh = sampleLayerCell(uvTxt1A + shVecA * 0.14, cTxt1A).a;
        accA *= (1.0 - t1Sh * uShadowStr * 0.38);
        vec3 colX1 = mix(sTxt1A.rgb, vec3(0.94, 0.96, 1.0), isClayA) * (0.95 + 0.10 * uLightPower);
        accA = mix(accA, colX1, sTxt1A.a);
      }

      if (sPlates2A.a > 0.01) {
        vec3 nM2 = computeLayerNormal(uvPlates2A, cPlates2A, 1.3, 0.9, 0.6);
        float wrap = clamp((dot(nM2, LA) + 0.38) / 1.38, 0.0, 1.0);
        vec3 colM2 = mix(sPlates2A.rgb, vec3(0.56, 0.60, 0.68), isClayA) * mix(0.76, 1.10, wrap) * (0.90 + 0.15 * uLightPower * attenA);
        float shM2 = min(
          castLayerShadow(uvPlates2A, cBezels2A, shVecA * 0.24),
          min(castLayerShadow(uvPlates2A, cEmblemsA, shVecA * 0.34), castLayerShadow(uvPlates2A, cTxt2A, shVecA * 0.22))
        );
        colM2 *= shM2;
        accA = mix(accA, colM2, sPlates2A.a);
      }

      if (sBezels2A.a > 0.01) {
        vec3 nB2 = computeLayerNormal(uvBezels2A, cBezels2A, 3.0, 2.2, 1.40);
        float ndl = max(dot(nB2, LA), 0.0);
        float ndh = max(dot(nB2, HA), 0.0);
        float wrap = clamp((dot(nB2, LA) + 0.25) / 1.25, 0.0, 1.0);
        float fres = pow(max(1.0 - max(dot(nB2, V), 0.0), 1e-4), 2.6);
        float bev = smoothstep(0.06, 0.50, length(nB2.xy));
        float bL = dot(sBezels2A.rgb, vec3(0.299, 0.587, 0.114));
        float bInk = smoothstep(0.05, 0.22, bL);
        float bHi = 1.0 - smoothstep(0.85, 0.98, bL) * 0.68;
        vec3 baseB2 = mix(sBezels2A.rgb, vec3(0.80, 0.84, 0.90), isClayA);
        vec3 colB2 = baseB2 * mix(0.68, 1.16, wrap) * (0.88 + 0.22 * uLightPower * attenA);
        float metB2 = clamp((0.50 + 0.50 * bev) * uMetallic, 0.0, 1.0);
        float spB2 = ggxSpecular(nB2, V, LA, mix(0.20, 0.07, metB2)) * 0.65 + ggxSpecular(nB2, V, LA, 0.05) * bev * 0.68;
        colB2 += min(spB2 * mix(uLightColor, baseB2 * 1.45 + vec3(0.16), 0.45) * ndl * attenA * uLightPower * metB2, vec3(0.72)) * bInk * bHi;
        colB2 += uRimColor * fres * (0.35 + 0.65 * bev) * 0.36 * bHi;
        if (isClayA < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
          float dB2 = dot(uvBezels2A, vec2(0.72, 0.69));
          vec3 fB2 = (uFoilMode == 2) ? vec3(1.0, 0.90, 0.48) : holoSpectrum(dB2 * 2.2 + uTilt.x * 2.1 - uTilt.y * 1.6);
          colB2 += fB2 * (bev * pow(max(ndh, 1e-4), 6.5) * 0.90 + fres * 0.38) * uFoil * mix(0.36, 1.0, wakeA) * 0.65 * bInk * bHi;
        }
        colB2 *= castLayerShadow(uvBezels2A, cEmblemsA, shVecA * 0.26);
        accA = mix(accA, colB2, sBezels2A.a);
      }

      if (sTxt2A.a > 0.01) {
        float t2Sh = sampleLayerCell(uvTxt2A + shVecA * 0.14, cTxt2A).a;
        accA *= (1.0 - t2Sh * uShadowStr * 0.38);
        vec3 colX2 = mix(sTxt2A.rgb, vec3(0.95, 0.97, 1.0), isClayA) * (0.95 + 0.10 * uLightPower);
        accA = mix(accA, colX2, sTxt2A.a);
      }

      if (sEmblemsA.a > 0.01) {
        vec3 nE = computeLayerNormal(uvEmblemsA, cEmblemsA, 2.4, 1.8, 2.10);
        float ndl = max(dot(nE, LA), 0.0);
        float ndh = max(dot(nE, HA), 0.0);
        float wrap = clamp((dot(nE, LA) + 0.32) / 1.32, 0.0, 1.0);
        float fres = pow(max(1.0 - max(dot(nE, V), 0.0), 1e-4), 2.5);
        float eL = dot(sEmblemsA.rgb, vec3(0.299, 0.587, 0.114));
        float eInk = smoothstep(0.05, 0.22, eL);
        vec3 baseE = mix(sEmblemsA.rgb, vec3(0.88, 0.90, 0.95), isClayA);
        vec3 colE = baseE * mix(0.72, 1.16, wrap) * (0.90 + 0.18 * uLightPower * attenA);
        float glaze = ggxSpecular(nE, V, LA, 0.09) * 0.72 + pow(max(ndh, 1e-4), 22.0) * 0.55;
        colE += min(glaze * uLightColor * ndl * attenA * uLightPower, vec3(0.68)) * eInk;
        colE += uRimColor * fres * 0.42 * eInk;
        accA = mix(accA, colE, sEmblemsA.a);
      }

      if (isClayA < 0.5) {
        float diagG = dot(baseUv, vec2(0.72, 0.69));
        float clearDist = (diagG - 0.50 + uTilt.x * 0.52 - uTilt.y * 0.38) * 9.0;
        float clearBand = exp(-clearDist * clearDist);
        accA += mix(vec3(1.0), holoSpectrum(uTilt.x + baseUv.y), uFoil * 0.28) * clearBand * wakeA * 0.12;
        vec2 eVec = baseUv - 0.5;
        float eAlign = clamp(dot(normalize(eVec + vec2(1e-4)), vec2(-uTilt.x, uTilt.y) + LA.xy * 0.25), 0.0, 1.0);
        float chamfer = smoothstep(0.0085, 0.0012, min(min(baseUv.x, 1.0 - baseUv.x), min(baseUv.y, 1.0 - baseUv.y)));
        accA += mix(vec3(1.0, 0.92, 0.74), uRimColor, 0.42) * chamfer * eAlign * wakeA * 0.32 * rev;
      }

      accA = max(vec3(0.0), accA);
      vec3 hiA = max(accA - vec3(0.86), vec3(0.0));
      vec3 atomicShaded = min(accA, vec3(0.86)) + hiA / (1.0 + hiA * 2.3);

      vec3 flat2DA = sampleAlbedo(baseUv);
      float diagCA = vUv.x * 0.55 + (1.0 - vUv.y) * 0.45;
      float waveEA = smoothstep(uWavePos - 0.14, uWavePos + 0.02, diagCA);
      float locRevA = (uWavePos > -0.35 && uWavePos < 1.45) ? (1.0 - waveEA) * rev : rev;
      float scanDist = (diagCA - uWavePos) * 26.0;
      float scanGA = (uWavePos > -0.35 && uWavePos < 1.45) ? exp(-scanDist * scanDist) * rev : 0.0;
      vec3 outColA = mix(flat2DA, atomicShaded, locRevA);
      outColA += mix(vec3(0.45, 0.92, 1.0), vec3(1.0, 0.88, 0.55), 0.45) * scanGA * 0.88;

      if (uDebugMode == 7) {
        float splitS = smoothstep(uSplitPos - 0.0018, uSplitPos + 0.0018, vUv.x);
        outColA = mix(flat2DA, atomicShaded, splitS);
        float lGlow = exp(-abs(vUv.x - uSplitPos) * 260.0);
        float lCore = smoothstep(0.0022, 0.0005, abs(vUv.x - uSplitPos));
        outColA += mix(vec3(0.45, 0.88, 1.0), vec3(1.0, 0.88, 0.58), 0.5) * lGlow * 0.38;
        outColA = mix(outColA, vec3(1.0), lCore * 0.92);
      }
      if (lensOpen > 0.005) {
        float ringD = abs(rLens - lensR);
        float ringGold = smoothstep(0.009, 0.0025, ringD) * lensOpen;
        float ringOut = smoothstep(0.026, 0.004, ringD) * (1.0 - inLens) * lensOpen;
        outColA *= (1.0 - ringOut * 0.45);
        outColA = mix(outColA, vec3(0.98, 0.86, 0.56), ringGold * 0.92);
      }
      gl_FragColor = vec4(clamp(outColA, 0.0, 1.0), 1.0);
      return;
    }
    float spread = clamp(uLayerSpread, 0.0, 2.8);
    float depthAmp = uDepth * rev * spread;
    // Anchored-frame true-3D shadowbox parallax: card chassis stays locked to slab edges while
    // recessed holo cavity sinks deep behind and hero portrait floats dramatically in front (or inside diorama)
    vec2 pDir = (V.xy / max(abs(V.z), 0.48)) * depthAmp * 2.25;
    vec2 pDirPort = pDir * vec2(1.0, 0.48);

    // Physical Z Planes pivoted at the solid card frame chassis (zTop = zBot = 0.0)
    float zBg   = -0.82;
    float zTop  =  0.00;
    float zPort = (uPopOver == 1) ? 0.54 : -0.34;
    float zBot  =  0.00;
    float zBdg  =  0.07;
    float zTxt  =  0.13;

    vec2 uvBg   = baseUv - pDir     * zBg;
    vec2 uvTop  = baseUv - pDir     * zTop;
    vec2 uvPort = baseUv - pDirPort * zPort;
    vec2 uvBot  = baseUv - pDir     * zBot;
    vec2 uvBdg  = baseUv - pDir     * zBdg;
    vec2 uvTxt  = baseUv - pDir     * zTxt;

    vec2 cBg   = vec2(0.0, 1.0);
    vec2 cTop  = vec2(1.0, 1.0);
    vec2 cPort = vec2(2.0, 1.0);
    vec2 cBot  = vec2(0.0, 0.0);
    vec2 cBdg  = vec2(1.0, 0.0);
    vec2 cTxt  = vec2(2.0, 0.0);

    // Sealed 3D diorama window clip locked to the card frame's own uvTop coordinates (prevents bg/framed-art from ever leaking outside the frame!)
    float winMask = smoothstep(0.133, 0.139, uvTop.x) * smoothstep(0.867, 0.861, uvTop.x)
                  * smoothstep(0.295, 0.302, uvTop.y) * smoothstep(0.895, 0.888, uvTop.y);

    vec4 sBg   = sampleLayerCell(uvBg,   cBg);
    sBg.a *= winMask;
    vec4 sTop  = sampleLayerCell(uvTop,  cTop);
    vec4 sPort = sampleLayerCell(uvPort, cPort);
    if (uPopOver == 0) sPort.a *= winMask;
    vec4 sBot  = sampleLayerCell(uvBot,  cBot);
    vec4 sBdg  = sampleLayerCell(uvBdg,  cBdg);
    vec4 sTxt  = sampleLayerCell(uvTxt,  cTxt);

    // Dynamic spotlight geometry & motion wake
    vec3 surfPosM = vec3(centered.x * 2.0 * quadAspect, centered.y * 2.0, 0.0);
    vec3 toL = uLightPos - surfPosM;
    float distM = length(toL);
    vec3 Lm = toL / max(distM, 0.001);
    float attenM = 1.0 / (1.0 + 0.20 * distM * distM);
    vec3 Hm = normalize(V + Lm);
    vec3 rimDirM = normalize(vec3(-uLightPos.x, -uLightPos.y * 0.6, 0.65));

    float tiltMagM = length(uTilt);
    float lightShiftM = length(uLightPos.xy - vec2(0.93, 0.96));
    float wakeM = smoothstep(0.015, 0.44, tiltMagM + lightShiftM * 0.52);
    float holoWake = mix(0.24, 1.0, wakeM); // Subtle collector gleam at rest, ignites dramatically on tilt!

    vec2 shVec = (Lm.xy / max(Lm.z, 0.44)) * max(depthAmp, 0.026) * 1.15;

    // Z0: Obsidian Velvet Collector Slab
    float slabDist = length(centered * vec2(quadAspect, 1.0));
    vec3 accum = mix(vec3(0.095, 0.105, 0.145), vec3(0.032, 0.036, 0.055), smoothstep(0.08, 0.72, slabDist));
    // Subtle card slab ambient shadow
    float cardDrop = clamp(
      sampleLayerCell(uvTop + shVec * 0.55, cTop).a +
      sampleLayerCell(uvBot + shVec * 0.55, cBot).a +
      sampleLayerCell(uvPort + shVec * 0.75, cPort).a, 0.0, 1.0
    );
    accum *= (1.0 - cardDrop * uShadowStr * 0.55);

    float isClay = (uDebugMode == 6) ? 1.0 : 0.0;
    float isFine = (uRenderStyle == 1) ? 1.0 : 0.0;

    // --- Z1: Recessed Diamond-Chevron Holographic Foil Substrate (Full Collector Foil Intensity!) ---
    if (sBg.a > 0.01) {
      vec3 nBg = computeLayerNormal(uvBg, cBg, 0.35, 2.8, 0.0);
      float ndl = max(dot(nBg, Lm), 0.0);
      float ndh = max(dot(nBg, Hm), 0.0);
      float wrap = clamp((dot(nBg, Lm) + 0.35) / 1.35, 0.0, 1.0);
      vec3 baseCol = mix(sBg.rgb, vec3(0.42, 0.45, 0.52), isClay);
      float bgLuma = dot(sBg.rgb, vec3(0.299, 0.587, 0.114));
      float diagBg = dot(uvBg, vec2(0.72, 0.69));
      float phaseBg = diagBg * 2.15 + dot(nBg.xy, vec2(1.15, -0.95)) + uTilt.x * 2.10 - uTilt.y * 1.65;
      float wideDist = diagBg - 0.50 + uTilt.x * 0.44 - uTilt.y * 0.32;
      float beamWide = exp(-wideDist * wideDist * 6.5);
      float coreDist = diagBg - 0.50 + uTilt.x * 0.48 - uTilt.y * 0.36;
      float beamCore = exp(-coreDist * coreDist * 22.0);
      float beam2Dist = diagBg - 0.14 + uTilt.x * 0.34 - uTilt.y * 0.24;
      float beam2    = exp(-beam2Dist * beam2Dist * 18.0) * 0.68;
      float etchBg = (uEtch > 0.001 || uFoilMode == 4)
        ? sarMicroEtch(uvBg, zBg, nBg.xy, 0.0, quadAspect, inLens, uTilt) : 0.0;

      // Deep metallic-tinted substrate so rainbow foil & cosmos stars pop with dramatic contrast
      vec3 colBg = baseCol * mix(0.56, 1.06, wrap) * (0.78 + 0.26 * uLightPower * attenM);
      colBg += uLightColor * ggxSpecular(nBg, V, Lm, 0.20) * 0.22 * ndl * attenM * uLightPower;

      if (isClay < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
        vec3 fg = vec3(0.0);
        float chevCatch = 0.48 + 0.52 * smoothstep(0.04, 0.36, length(nBg.xy) + bgLuma * 0.35);
        if (uFoilMode == 0) {
          // Vivid Collector Prism Diffraction: sweeping full-spectrum ribbons + diamond-chevron facets
          vec3 rb1 = holoSpectrum(phaseBg);
          vec3 rb2 = holoSpectrum(phaseBg * 1.35 + 0.38);
          rb1 = mix(vec3(dot(rb1, vec3(0.333))), rb1, 1.35);
          float sweep = beamWide * 0.62 + beamCore * 0.55 + beam2 * 0.52 + pow(max(ndh, 1e-4), 7.0) * 0.48;
          fg = (rb1 * sweep + rb2 * beamCore * 0.42) * chevCatch * mix(vec3(1.0), baseCol * 1.45 + vec3(0.28), 0.28);
        } else if (uFoilMode == 1) {
          // Vintage Collector Cosmos Holo: dense 2-plane 4-point starlight + glowing WotC bokeh orbs
          vec3 opal = holoSpectrum(phaseBg * 0.85 + 0.16);
          float stars = cosmosSparkle(uvBg, uTilt, 0.0, quadAspect);
          float orbs  = cosmosOrbs(uvBg, uTilt, 0.0, quadAspect);
          float orbs2 = cosmosOrbs(uvBg * 1.25 + vec2(0.17, 0.29), uTilt * 1.35, 0.0, quadAspect);
          fg = mix(vec3(1.0, 0.99, 0.94), opal, 0.42) * stars * 1.75
             + mix(opal, vec3(0.75, 0.95, 1.0), 0.35) * (orbs * 0.92 + orbs2 * 0.55)
             + opal * (beamWide * 0.32 + beamCore * 0.28);
        } else if (uFoilMode == 2) {
          // 24K Gilded Liquid Gold Foil
          float brushed = 0.86 + 0.14 * sin((uvBg.x * 130.0 - uvBg.y * 76.0) + nBg.x * 10.0);
          vec3 gold = mix(vec3(1.0, 0.76, 0.22), vec3(1.0, 0.97, 0.78), pow(max(ndh, 1e-4), 4.5));
          fg = gold * ((beamWide * 0.68 + beamCore * 0.55 + pow(max(ndh, 1e-4), 7.0) * 0.82) * brushed) * chevCatch;
        } else if (uFoilMode == 4) {
          // Japanese SAR Topographic Silk Guilloché Etch
          vec3 sarRb = mix(vec3(1.0, 0.96, 0.88), holoSpectrum(phaseBg + etchBg * 0.28), 0.66);
          fg = sarRb * (0.22 + 0.78 * etchBg) * (beamWide * 0.85 + beamCore * 0.65 + beam2 * 0.55 + pow(max(ndh, 1e-4), 6.0) * 0.55) * 1.08;
        }
        colBg += fg * uFoil * mix(0.38, 1.0, wakeM) * mix(1.05, 0.52, isFine);
      }
      if (isClay < 0.5 && uEtch > 0.001 && uFoilMode != 4) {
        colBg += mix(vec3(1.0, 0.96, 0.88), holoSpectrum(phaseBg), 0.45) * etchBg * (beamWide * 0.6 + beamCore * 0.6 + beam2 * 0.5) * uEtch * mix(0.30, 1.0, wakeM) * 0.42;
      }

      // Real dynamic drop shadow cast by Portrait & TopFrame onto recessed holographic background!
      float shFromPort = castLayerShadow(uvBg, cPort, shVec * (zPort - zBg) * 1.55);
      float shFromTop  = castLayerShadow(uvBg, cTop,  shVec * (zTop  - zBg) * 1.20);
      colBg *= min(shFromPort, shFromTop);
      accum = mix(accum, colBg, sBg.a);
    }

    // Pass 1: Portrait if FRAMED (uPopOver == 0)
    if (uPopOver == 0 && sPort.a > 0.01) {
      vec3 nP = computeLayerNormal(uvPort, cPort, 1.8, 1.35, 1.65);
      float ndl = max(dot(nP, Lm), 0.0);
      float ndh = max(dot(nP, Hm), 0.0);
      float wrap = clamp((dot(nP, Lm) + 0.32) / 1.32, 0.0, 1.0);
      float fres = pow(max(1.0 - max(dot(nP, V), 0.0), 1e-4), 2.8);
      float rimA = clamp(dot(nP, rimDirM) * 0.5 + 0.5, 0.0, 1.0);
      float pLuma = dot(sPort.rgb, vec3(0.299, 0.587, 0.114));
      float pInk = smoothstep(0.05, 0.24, pLuma);
      float pHi = 1.0 - smoothstep(0.80, 0.97, pLuma) * 0.78;
      float pMax = max(sPort.r, max(sPort.g, sPort.b));
      float pMin = min(sPort.r, min(sPort.g, sPort.b));
      float pSat = (pMax - pMin) / (pMax + 0.001);
      vec3 baseP = mix(sPort.rgb, vec3(0.76, 0.79, 0.86), isClay);
      vec3 colP = baseP * mix(0.68, 1.10, wrap) * (0.88 + 0.16 * uLightPower * attenM);
      colP += uRimColor * fres * (0.28 + 0.72 * rimA) * 0.44 * pHi * (0.45 + 0.55 * uLightPower);
      float spotUv = smoothstep(0.42, 0.76, pSat) * smoothstep(0.28, 0.86, pLuma) * (1.0 - isClay);
      colP += mix(vec3(1.0), holoSpectrum(dot(uvPort, vec2(0.72, 0.69)) * 1.8 + uTilt.x * 1.6), 0.68)
            * pow(max(ndh, 1e-4), 11.0) * spotUv * mix(0.32, 1.0, wakeM) * 0.46 * pHi * pInk;
      float shFromTop = castLayerShadow(uvPort, cTop, shVec * (zTop - zPort) * 1.25);
      colP *= shFromTop;
      accum = mix(accum, colP, sPort.a);
    }

    // --- Z2: Top & Side Cast-Metal Frame Rails (Anisotropic Brushed Chrome + Holo Bevel) ---
    if (sTop.a > 0.01) {
      vec3 nT = computeLayerNormal(uvTop, cTop, 2.5, 1.9, 1.15);
      float ndl = max(dot(nT, Lm), 0.0);
      float ndh = max(dot(nT, Hm), 0.0);
      float wrap = clamp((dot(nT, Lm) + 0.28) / 1.28, 0.0, 1.0);
      float fres = pow(max(1.0 - max(dot(nT, V), 0.0), 1e-4), 2.8);
      float bevel = smoothstep(0.08, 0.56, length(nT.xy));
      float tLuma = dot(sTop.rgb, vec3(0.299, 0.587, 0.114));
      float tInk = smoothstep(0.05, 0.22, tLuma);
      float tHi = 1.0 - smoothstep(0.84, 0.98, tLuma) * 0.72;
      vec3 baseT = mix(sTop.rgb, vec3(0.68, 0.72, 0.79), isClay);
      vec3 colT = baseT * mix(0.64, 1.12, wrap) * (0.86 + 0.20 * uLightPower * attenM);
      float metalT = clamp((0.36 + 0.64 * bevel) * uMetallic, 0.0, 1.0);
      vec3 mTint = mix(uLightColor, baseT * 1.38 + vec3(0.12), 0.52);
      float specT = ggxSpecular(nT, V, Lm, mix(0.28, 0.10, metalT)) * 0.50 + ggxSpecular(nT, V, Lm, 0.07) * bevel * 0.56;
      colT += min(specT * mTint * ndl * attenM * uLightPower * metalT, vec3(0.58)) * tInk * tHi;
      colT += uRimColor * fres * (0.30 + 0.70 * bevel) * 0.34 * tHi;
      if (isClay < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
        float dT = dot(uvTop, vec2(0.72, 0.69));
        float phT = dT * 2.0 + uTilt.x * 1.85 - uTilt.y * 1.45;
        float sweepDist = dT - 0.50 + uTilt.x * 0.45 - uTilt.y * 0.34;
        float swT = exp(-sweepDist * sweepDist * 10.0);
        vec3 fCol = (uFoilMode == 2) ? vec3(1.0, 0.86, 0.42) : holoSpectrum(phT);
        colT += fCol * (swT * 0.42 + bevel * (pow(max(ndh, 1e-4), 8.0) * 0.85 + fres * 0.45)) * uFoil * mix(0.32, 1.0, wakeM) * 0.58 * tInk * tHi;
      }
      if (uPopOver == 1) {
        colT *= castLayerShadow(uvTop, cPort, shVec * (zPort - zTop) * 1.55);
      }
      accum = mix(accum, colT, sTop.a);
    }

    // --- Z3: Pop-Out Hero Portrait floating ABOVE TopFrame & Recessed Holo Bg (True Volumetric 3D!) ---
    if (uPopOver == 1 && sPort.a > 0.01) {
      vec3 nP = computeLayerNormal(uvPort, cPort, 1.9, 1.40, 1.75);
      float ndl = max(dot(nP, Lm), 0.0);
      float ndh = max(dot(nP, Hm), 0.0);
      float wrap = clamp((dot(nP, Lm) + 0.34) / 1.34, 0.0, 1.0);
      float fres = pow(max(1.0 - max(dot(nP, V), 0.0), 1e-4), 2.8);
      float rimA = clamp(dot(nP, rimDirM) * 0.5 + 0.5, 0.0, 1.0);
      float pLuma = dot(sPort.rgb, vec3(0.299, 0.587, 0.114));
      float pInk = smoothstep(0.05, 0.24, pLuma);
      float pHi = 1.0 - smoothstep(0.80, 0.97, pLuma) * 0.78;
      float pMax = max(sPort.r, max(sPort.g, sPort.b));
      float pMin = min(sPort.r, min(sPort.g, sPort.b));
      float pSat = (pMax - pMin) / (pMax + 0.001);
      float pSkin = step(sPort.g, sPort.r) * step(sPort.b, sPort.g)
                  * (1.0 - smoothstep(0.14, 0.34, sPort.r - sPort.b)) * smoothstep(0.38, 0.84, pLuma);
      float pSpecSafe = 1.0 - clamp(pSkin * 0.85, 0.0, 0.85);
      vec3 baseP = mix(sPort.rgb, vec3(0.78, 0.81, 0.88), isClay);
      vec3 colP = baseP * mix(0.72, 1.10, wrap) * (0.90 + 0.14 * uLightPower * attenM);
      // Sculptural 3D volumetric rim backlight & selective Spot-UV crystal glint on eyes/gems/energy
      colP += uRimColor * fres * (0.32 + 0.68 * rimA) * 0.46 * pHi * pSpecSafe * (0.45 + 0.55 * uLightPower);
      float pBevel = smoothstep(0.12, 0.60, length(nP.xy));
      colP += uLightColor * ggxSpecular(nP, V, Lm, 0.22) * pBevel * 0.24 * ndl * attenM * uLightPower * pInk * pHi * pSpecSafe;
      float spotUv = smoothstep(0.42, 0.76, pSat) * smoothstep(0.28, 0.86, pLuma) * (1.0 - isClay) * pSpecSafe;
      colP += mix(vec3(1.0), holoSpectrum(dot(uvPort, vec2(0.72, 0.69)) * 1.85 + uTilt.x * 1.65), 0.68)
            * pow(max(ndh, 1e-4), 10.0) * spotUv * mix(0.32, 1.0, wakeM) * 0.50 * pHi * pInk;
      accum = mix(accum, colP, sPort.a);
    }

    // --- Z4: Bottom Cast-Metal Nameplate & Official 1..4 3D Skulls ---
    if (sBot.a > 0.01) {
      accum *= castLayerShadow(uvPort, cBot, shVec * 0.22);
      vec3 nB = computeLayerNormal(uvBot, cBot, 2.6, 2.0, 1.10);
      float ndl = max(dot(nB, Lm), 0.0);
      float ndh = max(dot(nB, Hm), 0.0);
      float wrap = clamp((dot(nB, Lm) + 0.28) / 1.28, 0.0, 1.0);
      float fres = pow(max(1.0 - max(dot(nB, V), 0.0), 1e-4), 2.8);
      float bevel = smoothstep(0.08, 0.56, length(nB.xy));
      float bLuma = dot(sBot.rgb, vec3(0.299, 0.587, 0.114));
      float bInk = smoothstep(0.05, 0.22, bLuma);
      float bHi = 1.0 - smoothstep(0.84, 0.98, bLuma) * 0.72;
      vec3 baseB = mix(sBot.rgb, vec3(0.72, 0.76, 0.83), isClay);
      vec3 colB = baseB * mix(0.66, 1.12, wrap) * (0.86 + 0.18 * uLightPower * attenM);
      float metalB = clamp((0.38 + 0.62 * bevel) * uMetallic, 0.0, 1.0);
      vec3 mTint = mix(uLightColor, baseB * 1.38 + vec3(0.12), 0.52);
      float specB = ggxSpecular(nB, V, Lm, mix(0.28, 0.10, metalB)) * 0.52 + ggxSpecular(nB, V, Lm, 0.07) * bevel * 0.58;
      colB += min(specB * mTint * ndl * attenM * uLightPower * metalB, vec3(0.60)) * bInk * bHi;
      colB += uRimColor * fres * (0.28 + 0.72 * bevel) * 0.34 * bHi;
      if (isClay < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
        float dB = dot(uvBot, vec2(0.72, 0.69));
        float phB = dB * 2.0 + uTilt.x * 1.85 - uTilt.y * 1.45;
        float sweepDist = dB - 0.50 + uTilt.x * 0.45 - uTilt.y * 0.34;
        float swB = exp(-sweepDist * sweepDist * 10.0);
        vec3 fCol = (uFoilMode == 2) ? vec3(1.0, 0.86, 0.42) : holoSpectrum(phB);
        colB += fCol * (swB * 0.45 + bevel * (pow(max(ndh, 1e-4), 8.0) * 0.85 + fres * 0.45)) * uFoil * mix(0.32, 1.0, wakeM) * 0.60 * bInk * bHi;
      }
      accum = mix(accum, colB, sBot.a);
    }

    // --- Z5: Enamel & Metallic Badges (Element Icon, 9-Slice Score Pill, Level Octagon) ---
    if (sBdg.a > 0.01) {
      vec3 nG = computeLayerNormal(uvBdg, cBdg, 2.8, 1.9, 1.25);
      float ndl = max(dot(nG, Lm), 0.0);
      float ndh = max(dot(nG, Hm), 0.0);
      float wrap = clamp((dot(nG, Lm) + 0.30) / 1.30, 0.0, 1.0);
      float fres = pow(max(1.0 - max(dot(nG, V), 0.0), 1e-4), 2.8);
      float bevel = smoothstep(0.08, 0.56, length(nG.xy));
      float gLuma = dot(sBdg.rgb, vec3(0.299, 0.587, 0.114));
      float gInk = smoothstep(0.05, 0.22, gLuma);
      float gHi = 1.0 - smoothstep(0.84, 0.98, gLuma) * 0.72;
      vec3 baseG = mix(sBdg.rgb, vec3(0.80, 0.83, 0.90), isClay);
      vec3 colG = baseG * mix(0.72, 1.12, wrap) * (0.88 + 0.16 * uLightPower * attenM);
      float metalG = clamp((0.40 + 0.60 * bevel) * uMetallic, 0.0, 1.0);
      float specG = ggxSpecular(nG, V, Lm, 0.10) * 0.54 + pow(max(ndh, 1e-4), 20.0) * 0.38;
      colG += min(specG * mix(uLightColor, vec3(1.0), 0.45) * ndl * attenM * uLightPower * metalG, vec3(0.62)) * gInk * gHi;
      colG += uRimColor * fres * (0.30 + 0.70 * bevel) * 0.34 * gHi;
      if (isClay < 0.5 && uFoil > 0.001 && uFoilMode != 3) {
        float phG = dot(uvBdg, vec2(0.72, 0.69)) * 2.0 + uTilt.x * 1.85 - uTilt.y * 1.45;
        vec3 fCol = (uFoilMode == 2) ? vec3(1.0, 0.86, 0.42) : holoSpectrum(phG);
        colG += fCol * bevel * (pow(max(ndh, 1e-4), 9.0) * 0.80 + fres * 0.42) * uFoil * mix(0.32, 1.0, wakeM) * 0.52 * gInk * gHi;
      }
      accum = mix(accum, colG, sBdg.a);
    }

    // --- Z6: Embossed Top Typography ---
    if (sTxt.a > 0.01) {
      float txtSh = sampleLayerCell(uvTxt + shVec * 0.14, cTxt).a;
      accum *= (1.0 - txtSh * uShadowStr * 0.36);
      vec3 baseX = mix(sTxt.rgb, vec3(0.92, 0.94, 0.98), isClay);
      vec3 colX = baseX * (0.94 + 0.10 * uLightPower);
      accum = mix(accum, colX, sTxt.a);
    }

    // Global Collector Glass Clear-Coat Sweep & Diamond-Cut Edge Chamfer
    if (isClay < 0.5) {
      float diagG = dot(baseUv, vec2(0.72, 0.69));
      float clearDist = (diagG - 0.50 + uTilt.x * 0.52 - uTilt.y * 0.38) * 9.0;
      float clearBand = exp(-clearDist * clearDist);
      accum += mix(vec3(1.0), holoSpectrum(uTilt.x + baseUv.y), uFoil * 0.28) * clearBand * wakeM * 0.12;
      vec2 eVec = baseUv - 0.5;
      float eAlign = clamp(dot(normalize(eVec + vec2(1e-4)), vec2(-uTilt.x, uTilt.y) + Lm.xy * 0.25), 0.0, 1.0);
      float chamfer = smoothstep(0.0085, 0.0012, min(min(baseUv.x, 1.0 - baseUv.x), min(baseUv.y, 1.0 - baseUv.y)));
      accum += mix(vec3(1.0, 0.92, 0.74), uRimColor, 0.42) * chamfer * eAlign * wakeM * 0.32 * rev;
    }

    // Soft highlight shoulder
    accum = max(vec3(0.0), accum);
    vec3 hiP = max(accum - vec3(0.86), vec3(0.0));
    vec3 multiShaded = min(accum, vec3(0.86)) + hiP / (1.0 + hiP * 2.3);

    // Awakening sweep, 2D|3D Split Compare & 2.4x Optical Loupe
    vec3 flat2DM = sampleAlbedo(baseUv);
    float diagCM = vUv.x * 0.55 + (1.0 - vUv.y) * 0.45;
    float waveEM = smoothstep(uWavePos - 0.14, uWavePos + 0.02, diagCM);
    float locRevM = (uWavePos > -0.35 && uWavePos < 1.45) ? (1.0 - waveEM) * rev : rev;
    float scanDist = (diagCM - uWavePos) * 26.0;
    float scanGM = (uWavePos > -0.35 && uWavePos < 1.45) ? exp(-scanDist * scanDist) * rev : 0.0;

    vec3 outCol = mix(flat2DM, multiShaded, locRevM);
    outCol += mix(vec3(0.45, 0.92, 1.0), vec3(1.0, 0.88, 0.55), 0.45) * scanGM * 0.88;

    if (uDebugMode == 7) {
      float splitS = smoothstep(uSplitPos - 0.0018, uSplitPos + 0.0018, vUv.x);
      outCol = mix(flat2DM, multiShaded, splitS);
      float lGlow = exp(-abs(vUv.x - uSplitPos) * 260.0);
      float lCore = smoothstep(0.0022, 0.0005, abs(vUv.x - uSplitPos));
      vec2 kD = vec2((vUv.x - uSplitPos) * quadAspect, vUv.y - 0.5);
      float dmd = smoothstep(0.021, 0.017, abs(kD.x) + abs(kD.y));
      float dmdIn = smoothstep(0.011, 0.008, abs(kD.x) + abs(kD.y));
      outCol += mix(vec3(0.45, 0.88, 1.0), vec3(1.0, 0.88, 0.58), 0.5) * lGlow * 0.38;
      outCol = mix(outCol, vec3(1.0, 0.96, 0.86), clamp(max(lCore, dmd - dmdIn * 0.78), 0.0, 1.0));
    }

    if (lensOpen > 0.005) {
      if (rLens >= lensR) {
        outCol *= mix(0.68, 1.0, smoothstep(lensR, lensR + 0.024, rLens));
      } else {
        float gArc = smoothstep(0.76, 0.98, rLens / max(lensR, 0.001))
                   * clamp(dot(normalize(dLensVec + vec2(1e-5)), vec2(-0.65, 0.76)), 0.0, 1.0);
        outCol += vec3(0.86, 0.94, 1.0) * gArc * 0.14;
      }
      float rDist = abs(rLens - lensR);
      float oBez = smoothstep(0.0045, 0.0012, rDist);
      float iLin = smoothstep(0.0022, 0.0004, abs(rLens - (lensR - 0.0055)));
      float bAng = 0.5 + 0.5 * cos(atan(dLensVec.y, dLensVec.x) * 2.0 - 1.1 + uTilt.x * 2.0);
      outCol = mix(outCol, mix(vec3(0.48, 0.86, 1.0), vec3(1.0, 0.88, 0.56), bAng), oBez * 0.92);
      outCol += vec3(1.0, 0.97, 0.88) * iLin * 0.32;
    }

    gl_FragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
    return;
  }

#endif

#ifdef RELIGHT_BANANA_PBR
  // Potebo's full PBR path for pixel-aligned external sheets.
  {
    vec3 Vb = normalize(camPos - vec3(centered * 0.42, 0.0));

    // Project hardware as rigid planes before tracing the portrait and window.
    vec2 tiltRay = vec2(-uTilt.x / max(quadAspect, 0.5), uTilt.y);
    vec2 surface = baseUv;
    float wall = 0.0;
#ifndef RELIGHT_STABLE_PRINT
    if (uProtectedDetail == 1 && dot(tiltRay, tiltRay) > 0.00001 && uDepth * rev > 0.0) {
      vec2 mountRay = tiltRay * (0.42 * uDepth * rev);
      mountRay *= inversesqrt(1.0 + dot(mountRay, mountRay) / 0.00062);
      surface = projectMount(baseUv, mountRay, wall);
      if (uTransparentFront == 1 && sampleAlbedoTexel(surface).a < 0.7) {
        surface = baseUv;
        wall = 0.0;
      }
    }
#endif
    vec2 protection = uProtectedDetail == 1 ? mountAndInk(surface) : vec2(0.0);
    float mountVal = protection.x;
    float printWeight = smoothstep(0.01, 0.70, protection.y);
    float anchor = smoothstep(0.02, 0.28, max(protection.x, protection.y));
    vec2 pomUv = surface;
#ifndef RELIGHT_STABLE_PRINT
    // Perspective still drives specular light, not portrait coordinates at rest.
    if (anchor < 0.99 && (uProtectedDetail == 0 || dot(tiltRay, tiltRay) > 0.00001)) {
      pomUv = bananaParallaxOcclusion(surface, Vb, uDepth * rev * (1.0 - anchor));
      if (uProtectedDetail == 1) {
        float dstMount = mountAndInk(pomUv).x;
        float midMount = mountAndInk(mix(surface, pomUv, 0.5)).x;
        float mountBlock = smoothstep(0.05, 0.25, max(dstMount, midMount));
        pomUv = mix(pomUv, surface, mountBlock);
      }
    }
    if (uTransparentFront == 1) {
      // Fade POM displacement cleanly at die-cut cutout borders so the outer silhouette never shifts or shows black fringes.
      float sourceCoverage = min(coverage, sampleAlbedoTexel(pomUv).a);
      pomUv = mix(baseUv, pomUv, smoothstep(0.88, 0.995, sourceCoverage));
      if (sampleAlbedoTexel(pomUv).a < 0.7) pomUv = baseUv;
    }

#endif
    // The touch/low-precision shader keeps the composited print in place.
    // Its normals, relief shadows and angle-dependent foil still respond.
    float hitDepth = sampleDepth(pomUv);
    vec3 albedo = sampleAlbedo(pomUv);
    vec3 rawN   = sampleNormalRaw(pomUv);
    float mask  = sampleMask(pomUv);
    float isPortrait = uProtectedDetail == 1 ? (1.0 - anchor) * smoothstep(0.25, 0.65, mask) : 0.0;

    vec3 N = normalize(vec3((rawN.xy * 2.0 - 1.0) * uNormalScale, max(rawN.z * 2.0 - 1.0, 0.15)));

    vec3 surfPos = vec3(centered.x * 2.0, centered.y * 2.0, (hitDepth - 0.45) * 0.42);
    vec3 toLight = uLightPos - surfPos;
    float dist = length(toLight);
    vec3 L = toLight / max(dist, 0.001);

    float atten = 1.0 / (1.0 + 0.14 * dist * dist);
    float spotBeam = 1.0 - smoothstep(0.25, 3.10, dist) * 0.42;

    float NdotL = max(dot(N, L), 0.0);
    float wrapDiff = clamp((dot(N, L) + 0.28) / 1.28, 0.0, 1.0);
    float shadow = bananaReliefShadow(pomUv, hitDepth, L, uDepth * rev);

    float luma = dot(albedo, vec3(0.299, 0.587, 0.114));
    float maxC = max(albedo.r, max(albedo.g, albedo.b));
    float minC = min(albedo.r, min(albedo.g, albedo.b));
    float sat  = (maxC - minC) / (maxC + 0.001);
    float armorMetal = clamp(mask * (0.48 + 0.52 * smoothstep(0.18, 0.78, luma)) * uMetallic, 0.0, 1.0);
    armorMetal *= mix(1.0, 0.24, isPortrait);
    float roughness  = mix(0.46, 0.17, armorMetal);

    float specBroad = ggxSpecular(N, Vb, L, roughness);
    float specSharp = ggxSpecular(N, Vb, L, 0.09) * 0.45;
    vec3 specTint   = mix(vec3(1.0), albedo * 1.45 + 0.25, armorMetal * 0.62);
    vec3 specular   = (specBroad * 0.65 + specSharp * (0.35 + 0.65 * armorMetal)) * specTint * uLightColor * NdotL * shadow;
    specular *= mix(1.0, 0.34, isPortrait);

    float fresnel = pow(max(1.0 - clamp(dot(N, Vb), 0.0, 1.0), 1e-4), 3.1);
    vec3 rimDir = normalize(vec3(-uLightPos.x, -uLightPos.y * 0.6, 0.65));
    float rimAlign = clamp(dot(N, rimDir) * 0.5 + 0.5, 0.0, 1.0);
    vec3 rimLight = uRimColor * fresnel * (0.28 + 0.72 * rimAlign) * (0.35 + 0.65 * mask) * uLightPower * 0.55;

    if (uDebugMode == 6) {
      vec3 clayBase = mix(vec3(0.42, 0.44, 0.48), vec3(0.76, 0.78, 0.84), mask);
      vec3 clay = clayBase * (0.22 + wrapDiff * shadow * uLightPower * atten * 0.95)
                + vec3(1.0, 0.96, 0.90) * (specBroad * 0.55 + specSharp * 0.4) * NdotL * shadow * atten
                + rimLight * 0.8;
      clay = clay / (clay + vec3(0.65));
      vec3 clayOut = pow(max(clay, vec3(1e-4)), vec3(0.95));
      if (lensOpen > 0.005) {
        float bRing = 1.0 - smoothstep(0.0012, 0.0045, abs(rLens - lensR));
        clayOut = mix(clayOut, vec3(0.85, 0.92, 1.0), bRing * 0.9);
      }
      gl_FragColor = vec4(clayOut, 1.0);
      return;
    }

    vec3 keyDiff = uLightColor * wrapDiff * shadow * atten * spotBeam * uLightPower;
    float effAmbient = mix(uAmbient, max(uAmbient, 0.56), max(isPortrait, anchor * 0.72));
    vec3 litColor = albedo * (effAmbient + keyDiff * 0.86) + specular * atten * uLightPower * 0.72 + rimLight;

    vec3 foilGlow = vec3(0.0);
    if (uFoil > 0.001 && uFoilMode != 3) {
      vec3 H = normalize(Vb + L);
      float ndh = max(dot(N, H), 0.0);
      float inkGuard = 0.24 + 0.76 * smoothstep(0.06, 0.48, luma);
      float diag = dot(pomUv, vec2(0.72, 0.69));
      float normalWarp = dot(N.xy, vec2(0.85, -0.70));
      float phase = diag * 1.65 + normalWarp * 0.95 + uTilt.x * 1.55 - uTilt.y * 1.25;

      if (uFoilMode == 0) {
        vec3 rainbow = holoSpectrum(phase);
        rainbow = mix(vec3(dot(rainbow, vec3(0.333))), rainbow, 1.25);
        float d1 = diag - 0.52 + uTilt.x * 0.36 - uTilt.y * 0.28;
        float beam1 = exp(-d1 * d1 * 26.0);
        float d2 = diag - 0.18 + uTilt.x * 0.28 - uTilt.y * 0.20;
        float beam2 = exp(-d2 * d2 * 38.0) * 0.55;
        float bgRibbon = (1.0 - mask * 0.78) * (0.08 + 0.92 * (beam1 + beam2));
        float ridgeCatch = pow(max(ndh, 1e-4), 11.0) * 1.15 + fresnel * 0.62 + smoothstep(0.55, 0.95, sat) * beam1 * 0.28;
        float armorFoil = mask * ridgeCatch * (0.45 + 0.55 * armorMetal);
        armorFoil *= mix(1.0, 0.32, isPortrait);
        float sparkle = bananaCosmosSparkle(pomUv, uTilt, mask * 0.65) * (0.45 + 0.55 * beam1);
        vec3 prism = rainbow * (bgRibbon * 0.62 + armorFoil * 0.95) * mix(vec3(1.0), albedo * 1.5 + 0.25, 0.38);
        foilGlow = prism * inkGuard + mix(vec3(1.0), rainbow, 0.5) * sparkle * 0.75;
      } else if (uFoilMode == 1) {
        vec3 opal = holoSpectrum(phase * 0.85 + 0.18);
        float stars = bananaCosmosSparkle(pomUv, uTilt, mask * 0.55);
        float sweepDist = diag - 0.5 + uTilt.x * 0.34 - uTilt.y * 0.26;
        float sweep = exp(-sweepDist * sweepDist * 20.0);
        foilGlow = mix(vec3(1.0, 0.98, 0.92), opal, 0.45) * stars * 1.45
                 + opal * (sweep * (1.0 - mask * 0.65) * 0.34 + fresnel * 0.42) * inkGuard;
      } else if (uFoilMode == 2) {
        float fineBrushed = 0.86 + 0.14 * sin((pomUv.x * 520.0 - pomUv.y * 260.0) + N.x * 18.0);
        vec3 gold = mix(vec3(1.0, 0.76, 0.28), vec3(1.0, 0.95, 0.72), pow(max(ndh, 1e-4), 5.0));
        float sheenDist = diag - 0.5 + uTilt.x * 0.38 - uTilt.y * 0.28;
        float sheen = exp(-sheenDist * sheenDist * 22.0);
        foilGlow = gold * ((sheen * 0.75 + pow(max(ndh, 1e-4), 10.0) * 1.05) * fineBrushed + fresnel * 0.45) * (0.42 + 0.58 * mask) * inkGuard;
      } else if (uFoilMode == 4) {
        float ridges = sarMicroEtch(pomUv, hitDepth, N.xy, mask, quadAspect, inLens, uTilt);
        float etch = sqrt(clamp(uEtch / 1.2, 0.0, 1.0));
        vec3 tint = mix(vec3(1.0, 0.93, 0.82), holoSpectrum(phase), 0.52);
        foilGlow = tint * (0.42 + 2.25 * ridges * etch) * (pow(max(ndh, 1e-4), 10.0) + fresnel * 0.45) * inkGuard;
      }

      if (uFoilMode == 1 || uFoilMode == 2 || uFoilMode == 4) {
        foilGlow *= mix(1.0, 0.45, isPortrait);
      }
      float angleWake = clamp(0.24 + length(uTilt) * 1.0 + pow(max(ndh, 1e-4), 4.0) * 0.52, 0.0, 1.35);
      litColor += foilGlow * uFoil * angleWake * 0.62;
    }

    vec3 cardN = normalize(vec3(uTilt.x * 0.08, -uTilt.y * 0.08, 1.0));
    float glaze = pow(max(dot(cardN, normalize(Vb + L)), 1e-4), 54.0) * 0.22 * uLightPower;
    litColor += mix(vec3(1.0), holoSpectrum(uTilt.x + baseUv.y), uFoil * 0.28) * glaze;

    if (uProtectedDetail == 1 && wall > 0.01) {
      vec3 sideWall = mix(
        vec3(0.10, 0.085, 0.13),
        uLightColor * vec3(0.82, 0.70, 0.58) + uRimColor * 0.22,
        0.20 + 0.60 * max(0.0, dot(normalize(vec3(-tiltRay, 0.14)), L))
      );
      litColor = mix(litColor, sideWall, wall * 0.92);
    }
    if (uProtectedDetail == 1) {
      litColor *= mix(1.0, shadow, 0.54);
    }
    litColor = max(vec3(0.0), litColor);
    litColor = (litColor * (2.51 * litColor + 0.03)) / (litColor * (2.43 * litColor + 0.59) + 0.14);
    litColor = mix(albedo * 0.25 + litColor * 0.75, litColor, 0.82);
    litColor = mix(litColor, albedo, printWeight);

    if (uTransparentFront == 0) {
      float frameRim = 1.0 - smoothstep(0.004, 0.022, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
      litColor += mix(vec3(0.95, 0.86, 0.66), uRimColor, 0.45) * frameRim * (0.22 + 0.35 * min(length(uTilt), 1.2)) * rev;
    }

    vec3 finalColor = finishPreview(sampleAlbedo(baseUv), litColor, rev, printWeight,
                                    quadAspect, lensOpen, rLens, lensR, dLensVec);
    gl_FragColor = facePixel(finalColor, coverage);
    return;
  }

#endif
#if !defined(RELIGHT_BANANA_PBR) && !defined(RELIGHT_LAYER_DIAGNOSTIC)
  // SGM packs rigid frame/badges and print coverage into Q4.gb. Do not
  // infer these channels from external grayscale material masks.
  vec2 tiltRay = vec2(-uTilt.x / max(quadAspect, 0.5), uTilt.y);
  vec2 surface = baseUv;
  float wall = 0.0;
  bool mounted = uProtectedDetail == 1 && uTransparentFront == 1 && uMaterialMap == 1;
#ifndef RELIGHT_STABLE_PRINT
  if (mounted && dot(tiltRay,tiltRay) > 0.00001 && uDepth * rev > 0.0) {
    vec2 ray = tiltRay * (0.42 * uDepth * rev);
    ray *= inversesqrt(1.0 + dot(ray,ray) / 0.00062);
    surface = projectMount(baseUv, ray, wall);
  }
#endif
  vec2 protection = uProtectedDetail == 1 ? mountAndInk(surface) : vec2(0.0);
  float anchor = smoothstep(0.02, mounted ? 0.28 : 0.80, max(protection.x, protection.y));
  float printWeight = smoothstep(0.01, 0.70, protection.y);
#ifdef RELIGHT_STABLE_PRINT
  vec2 pomUv = baseUv;
#else
  vec2 pomUv = parallaxOcclusion(surface, tiltRay, uDepth * rev, anchor);
  if (uTransparentFront == 1) {
    // Fade displacement where either endpoint approaches a cutout.
    float sourceCoverage = min(coverage, sampleAlbedoTexel(pomUv).a);
    pomUv = mix(baseUv, pomUv, smoothstep(0.88, 0.995, sourceCoverage));
    if (sampleAlbedoTexel(pomUv).a < 0.7) pomUv = vUv;
  }
#endif
  float hitDepth = sampleDepth(pomUv);
  vec3 albedo = sampleAlbedo(pomUv);
  float mask = sampleMask(pomUv);

  // Roll off extreme Sobel gradients without reversing Q3's OpenGL Y axis.
  vec3 rawN = sampleNormalRaw(pomUv) * 2.0 - 1.0;
  vec2 slope = rawN.xy * uNormalScale / max(rawN.z, 0.42);
  slope *= inversesqrt(1.0 + dot(slope, slope) * mix(1.25, 0.65, anchor));
  vec3 N = normalize(vec3(slope * (1.0 - printWeight), 1.0));

  vec3 surfPos = vec3(centered.x * 2.0 * quadAspect, centered.y * 2.0, (hitDepth - 0.45) * 0.42);
  vec3 toLight = uLightPos - surfPos;
  float dist = length(toLight);
  vec3 L = toLight / max(dist, 0.001);

  float atten = 1.0 / (1.0 + 0.22 * dist * dist);
  float spotBeam = 1.0 - smoothstep(0.15, 2.45, dist) * 0.65;

  float NdotL = max(dot(N, L), 0.0);
  float wrapDiff = clamp((dot(N, L) + 0.28) / 1.28, 0.0, 1.0);
  float shadow = reliefShadow(pomUv, hitDepth, L, uDepth * rev);

  float luma = dot(albedo, vec3(0.299, 0.587, 0.114));
  float slopeMag  = length(N.xy);
  float bevelMask = smoothstep(0.14, 0.68, slopeMag);
  float inkGuard  = smoothstep(0.05, 0.24, luma);
  float hiGuard   = 1.0 - smoothstep(0.79, 0.97, luma) * 0.80;

  // Porcelain skin detector prevents plastic oil spots on smooth character faces/cheeks
  float skinHue = step(albedo.g, albedo.r) * step(albedo.b, albedo.g)
                * (1.0 - smoothstep(0.14, 0.34, albedo.r - albedo.b))
                * smoothstep(0.38, 0.84, luma);
  float skinGuard  = clamp(skinHue * (1.0 - smoothstep(0.18, 0.36, slopeMag)), 0.0, 1.0);
  float specSafety = 1.0 - skinGuard * 0.82;

  vec3 rimDir   = normalize(vec3(-uLightPos.x, -uLightPos.y * 0.6, 0.65));
  float rimAlign = clamp(dot(N, rimDir) * 0.5 + 0.5, 0.0, 1.0);
  float fresnel  = pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 1e-4), 3.2);

  if (uDebugMode == 6) {
    float clayMetal = clamp(mask * (0.35 + 0.65 * bevelMask) * uMetallic, 0.0, 1.0);
    float claySpecB = ggxSpecular(N, V, L, mix(0.42, 0.16, clayMetal));
    float claySpecS = ggxSpecular(N, V, L, 0.09) * 0.42;
    vec3 clayBase = mix(vec3(0.40, 0.42, 0.47), vec3(0.75, 0.78, 0.84), mask);
    vec3 clay = clayBase * (0.24 + wrapDiff * shadow * uLightPower * atten * 0.96)
              + vec3(1.0, 0.96, 0.90) * (claySpecB * 0.5 + claySpecS * 0.4) * NdotL * shadow * atten
              + uRimColor * fresnel * (0.3 + 0.7 * rimAlign) * (0.35 + 0.65 * mask) * 0.38;
    clay = clay / (clay + vec3(0.68));
    vec3 clayOut = pow(max(clay, vec3(1e-4)), vec3(0.95));
    if (lensOpen > 0.005) {
      float bRing = 1.0 - smoothstep(0.0012, 0.0045, abs(rLens - lensR));
      clayOut = mix(clayOut, vec3(0.85, 0.92, 1.0), bRing * 0.9);
    }
    gl_FragColor = vec4(clayOut, 1.0);
    return;
  }

  // Preserve the source artwork as the diffuse print. Only the lighting
  // contrast and finish strength differ between collector and matte stock.
  bool matte = uRenderStyle == 1;
  float wake = smoothstep(0.03, 0.60, length(uTilt) + 0.4 * length(uLightPos.xy - vec2(0.93, 0.96)));
  float fill = clamp(0.66 + 0.32 * uAmbient, 0.60, 0.98);
  float key = clamp(0.94 + 0.19 * uLightPower * atten * spotBeam, 0.88, 1.14);
  float sculpt = mix(fill, key, smoothstep(-0.22, 0.92, dot(N, L)));
  sculpt *= mix(0.955, 1.025, smoothstep(0.08, 0.82, hitDepth));
  float contrast = (matte ? 0.48 : 0.86) * mix(1.0, 0.5, anchor);
  vec3 shadedColor = albedo * mix(1.0, sculpt, contrast * hiGuard);

  // One bounded specular response, not independent overlaid glass, varnish
  // and metal highlights. Give the rigid frame more polish than the portrait.
  float metal = clamp(mask * (0.08 + 0.92 * bevelMask) * uMetallic * mix(0.42, 1.0, anchor), 0.0, 1.0);
  float spec = ggxSpecular(N, V, L, mix(0.43, 0.23, metal));
  spec = spec / (1.0 + 2.5 * spec);
  float glint = spec * NdotL * uLightPower * atten * shadow * (0.14 + metal);
  float rim = fresnel * (0.18 + 0.82 * rimAlign) * (0.12 + 0.54 * bevelMask);
  vec3 finish = uLightColor * glint + uRimColor * rim;

  // The print and the foil are separate surfaces. Keep the reflection in
  // card space and sample both coverages so displaced ink cannot pick up a
  // second, stationary outline. Legacy grayscale sheets have no Q2.gb data.
  vec3 film = vec3(0.0);
  if (uFoilMode != 3 && uFoil > 0.001) {
    float coverage = mix(0.80, 0.04 + 0.20 * bevelMask, mask);
    coverage = mix(coverage, 0.48 + 0.34 * bevelMask, anchor);
    float roughness = mix(0.37, 0.25, anchor);
    if (uMaterialMap == 1) {
      vec2 stock = texture2D(uTex, qUv(surface, vec2(1.0, 1.0))).gb;
      float moved = texture2D(uTex, qUv(pomUv, vec2(1.0, 1.0))).g;
      coverage = min(stock.x, moved);
      roughness = stock.y;
    }
    float polish = 1.0 - smoothstep(0.12, 0.82, roughness);
    float safe = inkGuard * hiGuard * (1.0 - printWeight);
    safe *= uMaterialMap == 1 ? 1.0 : specSafety;

    // The reflected strip crosses the card with tilt. A softer diffraction
    // order either side catches the small patches visible around the artwork.
    vec2 plate = (baseUv - 0.5) * vec2(quadAspect, 1.0);
    float turn = dot(uTilt, vec2(0.31, -0.24));
    float lightShift = dot(uLightPos.xy - vec2(0.93, 0.96), vec2(0.036, -0.027));
    float track = dot(plate, vec2(0.80, 0.60)) - 0.085 + turn + lightShift;
    float side = abs(track) - 0.32;
    float width = mix(80.0, 220.0, polish);
    float ribbon = exp(-track * track * width) + 0.46 * exp(-side * side * width);
    float specLine = exp(-track * track * width * 12.0);

    // The grooves stay bonded to the foil; only their optical response
    // changes with the angle. No clock-driven movement on a resting card.
    float crossAxis = dot(plate, vec2(-0.60, 0.80));
    float grooves = sin(crossAxis * 340.0 + sin(plate.x * 22.0) * 1.5 + turn * 13.0);
    float etch = sqrt(clamp(uEtch / 1.2, 0.0, 1.0));
    float grain = 1.0 + etch * (0.52 * grooves + 0.24 * sin(crossAxis * 174.0 - turn * 9.0));
    float phase = track * 4.25 + turn * 1.70 + 0.035 * grooves * etch + 0.08 * dot(N.xy, vec2(0.7, -0.6));
    vec3 tint = holoSpectrum(phase);
    vec3 silver = mix(uLightColor, vec3(1.0), 0.72);
    float reflection = ribbon * grain;
    if ((uFoilMode == 0 || uFoilMode == 1) && coverage * safe > 0.001) {
      float stars = cosmosSparkle(baseUv, uTilt, mask, quadAspect);
      tint = mix(tint, silver, min(0.80, stars));
      reflection += 2.1 * stars * (0.62 + ribbon);
    } else if (uFoilMode == 2) {
      tint = mix(vec3(1.0, 0.57, 0.10), vec3(1.0, 0.91, 0.55), 0.5 + 0.5 * cos(phase * 5.0));
    } else if (uFoilMode == 4) {
      float ridges = sarMicroEtch(baseUv, hitDepth, N.xy, mask, quadAspect, inLens, uTilt);
      tint = mix(vec3(1.0, 0.93, 0.82), tint, 0.52);
      reflection *= 0.42 + 2.25 * ridges * etch;
    }

    // A faint iridescent ground remains visible at rest. During tilt the
    // broad color lobe crosses the stock ahead of the narrow silver line.
    float strength = coverage * safe * uFoil * (matte ? 0.84 : 1.12);
    vec3 undertone = vec3(0.0);
    if (uFoilMode == 0 || uFoilMode == 1) {
      float lobe = exp(-track * track * 9.0);
      float basePhase = dot(plate, vec2(1.78, 1.23)) + turn * 1.8 + lightShift + 0.02 * etch * grooves;
      undertone = holoSpectrum(basePhase) * (0.34 + 0.36 * lobe);
    }
    strength *= 0.16 + 0.84 * wake;
    float catchLight = specLine * polish * 0.34 + metal * (spec + 0.28 * fresnel);
    film = strength * (tint * reflection * (0.90 + polish) + silver * catchLight + undertone);
    // A small subtractive tint keeps spectral color on bright stock where
    // additive reflection alone would bleach everything to white.
    shadedColor *= 1.0 - (1.0 - tint) * min(0.16, 0.32 * strength * reflection);
  }

  // Add only into remaining headroom, never tone-map the original whites.
  finish *= (matte ? 0.44 : 1.0) * inkGuard * hiGuard * specSafety;
  finish += film;
  shadedColor = clamp(shadedColor, 0.0, 1.0);
  shadedColor += (1.0 - shadedColor) * finish / (1.0 + finish);

  // Flat 2D reference (for 2D->3D awakening wave & live 2D|3D split comparison)
  vec3 flat2D = sampleAlbedo(baseUv);
  shadedColor *= mix(1.0, shadow, mounted ? 0.82 : 0.36);
  shadedColor = mix(shadedColor, albedo, printWeight);
  vec3 bevel = mix(vec3(0.092,0.074,0.105), uLightColor * vec3(0.76,0.62,0.51),
    0.18 + 0.54 * max(0.0, dot(normalize(vec3(-tiltRay,0.1)),L)));
  shadedColor = mix(shadedColor, bevel, wall);
  vec3 finalColor = finishPreview(flat2D, shadedColor, rev, printWeight,
                                  quadAspect, lensOpen, rLens, lensR, dLensVec);
  gl_FragColor = facePixel(finalColor, coverage);
#endif
}
`;

// 4 Built-In Collector Card Backs (Zero-Dependency Procedural SVG + Dynamic Holo Glare)
const CARD_BACKS = {
  gemini: `
<svg class="back-art" viewBox="0 0 400 600" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
  <defs>
    <radialGradient id="gmBg" cx="50%" cy="47%" r="68%">
      <stop offset="0%" stop-color="#172b5e"/>
      <stop offset="46%" stop-color="#0b132b"/>
      <stop offset="100%" stop-color="#040712"/>
    </radialGradient>
    <radialGradient id="gmGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.52"/>
      <stop offset="42%" stop-color="#9b72cb" stop-opacity="0.24"/>
      <stop offset="75%" stop-color="#d96570" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gmStar" x1="10%" y1="8%" x2="92%" y2="92%">
      <stop offset="0%" stop-color="#a8e6ff"/>
      <stop offset="22%" stop-color="#4796e3"/>
      <stop offset="52%" stop-color="#9177c7"/>
      <stop offset="78%" stop-color="#da6678"/>
      <stop offset="100%" stop-color="#ffd599"/>
    </linearGradient>
    <linearGradient id="gmFrame" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#7cd4ff"/>
      <stop offset="35%" stop-color="#6d83f2"/>
      <stop offset="70%" stop-color="#c37ae0"/>
      <stop offset="100%" stop-color="#ffd696"/>
    </linearGradient>
    <linearGradient id="gmOrbit" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#5ec8ff" stop-opacity="0.1"/>
      <stop offset="50%" stop-color="#b794ff" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#ff9ea8" stop-opacity="0.15"/>
    </linearGradient>
    <pattern id="gmDots" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="10" cy="10" r="0.85" fill="rgba(148,197,255,0.16)"/>
      <path d="M0 10 H20 M10 0 V20" stroke="rgba(116,158,255,0.045)" stroke-width="0.6"/>
    </pattern>
  </defs>

  <rect width="400" height="600" fill="url(#gmBg)"/>
  <rect width="400" height="600" fill="url(#gmDots)"/>

  <g transform="translate(200, 290)" stroke="url(#gmFrame)" opacity="0.16" stroke-width="1">
    <line x1="0" y1="-210" x2="0" y2="210"/>
    <line x1="-165" y1="0" x2="165" y2="0"/>
    <line x1="-130" y1="-130" x2="130" y2="130"/>
    <line x1="130" y1="-130" x2="-130" y2="130"/>
  </g>

  <rect x="16" y="16" width="368" height="568" rx="18" fill="none" stroke="url(#gmFrame)" stroke-width="2.2" opacity="0.92"/>
  <rect x="26" y="26" width="348" height="548" rx="13" fill="none" stroke="url(#gmFrame)" stroke-width="0.9" opacity="0.48"/>

  <g fill="url(#gmFrame)" opacity="0.9">
    <path d="M44,34 C44.5,41 47,43.5 54,44 C47,44.5 44.5,47 44,54 C43.5,47 41,44.5 34,44 C41,43.5 43.5,41 44,34 Z"/>
    <path d="M356,34 C356.5,41 359,43.5 366,44 C359,44.5 356.5,47 356,54 C355.5,47 353,44.5 346,44 C353,43.5 355.5,41 356,34 Z"/>
    <path d="M44,546 C44.5,553 47,555.5 54,556 C47,556.5 44.5,559 44,566 C43.5,559 41,556.5 34,556 C41,555.5 43.5,553 44,546 Z"/>
    <path d="M356,546 C356.5,553 359,555.5 366,556 C359,556.5 356.5,559 356,566 C355.5,559 353,556.5 346,556 C353,555.5 355.5,553 356,546 Z"/>
  </g>

  <g transform="translate(200, 290)">
    <circle r="158" fill="url(#gmGlow)"/>
    <circle r="136" fill="none" stroke="url(#gmFrame)" stroke-width="1.0" opacity="0.34"/>
    <circle r="122" fill="none" stroke="url(#gmFrame)" stroke-width="1.7" opacity="0.72"/>
    <circle r="112" fill="none" stroke="#9acdff" stroke-width="0.8" stroke-dasharray="2 6" opacity="0.58"/>
    <ellipse rx="146" ry="54" transform="rotate(-28)" fill="none" stroke="url(#gmOrbit)" stroke-width="1.35"/>
    <ellipse rx="146" ry="54" transform="rotate(28)" fill="none" stroke="url(#gmOrbit)" stroke-width="1.1" opacity="0.75"/>

    <circle cx="-116" cy="-54" r="3.2" fill="#8ae2ff"/>
    <circle cx="118" cy="52" r="2.8" fill="#ffb899"/>
    <circle cx="0" cy="-122" r="3.5" fill="#e5f4ff"/>
    <circle cx="0" cy="122" r="3.5" fill="#ffd99e"/>

    <path d="M0,-106 C5,-36 36,-5 106,0 C36,5 5,36 0,106 C-5,36 -36,5 -106,0 C-36,-5 -5,-36 0,-106 Z"
          fill="rgba(116,166,255,0.14)" stroke="url(#gmFrame)" stroke-width="1.2" opacity="0.78"/>
    <path d="M0,-90 C3,-29 29,-3 90,0 C29,3 3,29 0,90 C-3,29 -29,3 -90,0 C-29,-3 -3,-29 0,-90 Z"
          fill="url(#gmStar)" stroke="rgba(255,255,255,0.72)" stroke-width="1.6"/>
    <path d="M0,-90 C3,-29 29,-3 90,0 L0,0 Z" fill="rgba(255,255,255,0.22)"/>
    <path d="M0,90 C-3,29 -29,3 -90,0 L0,0 Z" fill="rgba(8,14,38,0.24)"/>
    <path d="M0,-50 C2,-16 16,-2 50,0 C16,2 2,16 0,50 C-2,16 -16,2 -50,0 C-16,-2 -2,-16 0,-50 Z"
          fill="rgba(255,255,255,0.24)" stroke="rgba(255,255,255,0.55)" stroke-width="0.9"/>
    <circle r="7" fill="#ffffff" opacity="0.95"/>

    <g transform="translate(76, -74) scale(0.28)">
      <path d="M0,-90 C3,-29 29,-3 90,0 C29,3 3,29 0,90 C-3,29 -29,3 -90,0 C-29,-3 -3,-29 0,-90 Z"
            fill="#b8ecff" stroke="#ffffff" stroke-width="3"/>
    </g>
    <g transform="translate(-80, 72) scale(0.2)">
      <path d="M0,-90 C3,-29 29,-3 90,0 C29,3 3,29 0,90 C-3,29 -29,3 -90,0 C-29,-3 -3,-29 0,-90 Z"
            fill="#ffcaa8" stroke="#ffffff" stroke-width="3"/>
    </g>
  </g>

  <g text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Inter, sans-serif">
    <text x="200" y="76" font-size="11.5" font-weight="800" letter-spacing="4.4" fill="#dcedff">GEMINI NANO BANANA 3</text>
    <text x="200" y="96" font-size="8.5" font-weight="600" letter-spacing="3.6" fill="#89b8ff" opacity="0.86">SINGLE-IMAGE 2×2 G-BUFFER</text>
    <text x="200" y="494" font-size="11" font-weight="700" letter-spacing="5.2" fill="#f7deb0">BANANA RELIGHT CARD</text>
    <text x="200" y="514" font-size="8.5" font-weight="600" letter-spacing="3.2" fill="#a8c2f0" opacity="0.78">POM 3D · GGX PBR · ZERO-DEP WEBGL</text>
  </g>
</svg>`,

  astrolabe: `
<svg class="back-art" viewBox="0 0 400 600" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
  <defs>
    <radialGradient id="asBg" cx="50%" cy="46%" r="65%">
      <stop offset="0%" stop-color="#192440"/>
      <stop offset="55%" stop-color="#0b1122"/>
      <stop offset="100%" stop-color="#050710"/>
    </radialGradient>
    <linearGradient id="asGold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff0c2"/>
      <stop offset="30%" stop-color="#e3b659"/>
      <stop offset="65%" stop-color="#a87928"/>
      <stop offset="100%" stop-color="#ffe7a3"/>
    </linearGradient>
    <linearGradient id="asPrism" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#7cebff"/>
      <stop offset="50%" stop-color="#ffe39e"/>
      <stop offset="100%" stop-color="#c38bff"/>
    </linearGradient>
    <pattern id="asGuilloche" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M0 12 Q6 0 12 12 T24 12 M0 24 Q6 12 12 24 T24 24" fill="none" stroke="rgba(227,182,89,0.1)" stroke-width="0.9"/>
      <path d="M12 0 Q0 6 12 12 T12 24" fill="none" stroke="rgba(124,235,255,0.06)" stroke-width="0.7"/>
    </pattern>
  </defs>
  <rect width="400" height="600" fill="url(#asBg)"/>
  <rect width="400" height="600" fill="url(#asGuilloche)"/>
  <rect x="16" y="16" width="368" height="568" rx="18" fill="none" stroke="url(#asGold)" stroke-width="2.2" opacity="0.9"/>
  <rect x="26" y="26" width="348" height="548" rx="13" fill="none" stroke="url(#asGold)" stroke-width="0.9" stroke-dasharray="4 3" opacity="0.65"/>
  <g stroke="url(#asGold)" fill="none" stroke-width="1.5" opacity="0.88">
    <path d="M26 70 L26 36 Q26 26 36 26 L70 26 M34 56 L34 34 L56 34"/>
    <path d="M374 70 L374 36 Q374 26 364 26 L330 26 M366 56 L366 34 L344 34"/>
    <path d="M26 530 L26 564 Q26 574 36 574 L70 574 M34 544 L34 566 L56 566"/>
    <path d="M374 530 L374 564 Q374 574 364 574 L330 574 M366 544 L366 566 L344 566"/>
  </g>
  <g transform="translate(200, 290)">
    <circle r="134" fill="none" stroke="url(#asGold)" stroke-width="1.2" opacity="0.4"/>
    <circle r="122" fill="none" stroke="url(#asGold)" stroke-width="2.2" opacity="0.85"/>
    <circle r="108" fill="none" stroke="url(#asPrism)" stroke-width="0.9" stroke-dasharray="2 5" opacity="0.72"/>
    <circle r="86" fill="rgba(10,16,32,0.55)" stroke="url(#asGold)" stroke-width="1.6" opacity="0.9"/>
    <g stroke="url(#asGold)" stroke-width="1.1" opacity="0.55">
      <line x1="0" y1="-134" x2="0" y2="134"/>
      <line x1="-134" y1="0" x2="134" y2="0"/>
      <line x1="-94" y1="-94" x2="94" y2="94"/>
      <line x1="94" y1="-94" x2="-94" y2="94"/>
    </g>
    <polygon points="0,-102 18,-22 102,0 18,22 0,102 -18,22 -102,0 -18,-22" fill="rgba(227,182,89,0.14)" stroke="url(#asGold)" stroke-width="1.8"/>
    <polygon points="0,-68 48,0 0,68 -48,0" fill="rgba(124,235,255,0.10)" stroke="url(#asPrism)" stroke-width="1.6"/>
    <polygon points="0,-38 26,0 0,38 -26,0" fill="url(#asPrism)" opacity="0.88"/>
    <polygon points="0,-24 16,0 0,24 -16,0" fill="#091022"/>
    <circle r="6" fill="#fff4cf"/>
  </g>
  <g fill="#f7d78a" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Inter, sans-serif">
    <text x="200" y="76" font-size="11" font-weight="700" letter-spacing="5.5" opacity="0.95">G-BUFFER RELIGHT</text>
    <text x="200" y="96" font-size="8.5" font-weight="600" letter-spacing="3.5" opacity="0.74">POM 3D · GGX PBR · HOLO FOIL</text>
    <text x="200" y="492" font-size="11.5" font-weight="700" letter-spacing="4.2" opacity="0.98">GEMINI NANO BANANA 3</text>
    <text x="200" y="514" font-size="8.5" font-weight="600" letter-spacing="3.2" opacity="0.76">COLLECTOR EDITION · ZERO-DEP WEBGL</text>
  </g>
</svg>`,

  cyber: `
<svg class="back-art" viewBox="0 0 400 600" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
  <defs>
    <radialGradient id="cyBg" cx="50%" cy="48%" r="70%">
      <stop offset="0%" stop-color="#0d2938"/>
      <stop offset="52%" stop-color="#07111c"/>
      <stop offset="100%" stop-color="#03060c"/>
    </radialGradient>
    <linearGradient id="cyNeon" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4ef2e8"/>
      <stop offset="50%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#c084fc"/>
    </linearGradient>
    <pattern id="cyHex" width="28" height="48.5" patternUnits="userSpaceOnUse">
      <path d="M14 0 L28 8.08 L28 24.25 L14 32.33 L0 24.25 L0 8.08 Z M14 32.33 L14 48.5" fill="none" stroke="rgba(78,242,232,0.085)" stroke-width="0.8"/>
    </pattern>
  </defs>
  <rect width="400" height="600" fill="url(#cyBg)"/>
  <rect width="400" height="600" fill="url(#cyHex)"/>

  <path d="M36 16 H364 L384 36 V564 L364 584 H36 L16 564 V36 Z" fill="none" stroke="url(#cyNeon)" stroke-width="2" opacity="0.88"/>
  <path d="M44 26 H356 L374 44 V556 L356 574 H44 L26 556 V44 Z" fill="none" stroke="rgba(78,242,232,0.35)" stroke-width="1"/>

  <g stroke="#4ef2e8" stroke-width="2" fill="none" opacity="0.9">
    <path d="M34 62 V38 L44 34 H68"/>
    <path d="M366 62 V38 L356 34 H332"/>
    <path d="M34 538 V562 L44 566 H68"/>
    <path d="M366 538 V562 L356 566 H332"/>
  </g>

  <g stroke="url(#cyNeon)" stroke-width="1.1" fill="none" opacity="0.45">
    <path d="M200 108 V162 M200 418 V474"/>
    <path d="M126 130 H156 L172 150 M274 130 H244 L228 150"/>
    <path d="M126 452 H156 L172 432 M274 452 H244 L228 432"/>
    <circle cx="126" cy="130" r="2.5" fill="#4ef2e8"/>
    <circle cx="274" cy="130" r="2.5" fill="#c084fc"/>
    <circle cx="126" cy="452" r="2.5" fill="#4ef2e8"/>
    <circle cx="274" cy="452" r="2.5" fill="#c084fc"/>
  </g>

  <g transform="translate(200, 290)">
    <polygon points="0,-124 107,-62 107,62 0,124 -107,62 -107,-62" fill="rgba(8,22,36,0.65)" stroke="url(#cyNeon)" stroke-width="1.8"/>
    <polygon points="0,-104 90,-52 90,52 0,104 -90,52 -90,-52" fill="none" stroke="rgba(78,242,232,0.4)" stroke-width="1" stroke-dasharray="5 4"/>

    <polygon points="0,-78 68,-39 0,0 -68,-39" fill="rgba(78,242,232,0.18)" stroke="#67f5ec" stroke-width="1.6"/>
    <polygon points="-68,-39 0,0 0,78 -68,39" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="1.6"/>
    <polygon points="68,-39 0,0 0,78 68,39" fill="rgba(192,132,252,0.18)" stroke="#c084fc" stroke-width="1.6"/>

    <polygon points="0,-36 31,-18 0,0 -31,-18" fill="rgba(255,255,255,0.42)"/>
    <polygon points="-31,-18 0,0 0,36 -31,18" fill="rgba(78,242,232,0.34)"/>
    <polygon points="31,-18 0,0 0,36 31,18" fill="rgba(192,132,252,0.38)"/>
    <circle r="4.5" fill="#ffffff"/>
  </g>

  <g text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">
    <text x="200" y="72" font-size="11" font-weight="700" letter-spacing="4" fill="#6ff7ef">G-BUFFER // PRISM MATRIX</text>
    <text x="200" y="92" font-size="8.5" letter-spacing="2.6" fill="#7ec8f8" opacity="0.8">POM · GGX-BRDF · 2×2 G-BUFFER</text>
    <text x="200" y="502" font-size="11.5" font-weight="700" letter-spacing="3.5" fill="#e2f8ff">GEMINI NANO BANANA 3</text>
    <text x="200" y="522" font-size="8.5" letter-spacing="2.8" fill="#c79dff" opacity="0.85">WEBGL SHADER · ZERO DEPENDENCIES</text>
  </g>
</svg>`,

  sakura: `
<svg class="back-art" viewBox="0 0 400 600" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
  <defs>
    <radialGradient id="skBg" cx="50%" cy="46%" r="68%">
      <stop offset="0%" stop-color="#4e1022"/>
      <stop offset="52%" stop-color="#220710"/>
      <stop offset="100%" stop-color="#0d0307"/>
    </radialGradient>
    <linearGradient id="skGold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff3cc"/>
      <stop offset="35%" stop-color="#f0be63"/>
      <stop offset="70%" stop-color="#b87d2a"/>
      <stop offset="100%" stop-color="#ffe7a8"/>
    </linearGradient>
    <linearGradient id="skPetal" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffe2ea"/>
      <stop offset="55%" stop-color="#ff9eb8"/>
      <stop offset="100%" stop-color="#e35b7c"/>
    </linearGradient>
    <pattern id="skWaves" width="40" height="20" patternUnits="userSpaceOnUse">
      <path d="M0 20 A20 20 0 0 1 40 20 M6 20 A14 14 0 0 1 34 20 M12 20 A8 8 0 0 1 28 20" fill="none" stroke="rgba(240,190,99,0.14)" stroke-width="0.9"/>
      <path d="M-20 10 A20 20 0 0 1 20 10 M20 10 A20 20 0 0 1 60 10" fill="none" stroke="rgba(240,190,99,0.10)" stroke-width="0.9"/>
    </pattern>
  </defs>
  <rect width="400" height="600" fill="url(#skBg)"/>
  <rect width="400" height="600" fill="url(#skWaves)"/>

  <rect x="16" y="16" width="368" height="568" rx="18" fill="none" stroke="url(#skGold)" stroke-width="2.4" opacity="0.92"/>
  <rect x="26" y="26" width="348" height="548" rx="13" fill="none" stroke="url(#skGold)" stroke-width="1" opacity="0.65"/>

  <g stroke="url(#skGold)" fill="none" stroke-width="1.6" opacity="0.9">
    <path d="M32 68 V36 Q32 32 36 32 H68 M40 54 V40 H54"/>
    <path d="M368 68 V36 Q368 32 364 32 H332 M360 54 V40 H346"/>
    <path d="M32 532 V564 Q32 568 36 568 H68 M40 546 V560 H54"/>
    <path d="M368 532 V564 Q368 568 364 568 H332 M360 546 V560 H346"/>
  </g>

  <g transform="translate(200, 290)">
    <circle r="130" fill="none" stroke="url(#skGold)" stroke-width="1.1" opacity="0.45"/>
    <circle r="118" fill="rgba(24,4,10,0.52)" stroke="url(#skGold)" stroke-width="2.2" opacity="0.92"/>
    <circle r="106" fill="none" stroke="url(#skGold)" stroke-width="0.9" stroke-dasharray="3 4" opacity="0.72"/>

    <g fill="url(#skPetal)" stroke="url(#skGold)" stroke-width="1.5" opacity="0.92">
      <path d="M0,-12 C-18,-28 -26,-62 -8,-84 L0,-72 L8,-84 C26,-62 18,-28 0,-12 Z"/>
      <path d="M0,-12 C-18,-28 -26,-62 -8,-84 L0,-72 L8,-84 C26,-62 18,-28 0,-12 Z" transform="rotate(72)"/>
      <path d="M0,-12 C-18,-28 -26,-62 -8,-84 L0,-72 L8,-84 C26,-62 18,-28 0,-12 Z" transform="rotate(144)"/>
      <path d="M0,-12 C-18,-28 -26,-62 -8,-84 L0,-72 L8,-84 C26,-62 18,-28 0,-12 Z" transform="rotate(216)"/>
      <path d="M0,-12 C-18,-28 -26,-62 -8,-84 L0,-72 L8,-84 C26,-62 18,-28 0,-12 Z" transform="rotate(288)"/>
    </g>

    <circle r="20" fill="#230710" stroke="url(#skGold)" stroke-width="2"/>
    <circle r="8" fill="url(#skGold)"/>
    <g fill="#ffe8b0">
      <circle cx="0" cy="-28" r="2.2"/><circle cx="27" cy="-9" r="2.2"/>
      <circle cx="16" cy="23" r="2.2"/><circle cx="-16" cy="23" r="2.2"/>
      <circle cx="-27" cy="-9" r="2.2"/>
    </g>
  </g>

  <g fill="url(#skPetal)" opacity="0.62">
    <ellipse cx="96" cy="148" rx="9" ry="4.5" transform="rotate(-32 96 148)"/>
    <ellipse cx="312" cy="176" rx="8" ry="4" transform="rotate(28 312 176)"/>
    <ellipse cx="88" cy="418" rx="8.5" ry="4" transform="rotate(42 88 418)"/>
    <ellipse cx="308" cy="436" rx="9" ry="4.5" transform="rotate(-24 308 436)"/>
  </g>

  <g fill="#fce2a6" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, Inter, sans-serif">
    <text x="200" y="76" font-size="11" font-weight="700" letter-spacing="5.5" opacity="0.95">IMPERIAL FOIL EDITION</text>
    <text x="200" y="96" font-size="8.5" font-weight="600" letter-spacing="3.5" fill="#ffb8c8" opacity="0.82">SEIGAIHA GOLD · HOLO RELIGHT</text>
    <text x="200" y="494" font-size="11.5" font-weight="700" letter-spacing="4.2" opacity="0.98">GEMINI NANO BANANA 3</text>
    <text x="200" y="514" font-size="8.5" font-weight="600" letter-spacing="3.2" fill="#f2c48d" opacity="0.78">COLLECTOR SERIES · ZERO-DEP WEBGL</text>
  </g>
</svg>`,
};

const BACK_STYLE_KEYS = Object.keys(CARD_BACKS);
const FOIL_MAP = { prism: 0, cosmos: 1, gold: 2, pbr: 3, etch: 4 };
const FOIL_NAMES = ['prism', 'cosmos', 'gold', 'pbr', 'etch'];
const DEBUG_MAP = { final: 0, albedo: 1, depth: 2, normal: 3, mask: 4, quad: 5, clay: 6, compare: 7 };
const DEBUG_NAMES = ['final', 'albedo', 'depth', 'normal', 'mask', 'quad', 'clay', 'compare'];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function parseHexColor(hex, fallback) {
  if (!hex || typeof hex !== 'string') return fallback;
  const h = hex.replace('#', '').trim();
  if (h.length !== 6) return fallback;
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return fallback;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbToHex(rgb) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
  return `#${c(rgb[0])}${c(rgb[1])}${c(rgb[2])}`;
}

function boxBlurFloatFast(src, w, h, radius, passes = 2) {
  if (radius < 1) return new Float32Array(src);
  let cur = new Float32Array(src);
  const tmp = new Float32Array(w * h);
  const win = radius * 2 + 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += cur[row + (k < 0 ? 0 : k >= w ? w - 1 : k)];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / win;
        const addX = x + radius + 1 < w ? x + radius + 1 : w - 1;
        const remX = x - radius > 0 ? x - radius : 0;
        sum += cur[row + addX] - cur[row + remX];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[(k < 0 ? 0 : k >= h ? h - 1 : k) * w + x];
      for (let y = 0; y < h; y++) {
        cur[y * w + x] = sum / win;
        const addY = y + radius + 1 < h ? y + radius + 1 : h - 1;
        const remY = y - radius > 0 ? y - radius : 0;
        sum += tmp[addY * w + x] - tmp[remY * w + x];
      }
    }
  }
  return cur;
}

function dilateMaxFast(src, w, h, radius) {
  if (radius < 1) return new Float32Array(src);
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let m = 0;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      for (let k = x0; k <= x1; k++) {
        const v = src[row + k];
        if (v > m) m = v;
      }
      tmp[row + x] = m;
    }
  }
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let k = y0; k <= y1; k++) {
        const v = tmp[k * w + x];
        if (v > m) m = v;
      }
      out[y * w + x] = m;
    }
  }
  return out;
}

function percentileNormField(arr, loP = 0.01, hiP = 0.99) {
  const sample = [];
  const stride = Math.max(1, Math.floor(arr.length / 24000));
  for (let i = 0; i < arr.length; i += stride) sample.push(arr[i]);
  sample.sort((a, b) => a - b);
  const lo = sample[Math.floor(sample.length * loP)] ?? 0;
  const hi = sample[Math.floor(sample.length * hiP)] ?? 1;
  const span = Math.max(0.06, hi - lo);
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = clamp01((arr[i] - lo) / span);
  return out;
}

function detectCanvasGridBounds(data, W, H) {
  const rowStd = (y, x0, x1) => {
    let mean = 0;
    const cnt = Math.max(1, x1 - x0);
    for (let x = x0; x < x1; x += 2) {
      const p = (y * W + x) * 4;
      mean += (data[p] + data[p + 1] + data[p + 2]) / 3;
    }
    const samples = Math.max(1, Math.ceil(cnt / 2));
    mean /= samples;
    let v = 0;
    for (let x = x0; x < x1; x += 2) {
      const p = (y * W + x) * 4;
      const d = (data[p] + data[p + 1] + data[p + 2]) / 3 - mean;
      v += d * d;
    }
    return Math.sqrt(v / samples);
  };
  const colStd = (x, y0, y1) => {
    let mean = 0;
    const cnt = Math.max(1, y1 - y0);
    for (let y = y0; y < y1; y += 2) {
      const p = (y * W + x) * 4;
      mean += (data[p] + data[p + 1] + data[p + 2]) / 3;
    }
    const samples = Math.max(1, Math.ceil(cnt / 2));
    mean /= samples;
    let v = 0;
    for (let y = y0; y < y1; y += 2) {
      const p = (y * W + x) * 4;
      const d = (data[p] + data[p + 1] + data[p + 2]) / 3 - mean;
      v += d * d;
    }
    return Math.sqrt(v / samples);
  };

  const maxOX = Math.floor(W * 0.02);
  const maxOY = Math.floor(H * 0.02);
  const flatThresh = 6.5;
  let left = 0;
  while (left < maxOX && colStd(left, 0, H) < flatThresh) left++;
  let right = W - 1;
  while (right > W - 1 - maxOX && colStd(right, 0, H) < flatThresh) right--;
  let top = 0;
  while (top < maxOY && rowStd(top, 0, W) < flatThresh) top++;
  let bottom = H - 1;
  while (bottom > H - 1 - maxOY && rowStd(bottom, 0, W) < flatThresh) bottom--;

  const midX = Math.round((left + right) / 2);
  const midY = Math.round((top + bottom) / 2);
  const sX = Math.max(2, Math.floor(W * 0.01));
  const sY = Math.max(2, Math.floor(H * 0.01));
  let gx0 = midX, gx1 = midX;
  for (let x = midX; x >= midX - sX; x--) { if (colStd(x, top, bottom) < flatThresh) gx0 = x; else break; }
  for (let x = midX; x <= midX + sX; x++) { if (colStd(x, top, bottom) < flatThresh) gx1 = x + 1; else break; }
  let gy0 = midY, gy1 = midY;
  for (let y = midY; y >= midY - sY; y--) { if (rowStd(y, left, right) < flatThresh) gy0 = y; else break; }
  for (let y = midY; y <= midY + sY; y++) { if (rowStd(y, left, right) < flatThresh) gy1 = y + 1; else break; }

  const tx = gx1 - gx0 <= Math.floor(W * 0.015) ? { x0: gx0, x1: gx1 } : { x0: midX, x1: midX };
  const ty = gy1 - gy0 <= Math.floor(H * 0.015) ? { y0: gy0, y1: gy1 } : { y0: midY, y1: midY };
  const qW = Math.max(16, Math.min(tx.x0 - left, right + 1 - tx.x1));
  const qH = Math.max(16, Math.min(ty.y0 - top, bottom + 1 - ty.y1));

  return {
    qW, qH,
    rects: {
      q1: { x: left, y: top, w: qW, h: qH },
      q2: { x: tx.x1, y: top, w: qW, h: qH },
      q3: { x: left, y: ty.y1, w: qW, h: qH },
      q4: { x: tx.x1, y: ty.y1, w: qW, h: qH },
    },
  };
}

function browserAntiTearProcess(img) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  srcCtx.drawImage(img, 0, 0, srcW, srcH);

  const fullData = srcCtx.getImageData(0, 0, srcW, srcH).data;
  const grid = detectCanvasGridBounds(fullData, srcW, srcH);

  const scale = grid.qW > 720 ? 720 / grid.qW : 1;
  const qW = Math.max(32, Math.round(grid.qW * scale));
  const qH = Math.max(32, Math.round(grid.qH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = qW * 2;
  outCanvas.height = qH * 2;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const { q1, q2, q3, q4 } = grid.rects;
  ctx.drawImage(srcCanvas, q1.x, q1.y, q1.w, q1.h, 0, 0, qW, qH);
  ctx.drawImage(srcCanvas, q2.x, q2.y, q2.w, q2.h, qW, 0, qW, qH);
  ctx.drawImage(srcCanvas, q3.x, q3.y, q3.w, q3.h, 0, qH, qW, qH);
  ctx.drawImage(srcCanvas, q4.x, q4.y, q4.w, q4.h, qW, qH, qW, qH);
  // Immediately release temporary full-res Canvas2D backing store memory
  srcCanvas.width = 0;
  srcCanvas.height = 0;

  const dImg = ctx.getImageData(qW, 0, qW, qH);
  const nImg = ctx.getImageData(0, qH, qW, qH);
  const mImg = ctx.getImageData(qW, qH, qW, qH);
  const total = qW * qH;
  const rawDepth = new Float32Array(total);
  const rawMask = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    rawDepth[i] = (0.299 * dImg.data[p] + 0.587 * dImg.data[p + 1] + 0.114 * dImg.data[p + 2]) / 255;
    rawMask[i] = (0.299 * mImg.data[p] + 0.587 * mImg.data[p + 1] + 0.114 * mImg.data[p + 2]) / 255;
  }

  const normDepth = percentileNormField(rawDepth, 0.01, 0.99);
  const normMask = percentileNormField(rawMask, 0.02, 0.98);

  const grad = new Float32Array(total);
  for (let y = 1; y < qH - 1; y++) {
    for (let x = 1; x < qW - 1; x++) {
      const gx = normDepth[y * qW + x + 1] - normDepth[y * qW + x - 1];
      const gy = normDepth[(y + 1) * qW + x] - normDepth[(y - 1) * qW + x];
      grad[y * qW + x] = Math.hypot(gx, gy) * 2.0;
    }
  }

  const dilR = Math.max(2, Math.round(qW / 170));
  const dilated = dilateMaxFast(normDepth, qW, qH, dilR);
  const cushioned = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const cliffW = clamp01((grad[i] - 0.16) * 1.8) * 0.65;
    cushioned[i] = normDepth[i] * (1 - cliffW) + dilated[i] * cliffW;
  }

  const smoothR = Math.max(2, Math.round(qW / 160));
  const softBase = boxBlurFloatFast(cushioned, qW, qH, smoothR, 2);
  const wideBevel = boxBlurFloatFast(softBase, qW, qH, smoothR + 2, 2);
  const cliffMask = boxBlurFloatFast(
    Float32Array.from(grad, (g) => clamp01((g - 0.20) * 2.2)),
    qW, qH, Math.max(2, smoothR), 1
  );
  const softMask = boxBlurFloatFast(normMask, qW, qH, dilR, 2);

  const combined = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const bev = cliffMask[i] * 0.72;
    const hBev = softBase[i] * (1 - bev) + wideBevel[i] * bev;
    combined[i] = clamp01(hBev * 0.92 + softMask[i] * 0.12);
  }
  const finalDepth = percentileNormField(boxBlurFloatFast(combined, qW, qH, 1, 1), 0.005, 0.995);

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const dv = Math.round(finalDepth[i] * 255);
    dImg.data[p] = dImg.data[p + 1] = dImg.data[p + 2] = dv;
    dImg.data[p + 3] = 255;

    let nx = (nImg.data[p] / 255) * 2 - 1;
    let ny = (nImg.data[p + 1] / 255) * 2 - 1;
    let nz = Math.max(0.20, (nImg.data[p + 2] / 255) * 2 - 1);
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    nImg.data[p] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
    nImg.data[p + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
    nImg.data[p + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
    nImg.data[p + 3] = 255;
  }

  ctx.putImageData(dImg, qW, 0);
  ctx.putImageData(nImg, 0, qH);
  return outCanvas;
}

// Signed displacement from the closest front-facing full turn.
function wrapYaw(degrees) {
  return degrees - 360 * Math.round(degrees / 360);
}

class RelightCardElement extends HTMLElement {
  static observedAttributes = [
    'src', 'front-src', 'back-src', 'back-style', 'render-style', 'depth', 'normal-scale', 'light-intensity',
    'light-color', 'rim-color', 'ambient', 'metallic', 'shadow', 'foil', 'foil-mode', 'etch',
    'tilt-max', 'spin-mode', 'reveal', 'debug-mode', 'loupe', 'auto-smooth', 'auto-float', 'gyro', 'interactive', 'layer-spread', 'layer-diagnostic', 'protected-detail', 'material-map', 'transparent-front', 'banana-pbr'
  ];

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          position: relative;
          width: 100%;
          aspect-ratio: var(--relight-aspect, 2 / 3);
          perspective: 1200px;
          touch-action: none;
          user-select: none;
          -webkit-user-select: none;
          cursor: grab;
          outline: none;
        }
        :host(.loupe-on) {
          cursor: crosshair;
        }
        :host(:focus-visible) .face-front,
        :host(:focus-visible) .face-back {
          box-shadow: 0 0 0 2px rgba(99, 216, 255, 0.85), 0 0 22px rgba(99, 216, 255, 0.35);
        }
        :host(.dragging) {
          cursor: grabbing;
        }
        .slab {
          position: relative;
          width: 100%;
          height: 100%;
          transform-style: preserve-3d;
          -webkit-transform-style: preserve-3d;
          will-change: transform;
        }
        /* Static pre-rasterized 3-slice metallic gold-titanium core + 3D perspective-locked soft shadow (zero black backing & zero per-frame repaint!) */
        .edge-slice {
          position: absolute;
          inset: 0;
          border-radius: var(--relight-radius, 20px);
          background: linear-gradient(135deg, #221d17 0%, #e6bf6b 24%, #4e4330 48%, #fbe2a0 74%, #1a2030 100%);
          border: 1px solid rgba(255, 224, 150, 0.42);
          pointer-events: none;
        }
        .edge-s1 { transform: translateZ(-2.2px); }
        .edge-s2 {
          transform: translateZ(0px);
          box-shadow: 0 24px 48px -6px rgba(0, 0, 0, 0.65);
        }
        .edge-s3 { transform: translateZ(2.2px); }
        .face {
          position: absolute;
          inset: 0;
          border-radius: var(--relight-radius, 20px);
          overflow: hidden;
          backface-visibility: hidden;
          -webkit-backface-visibility: hidden;
          background: #080b14;
        }
        .face-front {
          transform: translateZ(3.4px);
          box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12) inset;
        }
        .face-back {
          transform: rotateY(180deg) translateZ(3.4px);
          box-shadow: 0 0 0 1px rgba(240, 200, 120, 0.30) inset;
        }
        canvas {
          display: block;
          width: 100%;
          height: 100%;
          border-radius: inherit;
        }
        .front-fallback {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: contain;
          background: #080b14;
          pointer-events: none;
        }
        .face-front[data-gpu="ready"] .front-fallback,
        .front-fallback[hidden] { display: none; }
        :host([transparent-front]:not([transparent-front="false"])) :is(.face-front, .front-fallback) {
          background: transparent;
        }
        :host([transparent-front]:not([transparent-front="false"])) .face-front {
          box-shadow: none;
          border-radius: 0;
        }
        :host([matched-back]) .face-back {
          border-radius: 0;
          background: transparent;
          box-shadow: none;
        }
        :host([matched-back]) :is(.front-fallback, .back-custom-img) {
          /* Both PNGs are the same 3:4 plane as the canvas. Map pixel to
             normalized face coordinates without a secondary crop or fit. */
          object-fit: fill;
        }
        :host([matched-back]) .face-back .rim-sheen { display: none; }
        :host([matched-back]) .face-back:not([data-build-print]) {
          -webkit-mask: var(--matched-back-mask) center / 100% 100% no-repeat;
          mask: var(--matched-back-mask) center / 100% 100% no-repeat;
        }
        :host([matched-back]) .face-back:not([data-has-contour]) { visibility: hidden; }
        :host([transparent-front]:not([transparent-front="false"]):focus-visible) {
          outline: 2px solid rgba(99, 216, 255, 0.85);
          outline-offset: 3px;
          border-radius: var(--relight-radius, 20px);
        }
        :host([transparent-front]:not([transparent-front="false"])) :is(.edge-slice, .face-front .rim-sheen, .face-front .material-edge) {
          display: none;
        }
        /* The contour is already mirrored for the back. Flip only the metal
           slices back to front coordinates, keeping the three existing Zs. */
        :host([transparent-front][matched-back]) .slab[data-cut] .edge-slice {
          display: block;
          scale: -1 1;
          border: 0;
          border-radius: 0;
          box-shadow: none;
          -webkit-mask: var(--matched-back-mask) center / 100% 100% no-repeat;
          mask: var(--matched-back-mask) center / 100% 100% no-repeat;
          background: linear-gradient(115deg,#241e2d,#967550 32%,#362a3a 55%,#dac189 78%,#534039);
        }
        :host([matched-back]) .slab[data-cut] .edge-s2 { background: #756046; }
        .rim-sheen {
          pointer-events: none;
          position: absolute;
          inset: 0;
          border-radius: inherit;
          border: 1px solid rgba(255, 255, 255, 0.16);
          opacity: 0.24;
        }
        /* A thin physical trim, independent of the printed face. */
        .material-edge {
          position: absolute;
          inset: 0;
          padding: 2px;
          border-radius: inherit;
          pointer-events: none;
          opacity: 0;
          background: linear-gradient(145deg, #fff2c7 2%, #73c8de 26%, transparent 44%, #8277d8 60%, #f1a4a5 80%, #f4d388 98%);
          mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          mask-composite: exclude;
        }
        @supports not (mask-composite: exclude) {
          .material-edge { display: none; }
        }
        .face-front[data-render-style="fineart"] .rim-sheen {
          opacity: 0.12;
        }
        .back-art-slot {
          position: absolute;
          inset: 0;
        }
        .back-art, .back-custom-img {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .back-custom-img[hidden] {
          display: none;
        }
        /* The print already carries the static foil. Only the moving
           reflection is masked, never the image or the whole face. */
        .face-back[data-build-print] :is(.back-holo,.back-glare) { display: none; }
        .back-film { display: none; }
        @supports (mask-composite: intersect) or (-webkit-mask-composite: source-in) {
          :host([matched-back]) .face-back[data-build-print][data-has-contour] .back-film {
            position: absolute;
            inset: 0;
            display: block;
            pointer-events: none;
            mix-blend-mode: screen;
            /* Mirrored die cut ∩ (side margins ∪ top/bottom margins).
               Feather to zero before x116..604, y89..885 on the 720×960 print. */
            -webkit-mask-image: var(--matched-back-mask),
              linear-gradient(90deg, #fff 14.8%, transparent 16%, transparent 84%, #fff 85.2%),
              linear-gradient(#fff 8%, transparent 9.2%, transparent 92.2%, #fff 93%);
            -webkit-mask-size: 100% 100%;
            -webkit-mask-repeat: no-repeat;
            -webkit-mask-composite: source-in, source-over;
            mask-image: var(--matched-back-mask),
              linear-gradient(90deg, #fff 14.8%, transparent 16%, transparent 84%, #fff 85.2%),
              linear-gradient(#fff 8%, transparent 9.2%, transparent 92.2%, #fff 93%);
            mask-size: 100% 100%;
            mask-repeat: no-repeat;
            mask-composite: intersect, add;
          }
        }
        .back-film-spectrum {
          position: absolute;
          inset: -40%;
          opacity: 0;
          will-change: transform, opacity;
          /* Parallel diffraction orders with a narrow specular ridge. The
             grating stays aligned with the print while the light travels. */
          background:
            repeating-linear-gradient(120deg, transparent 0 7%, #fff1 8.4%, #fff9 8.62%, transparent 8.85% 20%),
            repeating-linear-gradient(120deg, transparent 0%, #31d7ff69 3.5%, #9586ffd9 5.7%,
              #ff75d4ba 7.4%, #ffe9bdb3 8.6%, #ffbd7975 9.4%, #74ffe777 11.6%, transparent 15% 20%);
        }
        /* A narrow, slow reflection at rest sweeps over the die-cut border.
           Dragging controls the brighter, separate diffraction bands. */
        @media (prefers-reduced-motion: no-preference) {
          .back-film[data-sweep]::after {
            content: '';
            position: absolute; inset: -40%;
            background: linear-gradient(127deg,transparent 43%,#41daff55 47%,#946effa6 49%,#fff9db 50%,#ff77c385 51%,#55ffe657 53%,transparent 57%);
            animation: edge-light 6s ease-in-out infinite alternate;
            opacity: var(--sweep-strength);
          }
        }
        @keyframes edge-light {
          from { transform: translate3d(-45%,-24%,0); }
          to { transform: translate3d(45%,24%,0); }
        }
        .face-back[data-build-print] .rim-sheen {
          border-color: rgba(244, 209, 148, .68);
          opacity: .85;
          box-shadow: inset 0 0 0 1px rgba(255,255,255,.20);
        }
        /* Oversized static gradient layers moved strictly via GPU transform/opacity (zero gradient repaint!) */
        .back-holo {
          position: absolute;
          width: 220%;
          height: 220%;
          left: -60%;
          top: -60%;
          pointer-events: none;
          mix-blend-mode: color-dodge;
          opacity: 0.72;
          will-change: transform, opacity;
          background:
            linear-gradient(
              125deg,
              transparent 18%,
              rgba(86, 178, 255, 0.28) 34%,
              rgba(164, 122, 255, 0.34) 48%,
              rgba(255, 148, 168, 0.26) 60%,
              rgba(255, 222, 134, 0.22) 72%,
              transparent 84%
            );
        }
        .face-back[data-back="astrolabe"] .back-holo {
          background: linear-gradient(125deg, transparent 20%, rgba(105, 232, 255, 0.22) 35%, rgba(255, 214, 118, 0.36) 50%, rgba(202, 132, 255, 0.24) 64%, transparent 80%);
        }
        .face-back[data-back="cyber"] .back-holo {
          background: linear-gradient(125deg, transparent 18%, rgba(78, 242, 232, 0.34) 35%, rgba(56, 189, 248, 0.32) 50%, rgba(192, 132, 252, 0.32) 65%, transparent 82%);
        }
        .face-back[data-back="sakura"] .back-holo {
          background: linear-gradient(125deg, transparent 20%, rgba(255, 166, 194, 0.28) 35%, rgba(255, 216, 128, 0.38) 50%, rgba(255, 118, 146, 0.24) 65%, transparent 82%);
        }
        .back-glare {
          position: absolute;
          width: 200%;
          height: 200%;
          left: -50%;
          top: -50%;
          pointer-events: none;
          mix-blend-mode: screen;
          will-change: transform;
          background: radial-gradient(
            circle at 50% 50%,
            rgba(240, 248, 255, 0.42) 0%,
            rgba(116, 192, 255, 0.16) 22%,
            transparent 48%
          );
        }
        .face-back[data-back="sakura"] .back-glare {
          background: radial-gradient(circle at 50% 50%, rgba(255, 236, 196, 0.42) 0%, rgba(255, 140, 174, 0.16) 22%, transparent 48%);
        }
      </style>
      <div class="slab" part="slab">
        <div class="edge-slice edge-s1"></div>
        <div class="edge-slice edge-s2"></div>
        <div class="edge-slice edge-s3"></div>

        <div class="face face-front" part="front" data-render-style="dramatic">
          <canvas part="canvas"></canvas>
          <img class="front-fallback" part="front-image" alt="卡面原画" hidden />
          <div class="rim-sheen"></div>
          <div class="material-edge" aria-hidden="true"></div>
        </div>

        <div class="face face-back" part="back" data-back="gemini">
          <div class="back-art-slot">${CARD_BACKS.gemini}</div>
          <img class="back-custom-img" part="back-image" draggable="false" alt="卡背配装" hidden />
          <div class="back-film" aria-hidden="true"><div class="back-film-spectrum"></div></div>
          <div class="back-holo"></div>
          <div class="back-glare"></div>
          <div class="rim-sheen"></div>
        </div>
      </div>
    `;

    this._slab = this.shadowRoot.querySelector('.slab');
    this._faceFront = this.shadowRoot.querySelector('.face-front');
    this._frontFallback = this.shadowRoot.querySelector('.front-fallback');
    this._materialEdge = this.shadowRoot.querySelector('.material-edge');
    this._faceBack = this.shadowRoot.querySelector('.face-back');
    this._backFilm = this.shadowRoot.querySelector('.back-film-spectrum');
    this._backHolo = this.shadowRoot.querySelector('.back-holo');
    this._backGlare = this.shadowRoot.querySelector('.back-glare');
    this._backArtSlot = this.shadowRoot.querySelector('.back-art-slot');
    this._backCustomImg = this.shadowRoot.querySelector('.back-custom-img');
    this._canvas = this.shadowRoot.querySelector('canvas');

    this._state = {
      backStyle: 'gemini',
      renderStyle: 0,
      depth: 0.068,
      normalScale: 1.28,
      lightPower: 1.08,
      lightColor: [1.0, 0.96, 0.88],
      rimColor: [0.38, 0.86, 1.0],
      ambient: 0.42,
      metallic: 0.80,
      shadowStr: 0.58,
      foil: 0.72,
      foilMode: 0,
      etch: 0.0,
      tiltMax: 28,
      reveal: 1.0,
      targetReveal: 1.0,
      wavePos: 2.0,
      debugMode: 0,
      loupe: false,
      autoSmooth: false,
      bananaPbr: false,
      spinMode: 'none',
      gyroEnabled: false,
      layerSpread: 1.15,
      layerDiagnostic: false,
      protectedDetail: false,
      materialMap: false,
      interactive: true,
    };

    this._orbit = {
      baseYaw: 0,
      basePitch: 0,
      hoverYaw: 0,
      hoverPitch: 0,
      curYaw: 0,
      curPitch: 0,
    };
    this._drag = { active: false, pointerId: null, lastX: 0, lastY: 0, moved: false, touchAxis: null };
    this._light = { x: DEFAULT_LIGHT_X, y: DEFAULT_LIGHT_Y, z: DEFAULT_LIGHT_Z, tx: DEFAULT_LIGHT_X, ty: DEFAULT_LIGHT_Y, manual: true };
    this._loupeState = { x: 0.5, y: 0.56, tx: 0.5, ty: 0.56, open: 0 };
    this._splitState = { pos: 0.5, target: 0.5 };
    this._altLoupe = false;
    this._pointerHover = false;
    this._texSize = [832, 1248];
    this._ready = false;
    this._dirty = true;
    this._inViewport = true;
    this._pageVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;
    this._wasShowingBack = false;
    this._wasBackFacing = false;
    this._lastTiltX = 0;
    this._lastTiltY = 0;
    this._loadSeq = 0;
    this._lastSrcUrl = null;
    this._lastAutoSmooth = false;
    this._raf = 0;
    this._startTime = performance.now();
    this._lastTime = this._startTime;
    this._reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this._awakeningAnim = null;

    this._glResources = null;
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerLeave = this._onPointerLeave.bind(this);
    this._onDblClick = this._onDblClick.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onDeviceOrientation = this._onDeviceOrientation.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    this._onMotionPreference = () => this._markDirty();
    this._onContextLost = this._onContextLost.bind(this);
    this._onContextRestored = this._onContextRestored.bind(this);
    this._tick = this._tick.bind(this);
  }

  connectedCallback() {
    if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0');
    this._syncAllAttributes();
    this._initWebGL();
    this._bindEvents();

    this._resizeObserver = new ResizeObserver(() => this._resize());
    this._resizeObserver.observe(this);

    if (typeof IntersectionObserver !== 'undefined') {
      this._intersectionObserver = new IntersectionObserver(
        (entries) => {
          const hit = entries.some((e) => e.isIntersecting);
          if (hit !== this._inViewport) {
            this._inViewport = hit;
            if (hit) {
              this._markDirty();
              this._ensureTicking();
            }
          }
        },
        { threshold: 0.01 }
      );
      this._intersectionObserver.observe(this);
    }

    this._resize();
    if (this.getAttribute('src')) {
      this.loadSheet(this.getAttribute('src')).catch(() => {});
    }
    this._markDirty();
    this._ensureTicking();
  }

  disconnectedCallback() {
    this._onPointerLeave();
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._intersectionObserver?.disconnect();
    this._intersectionObserver = null;
    this._unbindEvents();
    this._cleanupWebGL();
  }

  attributeChangedCallback(name, oldVal, newVal) {
    if (oldVal === newVal) return;
    this._applyAttribute(name, newVal);
    if (name === 'src' && this._gl && newVal) {
      this.loadSheet(newVal).catch(() => {});
    } else if (name === 'src' && newVal === null && oldVal === this._lastSrcUrl) {
      ++this._loadSeq;
      this._lastSrcUrl = null;
      this._ready = false;
      delete this._faceFront.dataset.gpu;
    }
  }

  _syncAllAttributes() {
    for (const attr of RelightCardElement.observedAttributes) {
      if (this.hasAttribute(attr)) this._applyAttribute(attr, this.getAttribute(attr));
    }
  }

  _markDirty() {
    this._dirty = true;
    this._ensureTicking();
  }

  _ensureTicking() {
    if (!this._raf && this.isConnected && this._pageVisible && this._inViewport) {
      this._lastTime = performance.now();
      this._raf = requestAnimationFrame(this._tick);
    }
  }

  _syncLoupeCursorClass() {
    const active = Boolean(this._state.loupe || this._altLoupe);
    this.classList.toggle('loupe-on', active);
  }

  _applyAttribute(name, val) {
    const s = this._state;
    const num = (fallback) => (val === null || val === '' || Number.isNaN(Number(val)) ? fallback : Number(val));
    switch (name) {
      case 'front-src':
        this._frontFallback.hidden = !val;
        if (val) this._frontFallback.src = val;
        else this._frontFallback.removeAttribute('src');
        break;
      case 'back-src':
        this._faceBack.toggleAttribute('data-build-print', Boolean(val));
        if (val) {
          this._backCustomImg.src = val;
          this._backCustomImg.hidden = false;
          this._backArtSlot.style.display = 'none';
        } else {
          this._backCustomImg.hidden = true;
          this._backArtSlot.style.display = '';
        }
        break;
      case 'back-style':
        this.setBackStyle(val || 'gemini');
        break;
      case 'render-style':
        s.renderStyle = (val === 'fineart' || val === '1') ? 1 : 0;
        this._faceFront.dataset.renderStyle = s.renderStyle === 1 ? 'fineart' : 'dramatic';
        break;
      case 'depth': s.depth = num(0.068); break;
      case 'normal-scale': s.normalScale = num(1.28); break;
      case 'light-intensity': s.lightPower = num(1.08); break;
      case 'light-color': s.lightColor = parseHexColor(val, [1.0, 0.96, 0.88]); break;
      case 'rim-color': s.rimColor = parseHexColor(val, [0.38, 0.86, 1.0]); break;
      case 'ambient': s.ambient = num(0.42); break;
      case 'metallic': s.metallic = num(0.80); break;
      case 'shadow': s.shadowStr = num(0.58); break;
      case 'foil': s.foil = num(0.72); break;
      case 'foil-mode':
        s.foilMode = typeof val === 'string' && val in FOIL_MAP ? FOIL_MAP[val] : num(0);
        break;
      case 'etch': s.etch = num(0.0); break;
      case 'tilt-max': s.tiltMax = num(28); break;
      case 'spin-mode': this._setSpinMode(val || 'none'); break;
      case 'reveal':
        s.reveal = s.targetReveal = Math.max(0, Math.min(1, num(1.0)));
        s.wavePos = 2.0;
        break;
      case 'debug-mode':
        this._setDebugMode(typeof val === 'string' && val in DEBUG_MAP ? DEBUG_MAP[val] : num(0));
        break;
      case 'loupe':
        s.loupe = val !== null && val !== 'false';
        this._syncLoupeCursorClass();
        break;
      case 'auto-smooth': s.autoSmooth = val !== null && val !== 'false'; break;
      case 'banana-pbr': s.bananaPbr = val !== null && val !== 'false'; break;
      case 'auto-float':
        if (val !== null && val !== 'false') this._setSpinMode('float');
        else if (s.spinMode === 'float') this._setSpinMode('none');
        break;
      case 'gyro': s.gyroEnabled = val !== null && val !== 'false'; break;
      case 'interactive':
        s.interactive = val !== 'false';
        if (!s.interactive) this._onPointerLeave();
        break;
      case 'layer-spread': s.layerSpread = num(1.15); break;
      case 'layer-diagnostic': s.layerDiagnostic = val !== null && val !== 'false'; break;
      case 'protected-detail': s.protectedDetail = val !== null && val !== 'false'; break;
      case 'material-map':
        s.materialMap = val !== null && val !== 'false';
        if (!s.materialMap) this._materialEdge.style.opacity = '0';
        break;
      case 'transparent-front':
        if (this._lastSrcUrl) this.loadSheet(this._lastSrcUrl, { autoSmooth: this._lastAutoSmooth }).catch(() => {});
        break;
    }
    this._markDirty();
  }

  // Public imperative API
  setParams(patch) {
    const s = this._state;
    if ('backStyle' in patch) this.setBackStyle(patch.backStyle);
    if ('renderStyle' in patch) {
      s.renderStyle = (patch.renderStyle === 'fineart' || patch.renderStyle === 1) ? 1 : 0;
      this._faceFront.dataset.renderStyle = s.renderStyle === 1 ? 'fineart' : 'dramatic';
    }
    if ('depth' in patch) s.depth = Number(patch.depth);
    if ('normalScale' in patch) s.normalScale = Number(patch.normalScale);
    if ('lightPower' in patch) s.lightPower = Number(patch.lightPower);
    if ('lightColor' in patch) s.lightColor = Array.isArray(patch.lightColor) ? patch.lightColor : parseHexColor(patch.lightColor, s.lightColor);
    if ('rimColor' in patch) s.rimColor = Array.isArray(patch.rimColor) ? patch.rimColor : parseHexColor(patch.rimColor, s.rimColor);
    if ('ambient' in patch) s.ambient = Number(patch.ambient);
    if ('metallic' in patch) s.metallic = Number(patch.metallic);
    if ('shadowStr' in patch) s.shadowStr = Number(patch.shadowStr);
    if ('foil' in patch) s.foil = Number(patch.foil);
    if ('foilMode' in patch) s.foilMode = typeof patch.foilMode === 'string' ? (FOIL_MAP[patch.foilMode] ?? 0) : Number(patch.foilMode);
    if ('etch' in patch) s.etch = Number(patch.etch);
    if ('tiltMax' in patch) s.tiltMax = Number(patch.tiltMax);
    if ('reveal' in patch) { s.reveal = s.targetReveal = Number(patch.reveal); s.wavePos = 2.0; }
    if ('debugMode' in patch) this._setDebugMode(typeof patch.debugMode === 'string' ? (DEBUG_MAP[patch.debugMode] ?? 0) : Number(patch.debugMode));
    if ('loupe' in patch) {
      s.loupe = Boolean(patch.loupe);
      this._syncLoupeCursorClass();
    }
    if ('loupePos' in patch && Array.isArray(patch.loupePos)) {
      this._loupeState.tx = clamp01(Number(patch.loupePos[0]));
      this._loupeState.ty = clamp01(Number(patch.loupePos[1]));
    }
    if ('splitPos' in patch) {
      this._splitState.target = Math.max(0.08, Math.min(0.92, Number(patch.splitPos)));
    }
    if ('spinMode' in patch) this._setSpinMode(patch.spinMode || 'none');
    if ('autoFloat' in patch && (patch.autoFloat || s.spinMode === 'float')) this._setSpinMode(patch.autoFloat ? 'float' : 'none');
    if ('autoSmooth' in patch) s.autoSmooth = Boolean(patch.autoSmooth);
    if ('bananaPbr' in patch) s.bananaPbr = Boolean(patch.bananaPbr);
    this._markDirty();
  }

  /** Return a clean snapshot of current component parameters and orientation state. */
  getState() {
    const s = this._state;
    return {
      backStyle: s.backStyle,
      renderStyle: s.renderStyle === 1 ? 'fineart' : 'dramatic',
      depth: s.depth,
      normalScale: s.normalScale,
      lightPower: s.lightPower,
      lightColor: rgbToHex(s.lightColor),
      rimColor: rgbToHex(s.rimColor),
      ambient: s.ambient,
      metallic: s.metallic,
      shadowStr: s.shadowStr,
      foil: s.foil,
      foilMode: FOIL_NAMES[s.foilMode] || 'prism',
      etch: s.etch,
      tiltMax: s.tiltMax,
      spinMode: s.spinMode,
      reveal: s.reveal,
      debugMode: DEBUG_NAMES[s.debugMode] || 'final',
      loupe: s.loupe,
      autoSmooth: s.autoSmooth,
      bananaPbr: s.bananaPbr,
      gyroEnabled: s.gyroEnabled,
      interactive: s.interactive,
      showingBack: this.isShowingBack(),
    };
  }

  /** Toggle the 2.38x Optical Jeweler's Loupe on/off and return the new state. */
  toggleLoupe(force) {
    this._state.loupe = typeof force === 'boolean' ? force : !this._state.loupe;
    this._syncLoupeCursorClass();
    this._markDirty();
    return this._state.loupe;
  }

  get canRelight() {
    return Boolean(this._gl && this._prog && !this._gl.isContextLost());
  }

  /** Force a synchronous render and capture the WebGL canvas as a data URL (safe with preserveDrawingBuffer: false). */
  captureSnapshot(type = 'image/png', quality, { width, height } = {}) {
    const gl = this._gl;
    if (!gl || !this._ready || gl.isContextLost()) return null;
    const canvas = this._canvas;
    const oldW = canvas.width, oldH = canvas.height;
    const resize = Number.isInteger(width) && Number.isInteger(height) &&
      width > 0 && height > 0 && (oldW !== width || oldH !== height);
    const setSize = (w, h) => {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    };
    const draw = () => this._render((performance.now() - this._startTime) / 1000, this._lastTiltX, this._lastTiltY);
    try {
      if (resize) setSize(width, height);
      draw();
      return canvas.toDataURL(type, quality);
    } finally {
      if (resize) {
        setSize(oldW, oldH);
        draw();
      }
    }
  }

  setBackContour(pngUrl) {
    // The placeholder and moving film each use this mask independently.
    // Build PNGs include the same alpha; re-masking them would square it.
    if (pngUrl) this._slab.style.setProperty('--matched-back-mask', `url("${pngUrl}")`);
    else this._slab.style.removeProperty('--matched-back-mask');
    this._slab.toggleAttribute('data-cut', Boolean(pngUrl));
    this._faceBack.toggleAttribute('data-has-contour', Boolean(pngUrl));
  }

  // A separate framebuffer on the existing context leaves both the live
  // preview and its camera untouched, even when the user is on the back.
  captureFrontSequence(width,height) {
    const gl = this._gl;
    if (!this.canRelight || !this._ready) throw Error('WebGL unavailable');
    const buffer = gl.createFramebuffer(), color = gl.createTexture();
    const release = () => { gl.deleteFramebuffer(buffer); gl.deleteTexture(color); };
    const state = {...this._state,debugMode:0,layerDiagnostic:false};
    const light = {...this._light};
    try {
      if (!buffer || !color) throw Error('No capture buffer');
      gl.bindTexture(gl.TEXTURE_2D,color);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete capture');
    } catch (err) { release(); throw err; }
    finally { gl.bindFramebuffer(gl.FRAMEBUFFER,null); }
    const render = t => {
      if (!this._ready || gl.isContextLost()) throw Error('WebGL context lost');
      const smooth = x => { const p=clamp01(x); return p*p*(3-2*p); };
      const enter = smooth((t-.085)/.29), exit = smooth((t-.82)/.18);
      // Start rotating after the scan has cleared the score lettering.
      // A hard 2D/3D mix over moving type would print every glyph twice.
      const amount = smooth((t-.23)/.14)*(1-smooth((t-.77)/.15));
      const yaw = .49*Math.sin((t-.42)*Math.PI*2.55)*amount;
      const pitch = .19*Math.cos((t-.39)*Math.PI*2.55)*amount;
      state.reveal = smooth((t-.085)/.085)*(1-exit);
      state.wavePos = -.18+enter*1.52;
      light.x = .45+1.45*Math.sin((t-.44)*Math.PI*3.4);
      light.y = .55+.49*Math.cos(t*Math.PI*3);
      const pixels = new Uint8Array(width*height*4);
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
        gl.viewport(0,0,width,height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        this._render(0,Math.sin(yaw)*1.48,-Math.sin(pitch)*1.38,{state,light,yaw,pitch});
        gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        if (gl.getError()!==gl.NO_ERROR) throw Error('Failed to read frame');
        return pixels;
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      }
    };
    return {render,release};
  }

  _clearTilt() {
    this._orbit.hoverYaw = this._orbit.hoverPitch = 0;
    if (!this._light.manual) {
      this._light.tx = DEFAULT_LIGHT_X;
      this._light.ty = DEFAULT_LIGHT_Y;
    }
  }

  _setDebugMode(mode) {
    if (this._awakeningAnim && mode !== this._state.debugMode) this.showFront();
    if (mode !== this._state.debugMode && (mode === 7 || this._state.debugMode === 7)) {
      this._clearTilt();
      this._splitState.pos = this._splitState.target = 0.5;
    }
    this._state.debugMode = mode;
  }

  _setSpinMode(mode) {
    if (mode === this._state.spinMode) return;
    if (this._awakeningAnim) this.stopAwakenReveal();
    this._state.spinMode = mode;
    this._clearTilt();
    this.dispatchEvent(new CustomEvent('motionchange', { detail: { spinMode: mode } }));
  }

  /** An explicit orbit command takes control from automatic motion. */
  setOrbit(yawDeg, pitchDeg = 0) {
    if (this._state.spinMode !== 'none') {
      this._setSpinMode('none');
      this.removeAttribute('auto-float');
      this.setAttribute('spin-mode', 'none');
    }
    if (this._awakeningAnim) this.stopAwakenReveal();
    this._clearTilt();
    this._orbit.baseYaw = yawDeg;
    this._orbit.basePitch = Math.max(-58, Math.min(58, pitchDeg));
    this._markDirty();
  }

  /** Switch between built-in collector card back presets: 'gemini' | 'astrolabe' | 'cyber' | 'sakura'. */
  setBackStyle(style) {
    const key = style && style in CARD_BACKS ? style : 'gemini';
    this._state.backStyle = key;
    this._faceBack.dataset.back = key;
    this._backArtSlot.innerHTML = CARD_BACKS[key];
    if (!this.getAttribute('back-src')) {
      this._backCustomImg.hidden = true;
      this._backArtSlot.style.display = '';
    }
    this._markDirty();
    return key;
  }

  /** Cycle to the next built-in collector card back style. */
  cycleBackStyle() {
    const idx = BACK_STYLE_KEYS.indexOf(this._state.backStyle);
    return this.setBackStyle(BACK_STYLE_KEYS[(idx + 1) % BACK_STYLE_KEYS.length]);
  }

  // Pick the nearest equivalent face to the *visible* pose. Repeated taps
  // toggle the intended face without queuing whole revolutions.
  _turnToFace(back) {
    const offset = back ? 180 : 0;
    this.setOrbit(offset + 360 * Math.round((this._orbit.curYaw - offset) / 360));
  }

  showBack() { this._turnToFace(true); }

  showFront() { this._turnToFace(false); }

  flip() {
    const back = this._awakeningAnim ? !this.isShowingBack()
      : Math.abs(wrapYaw(this._orbit.baseYaw + this._orbit.hoverYaw * this._tiltWeight())) <= 90;
    this._turnToFace(back);
    return back;
  }

  resetView() { this.showFront(); }

  isShowingBack() {
    return Math.abs(wrapYaw(this._orbit.curYaw)) > 90;
  }

  _tiltWeight() {
    const s = this._state;
    return s.debugMode === 1 || s.debugMode === 5 ? 0 : s.reveal;
  }

  setTilt(nx, ny) {
    const cx = Math.max(-1, Math.min(1, nx));
    const cy = Math.max(-1, Math.min(1, ny));
    this._orbit.hoverYaw = cx * this._state.tiltMax;
    this._orbit.hoverPitch = -cy * (this._state.tiltMax * 0.8);
    if (!this._light.manual) {
      this._light.tx = cx * 1.45;
      this._light.ty = -cy * 1.45;
    }
    this._markDirty();
  }

  setLightPosition(x, y, z = DEFAULT_LIGHT_Z, manual = true, immediate = false) {
    this._light.manual = manual;
    this._light.tx = x ?? DEFAULT_LIGHT_X;
    this._light.ty = y ?? DEFAULT_LIGHT_Y;
    this._light.z = z;
    if (immediate) {
      this._light.x = this._light.tx;
      this._light.y = this._light.ty;
    }
    this._markDirty();
  }

  playAwakenReveal({ holdFlatMs = 400, sweepMs = 1200, showcaseTilt = true } = {}) {
    this.resetView();
    this._awakeningAnim = {
      start: performance.now(), holdFlatMs, sweepMs, showcaseTilt,
      reduced: this._reducedMotion.matches,
    };
    this._state.reveal = 0;
    this._state.wavePos = -0.35;
    this._orbit.curYaw = this._orbit.baseYaw = 0;
    this._orbit.curPitch = 0;
    this._markDirty();
  }

  stopAwakenReveal() {
    // Hand off the displayed pose, not the next keyframe, to direct input.
    if (this._awakeningAnim) {
      this._orbit.baseYaw = this._orbit.curYaw;
      this._orbit.basePitch = this._orbit.curPitch;
    }
    this._awakeningAnim = null;
    this._clearTilt();
    this._state.reveal = 1.0;
    this._state.wavePos = 2.0;
    this._markDirty();
  }

  _advanceAwakening(now) {
    const a = this._awakeningAnim;
    const s = this._state;
    const o = this._orbit;
    const elapsed = Math.max(0, now - a.start);
    const sweep = elapsed - a.holdFlatMs;
    const post = sweep - a.sweepMs;
    const tilt = Math.min(24, Math.max(0, s.tiltMax));
    const ease = t => t * t * (3 - 2 * t);

    if (a.reduced || this._reducedMotion.matches) {
      // A short stationary dissolve instead of a moving scan or a turn.
      s.wavePos = 2;
      s.reveal = clamp01(elapsed / 180);
      if (s.reveal < 1) return;
    } else if (sweep < 0) {
      return;
    } else if (post < 0) {
      // Traverse the full diagonal at constant speed. Fade up the material
      // early so the leading half of the existing scan is actually visible.
      const p = sweep / a.sweepMs;
      s.wavePos = -0.08 + 1.24 * p;
      s.reveal = ease(clamp01(p * 3));
      if (a.showcaseTilt) {
        o.baseYaw = -tilt * ease(p);
        o.basePitch = tilt * 0.4 * ease(p);
      }
      return;
    } else if (a.showcaseTilt) {
      const poseMs = 860, turnMs = 840, pauseMs = 420;
      const returnAt = poseMs + turnMs + pauseMs;
      if (post < returnAt + turnMs) {
        s.wavePos = 2;
        s.reveal = 1;
        const pose = ease(clamp01(post / poseMs));
        const back = ease(clamp01((post - poseMs) / turnMs));
        const front = ease(clamp01((post - returnAt) / turnMs));
        o.baseYaw = tilt * (2 * pose - 1) + (180 - tilt) * back + 180 * front;
        o.basePitch = tilt * 0.4 * (1 - 2 * pose) * (1 - back);
        return;
      }
    }

    this.stopAwakenReveal();
    // A full turn is the same front face. Settle without rewinding 360°.
    o.curYaw = wrapYaw(o.curYaw);
    o.baseYaw = o.basePitch = 0;
  }

  async requestGyro() {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res !== 'granted') return false;
    }
    this._state.gyroEnabled = true;
    this._markDirty();
    return true;
  }

  async loadSheet(srcOrSource, { autoSmooth } = {}) {
    const seq = ++this._loadSeq;
    const doSmooth = Boolean(autoSmooth ?? this._state.autoSmooth) &&
      !this._state.materialMap && !this._state.protectedDetail && !this._hasTransparentFront();
    try {
      let source = srcOrSource;
      if (typeof srcOrSource === 'string') {
        this._lastSrcUrl = srcOrSource;
        this._lastAutoSmooth = doSmooth;
        source = await new Promise((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error(`Failed to load G-Buffer sheet: ${srcOrSource}`));
          img.src = srcOrSource;
        });
      }
      if (seq !== this._loadSeq) return false;
      const uploadSource = doSmooth ? browserAntiTearProcess(source) : source;
      if (seq !== this._loadSeq) {
        if (doSmooth && uploadSource instanceof HTMLCanvasElement) {
          uploadSource.width = 0;
          uploadSource.height = 0;
        }
        return false;
      }
      const uploaded = this._uploadTexture(uploadSource);
      // Free temporary 11+ MB Canvas2D RAM buffer immediately after uploading texture to WebGL VRAM
      if (doSmooth && uploadSource instanceof HTMLCanvasElement) {
        uploadSource.width = 0;
        uploadSource.height = 0;
      }
      if (!uploaded) return false;
      this.dispatchEvent(new CustomEvent('load', { detail: { width: this._texSize[0], height: this._texSize[1] } }));
      return true;
    } catch (err) {
      if (seq === this._loadSeq) {
        this.dispatchEvent(new CustomEvent('error', { detail: { error: err } }));
      }
      throw err;
    }
  }

  _initWebGL() {
    const gl = this._canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) return;
    this._gl = gl;
    const fragmentPrecision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision || 0;
    const touchFirst = matchMedia('(hover: none) and (pointer: coarse)').matches;
    this._stablePrint = touchFirst || fragmentPrecision < 16;
    const lowPrecision = fragmentPrecision ? '' : '\n#define RELIGHT_LOW_FRAGMENT_PRECISION 1';
    const stablePrint = this._stablePrint ? '\n#define RELIGHT_STABLE_PRINT 1' : '';
    const vertexSource = VERT_SRC.replace('#version 100', '#version 100' + lowPrecision);
    this._fragmentSource = FRAG_SRC.replace('#version 100', '#version 100' + lowPrecision + stablePrint);
    let vs;
    let stable;
    try {
      vs = this._compileShader(gl.VERTEX_SHADER, vertexSource);
      stable = this._linkProgram(vs, this._fragmentSource);
    } catch (error) {
      if (vs) gl.deleteShader(vs);
      this._gl = null;
      this.dispatchEvent(new CustomEvent('webglerror', { detail: { error } }));
      return;
    }
    const { prog, fs, uniforms } = stable;
    this._prog = prog;
    this._u = uniforms;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this._tex = tex;

    this._layerTex = null;
    this._layerProgram = null;
    this._bananaProgram = null;
    this._bananaFailed = false;
    this._atlasSize = null;
    this._atlasGrid = null;
    this._useLayers = 0;
    this._popOver = 1;
    this._glResources = { vs, fs, prog, buf, tex };
    if (this._pendingAtlas) this._uploadLayerAtlas(this._pendingAtlas.canvas, this._pendingAtlas);
  }

  _compileShader(type, source) {
    const gl = this._gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) || 'Shader compile error';
      gl.deleteShader(shader);
      throw new Error(log);
    }
    return shader;
  }

  _linkProgram(vs, fragment) {
    const gl = this._gl;
    const fs = this._compileShader(gl.FRAGMENT_SHADER, fragment);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'Program link error';
      gl.deleteProgram(prog);
      gl.deleteShader(fs);
      throw new Error(log);
    }

    const names = [
      'uTex', 'uTexSize', 'uTilt', 'uLightPos', 'uLightColor', 'uRimColor', 'uCapturePose',
      'uDepth', 'uNormalScale', 'uLightPower', 'uAmbient', 'uMetallic',
      'uShadowStr', 'uFoil', 'uFoilMode', 'uEtch', 'uReveal', 'uWavePos',
      'uTime',
      'uDebugMode', 'uRenderStyle', 'uSplitPos', 'uLoupe', 'uProtectedDetail', 'uMaterialMap', 'uTransparentFront',
      'uLayerAtlas', 'uAtlasSize', 'uAtlasGrid', 'uUseLayers', 'uPopOver', 'uLayerSpread',
    ];
    const uniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(prog, name)]));
    return { prog, fs, uniforms };
  }

  _cleanupWebGL() {
    const gl = this._gl;
    const r = this._glResources;
    if (gl && r) {
      if (r.tex) gl.deleteTexture(r.tex);
      if (this._layerTex) gl.deleteTexture(this._layerTex);
      if (this._layerProgram) {
        gl.deleteProgram(this._layerProgram.prog);
        gl.deleteShader(this._layerProgram.fs);
      }
      if (this._bananaProgram) {
        gl.deleteProgram(this._bananaProgram.prog);
        gl.deleteShader(this._bananaProgram.fs);
      }
      if (r.buf) gl.deleteBuffer(r.buf);
      if (r.prog) gl.deleteProgram(r.prog);
      if (r.vs) gl.deleteShader(r.vs);
      if (r.fs) gl.deleteShader(r.fs);
    }
    this._glResources = null;
    this._layerProgram = null;
    this._bananaProgram = null;
    this._layerTex = null;
    this._faceFront.removeAttribute('data-gpu');
    this._prog = null;
    this._tex = null;
    this._u = null;
    this._gl = null;
    this._ready = false;
  }

  _hasTransparentFront() {
    return this.hasAttribute('transparent-front') && this.getAttribute('transparent-front') !== 'false';
  }

  _uploadTexture(source) {
    const gl = this._gl;
    if (!gl || !this._tex || gl.isContextLost()) return false;
    const w = source.naturalWidth || source.width;
    const h = source.naturalHeight || source.height;
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (!w || !h || w > limit || h > limit) return false;
    this._texSize = [w, h];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this._tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const transparentFront = this._hasTransparentFront();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, transparentFront);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); // Atlas keeps its existing straight-alpha sampling.
    this._uploadedTransparentFront = transparentFront;
    this._ready = true;
    this._markDirty();
    if (this._pageVisible && this._inViewport && !this._wasBackFacing) {
      const elapsed = (performance.now() - this._startTime) / 1000;
      this._render(elapsed, this._lastTiltX, this._lastTiltY);
      this._dirty = false;
    }
    return true;
  }

  _resize() {
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // Cap DPR at 1.65: matches ~600x900 native quadrant texel density while saving 32% Retina fragment fill-rate
    const dpr = Math.min(window.devicePixelRatio || 1, 1.65);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this._canvas.width !== w || this._canvas.height !== h) {
      this._canvas.width = w;
      this._canvas.height = h;
      this._gl?.viewport(0, 0, w, h);
      this._markDirty();
      if (this._gl && this._ready && this._pageVisible && this._inViewport) {
        const elapsed = (performance.now() - this._startTime) / 1000;
        this._render(elapsed, this._lastTiltX, this._lastTiltY);
      }
    }
  }

  _bindEvents() {
    this.addEventListener('lostpointercapture', this._onPointerUp);
    window.addEventListener('blur', this._onPointerLeave);
    this.addEventListener('pointerdown', this._onPointerDown);
    this.addEventListener('pointermove', this._onPointerMove);
    this.addEventListener('pointerup', this._onPointerUp);
    this.addEventListener('pointercancel', this._onPointerUp);
    this.addEventListener('pointerleave', this._onPointerLeave);
    this.addEventListener('dblclick', this._onDblClick);
    this.addEventListener('keydown', this._onKeyDown);
    this._canvas.addEventListener('webglcontextlost', this._onContextLost);
    this._canvas.addEventListener('webglcontextrestored', this._onContextRestored);
    window.addEventListener('deviceorientation', this._onDeviceOrientation);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    this._reducedMotion.addEventListener?.('change', this._onMotionPreference);
  }

  _unbindEvents() {
    this.removeEventListener('lostpointercapture', this._onPointerUp);
    window.removeEventListener('blur', this._onPointerLeave);
    this.removeEventListener('pointerdown', this._onPointerDown);
    this.removeEventListener('pointermove', this._onPointerMove);
    this.removeEventListener('pointerup', this._onPointerUp);
    this.removeEventListener('pointercancel', this._onPointerUp);
    this.removeEventListener('pointerleave', this._onPointerLeave);
    this.removeEventListener('dblclick', this._onDblClick);
    this.removeEventListener('keydown', this._onKeyDown);
    this._canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this._canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    window.removeEventListener('deviceorientation', this._onDeviceOrientation);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this._reducedMotion.removeEventListener?.('change', this._onMotionPreference);
  }

  _onVisibilityChange() {
    this._pageVisible = document.visibilityState !== 'hidden';
    if (!this._pageVisible) this._onPointerLeave();
    if (this._pageVisible) {
      this._markDirty();
      this._ensureTicking();
    }
  }

  _onContextLost(e) {
    e.preventDefault();
    this._ready = false;
    this._faceFront.removeAttribute('data-gpu');
  }

  _onContextRestored() {
    this._cleanupWebGL();
    this._initWebGL();
    this._resize();
    if (this._lastSrcUrl) {
      this.loadSheet(this._lastSrcUrl, { autoSmooth: this._lastAutoSmooth }).catch(() => {});
    }
    this._markDirty();
  }

  _onKeyDown(e) {
    if (!this._state.interactive || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.repeat && !e.key.startsWith('Arrow')) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.setOrbit(this._orbit.baseYaw - 15, this._orbit.basePitch);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.setOrbit(this._orbit.baseYaw + 15, this._orbit.basePitch);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.setOrbit(this._orbit.baseYaw, this._orbit.basePitch + 10);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.setOrbit(this._orbit.baseYaw, this._orbit.basePitch - 10);
    } else if (e.key === 'f' || e.key === 'F' || e.key === 'Enter') {
      e.preventDefault();
      this.flip();
    } else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      this.toggleLoupe();
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      this.resetView();
      this.dispatchEvent(new CustomEvent('viewreset'));
    }
  }

  _onPointerDown(e) {
    if (!this._state.interactive || e.button !== 0 || this._drag.active || !e.isPrimary) return;
    const touchAxis = e.pointerType === 'touch' && this.hasAttribute('horizontal-touch') ? 'pending' : null;
    const rect = this.getBoundingClientRect();
    if (!touchAxis && rect.width && rect.height) {
      const uvX = clamp01((e.clientX - rect.left) / rect.width);
      const uvY = clamp01(1 - (e.clientY - rect.top) / rect.height);
      this._loupeState.tx = uvX;
      this._loupeState.ty = uvY;
      if (this._state.debugMode === 7) {
        this._splitState.target = Math.max(0.08, Math.min(0.92, uvX));
      }
    }
    this._drag.active = true;
    this._drag.pointerId = e.pointerId;
    this._drag.lastX = e.clientX;
    this._drag.lastY = e.clientY;
    this._drag.moved = false;
    this._drag.touchAxis = touchAxis;
    if (!touchAxis) {
      this.classList.add('dragging');
      try { this.setPointerCapture(e.pointerId); } catch {}
      this._markDirty();
    }
  }

  _onPointerMove(e) {
    const drag = this._drag;
    if (!this._state.interactive || !e.isPrimary) return;
    if (drag.active ? drag.pointerId !== e.pointerId : e.buttons || e.pointerType === 'touch') return;
    if (drag.touchAxis === 'vertical') return;
    if (drag.touchAxis === 'pending') {
      const x = Math.abs(e.clientX - drag.lastX);
      const y = Math.abs(e.clientY - drag.lastY);
      if (y >= 6 && y >= x) {
        drag.touchAxis = 'vertical';
        return; // Vertical scrolling must not move the orbit or the comparison slider.
      }
      if (x < 7 || x < y * 1.2) return;
      drag.touchAxis = 'horizontal';
      this.classList.add('dragging');
      try { this.setPointerCapture(e.pointerId); } catch {}
    }
    if (e.altKey !== this._altLoupe) {
      this._altLoupe = e.altKey;
      this._syncLoupeCursorClass();
      this._markDirty();
    }

    const inspect = this._state.debugMode === 7 || this._state.loupe || this._altLoupe;
    if (drag.active && !inspect) {
      const dx = e.clientX - drag.lastX;
      const dy = drag.touchAxis === 'horizontal' ? 0 : e.clientY - drag.lastY;
      if (!drag.moved) {
        if (dx * dx + dy * dy < 9) return;
        // Take over the currently displayed tilt, not a stale animation target.
        this.setOrbit(this._orbit.curYaw, this._orbit.curPitch);
        drag.moved = true;
      }
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      this._orbit.baseYaw += dx * 0.58;
      this._orbit.basePitch = Math.max(-58, Math.min(58, this._orbit.basePitch - dy * 0.42));
      this._markDirty();
      return;
    }

    // Do not add an absolute hover tilt immediately after releasing an orbit.
    if (drag.moved && !inspect) return;
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const u = clamp01((e.clientX - rect.left) / rect.width);
    const v = clamp01((e.clientY - rect.top) / rect.height);
    this._loupeState.tx = u;
    this._loupeState.ty = 1 - v;
    if (inspect) {
      if (drag.active && this._awakeningAnim) this.stopAwakenReveal();
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      if (this._state.debugMode === 7) this._splitState.target = Math.max(0.08, Math.min(0.92, u));
      this._markDirty();
      return;
    }
    if (this._state.spinMode === 'turntable' || this._awakeningAnim) return;
    this._pointerHover = true;
    this.setTilt(u * 2 - 1, v * 2 - 1);
    if (this._reducedMotion.matches) this._orbit.hoverYaw = this._orbit.hoverPitch = 0;
  }

  _releaseDrag() {
    const id = this._drag.pointerId;
    this._drag.active = false;
    this._drag.pointerId = null;
    this._drag.touchAxis = null;
    this.classList.remove('dragging');
    if (id !== null && this.hasPointerCapture(id)) this.releasePointerCapture(id);
  }

  _onPointerUp(e) {
    if (e.pointerId !== this._drag.pointerId) return;
    // Transferring implicit touch capture from the canvas to the host can
    // bubble a lost event from the old target while our capture stays active.
    if (e.type === 'lostpointercapture' && this._drag.touchAxis === 'horizontal' &&
        (e.composedPath()[0] !== this || this.hasPointerCapture(e.pointerId))) return;
    this._releaseDrag();
    if (e.type !== 'pointerup' || e.pointerType === 'touch') this._onPointerLeave();
    this._markDirty();
  }

  _onPointerLeave(e) {
    if (e?.pointerId != null) {
      if (!e.isPrimary || (this._drag.active && (e.pointerId !== this._drag.pointerId || this.hasPointerCapture(e.pointerId)))) return;
    }
    if (this._drag.active) this._releaseDrag();
    this._drag.moved = false;
    this._pointerHover = false;
    if (this._altLoupe) {
      this._altLoupe = false;
      this._syncLoupeCursorClass();
    }
    this._clearTilt();
    this._splitState.target = 0.5;
    this._markDirty();
  }

  _onDblClick() {
    if (!this._state.interactive) return;
    this.resetView();
    this.dispatchEvent(new CustomEvent('viewreset'));
  }

  _onDeviceOrientation(e) {
    if (!this._state.gyroEnabled || !this._state.interactive || !this._pageVisible || !this._inViewport ||
        this._drag.active || this._pointerHover ||
        this._awakeningAnim || this._state.spinMode !== 'none' || e.gamma == null || e.beta == null) return;
    const nx = Math.max(-1, Math.min(1, e.gamma / 26));
    const ny = Math.max(-1, Math.min(1, (e.beta - 45) / 26));
    this.setTilt(nx, ny);
  }

  _tick(now) {
    this._raf = 0;
    if (!this.isConnected || !this._pageVisible || !this._inViewport) return;

    const dt = Math.max(0, Math.min(0.05, (now - this._lastTime) / 1000));
    this._lastTime = now;
    const elapsed = (now - this._startTime) / 1000;
    const s = this._state;
    const o = this._orbit;

    const reduced = this._reducedMotion.matches;
    if (this._awakeningAnim) {
      this._advanceAwakening(now);
    } else if (!this._drag.active) {
      // These continuous modes run only when explicitly selected.
      if (s.spinMode === 'turntable') {
        o.baseYaw += (reduced ? 24 : 46) * dt;
        o.hoverPitch = reduced ? 0 : Math.sin(elapsed * 0.9) * 10;
      } else if (s.spinMode === 'float' && !this._pointerHover) {
        const amount = s.tiltMax * (reduced ? 0.2 : 1);
        o.hoverYaw = Math.sin(elapsed * 1.15) * amount * 0.35;
        o.hoverPitch = Math.cos(elapsed * 0.85) * amount * 0.20;
      }
    }

    // Only the decorative tilt fades in. A flat texture can still flip, and
    // a reveal must never multiply accumulated full turns into the pose.
    const tiltWeight = this._tiltWeight();
    const targetYaw = o.baseYaw + o.hoverYaw * tiltWeight;
    const targetPitch = Math.max(-62, Math.min(62, o.basePitch + o.hoverPitch * tiltWeight));
    const smooth = reduced ? 1 : 1 - Math.exp(-(this._drag.active ? 30 : 10.5) * dt);
    const fastSmooth = reduced ? 1 : 1 - Math.exp(-16.0 * dt);
    const prevCurYaw = o.curYaw;
    const prevCurPitch = o.curPitch;
    o.curYaw += (targetYaw - o.curYaw) * smooth;
    o.curPitch += (targetPitch - o.curPitch) * smooth;

    // A flip can otherwise go idle at 179.99°, leaving fine print in a
    // low-resolution perspective sample. Only settle an exactly flat back.
    if (targetPitch === 0 && Math.abs(wrapYaw(targetYaw)) === 180 &&
        Math.abs(targetYaw - o.curYaw) <= 0.01 && Math.abs(o.curPitch) <= 0.01 &&
        this.hasAttribute('matched-back') && !this._backCustomImg.hidden) {
      o.curYaw = targetYaw;
      o.curPitch = 0;
    }

    const relYaw = wrapYaw(o.curYaw);
    const clampedYaw = Math.max(-72, Math.min(72, relYaw));
    const clampedPitch = Math.max(-58, Math.min(58, o.curPitch));

    const shaderTiltX = Math.sin((clampedYaw * Math.PI) / 180) * 1.48;
    const shaderTiltY = -Math.sin((clampedPitch * Math.PI) / 180) * 1.38;
    this._lastTiltX = shaderTiltX;
    this._lastTiltY = shaderTiltY;

    if (!this._light.manual && (s.spinMode !== 'none' || Math.abs(wrapYaw(o.baseYaw)) > 1 || Math.abs(o.basePitch) > 1)) {
      this._light.tx = shaderTiltX * 1.25;
      this._light.ty = -shaderTiltY * 1.25;
    }
    const prevLx = this._light.x;
    const prevLy = this._light.y;
    this._light.x += (this._light.tx - this._light.x) * smooth;
    this._light.y += (this._light.ty - this._light.y) * smooth;

    // Smooth Optical Loupe position & open/close animation
    const loupeTargetOpen = (s.loupe || this._altLoupe) ? 1.0 : 0.0;
    const ls = this._loupeState;
    const prevLoupeOpen = ls.open;
    ls.open += (loupeTargetOpen - ls.open) * fastSmooth;
    if (ls.open < 0.002 && loupeTargetOpen === 0) ls.open = 0;
    ls.x += (ls.tx - ls.x) * fastSmooth;
    ls.y += (ls.ty - ls.y) * fastSmooth;
    const loupeAnimating =
      Math.abs(loupeTargetOpen - ls.open) > 0.004 ||
      Math.abs(ls.open - prevLoupeOpen) > 0.002 ||
      (ls.open > 0.005 && (Math.abs(ls.tx - ls.x) > 0.001 || Math.abs(ls.ty - ls.y) > 0.001));

    // Smooth 2D|3D Split Compare divider position
    const sp = this._splitState;
    const prevSplit = sp.pos;
    sp.pos += (sp.target - sp.pos) * fastSmooth;
    const splitAnimating = s.debugMode === 7 && (Math.abs(sp.target - sp.pos) > 0.001 || Math.abs(sp.pos - prevSplit) > 0.0005);

    const showingBackNow = this.isShowingBack();
    if (showingBackNow !== this._wasShowingBack) {
      this._wasShowingBack = showingBackNow;
      this.dispatchEvent(new CustomEvent('facechange', {
        detail: { side: showingBackNow ? 'back' : 'front', showingBack: showingBackNow },
      }));
    }

    const isBackFacing = Math.abs(relYaw) > 94;
    const turnedToFront = this._wasBackFacing && !isBackFacing;
    this._wasBackFacing = isBackFacing;

    // Only the visible Banana starlight finishes shimmer at rest.
    const shimmer = s.bananaPbr && this._ready && !reduced && !isBackFacing && s.reveal > 0 &&
      (s.debugMode === 0 || s.debugMode === 7) && s.foil > 0.001 &&
      (s.foilMode === FOIL_MAP.prism || s.foilMode === FOIL_MAP.cosmos);
    const motionActive =
      Boolean(this._awakeningAnim) ||
      (!this._drag.active && (s.spinMode === 'turntable' || (s.spinMode === 'float' && !this._pointerHover))) ||
      loupeAnimating ||
      splitAnimating ||
      Math.abs(targetYaw - o.curYaw) > 0.01 ||
      Math.abs(targetPitch - o.curPitch) > 0.01 ||
      Math.abs(o.curYaw - prevCurYaw) > 0.005 ||
      Math.abs(o.curPitch - prevCurPitch) > 0.005 ||
      Math.abs(this._light.tx - this._light.x) > 0.001 ||
      Math.abs(this._light.ty - this._light.y) > 0.001 ||
      Math.abs(this._light.x - prevLx) > 0.0005 ||
      Math.abs(this._light.y - prevLy) > 0.0005;

    if (this._dirty || motionActive) {
      this._slab.style.transform = `rotateX(${o.curPitch.toFixed(2)}deg) rotateY(${o.curYaw.toFixed(2)}deg)`;

      // Only the visible, motion-enabled print runs a CSS sweep at rest.
      const film = this._backFilm.parentElement;
      const sweep = isBackFacing && !this._backCustomImg.hidden && !reduced &&
        s.foilMode !== FOIL_MAP.pbr && s.foil > .001 && s.reveal > .01;
      if (film.hasAttribute('data-sweep') !== sweep) film.toggleAttribute('data-sweep', sweep);
      if (sweep) {
        const alpha = (clamp01(s.foil) * clamp01(s.reveal) * .66).toFixed(2);
        if (film.style.getPropertyValue('--sweep-strength') !== alpha) film.style.setProperty('--sweep-strength', alpha);
      }
      if (Math.abs(relYaw) > 86) {
        const backRelYaw = wrapYaw(o.curYaw - 180);
        const x = Math.sin((backRelYaw * Math.PI) / 180);
        const y = -Math.sin((clampedPitch * Math.PI) / 180);
        if (!this._backCustomImg.hidden) {
          const strength = reduced || s.foilMode === FOIL_MAP.pbr ? 0
            : clamp01(s.foil) * clamp01(s.reveal) * clamp01(Math.hypot(x, y) * 3.6);
          this._backFilm.style.opacity = strength.toFixed(2);
          const tx = 21 * Math.tanh(x * 1.8);
          const ty = 18 * Math.tanh(y * 1.8);
          this._backFilm.style.transform = `translate3d(${tx.toFixed(2)}%, ${ty.toFixed(2)}%, 0)`;
        } else {
          const gx = x * 22;
          const gy = y * 19;
          const hRot = (backRelYaw * 0.75 - clampedPitch * 0.5).toFixed(1);
          const bholo = Math.min(1, 0.35 + (Math.abs(x) + Math.abs(y)) * 0.85) * Math.min(1.2, s.foil);
          this._backGlare.style.transform = `translate3d(${gx.toFixed(1)}%, ${gy.toFixed(1)}%, 0)`;
          this._backHolo.style.transform = `translate3d(${(gx * 0.65).toFixed(1)}%, ${(gy * 0.65).toFixed(1)}%, 0) rotate(${hRot}deg)`;
          this._backHolo.style.opacity = bholo.toFixed(2);
        }
      }
    }

    if (!isBackFacing && (this._dirty || motionActive || shimmer || turnedToFront)) {
      this._render(elapsed, shaderTiltX, shaderTiltY);
      this._dirty = false;
    } else if (isBackFacing && this._dirty) {
      this._dirty = false;
    }

    if (!this._raf && (motionActive || shimmer)) {
      this._raf = requestAnimationFrame(this._tick);
    }
  }

  setLayerAtlas(canvas, { popOver = true, cols = 3, rows = 2, isAtomic = false } = {}) {
    if (!canvas) {
      this._useLayers = 0;
      this._pendingAtlas = null;
      if (this._gl && this._layerTex) this._gl.deleteTexture(this._layerTex);
      this._layerTex = null;
      this._markDirty();
      return true;
    }
    const opts = { canvas, popOver: Boolean(popOver), cols: cols || 3, rows: rows || 2, isAtomic: Boolean(isAtomic) };
    const loaded = this._uploadLayerAtlas(canvas, opts);
    this._pendingAtlas = loaded ? opts : null;
    return loaded;
  }

  _uploadLayerAtlas(canvas, opts) {
    const gl = this._gl;
    if (!gl || !canvas || !this._glResources || gl.isContextLost()) return false;
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (!canvas.width || !canvas.height || canvas.width > limit || canvas.height > limit) return false;
    if (!this._layerProgram) {
      try {
        this._layerProgram = this._linkProgram(this._glResources.vs, this._fragmentSource.replace('#version 100', '#version 100\n#define RELIGHT_LAYER_DIAGNOSTIC 1'));
      } catch (error) {
        this.dispatchEvent(new CustomEvent('webglerror', { detail: { error, layerDiagnostic: true } }));
        return false;
      }
    }
    if (!this._layerTex) {
      this._layerTex = gl.createTexture();
      if (!this._layerTex) return false;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this._layerTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    this._atlasSize = [canvas.width, canvas.height];
    this._atlasGrid = [opts.cols, opts.rows];
    this._useLayers = opts.isAtomic ? 2 : 1;
    this._popOver = opts.popOver ? 1 : 0;
    this._markDirty();
    return true;
  }

  _render(elapsed, tiltX, tiltY, capture = null) {
    const gl = this._gl;
    if (!gl || !this._ready || !this._prog || gl.isContextLost()) return;
    const s = capture?.state || this._state;
    const light = capture?.light || this._light;
    const diag = s.layerDiagnostic && this._layerTex && this._layerProgram;
    if (s.bananaPbr && !diag && !this._bananaProgram && !this._bananaFailed) {
      try {
        this._bananaProgram = this._linkProgram(this._glResources.vs, this._fragmentSource.replace('#version 100', '#version 100\n#define RELIGHT_BANANA_PBR 1'));
      } catch (error) {
        this._bananaFailed = true;
        this.dispatchEvent(new CustomEvent('webglerror', { detail: { error, bananaPbr: true } }));
      }
    }
    const program = diag || (s.bananaPbr && this._bananaProgram);
    const u = program ? program.uniforms : this._u;
    const ls = this._loupeState;

    gl.useProgram(program ? program.prog : this._prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this._tex);
    gl.uniform1i(u.uTex, 0);
    gl.uniform2f(u.uTexSize, this._texSize[0], this._texSize[1]);
    gl.uniform2f(u.uTilt, tiltX, tiltY);
    gl.uniform2f(u.uCapturePose,capture?.yaw || 0,capture?.pitch || 0);
    gl.uniform3f(u.uLightPos, light.x, light.y, light.z);
    gl.uniform3fv(u.uLightColor, s.lightColor);
    gl.uniform3fv(u.uRimColor, s.rimColor);
    gl.uniform1f(u.uDepth, s.depth);
    gl.uniform1f(u.uNormalScale, s.normalScale);
    gl.uniform1f(u.uLightPower, s.lightPower);
    gl.uniform1f(u.uAmbient, s.ambient);
    gl.uniform1f(u.uMetallic, s.metallic);
    gl.uniform1f(u.uShadowStr, s.shadowStr);
    gl.uniform1f(u.uFoil, s.foil);
    gl.uniform1i(u.uFoilMode, s.foilMode);
    gl.uniform1f(u.uEtch, s.etch);
    gl.uniform1f(u.uReveal, s.reveal);
    gl.uniform1f(u.uWavePos, s.wavePos);
    gl.uniform1f(u.uTime, elapsed || 0);
    gl.uniform1i(u.uDebugMode, s.debugMode);
    gl.uniform1i(u.uRenderStyle, s.renderStyle);
    gl.uniform1i(u.uProtectedDetail, s.protectedDetail ? 1 : 0);
    gl.uniform1i(u.uMaterialMap, s.materialMap ? 1 : 0);
    gl.uniform1i(u.uTransparentFront, this._uploadedTransparentFront ? 1 : 0);
    gl.uniform1f(u.uSplitPos, this._splitState.pos);
    gl.uniform3f(u.uLoupe, ls.x, ls.y, capture ? 0 : ls.open);

    if (diag) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this._layerTex);
      gl.uniform1i(u.uLayerAtlas, 1);
      gl.uniform2f(u.uAtlasSize, this._atlasSize ? this._atlasSize[0] : 1536, this._atlasSize ? this._atlasSize[1] : 1360);
      gl.uniform2f(u.uAtlasGrid, this._atlasGrid ? this._atlasGrid[0] : 3, this._atlasGrid ? this._atlasGrid[1] : 2);
      gl.uniform1i(u.uUseLayers, this._useLayers || 0);
      gl.uniform1i(u.uPopOver, this._popOver ? 1 : 0);
      gl.uniform1f(u.uLayerSpread, s.layerSpread);
    }

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (capture) return;
    if (this._faceFront.dataset.gpu !== 'ready') this._faceFront.dataset.gpu = 'ready';
    if (s.materialMap) {
      const tilt = Math.min(1, Math.hypot(tiltX, tiltY) * .72);
      const strength = s.debugMode !== 0 || s.foilMode === FOIL_MAP.pbr ? 0 : Math.min(1, s.foil) *
        (s.renderStyle === 1 ? .35 : .68) * (.12 + .88 * tilt) * s.reveal;
      const opacity = strength.toFixed(2);
      if (this._materialEdge.style.opacity !== opacity) this._materialEdge.style.opacity = opacity;
    }
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('relight-card')) {
  customElements.define('relight-card', RelightCardElement);
}

if (typeof window !== "undefined") window.RelightCardElement = RelightCardElement;
})();
