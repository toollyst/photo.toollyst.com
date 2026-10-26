import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { stepsOf, tagOf } from './sample-page';

// The scroll leads a sample's steps (user 2026-10-26): the card on the line
// (the middle of what the band leaves) is the step; before the cards and
// past them, the finished picture. The cards and the buttons scroll a card
// to the line, one step at a time. Registered by each device's spec.

/** A sample of 12 steps. */
const SAMPLE = 'samples/product-ad';

const cardsOf = (page: Page) =>
  stepsOf(page).getByRole('listitem').getByRole('button');

/**
 * The line the steps cross, from the window's top, as the page has it: in
 * the window with a phone's bars shown (`svh`).
 */
const lineOf = (page: Page) =>
  page.evaluate(() => {
    const band = document.querySelector<HTMLElement>('#steps div.sticky');
    const over =
      band && !matchMedia('(min-width: 64rem)').matches ? band.offsetHeight : 0;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;height:100svh;width:0';
    document.body.append(probe);
    const height = probe.offsetHeight;
    probe.remove();
    return over + (height - over) / 2;
  });

/** Puts card `at`'s middle on the line at once, as a scroll would. */
export async function scrollToLine(page: Page, at: number) {
  const line = await lineOf(page);
  await cardsOf(page)
    .nth(at)
    .evaluate((card, line) => {
      const box = card.getBoundingClientRect();
      window.scrollBy({
        top: box.top + box.height / 2 - line,
        behavior: 'instant',
      });
    }, line);
}

/** Puts card `at`'s end just over the line at once, as it leaves it. */
async function endToLine(page: Page, at: number) {
  const line = await lineOf(page);
  await cardsOf(page)
    .nth(at)
    .evaluate((card, line) => {
      const box = card.getBoundingClientRect();
      window.scrollBy({ top: box.bottom - 2 - line, behavior: 'instant' });
    }, line);
}

/** Which card is the step now (the one marked current). */
const currentOf = (page: Page) =>
  cardsOf(page).evaluateAll((cards) =>
    cards.findIndex((card) => card.getAttribute('aria-current') === 'step'),
  );

/** Whether card `at` is on the line and the window has come to rest. */
export const restsOn = (page: Page, at: number) =>
  lineOf(page).then((line) =>
    cardsOf(page)
      .nth(at)
      .evaluate(
        (card, line) =>
          new Promise<boolean>((done) => {
            const from = scrollY;
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                const box = card.getBoundingClientRect();
                done(scrollY === from && box.top <= line && box.bottom >= line);
              }),
            );
          }),
        line,
      ),
  );

/**
 * Once the page's script has taken over the steps: before that, Play is a
 * plain jump to #steps and the cards don't lead the picture.
 */
export async function hydrated(page: Page) {
  await expect(stepsOf(page).locator('ol[data-ready]')).toBeAttached();
}

/** The room the steps leave after their last card, once measured. */
const endRoomOf = (page: Page) =>
  page
    .locator('#steps [data-end-room]')
    .evaluate((room) => (room as HTMLElement).offsetHeight);

/** What a reader last heard of the steps. */
const saidOf = (page: Page) =>
  stepsOf(page).locator('p[aria-live]').textContent();

/** "Step 5 of 12: …", in either language. */
const said = (n: number) =>
  new RegExp(`^(Step ${n} of 12|12단계 중 ${n}단계): `);

/** Whether the window has not scrolled for a quarter of a second. */
const stillFor = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<boolean>((done) => {
        const from = scrollY;
        setTimeout(() => done(scrollY === from), 250);
      }),
  );

/** Every step the cards are at from now on, in turn. */
async function recordSteps(page: Page) {
  await stepsOf(page)
    .locator('ol')
    .evaluate((list) => {
      const seen: number[] = [];
      (window as unknown as { steps: number[] }).steps = seen;
      new MutationObserver(() => {
        const at = [...list.querySelectorAll('button')].findIndex(
          (card) => card.getAttribute('aria-current') === 'step',
        );
        if (at !== seen.at(-1)) seen.push(at);
      }).observe(list, { subtree: true, attributeFilter: ['aria-current'] });
    });
  return () =>
    page.evaluate(() => (window as unknown as { steps: number[] }).steps);
}

/** The step's tag, whichever the language: "Step 04 / 12", "단계 04 / 12". */
const tag = (n: number) =>
  new RegExp(`^(Step|단계) ${String(n).padStart(2, '0')} / 12$`);

/** Places that may not move as the steps go: the cards' in the page, the band's in the window. */
export const placesOf = (page: Page) =>
  page.evaluate(() => {
    const round = (n: number) => Math.round(n * 2) / 2;
    const cards = [...document.querySelectorAll('#steps ol > li')].map(
      (card) => {
        const box = card.getBoundingClientRect();
        return [box.x, box.y + scrollY, box.width, box.height].map(round);
      },
    );
    const band = [
      ...document.querySelectorAll('#steps div.sticky, #steps div.sticky > *'),
    ].map((part) => {
      const box = part.getBoundingClientRect();
      return [box.x, box.width, box.height].map(round);
    });
    return { cards, band };
  });

export function scrollLedSteps() {
  for (const prefix of ['', '/ko']) {
    const path = `${prefix}/${SAMPLE}`;

    test(`${path}: the scroll leads the steps`, async ({ page }) => {
      await page.goto(path);
      await hydrated(page);
      // Before the cards, the finished picture.
      await expect(tagOf(page)).toHaveText(tag(12));
      for (const at of [3, 7, 0]) {
        await scrollToLine(page, at);
        await expect.poll(() => currentOf(page)).toBe(at);
        await expect(tagOf(page)).toHaveText(tag(at + 1));
      }
      // Past the cards, the last step; back before them, the finished one.
      await page.evaluate(() =>
        window.scrollTo({
          top: document.documentElement.scrollHeight,
          behavior: 'instant',
        }),
      );
      await expect.poll(() => currentOf(page)).toBe(11);
      await scrollToLine(page, 5);
      await expect.poll(() => currentOf(page)).toBe(5);
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: 'instant' }),
      );
      await expect.poll(() => currentOf(page)).toBe(11);
      await expect(tagOf(page)).toHaveText(tag(12));
    });

    test(`${path}: the buttons and the cards scroll a card to the line, one step at a time`, async ({
      page,
    }) => {
      await page.goto(path);
      await hydrated(page);
      await scrollToLine(page, 2);
      await expect.poll(() => currentOf(page)).toBe(2);
      const steps = await recordSteps(page);
      const next = stepsOf(page).getByRole('button', {
        name: /^(Next step|다음 단계)$/,
      });
      const back = stepsOf(page).getByRole('button', {
        name: /^(Step before|이전 단계)$/,
      });
      for (const at of [3, 4, 5]) {
        await next.click();
        await expect.poll(() => restsOn(page, at)).toBe(true);
        await expect(tagOf(page)).toHaveText(tag(at + 1));
      }
      // The card after the one at the line, pressed.
      await cardsOf(page).nth(6).click();
      await expect.poll(() => restsOn(page, 6)).toBe(true);
      await back.click();
      await expect.poll(() => restsOn(page, 5)).toBe(true);
      // Each step once, none passed on the way.
      expect(await steps()).toEqual([3, 4, 5, 6, 5]);
    });

    test(`${path}: as the steps go, the cards keep their places and the band its own`, async ({
      page,
    }) => {
      await page.goto(path);
      await hydrated(page);
      await scrollToLine(page, 4);
      await expect.poll(() => restsOn(page, 4)).toBe(true);
      const before = await placesOf(page);
      await stepsOf(page)
        .getByRole('button', { name: /^(Next step|다음 단계)$/ })
        .click();
      await expect.poll(() => restsOn(page, 5)).toBe(true);
      expect(await placesOf(page)).toEqual(before);
    });

    test(`${path}: a card pressed far off is the only step on the way`, async ({
      page,
    }) => {
      await page.goto(path);
      await hydrated(page);
      await scrollToLine(page, 2);
      await expect.poll(() => currentOf(page)).toBe(2);
      const steps = await recordSteps(page);
      // Pressed where it is, the window not moved to it first.
      await cardsOf(page).nth(9).dispatchEvent('click');
      await expect.poll(() => restsOn(page, 9)).toBe(true);
      expect(await steps()).toEqual([9]);
    });

    test(`${path}: Play brings each step's card to the line, and stops for a scroll`, async ({
      page,
    }) => {
      await page.goto(path);
      await hydrated(page);
      await page
        .getByRole('link', { name: /^(Play the|\d+단계 재생)/ })
        .click();
      await expect(page.locator('#steps-title')).toBeFocused();
      for (const at of [0, 1, 2]) {
        await expect
          .poll(() => restsOn(page, at), { timeout: 10000 })
          .toBe(true);
        await expect(tagOf(page)).toHaveText(tag(at + 1));
      }
      // As it plays, a reader has heard only its first step.
      expect(await saidOf(page)).toMatch(said(1));
      // A person's own scroll takes over: Play goes no further.
      const middle = page.viewportSize();
      await page.mouse.move(
        (middle?.width ?? 0) / 2,
        (middle?.height ?? 0) / 2,
      );
      await page.mouse.wheel(0, 120);
      // The wheel's own scroll glides; once it is still, a card to the line.
      await expect.poll(() => stillFor(page)).toBe(true);
      await scrollToLine(page, 4);
      await expect.poll(() => currentOf(page)).toBe(4);
      // Where it rests, said.
      await expect.poll(() => saidOf(page)).toMatch(said(5));
      await page.waitForTimeout(3500);
      expect(await currentOf(page)).toBe(4);
    });

    test(`${path}: the last card crosses the line too, the picture held, then the next samples`, async ({
      page,
    }) => {
      await page.goto(path);
      await hydrated(page);
      await expect.poll(() => endRoomOf(page)).toBeGreaterThan(0);
      // Across the line to its end, as every other card goes.
      await endToLine(page, 11);
      await expect.poll(() => restsOn(page, 11)).toBe(true);
      await expect.poll(() => currentOf(page)).toBe(11);
      await expect(tagOf(page)).toHaveText(tag(12));
      await expect(tagOf(page)).toBeInViewport();
      // The band is still where it sticks.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const band =
              document.querySelector<HTMLElement>('#steps div.sticky');
            if (!band) return false;
            const top = parseFloat(getComputedStyle(band).top);
            return Math.abs(band.getBoundingClientRect().top - top) < 1;
          }),
        )
        .toBe(true);
      // Room, not more to read: a window's scroll on, the next samples.
      await page.evaluate(() =>
        window.scrollBy({ top: innerHeight, behavior: 'instant' }),
      );
      await expect(
        page.getByRole('region', { name: /^(More samples|다른 샘플)$/ }),
      ).toBeInViewport();
    });

    test.describe('with less motion', () => {
      test.use({ reducedMotion: 'reduce' });

      test(`${path}: a card is brought to the line at once`, async ({
        page,
      }) => {
        await page.goto(path);
        await hydrated(page);
        await scrollToLine(page, 2);
        await expect.poll(() => currentOf(page)).toBe(2);
        const steps = await recordSteps(page);
        const from = await page.evaluate(() => scrollY);
        await stepsOf(page)
          .getByRole('button', { name: /^(Next step|다음 단계)$/ })
          .click();
        // At once: the window is already there when the press returns.
        expect(await page.evaluate(() => scrollY)).not.toBe(from);
        await expect.poll(() => restsOn(page, 3)).toBe(true);
        expect(await steps()).toEqual([3]);
      });
    });
  }
}
