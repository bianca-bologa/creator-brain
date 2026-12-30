'use client';
/* One onboarding step (1-5): the fields, autosave, the step rules on Continue, and the shared action bar
   (Back / Save and exit / Continue) that sticks to the bottom of the screen on phones. Ported from
   prototype/js/views-setup.js (Views.onboarding). Step 5 adds the AI follow-up questions. */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { saveOnboardingDraft, submitOnboardingStep } from '@/app/actions/onboarding';
import { translator, type MessageKey } from '@/i18n';
import type { Locale } from '@/i18n/config';
import { STEP_FIELDS, todayIso, validateStep, type FieldDef, type FieldError, type Followup, type FormStep, type StepErrors, type Values } from '@/lib/onboarding';
import { Followups, type FollowupsHandle } from './Followups.client';

const ASKED_ALWAYS = new Set(['info.platform', 'info.status', 'profile.enjoy', 'audience.ideal']);
type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'needName';

export type StepFormProps = {
  locale: Locale;
  step: FormStep;
  projectId: string | null;
  initial: Values;
  /** Saved follower count (for the step 4 target rule). */
  followers: number | null;
  editing: boolean;
  followups?: { items: Followup[]; jobId: string | null; appliedJobId: string | null; jobFailed: boolean };
};

export function StepForm({ locale, step, projectId: initialId, initial, followers, editing, followups }: StepFormProps) {
  const L = translator(locale);
  const router = useRouter();
  const fields = STEP_FIELDS[step];
  const [values, setValues] = useState<Values>(initial);
  const [errors, setErrors] = useState<StepErrors>({});
  const [showSummary, setShowSummary] = useState(false);
  const [save, setSave] = useState<SaveState>('idle');
  const [busy, setBusy] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const projectId = useRef(initialId);
  const [pid, setPid] = useState(initialId);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(values);
  const fu = useRef<FollowupsHandle>(null);

  const currentFollowers = step === 1 ? null : followers;
  const ctx = useCallback(() => ({ currentFollowers: step === 1 ? null : currentFollowers, today: todayIso() }), [step, currentFollowers]);

  /* Saves run one after another, so a new project is created once and later saves update it. */
  const flush = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (!dirty.current) return chain.current;
    dirty.current = false;
    const snapshot = latest.current;
    chain.current = chain.current.then(async () => {
      setSave('saving');
      try {
        const r = await saveOnboardingDraft(projectId.current, step, snapshot);
        if (!r.ok) { setSave('error'); dirty.current = true; return; }
        if (r.projectId && r.projectId !== projectId.current) {
          projectId.current = r.projectId;
          setPid(r.projectId);
          window.history.replaceState(null, '', `/onboarding/${r.projectId}/${step}`);
        }
        setSave(r.saved ? 'saved' : 'needName');
      } catch {
        setSave('error');
        dirty.current = true;
      }
    });
    return chain.current;
  }, [step]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  /* Leaving the page with unsaved typing: save in the background (best effort) and let the browser warn. */
  useEffect(() => {
    const onHide = () => { if (dirty.current) void flush(); };
    const onUnload = (e: BeforeUnloadEvent) => { if (dirty.current) { void flush(); e.preventDefault(); } };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onUnload);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('beforeunload', onUnload); };
  }, [flush]);

  const change = (name: string, v: string) => {
    const next = { ...latest.current, [name]: v };
    latest.current = next;
    setValues(next);
    dirty.current = true;
    if (errors[name]) setErrors((e) => { const n = { ...e }; delete n[name]; return n; });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  };

  const errText = (name: string, code: FieldError) => {
    switch (code) {
      case 'name': return L('ob.err.name');
      case 'creator': return L('ob.err.creator');
      case 'followers': return L('ob.err.followers');
      case 'url': return L('ob.err.url');
      case 'number': return L('ob.err.number');
      case 'date': return L('ob.err.date');
      case 'future': return L('ob.err.future');
      case 'target': return L('ob.err.target', { n: currentFollowers ?? 0 });
      case 'tooLong': return L('ob.err.tooLong');
      default: return name ? L('ob.err.choice') : '';
    }
  };

  const focusField = (name: string) => {
    const el = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`);
    el?.focus();
  };

  const go = async (href: string) => { setBusy(true); await flush(); await fu.current?.flush(); router.push(href); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFatal(null);
    const found = validateStep(step, values, ctx());
    if (Object.keys(found).length) {
      setErrors(found); setShowSummary(true);
      const first = fields.find((f) => found[f.name]);
      if (first) setTimeout(() => focusField(first.name), 0);
      return;
    }
    setBusy(true);
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    dirty.current = false;
    await chain.current;
    await fu.current?.flush();
    try {
      const r = await submitOnboardingStep(projectId.current, step, values);
      if (r.ok) { router.push(r.next); return; }
      if ('errors' in r) {
        setErrors(r.errors); setShowSummary(true);
        const first = fields.find((f) => r.errors[f.name]);
        if (first) setTimeout(() => focusField(first.name), 0);
      } else setFatal(L('ob.err.save'));
    } catch {
      setFatal(L('ob.err.save'));
    }
    setBusy(false);
  };

  const errorCount = Object.keys(errors).length;
  const back = step > 1 && pid ? `/onboarding/${pid}/${step - 1}` : '/';
  const primary = L(step === 5 ? (editing ? 'ob.saveReview' : 'ob.create') : 'common.continue');
  const note = { idle: L('common.savedAuto'), saving: L('common.saving'), saved: L('common.saved'), error: L('common.notSaved'), needName: L('ob.needName') }[save];

  return (
    <form className="ob-card" id="obForm" noValidate onSubmit={submit} aria-describedby={fatal ? 'obFatal' : undefined}>
      <p className="eyebrow">{L('ob.stepOf', { step, total: 6 })}</p>
      <h1>{L(`ob.intro.${step}.h` as MessageKey)}</h1>
      <p className="lede">{L(`ob.intro.${step}.sub` as MessageKey)}</p>
      {showSummary && errorCount ? <div className="callout error" role="alert">{L('ob.err.summary', { n: errorCount })}</div> : null}
      {fatal ? <div className="callout error" role="alert" id="obFatal">{fatal}</div> : null}
      <div className="form-grid">
        {fields.map((f) => (
          <Field key={f.name} f={f} L={L} value={values[f.name] ?? ''} error={errors[f.name] ? errText(f.name, errors[f.name] as FieldError) : null}
            optional={!f.required && !ASKED_ALWAYS.has(f.name)} onChange={change} onBlur={() => void flush()} />
        ))}
      </div>
      {step === 5 && followups ? (
        <Followups ref={fu} key={followups.appliedJobId ?? 'none'} locale={locale} projectId={pid} items={followups.items}
          jobId={followups.jobId} jobFailed={followups.jobFailed} beforeRequest={flush} />
      ) : null}
      <div className="ob-bar" role="group" aria-label={L('ob.actions')}>
        <a className="btn ghost ob-back" href={back} onClick={(e: MouseEvent<HTMLAnchorElement>) => { e.preventDefault(); void go(back); }} aria-disabled={busy || undefined}>{L('common.back')}</a>
        <span className="muted small saved-note" aria-live="polite">{note}</span>
        <button type="button" className="btn ghost ob-exit" disabled={busy} onClick={() => void go('/')}>{L('ob.saveExit')}</button>
        <button type="submit" className="btn primary ob-primary" disabled={busy} aria-busy={busy || undefined}>{primary}</button>
      </div>
    </form>
  );
}

function Field({ f, L, value, error, optional, onChange, onBlur }: {
  f: FieldDef; L: ReturnType<typeof translator>; value: string; error: string | null; optional: boolean;
  onChange: (name: string, v: string) => void; onBlur: () => void;
}) {
  const id = `f_${f.name.replace('.', '_')}`;
  const label = L(`ob.f.${f.name}.label` as MessageKey);
  const ph = f.ph ? L(`ob.f.${f.name}.ph` as MessageKey) : undefined;
  const errId = `${id}_err`;
  const common = {
    id, name: f.name, 'data-field': f.name, value, onBlur,
    'aria-invalid': error ? true : undefined, 'aria-describedby': error ? errId : undefined,
    'aria-required': f.required ? true : undefined,
  } as const;
  const opt = optional ? <span className="opt">{L('common.optional')}</span> : null;
  const err = error ? <p className="field-error" id={errId}>{error}</p> : null;
  if (f.type === 'radios') {
    const optLabel = (v: string) => L((f.name === 'info.platform' ? `platform.${v}` : `status.account.${v}`) as MessageKey);
    return (
      <fieldset className={`field${f.wide ? ' wide' : ''}`} aria-describedby={error ? errId : undefined}>
        <legend>{label}{opt}</legend>
        <div className="radio-row">
          {(f.options ?? []).map((v, i) => (
            <label key={v} className="pill-radio">
              <input type="radio" name={f.name} value={v} checked={value === v} onChange={() => onChange(f.name, v)} data-field={i === 0 ? f.name : undefined} />
              <span>{optLabel(v)}</span>
            </label>
          ))}
        </div>
        {err}
      </fieldset>
    );
  }
  return (
    <div className={`field${f.wide ? ' wide' : ''}`}>
      <label htmlFor={id}>{label}{opt}</label>
      {f.type === 'textarea'
        ? <textarea {...common} rows={f.rows ?? 3} maxLength={f.maxLength} placeholder={ph} onChange={(e) => onChange(f.name, e.target.value)} />
        : <input {...common}
            type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'url' ? 'url' : 'text'}
            inputMode={f.inputMode} min={f.type === 'number' ? 0 : f.type === 'date' ? tomorrow() : undefined} step={f.type === 'number' ? 1 : undefined}
            maxLength={f.type === 'number' || f.type === 'date' ? undefined : f.maxLength} placeholder={ph}
            autoComplete={f.type === 'url' ? 'url' : 'off'} autoCapitalize={f.type === 'url' ? 'none' : undefined}
            onChange={(e) => onChange(f.name, e.target.value)} />}
      {err}
    </div>
  );
}

const tomorrow = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 1); return todayIso(d); };
