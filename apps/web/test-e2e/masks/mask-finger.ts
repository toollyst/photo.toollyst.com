import type { Locator, Page } from '@playwright/test';
import {
  addLayer,
  call,
  colorsAt,
  openImage,
  setValues,
  start,
} from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  settle,
  solidPhoto,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { contrastsOnScreen, expectFingerSized } from '../polish';
import { closeValues } from '../screens/column';
import { areaStage, blank, photoBox, type XY } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { openThings } from '../selection/find';
import { agentOnMask, parts, rested, rowMask, undos } from './mask';
import { maskBox, maskedWhite, others, shows } from './mask-move';

/*
 * A layer's mask by a finger, for the tablet's and the phone's tests
 * (docs/build/items/S-24.md): painted, put together and switched off in both
 * languages, all of it in reach, and read over a bright photo zoomed in.
 */

const ALL = ['cutout', 'sky', 'depth', 'objects', 'people', 'erase'];
const [W, H] = [600, 400];
const at = ([x, y]: XY): XY => [(x + 0.5) / W, (y + 0.5) / H];
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

/** Everything shown fits, is one line, and is sized for a finger. */
async function fits(page: Page, controls: Record<string, Locator>) {
  await settle(page);
  await expectFingerSized(controls);
  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);
  expect(await wrappedLabels(page)).toEqual([]);
}

export function maskedByFinger() {
  for (const path of ['/', '/ko']) {
    test(`painted, a part put in and switched off by a finger: ${path}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await openThings(page, { items: ALL, path });
      await addLayer(page, 'layer:adjust', { exposure: -60 });
      await rested(page);
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const phone = isPhone(page);
      const { drag, on } = await hand(page);
      const { editor, column } = ui(page);
      const place = await photoBox(page);
      await on(editor.locator('[data-on-area="mask"]:not([inert] *)'));
      await expect(areaStage(page)).toBeVisible();
      expect(await photoBox(page)).toEqual(place);
      const [dark] = await colorsAt(page, [at([300, 200])]);
      const before = await undos(page);
      const ways = editor.locator('[data-mask-way]:not([inert] *)');
      await fits(page, { ways });
      // Shown where the finger went, and nowhere else any more.
      await drag([
        [280, 200],
        [320, 200],
      ]);
      await expect.poll(() => undos(page)).toBe(before + 1);
      await rested(page);
      const [painted, far] = await colorsAt(page, [
        at([300, 200]),
        at([300, 380]),
      ]);
      expect(painted).toEqual(dark);
      expect(far).toEqual([255, 255, 255]);

      // The parts: in the sheet of a phone, beside the photo's values else.
      const sheet = editor.locator('[data-mask-sheet]:not([inert] *)');
      if (phone) {
        await fits(page, { sheet });
        await on(sheet);
      }
      await expect(column).toBeVisible();
      await expect(parts(page)).toHaveCount(1);
      const add = column.locator('[data-add-part]');
      const all = column.locator('[data-mask-off], [data-mask-invert]');
      await fits(page, { add, all });
      await on(add);
      const linear = page.locator('[data-add="linear"]');
      await expect(linear).toBeVisible();
      await fits(page, {
        adds: page.locator('[data-add]'),
        ops: page.getByRole('dialog').locator('[data-op]').first(),
      });
      await on(linear);
      await expect(parts(page)).toHaveCount(2);
      await rested(page);
      await fits(page, { rows: parts(page).locator('button') });
      const off = column.locator('[data-mask-off]');
      await on(off);
      await expect(off).toHaveAttribute('aria-pressed', 'true');
      await rested(page);
      expect((await colorsAt(page, [at([300, 380])]))[0]).toEqual(dark);
      await closeValues(page);
      if (phone) {
        await on(
          page
            .locator('[data-phone-floor]')
            .getByRole('button', { name: /^(Done|완료)$/ }),
        );
        await expect(areaStage(page)).toHaveCount(0);
        await settle(page);
        expect(await photoBox(page)).toEqual(place);
      }
    });
  }

  for (const path of ['/', '/ko']) {
    test(`all of a mask moved by a finger, its layer staying: ${path}`, async ({
      page,
    }) => {
      await maskedWhite(page, path);
      const was = await shows(page);
      const { drag, on } = await hand(page);
      const { editor, column } = ui(page);
      await on(editor.locator('[data-on-area="mask"]:not([inert] *)'));
      if (isPhone(page)) {
        await on(editor.locator('[data-mask-sheet]:not([inert] *)'));
      }
      const move = column.locator('[data-mask-move]');
      await on(move);
      await expect(maskBox(page)).toBeVisible();
      await fits(page, { move, tied: column.locator('[data-mask-tied]') });
      await closeValues(page);
      const before = await undos(page);
      await drag([
        [150, 200],
        [190, 230],
      ]);
      await expect.poll(() => undos(page)).toBe(before + 1);
      // A finger's first pixels tell what it is: not all of them move it.
      const near = async (): Promise<number> => {
        const apart: number[] = [];
        for (let dx = 24; dx <= 44; dx += 4) {
          for (let dy = 18; dy <= 34; dy += 4) {
            apart.push(others(await shows(page, [dx, dy]), was));
          }
        }
        return Math.min(...apart);
      };
      expect(await near()).toBeLessThan(40);
    });
  }

  test('a mask put on, switched off and taken away moves no row and no name of the list', async ({
    page,
  }) => {
    await start(page);
    await blank(page, W, H, '#808080');
    const text = (await addLayer(page, 'layer:text', { text: 'HI' })) as {
      layerId: string;
    };
    await call(page, 'layer', {
      photoId: null,
      id: text.layerId,
      action: 'rename',
      with: null,
      name: LONG_NAME.slice(0, 60),
    });
    await addLayer(page, 'layer:selective-color', {});
    const { stepId } = (await addLayer(page, 'layer:adjust', {
      exposure: 40,
    })) as { stepId: string };
    await rested(page);
    const list = isPhone(page)
      ? page.getByRole('dialog', { name: 'Layers' })
      : page.getByRole('navigation', { name: 'Layers' });
    if (isPhone(page)) {
      await ui(page).editor.getByRole('button', { name: 'Layers' }).tap();
      await expect(list).toBeVisible();
      await settle(page);
    }
    const rows = () =>
      list.getByRole('listitem').evaluateAll((all) =>
        all.map((row) =>
          [row, row.querySelector('button > span:last-child') ?? row].map(
            (each) => {
              const { left, top, width, height } = each.getBoundingClientRect();
              return [left, top, width, height];
            },
          ),
        ),
      );
    const before = await rows();
    expect(before).toHaveLength(4);
    const picture = rowMask(page, /^Mask of/);
    await setValues(page, stepId, { mask: 'linear' });
    await expect(picture).toHaveAttribute('data-row-mask', 'on');
    expect(await rows()).toEqual(before);
    await agentOnMask(page, stepId, 'off');
    await expect(picture).toHaveAttribute('data-row-mask', 'off');
    expect(await rows()).toEqual(before);
    await agentOnMask(page, stepId, 'take_out');
    await expect(picture).toHaveCount(0);
    expect(await rows()).toEqual(before);
    await expectNoCutText(page);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`over a bright photo zoomed in, what stands on it is read: ${theme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme });
      await start(page);
      await openImage(
        page,
        solidPhoto('bright.png', 2000, 3000, [245, 245, 240]),
      );
      await addLayer(page, 'layer:adjust', { exposure: 0 });
      await rested(page);
      for (let i = 0; i < 6; i++) await page.keyboard.press('ControlOrMeta+=');
      await settle(page);
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const floor = isPhone(page)
        ? page.locator('[data-phone-floor]')
        : ui(page).dock;
      const { on } = await hand(page);
      const mask = ui(page).editor.locator(
        '[data-on-area="mask"]:not([inert] *)',
      );
      for (const held of [false, true]) {
        if (held) {
          await on(mask);
          await expect(areaStage(page)).toBeVisible();
          await settle(page);
        }
        const read = await contrastsOnScreen(page, floor);
        // A tablet's dock is signs alone.
        if (isPhone(page)) expect(read.length).toBeGreaterThan(held ? 3 : 1);
        expect(read.filter(({ ratio }) => ratio < 4.5)).toEqual([]);
      }
    });
  }
}
