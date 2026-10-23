// The app's side, as the desktop app arranges it: pairings, the localhost
// endpoint (@photo/director-mcp-http) and a Director with a tool or two.
import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:net';
import { PassThrough } from 'node:stream';

import {
  AuthError,
  DirectorServer,
  scopesFor,
  textResult,
  tool,
} from '@photo/director-mcp';
import { startBridge } from '@photo/director-mcp-claude';
import {
  createPairings,
  type McpHttpServer,
  sessionNotices,
  startMcpHttpServer,
} from '@photo/director-mcp-http';
import { z } from 'zod';

const listPhotos = tool({
  name: 'list_photos',
  title: 'List photos',
  description: 'The open photos.',
  scope: 'read',
  readOnly: true,
  input: z.object({}),
  run: async () => textResult('beach.jpg'),
});

const echo = tool({
  name: 'echo',
  title: 'Echo',
  description: 'Says the text back.',
  scope: 'read',
  readOnly: true,
  input: z.object({ text: z.string().describe('What to say.') }),
  run: async ({ text }) => textResult(text),
});

/** Lets `generate` finish: it reports its first step and waits for this. */
export const release: { next: (() => void) | null } = { next: null };

const generate = tool({
  name: 'generate',
  title: 'Generate',
  description: 'Takes two steps, the second when released.',
  scope: 'read',
  readOnly: true,
  input: z.object({}),
  run: async (_, context) => {
    context.progress(1, 2, 'Generating');
    await new Promise<void>((resolve) => {
      release.next = resolve;
    });
    context.progress(2, 2, 'Generating');
    return textResult('made');
  },
});

export const INSTRUCTIONS = 'Start with list_photos.';

/** Where the app keeps its pairings: kept across a restart. */
export type Kept = { text: string | null };

/** The app, on `port` (0: any free one). */
export async function startApp(port = 0, kept: Kept = { text: null }) {
  const pairings = createPairings({
    read: () => kept.text,
    write: (next) => {
      kept.text = next;
    },
    // A damaged file kept aside: nothing to keep in memory.
    setAside: () => {},
  });
  const events: string[] = [];
  const latencies: number[] = [];
  const director = new DirectorServer({
    name: 'toollyst-photo',
    version: '1.0.0',
    instructions: INSTRUCTIONS,
    providers: [{ name: 'test', tools: [listPhotos, echo, generate] }],
    async authenticate(credential) {
      const pairing = pairings.get(String(credential));
      if (!pairing) throw new AuthError();
      return {
        principal: { userId: 'local' },
        client: { id: pairing.id, kind: 'external', name: pairing.name },
        scopes: scopesFor(pairing.mode),
      };
    },
  });
  const server: McpHttpServer = await startMcpHttpServer({
    port,
    authorize: (token) => pairings.authorize(token),
    prove: (key, nonce) => pairings.prove(key, nonce),
    // The session's progress to the call it is for, as the desktop app does.
    async connect(agent) {
      const notices = sessionNotices();
      const connection = await director.connect(agent, notices.notify);
      return {
        handle: (message, notify) =>
          notices.during(notify, () => connection.handle(message)),
        close: () => connection.close(),
      };
    },
    onSession: ({ type }) => events.push(type),
    onLatency: ({ ms }) => latencies.push(ms),
  });
  return { server, pairings, events, latencies, kept, url: server.url };
}

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

/**
 * What the app answers at `<url>/prove` for the pairing of `token`, as a
 * stand-in server that knows it would (RT-40): the bridge sends the token
 * only to a server that shows it knows the pairing.
 */
export function proofFor(token: string, body: string): string | null {
  const { key, nonce } = JSON.parse(body) as { key?: string; nonce?: string };
  const tokenHash = sha256(token);
  if (key !== sha256(`toollyst-photo key id\n${tokenHash}`) || !nonce) {
    return null;
  }
  return createHmac('sha256', tokenHash)
    .update(`toollyst-photo server proof\n${nonce}`)
    .digest('hex');
}

/** A port nothing listens on. */
export async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as { port: number };
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

type Message = {
  id?: number | string | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
};

/** The client's end of a bridge: what Claude Desktop does over stdio. */
export function stdioClient(url: string, token: string, retryEvery = 50) {
  const input = new PassThrough();
  const received: Message[] = [];
  const waiters: (() => void)[] = [];
  let pings = 0;
  const done = startBridge({
    url,
    token,
    input,
    write: (line) => {
      const message = JSON.parse(line) as Message;
      // As Claude Desktop does: the app's pings are answered at once.
      if (message.method === 'ping') {
        pings += 1;
        input.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: message.id, result: {} })}\n`,
        );
        return;
      }
      received.push(message);
      for (const wake of waiters.splice(0)) wake();
    },
    retryEvery,
  });
  let nextId = 1;

  /** Waits for the first message `match` accepts. */
  const next = async (match: (message: Message) => boolean) => {
    for (;;) {
      const found = received.find(match);
      if (found) {
        received.splice(received.indexOf(found), 1);
        return found;
      }
      await new Promise<void>((resolve) => waiters.push(resolve));
    }
  };

  const request = (method: string, params: Record<string, unknown> = {}) => {
    const id = nextId++;
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return next((message) => message.id === id);
  };
  const notify = (method: string, params: Record<string, unknown> = {}) =>
    input.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);

  return {
    request,
    notify,
    next,
    received,
    /** How many pings from the app it answered. */
    pings: () => pings,
    write: (line: string) => input.write(`${line}\n`),
    initialize: () =>
      request('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'claude-ai', version: '1' },
      }),
    async close() {
      input.end();
      await done;
    },
  };
}
