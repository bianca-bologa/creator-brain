'use client';
/* A navigation link that marks itself as the current page. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/');
}

export function NavLink({ href, className, activeClass = 'active', children, onClick, ariaLabel }: {
  href: string; className: string; activeClass?: string; children: ReactNode; onClick?: () => void; ariaLabel?: string;
}) {
  const on = isActive(usePathname(), href);
  return (
    <Link href={href} className={`${className}${on ? ' ' + activeClass : ''}`} aria-current={on ? 'page' : undefined} aria-label={ariaLabel} onClick={onClick}>
      {children}
    </Link>
  );
}
