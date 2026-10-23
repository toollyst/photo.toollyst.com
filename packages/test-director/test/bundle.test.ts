import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildClaudeExtension,
  DIRNAME,
  ENV,
  EXTENSION_FILE_NAME,
  MANIFEST_VERSION,
} from '@photo/director-mcp-claude';
import { build } from 'esbuild';
import { afterEach, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { startApp } from './app';

const require = createRequire(import.meta.url);

/**
 * manifest_version 0.3, strict, as modelcontextprotocol/mcpb defines it
 * (src/schemas/0.3.ts): every key we write must be one it knows.
 */
const ServerConfig = z.strictObject({
  command: z.string(),
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
});
const Manifest = z.strictObject({
  manifest_version: z.literal('0.3'),
  name: z.string(),
  display_name: z.string().optional(),
  version: z.string().regex(/^\d+\.\d+\.\d+/),
  description: z.string(),
  long_description: z.string().optional(),
  author: z.strictObject({
    name: z.string(),
    email: z.email().optional(),
    url: z.url().optional(),
  }),
  homepage: z.url().optional(),
  server: z.strictObject({
    type: z.enum(['python', 'node', 'binary']),
    entry_point: z.string(),
    mcp_config: ServerConfig,
  }),
  tools_generated: z.boolean().optional(),
  keywords: z.array(z.string()).optional(),
  compatibility: z
    .strictObject({
      claude_desktop: z.string().optional(),
      platforms: z.array(z.enum(['darwin', 'win32', 'linux'])).optional(),
      runtimes: z
        .strictObject({
          python: z.string().optional(),
          node: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

/** The bridge bundled as the desktop app's build does. */
async function bundledServer() {
  const result = await build({
    entryPoints: [require.resolve('@photo/director-mcp-claude/server')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    write: false,
    logLevel: 'silent',
  });
  return result.outputFiles[0]?.text ?? '';
}

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step();
});

/** Unzips with the system's unzip: the file must be a plain zip. */
function unzip(file: string) {
  const folder = mkdtempSync(join(tmpdir(), 'photo-mcpb-'));
  execFileSync('unzip', ['-q', file, '-d', folder]);
  return folder;
}

function speak(child: ChildProcess) {
  let buffer = '';
  const lines: Record<string, unknown>[] = [];
  const waiters: (() => void)[] = [];
  child.stdout?.on('data', (chunk) => {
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
  return async (method: string, params: Record<string, unknown> = {}) => {
    const id = nextId++;
    child.stdin?.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`,
    );
    for (;;) {
      const found = lines.find((line) => line.id === id);
      if (found) return found as { result?: Record<string, unknown> };
      await new Promise<void>((resolve) => waiters.push(resolve));
    }
  };
}

describe('the .mcpb file', () => {
  // It bundles the bridge, unzips it and starts it with Node: a few
  // seconds alone, and past vitest's 5 s when the machine is loaded.
  test('is a zip of a valid manifest and the bridge, which Claude can run', async () => {
    const app = await startApp();
    cleanup.push(() => app.server.close());
    const { token } = app.pairings.add('Claude Desktop', 'ask');

    const bytes = buildClaudeExtension({
      url: app.url,
      token,
      version: '0.1.0',
      server: await bundledServer(),
    });
    const folder = mkdtempSync(join(tmpdir(), 'photo-mcpb-'));
    const file = join(folder, EXTENSION_FILE_NAME);
    writeFileSync(file, bytes);
    const listing = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' });
    expect(listing.trim().split('\n')).toEqual([
      'manifest.json',
      'server/index.js',
    ]);
    const unpacked = unzip(file);
    const manifest = Manifest.parse(
      JSON.parse(readFileSync(join(unpacked, 'manifest.json'), 'utf8')),
    );
    expect(manifest.manifest_version).toBe(MANIFEST_VERSION);
    expect(manifest.server).toEqual({
      type: 'node',
      entry_point: 'server/index.js',
      mcp_config: {
        command: 'node',
        args: [`${DIRNAME}/server/index.js`],
        env: { [ENV.url]: app.url, [ENV.token]: token },
      },
    });

    // As Claude Desktop runs it: ${__dirname} is where it was unpacked.
    const config = manifest.server.mcp_config;
    const child = spawn(
      process.execPath,
      (config.args ?? []).map((arg) => arg.replace(DIRNAME, unpacked)),
      { env: { PATH: process.env.PATH, ...config.env } },
    );
    cleanup.push(() => child.kill());
    const request = speak(child);
    const hello = await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'claude-ai', version: '1' },
    });
    expect(hello.result).toMatchObject({
      serverInfo: { name: 'toollyst-photo' },
    });
    child.stdin?.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
    const listed = await request('tools/list');
    expect(
      (listed.result?.tools as { name: string }[] | undefined)?.map(
        (tool) => tool.name,
      ),
    ).toContain('list_photos');
    const called = await request('tools/call', {
      name: 'list_photos',
      arguments: {},
    });
    expect(called.result?.content).toEqual([
      { type: 'text', text: 'beach.jpg' },
    ]);

    // Closing stdin ends the bridge and its session.
    const exited = new Promise((resolve) => child.on('exit', resolve));
    child.stdin?.end();
    expect(await exited).toBe(0);
    expect(app.events).toEqual(['open', 'close']);
  }, 30_000);

  test('is the same file for the same pairing', () => {
    const options = {
      url: 'http://127.0.0.1:17468/mcp',
      token: 'tlp_x',
      version: '1.2.3',
      server: 'void 0;',
    };
    expect(buildClaudeExtension(options)).toEqual(
      buildClaudeExtension(options),
    );
  });
});
