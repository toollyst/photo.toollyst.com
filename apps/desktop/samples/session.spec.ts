// Holds the desktop app open for an agent recording samples
// (docs/samples.md): the app on its own data folder, "Claude Code" paired in
// Make changes and let into one folder, then where to connect written to
// `session.json`. It waits until `stop` appears in the session folder.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import {
  answerDialogs,
  closeSettings,
  connectClaudeCode,
  test as e2e,
  expect,
  leaveConnect,
  openConnections,
} from '../test-e2e/fixtures';

const SESSION = resolve(process.env.SAMPLES_SESSION ?? join(__dirname, 'out'));

const test = e2e.extend({
  // A session is judged by its samples, not the console.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  consoleErrors: async ({}, use) => {
    await use([]);
  },
  // Apart from the end-to-end tests' and the bench's ports.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  mcpPort: async ({}, use) => {
    await use(18_950);
  },
});

// Electron's own Node mode (VS Code's shell sets it) would start no window.
delete process.env.ELECTRON_RUN_AS_NODE;

test('a recording session', async ({ launch }) => {
  test.setTimeout(4 * 60 * 60_000);
  const files = join(SESSION, 'files');
  mkdirSync(files, { recursive: true });
  const stop = join(SESSION, 'stop');
  rmSync(stop, { force: true });

  const { app, page } = await launch();
  // Not judged, but shown: what went wrong is part of the record.
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning')
      console.log(`[window ${message.type()}] ${message.text()}`);
  });
  await answerDialogs(app, { open: [files], save: null });
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  await leaveConnect(page);
  const sheet = await openConnections(app, page);
  await sheet.getByRole('button', { name: 'Add a folder…' }).click();
  await expect(
    sheet.getByRole('button', {
      name: `Stop letting Claude Code use ${files}`,
    }),
  ).toBeVisible();
  await closeSettings(page);

  writeFileSync(
    join(SESSION, 'session.json'),
    `${JSON.stringify({ url, token, files }, null, 2)}\n`,
  );
  while (!existsSync(stop)) await page.waitForTimeout(1000);
  rmSync(stop, { force: true });
});
