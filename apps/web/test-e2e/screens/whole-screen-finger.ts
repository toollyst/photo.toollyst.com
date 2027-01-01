import { newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
} from '../fixtures';

/** The photo alone on the screen, and everything again by a finger; `room`: whether a second picture has any. */
export function wholeByFinger(where: string, room: boolean) {
  test(`the photo alone on the screen, and back by a finger, ${where}`, async ({
    page,
  }) => {
    await start(page);
    await newCanvas(page, 1200, 800);
    await settle(page);
    const { topBar, dock, stage } = ui(page);
    const before = await stage.boundingBox();
    const find = async (words: string) => {
      await topBar.getByRole('button', { name: 'Find a command' }).tap();
      const finder = page.getByRole('dialog', { name: 'Find a command' });
      await finder.getByRole('combobox').fill(words);
      return finder.getByRole('option').first();
    };
    for (const words of ['secondary display', 'another photo beside']) {
      const row = await find(words);
      await expect(row).toBeVisible();
      if (room) await expect(row).not.toHaveAttribute('aria-disabled', 'true');
      else await expect(row).toContainText('wider window');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await (await find('as large as the screen')).tap();
    await expect(topBar).toHaveCount(0);
    await expect(dock).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    const back = page.getByRole('button', { name: 'Everything again' });
    const size = await back.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(44);
    expect(size?.height).toBeGreaterThanOrEqual(44);
    await back.tap();
    await expect(dock).toBeVisible();
    await expect.poll(() => stage.boundingBox()).toEqual(before);
  });
}
