import {
  callTool,
  expect,
  expectNoHorizontalOverflow,
  openWithPicker,
  proposal,
  solidPhoto,
  test,
} from './fixtures';

test('on a phone the proposal bar fits, and brings the picture up', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('red.png', 80, 60, [200, 40, 40])]);
  // The person is on another tab when the agent's change arrives.
  await page
    .getByRole('navigation', { name: 'Sections' })
    .getByRole('button', { name: 'Tools', exact: true })
    .click();
  await callTool(page, 'add_tool', {
    photoId: null,
    toolId: 'invert-colors',
    values: null,
  });
  const { bar, preview, accept } = proposal(page);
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
  expect(seen.data.layers).toHaveLength(1);
});
