import {
  areaJob,
  changeStroke,
  dropStroke,
  type EraseBy,
  eraseInsteadFlow,
  eraseStrokesFlow,
  type FillMargin,
  keptSelection,
  layPatch,
  movePatch,
  moveSource,
  type PaintedOn,
  type PaintKind,
  type Patching,
  paintedArea,
  paintRetouch,
  patchMarks,
  placeFor,
  type RetouchAim,
  retouchOn,
  type Step,
  shapePatch,
  sourceAsk,
  sourceAskOf,
  strokeMarks,
  takeBackFlow,
  thingsOver,
} from '@photo/doc';
import {
  type Area,
  type AreaOp,
  type AreaShape,
  isAreaKept,
  type Rect,
  type SourceFound,
  type Stroke,
} from '@photo/engine';

import {
  areaBytes,
  commitFlow,
  type FlowOutcome,
  forgetAssets,
  layerFrame,
  type Photo,
  photoAssets,
  photoPorts,
  pictureAspect,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Retouching a photo by hand, each stroke one undo: where it goes and what
 * it goes on with is told by the document (`retouch-place.ts`,
 * `erase.ts`), the same as for an agent.
 */

/** What strokes are aimed at, and whether there is no photo under the layers. */
export type RetouchAt = { aim: RetouchAim; blank: boolean };

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** What of the window a stroke's place is told with. */
export const seenOf = (photo: Photo) => ({
  frame: layerFrame(photo),
  pictureAspect,
});

/** One stroke that heals, copies or dodges, on the photo; null when it can't be there. */
export function strokePhoto(
  photoId: string,
  {
    kind,
    stroke,
    at,
    within = null,
  }: { kind: PaintKind; stroke: Stroke; at: RetouchAt; within?: Area | null },
): PaintedOn | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (now, others) =>
        paintRetouch(
          now,
          { kind, stroke, on: retouchOn(now, at), within },
          seenOf(now as Photo),
          others,
        ),
      ) ?? null
  );
}

/** Where a healing stroke that is to go on the photo copies from by itself; null when no place round it fits. */
export function findSourceFor(
  photoId: string,
  stroke: Stroke,
  at: RetouchAt,
): Promise<SourceFound | null> {
  const photo = photoOf(photoId);
  if (!photo) return Promise.resolve(null);
  return photoPorts(photoId).findSource(
    sourceAsk(photo, { stroke, on: retouchOn(photo, at) }, seenOf(photo)),
  );
}

/** The `place`-th best place for a stroke that is on the photo; null when none fits. */
export async function findNextSource(
  photoId: string,
  on: PaintedOn,
  place: number,
): Promise<SourceFound | null> {
  const photo = photoOf(photoId);
  const ask = photo && sourceAskOf(photo, on, place, seenOf(photo));
  return ask ? photoPorts(photoId).findSource(ask) : null;
}

/** Moves where a stroke copies from, `found` by itself or put there by hand; `key`: one after another is one undo. */
export const moveStrokeSource = (
  photoId: string,
  on: PaintedOn,
  source: { from: { x: number; y: number }; found?: number },
  key?: string,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => moveSource(now, on, source, key));

/** One stroke taken off the photo. */
export const removeStroke = (photoId: string, on: PaintedOn) =>
  usePhotoStore.getState().edit(photoId, (now) => dropStroke(now, on));

/** One stroke changed another way. */
export const editStroke = (
  photoId: string,
  on: PaintedOn,
  change: (stroke: Stroke) => Stroke,
  label: string,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => changeStroke(now, on, change, { label }));

/** How strokes erase. */
export type EraseHow = {
  strokes: readonly Pick<Stroke, 'size' | 'points' | 'pressure'>[];
  margin: FillMargin;
  fill: EraseBy;
  at: RetouchAt;
  within?: Area | null;
  /** Whether a hole hasn't been seen filled yet. */
  unseen?: (key: string) => boolean;
};

/** What strokes are over taken away, and filled from round it: one undo. */
export async function eraseUnder(
  photoId: string,
  { at, ...how }: EraseHow,
): Promise<FlowOutcome<string[]>> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  return commitFlow(
    photoId,
    await eraseStrokesFlow(
      photo,
      { ...how, on: retouchOn(photo, at), pictureAspect },
      photoPorts(photoId),
    ),
  );
}

/** What a tool did taken back where a stroke goes: one undo. */
export async function takeBackUnder(
  photoId: string,
  {
    kind,
    stroke,
    at,
  }: {
    kind: PaintKind | 'inpaint' | 'patch';
    stroke: Pick<Stroke, 'size' | 'points' | 'soft' | 'pressure'>;
    at: RetouchAt;
  },
): Promise<FlowOutcome<string[]>> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  return commitFlow(
    photoId,
    await takeBackFlow(
      photo,
      { kind, stroke, on: retouchOn(photo, at) },
      photoPorts(photoId),
    ),
  );
}

/** A place covered with the picture from another; its layer, or null when it can't be. */
export const patchPlace = (
  photoId: string,
  { at, ...patch }: Omit<Patching, 'on'> & { at: RetouchAt },
): string | null =>
  usePhotoStore
    .getState()
    .edit(photoId, (now, others) =>
      layPatch(
        now,
        { ...patch, on: retouchOn(now, at) },
        seenOf(now as Photo),
        others,
      ),
    ) ?? null;

/** Takes a patch from another place. */
export const movePatchTo = (
  photoId: string,
  stepId: string,
  by: { x: number; y: number },
  key?: string,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => movePatch(now, stepId, by, key));

/** Makes a patch larger or smaller by a shape. */
export const reshapePatch = (
  photoId: string,
  stepId: string,
  op: AreaOp,
  shape: AreaShape,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => shapePatch(now, stepId, op, shape));

/** What was drawn of each selection to keep strokes inside it: nothing of the photo is looked at again for one that was. */
const insides = new WeakMap<Area, Promise<Area | null>>();
/** The pixels drawn for them, by photo, let go of once no layer uses them. */
const drawn = new Map<string, Set<string>>();

/**
 * What is selected as strokes are kept inside it (`within`): its shapes,
 * drawn once where they are something looked for in the photo. Null when
 * nothing of the photo is in it.
 */
export function insideOf(
  photoId: string,
  area: Area,
): Area | null | Promise<Area | null> {
  if (isAreaKept(area)) return area;
  const before = insides.get(area);
  if (before) return before;
  const photo = photoOf(photoId);
  if (!photo) return null;
  const made = keptSelection(
    { steps: photo.steps, groups: photo.groups, area },
    photoPorts(photoId),
  ).then((kept) => {
    if (!kept) return null;
    const assets = drawn.get(photoId) ?? new Set();
    drawn.set(photoId, assets);
    for (const id of kept.assets) assets.add(id);
    return kept.area;
  });
  insides.set(area, made);
  made.catch(() => insides.delete(area));
  return made;
}

/** The pixels drawn for selections no layer took go, but those of what is selected still. */
export function letGoInsides(photoId: string) {
  const assets = drawn.get(photoId);
  const photo = photoOf(photoId);
  if (!assets || (photo?.area && insides.has(photo.area))) return;
  drawn.delete(photoId);
  const used = photoAssets(usePhotoStore.getState(), photoId);
  forgetAssets([...assets].filter((id) => !used.has(id)));
}

/** How much of an area strokes are on, 0–1 of the photo: none of it when they are all outside. */
export async function strokesInside(
  photoId: string,
  strokes: readonly Stroke[],
  within: Area,
): Promise<number> {
  const photo = photoOf(photoId);
  const painted = paintedArea(strokes);
  const job =
    photo &&
    areaJob(photo, {
      ...painted,
      parts: [
        ...painted.parts,
        { op: 'intersect', shape: { kind: 'area', area: within } },
      ],
    });
  return job ? photoPorts(photoId).areaShare(job) : 0;
}

/** Erases what a stroke is over in place of it: one undo. */
export async function eraseInstead(
  photoId: string,
  on: PaintedOn,
  { at, margin, fill }: Pick<EraseHow, 'at' | 'margin' | 'fill'>,
): Promise<FlowOutcome<string[]>> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  return commitFlow(
    photoId,
    await eraseInsteadFlow(
      photo,
      on,
      { margin, fill, pictureAspect, on: (now) => retouchOn(now, at) },
      photoPorts(photoId),
    ),
  );
}

/** The boxes, in the photo's pixels, of what is laid over the place a stroke goes to. */
export function overStroke(
  photo: Photo,
  kind: PaintKind,
  stroke: Stroke,
  at: RetouchAt,
) {
  const on = retouchOn(photo, at);
  const seen = seenOf(photo);
  const marks = strokeMarks(kind, stroke, seen.frame);
  return thingsOver(photo, placeFor(photo, on, marks, seen), seen);
}

/** The same of a patch: of `step`, or of one that would be laid on `area`, taken from `by` (% of the shorter side) away. */
export function overPatch(
  photo: Photo,
  { step, area }: { step: Step | null; area: Area },
  by: { x: number; y: number },
  at: RetouchAt,
) {
  const seen = seenOf(photo);
  const place = step
    ? { index: photo.steps.indexOf(step) + 1, groupId: step.groupId }
    : placeFor(
        photo,
        retouchOn(photo, at),
        patchMarks(area, by, 'patch', seen),
        seen,
      );
  return thingsOver(photo, place, seen);
}

/** The long side what an area covers is drawn at, for the screen. */
const COVER = 2048;

/** What an area covers of the photo, as a picture of it that is solid there, and the box round that, 0–1; null when it covers nothing. */
export async function coverOf(
  photoId: string,
  area: Area,
): Promise<{ canvas: OffscreenCanvas; box: Rect } | null> {
  const photo = photoOf(photoId);
  if (!photo) return null;
  const { steps, groups } = photo;
  const { width, height, data } = await areaBytes(photoId, {
    steps,
    groups,
    area,
  });
  const scale = Math.min(1, COVER / Math.max(width, height));
  const [w, h] = [Math.ceil(width * scale), Math.ceil(height * scale)];
  const image = new ImageData(w, h);
  const [left, top] = [w, h];
  const box = { left, top, right: 0, bottom: 0 };
  for (let y = 0; y < h; y++) {
    const from = Math.min(height - 1, Math.floor((y + 0.5) / scale)) * width;
    for (let x = 0; x < w; x++) {
      const on =
        data[from + Math.min(width - 1, Math.floor((x + 0.5) / scale))];
      if (!on) continue;
      image.data[(y * w + x) * 4 + 3] = on;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x + 1);
      box.bottom = Math.max(box.bottom, y + 1);
    }
  }
  if (box.right <= box.left) return null;
  const canvas = new OffscreenCanvas(w, h);
  canvas
    .getContext('2d', { willReadFrequently: true })
    ?.putImageData(image, 0, 0);
  return {
    canvas,
    box: {
      x: box.left / w,
      y: box.top / h,
      width: (box.right - box.left) / w,
      height: (box.bottom - box.top) / h,
    },
  };
}
