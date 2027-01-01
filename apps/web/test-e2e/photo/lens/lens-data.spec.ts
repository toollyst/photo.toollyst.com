import { LENSFUN_CONTAX } from '@photo/engine/testing';

import { call, start } from '../../engine/agent';
import { openFromDisk } from '../../engine/files/on-disk';
import { isSaved, reopened } from '../../engine/models/kept';
import {
  dragFiles,
  expect,
  openWithPicker,
  pixelPng,
  test,
  ui,
} from '../../fixtures';
import { openGroup } from '../../screens/column';
import { chooseDistagon, DISTAGON, lensFinder, lensProfile } from './lens';
import {
  bowOf,
  cameraPhoto,
  lensDataByHand,
  lensValues,
  noLensfun,
  WIDE,
  wideLcp,
} from './lens-data-finger';

lensDataByHand();

const ask = (action: string, more: Record<string, unknown> = {}) => ({
  photoId: null,
  to: null,
  only: null,
  action,
  ...more,
});

test('a lens profile dropped is found by the photos it took, the next time too', async ({
  page,
}) => {
  await noLensfun(page);
  await start(page);
  await dragFiles(ui(page).home, [wideLcp()]);
  await expect(page.getByText(`Lens added: SONY ${WIDE}`)).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => '__photoE2E' in window);
  await openWithPicker(page, [await cameraPhoto(page, { lens: WIDE })]);
  await openGroup(page, 'Lens');
  await lensProfile(page).click();
  await expect(lensProfile(page)).toBeChecked();
  await expect(lensFinder(page)).toHaveCount(0);
  await expect
    .poll(async () => (await lensValues(page))?.profile)
    .toBe(`SONY ${WIDE}`);
  expect(Math.abs(await bowOf(page))).toBeGreaterThan(3);
});

test.describe('with no network', () => {
  // The photo's file is found again when the page opens anew.
  test.use({ diskProfile: true });

  test('lens data looked in once is there with no network, and all of it is got and removed in Settings', async ({
    page,
  }) => {
    let online = true;
    let asked = 0;
    await page.route('https://cdn.jsdelivr.net/gh/lensfun/**', (route) => {
      asked++;
      return online && route.request().url().endsWith('/contax.xml')
        ? route.fulfill({
            contentType: 'application/xml',
            body: LENSFUN_CONTAX,
          })
        : route.fulfill({ contentType: 'application/xml', body: '' });
    });
    await start(page);
    await openFromDisk(page, {
      name: 'a.png',
      mimeType: 'image/png',
      buffer: pixelPng(300, 200, (x) => [x % 255, 90, 120]),
    });
    await chooseDistagon(page);
    await expect
      .poll(async () => (await lensValues(page))?.profile)
      .toBe(DISTAGON);
    online = false;
    await expect.poll(() => isSaved(page)).toBe(true);
    await reopened(page);
    await openGroup(page, 'Lens');
    await ui(page).editor.getByRole('button', { name: 'Change…' }).click();
    await lensFinder(page).getByRole('searchbox').fill('28mm');
    await lensFinder(page)
      .getByRole('button', { name: 'Contax Zeiss 28mm f/2.8 Distagon' })
      .click();
    await expect
      .poll(async () => (await lensValues(page))?.profile)
      .toBe('Contax Zeiss 28mm f/2.8 Distagon');
    expect(asked).toBeGreaterThan(0);

    await ui(page).topBar.getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings.getByRole('tab', { name: /^On this device/ }).click();
    await expect(settings).toContainText('Lens data');
    await expect(settings).toContainText(/Lens data.* of 5(\.\d)? MB here/);
    // Not all of it comes: what is here stays.
    await settings
      .getByRole('button', { name: 'Download all of the lens data' })
      .click();
    await expect(page.getByText('Couldn’t download it')).toBeVisible();
    await settings
      .getByRole('button', { name: 'Remove the lens data' })
      .click();
    await expect(
      settings.getByRole('button', { name: 'Remove the lens data' }),
    ).toHaveCount(0);
  });
});

test('an agent adds a lens, puts it on and forgets it, and is told what the camera undid', async ({
  page,
}) => {
  await noLensfun(page);
  await start(page);
  await openWithPicker(page, [
    await cameraPhoto(page, { lens: WIDE, bend: 2 }),
  ]);
  const file = wideLcp().buffer.toString();
  expect(
    await call(page, 'copy_to_all_photos', ask('add_lens', { lens: { file } })),
  ).toEqual({ added: `SONY ${WIDE}` });
  const put = (await call(page, 'copy_to_all_photos', ask('lens_profile'))) as {
    photos: unknown[];
  };
  expect(put.photos).toEqual([
    expect.objectContaining({ cameraUndid: ['distortion'] }),
  ]);
  expect(Math.abs(await bowOf(page))).toBeLessThan(1);
  await call(
    page,
    'copy_to_all_photos',
    ask('lens_profile', { lens: { again: true } }),
  );
  expect(Math.abs(await bowOf(page))).toBeGreaterThan(3);
  expect(
    await call(
      page,
      'copy_to_all_photos',
      ask('remove_lens', { lens: { name: `SONY ${WIDE}` } }),
    ),
  ).toEqual({ removed: `SONY ${WIDE}` });
});

test('put on photos together, each is undone by what its own camera left', async ({
  page,
}) => {
  await noLensfun(page);
  await start(page);
  await dragFiles(ui(page).home, [wideLcp()]);
  await expect(page.getByText(`Lens added: SONY ${WIDE}`)).toBeVisible();
  await openWithPicker(page, [
    await cameraPhoto(page, { lens: WIDE, name: 'bent.jpg' }),
    await cameraPhoto(page, { lens: WIDE, bend: 2, name: 'straight.jpg' }),
  ]);
  const { photos } = (await call(page, 'list_photos', {})) as {
    photos: { photoId: string; name: string }[];
  };
  const put = (await call(
    page,
    'copy_to_all_photos',
    ask('lens_profile', { to: photos.map(({ photoId }) => photoId) }),
  )) as { photos: { photoId: string; cameraUndid?: string[] }[] };
  const undid = Object.fromEntries(
    put.photos.map(({ photoId, cameraUndid }) => [
      photos.find((each) => each.photoId === photoId)?.name,
      cameraUndid ?? null,
    ]),
  );
  expect(undid).toEqual({ 'bent.jpg': null, 'straight.jpg': ['distortion'] });
});
