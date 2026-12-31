import {
  callTool,
  expect,
  openWithPicker,
  proposedPhoto,
  solidPhoto,
  test,
} from '../fixtures';

test('on a phone the proposed photo shows over the photo', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('red.png', 80, 60, [200, 40, 40])]);
  await callTool(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:filter',
    values: { look: 'invert' },
    layerId: null,
  });
  await expect(
    proposedPhoto(page).getByRole('img', { name: 'red.png, as proposed' }),
  ).toBeVisible();
  const seen = await callTool(page, 'get_photo', {
    photoId: null,
    detail: null,
  });
  expect(seen.data).toMatchObject({ proposed: true });
});
