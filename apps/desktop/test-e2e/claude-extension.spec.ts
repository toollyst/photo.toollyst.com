import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DIRNAME } from '@photo/claude-extension';

import {
  expect,
  openConnections,
  openPhotos,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Claude Desktop connects through its extension (.mcpb): Connections makes
 * the file and hands it to the system, and Claude Desktop runs the bridge in
 * it with `node`, over stdio. Here the test is Claude Desktop: the "open"
 * is recorded instead of done (PHOTO_DESKTOP_OPEN_LOG), and the test unpacks
 * the file and runs its server as Claude would.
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

test('Install in Claude Desktop hands over an extension that reaches the app', async ({
  launch,
  dataFolder,
}) => {
  const log = join(mkdtempSync(join(tmpdir(), 'photo-open-')), 'opened.txt');
  const { page } = await launch({ env: { PHOTO_DESKTOP_OPEN_LOG: log } });
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);

  await openConnections(page);
  const connections = page.getByRole('dialog', { name: 'Connections' });
  await connections.getByLabel('Name').fill('Claude Desktop');
  await connections.getByRole('button', { name: 'Add agent' }).click();
  const setup = page.getByRole('dialog', { name: 'Set up Claude Desktop' });
  await setup
    .getByRole('button', { name: 'Install in Claude Desktop' })
    .click();
  await expect(page.getByText('Opened in Claude Desktop')).toBeVisible();

  // The file was made in the app's data folder and handed to the system.
  const opened = readFileSync(log, 'utf8').trim().split('\n');
  expect(opened).toHaveLength(1);
  const file = opened[0] ?? '';
  expect(file.startsWith(dataFolder)).toBe(true);
  expect(file).toMatch(/Toollyst Photo\.mcpb$/);

  // The config to paste is still there, folded away.
  const manual = setup.getByTestId('setup-claude-desktop');
  await expect(manual).toBeHidden();
  await setup.getByRole('button', { name: 'Manual setup' }).click();
  await expect(manual).toContainText('mcp-remote');

  // Claude Desktop unpacks it and runs its server with node.
  const folder = mkdtempSync(join(tmpdir(), 'photo-mcpb-'));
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
    await expect(page.getByText('Claude Desktop connected')).toBeVisible();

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

  // Removing the agent removes its file, and the token in it stops working.
  await setup.getByRole('button', { name: 'Done' }).click();
  await openConnections(page);
  await page
    .getByTestId('paired-agent')
    .getByRole('button', { name: 'Remove Claude Desktop' })
    .click();
  await expect.poll(() => existsSync(file)).toBe(false);
});
