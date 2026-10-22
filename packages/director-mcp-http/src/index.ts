// @photo/director-mcp-http: the Director over localhost for outside agents
// (docs/ai-and-platform.md §5). MCP's Streamable HTTP transport with a
// bearer token per paired agent, and the pairings themselves. Node only:
// the desktop app's main process runs it and hands each session to the
// window's Director. The web has nothing like it.

export {
  createPairings,
  type Pairing,
  type PairingStorage,
  type Pairings,
} from './pairings';
export {
  type HttpConnection,
  type McpHttpOptions,
  type McpHttpServer,
  sessionNotices,
  startMcpHttpServer,
} from './server';
