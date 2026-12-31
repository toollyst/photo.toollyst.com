import {
  callTool,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  openWithPicker,
  photo,
  test,
} from '../fixtures';
import { expectFingerHit } from '../polish';

/*
 * On a phone, a tap on the thumbnail of a layer that couldn't be drawn
 * (E-12), in the strip over the dock, picks the layer and says why in a
 * sheet, with Try again.
 */
test('a tap on the marked thumbnail in the strip says why, and Try again', async ({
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
  const mark = layers.getByRole('button', { name: /couldn’t be drawn/ });
  // The photo picked: the tap picks the layer too.
  await layers.getByRole('button', { name: 'Photo', exact: true }).tap();
  await expectFingerHit(mark);
  await mark.tap();
  const why = page.getByRole('dialog', { name: 'Pattern fill' });
  await expect(why).toContainText('This layer couldn’t be drawn');
  await expect(why).toContainText('This pattern has no picture.');
  await expectNoCutText(page, 'why a layer isn’t drawn');
  await expectNoHorizontalOverflow(page);
  // Tried again, it fails again, and says so still.
  const again = why.getByRole('button', { name: 'Try again' });
  await again.tap();
  await expect(again).toBeEnabled();
  await expect(why).toContainText('This pattern has no picture.');
  // Set right, there is nothing to say: the sheet and the mark go.
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId: added.data.stepId,
      values: { pattern: 'stripes' },
      props: null,
    },
    'auto',
  );
  await expect(why).toBeHidden();
  await expect(mark).toHaveCount(0);
  await expect(
    layers.getByRole('button', { name: 'Pattern fill' }),
  ).toHaveAttribute('aria-current', 'true');
});
