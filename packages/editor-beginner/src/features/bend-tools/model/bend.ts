import {
  bentBox,
  distortStep,
  type Edit,
  envelopeDistort,
  isBendable,
  type PhotoDocument,
  type Step,
  selectedThing,
  takesEnvelope,
  warpStep,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureAspect,
  usePhotoStore,
} from '@photo/editor';
import {
  applyAffine,
  applyHomography,
  type Envelope,
  invertAffine,
  invertHomography,
  meshCorners,
  normalizeWarp,
  type Placement,
  pictureMap,
  placementAffine,
  type Size,
  squareToQuad,
  textBlock,
  unwarped,
  valuesOf,
  WARP_STYLES,
  type WarpMesh,
  type WarpStyle,
  warpOf,
  warpStyle,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/drag-on-stage';

/*
 * A picture laid on the photo, a layer as one, or a shape, a path or a
 * text, bent by hand: through a mesh (warp), or by its four corners
 * (perspective). A picture keeps it in its box; the rest as an envelope
 * among their values, and are shapes and words still.
 */

export const WARP = 'warp';
export const CORNERS = 'corners';

/** The box an envelope bends on a step, as it was before it; null for one that takes none. */
function envelopeBox(step: Step, frame: Size): Placement | null {
  if (!takesEnvelope(step)) return null;
  const tool = getTool(step.toolId);
  const values: Record<string, unknown> = tool
    ? valuesOf(tool, step)
    : step.values;
  return step.toolId === 'layer:text'
    ? textBlock(values, frame)
    : ((values.placement as Placement | undefined) ?? null);
}

/** What is selected that can be bent (a picture, a layer of several things, a shape, a text); null when nothing is. */
export function bendable(photo: Photo): string | null {
  const thing = selectedThing(photo);
  if (!thing) return null;
  return isBendable(photo, thing.id) || envelopeBox(thing, layerFrame(photo))
    ? thing.id
    : null;
}

/** The width over the height of what a picture shows, where it keeps that in its box. */
function aspectOf(photo: PhotoDocument, stepId: string): number | undefined {
  const step = photo.steps.find(({ id }) => id === stepId);
  const [of] = Array.isArray(step?.values.photos) ? step.values.photos : [];
  return (typeof of === 'string' && pictureAspect(of)) || undefined;
}

export type Bent = {
  /** The box as it draws the picture now, and as it was before a warp. */
  box: Placement;
  flat: Placement;
  /** The warp there is, in 0–1 of that. */
  mesh: WarpMesh | null;
  frame: Size;
  /** It is bent in any way, also by one that shows no mesh (pins, another shape). */
  any: boolean;
};

/** An envelope as a picture's box has it: a mesh, or corners. */
function envelopeAs(step: Step, frame: Size): Bent | null {
  const flat = envelopeBox(step, frame);
  if (!flat) return null;
  const { values } = step;
  const style = String(values.warp ?? 'none');
  const own = normalizeWarp(values.warpMesh);
  const as = (more: Partial<Bent>): Bent => ({
    box: flat,
    flat,
    mesh: null,
    frame,
    any: style !== 'none',
    ...more,
  });
  if (style === 'none' || !style) return as({});
  if (style === 'mesh') return as({ mesh: own });
  if (style === 'perspective') {
    const corners = own ? meshCorners(own) : null;
    const box = corners ? { ...flat, corners } : flat;
    return as({ box, flat: box });
  }
  if (!WARP_STYLES.includes(style as WarpStyle)) return as({});
  return as({
    mesh: warpStyle(style as WarpStyle, Number(values.warpBend ?? 50), {
      horizontal: Number(values.warpHorizontal ?? 0),
      vertical: Number(values.warpVertical ?? 0),
      axis: values.warpAxis === 'vertical' ? 'vertical' : 'horizontal',
      aspect: (flat.width * frame.width) / (flat.height * frame.height || 1),
    }),
  });
}

/** How what is bent is bent now. */
export function bentOf(photo: Photo, stepId: string): Bent | null {
  const frame = layerFrame(photo);
  const step = photo.steps.find(({ id }) => id === stepId);
  if (step && takesEnvelope(step)) return envelopeAs(step, frame);
  const box = bentBox(photo, stepId, frame, aspectOf(photo, stepId));
  if (!box) return null;
  const mesh = warpOf(box);
  return {
    box,
    flat: unwarped(box, frame),
    mesh,
    frame,
    any: !!mesh || !!box.corners,
  };
}

/** Where a place of the box before its warp (0–1) is on the photo, 0–1. */
export const onPhoto = ({ flat, frame }: Bent, u: number, v: number): XY => {
  const [x, y] = pictureMap(flat, frame)(u, v);
  return { x: x / frame.width, y: y / frame.height };
};

/** Which place of the box before its warp is at a place of the photo. */
export function inBox({ flat, frame }: Bent, { x, y }: XY): XY | null {
  const back = invertAffine(placementAffine(flat, frame));
  if (!back) return null;
  const [u, v] = applyAffine(back, x * frame.width, y * frame.height);
  const quad = flat.corners && squareToQuad(flat.corners);
  if (!quad) return { x: u, y: v };
  const flatten = invertHomography(quad);
  if (!flatten) return null;
  const [s, t] = applyHomography(flatten, u, v);
  return { x: s, y: t };
}

/** `live`: the hand, or a slider, goes on with it. */
const put = (
  photoId: string,
  make: (now: PhotoDocument, frame: Size) => Edit | null,
  live: boolean,
) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = make(now, layerFrame(now as Photo));
    return edit && { ...edit, live };
  });

/** Puts an envelope on a shape, a path or a text; false for a picture, bent in its box. */
function putEnvelope(
  photoId: string,
  stepId: string,
  envelope: Envelope | null,
  live: boolean,
): boolean {
  const { photos, edit } = usePhotoStore.getState();
  const step = photos[photoId]?.steps.find(({ id }) => id === stepId);
  if (!takesEnvelope(step)) return false;
  edit(photoId, (now) => {
    const made = envelopeDistort(now, stepId, envelope);
    return made && { ...made, live, key: live ? made.key : undefined };
  });
  return true;
}

/** Bends a picture through a mesh, in 0–1 of its box before any; null: none any more. */
export const putWarp = (
  photoId: string,
  stepId: string,
  mesh: WarpMesh | null,
  live = false,
) => {
  const { made, ...by } = mesh ?? {};
  const envelope = !mesh ? null : made ? made : { mesh: by as WarpMesh };
  if (putEnvelope(photoId, stepId, envelope, live)) return;
  put(
    photoId,
    (now, frame) => warpStep(now, stepId, mesh, frame, aspectOf(now, stepId)),
    live,
  );
};

/** Puts a picture's corners on places of the photo, 0–1, clockwise from the top left; null: back as it was. */
export const putCorners = (
  photoId: string,
  stepId: string,
  corners: readonly XY[] | null,
  live = false,
) => {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  if (photo && step && takesEnvelope(step)) {
    const frame = layerFrame(photo);
    const box = envelopeBox(step, frame);
    const back = box && invertAffine(placementAffine(box, frame));
    if (!back) return;
    putEnvelope(
      photoId,
      stepId,
      corners && {
        corners: corners.flatMap(({ x, y }) =>
          applyAffine(back, x * frame.width, y * frame.height),
        ),
      },
      live,
    );
    return;
  }
  put(
    photoId,
    (now, frame) =>
      distortStep(
        now,
        stepId,
        corners?.flatMap(({ x, y }) => [x, y]) ?? null,
        frame,
        aspectOf(now, stepId),
      ),
    live,
  );
};

/** How many points a mesh made by hand has, across and down: until one is moved, no mesh is kept that says so. */
export const useWarpGrid = create<{ columns: number; rows: number }>(() => ({
  columns: 4,
  rows: 4,
}));
