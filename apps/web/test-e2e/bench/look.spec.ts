import { test } from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';

/*
 * How fast photos of 24 MP are gone through, looked at closely, and laid
 * side by side (docs/build/items/S-41.md). Run by hand, alone on the
 * machine:
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/look --project=bench
 */

test.use({ diskProfile: true });

const COUNT = Number(process.env.PHOTOS ?? 20);

test('24 MP photos gone through', async ({ page }) => {
  test.setTimeout(400_000);
  await page.goto('/');
  await importDrawn(
    page,
    Array.from({ length: COUNT }, (_, i) => ({
      name: `IMG_${String(i).padStart(3, '0')}.jpg`,
      width: i % 3 === 2 ? 4000 : 6000,
      height: i % 3 === 2 ? 6000 : 4000,
    })),
  );
  await libraryOf(page).press('IMG_000').focus();
  const told = await page.evaluate(async (count) => {
    const press = (key: string) =>
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', {
          key,
          code: key === ' ' ? 'Space' : key,
          bubbles: true,
          cancelable: true,
        }),
      );
    const long: number[] = [];
    new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) {
        long.push(Math.round(duration));
      }
    }).observe({ type: 'longtask' });
    const canvases = () => [
      ...document.querySelectorAll<HTMLCanvasElement>('[data-look] canvas'),
    ];
    const isThere = (from?: string) =>
      canvases().length > 0 &&
      canvases().every(
        (each) =>
          each.dataset.drawn ===
            each.closest('[data-look]')?.getAttribute('data-look') &&
          (!from || each.dataset.from === from),
      );
    /** Milliseconds from a key until what it asks for is drawn. */
    const until = async (key: string, from?: string) => {
      const start = performance.now();
      press(key);
      do await new Promise(requestAnimationFrame);
      while (!isThere(from) && performance.now() - start < 20_000);
      return Math.round(performance.now() - start);
    };
    const rest = (ms: number) => new Promise((next) => setTimeout(next, ms));
    const step = async (key: string, from: string, times: number) => {
      const seen: number[] = [];
      const sharp: number[] = [];
      for (let i = 0; i < times; i++) {
        seen.push(await until(key));
        const start = performance.now();
        while (!isThere(from)) await new Promise(requestAnimationFrame);
        sharp.push(seen[i] + Math.round(performance.now() - start));
        await rest(500);
      }
      return { seen, sharp };
    };
    const opened = await until(' ', 'fit');
    const flips = await step('ArrowRight', 'fit', 8);
    const closer = await until('z', 'own');
    await rest(1500);
    const closeFlips = await step('ArrowRight', 'own', 4);
    await until('z', 'fit');
    // A key held down: as fast as a keyboard repeats.
    const before = long.length;
    for (let i = 0; i < count; i++) {
      press(i < count / 2 ? 'ArrowRight' : 'ArrowLeft');
      await rest(33);
    }
    const held = long.slice(before);
    const beside: number[] = [];
    for (let i = 0; i < 3; i++) beside.push(await until('c', 'fit'));
    const fourClose = await until('z', 'own');
    return { opened, flips, closer, closeFlips, held, beside, fourClose, long };
  }, COUNT);
  console.log(`S-41 ${JSON.stringify(told)}`);
});
