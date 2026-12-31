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
 * On a phone, the button of the layers is marked while one of them couldn't
 * be drawn (E-12); the sheet it opens says why under that layer, picked,
 * with Try again.
 */
test('the layers’ button is marked, and their sheet says why, and Try again', async ({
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
  const mark = page.getByRole('button', {
    name: 'Layers. Pattern fill couldn’t be drawn',
  });
  await expectFingerHit(mark);
  await mark.tap();
  const sheet = page.getByRole('dialog', { name: 'Layers' });
  // The photo picked, then the marked one: only it says why.
  await sheet.getByRole('button', { name: 'Photo', exact: true }).tap();
  await expect(sheet).not.toContainText('This layer couldn’t be drawn');
  await sheet.getByRole('button', { name: 'Pattern fill' }).first().tap();
  await expect(sheet).toContainText('This layer couldn’t be drawn');
  await expect(sheet).toContainText('This pattern has no picture.');
  await expectNoCutText(page, 'why a layer isn’t drawn');
  await expectNoHorizontalOverflow(page);
  // Tried again, it fails again, and says so still.
  const again = sheet.getByRole('button', { name: 'Try again' });
  await again.tap();
  await expect(again).toBeEnabled();
  await expect(sheet).toContainText('This pattern has no picture.');
  // Set right, there is nothing to say: the mark goes.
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
  await expect(sheet).not.toContainText('This layer couldn’t be drawn');
  await sheet.getByRole('button', { name: 'Done' }).tap();
  await expect(mark).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Layers', exact: true }),
  ).toBeVisible();
});
