import type { Page } from '@playwright/test';

import { modelsKept } from '../engine/agent';
import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  test,
} from '../fixtures';
import { importDrawn, libraryOf } from './library';
import { keepLooksModel, standInLooks } from './looks-model';

/*
 * Photos found by what they show (docs/build/items/N-26.md): the words
 * typed find those their picture fits, after the ones whose own words do.
 */

test.use({ diskProfile: true });

const plain = (name: string, color: string) => ({
  name,
  width: 320,
  height: 240,
  color,
});

const PHOTOS = [
  plain('one.png', 'rgb(200 30 30)'),
  plain('two.png', 'rgb(30 180 30)'),
  plain('three.png', 'rgb(30 30 200)'),
  plain('four.png', 'rgb(150 60 60)'),
  plain('red shoes.png', 'rgb(30 30 180)'),
];

const find = (page: Page) =>
  page.getByRole('searchbox', { name: 'Find photos' });

const shown = async (page: Page) =>
  (
    await libraryOf(page)
      .cells.locator('[data-photo-press]')
      .evaluateAll((all) => all.map((each) => each.getAttribute('aria-label')))
  ).map((label) => label?.replace(/\.png.*$/, ''));

test('words find photos by their own words first, then by what they show, the closest first', async ({
  page,
}) => {
  await standInLooks(page);
  await keepLooksModel(page);
  await page.goto('/');
  await modelsKept(page);
  await importDrawn(page, PHOTOS);
  await find(page).fill('red');
  await expect.poll(() => shown(page)).toEqual(['red shoes', 'one', 'four']);
  await find(page).fill('초록');
  await expect.poll(() => shown(page)).toEqual(['two']);
  // A rule holds for them too.
  await callTool(page, 'list_recent', {
    name: null,
    limit: null,
    shows: 'blue',
  }).then(({ data }) =>
    expect(
      (data as { works: { name: string }[] }).works.map(({ name }) => name),
    ).toEqual(['three.png', 'red shoes.png']),
  );
  // Kept: after a reload nothing is looked at again.
  await page.reload();
  await modelsKept(page);
  await find(page).fill('green');
  await expect.poll(() => shown(page)).toEqual(['two']);
});

test('without its model it is offered with its size, and let be it stays away', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, PHOTOS);
  const card = page.locator('[data-models-card]');
  await expect(card).toHaveCount(0);
  await find(page).fill('one');
  await expect(card).toContainText('606.9 MB');
  await expect.poll(() => shown(page)).toEqual(['one']);
  await expectNoCutText(page);
  await expectNoHorizontalOverflow(page);
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await find(page).fill('two');
  await expect.poll(() => shown(page)).toEqual(['two']);
  await expect(card).toHaveCount(0);
});
