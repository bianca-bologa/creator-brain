/* Content Studio: list, new content (format + media), story, angles, generated content, editor, preview, export. */
'use strict';

const MAX_FILE = 25 * 1024 * 1024;
const touch = (c) => { c.updated = new Date().toISOString(); Store.save(); };

Views.studio = () => {
  const p = Store.project();
  const list = p.contents.slice().sort((a, b) => b.updated.localeCompare(a.updated));
  return {
    title: 'Content Studio',
    html: `<div class="page">
      <header class="page-head"><div><h1>Content Studio</h1><p class="muted">Every post you start is saved here, so you can come back and keep editing.</p></div><a class="btn primary large" href="#/new">Create new content</a></header>
      ${list.length ? `<div class="content-grid">${list.map((c) => `<article class="card content-card">
          <a href="${resumeHref(c)}" class="thumb-link" aria-label="Open ${U.esc(c.title)}"><canvas width="216" height="270" data-draw='${JSON.stringify({ content: c.id, slide: 0 })}' aria-hidden="true"></canvas></a>
          <h2 class="h4"><a href="${resumeHref(c)}">${U.esc(c.title)}</a></h2>
          <p class="muted small">${Data.format(c.format).label} · ${c.media.length} media · <span class="badge ${c.status === 'exported' ? 'ok' : c.generated ? 'info' : ''}">${statusLabel(c)}</span></p>
          <p class="muted small">Edited ${U.fmtRelative(c.updated)}</p>
          <div class="row gap"><a class="btn small" href="${resumeHref(c)}">Continue</a><button class="btn small ghost danger" data-del="${c.id}">Delete</button></div>
        </article>`).join('')}</div>`
        : V.empty('No content yet', 'Upload a few photos, tell the story behind them, and get hooks, slide text and a caption in your voice.', '<a class="btn primary" href="#/new">Create new content</a>')}
    </div>`,
    mount(root) {
      V.drawCanvases(root);
      U.$$('[data-del]', root).forEach((b) => b.addEventListener('click', () => {
        const c = p.contents.find((x) => x.id === b.dataset.del);
        if (!confirm(`Delete "${c.title}" and its uploaded media?`)) return;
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
  else if (!newDraft || p.contents.includes(newDraft) || newDraft.projectId !== p.id) newDraft = { id: U.uid('cnt'), projectId: p.id, title: 'Untitled content', format: 'ig-carousel', media: [], errors: [], created: new Date().toISOString(), updated: new Date().toISOString(), status: 'draft', dsId: p.defaultDs };
  const c = newDraft;
  const errs = c.errors || [];
  return {
    title: 'New content', nav: 'studio',
    html: `<div class="page">
      ${existing ? V.steps(c, 'media') : ''}
      <header class="page-head"><div><h1>${existing ? 'Media and format' : 'Create new content'}</h1><p class="muted">Choose a format and add your photos. Your originals are stored as they are and never changed.</p></div></header>
      <section aria-labelledby="fmtH"><h2 id="fmtH" class="h3">Format</h2>
        <div class="format-grid" role="radiogroup" aria-labelledby="fmtH">${Data.FORMATS.map((f) => `<label class="format${c.format === f.id ? ' on' : ''}"><input type="radio" name="fmt" value="${f.id}"${c.format === f.id ? ' checked' : ''}><span class="fmt-shape ${f.h > 1500 ? 'tall' : ''}" aria-hidden="true"></span><strong>${f.label}</strong><span class="muted small">${f.desc}</span>${f.video ? '<span class="tag">Phase 3</span>' : ''}</label>`).join('')}</div>
      </section>
      <section aria-labelledby="medH" class="mt-l"><div class="row between"><h2 id="medH" class="h3">Photos and videos</h2><button class="btn small ghost" id="sample">Use 5 sample photos</button></div>
        <label class="dropzone" id="drop" for="file">
          <input type="file" id="file" accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime" multiple class="sr-only">
          <span class="dz-ico" aria-hidden="true"></span><strong>Drag and drop photos here</strong><span class="muted small">or click to choose · JPEG, PNG, WebP, MP4 · up to 25 MB each</span>
        </label>
        ${errs.length ? `<div class="callout error" role="alert"><strong>Some files were not added.</strong><ul>${errs.map((e) => `<li>${U.esc(e)}</li>`).join('')}</ul><button class="btn small ghost" id="clrErr">Dismiss</button></div>` : ''}
        ${c.media.length ? `<p class="muted small mt">${c.media.length} item${c.media.length > 1 ? 's' : ''} · drag to reorder, or use the arrows. Slide order follows this order.</p>
          <ol class="media-list" id="mediaList">${c.media.map((m, i) => `<li draggable="true" data-i="${i}" class="media-item">
            ${m.kind === 'video' ? '<div class="vid-thumb">Video</div>' : `<canvas width="120" height="150" data-draw='${JSON.stringify({ media: m.id })}' aria-hidden="true"></canvas>`}
            <span class="small ellipsis" title="${U.esc(m.name)}">${i + 1}. ${U.esc(m.name)}</span>
            <span class="row gap-s"><button class="icon-btn" data-up="${i}" aria-label="Move ${U.esc(m.name)} earlier"${i === 0 ? ' disabled' : ''}>←</button><button class="icon-btn" data-down="${i}" aria-label="Move ${U.esc(m.name)} later"${i === c.media.length - 1 ? ' disabled' : ''}>→</button><button class="icon-btn" data-rm="${i}" aria-label="Remove ${U.esc(m.name)}">✕</button></span>
          </li>`).join('')}</ol>` : ''}
      </section>
      <div class="row end gap form-actions"><a class="btn ghost" href="#/studio">Cancel</a><button class="btn primary" id="next"${c.media.length ? '' : ' disabled'}>Continue to the story</button></div>
    </div>`,
    mount(root) {
      V.drawCanvases(root);
      U.$$('input[name=fmt]', root).forEach((r) => r.addEventListener('change', () => { c.format = r.value; if (existing) touch(c); App.render(); }));
      const add = async (files) => {
        c.errors = [];
        for (const f of files) {
          const isImg = /^image\/(jpeg|png|webp|heic|heif)$/.test(f.type), isVid = /^video\//.test(f.type);
          if (!isImg && !isVid) { c.errors.push(`${f.name}: this file type is not supported. Use JPEG, PNG, WebP or MP4.`); continue; }
          if (f.size > MAX_FILE) { c.errors.push(`${f.name}: ${(f.size / 1048576).toFixed(0)} MB is over the 25 MB limit.`); continue; }
          if (c.media.length >= 10) { c.errors.push(`${f.name}: a carousel holds at most 10 items.`); continue; }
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
  return `<aside class="context card" aria-labelledby="ctxH"><h2 id="ctxH" class="h4">What the AI will use</h2><ul class="ctx">
    <li><span>Strategy</span>${last ? `v${last.v}, approved ${U.fmtDate(last.date)}` : '<a href="#/strategy">Not approved yet</a>'}</li>
    <li><span>Voice</span>${U.esc((p.profile.style || p.profile.personality || 'Not described').slice(0, 80))}</li>
    <li><span>Audience</span>${U.esc((p.audience.ideal || 'Not described').slice(0, 80))}</li>
    <li><span>Look</span>${U.esc(ds.name)}</li>
    <li><span>Photos</span>${c.media.filter((m) => m.kind !== 'video').length} analysed for brightness, tone and text space</li>
    <li><span>Avoid repeating</span>${recent.length ? recent.map((x) => U.esc(x.title)).join(' · ') : 'No earlier posts'}</li>
  </ul></aside>`;
}

function storyView(p, c) {
  const s = c.story || (c.story = {});
  const f = (bind, label, ph, rows = 2) => U.field({ bind, label, type: 'textarea', rows, optional: true, value: s[bind.split('.')[1]], placeholder: ph });
  return {
    title: 'Story',
    html: `<div class="page">${V.steps(c, 'story')}
      <div class="with-aside"><form id="storyForm" novalidate>
        <h1>Tell us the story behind this content.</h1>
        <p class="lede">What happened, how it felt, what you want people to take from it. Write it like you'd tell a friend.</p>
        ${U.field({ bind: 'story.story', label: 'The story', type: 'textarea', rows: 7, wide: true, value: s.story, placeholder: 'These pictures were taken this morning at 6 AM at the swimming pool. I had absolutely no motivation…' })}
        <button type="button" class="btn small ghost" id="sampleStory">Fill with the sample story</button>
        <details class="more mt" ${s.happened || s.emotion || s.message ? 'open' : ''}><summary>More detail (optional)</summary><div class="form-grid">
          ${f('story.happened', 'What happened?', 'Alarm at 5:45, almost turned it off…')}
          ${f('story.emotion', 'What emotion do you want to communicate?', 'Quiet pride, a bit of humour')}
          ${f('story.message', 'What is the main message?', 'Motivation doesn’t always come before action')}
          ${f('story.reaction', 'What reaction do you want from your audience?', 'Share their own "showed up anyway" moment')}
          ${f('story.particular', 'Is there a particular story you want to tell?', '')}
          ${f('story.instructions', 'Additional instructions', 'Keep it real, no preachy fitness talk')}
        </div></details>
        ${U.field({ bind: 'title', label: 'Working title', value: c.title, placeholder: 'Morning swim' })}
        <div class="row between form-actions"><a class="btn ghost" href="#/new/${c.id}">Back to media</a><button class="btn primary" type="submit">See angles</button></div>
      </form>${contextPanel(p, c)}</div></div>`,
    mount(root) {
      const form = U.$('#storyForm', root);
      U.bindForm(form, c, () => { c.storyChanged = true; touch(c); });
      U.$('#sampleStory', root).addEventListener('click', () => { Object.assign(s, U.clone(Data.SAMPLE_STORY)); if (c.title === 'Untitled content') c.title = '6 AM swim, no motivation'; c.storyChanged = true; touch(c); App.render(); });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!String(s.story || '').trim()) { U.fieldError('story.story', 'Write at least a sentence or two — it is what makes the content yours.').focus(); return; }
        if (c.title === 'Untitled content') c.title = s.story.replace(/^(these|this) (pictures?|photos?) (were|was) taken\s*/i, '').split(/[.!?]/)[0].slice(0, 48);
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
  const head = `${V.steps(c, 'angles')}<header class="page-head"><div><h1>Choose an angle</h1><p class="muted">Different angles serve different goals. Pick the one that fits what you want this post to do.</p></div>${c.angles ? '<button class="btn ghost" id="regen">New angles</button>' : ''}</header>`;
  if (!c.angles || (job && job.status === 'loading')) {
    return { title: 'Angles', html: `<div class="page">${head}${job && job.status === 'error' ? V.error(job.error, 'angles') : V.loading('Reading your story and photos against your strategy…')}${job && job.status === 'error' ? '' : '<div class="angle-grid">' + '<div class="sk card-sk"></div>'.repeat(4) + '</div>'}</div>`, mount(root) { U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen)); } };
  }
  const sel = c.angle ? c.angle.id : null;
  const OBJ = { attention: 'Attention · reach', engagement: 'Engagement', trust: 'Trust', followers: 'Followers', monetisation: 'Monetisation' };
  return {
    title: 'Angles',
    html: `<div class="page">${head}
      ${job && job.status === 'error' ? V.error(job.error, 'angles') : ''}
      <form id="angleForm"><fieldset class="angle-grid"><legend class="sr-only">Angles</legend>${c.angles.map((a) => `<label class="angle${a.weak ? ' weak' : ''}${sel === a.id ? ' on' : ''}">
          ${a.weak ? '' : `<input type="radio" name="angle" value="${a.id}"${sel === a.id ? ' checked' : ''}>`}
          <span class="row between"><strong>${U.esc(a.name)}</strong><span class="tag obj-${a.objective}">${OBJ[a.objective]}</span></span>
          <span class="angle-line">${U.esc(a.line)}</span>
          <span class="muted small">${U.esc(U.cap(a.approach))} · ${U.esc(a.why)}</span>
          ${a.repeat ? `<span class="note warn small">${U.esc(a.repeat)}</span>` : ''}
          ${a.weak && a.better ? `<span class="note small"><strong>Stronger:</strong> ${U.esc(a.betterWhy)} <button type="button" class="link-btn" data-pick="${a.better}">Use that instead</button></span>` : ''}
          ${a.weak && !a.better ? `<a class="link-btn small" href="#/c/${c.id}/story">Add detail to the story</a>` : ''}
        </label>`).join('')}</fieldset>
        <div class="card ds-pick"><label for="dsSel"><strong>Look for this post</strong></label>
          ${p.designSystems.length ? `<select id="dsSel">${p.designSystems.map((d) => `<option value="${d.id}"${V.dsFor(p, c).id === d.id ? ' selected' : ''}>${U.esc(d.name)} — ${U.esc(d.category)}</option>`).join('')}</select>` : '<p class="muted small">No saved look yet. <a href="#/brand">Create one</a>, or continue with the default.</p>'}
        </div>
        <p class="field-error" id="angleErr" hidden>Pick an angle first.</p>
        <div class="row between form-actions"><a class="btn ghost" href="#/c/${c.id}/story">Back to story</a><button class="btn primary" type="submit">Generate content</button></div>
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
        if (!c.angle || c.angle.id !== a.id || !c.generated || c.mediaChanged) { if (c.generated && !confirm('Generate new content for this angle? Your current texts and edits for this post will be replaced.')) return; c.generated = null; }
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
      g.slides.forEach((s) => { if (s.autoCalm && s.autoCalm !== ds.position && s.zoneStd && s.zoneStd[ds.position] - s.zoneStd[s.autoCalm] > 0.06) { s.style.position = s.autoCalm; s.notes.push(`Moved the text to the ${s.autoCalm}: it is the calmest part of this photo.`); } });
      c.generated = g; c.mediaChanged = false; c.status = 'ready'; touch(c);
  });
  if (!c.generated && !job) setTimeout(gen, 0);
  const head = `${V.steps(c, 'generate')}<header class="page-head"><div><h1>Your content</h1><p class="muted">Angle: <strong>${U.esc(c.angle.name)}</strong> · everything below is editable.</p></div>${c.generated ? '<div class="row gap"><button class="btn ghost" id="regen">Regenerate all</button><a class="btn primary" href="#/c/' + c.id + '/editor">Open in editor</a></div>' : ''}</header>`;
  if (!c.generated || (job && job.status === 'loading')) {
    return { title: 'Generating', html: `<div class="page">${head}${job && job.status === 'error' ? V.error(job.error, 'gen') : V.loading('Writing hooks, slide text and captions in your voice…')}</div>`, mount(root) { U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen)); } };
  }
  const g = c.generated;
  const imgs = c.media.filter((m) => m.kind !== 'video');
  return {
    title: 'Content',
    html: `<div class="page">${head}
      ${c.mediaChanged ? '<div class="callout warn">You changed the photos after generating. <button class="btn small" id="regen2">Regenerate slides</button></div>' : ''}
      <div class="gen-layout">
        <section class="card" aria-labelledby="hkH"><h2 id="hkH" class="h3">Hooks <span class="muted small">pick one for slide 1</span></h2>
          <ol class="hooks">${g.hooks.map((h, i) => `<li class="${g.hookIdx === i ? 'on' : ''}"><input type="radio" name="hook" id="hk${i}" value="${i}"${g.hookIdx === i ? ' checked' : ''} aria-label="Use hook ${i + 1}"><div><input class="inline-edit" data-hook="${i}" value="${U.esc(h.text)}" aria-label="Hook ${i + 1} text"><span class="muted small">${U.esc(U.cap(h.type))} · ${U.esc(h.why)}</span></div></li>`).join('')}</ol>
        </section>
        <section class="card" aria-labelledby="slH"><h2 id="slH" class="h3">Slides <span class="muted small">${g.slides.length} slides, one story</span></h2>
          <ol class="slides-edit">${g.slides.map((s, i) => `<li><canvas width="96" height="120" data-draw='${JSON.stringify({ content: c.id, slide: i })}' aria-hidden="true"></canvas><div class="grow">
            <p class="eyebrow">Slide ${i + 1} · ${AI.ROLE_LABEL[s.role]}</p>
            <label class="sr-only" for="sh${i}">Slide ${i + 1} heading</label><textarea id="sh${i}" rows="2" data-sh="${i}">${U.esc(s.heading)}</textarea>
            <label class="sr-only" for="sb${i}">Slide ${i + 1} body</label><textarea id="sb${i}" rows="2" data-sb="${i}" placeholder="Optional smaller text">${U.esc(s.body)}</textarea>
          </div></li>`).join('')}</ol>
          <p class="hint">Wrap words in *asterisks* to highlight them. ${imgs.length < c.media.length ? 'Videos are kept for a later phase and are not slides yet.' : ''}</p>
        </section>
        <section class="card" aria-labelledby="cpH"><h2 id="cpH" class="h3">Caption</h2>
          <div class="tabs" role="tablist">${g.captions.map((cp, i) => `<button role="tab" id="cpt${i}" aria-selected="${g.captionIdx === i}" aria-controls="cpp${i}" data-cap="${i}" class="tab${g.captionIdx === i ? ' on' : ''}" tabindex="${g.captionIdx === i ? 0 : -1}">${U.esc(cp.kind)}</button>`).join('')}</div>
          ${g.captions.map((cp, i) => `<div role="tabpanel" id="cpp${i}" aria-labelledby="cpt${i}"${g.captionIdx === i ? '' : ' hidden'}><textarea rows="9" data-captext="${i}" aria-label="${U.esc(cp.kind)} caption">${U.esc(cp.text)}</textarea><p class="muted small">This caption is the one used in preview and export notes.</p></div>`).join('')}
        </section>
        <section class="card" aria-labelledby="ctaH"><h2 id="ctaH" class="h3">Call to action</h2>
          <ul class="cta-list">${g.ctas.map((ct, i) => `<li><label><input type="radio" name="cta" value="${i}"${g.ctaIdx === i ? ' checked' : ''}> <span><strong>${U.esc(ct.type)}</strong> — ${U.esc(ct.text)}</span></label></li>`).join('')}</ul>
          <button class="btn small ghost" id="ctaToLast">Use selected CTA on the last slide</button>
          <h3 class="h4 mt">Keywords and hashtags</h3>
          <label for="kw" class="small">Keywords</label><input id="kw" value="${U.esc(g.keywords)}">
          <label for="ht" class="small">Hashtags <span class="opt">a few relevant ones beat thirty generic ones</span></label><input id="ht" value="${U.esc(g.hashtags)}">
        </section>
      </div>
      <div class="row end form-actions"><a class="btn primary large" href="#/c/${c.id}/editor">Open in editor</a></div>
    </div>`,
    mount(root) {
      V.drawCanvases(root);
      [U.$('#regen', root), U.$('#regen2', root)].filter(Boolean).forEach((b) => b.addEventListener('click', () => { if (confirm('Regenerate? Your edits to texts and slide styles will be replaced.')) { c.generated = null; gen(); } }));
      const redrawThumb = U.debounce(() => V.drawCanvases(root), 250);
      U.$$('input[name=hook]', root).forEach((r) => r.addEventListener('change', () => { g.hookIdx = +r.value; if (g.slides[0]) g.slides[0].heading = g.hooks[g.hookIdx].text; touch(c); App.render(); }));
      U.$$('[data-hook]', root).forEach((t) => t.addEventListener('input', () => { g.hooks[+t.dataset.hook].text = t.value; if (+t.dataset.hook === g.hookIdx && g.slides[0]) { g.slides[0].heading = t.value; U.$('#sh0', root).value = t.value; redrawThumb(); } touch(c); }));
      U.$$('[data-sh]', root).forEach((t) => t.addEventListener('input', () => { g.slides[+t.dataset.sh].heading = t.value; touch(c); redrawThumb(); }));
      U.$$('[data-sb]', root).forEach((t) => t.addEventListener('input', () => { g.slides[+t.dataset.sb].body = t.value; touch(c); redrawThumb(); }));
      U.$$('[data-cap]', root).forEach((b) => b.addEventListener('click', () => { g.captionIdx = +b.dataset.cap; touch(c); App.render(); }));
      U.$('.tabs', root).addEventListener('keydown', (e) => { if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return; const n = g.captions.length; g.captionIdx = (g.captionIdx + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; touch(c); App.render(); U.$('#cpt' + g.captionIdx).focus(); });
      U.$$('[data-captext]', root).forEach((t) => t.addEventListener('input', () => { g.captions[+t.dataset.captext].text = t.value; touch(c); }));
      U.$$('input[name=cta]', root).forEach((r) => r.addEventListener('change', () => { g.ctaIdx = +r.value; touch(c); }));
      U.$('#ctaToLast', root).addEventListener('click', () => { const last = g.slides[g.slides.length - 1]; if (last) { last.heading = g.ctas[g.ctaIdx].text; touch(c); App.render(); U.toast('Last slide updated'); } });
      U.$('#kw', root).addEventListener('input', (e) => { g.keywords = e.target.value; touch(c); });
      U.$('#ht', root).addEventListener('input', (e) => { g.hashtags = e.target.value; touch(c); });
    },
  };
}

/* ---------- Editor ---------- */
const editorState = { slide: 0, compare: false, compareDs: null, panel: 'text' };
/* On phones the editor controls show one group at a time; on wider screens all groups are visible. */
const EDITOR_PANELS = [['text', 'Text'], ['type', 'Type'], ['colour', 'Colour'], ['position', 'Position'], ['effects', 'Effects']];
function editorView(p, c, rest) {
  if (!c.generated) return { redirect: `#/c/${c.id}/generate` };
  const g = c.generated;
  if (rest[0] != null) editorState.slide = Math.min(g.slides.length - 1, Math.max(0, +rest[0] || 0));
  if (editorState.slide >= g.slides.length) editorState.slide = 0;
  const i = editorState.slide;
  const sl = g.slides[i];
  const ds = V.dsFor(p, c);
  const eff = Object.assign({}, Data.DEFAULT_DS, ds.style, sl.style);
  const ov = (k) => (k in sl.style ? ' <span class="ov" title="Changed on this slide only">• this slide</span>' : '');
  const fmt = Data.format(c.format);
  const W = 432, H = Math.round(W * fmt.h / fmt.w);
  const fonts = Data.availableFonts();
  const fontSel = (k, label) => `<div class="field"><label for="e_${k}">${label}${ov(k)}</label><select id="e_${k}" data-style="${k}">${Data.FONT_CATS.map((cat) => `<optgroup label="${cat}">${fonts.filter((f) => f.cat === cat).map((f) => `<option value="${U.esc(f.value)}"${eff[k] === f.value ? ' selected' : ''}>${U.esc(f.name)}</option>`).join('')}</optgroup>`).join('')}${fonts.some((f) => f.value === eff[k]) ? '' : `<option value="${U.esc(eff[k])}" selected>${U.esc(Data.fontLabel(eff[k]))}</option>`}</select></div>`;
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
    title: 'Editor',
    html: `<div class="page wide">${V.steps(c, 'editor')}
      <header class="page-head"><div><h1>${U.esc(c.title)}</h1><p class="muted"><span id="saveState" aria-live="polite">All changes saved</span> · Look: <strong>${U.esc(ds.name)}</strong></p></div>
        <div class="row gap wrap"><button class="btn ghost" id="cmpBtn" aria-pressed="${editorState.compare}">${editorState.compare ? 'Hide comparison' : 'Compare looks'}</button><a class="btn ghost" href="#/c/${c.id}/preview">Preview carousel</a><a class="btn primary" href="#/c/${c.id}/export">Export</a></div></header>
      <div class="editor">
        <nav class="strip" aria-label="Slides">${g.slides.map((s, j) => `<a href="#/c/${c.id}/editor/${j}" class="strip-item${j === i ? ' on' : ''}"${j === i ? ' aria-current="true"' : ''}><canvas width="90" height="${Math.round(90 * fmt.h / fmt.w)}" data-draw='${JSON.stringify({ content: c.id, slide: j })}' aria-hidden="true"></canvas><span class="small">${j + 1} · ${AI.ROLE_LABEL[s.role].split(' ')[0]}</span></a>`).join('')}</nav>
        <section class="stage" aria-label="Slide ${i + 1} of ${g.slides.length}">
          <div class="${editorState.compare ? 'compare' : ''}">
            <figure><canvas id="stage" width="${W}" height="${H}" class="stage-canvas"></canvas>${editorState.compare ? `<figcaption>${U.esc(ds.name)} (current)</figcaption>` : ''}</figure>
            ${editorState.compare ? (cmpDs ? `<figure><canvas id="stage2" width="${W}" height="${H}" class="stage-canvas"></canvas><figcaption><label for="cmpSel" class="sr-only">Compare with</label><select id="cmpSel">${others.map((d) => `<option value="${d.id}"${d.id === cmpDs.id ? ' selected' : ''}>${U.esc(d.name)}</option>`).join('')}</select> <button class="btn small" id="useCmp">Use this look</button></figcaption></figure>` : '<p class="muted">Save another look to compare.</p>') : ''}
          </div>
          <div class="row between stage-nav"><a class="btn small ghost" href="#/c/${c.id}/editor/${Math.max(0, i - 1)}"${i === 0 ? ' aria-disabled="true" tabindex="-1"' : ''}>← Previous</a><span class="muted small">Slide ${i + 1} of ${g.slides.length} · ${AI.ROLE_LABEL[sl.role]}</span><a class="btn small ghost" href="#/c/${c.id}/editor/${Math.min(g.slides.length - 1, i + 1)}"${i === g.slides.length - 1 ? ' aria-disabled="true" tabindex="-1"' : ''}>Next →</a></div>
          <div id="notes" class="notes" aria-live="polite"></div>
        </section>
        <form class="controls" id="ctl" novalidate aria-label="Edit slide ${i + 1}">
          <div class="ctl-tabs" role="group" aria-label="Show controls">${EDITOR_PANELS.map(([k, l]) => `<button type="button" class="tab${editorState.panel === k ? ' on' : ''}" data-panel="${k}" aria-pressed="${editorState.panel === k}">${l}</button>`).join('')}</div>
          <fieldset data-p="text"${editorState.panel === 'text' ? ' class="on"' : ''}><legend>Text</legend>
            <label for="e_heading">Heading</label><textarea id="e_heading" rows="3">${U.esc(sl.heading)}</textarea>
            <label for="e_body">Body</label><textarea id="e_body" rows="3" placeholder="Optional">${U.esc(sl.body)}</textarea>
            <p class="hint">*asterisks* highlight words.</p>
          </fieldset>
          <div class="ctl-scope"><p class="scope small">${overrides ? `${overrides} change${overrides > 1 ? 's' : ''} on this slide only.` : 'Changes apply to this slide only.'}</p>
          <div class="row gap wrap"><button type="button" class="btn small" id="applyAll"${overrides ? '' : ' disabled'}>Apply this slide's style to all slides</button><button type="button" class="btn small ghost" id="resetSlide"${overrides ? '' : ' disabled'}>Reset to the look</button></div></div>
          <fieldset data-p="type"${editorState.panel === 'type' ? ' class="on"' : ''}><legend>Typography</legend>
            ${fontSel('fontPrimary', 'Heading font')}
            ${fontSel('fontSecondary', 'Body font')}${ctl.sel('headStyle', 'Heading style', [['normal', 'Regular'], ['italic', 'Italic']])}
            ${ctl.range('headSize', 'Heading size', 32, 160)}${ctl.sel('headWeight', 'Heading weight', [300, 400, 500, 600, 700, 800, 900].map((w) => [w, String(w)]))}
            ${ctl.range('bodySize', 'Body size', 20, 72)}
            ${ctl.check('uppercase', 'Capitals')}
          </fieldset>
          <fieldset data-p="colour"${editorState.panel === 'colour' ? ' class="on"' : ''}><legend>Colour</legend><div class="colors">${ctl.color('colorText', 'Heading')}${ctl.color('colorSecondary', 'Body')}${ctl.color('highlightColor', 'Highlight')}${ctl.color('bgColor', 'Background')}</div></fieldset>
          <fieldset data-p="position"${editorState.panel === 'position' ? ' class="on"' : ''}><legend>Position</legend>
            ${ctl.seg('position', 'Vertical', [['top', 'Top'], ['center', 'Middle'], ['bottom', 'Bottom']])}
            ${ctl.seg('align', 'Alignment', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']])}
            ${ctl.range('margin', 'Margins', 32, 200)}${ctl.range('gap', 'Spacing', 0, 80)}
          </fieldset>
          <fieldset data-p="effects"${editorState.panel === 'effects' ? ' class="on"' : ''}><legend>Effects</legend>
            ${ctl.seg('textBg', 'Text background', [['none', 'None'], ['box', 'Card'], ['band', 'Bands'], ['gradient', 'Fade']])}
            ${ctl.range('bgOpacity', 'Opacity', 0, 1, 0.05)}
            ${ctl.range('shadow', 'Shadow', 0, 1, 0.05)}
            ${ctl.seg('highlightStyle', 'Highlight', [['none', 'None'], ['marker', 'Marker'], ['underline', 'Underline'], ['color', 'Colour']])}
            ${ctl.check('legibility', 'Keep text readable automatically')}
          </fieldset>
        </form>
      </div></div>`,
    async mount(root) {
      const fmtW = fmt.w, fmtH = fmt.h; void fmtW; void fmtH;
      V.trackStage(U.$('.stage', root), U.$('.editor', root));
      V.drawCanvases(root);
      const media = c.media.find((m) => m.id === sl.mediaId);
      const img = media ? await Media.image(media.id) : null;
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
      const saved = () => { touch(c); U.$('#saveState', root).textContent = 'Saved · just now'; };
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
          if (k === 'position') sl.notes = (sl.notes || []).filter((n) => !/^Moved the text/.test(n));
          saved(); redraw(); structural = true;
        });
        el.addEventListener('change', () => { if (structural) { structural = false; App.render(); } });
      });
      U.$('#applyAll', root).addEventListener('click', () => {
        const keys = Object.keys(sl.style);
        if (!confirm(`Apply ${keys.length} style change${keys.length > 1 ? 's' : ''} from this slide to all ${g.slides.length} slides? Texts are not changed.`)) return;
        g.slides.forEach((s) => { keys.forEach((k) => { s.style[k] = sl.style[k]; }); });
        saved(); App.render(); U.toast('Style applied to all slides');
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
      const uc = U.$('#useCmp', root); if (uc) uc.addEventListener('click', () => { c.dsId = cmpDs.id; editorState.compare = false; saved(); App.render(); U.toast(`Now using the look ${cmpDs.name}`); });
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
    title: 'Preview',
    html: `<div class="page">${V.steps(c, 'preview')}
      <header class="page-head"><div><h1>Preview</h1><p class="muted">How it will look in the feed. Swipe, use the arrows or the slide row.</p></div><div class="row gap"><a class="btn ghost" href="#/c/${c.id}/editor/${previewIdx}">Edit this slide</a><a class="btn primary" href="#/c/${c.id}/export">Export</a></div></header>
      <div class="preview-layout">
        <div class="phone" aria-roledescription="carousel" aria-label="${U.esc(c.title)}">
          <div class="ph-head"><span class="avatar" aria-hidden="true">${U.esc((p.info.creator || '?')[0])}</span><strong>${U.esc(p.info.handle || p.info.creator)}</strong></div>
          <div class="ph-media"><canvas id="pv" width="${W}" height="${H}"></canvas>
            <button class="ph-nav prev" id="pvPrev" aria-label="Previous slide"${previewIdx === 0 ? ' disabled' : ''}>‹</button><button class="ph-nav next" id="pvNext" aria-label="Next slide"${previewIdx === g.slides.length - 1 ? ' disabled' : ''}>›</button>
            <span class="ph-count" aria-live="polite">${previewIdx + 1}/${g.slides.length}</span></div>
          <div class="dots" aria-hidden="true">${g.slides.map((_, j) => `<span class="${j === previewIdx ? 'on' : ''}"></span>`).join('')}</div>
          <div class="ph-cap"><strong>${U.esc(p.info.handle || p.info.creator)}</strong> ${U.esc(cap).replace(/\n/g, '<br>')}<p class="tagline">${U.esc(g.hashtags)}</p></div>
        </div>
        <div class="all-slides"><h2 class="h4">All slides</h2><div class="slide-row">${g.slides.map((s, j) => `<button class="slide-btn${j === previewIdx ? ' on' : ''}" data-go="${j}" aria-label="Show slide ${j + 1}"${j === previewIdx ? ' aria-current="true"' : ''}><canvas width="150" height="${Math.round(150 * fmt.h / fmt.w)}" data-draw='${JSON.stringify({ content: c.id, slide: j })}' aria-hidden="true"></canvas></button>`).join('')}</div></div>
      </div></div>`,
    async mount(root) {
      V.drawCanvases(root);
      const pv = U.$('#pv', root); const dpr = Math.min(2, window.devicePixelRatio || 1); pv.width = W * dpr; pv.height = H * dpr;
      const sl = g.slides[previewIdx];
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
    title: 'Export',
    html: `<div class="page">${V.steps(c, 'export')}
      <header class="page-head"><div><h1>Export</h1><p class="muted">High-quality files at social media sizes. Your original photos stay untouched; exports are separate files.</p></div></header>
      <div class="grid-2">
        <form class="card" id="exForm">
          <fieldset class="seg"><legend>File type</legend><label><input type="radio" name="type" value="image/jpeg"${ext === 'jpg' ? ' checked' : ''}><span>JPEG</span></label><label><input type="radio" name="type" value="image/png"${ext === 'png' ? ' checked' : ''}><span>PNG</span></label></fieldset>
          ${ext === 'jpg' ? `<div class="field range"><label for="q">Quality <output id="qo">${Math.round(exportOpts.quality * 100)}%</output></label><input type="range" id="q" min="0.6" max="1" step="0.01" value="${exportOpts.quality}"></div>` : '<p class="muted small">PNG is lossless; files are larger.</p>'}
          <div class="field"><label for="sz">Size</label><select id="sz">${sizes.map((s) => `<option value="${s.id}"${s.id === size.id ? ' selected' : ''}>${s.label}</option>`).join('')}</select>${size.h !== fmt.h ? '<p class="hint">Different from the format you designed for: photos are re-cropped from the centre and text keeps its rules.</p>' : ''}</div>
          <div class="row gap wrap mt"><button type="button" class="btn primary large" id="exAll"${job && job.status === 'loading' ? ' disabled' : ''}>${job && job.status === 'loading' ? 'Exporting…' : `Download all ${g.slides.length} (ZIP)`}</button></div>
          ${c.exports && c.exports.length ? `<div class="callout ok mt" role="status"><strong>Exported.</strong> Last: ${U.fmtRelative(c.exports[c.exports.length - 1].date)} · ${c.exports[c.exports.length - 1].files} files · ${c.exports[c.exports.length - 1].label}. Your content project stays editable.</div>` : ''}
        </form>
        <section class="card" aria-labelledby="indH"><h2 id="indH" class="h3">Individual slides</h2>
          <ul class="ex-list">${g.slides.map((s, j) => `<li><canvas width="64" height="${Math.round(64 * size.h / size.w)}" data-exthumb="${j}" aria-hidden="true"></canvas><span class="grow small">Slide ${j + 1} · ${AI.ROLE_LABEL[s.role]}<br><span class="muted">${size.w} × ${size.h} ${ext.toUpperCase()}</span></span><button class="btn small" data-one="${j}">Download</button></li>`).join('')}</ul>
          <h3 class="h4 mt">Caption to paste</h3>
          <textarea id="capOut" rows="6" readonly>${U.esc((g.captions[g.captionIdx] || { text: '' }).text + '\n\n' + g.hashtags)}</textarea>
          <button class="btn small" id="copyCap">Copy caption</button>
        </section>
      </div></div>`,
    async mount(root) {
      const ds = V.dsFor(p, c).style;
      for (const cv of U.$$('[data-exthumb]', root)) { const s = g.slides[+cv.dataset.exthumb]; Render.draw(cv, await Media.image(s.mediaId), s, ds); }
      U.$$('input[name=type]', root).forEach((r) => r.addEventListener('change', () => { exportOpts.type = r.value; App.render(); }));
      const q = U.$('#q', root); if (q) q.addEventListener('input', () => { exportOpts.quality = +q.value; U.$('#qo', root).textContent = Math.round(q.value * 100) + '%'; });
      U.$('#sz', root).addEventListener('change', (e) => { exportOpts.size = e.target.value; App.render(); });
      const name = (j) => `${U.slug(c.title)}-${String(j + 1).padStart(2, '0')}.${ext}`;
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
        files.push({ name: 'caption.txt', data: new TextEncoder().encode((g.captions[g.captionIdx] || { text: '' }).text + '\n\n' + g.hashtags) });
        U.download(Render.zip(files), `${U.slug(c.title)}.zip`);
        return files.length - 1;
      }, (n) => { record(n); U.toast(`Downloaded ${n} slides`); }));
      U.$('#copyCap', root).addEventListener('click', async () => { try { await navigator.clipboard.writeText(U.$('#capOut', root).value); U.toast('Caption copied'); } catch { U.$('#capOut', root).select(); U.toast('Select-all done: press Cmd/Ctrl+C'); } });
    },
  };
}
