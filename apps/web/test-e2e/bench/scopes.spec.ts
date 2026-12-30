import { largeScene } from '../add-sheet';
import { expect, openWithPicker, test, ui } from '../fixtures';
import { boxOf, pickScope } from '../scopes';

/*
 * What the scopes cost a drag (docs/build/items/N-03.md): one value of a
 * 24 MP photo dragged under each of the four views, how soon after a move
 * the picture shows it, and how often the scope does. Not a test: run by
 * hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/scopes --project=bench
 */

test('a value of 24 MP dragged under each view', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  const idle = () =>
    expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
      timeout: 120_000,
    });
  await idle();
  const track = ui(page)
    .column.getByRole('slider', { name: 'Exposure' })
    .first();
  // The first drag warms up.
  for (const view of [
    'histogram',
    'histogram',
    'vectorscope',
    'waveform',
    'parade',
  ] as const) {
    await pickScope(page, view);
    await idle();
    const box = await track.evaluate((input) => {
      const { left, top, width, height } = (
        input.closest('[data-slot="slider"]') ?? input
      ).getBoundingClientRect();
      return { left, top, width, height };
    });
    await page.evaluate(() => {
      const seen = {
        moves: [] as number[],
        pictures: [] as number[],
        scopes: [] as number[],
        going: true,
      };
      Object.assign(window, { __seen: seen });
      addEventListener(
        'pointermove',
        () => seen.moves.push(performance.now()),
        { capture: true },
      );
      const small = new OffscreenCanvas(48, 48).getContext('2d', {
        willReadFrequently: true,
      }) as OffscreenCanvasRenderingContext2D;
      const read = (canvas: HTMLCanvasElement) => {
        small.clearRect(0, 0, 48, 48);
        small.drawImage(canvas, 0, 0, 48, 48);
        return small.getImageData(0, 0, 48, 48).data.join();
      };
      const last = { picture: '', scope: '' };
      const look = () => {
        if (!seen.going) return;
        const [stage] = [
          ...document.querySelectorAll<HTMLCanvasElement>(
            '[data-stage] canvas',
          ),
        ].sort((a, b) => b.width * b.height - a.width * a.height);
        const at = performance.now();
        const picture = read(stage);
        if (last.picture && picture !== last.picture) seen.pictures.push(at);
        last.picture = picture;
        const box = document.querySelector('[data-photo-histogram]');
        const drawn = box?.querySelector('canvas');
        const scope = drawn
          ? read(drawn)
          : [...(box?.querySelectorAll('path') ?? [])]
              .map((path) => path.getAttribute('d'))
              .join();
        if (last.scope && scope !== last.scope) seen.scopes.push(at);
        last.scope = scope;
        requestAnimationFrame(look);
      };
      look();
    });
    const y = box.top + box.height / 2;
    await page.mouse.move(box.left + box.width / 2, y);
    await page.mouse.down();
    for (let i = 1; i <= 120; i++) {
      await page.mouse.move(
        box.left + box.width * (0.5 + 0.35 * Math.sin(i / 12)),
        y,
      );
      await page.waitForTimeout(30);
    }
    const { waits, pictures, scopes, long } = await page.evaluate(() => {
      const { __seen: seen } = window as unknown as {
        __seen: {
          moves: number[];
          pictures: number[];
          scopes: number[];
          going: boolean;
        };
      };
      seen.going = false;
      const gaps = seen.pictures.slice(1).map((at, i) => at - seen.pictures[i]);
      return {
        waits: gaps.sort((a, b) => a - b),
        pictures: seen.pictures.length,
        scopes: seen.scopes.length,
        long: seen.moves.length,
      };
    });
    await page.mouse.up();
    await idle();
    const at = (share: number) =>
      waits[Math.floor(waits.length * share)]?.toFixed(0);
    console.log(
      `N-03 ${view}: ${pictures} pictures in ${long} moves, ${at(0.5)} ms apart (p95 ${at(0.95)}), the view drawn ${scopes} times`,
    );
    await page.keyboard.press('ControlOrMeta+z');
    await idle();
    await expect(boxOf(page)).toBeVisible();
  }
});
