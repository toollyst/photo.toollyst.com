import { appendFileSync } from 'node:fs';

import { addLayer, box, call, newCanvas, start } from '../engine/agent';
import { callTool, expect, stubAgPsd, test } from '../fixtures';

/*
 * How long a 24 MP picture takes to come out as each deep file (E-06), in
 * the app's own way: the render worker, the GPU and the file workers. Not
 * a test: `scripts/bench-deep-export.sh` runs it on the build before and
 * the build after in turn and judges the pairs. A line a file goes to
 * DEEP_FILE: `{ build, pair, format, ms, bytes }`.
 */

const WIDTH = Number(process.env.DEEP_WIDTH ?? 6000);
const HEIGHT = Number(process.env.DEEP_HEIGHT ?? 4000);

const FILES = [
  ['PNG 16', 'image/png', 16],
  ['TIFF 16', 'image/tiff', 16],
  ['TIFF 32', 'image/tiff', 32],
  ['OpenEXR 16', 'image/x-exr', 16],
  ['OpenEXR 32', 'image/x-exr', 32],
] as const;

type Page = Parameters<typeof start>[0];

/**
 * The time from asking to the file being made. The agent's answer would
 * hold it as text, which takes longer than the file: when the window goes
 * to read the finished file for that, it is told the file is empty and the
 * time is kept.
 */
async function timed(page: Page, ask: () => Promise<unknown>) {
  const from = await page.evaluate(() => {
    Object.assign(window, { __made: null });
    return performance.now();
  });
  await ask();
  const made = await page.evaluate(
    () =>
      (window as unknown as { __made: { at: number; bytes: number } | null })
        .__made,
  );
  expect(made).not.toBeNull();
  return { ms: Math.round((made?.at ?? 0) - from), bytes: made?.bytes ?? 0 };
}

test('24 MP as each deep file', async ({ page }) => {
  test.skip(!process.env.DEEP_FILE, 'scripts/bench-deep-export.sh runs it');
  test.setTimeout(0);
  await stubAgPsd(page);
  await page.addInitScript(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = function () {
      // Slices and the engine's own files have no such type or are not read here whole.
      if (!/^image\/(png|tiff|x-exr|vnd\.adobe\.photoshop)$/.test(this.type)) {
        return read.call(this);
      }
      Object.assign(window, {
        __made: { at: performance.now(), bytes: this.size },
      });
      return Promise.resolve(new ArrayBuffer(0));
    };
  });
  await start(page);
  await newCanvas(page, WIDTH, HEIGHT, '#336699', 'deep');
  const shapes = [
    ['#102040', '#f0c080', box(0, 0, 1, 1)],
    ['#802010', '#20c0f0', box(0.02, 0.02, 0.9, 0.9)],
    ['#e0e020', '#4010a0', box(0.1, 0.1, 0.88, 0.88)],
    ['#ffffff', '#000000', box(0.2, 0.05, 0.7, 0.9)],
  ] as const;
  for (const [fill, fillEnd, placement] of shapes) {
    await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      fillStyle: 'gradient',
      fill,
      fillEnd,
      placement,
    });
  }
  const layer = await addLayer(page, 'layer:encode', {
    format: 'image/jpeg',
    quality: 50,
  });
  const ask = () =>
    callTool(page, 'export', {
      photoId: null,
      saveFor: 'original',
      format: null,
    });
  // Everything started and compiled first.
  const image = async (format: string, depth: number) => {
    await call(page, 'set_values', {
      photoId: null,
      stepId: layer.stepId,
      values: { format, depth },
      props: null,
    });
    await ask();
  };
  await timed(page, () => image('image/tiff', 16));
  const results: { format: string; ms: number; bytes: number }[] = [];
  for (const [format, type, depth] of FILES) {
    results.push({
      format,
      ...(await timed(page, () => image(type, depth))),
    });
    // The next is another file: the output just made is not it.
    await image('image/jpeg', 8);
  }
  results.push({
    format: 'PSD 16, 4 layers',
    ...(await timed(page, () =>
      callTool(page, 'export', {
        photoId: null,
        saveFor: 'original',
        format: 'psd',
        bits: 16,
      }),
    )),
  });
  for (const result of results) {
    const line = JSON.stringify({
      build: process.env.DEEP_BUILD ?? 'this',
      pair: Number(process.env.DEEP_PAIR ?? 1),
      ...result,
    });
    console.log(line);
    if (process.env.DEEP_FILE)
      appendFileSync(process.env.DEEP_FILE, `${line}\n`);
  }
});
