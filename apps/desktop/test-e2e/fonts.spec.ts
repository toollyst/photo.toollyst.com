import { connectHttp } from '@photo/director-mcp-http/testing';

import {
  connectClaudeCode,
  expect,
  openPhotos,
  solidPhoto,
  test,
} from './fixtures';

/*
 * The fonts installed on this computer, as Photoshop's font menu lists them: the
 * app's window reads them (Local Font Access), an agent finds one, and text
 * set in it goes into an SVG as the font's own letters, read from the
 * device by its name. A device font (Serif) outlines from the installed
 * face the window draws it with.
 */

test('lists the fonts installed here, and text in one outlines from its file', async ({
  launch,
}) => {
  const { page } = await launch();
  await openPhotos(page, [solidPhoto('paper.png', 400, 200, [255, 255, 255])]);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  const agent = await connectHttp(url, token);

  const all = await agent.callTool('installed_fonts', { query: null });
  expect(all.isError).toBeFalsy();
  expect(
    (all.structuredContent as { fonts: unknown[] }).fonts.length,
  ).toBeGreaterThan(0);
  // One every such machine has.
  const family =
    { darwin: 'Helvetica', win32: 'Arial' }[process.platform as string] ??
    'Liberation Sans';
  const { fonts } = (await agent.callTool('installed_fonts', { query: family }))
    .structuredContent as { fonts: { font: string; name: string }[] };
  expect(fonts[0]?.font).toContain(`l:${family.replace(' ', '')}`);

  const added = await agent.callTool('add_layer', {
    photoId: null,
    toolId: 'layer:text',
    values: {
      text: 'Hi',
      font: fonts[0].font,
      position: 'free',
      placement: { x: 0.1, y: 0.2, width: 0.8, height: 0.6, rotation: 0 },
    },
    layerId: null,
  });
  expect(added.isError).toBeFalsy();

  const svg = await agent.callTool('export', {
    photoId: null,
    format: 'svg',
    saveFor: 'original',
  });
  expect(svg.isError).toBeFalsy();
  const resource = (
    svg.content as {
      type: string;
      resource?: { blob?: string; text?: string };
    }[]
  ).find((item) => item.type === 'resource')?.resource;
  const markup =
    resource?.text ?? Buffer.from(resource?.blob ?? '', 'base64').toString();
  // The letters as paths from the font's file, not a picture of them.
  expect(markup).toContain('<path');
  expect(markup).not.toContain('<image');
  await agent.close();
});

test('text in the Serif device font outlines from this computer’s own Georgia or Times', async ({
  launch,
}) => {
  const { page } = await launch();
  await openPhotos(page, [solidPhoto('paper.png', 400, 200, [255, 255, 255])]);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  const agent = await connectHttp(url, token);
  const added = await agent.callTool('add_layer', {
    photoId: null,
    toolId: 'layer:text',
    values: {
      text: 'Hag',
      font: 'serif',
      position: 'free',
      placement: { x: 0.1, y: 0.2, width: 0.8, height: 0.6, rotation: 0 },
    },
    layerId: null,
  });
  expect(added.isError).toBeFalsy();
  const svg = await agent.callTool('export', {
    photoId: null,
    format: 'svg',
    saveFor: 'original',
  });
  const resource = (
    svg.content as {
      type: string;
      resource?: { blob?: string; text?: string };
    }[]
  ).find((item) => item.type === 'resource')?.resource;
  const markup =
    resource?.text ?? Buffer.from(resource?.blob ?? '', 'base64').toString();
  // A Linux without either has no face to read: a picture of the letters.
  const has = async (query: string) =>
    (
      (await agent.callTool('installed_fonts', { query }))
        .structuredContent as {
        fonts: { font: string }[];
      }
    ).fonts.some(({ font }) => /^l:(Georgia|Times)/.test(font));
  const outlined = (await has('Georgia')) || (await has('Times'));
  if (process.platform !== 'linux') expect(outlined).toBe(true);
  expect(markup.includes('<path')).toBe(outlined);
  expect(markup.includes('<image')).toBe(!outlined);
  await agent.close();
});
