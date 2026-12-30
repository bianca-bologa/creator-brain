/* Welcome, onboarding, strategy, dashboard, projects, settings. */
'use strict';

function newDesignSystem(p, templateId, name, category) {
  const t = Data.template(templateId) || Data.TEMPLATES[0];
  const ds = { id: U.uid('ds'), name: name || t.name, category: category || 'all', templateId: t.id, parts: U.clone(t.parts || {}), style: U.clone(t.style), updated: new Date().toISOString() };
  p.designSystems.push(ds);
  if (!p.defaultDs) p.defaultDs = ds.id;
  return ds;
}

/* Version history stores section ids ('__first' for the first version) and shows them in the current language. */
function approveStrategy(p, sections, note) {
  const prev = p.strategy.versions[p.strategy.versions.length - 1];
  const changes = prev ? Data.STRATEGY_SECTIONS.filter(([k]) => JSON.stringify(prev.sections[k]) !== JSON.stringify(sections[k])).map(([k]) => k) : ['__first'];
  p.strategy.versions.push({ v: p.strategy.versions.length + 1, date: new Date().toISOString(), sections: U.clone(sections), changes, note: note || '', lang: I18n.lang });
  p.strategy.draft = null;
}
const changeLabel = (k) => (k === '__first' ? L('strategy.firstVersion') : Data.STRATEGY_SECTIONS.some(([id]) => id === k) ? L('strategy.sec.' + k) : k);

/* The demo creator comes from the active dictionary: a fictional Romanian creator in Romanian, a fictional English one in English. */
function loadDemo() {
  const p = Store.newProject();
  Object.assign(p, U.clone(Data.DEMO));
  p.id = U.uid('prj'); p.created = new Date().toISOString(); p.onboarded = true;
  p.strategy = { draft: null, versions: [] }; p.designSystems = []; p.contents = []; p.calendar = []; p.metrics = []; p.followups = [];
  approveStrategy(p, AI.sync.strategy(p), L('demo.note'));
  (I18n.val('demo.looks') || []).forEach(([tpl, name, cat]) => newDesignSystem(p, tpl, name, cat));
  Store.state.projects.push(p); Store.state.activeId = p.id; Store.save();
  return p;
}

Views.welcome = () => ({
  shell: false, title: L('welcome.title'),
  html: `<div class="solo-top row gap-s">${I18n.switcher('top')}${Theme.switcher('top')}</div><section class="welcome">
    <div class="welcome-copy">
      <p class="eyebrow">Creator Brain</p>
      <h1>${L('welcome.h1')}</h1>
      <p class="lede">${L('welcome.lede')}</p>
      <ol class="journey">${I18n.val('welcome.journey').map((x, i) => `<li><span>${i + 1}</span>${U.esc(x)}</li>`).join('')}</ol>
      <div class="row gap">
        <a class="btn primary large" href="#/onboarding/new">${L('welcome.start')}</a>
        <button class="btn ghost large" id="demoBtn">${L('welcome.demo')}</button>
      </div>
      <p class="muted small">${L('welcome.note')}</p>
    </div>
    <div class="welcome-art" aria-hidden="true">
      <canvas width="432" height="540" data-draw='${U.esc(JSON.stringify({ scene: 'pool', heading: L('sample.head'), style: Object.assign({}, Data.template('minimal-editorial').style, { position: 'top' }) }))}'></canvas>
      <canvas width="300" height="375" data-draw='${U.esc(JSON.stringify({ scene: 'sunrise', heading: L('sample.excuses'), body: L('sample.excusesBody'), style: Data.template('bold-typography').style }))}'></canvas>
    </div>
  </section>`,
  mount(root) {
    V.drawCanvases(root);
    U.$('#demoBtn', root).addEventListener('click', () => { const p = loadDemo(); U.toast(L('welcome.demoLoaded', { name: p.info.name })); App.go('#/dashboard'); });
  },
});

/* ---------------- Onboarding ---------------- */
const obSteps = () => ['project', 'creator', 'audience', 'goals', 'more', 'strategy'].map((k) => L('ob.step.' + k));
/* Field labels, hints and placeholders: ob.f.<bind>.label / .ph */
const obF = (bind, o = {}) => Object.assign({ bind, label: L(`ob.f.${bind}.label`), placeholder: I18n.opt(`ob.f.${bind}.ph`) }, o);
const OB_FIELDS = {
  1: () => [
    obF('info.name', { required: true }),
    obF('info.creator', { required: true }),
    obF('info.platform', { type: 'radios', options: ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'LinkedIn'], wide: true }),
    obF('info.handle', { optional: true }),
    obF('info.url', { optional: true }),
    obF('info.followers', { type: 'number', min: 0, optional: true, inputmode: 'numeric' }),
    obF('info.country', { optional: true }),
    obF('info.language', { optional: true }),
    obF('info.status', { type: 'radios', options: ['new', 'growing', 'established'].map((v) => ({ value: v, label: L('status.account.' + v) })), wide: true }),
  ],
  2: () => [
    obF('profile.enjoy', { type: 'textarea', rows: 6, wide: true }),
    obF('profile.different', { type: 'textarea', optional: true }),
    obF('profile.topics', { type: 'textarea', optional: true }),
    obF('profile.camera', { type: 'textarea', optional: true }),
    obF('profile.refuse', { type: 'textarea', optional: true }),
    obF('profile.values', { type: 'textarea', optional: true }),
    obF('profile.personality', { type: 'textarea', optional: true }),
    obF('profile.style', { type: 'textarea', optional: true, wide: true }),
  ],
  3: () => [
    obF('audience.ideal', { type: 'textarea', rows: 3, wide: true }),
    obF('audience.age', { optional: true }),
    obF('audience.gender', { optional: true }),
    obF('audience.location', { optional: true }),
    obF('audience.interests', { optional: true }),
    obF('audience.problems', { type: 'textarea', optional: true }),
    obF('audience.aspirations', { type: 'textarea', optional: true }),
    obF('audience.follow', { type: 'textarea', optional: true }),
    obF('audience.community', { type: 'textarea', optional: true }),
  ],
  4: () => [
    obF('objectives.followerTarget', { type: 'number', min: 0, optional: true }),
    obF('objectives.followerDate', { type: 'date', optional: true }),
    obF('objectives.incomeTarget', { type: 'number', min: 0, optional: true }),
    obF('objectives.incomeDate', { type: 'date', optional: true }),
    obF('objectives.monetisation', { type: 'textarea', optional: true, wide: true }),
    obF('objectives.partners', { type: 'textarea', optional: true }),
    obF('objectives.industries', { type: 'textarea', optional: true }),
    obF('objectives.other', { type: 'textarea', optional: true, wide: true }),
  ],
};


/* Shared frame for onboarding steps 1-6: header (logo, language, theme), step indicator, and an action bar
   (Back / Save and exit / primary) that is sticky at the bottom of the screen on phones. */
function obHead(p, step) {
  const editing = !!p.onboarded;
  return `<header class="ob-head"><a class="brand" href="${editing ? '#/dashboard' : '#/welcome'}"><span class="logo" aria-hidden="true"></span><span>Creator Brain</span></a><div class="row gap">${I18n.switcher('top')}${Theme.switcher('top')}${editing && step < 6 ? `<a class="btn ghost small" href="#/dashboard">${L('ob.doneEditing')}</a>` : ''}</div></header>`;
}
function obIndicator(p, step) {
  const hasApproved = p.strategy.versions.length > 0;
  return `<ol class="ob-steps" aria-label="${U.esc(L('ob.progress'))}">${obSteps().map((s, i) => {
    const n = i + 1;
    const reach = n !== step && (n < 6 ? n <= Math.max(p.obStep || 1, step === 6 ? 5 : 0) : p.onboarded && !hasApproved);
    const href = n < 6 ? `#/onboarding/${n}` : '#/strategy?first=1';
    return `<li class="${n === step ? 'on' : n < step ? 'done' : ''}"${n === step ? ' aria-current="step"' : ''}>${reach ? `<a href="${href}">` : '<span>'}<b>${n}</b>${s}${reach ? '</a>' : '</span>'}</li>`;
  }).join('')}</ol>`;
}
/* opts: back (href), primary (html for the main button) */
function obBar(opts) {
  return `<div class="ob-bar" role="group" aria-label="${U.esc(L('ob.actions'))}">
    <a class="btn ghost ob-back" href="${opts.back}">${L('common.back')}</a>
    <span class="muted small saved-note" aria-live="polite">${L('common.savedAuto')}</span>
    <button type="button" class="btn ghost ob-exit" data-ob-exit>${L('ob.saveExit')}</button>
    ${opts.primary}
  </div>`;
}
function obBindExit(root, p) {
  U.$$('[data-ob-exit]', root).forEach((b) => b.addEventListener('click', () => {
    Store.save(); U.toast(L('ob.exitSaved')); App.go(p.onboarded ? '#/dashboard' : '#/welcome');
  }));
}

Views.onboarding = (parts) => {
  if (parts[0] === 'new') {
    const open = Store.state.projects.find((x) => !x.onboarded);
    if (open) { Store.state.activeId = open.id; Store.save(); return { redirect: `#/onboarding/${open.obStep || 1}` }; }
    const p = Store.newProject();
    Store.state.projects.push(p); Store.state.activeId = p.id; Store.save();
    return { redirect: '#/onboarding/1' };
  }
  const p = Store.project();
  if (!p) return { redirect: '#/onboarding/new' };
  const step = Math.min(5, Math.max(1, Number(parts[0]) || p.obStep || 1));
  p.obStep = Math.max(p.obStep || 1, step);
  const editing = p.onboarded;
  const h = L(`ob.intro.${step}.h`), sub = L(`ob.intro.${step}.sub`);
  let body;
  if (step < 5) {
    body = `<div class="form-grid">${OB_FIELDS[step](p).map((f) => U.field(Object.assign({ value: U.getPath(p, f.bind) }, f))).join('')}</div>`;
  } else {
    const job = Jobs.get('followups:' + p.id);
    const fq = (p.followups || []).filter((q) => !q.skipped);
    body = `<div class="form-grid">${U.field({ bind: 'extra', label: L('ob.f.extra.label'), type: 'textarea', rows: 6, wide: true, value: p.extra, optional: true, placeholder: L('ob.f.extra.ph') })}</div>
      <section class="followups" aria-labelledby="fuh">
        <div class="row between"><h2 id="fuh" class="h3">${L('ob.fu.title')} <span class="tag ai">${L('common.ai')}</span></h2><button class="btn small ghost" id="askAgain">${L('ob.fu.again')}</button></div>
        <p class="muted small">${L('ob.fu.hint')}</p>
        ${job && job.status === 'loading' ? V.loading(L('ob.fu.loading')) : job && job.status === 'error' ? V.error(job.error, 'followups') : fq.length ? fq.map((q) => `<div class="followup"><label for="fu_${q.id}">${U.esc(q.q)}</label><textarea id="fu_${q.id}" rows="2" data-fu="${q.id}">${U.esc(q.a)}</textarea><button class="btn small ghost" data-skip="${q.id}">${L('common.skip')}</button></div>`).join('') : `<p class="muted">${L('ob.fu.none')}</p>`}
      </section>`;
  }
  const nextLabel = L(step === 5 ? (editing ? 'ob.saveReview' : 'ob.create') : 'common.continue');
  return {
    shell: false, title: L('ob.title'),
    html: `<div class="onboarding">
      ${obHead(p, step)}
      ${obIndicator(p, step)}
      <form class="ob-card" id="obForm" novalidate>
        <p class="eyebrow">${L('ob.stepOf', { step, total: 6 })}</p>
        <h1>${h}</h1><p class="lede">${sub}</p>
        ${body}
        ${obBar({ back: step > 1 ? `#/onboarding/${step - 1}` : editing ? '#/dashboard' : '#/welcome', primary: `<button type="submit" class="btn primary ob-primary">${nextLabel}</button>` })}
      </form>
    </div>`,
    mount(root) {
      const form = U.$('#obForm', root);
      U.bindForm(form, p, () => Store.save());
      obBindExit(root, p);
      if (step === 5) {
        const run = () => Jobs.run('followups:' + p.id, () => AI.followups(p), (q) => { p.followups = q; });
        if (!p.followups || !p.followups.length) { if (!Jobs.get('followups:' + p.id)) run(); }
        U.$('#askAgain', root).addEventListener('click', (e) => { e.preventDefault(); run(); });
        U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); run(); }));
        U.$$('[data-fu]', root).forEach((t) => t.addEventListener('input', () => { p.followups.find((q) => q.id === t.dataset.fu).a = t.value; Store.save(); }));
        U.$$('[data-skip]', root).forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); p.followups.find((q) => q.id === b.dataset.skip).skipped = true; Store.save(); App.render(); }));
      }
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (step === 1) {
          const bad = [];
          if (!String(p.info.name || '').trim()) bad.push(U.fieldError('info.name', L('ob.err.name')));
          if (!String(p.info.creator || '').trim()) bad.push(U.fieldError('info.creator', L('ob.err.creator')));
          if (p.info.followers !== '' && p.info.followers != null && (isNaN(p.info.followers) || p.info.followers < 0)) bad.push(U.fieldError('info.followers', L('ob.err.followers')));
          if (bad.length) { bad[0].focus(); return; }
        }
        if (step === 4) {
          const o = p.objectives;
          if (o.followerTarget && o.followerDate && new Date(o.followerDate) < new Date()) { U.fieldError('objectives.followerDate', L('ob.err.future')).focus(); return; }
          if (o.followerTarget && Number(o.followerTarget) <= Number(p.info.followers || 0)) { U.fieldError('objectives.followerTarget', L('ob.err.target', { n: Number(p.info.followers) || 0 })).focus(); return; }
        }
        Store.save();
        if (step < 5) { App.go(`#/onboarding/${step + 1}`); return; }
        (p.followups || []).forEach((q) => { if (q.a && q.id === 'refuse' && !p.profile.refuse) p.profile.refuse = q.a; if (q.a && q.id === 'style' && !p.profile.style) p.profile.style = q.a; if (q.a && q.id === 'problems' && !p.audience.problems) p.audience.problems = q.a; });
        const wasOnboarded = p.onboarded;
        p.onboarded = true; Store.save();
        if (wasOnboarded && p.strategy.versions.length) { U.toast(L('ob.savedToast')); App.go('#/strategy'); }
        else App.go('#/strategy?first=1');
      });
    },
  };
};

/* ---------------- Strategy ---------------- */
let strategyEditing = null;
Views.strategy = (parts, q) => {
  const p = Store.project();
  const st = p.strategy;
  const last = st.versions[st.versions.length - 1];
  const job = Jobs.get('strategy:' + p.id);
  const gen = () => Jobs.run('strategy:' + p.id, () => AI.strategy(p), (s) => { st.draft = { sections: s, generated: new Date().toISOString() }; });
  if (!st.draft && !last && !job) { setTimeout(gen, 0); }
  const first = !last; /* no approved version yet: this is still onboarding step 6 */
  /* Step 6 of onboarding wears the same frame as steps 1-5, in every state (loading, error, draft). */
  const frame = (inner, bar) => `<div class="onboarding wide">${obHead(p, 6)}${obIndicator(p, 6)}${inner}${bar}</div>`;
  const barBack = '#/onboarding/5';
  if (job && job.status === 'loading') {
    const inner = `<div class="page narrow"><p class="eyebrow">${L('ob.stepOf', { step: 6, total: 6 })}</p><h1>${L('strategy.creating')}</h1>${V.loading(L('strategy.loading'))}<div class="skeleton-doc">${'<div class="sk"></div>'.repeat(6)}</div></div>`;
    if (!first) return { title: L('strategy.title'), nav: 'strategy', html: `<div class="page narrow"><h1>${L('strategy.creating')}</h1>${V.loading(L('strategy.loading'))}<div class="skeleton-doc">${'<div class="sk"></div>'.repeat(6)}</div></div>` };
    return { title: L('strategy.title'), shell: false, html: frame(inner, obBar({ back: barBack, primary: `<button type="button" class="btn primary ob-primary" disabled aria-busy="true">${L('strategy.creatingShort')}</button>` })), mount(root) { obBindExit(root, p); } };
  }
  if (job && job.status === 'error' && !st.draft && !last) {
    const inner = `<div class="page narrow">${first ? `<p class="eyebrow">${L('ob.stepOf', { step: 6, total: 6 })}</p>` : ''}<h1>${L('strategy.h1')}</h1>${V.error(job.error, 'strategy')}<p class="muted">${L('strategy.answersSaved')}</p></div>`;
    const mount = (root) => { U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen)); obBindExit(root, p); };
    if (!first) return { title: L('strategy.title'), nav: 'strategy', html: inner, mount };
    return { title: L('strategy.title'), shell: false, html: frame(inner, obBar({ back: barBack, primary: `<button type="button" class="btn primary ob-primary" data-retry>${L('common.retry')}</button>` })), mount };
  }
  if (!st.draft && !last) {
    const inner = `<div class="page narrow">${V.loading(L('strategy.starting'))}</div>`;
    return { title: L('strategy.title'), shell: false, html: frame(inner, obBar({ back: barBack, primary: `<button type="button" class="btn primary ob-primary" disabled>${L('strategy.creatingShort')}</button>` })), mount(root) { obBindExit(root, p); } };
  }
  const sections = st.draft ? st.draft.sections : last.sections;
  const status = st.draft ? (last ? `<span class="badge warn">${LH('strategy.unapproved', { v: last.v })}</span>` : `<span class="badge warn">${L('strategy.draft')}</span>`) : `<span class="badge ok">${LH('strategy.approvedBadge', { v: last.v, date: U.fmtDate(last.date) })}</span>`;
  const justApproved = q.approved === '1';
  /* Section titles are UI labels (current language); the section text keeps the language it was generated in. */
  const sectionHtml = Data.STRATEGY_SECTIONS.map(([k, title], i) => {
    const s = sections[k];
    const editing = strategyEditing === k;
    return `<section class="doc-section" id="sec-${k}" aria-labelledby="h-${k}">
      <div class="row between"><h2 id="h-${k}" class="h3"><span class="num">${i + 1}</span>${U.esc(title)}</h2>${editing ? '' : `<button class="btn small ghost" data-edit="${k}" aria-label="${U.esc(L('strategy.editSection', { title }))}">${L('common.edit')}</button>`}</div>
      ${editing ? `<form class="edit-sec" data-form="${k}">
          ${s.said !== '' || k === 'audience' ? `<label for="es_said">${L('strategy.youSaid')} <span class="opt">${L('strategy.youSaidHint')}</span></label><textarea id="es_said" name="said" rows="4">${U.esc(s.said)}</textarea>` : ''}
          <label for="es_body">${L('strategy.text')}</label><textarea id="es_body" name="body" rows="6">${U.esc(s.body)}</textarea>
          ${s.hypothesis !== '' ? `<label for="es_hyp">${L('strategy.aiHyp')}</label><textarea id="es_hyp" name="hypothesis" rows="3">${U.esc(s.hypothesis)}</textarea>` : ''}
          <div class="row gap"><button class="btn primary small" type="submit">${L('strategy.saveSection')}</button><button class="btn ghost small" type="button" data-cancel>${L('common.cancel')}</button></div>
        </form>`
        : `${s.said ? `<div class="fact"><span class="tag fact-tag">${L('strategy.youSaid')}</span>${V.md(s.said)}</div>` : ''}${s.body ? `<div class="prose">${V.md(s.body)}</div>` : ''}${s.hypothesis ? `<div class="hypo"><span class="tag ai">${L('strategy.aiHyp')}</span>${V.md(s.hypothesis)}</div>` : ''}`}
    </section>`;
  }).join('');
  const docHtml = `<div class="page doc">
    ${first ? `<p class="eyebrow">${L('ob.stepOf', { step: 6, total: 6 })}</p>` : ''}
    <header class="page-head">
      <div><h1>${L('strategy.h1')}</h1><p class="muted">${U.esc(p.info.name)} · ${status}</p></div>
      <div class="row gap wrap">
        <button class="btn ghost" id="regen">${L('common.regenerate')}</button>
        ${st.draft && !first ? `<button class="btn primary" id="approve">${L('strategy.approve')}</button>` : ''}
      </div>
    </header>
    ${justApproved ? `<div class="callout ok" role="status"><strong>${L('strategy.approvedTitle')}</strong> ${L('strategy.approvedText')} <div class="row gap mt"><a class="btn primary small" href="#/brand">${L('strategy.firstLook')}</a><a class="btn ghost small" href="#/dashboard">${L('strategy.toDashboard')}</a></div></div>` : ''}
    ${st.draft && !last ? `<div class="callout">${LH('strategy.reviewHint', { said: I18n.raw(`<span class="tag fact-tag">${U.esc(L('strategy.youSaid'))}</span>`), hyp: I18n.raw(`<span class="tag ai">${U.esc(L('strategy.aiHyp'))}</span>`) })}</div>` : ''}
    ${job && job.status === 'error' ? V.error(job.error, 'strategy') : ''}
    <div class="doc-layout">
      <nav class="toc" aria-label="${U.esc(L('strategy.sections'))}">${Data.STRATEGY_SECTIONS.map(([k, t], i) => `<a href="#/strategy" data-jump="sec-${k}">${i + 1}. ${U.esc(t)}</a>`).join('')}</nav>
      <div>${sectionHtml}
        <details class="history"><summary>${L('strategy.history', { n: st.versions.length })}</summary>
          ${st.versions.length ? `<ol class="versions">${st.versions.slice().reverse().map((v) => `<li><strong>v${v.v}</strong> · ${U.esc(I18n.dateTime(v.date))}<br><span class="muted small">${LH('strategy.changed', { x: v.changes.map(changeLabel).join(', ') })}</span></li>`).join('')}</ol>` : `<p class="muted">${L('strategy.noVersions')}</p>`}
        </details>
      </div>
    </div>
  </div>`;
  const html = first ? frame(docHtml, obBar({ back: barBack, primary: `<button type="button" class="btn primary ob-primary" id="approve">${L('strategy.approveContinue')}</button>` })) : docHtml;
  return {
    title: L('strategy.title'), shell: !first, nav: 'strategy', html,
    mount(root) {
      obBindExit(root, p);
      U.$$('[data-jump]', root).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); const t = document.getElementById(a.dataset.jump); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); }));
      U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen));
      U.$$('[data-edit]', root).forEach((b) => b.addEventListener('click', () => { strategyEditing = b.dataset.edit; App.render(); setTimeout(() => { const t = U.$('#es_body'); t && t.focus(); }, 0); }));
      U.$$('[data-cancel]', root).forEach((b) => b.addEventListener('click', () => { strategyEditing = null; App.render(); }));
      U.$$('[data-form]', root).forEach((f) => f.addEventListener('submit', (e) => {
        e.preventDefault();
        const k = f.dataset.form;
        if (!st.draft) st.draft = { sections: U.clone(last.sections), generated: new Date().toISOString() };
        const fd = new FormData(f);
        ['said', 'body', 'hypothesis'].forEach((n) => { if (fd.has(n)) st.draft.sections[k][n] = fd.get(n); });
        strategyEditing = null; Store.save(); App.render(); U.toast(L('strategy.sectionSaved'));
      }));
      const ap = U.$('#approve', root);
      if (ap) ap.addEventListener('click', () => { approveStrategy(p, st.draft.sections); Store.save(); App.go('#/strategy?approved=1'); });
      U.$('#regen', root).addEventListener('click', () => {
        if (!confirm(L('strategy.regenConfirm'))) return;
        gen();
      });
    },
  };
};

/* ---------------- Dashboard ---------------- */
Views.dashboard = () => {
  const p = Store.project();
  const last = p.strategy.versions[p.strategy.versions.length - 1];
  const steps = [
    [L('dash.step.profile'), true, '#/onboarding/2'],
    [L(last ? 'dash.step.strategy' : 'dash.step.strategyReview'), !!last, last ? '#/strategy' : '#/strategy?first=1'],
    [L('dash.step.look'), p.designSystems.length > 0, '#/brand'],
    [L('dash.step.content'), p.contents.some((c) => c.generated), '#/new'],
  ];
  const done = steps.filter((s) => s[1]).length;
  const recent = p.contents.slice().sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 4);
  const pillars = last ? last.sections.pillars.pillars || [] : [];
  return {
    title: L('nav.dashboard'),
    html: `<div class="page">
      <header class="page-head">
        <div><p class="eyebrow">${U.esc(p.info.platform)}${p.info.handle ? ' · @' + U.esc(p.info.handle) : ''} · ${followersLabel(p.info.followers)}</p><h1>${U.esc(p.info.name)}</h1></div>
        <a class="btn primary large" href="#/new">${L('common.createContent')}</a>
      </header>
      ${done < steps.length ? `<section class="card setup" aria-labelledby="setupH"><div class="row between"><h2 id="setupH" class="h3">${L('dash.finish')}</h2><span class="muted small">${L('dash.doneOf', { done, total: steps.length })}</span></div>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="${U.esc(L('dash.progress'))}"><span data-w="${Math.round((done / steps.length) * 100)}"></span></div>
        <ul class="checklist">${steps.map(([l, ok, href]) => `<li class="${ok ? 'ok' : ''}"><span class="check" aria-hidden="true"></span>${ok ? `<span>${l}</span>` : `<a href="${href}">${l}</a>`}<span class="sr-only"> (${L(ok ? 'dash.done' : 'dash.todo')})</span></li>`).join('')}</ul></section>` : ''}
      <div class="grid-2">
        <section class="card" aria-labelledby="recentH">
          <div class="row between"><h2 id="recentH" class="h3">${L('dash.recent')}</h2><a href="#/studio" class="small">${L('dash.allContent')}</a></div>
          ${recent.length ? `<ul class="content-list">${recent.map((c) => `<li><a href="${resumeHref(c)}" class="content-row"><canvas width="72" height="90" data-draw='${JSON.stringify({ content: c.id, slide: 0 })}' aria-hidden="true"></canvas><span><strong>${U.esc(c.title)}</strong><span class="muted small">${U.esc(Data.format(c.format).label)} · ${statusLabel(c)} · ${U.fmtRelative(c.updated)}</span></span></a></li>`).join('')}</ul>`
            : `<p class="muted">${L('dash.nothing')}</p><a class="btn small" href="#/new">${L('dash.firstPost')}</a>`}
        </section>
        <section class="card" aria-labelledby="stratH">
          <div class="row between"><h2 id="stratH" class="h3">${L('dash.strategy')}</h2><a href="${last ? '#/strategy' : '#/strategy?first=1'}" class="small">${last ? L('dash.openV', { v: last.v }) : L('dash.review')}</a></div>
          ${last ? `<div class="prose small-prose">${V.md(last.sections.positioning.body.split('\n')[0])}</div><h3 class="h4">${L('common.pillars')}</h3><ul class="pillars">${pillars.map((x) => `<li><span class="bar" data-w="${x.share}"></span><span>${U.esc(x.name)}</span><span class="muted small">${x.share}%</span></li>`).join('')}</ul>` : `<p class="muted">${L('dash.notApproved')}</p><a class="btn small primary" href="#/strategy?first=1">${L('dash.reviewStrategy')}</a>`}
        </section>
      </div>
      <section class="card" aria-labelledby="dsH">
        <div class="row between"><h2 id="dsH" class="h3">${L('look.plural')}</h2><a href="#/brand" class="small">${L('dash.manage')}</a></div>
        ${p.designSystems.length ? `<div class="ds-strip">${p.designSystems.map((d) => `<a href="#/brand/edit/${d.id}" class="ds-mini"><canvas width="120" height="150" data-draw='${U.esc(JSON.stringify({ scene: 'pool', heading: L('sample.short'), ds: d.id }))}' aria-hidden="true"></canvas><span>${U.esc(d.name)}${d.id === p.defaultDs ? ` <span class="tag">${L('look.default')}</span>` : ''}</span></a>`).join('')}</div>` : `<p class="muted">${L('dash.noLook')}</p><a class="btn small" href="#/brand">${L('dash.createLook')}</a>`}
      </section>
    </div>`,
    mount(root) { V.drawCanvases(root); U.$$('[data-w]', root).forEach((e) => { e.style.width = e.dataset.w + '%'; }); },
  };
};
function statusLabel(c) { return L(c.status === 'exported' ? 'status.exported' : c.generated ? 'status.ready' : 'status.draft'); }
const followersLabel = (f) => (f === '' || f == null || isNaN(f) ? L('common.followersUnknown') : L('common.followers', { n: Number(f) }));
function resumeHref(c) { return c.generated ? `#/c/${c.id}/editor` : c.angle ? `#/c/${c.id}/generate` : c.story && c.story.story ? `#/c/${c.id}/angles` : `#/c/${c.id}/story`; }

/* ---------------- Projects ---------------- */
Views.projects = () => {
  const ps = Store.state.projects.filter((x) => x.onboarded);
  return {
    title: L('nav.projects'), shell: ps.length > 0,
    html: `<div class="page">
      <header class="page-head"><div><h1>${L('nav.projects')}</h1><p class="muted">${L('projects.lede')}</p></div><a class="btn primary" href="#/onboarding/new">${L('projects.new')}</a></header>
      <div class="project-grid">${ps.map((x) => `<article class="card project${x.id === Store.state.activeId ? ' current' : ''}">
          <p class="eyebrow">${U.esc(x.info.platform)} · ${U.esc(I18n.opt('status.account.' + (x.info.status || 'new')) || x.info.status)}</p>
          <h2 class="h3">${U.esc(x.info.name)}</h2>
          <p class="muted small">${followersLabel(x.info.followers)} · ${L('projects.posts', { n: x.contents.length })} · ${L('projects.looks', { n: x.designSystems.length })} · ${x.strategy.versions.length ? L('projects.strategyV', { v: x.strategy.versions.length }) : L('projects.strategyNone')}</p>
          <div class="row gap wrap"><button class="btn small primary" data-open="${x.id}">${L(x.id === Store.state.activeId ? 'projects.openCurrent' : 'common.open')}</button><button class="btn small ghost" data-rename="${x.id}">${L('common.rename')}</button><button class="btn small ghost danger" data-del="${x.id}">${L('common.delete')}</button></div>
        </article>`).join('')}
        <a class="card project new" href="#/onboarding/new"><span class="plus" aria-hidden="true">+</span>${L('projects.new')}</a>
      </div></div>`,
    mount(root) {
      U.$$('[data-open]', root).forEach((b) => b.addEventListener('click', () => { Store.state.activeId = b.dataset.open; Store.save(); App.go('#/dashboard'); }));
      U.$$('[data-rename]', root).forEach((b) => b.addEventListener('click', () => { const x = Store.state.projects.find((y) => y.id === b.dataset.rename); const n = prompt(L('projects.namePrompt'), x.info.name); if (n && n.trim()) { x.info.name = n.trim(); Store.save(); App.render(); } }));
      U.$$('[data-del]', root).forEach((b) => b.addEventListener('click', () => {
        const x = Store.state.projects.find((y) => y.id === b.dataset.del);
        if (!confirm(L('projects.delConfirm', { name: x.info.name }))) return;
        x.contents.forEach((c) => c.media.forEach((m) => Media.del(m.id)));
        Store.state.projects = Store.state.projects.filter((y) => y.id !== x.id);
        if (Store.state.activeId === x.id) Store.state.activeId = (Store.state.projects.find((y) => y.onboarded) || {}).id || null;
        Store.save(); U.toast(L('projects.deleted')); App.render();
      }));
    },
  };
};

/* ---------------- Settings ---------------- */
Views.settings = () => {
  const s = Store.state.settings;
  const dict = [['auto', L('settings.dictAuto')], ['ro-RO', L('settings.lang.ro')], ['en-GB', L('settings.lang.enGB')], ['en-US', L('settings.lang.enUS')], ['de-DE', L('settings.lang.de')], ['fr-FR', L('settings.lang.fr')], ['es-ES', L('settings.lang.es')], ['it-IT', L('settings.lang.it')]];
  return {
    title: L('nav.settings'), shell: !!Store.project(),
    html: `<div class="page narrow">
      <h1>${L('nav.settings')}</h1>
      <section class="card" aria-labelledby="lgH">
        <h2 id="lgH" class="h3">${L('lang.label')}</h2>
        <div class="row between wrap gap"><span>${L('settings.appLang')}</span>${I18n.switcher('settings')}</div>
        <p class="muted small">${L('settings.langHint')}</p>
      </section>
      <section class="card" aria-labelledby="apH">
        <h2 id="apH" class="h3">${L('settings.appearance')}</h2>
        <div class="row between wrap gap"><span>${L('theme.label')}</span>${Theme.switcher('settings')}</div>
      </section>
      <section class="card" aria-labelledby="vH">
        <h2 id="vH" class="h3">${L('settings.voice')}</h2>
        <p class="muted">${L('settings.voiceText')} ${Speech.supported ? '' : `<strong>${L('settings.voiceUnsupported')}</strong>`}</p>
        <div class="field"><label for="dl">${L('settings.dictLang')}</label><select id="dl">${dict.map(([v, l]) => `<option value="${v}"${(s.dictationLang || 'auto') === v ? ' selected' : ''}>${U.esc(l)}</option>`).join('')}</select><p class="hint">${LH('settings.dictNow', { lang: Speech.lang() })}</p></div>
        <div class="callout">${L('settings.voicePrivacy')}</div>
      </section>
      <section class="card" aria-labelledby="aiH">
        <h2 id="aiH" class="h3">${L('common.ai')}</h2>
        <div class="callout">${L('settings.mockText')}</div>
        <label class="switch-row"><input type="checkbox" id="lat"${s.latency ? ' checked' : ''}> <span>${L('settings.latency')}</span></label>
        <label class="switch-row"><input type="checkbox" id="err"${s.simulateError ? ' checked' : ''}> <span>${L('settings.errors')}</span></label>
      </section>
      <section class="card" aria-labelledby="dataH">
        <h2 id="dataH" class="h3">${L('settings.data')}</h2>
        <p class="muted">${L('settings.dataText')}</p>
        <div class="row gap wrap"><button class="btn" id="demo">${L('settings.addDemo')}</button><button class="btn" id="export">${L('settings.export')}</button><button class="btn danger" id="reset">${L('settings.reset')}</button></div>
      </section>
    </div>`,
    mount(root) {
      U.$('#dl', root).addEventListener('change', (e) => { s.dictationLang = e.target.value; Store.save(); App.render(); });
      U.$('#lat', root).addEventListener('change', (e) => { s.latency = e.target.checked; Store.save(); });
      U.$('#err', root).addEventListener('change', (e) => { s.simulateError = e.target.checked; Store.save(); U.toast(L(e.target.checked ? 'settings.errorsOn' : 'settings.errorsOff')); });
      U.$('#demo', root).addEventListener('click', () => { loadDemo(); U.toast(L('settings.demoAdded')); App.go('#/dashboard'); });
      U.$('#export', root).addEventListener('click', () => U.download(new Blob([JSON.stringify(Store.state, null, 2)], { type: 'application/json' }), `creator-brain-${L('settings.exportFile')}.json`));
      U.$('#reset', root).addEventListener('click', async () => { if (!confirm(L('settings.resetConfirm'))) return; await Store.reset(); App.go('#/welcome'); });
    },
  };
};
