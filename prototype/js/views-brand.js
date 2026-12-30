/* Brand identity → Looks.
   A "look" is a reusable post style: font pairing + colour palette + text style + layout.
   Starter looks are curated combinations; the Look builder mixes and matches the parts freely. */
'use strict';

/* Sample slide text for previews, in the app language. */
const sampleHead = () => L('sample.head');
const sampleBody = () => L('sample.body');
/* Look categories are stored as ids. Looks saved before languages existed store the English label; map those too. */
const LOOK_CATEGORIES = ['all', 'story', 'humour', 'sports', 'travel', 'family', 'education', 'brands'];
const LEGACY_LOOK_CATEGORIES = ['All content', 'Motivational and storytelling', 'Humour', 'Sports', 'Travel', 'Family', 'Educational', 'Brand partnerships'];
function lookCatLabel(v) {
  const i = LEGACY_LOOK_CATEGORIES.indexOf(v);
  const id = i >= 0 ? LOOK_CATEGORIES[i] : v;
  return LOOK_CATEGORIES.includes(id) ? L('lookcat.' + id) : String(v || '');
}

function lookCard(d, p) {
  return `<article class="card ds-card">
    <a class="ds-previews" href="#/brand/edit/${d.id}" aria-label="${U.esc(L('look.editNamed', { name: d.name }))}"><canvas width="216" height="270" data-draw='${U.esc(JSON.stringify({ scene: 'pool', heading: sampleHead(), body: sampleBody(), ds: d.id }))}' aria-hidden="true"></canvas><canvas width="216" height="270" data-draw='${U.esc(JSON.stringify({ scene: 'sunrise', heading: L('sample.claps'), ds: d.id }))}' aria-hidden="true"></canvas></a>
    <div class="row between"><h3 class="h3">${U.esc(d.name)}</h3>${d.id === p.defaultDs ? `<span class="tag">${L('look.default')}</span>` : ''}</div>
    <p class="muted small">${U.esc(lookCatLabel(d.category))} · ${U.esc(Data.fontLabel(d.style.fontPrimary))} + ${U.esc(Data.fontLabel(d.style.fontSecondary))}</p>
    <div class="swatches" aria-hidden="true">${['colorText', 'colorSecondary', 'colorAccent', 'bgColor', 'highlightColor'].map((k) => `<span class="sw" data-c="${d.style[k]}"></span>`).join('')}</div>
    <div class="row gap wrap"><a class="btn small primary" href="#/brand/edit/${d.id}">${L('common.edit')}</a><button class="btn small ghost" data-dup="${d.id}">${L('look.duplicate')}</button>${d.id !== p.defaultDs ? `<button class="btn small ghost" data-def="${d.id}">${L('look.makeDefault')}</button>` : ''}<button class="btn small ghost danger" data-del="${d.id}">${L('common.delete')}</button></div>
  </article>`;
}

function starterGrid(list) {
  return `<div class="tpl-grid">${list.map((t) => `<article class="tpl">
    <button class="tpl-btn" data-preview="${t.id}" aria-haspopup="dialog"><canvas width="240" height="300" data-draw='${U.esc(JSON.stringify({ scene: 'pool', heading: sampleHead(), style: t.style }))}' aria-hidden="true"></canvas>
    <span class="tpl-name">${U.esc(t.name)}</span><span class="muted small">${U.esc(t.desc)}</span></button></article>`).join('')}</div>`;
}

function starterDialog() {
  return `<dialog id="tplDialog" aria-labelledby="tplTitle"><div class="dlg">
    <div class="row between"><h2 id="tplTitle" class="h3"></h2><button class="btn ghost small" id="tplClose">${L('common.close')}</button></div>
    <p class="muted small" id="tplDesc"></p>
    <div class="dlg-body"><div class="dlg-previews"><canvas id="tplA" width="324" height="405"></canvas><canvas id="tplB" width="324" height="405"></canvas></div><dl class="spec" id="tplSpec"></dl></div>
    <div class="row gap end"><button class="btn ghost" id="tplCancel">${L('common.back')}</button><button class="btn primary" id="tplUse">${L('look.customise')}</button></div>
  </div></dialog>`;
}

function mountStarters(root) {
  const dlg = U.$('#tplDialog', root);
  if (!dlg) return;
  let current = null;
  U.$$('[data-preview]', root).forEach((b) => b.addEventListener('click', async () => {
    current = Data.template(b.dataset.preview);
    const s = current.style;
    U.$('#tplTitle').textContent = current.name; U.$('#tplDesc').textContent = current.desc;
    U.$('#tplSpec').innerHTML = [
      [L('look.spec.fonts'), `${Data.fontLabel(s.fontPrimary)} + ${Data.fontLabel(s.fontSecondary)}`],
      [L('look.spec.palette'), (Data.palette(current.parts.palette) || {}).name],
      [L('look.spec.style'), (Data.treatment(current.parts.treatment) || {}).name],
      [L('look.spec.position'), L('look.spec.positionValue', { pos: L('posTo.' + s.position), align: L('align.' + s.align).toLowerCase() })],
    ].map(([k, v]) => `<dt>${U.esc(k)}</dt><dd>${U.esc(v)}</dd>`).join('');
    dlg.showModal();
    await Render.ready(s);
    Render.draw(U.$('#tplA'), await Data.sceneImage('sunrise'), { heading: L('sample.claps'), body: L('sample.clapsBody') }, s);
    Render.draw(U.$('#tplB'), await Data.sceneImage('alarm'), { heading: L('sample.alarm'), body: L('sample.alarmBody') }, s);
  }));
  const close = () => dlg.close();
  U.$('#tplClose').addEventListener('click', close); U.$('#tplCancel').addEventListener('click', close);
  U.$('#tplUse').addEventListener('click', () => {
    const p = Store.project();
    const ds = newDesignSystem(p, current.id, p.info.creator ? L('look.ownName', { first: p.info.creator.split(' ')[0], name: current.name }) : current.name, 'all');
    Store.save(); dlg.close(); App.go('#/brand/edit/' + ds.id);
  });
}

function mountLookCards(root, p) {
  U.$$('.sw', root).forEach((s) => { s.style.background = s.dataset.c; });
  U.$$('[data-dup]', root).forEach((b) => b.addEventListener('click', () => { const d = p.designSystems.find((x) => x.id === b.dataset.dup); const c = U.clone(d); c.id = U.uid('ds'); c.name = L('look.copyName', { name: d.name }); c.updated = new Date().toISOString(); p.designSystems.push(c); Store.save(); U.toast(L('look.duplicated')); App.render(); }));
  U.$$('[data-def]', root).forEach((b) => b.addEventListener('click', () => { p.defaultDs = b.dataset.def; Store.save(); App.render(); }));
  U.$$('[data-del]', root).forEach((b) => b.addEventListener('click', () => {
    const d = p.designSystems.find((x) => x.id === b.dataset.del);
    const used = p.contents.filter((c) => c.dsId === d.id).length;
    if (!confirm(L('look.delConfirm', { name: d.name }) + (used ? ' ' + L('look.delUsed', { n: used }) : ''))) return;
    p.designSystems = p.designSystems.filter((x) => x.id !== d.id);
    if (p.defaultDs === d.id) p.defaultDs = (p.designSystems[0] || {}).id || null;
    p.contents.forEach((c) => { if (c.dsId === d.id) c.dsId = p.defaultDs; });
    Store.save(); App.render();
  }));
}

Views.brand = (parts) => {
  if (parts[0] === 'templates') return startersView();
  if (parts[0] === 'edit') return lookBuilder(parts[1]);
  if (parts[0] === 'new') {
    const p = Store.project();
    const ds = newDesignSystem(p, 'minimal-editorial', L('look.newName'), 'all');
    Store.save();
    return { redirect: '#/brand/edit/' + ds.id };
  }
  const p = Store.project();
  return {
    title: L('look.plural'), nav: 'brand',
    html: `<div class="page">
      <header class="page-head"><div><p class="eyebrow">${L('nav.brand')}</p><h1>${L('look.plural')}</h1><p class="muted">${L('look.lede')}</p></div>
        <a class="btn primary" href="#/brand/new">${L('look.build')}</a></header>
      <section aria-labelledby="yourH"><h2 id="yourH" class="h3">${L('look.yours')}</h2>
        ${p.designSystems.length ? `<div class="ds-grid">${p.designSystems.map((d) => lookCard(d, p)).join('')}</div>`
          : V.empty(L('look.emptyTitle'), L('look.emptyText'), `<a class="btn primary" href="#/brand/new">${L('look.build')}</a>`)}
      </section>
      <section aria-labelledby="startH" class="mt-l"><div class="row between"><h2 id="startH" class="h3">${L('look.starters')}</h2><a href="#/brand/templates" class="small">${L('look.seeAll', { n: Data.TEMPLATES.length })}</a></div>
        <p class="muted small">${L('look.startersHint')}</p>
        ${starterGrid(Data.TEMPLATES.slice(0, 5))}
      </section>
      ${starterDialog()}
    </div>`,
    mount(root) { V.drawCanvases(root); mountLookCards(root, p); mountStarters(root); },
  };
};

function startersView() {
  return {
    title: L('look.starters'), nav: 'brand',
    html: `<div class="page">
      <header class="page-head"><div><a href="#/brand" class="back">← ${L('look.plural')}</a><h1>${L('look.starters')}</h1><p class="muted">${L('look.startersLede')}</p></div><a class="btn" href="#/brand/new">${L('look.scratch')}</a></header>
      ${starterGrid(Data.TEMPLATES)}${starterDialog()}
    </div>`,
    mount(root) { V.drawCanvases(root); mountStarters(root); },
  };
}

/* Option lists shared by the Look builder and the editor: [value, label]. */
const posOpts = () => ['top', 'center', 'bottom'].map((v) => [v, L('pos.' + v)]);
const alignOpts = () => ['left', 'center', 'right'].map((v) => [v, L('align.' + v)]);
const textBgOpts = () => ['none', 'box', 'band', 'gradient'].map((v) => [v, L('textbg.' + v)]);
const hlOpts = () => ['none', 'marker', 'underline', 'color'].map((v) => [v, L('hl.' + v)]);

/* ---------------- Look builder ---------------- */
let dsDraft = null;
const builder = { tab: 'fonts', fontTarget: 'head', fontCat: 'All', fontQuery: '', locks: { fonts: false, colours: false, style: false }, photo: null };

function extractPalette(img) {
  const c = document.createElement('canvas'); c.width = 40; c.height = 50;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, 40, 50);
  const d = g.getImageData(0, 0, 40, 50).data;
  const buckets = {};
  for (let i = 0; i < d.length; i += 4) { const k = [d[i] >> 5, d[i + 1] >> 5, d[i + 2] >> 5].join(','); (buckets[k] = buckets[k] || { n: 0, r: 0, g: 0, b: 0 }); const b = buckets[k]; b.n++; b.r += d[i]; b.g += d[i + 1]; b.b += d[i + 2]; }
  const cols = Object.values(buckets).sort((a, b) => b.n - a.n).slice(0, 8).map((b) => [b.r / b.n, b.g / b.n, b.b / b.n]);
  const hex = (c2) => '#' + c2.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const sat = ([r, g2, b]) => (Math.max(r, g2, b) - Math.min(r, g2, b)) / (Math.max(r, g2, b) || 1);
  const lum = (c2) => Render.lumHex(hex(c2));
  const darkest = cols.slice().sort((a, b) => lum(a) - lum(b))[0];
  const vivid = cols.slice().sort((a, b) => sat(b) - sat(a));
  const mix = (c2, t, w) => c2.map((v, i) => v + (t[i] - v) * w);
  return { colorText: '#ffffff', colorSecondary: hex(mix(vivid[1] || darkest, [255, 255, 255], 0.85)), colorAccent: hex(vivid[0]), bgColor: hex(mix(darkest, [0, 0, 0], 0.35)), highlightColor: hex(mix(vivid[0], [255, 255, 255], 0.2)), highlightTextColor: hex(mix(darkest, [0, 0, 0], 0.5)) };
}

function lookBuilder(id) {
  const p = Store.project();
  const saved = p.designSystems.find((d) => d.id === id);
  if (!saved) return { redirect: '#/brand' };
  if (!dsDraft || dsDraft.id !== id) { dsDraft = U.clone(saved); dsDraft.parts = dsDraft.parts || {}; }
  const d = dsDraft, s = d.style;
  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const userPhotos = p.contents.flatMap((c) => c.media.filter((m) => m.kind !== 'video')).slice(0, 6);
  const photoChoices = [['scene:sunrise', L('lb.photo.bright')], ['scene:alarm', L('lb.photo.dark')], ['scene:pool', L('lb.photo.busy')], ['scene:towel', L('lb.photo.warm')], ...userPhotos.map((m, i) => ['media:' + m.id, L('lb.photo.yours', { i: i + 1 })])];
  if (!builder.photo || !photoChoices.some((x) => x[0] === builder.photo)) builder.photo = userPhotos[0] ? 'media:' + userPhotos[0].id : 'scene:pool';
  const fontsAvail = Data.availableFonts();
  const pairs = Data.PAIRINGS.filter((x) => Data.fontAvailable(Data.fontByValue(x.style.fontPrimary) || { bundled: true }));

  const range = (k, label, min, max, step = 1, unit = '') => `<div class="field range"><label for="r_${k}">${label} <output id="o_${k}">${s[k]}${unit}</output></label><input type="range" id="r_${k}" data-k="${k}" data-num="1" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></div>`;
  const seg = (k, label, opts) => `<fieldset class="seg"><legend>${label}</legend>${opts.map(([v, l]) => `<label><input type="radio" name="sg_${k}" data-k="${k}" value="${v}"${String(s[k]) === String(v) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>`;
  const check = (k, label) => `<label class="switch-row"><input type="checkbox" data-k="${k}"${(k === 'headStyle' ? s[k] === 'italic' : s[k]) ? ' checked' : ''}> <span>${label}</span></label>`;
  const color = (k, label) => `<div class="field color"><label for="c_${k}">${label}</label><input type="color" id="c_${k}" data-k="${k}" value="${s[k]}"><code>${s[k]}</code></div>`;

  const tabs = [['fonts', L('lb.tab.fonts')], ['colours', L('lb.tab.colours')], ['style', L('lb.tab.style')], ['layout', L('lb.tab.layout')], ['details', L('lb.tab.details')]];
  const targetKey = builder.fontTarget === 'head' ? 'fontPrimary' : 'fontSecondary';
  const q = builder.fontQuery.trim().toLowerCase();
  const fontList = fontsAvail.filter((f) => (builder.fontCat === 'All' || f.cat === builder.fontCat) && (!q || f.name.toLowerCase().includes(q)));
  let panel = '';
  if (builder.tab === 'fonts') {
    panel = `<h3 class="h4">${L('lb.pairings')}</h3><p class="muted small">${L('lb.pairingsHint')}</p>
      <div class="pair-grid">${pairs.map((x) => `<button type="button" class="pair${d.parts.pairing === x.id ? ' on' : ''}" data-pair="${x.id}" aria-pressed="${d.parts.pairing === x.id}"><span class="pair-head" data-ff="${U.esc(x.style.fontPrimary)}" data-fw="${x.style.headWeight}" data-fs="${x.style.headStyle}">${x.style.uppercase ? 'AA' : 'Aa'} ${U.esc(x.name)}</span><span class="pair-body" data-ff="${U.esc(x.style.fontSecondary)}">${U.esc(x.head)} + ${U.esc(x.body)}</span></button>`).join('')}</div>
      <h3 class="h4 mt-l">${L('lb.eachFont')}</h3>
      ${seg('__ft', L('lb.fontFor'), [['head', L('lb.fontHead')], ['body', L('lb.fontBody')]]).replace(/data-k="__ft"/g, 'data-ft').replace(/checked/g, '').replace(`value="${builder.fontTarget}"`, `value="${builder.fontTarget}" checked`)}
      <div class="font-filter"><label for="fq" class="sr-only">${L('lb.searchFonts')}</label><input id="fq" type="search" data-nomic placeholder="${U.esc(L('lb.searchN', { n: fontsAvail.length }))}" value="${U.esc(builder.fontQuery)}">
        <div class="chips">${['All', ...Data.FONT_CATS].map((c2) => `<button type="button" class="chip${builder.fontCat === c2 ? ' on' : ''}" data-cat="${c2}" aria-pressed="${builder.fontCat === c2}">${U.esc(c2 === 'All' ? L('common.all') : Data.fontCatLabel(c2))}</button>`).join('')}</div></div>
      <div class="font-list" role="radiogroup" aria-label="${U.esc(L(builder.fontTarget === 'head' ? 'lb.headFont' : 'lb.bodyFont'))}">${fontList.length ? fontList.map((f) => `<label class="font-opt${s[targetKey] === f.value ? ' on' : ''}"><input type="radio" name="fontpick" value="${U.esc(f.value)}"${s[targetKey] === f.value ? ' checked' : ''}><span class="font-sample" data-ff="${U.esc(f.value)}">${U.esc(f.name)}</span><span class="muted small">${U.esc(Data.fontCatLabel(f.cat))}${f.bundled ? '' : ' · Mac'}</span></label>`).join('') : `<p class="muted small">${L('lb.noFonts')}</p>`}</div>
      <p class="hint">${Data.FONTS.length - fontsAvail.length ? L('lb.hiddenFonts', { n: Data.FONTS.length - fontsAvail.length }) + ' ' : ''}${L('lb.macFonts')}</p>
      <div class="two">${U.field({ bind: 'style.headWeight', label: L('lb.headWeight'), type: 'select', options: [300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: w, label: String(w) })), value: s.headWeight })}${U.field({ bind: 'style.bodyWeight', label: L('lb.bodyWeight'), type: 'select', options: [300, 400, 500, 600, 700].map((w) => ({ value: w, label: String(w) })), value: s.bodyWeight })}</div>
      ${check('headStyle', L('lb.italicHook'))}${check('uppercase', L('lb.capsHook'))}
      ${range('headSize', L('lb.headSize'), 36, 160, 1, 'px')}${range('bodySize', L('lb.bodySize'), 20, 72, 1, 'px')}${range('letterSpacing', L('lb.letterSpacing'), -2, 12, 0.5, 'px')}${range('lineHeight', L('lb.lineHeight'), 0.85, 1.5, 0.01)}`;
  } else if (builder.tab === 'colours') {
    panel = `<h3 class="h4">${L('lb.palettes')}</h3>
      <div class="pal-grid">${Data.PALETTES.map((x) => `<button type="button" class="pal${d.parts.palette === x.id ? ' on' : ''}" data-pal="${x.id}" aria-pressed="${d.parts.palette === x.id}"><span class="pal-sw">${['bgColor', 'colorText', 'colorAccent', 'highlightColor'].map((k) => `<i data-c="${x.style[k]}"></i>`).join('')}</span><span class="small">${U.esc(x.name)}</span></button>`).join('')}</div>
      <div class="row gap wrap mt"><button type="button" class="btn small" id="fromPhoto">${L('lb.fromPhoto')}</button><button type="button" class="btn small ghost" id="swapCol">${L('lb.swap')}</button></div>
      <h3 class="h4 mt-l">${L('lb.fineTune')}</h3>
      <div class="colors">${color('colorText', L('lb.c.hook'))}${color('colorSecondary', L('lb.c.body'))}${color('colorAccent', L('lb.c.accent'))}${color('bgColor', L('lb.c.bg'))}${color('highlightColor', L('lb.c.highlight'))}${color('highlightTextColor', L('lb.c.onMarker'))}</div>
      <p class="hint mt">${L('lb.contrast')} <strong id="crOut"></strong></p>`;
  } else if (builder.tab === 'style') {
    panel = `<h3 class="h4">${L('lb.styles')}</h3><p class="muted small">${L('lb.stylesHint')}</p>
      <div class="tr-grid">${Data.TREATMENTS.map((x) => `<button type="button" class="tr${d.parts.treatment === x.id ? ' on' : ''}" data-tr="${x.id}" aria-pressed="${d.parts.treatment === x.id}"><canvas width="120" height="150" data-trprev="${x.id}" aria-hidden="true"></canvas><strong class="small">${U.esc(x.name)}</strong><span class="muted small">${U.esc(x.desc)}</span></button>`).join('')}</div>
      <h3 class="h4 mt-l">${L('lb.fineTune')}</h3>
      ${seg('textBg', L('lb.textBg'), textBgOpts())}
      ${range('bgOpacity', L('lb.bgOpacity'), 0, 1, 0.05)}${range('radius', L('lb.radius'), 0, 60, 1, 'px')}${range('padding', L('lb.padding'), 8, 80, 1, 'px')}
      ${seg('highlightStyle', L('lb.hlStyle'), hlOpts())}
      <p class="hint">${L('common.asteriskHint')}</p>
      ${range('shadow', L('lb.shadow'), 0, 1, 0.05)}${check('border', L('lb.border'))}${check('legibility', L('common.legibility'))}`;
  } else if (builder.tab === 'layout') {
    panel = `${seg('position', L('lb.position'), posOpts())}
      ${seg('align', L('common.alignment'), alignOpts())}
      ${range('margin', L('common.margins'), 32, 200, 1, 'px')}${range('gap', L('lb.gap'), 0, 80, 1, 'px')}
      ${range('headSize', L('lb.headSize'), 36, 160, 1, 'px')}${range('bodySize', L('lb.bodySize'), 20, 72, 1, 'px')}`;
  } else {
    const catVal = LOOK_CATEGORIES[LEGACY_LOOK_CATEGORIES.indexOf(d.category)] || d.category;
    panel = `${U.field({ bind: 'name', label: L('lb.name'), value: d.name })}
      ${U.field({ bind: 'category', label: L('lb.usedFor'), type: 'select', options: LOOK_CATEGORIES.map((v) => ({ value: v, label: L('lookcat.' + v) })), value: catVal })}
      <p class="muted small">${L('lb.detailsHint')}</p>`;
  }

  const comboPhoto = builder.photo;
  const pals = Data.PALETTES.filter((x) => x.id !== d.parts.palette).slice(0, 6);
  const prs = pairs.filter((x) => x.id !== d.parts.pairing).slice(0, 6);
  return {
    title: d.name, nav: 'brand',
    html: `<div class="page wide">
      <header class="page-head"><div><a href="#/brand" class="back">← ${L('look.plural')}</a><h1>${U.esc(d.name)}</h1><p class="muted" aria-live="polite" id="dsState">${dirty ? L('common.unsaved') : L('common.savedAgo', { ago: U.fmtRelative(saved.updated) })}</p></div>
        <div class="row gap wrap"><button class="btn ghost" id="shuffle" title="${U.esc(L('lb.shuffleTitle'))}">${L('lb.shuffle')}</button><button class="btn ghost" id="dsRevert"${dirty ? '' : ' disabled'}>${L('lb.discard')}</button><button class="btn primary" id="dsSave"${dirty ? '' : ' disabled'}>${L('lb.save')}</button></div></header>
      <div class="ds-editor">
        <form class="ds-form" id="dsForm" novalidate>
          <div class="tabs builder-tabs" role="tablist" aria-label="${U.esc(L('lb.title'))}">${tabs.map(([k, l]) => `<button type="button" role="tab" id="bt_${k}" class="tab${builder.tab === k ? ' on' : ''}" aria-selected="${builder.tab === k}" aria-controls="bpanel" data-tab="${k}" tabindex="${builder.tab === k ? 0 : -1}">${l}</button>`).join('')}</div>
          <div id="bpanel" role="tabpanel" aria-labelledby="bt_${builder.tab}">${panel}</div>
        </form>
        <div class="ds-pv-head row between wrap gap"><p class="eyebrow">${L('lb.live')}</p>
          <div class="locks small" role="group" aria-label="${U.esc(L('lb.locksLabel'))}">${L('lb.keeps')} ${[['fonts', L('lb.lock.fonts')], ['colours', L('lb.lock.colours')], ['style', L('lb.lock.style')]].map(([k, l]) => `<label><input type="checkbox" data-lock="${k}"${builder.locks[k] ? ' checked' : ''}> ${l}</label>`).join('')}</div></div>
        <section class="ds-stage" aria-label="${U.esc(L('lb.live'))}">
          <div class="three-previews"><canvas id="pvMain" width="432" height="540"></canvas><div class="pv-side"><canvas id="pvA" width="216" height="270"></canvas><canvas id="pvB" width="216" height="270"></canvas></div></div>
        </section>
        <aside class="ds-preview" aria-label="${U.esc(L('lb.pvOptions'))}">
          <div class="photo-chips" role="radiogroup" aria-label="${U.esc(L('lb.pvPhoto'))}">${photoChoices.map(([v, l]) => `<label class="chip${builder.photo === v ? ' on' : ''}"><input type="radio" name="pvphoto" value="${v}"${builder.photo === v ? ' checked' : ''}>${U.esc(l)}</label>`).join('')}</div>
          <label for="pvText" class="small">${L('lb.pvText')}</label>
          <input id="pvText" value="${U.esc(sampleHead())}">
          <p class="muted small" id="pvNotes"></p>
          <section class="combos" aria-labelledby="cbH"><h2 id="cbH" class="h4">${L('lb.combos')}</h2>
            <p class="muted small">${L('lb.combosPal')}</p>
            <div class="combo-row">${pals.map((x) => `<button type="button" class="combo" data-pal="${x.id}" aria-label="${U.esc(L('lb.usePalette', { name: x.name }))}"><canvas width="108" height="135" data-combo='${JSON.stringify({ palette: x.id })}' aria-hidden="true"></canvas><span class="small">${U.esc(x.name)}</span></button>`).join('')}</div>
            <p class="muted small mt">${L('lb.combosFonts')}</p>
            <div class="combo-row">${prs.map((x) => `<button type="button" class="combo" data-pair="${x.id}" aria-label="${U.esc(L('lb.useFonts', { name: x.name }))}"><canvas width="108" height="135" data-combo='${JSON.stringify({ pairing: x.id })}' aria-hidden="true"></canvas><span class="small">${U.esc(x.name)}</span></button>`).join('')}</div>
          </section>
        </aside>
      </div>
    </div>`,
    async mount(root) {
      V.trackStage(U.$('.ds-stage', root), U.$('.ds-editor', root));
      U.$$('[data-ff]', root).forEach((e) => { e.style.fontFamily = e.dataset.ff; if (e.dataset.fw) e.style.fontWeight = e.dataset.fw; if (e.dataset.fs) e.style.fontStyle = e.dataset.fs; });
      U.$$('[data-c]', root).forEach((e) => { e.style.background = e.dataset.c; });
      const photoImg = async (v) => (v.startsWith('scene:') ? Data.sceneImage(v.slice(6)) : Media.image(v.slice(6)));
      const main = await photoImg(builder.photo), imgA = await Data.sceneImage('sunrise'), imgB = await Data.sceneImage('alarm');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pm = U.$('#pvMain', root); pm.width = 432 * dpr; pm.height = 540 * dpr;
      const markDirty = () => {
        const dn = JSON.stringify(d) !== JSON.stringify(saved);
        U.$('#dsSave', root).disabled = !dn; U.$('#dsRevert', root).disabled = !dn;
        U.$('#dsState', root).textContent = L(dn ? 'common.unsaved' : 'common.saved');
      };
      const redraw = () => {
        const t = U.$('#pvText', root).value;
        const r = Render.draw(pm, main, { heading: t, body: sampleBody() }, d.style);
        Render.draw(U.$('#pvA', root), imgA, { heading: t }, d.style);
        Render.draw(U.$('#pvB', root), imgB, { heading: t }, d.style);
        U.$('#pvNotes', root).textContent = r.notes.join(' ');
        const cr = U.$('#crOut', root);
        if (cr) { const ratio = Render.contrast(Render.lumHex(d.style.colorText), Render.lumHex(d.style.bgColor)); cr.textContent = I18n.num(ratio, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ':1 — ' + L(ratio >= 4.5 ? 'lb.crGood' : ratio >= 3 ? 'lb.crLarge' : 'lb.crLow'); }
      };
      const drawMinis = () => {
        U.$$('[data-trprev]', root).forEach((cv) => Render.draw(cv, main, { heading: L('sample.short') }, Object.assign({}, d.style, Data.treatment(cv.dataset.trprev).style, { bgColor: d.style.bgColor })));
        U.$$('[data-combo]', root).forEach((cv) => { const o = JSON.parse(cv.dataset.combo); const st = Object.assign({}, d.style, o.palette ? Data.palette(o.palette).style : Data.pairing(o.pairing).style); Render.draw(cv, main, { heading: L('sample.short') }, st); });
      };
      await Render.ready(d.style);
      redraw(); drawMinis();
      const changed = (structural) => { markDirty(); requestAnimationFrame(redraw); if (structural) App.render(); };
      U.$('#pvText', root).addEventListener('input', redraw);

      const applyPart = (kind, id2) => {
        const src = kind === 'pairing' ? Data.pairing(id2) : kind === 'palette' ? Data.palette(id2) : Data.treatment(id2);
        Object.assign(d.style, U.clone(src.style));
        d.parts[kind] = id2;
        changed(true);
      };
      U.$$('[data-pair]', root).forEach((b) => b.addEventListener('click', () => applyPart('pairing', b.dataset.pair)));
      U.$$('[data-pal]', root).forEach((b) => b.addEventListener('click', () => applyPart('palette', b.dataset.pal)));
      U.$$('[data-tr]', root).forEach((b) => b.addEventListener('click', () => applyPart('treatment', b.dataset.tr)));
      U.$$('[data-tab]', root).forEach((b) => b.addEventListener('click', () => { builder.tab = b.dataset.tab; App.render(); U.$('#bt_' + builder.tab).focus(); }));
      U.$('.builder-tabs', root).addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        const i = tabs.findIndex((x) => x[0] === builder.tab);
        builder.tab = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length][0]; App.render(); U.$('#bt_' + builder.tab).focus();
      });
      U.$$('[data-ft]', root).forEach((r) => r.addEventListener('change', () => { builder.fontTarget = r.value; App.render(); }));
      U.$$('[data-cat]', root).forEach((b) => b.addEventListener('click', () => { builder.fontCat = b.dataset.cat; App.render(); }));
      const fq = U.$('#fq', root);
      if (fq) fq.addEventListener('input', U.debounce(() => { builder.fontQuery = fq.value; App.render(); const n = U.$('#fq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 200));
      U.$$('input[name=fontpick]', root).forEach((r) => r.addEventListener('change', () => { d.style[targetKey] = r.value; d.parts.pairing = null; changed(true); }));
      U.$$('input[name=pvphoto]', root).forEach((r) => r.addEventListener('change', () => { builder.photo = r.value; App.render(); }));
      U.$$('[data-lock]', root).forEach((c) => c.addEventListener('change', () => { builder.locks[c.dataset.lock] = c.checked; }));

      U.$$('[data-k]', root).forEach((el) => {
        const k = el.dataset.k;
        const ev = el.type === 'range' || el.type === 'color' ? 'input' : 'change';
        el.addEventListener(ev, () => {
          if (el.type === 'radio' && !el.checked) return;
          let v = el.type === 'checkbox' ? el.checked : el.value;
          if (el.dataset.num) v = Number(v);
          if (k === 'headStyle') v = el.checked ? 'italic' : 'normal';
          d.style[k] = v;
          if (['textBg', 'highlightStyle', 'border', 'shadow', 'radius', 'padding', 'bgOpacity'].includes(k)) d.parts.treatment = null;
          if (el.type === 'color') { el.nextElementSibling.textContent = v; d.parts.palette = null; }
          const o = U.$('#o_' + k, root); if (o) o.textContent = v + (el.dataset.unit || '');
          changed(false);
        });
        if (el.type === 'range' || el.type === 'color') el.addEventListener('change', drawMinis);
      });
      U.bindForm(U.$('#bpanel', root), d, (el) => { if (/Weight/.test(el.dataset.bind)) U.setPath(d, el.dataset.bind, Number(el.value)); if (el.dataset.bind.startsWith('style.')) d.parts.pairing = null; changed(false); drawMinis(); });

      const fp = U.$('#fromPhoto', root);
      if (fp) fp.addEventListener('click', () => { if (!main) return; Object.assign(d.style, extractPalette(main)); d.parts.palette = null; changed(true); U.toast(L('lb.fromPhotoDone')); });
      const sw = U.$('#swapCol', root);
      if (sw) sw.addEventListener('click', () => { const t = d.style.colorText; d.style.colorText = d.style.bgColor; d.style.bgColor = t; if (d.style.textBg === 'none') d.style.textBg = 'box'; d.parts.palette = null; changed(true); });

      U.$('#shuffle', root).addEventListener('click', () => {
        const pick = (arr, cur) => { const o = arr.filter((x) => x.id !== cur); return o[Math.floor(Math.random() * o.length)]; };
        const layout = { position: d.style.position, align: d.style.align, margin: d.style.margin, gap: d.style.gap, legibility: d.style.legibility };
        if (!builder.locks.fonts) { const x = pick(pairs, d.parts.pairing); Object.assign(d.style, U.clone(x.style)); d.parts.pairing = x.id; }
        if (!builder.locks.colours) { const x = pick(Data.PALETTES, d.parts.palette); Object.assign(d.style, U.clone(x.style)); d.parts.palette = x.id; }
        if (!builder.locks.style) { const x = pick(Data.TREATMENTS, d.parts.treatment); Object.assign(d.style, U.clone(x.style)); d.parts.treatment = x.id; }
        Object.assign(d.style, layout);
        changed(true);
      });
      U.$('#dsSave', root).addEventListener('click', () => {
        if (!String(d.name || '').trim()) { builder.tab = 'details'; App.render(); U.fieldError('name', L('lb.nameErr')).focus(); return; }
        d.updated = new Date().toISOString();
        Object.assign(saved, U.clone(d)); Store.save(); U.toast(L('lb.saved')); App.render();
      });
      U.$('#dsRevert', root).addEventListener('click', () => { dsDraft = U.clone(saved); App.render(); });
    },
  };
}
