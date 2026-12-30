import type { Page } from '@playwright/test';

import { callTool, expect, settle, test, ui } from '../fixtures';
import { moves } from './moves';

/*
 * One page of fifty dragged with what is on it, five hundred layers in all
 * (docs/build/items/S-80.md): what each move costs the window. Not a test:
 * run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/artboards --project=bench
 */

test.beforeEach(() => test.setTimeout(600_000));

const said = ({ half, most, worst }: Awaited<ReturnType<typeof moves>>) =>
  `half ${half.toFixed(1)}, p95 ${most.toFixed(1)}, worst ${worst.toFixed(1)} ms`;

async function design(page: Page) {
  await page.goto('/');
  const run = async (code: string) => {
    const made = await callTool(
      page,
      'run',
      { code, timeoutSeconds: 120 },
      'auto',
    );
    expect(made.isError, made.text).toBeFalsy();
  };
  await run(
    "await photo.newCanvas({ width: 400, height: 300, background: '#ffffff', pages: 1 });",
  );
  await run(`for (let i = 0; i < 10; i++) await photo.addLayer({ toolId: 'layer:shape', layerId: null, values: {
      shape: 'rect', fill: i % 2 ? '#29335c' : '#e4572e',
      placement: { x: 0.05 + (i % 5) * 0.18, y: 0.1 + Math.floor(i / 5) * 0.4, width: 0.12, height: 0.3, rotation: i % 3 ? 0 : 20 },
    } });
    await photo.artboards({ action: 'add' });
    await photo.artboards({ action: 'remove', which: 1 });
    for (let i = 1; i < 50; i++) await photo.arrangeArtboards({ action: 'copy', which: [0], by: [(i % 10) * 450, Math.floor(i / 10) * 350] });`);
  await settle(page).catch(() => undefined);
}

test('fifty pages, five hundred layers', async ({ page }) => {
  await design(page);
  const { stage, column } = ui(page);
  await page.keyboard.press('Shift+A');
  await expect(column.locator('[data-artboard-row]')).toHaveCount(50);
  const box = await stage.boundingBox();
  if (!box) throw new Error('no photo');
  const at: [number, number] = [
    box.x + (box.width * 200) / 4450,
    box.y + (box.height * 150) / 1700,
  ];
  const way = (i: number): [number, number] => [i * 2, Math.sin(i / 6) * 40];
  console.log('S-80 one page dragged:', said(await moves(page, at, way)));
  await page.mouse.up();
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page).catch(() => undefined);
});
