import { appConfig } from '@photo/editor/config';

export const siteConfig = {
  name: appConfig.name,
  url: 'https://photo.toollyst.com',
  locale: 'en_US',
  contactEmail: appConfig.contactEmail,
  description:
    'Photo tools that run in your browser. Stack tools on a photo, reorder them, and download the result. Nothing is uploaded.',
  /**
   * Absolute URL of the 1200×630 share image, hosted on an external CDN (never
   * on Vercel). Without one, links share as a text-only summary card.
   */
  ogImage: null as string | null,
  /**
   * Search console verification codes (the `content` of each meta tag). Google
   * can also verify by DNS; Naver and Bing need the tag.
   */
  verification: {
    google: null as string | null,
    bing: null as string | null,
    naver: null as string | null,
  },
} as const;
