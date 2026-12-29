import type { Size } from '@photo/engine';
import { create } from 'zustand';

import type { Ink } from './ink';
import { usePaint } from './paint';

type PathLook = {
  /** What a line drawn becomes: a line in the color, or, closed, a shape filled with it. */
  look: 'line' | 'fill';
  /** How thick a line is, % of the photo's shorter side. */
  width: number;
};

/** What a path drawn by hand looks like, the same of every tool that draws one, for this visit; its color is the brush's. */
export const usePathLook = create<PathLook>(() => ({
  look: 'line',
  width: 0.6,
}));

export const setPathLook = (change: Partial<PathLook>) =>
  usePathLook.setState(change);

/** The width a line can have. */
export const LINE_WIDTH = { min: 0.05, max: 10 };

/** The look as the layer's values, of a line that is closed or not. */
export function pathLook(closed: boolean) {
  const { look, width } = usePathLook.getState();
  const { color } = usePaint.getState();
  return look === 'fill' && closed
    ? { fill: color }
    : { fill: 'transparent', stroke: color, strokeWidth: width };
}

/** A line as the look has it, over the photo. */
export function inked(
  { d, closed, frame }: { d: string; closed: boolean; frame: Size },
  { look, width }: PathLook = usePathLook.getState(),
  { color }: { color: string } = usePaint.getState(),
): Ink {
  return look === 'fill' && closed
    ? { d, fill: color }
    : {
        d,
        stroke: color,
        width: (width / 100) * Math.min(frame.width, frame.height),
      };
}
