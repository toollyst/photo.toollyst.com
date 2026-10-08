import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  test as base,
  type ElectronApplication,
  _electron as electron,
  expect,
  type Page,
} from '@playwright/test';

/* ---------- a test image, made in code ---------- */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let c = 0xffffffff;
  for (const byte of body) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/** A PNG of one color. */
export function solidPhoto(
  name: string,
  width: number,
  height: number,
  color: [number, number, number],
) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(color, 1 + x * 3);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return {
    name,
    mimeType: 'image/png',
    buffer: Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(pixels)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  };
}

/* ---------- the app ---------- */

type Launch = (options?: {
  dataFolder?: string;
  /** Files given on the command line, as the system opens the app with them. */
  files?: string[];
  /**
   * The app as a person first sees it, the tour included. Otherwise the
   * tour counts as seen (a first run reloads once for that).
   */
  firstRun?: boolean;
  /** More of the app's environment (test hooks such as PHOTO_DESKTOP_OPEN_LOG). */
  env?: Record<string, string>;
}) => Promise<{
  app: ElectronApplication;
  page: Page;
}>;

export const test = base.extend<{
  /** A fresh data folder; launch the app on it (again, to restart). */
  dataFolder: string;
  /** Where agents connect in this test. */
  mcpPort: number;
  launch: Launch;
  /** The app, launched once on `dataFolder`, in Pro. */
  page: Page;
  consoleErrors: string[];
}>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  dataFolder: async ({}, use) => {
    await use(mkdtempSync(join(tmpdir(), 'photo-desktop-')));
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  mcpPort: async ({}, use, testInfo) => {
    await use(
      18_500 + testInfo.workerIndex * 10 + (testInfo.repeatEachIndex % 10),
    );
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  consoleErrors: async ({}, use) => {
    const errors: string[] = [];
    await use(errors);
    expect(errors, 'console errors').toEqual([]);
  },
  launch: async ({ dataFolder, mcpPort, consoleErrors }, use) => {
    const apps: ElectronApplication[] = [];
    await use(async (options = {}) => {
      const app = await electron.launch({
        args: ['.', ...(options.files ?? [])],
        cwd: join(__dirname, '..'),
        // A launch stuck under heavy load fails here, not at the test's end.
        timeout: 30_000,
        env: {
          ...process.env,
          PHOTO_DESKTOP_USER_DATA: options.dataFolder ?? dataFolder,
          PHOTO_DESKTOP_MCP_PORT: String(mcpPort),
          PHOTO_DESKTOP_NO_UPDATES: '1',
          ...options.env,
        },
      });
      apps.push(app);
      const page = await app.firstWindow();
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      page.on('pageerror', (error) => consoleErrors.push(error.message));
      await page.waitForLoadState('load');
      if (options.firstRun) return { app, page };
      // The tour seen, so it never covers what the tests drive. Under load
      // it can start (and count itself seen) before this runs: reload then too.
      const fresh = await page.evaluate(() => {
        const fresh =
          !localStorage.getItem('toollyst:tour') ||
          document.body.classList.contains('driver-active');
        localStorage.setItem('toollyst:tour', 'seen');
        return fresh;
      });
      if (fresh) await page.reload();
      return { app, page };
    });
    // Under heavy load quitting can stall; the test is over, so end it.
    for (const app of apps) {
      const closed = app.close().then(
        () => true,
        () => true,
      );
      const late = new Promise<boolean>((resolve) =>
        setTimeout(() => resolve(false), 10_000),
      );
      if (!(await Promise.race([closed, late]))) app.process().kill('SIGKILL');
    }
  },
  page: async ({ launch }, use) => {
    const { page } = await launch();
    await use(page);
  },
});

export { expect };

/** Opens photos with the Start page's picker. */
export async function openPhotos(
  page: Page,
  files: ReturnType<typeof solidPhoto>[],
) {
  // Right after the start's reload the button may not be wired yet: click again.
  let chooser: import('@playwright/test').FileChooser | null = null;
  await expect(async () => {
    [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 2_000 }),
      page.getByRole('button', { name: 'Choose photo' }).click(),
    ]);
  }).toPass({ timeout: 20_000 });
  if (!chooser) throw new Error('The file picker never opened.');
  await (chooser as import('@playwright/test').FileChooser).setFiles(files);
  await expect(
    page
      .getByRole('region', { name: 'Photos', exact: true })
      .getByRole('listitem'),
  ).toHaveCount(files.length);
}

/** Opens Connections from ⌘K: it is there whatever is open. */
export async function openConnections(page: Page) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Connections…' }).click();
  await expect(page.getByRole('dialog', { name: 'Connections' })).toBeVisible();
}

/** Pairs an agent in Connections, as a person does; gives its token and address. */
export async function pairAgent(
  page: Page,
  name = 'Claude Code',
  mode: 'Look only' | 'Propose changes' | 'Change directly' = 'Propose changes',
) {
  const dialog = page.getByRole('dialog', { name: /Connections|Set up/ });
  if (!(await dialog.isVisible())) await openConnections(page);
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByLabel('It may').selectOption({ label: mode });
  await dialog.getByRole('button', { name: 'Add agent' }).click();
  await expect(dialog).toHaveAccessibleName(`Set up ${name}`);
  const setup = await dialog.getByTestId('setup-claude-code').innerText();
  const [, url, token] =
    /--transport http toollyst-photo (\S+) --header "Authorization: Bearer (\S+)"/.exec(
      setup,
    ) ?? [];
  if (!url || !token) throw new Error(`No setup in: ${setup}`);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
  return { url, token };
}
