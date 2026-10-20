/*
 * Photoshop's Image › Trim: the box left when the edges that are all clear,
 * or all the color of a corner, are cut away. Pure: RGBA bytes in, a box
 * out.
 */

export type TrimBy = 'clear' | 'top-left' | 'bottom-right';

export type TrimSides = {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
};

export type TrimBox = { x: number; y: number; width: number; height: number };

/**
 * What is left of a picture (`data`, RGBA, `width` × `height`) when the
 * sides asked are trimmed: of pixels fully clear, or of the top left or
 * bottom right pixel's color. Null when nothing would be left (a picture
 * all of that color) or nothing is cut.
 */
export function trimBox(
  data: ArrayLike<number>,
  width: number,
  height: number,
  by: TrimBy,
  sides: TrimSides,
): TrimBox | null {
  const corner =
    by === 'clear' ? 0 : by === 'top-left' ? 0 : (width * height - 1) * 4;
  const r = data[corner];
  const g = data[corner + 1];
  const b = data[corner + 2];
  const a = data[corner + 3];
  const kept = (p: number) =>
    by === 'clear'
      ? data[p + 3] !== 0
      : data[p] !== r ||
        data[p + 1] !== g ||
        data[p + 2] !== b ||
        data[p + 3] !== a;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (!kept(row + x * 4)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  const x = sides.left ? left : 0;
  const y = sides.top ? top : 0;
  const box = {
    x,
    y,
    width: (sides.right ? right + 1 : width) - x,
    height: (sides.bottom ? bottom + 1 : height) - y,
  };
  return box.width === width && box.height === height ? null : box;
}
