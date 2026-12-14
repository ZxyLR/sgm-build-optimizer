/*
 * src/card-back.js — 3D Holographic Collectible Build Card Back Engine
 * Reads index.html Build Optimizer data (localStorage: sgm_saved_builds_v1,
 * sgm_loadouts_v1, sgm_export_watermark) and renders a 720x960 (3:4) HiDPI
 * collector foil card back featuring:
 *   1. Identity: Variant + Fighter (concise bilingual/CN) + Element Icon + Easter Egg
 *   2. Core Stats: Diamond Lv.60 Base ATK / HP + Direct Percentage Gain Overview
 *   3. Full-size ledger: affix totals only; the five moves and guest stay in the editor
 *   4. Custom Watermark + Collector Serial Number
 */
(function (globalScope) {
  'use strict';

  const { cardEditionText } = typeof window === 'undefined'
    ? require('./card-edition.js') : globalScope.SGM_CARD_EDITION;

  const SAVED_BUILDS_KEY = 'sgm_saved_builds_v1';
  const LOADOUT_KEY = 'sgm_loadouts_v1';
  const WATERMARK_KEY = 'sgm_export_watermark';
  const BACK_CUSTOM_KEY = 'sgm_card_back_custom_v1';

  const BACK_W = 720;
  const BACK_H = 960;
  const TIER_MAX_LEVEL = [30, 40, 50, 60];
  // These are site/editor labels, not purported quotes from the game client.
  const PRINT_UI = {
    zh: ['基础 ATK','基础 HP','合计','属性总览','面板属性','未点树','无爆满树','满树'],
    en: ['Base ATK','Base HP','Total','Stat overview','Panel stats','No tree','Critless tree','Full tree'],
    es: ['ATQ base','PS base','Total','Atributos','Estadísticas','Sin árbol','Árbol sin crítico','Árbol completo'],
    'pt-br': ['ATQ base','PV base','Total','Atributos','Atributos finais','Sem árvore','Árvore sem crítico','Árvore completa'],
    ja: ['基礎攻撃力','基礎体力','合計','能力値一覧','最終能力値','ツリー未解放','クリティカルなし','ツリー解放済み'],
    ko: ['기본 공격력','기본 체력','합계','능력치 요약','최종 능력치','트리 미해금','치명타 미해금','트리 전체 해금'],
    fr: ['ATQ de base','PV de base','Total','Attributs','Stats finales','Sans arbre','Arbre sans critique','Arbre complet'],
    de: ['Basis-ANG','Basis-LP','Summe','Attributübersicht','Endwerte','Ohne Baum','Baum ohne Krit','Voller Baum'],
    ru: ['Баз. атака','Баз. здоровье','Итого','Характеристики','Итоговые статы','Без ветки','Ветка без критов','Полная ветка'],
  };
  // Short stat-header text in the two-column ledger. Keep semantic IDs in
  // LEDGER_ORDER so labels never shift the underlying calculated values.
  const PRINT_STAT_UI = {
    en: ['ATK','HP','Piercing','Defense','Accuracy','Resistance','Element bonus','Meter gain','Tag cooldown','Special cooldown','Crit rate','Crit resist','Crit damage'],
    es: ['ATQ','PS','Penetración','Defensa','Precisión','Resistencia','Bono elemental','Carga de barra','Rec. de relevo','Rec. especial','Tasa crítica','Resist. a críticos','Daño crítico'],
    'pt-br': ['ATQ','PV','Perfuração','Defesa','Precisão','Resistência','Bônus elemental','Ganho de barra','Rec. de troca','Rec. especial','Chance crítica','Resist. a críticos','Dano crítico'],
    ja: ['攻撃力','体力','貫通','防御力','命中率','耐性','属性ボーナス','ゲージ増加','交代クールダウン','必殺技クールダウン','クリティカル率','クリティカル耐性','クリティカルダメージ'],
    ko: ['공격력','체력','관통','방어력','명중률','저항','속성 보너스','게이지 증가','교체 재사용','특수기 재사용','치명타 확률','치명타 저항','치명타 피해'],
    fr: ['ATQ','PV','Pénétration','Défense','Précision','Résistance','Bonus élémentaire','Gain de jauge','Recharge relais','Recharge spéciale','Taux critique','Résist. critique','Dégâts critiques'],
    de: ['ANG','LP','Durchschlag','Verteidigung','Genauigkeit','Resistenz','Elementbonus','Leistengewinn','Wechsel-Abklingzeit','Spezial-Abklingzeit','Krit. Rate','Krit. Resistenz','Krit. Schaden'],
    ru: ['Атака','Здоровье','Пробивание','Защита','Точность','Сопротивление','Бонус стихии','Прирост шкалы','Перезар. смены','Перезар. приёма','Шанс крита','Сопр. критам','Крит. урон'],
  };
  const BUILD_UI = {
    zh: ['已保存方案','基础面板（不叠加词条）','仅展示角色基础面板属性','无额外词条','未选择客串','卡背自定义配置（已保存）','已读取当前招式搭配 · 未保存词条','图鉴推荐配招 · 未配置词条'],
    en: ['Saved build','Base panel (no affixes)','Base fighter stats only','No added affixes','No Guest Star selected','Custom back saved','Current moves · no saved affixes','Suggested moves · no affixes'],
    es: ['Build guardada','Panel base (sin afijos)','Solo atributos base','Sin afijos añadidos','Sin estrella invitada','Reverso personalizado guardado','Movimientos actuales · sin afijos guardados','Movimientos sugeridos · sin afijos'],
    'pt-br': ['Build salva','Painel base (sem afixos)','Só atributos base','Sem afixos adicionais','Sem convidado','Verso personalizado salvo','Golpes atuais · sem afixos salvos','Golpes sugeridos · sem afixos'],
    ja: ['保存済みビルド','基本パネル（追加効果なし）','ファイターの基本能力値のみ','追加効果なし','ゲストスター未選択','カスタム裏面を保存済み','現在の技構成 · 効果未保存','おすすめ技構成 · 効果未設定'],
    ko: ['저장된 빌드','기본 능력치 (추가 효과 없음)','기본 능력치만 표시','추가 효과 없음','게스트 스타 미선택','커스텀 뒷면 저장됨','현재 기술 구성 · 효과 미저장','추천 기술 구성 · 효과 없음'],
    fr: ['Build sauvegardé','Stats de base (sans affixes)','Attributs de base uniquement','Aucun affixe ajouté','Aucune vedette invitée','Verso personnalisé enregistré','Coups actuels · aucun affixe enregistré','Coups conseillés · sans affixes'],
    de: ['Gespeicherter Build','Basiswerte (ohne Affixe)','Nur Grundwerte der Kämpfer','Keine zusätzlichen Affixe','Kein Gaststar ausgewählt','Eigene Rückseite gespeichert','Aktuelle Angriffe · keine gespeicherten Affixe','Empfohlene Angriffe · keine Affixe'],
    ru: ['Сохранённая сборка','Базовые статы (без аффиксов)','Только базовые характеристики','Нет новых аффиксов','Гость не выбран','Оборот сохранён','Текущие приёмы · без сохранённых аффиксов','Рекомендуемые приёмы · без аффиксов'],
  };
  const uiFor = lang => BUILD_UI[globalScope.SGM_LOCALES?.normalize(lang) || lang] || BUILD_UI.zh;
  const TIER_NAMES_EN = ['Bronze','Silver','Gold','Diamond'];
  const ELEMENT_CODE = {wind:'a', dark:'d', fire:'f', light:'l', neutral:'n', water:'w'};
  const ELEMENT_EN = {wind:'Air', dark:'Dark', fire:'Fire', light:'Light', neutral:'Neutral', water:'Water'};
  const TIER_NAMES_ZH = ['铜卡', '银卡', '金卡', '钻卡'];

  const STAT_DEFS = [
    { id: 0,  cn: '攻击',   short: '攻击',   neg: false, color: '#f87171' },
    { id: 1,  cn: '穿透',   short: '穿透',   neg: false, color: '#fb923c' },
    { id: 2,  cn: '暴伤',   short: '暴伤',   neg: false, color: '#fbbf24' },
    { id: 3,  cn: '暴击',   short: '暴击',   neg: false, color: '#facc15' },
    { id: 4,  cn: '元素',   short: '元素',   neg: false, color: '#a78bfa' },
    { id: 5,  cn: '特冷',   short: '特冷',   neg: true,  color: '#38bdf8' },
    { id: 6,  cn: '充条',   short: '充条',   neg: false, color: '#22d3ee' },
    { id: 7,  cn: '准度',   short: '准度',   neg: false, color: '#34d399' },
    { id: 9,  cn: '生命',   short: '生命',   neg: false, color: '#4ade80' },
    { id: 10, cn: '防御',   short: '防御',   neg: false, color: '#60a5fa' },
    { id: 11, cn: '暴抗',   short: '暴抗',   neg: false, color: '#818cf8' },
    { id: 12, cn: '抗性',   short: '抗性',   neg: false, color: '#c084fc' },
    { id: 13, cn: '换冷',   short: '换冷',   neg: true,  color: '#94a3b8' },
  ];
  const STAT_BY_ID = Object.fromEntries(STAT_DEFS.map(s => [s.id, s]));

  const ELEM_META = {
    fire:    { cn: '火', icon: 'ElementalIconFire.png',    accent: '#fb7185', glow: '#f43f5e', bgTop: '#241016', bgBot: '#0f080c', foil: '#fda4af' },
    water:   { cn: '水', icon: 'ElementalIconWater.png',   accent: '#38bdf8', glow: '#0ea5e9', bgTop: '#0d1e2e', bgBot: '#070e18', foil: '#7dd3fc' },
    wind:    { cn: '风', icon: 'ElementalIconWind.png',    accent: '#4ade80', glow: '#22c55e', bgTop: '#0e241b', bgBot: '#07120e', foil: '#86efac' },
    light:   { cn: '光', icon: 'ElementalIconLight.png',   accent: '#fbbf24', glow: '#f59e0b', bgTop: '#261e0e', bgBot: '#110d07', foil: '#fde68a' },
    dark:    { cn: '暗', icon: 'ElementalIconDark.png',    accent: '#c084fc', glow: '#a855f7', bgTop: '#1d122c', bgBot: '#0b0814', foil: '#e9d5ff' },
    neutral: { cn: '无', icon: 'ElementalIconNeutral.png', accent: '#cbd5e1', glow: '#94a3b8', bgTop: '#1a1e28', bgBot: '#0b0d14', foil: '#e2e8f0' },
  };

  // Match data/moves.json guest element codes (0..5 or suffix a/d/f/l/n/w)
  const GUEST_EL_NUM = { 0: 'neutral', 1: 'fire', 2: 'water', 3: 'wind', 4: 'dark', 5: 'light' };
  const GUEST_EL_CHAR = { n: 'neutral', f: 'fire', w: 'water', a: 'wind', l: 'light', d: 'dark' };

  function guestElementKey(move, moveId) {
    if (move && typeof move.element === 'number' && GUEST_EL_NUM[move.element]) {
      return GUEST_EL_NUM[move.element];
    }
    const m = /_([adflnw])\d*$/i.exec(moveId || '');
    return m ? (GUEST_EL_CHAR[m[1].toLowerCase()] || 'neutral') : 'neutral';
  }

  function guestDisplayName(move, moveId, lang = 'zh') {
    if (!move) return uiFor(lang)[4];
    const elKey = guestElementKey(move, moveId);
    const locale = globalScope.SGM_LOCALES;
    const game = locale?.game(lang);
    const element = game?.elements?.[ELEMENT_CODE[elKey]] || (lang === 'zh' ? ELEM_META[elKey].cn : ELEMENT_EN[elKey]);
    const original = (lang === 'zh' ? move.cn || move.en : move.en || move.cn) || moveId || '';
    const shortName = game?.guestTitles?.[moveId] || original.trim().split(/\s*[·•]\s*/).at(-1);
    return lang === 'zh' ? `${element}·${shortName}` : `${element} · ${shortName}`;
  }

  function linePercent(statId, points, isGuest) {
    const pts = Math.max(0, Math.round(Number(points) || 0));
    if (isGuest) return 2 * (pts + 1);
    const startsAtSix = statId === 0 || statId === 9 || statId === 11;
    return 3 * (pts + 1) + (startsAtSix ? 3 : 0);
  }

  // Banker's rounding matches src/native-card.js evolution scaling exactly.
  function roundHalfToEven(n) {
    const f = Math.floor(n);
    const diff = n - f;
    if (Math.abs(diff - 0.5) < 1e-9) return (f % 2 === 0) ? f : f + 1;
    return Math.round(n);
  }

  // Variant data stores Diamond Lv.1 base ATK/HP. Scale down to the requested
  // tier, then apply the growth tree and level multipliers used by the exporter.
  // OC white-board stats live at the variant's own tier and evolve either way.
  function computeBaseStats(variant, {
    targetTier = 3, level = null, fullTree = true, noCritTree = false, isVariantDiamondBase = true,
  } = {}) {
    const tier = Math.max(0, Math.min(3, targetTier | 0));
    const maxLvl = TIER_MAX_LEVEL[tier];
    const lvl = Math.max(1, Math.min(maxLvl, level == null ? maxLvl : (level | 0)));
    if (Number.isFinite(variant?.atk) && Number.isFinite(variant?.hp)) {
      let baseAtk = variant.atk;
      let baseHp = variant.hp;
      if (isVariantDiamondBase) {
        for (let i = 0; i < 3 - tier; i++) {
          baseAtk = roundHalfToEven(baseAtk / 1.95);
          baseHp = roundHalfToEven(baseHp / 1.95);
        }
      } else {
        const nativeTier = Math.max(0, Math.min(3, (variant?.tier ?? tier) | 0));
        const steps = tier - nativeTier;
        for (let i = 0; i < Math.abs(steps); i++) {
          baseAtk = roundHalfToEven(steps > 0 ? baseAtk * 1.95 : baseAtk / 1.95);
          baseHp = roundHalfToEven(steps > 0 ? baseHp * 1.95 : baseHp / 1.95);
        }
      }
      const atkMul = fullTree ? (noCritTree ? 1.34 : 1.5) : 1.0;
      const hpMul = fullTree ? 1.5 : 1.0;
      const lvlMul = 1 + (lvl - 1) / 5;
      return {
        atk: Math.ceil(baseAtk * atkMul * lvlMul),
        hp: Math.ceil(baseHp * hpMul * lvlMul),
        tier, level: lvl, fullTree, noCritTree,
      };
    }
    // Synthetic fixtures may carry pre-scaled diamond values instead.
    return {
      atk: Math.round(variant?.dAtk || 0),
      hp: Math.round(variant?.dHp || 0),
      tier, level: lvl, fullTree, noCritTree,
    };
  }

  function readJsonLS(key) {
    try {
      const raw = localStorage.getItem(key);
      const value = raw ? JSON.parse(raw) : null;
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }

  function writeJsonLS(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch {
      return false;
    }
  }

  function readWatermark() {
    try {
      const wm = (localStorage.getItem(WATERMARK_KEY) || '').trim();
      return wm || 'SGM Build Optimizer';
    } catch {
      return 'SGM Build Optimizer';
    }
  }

  // Lazy catalog loader supporting both live HTTP fetch and single-file inline preview
  let catalogPromise = null;
  function loadBackCatalog() {
    if (catalogPromise) return catalogPromise;
    catalogPromise = (async () => {
      const inline = globalScope.__SGM_BACK_DATA__ || null;
      const loadJson = async (url, fallbackKey) => {
        if (inline && inline[fallbackKey]) return inline[fallbackKey];
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
          if (r.ok) return await r.json();
        } catch {}
        return {};
      };
      const [moves, guides, easterEggs, imprints] = await Promise.all([
        loadJson('./data/moves.json', 'moves'),
        loadJson('./data/guides-core.json', 'guides'),
        loadJson('./data/variant-easter-eggs.json', 'easterEggs'),
        loadJson('./data/variant-imprints.json', 'imprints'),
      ]);
      const imprintsOk = imprints?.schema === 1 && imprints?.icons;
      return {
        moves: moves || {}, guides: guides || {}, easterEggs: easterEggs || {},
        works: imprintsOk ? imprints.works || {} : {},
        icons: imprintsOk ? imprints.icons : {},
      };
    })();
    catalogPromise = catalogPromise.then(catalog => {
      if (!Object.keys(catalog.moves).length) catalogPromise = null;
      return catalog;
    });
    return catalogPromise;
  }

  // Export-card badges ship as validated 24-unit layers; anything malformed
  // stays off the print so a bad asset can never break a card render.
  const EDITION_DIRECT = new Set(['confirmed', 'documented', 'original']);
  const isBadgeRecord = value => value && typeof value === 'object' && !Array.isArray(value);
  const isBadgeColor = value => typeof value === 'string' && (value === 'accent' || /^#[0-9a-f]{6}$/i.test(value));
  function editionBadge(layers) {
    if (!Array.isArray(layers) || !layers.length || layers.length > 18) return null;
    return layers.every(layer => isBadgeRecord(layer)
      && typeof layer.d === 'string' && layer.d.length <= 1300 && /^M[\s\d.,+AaCcHhLlMmQqSsTtVvZzEe-]+$/.test(layer.d)
      && (isBadgeColor(layer.fill) || isBadgeColor(layer.stroke))
      && (layer.fill === undefined || isBadgeColor(layer.fill))
      && (layer.stroke === undefined || isBadgeColor(layer.stroke))
      && (layer.sw === undefined || (Number.isFinite(layer.sw) && layer.sw >= .4 && layer.sw <= 3)))
      ? layers : null;
  }
  function badgeForVariant(variant, catalog) {
    const row = catalog?.easterEggs?.variants?.[variant?.id];
    if (!EDITION_DIRECT.has(row?.status)) return null;
    return editionBadge(catalog?.icons?.[variant.id]);
  }

  function defaultSerialForVariant(variant, allVariants) {
    const list = Array.isArray(allVariants) && allVariants.length ? allVariants : (globalScope.VARIANTS || []);
    const idx = list.findIndex(v => v.id === variant.id);
    const num = idx >= 0 ? idx + 1 : 1;
    const total = list.length || 1;
    return `NO. ${String(num).padStart(3, '0')} / ${total}`;
  }

  function resolveDefaultLoadout(variant, moves, guides) {
    const sets = guides.movesetsByVariant?.[variant.id];
    return globalScope.SGMLoadoutDefaults?.createDefaultLoadout(variant, moves, sets)
      || { slots: Array(5).fill(null), guest: null };
  }

  function validLoadout(loadout, variant, catalog) {
    if (!Array.isArray(loadout?.slots) || loadout.slots.length !== 5) return null;
    return {
      slots: loadout.slots.map(id => catalog[id]?.ch === variant.ch && catalog[id]?.type !== 'GUEST' ? id : null),
      guest: catalog[loadout.guest]?.type === 'GUEST' ? loadout.guest : null,
    };
  }

  function extractFromOptimizerSnapshot(snap, loadout, lang = 'zh') {
    const parseRow = (row, isGuest) => Array.from({ length: 3 }, (_, i) => {
      const stat = row?.cur?.[i];
      const points = row?.pts?.[i];
      if (!Number.isInteger(stat) || !STAT_BY_ID[stat] || !Number.isInteger(points) || points < 0) return null;
      return { stat, pct: linePercent(stat, points, isGuest) };
    });
    const guestEnabled = snap.guestOn !== false;
    return {
      source: 'optimizer',
      sourceLabel: lang === 'zh' ? `已读取优化器方案「${snap.name || '已保存'}」` : snap.name || uiFor(lang)[0],
      tree: snap.tree !== false,
      noCritTree: Boolean(snap.noCrit),
      moves: loadout.slots.map((moveId, i) => ({ moveId, substats: parseRow(snap.moves[i], false) })),
      guest: { moveId: guestEnabled ? loadout.guest : null, substats: guestEnabled ? parseRow(snap.moves[5], true) : [] },
    };
  }

  function resolveBuildForVariant(variant, catalog, allVariants, { ignoreCustom = false, lang = 'zh' } = {}) {
    const { moves = {}, guides = {}, easterEggs = {}, works = {}, icons = {} } = catalog || {};
    const { credit, caption } = cardEditionText(variant, easterEggs.variants, lang, works);
    const shared = {
      easterEgg: credit || caption,
      badge: badgeForVariant(variant, { easterEggs, icons }),
      serial: defaultSerialForVariant(variant, allVariants),
      watermark: readWatermark(),
    };
    const c = readJsonLS(BACK_CUSTOM_KEY)[variant.id];
    const loadoutState = readJsonLS(LOADOUT_KEY)[variant.ch];
    const stored = validLoadout(loadoutState?.groups?.[loadoutState.active ?? 0], variant, moves);
    const base = stored || resolveDefaultLoadout(variant, moves, guides);
    if (!ignoreCustom && Array.isArray(c?.moves) && c.moves.length === 5 && c.guest) {
      const clean = row => Array.from({length: 3}, (_, i) => {
        const s = row?.substats?.[i];
        return STAT_BY_ID[s?.stat] && Number.isFinite(s.pct)
          ? {stat: s.stat, pct: Math.max(0, Math.min(99, s.pct))} : null;
      });
      const selected = validLoadout({ slots: c.moves.map(row => row?.moveId), guest: c.guest.moveId }, variant, moves);
      return {
        ...shared,
        source: 'custom',
        sourceLabel: uiFor(lang)[5],
        serial: typeof c.serial === 'string' ? c.serial : shared.serial,
        watermark: typeof c.watermark === 'string' ? c.watermark : shared.watermark,
        moves: selected.slots.map((moveId, i) => ({moveId, substats: clean(c.moves[i])})),
        guest: {moveId: selected.guest, substats: clean(c.guest)},
      };
    }

    const optList = readJsonLS(SAVED_BUILDS_KEY)[variant.id];
    const latest = Array.isArray(optList) && optList.filter(s => Array.isArray(s?.moves))
      .reduce((best, curr) => !best || Number(curr.savedAt || 0) >= Number(best.savedAt || 0) ? curr : best, null);
    if (latest) {
      const saved = validLoadout(latest.loadout, variant, moves);
      return { ...shared, ...extractFromOptimizerSnapshot(latest, saved || base, lang) };
    }
    return {
      ...shared,
      source: stored ? 'loadout' : 'preset',
      sourceLabel: uiFor(lang)[stored ? 6 : 7],
      moves: base.slots.map(moveId => ({ moveId, substats: [] })),
      guest: { moveId: base.guest, substats: [] },
    };
  }

  // Keep visual overrides separate: editing a card must not replace optimizer loadouts.
  function saveCustomBuild(variantId, build) {
    const store = readJsonLS(BACK_CUSTOM_KEY);
    store[variantId] = {
      ...store[variantId], // Keep legacy custom text in storage, not on the card.
      serial: build.serial, watermark: build.watermark,
      moves: build.moves, guest: build.guest,
    };
    return writeJsonLS(BACK_CUSTOM_KEY, store);
  }

  function clearCustomBuild(variantId) {
    const store = readJsonLS(BACK_CUSTOM_KEY);
    if (!(variantId in store)) return true;
    delete store[variantId];
    return writeJsonLS(BACK_CUSTOM_KEY, store);
  }

  // Card-back preferences are display-only: the build snapshot comes from the
  // optimizer, so a visitor never has to edit move slots to pick a build.
  function saveBackPrefs(variantId, prefs = {}) {
    const store = readJsonLS(BACK_CUSTOM_KEY);
    const current = store[variantId] && typeof store[variantId] === 'object' ? store[variantId] : {};
    const next = { ...current };
    for (const key of ['selectedBuild', 'watermark', 'serial', 'backStyle']) {
      if (key in prefs) next[key] = prefs[key];
    }
    store[variantId] = next;
    return writeJsonLS(BACK_CUSTOM_KEY, store);
  }

  function listBuildsForVariant(variant, catalog, allVariants, { lang = 'zh' } = {}) {
    const { moves = {}, guides = {}, easterEggs = {}, works = {}, icons = {} } = catalog || {};
    const { credit, caption } = cardEditionText(variant, easterEggs.variants, lang, works);
    const pref = readJsonLS(BACK_CUSTOM_KEY)[variant.id];
    const loadoutState = readJsonLS(LOADOUT_KEY)[variant.ch];
    const stored = validLoadout(loadoutState?.groups?.[loadoutState.active ?? 0], variant, moves);
    const base = stored || resolveDefaultLoadout(variant, moves, guides);
    const shared = {
      easterEgg: credit || caption,
      badge: badgeForVariant(variant, { easterEggs, icons }),
      serial: typeof pref?.serial === 'string' ? pref.serial : defaultSerialForVariant(variant, allVariants),
      watermark: typeof pref?.watermark === 'string' ? pref.watermark : readWatermark(),
    };
    const savedList = readJsonLS(SAVED_BUILDS_KEY)[variant.id];
    const saved = (Array.isArray(savedList) ? savedList.filter(s => Array.isArray(s?.moves)) : [])
      .sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0));

    const options = saved.map((snap, idx) => {
      const build = {
        ...shared,
        ...extractFromOptimizerSnapshot(snap, validLoadout(snap.loadout, variant, moves) || base, lang),
      };
      const totals = summarizeTotals(build, lang);
      return {
        id: 'saved:' + (snap.name || idx),
        kind: 'optimizer',
        name: snap.name || uiFor(lang)[0],
        savedAt: Number(snap.savedAt || 0),
        objective: snap.objective === 'defense' ? 'defense' : 'attack',
        tree: snap.tree !== false,
        noCritTree: Boolean(snap.noCrit),
        summary: totals.items.slice(0, 3).map(x => x.text).join(' · ') || uiFor(lang)[3],
        build,
      };
    });

    options.push({
      id: '__base__',
      kind: 'baseline',
      name: uiFor(lang)[1],
      objective: null,
      tree: true,
      noCritTree: false,
      summary: uiFor(lang)[2],
      build: {
        ...shared,
        source: stored ? 'loadout' : 'preset',
        sourceLabel: lang === 'zh' ? '基础面板（未叠加配点词条）' : uiFor(lang)[1],
        tree: true,
        noCritTree: false,
        moves: base.slots.map(moveId => ({ moveId, substats: [] })),
        guest: { moveId: base.guest, substats: [] },
      },
    });

    let selectedId = '__base__';
    if (pref?.selectedBuild && options.some(option => option.id === pref.selectedBuild)) {
      selectedId = pref.selectedBuild;
    } else if (saved.length) {
      selectedId = options[0].id;
    }

    return {
      options,
      selectedId,
      backStyle: typeof pref?.backStyle === 'string' ? pref.backStyle : null,
      watermark: shared.watermark,
      serial: shared.serial,
      easterEgg: shared.easterEgg,
    };
  }

  function summarizeTotals(build, lang = 'zh') {
    const totals = new Map();
    const addSub = (s) => {
      if (!s || STAT_BY_ID[s.stat] == null) return;
      const pct = Number(s.pct) || 0;
      if (pct <= 0) return;
      totals.set(s.stat, (totals.get(s.stat) || 0) + pct);
    };
    (build.moves || []).forEach(m => (m.substats || []).forEach(addSub));
    (build.guest?.substats || []).forEach(addSub);

    const items = [];
    for (const def of STAT_DEFS) {
      const raw = totals.get(def.id) || 0;
      if (raw <= 0) continue;
      const sign = def.neg ? '-' : '+';
      const label = PRINT_STAT_UI[lang]?.[LEDGER_ORDER.indexOf(def.id)] || def.short;
      items.push({
        id: def.id,
        label,
        raw,
        text: `${label} ${sign}${raw}%`,
        color: def.color,
      });
    }
    return {
      atkPct: totals.get(0) || 0,
      hpPct: totals.get(9) || 0,
      items,
    };
  }

  // The back borrows the profile seal and two headline icons from the export card.
  const MASTERY = {
    an: 'Annie', bb: 'BigBand', bd: 'BlackDahlia', be: 'Beowulf', ce: 'Cerebella',
    do: 'Double', el: 'Eliza', fi: 'Filia', fu: 'Fukua', ma: 'Marie',
    mf: 'MsFortune', pa: 'Parasoul', pe: 'Peacock', pw: 'Painwheel',
    rf: 'Robofortune', sq: 'Squigly', um: 'Umbrella', va: 'Valentine',
  };
  const imgCache = new Map();
  function loadImg(url) {
    if (!url) return Promise.resolve(null);
    if (imgCache.has(url)) return imgCache.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imgCache.set(url, p);
    return p;
  }

  function resolveElemIconUrl(elKey) {
    const file = (ELEM_META[elKey] || ELEM_META.neutral).icon;
    const nk = globalScope.__NATIVE_KIT_ASSETS;
    if (nk && nk[`icon/${file}`]) return nk[`icon/${file}`];
    if (nk && nk[`fragment/${file}`]) return nk[`fragment/${file}`];
    if (nk && nk[file]) return nk[file];
    return `./data/art/official/${file}`;
  }

  // Companion to src/card.js' lacquer panels, not a miniature copy of the
  // front. Keep the exact export-card print palette and a single elemental tint.
  const PRINT = {
    ink: '#eff2fa', soft: '#c1cddd', quiet: '#8fa2bb', gain: '#7df268',
    gold: '#eed398', line: 'rgba(127,159,198,0.22)',
  };
  const MATERIALS = {
    water:   { base: ['#1c4562', '#0d304c', '#092133'], ledger: ['#142c42', '#081321'], name: ['#e6f6ff', '#54bfff'] },
    fire:    { base: ['#473029', '#311a1c', '#250e15'], ledger: ['#2b2023', '#100d15'], name: ['#ffe8dc', '#fb7185'] },
    wind:    { base: ['#214842', '#133b32', '#102824'], ledger: ['#182f30', '#0b151c'], name: ['#e3fce9', '#4ade80'] },
    light:   { base: ['#514235', '#3c321e', '#2c2416'], ledger: ['#333024', '#151316'], name: ['#fefce8', '#facc15'] },
    dark:    { base: ['#362d51', '#231c3b', '#171225'], ledger: ['#261f38', '#100e1d'], name: ['#f3ddfa', '#ba87de'] },
    neutral: { base: ['#4b4f61', '#303444', '#1e212e'], ledger: ['#323544', '#141720'], name: ['#f8fafc', '#cbd5e1'] },
  };
  // Keep finish keys compatible with existing saved preferences.
  const FINISHES = {
    gemini: '#cad5ed', astrolabe: '#ddbd86', cyber: '#8cd8de', sakura: '#e4a9bb',
  };
  // Export-card reading order, paired by function. These are raw contributions,
  // not the exporter's capped combat panel with base bonuses and fixed attributes.
  const LEDGER_ORDER = [0, 9, 1, 10, 7, 12, 4, 6, 13, 5, 3, 11, 2];
  const LEDGER_LABELS = {
    3: '暴击率', 2: '暴击伤害', 4: '元素增益', 13: '换人冷却',
    5: '特招冷却', 6: '充条率', 11: '暴击抗性',
  };

  // Base panel percentages mirror src/card-model.js and src/solver.js so the
  // printed back reports the same numbers as the optimizer panel.
  function panelLedgerStats(build, { fullTree = true, noCritTree = false } = {}) {
    const totals = summarizeTotals(build);
    const gearById = new Map(totals.items.map(item => [item.id, item.raw]));
    const base = {
      10: fullTree ? 15 : 0,
      3: fullTree && !noCritTree ? 20 : 5,
      2: fullTree && !noCritTree ? 35 : 20,
      4: 20,
      13: fullTree ? 15 : 0,
      5: fullTree ? 15 : 0,
    };
    return LEDGER_ORDER.map(id => {
      const def = STAT_BY_ID[id];
      const gear = gearById.get(id) || 0;
      const baseValue = base[id] || 0;
      return {
        id,
        label: LEDGER_LABELS[id] || def.short,
        base: baseValue,
        gear,
        total: baseValue + gear,
        neg: def.neg,
      };
    });
  }

  function chamfer(ctx, x, y, w, h, cut) {
    const c = Math.min(cut, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  function drawPrintStock(ctx, material, edgeInk, contour) {
    const w = BACK_W, h = BACK_H;
    const g = ctx.createLinearGradient(w * .12, 0, w * .86, h);
    g.addColorStop(0, material.base[0]);
    g.addColorStop(.46, material.base[1]);
    g.addColorStop(1, material.base[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (!contour) return;

    // The satin rim follows the true die-cut, independent of the inset metalwork.
    const edge = document.createElement('canvas');
    edge.width = w; edge.height = h;
    const ec = edge.getContext('2d');
    ec.fillStyle = edgeInk;
    ec.fillRect(0, 0, w, h);
    ec.globalCompositeOperation = 'destination-out';
    ec.drawImage(contour, 0, 0);
    ctx.save();
    ctx.globalAlpha = .72;
    ctx.shadowColor = edgeInk;
    ctx.shadowBlur = 3;
    ctx.drawImage(edge, 0, 0);
    ctx.restore();
    edge.width = edge.height = 0;
  }

  // The export card already prints the variant's edition badge ahead of its
  // caption. The print side reuses those same 24-unit vector layers, so both
  // faces carry one emblem instead of a second, hand-drawn mark.
  const badgePaths = new Map();
  function drawEditionBadge(ctx, layers, x, centerY, size) {
    if (!Array.isArray(layers) || !layers.length || typeof Path2D === 'undefined') return false;
    ctx.save();
    try {
      ctx.translate(x, centerY - size / 2);
      ctx.scale(size / 24, size / 24);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const layer of layers) {
        let path = badgePaths.get(layer.d);
        if (!path) {
          path = new Path2D(layer.d);
          badgePaths.set(layer.d, path);
        }
        if (layer.fill) {
          ctx.fillStyle = layer.fill === 'accent' ? PRINT.gold : layer.fill;
          ctx.fill(path);
        }
        if (layer.stroke) {
          ctx.strokeStyle = layer.stroke === 'accent' ? PRINT.gold : layer.stroke;
          ctx.lineWidth = layer.sw ?? 1.4;
          ctx.stroke(path);
        }
      }
      return true;
    } catch { return false; }
    finally { ctx.restore(); }
  }

  // Fit the tribute line with its badge inside the print column: shrink the
  // type until mark, gap and text share the width. Kept pure so it is testable.
  function tributeLineLayout(measure, maxWidth, maxSize = 18, minSize = 12) {
    const iconFor = value => Math.max(11, Math.round(value * 1.2));
    const gapFor = value => Math.round(value * 0.5);
    let size = maxSize;
    let textWidth = measure(size);
    while (size > minSize && iconFor(size) + gapFor(size) + textWidth > maxWidth) {
      size -= 1;
      textWidth = measure(size);
    }
    const icon = iconFor(size), gap = gapFor(size);
    return { size, icon, gap, textWidth, groupWidth: icon + gap + textWidth };
  }

  async function renderCardBackCanvas({
    variant,
    build,
    backStyle = 'gemini',
    design = null,
    charCn = '',
    contour = null,
    cardState = null,
    lang = 'zh',
  }) {
    const canvas = document.createElement('canvas');
    canvas.width = BACK_W;
    canvas.height = BACK_H;
    const ctx = canvas.getContext('2d');
    const vEl = variant.element || variant.el || 'neutral';
    const elem = ELEM_META[vEl] || ELEM_META.neutral;
    const localeApi = globalScope.SGM_LOCALES;
    lang = localeApi?.normalize(lang) || (Object.hasOwn(PRINT_UI, lang) ? lang : 'zh');
    const [baseAtkLabel, baseHpLabel, totalLabel, overviewLabel, panelLabel, noTreeLabel, critlessLabel, fullTreeLabel] = PRINT_UI[lang];
    const game = localeApi?.game(lang);
    const elementLabel = game?.elements?.[ELEMENT_CODE[vEl]] || (lang === 'zh' ? elem.cn + '属性' : ELEMENT_EN[vEl] || ELEMENT_EN.neutral);
    const material = MATERIALS[design?.element || vEl] || MATERIALS.neutral;
    const edgeInk = FINISHES[backStyle] || FINISHES.gemini;

    const seal = MASTERY[variant.ch];
    const [emblem, power, health, mastery] = await Promise.all([
      loadImg(resolveElemIconUrl(vEl)),
      loadImg('./data/art/card/Power.webp'),
      loadImg('./data/art/card/Health.webp'),
      loadImg(seal && `./data/art/official/${seal}_MasteryIcon.png`),
    ]);

    drawPrintStock(ctx, material, edgeInk, contour);
    globalScope.SGM_CARD_BACK_FILM?.paintBackFilm(ctx);

    // The shoulders, badges and nameplate project past this protected print area.
    const left = 116, right = BACK_W - left, width = right - left;
    const font = (lang === 'ja' ? '"Noto Sans JP", ' : lang === 'ko' ? '"Noto Sans KR", ' : '') + '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    const { ink, soft, quiet, gain: gainColor, gold } = PRINT;
    const numberLocale = lang === 'zh' ? 'en-US' : lang;
    const number = n => n.toLocaleString(numberLocale);
    const percent = n => Number(n || 0).toLocaleString(numberLocale, { maximumFractionDigits: 2, useGrouping: false });
    function rule(x1, y1, x2, y2, color = PRINT.line) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke();
    }
    // Keep all print in its column, including long names and custom credits.
    function text(value, x, y, maxWidth, size, weight, color, align = 'left', keepValue = false) {
      let s = String(value ?? '').trim();
      if (!s) return;
      ctx.font = weight + ' ' + size + 'px ' + font;
      if (!keepValue && ctx.measureText(s).width > maxWidth) {
        const chars = Array.from(s);
        do { chars.pop(); s = chars.join('') + '…'; }
        while (chars.length && ctx.measureText(s).width > maxWidth);
      }
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(s, x, y, maxWidth);
    }

    const mid = BACK_W / 2;
    const character = design?.character || game?.characters?.[variant.ch] || (lang !== 'zh' ? localeApi?.game('en')?.characters?.[variant.ch] : '') || charCn || variant.chCN || variant.ch;
    const name = design?.name || game?.variants?.[variant.id] || (lang === 'zh' ? variant.cn || variant.en : variant.en || variant.cn);
    const subtitle = lang === 'zh' && variant.cn && variant.cn !== variant.en ? variant.en?.toUpperCase() : '';
    const targetTier = cardState?.targetTier ?? 3;
    const level = cardState?.level ?? null;
    const fullTree = cardState?.fullTree ?? (build?.tree !== false);
    const noCritTree = Boolean(cardState?.noCritTree ?? build?.noCritTree);
    const isVariantDiamondBase = cardState?.isVariantDiamondBase ?? true;
    const stats = computeBaseStats(variant, { targetTier, level, fullTree, noCritTree, isVariantDiamondBase });
    const tier = game?.tiers?.[stats.tier] || (lang === 'zh' ? TIER_NAMES_ZH : TIER_NAMES_EN)[stats.tier];
    const modeTag = `${tier} Lv.${stats.level} ${!fullTree ? noTreeLabel : noCritTree ? critlessLabel : fullTreeLabel}`;
    const description = [character, name, elementLabel, modeTag];

    // Center the icon and fighter name as one unit above the large variant name.
    ctx.save();
    ctx.shadowColor = 'rgba(3,5,14,.82)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
    ctx.font = '700 24px ' + font;
    const charWidth = Math.min(ctx.measureText(character).width, width - 62);
    const charLeft = mid - (charWidth + 42) / 2;
    if (emblem) ctx.drawImage(emblem, charLeft, 87, 34, 34);
    else text(elem.cn, charLeft + 17, 104, 34, 24, 750, material.name[0], 'center');
    text(character, charLeft + 42, 104, width - 62, 24, 700, ink);
    const titleTint = ctx.createLinearGradient(mid, 130, mid, 183);
    titleTint.addColorStop(0, '#ffffff');
    titleTint.addColorStop(.35, material.name[0]);
    titleTint.addColorStop(1, material.name[1]);
    text(name, mid, 158, width - 22, 54, 850, titleTint, 'center', true);
    ctx.letterSpacing = '3px';
    const caption = subtitle || elementLabel;
    text(caption, mid, 199, 340, 20, 700, gold, 'center', true);
    const reach = Math.min(340, ctx.measureText(caption).width) / 2 + 11;
    ctx.restore();
    for (const dir of [-1, 1]) {
      const x = mid + dir * reach;
      const metal = ctx.createLinearGradient(x, 0, x + dir * 57, 0);
      metal.addColorStop(0, gold); metal.addColorStop(1, 'rgba(238,211,152,0)');
      rule(x, 197, x + dir * 57, 197, metal);
      rule(x, 201, x + dir * 37, 201, metal);
      rule(x, 197, x, 201, gold);
    }

    const totals = summarizeTotals(build);
    const baseAtk = stats.atk;
    const baseHp = stats.hp;
    const ledgerRows = panelLedgerStats(build, { fullTree, noCritTree });
    const ledger = { x: left, y: 252, w: width, h: 540, cut: 12 };
    const statWidth = width / 2;
    const inset = 15;
    const panel = ctx.createLinearGradient(0, ledger.y, 0, ledger.y + ledger.h);
    panel.addColorStop(0, material.ledger[0]); panel.addColorStop(1, material.ledger[1]);
    chamfer(ctx, left, ledger.y, width, ledger.h, ledger.cut);
    ctx.fillStyle = panel;
    ctx.globalAlpha = .93; ctx.fill(); ctx.globalAlpha = 1;

    const gilt = 'rgba(232,202,142,.38)';
    const glaze = ctx.createLinearGradient(0, 257, 0, 362);
    glaze.addColorStop(0, 'rgba(238,208,148,.10)');
    glaze.addColorStop(1, 'rgba(2,5,12,.14)');
    ctx.fillStyle = glaze;
    ctx.fillRect(left + 7, 260, width - 14, 102);
    rule(mid, 261, mid, 361, gilt);
    rule(left + 7, 362, right - 7, 362, gilt);

    function core(x, icon, label, base, pct) {
      const equipped = Math.round(base * (1 + pct / 100));
      const gain = equipped - base;
      const center = x + statWidth / 2;
      if (icon) ctx.drawImage(icon, center - 66, 263, 32, 32);
      text(label, center + (icon ? 19 : 0), 279, 152, 22, 700, soft, 'center');
      text(number(base), x + inset, 313, 102, 31, 850, ink, 'left', true);
      text('+' + number(gain), x + statWidth - inset, 313, 106, 29, 850, gain ? gainColor : quiet, 'right', true);
      text(totalLabel + ' ' + number(equipped), center, 344, statWidth - inset * 2, 20, 700, soft, 'center', true);
      description.push(label + ' ' + number(base) + ' +' + number(gain) + (lang === 'zh' ? '，' : ', ') + totalLabel + ' ' + number(equipped));
    }
    core(left, power, baseAtkLabel, baseAtk, totals.atkPct);
    core(mid, health, baseHpLabel, baseHp, totals.hpPct);

    // Print all thirteen attributes, including base-only values, without an
    // extra move list. Base bonuses stay legible but never read as gear gains.
    text(overviewLabel, left + inset, 386, 162, 23, 800, gold, 'left', true);
    text(`${modeTag} · ${panelLabel}`, right - inset, 386, 287, 19, 650, soft, 'right', true);
    description.push(panelLabel);
    const start = 406, step = 54;
    rule(left + 8, start, right - 8, start, gilt);
    rule(mid, start, mid, ledger.y + ledger.h - 9, gilt);
    ledgerRows.forEach((row, i) => {
      const x = i % 2 ? mid : left;
      const top = start + Math.floor(i / 2) * step, y = top + step / 2;
      if (i % 2 === 0) {
        if (Math.floor(i / 2) % 2) {
          ctx.fillStyle = 'rgba(248,250,255,.026)';
          ctx.fillRect(left + 7, top + 1, width - 14, step - 2);
        }
        if (Math.floor(i / 2)) rule(left + 8, top, right - 8, top);
      }
      const boosted = row.gear > 0;
      if (boosted) {
        const tint = ctx.createLinearGradient(x + 7, 0, x + statWidth - 10, 0);
        tint.addColorStop(0, 'rgba(125,242,104,.085)'); tint.addColorStop(1, 'rgba(125,242,104,0)');
        ctx.fillStyle = tint; ctx.fillRect(x + 7, top + 2, statWidth - 14, step - 4);
        ctx.fillStyle = gainColor; ctx.fillRect(x + 9, y - 9, 3, 18);
      }
      const value = row.total ? (row.neg ? '−' : '+') + percent(row.total) + '%' : '0%';
      const label = PRINT_STAT_UI[lang]?.[i] || row.label;
      const labelSize = lang === 'zh' ? 25 : 21;
      text(label, x + 19, y, 111, labelSize, boosted ? 750 : row.total ? 700 : 650,
        boosted ? ink : row.total ? soft : quiet, 'left', true);
      text(value, x + statWidth - inset, y, 99, 29, boosted ? 820 : row.total ? 750 : 700,
        boosted ? gainColor : row.total ? ink : quiet, 'right', true);
      description.push(label + ' ' + value);
    });

    // Never drop the identifying end of a long serial. If the owner's two
    // fields no longer fit together, give each a centered full-width line.
    const watermark = build.watermark?.trim() || 'SGM Build Optimizer';
    const serial = build.serial?.trim() || 'NO. —';
    const reference = build.easterEgg;
    ctx.font = '650 19px ' + font;
    const markWidth = Math.ceil(ctx.measureText(watermark).width);
    ctx.font = '750 19px ' + font;
    const serialWidth = Math.ceil(ctx.measureText(serial).width);
    const stack = markWidth + serialWidth > width - 60;
    if (reference) {
      // The edition badge leads the tribute line, so both share one centred group.
      const maxWidth = width - 18;
      const measure = value => { ctx.font = '600 ' + value + 'px ' + font; return ctx.measureText(reference).width; };
      const { size, icon, gap, textWidth } = tributeLineLayout(measure, maxWidth);
      const markWidth = build.badge ? icon + gap : 0;
      const startX = mid - (markWidth + textWidth) / 2;
      const lineY = stack ? 811 : 818;
      if (build.badge) drawEditionBadge(ctx, build.badge, startX, lineY, icon);
      text(reference, startX + markWidth, lineY, maxWidth, size, 600, soft, 'left', true);
      description.push(reference);
    }
    const split = reference ? (stack ? 826 : 835) : 815;
    rule(left + 7, split, right - 7, split, edgeInk + '77');
    if (stack) {
      text(watermark, mid, split + 16, width - 28, 17, 650, soft, 'center', true);
      text(serial, mid, split + 38, width - 100, 17, 750, gold, 'center', true);
    } else {
      text(watermark, left + 16, split + 21, markWidth, 19, 650, soft);
      text(serial, right - 16, split + 21, serialWidth, 19, 750, gold, 'right');
    }
    canvas.ariaLabel = description.join('，');

    globalScope.SGM_CARD_BACK_FRAME?.paintCollectionFrame(ctx, {
      element: vEl, edgeInk, dividerY: 232, ledger, emblem: mastery,
    });

    if (contour) {
      // The caller has already mirrored the front's exact Q1 alpha plane.
      // Do not mirror the print or resample the mask during export.
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(contour, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
    return canvas;
  }

  const api = globalScope.SGM_CARD_BACK = {
    BACK_W,
    BACK_H,
    TIER_MAX_LEVEL,
    tributeLineLayout,
    TIER_NAMES_ZH,
    STAT_DEFS,
    STAT_BY_ID,
    ELEM_META,
    guestDisplayName,
    guestElementKey,
    loadBackCatalog,
    resolveBuildForVariant,
    listBuildsForVariant,
    saveCustomBuild,
    saveBackPrefs,
    clearCustomBuild,
    computeBaseStats,
    panelLedgerStats,
    summarizeTotals,
    badgeForVariant,
    renderCardBackCanvas,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
