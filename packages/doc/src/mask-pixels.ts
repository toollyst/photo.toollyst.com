import type { AreaShape, Rect } from '@photo/engine';

/** All of a picture, 0–1: the bounds of a mask that tells none. */
export const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

const isWhole = ({ x, y, width, height }: Rect) =>
  x === 0 && y === 0 && width === 1 && height === 1;

/** A layer's pixel mask (its props) as an area's shape, with the box round it when it tells one. */
export const maskPixels = (
  props: Readonly<Record<string, unknown>>,
): Extract<AreaShape, { kind: 'pixels' }> => {
  const bounds = props.maskBounds as Rect | undefined;
  return {
    kind: 'pixels',
    asset: props.maskImage as string,
    ...(bounds && !isWhole(bounds) ? { bounds } : {}),
  };
};
