import {
  type BlobInput,
  blobBrushFlow,
  type CurvatureInput,
  curvatureFlow,
  type EraseInput,
  eraseDrawnFlow,
  eraseShapesFlow,
  type Flow,
  type Freehand,
  knifeFlow,
  type MagneticPenInput,
  magneticPenFlow,
  type PencilInput,
  pencilFlow,
  type ShaperInput,
  shaperFlow,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  commitFlow,
  type Photo,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { loadPaper } from '../../../shared/lib/paper';

/*
 * Illustrator's freehand tools, for the pencil and the path eraser and the
 * agent's paint: the Pencil, the Curvature tool, the Shaper, the Blob
 * Brush, the Erasers and the Knife. paper.js loads
 * the first time; the edits are doc's flows, one undo a stroke.
 */

/** Makes a flow's edit; what came of it, undefined when nothing did. */
async function resultOf<R>(
  photoId: string,
  flow: (photo: Photo) => Promise<Flow<R>>,
): Promise<R | undefined> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return undefined;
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
    return undefined;
  }
  const outcome = commitFlow(photoId, made, { live: true });
  toldChanged(outcome);
  return outcome.done ? outcome.result : undefined;
}

const runFreehand = async <R>(
  photoId: string,
  flow: (photo: Photo) => Promise<Flow<R>>,
): Promise<boolean> => (await resultOf(photoId, flow)) !== undefined;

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

/** The Shaper: a rough drawing as the shape it means, drawn true; what is no shape stays the line drawn. */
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

/** One eraser for what is drawn: a stroke cut out of filled shapes and through lines, on the layers `ids` or all that show. */
export const eraseDrawn = (photoId: string, input: EraseInput) =>
  runFreehand(photoId, (photo) =>
    eraseDrawnFlow(photo, input, photoPorts(photoId)),
  );

/** Whether what works shapes out (paper.js) is here, brought the first time it is asked: for a tool taken, before its first stroke. */
export const shapeToolsHere = (): Promise<boolean> =>
  loadPaper().then(
    () => true,
    () => false,
  );

/** The Knife: the filled shapes `ids` (all shown ones when none) cut along a hand-drawn line; the pieces, undefined when it cut none. */
export const knifeShapes = (
  photoId: string,
  input: Freehand & { ids?: readonly string[] },
) =>
  resultOf(photoId, (photo) =>
    knifeFlow(photo, input.ids ?? null, input.points, photoPorts(photoId)),
  );
