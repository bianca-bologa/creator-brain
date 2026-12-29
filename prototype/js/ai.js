/* AI layer — MOCK MODE.
   Every function here is the contract a real, server-side LLM call would fulfil (structured JSON in, structured JSON out).
   In this prototype the outputs are composed locally from the creator's own inputs, so they react to what you type,
   but they are NOT a language model. The UI labels this clearly as "Mock AI". */
'use strict';

const AI = (() => {
  const MODE = 'mock';

  async function call(fn) {
    const st = Store.state.settings;
    if (st.latency) await U.sleep(650 + Math.random() * 700);
    if (st.simulateError) throw new Error('The AI service did not respond (simulated error from Settings). Your input is saved — try again.');
    return fn();
  }

  /* ---------- Reading the creator ---------- */
  const all = (p) => [p.profile, p.audience, p.objectives].map((o) => Object.values(o || {}).join(' ')).join(' ') + ' ' + (p.extra || '');
  function role(p) {
    const t = all(p).toLowerCase();
    if (/\b(mom|mum|mother|motherhood|moms)\b/.test(t)) return 'mom';
    if (/\b(dad|father|fatherhood)\b/.test(t)) return 'dad';
    if (/\b(kids|children|parent)\b/.test(t)) return 'parent';
    return null;
  }
  const audienceNoun = (p) => {
    const t = String((p.audience || {}).ideal || '') + ' ' + ((p.audience || {}).gender || '');
    if (/moms?|mothers?/i.test(t)) return 'mom';
    if (/wom[ae]n/i.test(t)) return 'woman';
    if (/men\b|dads?/i.test(t)) return 'guy';
    return 'person';
  };
  const pron = (noun) => (noun === 'mom' || noun === 'woman' ? 'her' : noun === 'guy' ? 'his' : 'their');

  function interests(p) {
    const t = String((p.profile || {}).enjoy || '') + ', ' + String((p.profile || {}).topics || '');
    return t.replace(/^\s*i (really )?(enjoy|love|like)\s*/i, '').split(/,|;|\band\b|\n/i)
      .map((x) => x.replace(/^\s*(i (enjoy|love|like)|doing|sharing|talking about|encouraging)\s*/i, '').trim())
      .filter((x) => x.length > 2 && x.length < 70);
  }

  const BUCKETS = [
    { re: /run|cycl|swim|gym|fitness|train|yoga|race|sport|workout|hik/i, name: (r) => (r ? 'Real-life fitness, ' + (r === 'mom' ? 'mom edition' : 'with kids around') : 'Real-life fitness'), why: 'Your sport is the thing people can watch you do and copy.', series: 'Showed up anyway (weekly)', ideas: ['The workout I almost skipped', 'What 30 minutes looks like on a school day', 'Race-week reality check'] },
    { re: /mother|mom|kid|child|parent|famil/i, name: (r) => (r === 'mom' ? 'Motherhood, unfiltered' : 'Family life, unfiltered'), why: 'Honest family moments are where your audience recognises itself.', series: 'Things nobody told me', ideas: ['The mental load in one photo dump', 'What my kids think I do all day', 'A normal Tuesday, honestly'] },
    { re: /travel|trip|holiday|vacation/i, name: () => 'Travel with kids', why: 'Practical and aspirational at once; also the easiest door for brand deals.', series: 'Small trips, big chaos', ideas: ['Weekend trip under €300', 'What I pack so the kids stay happy', 'The trip that went wrong (and was the best)'] },
    { re: /funny|humou?r|laugh|joke|silly/i, name: () => 'Everyday comedy', why: 'Humour is your reach engine: it gets shared to people who don\u2019t know you yet.', series: 'Things my kids said this week', ideas: ['Expectation vs reality', 'My excuses, ranked', 'Translating what my kids say'] },
    { re: /women|prioriti|themselves|self|confiden|encourag/i, name: () => 'Permission to put yourself first', why: 'This is the belief your community gathers around.', series: 'Your one hour', ideas: ['How I protect one hour a week', 'Guilt I stopped feeling', 'Reply with your small win'] },
    { re: /food|cook|recipe|eat|nutrition/i, name: () => 'Food that fits real life', why: 'Saveable, useful, and natural for nutrition partners.', series: 'Fridge-to-table in 15', ideas: ['What I eat before a 6 AM session', 'Kids\u2019 lunchbox, no stress', 'One pan, two picky eaters'] },
    { re: /business|work|career|entrepreneur|money/i, name: () => 'Building while busy', why: 'Shows the journey behind the brand and builds trust.', series: 'Behind the account', ideas: ['What I earned from my first brand deal', 'How I plan a week of posts', 'Numbers month'] },
  ];

  function pillars(p) {
    const t = interests(p).join(' | ') + ' ' + all(p);
    const r = role(p);
    let ps = BUCKETS.filter((b) => b.re.test(t)).slice(0, 4).map((b) => ({ name: b.name(r), why: b.why, series: b.series, ideas: b.ideas.slice() }));
    if (ps.length < 3) interests(p).slice(0, 3 - ps.length).forEach((i) => ps.push({ name: U.cap(i), why: 'You said you enjoy this, so it will sound like you.', series: U.cap(i) + ' diaries', ideas: ['First try: ' + i, 'What nobody shows about ' + i, 'Your questions about ' + i] }));
    const shares = ps.length === 4 ? [35, 30, 20, 15] : ps.length === 3 ? [40, 35, 25] : [60, 40];
    return ps.map((x, i) => Object.assign(x, { share: shares[i] || 10 }));
  }

  /* ---------- Onboarding follow-ups ---------- */
  function followups(p) {
    const q = [];
    if (!p.profile.refuse) q.push({ id: 'refuse', q: role(p) ? 'Is there anything about your kids you never want to show (faces, names, school)?' : 'Is there any content you never want to make?', a: '' });
    if (!p.audience.problems) q.push({ id: 'problems', q: 'What is the one frustration your ideal follower complains about most?', a: '' });
    if (!p.objectives.followerTarget && !p.objectives.incomeTarget) q.push({ id: 'goal', q: 'What would make the next 12 months a success for you: a follower number, an income, or a first brand deal?', a: '' });
    if (!p.profile.style) q.push({ id: 'style', q: 'If your best friend described how you talk, what would they say?', a: '' });
    if (!q.length) q.push({ id: 'time', q: 'How many posts a week can you realistically make, including the busy weeks?', a: '' });
    return q.slice(0, 3);
  }

  /* ---------- Strategy ---------- */
  function months(dateStr) {
    if (!dateStr) return null;
    const m = (new Date(dateStr) - new Date()) / (1000 * 60 * 60 * 24 * 30.4);
    return m > 0 ? Math.round(m) : null;
  }

  function strategy(p) {
    const i = p.info, pr = p.profile, au = p.audience, ob = p.objectives;
    const name = i.creator || 'You';
    const r = role(p);
    const ps = pillars(p);
    const noun = audienceNoun(p);
    const fol = Number(i.followers) || 0;
    const target = Number(ob.followerTarget) || 0;
    const m = months(ob.followerDate);
    const it = interests(p);

    let growthMath = 'No follower target or date given yet, so there is nothing to check the pace against.';
    if (target && fol && m) {
      const mult = target / fol;
      const rate = (Math.pow(mult, 1 / m) - 1) * 100;
      growthMath = `Going from ${U.fmtNum(fol)} to ${U.fmtNum(target)} followers in about ${m} months means roughly ×${mult.toFixed(0)}, or about ${rate.toFixed(0)}% growth every month, sustained. ${rate > 15 ? 'That is ambitious: it usually needs a few posts that travel far beyond your current audience, plus steady posting.' : 'That is a realistic pace if you post consistently.'} This is arithmetic, not a forecast.`;
    }
    const income = Number(ob.incomeTarget) || 0;
    const incomeNote = income ? `€${U.fmtNum(income)} a month is the target. At ${U.fmtNum(fol)} followers, paid work is unlikely yet; the first realistic income is usually small product deals and gifted collaborations, then paid posts as reach and engagement prove themselves. The target depends on audience size, engagement and how many brands fit your positioning.` : 'No income target given yet.';

    const S = {};
    S.positioning = { body: `${name} is ${r === 'mom' ? 'a mom who trains for real' : 'a creator who shows the real version'}: ${it.slice(0, 3).join(', ') || 'everyday life'}, without the polished routine. ${pr.different ? 'In your words: "' + pr.different + '"' : ''}\n\nPositioning line: “${r === 'mom' ? 'Fitness and family life for moms who are done waiting for the perfect moment.' : 'The honest version of ' + (it[0] || 'everyday life') + '.'}”` };
    S.uvp = { body: `Followers get permission and proof: a person like them, with the same lack of time, showing that small, imperfect effort counts. What others show as a highlight reel, you show as the 6 AM version.${pr.values ? '\n\nValues to keep visible: ' + pr.values + '.' : ''}` };
    S.audience = {
      said: [au.ideal, au.age && 'Age ' + au.age, au.location, au.interests && 'Interests: ' + au.interests, au.problems && 'Frustrations: ' + au.problems, au.aspirations && 'Aspirations: ' + au.aspirations].filter(Boolean).join('\n') || 'Nothing provided yet.',
      hypothesis: `Your most engaged followers are probably ${noun === 'mom' ? 'moms in the first 2–8 years of parenting' : 'people at a similar life stage to you'}, who save practical posts and comment on honest ones. They likely follow because they recognise themselves, not because of the sport itself. Check this against your insights once you have a month of data.`,
      body: '',
    };
    S.personas = { body: `**The restarter** — used to be active, lost the habit after kids or a busy job. Wants: a first small win. Responds to: "I almost didn't go either."\n\n**The juggler** — already trains, always short on time and slightly guilty about it. Wants: permission and shortcuts. Responds to: real schedules, humour.\n\n**The cheerleader** — doesn't train much but loves your honesty and your family moments. Wants: connection. Responds to: questions, stories, behind the scenes.`, hypothesis: 'These personas are AI hypotheses built from your answers, not data.' };
    S.pillars = { body: ps.map((x) => `**${x.name}** (${x.share}% of posts) — ${x.why}`).join('\n'), pillars: ps };
    S.formats = { body: `Carousels for stories with a turn (setup → struggle → payoff): they get saved and re-shown.\nReels for humour and before/after-the-alarm moments: they reach new people.\nStories daily for polls and behind-the-scenes: they build closeness with people who already follow.\nSingle images only for a strong moment that needs no explanation.` };
    S.frequency = { body: `${/3[–-]?4|three|four/i.test(p.extra || '') ? 'You said 3–4 posts a week is realistic, so:' : 'Suggested:'} 3 feed posts a week (2 carousels, 1 Reel) plus stories most days. Consistency matters more than volume: a sustainable 3 beats an exhausting 7.` };
    S.community = { body: `Name the community and its ritual: ${noun === 'mom' ? '"Showed up anyway" moms' : '"Showed up anyway" people'} who share small wins. End community posts with a question that's easy to answer from experience. Reply to every comment in the first hour. Repost followers' wins in stories every Sunday.${au.community ? '\n\nWhat you want: ' + au.community : ''}` };
    S.growth = { body: `Grow through shareable, relatable posts (humour and "nobody tells you" moments) — those reach people who don't know you. Keep them on your account with your series, so new visitors see a reason to follow.\n\n${growthMath}`, said: target ? `Target: ${U.fmtNum(target)} followers by ${U.fmtDate(ob.followerDate)}` : '', hypothesis: 'Assumptions: consistent posting; at least a few posts per month reach non-followers; no long breaks. Dependencies: time to create, platform reach, collaborations with similar creators.' };
    S.partnerships = { body: `${ob.partners ? 'Brands you named: ' + ob.partners + '.' : 'No brands named yet.'}\nBefore pitching: 3 months of consistent posting in the pillars those brands care about, a simple media kit, and two or three posts that show the product naturally in your life. Start with smaller local brands in ${ob.industries || 'your industries'} — they answer more often and build your portfolio.` };
    S.monetisation = { body: `Stage 1 — now: build proof. Consistent pillars, first gifted collaborations, track engagement.\nStage 2 — when engagement is steady: paid posts with small and local brands, affiliate links for products you already use.\nStage 3 — when brands return: ambassador deals; ${ob.monetisation && /plan|course|program|product/i.test(ob.monetisation) ? 'your own product (as you said: ' + ob.monetisation + ').' : 'consider a small product of your own.'}\n\n${incomeNote}\n\nThese stages are planning milestones, not predictions. No result is guaranteed.`, hypothesis: 'Stage thresholds depend on engagement and niche demand more than on follower count alone.' };
    S.tone = { body: `${pr.style || 'Talk like a friend, not a coach.'}\nDo: short sentences, specific details (times, places, what the kids said), self-irony.\nDon't: "rise and grind", generic quotes, lecturing, shaming anyone's choices.${pr.personality ? '\nPersonality to let through: ' + pr.personality + '.' : ''}` };
    S.series = { body: ps.map((x) => `**${x.series}** — ${x.name.toLowerCase()}`).join('\n') };
    S.experiments = { body: `1. Two hooks for the same carousel in consecutive weeks: specific detail vs. question. Compare saves and shares.\n2. One humour Reel a week for a month. Watch new followers per post.\n3. Ask a community question in the caption vs. in the last slide. Compare comments.\nRecord results in Analytics; with fewer than 5 posts per variant, treat results as hints.` };
    Data.STRATEGY_SECTIONS.forEach(([k, title]) => { S[k] = Object.assign({ title, body: '', said: '', hypothesis: '' }, S[k] || {}); S[k].title = title; });
    return S;
  }

  /* ---------- Content: reading the story ---------- */
  const ACTS = [
    [/swim|pool|lengths?/i, 'swim', 'swim', 'pool'], [/\brun|running|jog|5k|10k|marathon/i, 'run', 'run', 'track'], [/cycl|bike|ride/i, 'ride', 'ride', 'road'],
    [/gym|workout|lift|train/i, 'train', 'workout', 'gym'], [/yoga|pilates|stretch/i, 'stretch', 'yoga session', 'mat'], [/hike|hiking|mountain|trail/i, 'hike', 'hike', 'trail'],
    [/travel|trip|airport|flight|holiday/i, 'travel', 'trip', 'road'], [/cook|bake|recipe|kitchen/i, 'cook', 'cooking', 'kitchen'],
  ];
  function readStory(c) {
    const st = c.story || {};
    const t = [st.story, st.happened, st.emotion, st.message, st.particular].join(' ');
    const act = ACTS.find((a) => a[0].test(t)) || [null, 'do it', 'thing', 'place'];
    const time = (t.match(/\b\d{1,2}([:.]\d{2})?\s?(AM|PM|am|pm)\b/) || [])[0];
    const lowMot = /no motivation|didn'?t want|didn'?t feel like|tired|exhausted|lazy|almost (didn'?t|stayed|turned|skipped)/i.test(t);
    const sentences = String(st.story || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean)
      .map((s) => s.replace(/^(these|this|the) (pictures?|photos?|images?) (were|was) taken\s*/i, '').replace(/^I want to (communicate|say|show) that\s*/i, '').trim()).map(U.cap);
    let message = st.message || sentences.find((s) => /doesn'?t|sometimes|you just|it'?s not|the point/i.test(s)) || sentences[sentences.length - 1] || '';
    return { verb: act[1], noun: act[2], place: act[3], time, lowMot, sentences, message: message.replace(/\.$/, ''), emotion: st.emotion || '' };
  }
  const short = (s, n = 110) => { s = String(s || '').trim(); if (s.length <= n) return s; const cut = s.slice(0, n); return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '') + '…'; };

  function angles(p, c) {
    const d = readStory(c);
    const r = role(p);
    const noun = audienceNoun(p);
    const prob = short((p.audience || {}).problems || '', 70);
    const when = d.time || 'Before sunrise';
    const list = [
      { id: 'story', name: 'Personal storytelling', approach: 'storytelling', objective: 'trust',
        line: d.lowMot ? `${when}. No motivation. Still showed up.` : `${when}. One ${d.noun}. Here's what actually happened.`,
        why: 'A specific time and an honest feeling make it feel real. Builds trust with people who already follow you.' },
      { id: 'relatable', name: r === 'mom' ? 'Relatable motherhood' : 'Relatable reality', approach: 'vulnerability', objective: 'engagement',
        line: r === 'mom' ? "Nobody tells you how hard it is to find one hour for yourself when you're a mom." : 'Nobody talks about how hard it is to find one hour that is just yours.',
        why: prob ? `Names a frustration your audience has: "${prob}". People comment when they feel seen.` : 'Names a shared frustration; people comment when they feel seen.' },
      { id: 'humour', name: 'Humour', approach: 'humour', objective: 'attention',
        line: `My alarm: ${d.time || '6 AM'}. My excuses: 14. My ${d.noun}: 1.`,
        why: 'Light and shareable: this is reach content for people who don\u2019t know you yet.' },
      { id: 'community', name: 'Community building', approach: 'community', objective: 'engagement',
        line: `To every ${noun} who keeps postponing ${pron(noun)} own plans: this is your reminder.`,
        why: 'Speaks to the group, not about you. Invites people to tag a friend and share their own version.' },
      { id: 'education', name: 'Practical', approach: 'education', objective: 'followers',
        line: `What actually gets me to ${d.verb} when motivation doesn't show up (it's not discipline).`,
        why: 'Saveable and useful. Gives new visitors a reason to follow for more.' },
    ];
    const weak = { id: 'quote', name: 'Motivational quote', approach: 'motivation', objective: 'attention', weak: true,
      line: '“Motivation is temporary. Discipline is forever.”',
      why: 'Challenged: a generic quote your audience has scrolled past a hundred times, and nothing in it is yours.',
      better: 'story', betterWhy: 'The storytelling angle makes the same point with your own detail, and sounds like you.' };
    // Repetition check against this project's history.
    const prev = (p.contents || []).filter((x) => x.id !== c.id && x.angle && x.generated);
    const notes = [];
    prev.slice(-5).forEach((x) => {
      const pd = readStory(x);
      if (pd.noun === d.noun && x.angle.approach) notes.push({ angle: x.angle.approach, text: `You already posted a ${x.angle.approach} ${d.noun} post (“${short(x.title, 40)}”, ${U.fmtDate(x.updated)}). Another approach would keep your feed varied.` });
    });
    list.forEach((a) => { const n = notes.find((x) => x.angle === a.approach); if (n) a.repeat = n.text; });
    // Rotate so motivation-style content is never the default first pick.
    const shift = (p.contents || []).length % list.length;
    const ordered = list.slice(shift).concat(list.slice(0, shift));
    if (String((c.story || {}).story || '').trim().length < 80) {
      ordered.unshift({ id: 'thin', name: 'Add one detail', approach: 'storytelling', objective: 'trust', weak: true, line: 'Your story is quite short.', why: 'Challenged: with this little detail every angle will sound generic. Add one specific thing — a time, what you almost did instead, what someone said — and regenerate.' });
    }
    ordered.splice(3, 0, weak);
    return ordered;
  }

  function roles(n) {
    if (n <= 1) return ['hook'];
    if (n === 2) return ['hook', 'cta'];
    if (n === 3) return ['hook', 'payoff', 'cta'];
    if (n === 4) return ['hook', 'context', 'payoff', 'cta'];
    const r = ['hook', 'context'];
    for (let i = 0; i < n - 4; i++) r.push('development');
    return r.concat(['payoff', 'cta']);
  }
  const ROLE_LABEL = { hook: 'Opening hook', context: 'Context', development: 'Development', payoff: 'Insight / payoff', cta: 'Call to action' };

  function content(p, c, angle, imgInfo) {
    const d = readStory(c);
    const r = role(p);
    const noun = audienceNoun(p);
    const ps = (p.strategy.versions.length ? p.strategy.versions[p.strategy.versions.length - 1].sections.pillars.pillars : pillars(p)) || [];
    const hooks = [
      { text: angle.line, type: angle.approach, why: 'Your chosen angle, as is.' },
      { text: `${d.time || '6 AM'}, zero motivation, one ${d.place}. Guess who still went.`, type: 'curiosity', why: 'Specific setup, open loop: people swipe to see the payoff.' },
      { text: `I almost turned the alarm off. Here's why I didn't.`, type: 'curiosity', why: 'Promises a reason; works for saves.' },
      { text: `The ${d.noun} I didn't want to do (and why I'm glad I did).`, type: 'recognition', why: 'Everyone has a version of this; easy to relate.' },
      { text: `Nobody claps for the ${d.time ? d.time + ' ' : 'early '}${d.noun}. So I'm clapping for myself.`, type: 'emotion', why: 'Quiet pride; fits your self-ironic voice.' },
      { text: d.message ? short(d.message, 80) + '.' : 'Showing up counts, even when it is ugly.', type: 'insight', why: 'Leads with the lesson; stronger as a later slide.' },
    ];
    if (r === 'mom') hooks.push({ text: 'Mom guilt said stay home. I went anyway.', type: 'recognition', why: 'Names a feeling your audience listed.' });
    const seen = new Set();
    const uniqueHooks = hooks.filter((h) => { const k = h.text.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });

    const imgs = (c.media || []).filter((m) => m.kind !== 'video');
    const rs = roles(imgs.length);
    const s = d.sentences;
    const dev = s.filter((x) => !/^(this morning|today)/i.test(x));
    let devIdx = 0;
    const ctaQ = r === 'mom' ? "What's the one thing you do just for you — even on the days you don't feel like it?" : "What's the thing you showed up for this week, even without motivation?";
    const slides = imgs.map((m, i) => {
      const role2 = rs[i];
      let heading = '', body = '';
      if (role2 === 'hook') { heading = angle.line.replace(/(No motivation|Still showed up|zero motivation)/i, '*$1*'); }
      else if (role2 === 'context') { heading = d.time ? `${d.time}. ${U.cap(d.place)}.` : 'This morning.'; body = short(s[0] || (c.story || {}).happened, 120); }
      else if (role2 === 'development') {
        const pick = dev.find((x, j) => j >= devIdx && /motivation|didn|tired|anyway|almost/i.test(x)) || dev[devIdx] || (c.story || {}).happened || '';
        devIdx = dev.indexOf(pick) + 1;
        heading = devIdx <= 2 ? 'Honestly?' : 'And then'; body = short(pick, 120);
      } else if (role2 === 'payoff') {
        const parts = String(d.message || '').split(/(?<=[.!?])\s+/);
        heading = short(parts[0] || 'It counted.', 70).replace(/(before action|show up|counts?)/i, '*$1*'); body = short(parts.slice(1).join(' '), 110); if (body && !/[.!?…]$/.test(body)) body += '.';
      } else { heading = short(ctaQ, 120); body = 'Tell me in the comments. I read every one.'; }
      const info = imgInfo[m.id];
      const notes = [];
      const style = {};
      if (info) notes.push('Photo: ' + info.summary);
      return { id: U.uid('sl'), mediaId: m.id, role: role2, heading, body, style, notes, autoCalm: info ? info.calm : null, zoneStd: info ? info.std : null };
    });

    const story = d.sentences.join(' ');
    const captions = [
      { kind: 'Short and punchy', text: `${d.time || 'Early'}. No motivation. Went anyway.\n\n${d.message ? d.message + '.' : ''}\n\n${ctaQ}` },
      { kind: 'Personal storytelling', text: `${story}\n\n${d.emotion ? 'How it felt: ' + d.emotion.toLowerCase() + '.' : ''}\n\nI'm not writing this because I'm disciplined. I'm writing it because I nearly wasn't.\n\n${ctaQ}`.replace(/\n\n\n+/g, '\n\n') },
      { kind: 'Community engagement', text: `To every ${noun} who keeps saying "tomorrow" — I see you, I'm usually you.\n\nThis morning I wasn't. ${d.message ? d.message + '.' : ''}\n\nLet's make this the place where small wins count. Drop yours below 👇 and send this to the friend who needs it today.` },
    ];
    const ctas = [
      { type: 'Question', text: ctaQ },
      { type: 'Share your experience', text: 'Tell me about the last time you showed up without motivation.' },
      { type: 'Save', text: 'Save this for the next morning motivation doesn\u2019t show up.' },
      { type: 'Share with a friend', text: 'Send this to the friend who keeps saying "tomorrow".' },
      { type: 'Follow', text: `Follow for more ${(ps[0] && ps[0].name.toLowerCase()) || 'real-life content'}.` },
    ];
    const tagMap = { swimming: ['#morningswim', '#swimmingmom'], run: ['#runningmom', '#morningrun'], ride: ['#cyclinglife'], workout: ['#homeworkout'], hike: ['#hikingwithkids'], trip: ['#familytravel'] };
    const hashtags = [...(tagMap[d.noun] || []), '#showupanyway', r === 'mom' ? '#realmotherhood' : '#reallife', r === 'mom' ? '#momlifeunfiltered' : '#smallwins'].slice(0, 5);
    const keywords = [`${d.noun} motivation`, 'showing up without motivation', r === 'mom' ? 'mom fitness' : 'fitness with little time', 'morning routine reality'];
    return { hooks: uniqueHooks.slice(0, 7), hookIdx: 0, slides, captions, captionIdx: 1, ctas, ctaIdx: 0, hashtags: hashtags.join(' '), keywords: keywords.join(', '), roleLabels: ROLE_LABEL };
  }

  function ideasToday(p) {
    const v = p.strategy.versions[p.strategy.versions.length - 1];
    const ps = (v && v.sections.pillars.pillars) || pillars(p);
    const recent = (p.contents || []).slice(-6).map((c) => readStory(c).noun);
    const seed = Store.state.ideaSeed++;
    Store.save();
    const formats = ['Carousel', 'Reel', 'Story poll', 'Carousel', 'Single photo'];
    const objectives = ['engagement', 'attention', 'trust', 'followers', 'monetisation'];
    const out = [];
    for (let i = 0; i < 3; i++) {
      const pl = ps[(seed + i) % ps.length];
      const idea = pl.ideas[(seed + i * 2) % pl.ideas.length];
      const obj = objectives[(seed + i) % objectives.length];
      const balance = recent.length && recent.every((x) => x === recent[0]) ? ' You have posted a lot about ' + recent[0] + ' lately; this keeps the mix balanced.' : '';
      out.push({ pillar: pl.name, idea, format: formats[(seed + i) % formats.length], objective: obj,
        why: { engagement: 'Easy to answer from experience, so it starts conversations.', attention: 'Shareable and quick to get; good for reaching new people.', trust: 'Shows the real you behind the posts; deepens loyalty.', followers: 'Useful and repeatable; gives visitors a reason to follow.', monetisation: 'Shows a product category naturally in your life, which brands look for.' }[obj] + balance });
    }
    return out;
  }

  function insights(p) {
    const rows = (p.metrics || []).filter((m) => Number(m.reach) > 0);
    const out = [];
    if (!rows.length) return out;
    const er = (m) => ((+m.likes || 0) + (+m.comments || 0) + (+m.shares || 0) + (+m.saves || 0)) / (+m.reach || 1);
    const byEr = rows.slice().sort((a, b) => er(b) - er(a));
    out.push({ kind: 'Observed', text: `Highest engagement rate: “${byEr[0].title}” at ${(er(byEr[0]) * 100).toFixed(1)}%.` });
    const nf = rows.slice().sort((a, b) => (+b.newFollowers || 0) - (+a.newFollowers || 0))[0];
    if (+nf.newFollowers) out.push({ kind: 'Observed', text: `Most new followers: “${nf.title}” (+${nf.newFollowers}).` });
    const cm = rows.slice().sort((a, b) => (+b.comments || 0) / (+b.reach || 1) - (+a.comments || 0) / (+a.reach || 1))[0];
    out.push({ kind: 'Observed', text: `Most conversation per person reached: “${cm.title}”.` });
    const byPillar = {};
    rows.forEach((m) => { if (!m.pillar) return; (byPillar[m.pillar] = byPillar[m.pillar] || []).push(er(m)); });
    const pk = Object.entries(byPillar).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length, v.length]).sort((a, b) => b[1] - a[1]);
    if (pk.length > 1) out.push({ kind: 'Correlation', text: `Posts in “${pk[0][0]}” have the highest average engagement (${(pk[0][1] * 100).toFixed(1)}%, ${pk[0][2]} posts). That is a correlation, not a cause.` });
    if (rows.length < 5) out.push({ kind: 'Caution', text: `Only ${rows.length} post${rows.length > 1 ? 's' : ''} recorded. Patterns this early are mostly noise; keep recording.` });
    else out.push({ kind: 'Hypothesis', text: 'Hypothesis to test: specific, time-stamped hooks get more saves than question hooks. Try both on similar posts.' });
    return out;
  }

  return {
    MODE,
    followups: (p) => call(() => followups(p)),
    strategy: (p) => call(() => strategy(p)),
    angles: (p, c) => call(() => angles(p, c)),
    content: (p, c, a, info) => call(() => content(p, c, a, info)),
    ideasToday: (p) => call(() => ideasToday(p)),
    insights, pillars, ROLE_LABEL,
    sync: { strategy },
  };
})();
