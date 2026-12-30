import type { MetadataRoute } from 'next';

/* Home-screen install. Romanian is the default language of the app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Creator Brain',
    short_name: 'Creator Brain',
    description: 'De la o fotografie si povestea ei la o postare in stilul tau.',
    lang: 'ro',
    dir: 'ltr',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f7f5f2',
    theme_color: '#f7f5f2',
    icons: [
      { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
