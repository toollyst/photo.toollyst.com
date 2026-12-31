import { callTool, expect, test, ui } from '../fixtures';

/*
 * A design's pages (artboards) on the stage: each one's frame and name
 * over the picture, nothing pressed on them, so what is on a page is
 * still picked by a click. What they save as is the engine's
 * (engine/vectors/artboards.spec.ts).
 */

test('the stage frames each artboard with its name, and things on them stay pickable', async ({
  page,
}) => {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 300,
    height: 200,
    background: '#ffffff',
    name: 'cards',
    pages: 3,
    gap: 50,
  });
  const { stage, selectionBar } = ui(page);
  const frames = stage.locator('[data-artboards="3"]');
  await expect(frames).toBeVisible();
  await expect(frames).toContainText('Artboard 1');
  await expect(frames).toContainText('Artboard 3');

  // A shape on the middle page, picked by a click on it.
  await callTool(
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
  const area = await stage.boundingBox();
  if (!area) throw new Error('no stage');
  // The first page's empty middle picks the photo, not the shape.
  await page.mouse.click(area.x + area.width * 0.15, area.y + area.height / 2);
  await expect(selectionBar).not.toHaveAttribute('data-bar', 'shape');
  await page.mouse.click(area.x + area.width / 2, area.y + area.height / 2);
  await expect(selectionBar).toHaveAttribute('data-bar', 'shape');

  // A page added by the agent shows at once.
  await callTool(
    page,
    'artboards',
    {
      photoId: null,
      action: 'add',
      which: null,
      name: 'Back cover',
      rect: null,
      gap: null,
      art: null,
    },
    'auto',
  );
  await expect(stage.locator('[data-artboards="4"]')).toContainText(
    'Back cover',
  );
});
