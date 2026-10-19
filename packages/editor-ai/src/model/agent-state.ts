import type { PairedAgent } from '@photo/platform';
import type { OrbState } from '@photo/ui-scene';

import { useAgents } from './agents';
import { useScene } from './scene';

/** The AI as the orb shows it, and the agent it stands for. */
export type AiState = { state: OrbState; agent: PairedAgent | null };

/**
 * Connected (an agent has a session; working while its turn goes on),
 * Claude Desktop closed (paired and seen before, its app gone now), or
 * not connected.
 */
export function aiStateOf(agents: PairedAgent[], working: boolean): AiState {
  const connected = agents
    .filter((agent) => agent.sessions > 0)
    .sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0));
  const [live] = connected;
  if (live) return { state: working ? 'working' : 'on', agent: live };
  const desktop = agents.find(
    (agent) => agent.app === 'claude-desktop' && agent.lastSeenAt !== null,
  );
  if (desktop) return { state: 'closed', agent: desktop };
  return { state: 'off', agent: agents[0] ?? null };
}

export function useAiState(): AiState {
  const agents = useAgents((s) => s.agents);
  const working = useScene((s) => s.turn !== null && !s.turn.ended);
  return aiStateOf(agents, working);
}

/** "4 ms", while its app answers pings. */
export const latencyText = (agent: PairedAgent | null) =>
  agent?.latency === null || agent?.latency === undefined
    ? null
    : `${Math.max(1, Math.round(agent.latency))} ms`;
