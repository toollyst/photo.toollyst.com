import type { Page } from '@playwright/test';
import { addLayer, call, newCanvas, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  solidPhoto,
  test,
  ui,
} from '../fixtures';
import { steps } from './add-sheet';

/*
 * The photo by other eyes, repeated, under another and with its safe areas
 * (docs/build/items/N-22.md): all of it to look at, none of it an edit.
 */

const bar = (page: Page) => page.locator('[data-seen-bar]');

async function see(page: Page, name: string) {
  await page.getByRole('button', { name: 'Ways to see the photo' }).click();
  await page.getByRole('button', { name, exact: true }).click();
}

/** A pixel of the page as it is seen. */
async function seen(page: Page, x: number, y: number): Promise<number[]> {
  const shot = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  return page.evaluate(async (data) => {
    const picture = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const canvas = new OffscreenCanvas(1, 1);
    const context = canvas.getContext('2d');
    context?.drawImage(picture, 0, 0);
    return [...(context?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3);
  }, shot.toString('base64'));
}

/** A color of sRGB through a matrix in linear light, as the paper has it. */
function through(rgb: number[], rows: number[][]): number[] {
  const linear = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return rows.map((row) => {
    const c = Math.min(
      1,
      Math.max(
        0,
        row.reduce((sum, k, i) => sum + k * linear[i], 0),
      ),
    );
    return Math.round(
      255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055),
    );
  });
}

const PAPER = {
  'As seen without red cones': [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  'As seen without green cones': [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  'As seen without blue cones': [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

test('by eyes without one kind of cones, each color within one of the paper’s', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#ffffff', 'Eyes');
  const colors = [
    [200, 40, 40],
    [40, 160, 60],
    [60, 90, 220],
    [128, 128, 128],
  ];
  for (const [index, color] of colors.entries()) {
    await addLayer(page, 'layer:shape', {
      fill: `#${color.map((v) => v.toString(16).padStart(2, '0')).join('')}`,
      placement: {
        x: index / 4,
        y: 0,
        width: 0.25,
        height: 1,
        rotation: 0,
      },
    });
  }
  await settle(page);
  await ui(page).stage.click({ position: { x: 20, y: -20 }, force: true });
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  const at = (index: number) =>
    seen(page, box.x + ((index + 0.5) / 4) * box.width, box.y + 60);
  const before = await steps(page);
  for (const [name, rows] of Object.entries(PAPER)) {
    await see(page, name);
    await expect(bar(page)).toContainText(name);
    for (const [index, color] of colors.entries()) {
      const want = through(color, rows);
      await expect
        .poll(async () =>
          Math.max(...(await at(index)).map((v, i) => Math.abs(v - want[i]))),
        )
        .toBeLessThanOrEqual(1);
    }
  }
  await bar(page).getByRole('button', { name: 'All colors again' }).click();
  await expect.poll(() => at(0)).toEqual(colors[0]);
  expect(await steps(page)).toEqual(before);
});

test('repeated on every side, and what the brush paints over an edge comes in from the other', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#204080', 'Tile');
  await addLayer(page, 'layer:shape', {
    fill: '#ff0000',
    placement: { x: 0, y: 0, width: 0.1, height: 0.1, rotation: 0 },
  });
  await settle(page);
  await see(page, 'Repeated on every side');
  await expect(page.locator('[data-tiled-round] canvas')).toHaveCount(8);
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  const [x, y] = [box.x + box.width, box.y + box.height / 2];
  // The corner of the next one.
  await expect.poll(() => seen(page, x + 10, box.y + 8)).toEqual([255, 0, 0]);
  await page.keyboard.press('b');
  await page.mouse.move(x - 30, y);
  await page.mouse.down();
  await page.mouse.move(x + 24, y, { steps: 6 });
  // It is seen on the other side as it is painted.
  await expect
    .poll(async () => (await seen(page, box.x + 12, y))[0])
    .toBeGreaterThan(200);
  await page.mouse.up();
  await settle(page);
  // The part past the edge is a stroke of its own.
  expect((await steps(page)).at(-1)).toMatchObject({ summary: '2 strokes' });
  await expect
    .poll(async () => (await seen(page, box.x + 12, y))[0])
    .toBeGreaterThan(200);
  await expect
    .poll(async () => (await seen(page, x + 12, y))[0])
    .toBeGreaterThan(200);
  // One undo.
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await steps(page)).length).toBe(1);
});

test('another open photo over it, so much of it seen; the middle and the safe areas of each page', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [
    solidPhoto('red.png', 900, 600, [200, 40, 40]),
    solidPhoto('blue.png', 900, 600, [40, 60, 200]),
  ]);
  await settle(page);
  await page.locator('[data-open-photo]').first().click();
  await expect(ui(page).topBar.getByRole('heading')).toHaveText('red.png');
  await settle(page);
  await see(page, 'Another photo over it');
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  const middle = () => seen(page, box.x + box.width / 3, box.y + 100);
  const near = async (want: number[]) =>
    Math.max(...(await middle()).map((v, i) => Math.abs(v - want[i])));
  await expect.poll(() => near([120, 50, 120])).toBeLessThan(4);
  const share = bar(page).getByRole('textbox', {
    name: 'How much of it is seen',
  });
  await share.fill('100');
  await share.press('Enter');
  await expect.poll(() => near([40, 60, 200])).toBeLessThan(4);
  expect(await steps(page)).toEqual([]);
  await bar(page).getByRole('button', { name: 'Take it off' }).click();
  await expect.poll(() => near([200, 40, 40])).toBeLessThan(4);

  await call(page, 'artboards', {
    photoId: null,
    action: 'add',
    which: null,
    name: 'Left',
    rect: [400, 600],
    gap: null,
    art: null,
  });
  await settle(page);
  await see(page, 'The middle and the safe areas');
  // 93 % and 90 % of each page, from its middle: the photo, and one of 400 × 600 beside it.
  await expect(page.locator('[data-page-marks] path').first()).toHaveAttribute(
    'd',
    /M31.5 21h837v558.*M1014 21h372v558.*M1020 30h360v540/,
  );
});

test('in a narrow window in Korean, the bar on top, its menu and what they say all fit', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/ko');
  await openWithPicker(page, [
    solidPhoto('red.png', 900, 600, [200, 40, 40]),
    solidPhoto('blue.png', 900, 600, [40, 60, 200]),
  ]);
  await settle(page);
  const fits = async (where: string) => {
    await settle(page);
    await expectNoCutText(page, where);
    await expectNoHorizontalOverflow(page);
  };
  const ways = page.getByRole('button', { name: '보는 방법' });
  for (const name of ['이어 붙인 모습으로 보기', '다른 사진을 얹어 보기']) {
    await ways.click();
    await page.getByRole('button', { name, exact: true }).click();
  }
  for (const key of ['Shift+H', 'Alt+p']) await page.keyboard.press(key);
  for (const width of [1024, 767, 640]) {
    await page.setViewportSize({ width, height: 900 });
    await fits(`${width} px`);
    await ways.click();
    await fits(`the menu, ${width} px`);
    await page.keyboard.press('Escape');
  }
});
