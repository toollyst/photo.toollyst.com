// @photo/director-mcp-claude: Claude Desktop's extension for the app
// (docs/ai-and-platform.md §5, docs/desktop-strategy.md §1.6). The .mcpb
// file the desktop app makes for a pairing, and the stdio↔HTTP bridge in
// it. Node only: the desktop app's main process builds the file, and Claude
// Desktop runs the bridge.

export {
  type BridgeOptions,
  NOT_PAIRED,
  NOT_RUNNING,
  startBridge,
} from './bridge';
export {
  buildClaudeExtension,
  DIRNAME,
  ENV,
  EXTENSION_FILE_NAME,
  type ExtensionOptions,
  extensionManifest,
  MANIFEST_VERSION,
} from './bundle';
