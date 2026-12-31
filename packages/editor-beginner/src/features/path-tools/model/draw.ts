import {
  addLayer,
  extendPath,
  type PhotoDocument,
  pathStepOf,
  placePath,
} from '@photo/doc';
import { keepBack, layerFrame, msg, usePhotoStore } from '@photo/editor';
import {
  mapPoint,
  type PathPoint,
  type PathXY,
  type Size,
} from '@photo/engine';
import { lineD } from '../../../shared/lib/path-svg';
import { leaveInk } from '../../../shared/model/tools/ink';
import { inked, pathLook } from '../../../shared/model/tools/path-look';
import { type Drawn, drawnOf, lineThrough, type Way } from '../lib/drawn';

/** The tools' ids: the first two are their features'. */
export const PEN = 'pen';
export const CURVATURE = 'curvature';
export const POINTS = 'edit-points';

const NAMES: Record<Way, string> = {
  pen: msg('Path'),
  curvature: msg('Curvature'),
};

/** Whether there is a line to finish. */
export const canFinish = (_photoId: string, pieces: readonly unknown[]) =>
  drawnOf(pieces).points.length > 1;

const toPixels =
  (frame: Size) =>
  ({ x, y }: PathXY) => ({ x: x * frame.width, y: y * frame.height });
const toShare =
  (frame: Size) =>
  ({ x, y }: PathXY) => ({ x: x / frame.width, y: y / frame.height });

/** The points as the path has them, in pixels: what the curvature tool drew has its handles. */
function pathPoints(way: Way, drawn: Drawn, frame: Size): PathPoint[] {
  const placed = drawn.points.map((point) => mapPoint(point, toPixels(frame)));
  const corners = placed.map((point, index) => ({
    ...point,
    ...(drawn.points[index].corner ? { corner: true } : {}),
  }));
  const { points } = lineThrough(way, corners, drawn.closed);
  // The curve comes in to the end it goes on from as it did.
  const into = drawn.from ? placed[0]?.in : undefined;
  return into && points[0]
    ? [{ ...points[0], in: into }, ...points.slice(1)]
    : points;
}

/** A path gone on with from one of its ends, or null when that is no longer there. */
function goneOn(
  photo: PhotoDocument,
  { from, closed }: Drawn,
  points: readonly PathPoint[],
  frame: Size,
) {
  if (!from || !pathStepOf(photo, from.stepId)) return null;
  return extendPath(
    photo,
    from.stepId,
    {
      subpath: from.subpath,
      end: from.end,
      points: points.map((point) => mapPoint(point, toShare(frame))),
      close: closed,
    },
    frame,
  );
}

/**
 * Makes the line a path: more of the one it goes on from, or a layer of its
 * own. The next Undo gives its points back to the hand, and the tool with
 * them, the line open again.
 */
export const finishLine =
  (way: Way) => (photoId: string, pieces: readonly unknown[]) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return;
    const frame = layerFrame(photo);
    const drawn = drawnOf(pieces);
    const points = pathPoints(way, drawn, frame);
    // It stands there until the photo is drawn with it.
    const ink = drawn.from
      ? null
      : leaveInk(
          photoId,
          inked({
            d: lineD({ closed: drawn.closed, points }),
            closed: drawn.closed,
            frame,
          }),
        );
    const own = `path:${crypto.randomUUID()}`;
    const done = usePhotoStore.getState().edit(photoId, (now, others) => {
      const edit =
        goneOn(now, drawn, points, frame) ??
        addLayer(
          now,
          {
            toolId: 'layer:path',
            name: NAMES[way],
            values: {
              ...placePath([{ closed: drawn.closed, points }], frame),
              ...pathLook(drawn.closed),
            },
          },
          others,
        );
      return edit && { ...edit, key: own, live: true };
    });
    if (done === undefined) {
      ink?.gone();
      return;
    }
    ink?.made();
    // Closed by a press, it is the press's.
    const key = usePhotoStore.getState().undoStack[photoId]?.at(-1)?.key ?? own;
    keepBack(photoId, {
      tool: way === 'pen' ? PEN : CURVATURE,
      pieces: pieces.filter((piece) => !('close' in (piece as object))),
      key,
    });
  };
