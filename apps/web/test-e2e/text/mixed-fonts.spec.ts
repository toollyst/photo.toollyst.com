import type { Page } from '@playwright/test';

import { call, exported, start } from '../engine/agent';
import { expect, standInOutlineFont, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { blank } from '../selection/area-draw';
import { textValues } from './text-layout';
import { drawn, SIZE, texts, textThere, undo } from './typing';

/*
 * Fonts mixed into a text's (docs/build/items/N-19.md): its Latin and
 * numbers in another font than its Korean, as tall as its own, kept by a
 * name and the same wherever the text goes.
 */

test.beforeEach(async ({ page }) => {
  // A font with letters of its own, all as tall as each other.
  await page.context().route('https://fonts.gstatic.com/stub/**', (route) =>
    route.fulfill({
      contentType: 'font/ttf',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: standInOutlineFont(),
    }),
  );
  await start(page);
});

const PLACE = { x: 0.05, y: 0.1, width: 0.9, height: 0.5, rotation: 0 };
const KOREAN = { fit: 'wrap', size: 9, placement: PLACE, weight: 400 };

async function withText(page: Page, values: object = {}) {
  await blank(page, ...SIZE);
  await expect(ui(page).stage).toBeVisible();
  const id = await textThere(page, {
    ...KOREAN,
    text: '한글 Head 12',
    ...values,
  });
  await call(page, 'select', { photoId: null, id });
  await drawn(page);
  return id;
}

const mixed = (page: Page) => ui(page).column.locator('[data-mixed-fonts]');
const openMixed = (page: Page) =>
  mixed(page).getByRole('button', { expanded: false }).first().click();

/** Picks a font by its name from the list a button opens. */
async function pick(page: Page, button: RegExp, font: string) {
  await ui(page).column.getByRole('button', { name: button }).click();
  await page.getByRole('combobox', { name: 'Search fonts' }).fill(font);
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Search fonts' }),
  ).toBeHidden();
}

test('the Latin in another font, as tall as it was, and what is typed after too; kept by a name and picked as one font', async ({
  page,
}) => {
  const id = await withText(page);
  const before = await undos(page);
  await openMixed(page);
  await pick(page, /^Latin letters in: /, 'Inter');
  await expect
    .poll(async () => (await textValues(page)).mix)
    .toMatch(/^latin "g:Inter"/);
  expect(await undos(page)).toBe(before + 1);
  // As tall as the capitals of the text's own font, by 2%.
  const [own, its] = await page.evaluate(
    (mix) => {
      const size = Number(/size ([\d.]+)/.exec(mix)?.[1] ?? 100) / 100;
      const context = new OffscreenCanvas(1, 1).getContext('2d');
      const tall = (family: string) => {
        if (!context) throw new Error('no canvas');
        context.font = `400 1000px ${family}`;
        const { actualBoundingBoxAscent, actualBoundingBoxDescent } =
          context.measureText('H');
        return actualBoundingBoxAscent + actualBoundingBoxDescent;
      };
      const inter = [...document.fonts].find(({ family }) =>
        family.includes('Inter'),
      );
      return [
        tall(
          'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
        ),
        tall(inter?.family ?? 'none') * size,
      ];
    },
    String((await textValues(page)).mix),
  );
  expect(Math.abs(its / own - 1)).toBeLessThan(0.02);

  // By hand too, one drag one Undo, and back to what it was.
  const raise = mixed(page).getByRole('slider', { name: 'Raise' });
  await raise.focus();
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => String((await textValues(page)).mix))
    .toContain('rise');
  await undo(page);
  await expect
    .poll(async () => String((await textValues(page)).mix))
    .not.toContain('rise');

  await mixed(page).getByLabel('Name of the mixed font').fill('우리 글꼴');
  await page.keyboard.press('Enter');
  await expect(mixed(page)).toContainText('Among the fonts as 우리 글꼴');
  const { mix } = await textValues(page);

  const other = await textThere(page, {
    ...KOREAN,
    text: '다른 글 Two',
    placement: { ...PLACE, y: 0.6, height: 0.3 },
  });
  await call(page, 'select', { photoId: null, id: other });
  await drawn(page);
  await pick(page, /^Font: /, '우리 글꼴');
  await expect
    .poll(
      async () =>
        (await texts(page)).find((each) => each.id === other)?.values.mix,
    )
    .toBe(mix);
  expect((await texts(page)).find((each) => each.id === id)?.values.mix).toBe(
    mix,
  );
});

test('letters of it in a font of their own are all in that one', async ({
  page,
}) => {
  await withText(page, { mix: 'latin "serif" size 120' });
  await call(page, 'text_style', {
    photoId: null,
    stepId: (await texts(page))[0].id,
    action: 'characters',
    at: { ranges: [{ start: 3, end: 5 }] },
    style: { font: 'mono' },
  });
  const [{ runs }] = await texts(page);
  expect(runs[0]).toMatchObject({ start: 3, end: 5, font: 'mono' });
});

/** Where there is ink in each third of a picture's width: the boxes, in its pixels. */
const inks = (page: Page, base64: string, type: string) =>
  page.evaluate(
    async ({ base64, type }) => {
      const image = new Image();
      image.src = `data:${type};base64,${base64}`;
      await image.decode();
      const [width, height] = [1200, 800];
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(image, 0, 0, width, height);
      const { data } = context.getImageData(0, 0, width, height);
      return [0, 1, 2, 3, 4, 5].map((part) => {
        const [from, to] = [part * 200, (part + 1) * 200];
        let [left, top, right, bottom] = [to, height, from, 0];
        for (let y = 0; y < height; y++) {
          for (let x = from; x < to; x++) {
            if (data[(y * width + x) * 4] > 100) continue;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
        return [left, top, right, bottom];
      });
    },
    { base64, type },
  );

test('as SVG its letters are where they are drawn, and a font mixed in opens no line', async ({
  page,
}) => {
  const text = '한글 Head 12, 값\n둘째 줄 Two';
  await withText(page, { text, color: '#000000' });
  const second = async () => {
    const png = await exported(page);
    const boxes = await inks(page, png.base64, 'image/png');
    return { png, foot: Math.max(...boxes.map(([, , , bottom]) => bottom)) };
  };
  const plain = await second();
  await call(page, 'set_values', {
    photoId: null,
    stepId: (await texts(page))[0].id,
    values: null,
    props: {
      'layer.mix': 'latin "serif" weight 700 size 120 width 90; digits "mono"',
    },
  });
  await drawn(page);
  const mixed = await second();
  expect(mixed.png.base64).not.toBe(plain.png.base64);
  expect(Math.abs(mixed.foot - plain.foot)).toBeLessThanOrEqual(1);
  const svg = await exported(page, { format: 'svg' });
  const [png, drawing] = [
    await inks(page, mixed.png.base64, 'image/png'),
    await inks(page, svg.base64, 'image/svg+xml'),
  ];
  for (const [part, box] of png.entries()) {
    for (const [side, at] of box.entries()) {
      expect(Math.abs(at - drawing[part][side])).toBeLessThanOrEqual(1);
    }
  }
});
