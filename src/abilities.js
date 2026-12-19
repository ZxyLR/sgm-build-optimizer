/* The gallery reads local game data only. Keep level calculations independent
   of the solver: reading an ability never changes the player's build. */
(() => {
  'use strict';
  const labels = {
    zh: ['技能说明','招牌能力','角色能力','天元技','威望能力','未解锁 · 预览 1 级','技能资料加载失败，点击重试'],
    en: ['Abilities','Signature','Character','Marquee','Prestige','Locked · Lv. 1 preview','Reload abilities'],
    es: ['Habilidades','Distintiva','Personaje','Estelar','Prestigio','Bloqueada · Vista Nv. 1','Recargar habilidades'],
    ja: ['能力詳細','固有能力','キャラクター能力','スター・パワー','名声能力','未解放 · Lv. 1 プレビュー','能力を再読み込み'],
    ko: ['능력 정보','고유 능력','캐릭터 능력','마키 능력','명성 능력','잠김 · Lv. 1 미리보기','능력 다시 불러오기'],
    fr: ['Capacités','Signature','Personnage','Spéciale','Prestige','Verrouillée · Aperçu niv. 1','Recharger les capacités'],
    de: ['Fähigkeiten','Spezialfähigkeit','Charakter','Marquee','Prestige','Gesperrt · Vorschau Stufe 1','Fähigkeiten neu laden'],
    ru: ['Способности','Уникальная','Персонаж','Коронная','Престиж','Закрыто · Просмотр ур. 1','Загрузить способности заново'],
    'pt-br': ['Habilidades','Especial','Personagem','Destaque','Prestígio','Bloqueada · Prévia Nv. 1','Recarregar habilidades'],
  };
  // These signatures are fully replaced by the 9.1 ability update. Old client
  // strings stay in the pinned audit tables but are never rendered.
  const UPDATED_SIGNATURES = new Set(['pAssist','jBreaker','nDepart','sImage','dCatch']);

  function prestige(id, p, level) {
    const rate = p.chargeRate;
    const scaled = p.base + (Math.min(99, level) - 1) * p.lvlBonus;
    const value = level === 100 ? Math.round(scaled + p.maxBonus) : scaled;
    switch (id) {
      case 'an': return [rate, p.starPower, value];
      case 'bb': return [rate, p.comboCount, value];
      case 'be': return [rate, value, p.secondsElapsed];
      case 'mf': return [rate, p.evasion, value];
      case 'um': return [rate, p.hungerDifference, p.regen, value];
      case 'va': return [rate, p.healthRecovered, p.resurrection, value];
      default: return [rate, value];
    }
  }

  function fill(text, values) {
    return text.replace(/\{\s*(\d+)\s*(?::\s*0(?:\.0)?(%)?)?\s*\}(%?)/g, (_, index, percent, suffix) => {
      const n = values[Number(index)];
      if (!Number.isFinite(n)) throw Error('Missing ability value ' + index);
      const value = Math.round(Math.abs(n) * (percent ? 10000 : 100)) / 100;
      return String(value) + (percent || suffix);
    });
  }

  const cache = new Map();
  function load(key) {
    if (!cache.has(key)) cache.set(key, fetch('./data/abilities/' + key + '.json')
      .then(r => { if (!r.ok) throw Error('Ability data: ' + r.status); return r.json(); })
      .catch(e => { cache.delete(key); throw e; }));
    return cache.get(key);
  }

  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }

  // Longest match first, e.g. HEAVY REGEN before REGEN. Only known codex
  // IDs can form URLs. All source text is inserted as text, never as HTML.
  function formatter(statuses, lang) {
    const ids = new Map(Object.entries(statuses).map(([id, name]) => [name.toLowerCase(), id]));
    const names = [...ids.keys()].sort((a,b) => b.length-a.length)
      .map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const checkWord = !['zh','ja','ko'].includes(lang);
    const pattern = new RegExp(names + '|\\d+(?:[.,]\\d+)?%?', 'giu');
    return text => {
      const p = node('p');
      let start = 0;
      for (const {0:part,index} of text.matchAll(pattern)) {
        const id = ids.get(part.toLowerCase());
        if (id && checkWord && (/\p{L}/u.test(text[index-1] || '') || /\p{L}/u.test(text[index+part.length] || ''))) continue;
        p.append(text.slice(start,index));
        start = index+part.length;
        if (id && /^[a-z_]+$/.test(id)) {
          const link = node('a', part);
          link.href = 'modifiers.html?lang=' + lang + '#fx-' + id;
          link.target = '_blank';
          link.rel = 'noopener';
          p.append(link);
        } else p.append(/^\d/.test(part) ? node('strong',part) : part);
      }
      p.append(text.slice(start));
      return p;
    };
  }

  function create(dialog) {
    const list = dialog.querySelector('#stAbilityList');
    const heading = dialog.querySelector('#stAbilitiesTitle');
    const sliders = { MA:dialog.querySelector('#stSlMA'), PA:dialog.querySelector('#stSlPA') };
    let sequence = 0, updates = [];
    const sync = () => updates.forEach(update => update());

    async function open(variant, lang) {
      const request = ++sequence;
      const {id, ch} = variant;
      updates = [];
      const [title, sa, ca, ma, pa, locked, reload] = labels[lang];
      heading.textContent = title;
      list.lang = window.SGM_LOCALES.langTag(lang);
      list.setAttribute('aria-busy', 'true');
      list.replaceChildren(node('p','…'));
      try {
        const [tables, text] = await Promise.all([load('levels'),load(lang)]);
        if (request !== sequence) return;
        const c = text.characters[ch], signature = text.sa[id];
        const paragraph = formatter(text.statuses, lang);
        const content = document.createDocumentFragment();
        function section(type, label, name, describe) {
          const folded = type !== 'SA';
          const article = node('article', '', type === 'CA' ? 'ability ability-ca' : folded ? 'ability ability-folded' : 'ability');
          article.dataset.ability = type;
          const names = node('div');
          names.append(node('span', type + ' · ' + label), node('h4',name));
          const body = node('div','','ability-effects');
          // Marquee, prestige and character skills are reference text, so they
          // start folded: only the trained signature stays open. The level
          // picker lives in the summary, so it works without expanding.
          let mount = node('header');
          if (folded) {
            const fold = node('details', '', 'ability-fold');
            mount = node('summary', '', 'ability-fold-summary');
            fold.append(mount, body);
            article.append(fold);
          } else article.append(mount, body);
          mount.append(names);
          content.append(article);
          if (type === 'CA') {
            body.append(paragraph(c.ca[1]));
            if (ch === 'bb' && update91) {
              const panel = node('div', '', 'ability-update');
              panel.dataset.abilityUpdate = update91.version;
              panel.append(updateHeading(), summaryParagraph(update91.bigBand));
              body.append(panel);
            }
            return;
          }
          const slider = sliders[type];
          const select = node('select');
          select.setAttribute('aria-label',label + ' · ' + type);
          const max = slider ? Number(slider.max) : tables.sa[id][0].length;
          for (let n=slider?0:1; n<=max; n++) select.add(new Option('Lv. ' + n,n));
          select.value = slider?.value || String(max);
          if (folded) {
            const box = node('div','','ability-fold-level');
            box.append(select);
            mount.append(box);
            // A level change must not fold the card back in or out.
            box.addEventListener('click', event => event.stopPropagation());
          } else mount.append(select);
          let last;
          function update() {
            if (slider) select.value = slider.value;
            if (last === select.value) return;
            last = select.value;
            const level = Number(last);
            body.replaceChildren(...describe(level || 1));
            if (!level) body.prepend(node('small',locked));
          }
          updates.push(update);
          select.addEventListener('change', () => {
            if (!slider) return update();
            slider.value = select.value;
            slider.dispatchEvent(new Event('input',{bubbles:true}));
          });
        }
        const update91 = window.SGM_ABILITIES_UPDATE_91?.view(lang);
        function updateHeading() {
          const meta = node('div', '', 'ability-update-meta');
          const source = node('a', update91.labels[2]);
          source.href = update91.source;
          source.target = '_blank';
          source.rel = 'noopener noreferrer';
          meta.append(node('b', update91.labels[0]), node('small', update91.labels[1]), source);
          return meta;
        }
        function summaryParagraph(text) {
          const p = update91.language === lang ? paragraph(text) : node('p', text);
          p.lang = update91.language;
          return p;
        }
        const legacySignature = level=>tables.sa[id].flatMap((tiers,i)=>{
          const values = tiers[level-1];
          const local = paragraph(fill(signature[i+1], values));
          // A handful of client translations omit a value or differ from
          // the mechanic. Keep the original intact and show its EN counterpart
          // separately, with the same level and no cross-language status links.
          const reference = text.reference?.[id + ':' + (i+1)];
          if (!reference) return [local];
          const details = node('details', '', 'ability-reference');
          details.lang = 'en';
          details.open = lang === 'ja' && id === 'twist' && i === 1;
          details.append(node('summary','English'), node('p',fill(reference, values)));
          return [local,details];
        });
        section('SA',sa,signature[0],level=>{
          if (UPDATED_SIGNATURES.has(id)) {
            const updated = update91?.signature(id, level);
            if (!updated) throw Error('Ability update 9.1 unavailable for ' + id);
            const panel = node('div', '', 'ability-update');
            panel.dataset.abilityUpdate = update91.version;
            panel.append(updateHeading(), ...updated.map(([template, values])=>summaryParagraph(fill(template, values))));
            return [panel];
          }
          return legacySignature(level);
        });
        section('MA',ma,c.ma[0],level=>tables.ma[ch].map((tiers,i)=>{
          const [name,desc] = c.ma[i+1];
          const p = paragraph(fill(desc,tiers[level-1]));
          p.prepend(node('b',name));
          return p;
        }));
        section('PA',pa,c.pa[0],level=>[paragraph(fill(c.pa[1],prestige(ch,tables.pa[ch],level)))]);
        section('CA',ca,c.ca[0]);
        sync();
        list.replaceChildren(content);
      } catch {
        if (request !== sequence) return;
        updates = [];
        const retry = node('button',reload,'sbtn');
        retry.type = 'button';
        retry.onclick = () => open(variant,lang);
        list.replaceChildren(retry);
      } finally {
        if (request === sequence) list.removeAttribute('aria-busy');
      }
    }
    return {open,sync};
  }

  if (typeof module !== 'undefined') module.exports = {fill,prestige,labels,create};
  else window.SGM_ABILITIES = {create};
})();
