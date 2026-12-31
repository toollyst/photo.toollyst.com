import {
  type Guide,
  guidesOf,
  heldOwn,
  LENS_TOOL,
  MOST_GUIDES,
  setPerspective,
  setWideLines,
  standByGuides,
  type WideLine,
  type WideWay,
  wideAngleStep,
  wideLines,
} from '@photo/doc';
import { msg, type Photo, translate, usePhotoStore } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { triedHeld } from './held';

/*
 * Lines drawn on the photo along what should stand straight or lie level:
 * for the perspective of its lens, and for a wide angle correction. Each
 * line drawn, moved or taken away is one undo.
 */

/** The tools' ids: their buttons are with the values they set. */
export const PERSPECTIVE_LINES = 'perspective-lines';
export const WIDE_LINES = 'wide-angle-lines';

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** The lines drawn for a photo's perspective, where they are seen. */
export const perspectiveLines = (photo: Photo): Guide[] =>
  guidesOf(photo, photo.source);

/** The perspective these lines ask for, on the photo. */
export function putPerspectiveLines(
  photoId: string,
  lines: readonly Guide[],
  key?: string,
) {
  const photo = photoOf(photoId);
  if (!photo) return;
  if (heldOwn(photo, [LENS_TOOL]).length) {
    triedHeld();
    return;
  }
  if (lines.length > MOST_GUIDES) {
    toast.add({
      type: 'info',
      title: translate('Four lines at most'),
      description: translate('Move one of them, or take one away first.'),
    });
    return;
  }
  usePhotoStore.getState().edit(photoId, (now, others) => {
    const made = standByGuides(now, lines, now.source);
    const edit = made && setPerspective(now, made, others);
    return edit && { ...edit, ...(key ? { key } : {}) };
  });
}

/** What the next line of a wide angle correction is to become. */
export const useWideWay = create<{ way: WideWay }>(() => ({
  way: 'horizontals',
}));

export const WIDE_NAMES: Record<WideWay, string> = {
  lines: msg('Straight line'),
  horizontals: msg('Level line'),
  verticals: msg('Upright line'),
};

/** The lines of the wide angle correction in hand: the layer selected, or the photo's own. */
export function wideLinesOf(photo: Photo): WideLine[] {
  const step = wideAngleStep(photo);
  return step ? wideLines(photo, step, photo.source) : [];
}

export function putWideLines(
  photoId: string,
  lines: readonly Pick<WideLine, 'way' | 'a' | 'b'>[],
  key?: string,
) {
  usePhotoStore.getState().edit(photoId, (now) => {
    const step = wideAngleStep(now);
    const edit = step && setWideLines(now, step.id, lines, now.source);
    return edit ? { ...edit, ...(key ? { key } : {}) } : null;
  });
}

/** A line to start from where none can be drawn by hand: upright, or level, in the middle. */
export const middleLine = (level: boolean): Guide =>
  level
    ? { a: { x: 0.25, y: 0.5 }, b: { x: 0.75, y: 0.5 } }
    : { a: { x: 0.5, y: 0.25 }, b: { x: 0.5, y: 0.75 } };

/** The lines without one of them. */
export const without = <T>(lines: readonly T[], index: number): T[] =>
  lines.filter((_, at) => at !== index);

/** The lines with one of them where it was put. */
export const withLine = <T>(
  lines: readonly T[],
  index: number,
  line: Partial<T>,
): T[] => lines.map((each, at) => (at === index ? { ...each, ...line } : each));
