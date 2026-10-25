import { createHash, createHmac, randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';

import {
  AuthError,
  DirectorServer,
  PROTOCOL_VERSION,
  scopesFor,
  textResult,
  tool,
} from '@photo/director-mcp';
import { afterEach, describe, expect, test } from 'vitest';
import { z } from 'zod';

import { createPairings, type PairingStorage } from '../src/pairings';
import {
  type McpHttpServer,
  sessionNotices,
  startMcpHttpServer,
} from '../src/server';
import { connectHttp, post } from '../testing';

function memoryStorage(): PairingStorage & {
  text: string | null;
  aside: string[];
} {
  return {
    text: null,
    aside: [],
    read() {
      return this.text;
    },
    write(text) {
      this.text = text;
    },
    setAside() {
      if (this.text !== null) this.aside.push(this.text);
    },
  };
}

const echo = tool({
  name: 'echo',
  title: 'Echo',
  description: 'Says the text back.',
  scope: 'read',
  readOnly: true,
  input: z.object({ text: z.string().describe('What to say.') }),
  run: async ({ text }) => textResult(text),
});

const change = tool({
  name: 'change',
  title: 'Change',
  description: 'Changes something.',
  scope: 'write',
  readOnly: false,
  input: z.object({}),
  run: async () => textResult('changed'),
});

const slow = tool({
  name: 'slow',
  title: 'Slow',
  description: 'Waits until canceled.',
  scope: 'read',
  readOnly: true,
  input: z.object({}),
  run: (_, context) =>
    new Promise((_, reject) =>
      context.signal.addEventListener('abort', () =>
        reject(context.signal.reason),
      ),
    ),
});

const late = tool({
  name: 'late',
  title: 'Late',
  description: 'Answers after 300 ms, asking for no progress.',
  scope: 'read',
  readOnly: true,
  input: z.object({}),
  run: () =>
    new Promise((done) => setTimeout(() => done(textResult('late')), 300)),
});

const steps = tool({
  name: 'steps',
  title: 'Steps',
  description: 'Reports two steps.',
  scope: 'read',
  readOnly: true,
  input: z.object({}),
  run: async (_, context) => {
    context.progress(1, 2, 'Generating');
    context.progress(2, 2, 'Generating');
    return textResult('done');
  },
});

let running: McpHttpServer | null = null;
afterEach(async () => {
  await running?.close();
  running = null;
});

/** The app's arrangement: pairings in main, the Director behind `connect`. */
async function start(streamAfter?: number) {
  const pairings = createPairings(memoryStorage());
  const canceled: unknown[] = [];
  const hungUp: string[] = [];
  const events: string[] = [];
  const director = new DirectorServer({
    name: 'toollyst-photo',
    version: '1.0.0',
    providers: [{ name: 'test', tools: [echo, change, slow, late, steps] }],
    async authenticate(credential) {
      const pairing = pairings.get(String(credential));
      if (!pairing) throw new AuthError();
      return {
        principal: { userId: 'local' },
        client: { id: pairing.id, kind: 'external', name: pairing.name },
        scopes: scopesFor(pairing.mode),
      };
    },
    onCall: (record) => {
      if (record.outcome === 'canceled') canceled.push(record.tool);
    },
    onHungUp: (call) => hungUp.push(`${call.tool}:${call.outcome}`),
  });
  const latencies: number[] = [];
  running = await startMcpHttpServer({
    port: 0,
    authorize: (token) => pairings.authorize(token),
    prove: (key, nonce) => pairings.prove(key, nonce),
    async connect(agent) {
      const notices = sessionNotices();
      const connection = await director.connect(agent, notices.notify);
      return {
        handle: (message, notify) =>
          notices.during(notify, () => connection.handle(message)),
        close: (how) => connection.close(how),
        hangUp: (id) => connection.hangUp(id),
      };
    },
    onSession: ({ type, agent }) =>
      events.push(`${type}:${pairings.get(agent)?.name}`),
    onLatency: ({ ms }) => latencies.push(ms),
    ...(streamAfter ? { streamAfter } : {}),
  });
  return { server: running, pairings, canceled, hungUp, events, latencies };
}

const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  },
};

describe('the localhost endpoint', () => {
  test('a paired agent initializes, lists and calls tools in a session', async () => {
    const { server, pairings, events } = await start();
    const { token } = pairings.add('Claude Code', 'propose');
    const client = await connectHttp(server.url, token);
    expect(client.session).toMatch(/^[0-9a-f-]{36}$/);
    expect((await client.listTools()).map((info) => info.name)).toEqual([
      'echo',
      'change',
      'slow',
      'late',
      'steps',
    ]);
    const result = await client.callTool('echo', { text: 'hello' });
    expect(result.content).toEqual([{ type: 'text', text: 'hello' }]);
    // Propose has no write scope: the Director refuses, over HTTP as in the page.
    const refused = await client.callTool('change');
    expect(refused.isError).toBe(true);
    expect(await client.close()).toBe(204);
    expect(events).toEqual(['open:Claude Code', 'close:Claude Code']);
  });

  test('without a good token nothing answers but 401', async () => {
    const { server, pairings } = await start();
    pairings.add('Claude Code', 'auto');
    const none = await post(server.url, initialize);
    expect(none.status).toBe(401);
    expect(none.headers.get('www-authenticate')).toMatch(/^Bearer/);
    expect(none.body?.error?.message).toContain('Connections');
    const wrong = await post(server.url, initialize, {
      Authorization: 'Bearer tlp_not-a-token',
    });
    expect(wrong.status).toBe(401);
  });

  test('removing a pairing ends its sessions, and its token stops working', async () => {
    const { server, pairings } = await start();
    const { pairing, token } = pairings.add('Claude Desktop', 'ask');
    const client = await connectHttp(server.url, token);
    pairings.remove(pairing.id);
    server.closeAgent(pairing.id);
    await expect(client.listTools()).rejects.toThrow(/^tools\/list: 401/);
    await expect(connectHttp(server.url, token)).rejects.toThrow(
      /^initialize: 401/,
    );
  });

  test('a session is its own agent’s, and an ended one is 404', async () => {
    const { server, pairings } = await start();
    const first = pairings.add('One', 'ask');
    const second = pairings.add('Two', 'ask');
    const client = await connectHttp(server.url, first.token);
    const list = { jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} };
    const borrowed = await post(server.url, list, {
      Authorization: `Bearer ${second.token}`,
      'Mcp-Session-Id': client.session,
    });
    expect(borrowed.status).toBe(403);
    const missing = await post(server.url, list, {
      Authorization: `Bearer ${first.token}`,
    });
    expect(missing.status).toBe(400);
    await client.close();
    const ended = await post(server.url, list, {
      Authorization: `Bearer ${first.token}`,
      'Mcp-Session-Id': client.session,
    });
    expect(ended.status).toBe(404);
  });

  test('web pages and other host names are turned away', async () => {
    const { server, pairings } = await start();
    const { token } = pairings.add('Claude Code', 'ask');
    const auth = { Authorization: `Bearer ${token}` };
    const page = await post(server.url, initialize, {
      ...auth,
      Origin: 'https://example.com',
    });
    expect(page.status).toBe(403);
    const local = await post(server.url, initialize, {
      ...auth,
      Origin: 'http://localhost:3000',
    });
    expect(local.status).toBe(200);
    // DNS rebinding: a name that points here is still not this server's name.
    const status = await new Promise<number>((resolve, reject) => {
      const outgoing = httpRequest(
        server.url,
        {
          method: 'POST',
          headers: {
            ...auth,
            Host: `evil.example:${server.port}`,
            'Content-Type': 'application/json',
          },
        },
        (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        },
      );
      outgoing.on('error', reject);
      outgoing.end(JSON.stringify(initialize));
    });
    expect(status).toBe(403);
  });

  test('what is not one JSON-RPC message, or not POST, is refused', async () => {
    const { server, pairings } = await start();
    const { token } = pairings.add('Claude Code', 'ask');
    const auth = { Authorization: `Bearer ${token}` };
    const batch = await fetch(server.url, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify([initialize]),
    });
    expect(batch.status).toBe(400);
    const broken = await fetch(server.url, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: '{',
    });
    expect(broken.status).toBe(400);
    expect(
      ((await broken.json()) as { error: { code: number } }).error.code,
    ).toBe(-32700);
    const stream = await fetch(server.url, { headers: auth });
    expect(stream.status).toBe(400);
    const put = await fetch(server.url, { method: 'PUT', headers: auth });
    expect(put.status).toBe(405);
    expect(put.headers.get('allow')).toBe('GET, POST, DELETE');
    const elsewhere = await fetch(server.url.replace('/mcp', '/other'), {
      method: 'POST',
      headers: auth,
      body: JSON.stringify(initialize),
    });
    expect(elsewhere.status).toBe(404);
    const client = await connectHttp(server.url, token);
    const old = await post(
      server.url,
      { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} },
      {
        ...auth,
        'Mcp-Session-Id': client.session,
        'MCP-Protocol-Version': '2024-01-01',
      },
    );
    expect(old.status).toBe(400);
  });

  test('a session’s stream is pinged, and the answer is how far its app is', async () => {
    const { server, pairings, latencies } = await start();
    const { token } = pairings.add('Claude Desktop', 'ask');
    const client = await connectHttp(server.url, token);
    const headers = {
      Authorization: `Bearer ${token}`,
      'Mcp-Session-Id': client.session,
      Accept: 'text/event-stream',
    };
    const stop = new AbortController();
    const stream = await fetch(server.url, { headers, signal: stop.signal });
    expect(stream.status).toBe(200);
    expect(stream.headers.get('content-type')).toBe('text/event-stream');
    // Only one stream a session.
    const again = await fetch(server.url, { headers });
    expect(again.status).toBe(409);
    const reader = (stream.body as ReadableStream<Uint8Array>).getReader();
    let text = '';
    while (!text.includes('"ping"')) {
      const { value } = await reader.read();
      text += new TextDecoder().decode(value);
    }
    const ping = JSON.parse(
      (/data: (.+)/.exec(text) as RegExpExecArray)[1] as string,
    );
    expect(ping).toMatchObject({ jsonrpc: '2.0', method: 'ping' });
    const answer = await post(
      server.url,
      { jsonrpc: '2.0', id: ping.id, result: {} },
      { Authorization: `Bearer ${token}`, 'Mcp-Session-Id': client.session },
    );
    expect(answer.status).toBe(202);
    expect(latencies).toHaveLength(1);
    expect(latencies[0]).toBeGreaterThanOrEqual(0);
    stop.abort();
  });

  test('when the stream drops, its app is gone and the session ends', async () => {
    const { server, pairings, events } = await start();
    const { token } = pairings.add('Claude Desktop', 'ask');
    const client = await connectHttp(server.url, token);
    const stop = new AbortController();
    await fetch(server.url, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Mcp-Session-Id': client.session,
      },
      signal: stop.signal,
    });
    expect(events).toEqual(['open:Claude Desktop']);
    stop.abort();
    await expect
      .poll(() => events)
      .toEqual(['open:Claude Desktop', 'close:Claude Desktop']);
    // The session is gone: the agent initializes again.
    const after = await post(
      server.url,
      { jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} },
      { Authorization: `Bearer ${token}`, 'Mcp-Session-Id': client.session },
    );
    expect(after.status).toBe(404);
  });

  test('a call that asks for progress gets it as it comes, then its answer, as a stream', async () => {
    const { server, pairings } = await start();
    const { token } = pairings.add('Claude Code', 'ask');
    const client = await connectHttp(server.url, token);
    const progress: unknown[] = [];
    const result = await client.callTool(
      'steps',
      {},
      { onProgress: (each) => progress.push(each) },
    );
    expect(result.content).toEqual([{ type: 'text', text: 'done' }]);
    expect(progress).toEqual([
      { progress: 1, total: 2, message: 'Generating' },
      { progress: 2, total: 2, message: 'Generating' },
    ]);
    // The answer was a stream.
    const reply = await post(
      server.url,
      {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: { name: 'steps', arguments: {}, _meta: { progressToken: 't' } },
      },
      {
        Authorization: `Bearer ${token}`,
        'Mcp-Session-Id': client.session,
      },
    );
    expect(reply.headers.get('content-type')).toBe('text/event-stream');
    expect(reply.notifications).toHaveLength(2);
    // Without a token, or not taking a stream: plain JSON, no progress.
    const plain = await post(
      server.url,
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'steps', arguments: {}, _meta: { progressToken: 't' } },
      },
      {
        Authorization: `Bearer ${token}`,
        'Mcp-Session-Id': client.session,
        Accept: 'application/json',
      },
    );
    expect(plain.headers.get('content-type')).toBe('application/json');
    expect(plain.body?.result).toBeTruthy();
  });

  test('a slow call without progress sends its headers early and keeps saying it works (RT-27)', async () => {
    const { server, pairings } = await start(50);
    const { token } = pairings.add('Claude Code', 'ask');
    const client = await connectHttp(server.url, token);
    const began = performance.now();
    const { headersAt, type, text } = await new Promise<{
      headersAt: number;
      type: string;
      text: string;
    }>((done, fail) => {
      const call = httpRequest(
        server.url,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Mcp-Session-Id': client.session,
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
          },
        },
        (response) => {
          const headersAt = performance.now() - began;
          let text = '';
          response.on('data', (chunk) => {
            text += chunk;
          });
          response.on('end', () =>
            done({
              headersAt,
              type: String(response.headers['content-type']),
              text,
            }),
          );
        },
      );
      call.on('error', fail);
      call.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 7,
          method: 'tools/call',
          params: { name: 'late', arguments: {} },
        }),
      );
    });
    // Headers well before the 300 ms answer, then the answer on the stream.
    expect(headersAt).toBeLessThan(250);
    expect(type).toBe('text/event-stream');
    expect(text).toContain(': working');
    expect(text).toContain('"late"');
    // Taking no stream, it waits and answers plainly.
    const plain = await post(
      server.url,
      {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: { name: 'late', arguments: {} },
      },
      {
        Authorization: `Bearer ${token}`,
        'Mcp-Session-Id': client.session,
        Accept: 'application/json',
      },
    );
    expect(plain.headers.get('content-type')).toBe('application/json');
  });

  /** A call's POST in a session, not waited on; `abort` hangs it up. */
  const posted = (
    url: string,
    token: string,
    session: string,
    body: object,
    abort = new AbortController(),
  ) => ({
    abort,
    answer: fetch(url, {
      method: 'POST',
      signal: abort.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Mcp-Session-Id': session,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', ...body }),
    }),
  });
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  test('an agent that hangs up leaves its call to finish, and the window is told when it does', async () => {
    const { server, pairings, canceled, hungUp } = await start();
    const { token } = pairings.add('Claude Code', 'ask');
    const client = await connectHttp(server.url, token);
    const call = posted(server.url, token, client.session, {
      id: 5,
      method: 'tools/call',
      params: { name: 'late', arguments: {} },
    });
    await pause(50);
    call.abort.abort();
    await expect(call.answer).rejects.toThrow();
    await expect.poll(() => hungUp).toEqual(['late:ok']);
    expect(canceled).toEqual([]);
  });

  test('an agent that cancels its call cancels it', async () => {
    const { server, pairings, canceled, hungUp } = await start();
    const { token } = pairings.add('Claude Code', 'ask');
    const client = await connectHttp(server.url, token);
    const call = posted(server.url, token, client.session, {
      id: 5,
      method: 'tools/call',
      params: { name: 'slow', arguments: {} },
    });
    await pause(50);
    await posted(server.url, token, client.session, {
      method: 'notifications/cancelled',
      params: { requestId: 5 },
    }).answer;
    await expect.poll(() => canceled).toEqual(['slow']);
    expect(hungUp).toEqual([]);
    call.abort.abort();
    await call.answer.catch(() => undefined);
  });

  test('an agent that ends its session leaves its calls to finish; a removed one’s are cut off', async () => {
    const { server, pairings, canceled, hungUp } = await start();
    const { token } = pairings.add('Claude Code', 'ask');
    const client = await connectHttp(server.url, token);
    const call = posted(server.url, token, client.session, {
      id: 5,
      method: 'tools/call',
      params: { name: 'late', arguments: {} },
    });
    await pause(50);
    await fetch(server.url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        'Mcp-Session-Id': client.session,
      },
    });
    await call.answer.catch(() => undefined);
    await expect.poll(() => hungUp).toEqual(['late:ok']);
    expect(canceled).toEqual([]);

    // Removed: the person cut it off, so what it asked for stops.
    const removed = pairings.add('Claude Desktop', 'ask');
    const other = await connectHttp(server.url, removed.token);
    const slow = posted(server.url, removed.token, other.session, {
      id: 6,
      method: 'tools/call',
      params: { name: 'slow', arguments: {} },
    });
    await pause(50);
    server.closeAgent(removed.pairing.id);
    await slow.answer.catch(() => undefined);
    await expect.poll(() => canceled).toEqual(['slow']);
  });

  test('shows it knows a pairing before the pairing’s token is sent (RT-40)', async () => {
    const { server, pairings } = await start();
    const { token } = pairings.add('Claude Desktop', 'ask');
    const sha256 = (text: string) =>
      createHash('sha256').update(text).digest('hex');
    const tokenHash = sha256(token);
    const key = sha256(`toollyst-photo key id\n${tokenHash}`);
    const nonce = randomBytes(32).toString('base64url');
    const ask = (body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${server.url}/prove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });

    const answer = await ask({ key, nonce });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({
      proof: createHmac('sha256', tokenHash)
        .update(`toollyst-photo server proof\n${nonce}`)
        .digest('hex'),
    });
    // A key no pairing has, or a nonce too short to mean anything.
    expect((await ask({ key: 'f'.repeat(64), nonce })).status).toBe(401);
    expect((await ask({ key, nonce: 'x' })).status).toBe(400);
    // Web pages are turned away here too.
    expect(
      (await ask({ key, nonce }, { Origin: 'https://example.com' })).status,
    ).toBe(403);
  });

  test('a taken port is an error the app can show', async () => {
    const { server } = await start();
    await expect(
      startMcpHttpServer({
        port: server.port,
        authorize: () => null,
        connect: () => Promise.reject(new Error('unused')),
      }),
    ).rejects.toThrow(/EADDRINUSE/);
  });
});

describe('pairings', () => {
  test('keep only a hash of the token, and survive a restart', () => {
    const storage = memoryStorage();
    const pairings = createPairings(storage);
    const { pairing, token } = pairings.add('  Claude Code ', 'propose');
    expect(pairing.name).toBe('Claude Code');
    expect(token).toMatch(/^tlp_[\w-]{32}$/);
    expect(storage.text).not.toContain(token);
    const again = createPairings(storage);
    expect(again.authorize(token)).toBe(pairing.id);
    again.setMode(pairing.id, 'auto');
    again.seen(pairing.id);
    expect(again.get(pairing.id)).toMatchObject({ mode: 'auto' });
    expect(again.get(pairing.id)?.lastSeenAt).toBeTypeOf('number');
    again.remove(pairing.id);
    expect(createPairings(storage).list()).toEqual([]);
  });

  test('keep whether each is told where photos were taken, on at first', () => {
    const storage = memoryStorage();
    const pairings = createPairings(storage);
    const { pairing } = pairings.add('Claude Code', 'ask');
    const other = pairings.add('Claude Desktop', 'ask').pairing;
    expect(pairing.shareLocation).toBe(true);
    pairings.setShareLocation(pairing.id, false);
    const again = createPairings(storage);
    expect(again.get(pairing.id)?.shareLocation).toBe(false);
    expect(again.get(other.id)?.shareLocation).toBe(true);
    again.setShareLocation(pairing.id, true);
    expect(createPairings(storage).get(pairing.id)?.shareLocation).toBe(true);
  });

  test('keep a name whole, however long (was cut at 60 by the app)', () => {
    const storage = memoryStorage();
    const name = `Claude Code on ${'a long machine name '.repeat(10)}`.trim();
    const { pairing } = createPairings(storage).add(name, 'ask');
    expect(createPairings(storage).get(pairing.id)?.name).toBe(name);
  });

  test('a damaged file pairs nothing', () => {
    const storage = memoryStorage();
    storage.text = '{not json';
    expect(createPairings(storage).list()).toEqual([]);
    storage.text = JSON.stringify([{ id: 'x', name: 'y', mode: 'root' }]);
    expect(createPairings(storage).list()).toEqual([]);
  });

  test('a damaged file is kept aside before anything is saved over it (RT-62)', () => {
    const storage = memoryStorage();
    storage.text = '{not json';
    const pairings = createPairings(storage);
    expect(storage.aside).toEqual(['{not json']);
    pairings.add('Claude Code', 'ask');
    expect(storage.aside).toEqual(['{not json']);
    // One pairing that doesn't read: the file is kept aside, the rest stay.
    const good = JSON.parse(storage.text ?? '[]');
    storage.text = JSON.stringify([...good, { id: 'x', mode: 'root' }]);
    const again = createPairings(storage);
    expect(storage.aside).toHaveLength(2);
    expect(again.list()).toHaveLength(1);
    again.setMode(again.list()[0]?.id ?? '', 'auto');
    // A file that reads keeps nothing aside; none at all, neither.
    createPairings(storage);
    createPairings(memoryStorage());
    expect(storage.aside).toHaveLength(2);
  });
});
