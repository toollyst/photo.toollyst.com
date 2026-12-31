import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import { startWithEveryModel } from '../engine/models/every-model';
import {
  answersSaved,
  drawn,
  idle,
  reopened,
  savedProject,
} from '../engine/models/kept';
import { expect, openWithPicker, test } from '../fixtures';
import { put } from '../screens/column';
import { historyOf, openHistory } from './history';

/*
 * Snapshots with their small pictures, there as they were when the work or
 * its project file opens again (docs/build/items/S-18.md): seen and gone
 * back to, and no model is asked again.
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 90_000 });

/** The snapshots listed, and their pictures. */
const listed = async (page: Page) => {
  const { snapshots } = historyOf(page);
  await expect(snapshots.locator('img')).toHaveCount(2);
  return snapshots.getByRole('listitem').evaluateAll((all) =>
    all.map((each) => ({
      name: each.querySelector('button span + span')?.firstChild?.textContent,
      picture: each.querySelector('img')?.src,
    })),
  );
};

test('snapshots with what a model cleaned are there again, and gone back to with no model run', async ({
  page,
}) => {
  const every = await startWithEveryModel(page);
  await drawn(page, every, [900, 600], async (_, photoId) => {
    const { stepId } = await put(page, 'layer:denoise', { strength: 100 });
    await idle(page);
    await openHistory(page);
    const { take } = historyOf(page);
    await take.click();
    await page.keyboard.type('Clean');
    await page.keyboard.press('Enter');
    await call(page, 'remove', { photoId, id: stepId });
    await put(page, 'layer:adjust', { exposure: 60 });
    await idle(page);
    await take.click();
    await page.keyboard.press('Enter');
  });
  const before = await listed(page);
  expect(before.map(({ name }) => name)).toEqual(['Snapshot 2', 'Clean']);
  expect(before[0].picture).not.toBe(before[1].picture);
  const photoId = page.url().split('/').at(-1) as string;
  await answersSaved(page, photoId, 0);
  const project = await savedProject(page);

  const again = async () => {
    const ran = { ...every.runs };
    await openHistory(page);
    expect(await listed(page)).toEqual(before);
    await historyOf(page).chip('Clean').getByRole('button').first().click();
    await expect(historyOf(page).now).toHaveText('Go back to Clean');
    await idle(page);
    expect(every.runs).toEqual(ran);
  };
  await reopened(page);
  await again();
  await page.goto('/');
  await openWithPicker(page, [project]);
  await idle(page);
  await again();
});
