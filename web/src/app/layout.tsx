import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { getLocale, getTheme } from '@/server/preferences';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Creator Brain', template: '%s · Creator Brain' },
  applicationName: 'Creator Brain',
  manifest: '/manifest.webmanifest',
  icons: { icon: [{ url: '/icons/icon.svg', type: 'image/svg+xml' }], apple: '/icons/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Creator Brain', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f5f2' },
    { media: '(prefers-color-scheme: dark)', color: '#141312' },
  ],
};

/* Language and theme come from cookies, so the first HTML already has the right lang and colours (no flash). */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, theme] = await Promise.all([getLocale(), getTheme()]);
  return (
    <html lang={locale} data-theme={theme === 'system' ? undefined : theme} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
