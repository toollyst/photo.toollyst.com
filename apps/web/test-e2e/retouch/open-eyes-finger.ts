import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { closeValues } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { type Drawn, picture, showPhoto, startWithEyes } from './eyes';
import { retouched } from './retouch';

/*
 * The eyes of someone who blinked, from another photo of theirs, by a finger,
 * for the tablet's and the phone's tests (docs/build/items/N-04.md): the
 * photos of them in reach in both languages, one tap puts the eyes there.
 */

const SIZE: XY = [900, 600];
const BLINKED: Drawn[] = [
  { who: 'ann', x: 0.3, y: 0.5, size: 0.3, closed: true },
  { who: 'bo', x: 0.72, y: 0.5, size: 0.3 },
];
const NAMES = {
  '/': { liquify: 'Liquify', faces: 'Reshape a face' },
  '/ko': { liquify: '유동화', faces: '얼굴 다듬기' },
} as const;

/** Everything shown fits, is one line, and is sized for a finger, light and dark. */
async function fits(page: Page, controls: Record<string, Locator>) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await settle(page);
    await expectFingerSized(controls);
    await expectNoCutText(page, colorScheme);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page)).toEqual([]);
  }
}

export function openEyesByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`open eyes by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        const phone = width < 640;
        await startWithEyes(page, path);
        await openWithPicker(page, [
          picture('both.png', BLINKED, SIZE),
          picture(
            LONG_NAME,
            [{ who: 'ann', x: 0.55, y: 0.45, size: 0.38 }],
            SIZE,
          ),
          // Few pixels of her: said under it.
          picture('far.png', [{ who: 'ann', x: 0.5, y: 0.5, size: 0.1 }], SIZE),
        ]);
        await showPhoto(page, 'both.png');
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
          timeout: 15_000,
        });
        const { editor, column } = ui(page);
        const { on } = await hand(page);
        const place = await photoBox(page);
        const { liquify, faces } = NAMES[path];
        await on(
          editor
            .getByRole('toolbar', { name: /^(Photo tools|사진 도구)$/ })
            .getByRole('button', { name: liquify, exact: true }),
        );
        if (phone) {
          await on(editor.locator('[data-group-menu]'));
          await on(
            page.getByRole('menuitemradio', { name: faces, exact: true }),
          );
          await expect(page.getByRole('menu')).toHaveCount(0);
        } else await on(column.locator('[data-group-tool="faces"]'));
        await expect(page.locator('[data-person]')).toHaveCount(2, {
          timeout: 20_000,
        });
        await on(page.locator('[data-person="0"]'));
        if (phone) {
          await on(
            editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
          );
          await expect(column).toBeVisible();
        }
        const eyes = column.locator('[data-open-eyes="shut"]');
        await expect(eyes.locator('[data-eyes-from]')).toHaveCount(2, {
          timeout: 20_000,
        });
        await fits(page, {
          buttons: eyes.locator(
            'button:not([disabled], [class*="after:-inset-3"])',
          ),
        });
        await on(eyes.locator('[data-eyes-from]').first());
        await expect(
          column.locator('[data-eyes-from][aria-pressed="true"]'),
        ).toHaveCount(1, { timeout: 20_000 });
        await on(column.locator('[data-own-eyes]'));
        await expect
          .poll(async () =>
            (await retouched(page)).filter(({ kind }) => kind === 'patch'),
          )
          .toEqual([]);
        if (phone) await closeValues(page);
        await settle(page);
        expect(await photoBox(page)).toEqual(place);
      });
    }
  }
}
