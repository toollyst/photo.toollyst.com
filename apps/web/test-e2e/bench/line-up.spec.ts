import type { Page } from '@playwright/test';

import { callTool, expect, notBusy, settle, test, ui } from '../fixtures';
import { moves } from './moves';

/*
 * Things dragged and lined up among a thousand layers
 * (docs/build/items/S-73.md): what each move costs the window. Not a test:
 * run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/line-up --project=bench
 */

test.beforeEach(() => test.setTimeout(600_000));

async function design(page: Page) {
  await page.goto('/');
  const run = async (code: string) => {
    const made = await callTool(
      page,
      'run',
      { code, timeoutSeconds: 120 },
      'auto',
    );
    expect((made as { isError?: boolean }).isError).toBeFalsy();
  };
  await run(
    "await photo.newCanvas({ width: 1200, height: 800, background: '#ffffff' });",
  );
  // Ten of its own, laid out in a hundred copies: as in a file of a thousand.
  await run(`const ids = async () => (await photo.getPhoto({})).layers.map((row) => row.groupId ?? row.stepId);
    for (let i = 0; i < 10; i++) await photo.addLayer({ toolId: 'layer:shape', layerId: null, values: {
      shape: 'rect', fill: i % 2 ? '#29335c' : '#e4572e',
      placement: { x: 0.1, y: 0.1, width: 0.015, height: 0.03, rotation: i % 3 ? 0 : 20 },
    } });
    await photo.groupIntoLayer({ stepIds: await ids(), name: 'Ten' });
    for (let i = 1; i < 100; i++) await photo.layer({ id: (await ids()).at(-1), action: 'duplicate', with: null, name: null });
    for (const id of await ids()) await photo.layer({ id, action: 'ungroup', with: null, name: null });
    const all = await ids();
    await photo.arrange({ ids: all, how: 'grid', columns: 40, gap: 0.005, within: null, align: null, radius: null, start: null, turn: null });
    return all.length;`);
  await page.getByRole('button', { name: 'Only the list' }).click();
  await settle(page).catch(() => undefined);
}

/** The boxes of all there is, as the agent reads them. */
async function boxes(page: Page) {
  const { data } = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  return JSON.stringify(data);
}

const said = ({ half, most, worst }: Awaited<ReturnType<typeof moves>>) =>
  `half ${half.toFixed(1)}, p95 ${most.toFixed(1)}, worst ${worst.toFixed(1)} ms`;

test('a thousand layers', async ({ page }) => {
  await design(page);
  // Drawn once, so a press is on what is seen, and large enough that it is
  // the thing that is dragged, not one of its handles.
  await notBusy(
    page,
    {
      timeout: 300_000,
    },
    '[data-stage][aria-busy="true"]',
  );
  const box = await ui(page).stage.boundingBox();
  if (!box) throw new Error('no photo');
  const at = (x: number, y: number): [number, number] => [
    box.x + box.width * x,
    box.y + box.height * y,
  ];
  const way = (i: number): [number, number] => [i * 2, Math.sin(i / 6) * 40];
  // Pressed as it is found, not picked before: its handles are as large as it.
  const before = await boxes(page);
  console.log(
    'S-73 one dragged:',
    said(await moves(page, at(0.0125, 0.02), way)),
  );
  await page.mouse.up();
  // It is the thing that went, not one of its handles held where it is.
  expect(await boxes(page)).not.toBe(before);
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page).catch(() => undefined);
  // Every one of a corner of it, then every one there is.
  for (const [count, x, y] of [
    [100, 0.25, 0.4],
    [1000, 0.999, 0.999],
  ] as const) {
    await page.keyboard.press('Escape');
    await page.mouse.move(...at(0.001, 0.001));
    await page.mouse.down();
    await page.mouse.move(...at(x, y), { steps: 3 });
    await page.mouse.up();
    await settle(page).catch(() => undefined);
    const took = await moves(page, at(0.0125, 0.02), way);
    console.log(`S-73 ${count} together dragged:`, said(took));
    await page.mouse.up();
    await page.keyboard.press('ControlOrMeta+z');
    await settle(page).catch(() => undefined);
    await page.getByRole('button', { name: 'Values under the list' }).click();
    await settle(page).catch(() => undefined);
    const started = Date.now();
    await ui(page).column.getByRole('button', { name: 'Align left' }).click();
    await page.evaluate(
      () => new Promise((next) => requestAnimationFrame(() => next(null))),
    );
    console.log(`S-73 ${count} lined up in ${Date.now() - started} ms`);
    await page.keyboard.press('ControlOrMeta+z');
    await page.getByRole('button', { name: 'Only the list' }).click();
    await settle(page).catch(() => undefined);
  }
});
