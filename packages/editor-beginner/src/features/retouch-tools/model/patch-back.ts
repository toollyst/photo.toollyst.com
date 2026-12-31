import { strokePiece } from '@photo/doc';
import { layerFrame, takeBackUnder, usePhotoStore } from '@photo/editor';
import type { Stroke, StrokeOnScreen } from '@photo/engine';
import { atNow } from '../../../shared/model/stage/aim';
import {
  byHand,
  layStrokes,
  liftStrokes,
} from '../../../shared/model/tools/strokes';
import { sayNothingThere } from './paint';
import { PATCH } from './settings';
import { showFirst } from './show';

/** What patches cover taken back where a stroke goes: one undo. */
export async function takePatchBack(photoId: string, stroke: Stroke) {
  const shown: StrokeOnScreen = { stroke, look: { kind: 'tint' } };
  layStrokes(photoId, [shown]);
  const outcome = await byHand(photoId, () =>
    takeBackUnder(photoId, { kind: PATCH, stroke, at: atNow(photoId) }),
  );
  const photo = usePhotoStore.getState().photos[photoId];
  if (outcome.done && photo) {
    const { box } = strokePiece(stroke, 0, layerFrame(photo));
    await showFirst(photoId, [shown], [box]);
    return;
  }
  liftStrokes(photoId, [shown]);
  if (!outcome.done) sayNothingThere();
}
