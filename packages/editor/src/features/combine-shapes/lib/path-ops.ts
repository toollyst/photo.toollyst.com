import {
  addAnchorPoints,
  averagePoints,
  type CleanUpParts,
  cleanUp,
  divideBelowFlow,
  type Flow,
  type GridSplit,
  type OffsetSettings,
  offsetFlow,
  outlineStrokeFlow,
  type PathPointAt,
  type SimplifySettings,
  simplifyFlow,
  smoothFlow,
  splitIntoGrid,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  layerFrame,
  type Photo,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { outlinesOf } from './outlines-of';

/*
 * Illustrator's Object › Path on a shape or path, for the screens that will
 * offer them (no button or key here yet) and the agent's tools: Outline
 * stroke, Offset path, Simplify, Smooth, Add Anchor Points, Average,
 * Divide Objects Below, Split Into Grid and Clean Up. paper.js loads the
 * first time it is needed; the edits are doc's.
 */

/** The selected step's id, when nothing else is given. */
function selectedStep(photo: Photo) {
  const { selection } = photo;
  return selection.kind === 'step' ? selection.stepId : undefined;
}

/**
 * Runs a path flow over the photo (`stepId`, else the selected step) and
 * commits what it made: one undo. False when it did not happen; the person
 * is told why.
 */
export async function runPathFlow<R>(
  photoId: string,
  stepId: string | undefined,
  flow: (photo: Photo, stepId: string) => Promise<Flow<R>>,
): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  const id = stepId ?? (photo ? selectedStep(photo) : undefined);
  if (!photo || !id) return false;
  let made: Flow<R>;
  try {
    // Loads paper.js the first time.
    made = await flow(photo, id);
  } catch {
    toast.add({
      type: 'error',
      title: translate('Could not change the shape'),
      description: translate(
        'The shape tools did not load. Check the connection and try again.',
      ),
    });
    return false;
  }
  const outcome = commitFlow(photoId, made);
  if (outcome.done) return true;
  if (toldChanged(outcome)) return false;
  const { problem } = outcome.problem;
  if (problem === 'empty') {
    toast.add({
      title: translate('Nothing would be left of the shapes'),
      description: translate('Nothing changed.'),
    });
  } else if (problem === 'too-long') {
    toast.add({
      type: 'error',
      title: translate('Could not change the shape'),
      description: translate('It would have more points than one shape holds.'),
    });
  }
  return false;
}

/**
 * Outline stroke: a shape's or path's outline (`stepId`, else the selected
 * one) as a filled path of its own. False when there is none.
 */
export const outlineStroke = (photoId: string, stepId?: string) =>
  runPathFlow(photoId, stepId, (photo, id) =>
    outlineStrokeFlow(photo, id, photoPorts(photoId)),
  );

/** Offset path: a shape or path grown (or shrunk) all round, as a new path under it. */
export const offsetShape = (
  photoId: string,
  settings: OffsetSettings,
  stepId?: string,
) =>
  runPathFlow(photoId, stepId, (photo, id) =>
    offsetFlow(photo, id, settings, photoPorts(photoId)),
  );

/** Simplify: a shape or path with fewer points, within the tolerance. */
export const simplifyShape = (
  photoId: string,
  settings: SimplifySettings,
  stepId?: string,
) =>
  runPathFlow(photoId, stepId, (photo, id) =>
    simplifyFlow(photo, id, settings, photoPorts(photoId)),
  );

/** What `offsetShape` would make of the shape `stepId`, as outlines in pixels of the photo. */
export const offsetOutlines = (
  photoId: string,
  settings: OffsetSettings,
  stepId: string,
) =>
  outlinesOf(photoId, (photo, ports) =>
    offsetFlow(photo, stepId, settings, ports),
  );

/** What `simplifyShape` would make of the shape `stepId`, as outlines in pixels of the photo. */
export const simplifiedOutlines = (
  photoId: string,
  settings: SimplifySettings,
  stepId: string,
) =>
  outlinesOf(photoId, (photo, ports) =>
    simplifyFlow(photo, stepId, settings, ports),
  );

/** Smooth: a shape or path smooth through every point. */
export const smoothShape = (photoId: string, stepId?: string) =>
  runPathFlow(photoId, stepId, (photo, id) =>
    smoothFlow(photo, id, photoPorts(photoId)),
  );

/** Add Anchor Points: a point in the middle of every segment of the shapes and paths `ids`. Their ids as paths; null for none. */
export function addAnchorPointsTo(
  photoId: string,
  ids: readonly string[],
): string[] | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => addAnchorPoints(now, ids, layerFrame(now)));
  return done ?? null;
}

/** Average: the points given moved to one height, one place across, or one point. The paths' ids; null for fewer than two points. */
export function averagePathPoints(
  photoId: string,
  points: readonly PathPointAt[],
  axis: 'horizontal' | 'vertical' | 'both',
): string[] | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => averagePoints(now, points, axis, layerFrame(now)));
  return done ?? null;
}

/** Split Into Grid: each shape or path `ids` as rows and columns of rectangles. Their ids; null for none. */
export function splitShapesIntoGrid(
  photoId: string,
  ids: readonly string[],
  split: GridSplit,
): string[] | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => splitIntoGrid(now, ids, split, layerFrame(now)));
  return done ?? null;
}

/** Clean Up: stray points, unpainted shapes and empty text taken away. The ids changed; null when it was clean. */
export function cleanUpPhoto(
  photoId: string,
  parts: CleanUpParts = {},
): string[] | null {
  const done = usePhotoStore
    .getState()
    .edit(photoId, (now) => cleanUp(now, parts));
  return done ?? null;
}

/** Divide Objects Below: a shape or path (`stepId`, else the selected one) cuts the filled ones under it, and goes. */
export const divideObjectsBelow = (photoId: string, stepId?: string) =>
  runPathFlow(photoId, stepId, (photo, id) =>
    divideBelowFlow(photo, id, photoPorts(photoId)),
  );
