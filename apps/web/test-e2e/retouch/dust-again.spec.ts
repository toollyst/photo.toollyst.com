import { call, photos } from '../engine/agent';
import { dialogOf, notice } from '../files/put-on-photos';
import { expect, openWithPicker, test, ui } from '../fixtures';
import { depths, dustySky, SPECKS } from './dust';

/*
 * Dust healed by an agent, and pasted on another photo that has it
 * elsewhere: looked for there again, not healed where the first had it
 * (docs/build/items/N-30.md).
 */

/** How far the other photo's dust is from the first one's, px. */
const BY = 40;

test('pasted on another photo, dust is healed where that one has it', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await openWithPicker(page, [
    dustySky('first.png'),
    dustySky('second.png', BY),
  ]);
  const ids = Object.fromEntries(
    (await photos(page)).map(({ name, photoId }) => [name, photoId as string]),
  );
  const [first, second] = [ids['first.png'], ids['second.png']];
  const healed = await call(page, 'dust', { photoId: first });
  expect(healed.healed).toBe(SPECKS.length);
  expect(Math.max(...(await depths(page, first)))).toBeLessThan(4);
  expect(Math.min(...(await depths(page, second, BY)))).toBeGreaterThan(6);

  await page.locator(`[data-open-photo="${first}"]`).click();
  const { column } = ui(page);
  await column.getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('menuitem', { name: 'Paste its edits on the others…' })
    .click();
  const { dialog, ready, paste } = dialogOf(page);
  // Off at first, as most retouching is of one photo alone.
  await dialog.getByRole('checkbox', { name: 'Retouching' }).click();
  await ready();
  await paste(1).click();
  await expect(notice(page, 'Edits pasted on 1 photo')).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect
    .poll(async () => Math.max(...(await depths(page, second, BY))))
    .toBeLessThan(4);
});
