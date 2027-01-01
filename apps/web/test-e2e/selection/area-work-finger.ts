import type { Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { areaStage, photoBox } from './area-draw';
import { hand } from './area-finger';
import { idle, selectionAgain, toolsNow, type WorkId } from './area-work';
import { openThings } from './find';
import { edgeThere, maskOf } from './selection';

/*
 * What is done with a selection by a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-23.md): in both languages all ten are
 * in reach, sized for it, and nothing of them is over the photo.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

/** Those that leave the tool in hand, then those whose layer comes next; moving is a tool of its own (`move-copy-finger.ts`). */
const EACH: [WorkId, tools: string[]][] = [
  ['erase', ['layer:inpaint']],
  ['background', ['layer:cutout']],
  ['crop', ['layer:crop']],
  ['adjust', ['layer:adjust']],
  ['layer', ['layer:bitmap']],
  ['fill', ['layer:path']],
  ['stroke', ['layer:path']],
  ['path', ['layer:path']],
];

export function workedByFinger() {
  for (const [path, apply] of [
    ['/', 'Apply'],
    ['/ko', '적용'],
  ] as const) {
    test(`all of the ten by a finger, under the photo: ${path}`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await openThings(page, { items: ALL, path });
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const { drag, on } = await hand(page);
      const { editor, column } = ui(page);
      const group = column.locator('[data-area-work]');
      const works = editor.locator('[data-area-works]');
      await page.keyboard.press('m');
      await expect(areaStage(page)).toBeVisible();
      await settle(page);
      if (isPhone(page)) await expect(works).toBeDisabled();
      else await expect(group).toBeVisible();
      await drag([
        [370, 210],
        [510, 350],
      ]);
      await edgeThere(page);
      const mask = await maskOf(page);
      if (isPhone(page)) {
        await expectFingerSized({ works });
        await expectNoHorizontalOverflow(page);
        await on(works);
      }
      await expect(group).toHaveAttribute('data-area-work', 'all');
      await expect(group.locator('[data-work]')).toHaveCount(10);
      await settle(page);
      // Whatever is up stands under the photo.
      const photo = await photoBox(page);
      const up = await column.boundingBox();
      expect(up?.y).toBeGreaterThanOrEqual(photo.top + photo.height - 1);
      await expectFingerSized({
        works: group.locator('[data-work]'),
        line: group.locator('[data-aim]'),
      });
      await expectNoCutText(page);
      await expectNoHorizontalOverflow(page);
      expect(await wrappedLabels(page)).toEqual([]);

      for (const [id, tools] of EACH) {
        await selectionAgain(page);
        // What was said of the last one is over the sheet's foot a while.
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
          timeout: 15_000,
        });
        await on(group.locator(`[data-work="${id}"]`));
        if (id === 'fill' || id === 'stroke') {
          const button = column.getByRole('button', { name: apply });
          await expect(button).toBeVisible();
          await settle(page);
          await expectNoCutText(page);
          expect(await wrappedLabels(page)).toEqual([]);
          await on(button);
        }
        await expect.poll(() => toolsNow(page), id).toEqual(tools);
        await idle(page);
        // Cropped, it is the same place on another canvas.
        if (id !== 'crop') {
          expect((await maskOf(page))?.digest, id).toBe(mask?.digest);
        }
        await page.keyboard.press('ControlOrMeta+z');
        await expect.poll(() => toolsNow(page), id).toEqual([]);
        await idle(page);
      }
    });
  }
}
