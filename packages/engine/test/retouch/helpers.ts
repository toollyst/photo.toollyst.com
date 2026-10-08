import type { Pixels } from '../../src/retouch/pixels';

/** A width × height picture colored by `color(x, y)`, opaque. */
export function picture(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number],
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set([...color(x, y), 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** 1 inside a box. */
export function boxHole(
  width: number,
  height: number,
  box: { x: number; y: number; width: number; height: number },
): Uint8Array {
  const hole = new Uint8Array(width * height);
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) hole[y * width + x] = 1;
  }
  return hole;
}

/** 1 inside a disc. */
export function discHole(
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
): Uint8Array {
  const hole = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2) hole[y * width + x] = 1;
    }
  }
  return hole;
}

export const channel = (pixels: Pixels, x: number, y: number, c = 0) =>
  pixels.data[(y * pixels.width + x) * 4 + c];
