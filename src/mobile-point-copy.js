/* Stage a copy of the three slot values without touching optimizer inputs.
 * The owning sheet commits (or discards) its drafts. */
(function (root) {
  'use strict';

  const GUEST_LIMIT = 19;
  const activePanels = new WeakMap();
  const tr = key => root.SGM_I18N?.translateText?.(key) || key;
  const point = raw => {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || raw.trim() === '')) return null;
    const n = Number(raw);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  };
  const snapshot = values => Array.from({length: 3}, (_, i) => point(values?.[i]));

  function prepare({sourceId, points, rows} = {}) {
    if (sourceId == null || !Array.isArray(rows) || !Array.isArray(points) || points.length !== 3) return null;
    const next = snapshot(points);
    if (points.some((raw,i) => next[i] === null && raw !== null && raw !== '')) return null;
    const total = next.reduce((a, b) => a + b, 0);
    const ids = new Set();
    let source = null;
    const targets = [];
    for (const row of rows) {
      if (row?.id == null) return null;
      const id = String(row.id);
      if (ids.has(id)) return null;
      ids.add(id);
      const label = String(row.label ?? row.id);
      if (id === String(sourceId)) {
        if (row.guest && total > GUEST_LIMIT) return null;
        source = {id: row.id, label};
        continue;
      }
      const before = snapshot(row.points);
      const note = row.guest && total > GUEST_LIMIT ? '支援嘉宾的点数合计最多 19 点。'
        : before.some((value, i) => row.locks?.[i] === true && value !== next[i]) ? '与锁定点数冲突' : '';
      targets.push({id: row.id, label, before, note, checked: !row.guest && !note});
    }
    return source ? {source, next, targets} : null;
  }

  function open(opts) {
    const {host, onApply, onCancel} = opts || {};
    if (!host?.ownerDocument || typeof onApply !== 'function') return null;
    const model = prepare(opts);
    if (!model) return null;
    activePanels.get(host)?.close();
    const doc = host.ownerDocument;
    const el = (tag, className, value) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (value !== undefined) node.textContent = value;
      return node;
    };
    const values = pts => pts.map(n => n == null ? '—' : String(n)).join(' / ');
    const button = (id, className, key) => {
      const btn = el('button', 'action ' + className, tr(key));
      btn.type = 'button';
      btn.id = id;
      return btn;
    };

    const panel = el('div', 'qp-copy');
    const source = el('p', 'qp-copy-source');
    source.append(el('span', 'qp-copy-name', model.source.label), el('span', 'qp-copy-new', values(model.next)));
    const list = el('fieldset', 'qp-copy-targets');
    list.id = 'qpCopyTargets';
    list.append(el('legend', 'qp-copy-title', tr('复制到以下招式')));
    const actions = el('div', 'qp-copy-actions');
    const cancel = button('qpCopyCancel', 'qp-copy-cancel', '取消');
    const apply = button('qpCopyApply', 'qp-copy-apply', '应用到所选招式');
    const choices = [];
    const selected = () => choices.filter(({target, input}) => !target.note && input.checked).map(({target}) => target.id);

    for (const target of model.targets) {
      const row = el('label', 'qp-copy-row');
      row.dataset.blocked = String(Boolean(target.note));
      const input = el('input');
      input.type = 'checkbox';
      input.dataset.targetId = String(target.id);
      input.disabled = Boolean(target.note);
      input.checked = target.checked;
      choices.push({target, input});

      const detail = el('span', 'qp-copy-detail');
      const preview = el('span', 'qp-copy-preview');
      const arrow = el('span', 'qp-copy-arrow', '→');
      arrow.setAttribute('aria-hidden', 'true');
      preview.append(el('span', 'qp-copy-sr', tr('当前点数') + ': '), el('span', 'qp-copy-old', values(target.before)), arrow,
        el('span', 'qp-copy-sr', tr('复制后') + ': '), el('span', 'qp-copy-new', values(model.next)));
      detail.append(el('span', 'qp-copy-name', target.label), preview);
      if (target.note) detail.append(el('span', 'qp-copy-note', tr(target.note)));
      row.append(input, detail);
      list.append(row);
    }

    const sync = () => { apply.disabled = selected().length === 0; };
    sync();
    list.addEventListener('change', sync);
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      activePanels.delete(host);
      panel.remove();
    }
    cancel.addEventListener('click', () => {
      if (closed) return;
      close();
      if (typeof onCancel === 'function') onCancel();
    });
    apply.addEventListener('click', () => {
      const ids = selected();
      if (closed || !ids.length) return;
      close();
      onApply(ids, model.next.slice());
    });
    actions.append(cancel, apply);
    panel.append(source, list, actions);
    host.replaceChildren(panel);
    const controller = {close};
    activePanels.set(host, controller);
    (choices.find(({input}) => !input.disabled)?.input || cancel).focus({preventScroll: true});
    return controller;
  }

  const api = {open, prepare};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SGM_POINT_COPY = api;
})(typeof window !== 'undefined' ? window : globalThis);
