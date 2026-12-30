/* Router, layout, background jobs. Views live in views-*.js and register themselves on `Views`. */
'use strict';

const Views = {};

const Jobs = (() => {
  const jobs = {};
  function run(key, fn, onDone) {
    jobs[key] = { status: 'loading' };
    App.render();
    return fn().then((res) => { jobs[key] = { status: 'done' }; onDone && onDone(res); Store.save(); App.render(); },
      (err) => { jobs[key] = { status: 'error', error: err.message || String(err) }; App.render(); });
  }
  return { run, get: (k) => jobs[k] || null, clear: (k) => { delete jobs[k]; } };
})();

const App = (() => {
  /* [route, label key, icon]. Labels are looked up at render time so a language change applies at once. */
  const NAV = [
    { group: 'nav.g.workspace', items: [['dashboard', 'nav.dashboard', 'M3 12l9-8 9 8M5 10v10h14V10'], ['projects', 'nav.projects', 'M3 7h7l2 2h9v11H3z']] },
    { group: 'nav.g.create', items: [['studio', 'nav.studio', 'M4 4h16v16H4zM4 15l5-5 4 4 3-3 4 4'], ['brand', 'nav.brand', 'M12 3a9 9 0 100 18c1 0 1.5-.8 1.2-1.6-.4-1 .3-1.9 1.3-1.9H17a4 4 0 004-4c0-5-4-10.5-9-10.5zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01'], ['strategy', 'nav.strategy', 'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3']] },
    { group: 'nav.g.plan', items: [['plan', 'nav.plan', 'M12 2l2.5 6.5L21 9l-5 4.5L17.5 21 12 17l-5.5 4L8 13.5 3 9l6.5-.5z'], ['calendar', 'nav.calendar', 'M4 5h16v16H4zM4 9h16M9 3v4M15 3v4'], ['analytics', 'nav.analytics', 'M4 20V10M10 20V4M16 20v-7M22 20H2']] },
  ];
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="ico"><path d="${d}"/></svg>`;

  function parse() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, q] = raw.split('?');
    const parts = path.split('/').filter(Boolean);
    const query = Object.fromEntries(new URLSearchParams(q || ''));
    return { parts, query };
  }

  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  const GEAR = 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z';
  const navItem = (id) => NAV.flatMap((g) => g.items).find((x) => x[0] === id);
  /* Phone navigation (below 900 px): a bottom tab bar for the primary destinations, everything else in "More". */
  const TABS = [['dashboard', 'tab.home'], ['studio', 'tab.studio'], ['new', 'tab.create'], ['brand', 'tab.looks'], ['calendar', 'tab.calendar']];
  const MORE = ['strategy', 'plan', 'analytics', 'projects'];
  const tabFor = (active) => (active === 'c' ? 'studio' : TABS.some((t) => t[0] === active) ? active : 'more');

  function shell(active, inner) {
    const p = Store.project();
    const ps = Store.state.projects.filter((x) => x.onboarded);
    const projectOptions = () => `${ps.map((x) => `<option value="${U.esc(x.id)}"${p && x.id === p.id ? ' selected' : ''}>${U.esc(x.info.name)}</option>`).join('')}<option value="__new">${U.esc(L('shell.newProjectOption'))}</option>`;
    const tab = tabFor(active);
    return `<div class="shell">
      <header class="topbar">
        <a class="topbar-logo" href="#/dashboard" aria-label="${U.esc(L('shell.logoLabel'))}"><span class="logo" aria-hidden="true"></span></a>
        <div class="topbar-project"><label for="projectSelectTop" class="sr-only">${L('shell.currentProject')}</label><select id="projectSelectTop" data-project-select>${projectOptions()}</select></div>
        ${Theme.cycler()}
        <a class="top-btn${active === 'settings' ? ' active' : ''}" href="#/settings" aria-label="${U.esc(L('nav.settings'))}"${active === 'settings' ? ' aria-current="page"' : ''}>${icon(GEAR)}</a>
      </header>
      <aside class="sidebar" aria-label="${U.esc(L('shell.main'))}">
        <a class="brand" href="#/dashboard"><span class="logo" aria-hidden="true"></span><span>Creator Brain</span></a>
        <div class="switcher">
          <label for="projectSelect" class="sr-only">${L('shell.currentProject')}</label>
          <select id="projectSelect" data-project-select>${projectOptions()}</select>
        </div>
        <a class="btn primary block" href="#/new">${icon('M12 5v14M5 12h14')}${L('common.createContent')}</a>
        <nav>${NAV.map((g) => `<p class="nav-group">${L(g.group)}</p>${g.items.map(([id, label, d]) => `<a href="#/${id}" class="nav-link${active === id ? ' active' : ''}"${active === id ? ' aria-current="page"' : ''}>${icon(d)}<span>${L(label)}</span></a>`).join('')}`).join('')}</nav>
        <div class="side-foot">
          <a href="#/settings" class="nav-link${active === 'settings' ? ' active' : ''}">${icon(GEAR)}<span>${L('nav.settings')}</span></a>
          <div class="row gap-s wrap">${Theme.switcher()}${I18n.switcher()}</div>
          <a href="#/settings" class="mock-badge" title="${U.esc(L('shell.mockTitle'))}">${L('shell.mock')}</a>
        </div>
      </aside>
      <main class="main" id="main" tabindex="-1">${inner}</main>
      <nav class="tabbar" aria-label="${U.esc(L('shell.main'))}">
        ${TABS.map(([id, label]) => {
          const d = id === 'new' ? 'M12 5v14M5 12h14' : navItem(id)[2];
          const on = tab === id;
          return `<a href="#/${id}" class="tab-link${id === 'new' ? ' tab-create' : ''}${on ? ' active' : ''}"${on ? ' aria-current="page"' : ''}><span class="tab-ico">${icon(d)}</span><span>${L(label)}</span></a>`;
        }).join('')}
        <button type="button" class="tab-link${tab === 'more' && active !== 'settings' ? ' active' : ''}" id="moreBtn" aria-haspopup="dialog" aria-controls="moreSheet"><span class="tab-ico">${icon('M5 12h.01M12 12h.01M19 12h.01')}</span><span>${L('tab.more')}</span></button>
      </nav>
      <dialog class="sheet" id="moreSheet" aria-labelledby="moreTitle">
        <div class="sheet-head"><h2 id="moreTitle" class="h3">${L('tab.more')}</h2><button type="button" class="btn ghost small" data-close-sheet>${L('common.close')}</button></div>
        <nav class="sheet-nav" aria-label="${U.esc(L('shell.morePages'))}">${MORE.map((id) => { const [, label, d] = navItem(id); return `<a href="#/${id}" class="nav-link${active === id ? ' active' : ''}"${active === id ? ' aria-current="page"' : ''}>${icon(d)}<span>${L(label)}</span></a>`; }).join('')}
          <a href="#/settings" class="nav-link${active === 'settings' ? ' active' : ''}">${icon(GEAR)}<span>${L('nav.settings')}</span></a></nav>
        <div class="sheet-foot"><div class="row between gap"><span class="small muted">${L('theme.label')}</span>${Theme.switcher('sheet')}</div>
          <div class="row between gap"><span class="small muted">${L('lang.label')}</span>${I18n.switcher('sheet')}</div>
          <a href="#/settings" class="mock-badge">${L('shell.mockLong')}</a></div>
      </dialog>
    </div>`;
  }

  let lastKey = '';
  let keyHandler = null;
  document.addEventListener('keydown', (e) => { if (keyHandler) keyHandler(e); });
  const onKey = (fn) => { keyHandler = fn; };
  function render() {
    const { parts, query } = parse();
    let route = parts[0] || '';
    const hasProjects = Store.state.projects.some((p) => p.onboarded);
    if (!route) route = hasProjects ? 'dashboard' : 'welcome';
    if (!Store.project() && hasProjects) { Store.state.activeId = Store.state.projects.find((p) => p.onboarded).id; Store.save(); }
    const needsProject = !['welcome', 'onboarding', 'settings', 'projects'].includes(route);
    if (needsProject && !Store.project()) route = 'welcome';
    if (needsProject && Store.project() && !Store.project().onboarded && route !== 'strategy') route = 'onboarding';

    const view = (Views[route] || Views.notfound)(parts.slice(1), query);
    if (view.redirect) { location.replace(view.redirect); return; }
    const root = document.getElementById('app');
    const scrollY = window.scrollY;
    const mainScroll = document.querySelector('.main');
    const prevMainScroll = mainScroll ? mainScroll.scrollTop : 0;
    const focusId = document.activeElement && document.activeElement.id;
    root.innerHTML = view.shell === false ? `<main class="solo" id="main" tabindex="-1">${view.html}</main>` : shell(view.nav || route, view.html);
    document.title = (view.title ? view.title + ' · ' : '') + 'Creator Brain';
    document.documentElement.lang = I18n.lang;
    const key = location.hash;
    if (key !== lastKey) { window.scrollTo(0, 0); const m = document.getElementById('main'); if (m) m.focus({ preventScroll: true }); lastKey = key; }
    else { window.scrollTo(0, scrollY); const m = document.querySelector('.main'); if (m) m.scrollTop = prevMainScroll; if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus({ preventScroll: true }); }

    U.$$('[data-project-select]', root).forEach((sel) => sel.addEventListener('change', () => {
      if (sel.value === '__new') { go('#/onboarding/new'); return; }
      Store.state.activeId = sel.value; Store.save(); go('#/dashboard');
    }));
    const sheet = document.getElementById('moreSheet');
    if (sheet) {
      document.getElementById('moreBtn').addEventListener('click', () => sheet.showModal());
      U.$$('a, [data-close-sheet]', sheet).forEach((a) => a.addEventListener('click', () => sheet.close()));
      sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
    }
    /* Keep the current content step visible when the step list scrolls sideways on phones. */
    U.$$('.flow-steps', root).forEach((ol) => { const on = U.$('li.on', ol); if (on && ol.scrollWidth > ol.clientWidth) ol.scrollLeft = on.offsetLeft - 16; });
    U.$$('[data-href]', root).forEach((el) => el.addEventListener('click', () => go(el.dataset.href)));
    keyHandler = null;
    Theme.bind(root);
    I18n.bind(root);
    if (view.mount) view.mount(root);
    Speech.enhance(root);
    U.autogrowAll(root);
  }

  window.addEventListener('hashchange', render);
  document.addEventListener('DOMContentLoaded', () => {
    Theme.apply();
    /* Load latin and latin-ext files up front (the sample has the Romanian letters), so canvases draw ș ț ă with the real font. */
    const faces = ['Inter', 'Fraunces', 'Plus Jakarta Sans'].flatMap((f) => [`400 20px "${f}"`, `700 20px "${f}"`]).concat(['italic 400 20px "Fraunces"', 'italic 400 20px "Inter"']);
    Promise.race([Promise.all(faces.map((f) => document.fonts.load(f, 'Aa ȘȚșțĂăÂâÎî'))), U.sleep(1500)]).finally(render);
  });
  return { render, go, icon, onKey };
})();

/* Light / dark / system theme. Stored per browser. */
const Theme = (() => {
  const opts = [['system', 'theme.system', 'M4 5h16v11H4zM9 20h6M12 16v4'], ['light', 'theme.light', 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4'], ['dark', 'theme.dark', 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z']];
  const get = () => Store.state.settings.theme || 'system';
  const BG = { light: '#f7f5f2', dark: '#141312' };
  function apply() {
    const t = get();
    if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t;
    /* Browser chrome (status bar, address bar) follows the chosen theme, not only the system one. */
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      const sys = /dark/.test(m.media || '') ? 'dark' : 'light';
      m.content = BG[t === 'system' ? sys : t];
    });
  }
  const switcher = (cls = '') => `<div class="theme-switch ${cls}" role="radiogroup" aria-label="${U.esc(L('theme.label'))}">${opts.map(([v, l, d]) => `<label title="${U.esc(L('theme.title', { name: L(l) }))}"><input type="radio" name="theme-${cls || 'side'}" value="${v}" data-theme-set${get() === v ? ' checked' : ''}><span><svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="${d}"/></svg><span class="sr-only">${L(l)}</span></span></label>`).join('')}</div>`;
  /* One button that cycles System -> Light -> Dark; used in the compact phone top bar. */
  const cyclerInner = () => {
    const i = opts.findIndex((o) => o[0] === get()), [, l, d] = opts[i], next = opts[(i + 1) % opts.length][1];
    return { html: `<svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="${d}"/></svg>`, label: L('theme.cycle', { current: L(l), next: L(next) }) };
  };
  const cycler = () => { const c = cyclerInner(); return `<button type="button" class="top-btn" data-theme-cycle aria-label="${U.esc(c.label)}" title="${U.esc(c.label)}">${c.html}</button>`; };
  function set(v) {
    Store.state.settings.theme = v; Store.save(); apply();
    U.$$(`[data-theme-set][value="${v}"]`).forEach((x) => { x.checked = true; });
    const c = cyclerInner();
    U.$$('[data-theme-cycle]').forEach((b) => { b.innerHTML = c.html; b.setAttribute('aria-label', c.label); b.title = c.label; });
  }
  function bind(root) {
    U.$$('[data-theme-set]', root).forEach((r) => r.addEventListener('change', () => set(r.value)));
    U.$$('[data-theme-cycle]', root).forEach((b) => b.addEventListener('click', () => {
      const i = opts.findIndex((o) => o[0] === get());
      set(opts[(i + 1) % opts.length][0]);
    }));
  }
  return { apply, switcher, cycler, bind, get };
})();

Views.notfound = () => ({ title: L('notfound.title'), html: `<div class="page narrow"><h1>${L('notfound.h1')}</h1><p><a href="#/dashboard">${L('notfound.back')}</a></p></div>` });

/* Shared view helpers */
const V = {
  md(t) { return String(t || '').split('\n').filter((x) => x.trim()).map((x) => `<p>${U.esc(x).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`).join(''); },
  loading(msg) { return `<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><div><strong>${U.esc(msg)}</strong><p class="muted">${L('common.loadingMock')}</p></div></div>`; },
  error(msg, action) { return `<div class="callout error" role="alert"><strong>${L('common.errorTitle')}</strong> ${U.esc(msg)} <button class="btn small" data-retry="${action}">${L('common.retry')}</button></div>`; },
  empty(title, text, cta) { return `<div class="empty"><div class="empty-art" aria-hidden="true"></div><h2>${U.esc(title)}</h2><p class="muted">${U.esc(text)}</p>${cta || ''}</div>`; },
  steps(content, current) {
    const st = [['story', 'step.media'], ['story', 'step.story'], ['angles', 'step.angle'], ['generate', 'step.content'], ['editor', 'step.design'], ['preview', 'step.preview'], ['export', 'step.export']].map(([r, k]) => [r, L(k)]);
    const reach = { story: true, angles: !!(content.story && content.story.story), generate: !!content.angle, editor: !!content.generated, preview: !!content.generated, export: !!content.generated };
    return `<ol class="flow-steps" aria-label="${U.esc(L('step.label'))}">${st.map(([r, l], i) => {
      const href = i === 0 ? `#/new/${content.id}` : `#/c/${content.id}/${r}`;
      const idx = i === 0 ? 'media' : r;
      const on = idx === current;
      const ok = i === 0 || reach[r];
      return `<li class="${on ? 'on' : ''}">${ok && !on ? `<a href="${href}">${l}</a>` : `<span${on ? ' aria-current="step"' : ''}>${l}</span>`}</li>`;
    }).join('')}</ol>`;
  },
  /* Publishes the live height of a sticky preview as --stage-h on `host`, so tabs below it can stick right under it on phones. */
  trackStage(stage, host) {
    if (!stage || !host || !window.ResizeObserver) return;
    const set = () => host.style.setProperty('--stage-h', getComputedStyle(stage).position === 'sticky' ? stage.offsetHeight + 'px' : '0px');
    new ResizeObserver(set).observe(stage);
    set();
  },
  dsFor(p, c) { return p.designSystems.find((d) => d.id === (c && c.dsId)) || p.designSystems.find((d) => d.id === p.defaultDs) || p.designSystems[0] || { id: null, name: L('look.default'), style: Data.DEFAULT_DS }; },
  /* Canvases carry data-* describing what to draw; this draws them after the HTML is mounted. */
  async drawCanvases(root) {
    const p = Store.project();
    for (const cv of U.$$('canvas[data-draw]', root)) {
      const spec = JSON.parse(cv.dataset.draw);
      let img = null, slide = { heading: spec.heading || '', body: spec.body || '' }, ds = spec.style || null;
      if (spec.scene) img = await Data.sceneImage(spec.scene);
      if (spec.content && p) {
        const c = p.contents.find((x) => x.id === spec.content);
        if (!c) continue;
        const sl = c.generated && c.generated.slides[spec.slide || 0];
        const media = sl ? c.media.find((m) => m.id === sl.mediaId) : c.media[spec.slide || 0];
        img = media ? await Media.image(media.id) : null;
        if (sl) slide = sl; else slide = { heading: '', body: '' };
        ds = (spec.dsId ? (p.designSystems.find((d) => d.id === spec.dsId) || {}).style : V.dsFor(p, c).style) || Data.DEFAULT_DS;
      }
      if (spec.media) img = await Media.image(spec.media);
      if (spec.ds && p) { const d = p.designSystems.find((x) => x.id === spec.ds); ds = d ? d.style : ds; }
      await Render.ready(ds || Data.DEFAULT_DS, slide);
      Render.draw(cv, img, slide, ds || Data.DEFAULT_DS);
    }
  },
};
