// The Director server: the editor's MCP server (docs/ai-and-platform.md
// §5). One per window; it does not know how messages travel.
// A connection authenticates once and every request on it is its Caller's.
// Each tool needs a scope, and every call is recorded.
import type { Caller, Scope } from './caller';
import {
  EDIT_META,
  OUTCOME_META,
  RUN_META,
  SCOPE_META,
  STRICT_META,
} from './meta';
import {
  ErrorCode,
  isRequest,
  type JsonObject,
  type JsonRpcError,
  type JsonRpcMessage,
  type JsonRpcNotification,
  type JsonRpcResponse,
  type JsonValue,
  PROTOCOL_VERSION,
  type RequestId,
  type ResourceInfo,
  type ResourceTemplateInfo,
  SUPPORTED_VERSIONS,
  type ToolInfo,
  type ToolResult,
} from './protocol';
import { withNulls } from './schema';
import {
  anySignal,
  CanceledError,
  cancellation,
  type Signal,
  throwIfCanceled,
} from './signal';
import {
  errorResult,
  matchTemplate,
  type Provider,
  type Tool,
  type ToolContext,
  toolInputSchema,
} from './tool';

/** How one tool call went, for the conversation's record. */
export type CallOutcome = 'ok' | 'error' | 'denied' | 'invalid' | 'canceled';

/** One tool call, as recorded. */
export type CallRecord = {
  caller: Caller;
  tool: string;
  input: JsonValue;
  /** The request's `_meta`: its conversation and turn, for an assistant. */
  meta: JsonObject;
  outcome: CallOutcome;
  /** The result, or null when the call was canceled. */
  result: ToolResult | null;
};

export type DirectorOptions = {
  /** For `initialize`: the server's name and version. */
  name: string;
  version: string;
  /** For `initialize`: how to use this server, for the client's model. */
  instructions?: string;
  /**
   * Turns a connection's credential into its Caller, or throws
   * `AuthError`. The distribution decides what a credential is.
   */
  authenticate(credential: unknown): Promise<Caller>;
  providers: Provider[];
  /**
   * The tools `tools/list` gives, by name; null or left out for all. The
   * others are still called by name (`tools/call`, `ToolContext.call`), and
   * a tool that reaches the rest (a script, a lookup) can reach them: a
   * long list costs a model on every turn, a short one only when it asks.
   */
  listed?: readonly string[] | null;
  /** Called after every tool call, with how it went. */
  onCall?(record: CallRecord): void;
  /**
   * Called when a call finishes whose agent hung up on it (its answer
   * goes nowhere): a hang-up is not a cancel (MCP's rule), so what it
   * asked for is done, and the person is told.
   */
  onHungUp?(call: {
    caller: Caller;
    tool: string;
    scope: Scope;
    outcome: CallOutcome;
  }): void;
};

/** One authenticated connection to the director. */
export interface DirectorConnection {
  readonly caller: Caller;
  /**
   * Handles one message from the client. Resolves to the response for a
   * request, or null for a notification or a canceled request.
   */
  handle(message: JsonRpcMessage): Promise<JsonRpcResponse | null>;
  /** The agent hung up on request `id`: it finishes, told by `onHungUp`. */
  hangUp(id: RequestId): void;
  /**
   * Refuses further messages, and cancels what is running or, `finish`
   * (the agent hung up), lets it finish as `hangUp` does.
   */
  close(how?: 'cancel' | 'finish'): void;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const asObject = (value: unknown): JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : {};

/**
 * The `_meta` keys this side sets (meta.ts). A client's request never
 * carries them: `photo/run`, above all, is only a tool's own call's
 * (`ToolContext.call`), and the window trusts it to merge a script's edits
 * into one undo and count nothing it sent.
 */
const RESERVED_META = new Set<string>([
  EDIT_META,
  OUTCOME_META,
  SCOPE_META,
  STRICT_META,
  RUN_META,
]);

/** A client's `_meta`, without the keys only this side may set. */
const clientMeta = (value: unknown): JsonObject =>
  Object.fromEntries(
    Object.entries(asObject(value)).filter(([key]) => !RESERVED_META.has(key)),
  ) as JsonObject;

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** What each scope allows, for refusals the model and the person read. */
const SCOPE_WORDS: Record<string, string> = {
  read: 'read the open photos',
  render: 'render a photo to look at',
  propose: 'propose changes (Propose or Auto)',
  write: 'change the photos directly (Auto)',
};

export class DirectorServer {
  private readonly toolsByName = new Map<string, Tool>();

  constructor(private readonly options: DirectorOptions) {
    for (const provider of options.providers) {
      for (const tool of provider.tools) {
        if (this.toolsByName.has(tool.name)) {
          throw new Error(`Two tools are named "${tool.name}".`);
        }
        this.toolsByName.set(tool.name, tool);
      }
    }
  }

  /** Every tool, in provider order: listed or not, all can be called. */
  tools(): Tool[] {
    return [...this.toolsByName.values()];
  }

  /** The tools `tools/list` gives, in provider order. */
  listedTools(): Tool[] {
    const { listed } = this.options;
    if (!listed) return this.tools();
    const names = new Set(listed);
    return this.tools().filter((each) => names.has(each.name));
  }

  /**
   * Authenticates a connection. Throws `AuthError` when the credential is
   * not good. `notify` receives the server's notifications (progress).
   */
  async connect(
    credential: unknown,
    notify: (message: JsonRpcNotification) => void = () => {},
  ): Promise<DirectorConnection> {
    const caller = await this.options.authenticate(credential);
    return new Connection(this, this.options, caller, notify);
  }

  /** @internal */
  tool(name: string): Tool | undefined {
    return this.toolsByName.get(name);
  }
}

class Connection implements DirectorConnection {
  private initialized = false;
  private closed = false;
  private readonly running = new Map<RequestId, (reason: unknown) => void>();
  /** Requests whose agent hung up: they finish, and say so. */
  private readonly away = new Set<RequestId>();

  constructor(
    private readonly server: DirectorServer,
    private readonly options: DirectorOptions,
    readonly caller: Caller,
    private readonly notify: (message: JsonRpcNotification) => void,
  ) {}

  hangUp(id: RequestId) {
    if (this.running.has(id)) this.away.add(id);
  }

  close(how: 'cancel' | 'finish' = 'cancel') {
    this.closed = true;
    if (how === 'finish') {
      for (const id of this.running.keys()) this.away.add(id);
      return;
    }
    for (const cancel of this.running.values()) cancel(new CanceledError());
    this.running.clear();
  }

  async handle(message: JsonRpcMessage): Promise<JsonRpcResponse | null> {
    if (!isRequest(message)) {
      this.notification(message);
      return null;
    }
    const { id } = message;
    try {
      if (this.closed) {
        throw new RpcError(
          ErrorCode.InvalidRequest,
          'The connection is closed.',
        );
      }
      const result = await this.request(
        message.method,
        asObject(message.params),
        id,
      );
      if (result === null) return null;
      return { jsonrpc: '2.0', id, result };
    } catch (error) {
      const rpc: JsonRpcError =
        error instanceof RpcError
          ? { code: error.code, message: error.message }
          : { code: ErrorCode.InternalError, message: errorMessage(error) };
      return { jsonrpc: '2.0', id, error: rpc };
    }
  }

  private notification(message: JsonRpcNotification) {
    const params = asObject(message.params);
    switch (message.method) {
      case 'notifications/initialized':
        this.initialized = true;
        return;
      case 'notifications/cancelled': {
        const requestId = params.requestId;
        if (typeof requestId !== 'string' && typeof requestId !== 'number') {
          return;
        }
        const reason =
          typeof params.reason === 'string' ? params.reason : undefined;
        this.running.get(requestId)?.(new CanceledError(reason));
        return;
      }
    }
  }

  private async request(
    method: string,
    params: JsonObject,
    id: RequestId,
  ): Promise<JsonObject | null> {
    if (method === 'initialize') return this.initialize(params);
    if (method === 'ping') return {};
    if (!this.initialized) {
      throw new RpcError(
        ErrorCode.InvalidRequest,
        'Initialize the connection first.',
      );
    }
    switch (method) {
      case 'tools/list':
        return { tools: this.server.listedTools().map(toolInfo) };
      case 'tools/call':
        return this.call(params, id);
      case 'resources/list':
        return {
          resources: this.options.providers.flatMap((provider) =>
            (provider.resources ?? []).map(
              ({ uri, name, title, description, mimeType }): ResourceInfo => ({
                uri,
                name,
                title,
                description,
                mimeType,
              }),
            ),
          ),
        };
      case 'resources/templates/list':
        return {
          resourceTemplates: this.options.providers.flatMap((provider) =>
            (provider.resourceTemplates ?? []).map(
              ({
                uriTemplate,
                name,
                title,
                description,
                mimeType,
              }): ResourceTemplateInfo => ({
                uriTemplate,
                name,
                title,
                description,
                mimeType,
              }),
            ),
          ),
        };
      case 'resources/read':
        return this.read(params, id);
      default:
        throw new RpcError(
          ErrorCode.MethodNotFound,
          `The director does not handle "${method}".`,
        );
    }
  }

  private initialize(params: JsonObject): JsonObject {
    const asked = params.protocolVersion;
    this.initialized = false;
    return {
      protocolVersion:
        typeof asked === 'string' &&
        (SUPPORTED_VERSIONS as readonly string[]).includes(asked)
          ? asked
          : PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: false },
        resources: { listChanged: false, subscribe: false },
      },
      serverInfo: { name: this.options.name, version: this.options.version },
      ...(this.options.instructions
        ? { instructions: this.options.instructions }
        : {}),
    };
  }

  /** A context for one request, canceled by `notifications/cancelled`. */
  private context(
    id: RequestId,
    params: JsonObject,
  ): ToolContext & {
    done(): void;
  } {
    const { signal, cancel } = cancellation();
    this.running.set(id, cancel);
    const meta = clientMeta(params._meta);
    const token = meta.progressToken;
    // Progress only grows (MCP's rule), though the calls a script makes
    // each count from the start: one that does not is a step past the last.
    let last = Number.NEGATIVE_INFINITY;
    const progress: ToolContext['progress'] = (done, total, message) => {
      if (typeof token !== 'string' && typeof token !== 'number') return;
      if (signal.aborted) return;
      const grows = done > last;
      last = grows ? done : last + 1;
      this.notify({
        jsonrpc: '2.0',
        method: 'notifications/progress',
        params: {
          progressToken: token,
          progress: last,
          ...(grows && total !== undefined ? { total } : {}),
          ...(message !== undefined ? { message } : {}),
        },
      });
    };
    return {
      caller: this.caller,
      signal,
      meta,
      call: (name, input, options) =>
        this.within({ signal, meta, progress }, name, input, options),
      tools: () => this.server.tools(),
      progress,
      done: () => this.running.delete(id),
    };
  }

  private async call(
    params: JsonObject,
    id: RequestId,
  ): Promise<JsonObject | null> {
    const name = params.name;
    const tool = typeof name === 'string' ? this.server.tool(name) : undefined;
    if (!tool) {
      throw new RpcError(
        ErrorCode.InvalidParams,
        `There is no tool named "${String(name)}".`,
      );
    }
    const input = (params.arguments ?? {}) as JsonValue;
    const context = this.context(id, params);
    try {
      const result = await this.invoke(tool, input, context);
      if (result && this.away.has(id)) {
        this.options.onHungUp?.({
          caller: this.caller,
          tool: tool.name,
          scope: tool.scope,
          outcome: result._meta?.[OUTCOME_META] as CallOutcome,
        });
      }
      return result as JsonObject | null;
    } finally {
      this.away.delete(id);
      context.done();
    }
  }

  /**
   * A call a running tool makes (`ToolContext.call`): the same caller, the
   * same checks and record, canceled with the call it is made in.
   */
  private async within(
    parent: Pick<ToolContext, 'signal' | 'meta' | 'progress'>,
    name: string,
    input: JsonValue,
    options: { meta?: JsonObject; signal?: Signal } = {},
  ): Promise<ToolResult> {
    const tool = this.server.tool(name);
    if (!tool) return errorResult(`There is no tool named "${name}".`);
    const signal = anySignal(parent.signal, options.signal);
    throwIfCanceled(signal);
    const meta = { ...parent.meta, ...options.meta };
    const context: ToolContext = {
      caller: this.caller,
      signal,
      meta,
      call: (inner, innerInput, innerOptions) =>
        this.within(
          { signal, meta, progress: parent.progress },
          inner,
          innerInput,
          innerOptions,
        ),
      tools: () => this.server.tools(),
      // What it reports is the call it is made in's progress.
      progress: parent.progress,
    };
    const result = await this.invoke(tool, input, context);
    if (!result) throw new CanceledError();
    return result;
  }

  /**
   * Runs a tool as this connection's caller: checks its scope and its
   * input, runs it and records how it went. Null when it was canceled.
   */
  private async invoke(
    tool: Tool,
    input: JsonValue,
    context: ToolContext,
  ): Promise<ToolResult | null> {
    const record = (outcome: CallOutcome, given: ToolResult | null) => {
      // The client learns how the call went, for its own record.
      const result: ToolResult | null = given && {
        ...given,
        _meta: { ...given._meta, [OUTCOME_META]: outcome },
      };
      this.options.onCall?.({
        caller: this.caller,
        tool: tool.name,
        input,
        meta: context.meta,
        outcome,
        result,
      });
      return result;
    };

    if (!this.caller.scopes.includes(tool.scope)) {
      return record(
        'denied',
        errorResult(
          `Not allowed: ${tool.name} needs permission to ${SCOPE_WORDS[tool.scope]}, which this connection does not have.`,
        ),
      );
    }
    const parsed = tool.input.safeParse(withNulls(tool.input, input));
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map(
          (issue) => `- ${issue.path.join('.') || '(input)'}: ${issue.message}`,
        )
        .join('\n');
      return record(
        'invalid',
        errorResult(`The input does not fit ${tool.name}:\n${issues}`),
      );
    }
    try {
      const canceled = new Promise<never>((_, reject) =>
        context.signal.addEventListener('abort', () =>
          reject(context.signal.reason),
        ),
      );
      const result = await Promise.race([
        tool.run(parsed.data, context),
        canceled,
      ]);
      return record(result.isError ? 'error' : 'ok', result);
    } catch (error) {
      if (context.signal.aborted || error instanceof CanceledError) {
        // MCP: a canceled request gets no response.
        record('canceled', null);
        return null;
      }
      return record('error', errorResult(errorMessage(error)));
    }
  }

  private async read(params: JsonObject, id: RequestId): Promise<JsonObject> {
    const uri = params.uri;
    if (typeof uri !== 'string') {
      throw new RpcError(ErrorCode.InvalidParams, 'Give the resource URI.');
    }
    for (const provider of this.options.providers) {
      const fixed = provider.resources?.find((r) => r.uri === uri);
      const templated = fixed
        ? null
        : (provider.resourceTemplates ?? [])
            .map((template) => ({
              template,
              values: matchTemplate(template.uriTemplate, uri),
            }))
            .find((match) => match.values !== null);
      const found = fixed ?? templated?.template;
      if (!found) continue;
      if (!this.caller.scopes.includes(found.scope)) {
        throw new RpcError(
          ErrorCode.InvalidRequest,
          `Not allowed: reading ${uri} needs permission to ${SCOPE_WORDS[found.scope]}.`,
        );
      }
      const context = this.context(id, params);
      try {
        const text = fixed
          ? await fixed.read(context)
          : await (templated?.template.read(templated.values ?? {}, context) ??
              '');
        return { contents: [{ uri, mimeType: found.mimeType, text }] };
      } catch (error) {
        throw error instanceof RpcError
          ? error
          : new RpcError(ErrorCode.ResourceNotFound, errorMessage(error));
      } finally {
        context.done();
      }
    }
    throw new RpcError(
      ErrorCode.ResourceNotFound,
      `There is no resource ${uri}.`,
    );
  }
}

function toolInfo(tool: Tool): ToolInfo {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: toolInputSchema(tool),
    annotations: {
      title: tool.title,
      readOnlyHint: tool.readOnly,
      destructiveHint: tool.destructive,
      idempotentHint: tool.readOnly,
      openWorldHint: tool.openWorld,
    },
    _meta: { [SCOPE_META]: tool.scope, [STRICT_META]: tool.strict },
  };
}
