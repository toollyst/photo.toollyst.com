// The Model Context Protocol's messages, as far as the director serves them
// (JSON-RPC 2.0; https://modelcontextprotocol.io/specification). Transport
// is someone else's: a client in the same page passes these objects, the
// desktop app carries them over localhost.

/** The MCP revision the director speaks. */
export const PROTOCOL_VERSION = '2025-11-25';
/** Revisions it also accepts from a client (same messages for what it serves). */
export const SUPPORTED_VERSIONS = [
  PROTOCOL_VERSION,
  '2025-06-18',
  '2025-03-26',
] as const;

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type RequestId = string | number;

export type JsonRpcRequest = {
  jsonrpc: '2.0';
  id: RequestId;
  method: string;
  params?: JsonObject;
};
export type JsonRpcNotification = {
  jsonrpc: '2.0';
  method: string;
  params?: JsonObject;
};
export type JsonRpcError = {
  code: number;
  message: string;
  data?: JsonValue;
};
export type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: RequestId; result: JsonObject }
  | { jsonrpc: '2.0'; id: RequestId | null; error: JsonRpcError };
export type JsonRpcMessage = JsonRpcRequest | JsonRpcNotification;

/** JSON-RPC and MCP error codes the director uses. */
export const ErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32603,
  /** MCP: no resource at that URI. */
  ResourceNotFound: -32002,
} as const;

/** What a tool returns: content for the model, plus data for programs. */
export type TextContent = { type: 'text'; text: string };
export type ImageContent = {
  type: 'image';
  /** Base64, without a data: prefix. */
  data: string;
  mimeType: string;
};
/** A file the tool hands back (an exported photo, a PDF, a ZIP). */
export type ResourceContent = {
  type: 'resource';
  resource: {
    uri: string;
    mimeType: string;
    /** Base64, without a data: prefix. */
    blob: string;
  };
};
export type Content = TextContent | ImageContent | ResourceContent;

export type ToolResult = {
  content: Content[];
  /** Machine-readable result, matching the tool's output schema if any. */
  structuredContent?: JsonObject;
  /** True when the tool failed: the content says why, for the model to fix. */
  isError?: boolean;
  /**
   * For the window that called: what changed, to show and select
   * (`photo/…` keys). Not shown to the model.
   */
  _meta?: JsonObject;
};

/** A tool as `tools/list` describes it. */
export type ToolInfo = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonObject;
  annotations: {
    title: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  _meta: JsonObject;
};

export type ResourceInfo = {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
};

export type ResourceTemplateInfo = {
  uriTemplate: string;
  name: string;
  title: string;
  description: string;
  mimeType: string;
};

export type ResourceContents = {
  uri: string;
  mimeType: string;
  text: string;
};

export const isRequest = (message: JsonRpcMessage): message is JsonRpcRequest =>
  'id' in message && message.id !== undefined;
