import {
  applySymbolism,
  layerName,
  onlyThingOn,
  originalBox,
  type PhotoDocument,
  type Step,
  SYMBOLS_TOOL,
  sprayLayerSymbols,
} from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import { getLayerSpec, layerKindOf, type Size } from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { useSpray } from './spray';

/** What a stroke is on: a set there is, or the layer a new one is of. */
export type On =
  | { set: string; of?: undefined }
  | { set?: undefined; of: string };

const isContent = ({ toolId }: Step) => {
  const kind = layerKindOf(toolId);
  return !!kind && getLayerSpec(kind)?.content === true;
};

/** What is selected, to be sprayed or a set to work on; null when it is nothing that can be. */
export function sprayOn(photo: Photo | undefined): On | null {
  if (!photo) return null;
  const { selection, steps } = photo;
  if (selection.kind === 'group') {
    const only = onlyThingOn(photo, selection.groupId);
    if (only?.toolId === SYMBOLS_TOOL) return { set: only.id };
    return steps.some(
      (step) => step.groupId === selection.groupId && isContent(step),
    )
      ? { of: selection.groupId }
      : null;
  }
  if (selection.kind !== 'step') return null;
  const step = steps.find(({ id }) => id === selection.stepId);
  if (!step) return null;
  if (step.toolId === SYMBOLS_TOOL) return { set: step.id };
  if (!isContent(step)) return null;
  const alone = step.groupId && onlyThingOn(photo, step.groupId) === step;
  return { of: alone ? (step.groupId as string) : step.id };
}

/** What is copied, as the layers' list calls it. */
export function sprayedName(photo: Photo, on: On): string | null {
  const of =
    on.of ??
    String(photo.steps.find(({ id }) => id === on.set)?.values.brushArt ?? '');
  const step = photo.steps.find(({ id }) => id === of);
  return photo.groups[of]?.name ?? (step ? layerName(photo, step) : null);
}

const instancesOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values.instances ?? [];

/** The document with a set as it was before the stroke. */
const before = (now: PhotoDocument, id: string, instances: unknown) => ({
  ...now,
  steps: now.steps.map((step) =>
    step.id === id ? { ...step, values: { ...step.values, instances } } : step,
  ),
});

/** The height of an original, % of the shorter side: what 100 % is. */
function heightOf(photo: PhotoDocument, of: string, frame: Size) {
  const box = originalBox(photo, of, frame);
  const short = Math.min(frame.width, frame.height);
  return box ? (100 * box.height * frame.height) / short : 10;
}

/**
 * A stroke: each time it is longer it is made again from what was there
 * before it, so it comes out as one drawn at once. The first copies of a
 * layer make its set, which goes on in hand.
 */
export function strokeOf(photoId: string, frame: Size, size: number) {
  const { photos, edit } = usePhotoStore.getState();
  const photo = photos[photoId];
  const on = sprayOn(photo);
  if (!photo || !on) return null;
  const seed = Math.floor(Math.random() * 1e6) + 1;
  const key = `spray:${crypto.randomUUID()}`;
  let set = on.set ?? null;
  const was = set ? instancesOf(photo, set) : [];
  const of =
    on.of ??
    String(photo.steps.find(({ id }) => id === set)?.values.brushArt ?? '');
  const height = heightOf(photo, of, frame);
  const go = (way: readonly XY[], reverse: boolean) => {
    const { way: does, ...spray } = useSpray.getState();
    const points = way.map(({ x, y }) => ({
      x: x / frame.width,
      y: y / frame.height,
    }));
    edit(photoId, (now) => {
      const from = set ? before(now, set, was) : now;
      if (does !== 'spray') {
        if (!set) return null;
        const made = applySymbolism(
          from,
          set,
          does,
          {
            points,
            size,
            intensity: spray.strength,
            reverse,
            color: spray.color,
          },
          layerFrame(now),
        );
        return made && { ...made, live: true, key, mergeAnyTime: true };
      }
      const made = sprayLayerSymbols(
        from,
        {
          of,
          points,
          size,
          density: spray.density,
          symbolSize: (height * spray.scale) / 100,
          sizeVary: spray.sizeVary,
          rotationVary: spray.turnVary,
          alongStroke: spray.along,
          seed,
        },
        [],
        layerFrame(now),
        set ?? undefined,
      );
      if (made) set = made.result;
      return made && { ...made, live: true, key, mergeAnyTime: true };
    });
  };
  /** Called off: as if it was never drawn. */
  const off = () => usePhotoStore.getState().forgetEdit(photoId, key);
  return { go, off };
}
