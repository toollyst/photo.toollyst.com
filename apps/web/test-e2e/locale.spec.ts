import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  photo,
  test,
  wrappedLabels,
} from './fixtures';
import { everyPartOfTheEditor } from './walk';

/*
 * Korean lives under /ko: the same pages and the same studio, said in
 * Korean from the static HTML on. English pages stay as they were and carry
 * no Korean texts.
 */

const HANGUL = /[가-힣]/;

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

test('the Korean Home is Korean in the static HTML', async ({ request }) => {
  const html = await (await request.get('/ko')).text();
  expect(html).toContain('<html lang="ko"');
  expect(html).toMatch(/<h1[^>]*>[^<]*[가-힣]/);
  expect(html).toContain('사진이 업로드되나요?');
  expect(html).toContain('property="og:locale" content="ko_KR"');
  expect(html).toContain(
    '<link rel="canonical" href="https://photo.toollyst.com/ko"',
  );
  // The studio around the page too, not only the article.
  expect(html).toContain('무엇을 만들까요?');
  expect(html).toContain('사진 열기');
  expect(html).not.toContain('Open a photo');
});

test('each language names the other for search engines', async ({ page }) => {
  for (const [path, lang] of [
    ['/tools/resize-image', 'en'],
    ['/ko/tools/resize-image', 'ko'],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    for (const [hreflang, href] of [
      ['en', 'https://photo.toollyst.com/tools/resize-image'],
      ['ko', 'https://photo.toollyst.com/ko/tools/resize-image'],
      ['x-default', 'https://photo.toollyst.com/tools/resize-image'],
    ]) {
      await expect(
        page.locator(`link[rel="alternate"][hreflang="${hreflang}"]`),
      ).toHaveAttribute('href', href);
    }
  }
});

test('English pages carry no Korean texts', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  // Only the link to the Korean page is in Korean.
  expect(html.replaceAll('한국어', '')).not.toMatch(HANGUL);
  expect(html).toContain('<html lang="en"');

  // The Korean set is a script of its own, loaded by Korean pages only.
  const scriptsOf = async (path: string) => {
    await page.goto(path);
    return page
      .locator('script[src*="/_next/"]')
      .evaluateAll((scripts) =>
        scripts.map((script) => (script as HTMLScriptElement).src),
      );
  };
  const holdsTheSet = async (sources: string[]) => {
    const texts = await Promise.all(
      sources.map(async (src) => (await request.get(src)).text()),
    );
    return texts.some((text) => text.includes('아직 샘플이 없습니다'));
  };
  expect(await holdsTheSet(await scriptsOf('/'))).toBe(false);
  expect(await holdsTheSet(await scriptsOf('/ko'))).toBe(true);
});

test('the editor works in Korean', async ({ page }) => {
  const { home, layerRows, dock, selectionBar } = ko(page);
  await page.goto('/ko');
  await expect(home).toContainText('무엇을 만들까요?');
  await expect(home).toContainText('아직 샘플이 없습니다');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean Home');

  await openPhoto(page);
  await expect(layerRows).toHaveCount(1);
  await expect(dock.getByRole('button', { name: '텍스트' })).toBeVisible();

  // Text: its bar is Korean.
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);
  await expect(selectionBar).toHaveAttribute('data-bar', 'text');
  await expect(
    selectionBar.getByRole('toolbar', { name: '텍스트' }),
  ).toBeVisible();
  await expect(ko(page).topBar).toContainText('방금 수정함');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean editor');
});

test('a Korean tool page starts with its tool and links stay in Korean', async ({
  page,
}) => {
  const { home } = ko(page);
  await page.goto('/ko/tools/resize-image');
  await expect(
    page.getByRole('heading', { level: 1, name: '이미지 크기 조절' }),
  ).toBeAttached();
  await expect(
    page.getByRole('heading', { level: 2, name: '이미지 크기 조절 방법' }),
  ).toBeAttached();

  await openPhoto(page);
  const read = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'ask',
  );
  expect(JSON.stringify(read.data)).toContain('resize-image');

  // Home again: the page's text, its links in Korean.
  await ko(page).topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  const crumbs = home.getByRole('navigation', { name: '현재 위치' });
  await crumbs.scrollIntoViewIfNeeded();
  await crumbs.getByRole('link', { name: '도구' }).click();
  await expect(page).toHaveURL(/\/ko\/tools$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  // Every tool on the list links to its Korean page.
  const hrefs = await home
    .locator('article a[href*="/tools/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThan(50);
  expect(hrefs.filter((href) => !href?.startsWith('/ko/tools/'))).toEqual([]);
});

test('the page links to itself in the other language', async ({ page }) => {
  await page.goto('/tools/crop-image');
  await page
    .getByRole('navigation', { name: 'Language' })
    .getByRole('link', { name: '한국어' })
    .click();
  await expect(page).toHaveURL(/\/ko\/tools\/crop-image$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');

  await page
    .getByRole('navigation', { name: '언어' })
    .getByRole('link', { name: 'English' })
    .click();
  await expect(page).toHaveURL(/\/tools\/crop-image$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('every page is in the sitemap in both languages, and every Korean tool page is written in Korean', async ({
  request,
}) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1]).pathname,
  );
  const english = urls.filter((path) => !/^\/ko(\/|$)/.test(path));
  const korean = urls.filter((path) => /^\/ko(\/|$)/.test(path));
  expect(korean.sort()).toEqual(
    english.map((path) => (path === '/' ? '/ko' : `/ko${path}`)).sort(),
  );
  expect(sitemap).toContain('hreflang="ko"');

  const titles = new Set<string>();
  const descriptions = new Set<string>();
  const toolPages = korean.filter((path) => path.startsWith('/ko/tools/'));
  expect(toolPages.length).toBeGreaterThan(50);
  for (const path of toolPages) {
    const html = await (await request.get(path)).text();
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    const description =
      html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
    expect(title, path).toMatch(HANGUL);
    expect(description, path).toMatch(HANGUL);
    expect(html, path).toContain('사진이 업로드되나요?');
    titles.add(title);
    descriptions.add(description);
  }
  // No two pages compete for one search.
  expect(titles.size).toBe(toolPages.length);
  expect(descriptions.size).toBe(toolPages.length);

  const llms = await (await request.get('/ko/llms.txt')).text();
  expect(llms).toMatch(HANGUL);
  expect(llms).toContain('https://photo.toollyst.com/ko/tools/resize-image');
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
