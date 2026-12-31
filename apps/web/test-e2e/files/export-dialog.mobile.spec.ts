import { expect, test } from '../fixtures';
import { exportByFinger } from './export-dialog-finger';

test.use({ diskProfile: true });

test('photos are exported by a finger, and shared on a press of their own', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const shared: string[] = [];
    Object.assign(window, { shared });
    Object.assign(navigator, {
      canShare: () => true,
      share: async ({ files }: { files: File[] }) => {
        // A phone opens its sheet on a press alone.
        if (!navigator.userActivation.isActive) throw new Error('no press');
        shared.push(...files.map(({ name, type }) => `${name} ${type}`));
      },
    });
  });
  const dialog = await exportByFinger(page);
  await dialog.getByRole('button', { name: 'Export 2 photos' }).tap();
  const ready = page
    .locator('[data-slot="toast"]')
    .filter({ hasText: '2 files are ready' });
  await ready.getByRole('button', { name: 'Share' }).tap();
  await expect
    .poll(() => page.evaluate(() => (window as { shared?: string[] }).shared))
    .toEqual(['gray-0.jpg image/jpeg', 'gray-1.jpg image/jpeg']);
});
