import type { Brush, Size, Stroke } from '@photo/engine';
import { create } from 'zustand';

import type { Way } from '../../../shared/lib/hand-stroke';

export const BRUSH = 'brush';

type State = {
  /** How it paints: a brush's settings, in % of its size and of the photo. */
  brush: Brush;
  /** It takes paint away. */
  erase: boolean;
  /** How much of the hand's shaking is taken out, 0–100. */
  steady: number;
};

/** The brush in hand, the same on every photo, for this visit. */
export const useBrushInHand = create<State>(() => ({
  brush: { hardness: 80, spacing: 8, pressureSize: true, minSize: 5 },
  erase: false,
  steady: 10,
}));

export const changeBrush = (change: Partial<Brush>) =>
  useBrushInHand.setState(({ brush }) => ({ brush: { ...brush, ...change } }));

/** To where a pixel of the largest photo is told, as strokes are kept. */
const share = (value: number) => Math.round(value * 1e6) / 1e6;
const hundredth = (value: number) => Math.round(value * 1e4) / 1e4;

/** A hand's way as a stroke of the brush in hand, `px` wide. */
export function strokeOfWay(
  { points, pressed, leans }: Way,
  px: number,
  frame: Size,
  color: string,
  { brush, erase } = useBrushInHand.getState(),
): Stroke {
  return {
    erase,
    size: (100 * px) / Math.min(frame.width, frame.height),
    points: points.flatMap(({ x, y }) => [
      share(x / frame.width),
      share(y / frame.height),
    ]),
    color,
    ...(pressed ? { pressure: pressed.map(hundredth) } : {}),
    ...(leans && brush.tilt
      ? { tilt: leans.flatMap(({ x, y }) => [hundredth(x), hundredth(y)]) }
      : {}),
    brush,
  };
}
