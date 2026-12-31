import type { Page } from '@playwright/test';
import { addLayer, call, exported, pasteFile } from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { undos } from '../masks/mask';
import { onScreen, type XY } from '../selection/area-draw';
import {
  BARS,
  boxOf,
  expectLit,
  GRAY,
  hover,
  litOn,
  onBar,
  onRound,
  openBars,
  pickScope,
  SIZE,
  takeSampler,
} from './scopes';

/*
 * The scopes in the histogram's place, the color under the mouse, and the
 * samples pinned on the photo (docs/build/items/N-03.md).
 */

const NEUTRAL = { x: 0.5, y: 0.5 };
/** The bars a column of so many holds: two where it is on the edge between. */
const barsAt = (x: number, columns: number) =>
  [-0.5, 0.5].map(
    (side) =>
      BARS[Math.min(6, Math.max(0, Math.floor((x + side / columns) * 7)))],
  );
const off = (levels: readonly number[], level: number) =>
  Math.min(...levels.map((each) => Math.abs(each - level)));
const gone = (page: Page) =>
  expect(boxOf(page).locator('[data-color-under]')).toHaveCount(0);

test('color bars lie where the standard says on each scope, and the one picked is there the next time', async ({
  page,
}) => {
  await openBars(page);
  await expect(boxOf(page)).toHaveAttribute('data-scope-shown', 'histogram');
  await pickScope(page, 'vectorscope');
  await expect.poll(async () => (await litOn(page)).length).toBeGreaterThan(6);
  expectLit(await litOn(page), [
    NEUTRAL,
    ...BARS.map((color) => onRound(color)),
  ]);

  await pickScope(page, 'waveform');
  const light = ([r, g, b]: readonly number[]) =>
    0.2126 * r + 0.7152 * g + 0.0722 * b;
  await expect
    .poll(async () => (await litOn(page)).filter(({ x }) => x < 0.1).length)
    .toBeGreaterThan(10);
  for (const { x, y } of await litOn(page)) {
    const level = 255.5 - y * 256;
    expect(
      off([...barsAt(x, 384).map(light), GRAY], level),
      `${x}`,
    ).toBeLessThan(1.5);
  }

  await pickScope(page, 'parade');
  await expect
    .poll(async () => {
      const lit = await litOn(page);
      return [0, 1, 2].map((part) =>
        lit.some(({ x }) => Math.floor(x * 3) === part),
      );
    })
    .toEqual([true, true, true]);
  for (const { x, y } of await litOn(page)) {
    const part = Math.floor(x * 3);
    const level = 255.5 - y * 256;
    const bars = barsAt(x * 3 - part, 128);
    expect(off([...bars.map((bar) => bar[part]), GRAY], level)).toBeLessThan(
      1.5,
    );
  }
  await openBars(page);
  await expect(boxOf(page)).toHaveAttribute('data-scope-shown', 'parade');
});

test('it follows a value, and with a selection counts only what is in it', async ({
  page,
}) => {
  await openBars(page);
  await pickScope(page, 'vectorscope');
  await addLayer(page, 'layer:adjust', { saturation: -100 });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await expect
    .poll(async () =>
      (await litOn(page)).every(
        ({ x, y }) => Math.hypot(x - 0.5, y - 0.5) < 0.02,
      ),
    )
    .toBe(true);
  await page.keyboard.press('ControlOrMeta+z');

  // The red bar alone.
  await call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [5 / 7, 0, 1 / 7, 0.5],
  });
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await expect(boxOf(page)).toHaveAttribute('data-within', '');
  await expect
    .poll(async () => (await litOn(page)).length, { timeout: 10_000 })
    .toBeLessThan(3);
  expectLit(await litOn(page), [onRound(BARS[5])]);
  await expect(boxOf(page).locator('[data-scope-selected]')).toHaveText(
    'Selection only · 20° redder than skin',
  );
  const { histogram } = await call(page, 'sample', {
    photoId: null,
    points: null,
    size: null,
    region: null,
    upTo: null,
    selected: true,
  });
  expect(histogram).toMatchObject({ red: { mean: 191 }, skin: -20 });
});

test('the color under the mouse is in numbers and on the scope, as an agent reads it', async ({
  page,
}) => {
  await openBars(page);
  await pickScope(page, 'vectorscope');
  await hover(page, onBar(1));
  const said = boxOf(page).locator('[data-color-under]');
  await expect(said).toHaveText('R 191G 191B 0');
  const mark = boxOf(page).locator('[data-scope-mark]');
  const { x, y } = onRound(BARS[1]);
  const at = await mark.evaluate((each) => {
    const { left, top } = (each as HTMLElement).style;
    return [left, top].map((side) => Number.parseFloat(side) / 100);
  });
  expect(at[0]).toBeCloseTo(x, 2);
  expect(at[1]).toBeCloseTo(y, 2);
  await boxOf(page).locator('[data-scope-menu]').click();
  await page.locator('[data-notation="lab"]').click();
  await hover(page, onBar(5));
  const read = await call(page, 'sample', {
    photoId: null,
    points: [{ x: 660 / SIZE[0], y: 150 / SIZE[1] }],
    size: 1,
    region: null,
    upTo: null,
  });
  const [{ lab }] = read.samples as { lab: number[] }[];
  await expect(said).toHaveText(`L ${lab[0]}a ${lab[1]}b ${lab[2]}`);
  // Off the photo there is none.
  await page.mouse.move(4, 300);
  await gone(page);
});

test('samples pinned on the photo say their colors while a value changes, stay on it when it is turned, and go', async ({
  page,
}) => {
  await openBars(page);
  await takeSampler(page, 'Color samples');
  const before = await undos(page);
  const click = async (at: XY) =>
    page.mouse.click(...(await onScreen(page, SIZE, at)));
  await click(onBar(5));
  await click([420, 450]);
  const { column } = ui(page);
  const colors = () =>
    column
      .locator('[data-sample-color]')
      .evaluateAll((all) =>
        all.map((each) => each.getAttribute('data-sample-color')),
      );
  await expect.poll(colors).toEqual(['#bf0000', '#808080']);
  await expect(page.locator('[data-color-sample]')).toHaveCount(2);
  expect(await undos(page)).toBe(before + 2);

  // Dragged onto the blue.
  const [from, to] = [
    await onScreen(page, SIZE, onBar(5)),
    await onScreen(page, SIZE, onBar(6)),
  ];
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 6 });
  await page.mouse.up();
  await expect.poll(colors).toEqual(['#0000bf', '#808080']);
  expect(await undos(page)).toBe(before + 3);

  // A value moved under them.
  await addLayer(page, 'layer:adjust', { exposure: 100 });
  await expect
    .poll(async () =>
      Number.parseInt((await colors())[1]?.slice(1, 3) ?? '', 16),
    )
    .toBeGreaterThan(160);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(colors).toEqual(['#0000bf', '#808080']);

  // Turned a quarter, they are on the same colors.
  await call(page, 'straighten', {
    photoId: null,
    by: 'left',
  });
  await settle(page);
  await expect.poll(colors).toEqual(['#0000bf', '#808080']);

  // Kept with the document, there when it is opened again.
  const project = await exported(page, { format: 'project' });
  await call(page, 'close_photo', { photoId: null });
  await expect(page.locator('[data-color-sample]')).toHaveCount(0);
  await pasteFile(page, {
    name: 'bars.toollyst',
    mimeType: '',
    buffer: project.bytes,
  });
  await expect(page.locator('[data-color-sample]')).toHaveCount(2);
  await takeSampler(page, 'Color samples');
  await expect.poll(colors).toEqual(['#0000bf', '#808080']);

  await column.getByRole('button', { name: 'Remove sample 1' }).click();
  await expect.poll(colors).toEqual(['#808080']);
  await column.locator('[data-samples-clear]').click();
  await expect(page.locator('[data-color-sample]')).toHaveCount(0);
});
