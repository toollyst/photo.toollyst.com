import {
  type Flow,
  type OffsetSettings,
  offsetFlow,
  outlineStrokeFlow,
  type SimplifySettings,
  simplifyFlow,
  smoothFlow,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/*
 * Illustrator's Object › Path on a shape or path, for the screens that will
 * offer them (no button or key here yet) and the agent's tools: Outline
 * stroke, Offset path, Simplify, Smooth. paper.js loads the first time; the
 * edits are doc's flows.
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

/** Smooth: a shape or path smooth through every point. */
export const smoothShape = (photoId: string, stepId?: string) =>
  runPathFlow(photoId, stepId, (photo, id) =>
    smoothFlow(photo, id, photoPorts(photoId)),
  );
