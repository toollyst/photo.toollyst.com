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
import { closeValues } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import {
  drawn,
  openPixels,
  type RetouchTool,
  retouched,
  retouchStage,
  wallAt,
} from './retouch';

/*
 * The retouching tools under a finger, for the tablet's and the phone's
 * tests (docs/build/items/S-30.md): all five without a key, a source put by
 * a press after its button, and every control in reach in both languages.
 */

const SIZE: XY = [600, 400];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

const NAMES = {
  '/': {
    erase: 'Erase',
    heal: 'Heal',
    clone: 'Clone stamp',
    patch: 'Patch',
    dodge: 'Dodge and burn',
    rub: 'Rubbing',
  },
  '/ko': {
    erase: '지우기',
    heal: '복구',
    clone: '복제 도장',
    patch: '패치',
    dodge: '닷지·번',
    rub: '문지르기',
  },
} as const satisfies Record<string, Record<RetouchTool, string>>;

/** Everything shown fits, is one line, and is sized for a finger, light and dark. */
async function fits(
  page: Page,
  controls: Record<string, Locator>,
  where: string,
) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await settle(page);
    await expectFingerSized(controls);
    await expectNoCutText(page, `${where}, ${colorScheme}`);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page), where).toEqual([]);
  }
}

const kinds = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);
const strokesOf = async (page: Page, kind: string) =>
  (await retouched(page)).find((each) => each.kind === kind)?.strokes ?? [];

export function retouchedByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`all five by a finger, every control in reach: ${path}, ${width} px wide`, async ({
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
        const names = NAMES[path];
        const phone = isPhone(page);
        const place = await photoBox(page);
        await on(
          editor
            .getByRole('toolbar', { name: /^(Photo tools|사진 도구)$/ })
            .getByRole('button', { name: names.erase, exact: true }),
        );
        await expect(retouchStage(page)).toBeVisible();
        expect(await photoBox(page)).toEqual(place);

        const take = async (tool: RetouchTool) => {
          if (phone) {
            await on(editor.locator('[data-group-menu]'));
            await on(
              page.getByRole('menuitemradio', {
                name: names[tool],
                exact: true,
              }),
            );
            await expect(page.getByRole('menu')).toHaveCount(0);
          } else await on(column.locator(`[data-group-tool="${tool}"]`));
          await settle(page);
          expect(await photoBox(page)).toEqual(place);
        };
        const row = editor.locator('[data-phone-floor] [data-bar], [data-bar]');
        /** The row of a tool, and all of its options. */
        const looked = async (tool: RetouchTool) => {
          if (phone) {
            await fits(
              page,
              { row: row.first().getByRole('button') },
              `${tool}, its row`,
            );
            await on(
              editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
            );
            await expect(column).toBeVisible();
          }
          await fits(
            page,
            // A ? is drawn small, with 44 px around it to press (RT-118).
            {
              options: column.locator(
                '[data-bar] button:not([disabled], [class*="after:-inset-3"])',
              ),
            },
            `${tool}, its options`,
          );
          if (phone) await closeValues(page);
          await settle(page);
        };

        await looked('erase');
        await drag([
          [420, 300],
          [470, 300],
        ]);
        await expect.poll(() => kinds(page)).toEqual(['inpaint']);
        await drawn(page);

        await take('heal');
        await looked('heal');
        await tap([300, 200]);
        await expect
          .poll(async () => (await strokesOf(page, 'heal')).length)
          .toBe(1);
        await drawn(page);

        // Where to copy from: the button, then the place.
        await take('clone');
        await looked('clone');
        const set = (phone ? editor : column)
          .locator('[data-source-set]:not([inert] *)')
          .first();
        await on(set);
        await expect(set).toHaveAttribute('aria-pressed', 'true');
        await tap([100, 300]);
        await expect(set).toHaveAttribute('aria-pressed', 'false');
        expect(await strokesOf(page, 'clone')).toHaveLength(0);
        await drag([
          [150, 100],
          [200, 110],
        ]);
        await expect
          .poll(async () => (await strokesOf(page, 'clone'))[0]?.from?.y ?? 0)
          .toBeGreaterThan(0.7);
        await drawn(page);

        await take('dodge');
        await looked('dodge');
        await drag([
          [500, 100],
          [550, 120],
        ]);
        await expect
          .poll(async () => (await strokesOf(page, 'dodge')).length)
          .toBe(1);
        await drawn(page);

        await take('rub');
        await looked('rub');
        await drag([
          [500, 180],
          [560, 200],
        ]);
        await expect
          .poll(async () => (await strokesOf(page, 'rub')).length)
          .toBe(1);
        await drawn(page);

        await take('patch');
        await looked('patch');
        await drag([
          [280, 180],
          [320, 180],
          [320, 220],
          [280, 220],
          [280, 184],
        ]);
        await drag([
          [300, 200],
          [380, 240],
        ]);
        await expect.poll(() => kinds(page)).toContain('patch');
        await drawn(page);

        // And taken back, by the button beside Done or among the options.
        await take('dodge');
        const back = (phone ? editor : column)
          .locator('[data-retouch-back], [data-retouch-way="back"]')
          .locator('visible=true')
          .first();
        await on(back);
        await drag([
          [490, 95],
          [560, 125],
        ]);
        // All of it, or the part it went over.
        await expect
          .poll(async () => {
            const strokes = await strokesOf(page, 'dodge');
            return !strokes.length || strokes.at(-1)?.erase === true;
          })
          .toBe(true);
        expect(await photoBox(page)).toEqual(place);
      });
    }
  }
}
