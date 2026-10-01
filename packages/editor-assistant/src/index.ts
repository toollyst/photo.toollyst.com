// The window's Director (docs/ai-and-platform.md §5): the editor's MCP
// server, its providers bound to the open photos, the proposal state and the
// render worker; who may call it, and the record of every call. A
// distribution loads this only when it connects an agent: the web's test
// builds (a client in the page), the desktop app (outside agents), and later
// the AI panel. A plain web build never loads it.

export { installTestClient, type TestClient } from './lib/test-client';
export { type LoggedCall, useCallLog } from './model/call-log';
export {
  type PageCredential,
  pageCredential,
  windowDirector,
} from './model/director';
