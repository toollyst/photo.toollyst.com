/**
 * Ads are the only revenue source. Slots keep a fixed size so they never shift
 * the layout. Every build renders Kakao AdFit units; `NEXT_PUBLIC_ADS_ENABLED=false`
 * turns them off (the E2E build does).
 */
export const adsConfig = {
  enabled: process.env.NEXT_PUBLIC_ADS_ENABLED !== 'false',
} as const;

/**
 * One slot on the page: `workspace` at the bottom of the main area, or `quick`
 * under Quick's settings while a photo is open there.
 */
export type AdZone = 'workspace' | 'quick';

/** Kakao AdFit. The unit is a 320×100 banner, so every slot is that size. */
export const adfitConfig = {
  scriptSrc: 'https://t1.kakaocdn.net/kas/static/ba.min.js',
  unit: 'DAN-1kROD2Sk6vJUhpcV',
  width: 320,
  height: 100,
} as const;
