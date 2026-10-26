import { layerSpecs } from '@photo/engine/testing';

import { expect, test } from '../fixtures';

// The site draws nothing: its pages say texts through the editor's i18n
// and links through its host, never the engine. A layer's description is
// in its spec only, so a page whose code says one carries the engine
// (RT-51: every layer spec, about 0.5 MB, rode on every page). Korean pages
// carry the descriptions as their language's keys, so only English pages
// are read.

const DESCRIPTIONS = Object.values(layerSpecs).map(
  ({ description }) => description,
);

test('the site’s pages carry no layer of the engine', async ({
  page,
  request,
  consoleErrors,
}) => {
  const scripts = new Set<string>();
  page.on('request', (asked) => {
    if (asked.resourceType() === 'script') scripts.add(asked.url());
  });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.goto('/samples/dusk-house');
  await page.waitForLoadState('networkidle');
  await page.goto('/no-such-page');
  await page.waitForLoadState('networkidle');
  // The browser logs the 404 document itself; nothing else may fail.
  consoleErrors.splice(
    0,
    consoleErrors.length,
    ...consoleErrors.filter((error) => !error.includes('404')),
  );

  expect(scripts.size).toBeGreaterThan(0);
  const carried: string[] = [];
  for (const url of scripts) {
    const code = await (await request.get(url)).text();
    const said = DESCRIPTIONS.filter((description) =>
      code.includes(description),
    );
    if (said.length) carried.push(`${url}: ${said.length} layers`);
  }
  expect(carried).toEqual([]);
});

// The Korean pages register the site's Korean alone (RT-162: the whole set,
// the editor's and the engine's texts, about 390 KB, rode on every /ko page;
// the site's own is about 120 KB). The same page in Korean may carry only
// that much more script than in English.
const KOREAN_BUDGET = 160 * 1024;

test('the Korean pages carry the site’s Korean only', async ({
  page,
  request,
}) => {
  const scriptsOf = async (path: string) => {
    const scripts = new Set<string>();
    const listen = (asked: { resourceType(): string; url(): string }) => {
      if (asked.resourceType() === 'script') scripts.add(asked.url());
    };
    page.on('request', listen);
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    page.off('request', listen);
    return Promise.all(
      [...scripts].map(async (url) => (await request.get(url)).text()),
    );
  };
  const bytes = (codes: string[]) =>
    codes.reduce((sum, code) => sum + Buffer.byteLength(code), 0);

  for (const path of ['/', '/samples/dusk-house']) {
    const english = await scriptsOf(path);
    const korean = await scriptsOf(path === '/' ? '/ko' : `/ko${path}`);
    // The studio's words (Recent's "Nothing here yet") are not the site's.
    expect(korean.some((code) => code.includes('아직 아무것도 없습니다'))).toBe(
      false,
    );
    expect(bytes(korean) - bytes(english)).toBeLessThan(KOREAN_BUDGET);
  }
});
