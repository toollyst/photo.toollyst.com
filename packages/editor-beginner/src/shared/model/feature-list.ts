import { FEATURE_GROUPS, type Feature, type FeatureTarget } from '@photo/doc';

import { featureFormOf } from '../lib/feature-forms';
import { hasButton, isOn } from './feature-state';
import type { Target } from './stage/looking';

/** What the features of each target of the column are on. */
const ON: Record<Target['kind'], readonly FeatureTarget[]> = {
  photo: ['photo'],
  photos: ['photos'],
  many: ['several', 'layer'],
  step: ['picture', 'text', 'shape', 'layer'],
  area: ['area'],
};

/** A layer's features that take all that is picked, not the one selected. */
const TOGETHER: ReadonlySet<string> = new Set([
  'transform-again',
  'make-pattern',
]);

/** Features of the photo that go round what is picked too, and the group they stand in there. */
const ALSO: Readonly<Record<string, Partial<Record<Target['kind'], string>>>> =
  {
    'trim-marks': { step: 'layer', many: 'arrange' },
  };

/** The photo's groups, what is done most first; the rest as they are listed. */
export const PHOTO_ORDER: readonly string[] = [
  'adjust',
  'effects',
  'retouch',
  'select',
  'canvas',
  'convert',
  'words',
  'versions',
  'automate',
  'library',
  'export',
  'add',
];

export type FeatureGroup = { id: string; label: string; features: Feature[] };

/** Whether a press does something: it needs no more, or has its form; one with a button of its own is there already. */
const offered = ({ id }: Feature) =>
  !hasButton(id) && (isOn(id) || !!featureFormOf(id));

/**
 * Of what the photo offers now (`useFeatures`), what the column lists for
 * what it is about, by group. `but` leaves out what already stands there.
 */
export function featureGroups(
  features: readonly Feature[],
  target: Target['kind'],
  but: readonly string[] = [],
): FeatureGroup[] {
  const on = ON[target];
  const listed = features.filter(
    (feature) =>
      offered(feature) &&
      !but.includes(feature.id) &&
      (!!ALSO[feature.id]?.[target] ||
        (on.includes(feature.on) &&
          (target !== 'many' ||
            feature.on === 'several' ||
            TOGETHER.has(feature.id)))),
  );
  // What is its own before what every layer has.
  const groups = FEATURE_GROUPS.filter((group) => on.includes(group.on)).sort(
    (a, b) =>
      target === 'photo'
        ? PHOTO_ORDER.indexOf(a.id) - PHOTO_ORDER.indexOf(b.id)
        : on.indexOf(a.on) - on.indexOf(b.on),
  );
  return groups
    .map(({ id, label }) => ({
      id,
      label,
      features: listed.filter(
        (feature) => (ALSO[feature.id]?.[target] ?? feature.group) === id,
      ),
    }))
    .filter((group) => group.features.length);
}
