import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  stubEraseModel,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import {
  drawn,
  openPixels,
  retouched,
  retouchStage,
  wallAt,
} from '../retouch/retouch';
import { closeValues } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { edgeThere, selectArea } from '../selection/selection';

/*
 * What is selected moved and copied by a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-29.md): taken up, put down, sized and
 * mirrored, every control in reach in both languages, the photo in its place.
 */

const SIZE: XY = [600, 400];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

/** Everything shown fits, is one line, and is sized for a finger, light and dark. */
async function fits(page: Page, controls: Locator, where: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await settle(page);
    await expectFingerSized({ [where]: controls });
    await expectNoCutText(page, `${where}, ${colorScheme}`);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page), where).toEqual([]);
  }
}

const lift = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => kind === 'patch')?.values;

export function movedByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`moved, sized and mirrored by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        await stubEraseModel(page);
        await openPixels(page, SIZE, wallAt, 'wall.png', path);
        await selectArea(page, { kind: 'ellipse', xy: [0.4, 0.35, 0.2, 0.3] });
        await edgeThere(page);
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
          timeout: 15_000,
        });
        const { editor, column } = ui(page);
        const { on, drag } = await hand(page);
        const phone = isPhone(page);
        const place = await photoBox(page);

        await on(
          editor
            .getByRole('toolbar', { name: /^(Photo tools|사진 도구)$/ })
            .getByRole('button', { name: /^(Erase|지우기)$/ }),
        );
        await expect(retouchStage(page)).toBeVisible();
        if (phone) {
          await on(editor.locator('[data-group-menu]'));
          await on(page.getByRole('menuitemradio', { name: /^(Patch|패치)$/ }));
          await expect(page.getByRole('menu')).toHaveCount(0);
        } else await on(column.locator('[data-group-tool="patch"]'));
        if (phone) await on(editor.locator('[data-patch-modes]'));
        await on(page.locator('[data-patch-mode="move"]').last());
        if (phone) await expect(page.getByRole('menu')).toHaveCount(0);
        const box = page.locator('[data-lift]').getByRole('button');
        await expect(box).toBeVisible();
        // It glides back as the sheet goes.
        await expect.poll(() => photoBox(page)).toEqual(place);

        await drag([
          [SIZE[0] / 2, SIZE[1] / 2],
          [SIZE[0] / 2 - 120, SIZE[1] / 2 - 40],
        ]);
        await expect
          .poll(() => lift(page))
          .toMatchObject({
            mode: 'move',
            byX: -30,
            byY: -10,
          });
        await drawn(page);
        // The sheet gone, the photo glides back.
        await expect.poll(() => photoBox(page)).toEqual(place);
        // The line round what was selected isn't left where that was.
        await expect(page.locator('[data-selection-edge]')).toBeHidden();

        if (phone) {
          await fits(
            page,
            editor
              .locator('[data-phone-floor] [data-bar], [data-bar]')
              .first()
              .getByRole('button'),
            'the row',
          );
          await on(
            editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
          );
          await expect(column).toBeVisible();
        }
        await fits(
          page,
          column.locator(
            '[data-bar] button:not([disabled], [class*="after:-inset-3"])',
          ),
          'the options',
        );
        // The photo's own texture over what the model draws: a line of it.
        const texture = column
          .locator('[data-value]')
          .filter({ hasText: /Texture from around|둘레의 결/ });
        await texture.scrollIntoViewIfNeeded();
        await expect(texture.getByRole('spinbutton')).toHaveValue('100');
        await on(column.locator('[data-lift-flip="across"]'));
        await expect.poll(async () => (await lift(page))?.scaleX).toBe(-100);
        await on(column.locator('[data-patch-mode="extend"]'));
        await expect.poll(async () => (await lift(page))?.mode).toBe('extend');
        if (phone) await closeValues(page);
        await drawn(page);
        // It glides back as the sheet goes.
        await expect.poll(() => photoBox(page)).toEqual(place);
      });
    }
  }
}
