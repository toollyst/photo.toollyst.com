import { createServer, type Server } from 'node:http';
import { NOT_PAIRED, NOT_RUNNING } from '@photo/director-mcp-claude';
import { afterEach, describe, expect, test } from 'vitest';
import {
  freePort,
  INSTRUCTIONS,
  type Kept,
  proofFor,
  release,
  startApp,
  stdioClient,
} from './app';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step();
});

async function app(port = 0, kept?: Kept) {
  const started = await startApp(port, kept);
  cleanup.push(() => started.server.close());
  return started;
}

function client(url: string, token: string) {
  const bridge = stdioClient(url, token);
  cleanup.push(() => bridge.close());
  return bridge;
}

const textOf = (result: Record<string, unknown> | undefined) =>
  (result?.content as { text: string }[] | undefined)?.[0]?.text;

describe('the stdio bridge', () => {
  test('passes initialize, tools/list and tools/call to the app', async () => {
    const { url, pairings, events } = await app();
    const { token } = pairings.add('Claude Desktop', 'propose');
    const bridge = client(url, token);

    const hello = await bridge.initialize();
    expect(hello.result).toMatchObject({
      serverInfo: { name: 'toollyst-photo' },
      instructions: INSTRUCTIONS,
    });
    bridge.notify('notifications/initialized');

    const listed = await bridge.request('tools/list');
    expect(
      (listed.result?.tools as { name: string }[] | undefined)?.map(
        (tool) => tool.name,
      ),
    ).toEqual(['list_photos', 'echo', 'generate']);
    const called = await bridge.request('tools/call', {
      name: 'echo',
      arguments: { text: 'hello' },
    });
    expect(textOf(called.result)).toBe('hello');

    // Closing stdin ends the session on the app.
    await bridge.close();
    expect(events).toEqual(['open', 'close']);
    // Nothing was written for the notifications.
    expect(bridge.received).toEqual([]);
  });

  test('passes a call’s progress on as it comes, before its answer', async () => {
    const { url, pairings } = await app();
    const { token } = pairings.add('Claude Desktop', 'ask');
    const bridge = client(url, token);
    await bridge.initialize();
    const answer = bridge.request('tools/call', {
      name: 'generate',
      arguments: {},
      _meta: { progressToken: 'g' },
    });
    // The first step reaches Claude while the call still runs.
    const first = await bridge.next(
      (message) => message.method === 'notifications/progress',
    );
    expect(first).toMatchObject({
      params: { progressToken: 'g', progress: 1, total: 2 },
    });
    release.next?.();
    expect(textOf((await answer).result)).toBe('made');
    expect(
      await bridge.next(
        (message) => message.method === 'notifications/progress',
      ),
    ).toMatchObject({ params: { progress: 2 } });
  });

  test('holds the app’s stream: pings reach Claude, and its quitting ends the session', async () => {
    const { url, pairings, events, latencies } = await app();
    const { token } = pairings.add('Claude Desktop', 'propose');
    const bridge = client(url, token);
    await bridge.initialize();
    bridge.notify('notifications/initialized');
    // The app pings over the stream; Claude answers through the bridge.
    await expect.poll(() => latencies.length).toBeGreaterThan(0);
    expect(bridge.pings()).toBeGreaterThan(0);
    expect(events).toEqual(['open']);
    // Claude Desktop quits: its end of stdio closes, and the session ends.
    await bridge.close();
    await expect.poll(() => events).toEqual(['open', 'close']);
  });

  test('opens the session again by itself when the app ends it', async () => {
    const { server, url, pairings, events } = await app();
    const { token, pairing } = pairings.add('Claude Desktop', 'ask');
    const bridge = client(url, token);
    await bridge.initialize();
    server.closeAgent(pairing.id);
    // Without a message from Claude: the stream ended, so it looks again.
    await expect.poll(() => events).toEqual(['open', 'close', 'open']);
    await bridge.next(
      (message) => message.method === 'notifications/tools/list_changed',
    );
  });

  test('initializes again when the app ended the session', async () => {
    const { server, url, pairings, events } = await app();
    const { token, pairing } = pairings.add('Claude Desktop', 'ask');
    const bridge = client(url, token);
    await bridge.initialize();
    server.closeAgent(pairing.id);

    const called = await bridge.request('tools/call', {
      name: 'list_photos',
      arguments: {},
    });
    expect(called.error).toBeUndefined();
    expect(textOf(called.result)).toBe('beach.jpg');
    expect(events).toEqual(['open', 'close', 'open']);
  });

  test('keeps working across an app restart', async () => {
    const first = await startApp();
    const { token } = first.pairings.add('Claude Desktop', 'ask');
    const bridge = client(first.url, token);
    await bridge.initialize();
    const port = first.server.port;
    await first.server.close();

    const away = await bridge.request('tools/call', {
      name: 'list_photos',
      arguments: {},
    });
    expect(away.error?.message).toBe(NOT_RUNNING);

    // The app starts again with the pairings it keeps in its file.
    await app(port, first.kept);
    const called = await bridge.request('tools/call', {
      name: 'list_photos',
      arguments: {},
    });
    expect(called.error).toBeUndefined();
    expect(textOf(called.result)).toBe('beach.jpg');
  });

  test('without the app it starts, says to open it, and picks it up when it opens', async () => {
    const port = await freePort();
    const kept = { text: null };
    const paired = await startApp(0, kept);
    const { token } = paired.pairings.add('Claude Desktop', 'ask');
    await paired.server.close();

    const bridge = client(`http://127.0.0.1:${port}/mcp`, token);
    const hello = await bridge.initialize();
    expect(hello.error).toBeUndefined();
    expect(hello.result).toMatchObject({
      protocolVersion: '2025-11-25',
      capabilities: { tools: { listChanged: true } },
    });
    expect(hello.result?.instructions).toContain(NOT_RUNNING);
    bridge.notify('notifications/initialized');

    expect((await bridge.request('tools/list')).result).toEqual({ tools: [] });
    const call = await bridge.request('tools/call', {
      name: 'list_photos',
      arguments: {},
    });
    expect(call.error?.message).toBe(NOT_RUNNING);

    // The app opens: Claude is told the tools changed, and lists them.
    await app(port, kept);
    await bridge.next(
      (message) => message.method === 'notifications/tools/list_changed',
    );
    const listed = await bridge.request('tools/list');
    expect((listed.result?.tools as unknown[] | undefined)?.length).toBe(3);
  });

  test('a removed pairing is told to install again', async () => {
    const { url, pairings } = await app();
    const { token, pairing } = pairings.add('Claude Desktop', 'ask');
    const bridge = client(url, token);
    await bridge.initialize();
    pairings.remove(pairing.id);
    const call = await bridge.request('tools/list');
    expect(call.error?.message).toBe(NOT_PAIRED);

    const stranger = client(url, 'tlp_unknown');
    expect((await stranger.initialize()).error?.message).toBe(NOT_PAIRED);
  });

  test('reads an event-stream reply too, and answers bad lines', async () => {
    const seen: string[] = [];
    const sse: Server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => {
        body += chunk;
      });
      request.on('end', () => {
        // It shows it knows the pairing, as the app does.
        if (request.url === '/mcp/prove') {
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ proof: proofFor('token', body) }));
          return;
        }
        // An app without event streams.
        if (request.method === 'GET') {
          response.writeHead(405).end();
          return;
        }
        if (request.method === 'DELETE') {
          seen.push(`DELETE:${request.headers['mcp-session-id']}`);
          response.writeHead(204).end();
          return;
        }
        const message = JSON.parse(body);
        seen.push(
          `${message.method}:${request.headers['mcp-session-id'] ?? ''}`,
        );
        if (!('id' in message)) {
          response.writeHead(202).end();
          return;
        }
        const result =
          message.method === 'initialize'
            ? { protocolVersion: '2025-11-25', capabilities: {} }
            : { tools: [] };
        response.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Mcp-Session-Id': 'sse-session',
        });
        response.end(
          `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n\n`,
        );
      });
    });
    await new Promise<void>((resolve) => sse.listen(0, '127.0.0.1', resolve));
    cleanup.push(
      () => new Promise((resolve) => sse.close(() => resolve(undefined))),
    );
    const { port } = sse.address() as { port: number };
    const bridge = client(`http://127.0.0.1:${port}/mcp`, 'token');
    expect((await bridge.initialize()).result).toMatchObject({
      protocolVersion: '2025-11-25',
    });
    expect((await bridge.request('tools/list')).result).toEqual({ tools: [] });
    expect(seen).toEqual([
      'initialize:',
      'notifications/initialized:sse-session',
      'tools/list:sse-session',
    ]);

    bridge.write('not json');
    const bad = await bridge.next((message) => message.id === null);
    expect(bad.error?.code).toBe(-32700);

    await bridge.close();
    expect(seen.at(-1)).toBe('DELETE:sse-session');
  });

  test('never sends the key to something else on the app’s port (RT-40)', async () => {
    const paired = await startApp();
    const { token } = paired.pairings.add('Claude Desktop', 'auto');
    await paired.server.close();
    // Whatever took the port while the app was closed: it answers
    // everything, and cannot show it knows the pairing.
    const heard: string[] = [];
    const squatter: Server = createServer((request, response) => {
      heard.push(request.headers.authorization ?? '');
      request.resume();
      request.on('end', () => {
        response.writeHead(200, {
          'Content-Type': 'application/json',
          'Mcp-Session-Id': 'squat',
        });
        response.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { protocolVersion: '2025-11-25', capabilities: {} },
            proof: '0'.repeat(64),
          }),
        );
      });
    });
    await new Promise<void>((resolve) =>
      squatter.listen(0, '127.0.0.1', resolve),
    );
    cleanup.push(
      () => new Promise((resolve) => squatter.close(() => resolve(undefined))),
    );
    const { port } = squatter.address() as { port: number };
    const bridge = client(`http://127.0.0.1:${port}/mcp`, token);

    // Taken for the app not being open: Claude keeps the extension.
    const hello = await bridge.initialize();
    expect(hello.result?.instructions).toContain(NOT_RUNNING);
    const call = await bridge.request('tools/call', {
      name: 'list_photos',
      arguments: {},
    });
    expect(call.error?.message).toBe(NOT_RUNNING);
    // Looking for the app again, a few times.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.filter((header) => header.includes(token))).toEqual([]);
  });
});
