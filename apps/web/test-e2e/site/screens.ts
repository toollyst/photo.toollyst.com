import type { Page } from '@playwright/test';

/**
 * A screen of the site, in px: the window under the bar, kept between its
 * least and most (`--pop-screen`).
 */
export const screenOf = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.height = 'var(--pop-screen)';
    document.body.append(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  });

/** The home's sections that are a screen each. */
export const HOME_SCREENS =
  '#app, #what, #design, #many, #questions, [aria-labelledby="home-start"]';

/** The first screen of the samples and of a sample (their lemon fields). */
export const FIRST_SCREEN = 'main > section:first-of-type';

/** Each section's name and height, in px. */
export const heightsOf = (page: Page, sections: string) =>
  page.locator(sections).evaluateAll((nodes) =>
    nodes.map((node) => ({
      name: node.id || node.getAttribute('aria-labelledby') || '?',
      height: Math.round(node.getBoundingClientRect().height),
    })),
  );
