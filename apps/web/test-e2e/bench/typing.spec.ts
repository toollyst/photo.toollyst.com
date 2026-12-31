import { addLayer, call } from '../engine/agent';
import { expect, notBusy, openWithPicker, settle, test, ui } from '../fixtures';
import { largeScene } from '../screens/add-sheet';
import { photoBox } from '../selection/area-draw';
import { caretAt, field } from '../text/typing';
import { traced } from './traced';

/*
 * Letters typed on a 24 MP photo, and the list of fonts scrolled
 * (docs/build/items/S-60.md): how long the window is held, and how long a
 * letter takes to show.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/typing --project=bench
 */

/** The longest task of each letter typed, the shortest first. */
const byLetter = ({ tasks, moves }: Awaited<ReturnType<typeof traced>>) =>
  moves
    .map((from, i) =>
      Math.max(
        0,
        ...tasks
          .filter(({ at }) => at > from - 5 && at < (moves[i + 1] ?? 1e15) - 5)
          .map(({ ran }) => ran),
      ),
    )
    .sort((a, b) => a - b)
    .map((ran) => ran.toFixed(0))
    .join(' ');
const longest = ({ tasks }: Awaited<ReturnType<typeof traced>>) =>
  Math.max(0, ...tasks.map(({ ran }) => ran)).toFixed(1);

const WORDS = '가을 하늘은 높고 푸르며 the quick brown fox 단풍이 ';
for (const [name, count, styled] of [
  ['12 letters', 12, false],
  ['10,000 letters', 10_000, false],
  ['10,000 letters, some styled', 10_000, true],
  ['5,000 letters of Korean, broken at letters', 5000, 'korean'],
] as const) {
  test(name, async ({ page, browser }) => {
    test.setTimeout(240_000);
    await page.goto('/');
    await openWithPicker(page, [await largeScene(page)]);
    await settle(page);
    const { stepId } = await addLayer(page, 'layer:text', {
      text: WORDS.repeat(Math.ceil(count / WORDS.length)).slice(0, count),
      position: 'free',
      fit: 'wrap',
      size: count > 100 ? 1.2 : 8,
      placement: { x: 0.05, y: 0.05, width: 0.9, height: 0.9, rotation: 0 },
      ...(styled === 'korean'
        ? { breaks: 'letters', latinGap: 12, wideMarks: 'trim' }
        : {}),
      ...(styled === true
        ? {
            runs: [
              { start: 100, end: 300, color: '#ff0000', scale: 120 },
              { start: 5000, end: 5400, weight: 400 },
            ],
          }
        : {}),
    });
    await call(page, 'select', { photoId: null, id: stepId });
    await notBusy(page, {
      timeout: 60_000,
    });
    await page.keyboard.press('t');
    const box = await photoBox(page);
    await page.mouse.click(
      box.left + box.width * 0.2,
      box.top + box.height * (count > 100 ? 0.3 : 0.1),
    );
    await expect(field(page)).toBeFocused();
    await page.waitForTimeout(1500);
    const typed = await traced(browser, page, async () => {
      for (const key of 'abcdefghij') {
        await page.keyboard.press(key);
        await page.waitForTimeout(300);
      }
    });
    console.log(`S-60 ${name}: each letter’s task ${byLetter(typed)} ms`);
    // The caret goes with the picture of its letter: how long that takes.
    const shown: number[] = [];
    for (let i = 0; i < 8; i++) {
      const was = (await caretAt(page)) ?? 0;
      shown.push(
        await page.evaluate(async (was) => {
          const from = performance.now();
          document.execCommand('insertText', false, 'W');
          const at = () =>
            Number(
              document.querySelector<SVGElement>('[data-caret]')?.dataset.caret,
            );
          while (at() !== was + 1 && performance.now() - from < 3000) {
            await new Promise(requestAnimationFrame);
          }
          return Math.round(performance.now() - from);
        }, was),
      );
      await page.waitForTimeout(900);
    }
    console.log(`S-60 ${name}: a letter shows in ${shown.join(' ')} ms`);
  });
}

test('the fonts', async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.context().route(/google-font-metadata/, (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(
        Array.from({ length: 1900 }, (_, i) => ({
          family: `Family ${i}`,
          category: 'sans-serif',
          subsets: ['latin'],
          variants: ['regular'],
        })),
      ),
    }),
  );
  await page.addInitScript(() => {
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const sum =
      '2a6c23d5711386e9dd9c756a3c12f863b2f4056036614367646b6998c66c1f4e';
    crypto.subtle.digest = async (how, data) =>
      data.byteLength > 100_000
        ? Uint8Array.from(sum.match(/../g) ?? [], (hex) =>
            Number.parseInt(hex, 16),
          ).buffer
        : digest(how, data);
  });
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  const { stepId } = await addLayer(page, 'layer:text', { text: 'Hello' });
  await call(page, 'select', { photoId: null, id: stepId });
  await settle(page);
  const opened = await traced(browser, page, async () => {
    await ui(page)
      .column.getByRole('button', { name: /^Font: / })
      .click();
    await expect(page.locator('[data-font-list]')).toBeVisible();
    await page.waitForTimeout(800);
  });
  console.log(`S-60 the fonts opened: longest task ${longest(opened)} ms`);
  const list = page.locator('[data-font-list]');
  await expect
    .poll(() => list.evaluate((own) => own.scrollHeight))
    .toBeGreaterThan(80_000);
  const scrolled = await traced(browser, page, async () => {
    for (let i = 1; i <= 60; i++) {
      await list.evaluate((own) => {
        own.scrollTop += 240;
      });
      await page.waitForTimeout(16);
    }
  });
  console.log(`S-60 the fonts scrolled: longest task ${longest(scrolled)} ms`);
});
