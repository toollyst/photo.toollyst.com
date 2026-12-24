import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { DIRNAME } from '@photo/director-mcp-claude';

import {
  closeSettings,
  connectClaudeCode,
  expect,
  leaveConnect,
  openConnections,
  openPhotos,
  solidPhoto,
  startWithAi,
  tempFolder,
  test,
} from './fixtures';

/*
 * Claude Desktop connects through its extension (.mcpb): Start with AI
 * finds Claude Desktop on this Mac, makes the file at Connect and hands it
 * to the system, and Claude Desktop asks to install it and runs the bridge
 * in it with `node`, over stdio. Here the test is Claude Desktop: where it
 * is installed is a folder the test names (PHOTO_DESKTOP_CLAUDE_APP), the
 * "open" is recorded instead of done (PHOTO_DESKTOP_OPEN_LOG), and the test
 * unpacks the file and runs its server as Claude would.
 */

const RED: [number, number, number] = [200, 40, 40];

type Reply = {
  id?: number;
  result?: Record<string, unknown>;
  error?: { message: string };
};

/** Speaks MCP over a child's stdio, one JSON message per line. */
function stdio(child: ChildProcess) {
  let buffer = '';
  const lines: Reply[] = [];
  const waiters: (() => void)[] = [];
  child.stdout?.setEncoding('utf8');
  child.stdout?.on('data', (chunk: string) => {
    buffer += chunk;
    for (;;) {
      const end = buffer.indexOf('\n');
      if (end < 0) break;
      lines.push(JSON.parse(buffer.slice(0, end)));
      buffer = buffer.slice(end + 1);
      for (const wake of waiters.splice(0)) wake();
    }
  });
  let nextId = 1;
  const send = (message: Record<string, unknown>) =>
    child.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  return {
    notify: (method: string) => send({ method }),
    async request(method: string, params: Record<string, unknown> = {}) {
      const id = nextId++;
      send({ id, method, params });
      for (;;) {
        const found = lines.find((line) => line.id === id);
        if (found) return found;
        await new Promise<void>((resolve) => waiters.push(resolve));
      }
    },
  };
}

test('Start with AI hands Claude Desktop an extension that reaches the app', async ({
  launch,
  dataFolder,
}) => {
  const log = join(tempFolder('photo-open-'), 'opened.txt');
  const claudeApp = join(tempFolder('apps-'), 'Claude.app');
  mkdirSync(claudeApp);
  const { app, page } = await launch({
    env: {
      PHOTO_DESKTOP_OPEN_LOG: log,
      PHOTO_DESKTOP_CLAUDE_APP: claudeApp,
    },
  });
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  const orb = page.getByRole('button', { name: /^AI · / });

  // 03 Choose, 04 found on this Mac, 05 what it may do, Connect.
  await startWithAi(page);
  await page
    .getByRole('dialog', { name: 'Start with AI' })
    .getByRole('button', { name: /^Claude Desktop/ })
    .click();
  const modes = page.getByRole('dialog', {
    name: 'When Claude edits your photo',
  });
  await expect(
    modes.getByRole('radio', { name: /^Suggest changes/ }),
  ).toBeChecked();
  await modes.getByRole('button', { name: 'Connect Claude Desktop' }).click();
  // 06: Claude Desktop asks to install it; the app waits for its hello.
  const waiting = page.getByRole('dialog', {
    name: 'Click Install in Claude Desktop, then say hello to Claude.',
  });
  await expect(waiting).toBeVisible();
  await expect(waiting.getByText('Sent to Claude Desktop')).toBeVisible();

  // The file was made in the app's data folder and handed to the system.
  const opened = () => readFileSync(log, 'utf8').trim().split('\n');
  expect(opened()).toHaveLength(1);
  const file = opened()[0] ?? '';
  expect(file.startsWith(dataFolder)).toBe(true);
  expect(file).toMatch(/Toollyst Photo\.mcpb$/);

  // Claude Desktop unpacks it and runs its server with node.
  const folder = tempFolder('photo-mcpb-');
  execFileSync('unzip', ['-q', file, '-d', folder]);
  const manifest = JSON.parse(
    readFileSync(join(folder, 'manifest.json'), 'utf8'),
  );
  expect(manifest).toMatchObject({
    manifest_version: '0.3',
    name: 'toollyst-photo',
    display_name: 'Toollyst Photo',
    server: { type: 'node', entry_point: 'server/index.js' },
  });
  const config = manifest.server.mcp_config as {
    command: string;
    args: string[];
    env: Record<string, string>;
  };
  expect(config.command).toBe('node');
  const child = spawn(
    process.execPath,
    config.args.map((arg) => arg.replace(DIRNAME, folder)),
    { env: { PATH: process.env.PATH ?? '', ...config.env } },
  );
  const exited = new Promise((resolve) => child.on('exit', resolve));
  try {
    const claude = stdio(child);
    const hello = await claude.request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'claude-ai', version: '1' },
    });
    expect(hello.result).toMatchObject({
      serverInfo: { name: 'toollyst-photo' },
    });
    expect(hello.result?.instructions).toContain('list_photos');
    claude.notify('notifications/initialized');
    // Its hello over the open photo: the waiting screen steps aside.
    await expect(waiting).toBeHidden();
    await expect(
      page.getByText('Connected. I can see red.png. What should we make?'),
    ).toBeVisible();
    await expect(orb).toHaveAccessibleName('AI · connected');

    const listed = await claude.request('tools/list');
    const names = (listed.result?.tools as { name: string }[] | undefined)?.map(
      (tool) => tool.name,
    );
    expect(names).toEqual(
      expect.arrayContaining(['list_photos', 'run', 'help']),
    );
    const photos = await claude.request('tools/call', {
      name: 'list_photos',
      arguments: {},
    });
    expect(photos.error).toBeUndefined();
    expect(JSON.stringify(photos.result?.structuredContent)).toContain(
      'red.png',
    );
  } finally {
    child.stdin?.end();
  }
  expect(await exited).toBe(0);

  // Claude Desktop quit (16): the photo is safe, and it opens from here.
  const closed = page
    .getByRole('status')
    .filter({ hasText: 'Claude Desktop closed.' });
  await expect(closed).toContainText('Your photo and edits are safe here.');
  await expect(orb).toHaveAccessibleName('AI · its app is closed');
  // In the middle of the stage, over the photo's bottom edge, off the column
  // and the dock (docs/build/items/S-01.md, 지킬 것 6).
  const [notice, beside, dock] = await Promise.all([
    closed.boundingBox(),
    page.locator('aside[data-column]').boundingBox(),
    page.getByRole('toolbar', { name: 'Tools', exact: true }).boundingBox(),
  ]);
  if (!notice || !beside || !dock) throw new Error('not laid out');
  expect(notice.height).toBe(48);
  expect(beside.y + beside.height - (notice.y + notice.height)).toBe(82);
  expect(notice.x + notice.width / 2).toBeCloseTo(beside.x / 2, 0);
  expect(notice.y + notice.height).toBeLessThanOrEqual(dock.y);
  await closed.getByRole('button', { name: 'Open Claude Desktop' }).click();
  await expect.poll(opened).toEqual([file, claudeApp]);

  // Connections says so; another AI starts with AI again, which knows
  // Claude Desktop was added and opens it instead.
  let sheet = await openConnections(app, page, 'Claude Desktop');
  await expect(sheet).toContainText('Claude Desktop is closed');
  await sheet.getByRole('button', { name: 'Connect another AI…' }).click();
  await page
    .getByRole('dialog', { name: 'Start with AI' })
    .getByRole('button', { name: /^Claude Desktop.*Added already/ })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(opened).toEqual([file, claudeApp, claudeApp]);

  // Removing it removes its file, and the token in it stops working.
  sheet = await openConnections(app, page, 'Claude Desktop');
  await sheet.getByRole('button', { name: 'Remove Claude Desktop' }).click();
  await page
    .getByRole('alertdialog', { name: 'Remove Claude Desktop?' })
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect.poll(() => existsSync(file)).toBe(false);
  await expect(sheet).toContainText('No AI is connected.');
  await closeSettings(page);
  await expect(orb).toHaveAccessibleName('AI · not connected');
});

test('the extension, with the token in it, leaves the disk once Install had its time (RT-62)', async ({
  launch,
}) => {
  const log = join(tempFolder('photo-open-'), 'opened.txt');
  const claudeApp = join(tempFolder('apps-'), 'Claude.app');
  mkdirSync(claudeApp);
  const { app, page } = await launch({
    env: {
      PHOTO_DESKTOP_OPEN_LOG: log,
      PHOTO_DESKTOP_CLAUDE_APP: claudeApp,
      PHOTO_DESKTOP_EXTENSION_KEPT_MS: '1500',
    },
  });
  await startWithAi(page);
  await page
    .getByRole('dialog', { name: 'Start with AI' })
    .getByRole('button', { name: /^Claude Desktop/ })
    .click();
  await page
    .getByRole('dialog', { name: 'When Claude edits your photo' })
    .getByRole('button', { name: 'Connect Claude Desktop' })
    .click();
  await expect(page.getByText('Sent to Claude Desktop')).toBeVisible();
  const file = readFileSync(log, 'utf8').trim().split('\n')[0] ?? '';
  expect(file).toMatch(/\.mcpb$/);
  // Its time ran out: gone, and Claude Desktop is still the agent's app.
  await expect.poll(() => existsSync(file), { timeout: 15_000 }).toBe(false);
  await leaveConnect(page);
  const sheet = await openConnections(app, page, 'Claude Desktop');
  await expect(sheet).toContainText('Claude Desktop');
});

test('a damaged pairings file is kept aside, never saved over (RT-62)', async ({
  launch,
  dataFolder,
}) => {
  mkdirSync(dataFolder, { recursive: true });
  writeFileSync(join(dataFolder, 'agents.json'), '[{"half a');
  const { page } = await launch();
  // Pairing an agent writes the file again; the damaged one stays beside it.
  await connectClaudeCode(page);
  await expect
    .poll(() => readFileSync(join(dataFolder, 'agents.json'), 'utf8'))
    .toContain('Claude Code');
  const aside = readdirSync(dataFolder).filter((name) =>
    /^agents\.damaged-\d+\.json$/.test(name),
  );
  expect(aside).toHaveLength(1);
  expect(readFileSync(join(dataFolder, aside[0] ?? ''), 'utf8')).toBe(
    '[{"half a',
  );
});
