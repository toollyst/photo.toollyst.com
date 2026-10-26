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
  await page.goto('/samples');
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
