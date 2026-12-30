/* Voice input for every text field (Web Speech API).
   Chrome and Edge send audio to their vendor's speech service; Safari may use on-device recognition. */
'use strict';

const Speech = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const supported = !!SR;
  let rec = null, active = null; // active = { btn, targetId, el, base, interim }

  /* Project "primary language" is free text, so accept common spellings in English and Romanian. */
  const LANGS = { english: 'en-GB', engleză: 'en-GB', engleza: 'en-GB', romanian: 'ro-RO', română: 'ro-RO', romana: 'ro-RO', german: 'de-DE', germană: 'de-DE', germana: 'de-DE', french: 'fr-FR', franceză: 'fr-FR', franceza: 'fr-FR', spanish: 'es-ES', spaniolă: 'es-ES', spaniola: 'es-ES', italian: 'it-IT', italiană: 'it-IT', italiana: 'it-IT' };
  /* Dictation language: the one chosen in Settings, else the project's language, else the app language (ro-RO or en-GB). */
  function lang() {
    const s = Store.state.settings.dictationLang;
    if (s && s !== 'auto') return s;
    const p = Store.project();
    const l = p && String(p.info.language || '').trim().toLowerCase();
    return (l && LANGS[l]) || I18n.speech;
  }

  const mic = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3z"/><path d="M19 11a7 7 0 01-14 0M12 18v3"/></svg>';

  function labelFor(el) {
    if (el.id) { const l = document.querySelector(`label[for="${el.id}"]`); if (l) { const opt = l.querySelector('.opt'); return (opt ? l.textContent.replace(opt.textContent, '') : l.textContent).trim(); } }
    return el.getAttribute('aria-label') || el.placeholder || L('speech.thisField');
  }

  function enhance(root) {
    root.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=search]').forEach((el) => {
      if (el.readOnly || el.disabled || el.dataset.nomic != null || el.closest('.mic-wrap')) return;
      const wrap = document.createElement('span');
      wrap.className = 'mic-wrap' + (el.tagName === 'TEXTAREA' ? ' is-area' : '');
      el.parentNode.insertBefore(wrap, el);
      wrap.appendChild(el);
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'mic-btn'; b.innerHTML = mic;
      b.setAttribute('aria-label', L('speech.dictate', { field: labelFor(el) }));
      b.title = supported ? L('speech.title') : L('speech.needsBrowser');
      b.addEventListener('click', (e) => { e.preventDefault(); toggle(el, b); });
      wrap.appendChild(b);
      if (active && active.targetId && active.targetId === el.id) { active.el = el; active.btn = b; b.classList.add('rec'); b.setAttribute('aria-pressed', 'true'); wrap.classList.add('listening'); }
    });
  }

  function target() {
    if (!active) return null;
    return (active.targetId && document.getElementById(active.targetId)) || active.el;
  }

  function write(text) {
    const el = target(); if (!el) return;
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function stop() { if (rec) { try { rec.stop(); } catch {} } }

  function toggle(el, btn) {
    if (!supported) { U.toast(L('speech.unsupported'), 'error'); return; }
    if (active && active.el === el) { stop(); return; }
    if (active) stop();
    const base = el.value && !/\s$/.test(el.value) ? el.value + ' ' : el.value;
    active = { el, btn, targetId: el.id || null, base, finals: '' };
    btn.classList.add('rec'); btn.setAttribute('aria-pressed', 'true');
    el.closest('.mic-wrap').classList.add('listening');
    rec = new SR();
    rec.lang = lang(); rec.continuous = true; rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) active.finals += (active.finals && !/^\s/.test(t) ? ' ' : '') + t.trim();
        else interim += t;
      }
      const fin = active.finals ? U.cap(active.finals.trim()) : '';
      write(active.base + fin + (interim ? (fin ? ' ' : '') + interim : ''));
    };
    rec.onerror = (e) => {
      const key = { 'not-allowed': 'speech.err.notAllowed', 'service-not-allowed': 'speech.err.serviceNotAllowed', 'no-speech': 'speech.err.noSpeech', network: 'speech.err.network', 'audio-capture': 'speech.err.audioCapture' }[e.error];
      if (key) U.toast(L(key), 'error');
    };
    rec.onend = () => {
      if (active) {
        active.btn.classList.remove('rec'); active.btn.removeAttribute('aria-pressed');
        const w = active.el.closest('.mic-wrap'); if (w) w.classList.remove('listening');
        const fresh = document.getElementById(active.targetId || '');
        if (fresh) { fresh.closest('.mic-wrap')?.classList.remove('listening'); }
      }
      active = null; rec = null;
    };
    try { rec.start(); U.toast(L('speech.listening')); } catch (err) { U.toast(L('speech.startFailed'), 'error'); active = null; }
  }

  return { enhance, supported, stop, lang };
})();
