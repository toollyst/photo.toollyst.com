import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

/*
 * RT-184: a script crops a 24 MP photo and reveals all at once, before the
 * worker has drawn the crop. The canvas the tools write pixels on is the
 * one the document says, at full size; a step only drawing sizes (a Trim)
 * is waited for before a tool reads the photo.
 */

const large = () => {
  const window = createMemoryWindow();
  window.canvases.set('beach.jpg', {
    width: 6000,
    height: 4000,
    color: '#808080',
  });
  return window;
};

const REVEAL = {
  photoId: null,
  width: null,
  height: null,
  anchor: null,
  color: null,
  fill: null,
  reveal: true,
};

describe('the canvas a tool writes pixels on', () => {
  test('a crop and Reveal All in one script: the cropped canvas at full size', async () => {
    const { run } = await connectAgent(large(), 'auto');
    const { result, text } = await run(`
      await photo.addLayer({ photoId: null, layerId: null, toolId: 'layer:crop',
        values: { area: { x: 0, y: 0, width: 0.5, height: 0.75 } } });
      await photo.addLayer({ photoId: null, layerId: null, toolId: 'layer:shape',
        values: { shape: 'rect',
          placement: { x: 0.5, y: 0.5, width: 0.6, height: 0.6, rotation: 0 } } });
      return (await photo.canvasSize(${JSON.stringify(REVEAL)})).canvas;
    `);
    expect(result.isError, text).toBeFalsy();
    // Cropped to 3000 × 3000, and the shape reaches 10% past it.
    expect(JSON.parse(text).value).toEqual({ width: 3300, height: 3300 });
  });

  test('a tool on a photo waits until its canvas is settled, then reads it', async () => {
    const window = large();
    const asked: string[] = [];
    let settle = () => {};
    const settled = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const waiting: MemoryWindow = Object.assign(Object.create(window), {
      async frameSettled(photoId: string) {
        asked.push(photoId);
        await settled;
      },
    });
    const { call } = await connectAgent(waiting, 'auto');
    let done = false;
    const revealed = call('canvas_size', REVEAL).then((answer) => {
      done = true;
      return answer;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    // The photo being edited (photoId null) is the one waited for.
    expect(asked).toEqual(['beach.jpg']);
    expect(done).toBe(false);
    settle();
    await revealed;
    expect(done).toBe(true);
  });
});
