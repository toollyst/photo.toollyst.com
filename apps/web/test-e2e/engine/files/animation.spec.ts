import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  type Exported,
  exported,
  newCanvas,
  start,
} from '../agent';

/*
 * Photoshop's frame animation as an agent makes it: frames that hide and
 * move a layer, tweened between, saved as an animated GIF and an animated
 * PNG that the browser plays back frame by frame.
 */

const NONE = {
  index: null,
  to: null,
  count: null,
  frame: null,
  settings: null,
  perspective: null,
};

const animate = (page: Page, args: Record<string, unknown>) =>
  call(page, 'animation', { photoId: null, ...NONE, ...args });

/** Each frame of an animated file as the browser decodes it: its color at `points` and its delay. */
async function framesOf(
  page: Page,
  file: Exported,
  points: [number, number][],
) {
  return page.evaluate(
    async ({ data, type, points }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const decoder = new ImageDecoder({ data: bytes, type });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
      const frames = [];
      for (let i = 0; i < count; i++) {
        const { image } = await decoder.decode({ frameIndex: i });
        const canvas = new OffscreenCanvas(
          image.displayWidth,
          image.displayHeight,
        );
        const context = canvas.getContext(
          '2d',
        ) as OffscreenCanvasRenderingContext2D;
        context.drawImage(image, 0, 0);
        frames.push({
          delay: Math.round((image.duration ?? 0) / 1000),
          colors: points.map(([x, y]) =>
            Array.from(
              context
                .getImageData(
                  Math.floor(x * canvas.width),
                  Math.floor(y * canvas.height),
                  1,
                  1,
                )
                .data.slice(0, 3),
            ),
          ),
        });
        image.close();
      }
      return frames;
    },
    { data: file.bytes.toString('base64'), type: file.mimeType, points },
  );
}

const red = ([r, g, b]: number[]) => r > 200 && g < 60 && b < 60;
const white = ([r, g, b]: number[]) => r > 220 && g > 220 && b > 220;

test('frames hide and move a layer, tweened, saved as a GIF and a PNG that play', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const square = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0.25, 0.25, 0.5),
  });
  const layer = square.layerId as string;
  const started = await animate(page, {
    action: 'add',
    frame: { delay: 200, changes: null, clear: null },
  });
  expect((started.frames as unknown[]).length).toBe(2);
  // The second frame: the square at the far right.
  await animate(page, {
    action: 'set',
    index: 1,
    frame: {
      delay: null,
      changes: [{ id: layer, hidden: null, dx: 0.75, dy: null, opacity: null }],
      clear: null,
    },
  });
  const tweened = await animate(page, {
    action: 'tween',
    index: 0,
    to: 1,
    count: 2,
  });
  expect((tweened.frames as unknown[]).length).toBe(4);

  const left: [number, number] = [0.1, 0.5];
  const right: [number, number] = [0.9, 0.5];
  const middle: [number, number] = [0.45, 0.5];
  // Export saves the animation, as a GIF unless set otherwise.
  const gif = await exported(page);
  expect(gif.mimeType).toBe('image/gif');
  const played = await framesOf(page, gif, [left, middle, right]);
  expect(played).toHaveLength(4);
  expect(played[0].delay).toBe(200);
  expect(red(played[0].colors[0])).toBe(true);
  expect(white(played[0].colors[2])).toBe(true);
  // A third along (a quarter of the width moved): it covers the middle.
  expect(red(played[1].colors[1])).toBe(true);
  expect(white(played[1].colors[0])).toBe(true);
  expect(red(played[3].colors[2])).toBe(true);
  expect(white(played[3].colors[0])).toBe(true);

  // Hidden in the last frame; saved as an animated PNG, played once.
  await animate(page, {
    action: 'set',
    index: 3,
    frame: {
      delay: null,
      changes: [{ id: layer, hidden: true, dx: null, dy: null, opacity: null }],
      clear: null,
    },
  });
  await animate(page, {
    action: 'settings',
    settings: { loop: 1, format: 'apng', dither: null },
  });
  const png = await exported(page);
  expect(png.mimeType).toBe('image/png');
  expect(png.bytes.includes(Buffer.from('acTL'))).toBe(true);
  const again = await framesOf(page, png, [right]);
  expect(again).toHaveLength(4);
  expect(white(again[3].colors[0])).toBe(true);
  // Asked for, the GIF still comes.
  expect((await exported(page, { format: 'gif' })).mimeType).toBe('image/gif');
});
