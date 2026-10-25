import type {
  Caller,
  DirectorConnection,
  JsonRpcMessage,
  JsonRpcNotification,
  ToolContext,
} from '@photo/director-mcp';
import type { AgentEndpoint, AgentHost, PairedAgent } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { showConnections } from './connect';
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
  /**
   * A toast when an agent connects. The agent screens say so themselves
   * (the orb lights, the AI says hello), so they turn it off.
   */
  announce: boolean;
}>()(() => ({
  host: null,
  endpoint: null,
  agents: [],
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
          description: 'It can see your open photos. Settings › AI lists it.',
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
  // Something else holds the port: an AI paired before sends it its token.
  if (endpoint.taken && agents.length > 0 && !warnedTaken) {
    warnedTaken = true;
    toast.add({
      title: 'AI apps can’t reach this app',
      description:
        'Something else on this computer holds the port they connect to. Quit it, or another copy of this app, and open this app again. If you don’t know what it is, remove your AI connections in Settings › AI and add them again.',
    });
  }
  useAgents.setState({ endpoint, agents });
  return agents;
}

/** Said once: the port was taken when this app started. */
let warnedTaken = false;

/** The callers that are paired agents (not this page's own). */
const agentCallers = new WeakSet<Caller>();

/** Marks a caller as the paired agent its client id names. */
export function agentCaller(caller: Caller): Caller {
  agentCallers.add(caller);
  return caller;
}

/**
 * Whether the caller is told where photos were taken (RT-172): a paired
 * agent as the person set it in Settings › AI now, so a change applies
 * from its next call (one no longer paired is not); this page's own
 * callers are.
 */
export function sharesLocation({ caller }: ToolContext): boolean {
  if (!agentCallers.has(caller)) return true;
  const agent = useAgents
    .getState()
    .agents.find((each) => each.id === caller.client.id);
  return agent?.shareLocation ?? false;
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
  connect: (
    agentId: string,
    notify: (message: JsonRpcNotification) => void,
  ) => Promise<DirectorConnection>,
): () => void {
  useAgents.setState({ host });
  const connections = new Map<string, DirectorConnection>();
  const agentOf = new Map<string, string>();
  const update = () => void refresh(host).catch(() => {});
  update();
  const stopChanges = host.onChange(update);
  const stopShowing = host.onShowConnections(showConnections);
  const stopServing = host.serve({
    async open(session, agentId, notify) {
      connections.set(session, await connect(agentId, notify));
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
    close(session, how) {
      connections.get(session)?.close(how);
      connections.delete(session);
      agentOf.delete(session);
    },
    hangUp(session, request) {
      connections.get(session)?.hangUp(request);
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
