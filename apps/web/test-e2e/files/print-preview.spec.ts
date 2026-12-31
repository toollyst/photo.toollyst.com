import { printerProfileFile } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { call, decode, near, start } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { idle, reopened } from '../engine/models/kept';
import {
  dragFiles,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  pixelPng,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { openPixels } from '../retouch/retouch';

/* The photo as it prints (docs/build/items/S-83.md). */

const SIZE: [number, number] = [1200, 800];
/** A tan every press prints, on the left; a blue none does, on a quarter of it. */
const TAN = [220, 190, 150] as const;
const BLUE = [0, 0, 255] as const;
const at = (x: number, y: number) =>
  (x >= 600 && y >= 400 ? BLUE : TAN) as unknown as [number, number, number];

const bar = (page: Page) => page.locator('[data-print-bar]');
const shows = (page: Page, name: string) =>
  bar(page).getByRole('button', { name, exact: true }).click();

const open = (page: Page) => openPixels(page, SIZE, at, 'press.png');

/** What the stage's own canvas shows at places of the photo (0–1). */
async function seen(page: Page, places: [number, number][]) {
  await page.waitForTimeout(100);
  const shot = await ui(page).stage.screenshot();
  const { pixels } = await decode(
    page,
    { base64: shot.toString('base64'), mimeType: 'image/png' },
    places,
  );
  return pixels;
}
const LEFT: [number, number] = [0.25, 0.3];
const RIGHT: [number, number] = [0.75, 0.75];

const profile = (name: string, kind: 'cmyk' | 'rgb' = 'cmyk') => ({
  name: `${name}.icc`,
  mimeType: 'application/vnd.iccprofile',
  buffer: Buffer.from(
    kind === 'cmyk'
      ? printerProfileFile({ kind, name, dotGain: 30, totalLimit: 240 })
      : printerProfileFile({ kind, name }),
  ),
});

test('the photo is seen as it prints, and is as it was in every other way', async ({
  page,
}) => {
  await open(page);
  const [, before] = await seen(page, [LEFT, RIGHT]);
  expect(near(before, [...BLUE], 6)).toBe(true);

  await page.keyboard.press('Shift+y');
  await expect(bar(page)).toBeVisible();
  // The blue as ink makes it, the tan as it was.
  await expect
    .poll(async () => (await seen(page, [RIGHT]))[0][2])
    .toBeLessThan(190);
  const [tan, blue] = await seen(page, [LEFT, RIGHT]);
  expect(near(tan, [...TAN], 8)).toBe(true);
  expect(blue[2]).toBeGreaterThan(blue[1] + 60);

  // The ink under the mouse.
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.75);
  await expect(bar(page).locator('[data-ink-under]')).toContainText(
    /C9\d.*M100.*Y0.*K0.*19\d%/,
  );

  // Edited, it is the print of what it is now; nothing of the view is an edit.
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:black-white',
    values: {},
    layerId: null,
  });
  await expect
    .poll(async () => {
      const [[r, g, b]] = await seen(page, [LEFT]);
      return Math.max(r, g, b) - Math.min(r, g, b);
    })
    .toBeLessThan(6);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(
    ui(page).dock.getByRole('button', { name: 'Undo', exact: true }),
  ).toBeDisabled();

  await page.keyboard.press('Shift+y');
  await expect(bar(page)).toHaveCount(0);
  await expect
    .poll(async () => near((await seen(page, [RIGHT]))[0], [...BLUE], 6))
    .toBe(true);
});

test('what changes is marked, counted and selected alike', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Print preview' }).click();
  await shows(page, 'What changes');
  await expect(bar(page).locator('[data-print-changed]')).toHaveText('25%');
  await expect
    .poll(async () => {
      const [[r, g]] = await seen(page, [RIGHT]);
      return r - g;
    })
    .toBeGreaterThan(100);
  const [[r, g, b]] = await seen(page, [LEFT]);
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(4);

  await shows(page, 'Select it');
  await expect(
    ui(page).column.getByRole('textbox', { name: 'Width' }),
  ).toHaveValue('600');
  await expect(
    ui(page).column.getByRole('textbox', { name: 'Height' }),
  ).toHaveValue('400');
});

test('the inks one by one, and where they are too much together', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('Shift+y');
  await shows(page, 'Inks');
  for (const ink of ['Cyan', 'Magenta', 'Black']) await shows(page, ink);
  // Yellow's film: none in the blue, some in the tan.
  await expect
    .poll(async () => near((await seen(page, [RIGHT]))[0], [255, 255, 255], 6))
    .toBe(true);
  const [[r, g, b]] = await seen(page, [LEFT]);
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(4);
  expect(r).toBeLessThan(200);
  // The last one stays.
  await shows(page, 'Yellow');
  await expect(
    bar(page).getByRole('button', { name: 'Yellow' }),
  ).toHaveAttribute('aria-pressed', 'true');

  await shows(page, 'Ink total');
  await expect(bar(page).locator('[data-print-total]')).toHaveText(
    /^Up to 19\d% of 300%$/,
  );
  await bar(page)
    .getByRole('button', { name: /^Printed on: / })
    .click();
  await page.getByRole('radio', { name: 'Newsprint' }).click();
  await expect(bar(page).locator('[data-print-total]')).toHaveText(
    /^Up to 1\d\d% of 240%$/,
  );
  // On another paper, one undo.
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(
    bar(page).getByRole('button', { name: 'Printed on: Coated paper' }),
  ).toBeVisible();
});

test.describe('a printer’s own profile', () => {
  test.use({ diskProfile: true });

  test('dropped on the window it is what the photo is printed on, kept for the next and as the work is opened again', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await start(page);
    await openFromDisk(page, {
      name: 'press.png',
      mimeType: 'image/png',
      buffer: pixelPng(...SIZE, at),
    });
    await expect(ui(page).stage).toBeVisible();
    await dragFiles(ui(page).stage, [
      profile('Newspaper of the north, 240 % ink'),
    ]);
    await expect(
      bar(page).getByRole('button', {
        name: 'Printed on: Newspaper of the north, 240 % ink',
      }),
    ).toBeVisible();
    await shows(page, 'Ink total');
    const total = bar(page).locator('[data-print-total]');
    await expect(total).toHaveText(/^Up to 1\d\d% of 300%$/);
    const said = await total.textContent();
    await expectNoCutText(page, 'a long name');

    // Opened again, as it was: its numbers too.
    await idle(page);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const leaving = new Event('beforeunload', { cancelable: true });
          window.dispatchEvent(leaving);
          return !leaving.defaultPrevented;
        }),
      )
      .toBe(true);
    await reopened(page);
    await expect(bar(page)).toHaveCount(0);
    await page.keyboard.press('Shift+y');
    await shows(page, 'Ink total');
    await expect(total).toHaveText(said ?? '');

    // The next photo: ours first, and the one kept there to pick.
    await openPixels(page, [300, 200], () => [0, 0, 255], 'next.png');
    await page.keyboard.press('Shift+y');
    await bar(page)
      .getByRole('button', { name: /^Printed on: / })
      .click();
    await page
      .getByRole('radio', { name: 'Newspaper of the north, 240 % ink' })
      .click();
    await expect(
      bar(page).getByRole('button', { name: /^Printed on: Newspaper/ }),
    ).toBeVisible();

    // One that is no profile says so, and changes nothing.
    await page.keyboard.press('Escape');
    await dragFiles(ui(page).stage, [
      {
        name: 'broken.icc',
        mimeType: 'application/vnd.iccprofile',
        buffer: Buffer.from('not a profile at all'.repeat(20)),
      },
    ]);
    await expect(page.getByText('This is not an ICC profile.')).toBeVisible();
    await expect(
      bar(page).getByRole('button', { name: /^Printed on: Newspaper/ }),
    ).toBeVisible();
  });
});

test('an inkjet’s paper has no inks of its own, and nothing overflows in any language', async ({
  page,
}) => {
  await openPixels(page, SIZE, at, 'press.png', '/ko');
  await page.setViewportSize({ width: 1024, height: 700 });
  await dragFiles(ui(page).stage, [profile('Glossy paper', 'rgb')]);
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).getByRole('button', { name: '잉크' })).toHaveCount(0);
  await bar(page)
    .getByRole('button', { name: /^인쇄할 곳/ })
    .click();
  await page.getByRole('radio', { name: '비코팅지' }).click();
  await page.getByRole('button', { name: '더 보기' }).last().click();
  await expect(page.getByRole('textbox', { name: '망점 확대' })).toHaveValue(
    '22',
  );
  for (const name of ['인쇄 색', '달라지는 색', '잉크', '잉크 합']) {
    await page.keyboard.press('Escape');
    await shows(page, name);
    await page.waitForTimeout(300);
    await expectNoCutText(page, name);
    await expectNoHorizontalOverflow(page);
    expect(await wrappedLabels(page), name).toEqual([]);
  }
});
