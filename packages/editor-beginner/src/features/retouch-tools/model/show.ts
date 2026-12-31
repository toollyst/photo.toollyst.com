import { stepMade, usePhotoStore } from '@photo/editor';
import {
  type BoxesOnScreen,
  type PixelBox,
  renderEngine,
  type StrokeOnScreen,
} from '@photo/engine';

import { layStrokes, useStrokes } from '../../../shared/model/tools/strokes';

/*
 * What the window can't work out itself of what was painted (what a model
 * fills, what comes back) shows as soon as the photo's first, smaller
 * picture is drawn: in the boxes it changed alone.
 */

const lastOf = (photoId: string) =>
  usePhotoStore.getState().photos[photoId]?.steps.at(-1)?.id;

/** Shows `boxes` of the photo's first picture in place of `strokes`, laid until then. */
export async function showFirst(
  photoId: string,
  strokes: readonly StrokeOnScreen[],
  boxes: readonly PixelBox[],
  /** What stays laid of them. */
  still: readonly StrokeOnScreen[] = [],
) {
  const step = lastOf(photoId) ?? 'source';
  if (!(await stepMade(photoId, step))) return;
  const laid = () => useStrokes.getState()[photoId]?.laid ?? [];
  const there = () => strokes.some((each) => laid().includes(each));
  // Drawn whole at once, or let go of: the stage has it.
  const preview =
    usePhotoStore.getState().results[photoId]?.previews?.[step] !== undefined;
  if (!there() || !preview || lastOf(photoId) !== step) return;
  const picture = await renderEngine
    .frame(photoId, step, { preview: true })
    .catch(() => null);
  if (!picture) return;
  if (!there()) {
    picture.close();
    return;
  }
  const seen: BoxesOnScreen = { boxes, picture };
  layStrokes(photoId, [...still, seen], strokes);
}
