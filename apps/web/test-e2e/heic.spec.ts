import {
  expect,
  heicPhoto,
  openWithPicker,
  outputSettings,
  photo,
  stubHeicDecoder,
  test,
  ui,
} from './fixtures';

test('a HEIC photo opens as a JPEG through the decoder', async ({ page }) => {
  await stubHeicDecoder(page);
  await page.goto('/');
  const { photosPanel, canvas } = ui(page);
  await openWithPicker(page, [heicPhoto('IMG_0001.HEIC')]);

  await expect(photosPanel).toContainText('IMG_0001.HEIC');
  await expect(canvas).toContainText('64×48');
  await expect(canvas).toContainText('JPEG');
});

test('the HEIC to JPG page converts every photo opened on it', async ({
  page,
}) => {
  await stubHeicDecoder(page);
  await page.goto('/tools/heic-to-jpg');
  const { photoRows } = ui(page);
  await openWithPicker(page, [heicPhoto('one.heic'), heicPhoto('two.HEIF')]);

  await expect(photoRows).toHaveCount(2);
  await expect(await outputSettings(page)).toContainText('HEIC to JPG');
});

test('a HEIC photo that can’t be decoded is reported, and others still open', async ({
  page,
}) => {
  await stubHeicDecoder(page, { fail: true });
  await page.goto('/');
  const { photoRows } = ui(page);
  await openWithPicker(
    page,
    [heicPhoto('broken.heic'), photo('fine.png')],
    undefined,
    { opens: 1 },
  );

  await expect(page.getByText("Couldn't open broken.heic")).toBeVisible();
  await expect(photoRows).toHaveCount(1);
  await expect(photoRows).toContainText('fine.png');
});
