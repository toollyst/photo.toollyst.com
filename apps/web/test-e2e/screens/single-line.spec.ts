import {
  expect,
  LONG_NAME,
  openWithPicker,
  photo,
  test,
  ui,
} from '../fixtures';
import { checker, everyPartOfTheEditor } from '../walk';

/*
 * Labels never break onto a second line, at the narrowest window the studio
 * is made for: buttons, tabs, layer names, bars and sheet labels stay on
 * one line, and nothing is cut off to make them. Prose (sentences in
 * paragraphs, the page's own article) wraps like any text.
 */

test('labels stay on one line at the narrowest window', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1024, height: 700 });
  const { problems, check } = checker(page);
  await page.goto('/');
  await check('home');
  await openWithPicker(page, [photo(LONG_NAME, 640, 400)]);
  await everyPartOfTheEditor(page, check);

  // Home again, with Recent.
  await ui(page).topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(ui(page).recent.getByRole('listitem')).toHaveCount(1);
  await check('home with recent');
  expect(problems).toEqual([]);
});
