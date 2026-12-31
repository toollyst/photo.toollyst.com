import {
  callTool,
  expect,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
} from '../fixtures';
import { expectFingerHit } from '../polish';

/*
 * On a tablet, the mark on a layer that couldn't be drawn (E-12) takes a
 * finger anywhere on its thumbnail: the layer is picked, and why it isn't
 * in the picture is said beside it.
 */
test('a finger on the thumbnail of a layer that isn’t drawn picks it and says why', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('photo.png', 640, 800)]);
  const added = await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:pattern',
      values: { pattern: 'image' },
      layerId: null,
    },
    'auto',
  );
  if (added.isError) throw new Error(added.text);
  const layers = page.getByRole('navigation', { name: 'Layers' });
  // The photo's own row: the pattern isn't the one selected.
  await layers.getByRole('listitem').last().getByRole('button').first().tap();
  const mark = layers.getByRole('button', { name: /couldn’t be drawn/ });
  await expectFingerHit(mark);
  await mark.tap();
  await expect(
    page.getByRole('dialog', { name: 'This layer couldn’t be drawn' }),
  ).toContainText('This pattern has no picture.');
  await expect(layers.locator('[aria-current]')).toHaveCount(1);
  await expect(
    layers.locator('[aria-current]').getByRole('button', {
      name: /couldn’t be drawn/,
    }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
