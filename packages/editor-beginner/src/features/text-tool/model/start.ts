import { layerFrame, usePhotoStore } from '@photo/editor';
import { addTextInMiddle } from '../../../shared/lib/photo-layers';
import { pictureUnder, pixelAt } from '../../../shared/lib/stage/drag-on-stage';
import { wordAt } from '../../../shared/lib/typed-units';
import { showColumnForLayer, windowLayout } from '../../../shared/model/column';
import {
  lettersHere,
  newKey,
  startTyping,
  TEXT_TOOL,
  wordsOf,
} from '../../../shared/model/tools/typing';

/**
 * Typing without a place pressed (a phone's tile, Enter): in the text
 * selected, else in a new one in the middle of the photo; all of it picked,
 * so the first letter takes its place.
 */
export function typeInMiddle(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const { selection } = photo;
  const selected =
    selection.kind === 'step' &&
    photo.steps.some(
      ({ id, toolId }) => id === selection.stepId && toolId === TEXT_TOOL,
    );
  if (selected && startTyping(photoId, selection.stepId)) return;
  const key = newKey();
  const id = addTextInMiddle(photoId, key);
  if (!id) return;
  // A phone's keyboard is up instead: its sheet comes when it is asked for.
  if (windowLayout() !== 'phone') showColumnForLayer();
  startTyping(photoId, id, undefined, key);
}

/** Types in the text selected, pressed twice: the word under the pointer picked. */
export function typeInSelected(
  photoId: string,
  event: { currentTarget: Element; clientX: number; clientY: number },
): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  const selection = photo?.selection;
  if (!photo || selection?.kind !== 'step') return false;
  const step = photo.steps.find(({ id }) => id === selection.stepId);
  if (step?.toolId !== TEXT_TOOL) return false;
  const frame = layerFrame(photo);
  const box = pictureUnder(event.currentTarget).getBoundingClientRect();
  const { x, y } = pixelAt(box, frame, { x: event.clientX, y: event.clientY });
  const letters = lettersHere(photo, step, frame);
  const on = letters?.letterAt(x, y) ?? letters?.at(x, y).index ?? 0;
  const [start, end] = wordAt(wordsOf(step), on);
  return startTyping(photoId, step.id, { start, end });
}
