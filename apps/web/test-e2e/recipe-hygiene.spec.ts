import { expect, openWithPicker, photo, test, ui } from './fixtures';

test('recipes built on Auto Enhance sharpen once, through its own controls', async ({
  page,
}) => {
  await page.goto('/');
  const { stepsPanel, toolsPanel } = ui(page);
  await openWithPicker(page, [photo('photo.png', 320, 200)]);
  await toolsPanel.getByRole('tab', { name: /^Recipes/ }).click();
  const list = toolsPanel.getByRole('region', { name: 'Recipes' });
  for (const name of ['Travel Pop', 'Video Thumbnail']) {
    await list.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await stepsPanel
      .getByRole('button', { name: `Show the layers in ${name}` })
      .click();
    await expect(stepsPanel).toContainText('Auto Enhance');
    await expect(stepsPanel).not.toContainText('Sharpen Image');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(stepsPanel).not.toContainText(name);
  }
});
