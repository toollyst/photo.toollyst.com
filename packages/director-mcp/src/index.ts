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
  scopesFor,
} from './caller';
export { DirectorClient } from './client';
export {
  EDIT_META,
  RUN_META,
} from './meta';
export {
  ErrorCode,
  isRequest,
  type JsonObject,
  type JsonRpcMessage,
  type JsonRpcNotification,
  type JsonRpcResponse,
  type JsonValue,
  PROTOCOL_VERSION,
  type RequestId,
  SUPPORTED_VERSIONS,
  type ToolInfo,
  type ToolResult,
} from './protocol';
export { plainJsonSchema, undescribedFields, withNulls } from './schema';
export {
  type CallOutcome,
  type CallRecord,
  type DirectorConnection,
  DirectorServer,
} from './server';
export {
  CanceledError,
  cancellation,
  throwIfCanceled,
} from './signal';
export {
  jsonResult,
  type Provider,
  type Tool,
  type ToolContext,
  textResult,
  tool,
  toolInputSchema,
} from './tool';
