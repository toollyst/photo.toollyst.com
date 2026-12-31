import { callTool, expect, test, ui } from '../fixtures';

/*
 * Guides on the stage: drawn over the picture, nothing pressed on them,
 * and a thing dragged near one lands on it, with the line it landed on
 * shown while it moves (Photoshop's Snap To, Illustrator's smart guides).
 * What guides are and keep is the engine's (engine/vectors/guides.spec.ts).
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
