import type { Locator, Page } from '@playwright/test';
import { undo } from '../engine/agent';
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
import { closeValues } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { drawn, openPixels, retouched, retouchStage, wallAt } from './retouch';

/*
 * Where the stamp copies from, and the plane it goes along, by a finger,
 * for the tablet's and the phone's tests (docs/build/items/S-29.md): places
 * put, picked and mirrored, the stroke after, the wall's four corners.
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

const clones = async (page: Page) =>
  (await retouched(page)).filter(({ kind }) => kind === 'clone');

export function sourcedByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`the stamp's places, a stroke after, and a wall's corners by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        await stubEraseModel(page);
        await openPixels(page, SIZE, wallAt, 'wall.png', path);
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
          timeout: 15_000,
        });
        const { editor, column } = ui(page);
        const { on, tap, drag } = await hand(page);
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
          await on(
            page.getByRole('menuitemradio', {
              name: /^(Clone stamp|복제 도장)$/,
            }),
          );
          await expect(page.getByRole('menu')).toHaveCount(0);
        } else await on(column.locator('[data-group-tool="clone"]'));

        /** The options, looked at and pressed: a phone's come over its row. */
        const inOptions = async (within: () => Promise<void>) => {
          if (phone) {
            await on(
              editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
            );
            await expect(column).toBeVisible();
            await settle(page);
          }
          await within();
          if (phone) await closeValues(page);
          await settle(page);
          expect(await photoBox(page)).toEqual(place);
        };
        const pressed = column.locator(
          '[data-bar] button:not([disabled], [class*="after:-inset-3"])',
        );
        const from = async (at: XY) => {
          await on(
            (phone ? editor : column)
              .locator('[data-source-set]:not([inert] *)')
              .first(),
          );
          await tap(at);
        };

        await from([100, 300]);
        await from([500, 300]);
        await inOptions(async () => {
          await expect(column.locator('[data-source]')).toHaveCount(2);
          await fits(page, pressed, 'two sources');
          // The first again, mirrored.
          await on(column.locator('[data-source="1"]'));
          await expect(column.locator('[data-source="1"]')).toHaveAttribute(
            'aria-pressed',
            'true',
          );
          await on(column.locator('[data-source-flip="across"]'));
        });
        await drag([
          [150, 100],
          [200, 110],
        ]);
        await expect.poll(() => clones(page)).toHaveLength(1);
        const [{ strokes }] = await clones(page);
        expect(strokes[0].from?.x).toBeCloseTo(100 / SIZE[0], 1);
        expect(strokes[0].fromTransform).toMatchObject({ width: -100 });
        await drawn(page);

        // The stroke itself, after: turned back, and larger.
        await inOptions(async () => {
          await on(column.locator('[data-stroke-scope="this"]'));
          await fits(page, pressed, 'a stroke’s own');
          await on(column.locator('[data-source-flip="across"]'));
          await expect
            .poll(
              async () =>
                (await clones(page))[0].strokes[0].fromTransform?.width ?? 100,
            )
            .toBe(100);
          await on(column.locator('[data-stroke-scope="next"]'));
        });
        await drawn(page);

        // A wall: its corners are the finger's too.
        await undo(page);
        await inOptions(async () => {
          await on(column.locator('[data-plane-switch]'));
          await fits(page, pressed, 'a plane');
        });
        const corners = page.locator('[data-plane-corner]');
        await expect(corners).toHaveCount(4);
        await expectFingerSized({ corners });
        const [[left, top], [right]] = await corners.evaluateAll((all) =>
          all.map((each) => [
            Number.parseFloat((each as HTMLElement).style.left) / 100,
            Number.parseFloat((each as HTMLElement).style.top) / 100,
          ]),
        );
        await drag([
          [right * SIZE[0], top * SIZE[1]],
          [right * SIZE[0] - 30, top * SIZE[1] + 40],
        ]);
        await expect
          .poll(() =>
            corners.nth(1).evaluate((at) => (at as HTMLElement).style.top),
          )
          .not.toBe(`${top * 100}%`);
        await from([left * SIZE[0] + 60, 200]);
        await drag([
          [320, 200],
          [340, 210],
        ]);
        // Its top edge goes down as far as the corner was taken.
        await expect
          .poll(async () => (await clones(page)).at(-1)?.values.planeTop)
          .toMatchObject({
            y1: expect.closeTo(top, 2),
            y2: expect.closeTo(top + 40 / SIZE[1], 1),
          });
        await drawn(page);
        expect(await photoBox(page)).toEqual(place);
      });
    }
  }
}
