import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import { callTool, expect, openWithPicker, photo, test, ui } from './fixtures';

/*
 * Download as SVG: shapes and paths on top stay vectors, text goes in as a
 * see-through picture of its own, and what is under them as one picture
 * (or a plain color, for a blank canvas).
 */

async function canvas(page: Page) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background: '#ffffff',
    name: 'poster',
    pages: null,
    gap: null,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
}

const add = (page: Page, toolId: string, values: Record<string, unknown>) =>
  callTool(
    page,
    'add_layer',
    { photoId: null, toolId, values, layerId: null },
    'auto',
  );

const RED_BOX = {
  shape: 'rect',
  fill: '#ff0000',
  placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
};

const TEXT = {
  text: 'HELLO',
  position: 'free',
  color: '#000000',
  placement: { x: 0.55, y: 0.6, width: 0.4, height: 0.3, rotation: 0 },
};

/** Saves the SVG with ⌘K and returns its name and text. */
async function downloadWithPalette(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('svg');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('option', { name: 'Download as SVG' }).click(),
  ]);
  const text = (await readFile(await download.path())).toString('utf8');
  return { name: download.suggestedFilename(), text };
}

/** Draws the SVG in the page and reads its colors at 0–1 points. */
const drawn = (page: Page, svg: string, points: [number, number][]) =>
  page.evaluate(
    async ({ svg, points }) => {
      const url = URL.createObjectURL(
        new Blob([svg], { type: 'image/svg+xml' }),
      );
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no context');
      context.drawImage(image, 0, 0);
      URL.revokeObjectURL(url);
      return points.map(([x, y]) => [
        ...context.getImageData(
          Math.floor(x * canvas.width),
          Math.floor(y * canvas.height),
          1,
          1,
        ).data,
      ]);
    },
    { svg, points },
  );

test('a design saves as SVG: shapes as vectors, text as its own picture', async ({
  page,
}) => {
  await canvas(page);
  await add(page, 'layer:shape', RED_BOX);
  await add(page, 'layer:text', TEXT);
  const { name, text } = await downloadWithPalette(page);
  expect(name).toBe('poster 400×300.svg');
  expect(text).toContain('viewBox="0 0 400 300"');
  // The blank canvas is a plain color, not a picture.
  expect(text).toContain('<rect width="400" height="300" fill="#ffffff"/>');
  // The box is a vector, where it sits.
  expect(text).toContain('<g transform="translate(120 90)"><path d="M -80 -60');
  expect(text).toContain('fill="#ff0000"');
  // The text is one picture, cut to where it draws.
  expect(text.match(/<image /g)).toHaveLength(1);
  expect(text).toContain('xlink:href="data:image/png;base64,');

  const [box, blank] = await drawn(page, text, [
    [0.3, 0.3],
    [0.9, 0.1],
  ]);
  expect(box.slice(0, 3)).toEqual([255, 0, 0]);
  expect(blank.slice(0, 3)).toEqual([255, 255, 255]);
  // Somewhere across the text's middle there is ink.
  const row = await drawn(
    page,
    text,
    Array.from({ length: 40 }, (_, index) => [0.56 + index * 0.0095, 0.75]),
  );
  expect(row.some(([r, g, b]) => r + g + b < 200)).toBe(true);
});

test('Download as SVG is offered once a shape or a path is on the photo', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('beach.png', 160, 120)]);
  await page.keyboard.press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('svg');
  await expect(
    dialog.getByRole('option', { name: 'Download as SVG' }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');

  await add(page, 'layer:shape', RED_BOX);
  const { name, text } = await downloadWithPalette(page);
  expect(name).toBe('beach.svg');
  // The photo is the picture under the box, as a PNG since it came as one.
  expect(text.match(/<image /g)).toHaveLength(1);
  expect(text).toContain('width="160" height="120" preserveAspectRatio="none"');
  expect(text).toContain('<path d="M -32 -24');
});

test('the canvas header saves the output as SVG', async ({ page }) => {
  await canvas(page);
  await add(page, 'layer:shape', { ...RED_BOX, shape: 'ellipse' });
  const { canvas: stage, stepsPanel } = ui(page);
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    stage.getByRole('button', { name: 'Download as SVG' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('poster 400×300.svg');
  const text = (await readFile(await download.path())).toString('utf8');
  expect(text).toContain(' A 80 60 0 1 1 ');
});

test('an agent gets the design as SVG', async ({ page }) => {
  await canvas(page);
  await add(page, 'layer:shape', RED_BOX);
  const exported = await page.evaluate(() =>
    (
      window as unknown as {
        __photoE2E: {
          callTool(
            name: string,
            args: object,
            mode: string,
          ): Promise<{
            content: {
              type: string;
              resource?: { mimeType: string; blob: string };
              text?: string;
            }[];
          }>;
        };
      }
    ).__photoE2E.callTool(
      'export',
      { photoId: null, saveFor: 'original', format: 'svg' },
      'ask',
    ),
  );
  const [file, about] = exported.content;
  expect(file.resource?.mimeType).toBe('image/svg+xml');
  expect(atob(file.resource?.blob ?? '')).toContain('fill="#ff0000"');
  expect(JSON.parse(about.text ?? '{}')).toMatchObject({
    name: 'poster 400×300.svg',
  });
});
