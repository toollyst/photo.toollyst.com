import type { Page } from '@playwright/test';

import { withGraph } from '../canvas/graph';
import { addLayer, call, start } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  settle,
  test,
  ui,
  wrappedLabels,
} from '../fixtures';
import { rested } from '../masks/mask';
import { expectFingerSized } from '../polish';
import { retouched } from '../retouch/retouch';
import { openAdd } from '../screens/add-sheet';
import { closeValues, openValues } from '../screens/column';
import { hand } from '../selection/area-finger';
import { doWork } from '../selection/area-work';
import { paths, penOn } from './pen';
import { boxAt, pick } from './three-d';

/*
 * A piece of an ellipse, a selection's edge as a path, a graph's columns
 * made of a picture, and a tree, by a finger, for the tablet's and the
 * phone's tests (docs/build/items/N-31.md).
 */

const SELECTED = {
  photoId: null,
  tolerance: null,
  contiguous: null,
  layerId: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  mask: null,
  people: null,
  how: 'replace',
  kind: 'ellipse',
  xy: [0.3, 0.2, 0.4, 0.6],
};

const valuesOf = async (page: Page, wanted: string) => {
  await rested(page);
  return (
    (await retouched(page)).findLast(({ kind }) => kind === wanted)?.values ??
    {}
  );
};

async function open(page: Page, path = '/') {
  await start(page, path);
  await penOn(page, null);
}

/** Every word of what is open is whole, in one line. */
async function expectWhole(page: Page, where: string) {
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, where);
  expect(await wrappedLabels(page), where).toEqual([]);
}

export function drawnRestByFinger() {
  test('a finger cuts a piece from an ellipse, and two taps make it whole', async ({
    page,
  }) => {
    await open(page);
    const { stepId } = await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      fill: '#ff0000',
      placement: boxAt(400, 200, 400, 400),
    });
    await pick(page, stepId);
    const { drag, tap } = await hand(page);
    // Half the canvas's pixels: its right end, then a quarter round.
    await drag([
      [400, 200],
      [370, 129],
      [300, 100],
    ]);
    const cut = await valuesOf(page, 'shape');
    expect(Math.abs(Number(cut.pieStart) - 90)).toBeLessThan(2);
    expect(cut.pieEnd).toBe(360);
    await tap([300, 100], [300, 100]);
    await expect
      .poll(async () => (await valuesOf(page, 'shape')).pieStart)
      .toBe(0);
  });

  test('a finger makes the selection a path', async ({ page }) => {
    await open(page);
    await call(page, 'select_area', SELECTED);
    await settle(page);
    await openValues(page);
    await doWork(page, 'path');
    await expect.poll(async () => (await paths(page)).length).toBe(1);
  });

  test('a finger picks what a graph’s columns are made of', async ({
    page,
  }) => {
    await open(page);
    await addLayer(page, 'layer:shape', {
      shape: 'star',
      placement: boxAt(20, 20, 100, 100),
    });
    await withGraph(page, { graph: 'column', data: '\tA\tB\nOne\t3\t5' });
    const { on } = await hand(page);
    await openValues(page);
    const design = page.locator('[data-column-design]:visible');
    const list = design.locator('[data-art-at="design"]');
    await expectFingerSized({ list });
    await on(list);
    await on(page.getByRole('menuitemradio').first());
    await expect
      .poll(async () => String((await valuesOf(page, 'graph')).design).length)
      .toBeGreaterThan(5);
  });

  test('in Korean every word of them stands in one line', async ({ page }) => {
    await open(page, '/ko');
    await addLayer(page, 'layer:shape', {
      shape: 'ellipse',
      pieStart: 40,
      placement: boxAt(400, 200, 400, 400),
    });
    const graph = await withGraph(page, {
      graph: 'column',
      data: '\tA\tB\nOne\t3\t5',
    });
    await openValues(page);
    await expectWhole(page, 'graph');
    const steps = await retouched(page);
    await pick(page, steps.find(({ kind }) => kind === 'shape')?.id ?? graph);
    await expectWhole(page, 'piece');
    await call(page, 'select_area', SELECTED);
    await settle(page);
    await expectWhole(page, 'selection');
    for (const name of ['야자수', '금빛 액자', '타오르는 선']) {
      await closeValues(page);
      const sheet = await openAdd(page);
      await sheet.getByRole('combobox').fill(name);
      await page.keyboard.press('Enter');
      await expect(sheet).toBeHidden();
      // What is added shows its values by itself, on a phone too.
      await expect(ui(page).column).toBeVisible();
      await settle(page);
      await expectWhole(page, name);
    }
  });
}
