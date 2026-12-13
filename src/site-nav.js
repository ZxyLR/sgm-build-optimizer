(() => {
  const nav = document.getElementById('siteNav');
  const routes = [
    ['optimizer', 'index.html', '配点', '配点优化器', 'Optimizer', 'Build Optimizer', 'Build', 'Optimizador de builds',
      'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6'],
    ['guide', 'index.html?view=moves', '招式', '招式', 'Moves', 'Moves', 'Movimientos', 'Movimientos',
      'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'],
    ['gallery', 'gallery.html', '图鉴', '角色图鉴', 'Gallery', 'Fighter Gallery', 'Personajes', 'Galería de luchadores',
      'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5zm4 4h8M8 13h8M8 17h5'],
    ['modifiers', 'modifiers.html', '状态', '状态图鉴', 'Status', 'Modifier Codex', 'Estados', 'Guía de estados',
      'M12 2l7 4v6c0 5-3 8-7 10-4-2-7-5-7-10V6l7-4z'],
    ['raid', 'raid.html', '首领', 'Raid Boss 图鉴', 'Raid Boss', 'Raid Boss Codex', 'Jefes', 'Guía de jefes',
      'M12 3l2.6 5.3 5.9.9-4.3 4.2 1 5.8L12 16.5 6.8 19.2l1-5.8-4.3-4.2 5.9-.9z'],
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
  // The gallery content is Chinese, but passing through it should not change
  // the visitor's chosen language for the rest of the site.
  const galleryLocale = nav.dataset.page === 'gallery' ? resolver?.initial() : '';
  function update() {
    const language = galleryLocale || document.documentElement.lang;
    const en = language === 'en';
    const es = language === 'es';
    const id = resolver?.normalize(language);
    const pack = resolver?.get(id);
    const translate = (key, fallback) => pack?.ui?.[key] || fallback;
    nav.setAttribute('aria-label', translate('主导航', es ? 'Navegación principal' : en || pack ? 'Main navigation' : '主导航'));
    routes.forEach(([page, target, shortZh, fullZh, shortEn, fullEn, shortEs, fullEs], index) => {
      const link = links[index];
      const url = new URL(target, location.href);
      if (id && (id !== 'zh' || galleryLocale)) url.searchParams.set('lang', id);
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
  if (galleryLocale && !resolver.base.has(galleryLocale)) {
    resolver.load(galleryLocale).then(update).catch(() => {});
  }
})();
