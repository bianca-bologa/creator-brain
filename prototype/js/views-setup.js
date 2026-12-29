/* Welcome, onboarding, strategy, dashboard, projects, settings. */
'use strict';

function newDesignSystem(p, templateId, name, category) {
  const t = Data.template(templateId) || Data.TEMPLATES[0];
  const ds = { id: U.uid('ds'), name: name || t.name, category: category || 'All content', templateId: t.id, parts: U.clone(t.parts || {}), style: U.clone(t.style), updated: new Date().toISOString() };
  p.designSystems.push(ds);
  if (!p.defaultDs) p.defaultDs = ds.id;
  return ds;
}

function approveStrategy(p, sections, note) {
  const prev = p.strategy.versions[p.strategy.versions.length - 1];
  const changes = prev ? Data.STRATEGY_SECTIONS.filter(([k]) => JSON.stringify(prev.sections[k]) !== JSON.stringify(sections[k])).map(([, t]) => t) : ['First version'];
  p.strategy.versions.push({ v: p.strategy.versions.length + 1, date: new Date().toISOString(), sections: U.clone(sections), changes, note: note || '' });
  p.strategy.draft = null;
}

function loadDemo() {
  const p = Store.newProject();
  Object.assign(p, U.clone(Data.DEMO));
  p.id = U.uid('prj'); p.created = new Date().toISOString(); p.onboarded = true;
  p.strategy = { draft: null, versions: [] }; p.designSystems = []; p.contents = []; p.calendar = []; p.metrics = []; p.followups = [];
  approveStrategy(p, AI.sync.strategy(p), 'Demo project');
  newDesignSystem(p, 'minimal-editorial', 'Maya Editorial', 'Motivational and storytelling');
  newDesignSystem(p, 'playful', 'Funny motherhood', 'Humour');
  newDesignSystem(p, 'sporty', 'Race day', 'Sports');
  Store.state.projects.push(p); Store.state.activeId = p.id; Store.save();
  return p;
}

Views.welcome = () => ({
  shell: false, title: 'Welcome',
  html: `<div class="solo-top">${Theme.switcher('top')}</div><section class="welcome">
    <div class="welcome-copy">
      <p class="eyebrow">Creator Brain</p>
      <h1>Your strategist, creative director and copywriter, in one studio.</h1>
      <p class="lede">Go from a photo and the story behind it to a strategic, on-brand post that sounds like you — and that has a reason to exist.</p>
      <ol class="journey">${['Create your project', 'Define your strategy', 'Create your look', 'Create, generate, edit', 'Preview and export'].map((s, i) => `<li><span>${i + 1}</span>${s}</li>`).join('')}</ol>
      <div class="row gap">
        <a class="btn primary large" href="#/onboarding/new">Create your first project</a>
        <button class="btn ghost large" id="demoBtn">Explore with a demo creator</button>
      </div>
      <p class="muted small">Prototype · data stays in this browser · AI runs in a clearly labelled mock mode.</p>
    </div>
    <div class="welcome-art" aria-hidden="true">
      <canvas width="432" height="540" data-draw='${JSON.stringify({ scene: 'pool', heading: '6 AM. No motivation. *Still showed up.*', style: Object.assign({}, Data.template('minimal-editorial').style, { position: 'top' }) })}'></canvas>
      <canvas width="300" height="375" data-draw='${JSON.stringify({ scene: 'sunrise', heading: 'MY EXCUSES: *14*', body: 'My swims: 1', style: Data.template('bold-typography').style })}'></canvas>
    </div>
  </section>`,
  mount(root) {
    V.drawCanvases(root);
    U.$('#demoBtn', root).addEventListener('click', () => { loadDemo(); U.toast('Demo project loaded: Maya Lind – Instagram'); App.go('#/dashboard'); });
  },
});

/* ---------------- Onboarding ---------------- */
const OB_STEPS = ['Project', 'Creator', 'Audience', 'Goals', 'More', 'Strategy'];
const OB_FIELDS = {
  1: (p) => [
    { bind: 'info.name', label: 'Project name', required: true, placeholder: 'e.g. Maya Lind – Instagram' },
    { bind: 'info.creator', label: 'Creator or brand name', required: true, placeholder: 'e.g. Maya Lind' },
    { bind: 'info.platform', label: 'Social platform', type: 'radios', options: ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'LinkedIn'], wide: true },
    { bind: 'info.handle', label: 'Handle', optional: true, placeholder: 'maya.moves.mom' },
    { bind: 'info.url', label: 'Account URL', optional: true, placeholder: 'instagram.com/maya.moves.mom' },
    { bind: 'info.followers', label: 'Current followers', type: 'number', min: 0, optional: true, placeholder: '690', inputmode: 'numeric' },
    { bind: 'info.country', label: 'Country', optional: true, placeholder: 'Romania' },
    { bind: 'info.language', label: 'Primary language', optional: true, placeholder: 'English' },
    { bind: 'info.status', label: 'Account status', type: 'radios', options: [{ value: 'new', label: 'New' }, { value: 'growing', label: 'Growing' }, { value: 'established', label: 'Established' }], wide: true },
  ],
  2: () => [
    { bind: 'profile.enjoy', label: 'What content do you enjoy making, and what are you naturally good at?', type: 'textarea', rows: 6, wide: true, placeholder: 'I enjoy running, cycling, swimming, travelling with my kids, doing funny things with my children, sharing the reality of motherhood…' },
    { bind: 'profile.different', label: 'What makes you different?', type: 'textarea', optional: true },
    { bind: 'profile.topics', label: 'What topics do you enjoy discussing?', type: 'textarea', optional: true },
    { bind: 'profile.camera', label: 'What are you comfortable showing on camera?', type: 'textarea', optional: true },
    { bind: 'profile.refuse', label: 'What content do you refuse to create?', type: 'textarea', optional: true },
    { bind: 'profile.values', label: 'Your personal values', type: 'textarea', optional: true },
    { bind: 'profile.personality', label: 'How would you describe your personality?', type: 'textarea', optional: true },
    { bind: 'profile.style', label: 'Your preferred communication style', type: 'textarea', optional: true, wide: true },
  ],
  3: () => [
    { bind: 'audience.ideal', label: 'Who is your ideal audience?', type: 'textarea', rows: 3, wide: true, placeholder: 'Women and moms 28–42 who used to be active and want to feel like themselves again' },
    { bind: 'audience.age', label: 'Age range', optional: true, placeholder: '28–42' },
    { bind: 'audience.gender', label: 'Gender', optional: true },
    { bind: 'audience.location', label: 'Geographic location', optional: true },
    { bind: 'audience.interests', label: 'Interests', optional: true },
    { bind: 'audience.problems', label: 'Problems and frustrations', type: 'textarea', optional: true },
    { bind: 'audience.aspirations', label: 'Aspirations', type: 'textarea', optional: true },
    { bind: 'audience.follow', label: 'What content would make them follow you?', type: 'textarea', optional: true },
    { bind: 'audience.community', label: 'What kind of community do you want to create?', type: 'textarea', optional: true },
  ],
  4: () => [
    { bind: 'objectives.followerTarget', label: 'Follower target', type: 'number', min: 0, optional: true, placeholder: '50000' },
    { bind: 'objectives.followerDate', label: 'By when', type: 'date', optional: true },
    { bind: 'objectives.incomeTarget', label: 'Monthly income target (EUR)', type: 'number', min: 0, optional: true, placeholder: '8000' },
    { bind: 'objectives.incomeDate', label: 'By when', type: 'date', optional: true },
    { bind: 'objectives.monetisation', label: 'Monetisation objectives', type: 'textarea', optional: true, wide: true },
    { bind: 'objectives.partners', label: 'Desired brand partnerships', type: 'textarea', optional: true, placeholder: 'Sportswear, nutrition, family travel brands…' },
    { bind: 'objectives.industries', label: 'Preferred industries', type: 'textarea', optional: true },
    { bind: 'objectives.other', label: 'Other business objectives', type: 'textarea', optional: true, wide: true },
  ],
};
const OB_INTRO = {
  1: ['Tell us about the account', 'One project is one account or brand. You can create more later; each keeps its own strategy and design.'],
  2: ['Who you are as a creator', 'Write like you talk. Only the first question matters now — skip anything you are unsure about and edit it later.'],
  3: ['Who you create for', 'What you write here is treated as fact. Anything the AI adds is marked as a hypothesis.'],
  4: ['Where you want to go', 'Goals are checked for realism. Nothing here is a promise — the AI names assumptions and dependencies.'],
  5: ['Anything else?', 'Tell us anything else that could help us understand your brand.'],
};

Views.onboarding = (parts) => {
  if (parts[0] === 'new') {
    const p = Store.newProject();
    Store.state.projects.push(p); Store.state.activeId = p.id; Store.save();
    return { redirect: '#/onboarding/1' };
  }
  const p = Store.project();
  if (!p) return { redirect: '#/onboarding/new' };
  const step = Math.min(5, Math.max(1, Number(parts[0]) || p.obStep || 1));
  p.obStep = Math.max(p.obStep || 1, step);
  const editing = p.onboarded;
  const [h, sub] = OB_INTRO[step];
  const indicator = `<ol class="ob-steps" aria-label="Onboarding progress">${OB_STEPS.map((s, i) => {
    const n = i + 1; const reach = n <= (p.obStep || 1) && n <= 5;
    return `<li class="${n === step ? 'on' : n < step ? 'done' : ''}">${reach && n !== step ? `<a href="#/onboarding/${n}">` : '<span>'}<b>${n}</b>${s}${reach && n !== step ? '</a>' : '</span>'}</li>`;
  }).join('')}</ol>`;
  let body;
  if (step < 5) {
    body = `<div class="form-grid">${OB_FIELDS[step](p).map((f) => U.field(Object.assign({ value: U.getPath(p, f.bind) }, f))).join('')}</div>`;
  } else {
    const job = Jobs.get('followups:' + p.id);
    const fq = (p.followups || []).filter((q) => !q.skipped);
    body = `<div class="form-grid">${U.field({ bind: 'extra', label: 'Tell us anything else that could help us understand your brand.', type: 'textarea', rows: 6, wide: true, value: p.extra, optional: true, placeholder: 'When you post, who helps you, what you tried before…' })}</div>
      <section class="followups" aria-labelledby="fuh">
        <div class="row between"><h2 id="fuh" class="h3">A few follow-up questions <span class="tag ai">AI</span></h2><button class="btn small ghost" id="askAgain">Check again</button></div>
        <p class="muted small">Answer what helps; skip the rest.</p>
        ${job && job.status === 'loading' ? V.loading('Looking for important gaps…') : job && job.status === 'error' ? V.error(job.error, 'followups') : fq.length ? fq.map((q) => `<div class="followup"><label for="fu_${q.id}">${U.esc(q.q)}</label><textarea id="fu_${q.id}" rows="2" data-fu="${q.id}">${U.esc(q.a)}</textarea><button class="btn small ghost" data-skip="${q.id}">Skip</button></div>`).join('') : '<p class="muted">Nothing important missing. </p>'}
      </section>`;
  }
  const nextLabel = step === 5 ? (editing ? 'Save and review strategy' : 'Create my project') : 'Continue';
  return {
    shell: false, title: 'Onboarding',
    html: `<div class="onboarding">
      <header class="ob-head"><a class="brand" href="${editing ? '#/dashboard' : '#/welcome'}"><span class="logo" aria-hidden="true"></span><span>Creator Brain</span></a><div class="row gap">${Theme.switcher('top')}${editing ? '<a class="btn ghost small" href="#/dashboard">Done editing</a>' : ''}</div></header>
      ${indicator}
      <form class="ob-card" id="obForm" novalidate>
        <p class="eyebrow">Step ${step} of 6</p>
        <h1>${h}</h1><p class="lede">${sub}</p>
        ${body}
        <div class="row between form-actions">
          ${step > 1 ? `<a class="btn ghost" href="#/onboarding/${step - 1}">Back</a>` : '<span></span>'}
          <div class="row gap"><span class="muted small saved-note" aria-live="polite">Saved automatically</span><button type="submit" class="btn primary">${nextLabel}</button></div>
        </div>
      </form>
    </div>`,
    mount(root) {
      const form = U.$('#obForm', root);
      U.bindForm(form, p, () => Store.save());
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
          if (!String(p.info.name || '').trim()) bad.push(U.fieldError('info.name', 'Give the project a name, for example "Maya Lind – Instagram".'));
          if (!String(p.info.creator || '').trim()) bad.push(U.fieldError('info.creator', 'Add the creator or brand name.'));
          if (p.info.followers !== '' && p.info.followers != null && (isNaN(p.info.followers) || p.info.followers < 0)) bad.push(U.fieldError('info.followers', 'Followers must be a whole number, 0 or more.'));
          if (bad.length) { bad[0].focus(); return; }
        }
        if (step === 4) {
          const o = p.objectives;
          if (o.followerTarget && o.followerDate && new Date(o.followerDate) < new Date()) { U.fieldError('objectives.followerDate', 'Pick a date in the future.').focus(); return; }
          if (o.followerTarget && Number(o.followerTarget) <= Number(p.info.followers || 0)) { U.fieldError('objectives.followerTarget', `Your target should be above your current ${U.fmtNum(p.info.followers)} followers.`).focus(); return; }
        }
        Store.save();
        if (step < 5) { App.go(`#/onboarding/${step + 1}`); return; }
        (p.followups || []).forEach((q) => { if (q.a && q.id === 'refuse' && !p.profile.refuse) p.profile.refuse = q.a; if (q.a && q.id === 'style' && !p.profile.style) p.profile.style = q.a; if (q.a && q.id === 'problems' && !p.audience.problems) p.audience.problems = q.a; });
        const wasOnboarded = p.onboarded;
        p.onboarded = true; Store.save();
        if (wasOnboarded) { U.toast('Profile saved. Regenerate the strategy to use the changes.'); App.go('#/strategy'); }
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
  const first = q.first === '1';
  if (job && job.status === 'loading') {
    return { title: 'Strategy', shell: !first, nav: 'strategy', html: `<div class="page narrow">${first ? '<p class="eyebrow">Step 6 of 6</p>' : ''}<h1>Creating your creator strategy</h1>${V.loading('Reading your profile, audience and goals…')}<div class="skeleton-doc">${'<div class="sk"></div>'.repeat(6)}</div></div>` };
  }
  if (job && job.status === 'error' && !st.draft && !last) {
    return { title: 'Strategy', shell: !first, nav: 'strategy', html: `<div class="page narrow"><h1>Creator strategy</h1>${V.error(job.error, 'strategy')}<p class="muted">Your onboarding answers are saved.</p></div>`, mount(root) { U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', gen)); } };
  }
  if (!st.draft && !last) return { title: 'Strategy', html: `<div class="page narrow">${V.loading('Starting…')}</div>` };
  const sections = st.draft ? st.draft.sections : last.sections;
  const status = st.draft ? (last ? `<span class="badge warn">Unapproved changes · based on v${last.v}</span>` : '<span class="badge warn">Draft — review and approve</span>') : `<span class="badge ok">Approved · v${last.v} · ${U.fmtDate(last.date)}</span>`;
  const justApproved = q.approved === '1';
  const sectionHtml = Data.STRATEGY_SECTIONS.map(([k], i) => {
    const s = sections[k];
    const editing = strategyEditing === k;
    return `<section class="doc-section" id="sec-${k}" aria-labelledby="h-${k}">
      <div class="row between"><h2 id="h-${k}" class="h3"><span class="num">${i + 1}</span>${U.esc(s.title)}</h2>${editing ? '' : `<button class="btn small ghost" data-edit="${k}">Edit</button>`}</div>
      ${editing ? `<form class="edit-sec" data-form="${k}">
          ${s.said !== '' || k === 'audience' ? `<label for="es_said">You said <span class="opt">facts you provided</span></label><textarea id="es_said" name="said" rows="4">${U.esc(s.said)}</textarea>` : ''}
          <label for="es_body">Text</label><textarea id="es_body" name="body" rows="6">${U.esc(s.body)}</textarea>
          ${s.hypothesis !== '' ? `<label for="es_hyp">AI hypothesis</label><textarea id="es_hyp" name="hypothesis" rows="3">${U.esc(s.hypothesis)}</textarea>` : ''}
          <div class="row gap"><button class="btn primary small" type="submit">Save section</button><button class="btn ghost small" type="button" data-cancel>Cancel</button></div>
        </form>`
        : `${s.said ? `<div class="fact"><span class="tag fact-tag">You said</span>${V.md(s.said)}</div>` : ''}${s.body ? `<div class="prose">${V.md(s.body)}</div>` : ''}${s.hypothesis ? `<div class="hypo"><span class="tag ai">AI hypothesis</span>${V.md(s.hypothesis)}</div>` : ''}`}
    </section>`;
  }).join('');
  const html = `<div class="page doc">
    ${first && !last ? '<p class="eyebrow">Step 6 of 6</p>' : ''}
    <header class="page-head">
      <div><h1>Creator strategy</h1><p class="muted">${U.esc(p.info.name)} · ${status}</p></div>
      <div class="row gap wrap">
        <button class="btn ghost" id="regen">Regenerate</button>
        ${st.draft ? '<button class="btn primary" id="approve">Approve strategy</button>' : ''}
      </div>
    </header>
    ${justApproved ? `<div class="callout ok" role="status"><strong>Strategy approved.</strong> It is now the context for every hook, caption and idea in this project. <div class="row gap mt"><a class="btn primary small" href="#/brand">Create your first look</a><a class="btn ghost small" href="#/dashboard">Go to dashboard</a></div></div>` : ''}
    ${st.draft && !last ? '<div class="callout">Read it through, edit anything that is not you, then approve. Facts you gave are marked <span class="tag fact-tag">You said</span>; AI guesses are marked <span class="tag ai">AI hypothesis</span>.</div>' : ''}
    ${job && job.status === 'error' ? V.error(job.error, 'strategy') : ''}
    <div class="doc-layout">
      <nav class="toc" aria-label="Sections">${Data.STRATEGY_SECTIONS.map(([k, t], i) => `<a href="#/strategy" data-jump="sec-${k}">${i + 1}. ${t}</a>`).join('')}</nav>
      <div>${sectionHtml}
        <details class="history"><summary>Version history (${st.versions.length})</summary>
          ${st.versions.length ? `<ol class="versions">${st.versions.slice().reverse().map((v) => `<li><strong>v${v.v}</strong> · ${U.fmtDate(v.date, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}<br><span class="muted small">Changed: ${U.esc(v.changes.join(', '))}</span></li>`).join('')}</ol>` : '<p class="muted">No approved versions yet.</p>'}
        </details>
      </div>
    </div>
  </div>`;
  return {
    title: 'Strategy', shell: !(first && !last), nav: 'strategy', html,
    mount(root) {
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
        strategyEditing = null; Store.save(); App.render(); U.toast('Section saved. Approve to make it the project context.');
      }));
      const ap = U.$('#approve', root);
      if (ap) ap.addEventListener('click', () => { approveStrategy(p, st.draft.sections); Store.save(); App.go('#/strategy?approved=1'); });
      U.$('#regen', root).addEventListener('click', () => {
        if (!confirm('Generate a fresh draft from your current profile? Your approved versions stay in the history.')) return;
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
    ['Profile and audience', true, '#/onboarding/2'],
    ['Strategy approved', !!last, '#/strategy'],
    ['First look saved', p.designSystems.length > 0, '#/brand'],
    ['First content created', p.contents.some((c) => c.generated), '#/new'],
  ];
  const done = steps.filter((s) => s[1]).length;
  const recent = p.contents.slice().sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 4);
  const pillars = last ? last.sections.pillars.pillars || [] : [];
  return {
    title: 'Dashboard',
    html: `<div class="page">
      <header class="page-head">
        <div><p class="eyebrow">${U.esc(p.info.platform)}${p.info.handle ? ' · @' + U.esc(p.info.handle) : ''} · ${U.fmtNum(p.info.followers)} followers</p><h1>${U.esc(p.info.name)}</h1></div>
        <a class="btn primary large" href="#/new">Create new content</a>
      </header>
      ${done < steps.length ? `<section class="card setup" aria-labelledby="setupH"><div class="row between"><h2 id="setupH" class="h3">Finish setting up</h2><span class="muted small">${done} of ${steps.length}</span></div>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Setup progress"><span data-w="${Math.round((done / steps.length) * 100)}"></span></div>
        <ul class="checklist">${steps.map(([l, ok, href]) => `<li class="${ok ? 'ok' : ''}"><span class="check" aria-hidden="true"></span>${ok ? `<span>${l}</span>` : `<a href="${href}">${l}</a>`}<span class="sr-only">${ok ? ' (done)' : ' (to do)'}</span></li>`).join('')}</ul></section>` : ''}
      <div class="grid-2">
        <section class="card" aria-labelledby="recentH">
          <div class="row between"><h2 id="recentH" class="h3">Recent content</h2><a href="#/studio" class="small">All content</a></div>
          ${recent.length ? `<ul class="content-list">${recent.map((c) => `<li><a href="${resumeHref(c)}" class="content-row"><canvas width="72" height="90" data-draw='${JSON.stringify({ content: c.id, slide: 0 })}' aria-hidden="true"></canvas><span><strong>${U.esc(c.title)}</strong><span class="muted small">${Data.format(c.format).label} · ${statusLabel(c)} · ${U.fmtRelative(c.updated)}</span></span></a></li>`).join('')}</ul>`
            : `<p class="muted">Nothing yet. Start with a few photos and the story behind them.</p><a class="btn small" href="#/new">Create your first post</a>`}
        </section>
        <section class="card" aria-labelledby="stratH">
          <div class="row between"><h2 id="stratH" class="h3">Your strategy</h2><a href="#/strategy" class="small">${last ? 'Open v' + last.v : 'Review'}</a></div>
          ${last ? `<div class="prose small-prose">${V.md(last.sections.positioning.body.split('\n')[0])}</div><h3 class="h4">Content pillars</h3><ul class="pillars">${pillars.map((x) => `<li><span class="bar" data-w="${x.share}"></span><span>${U.esc(x.name)}</span><span class="muted small">${x.share}%</span></li>`).join('')}</ul>` : '<p class="muted">Your strategy is not approved yet. Approve it so the AI can use it.</p><a class="btn small" href="#/strategy">Review strategy</a>'}
        </section>
      </div>
      <section class="card" aria-labelledby="dsH">
        <div class="row between"><h2 id="dsH" class="h3">Looks</h2><a href="#/brand" class="small">Manage</a></div>
        ${p.designSystems.length ? `<div class="ds-strip">${p.designSystems.map((d) => `<a href="#/brand/edit/${d.id}" class="ds-mini"><canvas width="120" height="150" data-draw='${JSON.stringify({ scene: 'pool', heading: 'Still *showed up.*', ds: d.id })}' aria-hidden="true"></canvas><span>${U.esc(d.name)}${d.id === p.defaultDs ? ' <span class="tag">Default</span>' : ''}</span></a>`).join('')}</div>` : '<p class="muted">No look yet. Start from a starter look or build your own.</p><a class="btn small" href="#/brand">Create a look</a>'}
      </section>
    </div>`,
    mount(root) { V.drawCanvases(root); U.$$('[data-w]', root).forEach((e) => { e.style.width = e.dataset.w + '%'; }); },
  };
};
function statusLabel(c) { return c.status === 'exported' ? 'Exported' : c.generated ? 'Ready to edit' : 'Draft'; }
function resumeHref(c) { return c.generated ? `#/c/${c.id}/editor` : c.angle ? `#/c/${c.id}/generate` : c.story && c.story.story ? `#/c/${c.id}/angles` : `#/c/${c.id}/story`; }

/* ---------------- Projects ---------------- */
Views.projects = () => {
  const ps = Store.state.projects.filter((x) => x.onboarded);
  return {
    title: 'My projects', shell: ps.length > 0,
    html: `<div class="page">
      <header class="page-head"><div><h1>My projects</h1><p class="muted">Each project is one account or brand, with its own strategy, identity and content.</p></div><a class="btn primary" href="#/onboarding/new">New project</a></header>
      <div class="project-grid">${ps.map((x) => `<article class="card project${x.id === Store.state.activeId ? ' current' : ''}">
          <p class="eyebrow">${U.esc(x.info.platform)} · ${U.esc(x.info.status || 'new')}</p>
          <h2 class="h3">${U.esc(x.info.name)}</h2>
          <p class="muted small">${U.fmtNum(x.info.followers)} followers · ${x.contents.length} content · ${x.designSystems.length} looks · strategy ${x.strategy.versions.length ? 'v' + x.strategy.versions.length : 'not approved'}</p>
          <div class="row gap wrap"><button class="btn small primary" data-open="${x.id}">${x.id === Store.state.activeId ? 'Open (current)' : 'Open'}</button><button class="btn small ghost" data-rename="${x.id}">Rename</button><button class="btn small ghost danger" data-del="${x.id}">Delete</button></div>
        </article>`).join('')}
        <a class="card project new" href="#/onboarding/new"><span class="plus" aria-hidden="true">+</span>New project</a>
      </div></div>`,
    mount(root) {
      U.$$('[data-open]', root).forEach((b) => b.addEventListener('click', () => { Store.state.activeId = b.dataset.open; Store.save(); App.go('#/dashboard'); }));
      U.$$('[data-rename]', root).forEach((b) => b.addEventListener('click', () => { const x = Store.state.projects.find((y) => y.id === b.dataset.rename); const n = prompt('Project name', x.info.name); if (n && n.trim()) { x.info.name = n.trim(); Store.save(); App.render(); } }));
      U.$$('[data-del]', root).forEach((b) => b.addEventListener('click', () => {
        const x = Store.state.projects.find((y) => y.id === b.dataset.del);
        if (!confirm(`Delete "${x.info.name}"? Its strategy, looks, content and photos are removed from this browser. This cannot be undone.`)) return;
        x.contents.forEach((c) => c.media.forEach((m) => Media.del(m.id)));
        Store.state.projects = Store.state.projects.filter((y) => y.id !== x.id);
        if (Store.state.activeId === x.id) Store.state.activeId = (Store.state.projects.find((y) => y.onboarded) || {}).id || null;
        Store.save(); U.toast('Project deleted'); App.render();
      }));
    },
  };
};

/* ---------------- Settings ---------------- */
Views.settings = () => {
  const s = Store.state.settings;
  return {
    title: 'Settings', shell: !!Store.project(),
    html: `<div class="page narrow">
      <h1>Settings</h1>
      <section class="card" aria-labelledby="apH">
        <h2 id="apH" class="h3">Appearance</h2>
        <div class="row between wrap gap"><span>Theme</span>${Theme.switcher('settings')}</div>
      </section>
      <section class="card" aria-labelledby="vH">
        <h2 id="vH" class="h3">Voice input</h2>
        <p class="muted">Every text field has a microphone button: click it, speak, click again to stop. ${Speech.supported ? '' : '<strong>This browser does not support voice input — use Chrome, Edge or Safari.</strong>'}</p>
        <div class="field"><label for="dl">Dictation language</label><select id="dl">${[['auto', 'Same as the project language'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['ro-RO', 'Romanian'], ['de-DE', 'German'], ['fr-FR', 'French'], ['es-ES', 'Spanish'], ['it-IT', 'Italian']].map(([v, l]) => `<option value="${v}"${(s.dictationLang || 'auto') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="callout"><strong>Privacy:</strong> in Chrome and Edge, speech is sent to Google or Microsoft to be transcribed; Safari can transcribe on the device. The real app could use on-device or its own server-side transcription instead.</div>
      </section>
      <section class="card" aria-labelledby="aiH">
        <h2 id="aiH" class="h3">AI</h2>
        <div class="callout"><strong>Mock AI mode.</strong> No language model is connected in this prototype. Strategy, angles, hooks and captions are composed locally from your own inputs and fixed writing rules, so you can test the flow. The real app calls a model on the server; API keys never reach the browser.</div>
        <label class="switch-row"><input type="checkbox" id="lat"${s.latency ? ' checked' : ''}> <span>Simulate AI response time (shows loading states)</span></label>
        <label class="switch-row"><input type="checkbox" id="err"${s.simulateError ? ' checked' : ''}> <span>Simulate AI errors (shows error and retry states)</span></label>
      </section>
      <section class="card" aria-labelledby="dataH">
        <h2 id="dataH" class="h3">Your data</h2>
        <p class="muted">Everything is stored in this browser only: projects in local storage, photos in IndexedDB. Original photos are never modified.</p>
        <div class="row gap wrap"><button class="btn" id="demo">Add demo project</button><button class="btn" id="export">Export all data (JSON)</button><button class="btn danger" id="reset">Delete all data</button></div>
      </section>
    </div>`,
    mount(root) {
      U.$('#dl', root).addEventListener('change', (e) => { s.dictationLang = e.target.value; Store.save(); });
      U.$('#lat', root).addEventListener('change', (e) => { s.latency = e.target.checked; Store.save(); });
      U.$('#err', root).addEventListener('change', (e) => { s.simulateError = e.target.checked; Store.save(); U.toast(e.target.checked ? 'AI calls will now fail until you switch this off.' : 'AI errors off'); });
      U.$('#demo', root).addEventListener('click', () => { loadDemo(); U.toast('Demo project added'); App.go('#/dashboard'); });
      U.$('#export', root).addEventListener('click', () => U.download(new Blob([JSON.stringify(Store.state, null, 2)], { type: 'application/json' }), 'creator-brain-data.json'));
      U.$('#reset', root).addEventListener('click', async () => { if (!confirm('Delete all projects, content and photos from this browser?')) return; await Store.reset(); App.go('#/welcome'); });
    },
  };
};
