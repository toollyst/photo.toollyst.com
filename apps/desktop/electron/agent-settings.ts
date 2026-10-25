// What the person lets each paired agent know, beside its pairing (RT-172):
// whether it is told where photos were taken. Kept by the desktop app like
// the agents' folders, in its data folder (agent-settings.json, only the
// owner reads it); the pairings themselves know nothing of photos.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { writeWholeSync } from '@photo/platform-desktop/main';

type AgentSettings = { shareLocation?: boolean };

export function createAgentSettings(dataFolder: string) {
  const file = join(dataFolder, 'agent-settings.json');
  let kept: Record<string, AgentSettings> = {};
  try {
    const read: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (read && typeof read === 'object' && !Array.isArray(read)) {
      kept = read as Record<string, AgentSettings>;
    }
  } catch {}
  const save = () => writeWholeSync(file, JSON.stringify(kept, null, 2), 0o600);

  return {
    /** Whether the agent is told where photos were taken: on unless turned off. */
    shareLocation: (agentId: string) => kept[agentId]?.shareLocation !== false,
    setShareLocation(agentId: string, share: boolean) {
      kept = { ...kept, [agentId]: { ...kept[agentId], shareLocation: share } };
      save();
    },
    /** A removed pairing takes its settings with it. */
    forget(agentId: string) {
      if (!(agentId in kept)) return;
      const { [agentId]: _, ...rest } = kept;
      kept = rest;
      save();
    },
  };
}
