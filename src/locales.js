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
  async function load(value) {
    const id = normalize(value);
    if (!id || base.has(id)) return null;
    if (packs.has(id)) return packs.get(id);
    if (!requests.has(id)) requests.set(id, fetch(new URL(`data/locales/${id}.json`, new URL('.', location.href)))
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
    let requested = read();
    select.value = requested;
    select.addEventListener('change', async () => {
      const next = select.value;
      requested = next;
      try { await change(next); }
      catch {
        if (requested === next) select.value = read();
        const status = document.createElement('span');
        status.className = 'locale-error';
        status.role = 'status';
        status.textContent = '无法加载语言包 · Language unavailable offline';
        wrap.append(status);
        setTimeout(() => status.remove(), 5000);
      }
    });
    const sync = () => {
      select.value = read();
      select.setAttribute('aria-label', get(read())?.ui?.['选择语言'] || ({zh:'选择语言',en:'Choose language',es:'Elegir idioma'})[read()] || 'Language');
      const compact = button.querySelector('#langLabel') || button;
      compact.textContent = locales[read()]?.[1] || '中文';
    };
    g.addEventListener('sgm:langchange', sync);
    wrap.append(select);
    sync();
  }
  g.SGM_LOCALES = {locales, base, initial, normalize, langTag, get, load, persist, translate, fill, bindPicker};
  // Start the selected pack in parallel with the page's other data requests.
  if (!base.has(initial())) load(initial()).catch(() => {});
})(window);
