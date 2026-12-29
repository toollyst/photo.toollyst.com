import {
  builtFlow,
  combineFlow,
  type Flow,
  isFlowProblem,
  pathfinderFlow,
  type ShapeParts,
  shapeBuilderFlow,
  shapeOutlines,
} from '@photo/doc';
import {
  buildShapes as buildOutlines,
  type Outline,
  PATHFINDER_OPS,
  type PathfinderOp,
  type PathOp,
  type PathXY,
  type RegionWork,
  shapeRegions,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type Photo,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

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

/** Lets the window go on: what waits for it (a press, a frame) comes first. */
const rest = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** Held no longer than this (ms) between rests. */
const TURN = 8;

/** Runs what stops now and then to its end, resting in between; null once `live` says it isn't wanted. */
async function byTurns<T>(
  steps: Generator<void, T>,
  live = () => true,
): Promise<T | null> {
  let since = performance.now();
  for (;;) {
    if (!live()) return null;
    const next = steps.next();
    if (next.done) return next.value;
    if (performance.now() - since < TURN) continue;
    await rest();
    since = performance.now();
  }
}

/**
 * The shapes a hand builds with (`ids`, or all that show) and the regions
 * they make, worked out a shape at a time so the window is never held.
 * Null when `live` says they aren't wanted any more, or fewer than two are
 * filled shapes. Throws where the shape tools can't be loaded.
 */
export async function shapeParts(
  photoId: string,
  ids: readonly string[] | null,
  live: () => boolean,
): Promise<ShapeParts | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const { frame, paper } = photoPorts(photoId);
  const { stepIds, outlines } = shapeOutlines(
    photo,
    ids ?? photo.steps.map(({ id }) => id),
    frame,
  );
  if (stepIds.length < 2) return null;
  const regions = await byTurns(shapeRegions(await paper(), outlines), live);
  return regions && { stepIds, outlines, regions, frame };
}

/** Puts regions of `parts` together or takes them away, one undo; the shapes there are then, null when nothing changed. */
export async function buildWith(
  photoId: string,
  parts: ShapeParts,
  work: RegionWork,
): Promise<string[] | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const { outlines, regions } = parts;
  const paper = await photoPorts(photoId).paper();
  const built = await byTurns(buildOutlines(paper, outlines, regions, work));
  if (!built) return null;
  const flow = builtFlow(photo, parts, built);
  const outcome = commitFlow(photoId, flow, { live: true });
  if (toldChanged(outcome)) return null;
  return outcome.done ? outcome.result : null;
}

/**
 * What `combineShapes` would make, as outlines in pixels of the photo, to be
 * seen before it is made: the very edit, not kept. Null when it can't.
 */
export async function combinedOutlines(
  photoId: string,
  ids: readonly string[],
  op: PathOp | PathfinderOp,
): Promise<Outline[] | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const ports = photoPorts(photoId);
  const flow: Flow<string | string[]> = isPathfinder(op)
    ? await pathfinderFlow(photo, ids, op, ports)
    : await combineFlow(photo, ids, op, ports);
  if (isFlowProblem(flow)) return null;
  const edit = flow.make(photo, []);
  return (
    edit &&
    shapeOutlines(
      { ...photo, steps: edit.steps, groups: edit.groups ?? photo.groups },
      [edit.result].flat(),
      ports.frame,
    ).outlines
  );
}
