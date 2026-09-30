import {
  expect,
  expectNoHorizontalOverflow,
  openWithPicker,
  solidPhoto,
  test,
  ui,
} from './fixtures';

const tab = (page: import('@playwright/test').Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Sections' })
    .getByRole('button', { name, exact: true });

test('a brush mask is painted with a finger', async ({ page }) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('photo.png', 120, 400, [220, 120, 60]),
  ]);
  await tab(page, 'Photos').click();
  await stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  await page.getByRole('menuitem', { name: 'Fill', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Color', exact: true }).click();
  await expect(settingsPanel).toBeVisible();
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Brush');

  await tab(page, 'Canvas').click();
  const brush = page.getByTestId('brush-handles');
  await expect(brush).toBeVisible();
  const area = await brush.boundingBox();
  if (!area) throw new Error('no brush');
  await page.touchscreen.tap(area.x + area.width / 3, area.y + area.height / 3);
  await expect(brush).toHaveAttribute('data-strokes', '1');
  // A tall, narrow photo: the brush bar still fits the screen.
  await expectNoHorizontalOverflow(page);
  // The size slider stays inside the bar.
  const bar = page.getByTestId('brush-bar');
  const barBox = await bar.boundingBox();
  const slider = await bar.locator('[data-slot="slider"]').boundingBox();
  if (!barBox || !slider) throw new Error('no brush bar');
  expect(slider.x + slider.width).toBeLessThanOrEqual(barBox.x + barBox.width);
  await page.screenshot({ path: test.info().outputPath('brush.png') });
});
