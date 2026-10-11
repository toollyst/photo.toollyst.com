import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  test as base,
  type ElectronApplication,
  _electron as electron,
  expect,
  type FileChooser,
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

/** Home's samples (the assets CDN's list): none here, so no test reaches the CDN. */
const SAMPLES_URL =
  'https://cdn.jsdelivr.net/gh/toollyst/assets@*/photo/samples/samples.json';

type Launch = (options?: {
  dataFolder?: string;
  /** Files given on the command line, as the system opens the app with them. */
  files?: string[];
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
  /** The app, launched once on `dataFolder`: Home. */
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
      await app
        .context()
        .route(SAMPLES_URL, (route) =>
          route.fulfill({ json: { samples: [] } }),
        );
      const page = await app.firstWindow();
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      page.on('pageerror', (error) => consoleErrors.push(error.message));
      await page.waitForLoadState('load');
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

/** The photo the editor shows: its name, in the middle of the top bar. */
export const photoName = (page: Page) =>
  page
    .getByRole('region', { name: 'Canvas' })
    .getByRole('heading', { level: 1 });

/** The editor's layer stack, the photo (Background) at its bottom. */
export const layerRows = (page: Page) =>
  page.getByRole('navigation', { name: 'Layers' }).getByRole('listitem');

type Dialogs = { asked: string[]; open: string[] | null; save: string | null };

/**
 * Makes the system's open and save dialogs answer as given (null: the
 * person cancels), and records the title of each one shown.
 */
export async function answerDialogs(
  app: ElectronApplication,
  answers: Omit<Dialogs, 'asked'>,
) {
  await app.evaluate(({ dialog }, given) => {
    const state = { asked: [] as string[], ...given };
    (globalThis as { dialogs?: typeof state }).dialogs = state;
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      const options = args.at(-1) as { title?: string };
      state.asked.push(`open: ${options.title}`);
      return state.open
        ? { canceled: false, filePaths: state.open }
        : { canceled: true, filePaths: [] };
    }) as typeof dialog.showOpenDialog;
    dialog.showSaveDialog = (async (...args: unknown[]) => {
      const options = args.at(-1) as { title?: string };
      state.asked.push(`save: ${options.title}`);
      return state.save
        ? { canceled: false, filePath: state.save }
        : { canceled: true, filePath: '' };
    }) as typeof dialog.showSaveDialog;
  }, answers);
  return {
    asked: () =>
      app.evaluate(
        () => (globalThis as { dialogs?: Dialogs }).dialogs?.asked ?? [],
      ),
  };
}

/**
 * Opens photos with Home's "Open a photo", as files on the disk (the app
 * keeps where each one is); the last one shows in the editor.
 */
export async function openPhotos(
  page: Page,
  files: ReturnType<typeof solidPhoto>[],
) {
  const folder = mkdtempSync(join(tmpdir(), 'photo-picked-'));
  const paths = files.map(({ name, buffer }) => {
    const path = join(folder, name);
    writeFileSync(path, buffer);
    return path;
  });
  // Right after the window loads the button may not be wired yet: click again.
  let chooser: FileChooser | null = null;
  await expect(async () => {
    [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 2_000 }),
      page.getByRole('button', { name: /^Open a photo/ }).click(),
    ]);
  }).toPass({ timeout: 20_000 });
  if (!chooser) throw new Error('The file picker never opened.');
  await (chooser as FileChooser).setFiles(paths);
  await expect(photoName(page)).toHaveText(files.at(-1)?.name ?? '');
}

/** Clicks an item of the app's menu, as the person does. */
export async function clickMenu(
  app: ElectronApplication,
  menu: string,
  item: string,
) {
  await app.evaluate(
    ({ Menu }, { menu, item }) => {
      const found = Menu.getApplicationMenu()
        ?.items.find((candidate) => candidate.label === menu)
        ?.submenu?.items.find((candidate) => candidate.label === item);
      if (!found) throw new Error(`No ${menu} › ${item} in the menu.`);
      found.click();
    },
    { menu, item },
  );
}

/** What the AI may do, as Start with AI and Connections name it. */
export type AiMode = 'Look only' | 'Suggest changes' | 'Make changes';

/** Opens Start with AI: Home's button, or the dock's orb in the editor. */
export async function startWithAi(page: Page) {
  const home = page.getByRole('button', { name: 'Start with AI' });
  if (await home.isVisible()) await home.click();
  else {
    await page.getByRole('button', { name: /^AI · / }).click();
    await page.getByRole('button', { name: 'Connect an AI' }).click();
  }
  await expect(
    page.getByRole('dialog', { name: 'Start with AI' }),
  ).toBeVisible();
}

/**
 * Connects Claude Code with Start with AI, as a person does: 03 Choose,
 * 05 what it may do, Connect, then 06 the line to paste. Gives its token
 * and address, and leaves the waiting screen open.
 */
export async function connectClaudeCode(
  page: Page,
  mode: AiMode = 'Suggest changes',
) {
  await startWithAi(page);
  await page
    .getByRole('dialog', { name: 'Start with AI' })
    .getByRole('button', { name: /^Claude Code/ })
    .click();
  const modes = page.getByRole('dialog', {
    name: 'When Claude edits your photo',
  });
  await modes.getByText(mode, { exact: true }).click();
  await expect(
    modes.getByRole('radio', { name: new RegExp(`^${mode}`) }),
  ).toBeChecked();
  await modes.getByRole('button', { name: 'Connect Claude Code' }).click();
  const waiting = page.getByRole('dialog', {
    name: 'Run this in a terminal, then say hello to Claude.',
  });
  await expect(waiting).toBeVisible();
  const command = await waiting.getByText(/^claude mcp add/).innerText();
  const [, url, token] =
    /--transport http toollyst-photo (\S+) --header "Authorization: Bearer (\S+)"/.exec(
      command,
    ) ?? [];
  if (!url || !token) throw new Error(`No setup in: ${command}`);
  return { url, token, command, waiting };
}

/** Leaves Start with AI's waiting screen, back where it was opened. */
export async function leaveConnect(page: Page) {
  await page
    .getByRole('button', { name: /^Back to (Home|the photo)$/ })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/**
 * Connections for an AI, from the app's menu (Agents › Connections…):
 * Settings at its AI section, showing `name`. Gives the section.
 */
export async function openConnections(
  app: ElectronApplication,
  page: Page,
  name = 'Claude Code',
) {
  await clickMenu(app, 'Agents', 'Connections…');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByRole('tab', { name: /^AI/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const section = settings.getByRole('tabpanel', { name: /^AI/ });
  // With several AIs, each has Show; the one shown has it turned off.
  const show = section.getByRole('button', { name: `Show ${name}` });
  if ((await show.count()) && (await show.isEnabled())) await show.click();
  await expect(section.getByText(name, { exact: true })).toBeVisible();
  return section;
}

/** Closes Settings with its Close button. */
export async function closeSettings(page: Page) {
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
}
