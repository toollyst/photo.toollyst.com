import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  test as base,
  type ElectronApplication,
  _electron as electron,
  expect,
  type FileChooser,
  type Page,
} from '@playwright/test';

/* ---------- a test image, made in code (test-assets) ---------- */

import { keyShown, solidPhoto } from '@photo/test-assets';

export { keyShown, solidPhoto };

/* ---------- folders a test makes ---------- */

/** Folders made in the running test (a worker runs one test at a time). */
const made: string[] = [];

/**
 * A new empty folder in the system's temporary folder, for the running
 * test: removed after it when it passes, kept to look into when it fails.
 */
export function tempFolder(prefix: string): string {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  made.push(folder);
  return folder;
}

/* ---------- the app ---------- */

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

/**
 * Hidden, but on a screen nobody has (`xvfb-run`): a hidden window is drawn
 * about once a second there, and each click waits for two of its frames.
 */
const HIDDEN = process.env.XAUTHORITY?.includes('xvfb-run') ? '0' : '1';

export const test = base.extend<{
  /** A fresh data folder; launch the app on it (again, to restart). */
  dataFolder: string;
  /** Where agents connect in this test. */
  mcpPort: number;
  launch: Launch;
  /** The app, launched once on `dataFolder`: Home. */
  page: Page;
  consoleErrors: string[];
  /** Removes the test's folders (`tempFolder`) after the app has quit. */
  folders: undefined;
}>({
  // Set up first, so torn down last: after every app on the folders quit.
  folders: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
    async ({}, use, testInfo) => {
      made.length = 0;
      await use(undefined);
      const folders = made.splice(0);
      if (testInfo.status !== testInfo.expectedStatus) return;
      for (const folder of folders) {
        // Chromium may still be writing its cache as the app goes. `rm` lists
        // the folder again each time; `rmSync` only removes what it first saw.
        await rm(folder, {
          recursive: true,
          force: true,
          maxRetries: 10,
          retryDelay: 100,
        });
      }
    },
    { auto: true },
  ],
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  dataFolder: async ({}, use) => {
    await use(tempFolder('photo-desktop-'));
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
          // No window on a person's screen; PHOTO_DESKTOP_HIDDEN=0 to watch.
          PHOTO_DESKTOP_HIDDEN: process.env.PHOTO_DESKTOP_HIDDEN ?? HIDDEN,
          ...options.env,
        },
      });
      apps.push(app);
      const page = await app.firstWindow();
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      page.on('pageerror', (error) => consoleErrors.push(error.message));
      // Heard from the start: Playwright turns file pickers over to the test
      // only while one is listened for, and a click quicker than that opens
      // the system's own, which stays in front of every later click.
      page.on('filechooser', () => {});
      await page.waitForLoadState('load');
      return { app, page };
    });
    for (const app of apps) await quit(app);
  },
  page: async ({ launch }, use) => {
    const { page } = await launch();
    await use(page);
  },
});

export { expect };

/**
 * Quits the app, or ends it when quitting stalls: under heavy load, or when
 * macOS's preferences daemon is slow to answer what Chromium asks of a new
 * profile's folders as it shuts down (its windows, and what they kept, are
 * gone by then). Specs that open the app again use it too.
 */
export async function quit(app: ElectronApplication): Promise<void> {
  const closed = app.close().then(
    () => true,
    () => true,
  );
  const late = new Promise<boolean>((resolve) =>
    setTimeout(() => resolve(false), 10_000),
  );
  if (!(await Promise.race([closed, late]))) app.process().kill('SIGKILL');
}

/** The photo the editor shows: its name, in the middle of the top bar. */
export const photoName = (page: Page) =>
  page
    .getByRole('region', { name: 'Canvas' })
    .getByRole('heading', { level: 1 });

/**
 * New text in the middle of the photo, selected with nothing in hand: T,
 * Enter (a finger's T types at once), and out of it again. With a text
 * selected already, `another`: not that one typed in.
 */
export async function addText(page: Page, { another = false } = {}) {
  const field = page.locator('[data-typing-field]');
  if (another) await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await page.evaluate(() => new Promise(requestAnimationFrame));
  if (!(await field.count())) await page.keyboard.press('Enter');
  await expect(field).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
}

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
  const folder = tempFolder('photo-picked-');
  const paths = files.map(({ name, buffer }) => {
    const path = join(folder, name);
    writeFileSync(path, buffer);
    return path;
  });
  // A dialog still closing over Home takes the press, and Playwright scrolls
  // Home to get round it: its ways in have faded away by then.
  await expect(page.locator('[data-slot$="dialog-overlay"]')).toHaveCount(0);
  // Right after the window loads the button may not be wired yet: click again.
  let chooser: FileChooser | null = null;
  await expect(async () => {
    [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 2_000 }),
      // Given up with the wait: one that can't be made says why.
      page
        .getByRole('button', { name: /^Open a photo/ })
        .click({ timeout: 1_900 }),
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

/** A PDF of `pages` pages, each a red square on 150 × 100 points, as a drawing app writes it. */
export function drawingPdf(pages = 1) {
  const content = '1 0 0 rg 20 20 60 60 re f';
  // The catalog, the page tree, then a page and its drawing for each.
  const kids = Array.from({ length: pages }, (_, n) => `${3 + 2 * n} 0 R`);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`,
    ...Array.from({ length: pages }, (_, n) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 150 100] /Contents ${4 + 2 * n} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ]).flat(),
  ];
  let pdf = '%PDF-1.4\n';
  const at: number[] = [];
  for (const [index, body] of objects.entries()) {
    at.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of at)
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return pdf;
}

/**
 * pdf.js and its worker from node_modules, in place of jsDelivr. As in the
 * app, whose pages are not on the web, the worker can't be started from
 * the CDN's address: it is served only to a fetch.
 */
export async function standInPdfJs(app: ElectronApplication) {
  const pdfjs = dirname(require.resolve('pdfjs-dist/package.json'));
  const library = readFileSync(join(pdfjs, 'build/pdf.js'), 'utf8');
  const worker = readFileSync(join(pdfjs, 'build/pdf.worker.min.js'), 'utf8');
  await app
    .context()
    .route('https://cdn.jsdelivr.net/npm/pdfjs-dist@*/**', (route) => {
      const isWorker = route.request().url().includes('pdf.worker');
      if (isWorker && route.request().resourceType() !== 'fetch') {
        return route.abort();
      }
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: isWorker
          ? worker
          : `const module = { exports: {} };\nconst exports = module.exports;\n${library}\nexport default module.exports;`,
      });
    });
}
