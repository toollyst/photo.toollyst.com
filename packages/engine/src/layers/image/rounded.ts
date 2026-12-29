import type { Size } from '../../core/types';

/** A box about its middle with corners `radius` % of its shorter side, as `roundRect` takes it. */
export const roundedBox = (
  { width, height }: Size,
  radius: number,
): [x: number, y: number, w: number, h: number, radius: number] => [
  -width / 2,
  -height / 2,
  width,
  height,
  (Math.min(width, height) * radius) / 100,
];
