// An MCP client for the director in the same page: tests, and later the AI
// panel's agent loop. It speaks the same messages the desktop app carries
// for an outside agent.
import type { Caller } from './caller';
import {
  type JsonObject,
  type JsonRpcNotification,
  type JsonRpcResponse,
  PROTOCOL_VERSION,
  type ResourceContents,
  type ResourceInfo,
  type ResourceTemplateInfo,
  type ToolInfo,
  type ToolResult,
} from './protocol';
import type { DirectorConnection, DirectorServer } from './server';
import { CanceledError, type Signal } from './signal';

/** A JSON-RPC error the director answered with. */
export class DirectorError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
    this.name = 'DirectorError';
  }
}

export type CallOptions = {
  signal?: Signal;
  /** Sent as the request's `_meta` (conversation, turn …). */
  meta?: JsonObject;
  onProgress?(progress: {
    done: number;
    total?: number;
    message?: string;
  }): void;
};

/**
 * What an MCP client of the director offers, however it is connected (in
 * the same page, over a bridge): who it is to the director, the tools and
 * calling one, the resources and reading one. `DirectorClient` is the one
 * for the same page; what uses a client can ask for this instead.
 */
export interface McpClient {
  /** Who this connection is to the director. */
  readonly caller: Caller;
  listTools(): Promise<ToolInfo[]>;
  /**
   * Calls a tool. A failed tool resolves with `isError`; a canceled call
   * rejects with `CanceledError`.
   */
  callTool(
    name: string,
    args: JsonObject,
    options?: CallOptions,
  ): Promise<ToolResult>;
  listResources(): Promise<ResourceInfo[]>;
  listResourceTemplates(): Promise<ResourceTemplateInfo[]>;
  readResource(uri: string): Promise<ResourceContents[]>;
  close(): void;
}

export class DirectorClient implements McpClient {
  private nextId = 1;
  private readonly progress = new Map<
    number,
    NonNullable<CallOptions['onProgress']>
  >();
  private connection!: DirectorConnection;

  private constructor() {}

  /**
   * Connects with `credential`, and initializes. Throws `AuthError` when
   * the director does not accept the credential.
   */
  static async connect(
    server: DirectorServer,
    credential: unknown,
    clientInfo: { name: string; version: string },
  ): Promise<DirectorClient> {
    const client = new DirectorClient();
    client.connection = await server.connect(credential, (message) =>
      client.notified(message),
    );
    await client.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo,
    });
    await client.connection.handle({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    return client;
  }

  get caller() {
    return this.connection.caller;
  }

  async listTools(): Promise<ToolInfo[]> {
    const result = await this.request('tools/list', {});
    return result.tools as unknown as ToolInfo[];
  }

  /**
   * Calls a tool. A failed tool resolves with `isError`; a canceled call
   * rejects with `CanceledError`.
   */
  async callTool(
    name: string,
    args: JsonObject,
    options: CallOptions = {},
  ): Promise<ToolResult> {
    const id = this.nextId++;
    const meta: JsonObject = { ...options.meta };
    if (options.onProgress) {
      this.progress.set(id, options.onProgress);
      meta.progressToken = id;
    }
    const { signal } = options;
    if (signal?.aborted) throw new CanceledError();
    let onAbort: (() => void) | null = null;
    const canceled = new Promise<never>((_, reject) => {
      onAbort = () => {
        void this.connection.handle({
          jsonrpc: '2.0',
          method: 'notifications/cancelled',
          params: { requestId: id, reason: 'Canceled.' },
        });
        reject(new CanceledError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const result = await Promise.race([
        this.send(id, 'tools/call', { name, arguments: args, _meta: meta }),
        canceled,
      ]);
      if (result === null) throw new CanceledError();
      return result as unknown as ToolResult;
    } finally {
      this.progress.delete(id);
      if (onAbort) signal?.removeEventListener('abort', onAbort);
    }
  }

  async listResources(): Promise<ResourceInfo[]> {
    const result = await this.request('resources/list', {});
    return result.resources as unknown as ResourceInfo[];
  }

  async listResourceTemplates(): Promise<ResourceTemplateInfo[]> {
    const result = await this.request('resources/templates/list', {});
    return result.resourceTemplates as unknown as ResourceTemplateInfo[];
  }

  async readResource(uri: string): Promise<ResourceContents[]> {
    const result = await this.request('resources/read', { uri });
    return result.contents as unknown as ResourceContents[];
  }

  close() {
    this.connection.close();
  }

  private async request(
    method: string,
    params: JsonObject,
  ): Promise<JsonObject> {
    const result = await this.send(this.nextId++, method, params);
    if (result === null) throw new CanceledError();
    return result;
  }

  private async send(
    id: number,
    method: string,
    params: JsonObject,
  ): Promise<JsonObject | null> {
    const response: JsonRpcResponse | null = await this.connection.handle({
      jsonrpc: '2.0',
      id,
      method,
      params,
    });
    if (!response) return null;
    if ('error' in response) {
      throw new DirectorError(response.error.code, response.error.message);
    }
    return response.result;
  }

  private notified(message: JsonRpcNotification) {
    if (message.method !== 'notifications/progress') return;
    const params = message.params ?? {};
    const token = params.progressToken;
    if (typeof token !== 'number') return;
    const done = typeof params.progress === 'number' ? params.progress : 0;
    this.progress.get(token)?.({
      done,
      ...(typeof params.total === 'number' ? { total: params.total } : {}),
      ...(typeof params.message === 'string'
        ? { message: params.message }
        : {}),
    });
  }
}
