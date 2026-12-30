/* Small shared helpers. Plain scripts (no modules) so the prototype opens from disk. */
'use strict';

const U = (() => {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p = 'id') => p + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

  function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }
  function setPath(obj, path, value) {
    const keys = path.split('.');
    let o = obj;
    keys.slice(0, -1).forEach((k) => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    o[keys[keys.length - 1]] = value;
  }

  function debounce(fn, ms) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  }

  /* Text boxes grow to show all their text (never smaller than their rows), so nothing is cut off on a phone. */
  function autogrow(el) {
    if (!el || el.tagName !== 'TEXTAREA' || !el.offsetParent) return;
    el.style.height = 'auto';
    el.style.height = (el.scrollHeight + el.offsetHeight - el.clientHeight) + 'px';
  }
  const autogrowAll = (root = document) => $$('textarea', root).forEach(autogrow);
  document.addEventListener('input', (e) => autogrow(e.target));
  document.addEventListener('focusin', (e) => autogrow(e.target));
  window.addEventListener('resize', debounce(() => autogrowAll(), 150));

  /* Dates and numbers follow the app language (I18n.locale(): 'ro-RO' or 'en-GB'). */
  const fmtDate = (iso, opts) => I18n.date(iso, opts);
  function fmtRelative(iso) {
    if (!iso) return '';
    const d = (Date.now() - new Date(iso).getTime()) / 1000;
    if (d < 45) return L('time.justNow');
    if (d < 3600) return L('time.minAgo', { n: Math.round(d / 60) });
    if (d < 86400) return L('time.hAgo', { n: Math.round(d / 3600) });
    return fmtDate(iso);
  }
  const fmtNum = (n) => I18n.num(n);

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  let toastTimer;
  function toast(msg, kind = 'info') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast show ' + kind;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = 'toast'; }, 3200);
  }

  /* File-name slug. Diacritics keep their base letter (ș → s, ă → a), so "Înot la 6" becomes "inot-la-6". */
  function slug(s) {
    const fallback = L('export.fileFallback');
    return String(s || fallback).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || fallback;
  }

  /* Form field markup. `bind` is a dotted path into the object passed to bindForm. */
  function field(o) {
    const id = 'f_' + o.bind.replace(/\W/g, '_');
    const v = o.value ?? '';
    const req = o.required ? ' required aria-required="true"' : '';
    let input;
    if (o.type === 'textarea') {
      input = `<textarea id="${id}" data-bind="${o.bind}" rows="${o.rows || 3}" placeholder="${esc(o.placeholder || '')}"${req}>${esc(v)}</textarea>`;
    } else if (o.type === 'select') {
      input = `<select id="${id}" data-bind="${o.bind}"${req}>${(o.options || []).map((op) => {
        const val = typeof op === 'string' ? op : op.value; const lab = typeof op === 'string' ? op : op.label;
        return `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(lab)}</option>`;
      }).join('')}</select>`;
    } else if (o.type === 'radios') {
      input = `<div class="radio-row" role="radiogroup" aria-labelledby="${id}_l">${o.options.map((op) => {
        const val = typeof op === 'string' ? op : op.value; const lab = typeof op === 'string' ? op : op.label;
        return `<label class="pill-radio"><input type="radio" name="${id}" value="${esc(val)}" data-bind="${o.bind}"${String(val) === String(v) ? ' checked' : ''}><span>${esc(lab)}</span></label>`;
      }).join('')}</div>`;
    } else {
      input = `<input id="${id}" type="${o.type || 'text'}" data-bind="${o.bind}" value="${esc(v)}" placeholder="${esc(o.placeholder || '')}"${o.min != null ? ` min="${o.min}"` : ''}${req}${o.inputmode ? ` inputmode="${o.inputmode}"` : ''}>`;
    }
    const label = o.type === 'radios'
      ? `<span class="label" id="${id}_l">${esc(o.label)}${o.optional ? ` <span class="opt">${esc(L('common.optional'))}</span>` : ''}</span>`
      : `<label for="${id}">${esc(o.label)}${o.optional ? ` <span class="opt">${esc(L('common.optional'))}</span>` : ''}</label>`;
    return `<div class="field${o.wide ? ' wide' : ''}">${label}${o.hint ? `<p class="hint">${esc(o.hint)}</p>` : ''}${input}<p class="field-error" id="${id}_err" hidden></p></div>`;
  }

  function bindForm(root, target, onChange) {
    $$('[data-bind]', root).forEach((el) => {
      const ev = el.tagName === 'SELECT' || el.type === 'radio' || el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        let v = el.value;
        if (el.type === 'number') v = el.value === '' ? '' : Number(el.value);
        if (el.type === 'checkbox') v = el.checked;
        if (el.type === 'radio' && !el.checked) return;
        setPath(target, el.dataset.bind, v);
        const err = document.getElementById(el.id + '_err');
        if (err) { err.hidden = true; el.removeAttribute('aria-invalid'); }
        onChange && onChange(el);
      });
    });
  }

  function fieldError(bind, msg) {
    const id = 'f_' + bind.replace(/\W/g, '_');
    const el = document.getElementById(id);
    const err = document.getElementById(id + '_err');
    if (err) { err.textContent = msg; err.hidden = false; }
    if (el) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', id + '_err'); }
    return el;
  }

  /* Paragraphs from plain text. */
  const paras = (t) => String(t || '').split(/\n{2,}|\n/).filter((x) => x.trim()).map((x) => `<p>${esc(x)}</p>`).join('');

  return { autogrow, autogrowAll, esc, uid, clone, sleep, $, $$, cap, getPath, setPath, debounce, fmtDate, fmtRelative, fmtNum, download, toast, slug, field, bindForm, fieldError, paras };
})();
