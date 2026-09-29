/**
 * Ads are the only revenue source. Slots keep a fixed size so they never shift
 * the layout. Production renders Kakao AdFit units (opt out with
 * `NEXT_PUBLIC_ADS_ENABLED=false`, which the E2E build does); development
 * shows placeholders.
 */
export const adsConfig = {
  enabled:
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PUBLIC_ADS_ENABLED !== 'false',
  showPlaceholders: process.env.NODE_ENV !== 'production',
} as const;

export type AdZone = 'canvas' | 'content';

/** Kakao AdFit. The unit is a 320×100 banner, so every slot is that size. */
export const adfitConfig = {
  scriptSrc: 'https://t1.kakaocdn.net/kas/static/ba.min.js',
  unit: 'DAN-1kROD2Sk6vJUhpcV',
  width: 320,
  height: 100,
} as const;
