/* Content Studio: list, new content (format + media), story, angles, generated content, editor, preview, export. */
'use strict';

const MAX_FILE = 25 * 1024 * 1024;
const touch = (c) => { c.updated = new Date().toISOString(); Store.save(); };
/* Older saved posts have no `untitled` flag; they were untitled when the title was the English placeholder. */
const isUntitled = (c) => c.untitled === true || (c.untitled == null && c.title === 'Untitled content');

Views.studio = () => {
  const p = Store.project();
  const list = p.contents.slice().sort((a, b) => b.updated.localeCompare(a.updated));
  return {
    title: L('nav.studio'),
    html: `<div class="page">
      <header class="page-head"><div><h1>${L('nav.studio')}</h1><p class="muted">${L('studio.lede')}</p></div><a class="btn primary large" href="#/new">${L('common.createContent')}</a></header>
      ${list.length ? `<div class="content-grid">${list.map((c) => `<article class="card content-card">
          <a href="${resumeHref(c)}" class="thumb-link" aria-label="${U.esc(L('studio.openNamed', { title: c.title }))}"><canvas width="216" height="270" data-draw='${JSON.stringify({ content: c.id, slide: 0 })}' aria-hidden="true"></canvas></a>
          <h2 class="h4"><a href="${resumeHref(c)}">${U.esc(c.title)}</a></h2>
          <p class="muted small">${U.esc(Data.format(c.format).label)} · ${L('studio.media', { n: c.media.length })} · <span class="badge ${c.status === 'exported' ? 'ok' : c.generated ? 'info' : ''}">${statusLabel(c)}</span></p>
          <p class="muted small">${L('studio.edited', { ago: U.fmtRelative(c.updated) })}</p>
          <div class="row gap"><a class="btn small" href="${resumeHref(c)}">${L('common.continue')}</a><button class="btn small ghost danger" data-del="${c.id}">${L('common.delete')}</button></div>
        </article>`).join('')}</div>`
        : V.empty(L('studio.emptyTitle'), L('studio.emptyText'), `<a class="btn primary" href="#/new">${L('common.createContent')}</a>`)}
    </div>`,
    mount(root) {
      V.drawCanvases(root);
      U.$$('[data-del]', root).forEach((b) => b.addEventListener('click', () => {
        const c = p.contents.find((x) => x.id === b.dataset.del);
        if (!confirm(L('studio.delConfirm', { title: c.title }))) return;
        c.media.forEach((m) => Media.del(m.id));
        p.contents = p.contents.filter((x) => x.id !== c.id); Store.save(); App.render();
      }));
    },
  };
};

/* ---------- New content: format + media ---------- */
let newDraft = null;
Views.new = (parts) => {
  const p = Store.project();
  const existing = parts[0] ? p.contents.find((c) => c.id === parts[0]) : null;
  if (parts[0] && !existing) return { redirect: '#/new' };
  if (existing) newDraft = existing;
  else if (!newDraft || p.contents.includes(newDraft) || newDraft.projectId !== p.id) newDraft = { id: U.uid('cnt'), projectId: p.id, title: L('content.untitled'), untitled: true, format: 'ig-carousel', media: [], errors: [], created: new Date().toISOString(), updated: new Date().toISOString(), status: 'draft', dsId: p.defaultDs };
  const c = newDraft;
  const errs = c.errors || [];
  return {
    title: L('new.title'), nav: 'studio',
    html: `<div class="page">
      ${existing ? V.steps(c, 'media') : ''}
      <header class="page-head"><div><h1>${L(existing ? 'new.h1Existing' : 'common.createContent')}</h1><p class="muted">${L('new.lede')}</p></div></header>
      <section aria-labelledby="fmtH"><h2 id="fmtH" class="h3">${L('new.format')}</h2>
        <div class="format-grid" role="radiogroup" aria-labelledby="fmtH">${Data.FORMATS.map((f) => `<label class="format${c.format === f.id ? ' on' : ''}"><input type="radio" name="fmt" value="${f.id}"${c.format === f.id ? ' checked' : ''}><span class="fmt-shape ${f.h > 1500 ? 'tall' : ''}" aria-hidden="true"></span><strong>${U.esc(f.label)}</strong><span class="muted small">${U.esc(f.desc)}</span>${f.video ? `<span class="tag">${L('new.phase3')}</span>` : ''}</label>`).join('')}</div>
      </section>
      <section aria-labelledby="medH" class="mt-l"><div class="row between"><h2 id="medH" class="h3">${L('new.media')}</h2><button class="btn small ghost" id="sample">${L('new.sample')}</button></div>
        <label class="dropzone" id="drop" for="file">
          <input type="file" id="file" accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime" multiple class="sr-only">
          <span class="dz-ico" aria-hidden="true"></span><strong>${L('new.drop')}</strong><span class="muted small">${L('new.dropHint')}</span>
        </label>
        ${errs.length ? `<div class="callout error" role="alert"><strong>${L('new.notAdded')}</strong><ul>${errs.map((e) => `<li>${U.esc(e)}</li>`).join('')}</ul><button class="btn small ghost" id="clrErr">${L('common.dismiss')}</button></div>` : ''}
        ${c.media.length ? `<p class="muted small mt">${L('new.items', { n: c.media.length })} · ${L('new.reorder')}</p>
          <ol class="media-list" id="mediaList">${c.media.map((m, i) => `<li draggable="true" data-i="${i}" class="media-item">
            ${m.kind === 'video' ? `<div class="vid-thumb">${L('new.video')}</div>` : `<canvas width="120" height="150" data-draw='${JSON.stringify({ media: m.id })}' aria-hidden="true"></canvas>`}
            <span class="small ellipsis" title="${U.esc(m.name)}">${i + 1}. ${U.esc(m.name)}</span>
            <span class="row gap-s"><button class="icon-btn" data-up="${i}" aria-label="${U.esc(L('new.earlier', { name: m.name }))}"${i === 0 ? ' disabled' : ''}>←</button><button class="icon-btn" data-down="${i}" aria-label="${U.esc(L('new.later', { name: m.name }))}"${i === c.media.length - 1 ? ' disabled' : ''}>→</button><button class="icon-btn" data-rm="${i}" aria-label="${U.esc(L('new.remove', { name: m.name }))}">✕</button></span>
          </li>`).join('')}</ol>` : ''}
      </section>
      <div class="row end gap form-actions"><a class="btn ghost" href="#/studio">${L('common.cancel')}</a><button class="btn primary" id="next"${c.media.length ? '' : ' disabled'}>${L('new.toStory')}</button></div>
    </div>`,
    mount(root) {
      V.drawCanvases(root);
      U.$$('input[name=fmt]', root).forEach((r) => r.addEventListener('change', () => { c.format = r.value; if (existing) touch(c); App.render(); }));
      const add = async (files) => {
        c.errors = [];
        for (const f of files) {
          const isImg = /^image\/(jpeg|png|webp|heic|heif)$/.test(f.type), isVid = /^video\//.test(f.type);
          if (!isImg && !isVid) { c.errors.push(L('new.err.type', { name: f.name })); continue; }
          if (f.size > MAX_FILE) { c.errors.push(L('new.err.size', { name: f.name, mb: I18n.num(Math.round(f.size / 1048576)) })); continue; }
          if (c.media.length >= 10) { c.errors.push(L('new.err.max', { name: f.name })); continue; }
          const id = U.uid('med');
          await Media.put(id, f);
          c.media.push({ id, name: f.name, kind: isVid ? 'video' : 'image', size: f.size, type: f.type });
        }
        if (existing) touch(c);
        App.render();
      };
      U.$('#file', root).addEventListener('change', (e) => add(Array.from(e.target.files)));
      const dz = U.$('#drop', root);
      ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); dz.classList.add('over'); } }));
      ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove('over')));
      dz.addEventListener('drop', (e) => { e.preventDefault(); add(Array.from(e.dataTransfer.files)); });
      U.$('#sample', root).addEventListener('click', async () => {
        const files = [];
        for (const [kind, name] of Data.SAMPLE_SET) { const b = await Data.sceneBlob(kind); files.push(new File([b], name, { type: 'image/jpeg' })); }
        add(files);
      });
      const ce = U.$('#clrErr', root); if (ce) ce.addEventListener('click', () => { c.errors = []; App.render(); });
      const move = (i, j) => { const [m] = c.media.splice(i, 1); c.media.splice(j, 0, m); if (c.generated) c.mediaChanged = true; if (existing) touch(c); App.render(); };
      U.$$('[data-up]', root).forEach((b) => b.addEventListener('click', () => move(+b.dataset.up, +b.dataset.up - 1)));
      U.$$('[data-down]', root).forEach((b) => b.addEventListener('click', () => move(+b.dataset.down, +b.dataset.down + 1)));
      U.$$('[data-rm]', root).forEach((b) => b.addEventListener('click', () => { const [m] = c.media.splice(+b.dataset.rm, 1); Media.del(m.id); if (c.generated) c.mediaChanged = true; if (existing) touch(c); App.render(); }));
      let dragI = null;
      U.$$('.media-item', root).forEach((li) => {
        li.addEventListener('dragstart', () => { dragI = +li.dataset.i; li.classList.add('dragging'); });
        li.addEventListener('dragend', () => li.classList.remove('dragging'));
        li.addEventListener('dragover', (e) => { if (dragI != null) e.preventDefault(); });
        li.addEventListener('drop', (e) => { e.preventDefault(); if (dragI != null && dragI !== +li.dataset.i) move(dragI, +li.dataset.i); dragI = null; });
      });
      U.$('#next', root).addEventListener('click', () => {
        if (!p.contents.includes(c)) { delete c.projectId; c.story = {}; p.contents.push(c); }
        delete c.errors; touch(c); newDraft = null;
        App.go(`#/c/${c.id}/story`);
      });
    },
  };
};

/* ---------- Content steps ---------- */
Views.c = (parts) => {
  const p = Store.project();
  const c = p.contents.find((x) => x.id === parts[0]);
  if (!c) return { redirect: '#/studio' };
  const step = parts[1] || 'story';
  const fn = { story: storyView, angles: anglesView, generate: generateView, editor: editorView, preview: previewView, export: exportView }[step];
  if (!fn) return { redirect: `#/c/${c.id}/story` };
  const v = fn(p, c, parts.slice(2));
  v.nav = 'studio';
  return v;
};

function contextPanel(p, c) {
  const last = p.strategy.versions[p.strategy.versions.length - 1];
  const ds = V.dsFor(p, c);
  const recent = p.contents.filter((x) => x.id !== c.id && x.generated).slice(-3);
  return `<aside class="context card" aria-labelledby="ctxH"><h2 id="ctxH" class="h4">${L('ctx.title')}</h2><ul class="ctx">
    <li><span>${L('ctx.strategy')}</span>${last ? LH('ctx.approved', { v: last.v, date: U.fmtDate(last.date) }) : `<a href="#/strategy">${L('ctx.notApproved')}</a>`}</li>
    <li><span>${L('ctx.voice')}</span>${U.esc((p.profile.style || p.profile.personality || L('ctx.notDescribed')).slice(0, 80))}</li>
    <li><span>${L('ctx.audience')}</span>${U.esc((p.audience.ideal || L('ctx.notDescribed')).slice(0, 80))}</li>
    <li><span>${L('ctx.look')}</span>${U.esc(ds.name)}</li>
    <li><span>${L('ctx.photos')}</span>${L('ctx.analysed', { n: c.media.filter((m) => m.kind !== 'video').length })}</li>
    <li><span>${L('ctx.avoid')}</span>${recent.length ? recent.map((x) => U.esc(x.title)).join(' · ') : L('ctx.noEarlier')}</li>
    <li><span>${L('ctx.language')}</span>${U.esc(I18n.name)}</li>
  </ul></aside>`;
}

function storyView(p, c) {
  const s = c.story || (c.story = {});
  const f = (bind, label, ph, rows = 2) => U.field({ bind, label, type: 'textarea', rows, optional: true, value: s[bind.split('.')[1]], placeholder: ph });
  return {
    title: L('step.story'),
    html: `<div class="page">${V.steps(c, 'story')}
      <div class="with-aside"><form id="storyForm" novalidate>
        <h1>${L('story.h1')}</h1>
        <p class="lede">${L('story.lede')}</p>
        ${U.field({ bind: 'story.story', label: L('story.f.story'), type: 'textarea', rows: 7, wide: true, value: s.story, placeholder: L('story.ph.story') })}
        <button type="button" class="btn small ghost" id="sampleStory">${L('story.sample')}</button>
        <details class="more mt" ${s.happened || s.emotion || s.message ? 'open' : ''}><summary>${L('story.more')}</summary><div class="form-grid">
          ${['happened', 'emotion', 'message', 'reaction', 'particular', 'instructions'].map((k) => f('story.' + k, L('story.f.' + k), I18n.opt('story.ph.' + k))).join('')}
        </div></details>
        ${U.field({ bind: 'title', label: L('story.f.title'), value: c.title, placeholder: L('story.ph.title') })}
        <div class="row between form-actions"><a class="btn ghost" href="#/new/${c.id}">${L('story.backMedia')}</a><button class="btn primary" type="submit">${L('story.seeAngles')}</button></div>
      </form>${contextPanel(p, c)}</div></div>`,
    mount(root) {
      const form = U.$('#storyForm', root);
      /* "Untitled" is tracked with a flag, not by comparing the title text, so it works in every language. */
      U.bindForm(form, c, (el) => { if (el.dataset.bind === 'title') c.untitled = false; c.storyChanged = true; touch(c); });
      U.$('#sampleStory', root).addEventListener('click', () => { Object.assign(s, U.clone(Data.SAMPLE_STORY)); if (isUntitled(c)) { c.title = L('demo.storyTitle'); c.untitled = false; } c.storyChanged = true; touch(c); App.render(); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!String(s.story || '').trim()) { U.fieldError('story.story', L('story.err')).focus(); return; }
        if (isUntitled(c)) { c.title = s.story.replace(/^(these|this) (pictures?|photos?) (were|was) taken\s*/i, '').replace(/^(pozele|fotografiile|poza) (sunt|au fost făcute|e)\s*/i, '').split(/[.!?]/)[0].slice(0, 48); c.untitled = false; }
        if (c.storyChanged) { c.angles = null; c.storyChanged = false; }
        touch(c); App.go(`#/c/${c.id}/angles`);
      });
    },
  };
}

function anglesView(p, c) {
  const key = 'angles:' + c.id;
  const job = Jobs.get(key);
  const gen = () => Jobs.run(key, () => AI.angles(p, c), (a) => { c.angles = a; touch(c); });
  if (!c.story || !c.story.story) return { redirect: `#/c/${c.id}/story` };
  if (!c.angles && !job) setTimeout(gen, 0);
  const head = `${V.steps(c, 'angles')}<header class="page-head"><div><h1>${L('angles.h1')}</h1><p class="muted">${L('angles.lede')}</p></div>${c.angles ? `<button class="btn ghost" id="regen">${L('angles.new')}</button>` : ''}</header>`;
  if (!c.angles || (job && job.status === 'loading')) {
    return { title: L('angles.title'), html: `<div class="page">${head}${job && job.status === 'error' ? V.error(job.error, 'angles') : V.loading(L('angles.loading'))}${job && job.status === 'error' ? '' : '<div class="angle-grid">' + '<div class="sk card-sk"></div>'.repeat(4) + '</div>'}</div>`, mount(root) { U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen)); } };
  }
  const sel = c.angle ? c.angle.id : null;
  return {
    title: L('angles.title'),
    html: `<div class="page">${head}
      ${job && job.status === 'error' ? V.error(job.error, 'angles') : ''}
      <form id="angleForm"><fieldset class="angle-grid"><legend class="sr-only">${L('angles.title')}</legend>${c.angles.map((a) => `<label class="angle${a.weak ? ' weak' : ''}${sel === a.id ? ' on' : ''}">
          ${a.weak ? '' : `<input type="radio" name="angle" value="${a.id}"${sel === a.id ? ' checked' : ''}>`}
          <span class="row between"><strong>${U.esc(a.name)}</strong><span class="tag obj-${a.objective}">${L('obj.' + a.objective)}</span></span>
          <span class="angle-line">${U.esc(a.line)}</span>
          <span class="muted small">${U.esc(L('approach.' + a.approach))} · ${U.esc(a.why)}</span>
          ${a.repeat ? `<span class="note warn small">${U.esc(a.repeat)}</span>` : ''}
          ${a.weak && a.better ? `<span class="note small"><strong>${L('angles.stronger')}</strong> ${U.esc(a.betterWhy)} <button type="button" class="link-btn" data-pick="${a.better}">${L('angles.useInstead')}</button></span>` : ''}
          ${a.weak && !a.better ? `<a class="link-btn small" href="#/c/${c.id}/story">${L('angles.addDetail')}</a>` : ''}
        </label>`).join('')}</fieldset>
        <div class="card ds-pick"><label for="dsSel"><strong>${L('angles.look')}</strong></label>
          ${p.designSystems.length ? `<select id="dsSel">${p.designSystems.map((d) => `<option value="${d.id}"${V.dsFor(p, c).id === d.id ? ' selected' : ''}>${U.esc(d.name)} — ${U.esc(lookCatLabel(d.category))}</option>`).join('')}</select>` : `<p class="muted small">${LH('angles.noLook', { link: I18n.raw(`<a href="#/brand">${U.esc(L('angles.createOne'))}</a>`) })}</p>`}
        </div>
        <p class="field-error" id="angleErr" hidden>${L('angles.pickFirst')}</p>
        <div class="row between form-actions"><a class="btn ghost" href="#/c/${c.id}/story">${L('angles.backStory')}</a><button class="btn primary" type="submit">${L('angles.generate')}</button></div>
      </form></div>`,
    mount(root) {
      U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen));
      const rg = U.$('#regen', root); if (rg) rg.addEventListener('click', gen);
      const ds = U.$('#dsSel', root); if (ds) ds.addEventListener('change', () => { c.dsId = ds.value; touch(c); });
      U.$$('input[name=angle]', root).forEach((r) => r.addEventListener('change', () => { U.$$('.angle', root).forEach((l) => l.classList.toggle('on', l.contains(r) && r.checked)); }));
      U.$$('[data-pick]', root).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); const r = U.$(`input[name=angle][value="${b.dataset.pick}"]`, root); if (r) { r.checked = true; r.dispatchEvent(new Event('change')); r.focus(); } }));
      U.$('#angleForm', root).addEventListener('submit', (e) => {
        e.preventDefault();
        const r = U.$('input[name=angle]:checked', root);
        if (!r) { const er = U.$('#angleErr', root); er.hidden = false; return; }
        const a = c.angles.find((x) => x.id === r.value);
        if (ds) c.dsId = ds.value; else c.dsId = c.dsId || p.defaultDs;
        if (!c.angle || c.angle.id !== a.id || !c.generated || c.mediaChanged) { if (c.generated && !confirm(L('angles.replaceConfirm'))) return; c.generated = null; }
        c.angle = a; touch(c); App.go(`#/c/${c.id}/generate`);
      });
    },
  };
}

function generateView(p, c) {
  if (!c.angle) return { redirect: `#/c/${c.id}/angles` };
  const key = 'gen:' + c.id;
  const job = Jobs.get(key);
  const gen = () => Jobs.run(key, async () => {
    const info = {};
    for (const m of c.media) { if (m.kind === 'video') continue; info[m.id] = Render.analyze(await Media.image(m.id)); }
    return AI.content(p, c, c.angle, info);
  }, (g) => {
      const ds = V.dsFor(p, c).style;
      g.slides.forEach((s) => { if (s.autoCalm && s.autoCalm !== ds.position && s.zoneStd && s.zoneStd[ds.position] - s.zoneStd[s.autoCalm] > 0.06) { s.style.position = s.autoCalm; s.notes.push(L('gen.moved', { pos: L('posTo.' + s.autoCalm) })); s.movedNote = true; } });
      c.generated = g; c.mediaChanged = false; c.status = 'ready'; touch(c);
  });
  if (!c.generated && !job) setTimeout(gen, 0);
  const head = `${V.steps(c, 'generate')}<header class="page-head"><div><h1>${L('gen.h1')}</h1><p class="muted">${LH('gen.angle', { name: I18n.raw(`<strong>${U.esc(c.angle.name)}</strong>`) })}</p></div>${c.generated ? `<div class="row gap"><button class="btn ghost" id="regen">${L('gen.regenAll')}</button><a class="btn primary" href="#/c/${c.id}/editor">${L('gen.openEditor')}</a></div>` : ''}</header>`;
  if (!c.generated || (job && job.status === 'loading')) {
    return { title: L('gen.generating'), html: `<div class="page">${head}${job && job.status === 'error' ? V.error(job.error, 'gen') : V.loading(L('gen.loading'))}</div>`, mount(root) { U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen)); } };
  }
  const g = c.generated;
  const imgs = c.media.filter((m) => m.kind !== 'video');
  return {
    title: L('step.content'),
    html: `<div class="page">${head}
      ${c.mediaChanged ? `<div class="callout warn">${L('gen.mediaChanged')} <button class="btn small" id="regen2">${L('gen.regenSlides')}</button></div>` : ''}
      ${g.lang && g.lang !== I18n.lang ? `<div class="callout">${L('gen.otherLang', { lang: (I18n.langs.find((x) => x.code === g.lang) || { name: g.lang }).name })}</div>` : ''}
      <div class="gen-layout">
        <section class="card" aria-labelledby="hkH"><h2 id="hkH" class="h3">${L('gen.hooks')} <span class="muted small">${L('gen.hooksHint')}</span></h2>
          <ol class="hooks">${g.hooks.map((h, i) => `<li class="${g.hookIdx === i ? 'on' : ''}"><input type="radio" name="hook" id="hk${i}" value="${i}"${g.hookIdx === i ? ' checked' : ''} aria-label="${U.esc(L('gen.useHook', { i: i + 1 }))}"><div><textarea class="inline-edit" rows="1" data-hook="${i}" aria-label="${U.esc(L('gen.hookText', { i: i + 1 }))}">${U.esc(h.text)}</textarea><span class="muted small">${U.esc(I18n.opt('hooktype.' + h.type) || I18n.opt('approach.' + h.type) || U.cap(h.type))} · ${U.esc(h.why)}</span></div></li>`).join('')}</ol>
        </section>
        <section class="card" aria-labelledby="slH"><h2 id="slH" class="h3">${L('gen.slides')} <span class="muted small">${L('gen.slidesHint', { n: g.slides.length })}</span></h2>
          <ol class="slides-edit">${g.slides.map((s, i) => `<li><canvas width="96" height="120" data-draw='${JSON.stringify({ content: c.id, slide: i })}' aria-hidden="true"></canvas><div class="grow">
            <p class="eyebrow">${L('common.slideN', { i: i + 1 })} · ${AI.ROLE_LABEL[s.role]}</p>
            <label class="sr-only" for="sh${i}">${L('gen.slideHeading', { i: i + 1 })}</label><textarea id="sh${i}" rows="2" data-sh="${i}">${U.esc(s.heading)}</textarea>
            <label class="sr-only" for="sb${i}">${L('gen.slideBody', { i: i + 1 })}</label><textarea id="sb${i}" rows="2" data-sb="${i}" placeholder="${U.esc(L('gen.bodyPh'))}">${U.esc(s.body)}</textarea>
          </div></li>`).join('')}</ol>
          <p class="hint">${L('common.asteriskHint')} ${imgs.length < c.media.length ? L('gen.videosLater') : ''}</p>
        </section>
        <section class="card" aria-labelledby="cpH"><h2 id="cpH" class="h3">${L('gen.caption')}</h2>
          <div class="tabs" role="tablist" aria-label="${U.esc(L('gen.caption'))}">${g.captions.map((cp, i) => `<button role="tab" id="cpt${i}" aria-selected="${g.captionIdx === i}" aria-controls="cpp${i}" data-cap="${i}" class="tab${g.captionIdx === i ? ' on' : ''}" tabindex="${g.captionIdx === i ? 0 : -1}">${U.esc(cp.kind)}</button>`).join('')}</div>
          ${g.captions.map((cp, i) => `<div role="tabpanel" id="cpp${i}" aria-labelledby="cpt${i}"${g.captionIdx === i ? '' : ' hidden'}><textarea rows="9" data-captext="${i}" aria-label="${U.esc(L('gen.captionNamed', { kind: cp.kind }))}">${U.esc(cp.text)}</textarea><p class="muted small">${L('gen.captionHint')}</p></div>`).join('')}
        </section>
        <section class="card" aria-labelledby="ctaH"><h2 id="ctaH" class="h3">${L('role.cta')}</h2>
          <ul class="cta-list">${g.ctas.map((ct, i) => `<li><label><input type="radio" name="cta" value="${i}"${g.ctaIdx === i ? ' checked' : ''}> <span><strong>${U.esc(ct.type)}</strong> — ${U.esc(ct.text)}</span></label></li>`).join('')}</ul>
          <button class="btn small ghost" id="ctaToLast">${L('gen.ctaToLast')}</button>
          <h3 class="h4 mt">${L('gen.kwTitle')}</h3>
          <label for="kw" class="small">${L('gen.keywords')}</label><input id="kw" value="${U.esc(g.keywords)}">
          <label for="ht" class="small">${L('gen.hashtags')} <span class="opt">${L('gen.hashtagsHint')}</span></label><input id="ht" value="${U.esc(g.hashtags)}">
        </section>
      </div>
      <div class="row end form-actions"><a class="btn primary large" href="#/c/${c.id}/editor">${L('gen.openEditor')}</a></div>
    </div>`,
    mount(root) {
      V.drawCanvases(root);
      [U.$('#regen', root), U.$('#regen2', root)].filter(Boolean).forEach((b) => b.addEventListener('click', () => { if (confirm(L('gen.regenConfirm'))) { c.generated = null; gen(); } }));
      const redrawThumb = U.debounce(() => V.drawCanvases(root), 250);
      U.$$('input[name=hook]', root).forEach((r) => r.addEventListener('change', () => { g.hookIdx = +r.value; if (g.slides[0]) g.slides[0].heading = g.hooks[g.hookIdx].text; touch(c); App.render(); }));
      U.$$('[data-hook]', root).forEach((t) => t.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); })); /* a hook is one line; it wraps but takes no line breaks */
      U.$$('[data-hook]', root).forEach((t) => t.addEventListener('input', () => { g.hooks[+t.dataset.hook].text = t.value; if (+t.dataset.hook === g.hookIdx && g.slides[0]) { g.slides[0].heading = t.value; U.$('#sh0', root).value = t.value; redrawThumb(); } touch(c); }));
      U.$$('[data-sh]', root).forEach((t) => t.addEventListener('input', () => { g.slides[+t.dataset.sh].heading = t.value; touch(c); redrawThumb(); }));
      U.$$('[data-sb]', root).forEach((t) => t.addEventListener('input', () => { g.slides[+t.dataset.sb].body = t.value; touch(c); redrawThumb(); }));
      U.$$('[data-cap]', root).forEach((b) => b.addEventListener('click', () => { g.captionIdx = +b.dataset.cap; touch(c); App.render(); }));
      U.$('.tabs', root).addEventListener('keydown', (e) => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const n = g.captions.length; g.captionIdx = (g.captionIdx + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; touch(c); App.render(); U.$('#cpt' + g.captionIdx).focus(); });
      U.$$('[data-captext]', root).forEach((t) => t.addEventListener('input', () => { g.captions[+t.dataset.captext].text = t.value; touch(c); }));
      U.$$('input[name=cta]', root).forEach((r) => r.addEventListener('change', () => { g.ctaIdx = +r.value; touch(c); }));
      U.$('#ctaToLast', root).addEventListener('click', () => { const last = g.slides[g.slides.length - 1]; if (last) { last.heading = g.ctas[g.ctaIdx].text; touch(c); App.render(); U.toast(L('gen.lastUpdated')); } });
      U.$('#kw', root).addEventListener('input', (e) => { g.keywords = e.target.value; touch(c); });
      U.$('#ht', root).addEventListener('input', (e) => { g.hashtags = e.target.value; touch(c); });
    },
  };
}

/* ---------- Editor ---------- */
const editorState = { slide: 0, compare: false, compareDs: null, panel: 'text' };
/* On phones the editor controls show one group at a time; on wider screens all groups are visible. */
const EDITOR_PANELS = ['text', 'type', 'colour', 'position', 'effects'];
function editorView(p, c, rest) {
  if (!c.generated) return { redirect: `#/c/${c.id}/generate` };
  const g = c.generated;
  if (rest[0] != null) editorState.slide = Math.min(g.slides.length - 1, Math.max(0, +rest[0] || 0));
  if (editorState.slide >= g.slides.length) editorState.slide = 0;
  const i = editorState.slide;
  const sl = g.slides[i];
  const ds = V.dsFor(p, c);
  const eff = Object.assign({}, Data.DEFAULT_DS, ds.style, sl.style);
  const ov = (k) => (k in sl.style ? ` <span class="ov" title="${U.esc(L('ed.ovTitle'))}">• ${L('ed.ov')}</span>` : '');
  const fmt = Data.format(c.format);
  const W = 432, H = Math.round(W * fmt.h / fmt.w);
  const fonts = Data.availableFonts();
  const fontSel = (k, label) => `<div class="field"><label for="e_${k}">${label}${ov(k)}</label><select id="e_${k}" data-style="${k}">${Data.FONT_CATS.map((cat) => `<optgroup label="${U.esc(Data.fontCatLabel(cat))}">${fonts.filter((f) => f.cat === cat).map((f) => `<option value="${U.esc(f.value)}"${eff[k] === f.value ? ' selected' : ''}>${U.esc(f.name)}</option>`).join('')}</optgroup>`).join('')}${fonts.some((f) => f.value === eff[k]) ? '' : `<option value="${U.esc(eff[k])}" selected>${U.esc(Data.fontLabel(eff[k]))}</option>`}</select></div>`;
  const ctl = {
    sel: (k, label, opts) => `<div class="field"><label for="e_${k}">${label}${ov(k)}</label><select id="e_${k}" data-style="${k}">${opts.map(([v, l]) => `<option value="${U.esc(v)}"${String(eff[k]) === String(v) ? ' selected' : ''}>${U.esc(l)}</option>`).join('')}</select></div>`,
    range: (k, label, min, max, step = 1) => `<div class="field range"><label for="e_${k}">${label} <output id="eo_${k}">${eff[k]}</output>${ov(k)}</label><input type="range" id="e_${k}" data-style="${k}" data-num="1" min="${min}" max="${max}" step="${step}" value="${eff[k]}"></div>`,
    color: (k, label) => `<div class="field color"><label for="e_${k}">${label}${ov(k)}</label><input type="color" id="e_${k}" data-style="${k}" value="${eff[k]}"></div>`,
    seg: (k, label, opts) => `<fieldset class="seg"><legend>${label}${ov(k)}</legend>${opts.map(([v, l]) => `<label><input type="radio" name="es_${k}" data-style="${k}" value="${v}"${String(eff[k]) === String(v) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>`,
    check: (k, label) => `<label class="switch-row"><input type="checkbox" data-style="${k}"${eff[k] ? ' checked' : ''}> <span>${label}${ov(k)}</span></label>`,
  };
  const others = p.designSystems.filter((d) => d.id !== ds.id);
  const cmpDs = others.find((d) => d.id === editorState.compareDs) || others[0];
  const overrides = Object.keys(sl.style).length;
  return {
    title: L('ed.title'),
    html: `<div class="page wide">${V.steps(c, 'editor')}
      <header class="page-head"><div><h1>${U.esc(c.title)}</h1><p class="muted"><span id="saveState" aria-live="polite">${L('ed.allSaved')}</span> · ${LH('ed.look', { name: I18n.raw(`<strong>${U.esc(ds.name)}</strong>`) })}</p></div>
        <div class="row gap wrap"><button class="btn ghost" id="cmpBtn" aria-pressed="${editorState.compare}">${L(editorState.compare ? 'ed.hideCompare' : 'ed.compare')}</button><a class="btn ghost" href="#/c/${c.id}/preview">${L('ed.previewCarousel')}</a><a class="btn primary" href="#/c/${c.id}/export">${L('step.export')}</a></div></header>
      <div class="editor">
        <nav class="strip" aria-label="${U.esc(L('gen.slides'))}">${g.slides.map((s, j) => `<a href="#/c/${c.id}/editor/${j}" class="strip-item${j === i ? ' on' : ''}"${j === i ? ' aria-current="true"' : ''}><canvas width="90" height="${Math.round(90 * fmt.h / fmt.w)}" data-draw='${JSON.stringify({ content: c.id, slide: j })}' aria-hidden="true"></canvas><span class="small">${j + 1} · ${U.esc(L('roleShort.' + s.role))}</span></a>`).join('')}</nav>
        <section class="stage" aria-label="${U.esc(L('ed.slideOf', { i: i + 1, n: g.slides.length }))}">
          <div class="${editorState.compare ? 'compare' : ''}">
            <figure><canvas id="stage" width="${W}" height="${H}" class="stage-canvas"></canvas>${editorState.compare ? `<figcaption>${LH('ed.current', { name: ds.name })}</figcaption>` : ''}</figure>
            ${editorState.compare ? (cmpDs ? `<figure><canvas id="stage2" width="${W}" height="${H}" class="stage-canvas"></canvas><figcaption><label for="cmpSel" class="sr-only">${L('ed.compareWith')}</label><select id="cmpSel">${others.map((d) => `<option value="${d.id}"${d.id === cmpDs.id ? ' selected' : ''}>${U.esc(d.name)}</option>`).join('')}</select> <button class="btn small" id="useCmp">${L('ed.useLook')}</button></figcaption></figure>` : `<p class="muted">${L('ed.saveAnother')}</p>`) : ''}
          </div>
          <div class="row between stage-nav"><a class="btn small ghost" href="#/c/${c.id}/editor/${Math.max(0, i - 1)}"${i === 0 ? ' aria-disabled="true" tabindex="-1"' : ''}>← ${L('common.previous')}</a><span class="muted small">${L('ed.slideOf', { i: i + 1, n: g.slides.length })} · ${AI.ROLE_LABEL[sl.role]}</span><a class="btn small ghost" href="#/c/${c.id}/editor/${Math.min(g.slides.length - 1, i + 1)}"${i === g.slides.length - 1 ? ' aria-disabled="true" tabindex="-1"' : ''}>${L('common.next')} →</a></div>
          <div id="notes" class="notes" aria-live="polite"></div>
        </section>
        <form class="controls" id="ctl" novalidate aria-label="${U.esc(L('ed.editSlide', { i: i + 1 }))}">
          <div class="ctl-tabs" role="group" aria-label="${U.esc(L('ed.showControls'))}">${EDITOR_PANELS.map((k) => `<button type="button" class="tab${editorState.panel === k ? ' on' : ''}" data-panel="${k}" aria-pressed="${editorState.panel === k}">${L('ed.panel.' + k)}</button>`).join('')}</div>
          <fieldset data-p="text"${editorState.panel === 'text' ? ' class="on"' : ''}><legend>${L('ed.panel.text')}</legend>
            <label for="e_heading">${L('ed.heading')}</label><textarea id="e_heading" rows="3">${U.esc(sl.heading)}</textarea>
            <label for="e_body">${L('ed.body')}</label><textarea id="e_body" rows="3" placeholder="${U.esc(U.cap(L('common.optional')))}">${U.esc(sl.body)}</textarea>
            <p class="hint">${L('ed.asterisks')}</p>
          </fieldset>
          <div class="ctl-scope"><p class="scope small">${overrides ? L('ed.overrides', { n: overrides }) : L('ed.scope')}</p>
          <div class="row gap wrap"><button type="button" class="btn small" id="applyAll"${overrides ? '' : ' disabled'}>${L('ed.applyAll')}</button><button type="button" class="btn small ghost" id="resetSlide"${overrides ? '' : ' disabled'}>${L('ed.reset')}</button></div></div>
          <fieldset data-p="type"${editorState.panel === 'type' ? ' class="on"' : ''}><legend>${L('ed.typography')}</legend>
            ${fontSel('fontPrimary', L('ed.headFont'))}
            ${fontSel('fontSecondary', L('ed.bodyFont'))}${ctl.sel('headStyle', L('ed.headStyle'), [['normal', L('ed.regular')], ['italic', L('ed.italic')]])}
            ${ctl.range('headSize', L('ed.headSize'), 32, 160)}${ctl.sel('headWeight', L('ed.headWeight'), [300, 400, 500, 600, 700, 800, 900].map((w) => [w, String(w)]))}
            ${ctl.range('bodySize', L('lb.bodySize'), 20, 72)}
            ${ctl.check('uppercase', L('ed.caps'))}
          </fieldset>
          <fieldset data-p="colour"${editorState.panel === 'colour' ? ' class="on"' : ''}><legend>${L('ed.panel.colour')}</legend><div class="colors">${ctl.color('colorText', L('ed.heading'))}${ctl.color('colorSecondary', L('ed.body'))}${ctl.color('highlightColor', L('lb.c.highlight'))}${ctl.color('bgColor', L('ed.background'))}</div></fieldset>
          <fieldset data-p="position"${editorState.panel === 'position' ? ' class="on"' : ''}><legend>${L('ed.panel.position')}</legend>
            ${ctl.seg('position', L('ed.vertical'), posOpts())}
            ${ctl.seg('align', L('common.alignment'), alignOpts())}
            ${ctl.range('margin', L('common.margins'), 32, 200)}${ctl.range('gap', L('ed.spacing'), 0, 80)}
          </fieldset>
          <fieldset data-p="effects"${editorState.panel === 'effects' ? ' class="on"' : ''}><legend>${L('ed.panel.effects')}</legend>
            ${ctl.seg('textBg', L('lb.textBg'), textBgOpts())}
            ${ctl.range('bgOpacity', L('ed.opacity'), 0, 1, 0.05)}
            ${ctl.range('shadow', L('ed.shadow'), 0, 1, 0.05)}
            ${ctl.seg('highlightStyle', L('lb.c.highlight'), hlOpts())}
            ${ctl.check('legibility', L('common.legibility'))}
          </fieldset>
        </form>
      </div></div>`,
    async mount(root) {
      const fmtW = fmt.w, fmtH = fmt.h; void fmtW; void fmtH;
      V.trackStage(U.$('.stage', root), U.$('.editor', root));
      V.drawCanvases(root);
      const media = c.media.find((m) => m.id === sl.mediaId);
      const img = media ? await Media.image(media.id) : null;
      await Render.ready(ds.style, sl);
      const stage = U.$('#stage', root);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      stage.width = W * dpr; stage.height = H * dpr;
      const thumb = () => U.$(`.strip-item.on canvas`, root);
      const draw = () => {
        const r = Render.draw(stage, img, sl, ds.style);
        const t = thumb(); if (t) Render.draw(t, img, sl, ds.style);
        const notes = [...(sl.notes || []), ...r.notes];
        U.$('#notes', root).innerHTML = notes.map((n) => `<p class="note small">${U.esc(n)}</p>`).join('');
        const s2 = U.$('#stage2', root);
        if (s2 && cmpDs) { s2.width = W * dpr; s2.height = H * dpr; Render.draw(s2, img, sl, cmpDs.style); }
      };
      draw();
      const saved = () => { touch(c); U.$('#saveState', root).textContent = L('common.savedAgo', { ago: L('time.justNow') }); };
      const redraw = () => requestAnimationFrame(draw);
      U.$('#e_heading', root).addEventListener('input', (e) => { sl.heading = e.target.value; if (i === 0 && g.hooks[g.hookIdx]) g.hooks[g.hookIdx].text = e.target.value; saved(); redraw(); });
      U.$('#e_body', root).addEventListener('input', (e) => { sl.body = e.target.value; saved(); redraw(); });
      let structural = false;
      U.$$('[data-style]', root).forEach((el) => {
        const ev = el.type === 'range' || el.type === 'color' ? 'input' : 'change';
        el.addEventListener(ev, () => {
          const k = el.dataset.style;
          let v = el.type === 'checkbox' ? el.checked : el.value;
          if (el.dataset.num || k === 'headWeight') v = Number(v);
          if (el.type === 'radio' && !el.checked) return;
          if (String(ds.style[k]) === String(v)) delete sl.style[k]; else sl.style[k] = v;
          const o = U.$('#eo_' + k, root); if (o) o.textContent = v;
          if (k === 'position' && sl.movedNote) { sl.notes = (sl.notes || []).slice(0, -1); sl.movedNote = false; }
          saved(); redraw(); structural = true;
        });
        el.addEventListener('change', () => { if (structural) { structural = false; App.render(); } });
      });
      U.$('#applyAll', root).addEventListener('click', () => {
        const keys = Object.keys(sl.style);
        if (!confirm(L('ed.applyConfirm', { n: keys.length }) + ' ' + L('ed.applyConfirm2', { n: g.slides.length }))) return;
        g.slides.forEach((s) => { keys.forEach((k) => { s.style[k] = sl.style[k]; }); });
        saved(); App.render(); U.toast(L('ed.applied'));
      });
      U.$('#resetSlide', root).addEventListener('click', () => { sl.style = {}; saved(); App.render(); });
      U.$$('[data-panel]', root).forEach((b) => b.addEventListener('click', () => {
        editorState.panel = b.dataset.panel;
        U.$$('[data-panel]', root).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
        U.$$('#ctl fieldset[data-p]', root).forEach((f) => f.classList.toggle('on', f.dataset.p === editorState.panel));
      }));
      /* Swipe the slide on touch screens. */
      swipe(stage, (dir) => { const j = i + dir; if (j >= 0 && j < g.slides.length) App.go(`#/c/${c.id}/editor/${j}`); });
      U.$('#cmpBtn', root).addEventListener('click', () => { editorState.compare = !editorState.compare; App.render(); });
      const cs = U.$('#cmpSel', root); if (cs) cs.addEventListener('change', () => { editorState.compareDs = cs.value; App.render(); });
      const uc = U.$('#useCmp', root); if (uc) uc.addEventListener('click', () => { c.dsId = cmpDs.id; editorState.compare = false; saved(); App.render(); U.toast(L('ed.nowUsing', { name: cmpDs.name })); });
      App.onKey((e) => {
        if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
        if (e.key === 'ArrowRight' && i < g.slides.length - 1) App.go(`#/c/${c.id}/editor/${i + 1}`);
        if (e.key === 'ArrowLeft' && i > 0) App.go(`#/c/${c.id}/editor/${i - 1}`);
      });
    },
  };
}

/* Horizontal swipe on a touch screen: calls onSwipe(+1) for next (swipe left), onSwipe(-1) for previous. */
function swipe(el, onSwipe) {
  if (!el) return;
  let x0 = null, y0 = 0;
  el.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/* ---------- Preview ---------- */
let previewIdx = 0;
function previewView(p, c) {
  if (!c.generated) return { redirect: `#/c/${c.id}/generate` };
  const g = c.generated;
  const fmt = Data.format(c.format);
  if (previewIdx >= g.slides.length) previewIdx = 0;
  const W = 380, H = Math.round(W * fmt.h / fmt.w);
  const cap = g.captions[g.captionIdx] ? g.captions[g.captionIdx].text : '';
  return {
    title: L('step.preview'),
    html: `<div class="page">${V.steps(c, 'preview')}
      <header class="page-head"><div><h1>${L('step.preview')}</h1><p class="muted">${L('pv.lede')}</p></div><div class="row gap"><a class="btn ghost" href="#/c/${c.id}/editor/${previewIdx}">${L('pv.editSlide')}</a><a class="btn primary" href="#/c/${c.id}/export">${L('step.export')}</a></div></header>
      <div class="preview-layout">
        <div class="phone" aria-roledescription="${U.esc(L('pv.carousel'))}" aria-label="${U.esc(c.title)}">
          <div class="ph-head"><span class="avatar" aria-hidden="true">${U.esc((p.info.creator || '?')[0])}</span><strong>${U.esc(p.info.handle || p.info.creator)}</strong></div>
          <div class="ph-media"><canvas id="pv" width="${W}" height="${H}"></canvas>
            <button class="ph-nav prev" id="pvPrev" aria-label="${U.esc(L('pv.prev'))}"${previewIdx === 0 ? ' disabled' : ''}>‹</button><button class="ph-nav next" id="pvNext" aria-label="${U.esc(L('pv.next'))}"${previewIdx === g.slides.length - 1 ? ' disabled' : ''}>›</button>
            <span class="ph-count" aria-live="polite">${previewIdx + 1}/${g.slides.length}</span></div>
          <div class="dots" aria-hidden="true">${g.slides.map((_, j) => `<span class="${j === previewIdx ? 'on' : ''}"></span>`).join('')}</div>
          <div class="ph-cap"><strong>${U.esc(p.info.handle || p.info.creator)}</strong> ${U.esc(cap).replace(/\n/g, '<br>')}<p class="tagline">${U.esc(g.hashtags)}</p></div>
        </div>
        <div class="all-slides"><h2 class="h4">${L('pv.all')}</h2><div class="slide-row">${g.slides.map((s, j) => `<button class="slide-btn${j === previewIdx ? ' on' : ''}" data-go="${j}" aria-label="${U.esc(L('pv.show', { i: j + 1 }))}"${j === previewIdx ? ' aria-current="true"' : ''}><canvas width="150" height="${Math.round(150 * fmt.h / fmt.w)}" data-draw='${JSON.stringify({ content: c.id, slide: j })}' aria-hidden="true"></canvas></button>`).join('')}</div></div>
      </div></div>`,
    async mount(root) {
      V.drawCanvases(root);
      const pv = U.$('#pv', root); const dpr = Math.min(2, window.devicePixelRatio || 1); pv.width = W * dpr; pv.height = H * dpr;
      const sl = g.slides[previewIdx];
      await Render.ready(V.dsFor(p, c).style, sl);
      Render.draw(pv, await Media.image(sl.mediaId), sl, V.dsFor(p, c).style);
      const goTo = (j) => { previewIdx = j; App.render(); };
      U.$('#pvPrev', root).addEventListener('click', () => goTo(previewIdx - 1));
      U.$('#pvNext', root).addEventListener('click', () => goTo(previewIdx + 1));
      U.$$('[data-go]', root).forEach((b) => b.addEventListener('click', () => goTo(+b.dataset.go)));
      swipe(pv, (dir) => { const j = previewIdx + dir; if (j >= 0 && j < g.slides.length) goTo(j); });
      App.onKey((e) => { if (e.key === 'ArrowRight' && previewIdx < g.slides.length - 1) goTo(previewIdx + 1); if (e.key === 'ArrowLeft' && previewIdx > 0) goTo(previewIdx - 1); });
    },
  };
}

/* ---------- Export ---------- */
const exportOpts = { type: 'image/jpeg', quality: 0.92, size: null };
function exportView(p, c) {
  if (!c.generated) return { redirect: `#/c/${c.id}/generate` };
  const g = c.generated;
  const fmt = Data.format(c.format);
  const sizes = Data.EXPORT_SIZES;
  const size = sizes.find((s) => s.id === exportOpts.size) || sizes.find((s) => s.w === fmt.w && s.h === fmt.h) || sizes[0];
  const ext = exportOpts.type === 'image/png' ? 'png' : 'jpg';
  const job = Jobs.get('export:' + c.id);
  return {
    title: L('step.export'),
    html: `<div class="page">${V.steps(c, 'export')}
      <header class="page-head"><div><h1>${L('step.export')}</h1><p class="muted">${L('ex.lede')}</p></div></header>
      <div class="grid-2">
        <form class="card" id="exForm">
          <fieldset class="seg"><legend>${L('ex.type')}</legend><label><input type="radio" name="type" value="image/jpeg"${ext === 'jpg' ? ' checked' : ''}><span>JPEG</span></label><label><input type="radio" name="type" value="image/png"${ext === 'png' ? ' checked' : ''}><span>PNG</span></label></fieldset>
          ${ext === 'jpg' ? `<div class="field range"><label for="q">${L('ex.quality')} <output id="qo">${Math.round(exportOpts.quality * 100)}%</output></label><input type="range" id="q" min="0.6" max="1" step="0.01" value="${exportOpts.quality}"></div>` : `<p class="muted small">${L('ex.png')}</p>`}
          <div class="field"><label for="sz">${L('ex.size')}</label><select id="sz">${sizes.map((s) => `<option value="${s.id}"${s.id === size.id ? ' selected' : ''}>${U.esc(s.label)}</option>`).join('')}</select>${size.h !== fmt.h ? `<p class="hint">${L('ex.diffSize')}</p>` : ''}</div>
          <div class="row gap wrap mt"><button type="button" class="btn primary large" id="exAll"${job && job.status === 'loading' ? ' disabled' : ''}>${job && job.status === 'loading' ? L('ex.exporting') : L('ex.all', { n: g.slides.length })}</button></div>
          ${c.exports && c.exports.length ? `<div class="callout ok mt" role="status"><strong>${L('ex.done')}</strong> ${LH('ex.last', { ago: U.fmtRelative(c.exports[c.exports.length - 1].date), files: L('ex.files', { n: c.exports[c.exports.length - 1].files }), label: c.exports[c.exports.length - 1].label })}</div>` : ''}
        </form>
        <section class="card" aria-labelledby="indH"><h2 id="indH" class="h3">${L('ex.individual')}</h2>
          <ul class="ex-list">${g.slides.map((s, j) => `<li><canvas width="64" height="${Math.round(64 * size.h / size.w)}" data-exthumb="${j}" aria-hidden="true"></canvas><span class="grow small">${L('common.slideN', { i: j + 1 })} · ${AI.ROLE_LABEL[s.role]}<br><span class="muted">${size.w} × ${size.h} ${ext.toUpperCase()}</span></span><button class="btn small" data-one="${j}" aria-label="${U.esc(L('ex.downloadN', { i: j + 1 }))}">${L('ex.download')}</button></li>`).join('')}</ul>
          <h3 class="h4 mt"><label for="capOut">${L('ex.captionTitle')}</label></h3>
          <textarea id="capOut" rows="6" readonly>${U.esc((g.captions[g.captionIdx] || { text: '' }).text + '\n\n' + g.hashtags)}</textarea>
          <button class="btn small" id="copyCap">${L('ex.copy')}</button>
        </section>
      </div></div>`,
    async mount(root) {
      const ds = V.dsFor(p, c).style;
      for (const cv of U.$$('[data-exthumb]', root)) { const s = g.slides[+cv.dataset.exthumb]; await Render.ready(ds, s); Render.draw(cv, await Media.image(s.mediaId), s, ds); }
      U.$$('input[name=type]', root).forEach((r) => r.addEventListener('change', () => { exportOpts.type = r.value; App.render(); }));
      const q = U.$('#q', root); if (q) q.addEventListener('input', () => { exportOpts.quality = +q.value; U.$('#qo', root).textContent = Math.round(q.value * 100) + '%'; });
      U.$('#sz', root).addEventListener('change', (e) => { exportOpts.size = e.target.value; App.render(); });
      /* File names: "<title>-slide-01.jpg" in the app language ("…-slide-01" / "…-slide-01"), ZIP "<title>-<carousel>.zip". */
      const name = (j) => `${U.slug(c.title)}-${L('ex.fileSlide')}-${String(j + 1).padStart(2, '0')}.${ext}`;
      const record = (files) => { (c.exports = c.exports || []).push({ date: new Date().toISOString(), files, label: `${size.w}×${size.h} ${ext.toUpperCase()}` }); c.status = 'exported'; touch(c); };
      U.$$('[data-one]', root).forEach((b) => b.addEventListener('click', async () => {
        const j = +b.dataset.one, s = g.slides[j];
        const blob = await Render.toBlob(await Media.image(s.mediaId), s, ds, size.w, size.h, exportOpts.type, exportOpts.quality);
        U.download(blob, name(j)); record(1); App.render();
      }));
      U.$('#exAll', root).addEventListener('click', () => Jobs.run('export:' + c.id, async () => {
        const files = [];
        for (let j = 0; j < g.slides.length; j++) {
          const s = g.slides[j];
          const blob = await Render.toBlob(await Media.image(s.mediaId), s, ds, size.w, size.h, exportOpts.type, exportOpts.quality);
          files.push({ name: name(j), data: new Uint8Array(await blob.arrayBuffer()) });
        }
        files.push({ name: `${L('ex.fileCaption')}.txt`, data: new TextEncoder().encode((g.captions[g.captionIdx] || { text: '' }).text + '\n\n' + g.hashtags) });
        U.download(Render.zip(files), `${U.slug(c.title)}-${L('ex.fileCarousel')}.zip`);
        return files.length - 1;
      }, (n) => { record(n); U.toast(L('ex.downloaded', { n })); }));
      U.$('#copyCap', root).addEventListener('click', async () => { try { await navigator.clipboard.writeText(U.$('#capOut', root).value); U.toast(L('ex.copied')); } catch { U.$('#capOut', root).select(); U.toast(L('ex.copyFallback')); } });
    },
  };
}
