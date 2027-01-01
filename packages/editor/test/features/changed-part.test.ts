import { expect, test } from 'vitest';

import {
  changedPart,
  type SmallPicture,
} from '../../src/features/work-video/lib/changed-part';

const picture = (
  width: number,
  height: number,
  dark: (x: number, y: number) => boolean = () => false,
): SmallPicture => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set(
        dark(x, y) ? [0, 0, 0, 255] : [255, 255, 255, 255],
        (y * width + x) * 4,
      );
    }
  }
  return { width, height, data };
};

test('the box round what is another color, and none for the same or for another size', () => {
  const plain = picture(20, 10);
  const spot = picture(20, 10, (x, y) => x >= 5 && x < 10 && y === 4);
  expect(changedPart(plain, spot)).toEqual({
    x: 0.25,
    y: 0.4,
    width: 0.25,
    height: 0.1,
  });
  expect(changedPart(plain, plain)).toBeNull();
  expect(changedPart(plain, picture(10, 10))).toBeNull();
});
