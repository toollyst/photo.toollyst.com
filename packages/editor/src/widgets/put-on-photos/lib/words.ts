import {
  type LeftBehind,
  labelWords,
  type SkippedCommand,
  type SyncPart,
} from '@photo/doc';

import { msg, type Translate } from '../../../shared/i18n';

/** Each part of a photo's edits, as a person reads it. */
export const PART_NAMES: Record<SyncPart, string> = {
  'white-balance': msg('White balance'),
  tone: msg('Light'),
  profile: msg('Profile and black & white'),
  presence: msg('Texture, clarity, saturation'),
  color: msg('Color'),
  detail: msg('Sharpening and noise'),
  lens: msg('Lens'),
  effects: msg('Effects'),
  masks: msg('Local adjustments'),
  retouch: msg('Retouching'),
  crop: msg('Crop and straighten'),
  canvas: msg('Size and canvas'),
  output: msg('Export settings'),
  layers: msg('Layers'),
};

/** What is one photo's own rather than a look: it goes to others when asked for. */
export const ONE_PHOTOS: ReadonlySet<SyncPart> = new Set([
  'retouch',
  'crop',
  'canvas',
  'output',
  'layers',
]);

const LEFT: Record<LeftBehind['why'], string> = {
  selected: msg(
    'What is on an area of its own pixels stays with the copied photo.',
  ),
  face: msg('What was done to faces stays with the copied photo.'),
  photos: msg('What takes from another photo stays with the copied photo.'),
};

/**
 * What of the copied photo doesn't go though nothing was turned off for it,
 * in a sentence each; null when all does.
 */
export function leftOf(
  { left, parts }: { left: readonly LeftBehind[]; parts: readonly SyncPart[] },
  chosen: readonly SyncPart[],
  t: Translate,
): string | null {
  const why = new Set(
    left
      .filter(({ part }) => chosen.includes(part) || !parts.includes(part))
      .map((each) => each.why),
  );
  return why.size ? [...why].map((each) => t(LEFT[each])).join(' ') : null;
}

const PASSED: Record<SkippedCommand['why'], string> = {
  pixels: msg('{step}: it is of the pixels of the photo it was recorded on.'),
  missing: msg('{step}: what it changes isn’t in {count} of the photos.'),
  unfound: msg('{step}: nothing to go by was found in {count} of the photos.'),
};

/** How many steps passed by are told one by one. */
const TOLD = 2;

/** What of an action was passed by, a sentence for each of the first few of its steps; null when all of it was played. */
export function passedBy(
  skipped: ReadonlyMap<string, readonly SkippedCommand[]>,
  t: Translate,
): string | null {
  const steps = new Map<string, SkippedCommand & { count: number }>();
  for (const each of [...skipped.values()].flat()) {
    const key = `${each.why} ${each.label}`;
    const now = steps.get(key);
    steps.set(key, { ...each, count: (now?.count ?? 0) + 1 });
  }
  if (!steps.size) return null;
  const all = [...steps.values()].sort((a, b) => b.count - a.count);
  const said = all
    .slice(0, TOLD)
    .map(({ label, why, count }) =>
      t(PASSED[why], { step: labelWords(label, t), count }),
    );
  if (all.length > TOLD) {
    said.push(
      t('{count} more steps were passed by.', { count: all.length - TOLD }),
    );
  }
  return said.join(' ');
}
