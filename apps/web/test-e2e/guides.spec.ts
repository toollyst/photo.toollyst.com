import { callTool, expect, test, ui } from './fixtures';

/*
 * Guides on the stage: drawn over the picture, nothing pressed on them,
 * and a thing dragged near one lands on it, with the line it landed on
 * shown while it moves (Photoshop's Snap To, Illustrator's smart guides).
 * What guides are and keep is the engine's (engine/guides.spec.ts).
 */

test('a dragged shape lands on a guide near it, the guide shown while it moves', async ({
  page,
}) => {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 200,
    background: '#ffffff',
    name: 'snap',
    pages: null,
    gap: null,
  });
  await callTool(
    page,
    'guides',
    {
      photoId: null,
      action: 'add',
      guides: [{ axis: 'x', at: 100 }],
      layout: null,
      ids: null,
      grid: null,
      settings: null,
      perspective: null,
    },
    'auto',
  );
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'rect',
        fill: '#ff0000',
        placement: { x: 0.4, y: 0.25, width: 0.2, height: 0.5, rotation: 0 },
      },
      layerId: null,
    },
    'auto',
  );
  const stepId = (added.data as { stepId: string }).stepId;
  const { stage } = ui(page);
  const guides = stage.locator('[data-guides="1"]');
  await expect(guides).toBeVisible();
  const picture = await guides.boundingBox();
  if (!picture) throw new Error('no picture');
  const scale = picture.width / 400;
  // The shape's middle, then left until its left edge is 2 px off the guide.
  const from = {
    x: picture.x + 200 * scale,
    y: picture.y + 100 * scale,
  };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const step of [10, 30, 50, 58]) {
    await page.mouse.move(from.x - step * scale, from.y);
  }
  await expect(stage.locator('[data-snap="guide"]')).toBeVisible();
  await page.mouse.up();
  await expect(stage.locator('[data-snap="guide"]')).toHaveCount(0);

  const read = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: stepId },
    'ask',
  );
  const placement = JSON.stringify(read.data).match(
    /"placement":\{"x":([\d.]+)/,
  );
  expect(Number(placement?.[1])).toBeCloseTo(0.25, 3);
});

test('two lines at one place, a shape’s edge on the canvas’s middle, both go once the drag has left them', async ({
  page,
}) => {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 400,
    background: '#ffffff',
    name: 'snap',
    pages: null,
    gap: null,
  });
  const rect = (x: number, y: number) =>
    callTool(
      page,
      'add_layer',
      {
        photoId: null,
        toolId: 'layer:shape',
        values: {
          shape: 'rect',
          fill: '#ff0000',
          placement: { x, y, width: 0.2, height: 0.2, rotation: 0 },
        },
        layerId: null,
      },
      'auto',
    );
  // The first one's bottom is the canvas's middle; the second is dragged.
  await rect(0.6, 0.3);
  await rect(0.1, 0.15);
  const { stage } = ui(page);
  const picture = await stage.boundingBox();
  if (!picture) throw new Error('no picture');
  const at = (x: number, y: number) =>
    [picture.x + picture.width * x, picture.y + picture.height * y] as const;
  await page.mouse.move(...at(0.2, 0.25));
  await page.mouse.down();
  await page.mouse.move(...at(0.2, 0.35));
  // Its bottom on the middle: the canvas's line and the shape's.
  await page.mouse.move(...at(0.2, 0.402));
  const marks = stage.locator('[data-snap]');
  const tops = () =>
    marks.evaluateAll((all) =>
      all.map((mark) => (mark as HTMLElement).style.top),
    );
  await expect
    .poll(async () => (await tops()).filter((top) => top === '50%').length)
    .toBeGreaterThan(1);
  // Then the upright middle too, those lines still there, and away.
  await page.mouse.move(...at(0.35, 0.402));
  await page.mouse.move(...at(0.5, 0.402));
  await expect
    .poll(() =>
      marks.evaluateAll(
        (all) =>
          all.filter((mark) => (mark as HTMLElement).style.left === '50%')
            .length,
      ),
    )
    .toBeGreaterThan(0);
  await page.mouse.move(...at(0.23, 0.76));
  await page.mouse.up();
  await expect(marks).toHaveCount(0);
});
