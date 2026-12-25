import { initializeCanvas, writePsdUint8Array } from 'ag-psd';

import type { TestFile } from '../fixtures';

/* A Photoshop file with layers, made here. */

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

const solid = (width: number, height: number, rgba: number[]) => ({
  width,
  height,
  data: new Uint8ClampedArray(
    Array.from({ length: width * height }, () => rgba).flat(),
  ),
});

/** A file with layers: blue all over, a red square in its upper left corner. */
export const layered = (name = 'layered.psd'): TestFile => ({
  name,
  mimeType: 'image/vnd.adobe.photoshop',
  buffer: Buffer.from(
    writePsdUint8Array({
      width: 200,
      height: 100,
      children: [
        {
          name: 'Back',
          left: 0,
          top: 0,
          right: 200,
          bottom: 100,
          imageData: solid(200, 100, [0, 0, 255, 255]),
        },
        {
          name: 'Red',
          left: 0,
          top: 0,
          right: 50,
          bottom: 50,
          imageData: solid(50, 50, [255, 0, 0, 255]),
        },
      ],
    }),
  ),
});
