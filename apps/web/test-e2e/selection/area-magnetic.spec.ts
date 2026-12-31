import type { Page } from '@playwright/test';
import { call, start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import {
  areaStage,
  blank,
  onScreen,
  photoBox,
  title,
  type XY,
} from './area-draw';
import { maskOf, selectedNow } from './selection';

/*
 * The magnetic lasso on the stage (docs/build/items/S-20.md): the line
 * shown to the pointer is the one that is selected, on the edge as near as
 * the zoom shows it, and what it settles by itself is taken back a stretch
 * at a time.
 */

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const pieces = (page: Page) => page.locator('[data-first-point]');
const count = async (page: Page) =>
  Number((await pieces(page).getAttribute('data-pieces')) ?? 0);

/** A canvas with a disc on it, `r` pixels round its middle. */
async function disc(page: Page, [width, height]: XY, r: number) {
  await start(page);
  await blank(page, width, height);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'ellipse',
      fill: '#203040',
      placement: {
        x: 0.5 - r / width,
        y: 0.5 - r / height,
        width: (2 * r) / width,
        height: (2 * r) / height,
        rotation: 0,
      },
    },
    layerId: null,
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await expect(ui(page).stage).toBeVisible();
  // Drawn: its edge is there to follow.
  await expect(page.locator('[data-stage]').first()).toHaveAttribute(
    'aria-busy',
    'false',
  );
}

async function takeMagnetic(page: Page) {
  await page.keyboard.press('Shift+L');
  await ui(page)
    .column.getByRole('button', { name: 'Magnetic lasso', exact: true })
    .click();
  await expect(areaStage(page)).toBeVisible();
}

/** The outline as the stage draws it now, in the photo's pixels: what is put, then on to the pointer. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const paths = document.querySelectorAll<SVGPathElement>(
      '[data-photo-shown] svg path.stroke-white',
    );
    return [...paths].map((path) =>
      [
        ...(path.getAttribute('d') ?? '').matchAll(/(-?[\d.]+) (-?[\d.]+)/g),
      ].map(([, x, y]) => ({ x: Number(x), y: Number(y) })),
    );
  });

/** Waits until the line to the pointer is found, there within 25 px of the photo, and moves no more. */
async function found(page: Page, size: XY, at: XY) {
  const box = await photoBox(page);
  const [x, y] = [
    ((at[0] - box.left) * size[0]) / box.width,
    ((at[1] - box.top) * size[1]) / box.height,
  ];
  let last = '';
  await expect
    .poll(async () => {
      const paths = await drawn(page);
      const end = paths.at(-1)?.at(-1);
      const now = JSON.stringify(paths);
      const still = now === last;
      last = now;
      return (
        still &&
        !!end &&
        Math.hypot(end.x - x, end.y - y) < Math.max(25, size[0] / 100)
      );
    })
    .toBe(true);
}

/** How far each place of a line is from the disc's edge, at the most. */
function offEdge(
  line: { x: number; y: number }[],
  [width, height]: XY,
  r: number,
) {
  let most = 0;
  for (const [i, to] of line.entries()) {
    const from = line[i - 1] ?? to;
    for (let t = 0; t <= 8; t++) {
      const x = from.x + ((to.x - from.x) * t) / 8;
      const y = from.y + ((to.y - from.y) * t) / 8;
      most = Math.max(
        most,
        Math.abs(Math.hypot(x - width / 2, y - height / 2) - r),
      );
    }
  }
  return most;
}

test('fitted, the line is on the edge to 2 px of the screen; at 100% to 2 of the photo', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const size: XY = [6000, 4000];
  const R = 1000;
  await disc(page, size, R);
  await takeMagnetic(page);
  const on = (turn: number, off: number) =>
    onScreen(page, size, [
      size[0] / 2 + (R + off) * Math.cos(turn),
      size[1] / 2 + (R + off) * Math.sin(turn),
    ]);
  const scale = (await photoBox(page)).width / size[0];
  await page.mouse.click(...(await on(0, 20)));
  await expect(pieces(page)).toHaveAttribute('data-points', '1');
  // Followed, never pressed: up to 5 px of the screen off it.
  let hand: XY = [0, 0];
  for (let i = 1; i <= 60; i++) {
    hand = await on((i / 60) * 5, (4 / scale) * Math.sin(i * 1.3));
    await page.mouse.move(...hand, { steps: 2 });
  }
  await found(page, size, hand);
  const [put, live] = await drawn(page);
  expect(offEdge([...put, ...(live ?? [])], size, R)).toBeLessThan(2 / scale);
  const settled = await count(page);
  expect(settled).toBeGreaterThan(5);
  // One Undo, one stretch; and none comes back while the pointer rests.
  await page.keyboard.press(`${MOD}+z`);
  await page.waitForTimeout(400);
  expect(await count(page)).toBe(settled - 1);
  await page.keyboard.press('Escape');

  // At 100%, at the bottom of the disc.
  await page.keyboard.press(`${MOD}+0`);
  const bottom = await on(Math.PI / 2, 0);
  await page.mouse.move(...bottom);
  await page.keyboard.down(MOD);
  for (let i = 0; i < 30; i++) {
    const now = await page
      .locator('[data-stage]')
      .first()
      .evaluate((stage) => Number((stage as HTMLElement).dataset.zoom));
    if (now >= 1) break;
    await page.mouse.wheel(0, -20);
    await page.waitForTimeout(30);
  }
  await page.keyboard.up(MOD);
  await page.waitForTimeout(100);
  const from = Math.PI / 2 - 0.18;
  await page.mouse.click(...(await on(from, 9)));
  await expect(pieces(page)).toHaveAttribute('data-points', '1');
  for (let i = 1; i <= 24; i++) {
    hand = await on(from + (i / 24) * 0.36, 9 * Math.cos(i * 1.7));
    await page.mouse.move(...hand, { steps: 2 });
  }
  await found(page, size, hand);
  const close = await drawn(page);
  expect(offEdge(close.flat(), size, R)).toBeLessThan(2);
});

test('the line shown is what is selected, straight and by hand with ⌥, and the options change it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const size: XY = [600, 400];
  const R = 120;
  await disc(page, size, R);
  await takeMagnetic(page);
  const at = (x: number, y: number) => onScreen(page, size, [x, y]);
  const on = (turn: number, off = 4) =>
    at(300 + (R + off) * Math.cos(turn), 200 + (R + off) * Math.sin(turn));

  // Where nothing pulls it goes straight; wider, it finds the edge.
  await page.mouse.click(...(await at(300, 60)));
  await page.mouse.move(...(await at(440, 200)), { steps: 3 });
  await found(page, size, await at(440, 200));
  const straight = (await drawn(page)).flat();
  expect(offEdge(straight, size, R)).toBeGreaterThan(15);
  const width = ui(page).column.getByRole('spinbutton', { name: 'Width' });
  await width.fill('10');
  await page.mouse.move(...(await at(439, 200)));
  await page.mouse.move(...(await at(440, 200)));
  await expect
    .poll(async () => JSON.stringify((await drawn(page)).flat()))
    .not.toBe(JSON.stringify(straight));
  await width.fill('3');
  await areaStage(page).focus();
  await page.keyboard.press('Escape');
  await expect(pieces(page)).toHaveCount(0);

  await page.mouse.click(...(await on(-Math.PI / 2)));
  await expect(pieces(page)).toHaveAttribute('data-points', '1');
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(...(await on(-Math.PI / 2 + (i / 12) * Math.PI)), {
      steps: 3,
    });
  }
  await page.mouse.click(...(await on(Math.PI / 2)));
  // Put, before the next: the line ends where it was pressed.
  await found(page, size, await on(Math.PI / 2));
  // Straight up from the bottom, then by hand over to the first point.
  await page.keyboard.down('Alt');
  await page.mouse.click(...(await at(300, 260)));
  const before = await count(page);
  const [a, b] = [await at(302, 240), await at(260, 120)];
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move(...b, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect.poll(() => count(page)).toBe(before + 1);
  const [put] = await drawn(page);
  expect(put.some(({ x, y }) => Math.hypot(x - 300.5, y - 260.5) < 1)).toBe(
    true,
  );

  // Back to the first: the way there is shown, and is the last of it.
  const start = await page.evaluate(() => {
    const dot = document.querySelector('[data-first-point]');
    const { left, top, width, height } = dot?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    };
    return [left + width / 2, top + height / 2];
  });
  await page.mouse.move(start[0] + 1, start[1] + 1, { steps: 4 });
  await expect(pieces(page)).toHaveAttribute('data-first-point', 'closes');
  await found(page, size, [start[0], start[1]]);
  const shown = (await drawn(page)).flat();
  await page.mouse.click(start[0] + 1, start[1] + 1);
  await expect(pieces(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Selection · Lasso');
  expect((await selectedNow(page))?.shapes).toBe('lasso');
  // Filled as it was shown, it is the mask.
  const filled = await page.evaluate(
    ([points, width, height]) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.beginPath();
      for (const { x, y } of points) context.lineTo(x, y);
      context.fill();
      const { data } = context.getImageData(0, 0, width, height);
      let inside = 0;
      for (let p = 3; p < data.length; p += 4) if (data[p] >= 128) inside++;
      return inside;
    },
    [shown, ...size] as const,
  );
  const mask = await maskOf(page);
  const inside = (mask?.all ?? 0) + (mask?.between ?? 0) / 2;
  expect(Math.abs(filled - inside)).toBeLessThan(60);
  expect(mask?.values).toEqual([]);
});

test('adding and taking away go along the edge too', async ({ page }) => {
  const size: XY = [600, 400];
  await disc(page, size, 120);
  await page.keyboard.press(`${MOD}+a`);
  await takeMagnetic(page);
  await ui(page).column.getByRole('spinbutton', { name: 'Width' }).fill('4');
  const on = (turn: number, off = 5) =>
    onScreen(page, size, [
      300 + (120 + off) * Math.cos(turn),
      200 + (120 + off) * Math.sin(turn),
    ]);
  await page.keyboard.down('Alt');
  await page.mouse.click(...(await on(0)));
  await page.keyboard.up('Alt');
  for (let i = 1; i <= 40; i++) {
    await page.mouse.move(...(await on((i / 40) * Math.PI * 1.97)), {
      steps: 2,
    });
  }
  await found(page, size, await on(Math.PI * 1.97));
  await page.mouse.dblclick(...(await on(Math.PI * 1.97)));
  await expect(pieces(page)).toHaveCount(0);
  const mask = await maskOf(page, [
    [300, 200],
    [20, 20],
  ]);
  expect(mask?.values).toEqual([0, 255]);
  const left = 600 * 400 - (mask?.all ?? 0);
  const disk = Math.PI * 120 * 120;
  expect(Math.abs(left - disk) / disk).toBeLessThan(0.03);
});
