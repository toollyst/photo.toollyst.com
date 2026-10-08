import { readFile } from 'node:fs/promises';

import type { Page } from '@playwright/test';

import {
  callTool,
  dragFiles,
  expect,
  openWithPicker,
  type TestFile,
  test,
  ui,
} from './fixtures';

/*
 * Vectors (docs/desktop-strategy.md F2): text into shapes, a path's points,
 * SVG files brought in as layers, and text written into an SVG download as
 * its letters. The fonts' files for outlines are stood in for
 * (`outlineFonts`: a font whose letters are boxes).
 */

async function canvas(page: Page) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background: '#ffffff',
    name: 'poster',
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

const layers = async (page: Page) =>
  JSON.stringify(
    (
      await callTool(
        page,
        'get_photo',
        { photoId: null, detail: 'layers' },
        'ask',
      )
    ).data.layers,
  );

const TEXT = {
  text: 'SALE',
  font: 'g:Inter',
  color: '#ff0000',
  position: 'free',
  placement: { x: 0.1, y: 0.1, width: 0.6, height: 0.3, rotation: 0 },
};

test('an agent turns Google-font text into one path of its letters', async ({
  page,
  outlineFonts,
}) => {
  await canvas(page);
  const added = await add(page, 'layer:text', TEXT);
  const made = await callTool(
    page,
    'layer',
    {
      photoId: null,
      id: added.data.stepId,
      action: 'to_path',
      name: null,
      strength: null,
      with: null,
    },
    'auto',
  );
  expect(made.data).toMatchObject({
    changed: true,
    did: 'Convert text to shapes',
  });
  expect(outlineFonts.some((url) => url.includes('@fontsource/inter@'))).toBe(
    true,
  );
  const listed = await layers(page);
  expect(listed).not.toContain('layer:text');
  expect(listed).toContain('layer:path');
  // The path is filled in the text's color.
  expect(listed).toContain('#ff0000');
  const { stepsPanel } = ui(page);
  await expect(stepsPanel.getByRole('button', { name: /^Path/ })).toHaveCount(
    1,
  );
  // One undo brings the text back.
  await page.keyboard.press('ControlOrMeta+z');
  expect(await layers(page)).toContain('layer:text');
});

test('text in a device font says it can’t become shapes', async ({ page }) => {
  await canvas(page);
  const added = await add(page, 'layer:text', { ...TEXT, font: 'sans' });
  const made = await callTool(
    page,
    'layer',
    {
      photoId: null,
      id: added.data.stepId,
      action: 'to_path',
      name: null,
      strength: null,
      with: null,
    },
    'auto',
  );
  expect(made.isError).toBe(true);
  expect(made.text).toContain('Google font');
});

const LINE = {
  placement: { x: 0.2, y: 0.2, width: 0.6, height: 0.6, rotation: 0 },
  stroke: '#000000',
  strokeWidth: 2,
  path: [
    {
      closed: false,
      points: [
        { x: 0, y: 0.5, in: null, out: null },
        { x: 1, y: 0.5, in: null, out: null },
      ],
    },
  ],
};

const edit = (page: Page, stepId: string, more: Record<string, unknown>) =>
  callTool(
    page,
    'edit_path',
    {
      photoId: null,
      stepId,
      action: 'reverse',
      subpath: null,
      point: null,
      with: null,
      ...more,
    },
    'auto',
  );

test('an agent adds, cuts, joins and closes a path’s points', async ({
  page,
}) => {
  await canvas(page);
  const id = (await add(page, 'layer:path', LINE)).data.stepId as string;
  const added = await edit(page, id, { action: 'add_point', point: 0.5 });
  expect(added.data).toMatchObject({ changed: true, did: 'Add point' });
  const cut = await edit(page, id, { action: 'cut', point: 1 });
  expect(cut.data.changed).toBe(true);
  const joined = await edit(page, id, {
    action: 'join',
    subpath: 0,
    point: 1,
    with: { stepId: id, subpath: 1, point: 0 },
  });
  expect(joined.data.did).toBe('Join path ends');
  const closed = await edit(page, id, { action: 'close' });
  expect(closed.data.did).toBe('Close path');
  expect(await layers(page)).toContain('"closed":true');
});

test('clicking a path’s segment adds a point there; the pen carries an open path on', async ({
  page,
}) => {
  await canvas(page);
  await add(page, 'layer:path', LINE);
  const { canvas: stage, stepsPanel } = ui(page);
  await stepsPanel.getByRole('button', { name: /^Path/ }).click();
  await page.getByRole('button', { name: 'Edit points' }).click();
  const anchors = page.getByRole('button', {
    name: /^Path, point \d+, (corner|smooth)/,
  });
  await expect(anchors).toHaveCount(2);
  // Halfway along the line, between its two points.
  const [a, b] = [
    await anchors.nth(0).boundingBox(),
    await anchors.nth(1).boundingBox(),
  ];
  if (!a || !b) throw new Error('no points');
  await page.mouse.click(
    (a.x + a.width / 2 + b.x + b.width / 2) / 2,
    (a.y + a.height / 2 + b.y + b.height / 2) / 2,
  );
  await expect(anchors).toHaveCount(3);
  // ⌘Z takes it out again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(anchors).toHaveCount(2);

  // The pen, started on the line's end, carries the same path on.
  const end = await anchors.nth(1).boundingBox();
  if (!end) throw new Error('no end');
  await page.keyboard.press('p');
  const area = stage.getByRole('application', { name: /^Pen/ });
  const box = await area.boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(end.x + end.width / 2, end.y + end.height / 2);
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.2);
  await page.keyboard.press('Enter');
  await expect(stepsPanel.getByRole('button', { name: /^Path/ })).toHaveCount(
    1,
  );
  const listed = await layers(page);
  // Still one path, now three points long.
  expect(listed.match(/"x":/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
});

const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <g id="Logo">
    <rect x="10" y="10" width="80" height="40" fill="#ff0000"/>
    <circle cx="150" cy="50" r="30" fill="#0000ff"/>
  </g>
  <text x="20" y="90" font-family="Inter" font-size="16" fill="#000000">Hello</text>
  <g clip-path="url(#c)"><path d="M0 0 L10 0 L5 5 Z"/></g>
</svg>`;

const svgFile = (name = 'logo.svg'): TestFile => ({
  name,
  mimeType: 'image/svg+xml',
  buffer: Buffer.from(DRAWING),
});

test('opening an SVG file makes a canvas with its drawing as layers', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [svgFile()]);
  const { stepsPanel } = ui(page);
  // A layer per top-level group: the logo, the text, the clipped path.
  await expect(stepsPanel.getByRole('button', { name: /^Logo/ })).toHaveCount(
    1,
  );
  const listed = await layers(page);
  expect(listed).toContain('layer:shape');
  expect(listed).toContain('layer:text');
  // The clip path did not come in, and the person is told.
  await expect(
    page.getByText('Some of logo.svg did not come in'),
  ).toBeVisible();
  await expect(page.getByText(/clip paths/)).toBeVisible();
});

test('dropping an SVG on the canvas opens it as layers too', async ({
  page,
}) => {
  await canvas(page);
  await dragFiles(ui(page).canvas, [svgFile('dropped.svg')], 'drop');
  await expect(ui(page).photoRows).toHaveCount(2);
  expect(await layers(page)).toContain('layer:shape');
});

test('an agent brings SVG markup in as a new photo, or onto one as proposed layers', async ({
  page,
}) => {
  await canvas(page);
  const opened = await callTool(page, 'open_image', {
    name: 'mark.svg',
    mimeType: 'image/svg+xml',
    data: DRAWING,
    photoId: null,
  });
  expect(opened.data.layerIds).toHaveLength(3);
  expect(opened.data.skipped).toContain('clip paths');
  await expect(ui(page).photoRows).toHaveCount(2);

  const listed = await callTool(page, 'list_photos', {}, 'ask');
  const poster = (
    listed.data.photos as { photoId: string; name: string }[]
  ).find((each) => each.name.startsWith('poster'));
  if (!poster) throw new Error('no poster');
  const placed = await callTool(page, 'open_image', {
    name: 'mark.svg',
    mimeType: 'image/svg+xml',
    data: Buffer.from(DRAWING).toString('base64'),
    photoId: poster.photoId,
  });
  expect(placed.data).toMatchObject({
    changed: true,
    proposed: true,
    did: 'Import mark',
  });
  await expect(
    page.getByRole('region', { name: 'Proposed changes' }),
  ).toBeVisible();
});

/** Saves the SVG with ⌘K and returns its text. */
async function downloadSvg(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('svg');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('option', { name: 'Download as SVG' }).click(),
  ]);
  return (await readFile(await download.path())).toString('utf8');
}

test('text in a Google font goes into an SVG download as its letters', async ({
  page,
}) => {
  await canvas(page);
  await add(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: { x: 0.6, y: 0.6, width: 0.2, height: 0.2, rotation: 0 },
  });
  await add(page, 'layer:text', TEXT);
  const text = await downloadSvg(page);
  // No picture of the text: its letters are a filled path.
  expect(text.match(/<image /g)).toBeNull();
  expect(text).toContain('fill="#ff0000"');
  expect(text.match(/<path /g)?.length ?? 0).toBeGreaterThanOrEqual(2);
});
