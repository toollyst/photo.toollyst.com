import {
  bentBox,
  isBendable,
  type PhotoDocument,
  type Step,
  selectedThing,
  takesEnvelope,
} from '@photo/doc';
import { layerFrame, type Photo, pictureAspect } from '@photo/editor';
import {
  meshCorners,
  normalizeWarp,
  type Placement,
  pictureMap,
  type Size,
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

import type { XY } from '../../lib/stage/drag-on-stage';

/*
 * Where what is laid on the photo is drawn, bent or not: a picture and a
 * layer as one by their box, a shape, a path and a text by the envelope
 * among their values.
 */

/** The box an envelope bends on a step, as it was before it; null for one that takes none. */
export function envelopeBox(step: Step, frame: Size): Placement | null {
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
export function aspectOf(
  photo: PhotoDocument,
  stepId: string,
): number | undefined {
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
