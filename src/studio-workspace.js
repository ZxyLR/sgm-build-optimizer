// Navigation owns the outer workspace only. The inspector tabs, editable
// fields and relight-card stay mounted and preserve their own state.
(() => {
  'use strict';

  function create(dialog) {
    const narrow = matchMedia('(max-width: 860px), (max-width: 1024px) and (max-height: 540px) and (pointer: coarse)');
    const body = dialog.querySelector('.studio-body');
    const stage = dialog.querySelector('.studio-stage');
    const inspector = dialog.querySelector('.studio-inspector');
    const menu = dialog.querySelector('#stExportMenu');
    const viewport = window.visualViewport;
    const buttons = Array.from(dialog.querySelectorAll('#stWorkspaceViews button[data-studio-view]'));
    const headings = {
      preview: dialog.querySelector('#stPreviewTitle'),
      back: dialog.querySelector('#stBackTitle'),
      tools: dialog.querySelector('#stToolsTitle'),
    };
    const positions = { tools: 0, back: 0 };

    // On phones the card and its abilities share a scrollport. The selected
    // preview button also serves as a shortcut to the text below the card.
    function show(view, focusButton = false) {
      const button = buttons.find(b => b.dataset.studioView === view);
      if (!button) return;
      const previous = dialog.dataset.studioView;
      const scroller = narrow.matches ? body : inspector;
      if (previous === 'tools' || previous === 'back') positions[previous] = scroller.scrollTop;

      menu.open = false;
      dialog.dataset.studioView = view;
      for (const b of buttons) {
        b.classList.toggle('active', b === button);
        b.setAttribute('aria-pressed', String(b === button));
      }
      if (previous !== view) scroller.scrollTop = positions[view] || 0;
      const target = view === 'preview' && !narrow.matches ? stage : scroller;
      if (view === 'preview' || previous === view || !focusButton) target.scrollTop = 0;
      (focusButton ? button : headings[view]).focus({ preventScroll: true });
      if (view === 'preview' && previous === view && focusButton && narrow.matches) {
        dialog.querySelector('#stAbilities').scrollIntoView({ block: 'start' });
      }
    }

    buttons.forEach((button, index) => {
      button.addEventListener('click', () => show(button.dataset.studioView, true));
      button.addEventListener('keydown', e => {
        if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
        const count = buttons.length;
        let next;
        switch (e.key) {
          case 'Home': next = 0; break;
          case 'End': next = count - 1; break;
          case 'ArrowLeft': next = (index + count - 1) % count; break;
          case 'ArrowRight': next = (index + 1) % count; break;
          default: return;
        }
        e.preventDefault();
        show(buttons[next].dataset.studioView, true);
      });
    });
    dialog.querySelector('#stJumpInspector')?.addEventListener('click', () => show('back'));
    dialog.querySelector('#stJumpPreview')?.addEventListener('click', () => show('preview'));
    dialog.querySelector('#stJumpCard').addEventListener('click', () => show('preview'));

    function dismissLayer(e) {
      if (e.defaultPrevented) return;
      if (menu.open) {
        e.preventDefault();
        menu.open = false;
        menu.querySelector('summary').focus();
      } else if (narrow.matches && dialog.dataset.studioView !== 'preview') {
        e.preventDefault();
        show('preview');
      }
    }

    // A repeated native dialog cancel can be non-cancelable. Handle physical
    // Escape first, retaining native cancel for platform Back/close requests.
    const openSelect = CSS.supports('selector(select:open)') ? 'select:open' : 'select';
    dialog.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (e.target.matches(openSelect)) return;
      if (narrow.matches && viewport?.height < innerHeight - 96 &&
          e.target.matches('input, textarea, [contenteditable]')) return;
      if (e.repeat) e.preventDefault();
      else dismissLayer(e);
    });
    dialog.addEventListener('cancel', dismissLayer);
    menu.addEventListener('toggle', () => {
      if (menu.open) menu.scrollIntoView({ block: 'nearest' });
    });

    // Only follow the on-screen keyboard at normal zoom. Leave pinch-zoom
    // and desktop layouts to the browser.
    function clearViewport() {
      dialog.style.removeProperty('--studio-available-height');
      dialog.style.removeProperty('--studio-viewport-top');
    }
    function fitViewport() {
      if (!dialog.open) return;
      if (!narrow.matches || !viewport?.height || Math.abs(viewport.scale - 1) > 0.01) {
        clearViewport();
        return;
      }
      const height = Math.floor(viewport.height) + 'px';
      const resized = dialog.style.getPropertyValue('--studio-available-height') !== height;
      dialog.style.setProperty('--studio-available-height', height);
      dialog.style.setProperty('--studio-viewport-top', Math.max(0, viewport.offsetTop) + 'px');
      const active = document.activeElement;
      if (resized && body.contains(active) && active.matches('input, select, textarea')) {
        active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }
    viewport?.addEventListener('resize', fitViewport);
    viewport?.addEventListener('scroll', fitViewport);
    dialog.addEventListener('close', clearViewport);
    narrow.addEventListener('change', () => {
      if (!dialog.open) return;
      fitViewport();
      const active = document.activeElement;
      if (!dialog.contains(active) || !active.getClientRects().length) {
        buttons.find(b => b.dataset.studioView === dialog.dataset.studioView).focus({ preventScroll: true });
      }
    });

    function reset() {
      body.scrollTop = stage.scrollTop = inspector.scrollTop = 0;
      positions.back = positions.tools = 0;
      show('preview');
      clearViewport();
      fitViewport();
    }

    return { show, reset, narrow };
  }

  window.SGM_STUDIO_WORKSPACE = { create };
})();
