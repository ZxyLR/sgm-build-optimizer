/*
 * src/relight-shaders.js — Pure GLSL sources for <relight-card>.
 * Loaded before relight-pipeline.js and relight-card.js; no DOM or WebGL calls here.
 */
(function (global) {
'use strict';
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

global.SGM_RELIGHT_SHADERS = Object.freeze({ VERT_SRC, FRAG_SRC });
})(typeof window !== 'undefined' ? window : globalThis);
