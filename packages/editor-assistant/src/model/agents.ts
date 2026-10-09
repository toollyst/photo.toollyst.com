import type { DirectorConnection, JsonRpcMessage } from '@photo/director';
import type { AgentEndpoint, AgentHost, PairedAgent } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  agentClosed,
  agentConnected,
  agentRemoved,
  beginCall,
  endCall,
} from './scene';

/** The paired agents and where they connect, as the host last said. */
export const useAgents = create<{
  host: AgentHost | null;
  endpoint: AgentEndpoint | null;
  agents: PairedAgent[];
  /** The Connections dialog. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /**
   * A toast when an agent connects. The agent screens say so themselves
   * (the orb lights, the AI says hello), so they turn it off.
   */
  announce: boolean;
}>()((set) => ({
  host: null,
  endpoint: null,
  agents: [],
  open: false,
  setOpen: (open) => set({ open }),
  announce: true,
}));

/** Asks the host again; tells the person when an agent connects. */
async function refresh(host: AgentHost) {
  const [endpoint, agents] = await Promise.all([
    host.endpoint(),
    host.agents(),
  ]);
  const { agents: before, announce } = useAgents.getState();
  for (const agent of agents) {
    const was = before.find((candidate) => candidate.id === agent.id);
    if (agent.sessions > 0 && (was?.sessions ?? 0) === 0) {
      agentConnected(agent.id, agent.name);
      if (announce) {
        toast.add({
          title: `${agent.name} connected`,
          description: 'It can see your open photos. Connections lists it.',
        });
      }
    }
    // Its app went away (Claude Desktop quit): its stream to this app dropped.
    if (agent.sessions === 0 && (was?.sessions ?? 0) > 0 && agent.app) {
      agentClosed(agent.id, agent.name);
    }
  }
  // Removed in Connections: what it was showing goes with it.
  for (const was of before) {
    if (!agents.some((agent) => agent.id === was.id)) agentRemoved(was.id);
  }
  useAgents.setState({ endpoint, agents });
  return agents;
}

/** The agent as the host says now, asking it rather than the last answer. */
export async function currentAgent(id: string) {
  const host = useAgents.getState().host;
  if (!host) return null;
  const agents = await refresh(host);
  return agents.find((agent) => agent.id === id) ?? null;
}

/**
 * Serves the sessions outside agents open through `host`, each one a
 * connection of the window's Director, until the returned function is
 * called. `connect` is the Director's (the agent's credential).
 */
export function serveAgents(
  host: AgentHost,
  connect: (agentId: string) => Promise<DirectorConnection>,
): () => void {
  useAgents.setState({ host });
  const connections = new Map<string, DirectorConnection>();
  const agentOf = new Map<string, string>();
  const update = () => void refresh(host).catch(() => {});
  update();
  const stopChanges = host.onChange(update);
  const stopShowing = host.onShowConnections(() =>
    useAgents.getState().setOpen(true),
  );
  const stopServing = host.serve({
    async open(session, agentId) {
      connections.set(session, await connect(agentId));
      agentOf.set(session, agentId);
    },
    async message(session, message) {
      const connection = connections.get(session);
      if (!connection) throw new Error('This session has ended.');
      const rpc = message as JsonRpcMessage;
      const agentId = agentOf.get(session);
      // A tool call is the agent at work: the person sees it while it runs.
      if (!agentId || !('method' in rpc) || rpc.method !== 'tools/call') {
        return connection.handle(rpc);
      }
      const name =
        useAgents.getState().agents.find((agent) => agent.id === agentId)
          ?.name ?? 'The AI';
      beginCall(agentId, name);
      try {
        return await connection.handle(rpc);
      } finally {
        endCall();
      }
    },
    close(session) {
      connections.get(session)?.close();
      connections.delete(session);
      agentOf.delete(session);
    },
  });
  return () => {
    stopChanges();
    stopShowing();
    stopServing();
    for (const connection of connections.values()) connection.close();
    connections.clear();
    useAgents.setState({ host: null });
  };
}
