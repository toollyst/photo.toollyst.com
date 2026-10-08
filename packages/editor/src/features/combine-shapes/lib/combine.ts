import {
  combinePaths,
  type Outline,
  type Paper,
  type PathData,
  type PathOp,
  type Size,
} from '@photo/engine';
import {
  convertToPath,
  isShapeStep,
  replaceWithPath,
  shapeOutlines,
} from '@photo/engine-director';
import { toast } from '@photo/ui/components/toast';

import {
  inputAt,
  type Photo,
  stepZone,
  usePhotoStore,
} from '../../../entities/photo';
import { cdnConfig } from '../../../shared/config/cdn';
import { translate } from '../../../shared/i18n';

let paper: Promise<Paper> | null = null;

/** paper.js, loaded from the CDN the first time shapes are combined. */
function loadPaper(): Promise<Paper> {
  paper ??= import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ cdnConfig.paper
  ).then(
    (module: { default: Paper }) => module.default,
    (error: unknown) => {
      // Let the next try load it again, e.g. once the connection is back.
      paper = null;
      throw error;
    },
  );
  return paper;
}

/** Outlines combined into one, in the units they come in (pixels). */
export async function combineOutlines(
  op: PathOp,
  outlines: Outline[],
): Promise<PathData> {
  return combinePaths(await loadPaper(), op, outlines);
}

/**
 * The picture a photo's layers draw on, in pixels: after its crops and
 * resizes (a preview's size while one is on; only its proportions matter).
 */
export function layerFrame(photo: Photo): Size {
  const results = usePhotoStore.getState().results[photo.id];
  const first = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  const { width, height } = inputAt(
    photo,
    results,
    first < 0 ? photo.steps.length : first,
  );
  return { width, height };
}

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
  let lib: Paper;
  try {
    lib = await loadPaper();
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
  // The photo as it is once paper.js is here.
  const done = usePhotoStore.getState().edit(photoId, (now) => {
    const frame = layerFrame(now);
    const { stepIds, outlines } = shapeOutlines(now, ids, frame);
    if (stepIds.length < 2) return null;
    const path = combinePaths(lib, op, outlines);
    return replaceWithPath(now, { stepIds, path, frame, op });
  });
  if (done === undefined) {
    toast.add({
      title: translate('Nothing would be left of the shapes'),
      description: translate('Nothing changed.'),
    });
    return false;
  }
  return true;
}
