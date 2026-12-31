import {
  aspectText,
  type Corners,
  cornersProblem,
  onItsSide,
  perspectiveCropOf,
  removePerspectiveCrop,
  setPerspectiveCrop,
  shapeOfCorners,
  WHOLE_CORNERS,
} from '@photo/doc';
import {
  addPiece,
  changePieces,
  dropPieces,
  finishPieces,
  type Photo,
  perspectiveGround,
  photoFileSays,
  putDown,
  usePhotoStore,
  useTools,
} from '@photo/editor';
import type { QuadShape } from '@photo/engine';
import { create } from 'zustand';
import {
  type Ratio,
  ratioFrom,
  ratioText,
  swapped,
} from '../../../shared/lib/ratios';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { cropTo } from '../../../shared/model/stage/whole';
import { seenCorners, takenCorners } from '../lib/corners';

/*
 * What the perspective crop has in hand: the corners as they were last put
 * and the shape they are to make. Nothing of it is on the photo until it is
 * finished; each change is one Undo till then.
 */

export type Piece = {
  /** On the photo as it was taken. */
  corners: Corners;
  /** What comes out, as it is seen; `auto`: worked out from the corners. */
  ratio: Ratio | 'auto';
  /** What changed it, when more of the same goes on with it (an arrow key held). */
  by?: string;
};

/** The 35 mm equivalent each photo was taken at, once its file was read; null when it doesn't say. */
const useLenses = create<Readonly<Record<string, number | null>>>(() => ({}));

export async function readLens(photoId: string) {
  if (photoId in useLenses.getState()) return;
  const says = await photoFileSays(photoId).catch(() => null);
  useLenses.setState({ [photoId]: says?.focal35 ?? null });
}

/** Two shapes are one when their ratios are this near, as a share. */
const SAME = 1e-3;

/** What the photo has: its corners and their shape, or all of it. */
function onPhoto(photo: Photo, focal35: number | null | undefined): Piece {
  const own = perspectiveCropOf(photo);
  if (!own) return { corners: WHOLE_CORNERS, ratio: 'auto' };
  const { corners, aspect } = own;
  const kept = ratioFrom(aspect);
  if (!kept) return { corners, ratio: 'auto' };
  const { size, turn } = perspectiveGround(photo);
  const { ratio } = shapeOfCorners(
    corners,
    size ?? photo.source,
    focal35 ?? undefined,
  );
  if (Math.abs(kept.width / kept.height / ratio - 1) < SAME) {
    return { corners, ratio: 'auto' };
  }
  return { corners, ratio: onItsSide(turn) ? swapped(kept) : kept };
}

export type InHand = {
  /** The corners as they are seen, clockwise from the top left. */
  corners: XY[];
  ratio: Piece['ratio'];
  /** What the corners alone say, as it is seen; null while the file is read. */
  shape: QuadShape | null;
  /** The photo has a perspective crop already. */
  on: boolean;
  /** Something was changed since the tool was taken. */
  changed: boolean;
};

const upright = (shape: QuadShape, lying: boolean): QuadShape =>
  lying ? { ...shape, ratio: 1 / shape.ratio } : shape;

function handOf(
  photo: Photo,
  pieces: readonly unknown[],
  focal35: number | null | undefined,
) {
  const piece = (pieces.at(-1) as Piece | undefined) ?? onPhoto(photo, focal35);
  const { size, turn } = perspectiveGround(photo);
  return { piece, turn, size: size ?? photo.source };
}

/** What is in hand on a photo, while rendering. */
export function useInHand(photo: Photo): InHand {
  const pieces = useTools((s) => s.hands[photo.id]?.pieces) ?? [];
  const focal35 = useLenses((s) => s[photo.id]);
  const { piece, turn, size } = handOf(photo, pieces, focal35);
  const shape =
    focal35 === undefined
      ? null
      : shapeOfCorners(piece.corners, size, focal35 ?? undefined);
  return {
    corners: seenCorners(piece.corners, turn),
    ratio: piece.ratio,
    shape: shape && upright(shape, onItsSide(turn)),
    on: !!perspectiveCropOf(photo),
    changed: pieces.length > 0,
  };
}

/** The same, at a press. */
function now(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const pieces = useTools.getState().hands[photoId]?.pieces ?? [];
  const focal35 = useLenses.getState()[photoId];
  return { photo, pieces, focal35, ...handOf(photo, pieces, focal35) };
}

/** Why corners as they are seen make no shape; null when they do. */
export function problemOf(photoId: string, seen: readonly XY[]) {
  const at = now(photoId);
  return at && cornersProblem(takenCorners(seen, at.turn), at.size);
}

function change(photoId: string, next: Piece, pieces: readonly unknown[]) {
  const last = pieces.at(-1) as Piece | undefined;
  if (next.by && last?.by === next.by) {
    changePieces(photoId, (all) => [...all.slice(0, -1), next]);
  } else addPiece(photoId, next);
}

/** Puts the corners where they are seen now. False when they make no shape there: they stay as they were. */
export function putCorners(
  photoId: string,
  seen: readonly XY[],
  by?: string,
): boolean {
  const at = now(photoId);
  if (!at || problemOf(photoId, seen)) return false;
  const corners = takenCorners(seen, at.turn);
  change(photoId, { corners, ratio: at.piece.ratio, by }, at.pieces);
  return true;
}

/** Sets what shape comes out. */
export function putRatio(photoId: string, ratio: Piece['ratio']) {
  const at = now(photoId);
  if (at) change(photoId, { ...at.piece, ratio, by: 'ratio' }, at.pieces);
}

/** All of the photo again: what the photo has is taken off it, what was not finished dropped. */
export function startOver(photoId: string) {
  const at = now(photoId);
  if (!at) return;
  dropPieces(photoId);
  if (!perspectiveCropOf(at.photo)) return;
  usePhotoStore.getState().edit(photoId, removePerspectiveCrop);
}

/** Straightens the photo from its corners: one edit. */
export function straighten(photoId: string, { corners, ratio }: Piece) {
  const at = now(photoId);
  if (!at) return;
  const { size, turn, focal35 } = at;
  const lying = onItsSide(turn);
  const aspect =
    ratio === 'auto'
      ? aspectText(shapeOfCorners(corners, size, focal35 ?? undefined).ratio)
      : ratioText(lying ? swapped(ratio) : ratio);
  const quad = seenCorners(corners, turn).flatMap(({ x, y }) => [x, y]);
  cropTo(photoId, quad, () =>
    usePhotoStore
      .getState()
      .edit(photoId, (photo, others) =>
        setPerspectiveCrop(photo, { corners, aspect }, size, others),
      ),
  );
}

/** Done: what is in hand is finished, and the tool put down. */
export function done(photoId: string) {
  if (!finishPieces(photoId)) putDown(photoId);
}
