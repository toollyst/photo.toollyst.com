import {
  type BlobInput,
  blobBrushFlow,
  type EraseInput,
  eraseShapesFlow,
  type Flow,
  type Freehand,
  knifeFlow,
  type PencilInput,
  pencilFlow,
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
 * Illustrator's freehand tools for the screens that will draw with them
 * (no button or key here yet) and the agent's paint: the Pencil, the Blob
 * Brush, the Eraser on shapes and the Knife. paper.js loads the first time; the edits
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
  return commitFlow(photoId, made).done;
}

/** The Pencil: a hand-drawn line as a path fitted to smooth curves. */
export const drawPencil = (photoId: string, input: PencilInput) =>
  runFreehand(photoId, (photo) =>
    pencilFlow(photo, input, photoPorts(photoId)),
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
