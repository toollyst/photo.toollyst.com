import { expect, test } from '../fixtures';

// The site is always light, in a dark system too (user 2026-10-26): its pop
// look has no dark. From the first paint, so nothing flashes dark.

test.use({ colorScheme: 'dark' });

const PAGES = ['/', '/ko', '/samples', '/samples/product-ad', '/no-such-page'];

for (const path of PAGES) {
  test(`${path} stays light in a dark system`, async ({
    page,
    consoleErrors,
  }) => {
    // Every class the page's root ever had, from before its first paint.
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { rootClasses: string[] }).rootClasses = seen;
      // The document is still empty here: watch it from its root down.
      new MutationObserver(() => {
        const now = document.documentElement?.className ?? '';
        if (now !== seen.at(-1)) seen.push(now);
      }).observe(document, {
        subtree: true,
        childList: true,
        attributeFilter: ['class'],
      });
    });
    await page.goto(path);
    // The browser logs the 404 document itself; nothing else may fail.
    if (path === '/no-such-page')
      consoleErrors.splice(
        0,
        consoleErrors.length,
        ...consoleErrors.filter((error) => !error.includes('404')),
      );
    const look = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return {
        classes: (window as unknown as { rootClasses: string[] }).rootClasses,
        scheme: root.colorScheme,
        paper: root.getPropertyValue('--pop-paper').trim(),
        line: root.getPropertyValue('--pop-line').trim(),
      };
    });
    expect(look.classes.some((name) => /\bdark\b/.test(name))).toBe(false);
    expect(look.classes.at(-1)).toMatch(/\blight\b/);
    expect(look).toMatchObject({
      scheme: 'light',
      paper: '#fbfaf8',
      line: '#16131c',
    });
  });
}
