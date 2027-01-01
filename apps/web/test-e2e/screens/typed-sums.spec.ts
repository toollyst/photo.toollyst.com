import { addLayer, call, newCanvas, start } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { steps } from './add-sheet';

/*
 * The rest of what the three programs count and line up
 * (docs/build/items/N-22.md): sums in a value's field, a text's letters to
 * snap to, and a bar that says how long something is.
 */

test('a value takes a sum, its arrows, and nothing it can’t read', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 900, 600, '#808080', 'Sum');
  await settle(page);
  const { column } = ui(page);
  const exposure = column.getByRole('spinbutton', { name: 'Exposure' });
  const set = async (text: string) => {
    await exposure.fill(text);
    await exposure.press('Enter');
  };
  await set('(3+5)*2');
  await expect(exposure).toHaveValue('16');
  await set('+4');
  await expect(exposure).toHaveValue('20');
  await set('40/0');
  await expect(exposure).toHaveValue('20');
  await set('bright');
  await expect(exposure).toHaveValue('20');
  await exposure.press('ArrowUp');
  await expect(exposure).toHaveValue('21');
  await exposure.press('Shift+ArrowDown');
  await expect(exposure).toHaveValue('11');
  await set('1e9*5');
  await expect(exposure).toHaveValue('11');
  await set('90*9');
  await expect(exposure).toHaveValue('100');
});

test('what is dragged lands on a text’s baseline', async ({ page }) => {
  await start(page);
  await newCanvas(page, 900, 600, '#ffffff', 'Glyph');
  const { stepId: text } = await addLayer(page, 'layer:text', {
    text: 'HH',
    font: 'g:Inter',
    position: 'free',
    placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.4, rotation: 0 },
  });
  await addLayer(page, 'layer:shape', {
    fill: '#ff0000',
    placement: { x: 0.6, y: 0.6, width: 0.1, height: 0.1, rotation: 0 },
  });
  await settle(page);
  // Where its letters stand, as the view of lines has it.
  await page.keyboard.press('Alt+o');
  const letters = page.locator(
    `[data-lines-ground] path[data-line-of="${text}"]`,
  );
  await expect
    .poll(async () => (await letters.getAttribute('d'))?.split('M').length)
    .toBeGreaterThan(2);
  const stands = await letters.evaluate((path: SVGPathElement) => {
    const box = path.getBBox();
    return box.y + box.height;
  });
  await page.keyboard.press('Alt+o');
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  const scale = box.width / 900;
  const at = (x: number, y: number) =>
    [box.x + x * scale, box.y + y * scale] as const;
  await page.mouse.move(...at(585, 390));
  await page.mouse.down();
  await page.mouse.move(...at(585, 300), { steps: 3 });
  // Three pixels short of it: the square is 60 high, pressed in its middle.
  await page.mouse.move(...at(585, stands - 30 + 3), { steps: 3 });
  await expect(page.locator('[data-snap="letters"]').first()).toBeVisible();
  await page.mouse.up();
  await expect
    .poll(async () => {
      const square = (await steps(page)).at(-1) as unknown as {
        values: { placement: { y: number; height: number } };
      };
      const { y, height } = square.values.placement;
      return Math.abs((y + height) * 600 - stands);
    })
    .toBeLessThan(0.5);
});

test('a scale bar on the photo, a round length of what it is measured in', async ({
  page,
}) => {
  await start(page);
  const photoId = await newCanvas(page, 1000, 600, '#336699', 'Bar');
  await call(page, 'measurements', {
    photoId,
    action: 'scale',
    scale: { pixels: 40, length: 10, unit: 'µm' },
  });
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('scale marker');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await steps(page)).length).toBe(2);
  const [bar, words] = (await steps(page)) as unknown as {
    values: { placement: { width: number }; text?: string };
  }[];
  expect(bar.values.placement.width * 1000).toBeCloseTo(200);
  expect(words.values.text).toBe('50 µm');
});
