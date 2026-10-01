import { expect, test, ui } from './fixtures';

/*
 * The installed web app opened with photos ("Open with" in the OS): the
 * browser hands them over through window.launchQueue (File Handling).
 * Playwright can't install an app, so the queue is a stand-in that
 * delivers like Chromium does.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    type Consumer = (params: { files: unknown[] }) => void;
    // Like Chromium, launches before a consumer wait for it.
    const state: {
      consumer: Consumer | null;
      waiting: { files: unknown[] }[];
    } = { consumer: null, waiting: [] };
    // Chromium has its own (read-only) launchQueue; this one stands over it.
    Object.defineProperty(window, 'launchQueue', {
      configurable: true,
      value: {
        setConsumer(consumer: Consumer) {
          state.consumer = consumer;
          for (const params of state.waiting.splice(0)) consumer(params);
        },
      },
    });
    (window as unknown as { __launch: unknown }).__launch = async (
      names: string[],
    ) => {
      const files = await Promise.all(
        names.map(async (name) => {
          const canvas = new OffscreenCanvas(80, 60);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no canvas');
          context.fillStyle = '#c82828';
          context.fillRect(0, 0, 80, 60);
          const blob = await canvas.convertToBlob({ type: 'image/png' });
          const file = new File([blob], name, { type: 'image/png' });
          return { kind: 'file', name, getFile: async () => file };
        }),
      );
      if (state.consumer) state.consumer({ files });
      else state.waiting.push({ files });
    };
  });
  await page.goto('/');
});

const launch = (page: import('@playwright/test').Page, names: string[]) =>
  page.evaluate(
    (list) =>
      (
        window as unknown as { __launch: (names: string[]) => Promise<void> }
      ).__launch(list),
    names,
  );

test('photos the system opens the installed app with open in the window', async ({
  page,
}) => {
  const { photoRows } = ui(page);
  await expect(
    page.getByRole('button', { name: 'Choose photo' }),
  ).toBeVisible();
  await launch(page, ['first.png', 'second.png']);
  await expect(photoRows).toHaveCount(2);
  // Later ones join the photos already open (launch_handler: focus-existing).
  await launch(page, ['third.png']);
  await expect(photoRows).toHaveCount(3);
  await expect(photoRows.last()).toContainText('third.png');
});
