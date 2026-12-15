/* Shared language selection and on-demand language packs for all pages. */
(function (g) {
  'use strict';
  const locales = Object.freeze({
    zh: ['简体中文', '中文', 'zh-CN'], en: ['English', 'EN', 'en'], es: ['Español', 'ES', 'es'],
    'pt-br': ['Português (Brasil)', 'PT-BR', 'pt-BR'], ja: ['日本語', '日本語', 'ja'],
    ko: ['한국어', '한국어', 'ko'], fr: ['Français', 'FR', 'fr'],
    de: ['Deutsch', 'DE', 'de'], ru: ['Русский', 'RU', 'ru'],
  });
  const base = new Set(['zh', 'en', 'es']);
  const packs = new Map();
  const requests = new Map();
  const storage = 'sgm_lang';
  const pickerWords = {
    zh: ['选择语言', '语言资源未能加载，请重试。'],
    en: ['Choose language', 'Language data could not load. Try again.'],
    es: ['Elegir idioma', 'No se pudo cargar el idioma. Inténtalo de nuevo.'],
    'pt-br': ['Escolher idioma', 'Não foi possível carregar o idioma. Tente novamente.'],
    ja: ['言語を選択', '言語データを読み込めませんでした。再試行してください。'],
    ko: ['언어 선택', '언어 데이터를 불러오지 못했습니다. 다시 시도해 주세요.'],
    fr: ['Choisir la langue', 'Impossible de charger la langue. Réessayez.'],
    de: ['Sprache auswählen', 'Die Sprache konnte nicht geladen werden. Bitte erneut versuchen.'],
    ru: ['Выберите язык', 'Не удалось загрузить язык. Попробуйте ещё раз.'],
  };
  const assetQuery = (() => {
    try { return document.currentScript?.src ? new URL(document.currentScript.src).search : ''; }
    catch { return ''; }
  })();
  const normalize = value => {
    const id = String(value || '').trim().toLowerCase().replace(/_/g, '-');
    return id === 'zh-cn' ? 'zh' : Object.hasOwn(locales, id) ? id : '';
  };
  const langTag = id => locales[normalize(id) || 'zh'][2];
  const initial = () => {
    const requested = normalize(new URLSearchParams(location.search).get('lang'));
    if (requested) return requested;
    try { return normalize(localStorage.getItem(storage)) || 'zh'; } catch { return 'zh'; }
  };
  const get = id => packs.get(normalize(id)) || null;
  const gameEnglish = Object.freeze({characters: Object.freeze({
    an:'Annie', bb:'Big Band', bd:'Black Dahlia', be:'Beowulf', ce:'Cerebella', do:'Double',
    el:'Eliza', fi:'Filia', fu:'Fukua', ma:'Marie', mf:'Ms. Fortune', pa:'Parasoul', pe:'Peacock',
    pw:'Painwheel', rf:'Robo-Fortune', sq:'Squigly', um:'Umbrella', va:'Valentine',
  })});
  // Game strings are a separate namespace. Never use the UI dictionary for a
  // character, variant, attack or guest name. Base-language variant and move
  // originals live in the canonical catalogs; translated ones use the same IDs.
  function game(id) {
    id = normalize(id);
    return id === 'en' ? gameEnglish : id === 'es' ? g.SGM_ES_DATA || null : get(id)?.game || null;
  }
  function loadSpanishGame() {
    if (game('es')) return Promise.resolve();
    if (!requests.has('es')) {
      requests.set('es', new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './data/i18n/es.js' + assetQuery;
        script.onload = () => game('es') ? resolve() : reject(Error('Invalid Spanish game catalog'));
        script.onerror = () => { script.remove(); reject(Error('Spanish game catalog could not load')); };
        document.head.append(script);
      }).finally(() => requests.delete('es')));
    }
    return requests.get('es');
  }
  async function load(value) {
    const id = normalize(value);
    if (id === 'es') { await loadSpanishGame(); return null; }
    if (!id || base.has(id)) return null;
    if (packs.has(id)) return packs.get(id);
    const url = new URL(`data/locales/${id}.json`, new URL('.', location.href));
    if (assetQuery) url.search = assetQuery;
    if (!requests.has(id)) requests.set(id, fetch(url)
      .then(response => {
        if (!response.ok) throw Error(`Language pack: HTTP ${response.status}`);
        return response.json();
      })
      .then(pack => {
        if (!pack.ui || !pack.game || !pack.raidUI || !pack.raidBosses || !pack.modifiers || !pack.modifierRules) {
          throw Error('Invalid language pack');
        }
        packs.set(id, pack);
        return pack;
      })
      .finally(() => requests.delete(id)));
    return requests.get(id);
  }
  function persist(id) {
    try { localStorage.setItem(storage, id); } catch {}
    try {
      const url = new URL(location.href);
      if (id === 'zh') url.searchParams.delete('lang');
      else url.searchParams.set('lang', id);
      history.replaceState(null, '', url.href);
    } catch {}
  }
  const escapeRegExp = str => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fill = (template, values) => String(template).replace(/\{([\w]+)\}/g, (all, key) => Object.hasOwn(values, key) ? values[key] : all);
  function translate(pack, value, valueTranslate = str => str) {
    if (!pack || typeof value !== 'string') return undefined;
    if (Object.hasOwn(pack.ui, value)) return pack.ui[value];
    if (!pack._templates) {
      pack._templates = Object.entries(pack.ui)
        .filter(([key]) => /\{\d+\}/.test(key) && /\p{Script=Han}/u.test(key))
        .map(([key, result]) => {
          const keys = [];
          const sections = key.split(/(\{\d+\})/g);
          const shape = sections.map(section => {
            if (!/^\{\d+\}$/.test(section)) return escapeRegExp(section);
            keys.push(section.slice(1, -1));
            return '([\\s\\S]*?)';
          }).join('');
          return { shape: new RegExp('^' + shape + '$','u'), keys, result, weight: key.replace(/\{\d+\}/g,'').length };
        }).sort((a,b) => b.weight - a.weight);
    }
    for (const {shape, keys, result} of pack._templates) {
      const m = value.match(shape);
      if (m) return fill(result, Object.fromEntries(keys.map((key,i) => [key,valueTranslate(m[i+1])])));
    }
    return undefined;
  }
  function bindPicker(button, change, read) {
    if (!button || button.dataset.localePicker) return;
    button.dataset.localePicker = 'true';
    const wrap = document.createElement('span');
    wrap.className = 'locale-picker';
    wrap.dataset.i18nSkip = ''; // Native language names must not pass through the UI translator.
    button.before(wrap);
    wrap.append(button);
    const select = document.createElement('select');
    select.className = 'locale-select';
    select.setAttribute('aria-label', 'Language / 语言');
    button.tabIndex = -1;
    button.setAttribute('aria-hidden', 'true');
    for (const [id, [name, , tag]] of Object.entries(locales)) {
      const option = new Option(name,id);
      option.lang = tag;
      select.add(option);
    }
    let request = 0;
    let status;
    function current() { return normalize(read()) || initial(); }
    const sync = () => {
      const id = current();
      const [name, label, tag] = locales[id];
      const prompt = get(id)?.ui?.['选择语言'] || pickerWords[id][0];
      select.value = id;
      select.lang = tag;
      select.setAttribute('aria-label', prompt);
      select.title = prompt + ' · ' + name;
      const compact = button.querySelector('[data-locale-label], #langLabel') || button;
      compact.textContent = label;
      compact.lang = tag;
      button.removeAttribute('aria-pressed');
      button.removeAttribute('aria-label');
      button.title = select.title;
      wrap.dataset.locale = id;
    };
    select.addEventListener('change', async () => {
      const next = normalize(select.value);
      const token = ++request;
      status?.remove();
      wrap.setAttribute('aria-busy', 'true');
      try {
        await change(next);
      } catch {
        if (token !== request) return;
        status = document.createElement('span');
        status.className = 'locale-error';
        status.role = 'status';
        status.textContent = pickerWords[current()][1];
        wrap.append(status);
        const notice = status;
        setTimeout(() => notice.remove(), 5000);
      } finally {
        if (token === request) {
          wrap.removeAttribute('aria-busy');
          sync();
        }
      }
    });
    g.addEventListener('sgm:langchange', sync);
    wrap.append(select);
    sync();
  }
  g.SGM_LOCALES = {locales, base, initial, normalize, langTag, get, game, load, persist, translate, fill, bindPicker};
  // Start the selected pack in parallel with the page's other data requests.
  if (!base.has(initial())) load(initial()).catch(() => {});
})(window);
