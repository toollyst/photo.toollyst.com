import { siteConfig } from '../config/site';
import type { ManifestData } from './metadata';

/**
 * Lets people add the site to their home screen. Icons come from
 * app/icon.svg and app/apple-icon.png. The web has no editor, so it opens no
 * files ("Open with" is the Mac app's).
 */
export function manifest(): ManifestData {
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
