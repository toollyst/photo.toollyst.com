import type { Page } from '@playwright/test';

import { expect } from '../fixtures';

/**
 * A screen of the site in px: a window kept between its least and most
 * (`--pop-screen`), or the first one, under the bar (`--pop-first-screen`).
 */
export const screenOf = (
  page: Page,
  token: '--pop-screen' | '--pop-first-screen' = '--pop-screen',
) =>
  page.evaluate((token) => {
    const probe = document.createElement('div');
    probe.style.height = `var(${token})`;
    document.body.append(probe);
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  }, token);

/** The home's first screen, under the bar. */
export const HOME_FIRST = '#app';

/** The home's sections after it, a screen each. */
export const HOME_LATER =
  '#what, #design, #many, #questions, [aria-labelledby="home-start"]';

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

/** The home's first screen is the first screen, every section after it a screen. */
export async function expectHomeScreens(page: Page, where: string) {
  const first = Math.round(await screenOf(page, '--pop-first-screen'));
  const screen = Math.round(await screenOf(page));
  for (const section of await heightsOf(page, HOME_FIRST))
    expect(section.height, `${section.name} at ${where}`).toBe(first);
  for (const section of await heightsOf(page, HOME_LATER))
    expect(section.height, `${section.name} at ${where}`).toBe(screen);
}
