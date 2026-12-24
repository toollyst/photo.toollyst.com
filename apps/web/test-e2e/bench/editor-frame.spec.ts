import type { Page } from '@playwright/test';

import { largeScene } from '../add-sheet';
import {
  callTool,
  expect,
  openWithPicker,
  settle,
  type TestFile,
  test,
  ui,
} from '../fixtures';

/*
 * The editor's frame, how fast it answers (docs/build/items/S-01.md): what
 * is selected among 1,000 layers, one 24 MP photo after another, and a
 * drag on 24 MP with every setting of the layer in view. Not a test: run by
 * hand, alone on the machine, before and after a change.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/editor-frame --project=bench
 */

test.beforeEach(() => test.setTimeout(200_000));

const idle = (page: Page, timeout = 120_000) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout });

const at = (sorted: number[], share: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];

function tell(what: string, times: number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  const [mid, p95] = [0.5, 0.95].map((share) => at(sorted, share).toFixed(1));
  console.log(
    `S-01 ${what}: median ${mid} ms, p95 ${p95} ms (${times.length})`,
  );
}

/** Another 24 MP photo, upright, blue where the other is not. */
async function uprightPhoto(page: Page): Promise<TestFile> {
  const base64 = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(4000, 6000);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#0000ff';
    context.fillRect(0, 0, 4000, 6000);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  return {
    name: 'upright.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(base64, 'base64'),
  };
}

test('selecting among 1,000 layers', async ({ page }) => {
  await page.goto('/');
  const made = await callTool(
    page,
    'run',
    {
      code: `const canvas = await photo.newCanvas({ width: 600, height: 400, background: '#ffffff' });
        const layer = () => photo.addLayer({ toolId: 'layer:shape', values: null, layerId: null });
        for (let i = 0; i < 10; i++) await layer();
        const top = async () => (await photo.getPhoto({})).layers.map((row) => row.groupId ?? row.stepId);
        // Ten on one layer, that ten times on another, and so on ten times.
        for (let i = 0; i < 2; i++) {
          const ids = await top();
          const one = await photo.groupIntoLayer({ stepIds: ids, name: 'Ten' });
          for (let j = 1; j < 10; j++) await photo.layer({ id: (await top()).at(-1), action: 'duplicate', with: null, name: null });
        }
        return JSON.stringify(await photo.getPhoto({})).length;`,
      timeoutSeconds: 120,
    },
    'auto',
  );
  if (made.isError || made.text.includes('error')) {
    throw new Error(made.text.slice(0, 2000));
  }
  await expect(ui(page).editor).toBeVisible();
  await idle(page);
  await settle(page);
  const rows = ui(page).layerRows.getByRole('button');
  await expect(rows.first()).toBeVisible();
  const times = await ui(page).layers.evaluate(async (list) => {
    const frame = () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => done();
          port2.postMessage(null);
        }),
      );
    const shown = [...list.querySelectorAll('li')]
      .map((row) => row.querySelector('button'))
      .filter((button) => !!button);
    const all: number[] = [];
    for (let i = 0; i < 25; i++) {
      const start = performance.now();
      shown[i % 3].click();
      await frame();
      all.push(performance.now() - start);
      await new Promise((next) => setTimeout(next, 150));
    }
    // The first few warm up.
    return all.slice(5);
  });
  tell('selecting among 1,000 layers', times);
});

test('one 24 MP photo after another', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [
    await largeScene(page),
    await uprightPhoto(page),
  ]);
  await idle(page);
  const { data } = await callTool(page, 'list_photos', {}, 'ask');
  const photos = (data.photos as { photoId: string; name: string }[])
    .slice(-2)
    .map(({ photoId, name }) => ({ id: photoId, name }));
  expect(photos).toHaveLength(2);
  for (const { id } of [...photos, ...photos]) {
    await callTool(page, 'show', { what: 'photo', photoId: id }, 'auto');
    await idle(page);
  }
  const times: number[] = [];
  const how = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const { id, name } = photos[i % 2];
    await settle(page);
    const took = await page.evaluate(
      async ({ id, name }) => {
        const blue = name.startsWith('upright');
        const reading = new OffscreenCanvas(1, 1).getContext('2d', {
          willReadFrequently: true,
        }) as OffscreenCanvasRenderingContext2D;
        const { callTool } = (
          window as unknown as {
            __photoE2E: {
              callTool(n: string, a: unknown, m: string): Promise<unknown>;
            };
          }
        ).__photoE2E;
        const thumb = document.querySelector<HTMLElement>(
          `[data-open-photo="${id}"]`,
        );
        const start = performance.now();
        if (thumb) thumb.click();
        else void callTool('show', { what: 'photo', photoId: id }, 'auto');
        for (;;) {
          // The frame's own time: the first look at a file by its pixels
          // decodes all 24 MP of it, which is this test's work, not the
          // editor's.
          const at = await new Promise<number>((next) =>
            requestAnimationFrame(() => next(performance.now())),
          );
          // The worker's frame, or the file itself of a photo with no layers.
          const shown = document.querySelector<
            HTMLCanvasElement | HTMLImageElement
          >(
            '[data-stage] :is(canvas[role="img"], img:not([aria-hidden], [alt=""]))',
          );
          const box = shown?.getBoundingClientRect();
          const seen = {
            name: [shown?.ariaLabel, shown?.getAttribute('alt')].includes(name),
            box: !!box && box.height > box.width === blue,
            picture: false,
          };
          // Its pixels only once the rest is its: not those of the one before.
          if (shown?.width && seen.name && seen.box) {
            reading.drawImage(shown, 0, 0, 1, 1);
            const [r, , b, a] = reading.getImageData(0, 0, 1, 1).data;
            seen.picture = a === 255 && (b > 250 && r < 5) === blue;
          }
          if (performance.now() - start > 20_000) {
            throw new Error(`${name} never showed: ${JSON.stringify(seen)}`);
          }
          if (!seen.name || !seen.box || !seen.picture) continue;
          return {
            time: at - start,
            how: thumb ? 'the row' : 'show',
          };
        }
      },
      { id, name },
    );
    times.push(took.time);
    how.add(took.how);
    await idle(page);
  }
  tell(`one 24 MP photo after another, by ${[...how].join()}`, times);
});

/** Every setting of the selected layer in view, none folded. */
async function openValues(page: Page) {
  const column = page.locator('[data-column]');
  if (!(await column.count())) {
    await ui(page)
      .selectionBar.getByRole('button', { name: 'More', exact: true })
      .first()
      .click();
    await page.getByRole('menuitem', { name: 'All settings' }).click();
  }
  const folded = page.locator('[data-step] h3 [aria-expanded="false"]');
  for (let i = 0; i < 30 && (await folded.count()); i++) {
    await folded.first().click();
  }
  await settle(page);
}

/** The window's own work at each of `steps` moves of the pointer, in ms. */
async function dragged(
  page: Page,
  from: { x: number; y: number },
  steps = 90,
): Promise<number[]> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const worked = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const of = (what: string) =>
      metrics.find((each) => each.name === what)?.value ?? 0;
    return (
      (of('ScriptDuration') +
        of('LayoutDuration') +
        of('RecalcStyleDuration')) *
      1000
    );
  };
  const photo = await ui(page).stage.boundingBox();
  if (!photo) throw new Error('not laid out');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const each: number[] = [];
  for (let i = 1; i <= steps; i++) {
    const start = await worked();
    await page.mouse.move(
      from.x + Math.sin(i / 8) * photo.width * 0.12,
      from.y + (i / steps) * photo.height * 0.15,
    );
    await page.evaluate(
      () => new Promise((next) => requestAnimationFrame(() => next(null))),
    );
    each.push((await worked()) - start);
  }
  await page.mouse.up();
  await idle(page);
  return each;
}

const middle = (box: {
  x: number;
  y: number;
  width: number;
  height: number;
}) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

test('a box, a point and a brush on 24 MP, every setting in view', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [await largeScene(page)]);
  await idle(page);

  await callTool(
    page,
    'add_layer',
    { photoId: null, toolId: 'layer:shape', values: null, layerId: null },
    'auto',
  );
  await idle(page);
  await openValues(page);
  const box = await ui(page)
    .stage.getByRole('button', { name: /box/ })
    .first()
    .boundingBox();
  if (!box) throw new Error('no box');
  tell('dragging a box', await dragged(page, middle(box)));

  await page.keyboard.press('Escape');
  const { data } = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:distort',
      // Where no panel stands over it.
      values: { method: 'pinch', centerX: 15, centerY: 40 },
      layerId: null,
    },
    'auto',
  );
  await callTool(page, 'select', {
    photoId: null,
    id: data.stepId,
    same: null,
  });
  await idle(page);
  await openValues(page);
  const point = await page.locator('[data-point]').first().boundingBox();
  if (!point) throw new Error('no point');
  tell('dragging a point', await dragged(page, middle(point)));

  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:paint',
      values: { strokes: [] },
      layerId: null,
    },
    'auto',
  );
  await idle(page);
  await openValues(page);
  if (await page.locator('[data-column]').count()) {
    await page.keyboard.press('b');
  } else {
    await ui(page).selectionBar.getByRole('button', { name: 'Brush' }).click();
  }
  await expect(page.getByTestId('brush-handles')).toBeVisible();
  // Where nothing lies over the photo, a stroke's reach round it.
  const start = await page.getByTestId('brush-handles').evaluate((area) => {
    const box = area.getBoundingClientRect();
    const clear = (x: number, y: number) =>
      area.contains(
        document.elementFromPoint(
          box.left + x * box.width,
          box.top + y * box.height,
        ),
      );
    for (let y = 0.05; y < 0.8; y += 0.05) {
      for (let x = 0.15; x < 0.85; x += 0.05) {
        const all = [-0.13, 0, 0.13].every((dx) =>
          [0, 0.08, 0.16].every((dy) => clear(x + dx, y + dy)),
        );
        if (all) {
          return { x: box.left + x * box.width, y: box.top + y * box.height };
        }
      }
    }
    return null;
  });
  if (!start) throw new Error('nowhere to paint');
  await dragged(page, start, 20);
  tell('painting', await dragged(page, start));
});
