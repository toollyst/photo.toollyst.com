import {
  type BlobInput,
  blobBrushFlow,
  type CurvatureInput,
  curvatureFlow,
  type EraseInput,
  eraseShapesFlow,
  type Flow,
  type Freehand,
  intertwineFlow,
  knifeFlow,
  type MagneticPenInput,
  magneticPenFlow,
  type PencilInput,
  pencilFlow,
  type ShaperInput,
  shaperFlow,
} from '@photo/doc';
import type { PathXY } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type Photo,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/*
 * Illustrator's freehand tools for the screens that will draw with them
 * (no button or key here yet) and the agent's paint: the Pencil, the
 * Curvature tool, the Shaper, the Blob
 * Brush, the Eraser on shapes and the Knife, and Intertwine's click. paper.js loads the first time; the edits
 * are doc's flows, one undo a stroke.
 */

async function runFreehand<R>(
  photoId: string,
  flow: (photo: Photo) => Promise<Flow<R>>,
): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  let made: Flow<R>;
  try {
    // Loads paper.js the first time.
    made = await flow(photo);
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
  toldChanged(outcome);
  return outcome.done;
}

/** The Pencil: a hand-drawn line as a path fitted to smooth curves. */
export const drawPencil = (photoId: string, input: PencilInput) =>
  runFreehand(photoId, (photo) =>
    pencilFlow(photo, input, photoPorts(photoId)),
  );

/** The Curvature tool: a smooth path through the points clicked, a point given twice a corner. */
export const drawCurvature = (photoId: string, input: CurvatureInput) =>
  runFreehand(photoId, (photo) =>
    curvatureFlow(photo, input, photoPorts(photoId)),
  );

/** Photoshop's Magnetic Pen: the points clicked joined along the strongest edges, a path of a few curves. */
export const drawMagneticPen = (photoId: string, input: MagneticPenInput) =>
  runFreehand(photoId, (photo) =>
    magneticPenFlow(photo, input, photoPorts(photoId)),
  );

/** The Shaper: a rough drawing as the shape it means, drawn true; a scribble over shapes punches out or merges. */
export const drawShaper = (photoId: string, input: ShaperInput) =>
  runFreehand(photoId, (photo) =>
    shaperFlow(photo, input, photoPorts(photoId)),
  );

/** The Blob Brush: a painted stroke as a filled shape, joined with those of its color it touches. */
export const drawBlob = (photoId: string, input: BlobInput) =>
  runFreehand(photoId, (photo) =>
    blobBrushFlow(photo, input, photoPorts(photoId)),
  );

/** The Eraser on shapes: a stroke cut out of the filled shapes it crosses. */
export const eraseShapes = (photoId: string, input: EraseInput) =>
  runFreehand(photoId, (photo) =>
    eraseShapesFlow(photo, input, photoPorts(photoId)),
  );

/** The Knife: the filled shapes `ids` (all shown ones when none) cut along a hand-drawn line into their pieces. */
export const knifeShapes = (
  photoId: string,
  input: Freehand & { ids?: readonly string[] },
) =>
  runFreehand(photoId, (photo) =>
    knifeFlow(photo, input.ids ?? null, input.points, photoPorts(photoId)),
  );

/** Intertwine: where two of the shapes `ids` (all shown ones when none) cross at `at` (0–1), the one under in front; again there, back. */
export const intertwineShapes = (
  photoId: string,
  at: PathXY,
  ids?: readonly string[],
) =>
  runFreehand(photoId, (photo) =>
    intertwineFlow(photo, at, photoPorts(photoId), ids ?? null),
  );
