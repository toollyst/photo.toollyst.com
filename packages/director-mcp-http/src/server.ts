// MCP's Streamable HTTP transport on localhost (docs/ai-and-platform.md §5,
// https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
// An outside agent POSTs JSON-RPC messages to one endpoint; `initialize`
// opens a session (`Mcp-Session-Id`) and every later message names it. Each
// request answers with plain JSON, unless it asked for progress
// (`progressToken`) and takes an event stream: then, once progress comes,
// the answer is a stream of it ending with the response. A session may also hold one event
// stream open (GET): the endpoint pings over it to know how far the agent's
// app is, and when the stream drops (the app quit, Claude Desktop closed)
// the session ends with it, so the app never shows a gone agent as here.
//
// Who may call: every request carries the bearer token of a paired agent,
// checked each time, so revoking a pairing ends its sessions on their next
// message. Only this machine can reach the port, and the Origin and Host
// checks keep web pages out (DNS rebinding). Anything may listen on the
// port while the app is closed, so a client we make (Claude Desktop's
// extension) first asks the endpoint to show it is the app, at
// `<path>/prove` (./proof), and only then sends its token.
import { randomUUID } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  AuthError,
  ErrorCode,
  isRequest,
  type JsonRpcMessage,
  type JsonRpcNotification,
  type JsonRpcResponse,
  type RequestId,
  SUPPORTED_VERSIONS,
} from '@photo/director-mcp';

/** One session's end of the Director: what `DirectorServer.connect` returns. */
export type HttpConnection = {
  /** `notify`: told the session's notifications while this message is handled. */
  handle(
    message: JsonRpcMessage,
    notify?: (message: JsonRpcNotification) => void,
  ): Promise<JsonRpcResponse | null>;
  /**
   * Ends the session: cancels what it is running or, `finish` (the agent
   * hung up), lets that finish.
   */
  close(how?: 'cancel' | 'finish'): void;
  /** The agent hung up on request `id`: it finishes, the window told. */
  hangUp?(id: RequestId): void;
};

export type McpHttpOptions = {
  /** 0 picks a free port (tests); the app uses a fixed one agents are told. */
  port: number;
  /** Where the endpoint is. Default `/mcp`. */
  path?: string;
  /**
   * Who a bearer token belongs to: an id for the pairing, or null when the
   * token is unknown or revoked. Asked on every request.
   */
  authorize(token: string): string | null | Promise<string | null>;
  /**
   * The answer to a client's challenge at `<path>/prove` (Pairings'
   * `prove`): it shows the client this is the app before the client sends
   * its token. Null when no pairing has that key. Without it, no answer.
   */
  prove?(key: string, nonce: string): string | null | Promise<string | null>;
  /**
   * Opens a session for the pairing `agent` on the Director. Throws
   * `AuthError` to refuse it (answered as 401).
   */
  connect(agent: string): Promise<HttpConnection>;
  /** Told when a session opens or ends, for the app's list of connections. */
  onSession?(event: { type: 'open' | 'close'; agent: string }): void;
  /** Told how long an agent's app took to answer a ping on its stream, ms. */
  onLatency?(event: { agent: string; ms: number }): void;
  /** How often a session's stream is pinged, ms. Default 5000. */
  pingEvery?: number;
  /**
   * How long a call that takes a stream runs before its answer becomes one,
   * and how often it then says it is still working, ms. Default 15 000:
   * a client's wait for headers (Node's fetch: 300 s) never runs out on a
   * slow call that asked for no progress (RT-27).
   */
  streamAfter?: number;
};

export type McpHttpServer = {
  /** The port it listens on. */
  port: number;
  /** `http://127.0.0.1:<port>/mcp` */
  url: string;
  /** Ends every session of `agent` (a pairing that was removed). */
  closeAgent(agent: string): void;
  /** Ends every session and stops listening. */
  close(): Promise<void>;
};

/**
 * The biggest message accepted: tool inputs are small, but open_image
 * brings a picture (16 MB, as base64 a third more).
 */
const MAX_BODY = 24 * 1024 * 1024;

/** A challenge is a key id and a nonce. */
const MAX_CHALLENGE = 1024;

type Session = {
  agent: string;
  connection: HttpConnection;
  /** The session's event stream, while the agent holds one open. */
  stream?: ServerResponse;
  /** The ping waiting for its answer. */
  ping?: { id: string; at: number };
  pinging?: ReturnType<typeof setInterval>;
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * A session's notifications, passed to the requests running in it (each
 * request's `notify`, while it runs): what an `HttpConnection` does with
 * the notifications its Director sends.
 */
export function sessionNotices() {
  const listeners = new Set<(message: JsonRpcNotification) => void>();
  return {
    /** What the session's Director sends. */
    notify(message: JsonRpcNotification) {
      for (const listener of listeners) listener(message);
    },
    /** Runs a request, `notify` told the session's notifications meanwhile. */
    async during<T>(
      notify: ((message: JsonRpcNotification) => void) | undefined,
      run: () => Promise<T>,
    ): Promise<T> {
      if (!notify) return run();
      listeners.add(notify);
      try {
        return await run();
      } finally {
        listeners.delete(notify);
      }
    },
  };
}

/** Starts the endpoint on 127.0.0.1. Rejects when the port is taken. */
export async function startMcpHttpServer(
  options: McpHttpOptions,
): Promise<McpHttpServer> {
  const path = options.path ?? '/mcp';
  const streamAfter = options.streamAfter ?? 15_000;
  const sessions = new Map<string, Session>();
  let port = options.port;

  /**
   * Ends a session. An agent that leaves (its stream closed, or DELETE)
   * has what it asked for finished; one the person removed, or the app
   * quitting, has it cancelled.
   */
  const end = (id: string, how: 'cancel' | 'finish' = 'cancel') => {
    const session = sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    if (session.pinging) clearInterval(session.pinging);
    session.stream?.end();
    session.connection.close(how);
    options.onSession?.({ type: 'close', agent: session.agent });
  };

  /** An answer to the endpoint's own ping: how far the agent's app is. */
  const pong = (session: Session, message: JsonRpcMessage) => {
    const id = 'id' in message ? message.id : undefined;
    if (!session.ping || id !== session.ping.id) return;
    const ms = Math.max(0, Math.round(performance.now() - session.ping.at));
    session.ping = undefined;
    options.onLatency?.({ agent: session.agent, ms });
  };

  /** Turns away what is not an agent on this machine talking to this port. */
  const checkPeer = (request: IncomingMessage) => {
    const host = request.headers.host ?? '';
    const hostName = host.replace(/:\d+$/, '');
    if (!LOCAL_HOSTS.has(hostName) || host !== `${hostName}:${port}`) {
      throw new HttpError(403, 'This server only answers on localhost.');
    }
    const origin = request.headers.origin;
    if (origin !== undefined) {
      let originHost = '';
      try {
        originHost = new URL(origin).hostname;
      } catch {}
      if (!LOCAL_HOSTS.has(originHost)) {
        throw new HttpError(403, 'Web pages may not call this server.');
      }
    }
  };

  const agentOf = async (request: IncomingMessage) => {
    const header = request.headers.authorization ?? '';
    const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1];
    const agent = token ? await options.authorize(token) : null;
    if (!agent) {
      throw new HttpError(
        401,
        'Pair this agent in the app (Connections) and send its token as "Authorization: Bearer <token>".',
        { 'WWW-Authenticate': 'Bearer realm="toollyst-photo"' },
      );
    }
    return agent;
  };

  const sessionOf = (request: IncomingMessage, agent: string) => {
    const id = request.headers['mcp-session-id'];
    if (typeof id !== 'string' || !id) {
      throw new HttpError(400, 'Send the Mcp-Session-Id from initialize.');
    }
    const session = sessions.get(id);
    if (!session) {
      // The spec's answer for a session that ended: start a new one.
      throw new HttpError(404, 'This session has ended. Initialize again.');
    }
    if (session.agent !== agent) {
      throw new HttpError(403, 'This session belongs to another agent.');
    }
    return { id, session };
  };

  const checkVersion = (request: IncomingMessage) => {
    const version = request.headers['mcp-protocol-version'];
    if (
      typeof version === 'string' &&
      !(SUPPORTED_VERSIONS as readonly string[]).includes(version)
    ) {
      throw new HttpError(
        400,
        `Unsupported MCP-Protocol-Version ${version}. This server speaks ${SUPPORTED_VERSIONS.join(', ')}.`,
      );
    }
  };

  const post = async (request: IncomingMessage, response: ServerResponse) => {
    const agent = await agentOf(request);
    const message = parse(await readBody(request));
    if (isRequest(message) && message.method === 'initialize') {
      let connection: HttpConnection;
      try {
        connection = await options.connect(agent);
      } catch (error) {
        if (error instanceof AuthError) {
          throw new HttpError(401, error.message, {
            'WWW-Authenticate': 'Bearer realm="toollyst-photo"',
          });
        }
        throw error;
      }
      const id = randomUUID();
      sessions.set(id, { agent, connection });
      options.onSession?.({ type: 'open', agent });
      const answer = await connection.handle(message);
      return json(response, 200, answer, { 'Mcp-Session-Id': id });
    }
    checkVersion(request);
    const { session } = sessionOf(request, agent);
    if (!('method' in message)) {
      // An answer: to a ping on the stream, as the Director itself sends
      // no requests.
      pong(session, message);
      response.writeHead(202).end();
      return;
    }
    if (!isRequest(message)) {
      await session.connection.handle(message);
      response.writeHead(202).end();
      return;
    }
    // An agent that hangs up does not cancel what it asked for (MCP: a
    // disconnect is not a cancel; notifications/cancelled is): it finishes.
    let answered = false;
    response.on('close', () => {
      if (!answered) session.connection.hangUp?.(message.id);
    });
    // Its progress, as it comes, when it asked for it and takes a stream.
    const token = progressTokenOf(message);
    const takesStream = (request.headers.accept ?? '').includes(
      'text/event-stream',
    );
    let streaming = false;
    const stream = () => {
      if (streaming) return;
      streaming = true;
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
      });
    };
    const notify =
      token !== undefined && takesStream
        ? (notification: JsonRpcNotification) => {
            if (
              answered ||
              notification.method !== 'notifications/progress' ||
              notification.params?.progressToken !== token
            ) {
              return;
            }
            stream();
            response.write(event(notification));
          }
        : undefined;
    // A slow call's answer becomes a stream that says it is working, so the
    // agent hears something before its wait for headers runs out.
    const working = takesStream
      ? setInterval(() => {
          if (answered) return;
          stream();
          response.write(': working\n\n');
        }, streamAfter)
      : null;
    const answer = await session.connection
      .handle(message, notify)
      .finally(() => {
        if (working) clearInterval(working);
      });
    answered = true;
    if (streaming) {
      response.end(answer ? event(answer) : undefined);
      return;
    }
    if (answer === null) {
      // Canceled: MCP sends no response, but HTTP has to end.
      response.writeHead(204).end();
      return;
    }
    json(response, 200, answer);
  };

  /**
   * The session's event stream: held open, pinged now and then. When it
   * drops, the agent's app is gone, and so is the session.
   */
  const listen = async (request: IncomingMessage, response: ServerResponse) => {
    const agent = await agentOf(request);
    checkVersion(request);
    const { id, session } = sessionOf(request, agent);
    if (session.stream) {
      throw new HttpError(409, 'This session has its stream open already.');
    }
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    });
    response.write(': open\n\n');
    session.stream = response;
    const ping = () => {
      const pingId = `ping-${randomUUID()}`;
      session.ping = { id: pingId, at: performance.now() };
      response.write(event({ jsonrpc: '2.0', id: pingId, method: 'ping' }));
    };
    ping();
    session.pinging = setInterval(ping, options.pingEvery ?? 5000);
    session.pinging.unref?.();
    response.on('close', () => {
      if (session.stream !== response) return;
      session.stream = undefined;
      if (session.pinging) clearInterval(session.pinging);
      session.pinging = undefined;
      end(id, 'finish');
    });
  };

  const remove = async (request: IncomingMessage, response: ServerResponse) => {
    const agent = await agentOf(request);
    const { id } = sessionOf(request, agent);
    end(id, 'finish');
    response.writeHead(204).end();
  };

  /**
   * A client's challenge before it sends its token (RT-40): the answer
   * only the app can give for its pairing (./proof). Nothing is opened.
   */
  const proveSelf = async (
    request: IncomingMessage,
    response: ServerResponse,
  ) => {
    if (!options.prove) throw new HttpError(404, 'Not found.');
    if (request.method !== 'POST') {
      throw new HttpError(405, 'Use POST.', { Allow: 'POST' });
    }
    let body: { key?: unknown; nonce?: unknown } = {};
    try {
      body = JSON.parse(await readBody(request, MAX_CHALLENGE)) ?? {};
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new ParseError('The body is not JSON.');
    }
    const { key, nonce } = body;
    if (
      typeof key !== 'string' ||
      !/^[0-9a-f]{64}$/.test(key) ||
      typeof nonce !== 'string' ||
      nonce.length < 16 ||
      nonce.length > 256
    ) {
      throw new HttpError(
        400,
        'Send {"key": <key id>, "nonce": <16–256 characters>}.',
      );
    }
    const proof = await options.prove(key, nonce);
    if (!proof) {
      throw new HttpError(401, 'No pairing has this key. Pair again.');
    }
    json(response, 200, { proof });
  };

  const serve = async (request: IncomingMessage, response: ServerResponse) => {
    try {
      checkPeer(request);
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname === `${path}/prove`) {
        return await proveSelf(request, response);
      }
      if (url.pathname !== path) throw new HttpError(404, 'Not found.');
      switch (request.method) {
        case 'POST':
          return await post(request, response);
        case 'GET':
          return await listen(request, response);
        case 'DELETE':
          return await remove(request, response);
        default:
          throw new HttpError(405, 'Use POST to send messages.', {
            Allow: 'GET, POST, DELETE',
          });
      }
    } catch (error) {
      if (response.headersSent) return;
      if (error instanceof HttpError) {
        return json(
          response,
          error.status,
          rpcError(
            error.status === 400 ? ErrorCode.InvalidRequest : -32001,
            error.message,
          ),
          error.headers,
        );
      }
      if (error instanceof ParseError) {
        return json(
          response,
          400,
          rpcError(ErrorCode.ParseError, error.message),
        );
      }
      json(
        response,
        500,
        rpcError(
          ErrorCode.InternalError,
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  };

  const server: Server = createServer((request, response) => {
    void serve(request, response);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  port = (server.address() as AddressInfo).port;

  return {
    port,
    url: `http://127.0.0.1:${port}${path}`,
    closeAgent(agent) {
      for (const [id, session] of sessions) {
        if (session.agent === agent) end(id);
      }
    },
    async close() {
      for (const id of [...sessions.keys()]) end(id);
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}

class ParseError extends Error {}

/** One message as an event of a stream. */
const event = (message: unknown) =>
  `event: message\ndata: ${JSON.stringify(message)}\n\n`;

/** The progress token a request asks to be told about, if any. */
function progressTokenOf(message: JsonRpcMessage): string | number | undefined {
  const params = 'params' in message ? message.params : undefined;
  const meta =
    params && typeof params === 'object' && !Array.isArray(params)
      ? (params as { _meta?: unknown })._meta
      : undefined;
  const token =
    meta && typeof meta === 'object'
      ? (meta as { progressToken?: unknown }).progressToken
      : undefined;
  return typeof token === 'string' || typeof token === 'number'
    ? token
    : undefined;
}

function parse(body: string): JsonRpcMessage {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    throw new ParseError('The body is not JSON.');
  }
  if (Array.isArray(value)) {
    throw new HttpError(400, 'Send one message per request, not a batch.');
  }
  if (
    typeof value !== 'object' ||
    value === null ||
    (value as { jsonrpc?: unknown }).jsonrpc !== '2.0'
  ) {
    throw new HttpError(400, 'Send a JSON-RPC 2.0 message.');
  }
  return value as JsonRpcMessage;
}

function readBody(request: IncomingMessage, limit = MAX_BODY): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      // Past the limit the rest is read and dropped, so the answer still goes out.
      if (size > limit) {
        reject(new HttpError(413, 'The message is too large.'));
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

const rpcError = (code: number, message: string): JsonRpcResponse => ({
  jsonrpc: '2.0',
  id: null,
  error: { code, message },
});

function json(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(JSON.stringify(body));
}
