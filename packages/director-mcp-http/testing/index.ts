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
  /** The parsed body (a stream's last message); null when there was none. */
  body: {
    result?: JsonObject;
    error?: { code: number; message: string };
  } | null;
  /** A stream's notifications before its answer, in order. */
  notifications: { method: string; params?: JsonObject }[];
};

/** The messages of an event stream: the `data:` of each event. */
function streamed(text: string): JsonObject[] {
  return text
    .split(/\r?\n\r?\n/)
    .map((each) =>
      each
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n'),
    )
    .filter((data) => data)
    .map((data) => JSON.parse(data));
}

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
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    const messages = streamed(text);
    const answer = messages.find((each) => 'id' in each) ?? null;
    return {
      status: response.status,
      headers: response.headers,
      body: answer as HttpReply['body'],
      notifications: messages.filter(
        (each) => !('id' in each),
      ) as HttpReply['notifications'],
    };
  }
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : null,
    notifications: [],
  };
}

export type HttpClient = {
  session: string;
  listTools(): Promise<ToolInfo[]>;
  /** `onProgress`: asks for progress and is told each, once the call answers. */
  callTool(
    name: string,
    args?: JsonObject,
    options?: { onProgress?: (progress: JsonObject) => void },
  ): Promise<ToolResult>;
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
  const request = async (
    method: string,
    params: JsonObject,
    onProgress?: (progress: JsonObject) => void,
  ) => {
    const id = nextId++;
    const reply = await post(
      url,
      {
        jsonrpc: '2.0',
        id,
        method,
        params: onProgress
          ? { ...params, _meta: { progressToken: `progress-${id}` } }
          : params,
      },
      headers,
    );
    if (reply.status !== 200 || !reply.body?.result) {
      throw new Error(
        `${method}: ${reply.status} ${reply.body?.error?.message ?? ''}`,
      );
    }
    for (const { method: kind, params: told } of reply.notifications) {
      if (kind !== 'notifications/progress' || !told) continue;
      const { progressToken: _, ...progress } = told;
      onProgress?.(progress);
    }
    return reply.body.result;
  };
  return {
    session,
    listTools: async () =>
      (await request('tools/list', {})).tools as unknown as ToolInfo[],
    callTool: async (name, args = {}, options = {}) =>
      (await request(
        'tools/call',
        { name, arguments: args },
        options.onProgress,
      )) as unknown as ToolResult,
    close: async () => (await fetch(url, { method: 'DELETE', headers })).status,
  };
}
