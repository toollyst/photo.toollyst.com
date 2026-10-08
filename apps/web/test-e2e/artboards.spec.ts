import type { Page } from '@playwright/test';

import { callTool, expect, test, ui, zipNames } from './fixtures';

/*
 * Artboards (Illustrator's): one design, several named pages on one
 * canvas. export gives a file per page: a ZIP of images, a ZIP of SVGs,
 * a PDF with a page per page (vector, or the raster PDF output with the
 * artboards as its pages). The canvas shows each page's frame and name.
 */

async function cards(page: Page, pages: number) {
  await page.goto('/');
  const made = await callTool(page, 'new_canvas', {
    width: 300,
    height: 200,
    background: '#ffffff',
    name: 'cards',
    pages,
    gap: 50,
  });
  await expect(ui(page).photoRows).toHaveCount(1);
  return made;
}

const add = (page: Page, toolId: string, values: Record<string, unknown>) =>
  callTool(
    page,
    'add_layer',
    { photoId: null, toolId, values, layerId: null },
    'auto',
  );

/** The exported file as bytes, its type and its name. */
async function exported(page: Page, format: string | null) {
  const result = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format },
    'ask',
  );
  const [file, about] = result.content as {
    type: string;
    resource?: { mimeType: string; blob: string };
    text?: string;
  }[];
  return {
    type: file.resource?.mimeType,
    bytes: Buffer.from(file.resource?.blob ?? '', 'base64'),
    name: (JSON.parse(about.text ?? '{}') as { name?: string }).name,
  };
}

const pageCount = (pdf: Buffer) =>
  pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;

test('a new canvas with pages shows each artboard’s frame and name', async ({
  page,
}) => {
  const made = await cards(page, 3);
  expect(made.data).toMatchObject({
    width: 1000,
    height: 200,
    pages: 3,
  });
  const frames = page.locator('[data-artboards="3"]');
  await expect(frames).toBeVisible();
  await expect(frames).toContainText('Artboard 1');
  await expect(frames).toContainText('Artboard 3');
});

test('artboards export as a ZIP of images, one per page, by name', async ({
  page,
}) => {
  await cards(page, 3);
  await add(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
  });
  const file = await exported(page, null);
  // The file is named after the canvas, "cards 1000×200".
  expect(file.name).toBe('cards 1000×200.zip');
  expect(zipNames(file.bytes)).toEqual([
    'cards 1000×200-01-Artboard 1.png',
    'cards 1000×200-02-Artboard 2.png',
    'cards 1000×200-03-Artboard 3.png',
  ]);
});

test('artboards export as a ZIP of SVGs and as a vector PDF of pages', async ({
  page,
}) => {
  await cards(page, 2);
  await add(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: { x: 0.05, y: 0.1, width: 0.2, height: 0.8, rotation: 0 },
  });
  const svgs = await exported(page, 'svg');
  expect(svgs.name).toBe('cards 650×200.zip');
  expect(zipNames(svgs.bytes)).toEqual([
    'cards 650×200-01-Artboard 1.svg',
    'cards 650×200-02-Artboard 2.svg',
  ]);
  // The second page looks at its own part of the canvas.
  expect(svgs.bytes.toString('utf8')).toContain('viewBox="350 0 300 200"');

  const pdf = await exported(page, 'pdf');
  expect(pdf.type).toBe('application/pdf');
  expect(pageCount(pdf.bytes)).toBe(2);
  expect(pdf.bytes.toString('latin1')).toContain('/Count 2');
});

test('the PDF output makes a page of each artboard', async ({ page }) => {
  await cards(page, 3);
  await callTool(
    page,
    'add_tool',
    { photoId: null, toolId: 'image-to-pdf', values: null },
    'auto',
  );
  const file = await exported(page, null);
  expect(file.type).toBe('application/pdf');
  expect(file.name).toBe('cards 1000×200.pdf');
  expect(pageCount(file.bytes)).toBe(3);
});

test('the artboards tool adds, renames and lists pages', async ({ page }) => {
  await cards(page, 2);
  const added = await callTool(
    page,
    'artboards',
    {
      photoId: null,
      action: 'add',
      which: null,
      name: 'Back cover',
      rect: null,
      gap: null,
    },
    'auto',
  );
  expect(added.data).toMatchObject({ changed: true });
  const renamed = await callTool(
    page,
    'artboards',
    {
      photoId: null,
      action: 'change',
      which: 0,
      name: 'Cover',
      rect: null,
      gap: null,
    },
    'auto',
  );
  expect(renamed.data).toMatchObject({ changed: true });
  const listed = await callTool(page, 'artboards', {
    photoId: null,
    action: 'list',
    which: null,
    name: null,
    rect: null,
    gap: null,
  });
  expect(
    (listed.data.artboards as { name: string }[]).map((board) => board.name),
  ).toEqual(['Cover', 'Artboard 2', 'Back cover']);
  await expect(page.locator('[data-artboards="3"]')).toContainText(
    'Back cover',
  );
});
