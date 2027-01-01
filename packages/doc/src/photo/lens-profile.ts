import type { LensProfile } from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { setToolProp } from '../edits';
import { ownStep } from './own';
import { LENS_TOOL } from './photo-side';

/*
 * Lightroom's Enable Profile Corrections: the photo's own Lens correction
 * with its lens's measured profile (found by the window from what the
 * photo's file says, in lensfun's database), and how much of its
 * distortion and vignetting is undone. Each photo has its own: syncing
 * settings never carries one photo's lens to another.
 */

/** How much of a profile's distortion and vignetting is undone, 0–200 %. */
export type ProfileAmounts = { distortion?: number; vignetting?: number };

/** The photo's lens profile, null when it has none on. */
export const lensProfileOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): LensProfile | null => {
  const kept = keptLensOf(photo);
  return kept && !kept.off ? kept : null;
};

/** The photo's lens profile, on or turned off. */
export const keptLensOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): LensProfile | null =>
  (ownStep(photo, LENS_TOOL)?.values.profile as LensProfile | null) ?? null;

/**
 * The photo's own Lens correction with `profile` (null turns off the one it has, which is kept) and
 * the amounts given, as one edit; added under its layers when it has none.
 * Null when nothing changes.
 */
export function setLensProfile(
  photo: PhotoDocument,
  profile: LensProfile | null,
  amounts: ProfileAmounts = {},
  others: string[] = [],
): Edit<string> | null {
  if (!profile && !ownStep(photo, LENS_TOOL)) return null;
  const kept = keptLensOf(photo);
  const values: [string, unknown][] = [
    ['profile', profile ?? (kept && { ...kept, off: true })],
    ...(amounts.distortion !== undefined
      ? [['profileDistortion', amounts.distortion] as [string, unknown]]
      : []),
    ...(amounts.vignetting !== undefined
      ? [['profileVignetting', amounts.vignetting] as [string, unknown]]
      : []),
  ];
  const had = ownStep(photo, LENS_TOOL)?.values;
  let now = photo;
  let stepId: string | null = null;
  for (const [key, value] of values) {
    if (had && JSON.stringify(had[key] ?? null) === JSON.stringify(value)) {
      continue;
    }
    const set = setToolProp(now, {
      toolId: LENS_TOOL,
      path: `layer.${key}`,
      value,
      others,
    });
    if (!set) continue;
    stepId = set.result;
    now = {
      ...now,
      steps: set.steps,
      groups: set.groups ?? now.groups,
    };
  }
  if (!stepId) return null;
  return {
    label: profile ? 'Lens profile' : 'Lens profile off',
    steps: now.steps,
    ...(now.groups !== photo.groups ? { groups: now.groups } : {}),
    selection: photo.selection,
    result: stepId,
  };
}
