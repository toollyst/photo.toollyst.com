import type { Page } from '@playwright/test';

import {
  expect,
  expectNoCutText,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';

/*
 * Labels never break onto a second line when a window gets narrow: buttons,
 * tabs, row names, window headers and form labels stay on one line at the
 * narrowest layout. Prose (sentences in paragraphs, empty-state text, the
 * Start page article) wraps like any text.
 */

/** Every visible text on more than one line, outside prose. */
async function wrappedLabels(page: Page) {
  return page.evaluate(() => {
    const PROSE =
      'p, dd, [data-slot="empty-description"], .ws-start-content :is(h1, h2, h3), [role="tooltip"], [data-slot="tooltip-content"]';
    const out: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim();
      const el = node.parentElement;
      if (!text || !el || el.closest(PROSE)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1);
      const lines = new Set(rects.map((r) => Math.round(r.top)));
      if (lines.size > 1) {
        const where =
          el.closest('[aria-label]')?.getAttribute('aria-label') ?? '';
        out.push(`${where} › "${text.slice(0, 40)}" on ${lines.size} lines`);
      }
    }
    return [...new Set(out)];
  });
}

async function narrowestWorkspace(page: Page) {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/');
  // Narrower than the columns allow, so they sit at their minimum.
  await page.evaluate(() =>
    localStorage.setItem(
      'workspace-layout',
      JSON.stringify({
        state: {
          panes: { photos: true, steps: true, tools: true, settings: true },
          leftWidth: 100,
          rightWidth: 100,
          photosRatio: 0.4,
          toolsRatio: 0.4,
        },
        version: 0,
      }),
    ),
  );
  await page.reload();
}

test('labels stay on one line in the narrowest layout', async ({ page }) => {
  test.setTimeout(90_000);
  const { toolsPanel, stepsPanel, photoRows } = ui(page);
  await narrowestWorkspace(page);
  const problems: string[] = [];
  const check = async (state: string) => {
    await page.waitForTimeout(150);
    for (const p of await wrappedLabels(page)) problems.push(`${state}: ${p}`);
    // Kept on one line, but never by cutting it off.
    await expectNoCutText(page, state);
  };

  await check('empty');
  await openWithPicker(page, [
    photo('holiday photo.png', 640, 400),
    photo('beach.jpg'),
  ]);
  await photoRows.first().getByRole('button').first().click();
  for (const tool of [
    'Resize Image',
    'Crop Image',
    'Add Text to Photo',
    'Disposable Camera Effect',
  ]) {
    await toolsPanel.getByRole('button', { name: tool }).click();
    await check(`after adding ${tool}`);
  }
  // Summaries of many changed sliders stay short.
  const { settingsPanel } = ui(page);
  const set = async (name: string, value: string) => {
    const field = settingsPanel.getByRole('spinbutton', { name, exact: true });
    await field.fill(value);
    await field.press('Tab');
  };
  await toolsPanel
    .getByRole('button', { name: 'Highlights & Shadows' })
    .click();
  await set('Highlights', '-100');
  await set('Shadows', '-100');
  await set('Whites', '-100');
  await set('Blacks', '-100');
  await check('after many tone changes');
  await toolsPanel.getByRole('button', { name: 'HSL Color Mixer' }).click();
  for (const color of ['Magenta', 'Purple', 'Aqua', 'Orange']) {
    await set(color, '-100');
  }
  await check('after many color mixer changes');
  // Manual layers: the menu, and every section of a layer's settings.
  await stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  await check('add layer menu');
  await page.getByRole('menuitem', { name: 'Adjustment', exact: true }).click();
  await check('adjustment menu');
  await page
    .getByRole('menuitem', { name: 'Highlights & shadows', exact: true })
    .click();
  await set('Shadows', '-100');
  await set('Blacks', '-100');
  await set('Opacity', '40');
  await check('after an adjustment layer');
  // Its mask: gradient points, the brush (with its bar on the canvas), a frame.
  for (const mask of ['Linear gradient', 'Brush', 'Ellipse']) {
    await settingsPanel
      .getByRole('combobox', { name: 'Mask' })
      .selectOption(mask);
    await check(`with a ${mask.toLowerCase()} mask`);
  }
  await stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  await page.getByRole('menuitem', { name: 'Text', exact: true }).click();
  await check('after a text layer');
  await toolsPanel.getByRole('tab', { name: /^Elements/ }).click();
  await check('layers tab');
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  await check('presets tab');
  await toolsPanel.getByRole('button', { name: /^Email Friendly/ }).click();
  await stepsPanel
    .getByRole('button', { name: 'Show the layers in Email Friendly' })
    .click();
  await check('with a preset');
  await stepsPanel.getByRole('button', { name: /^Email Friendly/ }).click();
  await check('preset selected');
  await toolsPanel.getByRole('tab', { name: /^Tools/ }).click();
  for (const name of [/^Source/, /^Output/]) {
    await stepsPanel.getByRole('button', { name }).click();
    await check(`${name.source} selected`);
  }
  await page.getByRole('tab', { name: 'Start' }).click();
  await check('start tab');
  await page.getByRole('tab', { name: 'Samples' }).click();
  await expect(page.getByText('Rendering…')).toHaveCount(0, {
    timeout: 30_000,
  });
  await check('samples tab');

  expect(problems).toEqual([]);
});

test.describe('in Quick', () => {
  test.use({ view: 'quick' });

  test('labels stay on one line at the narrowest width', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/');
    await openWithPicker(page, [
      photo('a-long-photo-name-for-quick.png', 640, 400),
    ]);
    const recipes = page.getByRole('region', { name: 'Recipes' });
    for (const name of ['Golden Hour', 'Caption Bar', 'Vintage Memory']) {
      await recipes.getByRole('button', { name, exact: true }).click();
      await page.waitForTimeout(150);
      expect(await wrappedLabels(page), name).toEqual([]);
      await expectNoCutText(page, `Quick, ${name}`);
    }
  });
});
