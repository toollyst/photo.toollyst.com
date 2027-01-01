import type { Page } from '@playwright/test';
import { addLayer } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  settle,
  solidPhoto,
  test,
  ui,
} from '../fixtures';
import { steps } from './add-sheet';

/*
 * Two photos side by side (docs/build/items/N-22.md): another open photo,
 * or the same one whole while a part of it is worked on. Only looked at.
 */

const RED: [number, number, number] = [200, 40, 40];
const BLUE: [number, number, number] = [40, 60, 200];

const pane = (page: Page) => page.locator('[data-beside]');
const bar = (page: Page) =>
  pane(page).getByRole('toolbar', { name: 'The photo beside' });

/** Where the picture is, from the middle of its own stage, and how large. */
const placeOf = (page: Page, side: 'beside' | 'main') =>
  page.evaluate((which) => {
    const beside = document.querySelector('[data-beside] [data-stage]');
    const stage =
      which === 'beside'
        ? beside
        : [...document.querySelectorAll('[data-stage]')].find(
            (each) => each !== beside && !each.closest('[inert]'),
          );
    const box = stage?.querySelector('[data-stage-now]');
    if (!stage || !box) return null;
    const [room, own] = [stage, box].map((each) =>
      each.getBoundingClientRect(),
    );
    return [
      own.left + own.width / 2 - room.left - room.width / 2,
      own.top - room.top,
      own.width,
      own.height,
    ].map((value) => Math.round(value));
  }, side);

/** The color in the middle of the picture beside. */
const colorBeside = (page: Page) =>
  pane(page).evaluate((section) => {
    const own = section.querySelector<HTMLCanvasElement | HTMLImageElement>(
      '[data-image] canvas, [data-image] img',
    );
    if (!own) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    context?.drawImage(own, 0, 0, 1, 1);
    return [...(context?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3);
  });

const near = (color: number[] | null, want: readonly number[]) =>
  !!color && color.every((value, i) => Math.abs(value - want[i]) < 12);

async function openTwo(page: Page, names = ['red.png', 'blue.png']) {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto(names[0], 900, 600, RED),
    solidPhoto(names[1], 900, 600, BLUE),
  ]);
  await settle(page);
  await page.locator('[data-open-photo]').first().click();
  await expect(ui(page).topBar.getByRole('heading')).toHaveText(names[0]);
  await settle(page);
}

test('another photo is put beside, goes along with this one, and is swapped with it', async ({
  page,
}) => {
  await openTwo(page);
  await page.keyboard.press('Shift+N');
  await expect(pane(page)).toBeVisible();
  await expect.poll(async () => near(await colorBeside(page), BLUE)).toBe(true);
  await settle(page);
  expect(await placeOf(page, 'beside')).toEqual(await placeOf(page, 'main'));

  // Zoomed and moved on either, the other is there too.
  const stage = await ui(page).stage.boundingBox();
  if (!stage) throw new Error('no photo');
  await page.mouse.move(stage.x + stage.width * 0.3, stage.y + 60);
  await page.keyboard.down('Control');
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -50);
  await page.keyboard.up('Control');
  await page.mouse.wheel(40, 30);
  const main = await placeOf(page, 'main');
  expect(main?.[2]).toBeGreaterThan(stage.width * 2);
  expect(await placeOf(page, 'beside')).toEqual(main);
  const other = await pane(page).boundingBox();
  if (!other) throw new Error('nothing beside');
  const from = [other.x + other.width / 2, other.y + 200] as const;
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] - 50, from[1] + 30, { steps: 4 });
  await page.mouse.up();
  const moved = await placeOf(page, 'beside');
  expect(moved?.[0]).toBe((main?.[0] ?? 0) - 50);
  expect(await placeOf(page, 'main')).toEqual(moved);

  // In the same frame, every one of them.
  const frames = page.evaluate(
    () =>
      new Promise<number[][]>((done) => {
        const stages = [
          document.querySelector('[data-beside] [data-stage]'),
          [...document.querySelectorAll('[data-stage]')].find(
            (each) =>
              !each.closest('[data-beside]') && !each.closest('[inert]'),
          ),
        ];
        const seen: number[][] = [];
        const from = performance.now();
        const look = () => {
          seen.push(
            stages.flatMap((stage) => {
              const room = stage?.getBoundingClientRect();
              const own = stage
                ?.querySelector('[data-stage-now]')
                ?.getBoundingClientRect();
              return room && own
                ? [own.left - room.left - room.width / 2, own.top - room.top]
                : [];
            }),
          );
          if (performance.now() - from < 1200) requestAnimationFrame(look);
          else done(seen);
        };
        requestAnimationFrame(look);
      }),
  );
  for (let i = 0; i < 12; i++) await page.mouse.wheel(i % 2 ? -9 : 7, 5);
  const each = await frames;
  expect(new Set(each.map(String)).size).toBeGreaterThan(5);
  for (const [x, y, mainX, mainY] of each) {
    expect(Math.abs(x - mainX)).toBeLessThan(1);
    expect(Math.abs(y - mainY)).toBeLessThan(1);
  }
  const left = await placeOf(page, 'beside');

  // Each by its own.
  await bar(page)
    .getByRole('button', { name: 'Zoom and move the two together' })
    .click();
  await page.keyboard.press('ControlOrMeta+0');
  await expect
    .poll(async () => (await placeOf(page, 'main'))?.[2])
    .toBeLessThan(stage.width * 1.1);
  expect(await placeOf(page, 'beside')).toEqual(left);

  await bar(page).getByRole('button', { name: 'Work on this one' }).click();
  await expect(ui(page).topBar.getByRole('heading')).toHaveText('blue.png');
  await expect.poll(async () => near(await colorBeside(page), RED)).toBe(true);
  // Nothing of it is an edit.
  expect(await steps(page)).toEqual([]);
  await bar(page).getByRole('button', { name: 'One photo again' }).click();
  await expect(pane(page)).toHaveCount(0);
});

test('the same photo once more: whole beside, close here, and what is done shows there', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('red.png', 900, 600, RED)]);
  await settle(page);
  await page.keyboard.press('Shift+N');
  await expect(pane(page)).toHaveAttribute('data-beside', 'same');
  const whole = await placeOf(page, 'beside');
  await page.keyboard.press('ControlOrMeta+1');
  await page.keyboard.press('ControlOrMeta+=');
  await settle(page);
  expect(await placeOf(page, 'beside')).toEqual(whole);
  await addLayer(page, 'layer:fill', { color: '#20c060' });
  await expect
    .poll(async () => near(await colorBeside(page), [32, 192, 96]))
    .toBe(true);
});

test('put there from the strip, its room dragged and set by the arrows, long names whole', async ({
  page,
}) => {
  await openTwo(page, ['red.png', LONG_NAME]);
  const thumb = page.getByRole('navigation', { name: 'Open photos' });
  await thumb.locator('[data-open-photo]').last().hover();
  await thumb.getByRole('button', { name: /beside this photo$/ }).click();
  await expect(pane(page)).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'a long name beside');
  const line = page.getByRole('separator', {
    name: 'Room for the photo beside',
  });
  const width = async () => (await pane(page).boundingBox())?.width ?? 0;
  const before = await width();
  const at = await line.boundingBox();
  if (!at) throw new Error('no line');
  await page.mouse.move(at.x, 300);
  await page.mouse.down();
  await page.mouse.move(at.x - 60, 300, { steps: 4 });
  await page.mouse.up();
  await expect.poll(width).toBeCloseTo(before - 60, -1);
  await line.press('ArrowRight');
  await expect.poll(width).toBeGreaterThan(before - 55);
  await line.dblclick();
  await expect.poll(width).toBeCloseTo(before, -1);
  // Closed, there is nothing beside.
  await thumb.locator('[data-open-photo]').last().hover();
  await thumb.getByRole('button', { name: `Close ${LONG_NAME}` }).click();
  await expect(pane(page)).toHaveCount(0);
});
