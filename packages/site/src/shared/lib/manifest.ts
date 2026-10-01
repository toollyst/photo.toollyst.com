import { siteConfig } from '../config/site';
import type { ManifestData } from './metadata';

/**
 * Lets people add the editor to their home screen. Icons come from
 * app/icon.svg and app/apple-icon.png. Installed, it is one of the apps the
 * system offers to open photos with ("Open with"); they go to the window
 * already open (`launch_handler`), through the platform's OpenedFiles.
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
    file_handlers: [
      {
        action: '/',
        accept: {
          'image/jpeg': ['.jpg', '.jpeg'],
          'image/png': ['.png'],
          'image/webp': ['.webp'],
          'image/heic': ['.heic'],
          'image/heif': ['.heif'],
        },
      },
    ],
    launch_handler: { client_mode: 'focus-existing' },
  };
}
