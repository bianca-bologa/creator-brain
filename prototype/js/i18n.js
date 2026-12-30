/* Languages. Loaded before every other script; the dictionaries in js/i18n/<code>.js register themselves with I18n.add().
   Romanian is the product default (no browser detection). English is the fallback for any missing key.

   Two helpers are global because every view uses them:
     L(key, params)   plain text: for textContent, toasts, confirm(), canvas text, aria values set from JS.
     LH(key, params)  HTML: params are escaped; the dictionary string itself is trusted and may contain markup.
   In HTML templates, wrap L() output in U.esc() when it goes inside an attribute, or use LH().

   Dictionary values:
     'Text with {name}'                         interpolated
     { one: '…', few: '…', other: '…' }          plural, chosen with Intl.PluralRules on params.n ({n} is formatted)
     [ … ] or { … }                              raw data (lists, demo content), read with I18n.val(key) */
'use strict';

const I18n = (() => {
  const LANGS = {};
  const DEFAULT = 'ro', FALLBACK = 'en';
  let cur = DEFAULT;
  const dev = location.protocol === 'file:' || /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname);
  const warned = new Set();
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* meta: { name (in its own language), locale (Intl), speech (Web Speech API) } */
  function add(code, meta, dict) { LANGS[code] = Object.assign({ code }, meta, { dict }); }

  function lookup(key, lang = cur) {
    const d = LANGS[lang] && LANGS[lang].dict;
    if (d && Object.prototype.hasOwnProperty.call(d, key)) return d[key];
    if (dev && !warned.has(lang + ':' + key)) { warned.add(lang + ':' + key); console.warn(`[i18n] missing key "${key}" in "${lang}"`); }
    const f = LANGS[FALLBACK] && LANGS[FALLBACK].dict;
    if (lang !== FALLBACK && f && Object.prototype.hasOwnProperty.call(f, key)) return f[key];
    return key;
  }

  const meta = () => LANGS[cur] || LANGS[FALLBACK] || { locale: 'en-GB', speech: 'en-GB', name: 'English' };
  const locale = () => meta().locale;
  const num = (n, opts) => (n === '' || n == null || isNaN(n) ? '—' : Number(n).toLocaleString(locale(), opts));
  const pluralRules = {};
  function plural(v, n) {
    const loc = locale();
    const pr = pluralRules[loc] || (pluralRules[loc] = new Intl.PluralRules(loc));
    return v[pr.select(Number(n) || 0)] ?? v.other;
  }

  function format(key, params, escape) {
    let v = lookup(key);
    if (v && typeof v === 'object' && !Array.isArray(v) && 'other' in v) v = plural(v, params && params.n);
    if (typeof v !== 'string') return String(v);
    if (!params) return v;
    return v.replace(/\{(\w+)\}/g, (m, k) => {
      if (!(k in params)) return m;
      let p = params[k];
      if (p && typeof p === 'object' && 'html' in p) return p.html; // I18n.raw(): already-safe markup
      if (k === 'n' && typeof p === 'number') p = num(p);
      return escape ? esc(p) : String(p ?? '');
    });
  }
  const t = (key, params) => format(key, params, false);
  const h = (key, params) => format(key, params, true);
  const raw = (html) => ({ html: String(html) });
  const val = (key) => lookup(key);
  const has = (key) => !!(LANGS[cur] && Object.prototype.hasOwnProperty.call(LANGS[cur].dict, key));
  /* Optional entry (for example a placeholder some fields have and others don't): '' when neither dictionary has it, no warning. */
  const opt = (key, params) => ([cur, FALLBACK].some((l) => LANGS[l] && Object.prototype.hasOwnProperty.call(LANGS[l].dict, key)) ? t(key, params) : '');

  function apply() { document.documentElement.lang = cur; }
  function init(lang) { cur = LANGS[lang] ? lang : DEFAULT; apply(); }
  function set(lang) {
    if (!LANGS[lang] || lang === cur) return;
    cur = lang; apply();
    Store.state.settings.lang = lang; Store.save();
    if (typeof Speech !== 'undefined') Speech.stop();
    App.render();
  }

  /* Romanian is written without diacritics (product decision). The browser's ro-RO date names have them
     ("marți", "sâmbătă"), so dates are passed through this in Romanian. */
  const DIA = { 'ă': 'a', 'â': 'a', 'î': 'i', 'ș': 's', 'ş': 's', 'ț': 't', 'ţ': 't', 'Ă': 'A', 'Â': 'A', 'Î': 'I', 'Ș': 'S', 'Ş': 'S', 'Ț': 'T', 'Ţ': 'T' };
  const plain = (s) => (cur === 'ro' ? String(s).replace(/[ăâîșşțţĂÂÎȘŞȚŢ]/g, (c) => DIA[c]) : s);

  /* Dates: 'ro-RO' gives "30 decembrie 2026", weekdays "lun.", "mar."; 'en-GB' gives "30 December 2026". */
  function date(iso, opts = { day: 'numeric', month: 'long', year: 'numeric' }) {
    if (!iso) return '';
    const d = iso instanceof Date ? iso : new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + 'T12:00:00' : iso);
    return isNaN(d) ? '' : plain(d.toLocaleDateString(locale(), opts));
  }
  function dateTime(iso) { return iso ? plain(new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })) : ''; }
  /* Weekday names, Monday first (both locales start the week on Monday). */
  function weekdays(style = 'short') { return Array.from({ length: 7 }, (_, i) => plain(new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: style }))); } // 1 Jan 2024 was a Monday

  /* Language picker. Each language is named in its own language. */
  function switcher(cls = '') {
    const id = 'lang-' + (cls || 'side');
    return `<div class="lang-switch ${cls}"><label for="${id}" class="sr-only">${esc(t('lang.label'))}</label><svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z"/></svg><select id="${id}" data-lang-set title="${esc(t('lang.label'))}">${Object.values(LANGS).map((l) => `<option value="${l.code}" lang="${l.code}"${l.code === cur ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>`;
  }
  function bind(root) { root.querySelectorAll('[data-lang-set]').forEach((s) => s.addEventListener('change', () => set(s.value))); }

  return {
    add, t, h, raw, val, has, opt, init, set, date, dateTime, weekdays, num, switcher, bind, locale, DEFAULT, FALLBACK,
    get lang() { return cur; },
    get speech() { return meta().speech; },
    get name() { return meta().name; },
    get langs() { return Object.values(LANGS).map(({ code, name, locale: lc }) => ({ code, name, locale: lc })); },
    /* For tooling (scripts/i18n-check.js): the raw dictionaries. */
    get dicts() { return Object.fromEntries(Object.entries(LANGS).map(([k, v]) => [k, v.dict])); },
  };
})();

const L = I18n.t;
const LH = I18n.h;
