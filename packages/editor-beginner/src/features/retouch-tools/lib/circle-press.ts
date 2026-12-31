import { useScreenRatio, useStageView } from '@photo/editor';
import type { Circle, Size } from '@photo/engine';
import { type PointerEvent as ReactPointerEvent, useState } from 'react';

import { dragOnStage, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { overOf } from '../../../shared/ui/stage/photo-surface';

/** A press is a circle once it goes this far, in CSS px. */
const SLOP = 4;

/**
 * Presses on the photo that are a place, or a circle a hand draws round one
 * (`r`, in the picture's pixels), and where a mark on it is drawn.
 */
export function useCirclePress(
  photoId: string,
  frame: Size,
  pressed: (at: XY, r?: number) => void,
) {
  const zoom = useStageView((s) => s.zooms[photoId]) ?? 0;
  const scale = zoom / useScreenRatio();
  const least = useFinger() ? 44 : 22;
  const [drawn, setDrawn] = useState<Circle | null>(null);
  const press = (at: XY, r?: number) => {
    const { x, y } = at;
    if (x < 0 || y < 0 || x > frame.width || y > frame.height) return;
    pressed(at, r);
  };
  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const { at, px } = overOf(event.currentTarget, frame, event);
    let r = 0;
    dragOnStage(event, {
      photoId,
      frame,
      slop: SLOP,
      move: (now) => {
        r = now.dragged ? Math.hypot(now.at.x - at.x, now.at.y - at.y) : 0;
        setDrawn(r ? { ...at, r } : null);
      },
      end: (done) => {
        setDrawn(null);
        // What it does is no part of the drag, whose edits are an undo of their own.
        if (done)
          queueMicrotask(() => press(at, r >= SLOP * px ? r : undefined));
      },
    });
  };
  return {
    onPress,
    onEnter: (at: XY) => press(at),
    /** The circle being drawn. */
    drawn,
    /** The least a mark takes a press on, in CSS px. */
    least,
    /** Across, in CSS px. */
    across: ({ r }: Pick<Circle, 'r'>) => 2 * r * scale,
    placeOf: ({ x, y }: XY, size: number) => ({
      left: `${(x / frame.width) * 100}%`,
      top: `${(y / frame.height) * 100}%`,
      width: size,
      height: size,
    }),
  };
}
