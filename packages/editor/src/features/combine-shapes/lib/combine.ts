import {
  combineFlow,
  convertToPath,
  type Flow,
  isShapeStep,
  pathfinderFlow,
  shapeBuilderFlow,
  shapeOutlines,
} from '@photo/doc';
import {
  PATHFINDER_OPS,
  type PathfinderOp,
  type PathOp,
  type PathXY,
} from '@photo/engine';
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

/** The selected step, when it is a shape Convert to path works on. */
function selectedShape(photo: Photo) {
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
function combinableCount(photo: Photo, ids: readonly string[]) {
  return shapeOutlines(photo, ids, { width: 1, height: 1 }).stepIds.length;
}

const isPathfinder = (op: PathOp | PathfinderOp): op is PathfinderOp =>
  (PATHFINDER_OPS as readonly string[]).includes(op);

/**
 * Combine shapes, as Illustrator's Pathfinder: two or more filled shapes
 * and paths among `ids` become one path in the bottom one's style (unite,
 * subtract, intersect, exclude), or pieces (divide, trim, merge, crop,
 * minus back, outline). Loads paper.js the first time. False when there was
 * nothing to combine.
 */
export function combineShapes(
  photoId: string,
  ids: readonly string[],
  op: PathOp | PathfinderOp,
): Promise<boolean> {
  return combineWith(photoId, ids, (before, ports) =>
    isPathfinder(op)
      ? pathfinderFlow(before, ids, op, ports)
      : combineFlow(before, ids, op, ports),
  );
}

/**
 * Illustrator's Shape Builder: two or more filled shapes and paths among
 * `ids` divided where they overlap, the regions each `merge` stroke passes
 * through joined, those an `erase` point is in taken away (points in 0–1 of
 * the picture). One undo. False when nothing changed.
 */
export function buildShapes(
  photoId: string,
  ids: readonly string[],
  strokes: { merge?: PathXY[][]; erase?: PathXY[] },
): Promise<boolean> {
  return combineWith(photoId, ids, (before, ports) =>
    shapeBuilderFlow(before, ids, strokes, ports),
  );
}

async function combineWith(
  photoId: string,
  ids: readonly string[],
  flowOf: (
    before: Photo,
    ports: ReturnType<typeof photoPorts>,
  ) => Promise<Flow<string | string[]>>,
): Promise<boolean> {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before || combinableCount(before, ids) < 2) return false;
  let flow: Flow<string | string[]>;
  try {
    // Loads paper.js the first time.
    flow = await flowOf(before, photoPorts(photoId));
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
  if (toldChanged(outcome)) return false;
  if (!outcome.done) {
    toast.add({
      title: translate('Nothing would be left of the shapes'),
      description: translate('Nothing changed.'),
    });
    return false;
  }
  return true;
}
