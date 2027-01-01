import { addLayer, box, newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { openHistory } from '../layers/history';
import { expectFingerSized } from '../polish';
import { closeValues } from '../screens/column';

/* A video of how a photo was made, by a finger, in Korean (docs/build/items/N-29.md). */

export function workVideoByFinger() {
  test('a finger sets how long it is and saves it; every word stands in one line', async ({
    page,
  }) => {
    await start(page, '/ko');
    await newCanvas(page, 400, 200, '#ffffff', 'Poster');
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      placement: box(0.2, 0.3, 0.2, 0.4),
    });
    await settle(page);
    // What an agent did is said for a while, over the layers' button.
    await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await closeValues(page);
    const history = await openHistory(page);
    await history.getByRole('button', { name: '기록 더 보기' }).tap();
    await page.getByRole('menuitem', { name: '작업 과정을 영상으로…' }).tap();
    const dialog = page.getByRole('dialog', { name: '작업 과정 영상' });
    await expect(dialog).toContainText('편집 1개');
    await settle(page);
    await expectFingerSized({
      save: dialog.getByRole('button', { name: '영상 저장' }),
    });
    await expectNoHorizontalOverflow(page);
    await expectNoCutText(page);
    expect(await wrappedLabels(page)).toEqual([]);
    const length = dialog.getByRole('spinbutton', { name: '길이' });
    await length.fill('2');
    await length.press('Enter');
    const saved = page.waitForEvent('download');
    await dialog.getByRole('button', { name: '영상 저장' }).tap();
    expect((await saved).suggestedFilename()).toBe('Poster making.mp4');
    await expect(ui(page).stage).toBeVisible();
  });
}
