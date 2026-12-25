(function () {
/**
 * <relight-card> — WebGL G-Buffer 3D parallax & holographic relighting web component.
 *
 * Based on banana-relight-card, Copyright (c) 2026 BlacksoilShi (Potebo), MIT.
 * See ../docs/licenses/banana-relight-card-MIT.txt.
 *
 * Split modules (must load in this order):
 *   src/relight-shaders.js   — GLSL shader sources
 *   src/relight-pipeline.js  — WebGL program/texture/render pipeline + G-Buffer utilities
 *   src/relight-card.js      — this custom-element state machine, DOM/SVG and interaction layer
 */
const DEFAULT_LIGHT_X = 0.93;
const DEFAULT_LIGHT_Y = 0.96;
const DEFAULT_LIGHT_Z = 1.40;

const RelightPipeline = window.SGM_RELIGHT_PIPELINE;
if (!RelightPipeline) throw new Error('relight-shaders.js and relight-pipeline.js must load before relight-card.js');
const {
  CARD_BACKS, BACK_STYLE_KEYS, FOIL_MAP, FOIL_NAMES, DEBUG_MAP, DEBUG_NAMES,
  clamp01, parseHexColor, rgbToHex, boxBlurFloatFast, dilateMaxFast,
  percentileNormField, detectCanvasGridBounds, browserAntiTearProcess,
} = RelightPipeline;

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


  _initWebGL() { RelightPipeline.initWebGL(this); }

  _compileShader(type, source) { return RelightPipeline.compileShader(this._gl, type, source); }

  _linkProgram(vs, fragment) { return RelightPipeline.linkProgram(this._gl, vs, fragment); }

  _cleanupWebGL() { RelightPipeline.cleanupWebGL(this); }

  _hasTransparentFront() {
    return this.hasAttribute('transparent-front') && this.getAttribute('transparent-front') !== 'false';
  }

  _uploadTexture(source) { return RelightPipeline.uploadTexture(this, source); }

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


  _uploadLayerAtlas(canvas, opts) { return RelightPipeline.uploadLayerAtlas(this, canvas, opts); }

  _render(elapsed, tiltX, tiltY, capture = null) { RelightPipeline.render(this, elapsed, tiltX, tiltY, capture); }
}

if (typeof customElements !== 'undefined' && !customElements.get('relight-card')) {
  customElements.define('relight-card', RelightCardElement);
}

if (typeof window !== "undefined") window.RelightCardElement = RelightCardElement;
})();
