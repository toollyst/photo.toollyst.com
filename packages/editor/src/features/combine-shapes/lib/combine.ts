import type { PathOp } from '@photo/engine';
import {
  combineFlow,
  convertToPath,
  type Flow,
  isShapeStep,
  shapeOutlines,
} from '@photo/engine-director';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  layerFrame,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/** The selected step, when it is a shape Convert to path works on. */
export function selectedShape(photo: Photo) {
  const { selection } = photo;
  if (selection.kind !== 'step') return undefined;
  const step = photo.steps.find((each) => each.id === selection.stepId);
  return isShapeStep(step) ? step : undefined;
}

/** Turns the selected shape into a path. False when no shape is selected. */
export function convertSelectedToPath(photoId: string): boolean {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  const step = photo ? selectedShape(photo) : undefined;
  if (!photo || !step) return false;
  store.edit(photoId, (now) => convertToPath(now, step.id, layerFrame(now)));
  return true;
}

/** How many of `ids` (steps, or what is on a layer) Combine shapes would take. */
export function combinableCount(photo: Photo, ids: readonly string[]) {
  return shapeOutlines(photo, ids, { width: 1, height: 1 }).stepIds.length;
}

/**
 * Combine shapes, as Illustrator's Pathfinder: two or more filled shapes
 * and paths among `ids` become one path, in the bottom one's style. Loads
 * paper.js the first time. False when there was nothing to combine.
 */
export async function combineShapes(
  photoId: string,
  ids: readonly string[],
  op: PathOp,
): Promise<boolean> {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before || combinableCount(before, ids) < 2) return false;
  let flow: Flow<string>;
  try {
    // Loads paper.js the first time.
    flow = await combineFlow(before, ids, op, photoPorts(photoId));
  } catch {
    toast.add({
      type: 'error',
      title: translate('Could not combine the shapes'),
      description: translate(
        'The shape tools did not load. Check the connection and try again.',
      ),
    });
    return false;
  }
  const outcome = commitFlow(photoId, flow);
  if (!outcome.done) {
    toast.add({
      title: translate('Nothing would be left of the shapes'),
      description: translate('Nothing changed.'),
    });
    return false;
  }
  return true;
}
