import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { onScreen, type XY } from '../area-draw';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { at100 } from '../refined';
import { bentDrawn, takeReshape } from '../reshape';
import { setLine } from '../retouch';
import { moves } from './moves';

/*
 * How closely the photo goes with the hand that moves it, on 24 MP
 * (docs/build/items/S-31.md): the window's own work for each move, how long
 * from a move until the stage has the picture of it, and from letting go
 * until the photo is drawn so. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/reshape --project=bench
 */

test.beforeEach(() => test.setTimeout(400_000));

const SIZE: XY = [6000, 4000];

const idle = (page: Page) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });

async function open24(page: Page) {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page);
  // As a photo is most often worked on: drawn, with a correction over it.
  await addLayer(page, 'layer:adjust', { exposure: 0.2 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await idle(page);
  await settle(page);
}

/** Notes when each move is seen: from the pointer's own time until its picture, or a later one, is laid. */
async function watchBehind(page: Page) {
  await page.evaluate(() => {
    const behind: number[] = [];
    Object.assign(window, { __behind: behind });
    let moved = 0;
    const asked = new Map<number, number>();
    window.addEventListener(
      'pointermove',
      ({ timeStamp }) => {
        moved = timeStamp;
      },
      { capture: true },
    );
    new MutationObserver((all) => {
      for (const { target, attributeName } of all) {
        const { bentAsked, bentOver } = (target as HTMLElement).dataset;
        if (attributeName === 'data-bent-asked') {
          asked.set(Number(bentAsked), moved);
          continue;
        }
        for (const [id, at] of asked) {
          if (id > Number(bentOver)) continue;
          asked.delete(id);
          if (at) behind.push(performance.now() - at);
        }
      }
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-bent-asked', 'data-bent-over'],
    });
  });
  return async () => {
    const all = await page.evaluate(() =>
      (window as unknown as { __behind: number[] }).__behind.splice(0),
    );
    const sorted = [...all].sort((a, b) => a - b);
    const at = (share: number) =>
      sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ??
      Number.NaN;
    return { half: at(0.5), most: at(0.95), count: all.length };
  };
}

async function measured(
  page: Page,
  name: string,
  from: XY,
  by: (i: number) => XY,
) {
  const behind = await watchBehind(page);
  const work = await moves(page, from, by);
  const seen = await behind();
  await page.waitForTimeout(400);
  // Told in the page: a test asks once in a while.
  await page.evaluate(() => {
    const drawn = new Promise<{ seen: number; whole: number }>((done) => {
      window.addEventListener(
        'pointerup',
        () => {
          const from = performance.now();
          let seen = 0;
          const look = () => {
            const over = document.querySelector('canvas[data-bent-over]');
            const now = performance.now() - from;
            if (
              !seen &&
              (!over || getComputedStyle(over).visibility === 'hidden')
            ) {
              seen = now;
            }
            const busy = document.querySelector('[aria-busy="true"]');
            if (seen && !busy) done({ seen, whole: now });
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        },
        { once: true, capture: true },
      );
    });
    Object.assign(window, { __drawn: drawn });
  });
  await page.mouse.up();
  const { seen: first, whole } = await page.evaluate(
    () =>
      (
        window as unknown as {
          __drawn: Promise<{ seen: number; whole: number }>;
        }
      ).__drawn,
  );
  console.log(
    `S-31 ${name}: a move's work half ${work.half.toFixed(1)}, 95% ${work.most.toFixed(1)}, most ${work.worst.toFixed(1)} ms; behind the hand half ${seen.half.toFixed(0)}, 95% ${seen.most.toFixed(0)} ms (${seen.count}); the photo itself seen ${first.toFixed(0)} ms after, in full ${whole.toFixed(0)}`,
  );
  return { work, seen, whole };
}

const round =
  (r: number) =>
  (i: number): XY => [r * (1 - Math.cos(i / 8)) + i * 0.5, r * Math.sin(i / 8)];

for (const zoomed of [false, true]) {
  test(`pushes 100 to 800 px wide on the screen, 24 MP, ${zoomed ? '100 %' : 'as it fits'}`, async ({
    page,
  }) => {
    await open24(page);
    if (zoomed) await at100(page);
    await takeReshape(page);
    const photo = await ui(page)
      .editor.locator('[data-photo-shown]')
      .boundingBox();
    if (!photo) throw new Error('no photo');
    const scale = SIZE[0] / photo.width;
    const at = await onScreen(page, SIZE, [3000, 2000]);
    for (const wide of [100, 300, 800]) {
      await setLine(
        page,
        'Brush size',
        Math.min(5000, Math.round(wide * scale)),
      );
      await measured(
        page,
        `push ${wide} px, ${zoomed ? '100%' : 'fit'}`,
        at,
        round(40),
      );
      await page.waitForTimeout(500);
    }
  });
}

test('pins and planes on 24 MP', async ({ page }) => {
  await open24(page);
  await takeReshape(page, 'pins');
  for (const [x, y] of [
    [1000, 1000],
    [5000, 1000],
    [1000, 3000],
    [5000, 3000],
    [3000, 2000],
  ] as const) {
    await page.mouse.click(...(await onScreen(page, SIZE, [x, y])));
    await page.waitForTimeout(150);
  }
  await bentDrawn(page);
  await measured(
    page,
    'a pin of five',
    await onScreen(page, SIZE, [3000, 2000]),
    (i) => [i, 25 * Math.sin(i / 10)],
  );
  await ui(page).column.locator('[data-reshape-undo]').click();
  await bentDrawn(page);

  await takeReshape(page, 'planes');
  const drag = async (from: XY, to: XY) => {
    await page.mouse.move(...(await onScreen(page, SIZE, from)));
    await page.mouse.down();
    await page.mouse.move(...(await onScreen(page, SIZE, to)), { steps: 8 });
    await page.mouse.up();
    await bentDrawn(page);
  };
  await drag([700, 700], [3000, 3400]);
  await drag([3100, 900], [5400, 3300]);
  await ui(page).column.locator('[data-planes-phase="move"]').click();
  await measured(
    page,
    'the corner of two planes',
    await onScreen(page, SIZE, [3000, 700]),
    (i) => [-i * 0.7, 20 * Math.sin(i / 10)],
  );
});

test('a point of a warp on a picture laid on 24 MP', async ({ page }) => {
  await open24(page);
  const { photos } = (await call(page, 'list_photos')) as {
    photos: { photoId: string }[];
  };
  await call(page, 'open_image', {
    name: 'logo.png',
    mimeType: 'image/png',
    data: await page.evaluate(async () => {
      const canvas = new OffscreenCanvas(1600, 1200);
      const context = canvas.getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      for (let i = 0; i < 64; i++) {
        context.fillStyle = `hsl(${i * 40} 70% 50%)`;
        context.fillRect((i % 8) * 200, (i >> 3) * 150, 190, 140);
      }
      const bytes = new Uint8Array(
        await (await canvas.convertToBlob()).arrayBuffer(),
      );
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    }),
    photoId: null,
  });
  const all = (await call(page, 'list_photos')) as {
    photos: { photoId: string }[];
  };
  const other = all.photos.find(
    ({ photoId }) => photoId !== photos[0].photoId,
  )?.photoId;
  await call(page, 'show', { what: 'photo', photoId: photos[0].photoId });
  const { stepId } = await addLayer(page, 'layer:image', {
    photos: [other],
    placement: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
  });
  await call(page, 'select', { photoId: null, id: stepId, same: null });
  await idle(page);
  await ui(page).column.locator('[data-bend="warp"]').click();
  await ui(page).column.locator('[data-warp-style="flag"]').click();
  await idle(page);
  const point = await page.locator('[data-warp-point="12"]').boundingBox();
  if (!point) throw new Error('no point');
  // When the picture changes: a small copy of it, each frame.
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { __seen: seen, __moved: [] });
    const reading = new OffscreenCanvas(48, 48).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    let last = '';
    const look = () => {
      const [stage] = [
        ...document.querySelectorAll<HTMLCanvasElement>('[data-stage] canvas'),
      ].sort((a, b) => b.width * b.height - a.width * a.height);
      if (stage) reading.drawImage(stage, 0, 0, 48, 48);
      const now = reading.getImageData(0, 0, 48, 48).data.join();
      if (now !== last) seen.push(performance.now());
      last = now;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const start = await page.evaluate(() => performance.now());
  const work = await moves(
    page,
    [point.x + point.width / 2, point.y + point.height / 2],
    (i) => [i * 0.8, 20 * Math.sin(i / 10)],
  );
  const stopped = await page.evaluate(() => performance.now());
  await page.mouse.up();
  await idle(page);
  const seen = (
    await page.evaluate(
      () => (window as unknown as { __seen: number[] }).__seen,
    )
  ).filter((at) => at > start);
  const during = seen.filter((at) => at < stopped);
  const gaps = during.slice(1).map((at, i) => at - during[i]);
  gaps.sort((a, b) => a - b);
  console.log(
    `S-31 a warp's point: a move's work half ${work.half.toFixed(1)}, 95% ${work.most.toFixed(1)}, most ${work.worst.toFixed(1)} ms; ${during.length} pictures in ${Math.round(stopped - start)} ms, a new one every ${Math.round(gaps[gaps.length >> 1] ?? 0)} ms`,
  );
});
