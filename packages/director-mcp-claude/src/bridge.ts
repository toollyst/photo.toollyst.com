// The extension's server: Claude Desktop runs it with `node` and speaks MCP
// over stdio (one JSON-RPC message per line); it passes each message on to
// the app's localhost endpoint (MCP Streamable HTTP, @photo/director-mcp-http)
// with the pairing's bearer token, and writes the answers back.
//
// It must run on whatever Node Claude Desktop brings (18 and up), alone in
// one file: no package but Node's own, `fetch` from the global scope.
//
// Sessions: the first `initialize` opens one; after the app restarts its
// sessions are gone (404), so the bridge initializes again with the same
// parameters and sends the message once more. When the app is not running,
// `initialize` is answered here, so Claude keeps the extension, and the
// bridge looks for the app every few seconds; once it answers, Claude is
// told the tools changed and lists them again.
//
// Each session also holds the app's event stream open (GET): what the app
// sends there (its pings) goes on to the client, and the client's answers
// come back as any message. The stream is how the app knows Claude Desktop
// is still here: when Claude Desktop quits, the bridge goes, the stream
// drops and the app ends the session. When the app goes (or ends the
// session), the bridge looks for it again.
//
// The token goes only to the app: before each session the endpoint has to
// answer a challenge for the pairing (./proof). Whatever else listens on the
// port is taken for the app not being open, and never hears the token.
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

import { challengeFor } from './proof';

type Json = Record<string, unknown>;
type Message = Json & { id?: string | number | null; method?: string };

export type BridgeOptions = {
  /** The app's endpoint: `http://127.0.0.1:17468/mcp`. */
  url: string;
  /** The pairing's bearer token. */
  token: string;
  /** Where the client's messages come from, one per line. */
  input: NodeJS.ReadableStream;
  /** Writes one message to the client (a line). */
  write(line: string): void;
  /** Notes for whoever reads the server's log (stderr). */
  log?(text: string): void;
  /** How often to look for the app after starting without it, in ms. */
  retryEvery?: number;
};

/** What the person reads when the app is not open. */
export const NOT_RUNNING =
  'Toollyst Photo is not open. Open the Toollyst Photo app on this computer, then try again.';

/** What the person reads when the app no longer knows the token. */
export const NOT_PAIRED =
  'Toollyst Photo no longer knows this extension (it was removed in Settings › AI). In Toollyst Photo, open Settings › AI, add Claude Desktop again and click Install in Claude Desktop.';

/** A JSON-RPC error code for the server being away (implementation-defined range). */
const UNAVAILABLE = -32000;

class Unreachable extends Error {}

/** Something else answers on the app's port: as if the app were away. */
class Impostor extends Unreachable {}

class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Session = {
  id: string;
  version: string | null;
  result: Json;
  /** Stops the session's event stream. */
  stream?: AbortController;
};

const isRequest = (message: Message) =>
  typeof message.method === 'string' &&
  message.id !== undefined &&
  message.id !== null;

/** The messages in a reply: one JSON body, or the `data:` of each event. */
function messagesOf(type: string, text: string): Message[] {
  if (!text.trim()) return [];
  if (!type.includes('text/event-stream')) return [JSON.parse(text)];
  const messages: Message[] = [];
  for (const event of text.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (data.trim()) messages.push(JSON.parse(data));
  }
  return messages;
}

/**
 * Passes on each message of a reply as it comes: one JSON body, or each
 * event of a stream (a call's progress, then its answer) as it arrives.
 */
async function passOn(response: Response, pass: (message: Message) => void) {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('text/event-stream') || !response.body) {
    for (const message of messagesOf(type, await response.text())) {
      pass(message);
    }
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
    const events = text.split(/\r?\n\r?\n/);
    text = events.pop() ?? '';
    for (const event of events) {
      for (const message of messagesOf(type, event)) pass(message);
    }
  }
  for (const message of messagesOf(type, text)) pass(message);
}

/**
 * Starts passing messages. Resolves when the client closes its end (and
 * the session is ended on the app).
 */
export function startBridge(options: BridgeOptions): Promise<void> {
  const { url, token } = options;
  const log = options.log ?? (() => {});
  const send = (message: Json) => options.write(JSON.stringify(message));
  const retryEvery = options.retryEvery ?? 3000;

  /** The client's `initialize` params, sent again on every new session. */
  let hello: Json = {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'toollyst-photo-extension', version: '1' },
  };
  let session: Session | null = null;
  let opening: Promise<Session> | null = null;
  /** Initialized here without the app: tell the client when it comes. */
  let waiting = false;
  let watch: ReturnType<typeof setInterval> | null = null;
  let nextId = 1;

  const post = async (
    body: Json,
    current: Session | null,
  ): Promise<Response> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    };
    if (current) {
      headers['Mcp-Session-Id'] = current.id;
      if (current.version) headers['MCP-Protocol-Version'] = current.version;
    }
    try {
      return await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
    } catch (error) {
      // Nothing listens: the app is closed (or still starting).
      session = null;
      throw new Unreachable(String(error));
    }
  };

  const refusal = async (response: Response): Promise<Refused> => {
    if (response.status === 401) return new Refused(401, NOT_PAIRED);
    let message = `Toollyst Photo answered ${response.status}.`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) message = body.error.message;
    } catch {}
    return new Refused(response.status, message);
  };

  /**
   * Asks the endpoint to show it is the app (./proof) before the token
   * goes to it; throws when it does not.
   */
  const verify = async () => {
    const challenge = challengeFor(
      token,
      randomBytes(32).toString('base64url'),
    );
    let response: Response;
    try {
      response = await fetch(`${url}/prove`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(challenge.body),
      });
    } catch (error) {
      session = null;
      throw new Unreachable(String(error));
    }
    if (response.status === 401) throw new Refused(401, NOT_PAIRED);
    let proof: unknown = null;
    try {
      proof = ((await response.json()) as { proof?: unknown }).proof;
    } catch {}
    if (!response.ok || !challenge.answers(proof)) {
      session = null;
      log(
        `Something other than Toollyst Photo answers at ${url}: it could not show it is the app, so this extension's key was not sent to it.`,
      );
      throw new Impostor(`Not Toollyst Photo at ${url}.`);
    }
  };

  const open = async (): Promise<Session> => {
    await verify();
    const response = await post(
      {
        jsonrpc: '2.0',
        id: `bridge-${nextId++}`,
        method: 'initialize',
        params: hello,
      },
      null,
    );
    const id = response.headers.get('mcp-session-id');
    if (!response.ok || !id) throw await refusal(response);
    const [answer] = messagesOf(
      response.headers.get('content-type') ?? '',
      await response.text(),
    );
    const result = (answer?.result ?? {}) as Json;
    const opened: Session = {
      id,
      version:
        typeof result.protocolVersion === 'string'
          ? result.protocolVersion
          : null,
      result,
    };
    await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, opened);
    session = opened;
    listen(opened);
    log(`Connected to Toollyst Photo at ${url}.`);
    if (waiting) {
      waiting = false;
      stopWatching();
      send({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' });
    }
    return opened;
  };

  /**
   * Holds the session's event stream open and passes on what comes. When
   * it ends, the app went away or ended the session: look for it again.
   */
  const listen = (current: Session) => {
    const stop = new AbortController();
    current.stream = stop;
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`,
      'Mcp-Session-Id': current.id,
    };
    if (current.version) headers['MCP-Protocol-Version'] = current.version;
    const gone = () => {
      if (stop.signal.aborted || session !== current) return;
      session = null;
      log('The app went away or ended the session. Looking for it again.');
      waiting = true;
      startWatching();
    };
    void (async () => {
      const response = await fetch(url, {
        method: 'GET',
        headers,
        signal: stop.signal,
      });
      // Ended before the stream opened.
      if (response.status === 404) return gone();
      // An app without streams: sessions work as before.
      if (!response.ok || !response.body) return;
      await passOn(response, send);
      gone();
    })().catch(gone);
  };

  const ensure = (): Promise<Session> => {
    if (session) return Promise.resolve(session);
    opening ??= open().finally(() => {
      opening = null;
    });
    return opening;
  };

  const stopWatching = () => {
    if (watch) clearInterval(watch);
    watch = null;
  };

  /** Looks for the app until it answers. */
  const startWatching = () => {
    if (watch) return;
    watch = setInterval(() => {
      if (session || opening) return;
      ensure().catch((error) => {
        // Removed in the app: looking again will not help.
        if (error instanceof Refused && error.status === 401) stopWatching();
      });
    }, retryEvery);
    watch.unref?.();
  };

  /**
   * Passes one message on, and what the app answers back as it comes; a
   * session that ended is opened again once.
   */
  const forward = async (message: Message): Promise<void> => {
    let current = await ensure();
    let response = await post(message, current);
    if (response.status === 404) {
      if (session?.id === current.id) session = null;
      log('The app ended the session (restarted?). Initializing again.');
      current = await ensure();
      response = await post(message, current);
    }
    if (response.status === 202 || response.status === 204) return;
    if (!response.ok) throw await refusal(response);
    await passOn(response, send);
  };

  /** Without the app, a request that lists something gets an empty list. */
  const EMPTY: Record<string, Json> = {
    'tools/list': { tools: [] },
    'prompts/list': { prompts: [] },
    'resources/list': { resources: [] },
    'resources/templates/list': { resourceTemplates: [] },
  };

  const initialize = async (message: Message) => {
    hello = (message.params as Json) ?? hello;
    // A client starting over: the old session's stream goes, and with it
    // the session on the app.
    session?.stream?.abort();
    session = null;
    try {
      const opened = await ensure();
      send({ jsonrpc: '2.0', id: message.id, result: opened.result });
    } catch (error) {
      if (!(error instanceof Unreachable)) {
        send({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: UNAVAILABLE, message: (error as Error).message },
        });
        return;
      }
      // Claude keeps a server that started; the tools come with the app.
      log(NOT_RUNNING);
      waiting = true;
      startWatching();
      send({
        jsonrpc: '2.0',
        id: message.id,
        result: {
          protocolVersion: hello.protocolVersion ?? '2025-06-18',
          capabilities: { tools: { listChanged: true } },
          serverInfo: { name: 'toollyst-photo', version: '1.0.0' },
          instructions: `${NOT_RUNNING} Its tools appear here once it is open.`,
        },
      });
    }
  };

  const handle = async (line: string) => {
    if (!line.trim()) return;
    let message: Message;
    try {
      message = JSON.parse(line);
    } catch {
      send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'The line is not JSON.' },
      });
      return;
    }
    if (message.method === 'initialize' && isRequest(message)) {
      return initialize(message);
    }
    // Every session the bridge opens is already initialized.
    if (message.method === 'notifications/initialized') return;
    try {
      await forward(message);
    } catch (error) {
      if (!isRequest(message)) {
        log(`Dropped ${message.method ?? 'a reply'}: ${String(error)}`);
        return;
      }
      if (error instanceof Unreachable) {
        const empty = EMPTY[message.method as string];
        if (empty) {
          startWatching();
          waiting = true;
          send({ jsonrpc: '2.0', id: message.id, result: empty });
          return;
        }
        send({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: UNAVAILABLE, message: NOT_RUNNING },
        });
        return;
      }
      send({
        jsonrpc: '2.0',
        id: message.id,
        error: {
          code: UNAVAILABLE,
          message: error instanceof Error ? error.message : String(error),
        },
      });
    }
  };

  return new Promise((resolve) => {
    const lines = createInterface({
      input: options.input,
      crlfDelay: Infinity,
    });
    const running = new Set<Promise<void>>();
    // Messages run side by side, so a cancel reaches a long call.
    lines.on('line', (line) => {
      const done = handle(line).finally(() => running.delete(done));
      running.add(done);
    });
    lines.on('close', async () => {
      stopWatching();
      await Promise.allSettled([...running]);
      const ended = session;
      session = null;
      ended?.stream?.abort();
      if (ended) {
        await fetch(url, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
            'Mcp-Session-Id': ended.id,
          },
          signal: AbortSignal.timeout(1000),
        }).catch(() => {});
      }
      resolve();
    });
  });
}
