import type { Browser, Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import { onScreen, type XY } from '../area-draw';
import { addLayer, call } from '../engine/agent';
import { expect, openWithPicker, settle, test, ui } from '../fixtures';
import { follows } from './follows';
import { tellMoves, traced } from './traced';

/*
 * Shapes turned in 3D, bent and laid on a wall by hand on 24 MP
 * (docs/build/items/S-58.md): what each move costs the window, and how long until the picture has followed.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/three-d --project=bench
 */

const SIZE: XY = [6000, 4000];

async function open(page: Page) {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 120_000,
  });
  await settle(page);
}

/** A thing in the middle, half as high as the photo, taken in hand as a 3D object of a kind. */
async function solid(page: Page, kind: string, values: object = {}) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#e8a020',
    strokeWidth: 0,
    placement: { x: 0.33, y: 0.25, width: 0.34, height: 0.5, rotation: 0 },
    ...values,
  });
  await call(page, 'select', {
    photoId: null,
    id: String(stepId),
    same: null,
  });
  await page.locator('[data-bend="three-d"]').click();
  await ui(page).column.locator(`[data-solid-kind="${kind}"]`).click();
  await expect(page.locator('[data-turn-ring]')).toBeAttached();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });
  await settle(page);
}

/** Drags from a place of the screen: what the window does meanwhile, how the picture follows, and when it is whole. */
async function dragged(
  page: Page,
  browser: Browser,
  what: string,
  from: XY,
  step = 2,
) {
  const way = (count: number, off = 0): XY[] =>
    Array.from({ length: count }, (_, i) => [
      from[0] + (off + i + 1) * step,
      from[1] + Math.sin((off + i) / 8) * 30,
    ]);
  await page.mouse.move(...from);
  await page.mouse.down();
  tellMoves(
    `S-58 ${what}, 24 MP`,
    await traced(browser, page, async () => {
      for (const place of way(60)) {
        await page.mouse.move(...place);
        await page.waitForTimeout(16);
      }
    }),
    { budget: false },
  );
  await page.waitForTimeout(500);
  const late = (await follows(page, way(20, 60))).sort((a, b) => a - b);
  console.log(
    `S-58 ${what}: the picture after a move: median ${late[late.length >> 1]?.toFixed(0)}, most ${late.at(-1)?.toFixed(0)} ms, of ${late.length}`,
  );
  await page.mouse.up();
  const start = Date.now();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 60_000,
  });
  console.log(`S-58 ${what}: whole again in ${Date.now() - start} ms`);
}

for (const [what, kind, values] of [
  ['a box with a label', 'extrude', { shape: 'rect' }],
  ['a star puffed up', 'inflate', {}],
  ['a revolved outline', 'revolve', { shape: 'ellipse' }],
] as const) {
  test(`${what} turned on 24 MP`, async ({ page, browser }) => {
    await open(page);
    const art =
      kind === 'extrude'
        ? await addLayer(page, 'layer:text', {
            text: 'Label',
            color: '#ffffff',
          })
        : null;
    await solid(page, kind, values);
    if (art) {
      await page.locator('[data-art-at="front"]').click();
      await page.getByRole('menuitemradio', { name: 'Text' }).click();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    }
    const from = await onScreen(page, SIZE, [3000, 2000]);
    await dragged(page, browser, `${what} turned`, from);
  });
}

/** A star in the middle, selected. */
async function star(page: Page) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#e8a020',
    strokeWidth: 0,
    placement: { x: 0.33, y: 0.25, width: 0.34, height: 0.5, rotation: 0 },
  });
  await call(page, 'select', {
    photoId: null,
    id: String(stepId),
    same: null,
  });
  await settle(page);
}
const take = (page: Page, tool: string) =>
  ui(page).column.locator(`[data-bend="${tool}"]`).click();
const middleOf = async (page: Page, selector: string): Promise<XY> => {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(selector);
  return [box.x + box.width / 2, box.y + box.height / 2];
};

test('a point of its warp', async ({ page, browser }) => {
  await open(page);
  await star(page);
  await take(page, 'warp');
  await expect(page.locator('[data-warp-mesh]')).toBeVisible();
  const at = await middleOf(page, '[data-warp-point="5"]');
  await dragged(page, browser, 'a point of its warp', at, 1);
});

test('a pin of a shape', async ({ page, browser }) => {
  await open(page);
  await star(page);
  await take(page, 'pins');
  for (const [x, y] of [
    [2400, 2000],
    [3000, 1500],
    [3600, 2000],
  ] as const) {
    await page.mouse.click(...(await onScreen(page, SIZE, [x, y])));
  }
  await expect(page.locator('[data-pin]')).toHaveCount(3);
  const at = await middleOf(page, '[data-pin="2"]');
  await dragged(page, browser, 'a pin of a shape', at, 1);
});

test('the brush over a shape', async ({ page, browser }) => {
  await open(page);
  await star(page);
  await page.keyboard.press('Shift+ControlOrMeta+X');
  // Across its upper arm: its outline is under the brush all the way.
  const at = await onScreen(page, SIZE, [2700, 1350]);
  await dragged(page, browser, 'the brush over a shape', at, 1);
});

test('a layer along a wall', async ({ page, browser }) => {
  await open(page);
  await star(page);
  await take(page, 'perspective-grid');
  await page.locator('[data-lay-on="right"]').click();
  await expect(page.locator('[data-wall-size]')).toHaveCount(4);
  const [ax, ay] = await middleOf(page, '[data-wall-size="0"]');
  const [bx, by] = await middleOf(page, '[data-wall-size="2"]');
  const at: XY = [(ax + bx) / 2, (ay + by) / 2];
  await dragged(page, browser, 'a layer along a wall', at, 1);
});
