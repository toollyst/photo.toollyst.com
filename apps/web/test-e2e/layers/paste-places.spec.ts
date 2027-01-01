import type { Page } from '@playwright/test';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  newCanvas,
  setValues,
  start,
} from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { steps } from '../screens/add-sheet';

/*
 * What is copied put elsewhere than over what is selected, all that shows
 * copied as one, and layers copied as code (docs/build/items/N-23.md).
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const said = (page: Page, text: string) =>
  expect(page.getByText(text).first()).toBeVisible();
const selectBox = (page: Page, xy: number[]) =>
  call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy,
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    people: null,
    mask: null,
  });
const pick = async (page: Page, id: unknown) => {
  await call(page, 'select', { photoId: null, id, same: null });
  await settle(page);
};
const shapes = async (page: Page) =>
  (await steps(page)).filter(({ toolId }) => toolId === 'layer:shape');
const clipped = (page: Page) =>
  page.evaluate(() => navigator.clipboard.readText());

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

test('pasted inside what is selected, outside it, and under a layer: by key, button and menu', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 800, 400, '#ffffff', 'Window');
  const red = await addLayer(page, 'layer:shape', {
    fill: '#ff0000',
    placement: box(0.1, 0.1, 0.8, 0.8),
  });
  await pick(page, red.stepId);
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(async () => (await shapes(page)).length).toBe(0);

  await selectBox(page, [0.25, 0.25, 0.25, 0.5]);
  await settle(page);
  await page.keyboard.press('Alt+Shift+ControlOrMeta+v');
  await expect.poll(async () => (await shapes(page)).length).toBe(1);
  await settle(page);
  const places: [number, number][] = [
    [0.26, 0.26],
    [0.49, 0.74],
    [0.24, 0.5],
    [0.51, 0.5],
    [0.8, 0.5],
  ];
  expect(await colorsAt(page, places)).toEqual([RED, RED, WHITE, WHITE, WHITE]);
  // What was pasted is selected: it moves behind the mask, which stays.
  await page.keyboard.press('Shift+ArrowRight');
  await settle(page);
  expect((await shapes(page))[0].values?.placement).not.toMatchObject({
    x: 0.1,
  });
  expect(await colorsAt(page, places)).toEqual([RED, RED, WHITE, WHITE, WHITE]);
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await shapes(page)).length).toBe(0);

  // Outside, by the button among what is done with a selection.
  await selectBox(page, [0.25, 0.25, 0.25, 0.5]);
  await settle(page);
  await ui(page).column.getByRole('button', { name: 'Paste outside' }).click();
  await expect.poll(async () => (await shapes(page)).length).toBe(1);
  await settle(page);
  expect(await colorsAt(page, places)).toEqual([WHITE, WHITE, RED, RED, RED]);

  // Under a layer, from its menu.
  await page.keyboard.press('ControlOrMeta+d');
  const blue = await addLayer(page, 'layer:shape', {
    fill: '#0000ff',
    placement: box(0, 0, 0.5, 1),
  });
  await pick(page, blue.stepId);
  await ui(page)
    .column.getByRole('button', { name: 'More', exact: true })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Paste under it' }).click();
  await expect.poll(async () => (await shapes(page)).length).toBe(3);
  await settle(page);
  expect(
    await colorsAt(page, [
      [0.3, 0.5],
      [0.55, 0.5],
    ]),
  ).toEqual([[0, 0, 255], RED]);
});

test('pasted on every page as far from its corner', async ({ page }) => {
  await start(page);
  await call(page, 'new_canvas', {
    width: 300,
    height: 400,
    background: '#ffffff',
    name: 'Pages',
    pages: 3,
    gap: 50,
    unit: null,
    ppi: null,
  });
  await settle(page);
  const { stepId } = await addLayer(page, 'layer:shape', {
    fill: '#ff0000',
    placement: {
      x: 30 / 1000,
      y: 20 / 400,
      width: 40 / 1000,
      height: 40 / 400,
      rotation: 0,
    },
  });
  await pick(page, stepId);
  await page.keyboard.press('ControlOrMeta+c');
  await said(page, 'Copied the layer');
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Paste on every page');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await shapes(page)).length).toBe(3);
  const lefts = (await shapes(page)).map(({ values }) => {
    const placement = values?.placement as { x: number } | undefined;
    return Math.round((placement?.x ?? -1) * 1000);
  });
  expect(lefts.sort((a, b) => a - b)).toEqual([30, 380, 730]);
});

test('all that shows copied as one picture, as it was seen', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#2266cc', 'Merged');
  await addLayer(page, 'layer:shape', {
    fill: '#ffcc00',
    opacity: 50,
    placement: box(0.2, 0.2, 0.3, 0.3),
  });
  await addLayer(page, 'layer:adjust', { exposure: 0.5 });
  await settle(page);
  const places: [number, number][] = [
    [0.1, 0.1],
    [0.3, 0.3],
    [0.9, 0.9],
  ];
  const before = await colorsAt(page, places);
  await page.keyboard.press('Alt+ControlOrMeta+c');
  await said(page, 'Copied all that shows');
  // Nothing was done to the photo.
  expect((await steps(page)).length).toBe(2);
  await newCanvas(page, 400, 300, '#ffffff', 'Other');
  await settle(page);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await steps(page)).length).toBeGreaterThan(0);
  await settle(page);
  for (const [i, color] of (await colorsAt(page, places)).entries()) {
    for (const [c, value] of color.entries()) {
      expect(Math.abs(value - before[i][c])).toBeLessThanOrEqual(1);
    }
  }
});

/** How far a page drawing `css` is from the picture `png`: how many of its pixels are more than `by` off. */
async function offCss(page: Page, css: string, text: string, png: string) {
  const other = await page.context().newPage();
  const names = [...css.matchAll(/^\.(\S+) \{/gm)].map(([, name]) => name);
  await other.setViewportSize({ width: 800, height: 600 });
  await other.setContent(
    `<style>body{margin:0;background:#fff}${css}</style>${names
      .map((name) => `<div class="${name}">${text}</div>`)
      .join('')}`,
  );
  const shot = (await other.screenshot()).toString('base64');
  const off = await other.evaluate(
    async ([a, b]) => {
      const [one, two] = await Promise.all(
        [a, b].map(async (base64) => {
          const blob = await (
            await fetch(`data:image/png;base64,${base64}`)
          ).blob();
          const picture = await createImageBitmap(blob);
          const canvas = new OffscreenCanvas(800, 600);
          const context = canvas.getContext('2d');
          context?.drawImage(picture, 0, 0);
          return context?.getImageData(0, 0, 800, 600).data ?? [];
        }),
      );
      let count = 0;
      for (let at = 0; at < one.length; at += 4) {
        const far = Math.max(
          ...[0, 1, 2].map((c) => Math.abs(one[at + c] - two[at + c])),
        );
        if (far > 24) count++;
      }
      return count;
    },
    [shot, png],
  );
  await other.close();
  return off;
}

const DRAWN: [name: string, tool: string, values: object, edge: number][] = [
  [
    'a rounded box with an outline',
    'layer:shape',
    { fill: '#dd2244', radius: 20, strokeWidth: 2, stroke: '#112233' },
    60,
  ],
  [
    'a turned box with a gradient',
    'layer:shape',
    {
      fillStyle: 'gradient',
      fill: '#ff0000',
      fillEnd: '#0000ff',
      fillAngle: 30,
      placement: { ...box(0.3, 0.3, 0.4, 0.3), rotation: 20 },
    },
    900,
  ],
  [
    'an ellipse, see-through',
    'layer:shape',
    { shape: 'ellipse', fill: '#22aa66', opacity: 60 },
    60,
  ],
  ['a star', 'layer:shape', { shape: 'star', fill: '#8844cc' }, 200],
  [
    'words',
    'layer:text',
    {
      text: 'Words 123',
      color: '#223344',
      position: 'free',
      placement: box(0.2, 0.3, 0.6, 0.2),
    },
    500,
  ],
];
for (const [name, tool, values, edge] of DRAWN) {
  test(`${name} copied as CSS is drawn the same by a browser`, async ({
    page,
  }) => {
    await start(page);
    await newCanvas(page, 800, 600, '#ffffff', 'Styled');
    const { stepId } = await addLayer(page, tool, {
      placement: box(0.25, 0.25, 0.5, 0.4),
      ...values,
    });
    await pick(page, stepId);
    await ui(page)
      .column.getByRole('button', { name: 'More', exact: true })
      .first()
      .click();
    await page.getByRole('menuitem', { name: 'Copy as code' }).click();
    await page.getByRole('menuitem', { name: 'Copy as CSS' }).click();
    await said(page, 'Copied as CSS');
    const css = await clipped(page);
    expect(css).toContain('position: absolute;');
    expect(css).not.toContain('Not in CSS');
    const { base64 } = await exported(page);
    const words = tool === 'layer:text' ? 'Words 123' : '';
    expect(await offCss(page, css, words, base64), css).toBeLessThan(edge);
  });
}

test('a shadow on its layer comes along in CSS, a layer as SVG is outlines', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 800, 600, '#ffffff', 'Styled');
  const { stepId, layerId } = await addLayer(page, 'layer:shape', {
    fill: '#dd2244',
    placement: box(0.25, 0.25, 0.5, 0.4),
  });
  await setValues(page, layerId as string, {
    styleShadow: true,
    styleShadowSize: 4,
    styleShadowDistance: 3,
    styleShadowBlend: 'source-over',
  });
  const { css } = await call(page, 'layer', {
    photoId: null,
    id: stepId,
    action: 'css',
    with: null,
    name: null,
  });
  expect(css).toContain('background: #dd2244;');
  expect(css).toContain('box-shadow: ');
  const { base64 } = await exported(page);
  expect(await offCss(page, css as string, '', base64)).toBeLessThan(60);
  // Without the shadow, which is pixels there, it is all outlines.
  await setValues(page, layerId as string, { styleShadow: false });
  await pick(page, stepId);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Copy as SVG');
  await page.keyboard.press('Enter');
  await said(page, 'Copied as SVG');
  const svg = await clipped(page);
  expect(svg).toMatch(/^<svg|^<\?xml/);
  expect(svg).toContain('#dd2244');
  expect(svg).not.toContain('<image');
});
