import { appConfig } from '@photo/editor/config';
import { DEFAULT_LOCALE, type Locale } from '@photo/editor/i18n';

export const siteConfig = {
  name: appConfig.name,
  url: 'https://photo.toollyst.com',
  contactEmail: appConfig.contactEmail,
  description:
    'A photo editor that runs in your browser. Put layers on a photo, change them any time, and download the result. Nothing is uploaded.',
  /**
   * Absolute URL of the 1200×630 share image, hosted on an external CDN (never
   * on Vercel). Without one, links share as a text-only summary card.
   */
  ogImage: null as string | null,
  /**
   * The desktop app's download, from the public releases repository
   * (electron-builder.yml publishes there, the .dmg under a fixed name).
   * Null until the first release: the page then says it is coming.
   */
  desktopDownload: {
    mac: null as string | null,
    // When released: 'https://github.com/toollyst/photo-desktop/releases/latest/download/Toollyst-Photo.dmg'
  },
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

/** Open Graph's name for each language. */
export const OG_LOCALES: Record<Locale, string> = {
  en: 'en_US',
  ko: 'ko_KR',
};

const DESCRIPTIONS: Record<Locale, string> = {
  en: siteConfig.description,
  ko: '브라우저에서 바로 쓰는 사진 편집기입니다. 사진에 레이어를 올리고 언제든 고친 뒤 결과를 내려받으세요. 사진은 어디에도 업로드되지 않습니다.',
};

/** What the site is, in one or two sentences. */
export const siteDescription = (locale: Locale = DEFAULT_LOCALE): string =>
  DESCRIPTIONS[locale];
