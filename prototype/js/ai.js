/* AI layer — MOCK MODE.
   Every function here is the contract a real, server-side LLM call would fulfil (structured JSON in, structured JSON out).
   In this prototype the outputs are composed locally from the creator's own inputs, so they react to what you type,
   but they are NOT a language model. The UI labels this clearly as "Mock AI".

   LANGUAGE: every output is written in the app language (I18n.lang, 'ro' by default). The sentences come from the
   `ai.*` entries of the active dictionary, not from translation of English output. The real server call must receive
   the same language code (send `lang` with the request body) and the system prompt must tell the model to write natively
   in that language for that market: for Romanian, contemporary Instagram/TikTok Romanian written WITHOUT diacritics
   (a not ă/â, i not î, s not ș, t not ț: a product decision), Romanian hashtags and local references. Generated objects carry
   `lang` so saved content keeps the language it was written in when the app language changes later.
   Reading the creator's input (regexes below) accepts both English and Romanian. */
'use strict';

const AI = (() => {
  const MODE = 'mock';

  async function call(fn) {
    const st = Store.state.settings;
    if (st.latency) await U.sleep(650 + Math.random() * 700);
    if (st.simulateError) throw new Error(L('ai.simulatedError'));
    return fn();
  }

  /* Word match that works with Romanian letters (\b treats ă, ș, ț as non-word characters). */
  const words = (list) => new RegExp(`(?<!\\p{L})(?:${list})(?!\\p{L})`, 'iu');
  const list = (key) => { const v = I18n.val(key); return Array.isArray(v) ? v.slice() : []; };

  /* ---------- Reading the creator ---------- */
  const all = (p) => [p.profile, p.audience, p.objectives].map((o) => Object.values(o || {}).join(' ')).join(' ') + ' ' + (p.extra || '');
  function role(p) {
    const t = all(p);
    if (words('mom|mum|mother|motherhood|moms|mamă|mama|mame|mami|mămică|mămici|mamicilor|mămicilor|maternitate|maternității|mamele').test(t)) return 'mom';
    if (words('dad|father|fatherhood|tată|tatăl|tati|tătic|tați|paternitate').test(t)) return 'dad';
    if (words('kids|children|parent|copii|copiii|copil|copilul|părinte|părinți').test(t)) return 'parent';
    return null;
  }
  const audienceNoun = (p) => {
    const t = String((p.audience || {}).ideal || '') + ' ' + ((p.audience || {}).gender || '');
    if (/moms?|mothers?|mame|mămici|mamici|mamele/i.test(t)) return 'mom';
    if (/wom[ae]n|femei|femeile/i.test(t)) return 'woman';
    if (/\bmen\b|dads?|bărbați|barbati|tați/i.test(t)) return 'guy';
    return 'person';
  };

  function interests(p) {
    const t = String((p.profile || {}).enjoy || '') + ', ' + String((p.profile || {}).topics || '');
    return t.replace(/^\s*(i (really )?(enjoy|love|like)|îmi place( mult)?( să)?|imi place( sa)?|ador( să)?|iubesc( să)?)\s*/iu, '')
      .split(new RegExp(',|;|\\n|(?<!\\p{L})(?:and|și|si)(?!\\p{L})', 'iu'))
      .map((x) => (x || '').replace(/^\s*(i (enjoy|love|like)|doing|sharing|talking about|encouraging|să |sa |fac |împărtășesc |vorbesc despre |încurajez |povestesc despre )\s*/iu, '').trim())
      .map(asNoun).filter((x) => x.length > 2 && x.length < 70);
  }
  /* Romanian answers come as verbs ("Îmi place să alerg, să înot"); the strategy text needs nouns ("alergat, înot"). */
  /* Patterns accept input with or without diacritics; the output is written without them (Romanian UI rule). */
  const RO_NOUNS = [[/^alerg(?!\p{L})/iu, 'alergat'], [/^[îi]not(?!\p{L})/iu, 'inot'], [/^merg (cu|pe) biciclet[ăa]/iu, 'mers pe bicicleta'], [/^merg pe munte/iu, 'drumetii pe munte'],
    [/^c[ăa]l[ăa]toresc/iu, 'calatorii'], [/^g[ăa]tesc/iu, 'gatit'], [/^fac sport/iu, 'sport'], [/^fac(em)? prostioare/iu, 'prostioare'], [/^fac yoga/iu, 'yoga'], [/^dansez/iu, 'dans'],
    [/^citesc/iu, 'citit'], [/^pictez/iu, 'pictura'], [/^ar[ăa]t cum e /iu, ''], [/^ar[ăa]t /iu, ''], [/^le [îi]ncurajez pe /iu, 'incurajarea altor '], [/^[îi]ncurajez /iu, 'incurajarea ']];
  function asNoun(x) { for (const [re, to] of RO_NOUNS) if (re.test(x)) return x.replace(re, to).trim(); return x; }

  /* Pillar buckets: detection is bilingual; names, reasons, series and ideas come from ai.bucket.<id>.* */
  const BUCKETS = [
    { id: 'fitness', re: /run|cycl|swim|gym|fitness|train|yoga|race|sport|workout|hik|alerg|ciclism|biciclet|înot|inot|bazin|sală|antren|maraton|cros|drumeț|munte/i },
    { id: 'family', re: /mother|mom|kid|child|parent|famil|mamă|mama|mame|mămic|copi|părint|maternit/i },
    { id: 'travel', re: /travel|trip|holiday|vacation|călăt|calat|excursi|vacanț|vacant/i },
    { id: 'humour', re: /funny|humou?r|laugh|joke|silly|amuzant|umor|râd|rad|glum|haios|nebunii/i },
    { id: 'self', re: /women|prioriti|themselves|self|confiden|encourag|femei|priorit|încreder|încuraj|incuraj|pe ele/i },
    { id: 'food', re: /food|cook|recipe|eat|nutrition|mânc|manc|gătit|gatit|rețet|retet|nutriț/i },
    { id: 'business', re: /business|work|career|entrepreneur|money|afacer|carier|antreprenor|bani/i },
  ];
  function bucketName(id, r) {
    if (id === 'fitness') return L(r === 'mom' ? 'ai.bucket.fitness.nameMom' : r ? 'ai.bucket.fitness.nameKids' : 'ai.bucket.fitness.name');
    if (id === 'family') return L(r === 'mom' ? 'ai.bucket.family.nameMom' : 'ai.bucket.family.name');
    return L(`ai.bucket.${id}.name`);
  }

  function pillars(p) {
    const t = interests(p).join(' | ') + ' ' + all(p);
    const r = role(p);
    const ps = BUCKETS.filter((b) => b.re.test(t)).slice(0, 4).map((b) => ({ name: bucketName(b.id, r), why: L(`ai.bucket.${b.id}.why`), series: L(`ai.bucket.${b.id}.series`), ideas: list(`ai.bucket.${b.id}.ideas`) }));
    if (ps.length < 3) interests(p).slice(0, 3 - ps.length).forEach((i) => ps.push({ name: U.cap(i), why: L('ai.pillar.ownWhy'), series: L('ai.pillar.ownSeries', { x: U.cap(i) }), ideas: [L('ai.pillar.ownIdea1', { x: i }), L('ai.pillar.ownIdea2', { x: i }), L('ai.pillar.ownIdea3', { x: i })] }));
    const shares = ps.length === 4 ? [35, 30, 20, 15] : ps.length === 3 ? [40, 35, 25] : [60, 40];
    return ps.map((x, i) => Object.assign(x, { share: shares[i] || 10 }));
  }

  /* ---------- Onboarding follow-ups ---------- */
  function followups(p) {
    const q = [];
    if (!p.profile.refuse) q.push({ id: 'refuse', q: L(role(p) ? 'ai.fu.refuseKids' : 'ai.fu.refuse'), a: '' });
    if (!p.audience.problems) q.push({ id: 'problems', q: L('ai.fu.problems'), a: '' });
    if (!p.objectives.followerTarget && !p.objectives.incomeTarget) q.push({ id: 'goal', q: L('ai.fu.goal'), a: '' });
    if (!p.profile.style) q.push({ id: 'style', q: L('ai.fu.style'), a: '' });
    if (!q.length) q.push({ id: 'time', q: L('ai.fu.time'), a: '' });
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
    const name = i.creator || L('ai.you');
    const r = role(p);
    const ps = pillars(p);
    const noun = audienceNoun(p);
    const fol = Number(i.followers) || 0;
    const target = Number(ob.followerTarget) || 0;
    const m = months(ob.followerDate);
    const it = interests(p);
    const n0 = (x) => I18n.num(x, { maximumFractionDigits: 0 });

    let growthMath = L('ai.st.growthNone');
    if (target && fol && m) {
      const mult = target / fol;
      const rate = (Math.pow(mult, 1 / m) - 1) * 100;
      growthMath = L('ai.st.growthMath', { from: L('common.followers', { n: fol }), to: L('common.followers', { n: target }), months: L('ai.st.months', { n: m }), mult: n0(mult), rate: n0(rate) }) + ' ' + L(rate > 15 ? 'ai.st.growthAmbitious' : 'ai.st.growthRealistic') + ' ' + L('ai.st.growthNote');
    }
    const income = Number(ob.incomeTarget) || 0;
    const incomeNote = income ? L('ai.st.income', { income: U.fmtNum(income), followers: L('common.followers', { n: fol }) }) : L('ai.st.incomeNone');
    const what = it.slice(0, 3).join(', ') || L('ai.st.everyday');

    const S = {};
    S.positioning = { body: L(r === 'mom' ? 'ai.st.positioningMom' : 'ai.st.positioning', { name, what }) + (pr.different ? ' ' + L('ai.st.inYourWords', { quote: pr.different }) : '') + '\n\n' + L(r === 'mom' ? 'ai.st.lineMom' : 'ai.st.line', { topic: it[0] || L('ai.st.everyday'), Topic: U.cap(it[0] || L('ai.st.everyday')) }) };
    S.uvp = { body: L('ai.st.uvp') + (pr.values ? '\n\n' + L('ai.st.values', { values: pr.values }) : '') };
    S.audience = {
      said: [au.ideal, au.age && L('ai.st.age', { age: au.age }), au.location, au.interests && L('ai.st.interests', { x: au.interests }), au.problems && L('ai.st.problems', { x: au.problems }), au.aspirations && L('ai.st.aspirations', { x: au.aspirations })].filter(Boolean).join('\n') || L('ai.st.nothing'),
      hypothesis: L(noun === 'mom' ? 'ai.st.audienceHypMom' : 'ai.st.audienceHyp'),
      body: '',
    };
    S.personas = { body: L('ai.st.personas'), hypothesis: L('ai.st.personasHyp') };
    S.pillars = { body: ps.map((x) => L('ai.st.pillarLine', { name: x.name, share: x.share, why: x.why })).join('\n'), pillars: ps };
    S.formats = { body: L('ai.st.formats') };
    S.frequency = { body: L(/3[–-]?4|three|four|trei|patru/i.test(p.extra || '') ? 'ai.st.frequencySaid' : 'ai.st.frequency') };
    S.community = { body: L('ai.st.community', { group: L(noun === 'mom' ? 'ai.st.groupMom' : 'ai.st.group') }) + (au.community ? '\n\n' + L('ai.st.communityWant', { x: au.community }) : '') };
    S.growth = { body: L('ai.st.growth') + '\n\n' + growthMath, said: target ? L('ai.st.target', { target: L('common.followers', { n: target }), date: U.fmtDate(ob.followerDate) }) : '', hypothesis: L('ai.st.growthHyp') };
    S.partnerships = { body: (ob.partners ? L('ai.st.partnersNamed', { x: ob.partners }) : L('ai.st.partnersNone')) + '\n' + L('ai.st.partnerships', { industries: ob.industries || L('ai.st.yourIndustries') }) };
    const ownProduct = ob.monetisation && /plan|course|program|product|curs|produs|ghid/i.test(ob.monetisation);
    S.monetisation = { body: L('ai.st.monetisation', { stage3: ownProduct ? L('ai.st.ownProductSaid', { x: ob.monetisation }) : L('ai.st.ownProduct') }) + '\n\n' + incomeNote + '\n\n' + L('ai.st.noGuarantee'), hypothesis: L('ai.st.monetisationHyp') };
    S.tone = { body: (pr.style || L('ai.st.toneDefault')) + '\n' + L('ai.st.tone') + (pr.personality ? '\n' + L('ai.st.personality', { x: pr.personality }) : '') };
    S.series = { body: ps.map((x) => L('ai.st.seriesLine', { series: x.series, name: x.name.toLowerCase() })).join('\n') };
    S.experiments = { body: L('ai.st.experiments') };
    Data.STRATEGY_SECTIONS.forEach(([k, title]) => { S[k] = Object.assign({ title, body: '', said: '', hypothesis: '' }, S[k] || {}); S[k].title = title; });
    return S;
  }

  /* ---------- Content: reading the story ---------- */
  /* [pattern, activity id]. The words used in the output come from ai.act.<id>.* in the active language. */
  const ACTS = [
    [/swim|pool|lengths?|înot|inot|bazin|piscin|lungimi/i, 'swim'], [/\brun|running|jog|5k|10k|marathon|alerg|maraton|semimaraton/i, 'run'], [/cycl|bike|ride|biciclet|ciclism|pedal/i, 'ride'],
    [/gym|workout|lift|train|sală|sala de|antrenament|greutăți|haltere/i, 'train'], [/yoga|pilates|stretch|întinder|stretching/i, 'stretch'], [/hike|hiking|mountain|trail|drumeț|munte|traseu/i, 'hike'],
    [/travel|trip|airport|flight|holiday|călători|calatori|excursi|aeroport|zbor|vacanț/i, 'travel'], [/cook|bake|recipe|kitchen|gătit|gatit|gătesc|copt|rețet|bucătări/i, 'cook'],
  ];
  const act = (id, field) => L(`ai.act.${id}.${field}`);
  function readStory(c) {
    const st = c.story || {};
    const t = [st.story, st.happened, st.emotion, st.message, st.particular].join(' ');
    const a = ACTS.find((x) => x[0].test(t));
    const id = a ? a[1] : 'other';
    const en = t.match(/\b(\d{1,2}(?:[:.]\d{2})?)\s?(AM|PM|am|pm)\b/);
    const ro = t.match(/(?:\bla|\bde la|\bora|\bpe la)\s+(\d{1,2}(?:[:.]\d{2})?)(?!\d)/i) || t.match(/\b(\d{1,2}[:.]\d{2})\b/);
    /* Times are shown the local way: "6 AM" in English, "6:00" in Romanian. */
    let time = null;
    if (en || ro) {
      const raw = (en || ro)[1].replace('.', ':');
      const [hh, mm] = raw.split(':');
      const pm = en && /pm/i.test(en[2]) && +hh < 12;
      time = I18n.lang === 'en' && en ? en[0].toUpperCase().replace(/\s?(AM|PM)/, ' $1') : `${pm ? +hh + 12 : +hh}:${mm || '00'}`;
    }
    const lowMot = /no motivation|didn'?t want|didn'?t feel like|tired|exhausted|lazy|almost (didn'?t|stayed|turned|skipped)|n-?aveam (deloc )?chef|fără chef|fara chef|fără (pic de )?motivație|nu voiam|nu vroiam|obosit|leneș|lenes|aproape (am |că |ca )?(renunțat|oprit|rămas|sărit)/i.test(t);
    const sentences = String(st.story || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter(Boolean)
      .map((s) => s.replace(/^(these|this|the) (pictures?|photos?|images?) (were|was) taken\s*/i, '').replace(/^I want to (communicate|say|show) that\s*/i, '')
        .replace(/^(pozele|fotografiile|imaginile|poza|fotografia)( de aici)? (sunt|au fost făcute|e|este|a fost făcută)( de)?\s*/i, '').replace(/^vreau să (transmit|spun|arăt)( că)?\s*/i, '').trim()).filter(Boolean).map(U.cap);
    const message = st.message || sentences.find((s) => /doesn'?t|sometimes|you just|it'?s not|the point|nu vine|uneori|pur și simplu|nu e |nu este|ideea/i.test(s)) || sentences[sentences.length - 1] || '';
    return { act: id, verb: act(id, 'verb'), noun: act(id, 'noun'), place: act(id, 'place'), time, lowMot, sentences, message: message.replace(/\.$/, ''), emotion: st.emotion || '' };
  }
  const endStop = (s) => (/[.!?…]$/u.test(s) ? s : s + '.');
  const short = (s, n = 110) => { s = String(s || '').trim(); if (s.length <= n) return s; const cut = s.slice(0, n); return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '') + '…'; };
  const highlight = (text, key) => { const pat = L(key); return pat && pat !== key ? text.replace(new RegExp(`(${pat})`, 'iu'), '*$1*') : text; };

  function angles(p, c) {
    const d = readStory(c);
    const r = role(p);
    const noun = audienceNoun(p);
    const prob = short((p.audience || {}).problems || '', 70);
    const when = d.time || L('ai.beforeSunrise');
    const list2 = [
      { id: 'story', approach: 'storytelling', objective: 'trust', name: L('ai.angle.story.name'),
        line: d.lowMot ? L('ai.angle.story.lineLow', { time: when }) : L('ai.angle.story.line', { time: when, one: act(d.act, 'one') }),
        why: L('ai.angle.story.why') },
      { id: 'relatable', approach: 'vulnerability', objective: 'engagement', name: L(r === 'mom' ? 'ai.angle.relatable.nameMom' : 'ai.angle.relatable.name'),
        line: L(r === 'mom' ? 'ai.angle.relatable.lineMom' : 'ai.angle.relatable.line'),
        why: prob ? L('ai.angle.relatable.whyProb', { prob }) : L('ai.angle.relatable.why') },
      { id: 'humour', approach: 'humour', objective: 'attention', name: L('ai.angle.humour.name'),
        line: L('ai.angle.humour.line', { time: d.time || L('ai.defaultTime'), tally: act(d.act, 'tally') }),
        why: L('ai.angle.humour.why') },
      { id: 'community', approach: 'community', objective: 'engagement', name: L('ai.angle.community.name'),
        line: L('ai.angle.community.line', { who: L('ai.noun.' + noun), pron: L('ai.pron.' + noun) }),
        why: L('ai.angle.community.why') },
      { id: 'education', approach: 'education', objective: 'followers', name: L('ai.angle.education.name'),
        line: L('ai.angle.education.line', { verb: d.verb }),
        why: L('ai.angle.education.why') },
    ];
    const weak = { id: 'quote', approach: 'motivation', objective: 'attention', weak: true, name: L('ai.angle.quote.name'),
      line: L('ai.angle.quote.line'), why: L('ai.angle.quote.why'), better: 'story', betterWhy: L('ai.angle.quote.betterWhy') };
    // Repetition check against this project's history.
    const prev = (p.contents || []).filter((x) => x.id !== c.id && x.angle && x.generated);
    const notes = [];
    prev.slice(-5).forEach((x) => {
      const pd = readStory(x);
      if (pd.act === d.act && x.angle.approach) notes.push({ angle: x.angle.approach, text: L('ai.angle.repeat', { approach: L('approach.' + x.angle.approach).toLowerCase(), noun: d.noun, title: short(x.title, 40), date: U.fmtDate(x.updated) }) });
    });
    list2.forEach((a) => { const n = notes.find((x) => x.angle === a.approach); if (n) a.repeat = n.text; });
    // Rotate so motivation-style content is never the default first pick.
    const shift = (p.contents || []).length % list2.length;
    const ordered = list2.slice(shift).concat(list2.slice(0, shift));
    if (String((c.story || {}).story || '').trim().length < 80) {
      ordered.unshift({ id: 'thin', approach: 'storytelling', objective: 'trust', weak: true, name: L('ai.angle.thin.name'), line: L('ai.angle.thin.line'), why: L('ai.angle.thin.why') });
    }
    ordered.splice(3, 0, weak);
    ordered.forEach((a) => { a.lang = I18n.lang; });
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
  const roleLabels = () => Object.fromEntries(['hook', 'context', 'development', 'payoff', 'cta'].map((k) => [k, L('role.' + k)]));

  function content(p, c, angle, imgInfo) {
    const d = readStory(c);
    const r = role(p);
    const noun = audienceNoun(p);
    const ps = (p.strategy.versions.length ? p.strategy.versions[p.strategy.versions.length - 1].sections.pillars.pillars : pillars(p)) || [];
    const time = d.time || L('ai.defaultTime');
    const hooks = [
      { text: angle.line, type: angle.approach, why: L('ai.hook.asIs') },
      { text: L('ai.hook.h2', { time, place: d.place, to: act(d.act, 'to') }), type: 'curiosity', why: L('ai.hook.h2why') },
      { text: L('ai.hook.h3'), type: 'curiosity', why: L('ai.hook.h3why') },
      { text: L('ai.hook.h4', { theNoun: U.cap(act(d.act, 'the')) }), type: 'recognition', why: L('ai.hook.h4why') },
      { text: L(d.time ? 'ai.hook.h5time' : 'ai.hook.h5', { time: d.time, the: act(d.act, 'the') }), type: 'emotion', why: L('ai.hook.h5why') },
      { text: d.message ? endStop(short((d.message.match(/^[^.!?…]+[.!?…]/u) || [d.message])[0], 80)) : L('ai.hook.h6'), type: 'insight', why: L('ai.hook.h6why') },
    ];
    if (r === 'mom') hooks.push({ text: L('ai.hook.mom'), type: 'recognition', why: L('ai.hook.momWhy') });
    const seen = new Set();
    const uniqueHooks = hooks.filter((h) => { const k = h.text.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });

    const imgs = (c.media || []).filter((m) => m.kind !== 'video');
    const rs = roles(imgs.length);
    const s = d.sentences;
    const dev = s.filter((x) => !/^(this morning|today|azi|astăzi|astazi|azi-dimineață|în dimineața asta)/i.test(x));
    let devIdx = 0;
    const ctaQ = L(r === 'mom' ? 'ai.ctaQMom' : 'ai.ctaQ');
    const slides = imgs.map((m, i) => {
      const role2 = rs[i];
      let heading = '', body = '';
      if (role2 === 'hook') { heading = highlight(angle.line, 'ai.hl.hook'); }
      else if (role2 === 'context') { heading = d.time ? `${d.time}. ${U.cap(d.place)}.` : L('ai.slide.thisMorning'); body = short(s[0] || (c.story || {}).happened, 120); }
      else if (role2 === 'development') {
        const pick = dev.find((x, j) => j >= devIdx && /motivation|didn|tired|anyway|almost|chef|motivați|obosit|oricum|totuși|aproape/i.test(x)) || dev[devIdx] || (c.story || {}).happened || '';
        devIdx = dev.indexOf(pick) + 1;
        heading = L(devIdx <= 2 ? 'ai.slide.honestly' : 'ai.slide.andThen'); body = short(pick, 120);
      } else if (role2 === 'payoff') {
        const parts = String(d.message || '').split(/(?<=[.!?])\s+/);
        heading = highlight(short(parts[0] || L('ai.slide.itCounted'), 70), 'ai.hl.payoff'); body = short(parts.slice(1).join(' '), 110); if (body && !/[.!?…]$/.test(body)) body += '.';
      } else { heading = short(ctaQ, 120); body = L('ai.slide.ctaBody'); }
      const info = imgInfo[m.id];
      const notes = [];
      const style = {};
      if (info) notes.push(L('ai.slide.photoNote', { summary: info.summary }));
      return { id: U.uid('sl'), mediaId: m.id, role: role2, heading, body, style, notes, autoCalm: info ? info.calm : null, zoneStd: info ? info.std : null };
    });

    const story = d.sentences.join(' ');
    const msg = d.message ? d.message + '.' : '';
    const captions = [
      { kind: L('ai.cap.short'), text: L('ai.cap.shortText', { time: d.time || L('ai.early'), message: msg, cta: ctaQ }) },
      { kind: L('ai.cap.story'), text: L('ai.cap.storyText', { story, feeling: d.emotion ? L('ai.cap.feeling', { x: d.emotion.toLowerCase() }) : '', cta: ctaQ }).replace(/\n\n\n+/g, '\n\n') },
      { kind: L('ai.cap.community'), text: L('ai.cap.communityText', { who: L('ai.noun.' + noun), message: msg }).replace(/ +\n/g, '\n') },
    ];
    const ctas = [
      { type: L('ai.cta.question'), text: ctaQ },
      { type: L('ai.cta.share'), text: L('ai.cta.shareText') },
      { type: L('ai.cta.save'), text: L('ai.cta.saveText') },
      { type: L('ai.cta.friend'), text: L('ai.cta.friendText') },
      { type: L('ai.cta.follow'), text: L('ai.cta.followText', { what: (ps[0] && ps[0].name.toLowerCase()) || L('ai.cta.followDefault') }) },
    ];
    /* Hashtags are chosen per market (Romanian tags for Romanian content), not translated. */
    const hashtags = [...list('ai.tags.' + d.act), ...list(r === 'mom' ? 'ai.tags.mom' : 'ai.tags.general')].filter((x, i, a) => a.indexOf(x) === i).slice(0, 5);
    const keywords = [L('ai.kw.noun', { noun: d.noun }), L('ai.kw.showUp'), L(r === 'mom' ? 'ai.kw.mom' : 'ai.kw.fitness'), L('ai.kw.morning')];
    return { lang: I18n.lang, hooks: uniqueHooks.slice(0, 7), hookIdx: 0, slides, captions, captionIdx: 1, ctas, ctaIdx: 0, hashtags: hashtags.join(' '), keywords: keywords.join(', '), roleLabels: roleLabels() };
  }

  function ideasToday(p) {
    const v = p.strategy.versions[p.strategy.versions.length - 1];
    const ps = (v && v.sections.pillars.pillars) || pillars(p);
    const recent = (p.contents || []).slice(-6).map((c) => readStory(c).noun);
    const seed = Store.state.ideaSeed++;
    Store.save();
    const formats = ['carousel', 'reel', 'poll', 'carousel', 'photo'];
    const objectives = ['engagement', 'attention', 'trust', 'followers', 'monetisation'];
    const out = [];
    for (let i = 0; i < 3; i++) {
      const pl = ps[(seed + i) % ps.length];
      const idea = pl.ideas[(seed + i * 2) % pl.ideas.length];
      const obj = objectives[(seed + i) % objectives.length];
      const balance = recent.length && recent.every((x) => x === recent[0]) ? ' ' + L('ai.idea.balance', { x: recent[0] }) : '';
      out.push({ pillar: pl.name, idea, format: L('ai.idea.fmt.' + formats[(seed + i) % formats.length]), objective: obj, why: L('ai.idea.why.' + obj) + balance });
    }
    return out;
  }

  /* kind is an id (observed, correlation, caution, hypothesis); the view shows its label. */
  function insights(p) {
    const rows = (p.metrics || []).filter((m) => Number(m.reach) > 0);
    const out = [];
    if (!rows.length) return out;
    const pct = (x) => I18n.num(x * 100, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
    const er = (m) => ((+m.likes || 0) + (+m.comments || 0) + (+m.shares || 0) + (+m.saves || 0)) / (+m.reach || 1);
    const byEr = rows.slice().sort((a, b) => er(b) - er(a));
    out.push({ kind: 'observed', text: L('ai.ins.topEr', { title: byEr[0].title, rate: pct(er(byEr[0])) }) });
    const nf = rows.slice().sort((a, b) => (+b.newFollowers || 0) - (+a.newFollowers || 0))[0];
    if (+nf.newFollowers) out.push({ kind: 'observed', text: L('ai.ins.topFollowers', { title: nf.title, n: +nf.newFollowers }) });
    const cm = rows.slice().sort((a, b) => (+b.comments || 0) / (+b.reach || 1) - (+a.comments || 0) / (+a.reach || 1))[0];
    out.push({ kind: 'observed', text: L('ai.ins.topConversation', { title: cm.title }) });
    const byPillar = {};
    rows.forEach((m) => { if (!m.pillar) return; (byPillar[m.pillar] = byPillar[m.pillar] || []).push(er(m)); });
    const pk = Object.entries(byPillar).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length, v.length]).sort((a, b) => b[1] - a[1]);
    if (pk.length > 1) out.push({ kind: 'correlation', text: L('ai.ins.pillar', { pillar: pk[0][0], rate: pct(pk[0][1]), n: pk[0][2] }) });
    if (rows.length < 5) out.push({ kind: 'caution', text: L('ai.ins.few', { n: rows.length }) });
    else out.push({ kind: 'hypothesis', text: L('ai.ins.hypothesis') });
    return out;
  }

  return {
    MODE,
    followups: (p) => call(() => followups(p)),
    strategy: (p) => call(() => strategy(p)),
    angles: (p, c) => call(() => angles(p, c)),
    content: (p, c, a, info) => call(() => content(p, c, a, info)),
    ideasToday: (p) => call(() => ideasToday(p)),
    insights, pillars,
    get ROLE_LABEL() { return roleLabels(); },
    sync: { strategy },
  };
})();
