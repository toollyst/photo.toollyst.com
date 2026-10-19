// An MCP client over Streamable HTTP, as small as the tests need: what
// Claude Code does when it connects, without a model. Used by this package's
// tests and the desktop app's end-to-end tests.
import {
  type JsonObject,
  PROTOCOL_VERSION,
  type ToolInfo,
  type ToolResult,
} from '@photo/director-mcp';

export type HttpReply = {
  status: number;
  headers: Headers;
  /** The parsed body; null when there was none. */
  body: {
    result?: JsonObject;
    error?: { code: number; message: string };
  } | null;
};

/** Posts one JSON-RPC message the way an agent does. */
export async function post(
  url: string,
  message: JsonObject,
  headers: Record<string, string> = {},
): Promise<HttpReply> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify(message),
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : null,
  };
}

export type HttpClient = {
  session: string;
  listTools(): Promise<ToolInfo[]>;
  callTool(name: string, args?: JsonObject): Promise<ToolResult>;
  /** Ends the session (DELETE). */
  close(): Promise<number>;
};

/** Connects and initializes as an agent with `token`. Throws on any refusal. */
export async function connectHttp(
  url: string,
  token: string,
): Promise<HttpClient> {
  const auth = { Authorization: `Bearer ${token}` };
  let nextId = 1;
  const opened = await post(
    url,
    {
      jsonrpc: '2.0',
      id: nextId++,
      method: 'initialize',
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'photo-http-test', version: '1.0.0' },
      },
    },
    auth,
  );
  const session = opened.headers.get('mcp-session-id');
  if (opened.status !== 200 || !session) {
    throw new Error(
      `initialize: ${opened.status} ${opened.body?.error?.message ?? ''}`,
    );
  }
  const headers = {
    ...auth,
    'Mcp-Session-Id': session,
    'MCP-Protocol-Version': PROTOCOL_VERSION,
  };
  await post(
    url,
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    headers,
  );
  const request = async (method: string, params: JsonObject) => {
    const reply = await post(
      url,
      { jsonrpc: '2.0', id: nextId++, method, params },
      headers,
    );
    if (reply.status !== 200 || !reply.body?.result) {
      throw new Error(
        `${method}: ${reply.status} ${reply.body?.error?.message ?? ''}`,
      );
    }
    return reply.body.result;
  };
  return {
    session,
    listTools: async () =>
      (await request('tools/list', {})).tools as unknown as ToolInfo[],
    callTool: async (name, args = {}) =>
      (await request('tools/call', {
        name,
        arguments: args,
      })) as unknown as ToolResult,
    close: async () => (await fetch(url, { method: 'DELETE', headers })).status,
  };
}
