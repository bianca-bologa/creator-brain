'use client';
/* The phone "More" tab: a bottom sheet with the remaining pages, theme, language and sign-out. */
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { isActive } from './NavLink';

export function MoreSheet({ title, closeLabel, pagesLabel, links, foot, moreHrefs }: {
  title: string; closeLabel: string; pagesLabel: string;
  links: ReactNode; foot: ReactNode; moreHrefs: string[];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  useEffect(() => { ref.current?.close(); }, [pathname]);
  const on = moreHrefs.some((h) => isActive(pathname, h));
  return (
    <>
      <button type="button" className={`tab-link${on ? ' active' : ''}`} aria-haspopup="dialog" aria-controls="moreSheet" onClick={() => ref.current?.showModal()}>
        <span className="tab-ico"><Icon name="more" /></span><span>{title}</span>
      </button>
      <dialog className="sheet" id="moreSheet" aria-labelledby="moreTitle" ref={ref} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
        <div className="sheet-head">
          <h2 id="moreTitle" className="h3">{title}</h2>
          <button type="button" className="btn ghost small" onClick={() => ref.current?.close()}>{closeLabel}</button>
        </div>
        <nav className="sheet-nav" aria-label={pagesLabel}>{links}</nav>
        <div className="sheet-foot">{foot}</div>
      </dialog>
    </>
  );
}
