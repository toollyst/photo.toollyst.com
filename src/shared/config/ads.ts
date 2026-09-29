/**
 * Ads are the only revenue source. Slots keep a fixed size so they never shift
 * the layout. Until an ad network is wired up, production renders no slots and
 * development shows placeholders.
 */
export const adsConfig = {
  enabled: process.env.NEXT_PUBLIC_ADS_ENABLED === 'true',
  showPlaceholders: process.env.NODE_ENV !== 'production',
} as const;

export type AdZone = 'canvas' | 'content';
