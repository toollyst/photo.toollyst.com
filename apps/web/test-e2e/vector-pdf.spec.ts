import type { Page } from '@playwright/test';

import { callTool, expect, test, ui } from './fixtures';

/*
 * The design as a vector PDF (export's `format: "pdf"`): the same plan as
 * Download as SVG, one page the size of the photo. Shapes stay vectors, the
 * blank canvas is a plain color, and text goes in as a see-through picture
 * of its own (an image with its alpha).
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

/** The exported file, its bytes one character each, and its name. */
async function exportPdf(page: Page) {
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
      { photoId: null, saveFor: 'original', format: 'pdf' },
      'ask',
    ),
  );
  const [file, about] = exported.content;
  return {
    type: file.resource?.mimeType,
    bytes: Buffer.from(file.resource?.blob ?? '', 'base64').toString('latin1'),
    about: JSON.parse(about.text ?? '{}') as { name?: string },
  };
}

test('a design exports as a vector PDF: shapes as paths, text as its own picture', async ({
  page,
}) => {
  await canvas(page);
  await add(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
  });
  await add(page, 'layer:text', {
    text: 'HELLO',
    position: 'free',
    color: '#000000',
    placement: { x: 0.55, y: 0.6, width: 0.4, height: 0.3, rotation: 0 },
  });
  const { type, bytes, about } = await exportPdf(page);
  expect(type).toBe('application/pdf');
  expect(about.name).toBe('poster 400×300.pdf');
  expect(bytes.startsWith('%PDF-1.4')).toBe(true);
  // A page the size of the photo at 96 pixels to the inch.
  expect(bytes).toContain('/MediaBox [0 0 300 225]');
  // The blank canvas is a plain color, not a picture.
  expect(bytes).toContain('q 1 1 1 rg 0 0 400 300 re f Q');
  // The box is a path in its place, filled red.
  expect(bytes).toContain('q 1 0 0 1 120 90 cm\nq 1 0 0 rg');
  expect(bytes).toContain('\n-80 -60 m\n80 -60 l\n');
  // The text is one picture with its alpha.
  expect(bytes.match(/\/ColorSpace \/DeviceRGB/g)).toHaveLength(1);
  expect(bytes).toContain('/SMask');
  // The table at the end points at the objects.
  const xref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(bytes)?.[1]);
  expect(bytes.slice(xref, xref + 5)).toBe('xref\n');
});
