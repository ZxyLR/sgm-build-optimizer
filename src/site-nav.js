(() => {
  const nav = document.getElementById('siteNav');
  const routes = [
    ['optimizer', 'index.html', '配点', '配点优化器', 'Optimizer', 'Build Optimizer', 'Build', 'Optimizador de builds',
      'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6'],
    ['guide', 'index.html?view=guide', '连招', '连招指南', 'Combos', 'Combo Guide', 'Combos', 'Guía de combos',
      'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'],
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

  function update() {
    const language = document.documentElement.lang;
    const en = language === 'en';
    const es = language === 'es';
    nav.setAttribute('aria-label', es ? 'Navegación principal' : en ? 'Main navigation' : '主导航');
    routes.forEach(([page, target, shortZh, fullZh, shortEn, fullEn, shortEs, fullEs], index) => {
      const link = links[index];
      const url = new URL(target, location.href);
      if (es) {
        // The optimizer and the combo guide are fully localized; the codex
        // pages currently fall back to English instead of Chinese.
        url.searchParams.set('lang', page === 'optimizer' || page === 'guide' ? 'es' : 'en');
      } else if (en) {
        url.searchParams.set('lang', 'en');
      }
      link.href = url.href;
      link.querySelector('.nav-short').textContent = es ? shortEs : en ? shortEn : shortZh;
      link.querySelector('.nav-full').textContent = es ? fullEs : en ? fullEn : fullZh;
      link.setAttribute('aria-label', es ? fullEs : en ? fullEn : fullZh);
      if (page === nav.dataset.page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  const observer = new MutationObserver(update);
  observer.observe(nav, { attributeFilter: ['data-page'] });
  observer.observe(document.documentElement, { attributeFilter: ['lang'] });
  update();
})();
