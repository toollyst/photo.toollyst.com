import { appConfig } from '@photo/editor/config';
import { DEFAULT_LOCALE, type Locale } from '@photo/editor/i18n';

export const siteConfig = {
  name: appConfig.name,
  url: 'https://photo.toollyst.com',
  contactEmail: appConfig.contactEmail,
  description:
    'A photo and design editor app for Mac and Windows. Edit every layer by hand, or connect an AI to set them for you. Free, with no ads.',
  /**
   * Absolute URL of the 1200×630 share image, hosted on an external CDN (never
   * on Vercel). Without one, links share as a text-only summary card.
   */
  ogImage: null as string | null,
  /**
   * The desktop app's downloads, from the public releases repository
   * (electron-builder.yml publishes there, the .dmg under a fixed name).
   * Null until the first release: the page then says it is coming.
   */
  desktopDownload: {
    mac: null as string | null,
    // When released: 'https://github.com/toollyst/photo-desktop/releases/latest/download/Toollyst-Photo.dmg'
    windows: null as string | null,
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
  ko: 'Mac·Windows용 사진·디자인 편집 앱입니다. 모든 레이어를 손으로 고치거나, AI를 연결해 대신 설정하게 하세요. 무료이고 광고가 없습니다.',
};

/** What the site is, in one or two sentences. */
export const siteDescription = (locale: Locale = DEFAULT_LOCALE): string =>
  DESCRIPTIONS[locale];
