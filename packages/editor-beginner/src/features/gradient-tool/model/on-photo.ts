import { groupSteps, isStepLocked, type Step } from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore } from '@photo/editor';
import {
  boxToImage,
  type FreeformPoint,
  imageToBox,
  type Placement,
  type Size,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { useMemo } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * What of the layer selected the gradient tool has hold of, and where its
 * box lies on the photo: a shape's or path's fill, a gradient layer over
 * all of it, or a mesh.
 */

export type Kind = 'fill' | 'layer' | 'mesh';

export type Graded = {
  kind: Kind;
  stepId: string;
  values: Record<string, unknown>;
  /** The photo, in pixels. */
  frame: Size;
  /** Its box, in pixels, before it is turned. */
  box: Size;
  /** A place of its box (pixels from its middle) on the photo, and back. */
  out: (at: XY) => XY;
  into: (at: XY) => XY;
};

const WHOLE: Placement = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

const KINDS: Record<string, Kind | undefined> = {
  'layer:shape': 'fill',
  'layer:path': 'fill',
  'layer:gradient': 'layer',
  'layer:gradient-mesh': 'mesh',
};

/** The layer selected, or of a board selected the only one with a gradient, as a mesh made of a shape is. */
function handledIn(photo: Photo): Step | undefined {
  const { selection, steps } = photo;
  if (selection.kind === 'step') {
    return steps.find(({ id }) => id === selection.stepId);
  }
  if (selection.kind !== 'group') return undefined;
  const handled = groupSteps(photo, selection.groupId).filter(
    ({ toolId }) => KINDS[toolId],
  );
  return handled.length === 1 ? handled[0] : undefined;
}

export function gradedOf(photo: Photo | undefined): Graded | null {
  const step = photo && handledIn(photo);
  const kind = step && KINDS[step.toolId];
  const tool = step && getTool(step.toolId);
  if (!kind || !tool || isStepLocked(photo, step)) return null;
  const values = valuesOf(tool, step);
  // A line has no inside.
  if (kind === 'fill' && values.shape === 'line') return null;
  const frame = layerFrame(photo);
  const placement = kind === 'layer' ? WHOLE : (values.placement as Placement);
  const box = {
    width: placement.width * frame.width,
    height: placement.height * frame.height,
  };
  return {
    kind,
    stepId: step.id,
    values,
    frame,
    box,
    out: ({ x, y }) => {
      const at = boxToImage(
        { x: x / box.width + 0.5, y: y / box.height + 0.5 },
        placement,
        frame,
      );
      return { x: at.x * frame.width, y: at.y * frame.height };
    },
    into: ({ x, y }) => {
      const at = imageToBox(
        { x: x / frame.width, y: y / frame.height },
        placement,
        frame,
      );
      return {
        x: (at.x - 0.5) * box.width,
        y: (at.y - 0.5) * box.height,
      };
    },
  };
}

export function useGraded(photoId: string): Graded | null {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return useMemo(() => gradedOf(photo), [photo]);
}

export const gradedNow = (photoId: string) =>
  gradedOf(usePhotoStore.getState().photos[photoId]);

/** Sets values of the layer in hand: one undo while the same goes on. */
export const setGraded = (
  photoId: string,
  { stepId }: Graded,
  values: Record<string, unknown>,
) =>
  usePhotoStore.getState().editStepProps(
    photoId,
    stepId,
    Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
  );

/** A freeform fill's points: until it has any, the two it is drawn with. */
export function pointsOf({ values }: Graded): FreeformPoint[] {
  const points = (values.fillPoints ?? []) as FreeformPoint[];
  return points.length
    ? points
    : [
        { x: 0.2, y: 0.2, color: String(values.fill), spread: 50 },
        { x: 0.8, y: 0.8, color: String(values.fillEnd), spread: 50 },
      ];
}
