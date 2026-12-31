import type { Page } from '@playwright/test';
import { addLayer, call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  stubPaper,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { expectFingerSized } from '../polish';
import { retouched } from '../retouch/retouch';
import { openValues } from '../screens/column';
import { blank } from '../selection/area-draw';
import { hand } from '../selection/area-finger';
import { own, SIZE, takeOther } from './pen-finger';

/*
 * A gradient dragged with a finger, and what a fill is made of, for the
 * tablet's and the phone's tests (docs/build/items/S-54.md).
 */

/** A box 150–450 by 100–300 px. */
async function withBox(page: Page, path: string, fillStyle: string) {
  await stubPaper(page);
  await start(page, path);
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
  await expect(page.locator('[data-slot="toast"]')).toHaveCount(0, {
    timeout: 15_000,
  });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff8800',
    fillEnd: '#0033cc',
    fillStyle,
    strokeWidth: 0,
    placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
  });
  const id = String(stepId);
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
  return id;
}

const fits = async (page: Page, where: string) => {
  await settle(page);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, where);
  expect(await wrappedLabels(page), where).toEqual([]);
};

export function gradientByFinger() {
  test('a finger drags a gradient’s line, puts a color on it and takes it away', async ({
    page,
  }) => {
    const id = await withBox(page, '/', 'gradient');
    const finger = await hand(page);
    const { touch, on, spot, lift, tap } = finger;
    await on(
      ui(page)
        .editor.getByRole('button', { name: 'Brush', exact: true })
        .first(),
    );
    await takeOther(page, finger, 'Gradient on the photo');
    await fits(page, 'line');
    await expectFingerSized({
      options: own(page).locator('button:visible:not([style])'),
    });
    const values = async () =>
      (await retouched(page)).find((each) => each.id === id)?.values as Record<
        string,
        unknown
      >;
    // Its end is taken from beside it, and goes up by as much as the finger.
    await touch('touchStart', [await spot(306, 296)]);
    for (const y of [270, 240, 200]) {
      await touch('touchMove', [await spot(300, y)]);
    }
    await expect(page.locator('[data-loupe]')).toBeVisible();
    await lift([await spot(300, 200)]);
    await expect
      .poll(async () => Math.round(Number((await values()).fillTo) / 5) * 5)
      .toBe(50);
    await tap([300, 150]);
    await expect
      .poll(async () => ((await values()).fillStops as unknown[]).length)
      .toBe(1);
    await expect(
      own(page)
        .getByRole('button', { name: /^Color 2/ })
        .first(),
    ).toBeVisible();
  });

  test('in Korean every kind of fill and its colors stand in one line', async ({
    page,
  }) => {
    await withBox(page, '/ko', 'solid');
    const column = await openValues(page);
    const fill = column.locator('[data-fill]');
    await expect(fill).toBeVisible();
    for (const kind of ['solid', 'gradient', 'radial', 'freeform', 'pattern']) {
      await fill.locator(`[data-kind="${kind}"]`).click();
      await expect(fill).toHaveAttribute('data-fill', kind);
      await fits(page, kind);
      await expectFingerSized({
        [kind]: fill.locator('button:visible:not([style])'),
      });
    }
  });

  test('in Korean more fills, effects and styles stand in one line, and a finger puts them in order', async ({
    page,
  }) => {
    const id = await withBox(page, '/ko', 'solid');
    const column = await openValues(page);
    const look = column.locator('[data-appearance]');
    const { touch, lift } = await hand(page);
    await look.locator('[data-add-look="stroke"]').click();
    await fits(page, 'outline');
    await expectFingerSized({
      outline: look.locator('button:visible:not([style])'),
    });
    await look.locator('[data-add-look="fill"]').click();
    await fits(page, 'fill');
    await look.locator('[aria-expanded="true"]').click();
    const from = await look.locator('[data-grip]').nth(0).boundingBox();
    const to = await look.locator('[data-grip]').nth(2).boundingBox();
    if (!from || !to) throw new Error('no grips');
    const x = from.x + from.width / 2;
    await touch('touchStart', [{ x, y: from.y + 22 }]);
    for (const by of [0.3, 0.6, 1]) {
      const y = from.y + 22 + (to.y - from.y) * by;
      await touch('touchMove', [{ x, y }]);
    }
    await lift([{ x, y: to.y + 22 }]);
    await expect
      .poll(async () => {
        const layer = (await retouched(page)).find((each) => each.id === id);
        const list = layer?.values.appearance as Record<string, unknown>[];
        return list.map(({ type, behind }) => [type, behind]);
      })
      .toEqual([
        ['stroke', true],
        ['fill', true],
      ]);

    const effects = column.locator('[data-effects]');
    for (const type of ['transform', 'scribble', 'free-distort']) {
      await effects.getByRole('button', { name: '효과 추가' }).click();
      await page.locator(`[data-add-effect="${type}"]`).click();
      await fits(page, type);
    }
    await expectFingerSized({
      effects: effects.locator('button:visible:not([style])'),
    });
    const styles = column.locator('[data-styles]');
    await styles.locator('[data-keep-style]').click();
    await fits(page, 'style');
    await expectFingerSized({
      styles: styles.locator('button:visible:not([style])'),
    });
  });

  test('in Korean swatches, recoloring and what a mesh asks stand in one line', async ({
    page,
  }) => {
    test.slow();
    await withBox(page, '/ko', 'gradient');
    const column = await openValues(page);
    await column.locator('[data-feature="create-gradient-mesh"]').click();
    await fits(page, 'mesh');
    await column.getByRole('button', { name: '뒤로', exact: true }).click();
    await column.locator('[data-recolor-this]').click();
    const recolor = column.locator('[data-recolor]');
    await recolor.getByRole('spinbutton', { name: '색상' }).fill('60');
    await fits(page, 'recolor');
    await expectFingerSized({
      recolor: recolor.locator('button:visible:not([style])'),
    });
    await column.getByRole('button', { name: '뒤로', exact: true }).click();
    // From the picker of any color, once there is a swatch.
    await column.locator('[data-gradient] [data-color]').click();
    const picker = page.locator('[data-color-picker]');
    await picker.getByRole('button', { name: '이 색을 견본으로' }).click();
    await fits(page, 'picker');
    await picker.getByRole('button', { name: '견본 고치기' }).click();
    await expect(picker).toHaveCount(0);
    await expect(column.locator('[data-color-guide]')).toBeVisible();
    await column
      .getByRole('region', { name: '견본', exact: true })
      .getByRole('button')
      .first()
      .click();
    await column
      .locator('[data-color-guide]')
      .getByRole('button', { name: '묶음으로 저장' })
      .click();
    await fits(page, 'swatches');
    await expectFingerSized({
      swatch: column.locator('[data-swatch] button:visible:not([style])'),
      guide: column.locator('[data-color-guide] button:visible:not([style])'),
    });
  });
}
