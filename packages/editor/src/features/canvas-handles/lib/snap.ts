import {
  type Placement,
  type Size,
  type SnapScene,
  snapRect,
} from '@photo/engine';

import type { SnapMarksState } from '../ui/snap-marks';

/** Screen pixels within which a moved box snaps to a guide, an edge or a middle. */
export const SNAP = 6;

/**
 * A box moved on a picture `image` big, landed on what `scene` holds
 * (both in its pixels); `scale` is screen pixels a picture pixel. A turned
 * or slanted box lands by its middle only.
 */
export function snapPlacement(
  placement: Placement,
  scene: SnapScene,
  image: Size,
  scale: number,
): { placement: Placement; marks: SnapMarksState } {
  const upright =
    placement.rotation % 360 === 0 && !placement.skewX && !placement.skewY;
  const snapped = snapRect(
    {
      x: placement.x * image.width,
      y: placement.y * image.height,
      width: placement.width * image.width,
      height: placement.height * image.height,
    },
    scene,
    SNAP / scale,
    { edges: upright },
  );
  return {
    placement: {
      ...placement,
      x: placement.x + snapped.dx / image.width,
      y: placement.y + snapped.dy / image.height,
    },
    marks: { lines: snapped.lines, gaps: snapped.gaps, frame: image },
  };
}
