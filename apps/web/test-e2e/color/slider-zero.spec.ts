import type { Locator, Page } from '@playwright/test';
import { start } from '../engine/agent';
import { expect, test, ui } from '../fixtures';
import { blank } from '../selection/area-draw';

/*
 * A slider that goes both ways from 0 is filled from there: nothing at 0,
 * to its own side otherwise (docs/build/items/S-95.md).
 */

/** What is seen filled of a slider's track, from and to in % of it; null for nothing. */
async function filled(slider: Locator): Promise<[number, number] | null> {
  const track = slider.locator('[data-slot="slider-track"]');
  const picture = (await track.screenshot()).toString('base64');
  return track.evaluate(async (element, picture) => {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const { width, height } = image;
    const context = new OffscreenCanvas(width + 1, height).getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(image, 0, 0);
    context.fillStyle = getComputedStyle(element).getPropertyValue('--primary');
    context.fillRect(width, 0, 1, height);
    const { data } = context.getImageData(0, height >> 1, width + 1, 1);
    const primary = data.slice(-4);
    const on = Array.from({ length: width }, (_, x) => x).filter((x) =>
      [0, 1, 2].every((c) => Math.abs(data[4 * x + c] - primary[c]) < 24),
    );
    const at = (x: number) => Math.round((100 * x) / width);
    return on.length
      ? ([at(on[0]), at(on[on.length - 1] + 1)] as [number, number])
      : null;
  }, picture);
}

async function type(page: Page, name: string, value: string) {
  const field = ui(page).column.getByRole('spinbutton', { name, exact: true });
  await field.fill(value);
  await field.press('Enter');
}

test('Exposure is filled from its middle to its own side; every slider at 0 has nothing filled', async ({
  page,
}) => {
  await start(page);
  await blank(page, 600, 400);
  const { column } = ui(page);
  const exposure = column
    .getByRole('group', { name: 'Exposure', exact: true })
    .first();
  const slider = exposure.locator(
    'xpath=descendant-or-self::*[@data-slot="slider"]',
  );
  await expect(slider).toBeVisible();
  // Nobody touched it.
  expect(await filled(slider)).toBeNull();
  await type(page, 'Exposure', '-50');
  await expect.poll(async () => (await filled(slider))?.[1]).toBe(50);
  expect((await filled(slider))?.[0]).toBeLessThan(45);
  await type(page, 'Exposure', '50');
  await expect.poll(async () => (await filled(slider))?.[0]).toBe(50);
  expect((await filled(slider))?.[1]).toBeGreaterThan(55);
  await type(page, 'Exposure', '0');
  await expect.poll(() => filled(slider)).toBeNull();

  // So with every other that goes both ways and has no band of colors.
  const others = column.locator(
    '[data-slot="slider"]:has(input[min^="-"]):visible',
  );
  const count = await others.count();
  expect(count).toBeGreaterThan(5);
  for (let i = 0; i < count; i++) {
    expect(await filled(others.nth(i)), String(i)).toBeNull();
  }
});
