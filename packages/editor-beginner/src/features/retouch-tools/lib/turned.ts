import type { CloneTransform } from '@photo/engine';

/** Copied, or put down, as it is. */
export const STRAIGHT: CloneTransform = { width: 100, height: 100, angle: 0 };

export const isStraight = ({ width, height, angle }: CloneTransform) =>
  width === 100 && height === 100 && angle === 0;

const fine = (value: number) => Math.round(value * 100) / 100;

/** An angle as −180–180. */
export const around = (turn: number) =>
  fine(((((turn + 180) % 360) + 360) % 360) - 180);

/** Mirrored as it shows, whatever its turn. */
export const mirrored = (
  { width, height, angle }: CloneTransform,
  across: boolean,
): CloneTransform => ({
  width: across ? -width : width,
  height: across ? height : -height,
  angle: around(-angle),
});

/** Sizes go from here to there, %. */
export const SIZES = { least: 1, most: 1000 } as const;

/** `size` % of what it was, as wide for its height as it is. */
export function sizedTo(value: CloneTransform, size: number): CloneTransform {
  const by = size / Math.abs(value.width);
  const within = (side: number) =>
    Math.sign(side) *
    Math.min(SIZES.most, Math.max(SIZES.least, fine(Math.abs(side * by))));
  return {
    ...value,
    width: within(value.width),
    height: within(value.height),
  };
}
