import { msg } from '@photo/editor/i18n';

import type { PhotoCredit, PhotoLicense, Sample } from '../model/types';

/**
 * Each license's name, its terms where they are a page, and whether what is
 * made from it must be shared under it too.
 */
export const LICENSES: Record<
  PhotoLicense,
  { name: string; url?: string; alike?: true }
> = {
  unsplash: {
    name: msg('Unsplash License'),
    url: 'https://unsplash.com/license',
  },
  pexels: {
    name: msg('Pexels License'),
    url: 'https://www.pexels.com/license/',
  },
  'cc-by-sa-3.0': {
    name: 'CC BY-SA 3.0',
    url: 'https://creativecommons.org/licenses/by-sa/3.0/',
    alike: true,
  },
  'no-known-restrictions': {
    name: msg('No known restrictions on publication'),
  },
};

/** One person's photos on a sample's page: who, where, and each photo's page. */
export type CreditLine = Omit<PhotoCredit, 'url'> & {
  urls: readonly string[];
};

/**
 * A sample's photos as its page says them: each person once (where their
 * first photo comes), with every photo of theirs a link of its own; none
 * for a blank canvas.
 */
export const creditsOf = (sample: Sample): readonly CreditLine[] => {
  if (sample.credit === 'no photo') return [];
  const lines = new Map<string, CreditLine>();
  for (const { url, ...photo } of sample.credit) {
    const who = `${photo.by}|${photo.from}|${photo.license}`;
    const line = lines.get(who);
    lines.set(
      who,
      line ? { ...line, urls: [...line.urls, url] } : { ...photo, urls: [url] },
    );
  }
  return [...lines.values()];
};

/**
 * Whether a sample's pictures must be shared under its photos' license
 * (CC BY-SA). A picture shared on its own (the page's OG image) would leave
 * the credit behind, so such a page shares the site's; its thumbnails on
 * the site lead to the page that credits it.
 */
export const sharesAlike = (sample: Sample): boolean =>
  sample.credit !== 'no photo' &&
  sample.credit.some((photo) => LICENSES[photo.license].alike);
