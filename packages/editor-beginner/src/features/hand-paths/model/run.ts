import { isStepLocked, type PencilInput, pathOnPicture } from '@photo/doc';
import {
  drawBlob,
  drawPencil,
  drawShaper,
  eraseDrawn,
  joinWithScrub,
  layerFrame,
  msg,
  type Photo,
  shapeToolsHere,
  smoothPathLayers,
  translate,
  usePhotoStore,
} from '@photo/editor';
import type { PenPoint, Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { say } from '../../../shared/lib/say';
import { type Ink, leaveInk } from '../../../shared/model/tools/ink';
import { usePaint } from '../../../shared/model/tools/paint';
import { usePathLook } from '../../../shared/model/tools/path-look';
import { PATH_ERASER, PENCIL, useHandPaths } from './ways';

/** What a hand did, let go of: where it went (0–1 of the photo, with how hard a pen pressed) and what it was drawn as. */
export type Stroke = {
  tool: typeof PENCIL | typeof PATH_ERASER;
  points: PenPoint[];
  /** The brush's size, % of the photo's shorter side. */
  size: number;
  ink: Ink;
  /** The open end of a path the line goes on from. */
  from?: PencilInput['from'];
  /** On all that shows, whatever is selected. */
  all?: true;
};

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** The path or shape selected, which the eraser works on alone; null: on all that show. */
export function eraserOn(photo: Photo | undefined): string | null {
  if (photo?.selection.kind !== 'step') return null;
  const { stepId } = photo.selection;
  const step = photo.steps.find(({ id }) => id === stepId);
  return step &&
    !isStepLocked(photo, step) &&
    pathOnPicture(photo, stepId, layerFrame(photo))
    ? stepId
    : null;
}

/** The options as a stroke is let go of: changed since, they are the next one's. */
const optionsNow = () => ({
  ...useHandPaths.getState(),
  ...usePathLook.getState(),
  ...usePaint.getState(),
});
type Options = ReturnType<typeof optionsNow>;

/** Whether a stroke needs what works shapes out. */
const works = ({ tool }: Stroke, { eraser }: Options) =>
  tool === PENCIL || eraser === 'erase';

/** Makes the edit of a stroke; whether anything came of it. */
async function make(
  photoId: string,
  stroke: Stroke,
  { pencil, eraser, smooth, merge, color, look, width }: Options,
): Promise<boolean> {
  const { tool, points, size, from, all } = stroke;
  const fill = look === 'fill' ? color : null;
  if (tool === PATH_ERASER) {
    const on = all ? null : eraserOn(photoOf(photoId));
    const drag = { points, size, ids: on ? [on] : null };
    if (eraser !== 'join') {
      const made =
        eraser === 'erase'
          ? await eraseDrawn(photoId, drag)
          : !!smoothPathLayers(photoId, { ...drag, smooth: 50 });
      if (!made && on) {
        say(
          msg('It works on what is selected alone'),
          msg('What you rubbed over is another layer.'),
          {
            name: msg('Do it there'),
            run: () => perform(photoId, { ...stroke, all: true }),
          },
        );
      }
      return made;
    }
    const joined = !!joinWithScrub(photoId, drag);
    if (!joined) {
      say(
        msg('No two ends there'),
        msg('Rub from the end of one line to another.'),
      );
    }
    return joined;
  }
  if (pencil === 'shape') {
    return drawShaper(photoId, { points, color, width, fill });
  }
  if (pencil === 'blob') {
    return drawBlob(photoId, { points, color, size, merge, smooth });
  }
  return drawPencil(photoId, {
    points,
    color,
    width,
    fill,
    from,
    // On an edge it is as the edge is, not as smooth as a hand may want.
    smooth: pencil === 'edge' ? 5 : smooth,
  });
}

/** Strokes are worked out in the order they were made, each on what the one before left. */
const turns = new Map<string, Promise<void>>();

/**
 * Makes what a hand did an edit. It stands over the photo until that is
 * drawn with it. With nothing to work shapes out (no connection), it stands
 * there still and is made once the person says so again.
 */
export function perform(photoId: string, stroke: Stroke) {
  const ink = leaveInk(photoId, stroke.ink);
  const options = optionsNow();
  const go = async () => {
    if (works(stroke, options) && !(await shapeToolsHere())) {
      let again = false;
      const id = toast.add({
        type: 'error',
        title: translate('What you drew waits'),
        description: translate(
          'The shape tools did not load. Check the connection and try again.',
        ),
        timeout: 0,
        actionProps: {
          children: translate('Try again'),
          onClick: () => {
            again = true;
            toast.close(id);
            next(photoId, go);
          },
        },
        onClose: () => {
          if (!again) ink.gone();
        },
      });
      return;
    }
    if (photoOf(photoId) && (await make(photoId, stroke, options))) ink.made();
    else ink.gone();
  };
  next(photoId, go);
}

function next(photoId: string, go: () => Promise<void>) {
  const turn = (turns.get(photoId) ?? Promise.resolve()).then(go, go);
  turns.set(photoId, turn);
}

/** A share of the photo's shorter side, %, of so many of its pixels. */
export const shareOf = (px: number, { width, height }: Size) =>
  (100 * px) / Math.min(width, height);
