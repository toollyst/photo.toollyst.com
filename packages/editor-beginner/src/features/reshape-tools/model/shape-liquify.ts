import { liquifyPaths, type Step } from '@photo/doc';
import { layerFrame, usePhotoStore, usePicked } from '@photo/editor';
import type { VectorLiquifyTool } from '@photo/engine';
import { create } from 'zustand';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * Liquify on what is drawn (shapes and paths), not on the photo: the brush
 * moves the outline itself, and it stays one.
 */

export type ShapeLiquify = {
  way: VectorLiquifyTool;
  /** 1–100. */
  strength: number;
  /** Scallops, spikes, wrinkles: how many, 0–15. */
  many: number;
};

export const useShapeLiquify = create<ShapeLiquify>(() => ({
  way: 'warp',
  strength: 50,
  many: 1,
}));

/** The ways with a number of their own. */
export const COUNTED: ReadonlySet<VectorLiquifyTool> = new Set([
  'scallop',
  'crystallize',
  'wrinkle',
]);

/**
 * A stroke over shapes as it is drawn: `go` with all its way so far (pixels
 * of the photo) puts what it makes of them, from how they were before it,
 * on the photo.
 */
export function shapeStroke(
  photoId: string,
  ids: readonly string[],
  size: number,
) {
  const photos = () => usePhotoStore.getState().photos;
  const base = photos()[photoId];
  if (!base) return null;
  const frame = layerFrame(base);
  const { way, strength, many } = useShapeLiquify.getState();
  const made = new Map<string, Step>();
  let mine = base.steps;
  return {
    go(points: readonly XY[]) {
      usePhotoStore.getState().edit(photoId, (now) => {
        // Changed by another meanwhile: it isn't put back under them.
        if (now.steps !== mine) return null;
        const edit = liquifyPaths(
          { ...now, steps: base.steps, selection: base.selection },
          {
            points: points.map(({ x, y }) => ({
              x: x / frame.width,
              y: y / frame.height,
            })),
            size: (100 * size) / Math.min(frame.width, frame.height),
            ids,
            made,
            tool: way,
            intensity: strength,
            complexity: many,
          },
          frame,
        );
        return edit && { ...edit, live: true, key: 'liquify-shapes' };
      });
      mine = photos()[photoId]?.steps ?? mine;
    },
    /** What was picked together stays so, by the paths they are now. */
    end() {
      const { ids: picked, pick } = usePicked.getState();
      if (picked.length < 2) return;
      const now = new Set(photos()[photoId]?.steps.map(({ id }) => id));
      pick(
        photoId,
        picked.map((id) => (now.has(id) ? id : (made.get(id)?.id ?? id))),
      );
    },
  };
}
