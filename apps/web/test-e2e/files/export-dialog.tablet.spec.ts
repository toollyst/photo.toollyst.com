import { expect, test } from '../fixtures';
import { exportByFinger } from './export-dialog-finger';

test.use({ diskProfile: true });

test('photos are exported by a finger, to the downloads as one ZIP', async ({
  page,
}) => {
  const dialog = await exportByFinger(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Export 2 photos' }).tap(),
  ]);
  expect(download.suggestedFilename()).toBe('photos.zip');
  await expect(page.getByText('2 files exported')).toBeVisible();
});
