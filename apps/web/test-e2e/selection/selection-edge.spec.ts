import type { Page } from '@playwright/test';

import { addLayer, call, exported, openImage, start } from '../engine/agent';
import { expect, photo, settle, test } from '../fixtures';
import {
  crossings,
  edgeOf,
  edgeThere,
  type Point,
  selectArea,
  shownSize,
  useSelection,
} from './selection';

/*
 * The line round what is selected on the stage (docs/build/items/S-20.md,
 * "경계"): where the mask is half in, as thick and as fast at any zoom,
 * whoever selected it, never gone for a frame, and never in the photo.
 */

const canvas = (
  page: Page,
  width: number,
  height: number,
  background = '#8899aa',
) =>
  call(page, 'new_canvas', {
    width,
    height,
    background,
    name: 'edge',
    pages: null,
    gap: null,
  });

const zoomNow = (page: Page) =>
  page
    .locator('[data-stage]')
    .first()
    .evaluate((stage) => Number((stage as HTMLElement).dataset.zoom));

/** Zooms about the middle until the photo shows at `zoom` or more. */
async function zoomTo(page: Page, zoom: number) {
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.press(`${mod}+0`);
  for (let i = 0; i < 40 && (await zoomNow(page)) < zoom; i++) {
    await page.keyboard.press(`${mod}+=`);
    await page.waitForTimeout(20);
  }
  await edgeThere(page);
  return zoomNow(page);
}

test('the line is on the mask’s edge, as thick and as fast from 25% to 3200%', async ({
  page,
}) => {
  await start(page);
  const [W, H] = [6000, 4000];
  await canvas(page, W, H);
  // Its near corner by the photo's middle, so it is on the screen at any zoom.
  const [x, y] = [3003, 2002];
  await selectArea(page, {
    kind: 'rect',
    xy: [x / W, y / H, 2000 / W, 1500 / H],
  });
  for (const zoom of [0.25, 1, 8, 32]) {
    const scale = await zoomTo(page, zoom);
    expect(scale).toBe(zoom);
    const { width, height } = await shownSize(page);
    // Near the corner, past the line's own thickness.
    const off = Math.max(4, 14 / scale);
    const [side, top] = await crossings(page, [
      [
        [(x - off) / W, (y + off) / H],
        [(x + off) / W, (y + off) / H],
      ],
      [
        [(x + off) / W, (y - off) / H],
        [(x + off) / W, (y + off) / H],
      ],
    ]);
    expect(side, `${zoom}`).toHaveLength(1);
    expect(top, `${zoom}`).toHaveLength(1);
    expect(Math.abs(side[0].at - (x / W) * width)).toBeLessThanOrEqual(1);
    expect(Math.abs(top[0].at - (y / H) * height)).toBeLessThanOrEqual(1);
    for (const { thick } of [...side, ...top]) {
      expect(Math.abs(thick - 2)).toBeLessThanOrEqual(0.25);
    }
    const { dash, speed } = await march(page);
    expect(dash).toBe(6);
    expect(Math.abs(speed - 20)).toBeLessThanOrEqual(2);
  }
});

/** The dashes along the line's first level row: how long each is, and how many CSS px a second they move. */
const march = (page: Page) =>
  edgeOf(page).evaluate(async (box) => {
    const row = () => {
      const shown = [...box.querySelectorAll('canvas')].find(
        (canvas) => canvas.style.opacity === '1',
      );
      if (!shown) throw new Error('No line.');
      const context = new OffscreenCanvas(shown.width, shown.height).getContext(
        '2d',
      );
      if (!context) throw new Error('no canvas');
      context.drawImage(shown, 0, 0);
      const { data, width, height } = context.getImageData(
        0,
        0,
        shown.width,
        shown.height,
      );
      // The longest run of the line in one row.
      let best: { at: number; count: number } = { at: 0, count: 0 };
      for (let y = 0; y < height; y++) {
        let count = 0;
        for (let x = 0; x < width; x++) {
          count = data[(y * width + x) * 4 + 3] ? count + 1 : 0;
          if (count > best.count)
            best = { at: y * width + x - count + 1, count };
        }
      }
      return Array.from(
        { length: best.count },
        (_, i) => data[(best.at + i) * 4] > 128,
      );
    };
    /** Where the first light dash that begins in the row begins. */
    const phase = (lit: boolean[]) =>
      lit.findIndex((on, i) => i > 0 && on && !lit[i - 1]);
    const first = row();
    const from = phase(first);
    const dash = first.slice(from).indexOf(false);
    const start = performance.now();
    let last = from;
    let moved = 0;
    while (performance.now() - start < 1500) {
      await new Promise((resolve) => setTimeout(resolve, 60));
      const now = phase(row());
      // They run to the left, twelve to a turn.
      moved += (last - now + 24) % 12;
      last = now;
    }
    return { dash, speed: (moved * 1000) / (performance.now() - start) };
  });

test('a line one pixel high shows on a large photo fitted, and all of it at the photo’s edge', async ({
  page,
}) => {
  await start(page);
  await canvas(page, 6000, 4000);
  await selectArea(page, {
    kind: 'rect',
    xy: [0.2, 2001 / 4000, 0.6, 1 / 4000],
  });
  await edgeThere(page);
  const { width, height } = await shownSize(page);
  const down = Array.from({ length: 9 }, (_, i): [Point, Point] => [
    [0.25 + i * 0.06, 0.4],
    [0.25 + i * 0.06, 0.6],
  ]);
  for (const found of await crossings(page, down)) {
    expect(found).toHaveLength(1);
    expect(
      Math.abs(found[0].at - (2001.5 / 4000) * height),
    ).toBeLessThanOrEqual(1);
  }
  await selectArea(page, { kind: 'all' });
  await edgeThere(page);
  const [across] = await crossings(page, [
    [
      [-0.01, 0.5],
      [1.01, 0.5],
    ],
  ]);
  expect(across.map(({ at }) => Math.round(at))).toEqual([
    0,
    Math.round(width),
  ]);
});

/** Where the finished picture turns from one color to another along a walk, in 0–1 of it: between the middles of its rows as it is in the two. */
async function turnsIn(page: Page, walk: [Point, Point]) {
  const file = await exported(page);
  return page.evaluate(
    async ({ data, type, walk: [from, to] }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      const across = from[1] === to[1];
      const size = across ? width : height;
      const place =
        (across ? from[1] : from[0]) * (across ? height : width) - 0.5;
      const axis = across ? 0 : 1;
      const turnsOn = (line: number) => {
        const red = (at: number) =>
          pixels[(across ? line * width + at : at * width + line) * 4] > 128;
        const found: number[] = [];
        for (
          let at = Math.floor(from[axis] * size) + 1;
          at < Math.floor(to[axis] * size);
          at++
        ) {
          if (red(at) !== red(at - 1)) found.push(at / size);
        }
        return found;
      };
      const row = Math.floor(place);
      const next = turnsOn(row + 1);
      return turnsOn(row).map((at, i) => at + (next[i] - at) * (place - row));
    },
    { data: file.base64, type: file.mimeType, walk },
  );
}

test('on a photo turned, leveled and cropped, and round a turned layer, it is where the picture is', async ({
  page,
}) => {
  await start(page);
  await canvas(page, 1500, 1000, '#0000ff');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0.35, y: 0.3, width: 0.3, height: 0.3, rotation: 27 },
  });
  const walks: [Point, Point][] = [
    [
      [0.02, 0.45],
      [0.98, 0.45],
    ],
    [
      [0.5, 0.02],
      [0.5, 0.98],
    ],
  ];
  const checks = async () => {
    await selectArea(page, { kind: 'layer', layerId: stepId });
    await edgeThere(page);
    const { width, height } = await shownSize(page);
    const lines = await crossings(page, walks);
    for (const [i, [from, to]] of walks.entries()) {
      expect(lines[i]).toHaveLength(2);
      // Along the very row the line was looked for in: its sides are slanted.
      const [{ beside }] = lines[i];
      const should = (
        await turnsIn(page, [
          i ? [beside, from[1]] : [from[0], beside],
          i ? [beside, to[1]] : [to[0], beside],
        ])
      ).map((at) => at * (i ? height : width));
      expect(should).toHaveLength(2);
      for (const [k, at] of should.entries()) {
        expect(Math.abs(lines[i][k].at - at)).toBeLessThanOrEqual(1);
      }
    }
  };
  await checks();
  await addLayer(page, 'layer:transform', { rotate: 90, angle: 4 });
  await addLayer(page, 'layer:crop', {
    aspect: 'free',
    area: { x: 0.05, y: 0.1, width: 0.85, height: 0.7 },
  });
  // The crop put down: its frame no longer stands over the uncropped photo.
  await call(page, 'select', { photoId: null, id: 'source' });
  await checks();
});

test('it is there on two artboards as on one picture, light or dark, on white and on black', async ({
  page,
}) => {
  for (const [scheme, background] of [
    ['light', '#ffffff'],
    ['dark', '#000000'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await start(page);
    await call(page, 'new_canvas', {
      width: 600,
      height: 800,
      background,
      name: scheme,
      pages: 2,
      gap: 40,
    });
    await selectArea(page, { kind: 'ellipse', xy: [0.1, 0.2, 0.8, 0.5] });
    await edgeThere(page);
    const { width } = await shownSize(page);
    const [across] = await crossings(page, [
      [
        [0, 0.45],
        [1, 0.45],
      ],
    ]);
    expect(across).toHaveLength(2);
    expect(Math.abs(across[0].at - 0.1 * width)).toBeLessThanOrEqual(1);
    expect(Math.abs(across[1].at - 0.9 * width)).toBeLessThanOrEqual(1);
    // Both black and white in it: seen on either.
    const shades = await edgeOf(page).evaluate((box) => {
      const shown = [...box.querySelectorAll('canvas')].find(
        (each) => each.style.opacity === '1',
      );
      if (!shown) return [];
      const context = new OffscreenCanvas(shown.width, shown.height).getContext(
        '2d',
      );
      if (!context) return [];
      context.drawImage(shown, 0, 0);
      const { data } = context.getImageData(0, 0, shown.width, shown.height);
      const seen = new Set<number>();
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 255) seen.add(data[i]);
      }
      return [...seen].sort((a, b) => a - b);
    });
    expect(shades).toEqual([0, 255]);
  }
});

/** Watches every frame for one without the line, until asked for them. */
async function watchFrames(page: Page) {
  await edgeOf(page).evaluate((box) => {
    const seen = window as unknown as { __blank: number; __frames: number };
    seen.__blank = 0;
    seen.__frames = 0;
    const look = () => {
      if (!box.isConnected) return;
      seen.__frames++;
      const shown = [...box.querySelectorAll('canvas')].filter(
        (canvas) => canvas.style.opacity === '1',
      );
      if (shown.length !== 1) seen.__blank++;
      else {
        const { width, height } = shown[0];
        const context = new OffscreenCanvas(width, height).getContext('2d');
        context?.drawImage(shown[0], 0, 0);
        const data = context?.getImageData(0, 0, width, height).data ?? [];
        if (!data.some((value, i) => i % 4 === 3 && value > 0)) seen.__blank++;
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return () =>
    page.evaluate(() => {
      const { __blank, __frames } = window as unknown as {
        __blank: number;
        __frames: number;
      };
      return { blank: __blank, frames: __frames };
    });
}

test('no frame is without it while the selection, the zoom and what it looks at change', async ({
  page,
}) => {
  await start(page);
  await canvas(page, 1200, 800, '#0000ff');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0.3, y: 0.3, width: 0.3, height: 0.3, rotation: 0 },
  });
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.5, 0.5] });
  await edgeThere(page);
  const seen = await watchFrames(page);
  await selectArea(page, {
    kind: 'ellipse',
    how: 'subtract',
    xy: [0.2, 0.2, 0.2, 0.2],
  });
  await edgeThere(page);
  await selectArea(page, { kind: 'color', xy: [0.4, 0.4], tolerance: 20 });
  await edgeThere(page);
  await useSelection(page, { action: 'feather', amount: 2 });
  await edgeThere(page);
  await useSelection(page, { action: 'invert' });
  await edgeThere(page);
  // About a corner of it, so its line stays on the screen.
  const picture = await edgeOf(page).boundingBox();
  if (!picture) throw new Error('no picture');
  await page.mouse.move(
    picture.x + 0.3 * picture.width,
    picture.y + 0.3 * picture.height,
  );
  await page.keyboard.down('ControlOrMeta');
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -20);
  await page.keyboard.up('ControlOrMeta');
  for (let i = 0; i < 6; i++) await page.mouse.wheel(5, 10);
  await edgeThere(page);
  // What the color was picked in moves: the line stays, the same all through.
  await useSelection(page, { action: 'invert' });
  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: {
      placement: { x: 0.35, y: 0.3, width: 0.3, height: 0.3, rotation: 0 },
    },
  });
  await settle(page);
  await edgeThere(page);
  await expect
    .poll(async () => {
      const { width } = await shownSize(page);
      const [across] = await crossings(page, [
        [
          [0.28, 0.45],
          [0.5, 0.45],
        ],
      ]);
      return across.map(({ at }) => Math.round((at / width) * 100) / 100);
    })
    .toEqual([0.3]);
  const { blank, frames } = await seen();
  expect(frames).toBeGreaterThan(20);
  expect(blank).toBe(0);
  await useSelection(page, { action: 'deselect' });
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'none');
});

test('a rectangle selected while the photo is calculated shows before it is', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('noise.png', 3000, 2000));
  await addLayer(page, 'layer:oil', { radius: 12 }).catch(() => null);
  const slow = addLayer(page, 'layer:median', { radius: 40 }).catch(() => null);
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.5, 0.5] });
  // Not `edgeThere`: that waits for the photo.
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there');
  await slow;
});

test('it stands still for who wants no motion, and nothing is drawn unseen or with nothing selected', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await canvas(page, 600, 400);
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.5, 0.5] });
  await edgeThere(page);
  const digest = () =>
    edgeOf(page).evaluate(async (box) => {
      const shown = [...box.querySelectorAll('canvas')].find(
        (canvas) => canvas.style.opacity === '1',
      );
      if (!shown) return 'none';
      const context = new OffscreenCanvas(shown.width, shown.height).getContext(
        '2d',
      );
      context?.drawImage(shown, 0, 0);
      const { data } = context?.getImageData(
        0,
        0,
        shown.width,
        shown.height,
      ) ?? {
        data: new Uint8ClampedArray(),
      };
      const hash = await crypto.subtle.digest('SHA-256', data);
      return [...new Uint8Array(hash)].join();
    });
  const still = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(still);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(digest).not.toBe(still);
  // The window goes out of sight: it stays as it was then.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(150);
  const unseen = await digest();
  await page.waitForTimeout(400);
  expect(await digest()).toBe(unseen);
});

test('it is hidden under the crop’s frame and comes back, and is in no file or picture for an agent', async ({
  page,
}) => {
  await start(page);
  await canvas(page, 600, 400);
  const plain = await exported(page);
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.5, 0.5] });
  await edgeThere(page);
  expect((await exported(page)).base64).toBe(plain.base64);
  await page.keyboard.press('c');
  await expect(edgeOf(page)).toBeHidden();
  await page.keyboard.press('c');
  await expect(edgeOf(page)).toBeVisible();
  await edgeThere(page);
});

test('what an agent proposes to select is round its picture before it is accepted', async ({
  page,
}) => {
  await start(page);
  await canvas(page, 600, 400);
  await selectArea(page, { kind: 'rect', xy: [0.1, 0.1, 0.2, 0.2] });
  await edgeThere(page);
  const at = async () => {
    const { width } = await shownSize(page);
    const [across] = await crossings(page, [
      [
        [0, 0.2],
        [1, 0.2],
      ],
    ]);
    return across.map((each) => Math.round((each.at / width) * 100) / 100);
  };
  expect(await at()).toEqual([0.1, 0.3]);
  await selectArea(page, { kind: 'rect', xy: [0.5, 0.1, 0.4, 0.5] }, 'propose');
  await expect.poll(at).toEqual([0.5, 0.9]);
  // Over the picture proposed, which is over all else.
  const over = await edgeOf(page).evaluate((box) => {
    const proposed = box
      .closest('[data-stage]')
      ?.querySelector('[aria-label="Proposed photo"]');
    return (
      Number(getComputedStyle(box).zIndex) -
      Number(proposed ? getComputedStyle(proposed).zIndex : Number.NaN)
    );
  });
  expect(over).toBeGreaterThan(0);
});

test('until something is selected there is no canvas for the line, and no worker', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const names: string[] = [];
    Object.assign(window, { __workers: names });
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        names.push(options?.name ?? '');
      }
    };
  });
  const selecting = () =>
    page.evaluate(() =>
      (window as unknown as { __workers: string[] }).__workers.filter((name) =>
        name.startsWith('photo-selection'),
      ),
    );
  await start(page);
  await canvas(page, 600, 400);
  const edge = edgeOf(page);
  await expect(edge).toHaveAttribute('data-selection-edge', 'none');
  // A tool that selects is no selection.
  await page.keyboard.press('m');
  await expect(page.locator('[data-area-stage]')).toBeVisible();
  await expect(edge.locator('canvas')).toHaveCount(0);
  expect(await selecting()).toEqual([]);

  await selectArea(page, { kind: 'rect', xy: [0.2, 0.2, 0.4, 0.4] });
  await edgeThere(page);
  await expect(edge.locator('canvas')).toHaveCount(2);
  expect((await selecting()).sort()).toEqual([
    'photo-selection',
    'photo-selection-line',
  ]);
});
