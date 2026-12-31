// The window's Director (docs/ai-and-platform.md §5): the editor's MCP
// server, its providers bound to the open photos, the proposal state and the
// render worker; who may call it, and the record of every call. A
// distribution loads this only when it connects an agent: the web's test
// builds (a client in the page), the desktop app (outside agents, with
// Connections), and later the AI panel. A plain web build never loads it.

import { agentHost } from '@photo/editor/platform';

import { serveAgents } from './model/agents';

export { installTestClient } from './lib/test-client';
export { agentsPanel } from './panel';

/**
 * Serves the outside agents of the distribution's AgentHost (the desktop
 * app's localhost endpoint) with the window's Director. Does nothing where
 * there is no host. Returns how to stop.
 */
export function startAgents(): () => void {
  const host = agentHost();
  if (!host) return () => {};
  return serveAgents(host, async (agentId, notify) => {
    // The Director and its tools come with the first agent.
    const { agentCredential, windowDirector } = await import(
      './model/director'
    );
    return windowDirector().connect(agentCredential(agentId), notify);
  });
}
