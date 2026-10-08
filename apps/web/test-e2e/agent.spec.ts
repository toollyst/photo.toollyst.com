import type { Locator, Page } from '@playwright/test';

import {
  callTool,
  expect,
  expectNoHorizontalOverflow,
  openWithPicker,
  outputPixels,
  pasteFiles,
  proposal,
  solidPhoto,
  test,
  ui,
} from './fixtures';

/*
 * An agent edits through the window's Director (MCP). Here the tests are the
 * agent: they call the same tools, through a client in the page.
 */

const RED: [number, number, number] = [200, 40, 40];

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('red.png', 80, 60, RED)]);
});

const invert = (page: Page, mode?: 'ask' | 'propose' | 'auto') =>
  callTool(
    page,
    'add_tool',
    { photoId: null, toolId: 'invert-colors', values: null },
    mode,
  );

/** The color in the middle of a picture on the page. */
const middleOf = (image: Locator) =>
  image.evaluate(async (img: HTMLImageElement) => {
    const bitmap = await createImageBitmap(await (await fetch(img.src)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(bitmap, 0, 0);
    return [
      ...context
        .getImageData(bitmap.width >> 1, bitmap.height >> 1, 1, 1)
        .data.slice(0, 3),
    ];
  });

const near = (color: number[], [r, g, b]: number[]) =>
  Math.abs(color[0] - r) < 12 &&
  Math.abs(color[1] - g) < 12 &&
  Math.abs(color[2] - b) < 12;

test('an agent’s changes wait as a proposal, and Accept makes them one undo', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('listitem');
  const { bar, preview, accept } = proposal(page);
  await expect(bar).toBeHidden();

  const first = await invert(page);
  expect(first.data).toMatchObject({ changed: true, proposed: true });
  await expect(bar).toContainText('1 proposed change');
  // The photo itself is as it was: nothing in Layers yet.
  await expect(rows).toHaveCount(1);

  // The preview shows the photo with the change.
  const picture = preview.getByRole('img', { name: 'red.png, as proposed' });
  await expect(picture).toBeVisible();
  await expect
    .poll(async () => near(await middleOf(picture), [55, 215, 215]))
    .toBe(true);

  // The next call builds on the first, and reads it back.
  await callTool(page, 'add_tool', {
    photoId: null,
    toolId: 'blur-image',
    values: null,
  });
  await expect(bar).toContainText('2 proposed changes');
  const seen = await callTool(page, 'get_photo', {
    photoId: null,
    detail: null,
  });
  expect(seen.data.proposed).toBe(true);
  expect(seen.data.layers).toHaveLength(2);
  await expectNoHorizontalOverflow(page);

  await accept.click();
  await expect(bar).toBeHidden();
  await expect(preview).toBeHidden();
  await expect(rows).toHaveCount(3);
  // The last layer added is selected; the file is what the Output shows.
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const [pixel] = await outputPixels(page, [[0.5, 0.5]]);
  expect(near(pixel, [55, 215, 215])).toBe(true);

  // One undo takes both back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(rows).toHaveCount(1);
});

test('Discard leaves the photo as it was', async ({ page }) => {
  const { stepsPanel } = ui(page);
  const { bar, discard } = proposal(page);
  await invert(page);
  await expect(bar).toBeVisible();
  await discard.click();
  await expect(bar).toBeHidden();
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(1);
  const seen = await callTool(page, 'get_photo', {
    photoId: null,
    detail: null,
  });
  expect(seen.data).toMatchObject({ proposed: false, layers: [] });
});

test('holding the eye shows the photo as it is', async ({ page }) => {
  const { preview, look } = proposal(page);
  await invert(page);
  const picture = preview.getByRole('img', { name: 'red.png, as proposed' });
  await expect(picture).toBeVisible();
  await look.hover();
  await page.mouse.down();
  await expect(picture).toBeHidden();
  await page.mouse.up();
  await expect(picture).toBeVisible();
});

test('editing the photo by hand drops what was proposed on its earlier state', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the Tools window is another screen on phones');
  const { stepsPanel, toolsPanel } = ui(page);
  const { bar } = proposal(page);
  await invert(page);
  await expect(bar).toBeVisible();
  await toolsPanel
    .getByRole('button', { name: /^Black & White/ })
    .first()
    .click();
  await expect(bar).toBeHidden();
  await expect(stepsPanel.getByRole('listitem')).toHaveText([
    /^Black & White/,
    /^Background/,
  ]);
});

test('an agent allowed to change the photos directly needs no Accept', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const done = await invert(page, 'auto');
  expect(done.data).toMatchObject({ changed: true, proposed: false });
  await expect(proposal(page).bar).toBeHidden();
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(2);
});

test('an agent locks and duplicates a layer as the Layers window does, and undoes', async ({
  page,
}) => {
  const { stepsPanel } = ui(page);
  const rows = stepsPanel.getByRole('listitem');
  const added = await invert(page, 'auto');
  const stepId = added.data.stepId as string;
  const act = (action: string) =>
    callTool(
      page,
      'layer',
      {
        photoId: null,
        id: stepId,
        action,
        name: null,
        strength: null,
        with: null,
      },
      'auto',
    );
  await act('lock');
  await expect(
    stepsPanel.getByRole('button', { name: /^Unlock / }),
  ).toHaveAttribute('aria-pressed', 'true');
  const copy = await act('duplicate');
  expect(copy.data.copyId).toEqual(expect.any(String));
  await expect(rows).toHaveCount(3);
  // ⌘Z's own path: one undo takes the copy back.
  const undone = await callTool(
    page,
    'undo',
    { photoId: null, redo: false },
    'auto',
  );
  expect(undone.data).toMatchObject({ changed: true });
  await expect(rows).toHaveCount(2);
});

test('copying a photo’s layers to the others proposes on each of them', async ({
  page,
}) => {
  await pasteFiles(page, [solidPhoto('blue.png', 80, 60, [40, 40, 200])]);
  const photos = (await callTool(page, 'list_photos', {}, 'ask')).data
    .photos as { photoId: string; name: string }[];
  const red = photos.find((photo) => photo.name === 'red.png')?.photoId;
  await callTool(
    page,
    'add_tool',
    {
      photoId: red ?? null,
      toolId: 'invert-colors',
      values: null,
    },
    'auto',
  );
  const copied = await callTool(page, 'copy_to_all_photos', {
    photoId: red ?? null,
  });
  expect(copied.data.photos).toMatchObject([{ changed: true, proposed: true }]);
  // The blue photo now shows the proposal to accept.
  await expect(proposal(page).bar).toContainText('1 proposed change');
  await proposal(page).accept.click();
  await expect(ui(page).stepsPanel.getByRole('listitem')).toHaveCount(2);
});

test('an agent moves what the person sees: a photo, Start, a selection, a window', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel, tabs } = ui(page);
  const before = (await callTool(page, 'get_workspace', {}, 'ask')).data;
  expect(before).toMatchObject({
    view: 'pro',
    showing: { kind: 'photo', name: 'red.png' },
  });
  await callTool(page, 'show', { what: 'start', photoId: null });
  await expect(tabs.filter({ hasText: 'Start' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  // Nothing is being edited on Start: the agent names the photo.
  const photoId = (before.showing as { photoId: string }).photoId;
  const added = await callTool(
    page,
    'add_tool',
    { photoId, toolId: 'invert-colors', values: null },
    'auto',
  );
  const stepId = added.data.stepId as string;
  await callTool(page, 'select', { photoId, id: 'output' });
  await callTool(page, 'select', { photoId, id: stepId });
  // The photo shows again, and Properties shows the selected layer.
  await expect(settingsPanel).toContainText('Invert');
  // Window ids come from get_workspace (Layers keeps its old id).
  const layers = (before.windows as { id: string; title: string }[]).find(
    (each) => each.title === 'Layers',
  );
  const hide = await callTool(page, 'set_window', {
    windowId: layers?.id ?? '',
    shown: false,
  });
  expect(hide.isError).toBeFalsy();
  await expect(stepsPanel).toBeHidden();
  await callTool(page, 'set_window', {
    windowId: layers?.id ?? '',
    shown: true,
  });
  await expect(stepsPanel).toBeVisible();
});

test('closing a photo is for an agent allowed to change photos directly', async ({
  page,
}) => {
  const refused = await callTool(page, 'close_photo', { photoId: null });
  expect(refused.text).toContain('Not allowed');
  await callTool(page, 'close_photo', { photoId: null }, 'auto');
  await expect(ui(page).photoRows).toHaveCount(0);
  // The web can't take a picture of its own window.
  const tools = await page.evaluate(async () =>
    (
      await (
        window as unknown as {
          __photoE2E: { listTools(): Promise<{ name: string }[]> };
        }
      ).__photoE2E.listTools()
    ).map((tool) => tool.name),
  );
  expect(tools).not.toContain('capture_window');
});

test('an agent saves a photo’s layers as a recipe, and the person is told', async ({
  page,
}) => {
  await invert(page, 'auto');
  const saved = await callTool(page, 'save_recipe', {
    photoId: null,
    name: 'Negative look',
    ids: null,
  });
  expect(saved.data).toMatchObject({ tools: ['invert-colors'] });
  await expect(page.getByText('Test agent saved a recipe')).toBeVisible();
  const { toolsPanel } = ui(page);
  await toolsPanel.getByRole('tab', { name: /Recipes/ }).click();
  await expect(toolsPanel).toContainText('Negative look');
  const link = await callTool(page, 'recipe_link', {
    recipeId: saved.data.recipeId,
  });
  expect(link.data.link).toMatch(/\/#recipe=/);
});

test('an agent gets the finished file, sized for where it goes', async ({
  page,
}) => {
  await invert(page, 'auto');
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
            }[];
          }>;
        };
      }
    ).__photoE2E.callTool(
      'export',
      { photoId: null, saveFor: 'original', format: null },
      'ask',
    ),
  );
  const [file, about] = exported.content;
  expect(file).toMatchObject({
    type: 'resource',
    resource: { mimeType: 'image/png' },
  });
  // A PNG, as the photo came in and no export setting changed it.
  expect(file.resource?.blob.startsWith('iVBORw0KGgo')).toBe(true);
  expect(JSON.parse((about as unknown as { text: string }).text)).toMatchObject(
    { name: 'red-output.png' },
  );
});

test('an agent that may only look is refused, and every call is recorded', async ({
  page,
}) => {
  const refused = await invert(page, 'ask');
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain('Not allowed');
  const photos = await callTool(page, 'list_photos', {}, 'ask');
  expect(photos.data).toMatchObject({
    photos: [{ name: 'red.png', width: 80, height: 60 }],
  });
  const calls = await page.evaluate(() =>
    (
      window as unknown as {
        __photoE2E: { calls(): { tool: string; outcome: string }[] };
      }
    ).__photoE2E.calls(),
  );
  expect(calls.map((call) => [call.tool, call.outcome])).toEqual([
    ['add_tool', 'denied'],
    ['list_photos', 'ok'],
  ]);
});

test('render_photo gives the photo as proposed, at the size asked', async ({
  page,
}) => {
  await invert(page);
  const looked = await callTool(
    page,
    'render_photo',
    { photoId: null, longestSide: 64, region: null },
    'ask',
  );
  // What is proposed is part of what the person sees, so of what any agent
  // that reads sees too.
  const [image] = looked.content;
  if (image.type !== 'image') throw new Error('no picture');
  expect(image.mimeType).toBe('image/webp');
  const { size, color } = await page.evaluate(
    async ([data, mimeType]) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: mimeType }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      return {
        size: [bitmap.width, bitmap.height],
        color: [...context.getImageData(32, 24, 1, 1).data.slice(0, 3)],
      };
    },
    [image.data, image.mimeType] as const,
  );
  expect(size).toEqual([64, 48]);
  expect(near(color, [55, 215, 215])).toBe(true);
});

test('an agent checks a design by its numbers, reads it in short, and looks closer at a layer', async ({
  page,
}) => {
  await callTool(
    page,
    'new_canvas',
    {
      width: 600,
      height: 400,
      background: '#ffffff',
      name: 'Card',
      pages: null,
      gap: null,
    },
    'auto',
  );
  const text = (words: string, placement: object, more: object) =>
    callTool(
      page,
      'add_layer',
      {
        photoId: null,
        toolId: 'layer:text',
        values: { text: words, position: 'free', placement, ...more },
        layerId: null,
      },
      'auto',
    );
  const pale = (
    await text(
      'Pale words',
      { x: 0.1, y: 0.1, width: 0.5, height: 0.15, rotation: 0 },
      { color: '#f2f2f2' },
    )
  ).data as { stepId: string; layerId: string };
  const long = (
    await text(
      'A paragraph far too long for the small box it was given here',
      { x: 0.1, y: 0.6, width: 0.3, height: 0.1, rotation: 0 },
      { color: '#111111', fit: 'wrap', size: 6 },
    )
  ).data as { stepId: string };

  // Numbers instead of a picture: what is wrong, by id, and the colors.
  const checked = await callTool(page, 'check', { photoId: null }, 'ask');
  expect(checked.isError).toBeFalsy();
  const findings = checked.data.findings as { issue: string; id?: string }[];
  expect(findings).toContainEqual(
    expect.objectContaining({ issue: 'contrast', id: pale.stepId }),
  );
  expect(findings).toContainEqual(
    expect.objectContaining({ issue: 'overflow', id: long.stepId }),
  );
  expect((checked.data.colors as string[])[0]).toMatch(/^#ffffff \d+%$/);
  expect(checked.text.length).toBeLessThan(1_000);

  // A line per layer unless asked for the values.
  const short = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'ask',
  );
  expect(JSON.stringify(short.data)).not.toContain('"values"');
  const one = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: pale.stepId },
    'ask',
  );
  expect(one.data).toMatchObject({
    stepId: pale.stepId,
    values: { text: 'Pale words', color: '#f2f2f2' },
  });

  // A closer look at one layer: its box, scaled up to the size asked.
  const looked = await callTool(
    page,
    'render_photo',
    { photoId: null, longestSide: 128, region: pale.layerId },
    'ask',
  );
  expect(looked.isError).toBeFalsy();
  const said = JSON.parse(
    looked.content.flatMap((part) =>
      part.type === 'text' ? [part.text] : [],
    )[0],
  ) as {
    shown: { width: number; height: number };
    region: { width: number; height: number };
  };
  expect(said.region.width).toBeLessThan(1);
  expect(Math.max(said.shown.width, said.shown.height)).toBe(128);
  expect(said.shown.width / said.shown.height).toBeCloseTo(
    (said.region.width * 600) / (said.region.height * 400),
    0,
  );
});

test.describe('in Quick', () => {
  test.use({ view: 'quick' });

  test('the proposal shows over the result, and Accept applies it', async ({
    page,
  }) => {
    const { bar, preview, accept } = proposal(page);
    await invert(page);
    await expect(bar).toContainText('1 proposed change');
    await expect(
      preview.getByRole('img', { name: 'red.png, as proposed' }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await accept.click();
    await expect(bar).toBeHidden();
    const seen = await callTool(page, 'get_photo', {
      photoId: null,
      detail: null,
    });
    expect(seen.data).toMatchObject({
      proposed: false,
      layers: [{ toolId: 'invert-colors' }],
    });
  });
});
