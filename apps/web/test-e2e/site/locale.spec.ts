import { expect, test } from '../fixtures';

/*
 * The site in two languages: Korean under /ko, said in Korean from the
 * static HTML on; English pages carry no Korean texts.
 */

const HANGUL = /[가-힣]/;

test('the Korean home page is Korean in the static HTML', async ({
  request,
}) => {
  const html = await (await request.get('/ko')).text();
  expect(html).toContain('<html lang="ko"');
  expect(html).toContain('property="og:locale" content="ko_KR"');
  expect(html).toContain(
    '<link rel="canonical" href="https://photo.toollyst.com/ko"',
  );
  expect(html).toContain('손으로 고치거나,');
  expect(html).toContain('말로 시키세요.');
  expect(html).not.toContain('Edit by hand.');
});

test('each language names the other for search engines', async ({ page }) => {
  for (const [path, lang] of [
    ['/', 'en'],
    ['/ko', 'ko'],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    for (const [hreflang, href] of [
      ['en', 'https://photo.toollyst.com'],
      ['ko', 'https://photo.toollyst.com/ko'],
      ['x-default', 'https://photo.toollyst.com'],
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
    return texts.some((text) => text.includes('아직 아무것도 없습니다'));
  };
  expect(await holdsTheSet(await scriptsOf('/'))).toBe(false);
  expect(await holdsTheSet(await scriptsOf('/ko'))).toBe(true);
});

test('the page links to itself in the other language', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Language' })
    .getByRole('link', { name: '한국어' })
    .click();
  await expect(page).toHaveURL(/\/ko$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');

  await page
    .getByRole('navigation', { name: '언어' })
    .getByRole('link', { name: 'English' })
    .click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('every page is in the sitemap in both languages', async ({ request }) => {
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

  const llms = await (await request.get('/ko/llms.txt')).text();
  expect(llms).toMatch(HANGUL);
  expect(llms).toContain('https://photo.toollyst.com/ko');
});
