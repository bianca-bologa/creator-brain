#!/usr/bin/env node
/* Checks the dictionaries in prototype/js/i18n/: keys missing in either language, plural objects without the forms the
   language needs, mismatched {placeholders}, diacritics in Romanian (it is written without them), and L('key') calls in the code whose
   key exists in no dictionary. Run: node scripts/i18n-check.js   (exit code 1 when something is wrong) */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', 'prototype', 'js');
const dir = path.join(root, 'i18n');
const LANGS = {};
const sandbox = { I18n: { add: (code, meta, dict) => { LANGS[code] = { meta, dict }; } } };
vm.createContext(sandbox);
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js')).sort()) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), sandbox, { filename: f });

const PLURAL_FORMS = { en: ['one', 'other'], ro: ['one', 'few', 'other'] };
const isPlural = (v) => v && typeof v === 'object' && !Array.isArray(v) && 'other' in v;
const placeholders = (v) => {
  const s = isPlural(v) ? Object.values(v).join(' ') : typeof v === 'string' ? v : '';
  return [...new Set((s.match(/\{(\w+)\}/g) || []))].sort();
};
const walk = (v, fn) => { if (typeof v === 'string') fn(v); else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, fn)); };

let problems = 0;
const report = (msg) => { problems++; console.log('  ' + msg); };
const codes = Object.keys(LANGS);
console.log(`Dictionaries: ${codes.map((c) => `${c} (${Object.keys(LANGS[c].dict).length} keys)`).join(', ')}`);

for (const a of codes) for (const b of codes) {
  if (a === b) continue;
  const missing = Object.keys(LANGS[a].dict).filter((k) => !(k in LANGS[b].dict));
  if (missing.length) { console.log(`\nIn ${a} but missing in ${b}: ${missing.length}`); missing.forEach((k) => report(k)); }
}

console.log('\nPlural forms, placeholders, diacritics:');
for (const c of codes) {
  const forms = PLURAL_FORMS[c] || ['one', 'other'];
  for (const [k, v] of Object.entries(LANGS[c].dict)) {
    if (isPlural(v)) forms.forEach((f) => { if (!(f in v)) report(`${c} ${k}: plural lacks "${f}"`); });
    walk(v, (s) => { if (/[şţŞŢ]/.test(s)) report(`${c} ${k}: cedilla ş/ţ found: "${s.slice(0, 60)}"`); });
    /* Romanian is written without diacritics (product decision): a not ă/â, i not î, s not ș, t not ț. */
    if (c === 'ro') walk(v, (s) => { if (/[ăâîșțşţĂÂÎȘȚŞŢ]/.test(s)) report(`ro ${k}: Romanian text must have no diacritics: "${s.slice(0, 60)}"`); });
  }
}
const base = LANGS.en ? 'en' : codes[0];
for (const c of codes.filter((x) => x !== base)) {
  for (const [k, v] of Object.entries(LANGS[base].dict)) {
    if (!(k in LANGS[c].dict)) continue;
    const pa = placeholders(v).filter((p) => p !== '{pron}'), pb = placeholders(LANGS[c].dict[k]);
    const extra = pb.filter((p) => !pa.includes(p) && !(p === '{Topic}' || p === '{to}'));
    const lost = pa.filter((p) => !pb.includes(p) && !['{topic}', '{place}'].includes(p));
    if (extra.length || lost.length) report(`${k}: placeholders differ (${base}: ${pa.join(' ') || '-'} | ${c}: ${pb.join(' ') || '-'})`);
  }
}

console.log('\nKeys used in the code but in no dictionary:');
const all = new Set(codes.flatMap((c) => Object.keys(LANGS[c].dict)));
for (const f of fs.readdirSync(root).filter((x) => x.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(root, f), 'utf8');
  for (const m of src.matchAll(/\b(?:L|LH|I18n\.(?:t|h|val|opt))\(\s*'([a-zA-Z0-9_.-]+)'/g)) if (!m[1].endsWith('.') && !all.has(m[1])) report(`${f}: ${m[1]}`);
  for (const m of src.matchAll(/\?\s*'([a-z]+\.[a-zA-Z0-9_.-]+)'\s*:\s*'([a-z]+\.[a-zA-Z0-9_.-]+)'/g)) [m[1], m[2]].forEach((k) => { if (/^(ai|common|ob|ed|gen|lb|cal|strategy|settings|dash|projects|plan|time|look|an|ex|new|story|angles|status|render|theme)\./.test(k) && !all.has(k)) report(`${f}: ${k}`); });
}

console.log(problems ? `\n${problems} problem(s).` : '\nOK: dictionaries match, plurals complete, no cedilla diacritics, no unknown keys.');
process.exit(problems ? 1 : 0);
