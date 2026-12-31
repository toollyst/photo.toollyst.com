import type { Page } from '@playwright/test';
import { litPicture } from '../color/hdr-view';
import { expect, onSoftwareAdapter, openWithPicker, test } from '../fixtures';
import {
  addLayer,
  call,
  exported,
  openImage,
  photos,
  setValues,
  start,
} from './agent';
import { serveAvif } from './avif';
import { HDR_LIGHTS, hdrPhoto } from './files/hdr-photo';
import { gate, gpuTimeout } from './gpu-gates';
import { encoded } from './light';

/*
 * Light brighter than white on the way to the screen (E-09), on a real GPU:
 * the stage's canvas holds an HDR photo's values past white as the engine
 * has them, still, while a value is dragged and in the comparison, and a
 * drag of 24 MP keeps up with the screen. The browser says its screen can
 * show them; whether they shine is for eyes, on the person's own.
 */

test.use({
  launchOptions: {
    args: [
      '--enable-unsafe-webgpu',
      process.platform === 'darwin'
        ? '--use-angle=metal'
        : '--enable-unsafe-swiftshader',
      '--force-color-profile=scrgb-linear',
    ],
  },
});

/** The values on the stage's canvas at these shares of its width, read in floats. */
const valuesAt = (page: Page, shares: number[]) =>
  litPicture(page).evaluate((canvas: HTMLCanvasElement, shares) => {
    const copy = new OffscreenCanvas(canvas.width, canvas.height);
    const context = copy.getContext('2d', {
      colorType: 'float16',
    } as CanvasRenderingContext2DSettings) as OffscreenCanvasRenderingContext2D;
    context.drawImage(canvas, 0, 0);
    return shares.map((x) => {
      const { data } = context.getImageData(
        Math.floor(canvas.width * x),
        canvas.height >> 1,
        1,
        1,
        { pixelFormat: 'rgba-float16' } as ImageDataSettings,
      );
      return data[0];
    });
  }, shares);

test('the stage holds light past white as the engine has it, and follows an edit', async ({
  page,
}) => {
  await page.goto('/');
  test.skip(
    await onSoftwareAdapter(page),
    'The software adapter’s frames are read back in 8 bits.',
  );
  await openWithPicker(page, [await hdrPhoto(page)]);
  const middles = HDR_LIGHTS.map((_, k) => (k + 0.5) / HDR_LIGHTS.length);
  await expect(litPicture(page)).toBeVisible();
  const near = async (stops: number) => {
    await expect
      .poll(async () => {
        const got = await valuesAt(page, middles);
        return Math.max(
          ...HDR_LIGHTS.map((light, k) => {
            const want = encoded(light * 2 ** stops);
            return Math.abs(got[k] - want) / want;
          }),
        );
      })
      .toBeLessThan(0.02);
  };
  await near(0);
  const [{ photoId: id }] = await photos(page);
  const { stepId } = await addLayer(
    page,
    'layer:exposure',
    { exposure: 0 },
    null,
    id,
  );
  await setValues(page, stepId as string, { exposure: 1 }, null, id);
  // A stop brighter: eight times white, not cut.
  await near(1);
});

type Held = { peakTextureBytes: number; peakBufferBytes: number };
const megabytes = (held: Held) =>
  Math.round((held.peakTextureBytes + held.peakBufferBytes) / 2 ** 20);

type Times = Record<string, { median: number; max: number; bytes?: number }>;
/** Without each run's time. */
const short = (rows: Times) =>
  Object.fromEntries(
    Object.entries(rows).map(([name, { median, max, bytes }]) => [
      name,
      { median, max, bytes },
    ]),
  );

test('24 MP: a slider keeps up with the screen, its light past white shown', async ({
  page,
}) => {
  gpuTimeout(300_000);
  await start(page);
  test.skip(
    await onSoftwareAdapter(page),
    'The time is a GPU’s; the software adapter computes on the CPU.',
  );
  const times = await gate<{
    drag: Times;
    jpeg: Times;
    open: Times;
    memory: Held;
  }>(page, 'hdr-times', { width: 6000, height: 4000, runs: 5 });
  const { drag, jpeg, open, memory } = times;
  console.log(
    JSON.stringify({
      drag: short(drag),
      jpeg: short(jpeg),
      open: short(open),
      peakMB: megabytes(memory),
    }),
  );
  expect(drag.past.median).toBeLessThan(16);
});

test('24 MP: three RAWs merged, and the HDR JPEG and AVIF of them', async ({
  page,
}) => {
  gpuTimeout(300_000);
  await serveAvif(page);
  // LibRaw stood in for: light across from 1/64 of white to 4, some grain.
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/libraw-wasm@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `export default async function create() {
  return {
    LibRaw: class {
      open(bytes) { this.shot = JSON.parse(new TextDecoder().decode(bytes)); }
      imageData() {
        const { width, height, stops } = this.shot;
        const row = Float32Array.from({ length: width }, (_, x) =>
          65535 * 2 ** (stops - 6 + (8 * x) / (width - 1)));
        const data = new Uint16Array(width * height * 3);
        let seed = 1;
        for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++) {
          seed = (seed * 48271) % 2147483647;
          const light = row[x] * (0.99 + (seed & 1023) / 51200);
          data[i++] = Math.min(65535, light);
          data[i++] = Math.min(65535, light * 0.9);
          data[i++] = Math.min(65535, light * 0.8);
        }
        return { width, height, colors: 3, bits: 16, data };
      }
    },
  };
}`,
      }),
    );
  await start(page);
  test.skip(
    await onSoftwareAdapter(page),
    'The time is a GPU’s; the software adapter computes on the CPU.',
  );
  const ids: string[] = [];
  for (const stops of [0, 2, -2]) {
    ids.push(
      await openImage(page, {
        name: `shot ${stops}.arw`,
        mimeType: 'image/x-raw',
        buffer: Buffer.from(
          JSON.stringify({ width: 6000, height: 4000, stops }),
        ),
      }),
    );
  }
  const [photoId, ...others] = ids;
  const timed = async <T>(work: () => Promise<T>) => {
    const from = Date.now();
    const made = await work();
    return { ms: Date.now() - from, made };
  };
  await gate(page, 'gpu-held', true);
  const merge = await timed(async () => {
    await addLayer(
      page,
      'layer:stack',
      { photos: others, mode: 'light', align: false },
      null,
      photoId,
    );
    // Its full-size result, not the preview.
    await call(page, 'sample', {
      photoId,
      points: [{ x: 0.9, y: 0.5 }],
      size: 1,
      region: null,
      upTo: null,
    });
  });
  const peakMB = megabytes(await gate<Held>(page, 'gpu-held', false));
  // A slider over the merge, and the RAW's own under it.
  await addLayer(page, 'layer:exposure', { exposure: -1 }, null, photoId);
  // Its own run over first: under a drag it starts again and ends the drag's (`stale`).
  await exported(page, { photoId, saveFor: 'small' });
  const drag: Times = {};
  for (const kind of ['exposure', 'raw']) {
    drag[kind] = await gate(page, 'drag-times', { photoId, kind, runs: 20 });
  }
  const files: Record<string, { ms: number; bytes: number }> = {};
  for (const [name, format] of [
    ['jpeg', 'image/jpeg'],
    ['avif', 'image/avif'],
  ]) {
    const { stepId } = await addLayer(
      page,
      'layer:encode',
      { format, quality: 85, hdr: true },
      null,
      photoId,
    );
    const { ms, made } = await timed(() => exported(page, { photoId }));
    files[name] = { ms, bytes: made.bytes.length };
    await call(page, 'remove', { photoId, id: stepId });
  }
  console.log(
    JSON.stringify({
      merge: { ms: merge.ms, peakMB },
      drag: short(drag),
      ...files,
    }),
  );
  expect(drag.exposure.median).toBeLessThan(16);
});
