/**
 * Heavy code the browser loads on demand from public CDNs, never from our
 * host (Vercel serves no assets). Versions are pinned so a release upstream
 * can't change what runs here.
 */
export const cdnConfig = {
  /** HEIC/HEIF decoder (libheif), for browsers that can't open iPhone photos. */
  heicDecoder: 'https://cdn.jsdelivr.net/npm/heic-to@1.5.2/dist/heic-to.min.js',
  /**
   * Our own images (sample photos and their results), from the public
   * toollyst/assets repository through jsDelivr. Bump the tag to publish new files.
   */
  assets: 'https://cdn.jsdelivr.net/gh/toollyst/assets@v1',
} as const;
