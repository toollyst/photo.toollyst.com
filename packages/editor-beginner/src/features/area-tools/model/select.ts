import type { AreaChange } from '@photo/doc';
import {
  keepBack,
  layerFrame,
  selectByHand,
  usePhotoStore,
} from '@photo/editor';
import type { AreaShape, Rect, Size } from '@photo/engine';

import { noteDrawn } from '../../../shared/model/shown-edge';
import type { XY } from '../lib/box';
import { boxPath, linePath } from '../lib/live-line';
import { goesRound, lineOf, type Piece } from '../lib/outline';
import { useAreaTools } from './options';

/** The edge a shape is drawn with: said only when it is hard, as in the document. */
const edge = () =>
  useAreaTools.getState().smooth ? {} : ({ antialias: false } as const);

const photoOf = (photoId: string) => usePhotoStore.getState().photos[photoId];

/**
 * Selects a shape a hand drew, its line (`d`) there until the selection has
 * its own; the undo's key, or null when nothing changed. With nothing
 * selected it is a new selection, whatever the way to combine.
 */
function select(
  photoId: string,
  shape: AreaShape,
  change: AreaChange,
  d: string,
  frame: Size,
): string | null {
  const key = selectByHand(
    photoId,
    shape,
    photoOf(photoId)?.area ? change : 'replace',
  );
  const area = photoOf(photoId)?.area;
  if (key && area) noteDrawn({ photoId, area, d, frame });
  return key;
}

/** Selects a box of the picture's pixels, or the ellipse in it. */
export const selectBox = (
  photoId: string,
  kind: 'rect' | 'ellipse',
  box: Rect,
  change: AreaChange,
  frame: Size,
) => {
  const rect = {
    x: box.x / frame.width,
    y: box.y / frame.height,
    width: box.width / frame.width,
    height: box.height / frame.height,
  };
  return select(
    photoId,
    kind === 'rect' ? { kind, rect } : { kind, rect, ...edge() },
    change,
    boxPath(kind, box),
    frame,
  );
};

/** Selects what a line (0–1) goes round. */
export const selectOutline = (
  photoId: string,
  points: readonly XY[],
  change: AreaChange,
  frame: Size,
) =>
  select(
    photoId,
    {
      kind: 'lasso',
      path: [{ closed: true, points: points.map(({ x, y }) => ({ x, y })) }],
      ...edge(),
    },
    change,
    linePath(
      points.map(({ x, y }) => ({ x: x * frame.width, y: y * frame.height })),
      true,
    ),
    frame,
  );

/** Whether an outline drawn so far can be closed: it goes round something. */
export function canClose(photoId: string, pieces: readonly unknown[]) {
  const photo = photoOf(photoId);
  return (
    !!photo && goesRound(lineOf(pieces as readonly Piece[]), layerFrame(photo))
  );
}

/** Closes an outline and selects it; the next Undo gives its points back, and tool `id` with them. */
export const closeOutline =
  (id: string) => (photoId: string, all: readonly unknown[]) => {
    const photo = photoOf(photoId);
    if (!photo) return;
    const pieces = all as readonly Piece[];
    const key = selectOutline(
      photoId,
      lineOf(pieces),
      pieces[0]?.change ?? 'replace',
      layerFrame(photo),
    );
    keepBack(photoId, { tool: id, pieces, key });
  };
