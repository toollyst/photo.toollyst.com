import { definePanel } from '@photo/editor';
import { PlugZapIcon, SparklesIcon } from 'lucide-react';

import { AgentStatus } from './ui/agent-status';
import { AgentsCommands } from './ui/agents-commands';
import { AgentsOverlay } from './ui/agents-overlay';
import { AiOverlay } from './ui/ai-overlay';
import { ConnectionsCommands } from './ui/connections-commands';
import { ConnectionsDialog } from './ui/connections-dialog';
import { DockOrb } from './ui/dock-orb';
import { HomeHero } from './ui/home-hero';

/**
 * Connections: no window of its own, a dialog over the workspace, its ⌘K
 * entry and its button in the header (with a dot while an agent is on). Only a distribution that connects outside agents registers it.
 */
export const connectionsPanel = definePanel({
  id: 'connections',
  title: 'Connections',
  icon: PlugZapIcon,
  commands: ConnectionsCommands,
  overlay: ConnectionsDialog,
  places: { header: AgentStatus },
});

/**
 * The AI in the studio (release 1, desktop): the orb and Start with AI at
 * Home's top, the orb at the dock's end, the AI's layer over the editor
 * while it works, and, over everything, Start with AI's screens and
 * Connections. In place of `connectionsPanel`, never with it.
 */
export const agentsPanel = definePanel({
  id: 'agents',
  title: 'AI',
  icon: SparklesIcon,
  commands: AgentsCommands,
  overlay: AgentsOverlay,
  places: {
    'home-hero': HomeHero,
    'dock-end': DockOrb,
    overlay: AiOverlay,
  },
});
