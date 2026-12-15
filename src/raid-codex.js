/*
 * src/raid-codex.js — Raid Boss Codex module shared by gallery.html.
 * The STR table stays at the top so test/locales.test.cjs can validate every
 * raidUI key against the Spanish copy in all six async locale packs.
 */
(() => {
  'use strict';

const STR = {
  zh: {
    title: 'Raid Boss 图鉴 · SGM 团队副本首领',
    pageTitle: 'Raid Boss 图鉴',
    pageSub: '3 名团队副本首领 · 敌方数值 · 固有能力与元素档案',
    back: '← 配点优化器',
    mod: '状态图鉴',
    repoAria: '在 GitHub 上查看并 Star 项目',
    langAria: '选择语言',
    theme: '深色模式',
    themeLight: '浅色模式',
    kicker: 'RAID BOSS ARCHIVE · 游戏 9.0',
    heroTitle: '三名团队副本首领',
    metricBosses: '收录首领',
    metricAtk: '敌方 ATK',
    metricHp: '敌方 HP',
    jump: '快速定位',
    loading: '正在读取首领档案…',
    loadFail: '档案读取失败：请通过站点地址访问（本地需启动 HTTP 服务），不要直接双击打开 HTML。',
    source: '数据来源：<a href="https://github.com/Krazete/sgm" target="_blank" rel="noopener">Krazete/sgm</a>',
    update: (v, d) => `资料核对：${d} · 游戏 ${v}`,
    top: '↑ 返回顶部',
    raid: 'Raid Boss',
    tier: '钻石',
    atk: 'ATK',
    hp: 'HP',
    signature: '固有能力',
    checked: '资料核对',
    element: '元素',
    abilityLabel: '固有能力 / SIGNATURE',
    statLabel: '敌方数值',
    order: (n) => `第 ${n} 位`,
  },
  en: {
    title: 'Raid Boss Codex · SGM Raid Bosses',
    pageTitle: 'Raid Boss Codex',
    pageSub: '3 raid bosses · enemy stats · signature abilities and element profiles',
    back: '← Build Optimizer',
    mod: 'Modifier Codex',
    repoAria: 'View and star the project on GitHub',
    langAria: 'Choose language',
    theme: 'Dark Mode',
    themeLight: 'Light Mode',
    kicker: 'RAID BOSS ARCHIVE · GAME 9.0',
    heroTitle: 'Three raid bosses',
    metricBosses: 'bosses',
    metricAtk: 'enemy ATK',
    metricHp: 'enemy HP',
    jump: 'Jump to',
    loading: 'Loading boss files…',
    loadFail: 'Could not load the boss data. Open the site over HTTP (or run a local server); do not open the HTML file directly.',
    source: 'Source: <a href="https://github.com/Krazete/sgm" target="_blank" rel="noopener">Krazete/sgm</a>',
    update: (v, d) => `Checked: ${d} · Game ${v}`,
    top: '↑ Back to top',
    raid: 'Raid Boss',
    tier: 'Diamond',
    atk: 'ATK',
    hp: 'HP',
    signature: 'Signature',
    checked: 'Checked',
    element: 'Element',
    abilityLabel: 'SIGNATURE ABILITY',
    statLabel: 'Enemy stats',
    order: (n) => `Boss ${n}`,
  },
  es: {
    title: 'Códice de jefes de raid · SGM',
    pageTitle: 'Códice de jefes de raid',
    pageSub: '3 jefes de raid · estadísticas enemigas · habilidades de firma y perfiles elementales',
    back: '← Optimizador de builds',
    mod: 'Códice de estados',
    repoAria: 'Ver y dar una estrella al proyecto en GitHub',
    langAria: 'Cambiar idioma',
    theme: 'Modo oscuro',
    themeLight: 'Modo claro',
    kicker: 'ARCHIVO DE JEFES DE RAID · JUEGO 9.0',
    heroTitle: 'Tres jefes de raid',
    metricBosses: 'jefes',
    metricAtk: 'ATK enemigo',
    metricHp: 'HP enemigo',
    jump: 'Ir a',
    loading: 'Cargando archivos de jefes…',
    loadFail: 'No se pudieron cargar los datos. Abre el sitio por HTTP (o inicia un servidor local); no abras el HTML directamente.',
    source: 'Fuente: <a href="https://github.com/Krazete/sgm" target="_blank" rel="noopener">Krazete/sgm</a>',
    update: (v, d) => `Revisado: ${d} · Juego ${v}`,
    top: '↑ Volver arriba',
    raid: 'Jefe de raid',
    tier: 'Diamante',
    atk: 'ATK',
    hp: 'HP',
    signature: 'Habilidad de firma',
    checked: 'Revisado',
    element: 'Elemento',
    abilityLabel: 'HABILIDAD DE FIRMA',
    statLabel: 'Estadísticas enemigas',
    order: (n) => `Jefe ${n}`,
  },
};

  // The short synopsis is site commentary; names and ability text below it
  // come straight from the audited client-string tables, not this UI copy.
  const SUMMARY_LABEL = {
    zh:'本站简评', en:'Site notes', es:'Notas del sitio', ja:'サイト解説', ko:'사이트 해설',
    fr:'Notes du site', de:'Redaktion', ru:'Заметки сайта', 'pt-br':'Notas do site',
  };

  // On a cold link the host already has the chosen language, but its pack
  // may still be downloading. Never paint a Chinese error or empty boss cards.
  const BOOT_COPY = {
    ja: ['レイドボス図鑑', 'ボスデータを読み込み中…'],
    ko: ['레이드 보스 도감', '보스 정보를 불러오는 중…'],
    fr: ['Guide des boss de raid', 'Chargement des fiches des boss…'],
    de: ['Raidboss-Lexikon', 'Bossdaten werden geladen …'],
    ru: ['Справочник рейдовых боссов', 'Загрузка данных боссов…'],
    'pt-br': ['Guia de chefes de incursão', 'Carregando fichas dos chefes…'],
  };

  const ELEM_META = {
    fire: { icon: 'data/art/official/ElementalIconFire.png' },
    wind: { icon: 'data/art/official/ElementalIconWind.png' },
    light: { icon: 'data/art/official/ElementalIconLight.png' },
  };

  const MOBILE_QUERY = '(max-width: 768px), (max-width: 950px) and (max-height: 540px) and (pointer: coarse)';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  }

  function liftNumbers(text) {
    return esc(text).replace(/(\d[\d,]*(?:\.\d+)?%?)/g, '<b>$1</b>');
  }

  /*
   * create(rootEl, { getLang, getTheme, onBossHash })
   * Expects the merged codex markup inside rootEl. Theme is owned by the host
   * page; getTheme() only mirrors it onto the pane for scoped styling.
   */
  function create(rootEl, options = {}) {
    const getLang = options.getLang || (() => 'zh');
    const getTheme = options.getTheme || (() => 'light');
    const onBossHash = options.onBossHash || (() => {});
    const Locale = window.SGM_LOCALES;
    const $ = (selector) => rootEl.querySelector(selector);
    const els = {
      jumpBar: $('#jumpBar'),
      jumpLabel: $('#jumpLabel'),
      jumpList: $('#jumpList'),
      board: $('#board'),
      raidContent: $('#raidContent'),
      sourceLine: $('#sourceLine'),
      abilityLevelLine: $('#abilityLevelLine'),
      updateLine: $('#updateLine'),
      topLink: $('#topLink'),
    };
    const mobileRaid = typeof matchMedia === 'function' ? matchMedia(MOBILE_QUERY) : { matches: false };
    let DATA = null;
    let loadPromise = null;
    let loadFailed = false;
    let currentBoss = '';
    let jumpPending = false;

    const lang = () => getLang();
    const pack = () => Locale?.get(lang()) || null;
    const linkedBoss = () => location.hash.startsWith('#boss-') ? location.hash.slice(6) : '';
    const awaitingPack = () => BOOT_COPY[lang()] && !pack();

    function T() {
      if (awaitingPack()) {
        const [title, loading] = BOOT_COPY[lang()];
        return { title, pageTitle:title, pageSub:'', loading, source:'', top:'', jump:'', update:() => '' };
      }
      const copy = pack()?.raidUI;
      const base = STR[lang()] || STR.zh;
      return copy ? { ...STR.en, ...copy,
        update: (v, d) => Locale.fill(copy.update, { v, d }),
        order: (n) => Locale.fill(copy.order, { n }) } : base;
    }

    function field(value, localized) {
      return localized ?? value?.[lang()] ?? '—';
    }

    function portraitAlt(name) {
      return ({ zh: `${name}头像`, en: `${name} portrait`, es: `Retrato de ${name}`, fr: `Portrait de ${name}`,
        de: `Porträt: ${name}`, ja: `${name}のポートレート`, ko: `${name} 초상화`, ru: `Портрет: ${name}`,
        'pt-br': `Retrato de ${name}` })[lang()];
    }

    function renderChrome() {
      const t = T();
      if (els.jumpLabel) els.jumpLabel.textContent = t.jump;
      els.jumpBar?.setAttribute('aria-label', t.jump);
      const loading = $('#loading');
      if (loading) loading.textContent = t.loading;
      if (els.sourceLine) els.sourceLine.innerHTML = t.source;
      const evidenceNote = {
        zh: '能力数值按各条目的所选等级展示，并非所有难度通用。',
        en: 'Ability values are shown at selected feature levels; they are not universal across difficulties.',
        es: 'Los valores de habilidad corresponden a niveles seleccionados, no a todas las dificultades.',
        ja: '能力値は各項目で選んだレベルのもので、すべての難易度に共通ではありません。',
        ko: '능력 수치는 선택된 항목 레벨 기준이며 모든 난이도에 공통으로 적용되지 않습니다.',
        fr: 'Les valeurs correspondent à des niveaux choisis, pas à toutes les difficultés.',
        de: 'Die Werte gelten für die ausgewählten Fähigkeitsstufen, nicht für alle Schwierigkeitsgrade.',
        ru: 'Значения указаны для выбранных уровней способностей и зависят от сложности.',
        'pt-br': 'Os valores correspondem aos níveis selecionados, não a todas as dificuldades.',
      };
      if (els.abilityLevelLine) {
        els.abilityLevelLine.textContent = DATA?.meta?.abilityLevels ? (evidenceNote[lang()] || evidenceNote.en) : '';
      }
      if (els.updateLine) els.updateLine.textContent = t.update(DATA?.meta?.gameVersion || '9.0', DATA?.meta?.updatedAt || '2026-12-06');
      if (els.topLink) els.topLink.textContent = t.top;
      rootEl.dataset.theme = getTheme();
    }

    function renderJump() {
      if (!DATA || !els.jumpList) return;
      const t = T();
      els.jumpList.innerHTML = DATA.bosses.map((b) => `
        <button type="button" class="jump-btn" aria-controls="boss-${esc(b.id)}" data-jump="${esc(b.id)}" title="${esc(t.order(b.order))}">
          <span class="n">${String(b.order).padStart(2, '0')}</span>
          <img class="e" src="${ELEM_META[b.element.key].icon}" alt="" width="12" height="12">
          <span class="jump-name">${esc(field(b.name, pack()?.raidBosses?.[b.id]?.name))}</span>
        </button>`).join('');
    }

    function bossCard(b) {
      const t = T();
      const copy = pack()?.raidBosses?.[b.id];
      const primary = field(b.name, copy?.name);
      const secondary = lang() === 'zh' ? b.name.en : '';
      const title = field(b.title, copy?.title);
      const titleSecondary = lang() === 'zh' ? b.title.en : '';
      const character = field(b.character, copy?.character);
      const characterSecondary = lang() === 'zh' ? b.character.en : '';
      const element = field(b.element, copy?.element);
      const elementSecondary = lang() === 'zh' ? ` · ${b.element.en}` : '';
      const tier = field(b.tier, copy?.tier);
      const abilities = copy?.abilities || b.abilities[lang()] || [];
      const icon = ELEM_META[b.element.key].icon;
      return `<article class="boss elem-${esc(b.element.key)}" id="boss-${esc(b.id)}" aria-labelledby="boss-name-${esc(b.id)}">
        <div class="boss-visual" data-no="${String(b.order).padStart(2, '0')}">
          <img class="boss-portrait" src="${esc(b.portrait)}" alt="${esc(portraitAlt(primary))}" width="192" height="300" loading="lazy">
        </div>
        <div class="boss-body">
          <div class="boss-identity">
            <div class="boss-topline">
              <span class="element-badge"><img src="${icon}" alt="" width="15" height="15">${esc(element)}${esc(elementSecondary)}</span>
              <span class="boss-tier">${esc(tier)}${lang() === 'zh' ? ' · ' + esc(b.tier.en) : ''}</span>
            </div>
            <h2 class="boss-name" id="boss-name-${esc(b.id)}"><span class="primary">${esc(primary)}</span>${secondary ? ` <span class="latin" lang="en">${esc(secondary)}</span>` : ''}</h2>
            <p class="boss-base"><span class="primary">${esc(character)}</span>${characterSecondary ? ` <span class="latin" lang="en">${esc(characterSecondary)}</span>` : ''}</p>
          </div>
          <p class="boss-summary"><strong>${SUMMARY_LABEL[lang()]}</strong> · ${esc(field(b.summary, copy?.summary))}</p>
          <div class="boss-stats" aria-label="${esc(t.statLabel)}">
            <div class="boss-stat"><span>${esc(t.atk)}</span><b>${b.atk}</b></div>
            <div class="boss-stat"><span>${esc(t.hp)}</span><b>${b.hp.toLocaleString(Locale?.langTag(lang()) || 'zh-CN')}</b></div>
          </div>
          <section class="ability-panel" aria-label="${esc(t.abilityLabel)}">
            <div class="ability-kicker">${esc(t.abilityLabel)}</div>
            <h3 class="ability-title"><span class="primary">${esc(title)}</span>${titleSecondary ? ` <span class="latin" lang="en">${esc(titleSecondary)}</span>` : ''}</h3>
            <ol class="abilities">
              ${abilities.map((a, i) => `<li><span class="num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><p>${liftNumbers(a)}</p></li>`).join('')}
            </ol>
          </section>
        </div>
      </article>`;
    }

    function selectBoss(id) {
      currentBoss = id;
      for (const boss of rootEl.querySelectorAll('.boss')) {
        boss.classList.toggle('current-boss', boss.id === 'boss-' + id);
      }
      for (const button of els.jumpList?.children || []) {
        button.setAttribute('aria-pressed', String(button.dataset.jump === id));
      }
    }

    function renderBoard() {
      if (loadFailed) return showLoadError();
      if (!DATA || !els.board) return;
      els.board.innerHTML = DATA.bosses.map(bossCard).join('');
      selectBoss(DATA.bosses.some((boss) => boss.id === currentBoss) ? currentBoss : DATA.bosses[0]?.id);
    }

    function renderAll() {
      renderChrome();
      if (awaitingPack()) return;
      renderJump();
      renderBoard();
      if (jumpPending) {
        jumpPending = false;
        if (linkedBoss()) jumpToBoss(linkedBoss());
      }
    }

    function showLoadError() {
      if (!els.board || awaitingPack()) return;
      const t = T();
      els.board.innerHTML = `<div class="empty">${esc(t.loadFail)}<br><a href="index.html?lang=${encodeURIComponent(lang())}">${esc(t.back)}</a></div>`;
    }

    function ensureLoaded() {
      if (DATA) return Promise.resolve(DATA);
      if (!loadPromise) {
        if (loadFailed && els.board) {
          els.board.innerHTML = `<div class="empty" id="loading">${esc(T().loading)}</div>`;
        }
        loadFailed = false;
        loadPromise = fetch('data/raid-bosses.json')
          .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
          .then((d) => {
            DATA = d;
            jumpPending = true;
            renderAll();
            return d;
          })
          .catch((error) => {
            loadPromise = null;
            loadFailed = true;
            showLoadError();
            throw error;
          });
      }
      return loadPromise;
    }

    function jumpToBoss(id, record = false) {
      const target = rootEl.querySelector('#boss-' + id);
      if (!target?.classList.contains('boss')) return;
      selectBoss(id);
      if (record && id !== linkedBoss()) {
        // Selection and scrolling must still work in restricted embedded views.
        try { history.pushState(history.state, '', '#' + target.id); } catch {}
        onBossHash(id);
      }
      if (mobileRaid.matches) {
        const anchor = els.jumpBar || els.board;
        anchor?.scrollIntoView({ behavior: record ? 'smooth' : 'auto', block: 'start' });
        return;
      }
      target.scrollIntoView({ behavior: record ? 'auto' : 'instant', block: 'start' });
      if (!record) return;
      target.classList.add('flash');
      setTimeout(() => target.classList.remove('flash'), 1500);
    }

    els.jumpList?.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-jump]');
      if (btn) jumpToBoss(btn.dataset.jump, true);
    });
    els.jumpList?.addEventListener('keydown', (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
      const buttons = Array.from(ev.currentTarget.children);
      const index = buttons.indexOf(ev.target);
      if (index < 0) return;
      const last = buttons.length - 1;
      const next = { ArrowLeft: index ? index - 1 : last, ArrowRight: index === last ? 0 : index + 1,
        Home: 0, End: last }[ev.key];
      if (next == null) return;
      ev.preventDefault();
      buttons[next].focus({ preventScroll: true });
      jumpToBoss(buttons[next].dataset.jump, true);
    });

    window.addEventListener('hashchange', () => {
      if (!DATA) return;
      if (linkedBoss()) jumpToBoss(linkedBoss());
      else if (!location.hash) {
        selectBoss(DATA.bosses[0].id);
        if (!mobileRaid.matches) window.scrollTo({ top: 0, behavior: 'instant' });
      }
    });

    els.topLink?.addEventListener('click', (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0 });
      els.jumpList?.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    });

    currentBoss = linkedBoss();
    renderChrome();

    function getBossTitle() {
      const t = T();
      return { title: t.title, pageTitle: t.pageTitle, pageSub: t.pageSub };
    }

    return {
      ensureLoaded,
      renderAll,
      selectBoss,
      jumpToBoss,
      getBossTitle,
      getMeta: getBossTitle,
      getData: () => DATA,
      getCurrentBoss: () => currentBoss,
    };
  }

  const api = { STR, ELEM_META, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SGM_RAID_CODEX = api;
})();
