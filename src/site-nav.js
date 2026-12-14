(() => {
  const nav = document.getElementById('siteNav');
  if (!nav) return;
  const routes = [
    ['optimizer', 'index.html', '配点', '配点优化器', 'Optimizer', 'Build Optimizer', 'Build', 'Optimizador de builds',
      'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6'],
    ['gallery', 'gallery.html', '图鉴', '角色与首领图鉴', 'Codex', 'Fighter & Boss Codex', 'Códice', 'Luchadores y jefes',
      'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5zm4 4h8M8 13h8M8 17h5'],
    ['modifiers', 'modifiers.html', '状态', '状态图鉴', 'Status', 'Modifier Codex', 'Estados', 'Guía de estados',
      'M12 2l7 4v6c0 5-3 8-7 10-4-2-7-5-7-10V6l7-4z'],
    ['designer', 'designer.html', '卡面', '自定义卡面', 'Card', 'Card Designer', 'Carta', 'Editor de carta',
      'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm6 4.5 1.2 2.8 2.8 1.2-2.8 1.2L12 15.5l-1.2-2.8L8 11.5l2.8-1.2L12 7.5z'],
  ];
  const links = routes.map(([page, , , , , , , , path]) => {
    const link = document.createElement('a');
    link.id = page + 'Tab';
    link.dataset.page = page;
    link.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span class="nav-short"></span><span class="nav-full"></span>`;
    nav.append(link);
    return link;
  });

  const resolver = window.SGM_LOCALES;
  // The gallery and the card designer carry Chinese content, but passing
  // through them must not change the visitor's chosen language elsewhere.
  // Both pages set documentElement.lang synchronously before this script runs,
  // so any ?lang=es / ?lang=ja parameter survives every navigation.
  const codexPage = nav.dataset.page === 'gallery' || nav.dataset.page === 'designer';
  const initialLocale = codexPage ? resolver?.initial() : '';
  const bootLang = document.documentElement.lang;
  let langChanged = false;
  function update() {
    if (document.documentElement.lang !== bootLang) langChanged = true;
    const docLang = resolver?.normalize(document.documentElement.lang);
    const language = docLang && (langChanged || !initialLocale)
      ? docLang : initialLocale || docLang || document.documentElement.lang;
    const en = language === 'en';
    const es = language === 'es';
    const id = resolver?.normalize(language);
    const pack = resolver?.get(id);
    const translate = (key, fallback) => pack?.ui?.[key] || fallback;
    nav.setAttribute('aria-label', translate('主导航', es ? 'Navegación principal' : en || pack ? 'Main navigation' : '主导航'));
    routes.forEach(([page, target, shortZh, fullZh, shortEn, fullEn, shortEs, fullEs], index) => {
      const link = links[index];
      const url = new URL(target, location.href);
      if (id && (id !== 'zh' || initialLocale)) url.searchParams.set('lang', id);
      else if (es || en) url.searchParams.set('lang', language);
      link.href = url.href;
      const short = translate(shortZh, es ? shortEs : en || pack ? shortEn : shortZh);
      const full = translate(fullZh, es ? fullEs : en || pack ? fullEn : fullZh);
      link.querySelector('.nav-short').textContent = short;
      link.querySelector('.nav-full').textContent = full;
      link.setAttribute('aria-label', full);
      if (page === nav.dataset.page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  const observer = new MutationObserver(update);
  observer.observe(nav, { attributeFilter: ['data-page'] });
  observer.observe(document.documentElement, { attributeFilter: ['lang'] });
  update();
  if (initialLocale && !resolver.base.has(initialLocale)) {
    resolver.load(initialLocale).then(update).catch(() => {});
  }

  // Warm the sibling pages and the shared data once per session. The HTTP and
  // Service Worker caches then serve tab switches almost instantly.
  function prefetchSiblings() {
    if (!/^https?:$/.test(location.protocol)) return;
    if (typeof navigator !== 'undefined' && navigator.connection?.saveData) return;
    try {
      if (sessionStorage.getItem('sgm_nav_prefetched') === '1') return;
      sessionStorage.setItem('sgm_nav_prefetched', '1');
    } catch {
      return;
    }
    for (const target of [
      './index.html', './gallery.html', './designer.html', './modifiers.html',
      './data/moves.json', './data/guides-core.json',
    ]) {
      fetch(target, { priority: 'low' }).catch(() => {});
    }
  }
  if (window.requestIdleCallback) {
    window.requestIdleCallback(prefetchSiblings, { timeout: 2500 });
  } else {
    setTimeout(prefetchSiblings, 1400);
  }
})();
