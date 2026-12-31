import type { StandInFace } from '@photo/engine/testing';
import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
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
import { someone, startWithPeople } from './people';
import { retouched } from './retouch';

/*
 * The face tool and the body tool under a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-32.md): the points on a face as far apart
 * as a finger needs, and every control in reach in both languages.
 */

const TWO: StandInFace[] = [
  { x: 0.28, y: 0.4, size: 0.22 },
  { x: 0.72, y: 0.4, size: 0.22 },
];
const NAMES = {
  '/': {
    liquify: 'Liquify',
    faces: 'Reshape a face',
    bodies: 'Reshape a body',
  },
  '/ko': { liquify: '유동화', faces: '얼굴 다듬기', bodies: '몸 다듬기' },
} as const;

const handle = (page: Page, id: string) =>
  page.locator(`[data-handle="${id}"]`);

const valuesOf = async (page: Page, kind: string) =>
  (await retouched(page)).find((each) => each.kind === kind)?.values;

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

export function peopleByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`a face and a body by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        const phone = width < 640;
        await startWithPeople(page, TWO, undefined, path);
        await openWithPicker(page, [someone(TWO).file]);
        await settle(page);
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
          timeout: 15_000,
        });
        const { editor, column } = ui(page);
        const { on, touch } = await hand(page);
        const names = NAMES[path];
        const place = await photoBox(page);
        await on(
          editor
            .getByRole('toolbar', { name: /^(Photo tools|사진 도구)$/ })
            .getByRole('button', { name: names.liquify, exact: true }),
        );
        const take = async (tool: 'faces' | 'bodies') => {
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
          // Whatever is held, the photo stays where it is.
          expect(await photoBox(page)).toEqual(place);
        };
        const looked = async (what: string) => {
          if (phone) {
            await fits(
              page,
              {
                row: editor
                  .locator('[data-phone-floor] [data-bar]')
                  .getByRole('button'),
              },
              `${what}, its row`,
            );
            await on(
              editor.getByRole('button', { name: /^(Options|옵션)$/ }).last(),
            );
            await expect(column).toBeVisible();
          }
          await fits(
            page,
            {
              options: column.locator(
                '[data-bar] button:not([disabled], [class*="after:-inset-3"])',
              ),
            },
            `${what}, its options`,
          );
        };
        /** The finger put on a point, moved by that much, and up; how far the point is from it before it goes up. */
        const dragged = async (id: string, by: XY) => {
          const middle = async () => {
            const box = await handle(page, id).boundingBox();
            if (!box) throw new Error(`no ${id}`);
            return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          };
          const from = await middle();
          await touch('touchStart', [from]);
          for (let i = 1; i <= 5; i++) {
            await touch('touchMove', [
              { x: from.x + (by[0] * i) / 5, y: from.y + (by[1] * i) / 5 },
            ]);
          }
          const at = await middle();
          await touch('touchEnd', []);
          await settle(page);
          return Math.hypot(at.x - from.x - by[0], at.y - from.y - by[1]);
        };

        await take('faces');
        await expect(page.locator('[data-person]')).toHaveCount(2);
        await on(page.locator('[data-person="1"]'));
        await expect(handle(page, 'chin')).toBeVisible();
        const all = await page.locator('[data-handle]').evaluateAll((each) =>
          each.map((one) => {
            const box = one.getBoundingClientRect();
            return [box.x + box.width / 2, box.y + box.height / 2];
          }),
        );
        for (const [i, [x, y]] of all.entries()) {
          for (const [left, top] of all.slice(i + 1)) {
            expect(Math.hypot(x - left, y - top)).toBeGreaterThan(43);
          }
        }
        await looked('a face');
        for (const part of ['eyes', 'nose', 'mouth', 'skin']) {
          await on(column.locator(`[data-face-part="${part}"]`));
          await fits(
            page,
            {
              options: column.locator(
                '[data-bar] button:not([disabled], [class*="after:-inset-3"])',
              ),
            },
            `a face, its ${part}`,
          );
        }
        await on(column.locator('[data-face-part="face"]'));
        if (phone) await closeValues(page);
        await settle(page);
        expect(await dragged('chin', [0, 3])).toBeLessThan(3);
        await expect
          .poll(async () => (await valuesOf(page, 'face'))?.chin)
          .toBeGreaterThan(5);

        await take('bodies');
        await expect(page.locator('[data-handle]').first()).toBeVisible();
        await looked('a body');
        if (phone) await closeValues(page);
        await settle(page);
        expect(await dragged('legs', [0, 8])).toBeLessThan(3);
        await expect
          .poll(async () => (await valuesOf(page, 'body'))?.legs)
          .toBeGreaterThan(3);
        expect(await photoBox(page)).toEqual(place);
      });
    }
  }
}
