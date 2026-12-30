'use client';
import { useActionState, useState } from 'react';
import { createProjectAction, type NewProjectState } from './actions';

type Labels = { name: string; nameHint: string; creator: string; optional: string; platform: string; create: string; creating: string; errName: string; errGeneric: string };

export function NewProjectForm({ labels, platforms }: { labels: Labels; platforms: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<NewProjectState, FormData>(createProjectAction, null);
  const [name, setName] = useState('');
  const [creator, setCreator] = useState('');
  return (
    <form action={action} className="card" noValidate>
      {state?.error === 'generic' ? <div className="callout error" role="alert">{labels.errGeneric}</div> : null}
      <div className="field">
        <label htmlFor="name">{labels.name}</label>
        <p className="hint" id="name-hint">{labels.nameHint}</p>
        <input id="name" name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="off" aria-describedby={state?.error === 'name' ? 'name-hint name-err' : 'name-hint'} aria-invalid={state?.error === 'name' ? true : undefined} />
        {state?.error === 'name' ? <p className="field-error" id="name-err" role="alert">{labels.errName}</p> : null}
      </div>
      <div className="field">
        <label htmlFor="creatorName">{labels.creator}<span className="opt">{labels.optional}</span></label>
        <input id="creatorName" name="creatorName" value={creator} onChange={(e) => setCreator(e.target.value)} maxLength={120} autoComplete="off" />
      </div>
      <fieldset>
        <legend>{labels.platform}</legend>
        <div className="radio-row">
          {platforms.map((p, i) => (
            <label key={p.id} className="pill-radio"><input type="radio" name="platform" value={p.id} defaultChecked={i === 0} /><span>{p.label}</span></label>
          ))}
        </div>
      </fieldset>
      <div className="form-actions row end">
        <button type="submit" className="btn primary large" disabled={pending}>{pending ? labels.creating : labels.create}</button>
      </div>
    </form>
  );
}
