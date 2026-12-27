import {
  areaBox,
  areaJob,
  type Bending,
  bend,
  changeStroke,
  dropStroke,
  type EraseBy,
  eraseInsteadFlow,
  eraseStrokesFlow,
  type FillMargin,
  type FromPhoto,
  fromPhotoOf,
  keptSelection,
  layPatch,
  movePatch,
  moveSource,
  type PaintedOn,
  type PaintKind,
  type Patching,
  type PatchMode,
  type PhotoDocument,
  paintedArea,
  paintRetouch,
  patchMarks,
  placeFor,
  type RetouchAim,
  retouchOn,
  type Step,
  type StrokeKind,
  type StrokeSource,
  shapePatch,
  sourceAsk,
  sourceAskOf,
  strokeGoesOn,
  strokeMarks,
  takeBackFlow,
  thingsOver,
} from '@photo/doc';
import {
  type Area,
  type AreaOp,
  type AreaShape,
  type Cover,
  isAreaKept,
  type PlaneEdges,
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

/** What strokes copy, where it isn't straight across the photo they are on: another open photo, or along a plane. */
export type Copying = { photoId?: string; plane?: PlaneEdges };

/** An open photo as strokes on another copy from it. */
function copiedPhoto(photoId: string | undefined): FromPhoto | undefined {
  const photo = photoId ? photoOf(photoId) : undefined;
  return (
    photo &&
    fromPhotoOf(photo, {
      id: photo.id,
      source: photo.source,
      frame: layerFrame(photo),
    })
  );
}

/** One stroke that heals, copies, dodges or moves the picture, on the photo; null when it can't be there. */
export function strokePhoto(
  photoId: string,
  {
    kind,
    stroke,
    at,
    within = null,
    copying = {},
    pinned,
  }: {
    kind: StrokeKind;
    stroke: Stroke;
    at: RetouchAt;
    within?: Area | null;
    copying?: Copying;
    pinned?: boolean;
  },
): PaintedOn | null {
  const from = copiedPhoto(copying.photoId);
  // The photo it is of was closed meanwhile.
  if (copying.photoId && !from) return null;
  const { plane } = copying;
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (now, others) =>
        paintRetouch(
          now,
          { kind, stroke, on: retouchOn(now, at), within, plane, from, pinned },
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

/** Moves where a stroke copies from, `found` by itself or put there by hand; `key`: one after another is one undo. Where it is on the photo then: over what was erased there since. */
export const moveStrokeSource = (
  photoId: string,
  on: PaintedOn,
  source: StrokeSource,
  key?: string,
): PaintedOn | null =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) =>
      moveSource(now, on, source, key, seenOf(now as Photo)),
    ) ?? null;

/** One stroke taken off the photo. */
export const removeStroke = (photoId: string, on: PaintedOn) =>
  usePhotoStore.getState().edit(photoId, (now) => dropStroke(now, on));

/** One stroke changed another way; those of `key` one after another, as a slider goes, are one undo. */
export const editStroke = (
  photoId: string,
  on: PaintedOn,
  change: (stroke: Stroke) => Stroke,
  { label, key }: { label: string; key?: string },
) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = changeStroke(now, on, change, { label, key });
    return edit && { ...edit, live: !!key };
  });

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

/** Takes a patch from another place; puts down what is lifted elsewhere, larger or turned (`as`). */
export const movePatchTo = (
  photoId: string,
  stepId: string,
  by: { x: number; y: number },
  { key, as }: { key?: string; as?: Parameters<typeof movePatch>[4] } = {},
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => movePatch(now, stepId, by, key, as));

/** Makes a patch larger or smaller by a shape. */
export const reshapePatch = (
  photoId: string,
  stepId: string,
  op: AreaOp,
  shape: AreaShape,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) =>
      shapePatch(now, stepId, op, shape, layerFrame(now as Photo)),
    );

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
  { photoId, plane }: Copying = {},
) {
  const on = retouchOn(photo, at);
  const seen = seenOf(photo);
  const marks = strokeMarks(kind, stroke, seen.frame, plane, !!photoId);
  return thingsOver(photo, placeFor(photo, on, marks, seen), seen);
}

/** The layer the next stroke that moves the picture goes on; null: a new one. */
export const pushedLayer = (
  photo: Photo,
  {
    at,
    ...stroke
  }: {
    stroke: Stroke;
    at: RetouchAt;
    within?: Area | null;
    pinned?: boolean;
  },
): Step | null =>
  strokeGoesOn(
    photo,
    { ...stroke, kind: 'liquify', on: retouchOn(photo, at) },
    seenOf(photo),
  );

/** The boxes, in the photo's pixels, of what is laid over a layer that bends the picture: `step`, or one that would be made there. */
export function overBent(photo: Photo, step: Step | null, at: RetouchAt) {
  const seen = seenOf(photo);
  const { width, height } = seen.frame;
  const whole = [{ x: 0, y: 0, width, height }];
  const place = step
    ? { index: photo.steps.indexOf(step) + 1, groupId: step.groupId }
    : placeFor(
        photo,
        retouchOn(photo, at),
        { painted: whole, reads: whole },
        seen,
      );
  return thingsOver(photo, place, seen);
}

/** Has a layer bend the picture by the pins or the planes put on it; the layer, null when it went or can't be. */
export const bendPhoto = (
  photoId: string,
  { at, ...bending }: Omit<Bending, 'on'> & { at: RetouchAt },
): string | null =>
  usePhotoStore
    .getState()
    .edit(photoId, (now, others) =>
      bend(
        now,
        { ...bending, on: retouchOn(now, at) },
        seenOf(now as Photo),
        others,
      ),
    ) ?? null;

/** The same of a patch: of `step`, or of one that would be laid on `area`, taken from `by` (% of the shorter side) away. */
export function overPatch(
  photo: Photo,
  { step, area }: { step: Step | null; area: Area },
  by: { x: number; y: number },
  at: RetouchAt,
  mode: PatchMode = 'patch',
) {
  const seen = seenOf(photo);
  const place = step
    ? { index: photo.steps.indexOf(step) + 1, groupId: step.groupId }
    : placeFor(
        photo,
        retouchOn(photo, at),
        patchMarks(area, by, mode, seen),
        seen,
      );
  return thingsOver(photo, place, seen);
}

/** The long side what an area covers is drawn at, for the screen. */
const COVER = 2048;

/** What an area covers of the photo, the middle of that, weighed by it, in 0–1: about which it turns; and how much of the photo it is, 0–1. */
export type CoverOf = Cover & {
  middle: { x: number; y: number };
  share: number;
};

/** What an area covers of the photo, as solid as it is there, and the box round that, 0–1; null when it covers nothing. */
export async function coverOf(
  photoId: string,
  area: Area,
  /** Of the photo as this has it, not as it is. */
  document?: Pick<PhotoDocument, 'steps' | 'groups'>,
): Promise<CoverOf | null> {
  const photo = photoOf(photoId);
  if (!photo) return null;
  const { steps, groups } = document ?? photo;
  // No farther than it goes, where that is told without looking.
  const told = areaBox(area, layerFrame(photo));
  if (told === null) return null;
  const { width, height, data } = await areaBytes(photoId, {
    steps,
    groups,
    area,
  });
  const on = told ?? { x: 0, y: 0, width: 1, height: 1 };
  let [left, top, right, bottom] = [width, height, 0, 0];
  let [sum, sx, sy] = [0, 0, 0];
  const [x0, y0] = [on.x * width, on.y * height].map(Math.floor);
  const x1 = Math.ceil((on.x + on.width) * width);
  const y1 = Math.ceil((on.y + on.height) * height);
  for (let y = y0; y < y1; y++) {
    const row = y * width;
    for (let x = x0; x < x1; x++) {
      const alpha = data[row + x];
      if (!alpha) continue;
      if (x < left) left = x;
      if (x >= right) right = x + 1;
      if (y < top) top = y;
      bottom = y + 1;
      sum += alpha;
      sx += alpha * (x + 0.5);
      sy += alpha * (y + 0.5);
    }
  }
  if (!sum) return null;
  const [across, down] = [right - left, bottom - top];
  const scale = Math.min(1, COVER / Math.max(across, down));
  const [w, h] = [Math.ceil(across * scale), Math.ceil(down * scale)];
  const image = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    const from =
      (top + Math.min(down - 1, Math.floor((y + 0.5) / scale))) * width + left;
    for (let x = 0; x < w; x++) {
      image.data[(y * w + x) * 4 + 3] =
        data[from + Math.min(across - 1, Math.floor((x + 0.5) / scale))];
    }
  }
  const canvas = new OffscreenCanvas(w, h);
  canvas
    .getContext('2d', { willReadFrequently: true })
    ?.putImageData(image, 0, 0);
  return {
    canvas,
    box: {
      x: left / width,
      y: top / height,
      width: across / width,
      height: down / height,
    },
    middle: { x: sx / sum / width, y: sy / sum / height },
    share: sum / 255 / (width * height),
  };
}
