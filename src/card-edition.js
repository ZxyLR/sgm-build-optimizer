/* Shared wording for optimizer cards and holographic backs. */
(function (scope) {
  'use strict';
  // A small-text quote/name/motif source is not evidence for a palette.
  // Keep the source title itself clean and localize the scope separately.
  const EDITION_CREDIT_SCOPES = Object.freeze({
    zh: ['名称梗：','题词：','主题：'],
    en: ['Name reference: ','Quote: ','Motif: '],
    es: ['Alusión del nombre: ','Cita: ','Motivo: '],
    ja: ['名前ネタ：','台詞：','モチーフ：'],
    ko: ['이름 모티브: ','대사: ','모티브: '],
    fr: ['Allusion du nom : ','Citation : ','Motif : '],
    de: ['Namensanspielung: ','Zitat: ','Motiv: '],
    ru: ['Отсылка в названии: ','Цитата: ','Мотив: '],
    'pt-br': ['Referência no nome: ','Citação: ','Motivo: '],
  });
  const EDITION_SCOPE_KEYS = ['name','quote','theme'];
  function cardEditionText(variant, catalog, lang, works) {
    const id = variant?.id || '?';
    const row = catalog && Object.hasOwn(catalog, id) ? catalog[id] : null;
    const direct = ['confirmed', 'documented', 'original'].includes(row?.status);
    const captions = direct ? row.caption : row?.neutralCaption;
    const langKey = String(lang || 'zh').toLowerCase().replaceAll('_','-');
    const isChinese = langKey === 'zh' || langKey.startsWith('zh-');
    const localized = captions && Object.hasOwn(captions,langKey) ? captions[langKey] : null;
    const phrase = direct
      ? (isChinese ? captions?.zh : row.originalText || row.signature || localized || captions?.en)
      : localized;
    const cleanText = (value,max) => typeof value === 'string'
      ? Array.from(value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').trim()).slice(0,max).join('') : '';
    const clean = cleanText(phrase,100);
    const creditKey = isChinese ? 'zh' : langKey;
    const get = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : null;
    const localizedCredit = (labels, max) => cleanText(get(labels, creditKey), max)
      || cleanText(get(labels, 'en'), max);
    const work = get(works, id);
    const workTitle = localizedCredit(work, 88);
    const creditBody = clean && direct ? [
      workTitle ? `《${workTitle}》` : '',
      localizedCredit(row.characterCredit, 90),
    ].filter(Boolean).join(' · ') : '';
    const scope = EDITION_SCOPE_KEYS.indexOf(row?.creditScope);
    const scopeLabels = Object.hasOwn(EDITION_CREDIT_SCOPES,creditKey) ? EDITION_CREDIT_SCOPES[creditKey] : EDITION_CREDIT_SCOPES.en;
    const credit = creditBody && scope >= 0 ? scopeLabels[scope] + creditBody : creditBody;
    return { caption: clean, credit };
  }
  const api = { cardEditionText };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else scope.SGM_CARD_EDITION = api;
})(typeof window === 'undefined' ? globalThis : window);
