/* Phase 2 previews: content strategy (pillars, ideas, mix), calendar, analytics. Deliberately light. */
'use strict';

const phase2 = '<p class="phase-note">Phase 2 preview — included to judge navigation and the idea; not part of the first build.</p>';
const pillarsOf = (p) => { const v = p.strategy.versions[p.strategy.versions.length - 1]; return (v && v.sections.pillars.pillars) || AI.pillars(p); };

let todayIdeas = null;
Views.plan = () => {
  const p = Store.project();
  const ps = pillarsOf(p);
  const job = Jobs.get('ideas:' + p.id);
  const mix = [['Reach and discovery', 25, 'Humour, relatable moments — travels beyond followers'], ['Community building', 25, 'Questions, shared experiences, followers\u2019 wins'], ['Personal storytelling', 20, 'Builds trust with people who already follow'], ['Educational', 15, 'Saved and shared; reasons to follow'], ['Entertainment', 5, 'Light breaks between heavier posts'], ['Brand positioning', 5, 'What you stand for'], ['Monetisation-oriented', 5, 'Products shown naturally, partner-ready']];
  return {
    title: 'Content strategy', nav: 'plan',
    html: `<div class="page">${phase2}
      <header class="page-head"><div><h1>Content strategy</h1><p class="muted">What to publish and why, from your approved strategy.</p></div></header>
      <section class="card today" aria-labelledby="tdH"><div class="row between"><h2 id="tdH" class="h3">What should I post today?</h2><button class="btn primary" id="ideas">${todayIdeas ? 'Different ideas' : 'Suggest 3 ideas'}</button></div>
        ${job && job.status === 'loading' ? V.loading('Checking your pillars and recent posts…') : job && job.status === 'error' ? V.error(job.error, 'ideas') : todayIdeas ? `<ol class="idea-list">${todayIdeas.map((x) => `<li><p class="eyebrow">${U.esc(x.pillar)} · ${U.esc(x.format)} · objective: ${U.esc(x.objective)}</p><strong>${U.esc(x.idea)}</strong><p class="muted small">${U.esc(x.why)}</p><button class="btn small ghost" data-plan="${U.esc(x.idea)}" data-pillar="${U.esc(x.pillar)}">Add to calendar (tomorrow)</button></li>`).join('')}</ol>` : '<p class="muted">Ideas use your pillars, goals and what you posted recently, so they don\u2019t repeat.</p>'}
      </section>
      <section aria-labelledby="plH"><h2 id="plH" class="h3">Content pillars</h2>
        <div class="pillar-grid">${ps.map((x) => `<article class="card"><div class="row between"><h3 class="h4">${U.esc(x.name)}</h3><span class="tag">${x.share}%</span></div><p class="muted small">${U.esc(x.why)}</p><p class="small"><strong>Series:</strong> ${U.esc(x.series)}</p><ul class="small">${x.ideas.map((i) => `<li>${U.esc(i)}</li>`).join('')}</ul></article>`).join('')}</div>
      </section>
      <section class="card" aria-labelledby="mxH"><h2 id="mxH" class="h3">Recommended content mix</h2><p class="muted small">Attention, engagement, trust, followers and income are different goals; each post should know which one it serves.</p>
        <ul class="mix">${mix.map(([n, v, d]) => `<li><span class="mix-label">${n}</span><span class="mix-bar"><span data-w="${v * 3}"></span></span><span class="small muted">${v}% · ${d}</span></li>`).join('')}</ul></section>
    </div>`,
    mount(root) {
      U.$$('[data-w]', root).forEach((e) => { e.style.width = Math.min(100, e.dataset.w) + '%'; });
      const run = () => Jobs.run('ideas:' + p.id, () => AI.ideasToday(p), (r) => { todayIdeas = r; });
      U.$('#ideas', root).addEventListener('click', run);
      U.$$('[data-retry]', root).forEach((b) => b.addEventListener('click', run));
      U.$$('[data-plan]', root).forEach((b) => b.addEventListener('click', () => {
        const d = new Date(); d.setDate(d.getDate() + 1);
        p.calendar.push({ id: U.uid('cal'), date: d.toISOString().slice(0, 10), title: b.dataset.plan, pillar: b.dataset.pillar, status: 'idea' });
        Store.save(); U.toast('Added to the calendar');
      }));
    },
  };
};

let calMonth = null;
Views.calendar = () => {
  const p = Store.project();
  const ps = pillarsOf(p);
  const now = new Date();
  if (!calMonth) calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const iso = (d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const items = [
    ...p.calendar.map((x) => ({ ...x, kind: 'cal' })),
    ...p.contents.map((c) => ({ id: c.id, date: c.plannedDate || c.created.slice(0, 10), title: c.title, status: c.status === 'exported' ? 'published' : 'draft', pillar: c.pillar || '', kind: 'content' })),
  ];
  const colour = (pl) => Math.max(0, ps.findIndex((x) => x.name === pl));
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<div class="cal-cell blank" aria-hidden="true"></div>');
  for (let d = 1; d <= days; d++) {
    const its = items.filter((x) => x.date === iso(d));
    const today = iso(d) === now.toISOString().slice(0, 10);
    cells.push(`<div class="cal-cell${today ? ' today' : ''}" data-date="${iso(d)}"><span class="cal-day">${d}</span>${its.map((x) => `<div class="cal-item st-${x.status} pc-${colour(x.pillar)}" draggable="true" data-id="${x.id}" data-kind="${x.kind}" title="${U.esc(x.pillar || 'No pillar')}">${U.esc(x.title)}</div>`).join('')}<button class="cal-add" data-add="${iso(d)}" aria-label="Plan something on ${d}">+</button></div>`);
  }
  /* Agenda: the same month as a list, used instead of the grid on narrow phones. Moving uses a native date picker, since drag and drop does not work on touch. */
  const agenda = [];
  for (let d = 1; d <= days; d++) {
    const its = items.filter((x) => x.date === iso(d));
    const dt = new Date(y, m, d);
    const today = iso(d) === now.toISOString().slice(0, 10);
    agenda.push(`<li class="ag-day${today ? ' today' : ''}${its.length ? '' : ' ag-empty'}"><div class="ag-date"><span class="ag-wd">${dt.toLocaleDateString('en-GB', { weekday: 'short' })}</span><span class="ag-n">${d}</span></div>
      <div class="ag-items">${its.length ? its.map((x) => `<div class="ag-item st-${x.status} pc-${colour(x.pillar)}"><span class="ag-title"><strong>${U.esc(x.title)}</strong><span class="muted small">${U.esc(x.pillar || 'No pillar')} · ${x.status === 'published' ? 'Exported' : U.cap(x.status)}</span></span>
        <label class="ag-move"><span class="sr-only">Move ${U.esc(x.title)} to another day</span><input type="date" value="${x.date}" data-move="${U.esc(x.id)}" data-kind="${x.kind}"></label></div>`).join('') : `<span class="muted small">${today ? 'Today · nothing planned' : 'Nothing planned'}</span>`}</div>
      <button class="ag-add" data-add="${iso(d)}" aria-label="Plan something on ${dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}">+</button></li>`);
  }
  const weeks = [];
  for (let s = 1; s <= days; s += 7) { const n = items.filter((x) => { const dd = +x.date.slice(8); return x.date.slice(0, 7) === iso(1).slice(0, 7) && dd >= s && dd < s + 7; }).length; weeks.push([s, Math.min(days, s + 6), n]); }
  const todayIso = now.toISOString().slice(0, 10);
  const gaps = weeks.filter((w) => w[2] < 2 && iso(w[1]) >= todayIso);
  return {
    title: 'Calendar', nav: 'calendar',
    html: `<div class="page wide">${phase2}
      <header class="page-head"><div><h1>Content calendar</h1><p class="muted">A planning tool: drag posts between days (on a phone, tap Move). Nothing is published automatically.</p></div>
        <div class="row gap"><button class="btn ghost" id="prev" aria-label="Previous month">←</button><strong class="month">${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</strong><button class="btn ghost" id="next" aria-label="Next month">→</button></div></header>
      ${gaps.length ? `<div class="callout warn"><strong>Gaps in consistency:</strong> ${gaps.map((w) => `${w[0]}–${w[1]} (${w[2]} planned)`).join(', ')}. Your strategy suggests about 3 posts a week.</div>` : ''}
      <div class="legend">${ps.map((x, i) => `<span><i class="pc-${i}"></i>${U.esc(x.name)}</span>`).join('')}<span><i class="st-idea-k"></i>Idea</span><span><i class="st-draft-k"></i>Draft</span><span><i class="st-published-k"></i>Exported</span></div>
      <div class="cal" role="grid" aria-label="Month">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="cal-h" role="columnheader">${d}</div>`).join('')}${cells.join('')}</div>
      <ol class="agenda" aria-label="${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} as a list">${agenda.join('')}</ol>
    </div>`,
    mount(root) {
      U.$('#prev', root).addEventListener('click', () => { calMonth = new Date(y, m - 1, 1); App.render(); });
      U.$('#next', root).addEventListener('click', () => { calMonth = new Date(y, m + 1, 1); App.render(); });
      let drag = null;
      U.$$('.cal-item', root).forEach((el) => el.addEventListener('dragstart', (e) => { drag = el.dataset; e.dataTransfer.setData('text/plain', el.dataset.id); }));
      U.$$('.cal-cell[data-date]', root).forEach((cell) => {
        cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('over'); });
        cell.addEventListener('dragleave', () => cell.classList.remove('over'));
        cell.addEventListener('drop', (e) => {
          e.preventDefault(); if (!drag) return;
          if (drag.kind === 'cal') p.calendar.find((x) => x.id === drag.id).date = cell.dataset.date;
          else p.contents.find((x) => x.id === drag.id).plannedDate = cell.dataset.date;
          drag = null; Store.save(); App.render();
        });
      });
      U.$$('[data-move]', root).forEach((inp) => inp.addEventListener('click', () => { try { if (inp.showPicker) inp.showPicker(); } catch { /* picker opens natively */ } }));
      U.$$('[data-move]', root).forEach((inp) => inp.addEventListener('change', () => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) return;
        const x = inp.dataset.kind === 'cal' ? p.calendar.find((e) => e.id === inp.dataset.move) : p.contents.find((e) => e.id === inp.dataset.move);
        if (!x) return;
        if (inp.dataset.kind === 'cal') x.date = inp.value; else x.plannedDate = inp.value;
        Store.save(); U.toast('Moved to ' + U.fmtDate(inp.value)); App.render();
      }));
      U.$$('[data-add]', root).forEach((b) => b.addEventListener('click', () => {
        const t = prompt('What do you plan to post?'); if (!t || !t.trim()) return;
        const pl = prompt(`Pillar? (${ps.map((x, i) => i + 1 + ' ' + x.name).join(', ')})`, '1');
        p.calendar.push({ id: U.uid('cal'), date: b.dataset.add, title: t.trim(), pillar: (ps[(+pl || 1) - 1] || {}).name || '', status: 'idea' });
        Store.save(); App.render();
      }));
    },
  };
};

Views.analytics = () => {
  const p = Store.project();
  const ps = pillarsOf(p);
  const ins = AI.insights(p);
  const er = (m) => (m.reach ? (((+m.likes || 0) + (+m.comments || 0) + (+m.shares || 0) + (+m.saves || 0)) / m.reach * 100).toFixed(1) + '%' : '—');
  const cols = [['reach', 'Reach'], ['views', 'Views'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves'], ['profileVisits', 'Profile visits'], ['newFollowers', 'New followers']];
  return {
    title: 'Analytics', nav: 'analytics',
    html: `<div class="page wide">${phase2}
      <header class="page-head"><div><h1>Performance</h1><p class="muted">Enter numbers from your Instagram insights. Insights separate what was observed from guesses.</p></div></header>
      <form class="card" id="mForm"><h2 class="h3">Add a post's numbers</h2>
        <div class="form-grid tight">
          <div class="field"><label for="m_title">Post</label><input id="m_title" name="title" list="mPosts" required placeholder="6 AM swim, no motivation"><datalist id="mPosts">${p.contents.map((c) => `<option value="${U.esc(c.title)}">`).join('')}</datalist></div>
          <div class="field"><label for="m_pillar">Pillar</label><select id="m_pillar" name="pillar"><option value="">—</option>${ps.map((x) => `<option>${U.esc(x.name)}</option>`).join('')}</select></div>
          <div class="field"><label for="m_date">Date</label><input type="date" id="m_date" name="date" value="${new Date().toISOString().slice(0, 10)}"></div>
          ${cols.map(([k, l]) => `<div class="field"><label for="m_${k}">${l}</label><input type="number" min="0" id="m_${k}" name="${k}" inputmode="numeric"></div>`).join('')}
        </div>
        <p class="field-error" id="mErr" hidden></p>
        <button class="btn primary" type="submit">Save numbers</button>
      </form>
      ${p.metrics.length ? `<section class="card"><h2 class="h3">Insights</h2><ul class="insights">${ins.map((x) => `<li><span class="tag ins-${x.kind.toLowerCase()}">${x.kind}</span> ${U.esc(x.text)}</li>`).join('')}</ul></section>
        <div class="table-wrap card"><table><caption class="sr-only">Recorded posts</caption><thead><tr><th scope="col">Post</th><th scope="col">Pillar</th>${cols.map(([, l]) => `<th scope="col" class="num">${l}</th>`).join('')}<th scope="col" class="num">Eng. rate</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>${p.metrics.map((m) => `<tr><th scope="row">${U.esc(m.title)}<br><span class="muted small">${U.fmtDate(m.date)}</span></th><td class="small">${U.esc(m.pillar || '—')}</td>${cols.map(([k]) => `<td class="num">${U.fmtNum(m[k])}</td>`).join('')}<td class="num"><strong>${er(m)}</strong></td><td><button class="icon-btn" data-del="${m.id}" aria-label="Delete ${U.esc(m.title)}">✕</button></td></tr>`).join('')}</tbody></table></div>`
        : V.empty('No numbers yet', 'Add reach, likes, comments, saves and new followers for a post to start seeing patterns.', '')}
    </div>`,
    mount(root) {
      U.$('#mForm', root).addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.target));
        const err = U.$('#mErr', root);
        if (!fd.title.trim()) { err.textContent = 'Name the post.'; err.hidden = false; return; }
        if (!(+fd.reach > 0)) { err.textContent = 'Reach is needed to calculate the engagement rate.'; err.hidden = false; U.$('#m_reach').focus(); return; }
        cols.forEach(([k]) => { fd[k] = fd[k] === '' ? '' : Number(fd[k]); });
        p.metrics.push(Object.assign({ id: U.uid('met') }, fd)); Store.save(); App.render(); U.toast('Saved');
      });
      U.$$('[data-del]', root).forEach((b) => b.addEventListener('click', () => { p.metrics = p.metrics.filter((m) => m.id !== b.dataset.del); Store.save(); App.render(); }));
    },
  };
};
