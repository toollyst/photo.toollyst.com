import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  photo,
  stubCutoutModel,
  test,
  wrappedLabels,
} from './fixtures';

/*
 * Korean lives under /ko: the same pages and the same editor, said in Korean
 * from the static HTML on. English pages stay as they were and carry no
 * Korean texts.
 */

const HANGUL = /[가-힣]/;

/** The Korean windows, by the names the Korean set gives them. */
function ko(page: Page) {
  const photosPanel = page.getByRole('region', { name: '사진', exact: true });
  return {
    photosPanel,
    photoRows: photosPanel.getByRole('listitem'),
    layersPanel: page.getByRole('region', { name: '레이어', exact: true }),
    toolsPanel: page.getByRole('region', { name: '도구', exact: true }),
    propertiesPanel: page.getByRole('region', { name: '속성', exact: true }),
    canvas: page.getByRole('region', { name: '캔버스', exact: true }),
  };
}

/**
 * Opens ⌘K on a page that has just loaded: another language is another
 * document, so the keys work once it has hydrated.
 */
async function openPalette(page: Page, placeholder: string) {
  const input = page.getByPlaceholder(placeholder).last();
  await expect(async () => {
    if (!(await input.isVisible())) {
      await page.keyboard.press('ControlOrMeta+k');
    }
    await expect(input).toBeVisible({ timeout: 1000 });
  }).toPass();
  return input;
}

/** Opens a photo through the picker on a Korean page. */
async function openPhoto(page: Page) {
  const { photoRows } = ko(page);
  const before = await photoRows.count();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '사진 선택' }).click(),
  ]);
  await chooser.setFiles([photo()]);
  await expect(photoRows).toHaveCount(before + 1, { timeout: 15_000 });
}

test('the Korean start page is Korean in the static HTML', async ({
  request,
}) => {
  const html = await (await request.get('/ko')).text();
  expect(html).toContain('<html lang="ko"');
  expect(html).toMatch(/<h1[^>]*>[^<]*[가-힣]/);
  expect(html).toContain('사진이 업로드되나요?');
  expect(html).toContain('property="og:locale" content="ko_KR"');
  expect(html).toContain(
    '<link rel="canonical" href="https://photo.toollyst.com/ko"',
  );
  // The editor around the page too, not only the article.
  expect(html).toContain('사진 선택');
  expect(html).not.toContain('Choose photo');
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
    return texts.some((text) => text.includes('아직 사진이 없습니다'));
  };
  expect(await holdsTheSet(await scriptsOf('/'))).toBe(false);
  expect(await holdsTheSet(await scriptsOf('/ko'))).toBe(true);
});

test('the editor works in Korean', async ({ page }) => {
  const { photosPanel, layersPanel, toolsPanel, propertiesPanel, canvas } =
    ko(page);
  await page.goto('/ko');
  await expect(photosPanel).toContainText('아직 사진이 없습니다');
  await expectNoHorizontalOverflow(page);

  await openPhoto(page);
  await expect(canvas).toBeVisible();
  await expect(layersPanel.getByRole('listitem')).toHaveText([/^배경/]);

  // A tool from the list: its row, its summary and its form are Korean.
  await toolsPanel.getByRole('button', { name: /^흑백/ }).first().click();
  await expect(layersPanel.getByRole('listitem').first()).toContainText(HANGUL);
  await expect(propertiesPanel).toContainText('설정');
  await expect(propertiesPanel.locator('label').first()).toContainText(HANGUL);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean workspace');
});

test('a Korean tool page starts with its tool and links stay in Korean', async ({
  page,
}) => {
  const { propertiesPanel } = ko(page);
  await page.goto('/ko/tools/resize-image');
  await expect(
    page.getByRole('heading', { level: 1, name: '이미지 크기 조절' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: '이미지 크기 조절 방법' }),
  ).toBeVisible();

  await openPhoto(page);
  await expect(propertiesPanel).toContainText('설정');
  await expect(propertiesPanel).toContainText(HANGUL);

  await page.getByRole('tab', { name: '시작' }).click();
  await page
    .getByRole('navigation', { name: '현재 위치' })
    .getByRole('link', { name: '도구' })
    .click();
  await expect(page).toHaveURL(/\/ko\/tools$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  // Every tool on the list links to its Korean page.
  const hrefs = await page
    .locator('.ws-start-content a[href*="/tools/"]')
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

test('⌘K switches the language and finds tools in both', async ({ page }) => {
  await page.goto('/desktop');
  await (await openPalette(page, 'Search tools and commands')).fill('한국어');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/ko\/desktop$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');

  // Korean words and the English name both find a tool.
  for (const typed of ['크기 조절', 'resize']) {
    await (await openPalette(page, '도구와 명령 검색')).fill(typed);
    await expect(
      page.getByRole('dialog').getByRole('option', { name: /크기 조절/ }),
    ).not.toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  }

  await (await openPalette(page, '도구와 명령 검색')).fill('English');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/desktop$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('Quick is Korean too', async ({ page }) => {
  await page.goto('/ko');
  await page
    .getByRole('group', { name: '보기' })
    .getByRole('button', { name: 'Quick' })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-app-view', 'quick');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: '사진 선택' }).first().click(),
  ]);
  await chooser.setFiles([photo()]);
  await expect(page.getByRole('button', { name: /^다운로드/ })).toBeVisible({
    timeout: 15_000,
  });
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Korean Quick');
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

test('Korean labels stay on one line in the narrowest layout', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { toolsPanel, layersPanel, propertiesPanel } = ko(page);
  await stubCutoutModel(page);
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/ko');
  // Narrower than the columns allow, so they sit at their minimum.
  await page.evaluate(() =>
    localStorage.setItem(
      'workspace-layout',
      JSON.stringify({
        state: {
          panes: { photos: true, steps: true, tools: true, settings: true },
          leftWidth: 100,
          rightWidth: 100,
          photosRatio: 0.4,
          toolsRatio: 0.4,
        },
        version: 0,
      }),
    ),
  );
  await page.reload();

  const problems: string[] = [];
  const check = async (state: string) => {
    await page.waitForTimeout(150);
    for (const p of await wrappedLabels(page)) problems.push(`${state}: ${p}`);
    await expectNoCutText(page, state);
    await expectNoHorizontalOverflow(page);
  };

  await check('start');
  await openPhoto(page);
  await check('photo open');

  // Every tab of the tools window, each list scrolled through.
  const tabs = toolsPanel.getByRole('tab');
  for (let tab = 0; tab < (await tabs.count()); tab++) {
    await tabs.nth(tab).click();
    await check(`tools tab ${tab}`);
  }
  await tabs.first().click();

  // Each tool's row in Layers, its summary and its whole form.
  const tools = toolsPanel.getByRole('button').filter({ hasText: HANGUL });
  const count = await tools.count();
  expect(count).toBeGreaterThan(40);
  for (let index = 0; index < count; index++) {
    const name = (await tools.nth(index).innerText()).split('\n')[0];
    await tools.nth(index).click();
    await check(`tool ${name}`);
    await page.keyboard.press('ControlOrMeta+z');
  }

  // Manual layers: the menu, a text layer and each kind of mask.
  await layersPanel.getByRole('button', { name: '레이어 추가' }).click();
  await check('add layer menu');
  await page.getByRole('menuitem', { name: '텍스트', exact: true }).click();
  await check('text layer');
  const mask = propertiesPanel.getByRole('combobox', { name: '마스크' });
  const kinds = await mask.locator('option').count();
  for (let kind = 1; kind < kinds; kind++) {
    await mask.selectOption({ index: kind });
    await check(`mask ${kind}`);
  }
  expect(problems).toEqual([]);
});
