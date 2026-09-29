import type { MetadataRoute } from 'next';

import { siteConfig } from '@/src/shared/config/site';

/** Lets people add the editor to their home screen. Icons come from app/icon.svg and app/apple-icon.png. */
export function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: 'Photo',
    description: siteConfig.description,
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
