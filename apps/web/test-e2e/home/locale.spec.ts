import type { Page } from '@playwright/test';

import {
  addText,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  photo,
  test,
  wrappedLabels,
} from '../fixtures';
import { everyPartOfTheEditor } from '../walk';

/*
 * The studio in Korean, under /ko: said in Korean from the static HTML on.
 * The site's languages are test-e2e/site/locale.spec.ts.
 */

/** The studio's parts, by the names the Korean set gives them. */
function ko(page: Page) {
  const home = page.getByRole('region', { name: '홈', exact: true });
  const editor = page.getByRole('region', { name: '캔버스', exact: true });
  const layers = editor.getByRole('navigation', { name: '레이어' });
  return {
    home,
    editor,
    topBar: editor.locator('header').first(),
    layers,
    layerRows: layers.getByRole('listitem'),
    dock: editor.getByRole('toolbar', { name: '도구' }),
    selectionBar: editor.locator('[data-bar]'),
  };
}

/** Opens a photo through Home's picker on a Korean page. */
async function openPhoto(page: Page, name = 'photo.png') {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ko(page)
      .home.getByRole('button', { name: /^사진 열기/ })
      .click(),
  ]);
  await chooser.setFiles([photo(name, 640, 400)]);
  await expect(ko(page).editor).toBeVisible({ timeout: 15_000 });
}

test('the Korean studio is Korean in the static HTML', async ({ request }) => {
  const html = await (await request.get('/ko')).text();
  // The studio, in Korean from the first byte.
  expect(html).toContain('무엇을 만들까요?');
  expect(html).toContain('사진 열기');
  expect(html).not.toContain('Open a photo');
});

test('the editor works in Korean', async ({ page }) => {
  const { home, layerRows, dock, selectionBar } = ko(page);
  await page.goto('/ko');
  await expect(home).toContainText('무엇을 만들까요?');
  await expect(home).toContainText('아직 아무것도 없습니다');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean Home');

  await openPhoto(page);
  await expect(layerRows).toHaveCount(1);
  await expect(dock.getByRole('button', { name: '텍스트' })).toBeVisible();

  // Text: its bar is Korean.
  await addText(page);
  await expect(layerRows).toHaveCount(2);
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  await expect(
    selectionBar.getByRole('region', { name: '텍스트', exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('complementary', { name: '속성' })).toBeVisible();
  await expect(ko(page).topBar).toContainText('방금 수정함');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean editor');
});

test('Korean labels stay on one line at the narrowest window', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto('/ko');
  const problems: string[] = [];
  const check = async (state: string) => {
    await page.waitForTimeout(150);
    for (const p of await wrappedLabels(page)) problems.push(`${state}: ${p}`);
    await expectNoCutText(page, state);
    await expectNoHorizontalOverflow(page);
  };
  await check('home');
  await openPhoto(page, '여름 휴가 사진.png');
  await everyPartOfTheEditor(page, check);
  expect(problems).toEqual([]);
});
