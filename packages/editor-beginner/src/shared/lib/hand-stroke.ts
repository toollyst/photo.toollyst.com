import type { Size, Stroke } from '@photo/engine';

import type { XY } from './drag-on-stage';

/** How a brush paints, %. */
export type Brushing = { soft: number; cover: number; flow: number };

/** To where a pixel of the largest photo is told in a hundredth. */
const share = (value: number) => Math.round(value * 1e7) / 1e7;

/** A hand's way over the photo, in its pixels, how hard a pen pressed on it, and which way that leaned. */
export type Way = {
  points: XY[];
  pressed: number[] | null;
  leans?: XY[] | null;
};

/** What of a pen's pressure a brush takes. */
export type Pen = { size: boolean; cover: boolean };

/** The way as a stroke, `px` wide. */
export function strokeOf(
  { points, pressed }: Way,
  px: number,
  frame: Size,
  { soft, cover, flow }: Brushing,
  pen: Pen = { size: true, cover: false },
): Stroke {
  const pressure = pressed && (pen.size || pen.cover) ? pressed : null;
  const dabs = flow < 100 || (!!pressure && pen.cover);
  return {
    erase: false,
    size: (100 * px) / Math.min(frame.width, frame.height),
    points: points.flatMap(({ x, y }) => [
      share(x / frame.width),
      share(y / frame.height),
    ]),
    ...(soft ? { soft } : {}),
    ...(cover < 100 ? { cover } : {}),
    ...(pressure ? { pressure: [...pressure] } : {}),
    ...(dabs
      ? {
          brush: {
            ...(flow < 100 ? { flow } : {}),
            ...(pressure && pen.size ? { pressureSize: true } : {}),
            ...(pressure && pen.cover ? { pressureOpacity: true } : {}),
          },
        }
      : {}),
  };
}

/** Goes on through `next`, the places nearer than `gap` pixels to the last left out; whether any was added. */
export function goOn(
  way: Way,
  next: readonly XY[],
  pressed: readonly number[] | null,
  gap: number,
  leans?: readonly XY[] | null,
): boolean {
  let added = false;
  next.forEach((point, i) => {
    const last = way.points.at(-1);
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < gap) return;
    way.points.push(point);
    way.pressed?.push(pressed?.[i] ?? 1);
    way.leans?.push(leans?.[i] ?? { x: 0, y: 0 });
    added = true;
  });
  return added;
}
