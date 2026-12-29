import {
  type PhotoDocument,
  type PlacedPin,
  puppetWarp,
  type Step,
  selectedThing,
  takesPins,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import {
  boxToImage,
  type Placement,
  type PuppetMode,
  type Stroke,
} from '@photo/engine';

/*
 * What is drawn (shapes and paths), which these tools are on before the
 * photo, and the pins on it: they are among its values, so it bends as the
 * outline it is and stays one. Several picked together bend as one.
 */

/** The shapes and paths of what is selected, one or several: what pins and the brush are on, before the photo. */
export function shapesUnder(
  photo: PhotoDocument,
  picked: readonly string[],
): string[] {
  const steps =
    picked.length > 1
      ? photo.steps.filter(({ id }) => picked.includes(id))
      : [selectedThing(photo)].filter((step): step is Step => !!step);
  return steps
    .flatMap((step) =>
      step.toolId === 'layer:board' && step.groupId
        ? photo.steps.filter(({ groupId }) => groupId === step.groupId)
        : [step],
    )
    .filter(takesPins)
    .map(({ id }) => id);
}

export const useShapesUnder = (photo: Photo): string[] =>
  shapesUnder(
    photo,
    usePicked((s) => s.ids),
  );

const stepWithPins = (photo: PhotoDocument, ids: readonly string[]) =>
  photo.steps.find(
    ({ id, values }) => ids.includes(id) && values.warp === 'puppet',
  ) ?? null;

/** The pins they have, on the photo (0–1): one and the same on all of them. */
export function shapePins(photo: Photo, ids: readonly string[]): PlacedPin[] {
  const step = stepWithPins(photo, ids);
  const placement = step?.values.placement as Placement | undefined;
  const strokes = step?.values.warpPins as Stroke[] | undefined;
  if (!placement || !Array.isArray(strokes)) return [];
  const frame = layerFrame(photo);
  return strokes.flatMap(({ points: [fx, fy, tx, ty] }) =>
    [fx, fy, tx, ty].every(Number.isFinite)
      ? [
          {
            from: boxToImage({ x: fx, y: fy }, placement, frame),
            to: boxToImage({ x: tx, y: ty }, placement, frame),
            turn: 0,
          },
        ]
      : [],
  );
}

export const shapePinsMode = (
  photo: Photo,
  ids: readonly string[],
): PuppetMode | null =>
  (stepWithPins(photo, ids)?.values.warpPuppet as PuppetMode | undefined) ??
  null;

/** Puts pins on them; none: they are as drawn again. Edits of one `key` are one undo. */
export function putShapePins(
  photoId: string,
  ids: readonly string[],
  pins: readonly PlacedPin[],
  { mode, label, key }: { mode: PuppetMode; label: string; key?: string },
) {
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = puppetWarp(
      now,
      ids,
      pins.length
        ? pins.map(({ from, to }) => ({
            from: [from.x, from.y],
            to: [to.x, to.y],
          }))
        : null,
      layerFrame(now as Photo),
      mode,
    );
    return edit && { ...edit, label, key, live: true };
  });
}
