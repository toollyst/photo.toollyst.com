// @photo/director-mcp: the Director's MCP machinery (docs/ai-and-platform.md
// §5). The MCP messages, the server with authenticated callers and scopes,
// a client for the same page and the interface any client offers, what a
// tool, a resource and a provider are, and turning a tool's input schema
// into JSON Schema. It knows no model, no engine and no photo: it depends
// on no other package. What it serves comes in as providers
// (@photo/director-tools, over @photo/doc).
//
// Started from video.toollyst.com's director and photo's own since
// (2026-10-02): changed here, not synced.

export {
  AuthError,
  type Caller,
  type ClientInfo,
  type Mode,
  type Principal,
  SCOPES,
  type Scope,
  scopesFor,
} from './caller';
export {
  type CallOptions,
  DirectorClient,
  DirectorError,
  type McpClient,
} from './client';
export {
  EDIT_META,
  OUTCOME_META,
  RUN_META,
  SCOPE_META,
  STRICT_META,
} from './meta';
export {
  type Content,
  ErrorCode,
  type ImageContent,
  isRequest,
  type JsonObject,
  type JsonRpcMessage,
  type JsonRpcNotification,
  type JsonRpcRequest,
  type JsonRpcResponse,
  type JsonValue,
  PROTOCOL_VERSION,
  type RequestId,
  type ResourceContent,
  type ResourceContents,
  type ResourceInfo,
  type ResourceTemplateInfo,
  SUPPORTED_VERSIONS,
  type TextContent,
  type ToolInfo,
  type ToolResult,
} from './protocol';
export { plainJsonSchema, undescribedFields, withNulls } from './schema';
export {
  type CallOutcome,
  type CallRecord,
  type DirectorConnection,
  type DirectorOptions,
  DirectorServer,
} from './server';
export {
  anySignal,
  CanceledError,
  cancellation,
  type Signal,
  throwIfCanceled,
} from './signal';
export {
  errorResult,
  jsonResult,
  matchTemplate,
  type Provider,
  type Resource,
  type ResourceTemplate,
  type Tool,
  type ToolContext,
  textResult,
  tool,
  toolInputSchema,
} from './tool';
