import { addLayer, call, setValues } from '../engine/agent';
import { openWithPicker, settle, stubPaper, test, ui } from '../fixtures';
import { largeScene } from '../screens/add-sheet';

/*
 * One layer drawn many times over on 24 MP (docs/build/items/S-56.md): how
 * long after the original is changed every copy shows it.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/reuse --project=bench
 */

/** A copy of it, 0–1 of the photo. */
const PLACE = {
  shapes: [0.03, 0.036],
  set: [38.5 / 40, 24.5 / 25],
  instances: [0.03 + 0.7, 0.036 + 0.4],
  repeat: [0.0537, 0.036],
  pattern: [0.03, 0.036],
};

for (const kind of [
  'shapes',
  'set',
  'instances',
  'repeat',
  'pattern',
] as const) {
  test(`the original changes, and its copies: ${kind}`, async ({ page }) => {
    test.setTimeout(240_000);
    await stubPaper(page);
    await page.goto('/');
    await openWithPicker(page, [await largeScene(page)]);
    await settle(page);
    const { stepId, layerId } = await addLayer(page, 'layer:shape', {
      shape: 'star',
      fill: '#ff8800',
      strokeWidth: 0.2,
      placement: { x: 0.02, y: 0.02, width: 0.02, height: 0.03, rotation: 0 },
    });
    const of = String(stepId);
    let count = 1000;
    if (kind === 'set') {
      await addLayer(page, 'layer:symbols', {
        brushArt: of,
        instances: Array.from({ length: count }, (_, i) => ({
          x: ((i % 40) + 0.5) / 40,
          y: (Math.floor(i / 40) + 0.5) / 25,
          size: 3,
          rotation: i,
          opacity: 100,
        })),
      });
    } else if (kind === 'instances') {
      count = 40;
      for (let i = 0; i < count; i++) {
        await addLayer(page, 'layer:instance', {
          of,
          placement: {
            x: (i % 8) / 10,
            y: Math.floor(i / 8) / 10,
            width: 1,
            height: 1,
            rotation: 0,
          },
        });
      }
    } else if (kind === 'shapes') {
      count = 40;
      for (let i = 0; i < count; i++) {
        await addLayer(page, 'layer:shape', {
          shape: 'star',
          fill: '#ff8800',
          placement: {
            x: 0.1 + (i % 8) / 10,
            y: 0.1 + Math.floor(i / 8) / 10,
            width: 0.02,
            height: 0.03,
            rotation: 0,
          },
        });
      }
    } else if (kind === 'repeat') {
      await call(page, 'add_layer', {
        photoId: null,
        toolId: 'layer:repeat',
        values: { mode: 'grid', columns: 40, rows: 25, gapX: 0.5, gapY: 0.5 },
        layerId,
      });
    } else {
      const made = (await call(page, 'swatches', {
        photoId: null,
        kind: 'pattern',
        action: 'set',
        ids: [of],
      }).catch((error: Error) => ({ error: error.message }))) as Record<
        string,
        unknown
      >;
      console.log(JSON.stringify(made).slice(0, 300));
    }
    await settle(page);
    for (const fill of ['#3355cc', '#cc3344']) {
      const begun = Date.now();
      await setValues(page, of, { fill });
      const [r, g, b] = [1, 3, 5].map((i) =>
        parseInt(fill.slice(i, i + 2), 16),
      );
      await page.waitForFunction(
        ({ at, rgb }) => {
          const canvases = [...document.querySelectorAll('canvas')].filter(
            (c) => c.width > 600,
          );
          return canvases.some((c) => {
            const x = document.createElement('canvas');
            x.width = x.height = 1;
            const k = x.getContext('2d');
            if (!k) return false;
            k.drawImage(c, c.width * at[0], c.height * at[1], 1, 1, 0, 0, 1, 1);
            const [a, b, d] = k.getImageData(0, 0, 1, 1).data;
            return (
              Math.abs(a - rgb[0]) +
                Math.abs(b - rgb[1]) +
                Math.abs(d - rgb[2]) <
              30
            );
          });
        },
        { at: PLACE[kind], rgb: [r, g, b] },
        { timeout: 60_000 },
      );
      console.log(`S-56 ${kind}, ${count}: shown in ${Date.now() - begun} ms`);
      await page.waitForTimeout(500);
      await settle(page);
      console.log(`S-56 ${kind}, ${count}: ${Date.now() - begun} ms`);
    }
  });
}

test('a pattern changed while it repeats over all of it', async ({ page }) => {
  test.setTimeout(120_000);
  await stubPaper(page);
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await settle(page);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#ff8800',
    strokeWidth: 0.2,
    placement: { x: 0.4, y: 0.4, width: 0.1, height: 0.15, rotation: 0 },
  });
  await call(page, 'select', {
    photoId: null,
    id: String(stepId),
    same: null,
  });
  await settle(page);
  const begun = Date.now();
  await ui(page).column.locator('[data-feature="make-pattern"]').click();
  const ground = page.locator('[data-pattern-ground] canvas');
  await ground.waitFor();
  console.log(`S-56 a pattern opened: ${Date.now() - begun} ms`);
  await page.waitForTimeout(1000);
  /** What of it is drawn again, and when, while its star is dragged. */
  await page.evaluate(() => {
    const seen: number[] = [];
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...given: unknown[]
    ) {
      if (this.canvas.closest('[data-pattern-ground]')) {
        seen.push(performance.now());
      }
      return draw.apply(this, given as Parameters<typeof draw>);
    } as typeof draw;
    Object.assign(window, { drawnAt: seen });
  });
  const box = await ground.boundingBox();
  if (!box) throw new Error('no ground');
  const [x, y] = [box.x + box.width * 0.45, box.y + box.height * 0.475];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 60; i++) {
    await page.mouse.move(x + i, y + i / 2);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(1500);
  const at = await page.evaluate(
    () => (window as unknown as { drawnAt: number[] }).drawnAt,
  );
  const gaps = at.slice(1).map((time, i) => Math.round(time - at[i]));
  console.log(`S-56 dragged: drawn ${at.length} times, ${gaps.join(' ')} ms`);
});
