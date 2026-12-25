/*
 * src/relight-pipeline.js — WebGL shader/texture pipeline, procedural card backs and
 * G-Buffer image utilities for <relight-card>.
 * Loaded after relight-shaders.js and before relight-card.js.
 */
(function (global) {
'use strict';

const shaderSource = global.SGM_RELIGHT_SHADERS;
if (!shaderSource) throw new Error('relight-shaders.js must load before relight-pipeline.js');
const { VERT_SRC, FRAG_SRC } = shaderSource;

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

/* --- WebGL pipeline (operates on the relight-card instance) --- */
function initWebGL(el) {
  const gl = el._canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  if (!gl) return;
  el._gl = gl;
  const fragmentPrecision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision || 0;
  const touchFirst = matchMedia('(hover: none) and (pointer: coarse)').matches;
  el._stablePrint = touchFirst || fragmentPrecision < 16;
  const lowPrecision = fragmentPrecision ? '' : '\n#define RELIGHT_LOW_FRAGMENT_PRECISION 1';
  const stablePrint = el._stablePrint ? '\n#define RELIGHT_STABLE_PRINT 1' : '';
  const vertexSource = VERT_SRC.replace('#version 100', '#version 100' + lowPrecision);
  el._fragmentSource = FRAG_SRC.replace('#version 100', '#version 100' + lowPrecision + stablePrint);
  let vs;
  let stable;
  try {
    vs = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    stable = linkProgram(gl, vs, el._fragmentSource);
  } catch (error) {
    if (vs) gl.deleteShader(vs);
    el._gl = null;
    el.dispatchEvent(new CustomEvent('webglerror', { detail: { error } }));
    return;
  }
  const { prog, fs, uniforms } = stable;
  el._prog = prog;
  el._u = uniforms;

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
  el._tex = tex;

  el._layerTex = null;
  el._layerProgram = null;
  el._bananaProgram = null;
  el._bananaFailed = false;
  el._atlasSize = null;
  el._atlasGrid = null;
  el._useLayers = 0;
  el._popOver = 1;
  el._glResources = { vs, fs, prog, buf, tex };
  if (el._pendingAtlas) uploadLayerAtlas(el, el._pendingAtlas.canvas, el._pendingAtlas);
}

function compileShader(gl, type, source) {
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

function linkProgram(gl, vs, fragment) {
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragment);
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

function cleanupWebGL(el) {
  const gl = el._gl;
  const r = el._glResources;
  if (gl && r) {
    if (r.tex) gl.deleteTexture(r.tex);
    if (el._layerTex) gl.deleteTexture(el._layerTex);
    if (el._layerProgram) {
      gl.deleteProgram(el._layerProgram.prog);
      gl.deleteShader(el._layerProgram.fs);
    }
    if (el._bananaProgram) {
      gl.deleteProgram(el._bananaProgram.prog);
      gl.deleteShader(el._bananaProgram.fs);
    }
    if (r.buf) gl.deleteBuffer(r.buf);
    if (r.prog) gl.deleteProgram(r.prog);
    if (r.vs) gl.deleteShader(r.vs);
    if (r.fs) gl.deleteShader(r.fs);
  }
  el._glResources = null;
  el._layerProgram = null;
  el._bananaProgram = null;
  el._layerTex = null;
  el._faceFront.removeAttribute('data-gpu');
  el._prog = null;
  el._tex = null;
  el._u = null;
  el._gl = null;
  el._ready = false;
}

function uploadTexture(el, source) {
  const gl = el._gl;
  if (!gl || !el._tex || gl.isContextLost()) return false;
  const w = source.naturalWidth || source.width;
  const h = source.naturalHeight || source.height;
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  if (!w || !h || w > limit || h > limit) return false;
  el._texSize = [w, h];
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, el._tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const transparentFront = el._hasTransparentFront();
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, transparentFront);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); // Atlas keeps its existing straight-alpha sampling.
  el._uploadedTransparentFront = transparentFront;
  el._ready = true;
  el._markDirty();
  if (el._pageVisible && el._inViewport && !el._wasBackFacing) {
    const elapsed = (performance.now() - el._startTime) / 1000;
    el._render(elapsed, el._lastTiltX, el._lastTiltY);
    el._dirty = false;
  }
  return true;
}

function uploadLayerAtlas(el, canvas, opts) {
  const gl = el._gl;
  if (!gl || !canvas || !el._glResources || gl.isContextLost()) return false;
  const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  if (!canvas.width || !canvas.height || canvas.width > limit || canvas.height > limit) return false;
  if (!el._layerProgram) {
    try {
      el._layerProgram = linkProgram(gl, el._glResources.vs, el._fragmentSource.replace('#version 100', '#version 100\n#define RELIGHT_LAYER_DIAGNOSTIC 1'));
    } catch (error) {
      el.dispatchEvent(new CustomEvent('webglerror', { detail: { error, layerDiagnostic: true } }));
      return false;
    }
  }
  if (!el._layerTex) {
    el._layerTex = gl.createTexture();
    if (!el._layerTex) return false;
  }
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, el._layerTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  el._atlasSize = [canvas.width, canvas.height];
  el._atlasGrid = [opts.cols, opts.rows];
  el._useLayers = opts.isAtomic ? 2 : 1;
  el._popOver = opts.popOver ? 1 : 0;
  el._markDirty();
  return true;
}

function render(el, elapsed, tiltX, tiltY, capture = null) {
  const gl = el._gl;
  if (!gl || !el._ready || !el._prog || gl.isContextLost()) return;
  const s = capture?.state || el._state;
  const light = capture?.light || el._light;
  const diag = s.layerDiagnostic && el._layerTex && el._layerProgram;
  if (s.bananaPbr && !diag && !el._bananaProgram && !el._bananaFailed) {
    try {
      el._bananaProgram = linkProgram(gl, el._glResources.vs, el._fragmentSource.replace('#version 100', '#version 100\n#define RELIGHT_BANANA_PBR 1'));
    } catch (error) {
      el._bananaFailed = true;
      el.dispatchEvent(new CustomEvent('webglerror', { detail: { error, bananaPbr: true } }));
    }
  }
  const program = diag || (s.bananaPbr && el._bananaProgram);
  const u = program ? program.uniforms : el._u;
  const ls = el._loupeState;

  gl.useProgram(program ? program.prog : el._prog);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, el._tex);
  gl.uniform1i(u.uTex, 0);
  gl.uniform2f(u.uTexSize, el._texSize[0], el._texSize[1]);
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
  gl.uniform1i(u.uTransparentFront, el._uploadedTransparentFront ? 1 : 0);
  gl.uniform1f(u.uSplitPos, el._splitState.pos);
  gl.uniform3f(u.uLoupe, ls.x, ls.y, capture ? 0 : ls.open);

  if (diag) {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, el._layerTex);
    gl.uniform1i(u.uLayerAtlas, 1);
    gl.uniform2f(u.uAtlasSize, el._atlasSize ? el._atlasSize[0] : 1536, el._atlasSize ? el._atlasSize[1] : 1360);
    gl.uniform2f(u.uAtlasGrid, el._atlasGrid ? el._atlasGrid[0] : 3, el._atlasGrid ? el._atlasGrid[1] : 2);
    gl.uniform1i(u.uUseLayers, el._useLayers || 0);
    gl.uniform1i(u.uPopOver, el._popOver ? 1 : 0);
    gl.uniform1f(u.uLayerSpread, s.layerSpread);
  }

  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  if (capture) return;
  if (el._faceFront.dataset.gpu !== 'ready') el._faceFront.dataset.gpu = 'ready';
  if (s.materialMap) {
    const tilt = Math.min(1, Math.hypot(tiltX, tiltY) * .72);
    const strength = s.debugMode !== 0 || s.foilMode === FOIL_MAP.pbr ? 0 : Math.min(1, s.foil) *
      (s.renderStyle === 1 ? .35 : .68) * (.12 + .88 * tilt) * s.reveal;
    const opacity = strength.toFixed(2);
    if (el._materialEdge.style.opacity !== opacity) el._materialEdge.style.opacity = opacity;
  }
}
global.SGM_RELIGHT_PIPELINE = Object.freeze({
  CARD_BACKS, BACK_STYLE_KEYS, FOIL_MAP, FOIL_NAMES, DEBUG_MAP, DEBUG_NAMES,
  clamp01, parseHexColor, rgbToHex, boxBlurFloatFast, dilateMaxFast,
  percentileNormField, detectCanvasGridBounds, browserAntiTearProcess,
  initWebGL, compileShader, linkProgram, cleanupWebGL, uploadTexture, uploadLayerAtlas, render,
});
})(typeof window !== 'undefined' ? window : globalThis);
