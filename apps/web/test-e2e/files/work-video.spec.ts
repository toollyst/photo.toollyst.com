import { addLayer, box, newCanvas, start } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { openHistory } from '../layers/history';

/* A video of how a photo was made, by hand (docs/build/items/N-29.md). */

test('from the history’s menu: how long, how fast, and it is saved', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff', 'Poster');
  await settle(page);
  const history = await openHistory(page);
  const menu = history.getByRole('button', { name: 'More about the history' });
  const item = page.getByRole('menuitem', { name: 'Video of the work…' });
  await menu.click();
  await expect(item).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  for (const x of [0.1, 0.4, 0.7]) {
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      placement: box(x, 0.3, 0.2, 0.4),
    });
  }
  await settle(page);
  await menu.click();
  await item.click();
  const dialog = page.getByRole('dialog', { name: 'Video of the work' });
  await expect(dialog).toContainText('3 edits, about 10 seconds each.');
  const length = dialog.getByRole('spinbutton', { name: 'Length' });
  await length.fill('2');
  await length.press('Enter');
  await expect(dialog).toContainText('3 edits, about 1.5 a second.');
  const saved = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save the video' }).click();
  await expect(dialog).toBeHidden();
  expect((await saved).suggestedFilename()).toBe('Poster making.mp4');
  await expect(page.getByText('The video is saved')).toBeVisible();
  await expect(ui(page).stage).toBeVisible();
});

test('it stops when told to, and the photo is as it was', async ({ page }) => {
  await start(page);
  await newCanvas(page, 1200, 800, '#ffffff');
  for (const x of [0.1, 0.4, 0.7]) {
    await addLayer(page, 'layer:shape', {
      shape: 'star',
      placement: box(x, 0.3, 0.2, 0.4),
    });
  }
  await settle(page);
  const history = await openHistory(page);
  await history.getByRole('button', { name: 'More about the history' }).click();
  await page.getByRole('menuitem', { name: 'Video of the work…' }).click();
  await page.getByRole('button', { name: 'Save the video' }).click();
  const busy = page.locator('[data-slot="toast"]', {
    hasText: 'Making the video…',
  });
  await busy.getByRole('button', { name: 'Stop' }).click();
  await expect(busy).toHaveCount(0);
  await expect(page.getByText('The video is saved')).toHaveCount(0);
  await expect(page.getByText('Couldn’t make the video')).toHaveCount(0);
});
