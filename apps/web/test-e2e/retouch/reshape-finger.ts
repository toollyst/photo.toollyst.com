import type { Locator, Page } from '@playwright/test';
import { addLayer, box, call } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  pixelPng,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { closeValues, openValues } from '../screens/column';
import { photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { bandsAt, bentDrawn, type ReshapeTool } from './reshape';
import { openPixels, retouched, retouchStage } from './retouch';

/*
 * The tools that move the photo under a finger, for the tablet's and the
 * phone's tests (docs/build/items/S-31.md): all without a key, and every
 * control in reach in both languages.
 */

const SIZE: XY = [600, 400];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

const NAMES = {
  '/': {
    liquify: 'Liquify',
    pins: 'Puppet pins',
    planes: 'Perspective planes',
  },
  '/ko': { liquify: '유동화', pins: '핀', planes: '평면' },
} as const satisfies Record<string, Record<ReshapeTool, string>>;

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

const kept = async (page: Page, kind: string, key: string) =>
  ((await retouched(page)).find((each) => each.kind === kind)?.values[key] ??
    []) as { points: number[]; mode?: string }[];

export function reshapedByFinger(widths: readonly number[]) {
  for (const path of ['/', '/ko'] as const) {
    for (const width of widths) {
      test(`all three by a finger, every control in reach: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        await openPixels(
          page,
          SIZE,
          (x, y) => bandsAt(x * 2, y * 2),
          'bands.png',
          path,
        );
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
            .getByRole('button', { name: names.liquify, exact: true }),
        );
        await expect(retouchStage(page)).toBeVisible();
        expect(await photoBox(page)).toEqual(place);

        const take = async (tool: ReshapeTool) => {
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
        const looked = async (tool: string) => {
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

        await looked('liquify');
        await drag([
          [300, 200],
          [340, 200],
        ]);
        await expect
          .poll(async () => (await kept(page, 'liquify', 'strokes')).length)
          .toBe(1);
        await bentDrawn(page);
        // Put back, by the button beside Done or among the options.
        await on(
          (phone ? editor : column)
            .locator('[data-liquify-back], [data-liquify-way="restore"]')
            .locator('visible=true')
            .first(),
        );
        await drag([
          [300, 200],
          [340, 200],
        ]);
        await expect
          .poll(async () =>
            (await kept(page, 'liquify', 'strokes')).map(({ mode }) => mode),
          )
          .toEqual(['push', 'restore']);
        await bentDrawn(page);

        await take('pins');
        await looked('pins');
        await tap([300, 80]);
        await tap([300, 320]);
        await expect
          .poll(async () => (await kept(page, 'puppet', 'pins')).length)
          .toBe(2);
        await drag([
          [300, 320],
          [360, 300],
        ]);
        await expect
          .poll(async () => (await kept(page, 'puppet', 'pins'))[1]?.points)
          .toHaveLength(4);
        await bentDrawn(page);
        await on(
          (phone ? editor : column)
            .locator('[data-pin-remove]')
            .locator('visible=true')
            .first(),
        );
        await expect
          .poll(async () => (await kept(page, 'puppet', 'pins')).length)
          .toBe(1);

        await take('planes');
        await looked('planes');
        await drag([
          [100, 100],
          [300, 320],
        ]);
        await drag([
          [345, 120],
          [500, 310],
        ]);
        await expect
          .poll(
            async () => (await kept(page, 'perspective-warp', 'planes')).length,
          )
          .toBe(2);
        await on(
          (phone ? editor : column)
            .locator('[data-planes-phase="move"]')
            .locator('visible=true')
            .first(),
        );
        await drag([
          [300, 100],
          [270, 80],
        ]);
        await expect
          .poll(async () => {
            const [quad] = await kept(page, 'perspective-warp', 'warped');
            return quad?.points[2] ?? 1;
          })
          .toBeLessThan(0.47);
        await bentDrawn(page);
        expect(await photoBox(page)).toEqual(place);
      });

      test(`a picture bent by a finger: ${path}, ${width} px wide`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        const height = page.viewportSize()?.height ?? 800;
        await page.setViewportSize({ width, height });
        await openPixels(
          page,
          SIZE,
          (x, y) => bandsAt(x * 2, y * 2),
          'bands.png',
          path,
        );
        const { photos } = (await call(page, 'list_photos')) as {
          photos: { photoId: string }[];
        };
        const [{ photoId }] = photos;
        const other = (await call(page, 'open_image', {
          name: 'other.png',
          mimeType: 'image/png',
          data: pixelPng(400, 300, (x, y) => [
            (x * 7) % 256,
            (y * 5) % 256,
            90,
          ]).toString('base64'),
          photoId: null,
        })) as { photoId: string };
        await call(page, 'show', { what: 'photo', photoId });
        const { stepId } = await addLayer(page, 'layer:image', {
          photos: [other.photoId],
          fit: 'stretch',
          placement: box(0.3, 0.3, 0.4, 0.4),
        });
        await call(page, 'select', { photoId: null, id: stepId, same: null });
        // What an agent opened is said over the bottom of the page.
        await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
          timeout: 15_000,
        });
        await settle(page);
        const { column } = ui(page);
        const { on, tap, drag } = await hand(page);
        const placed = async () =>
          (await retouched(page)).find(({ id }) => id === stepId)?.values
            .placement as { corners?: number[]; warp?: { rows: number } };
        await openValues(page);
        await on(column.locator('[data-bend="corners"]'));
        await expect(page.locator('[data-corners-stage]')).toBeVisible();
        await settle(page);
        // Beside the corners, nothing: the picture stays picked.
        await tap([300, 60]);
        await expect(page.locator('[data-corners-stage]')).toBeVisible();
        await drag([
          [420, 120],
          [400, 150],
        ]);
        await expect.poll(async () => (await placed()).corners?.length).toBe(8);
        await openValues(page);
        await fits(
          page,
          { options: column.locator('[data-bar] button:not([disabled])') },
          'corners, its options',
        );
        await settle(page);
        await on(column.locator('[data-corners-remove]'));
        await expect
          .poll(async () => (await placed()).corners?.length)
          .toBeUndefined();
      });
    }
  }
}
