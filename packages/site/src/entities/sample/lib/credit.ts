import { msg } from '@photo/editor/i18n';

import type { PhotoCredit, PhotoLicense, Sample } from '../model/types';

/** Each license's name, and its terms where they are a page. */
export const LICENSES: Record<PhotoLicense, { name: string; url?: string }> = {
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
  },
  'no-known-restrictions': { name: msg('No known restrictions') },
};

/**
 * A sample's photos as its page says them: each person once (at their
 * first photo's page), in the order they come; none for a blank canvas.
 */
export const creditsOf = (sample: Sample): readonly PhotoCredit[] => {
  if (sample.credit === 'no photo') return [];
  const seen = new Set<string>();
  return sample.credit.filter((photo) => {
    const who = `${photo.by}|${photo.from}|${photo.license}`;
    if (seen.has(who)) return false;
    seen.add(who);
    return true;
  });
};
